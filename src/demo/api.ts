import type { Airport, Flight, Filters } from '../../shared/types';
import { dashboard } from '../../shared/analytics';
import { continentNames, countryName } from '../../shared/display-data';
import { geoDistance } from 'd3-geo';
import airports from './airports.json';

const operators = [
  {
    id: 'demo-aurora',
    code: 'D1',
    name: 'Aurora Demo Air',
    nameZh: '极光演示航空',
    resolved: true,
  },
  {
    id: 'demo-meridian',
    code: 'D2',
    name: 'Meridian Demo Air',
    nameZh: '子午线演示航空',
    resolved: true,
  },
  {
    id: 'demo-horizon',
    code: 'D3',
    name: 'Horizon Demo Air',
    nameZh: '地平线演示航空',
    resolved: true,
  },
];
const pairs = [
  'PEK-PVG',
  'PEK-HKG',
  'PEK-HND',
  'PEK-SIN',
  'PKX-CAN',
  'PKX-IST',
  'PVG-ICN',
  'PVG-SFO',
  'HKG-BKK',
  'HKG-SYD',
  'SIN-DEL',
  'SIN-DXB',
  'SYD-AKL',
  'IST-CDG',
  'IST-LHR',
  'CDG-FRA',
  'LHR-JFK',
  'JFK-YVR',
  'SFO-YVR',
  'GRU-JFK',
  'DXB-NBO',
  'NBO-JNB',
  'CAI-IST',
  'FRA-PEK',
  'PEK-PKX',
  'SIN-PEK',
  'HND-PEK',
];
const aircraftVariants = [
  '',
  'Airbus A350-900',
  'Boeing 787-9',
  'Airbus A320neo',
  'Airbus A321-231',
  'Airbus A321neo',
  'Boeing 737-800',
  'Boeing B737 MAX8',
  'Airbus A320-214',
  'Airbus A350-1000',
  'Airbus A330-300',
  'Boeing 777-300ER',
];

// All itineraries/operators are fictional. Only airport geography comes from the public catalogue.
export const demoFlights: Flight[] = Array.from({ length: 108 }, (_, index): Flight => {
  const [origin, destination] = pairs[index % pairs.length].split('-');
  const originAirport = airports.find((a) => a.code === origin)! as Airport;
  const destinationAirport = airports.find((a) => a.code === destination)! as Airport;
  const airlineIdentity = operators[index % operators.length];
  const date = `${2023 + Math.floor(index / 36)}-${String(Math.floor((index % 36) / 3) + 1).padStart(2, '0')}-${String(4 + (index % 3) * 8).padStart(2, '0')}`;
  const distanceKm = Math.round(
    geoDistance(
      [originAirport.lng, originAirport.lat],
      [destinationAirport.lng, destinationAirport.lat],
    ) * 6371,
  );
  // Supply fictional durations for some sample flights to illustrate partial time coverage.
  const durationMinutes = index % 4 === 0 ? null : Math.round(25 + (distanceKm / 780) * 60);
  return {
    id: index + 1,
    date,
    flightNumber: `${airlineIdentity.code}${100 + (index % pairs.length)}`,
    airline: airlineIdentity.code,
    airlineId: airlineIdentity.id,
    airlineIdentity,
    origin,
    destination,
    originAirport,
    destinationAirport,
    departureTime: '',
    arrivalTime: '',
    arrivalDate: '',
    durationMinutes,
    distanceKm,
    aircraft: aircraftVariants[index % aircraftVariants.length],
    registration: '',
    cabin: '',
    seat: '',
    ticketNumber: '',
    ticketStatus: '',
    status: 'completed',
    alliance: '无联盟',
    allianceOverride: '',
    notes: 'Fictional demo flight / 虚构演示行程',
    enrichmentSource: '',
    createdAt: `${date}T00:00:00Z`,
    updatedAt: `${date}T00:00:00Z`,
    distanceEstimated: true,
    durationSource: durationMinutes === null ? 'unknown' : 'manual',
    inferredArrivalDate: '',
    timeWarning: '',
  };
}).sort((a, b) => b.date.localeCompare(a.date));

export function demoApi(path: string, options?: RequestInit) {
  // Fail closed: a static showcase must never fall through to a user's local backend.
  if (options?.method && options.method !== 'GET') throw new Error('Demo is read only');
  const url = new URL(path, 'https://demo.invalid');
  if (url.pathname === '/api/dashboard')
    return dashboard(demoFlights, Object.fromEntries(url.searchParams) as Partial<Filters>);
  if (url.pathname === '/api/options')
    return {
      airlines: operators.map((a) => ({
        value: a.id,
        label: `${a.code} · ${a.nameZh}`,
        labelEn: `${a.code} · ${a.name}`,
      })),
      alliances: ['无联盟'],
      aircraft: [...new Set(demoFlights.map((f) => f.aircraft).filter(Boolean))],
      airports,
      countries: [...new Set(airports.map((a) => a.country))].map((code) => ({
        code,
        name: countryName(code),
      })),
      continents: Object.entries(continentNames).map(([code, name]) => ({ code, name })),
      years: ['2025', '2024', '2023'],
    };
  throw new Error('This action is unavailable in the static demo');
}
