import { createHash, randomUUID } from 'node:crypto';
import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import type { Airport, FlightInput } from '../shared/types';
import type {
  AircraftCandidate,
  EnrichmentField,
  EnrichmentProvider,
  FlightEnrichmentPreview,
} from '../shared/enrichment';
import { earliestAeroDataBoxDate, validRegistration } from '../shared/enrichment';
import { IntegrationSettings } from './integration-settings';
import { Store } from './database';
import { historicalAirport } from './airport-history';
import { resolveAirline } from './airline-history';
import { matchAircraft } from './enrichment';
import { ValidationError } from './validation';

const normalize = (v: string) => v.replace(/[^A-Z0-9]/gi, '').toUpperCase();
const safeText = z.string().max(300).nullish();
const aircraftSchema = z.object({
  response: z.object({
    aircraft: z.object({
      registration: z.string().min(1).max(50),
      type: safeText,
      icao_type: safeText,
      manufacturer: safeText,
      mode_s: z.string().regex(/^[a-f0-9]{6}$/i),
      registered_owner: safeText,
    }),
  }),
});
const openSkySchema = z.array(
  z.object({
    icao24: z.string().regex(/^[a-f0-9]{6}$/i),
    callsign: z.string().nullable(),
    firstSeen: z.number().int(),
    lastSeen: z.number().int(),
    estDepartureAirport: z.string().nullable(),
    estArrivalAirport: z.string().nullable(),
  }),
);
type ObservedFlight = z.infer<typeof openSkySchema>[number];
type Context = { input: FlightInput; origin: Airport; destination: Airport };
type Session = {
  preview: FlightEnrichmentPreview;
  flightId?: number;
  updatedAt?: string;
  expires: number;
};
const mutableFields: EnrichmentField[] = ['aircraft', 'registration', 'arrivalDate'];

export function departureInstant(f: FlightInput, airport: Airport) {
  try {
    return Temporal.PlainDateTime.from(`${f.date}T${f.departureTime || '12:00'}`)
      .toZonedDateTime(airport.timezone, { disambiguation: 'reject' })
      .toInstant();
  } catch {
    throw new ValidationError('出发时间存在时区或冬夏令时歧义，无法查询');
  }
}
export function matchingOpenSkyFlights(
  payload: unknown,
  context: Context,
  callsign: string,
): ObservedFlight[] {
  const parsed = openSkySchema.safeParse(payload);
  if (!parsed.success) throw new ValidationError('OpenSky 返回的数据格式无法识别');
  const { input: f, origin, destination } = context;
  const scheduled = Number(departureInstant(f, origin).epochMilliseconds) / 1000;
  return parsed.data.filter((r) => {
    if (
      normalize(r.callsign || '') !== normalize(callsign) ||
      r.estDepartureAirport !== origin.icao ||
      r.estArrivalAirport !== destination.icao ||
      r.lastSeen <= r.firstSeen
    )
      return false;
    const localDay = Temporal.Instant.fromEpochMilliseconds(r.firstSeen * 1000)
      .toZonedDateTimeISO(origin.timezone)
      .toPlainDate()
      .toString();
    // Observation times are not gate times. A bounded delay is evidence, not proof of aircraft identity.
    return (
      localDay === f.date &&
      (!f.departureTime || (r.firstSeen >= scheduled - 1800 && r.firstSeen <= scheduled + 10800))
    );
  });
}

export class FlightEnrichment {
  private token?: { value: string; expires: number; key: string };
  private sessions = new Map<string, Session>();
  private busy = false;
  constructor(
    readonly settings: IntegrationSettings,
    private fetcher: typeof fetch = fetch,
  ) {}
  private async request(url: string, options: RequestInit = {}) {
    try {
      return await this.fetcher(url, {
        ...options,
        signal: AbortSignal.timeout(20000),
        redirect: 'error',
      });
    } catch {
      throw new ValidationError('外部 API 网络错误或超时，原记录未修改');
    }
  }
  private async json(response: Response, provider: string) {
    if (response.status === 429)
      throw new ValidationError(`${provider}: API 配额已用尽，请稍后再试`);
    if (response.status === 401 || response.status === 403)
      throw new ValidationError(`${provider}: API 凭据或权限受限，请检查配置和套餐`);
    if (!response.ok) throw new ValidationError(`${provider}: HTTP ${response.status}`);
    try {
      return await response.json();
    } catch {
      throw new ValidationError(`${provider}: API 返回内容无法识别`);
    }
  }
  private async accessToken(force = false) {
    const c = this.settings.values();
    if (!c.openskyClientId || !c.openskyClientSecret)
      throw new ValidationError('请先配置 OpenSky API 凭据');
    const key = createHash('sha256')
      .update(`${c.openskyClientId}\0${c.openskyClientSecret}`)
      .digest('hex');
    if (!force && this.token?.key === key && this.token.expires > Date.now())
      return this.token.value;
    const response = await this.request(
      'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: c.openskyClientId,
          client_secret: c.openskyClientSecret,
        }),
      },
    );
    const data = await this.json(response, 'OpenSky');
    if (typeof data.access_token !== 'string') throw new ValidationError('OpenSky 未返回访问令牌');
    this.token = {
      value: data.access_token,
      key,
      expires: Date.now() + (Math.max(60, Number(data.expires_in) || 1800) - 30) * 1000,
    };
    return this.token.value;
  }
  async testOpenSky() {
    await this.accessToken(true);
    return { ok: true, message: 'OpenSky 身份验证成功' };
  }
  private async aircraft(identifier: string, isHex = false): Promise<AircraftCandidate | null> {
    if (!validRegistration.test(identifier)) throw new ValidationError('请填写有效的飞机注册号');
    const response = await this.request(
      `https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(identifier.toUpperCase())}`,
    );
    if (response.status === 404) return null;
    const parsed = aircraftSchema.safeParse(await this.json(response, 'adsbdb'));
    if (!parsed.success) throw new ValidationError('adsbdb 返回的数据格式无法识别');
    const a = parsed.data.response.aircraft;
    // Never accept a fuzzy or redirected identity from an aircraft catalogue.
    if (normalize(isHex ? a.mode_s : a.registration) !== normalize(identifier))
      throw new ValidationError('adsbdb 返回的飞机标识不匹配，已拒绝补全');
    const model = a.type || a.icao_type || '';
    const aircraft =
      model && a.manufacturer && !normalize(model).includes(normalize(a.manufacturer))
        ? `${a.manufacturer} ${model}`
        : model;
    return {
      id: randomUUID(),
      source: 'adsbdb',
      fields: {
        registration: a.registration.toUpperCase(),
        aircraft: model ? aircraft.slice(0, 100) : '',
      },
      details: {
        ICAO24: a.mode_s.toUpperCase(),
        制造商: a.manufacturer || '',
        'ICAO 机型': a.icao_type || '',
        当前登记所有者: a.registered_owner || '',
      },
      warnings: [
        '此目录反映当前机身资料；注册号和 ICAO24 可能复用，不能证明历史执飞关系。',
        '此来源没有制造或首飞日期，不能据此计算机龄。',
      ],
      historicalReview: true,
    };
  }
  private async callsign(f: FlightInput, supplied: string) {
    if (supplied) return supplied;
    const identity = resolveAirline(f.airline, f.date, f.airlineId);
    const prefix = f.flightNumber.slice(0, 2);
    if (!identity.resolved || identity.code !== prefix)
      throw new ValidationError('无法确定历史航司呼号，请填写实际 ICAO 呼号');
    const response = await this.request(
      `https://api.adsbdb.com/v0/airline/${encodeURIComponent(prefix)}`,
    );
    if (response.status === 404)
      throw new ValidationError('无法确定历史航司呼号，请填写实际 ICAO 呼号');
    const payload = await this.json(response, 'adsbdb');
    const parsed = z
      .object({
        response: z.array(
          z.object({
            name: z.string(),
            icao: z.string().regex(/^[A-Z]{3}$/),
            iata: z.string().nullable(),
          }),
        ),
      })
      .safeParse(payload);
    const matches = parsed.success
      ? parsed.data.response.filter(
          (a) => a.iata === identity.code && normalize(a.name) === normalize(identity.name),
        )
      : [];
    if (matches.length !== 1)
      throw new ValidationError('无法确定历史航司呼号，请填写实际 ICAO 呼号');
    return matches[0].icao + f.flightNumber.slice(2);
  }
  private async openSky(context: Context, supplied: string) {
    const { input: f, origin, destination } = context;
    if (!origin.icao || !destination.icao)
      throw new ValidationError('机场缺少 ICAO 代码，无法查询 OpenSky');
    const callsign = await this.callsign(f, supplied);
    const departure = Number(departureInstant(f, origin).epochMilliseconds) / 1000;
    const begin = Math.floor(departure / 86400) * 86400;
    const url = new URL('https://opensky-network.org/api/flights/arrival');
    url.search = new URLSearchParams({
      airport: destination.icao,
      begin: String(begin),
      end: String(begin + 172800),
    }).toString();
    let response = await this.request(url.href, {
      headers: { Authorization: `Bearer ${await this.accessToken()}` },
    });
    if (response.status === 401)
      response = await this.request(url.href, {
        headers: { Authorization: `Bearer ${await this.accessToken(true)}` },
      });
    const remaining = response.headers.get('x-rate-limit-remaining');
    const remainingCredits =
      remaining !== null && Number.isFinite(Number(remaining)) ? Number(remaining) : undefined;
    if (response.status === 404) return { candidates: [], remainingCredits };
    const matches = matchingOpenSkyFlights(await this.json(response, 'OpenSky'), context, callsign);
    if (matches.length > 5) throw new ValidationError('OpenSky 候选过多，请补充准确时间和实际呼号');
    const candidates: AircraftCandidate[] = [];
    for (const match of matches) {
      let candidate: AircraftCandidate | null = null;
      let lookupWarning = '';
      try {
        candidate = await this.aircraft(match.icao24, true);
      } catch (e) {
        lookupWarning = (e as Error).message;
      }
      candidate ||= {
        id: randomUUID(),
        source: 'OpenSky',
        fields: {},
        details: {},
        warnings: [],
        historicalReview: true,
      };
      candidate.source = candidate.source === 'adsbdb' ? 'OpenSky + adsbdb' : 'OpenSky';
      candidate.details = {
        ...candidate.details,
        ICAO24: match.icao24.toUpperCase(),
        呼号: (match.callsign || '').trim(),
        估计出发机场: match.estDepartureAirport || '',
        估计到达机场: match.estArrivalAirport || '',
        '首次接收 UTC': new Date(match.firstSeen * 1000).toISOString(),
        '末次接收 UTC': new Date(match.lastSeen * 1000).toISOString(),
      };
      candidate.warnings.unshift(
        'OpenSky 机场由轨迹估计，接收时间不是登机口时刻；请核对呼号及机场。',
      );
      if (!candidate.fields.registration)
        candidate.warnings.push(lookupWarning || '查到 ICAO24，但没有查到对应注册号。');
      candidates.push(candidate);
    }
    return { candidates, remainingCredits };
  }
  async preview(store: Store, input: unknown): Promise<FlightEnrichmentPreview> {
    const parsed = z
      .object({
        provider: z.enum(['opensky', 'adsbdb', 'aerodatabox']),
        flightId: z.number().int().positive().optional(),
        flight: z.record(z.string(), z.unknown()).optional(),
        callsign: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{0,8}$/)
          .default(''),
      })
      .safeParse(input);
    if (!parsed.success) throw new ValidationError('核查请求格式无效');
    if (this.busy) throw new ValidationError('已有核查正在查询，请稍后再试');
    const { provider, flightId, callsign } = parsed.data;
    const saved = flightId ? store.get(flightId) : undefined;
    const source = saved || parsed.data.flight || {};
    const current = Object.fromEntries(
      mutableFields.map((k) => [k, typeof source[k] === 'string' ? source[k] : '']),
    ) as Record<EnrichmentField, string>;
    let context: Context | undefined;
    if (provider !== 'adsbdb') {
      const f = store.validate(source);
      if (f.status !== 'completed') throw new ValidationError('只支持核查已完成的飞行记录');
      context = {
        input: f,
        origin: saved?.originAirport || historicalAirport(store.airports.get(f.origin)!, f.date),
        destination:
          saved?.destinationAirport ||
          historicalAirport(store.airports.get(f.destination)!, f.date),
      };
    }
    this.busy = true;
    try {
      let candidates: AircraftCandidate[] = [];
      let remainingCredits: number | undefined;
      if (provider === 'adsbdb') {
        const candidate = await this.aircraft(current.registration.trim());
        if (candidate) candidates = [candidate];
      } else if (provider === 'opensky') {
        ({ candidates, remainingCredits } = await this.openSky(context!, callsign));
      } else {
        const config = this.settings.values(),
          f = context!.input;
        if (!config.aerodataboxKey) throw new ValidationError('请先配置 AeroDataBox API key');
        if (f.date < earliestAeroDataBoxDate(config.historyDays))
          throw new ValidationError('记录超出已配置的 AeroDataBox 历史窗口');
        const response = await this.request(
          `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(f.flightNumber)}/${f.date}?withAircraftImage=false&withLocation=false`,
          {
            headers: {
              'X-RapidAPI-Key': config.aerodataboxKey,
              'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com',
            },
          },
        );
        if (![204, 404].includes(response.status)) {
          const match = matchAircraft(await this.json(response, 'AeroDataBox'), f);
          if (match)
            candidates = [
              {
                id: randomUUID(),
                source: 'AeroDataBox',
                fields: match,
                details: { 匹配条件: `${f.date} ${f.flightNumber} ${f.origin} → ${f.destination}` },
                warnings: [],
                historicalReview: false,
              },
            ];
        }
      }
      const preview: FlightEnrichmentPreview = {
        token: randomUUID(),
        provider,
        candidates,
        current,
        queriedAt: new Date().toISOString(),
        remainingCredits,
        message: candidates.length
          ? '查询完成，请核对候选资料；已有字段不会覆盖。'
          : '没有可靠匹配。可手动核实注册号后使用 adsbdb 查询。',
      };
      for (const [key, s] of this.sessions) if (s.expires < Date.now()) this.sessions.delete(key);
      if (this.sessions.size >= 30) this.sessions.delete(this.sessions.keys().next().value!);
      this.sessions.set(preview.token, {
        preview,
        flightId,
        updatedAt: saved?.updatedAt,
        expires: Date.now() + 600000,
      });
      return preview;
    } finally {
      this.busy = false;
    }
  }
  apply(store: Store, input: unknown) {
    const parsed = z
      .object({
        token: z.string(),
        candidateId: z.string(),
        fields: z
          .array(z.enum(['aircraft', 'registration', 'arrivalDate']))
          .min(1)
          .max(3),
        historicalConfirmed: z.boolean().default(false),
      })
      .safeParse(input);
    if (!parsed.success) throw new ValidationError('补全确认格式无效');
    const p = parsed.data,
      session = this.sessions.get(p.token);
    if (!session || session.expires < Date.now())
      throw new ValidationError('核查预览已过期，请重新查询');
    const candidate = session.preview.candidates.find((c) => c.id === p.candidateId);
    if (!candidate) throw new ValidationError('候选资料不存在');
    if (candidate.historicalReview && !p.historicalConfirmed)
      throw new ValidationError('请先核对历史机身身份再确认补全');
    const patch: Partial<Record<EnrichmentField, string>> = {};
    for (const field of p.fields)
      if (!session.preview.current[field] && candidate.fields[field])
        patch[field] = candidate.fields[field];
    if (!Object.keys(patch).length) throw new ValidationError('没有可填入的空缺字段');
    const evidence = `${candidate.source}; fetched ${session.preview.queriedAt}; ${candidate.details.ICAO24 || ''}${candidate.historicalReview ? '; identity reviewed by user' : ''}`;
    if (session.flightId)
      store.fillFlightDetails(session.flightId, session.updatedAt!, patch, evidence);
    this.sessions.delete(p.token);
    return { patch, enrichmentSource: evidence, saved: !!session.flightId };
  }
}
