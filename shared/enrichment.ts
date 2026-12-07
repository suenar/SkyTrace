import type { Flight } from './types';

export type EnrichmentProvider = 'opensky' | 'adsbdb' | 'aerodatabox';
export type EnrichmentField = 'aircraft' | 'registration' | 'arrivalDate';
export interface IntegrationStatus {
  opensky: boolean;
  aerodatabox: boolean;
  adsbdb: boolean;
  historyDays: number;
}
export interface BatchEnrichmentRecord {
  id: number;
  date: string;
  flightNumber: string;
  origin: string;
  destination: string;
  providers: EnrichmentProvider[];
}
export const validRegistration = /^[A-Z0-9-]{3,20}$/i;
export const earliestAeroDataBoxDate = (days: number) =>
  new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

export function batchEnrichmentRecords(flights: Flight[], historyDays: number) {
  const earliestDate = earliestAeroDataBoxDate(historyDays);
  const records: BatchEnrichmentRecord[] = [];
  for (const flight of flights) {
    if (flight.status !== 'completed' || (flight.aircraft && flight.registration)) continue;
    const providers: EnrichmentProvider[] = [];
    if (!flight.aircraft && validRegistration.test(flight.registration.trim()))
      providers.push('adsbdb');
    // A batch cannot supply an individual callsign override.
    if (
      flight.originAirport.icao &&
      flight.destinationAirport.icao &&
      flight.airlineIdentity.resolved &&
      flight.flightNumber.startsWith(flight.airlineIdentity.code)
    )
      providers.push('opensky');
    if (flight.date >= earliestDate) providers.push('aerodatabox');
    if (!providers.length) continue;
    const { id, date, flightNumber, origin, destination } = flight;
    records.push({ id, date, flightNumber, origin, destination, providers });
  }
  return records;
}
export interface AircraftCandidate {
  id: string;
  source: string;
  fields: Partial<Record<EnrichmentField, string>>;
  details: Record<string, string>;
  warnings: string[];
  historicalReview: boolean;
}
export interface FlightEnrichmentPreview {
  token: string;
  provider: EnrichmentProvider;
  candidates: AircraftCandidate[];
  current: Record<EnrichmentField, string>;
  message: string;
  queriedAt: string;
  remainingCredits?: number;
}
