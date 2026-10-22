export interface AirlineIdentity {
  id: string;
  code: string;
  name: string;
  nameZh: string;
  resolved: boolean;
  validFrom?: string;
  validTo?: string;
  remark?: string;
}
export type FlightStatus = 'completed' | 'planned' | 'cancelled';
export interface Airport {
  code: string;
  icao?: string;
  name: string;
  city: string;
  country: string;
  continent: string;
  lat: number;
  lng: number;
  nameZh?: string;
  timezone: string;
  siteId?: string;
  versionId?: string;
  remark?: string;
}
export interface FlightInput {
  date: string;
  flightNumber: string;
  airline: string;
  airlineId: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  arrivalDate: string;
  durationMinutes: number | null;
  distanceKm: number | null;
  aircraft: string;
  registration: string;
  cabin: string;
  seat: string;
  ticketNumber: string;
  ticketStatus: string;
  status: FlightStatus;
  allianceOverride: string;
  notes: string;
  enrichmentSource: string;
}
export interface Flight extends FlightInput {
  airlineIdentity: AirlineIdentity;
  id: number;
  createdAt: string;
  updatedAt: string;
  originAirport: Airport;
  destinationAirport: Airport;
  alliance: string;
  distanceEstimated: boolean;
  durationSource: 'manual' | 'timezone' | 'inferred' | 'unknown';
  inferredArrivalDate: string;
  timeWarning: string;
}
export interface Filters {
  from: string;
  to: string;
  airline: string;
  alliance: string;
  aircraft: string;
  origin: string;
  destination: string;
  country: string;
  continent: string;
  status: string;
  search: string;
}
export const defaultFilters: Filters = {
  from: '',
  to: '',
  airline: '',
  alliance: '',
  aircraft: '',
  origin: '',
  destination: '',
  country: '',
  continent: '',
  status: 'completed',
  search: '',
};
export interface Route {
  key: string;
  origin: Airport;
  destination: Airport;
  count: number;
  flights: Flight[];
  distanceKm: number;
}
export interface Breakdown {
  label: string;
  labelEn?: string;
  key?: string;
  count: number;
  percent: number;
}
export interface Summary {
  totalFlights: number;
  distanceKm: number;
  durationMinutes: number;
  knownDurationCount: number;
  airports: number;
  countries: number;
  continents: number;
  routes: number;
  estimatedDistanceCount: number;
  breakdowns: Record<string, Breakdown[]>;
  years: Breakdown[];
}
export interface Dashboard {
  flights: Flight[];
  routes: Route[];
  summary: Summary;
  total: number;
}
export interface ImportRow {
  sheet: string;
  row: number;
  state: 'ready' | 'duplicate' | 'invalid' | 'excluded';
  message: string;
  flight?: FlightInput;
}
export interface ImportPreview {
  token: string;
  filename: string;
  rows: ImportRow[];
  counts: Record<ImportRow['state'], number>;
}
