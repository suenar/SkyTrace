import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  airlineDisplayIdentity,
  resolveAirline,
  type AirlineAssignment,
} from '../server/airline-history';
import { allianceFor } from '../server/catalog';
import { Store } from '../server/database';
const assignments: AirlineAssignment[] = [
  {
    id: 'operator-old',
    code: 'ZZ',
    name: 'Old operator',
    nameZh: '旧公司',
    aliases: [],
    validFrom: '2000-01-01',
    validTo: '2010-01-01',
  },
  {
    id: 'operator-new',
    code: 'ZZ',
    name: 'New operator',
    nameZh: '新公司',
    aliases: [],
    validFrom: '2015-01-01',
    validTo: '2030-01-01',
  },
];
describe('historical airline identities', () => {
  it('displays full company names for old aliases without rewriting saved identities', () => {
    const store = new Store(':memory:');
    try {
      const flight = store.create({
        date: '2024-01-01',
        flightNumber: 'CA1234',
        airline: '中国国航',
        origin: 'PEK',
        destination: 'HND',
      });
      const snapshot = { ...flight.airlineIdentity, nameZh: '中国国航' };
      store.db
        .prepare('UPDATE flights SET airlineVersion=? WHERE id=?')
        .run(JSON.stringify(snapshot), flight.id);
      expect(store.get(flight.id).airlineIdentity.nameZh).toBe('中国国际航空');
      expect(
        store.db.prepare('SELECT airlineVersion FROM flights WHERE id=?').get(flight.id)
          ?.airlineVersion,
      ).toBe(JSON.stringify(snapshot));
      expect(resolveAirline('中国国际航空股份有限公司', '2024-01-01').id).toBe('air-china');
      expect(
        airlineDisplayIdentity({ ...snapshot, id: 'retired-operator' }, '2024-01-01').nameZh,
      ).toBe('中国国航');
    } finally {
      store.close();
    }
  });
  it('resolves reused codes by date and leaves gaps unresolved', () => {
    expect(resolveAirline('ZZ', '2009-12-31', '', assignments).id).toBe('operator-old');
    expect(resolveAirline('ZZ', '2015-01-01', '', assignments).id).toBe('operator-new');
    expect(resolveAirline('ZZ', '2012-01-01', '', assignments).resolved).toBe(false);
  });
  it('does not guess overlapping codes or silently match a stale identity', () => {
    const overlap = { ...assignments[1], validFrom: '2005-01-01' };
    expect(resolveAirline('ZZ', '2008-01-01', '', [...assignments, overlap]).resolved).toBe(false);
    expect(resolveAirline('ZZ', '2020-01-01', 'operator-old', assignments).resolved).toBe(false);
    expect(resolveAirline('Old operator', '2008-01-01', '', [...assignments, overlap]).id).toBe(
      'operator-old',
    );
  });
  it('does not inherit alliance membership from a reused code', () => {
    expect(allianceFor('CA', '2024-01-01')).toBe('未知');
    expect(allianceFor('air-china', '2024-01-01')).toBe('星空联盟');
  });
  it('migrates v1 records transactionally and preserves identity snapshots across restarts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'skytrace-test-'));
    const path = join(dir, 'test.sqlite');
    let store = new Store(path);
    try {
      const flight = store.create({
        date: '2024-01-01',
        flightNumber: 'CA1234',
        airline: '中国国航',
        origin: 'PEK',
        destination: 'HND',
      });
      store.db.exec(
        "UPDATE flights SET airline='中国国航'; ALTER TABLE flights DROP COLUMN airlineId; ALTER TABLE flights DROP COLUMN airlineVersion; PRAGMA user_version=1;",
      );
      store.close();
      store = new Store(path);
      const migrated = store.get(flight.id);
      expect(migrated.airline).toBe('CA');
      expect(migrated.airlineId).toBe('air-china');
      expect(migrated.airlineIdentity.name).toBe('Air China');
      store.close();
      store = new Store(path);
      expect(store.get(flight.id).airlineIdentity).toEqual(migrated.airlineIdentity);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
