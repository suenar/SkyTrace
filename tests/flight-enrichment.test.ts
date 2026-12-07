import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Store } from '../server/database';
import { batchEnrichmentRecords } from '../shared/enrichment';
import { createApp } from '../server/app';
import { IntegrationSettings } from '../server/integration-settings';
import {
  FlightEnrichment,
  departureInstant,
  matchingOpenSkyFlights,
} from '../server/flight-enrichment';
import { validateFlight } from '../server/validation';
let store: Store;
beforeEach(() => {
  store = new Store(':memory:');
});
afterEach(() => store.close());
const sample = () => ({
  date: '2024-06-01',
  flightNumber: 'CA1234',
  airline: 'CA',
  origin: 'PEK',
  destination: 'HND',
  departureTime: '10:00',
  registration: 'B-1234',
});
const aircraft = (registration = 'B-1234') => ({
  response: {
    aircraft: {
      registration,
      type: '737-800',
      icao_type: 'B738',
      manufacturer: 'Boeing',
      mode_s: 'abcdef',
      registered_owner: 'Example operator',
    },
  },
});
const json = (data: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), { status, headers });
const settings = () => new IntegrationSettings(null, {});

it('lists eligible batch sources for completed flights with empty aircraft fields', () => {
  const recentDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const registered = store.create(sample());
  const unregistered = store.create({ ...sample(), date: recentDate, registration: '' });
  const complete = store.create({
    ...sample(),
    flightNumber: 'CA1235',
    aircraft: 'Boeing 737-800',
  });
  store.create({ ...sample(), flightNumber: 'CA1236', status: 'planned' });
  store.create({ ...sample(), flightNumber: 'CA1237', status: 'cancelled' });
  const options = batchEnrichmentRecords(store.all(), 2);
  expect(options.map(({ id, providers }) => ({ id, providers }))).toEqual([
    { id: unregistered.id, providers: ['opensky', 'aerodatabox'] },
    { id: registered.id, providers: ['adsbdb', 'opensky'] },
  ]);
  expect(options.some(({ id }) => id === complete.id)).toBe(false);
});

it('stores credentials with private permissions, redacts HTTP responses and rejects cross-site changes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'skytrace-settings-'));
  try {
    const config = new IntegrationSettings(join(root, 'private/settings.json'), {});
    const app = createApp(store, new FlightEnrichment(config));
    const saved = await request(app)
      .put('/api/integrations')
      .send({ openskyClientId: 'synthetic-client', openskyClientSecret: 'synthetic-secret' })
      .expect(200);
    expect(saved.body).toMatchObject({ opensky: true, adsbdb: true });
    expect(JSON.stringify(saved.body)).not.toContain('synthetic');
    expect(statSync(join(root, 'private/settings.json')).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(root, 'private/settings.json'), 'utf8')).toContain('synthetic-secret');
    await request(app)
      .put('/api/integrations')
      .set('Origin', 'https://example.com')
      .send({ clearOpenSky: true })
      .expect(403);
    await request(app).put('/api/integrations').send({ openskyClientId: 'incomplete' }).expect(400);
    await request(app)
      .put('/api/integrations')
      .send({ openskyClientId: '', openskyClientSecret: '' })
      .expect(200);
    expect(config.status().opensky).toBe(true);
    await request(app).put('/api/integrations').send({ clearOpenSky: true }).expect(200);
    expect(new IntegrationSettings(join(root, 'private/settings.json'), {}).status().opensky).toBe(
      false,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it('previews existing records, requires historical review, fills blanks only and preserves snapshots', async () => {
  const f = store.create(sample());
  const before = store.db.prepare('SELECT * FROM flights WHERE id=?').get(f.id)!;
  const fetcher = vi.fn().mockResolvedValue(json(aircraft()));
  const service = new FlightEnrichment(settings(), fetcher),
    app = createApp(store, service);
  const p = (
    await request(app)
      .post('/api/flight-enrichment/preview')
      .send({ provider: 'adsbdb', flightId: f.id })
      .expect(200)
  ).body;
  expect(store.get(f.id).aircraft).toBe('');
  expect(fetcher.mock.calls[0][0]).toBe('https://api.adsbdb.com/v0/aircraft/B-1234');
  const confirm = {
    token: p.token,
    candidateId: p.candidates[0].id,
    fields: ['aircraft', 'registration'],
  };
  await request(app).post('/api/flight-enrichment/apply').send(confirm).expect(400);
  const applied = await request(app)
    .post('/api/flight-enrichment/apply')
    .send({ ...confirm, historicalConfirmed: true })
    .expect(200);
  expect(applied.body.patch).toEqual({ aircraft: 'Boeing 737-800' });
  expect(store.get(f.id).registration).toBe('B-1234');
  const after = store.db.prepare('SELECT * FROM flights WHERE id=?').get(f.id)!;
  for (const k of [
    'date',
    'flightNumber',
    'origin',
    'destination',
    'originVersion',
    'destinationVersion',
    'airlineVersion',
    'durationMinutes',
  ])
    expect(after[k]).toEqual(before[k]);
  await request(app)
    .post('/api/flight-enrichment/apply')
    .send({ ...confirm, historicalConfirmed: true })
    .expect(400);
});
it('rejects a stale preview without overwriting a concurrently edited record', async () => {
  const f = store.create(sample()),
    service = new FlightEnrichment(settings(), vi.fn().mockResolvedValue(json(aircraft())));
  const p = await service.preview(store, { provider: 'adsbdb', flightId: f.id });
  store.update(f.id, { ...sample(), aircraft: 'Manually verified' });
  expect(() =>
    service.apply(store, {
      token: p.token,
      candidateId: p.candidates[0].id,
      fields: ['aircraft'],
      historicalConfirmed: true,
    }),
  ).toThrow(/重新核查/);
  expect(store.get(f.id).aircraft).toBe('Manually verified');
});
it('supports registration-only drafts without creating a flight and rejects mismatched aircraft IDs', async () => {
  const service = new FlightEnrichment(settings(), vi.fn().mockResolvedValue(json(aircraft())));
  const p = await service.preview(store, {
    provider: 'adsbdb',
    flight: { registration: 'B-1234' },
  });
  const applied = service.apply(store, {
    token: p.token,
    candidateId: p.candidates[0].id,
    fields: ['aircraft'],
    historicalConfirmed: true,
  });
  expect(applied).toMatchObject({ saved: false, patch: { aircraft: 'Boeing 737-800' } });
  expect(store.all()).toHaveLength(0);
  const mismatch = new FlightEnrichment(
    settings(),
    vi.fn().mockResolvedValue(json(aircraft('B-9999'))),
  );
  await expect(
    mismatch.preview(store, { provider: 'adsbdb', flight: { registration: 'B-1234' } }),
  ).rejects.toThrow('标识不匹配');
});
it('matches OpenSky by departure-local date, callsign, both airports and bounded observation time', () => {
  const f = validateFlight({
    ...sample(),
    date: '2024-06-01',
    origin: 'LAX',
    destination: 'IST',
    departureTime: '20:10',
  });
  const origin = store.airports.get('LAX')!,
    destination = store.airports.get('IST')!;
  const firstSeen = Date.parse('2024-06-02T03:40:00Z') / 1000;
  const row = {
    icao24: 'abcdef',
    callsign: 'CCA1234 ',
    firstSeen,
    lastSeen: firstSeen + 40000,
    estDepartureAirport: origin.icao!,
    estArrivalAirport: destination.icao!,
  };
  const context = { input: f, origin, destination };
  const result = matchingOpenSkyFlights(
    [
      row,
      { ...row, firstSeen: firstSeen + 86400, lastSeen: firstSeen + 125000 },
      { ...row, callsign: 'CCA1235' },
      { ...row, estDepartureAirport: null },
    ],
    context,
    'CCA1234',
  );
  expect(result).toEqual([row]);
  expect(() =>
    departureInstant({ ...f, date: '2024-11-03', departureTime: '01:30' }, origin),
  ).toThrow('歧义');
});
it('refreshes an expired OAuth token once, uses historical airports, and exposes only matching candidates', async () => {
  const f = store.create({ ...sample(), registration: '' });
  const c = settings();
  c.update({ openskyClientId: 'test', openskyClientSecret: 'secret' });
  const firstSeen = Date.parse('2024-06-01T02:30:00Z') / 1000;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(json({ access_token: 'token-a', expires_in: 1800 }))
    .mockResolvedValueOnce(json({}, 401))
    .mockResolvedValueOnce(json({ access_token: 'token-b', expires_in: 1800 }))
    .mockResolvedValueOnce(
      json(
        [
          {
            icao24: 'abcdef',
            callsign: 'CCA1234',
            firstSeen,
            lastSeen: firstSeen + 9000,
            estDepartureAirport: f.originAirport.icao,
            estArrivalAirport: f.destinationAirport.icao,
          },
        ],
        200,
        { 'x-rate-limit-remaining': '3900' },
      ),
    )
    .mockResolvedValueOnce(json(aircraft()));
  const service = new FlightEnrichment(c, fetcher);
  const p = await service.preview(store, {
    provider: 'opensky',
    flightId: f.id,
    callsign: 'CCA1234',
  });
  expect(p.candidates).toHaveLength(1);
  expect(p.remainingCredits).toBe(3900);
  expect(p.candidates[0].fields.registration).toBe('B-1234');
  expect(fetcher.mock.calls[3][1].headers.Authorization).toBe('Bearer token-b');
  expect(JSON.stringify(p)).not.toMatch(/token-a|token-b|secret/);
  expect(store.get(f.id).registration).toBe('');
});
it('returns a no-match preview for empty coverage and leaves records unchanged on quota failure', async () => {
  const f = store.create(sample()),
    c = settings();
  c.update({ openskyClientId: 'test', openskyClientSecret: 'secret' });
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(json({ access_token: 'token', expires_in: 1800 }))
    .mockResolvedValueOnce(json([], 404))
    .mockResolvedValueOnce(json({}, 429));
  const service = new FlightEnrichment(c, fetcher);
  expect(
    (await service.preview(store, { provider: 'opensky', flightId: f.id, callsign: 'CCA1234' }))
      .candidates,
  ).toEqual([]);
  await expect(
    service.preview(store, { provider: 'opensky', flightId: f.id, callsign: 'CCA1234' }),
  ).rejects.toThrow('配额');
  expect(store.get(f.id).aircraft).toBe('');
});
