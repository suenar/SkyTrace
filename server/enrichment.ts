import { z } from 'zod';
import type { FlightInput, ImportPreview } from '../shared/types';
import { ValidationError } from './validation';

const movement = z.object({
  airport: z.object({ iata: z.string().optional() }),
  scheduledTime: z.object({ local: z.string().optional() }).optional(),
});
const responseSchema = z.array(
  z.object({
    number: z.string(),
    departure: movement,
    arrival: movement,
    aircraft: z
      .object({ model: z.string().nullable().optional(), reg: z.string().nullable().optional() })
      .optional(),
  }),
);
export function matchAircraft(
  payload: unknown,
  flight: FlightInput,
): { aircraft: string; registration: string; arrivalDate: string } | null {
  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) return null;
  const clock = (local?: string) => local?.match(/[T ](\d{2}:\d{2})/)?.[1] || '';
  const matches = parsed.data.filter(
    (f) =>
      f.number.replace(/\s/g, '').toUpperCase() === flight.flightNumber &&
      f.departure.airport.iata === flight.origin &&
      f.arrival.airport.iata === flight.destination &&
      f.departure.scheduledTime?.local?.slice(0, 10) === flight.date &&
      (!flight.departureTime || clock(f.departure.scheduledTime?.local) === flight.departureTime),
  );
  // A reused flight number, codeshare or multiple same-day candidates must never be guessed.
  if (matches.length !== 1) return null;
  const localArrival = matches[0].arrival.scheduledTime?.local;
  const arrivalDate =
    flight.arrivalTime && clock(localArrival) === flight.arrivalTime
      ? localArrival?.slice(0, 10) || ''
      : '';
  return {
    aircraft: matches[0].aircraft?.model?.slice(0, 100) || '',
    registration: matches[0].aircraft?.reg?.slice(0, 50) || '',
    arrivalDate,
  };
}
export function enrichmentStatus(config?: { aerodataboxKey: string; historyDays: number }) {
  const value = Number(process.env.AERODATABOX_HISTORY_DAYS || 180);
  return {
    configured: !!(config?.aerodataboxKey ?? process.env.AERODATABOX_API_KEY),
    provider: 'AeroDataBox (RapidAPI)',
    historyDays:
      config?.historyDays ??
      (Number.isFinite(value) ? Math.max(0, Math.min(365, Math.floor(value))) : 180),
  };
}
let busy = false;
export async function enrichPreview(
  preview: ImportPreview,
  attempted: Set<number>,
  fetcher: typeof fetch = fetch,
  config?: { aerodataboxKey: string; historyDays: number },
) {
  const status = enrichmentStatus(config);
  if (!status.configured)
    throw new ValidationError(
      '请在本地 .env 配置 AERODATABOX_API_KEY，并确认套餐额度和数据使用条款',
    );
  if (busy) throw new ValidationError('已有补全任务正在查询，请稍后再试');
  const cutoff = new Date(Date.now() - status.historyDays * 86400000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const candidates = preview.rows
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r, i }) =>
        r.state === 'ready' &&
        r.flight &&
        r.flight.status === 'completed' &&
        r.flight.date >= cutoff &&
        r.flight.date <= today &&
        (!r.flight.aircraft || !r.flight.registration || !r.flight.arrivalDate) &&
        !attempted.has(i),
    )
    .slice(0, 10);
  if (!candidates.length)
    throw new ValidationError(
      '没有尚未查询且在历史覆盖范围内的待导入记录。较早记录请手动补全或使用其他数据来源。',
    );
  busy = true;
  try {
    for (const [index, { r, i }] of candidates.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, 1100));
      attempted.add(i);
      const f = r.flight!;
      try {
        const url = `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(f.flightNumber)}/${f.date}?withAircraftImage=false&withLocation=false`;
        const response = await fetcher(url, {
          headers: {
            'X-RapidAPI-Key': config?.aerodataboxKey ?? process.env.AERODATABOX_API_KEY!,
            'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com',
          },
          signal: AbortSignal.timeout(12000),
        });
        if ([401, 403, 429].includes(response.status)) {
          r.message += ` · API 配额或权限受限 (${response.status})，本批已停止`;
          break;
        }
        if (response.status === 204 || response.status === 404) {
          r.message += ' · API 无匹配数据';
          continue;
        }
        if (!response.ok) {
          r.message += ` · API 暂不可用 (${response.status})`;
          continue;
        }
        const result = matchAircraft(await response.json(), f);
        if (!result) {
          r.message += ' · API 无唯一精确匹配';
          continue;
        }
        let changed = false;
        if (!f.aircraft && result.aircraft) {
          f.aircraft = result.aircraft;
          changed = true;
        }
        if (!f.registration && result.registration) {
          f.registration = result.registration;
          changed = true;
        }
        if (!f.arrivalDate && result.arrivalDate) {
          f.arrivalDate = result.arrivalDate;
          changed = true;
        }
        if (changed) {
          f.enrichmentSource = `AeroDataBox; fetched ${new Date().toISOString()}; ${f.date} ${f.flightNumber} ${f.origin}-${f.destination}`;
          r.message += ' · 已补全，请核对';
        } else r.message += ' · API 未提供缺失字段';
      } catch {
        r.message += ' · API 网络错误或超时，保留原始记录';
      }
    }
  } finally {
    busy = false;
  }
  return preview;
}
