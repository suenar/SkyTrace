import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { Store } from '../server/database';
import { dashboard, parseFilters } from '../server/analytics';
import { commitImport, exportFlights, previewImport } from '../server/import-export';
import { flightTime } from '../server/time';
import { historicalAirport } from '../server/airport-history';
import { matchAircraft } from '../server/enrichment';
import type { FlightInput } from '../shared/types';
const XLSX = createRequire(import.meta.url)('xlsx') as typeof import('xlsx');
let store: Store;
beforeEach(() => {
  store = new Store(':memory:');
});
afterEach(() => store.close());
const flight = (overrides: Partial<FlightInput> = {}) => ({
  date: '2024-06-01',
  flightNumber: 'CA1234',
  airline: 'CA',
  origin: 'PEK',
  destination: 'HND',
  ...overrides,
});
function workbook(sheets: Record<string, unknown[][]>, format: 'xlsx' | 'xls' = 'xls') {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: format === 'xls' ? 'biff8' : 'xlsx' });
}
const headers = [
  '日期',
  '航空公司',
  '航班号',
  '出发城市',
  '出发时间',
  '到达城市',
  '到达时间',
  '里程数',
  '客票号',
  '客票状态',
];
describe('persistent record rules', () => {
  it('normalizes IATA/ICAO/name aliases and enforces the composite key', () => {
    const a = store.create(
      flight({ flightNumber: ' ca 1234 ', origin: 'ZBAA', destination: '东京羽田' }),
    );
    expect(a.origin).toBe('PEK');
    expect(a.airline).toBe('CA');
    expect(a.airlineId).toBe('air-china');
    expect(() => store.create(flight())).toThrow('已存在');
    expect(store.create(flight({ date: '2024-06-02' })).id).not.toBe(a.id);
  });
  it('rejects invalid calendar dates, airports and conflicting updates', () => {
    expect(() => store.create(flight({ date: '2024-02-30' }))).toThrow('日期');
    expect(() => store.create(flight({ origin: 'ZZZ' }))).toThrow('未知机场');
    const a = store.create(flight()),
      b = store.create(flight({ date: '2024-06-02' }));
    expect(() => store.update(b.id, flight())).toThrow('已存在');
    expect(store.get(b.id).date).toBe('2024-06-02');
    store.delete(a.id);
    expect(() => store.get(a.id)).toThrow('找不到');
  });
  it('separates relocated airport sites and keeps renamed sites together', () => {
    const old = store.create(flight({ date: '2021-08-11', destination: 'TAO' }));
    const next = store.create(flight({ date: '2021-08-12', destination: 'TAO' }));
    expect(old.destinationAirport.siteId).not.toBe(next.destinationAirport.siteId);
    expect(old.destinationAirport.lng).not.toBe(next.destinationAirport.lng);
    expect(dashboard(store.all(), {}).routes).toHaveLength(2);
    const urc = store.airports.get('URC')!;
    expect(historicalAirport(urc, '2024-01-01').nameZh).toBe('乌鲁木齐地窝堡');
    expect(historicalAirport(urc, '2026-01-01').nameZh).toBe('乌鲁木齐天山');
    expect(historicalAirport(urc, '2024-01-01').siteId).toBe(
      historicalAirport(urc, '2026-01-01').siteId,
    );
    store.airports.get('TAO')!.lat = 0;
    expect(store.get(next.id).destinationAirport.lat).not.toBe(0);
  });
  it('rolls back a failed transaction', () => {
    expect(() =>
      store.transaction(() => {
        store.create(flight());
        throw new Error('rollback');
      }),
    ).toThrow('rollback');
    expect(store.all()).toHaveLength(0);
  });
});
describe('import/export', () => {
  it('reads itinerary sheets, excludes invalid tickets and skips duplicates', () => {
    const row = [
      '2024年6月1日',
      '中国国航',
      'CA1234',
      '北京首都',
      '15:10',
      '东京羽田',
      '19:35',
      '2113公里',
      '0123456789012',
      '已使用',
    ];
    const buffer = workbook({
      '已结束 2': [headers, row, row],
      '待出行 1': [
        headers,
        [
          '2027年1月1日',
          '中国国航',
          'CA1235',
          '北京首都',
          '09:00',
          '东京羽田',
          '13:00',
          '2113公里',
          '',
          '未使用',
        ],
      ],
      '无效票 1': [
        headers,
        ['', '中国国航', 'CAOPEN', '北京首都', '', '东京羽田', '', '', '', '已退票'],
      ],
    });
    const preview = previewImport(store, buffer, '行程.xls');
    expect(preview.counts).toEqual({ ready: 2, duplicate: 1, excluded: 1, invalid: 0 });
    expect(commitImport(store, preview).imported).toBe(2);
    expect(store.all().find((f) => f.status === 'completed')?.ticketNumber).toBe('0123456789012');
    expect(previewImport(store, buffer, 'again.xls').counts.ready).toBe(0);
    expect(dashboard(store.all(), { status: 'completed' }).summary.distanceKm).toBe(2113);
  });
  it('reports row errors without losing valid rows and catches stale previews', () => {
    const buffer = Buffer.from(
      '日期,航空公司,航班号,出发机场,到达机场\n2024-06-01,CA,CA1234,PEK,HND\n2024-02-30,CA,CA9999,PEK,HND\n',
    );
    const p = previewImport(store, buffer, 'flights.csv');
    expect(p.counts.invalid).toBe(1);
    expect(p.rows[1].row).toBe(3);
    store.create(flight());
    expect(commitImport(store, p)).toMatchObject({ imported: 0, duplicates: 1, invalid: 1 });
  });
  it('roundtrips English export headers without changing airline identity', () => {
    const f = store.create(flight());
    const buffer = exportFlights([f], 'xlsx', false, 'en');
    store.delete(f.id);
    const p = previewImport(store, buffer, 'english.xlsx');
    expect(p.counts.ready).toBe(1);
    expect(p.rows[0].flight).toMatchObject({ airline: 'CA', airlineId: 'air-china' });
  });
  it.each(['xlsx', 'xls', 'csv'] as const)(
    'roundtrips %s including Unicode and provenance',
    (format) => {
      const f = store.create(
        flight({
          departureTime: '15:10',
          arrivalTime: '19:35',
          notes: '=中文公式样式文本',
          aircraft: 'A320',
          registration: 'B-1234',
        }),
      );
      const buffer = exportFlights([f], format);
      store.delete(f.id);
      const p = previewImport(store, buffer, `roundtrip.${format}`);
      expect(p.counts.ready).toBe(1);
      expect(p.rows[0].flight).toMatchObject({
        notes: '=中文公式样式文本',
        aircraft: 'A320',
        durationMinutes: null,
      });
      commitImport(store, p);
      expect(store.all()[0].durationSource).toBe('inferred');
    },
  );
});
describe('time zones and DST', () => {
  const calc = (overrides: Partial<FlightInput>, origin = 'LHR', destination = 'PEK') => {
    const f = store.validate(
      flight({ origin, destination, departureTime: '12:00', arrivalTime: '06:00', ...overrides }),
    );
    return flightTime(f, store.airports.get(origin)!, store.airports.get(destination)!);
  };
  it('uses separate origin/destination wall clocks and handles overnight arrival', () => {
    expect(calc({ date: '2024-01-01', arrivalDate: '2024-01-02' }).durationMinutes).toBe(600);
    expect(calc({ date: '2024-07-01', arrivalDate: '2024-07-02' }).durationMinutes).toBe(660);
    expect(calc({ date: '2024-07-01' })).toMatchObject({
      durationSource: 'inferred',
      inferredArrivalDate: '2024-07-02',
      durationMinutes: 660,
    });
    expect(
      calc({ date: '2024-06-01', departureTime: '15:10', arrivalTime: '19:35' }, 'PEK', 'HND')
        .durationMinutes,
    ).toBe(205);
  });
  it('rejects nonexistent spring and repeated autumn DST times', () => {
    expect(calc({ date: '2024-03-10', departureTime: '02:30' }, 'JFK').durationSource).toBe(
      'unknown',
    );
    expect(calc({ date: '2024-11-03', departureTime: '01:30' }, 'JFK').durationSource).toBe(
      'unknown',
    );
  });
  it('handles date-line crossings without UTC calendar drift', () => {
    const result = calc(
      { date: '2024-07-02', departureTime: '00:30', arrivalTime: '18:00' },
      'HND',
      'LAX',
    );
    expect(result).toMatchObject({ inferredArrivalDate: '2024-07-01', durationMinutes: 570 });
    expect(store.airports.get('URC')!.timezone).toBe('Asia/Shanghai');
  });
});
describe('shared filtering and analytics', () => {
  it('uses one intersection for records, routes and stats, retaining route direction', () => {
    store.create(flight({ distanceKm: 2113 }));
    store.create(flight({ date: '2024-06-02', distanceKm: 2113 }));
    store.create(
      flight({ flightNumber: 'CA1235', origin: 'HND', destination: 'PEK', distanceKm: 2113 }),
    );
    store.create(flight({ date: '2024-07-01', status: 'planned' }));
    const result = dashboard(store.all(), {
      status: 'completed',
      country: 'JP',
      airline: 'air-china',
      from: '2024-06-02',
    });
    expect(result.flights).toHaveLength(1);
    expect(result.routes[0].count).toBe(1);
    expect(result.summary.distanceKm).toBe(2113);
    expect(result.summary.breakdowns.country[0].percent).toBe(100);
    expect(dashboard(store.all(), { status: 'completed' }).routes).toHaveLength(2);
    expect(() => parseFilters({ from: '2024-07-01', to: '2024-06-01' })).toThrow('开始日期');
  });
  it('keeps unknown aircraft and historical alliance membership honest', () => {
    expect(store.create(flight({ airline: 'CZ', date: '2018-05-01' })).alliance).toBe('天合联盟');
    expect(store.create(flight({ airline: 'CZ', date: '2024-05-01' })).alliance).toBe('无联盟');
    expect(dashboard(store.all(), {}).summary.breakdowns.aircraft[0]).toMatchObject({
      label: '未知',
      percent: 100,
    });
  });
});
describe('optional API matching', () => {
  const payload = {
    number: 'CA 1234',
    departure: { airport: { iata: 'PEK' }, scheduledTime: { local: '2024-06-01 10:00+08:00' } },
    arrival: { airport: { iata: 'HND' } },
    aircraft: { reg: 'B-1234', model: 'Airbus A320' },
  };
  it('only accepts a unique exact date/number/airport match', () => {
    const f = store.validate(flight());
    expect(matchAircraft([payload], f)).toEqual({
      aircraft: 'Airbus A320',
      registration: 'B-1234',
      arrivalDate: '',
    });
    expect(matchAircraft([payload, payload], f)).toBeNull();
    expect(matchAircraft([{ ...payload, number: 'CA9999' }], f)).toBeNull();
    expect(
      matchAircraft(
        [{ ...payload, departure: { ...payload.departure, airport: { iata: 'PKX' } } }],
        f,
      ),
    ).toBeNull();
    expect(
      matchAircraft(
        [
          {
            ...payload,
            departure: { ...payload.departure, scheduledTime: { local: '2024-06-02' } },
          },
        ],
        f,
      ),
    ).toBeNull();
  });
});
