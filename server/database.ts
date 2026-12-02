import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { airportAliases, airportSeeds, allianceFor } from './catalog';
import { ConflictError, NotFoundError, validateFlight, ValidationError } from './validation';
import type { Airport, Flight, FlightInput } from '../shared/types';
import { historicalAirport } from './airport-history';
import { flightTime } from './time';
import { airlineAssignments, airlineDisplayIdentity, resolveAirline } from './airline-history';
import type { EnrichmentField } from '../shared/enrichment';

const fields = [
  'date',
  'flightNumber',
  'airline',
  'airlineId',
  'origin',
  'destination',
  'departureTime',
  'arrivalTime',
  'arrivalDate',
  'durationMinutes',
  'distanceKm',
  'aircraft',
  'registration',
  'cabin',
  'seat',
  'ticketNumber',
  'ticketStatus',
  'status',
  'allianceOverride',
  'notes',
  'enrichmentSource',
] as const;
export function haversine(a: Airport, b: Airport) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, h))));
}
export class Store {
  db: DatabaseSync;
  airports: Map<string, Airport>;
  aliases: Map<string, string>;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    // Sync each committed WAL transaction so a successful save does not depend on shutdown.
    this.db
      .exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS airports (code TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS airport_aliases (alias TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES airports(code));
      CREATE TABLE IF NOT EXISTS flights (
        id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, flightNumber TEXT NOT NULL, airline TEXT NOT NULL,
        origin TEXT NOT NULL REFERENCES airports(code), destination TEXT NOT NULL REFERENCES airports(code),
        departureTime TEXT NOT NULL DEFAULT '', arrivalTime TEXT NOT NULL DEFAULT '', arrivalDate TEXT NOT NULL DEFAULT '', durationMinutes INTEGER, distanceKm REAL,
        aircraft TEXT NOT NULL DEFAULT '', registration TEXT NOT NULL DEFAULT '', cabin TEXT NOT NULL DEFAULT '', seat TEXT NOT NULL DEFAULT '',
        ticketNumber TEXT NOT NULL DEFAULT '', ticketStatus TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK(status IN ('completed','planned','cancelled')),
        allianceOverride TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', enrichmentSource TEXT NOT NULL DEFAULT '',
        originVersion TEXT NOT NULL, destinationVersion TEXT NOT NULL,
        createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        UNIQUE(date, flightNumber, origin, destination)
      );
      CREATE INDEX IF NOT EXISTS flights_date_status ON flights(status, date);
`);
    // Schema migrations are transactional; existing records receive immutable identity snapshots.
    this.transaction(() => {
      const columns = this.db
        .prepare('PRAGMA table_info(flights)')
        .all()
        .map((r) => r.name);
      if (!columns.includes('airlineId'))
        this.db.exec("ALTER TABLE flights ADD COLUMN airlineId TEXT NOT NULL DEFAULT ''");
      if (!columns.includes('airlineVersion'))
        this.db.exec("ALTER TABLE flights ADD COLUMN airlineVersion TEXT NOT NULL DEFAULT '{}'");
      this.db.exec(
        'CREATE TABLE IF NOT EXISTS airline_assignments (identity TEXT NOT NULL, code TEXT NOT NULL, validFrom TEXT NOT NULL, validTo TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(identity,code,validFrom))',
      );
      const insert = this.db.prepare(
        'INSERT OR REPLACE INTO airline_assignments VALUES (?,?,?,?,?)',
      );
      for (const a of airlineAssignments)
        insert.run(a.id, a.code, a.validFrom, a.validTo, JSON.stringify(a));
      for (const row of this.db
        .prepare("SELECT id,date,airline FROM flights WHERE airlineVersion='{}' OR airlineId=''")
        .all()) {
        const a = resolveAirline(row.airline as string, row.date as string);
        this.db
          .prepare('UPDATE flights SET airline=?,airlineId=?,airlineVersion=? WHERE id=?')
          .run(a.code || (row.airline as string), a.id, JSON.stringify(a), row.id as number);
      }
      this.db.exec('PRAGMA user_version=2');
    });
    const airportInsert = this.db.prepare('INSERT OR IGNORE INTO airports(code,data) VALUES (?,?)');
    const aliasInsert = this.db.prepare(
      'INSERT OR IGNORE INTO airport_aliases(alias,code) VALUES (?,?)',
    );
    this.transaction(() => {
      for (const airport of airportSeeds) airportInsert.run(airport.code, JSON.stringify(airport));
      for (const [alias, code] of Object.entries(airportAliases)) aliasInsert.run(alias, code);
    });
    this.airports = new Map();
    this.aliases = new Map();
    this.refreshCatalog();
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  refreshCatalog() {
    this.airports = new Map(
      this.db
        .prepare('SELECT data FROM airports')
        .all()
        .map((row) => {
          const a = JSON.parse(row.data as string) as Airport;
          return [a.code, a];
        }),
    );
    this.aliases = new Map(
      this.db
        .prepare('SELECT alias,code FROM airport_aliases')
        .all()
        .map((r) => [r.alias as string, r.code as string]),
    );
    for (const [alias, code] of this.aliases) {
      const a = this.airports.get(code);
      if (a && !a.nameZh) a.nameZh = alias;
    }
  }
  resolveAirport(input: string) {
    const normalized = input.trim();
    const code = normalized.toUpperCase();
    if (this.airports.has(code)) return code;
    if (this.aliases.has(normalized)) return this.aliases.get(normalized)!;
    const matches = [...this.airports.values()].filter(
      (a) => a.name.toLowerCase() === normalized.toLowerCase() || a.icao === code,
    );
    return matches.length === 1 ? matches[0].code : undefined;
  }
  addAlias(alias: string, code: string) {
    if (!alias.trim() || !this.airports.has(code))
      throw new ValidationError('别名不能为空，机场代码必须存在');
    this.db
      .prepare(
        'INSERT INTO airport_aliases(alias,code) VALUES (?,?) ON CONFLICT(alias) DO UPDATE SET code=excluded.code',
      )
      .run(alias.trim(), code);
    this.refreshCatalog();
  }
  validate(input: unknown) {
    if (input && typeof input === 'object') {
      const normalized = { ...input } as Record<string, unknown>;
      for (const key of ['origin', 'destination'])
        if (typeof normalized[key] === 'string')
          normalized[key] = this.resolveAirport(normalized[key] as string) || normalized[key];
      input = normalized;
    }
    const f = validateFlight(input);
    for (const key of ['origin', 'destination'] as const)
      if (!this.airports.has(f[key]))
        throw new ValidationError(`未知机场 ${f[key]}，请使用机场目录中的 IATA 代码`);
    const airline = resolveAirline(f.airline, f.date, f.airlineId);
    return { ...f, airline: airline.code || f.airline, airlineId: airline.id };
  }
  fillFlightDetails(
    id: number,
    expectedUpdatedAt: string,
    patch: Partial<Record<EnrichmentField, string>>,
    source: string,
  ) {
    return this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM flights WHERE id=?').get(id);
      if (!row) throw new NotFoundError('记录不存在');
      if (row.updatedAt !== expectedUpdatedAt) throw new ConflictError('记录已修改，请重新核查');
      const fields = (['aircraft', 'registration', 'arrivalDate'] as const).filter((k) => patch[k]);
      if (!fields.length || fields.some((k) => row[k]))
        throw new ConflictError('字段已填写，请重新核查');
      validateFlight({ ...row, ...patch });
      // Update only reviewed blank details. Do not recompute airport/company snapshots or inferred times.
      const evidence = [row.enrichmentSource, source].filter(Boolean).join(' | ').slice(-300);
      this.db
        .prepare(
          `UPDATE flights SET ${fields.map((k) => `${k}=?`).join(',')}, enrichmentSource=?, updatedAt=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`,
        )
        .run(...fields.map((k) => patch[k]!), evidence, id);
      return this.get(id);
    });
  }
  create(input: unknown) {
    const f = this.validate(input);
    try {
      const origin = historicalAirport(this.airports.get(f.origin)!, f.date);
      const arrival =
        f.arrivalDate ||
        flightTime(f, origin, this.airports.get(f.destination)!).inferredArrivalDate ||
        f.date;
      const destination = historicalAirport(this.airports.get(f.destination)!, arrival);
      const result = this.db
        .prepare(
          `INSERT INTO flights (${fields.join(',')},originVersion,destinationVersion,airlineVersion) VALUES (${fields.map(() => '?').join(',')},?,?,?)`,
        )
        .run(
          ...fields.map((k) => f[k]),
          JSON.stringify(origin),
          JSON.stringify(destination),
          JSON.stringify(resolveAirline(f.airline, f.date, f.airlineId)),
        );
      return this.get(Number(result.lastInsertRowid));
    } catch (error) {
      this.handleConstraint(error);
    }
  }
  update(id: number, input: unknown) {
    this.get(id);
    const f = this.validate(input);
    try {
      const origin = historicalAirport(this.airports.get(f.origin)!, f.date);
      const arrival =
        f.arrivalDate ||
        flightTime(f, origin, this.airports.get(f.destination)!).inferredArrivalDate ||
        f.date;
      const destination = historicalAirport(this.airports.get(f.destination)!, arrival);
      this.db
        .prepare(
          `UPDATE flights SET ${fields.map((k) => `${k}=?`).join(',')},originVersion=?,destinationVersion=?,airlineVersion=?, updatedAt=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`,
        )
        .run(
          ...fields.map((k) => f[k]),
          JSON.stringify(origin),
          JSON.stringify(destination),
          JSON.stringify(resolveAirline(f.airline, f.date, f.airlineId)),
          id,
        );
      return this.get(id);
    } catch (error) {
      this.handleConstraint(error);
    }
  }
  handleConstraint(error: unknown): never {
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed'))
      throw new ConflictError('已存在相同日期、航班号和起降机场的记录');
    throw error;
  }
  enrich(row: Record<string, unknown>): Flight {
    // Persisted snapshots keep historical locations stable when the public catalogue refreshes.
    const { originVersion, destinationVersion, airlineVersion, ...fields } = row;
    const airlineIdentity = airlineDisplayIdentity(
      JSON.parse(airlineVersion as string),
      row.date as string,
    );
    const originAirport = JSON.parse(originVersion as string) as Airport;
    const destinationAirport = JSON.parse(destinationVersion as string) as Airport;
    return {
      ...fields,
      airlineIdentity,
      originAirport,
      destinationAirport,
      ...flightTime(row as unknown as FlightInput, originAirport, destinationAirport),
      distanceKm: row.distanceKm ?? haversine(originAirport, destinationAirport),
      distanceEstimated: row.distanceKm === null,
      alliance:
        row.allianceOverride ||
        (!airlineIdentity.resolved
          ? '未知'
          : allianceFor(airlineIdentity.id, row.date as string, row.allianceOverride as string)),
    } as Flight;
  }
  all() {
    return this.db
      .prepare('SELECT * FROM flights ORDER BY date DESC, departureTime DESC, id DESC')
      .all()
      .map((row) => this.enrich(row));
  }
  get(id: number) {
    const row = this.db.prepare('SELECT * FROM flights WHERE id=?').get(id);
    if (!row) throw new NotFoundError('找不到此记录');
    return this.enrich(row);
  }
  delete(id: number) {
    this.get(id);
    this.db.prepare('DELETE FROM flights WHERE id=?').run(id);
  }
  close() {
    this.db.close();
  }
}
