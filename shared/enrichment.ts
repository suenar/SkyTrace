export type EnrichmentProvider = 'opensky' | 'adsbdb' | 'aerodatabox';
export type EnrichmentField = 'aircraft' | 'registration' | 'arrivalDate';
export interface IntegrationStatus {
  opensky: boolean;
  aerodatabox: boolean;
  adsbdb: boolean;
  historyDays: number;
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
