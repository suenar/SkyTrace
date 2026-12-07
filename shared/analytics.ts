import type { Breakdown, Dashboard, Filters, Flight, Route } from './types';
import { airlineGroupKey, continentNames, countryName } from './display-data';

export function filterFlights(flights: Flight[], filters: Partial<Filters>) {
  return flights.filter((f) => {
    if ((filters.from && f.date < filters.from) || (filters.to && f.date > filters.to))
      return false;
    for (const key of ['alliance', 'origin', 'destination', 'status'] as const)
      if (filters[key] && f[key] !== filters[key]) return false;
    if (filters.airline && airlineGroupKey(f) !== filters.airline) return false;
    if (filters.aircraft && (f.aircraft || '未知') !== filters.aircraft) return false;
    // Country/continent filters describe the destination, not overflown territory.
    if (filters.country && f.destinationAirport.country !== filters.country) return false;
    if (filters.continent && f.destinationAirport.continent !== filters.continent) return false;
    if (
      filters.search &&
      ![
        f.flightNumber,
        f.airline,
        f.airlineIdentity.name,
        f.airlineIdentity.nameZh,
        f.origin,
        f.destination,
        f.originAirport.name,
        f.destinationAirport.name,
        f.originAirport.nameZh,
        f.destinationAirport.nameZh,
        f.aircraft,
        f.registration,
        f.notes,
      ]
        .join(' ')
        .toLowerCase()
        .includes(filters.search.toLowerCase())
    )
      return false;
    return true;
  });
}
function breakdown(values: string[]): Breakdown[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value || '未知', (counts.get(value || '未知') || 0) + 1);
  return rankedBreakdown(counts, values.length);
}

function rankedBreakdown(counts: Map<string, number>, total: number): Breakdown[] {
  return [...counts]
    .map(([label, count]) => ({
      label,
      count,
      percent: total ? (count / total) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function mainAircraftModel(aircraft: string) {
  const name = aircraft.trim().replace(/\s+/g, ' ');
  // Group explicit model prefixes only; keep unrecognized labels instead of guessing from ICAO codes.
  const airbus = /^Airbus (A\d{3})(?:neo|ceo)?(?=$|[\s-])/i.exec(name);
  if (airbus) return `Airbus ${airbus[1].toUpperCase()}`;
  const boeing = /^Boeing B?(\d{3})(?=$|[\s-]|MAX(?:\d{1,2})?(?=$|[\s-]))/i.exec(name);
  if (boeing) return `Boeing B${boeing[1]}`;
  const model =
    /^((?:ATR|Bombardier Dash|De Havilland Dash) \d+|(?:Embraer|COMAC|Bombardier|McDonnell Douglas|Sukhoi|Tupolev|Ilyushin) [A-Z]+[- ]?\d+)(?=$|[\s-])/i.exec(
      name,
    );
  return model?.[1] ?? aircraft.trim();
}

export function aircraftModelBreakdown(variants: Breakdown[]): Breakdown[] {
  const counts = new Map<string, number>();
  let total = 0;
  for (const { label, count } of variants) {
    const model = mainAircraftModel(label) || '未知';
    counts.set(model, (counts.get(model) || 0) + count);
    total += count;
  }
  return rankedBreakdown(counts, total);
}

export function dashboard(all: Flight[], filters: Partial<Filters>): Dashboard {
  const flights = filterFlights(all, filters);
  const routeMap = new Map<string, Route>();
  for (const f of flights) {
    const key = `${f.originAirport.siteId}-${f.destinationAirport.siteId}`;
    let route = routeMap.get(key);
    if (!route) {
      route = {
        key,
        origin: f.originAirport,
        destination: f.destinationAirport,
        count: 0,
        flights: [],
        distanceKm: 0,
      };
      routeMap.set(key, route);
    }
    route.count++;
    route.flights.push(f);
    route.distanceKm += f.distanceKm || 0;
  }
  const endpoints = flights.flatMap((f) => [f.originAirport, f.destinationAirport]);
  const aircraft = breakdown(flights.map((f) => f.aircraft));
  return {
    flights,
    total: all.length,
    routes: [...routeMap.values()].sort((a, b) => b.count - a.count),
    summary: {
      totalFlights: flights.length,
      distanceKm: Math.round(flights.reduce((s, f) => s + (f.distanceKm || 0), 0)),
      durationMinutes: flights.reduce((s, f) => s + (f.durationMinutes || 0), 0),
      knownDurationCount: flights.filter((f) => f.durationMinutes !== null).length,
      airports: new Set(endpoints.map((a) => a.siteId)).size,
      countries: new Set(endpoints.map((a) => a.country)).size,
      continents: new Set(endpoints.map((a) => a.continent)).size,
      routes: routeMap.size,
      estimatedDistanceCount: flights.filter((f) => f.distanceEstimated).length,
      breakdowns: {
        airline: breakdown(flights.map(airlineGroupKey)).map((b) => {
          const f = flights.find((f) => airlineGroupKey(f) === b.label)!;
          const a = f.airlineIdentity;
          return {
            ...b,
            key: b.label,
            label: a.resolved ? `${a.code} · ${a.nameZh}` : `${f.airline} · ${f.date} (待核对)`,
            labelEn: a.resolved ? `${a.code} · ${a.name}` : `${f.airline} · ${f.date} (unresolved)`,
          };
        }),
        aircraft,
        aircraftModel: aircraftModelBreakdown(aircraft),
        alliance: breakdown(flights.map((f) => f.alliance)),
        origin: breakdown(flights.map((f) => f.originAirport.siteId!)).map((b) => {
          const a = endpoints.find((a) => a.siteId === b.label)!;
          return {
            ...b,
            key: b.label,
            label: `${a.code} · ${a.nameZh || a.city}`,
            labelEn: `${a.code} · ${a.city || a.name}`,
          };
        }),
        destination: breakdown(flights.map((f) => f.destinationAirport.siteId!)).map((b) => {
          const a = endpoints.find((a) => a.siteId === b.label)!;
          return {
            ...b,
            key: b.label,
            label: `${a.code} · ${a.nameZh || a.city}`,
            labelEn: `${a.code} · ${a.city || a.name}`,
          };
        }),
        country: breakdown(flights.map((f) => f.destinationAirport.country)).map((b) => ({
          ...b,
          key: b.label,
          label: countryName(b.label),
          labelEn: new Intl.DisplayNames(['en'], { type: 'region' }).of(b.label),
        })),
        continent: breakdown(
          flights.map((f) => continentNames[f.destinationAirport.continent] || '未知'),
        ),
      },
      years: breakdown(flights.map((f) => f.date.slice(0, 4))).sort((a, b) =>
        a.label.localeCompare(b.label),
      ),
    },
  };
}
