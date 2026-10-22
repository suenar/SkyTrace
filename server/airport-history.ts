import { readFileSync } from 'node:fs';
import type { Airport } from '../shared/types';
export type AirportVersion = Partial<Airport> & {
  code: string;
  versionId: string;
  siteId: string;
  from: string;
  to: string;
  source: string;
};
export const airportHistory: AirportVersion[] = JSON.parse(
  readFileSync(new URL('../data/airport-history.json', import.meta.url), 'utf8'),
);
export function historicalAirport(
  airport: Airport,
  date: string,
  versions: AirportVersion[] = airportHistory,
): Airport {
  const matches = versions.filter((v) => v.code === airport.code && v.from <= date && date < v.to);
  if (matches.length > 1)
    throw new Error(`Overlapping airport history for ${airport.code} at ${date}`);
  const version: AirportVersion | undefined = matches[0];
  return version
    ? { ...airport, ...version }
    : { ...airport, siteId: airport.code, versionId: `${airport.code}-current` };
}
