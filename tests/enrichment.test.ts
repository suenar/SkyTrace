import { afterEach, expect, it, vi } from 'vitest';
import { enrichPreview, matchAircraft } from '../server/enrichment';
import { validateFlight } from '../server/validation';
import type { ImportPreview } from '../shared/types';
afterEach(() => vi.unstubAllEnvs());
const date = new Date().toISOString().slice(0, 10);
const flight = () =>
  validateFlight({
    date,
    flightNumber: 'CA1234',
    airline: 'CA',
    origin: 'PEK',
    destination: 'HND',
    departureTime: '10:00',
    arrivalTime: '14:00',
  });
const payload = () => ({
  number: 'CA 1234',
  departure: { airport: { iata: 'PEK' }, scheduledTime: { local: `${date} 10:00+08:00` } },
  arrival: { airport: { iata: 'HND' }, scheduledTime: { local: `${date} 14:00+09:00` } },
  aircraft: { model: 'Airbus A320', reg: 'B-1234' },
});
const preview = (): ImportPreview => ({
  token: 'test',
  filename: 'test.csv',
  counts: { ready: 1, invalid: 0, duplicate: 0, excluded: 0 },
  rows: [{ sheet: 'Flights', row: 2, state: 'ready', message: '已完成', flight: flight() }],
});
it('only supplements empty fields and avoids re-querying attempted rows', async () => {
  vi.stubEnv('AERODATABOX_API_KEY', 'test-only-key');
  const p = preview();
  p.rows[0].flight!.aircraft = 'Manually verified type';
  const attempted = new Set<number>();
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify([payload()]), { status: 200 }));
  await enrichPreview(p, attempted, fetcher);
  expect(p.rows[0].flight).toMatchObject({
    aircraft: 'Manually verified type',
    registration: 'B-1234',
    arrivalDate: date,
  });
  expect(p.rows[0].flight!.enrichmentSource).toContain('AeroDataBox');
  await expect(enrichPreview(p, attempted, fetcher)).rejects.toThrow('没有尚未查询');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('leaves original rows importable after quota and network failures', async () => {
  vi.stubEnv('AERODATABOX_API_KEY', 'test-only-key');
  const p = preview();
  await enrichPreview(p, new Set(), vi.fn().mockResolvedValue(new Response('', { status: 429 })));
  expect(p.rows[0].state).toBe('ready');
  expect(p.rows[0].flight?.registration).toBe('');
  expect(p.rows[0].message).toContain('已停止');
  const second = preview();
  await enrichPreview(second, new Set(), vi.fn().mockRejectedValue(new Error('network')));
  expect(second.rows[0].message).toContain('网络错误');
});
it('does not guess when the departure clock differs', () => {
  expect(matchAircraft([payload()], { ...flight(), departureTime: '11:00' })).toBeNull();
  expect(matchAircraft([payload()], { ...flight(), arrivalTime: '15:00' })?.arrivalDate).toBe('');
});
