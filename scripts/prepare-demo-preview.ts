import { readFileSync, writeFileSync } from 'node:fs';
import { geoEquirectangular, geoPath } from 'd3-geo';
import type { FeatureCollection } from 'geojson';
import { dashboard } from '../shared/analytics';
import { version } from '../shared/version';
import { demoFlights } from '../src/demo/api';
import { routeCurve } from '../src/lib/map-geometry';

// A reproducible README illustration from the same synthetic fixtures as the live demo.
const data = dashboard(demoFlights, {});
const projection = geoEquirectangular().scale(165).translate([640, 420]);
const path = geoPath(projection);
const countries = JSON.parse(
  readFileSync('public/geo/countries.json', 'utf8'),
) as FeatureCollection;
const colors: Record<string, string> = {
  AS: '#70cdb9',
  EU: '#f1c37a',
  AF: '#bda5de',
  NA: '#90b7f2',
  SA: '#e5a6a6',
  OC: '#e4cc94',
};
// Subpixel simplification is confined to the README illustration, never the interactive map.
function simplify(value: unknown): unknown {
  if (!Array.isArray(value) || !value.length) return value;
  if (Array.isArray(value[0]) && typeof value[0][0] === 'number') {
    const ring = value as number[][];
    let last = ring[0];
    const reduced = ring.filter((p, i) => {
      if (i === 0 || i === ring.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.3) {
        last = p;
        return true;
      }
      return false;
    });
    return reduced.length >= 4
      ? reduced
      : ring.filter(
          (_, i) =>
            i === 0 ||
            i === Math.floor(ring.length / 3) ||
            i === Math.floor((ring.length * 2) / 3) ||
            i === ring.length - 1,
        );
  }
  return value.map(simplify);
}
for (const feature of countries.features)
  if (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon')
    feature.geometry.coordinates = simplify(
      feature.geometry.coordinates,
    ) as typeof feature.geometry.coordinates;
// Planar rings use even-odd filling, independent of spherical winding after illustration simplification.
const land = countries.features
  .map((f) => {
    if (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon') return '';
    const rings =
      f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
    const d = rings
      .map(
        (ring) =>
          'M' +
          ring
            .map((p) =>
              projection(p as [number, number])!
                .map((n) => n.toFixed(2))
                .join(','),
            )
            .join('L') +
          'Z',
      )
      .join('');
    return `<path d="${d}" fill-rule="evenodd"/>`;
  })
  .join('');
const routes = data.routes
  .map(
    (r) =>
      `<path d="${path({ type: 'LineString', coordinates: routeCurve([r.origin.lng, r.origin.lat], [r.destination.lng, r.destination.lat]) }) || ''}" stroke="${colors[r.destination.continent]}"/>`,
  )
  .join('');
const airports = [
  ...new Map(
    demoFlights.flatMap((f) => [f.originAirport, f.destinationAirport]).map((a) => [a.code, a]),
  ).values(),
];
const labelPositions: [number, number][] = [];
const dots = airports
  .map((a) => {
    const [x, y] = projection([a.lng, a.lat])!;
    const showLabel = !labelPositions.some(
      ([lx, ly]) => Math.abs(lx - x) < 32 && Math.abs(ly - y) < 13,
    );
    if (showLabel) labelPositions.push([x, y]);
    return `<circle cx="${x}" cy="${y}" r="3" fill="#d2f5e5"/>${showLabel ? `<text x="${x + 6}" y="${y - 6}" font-size="10" fill="#dce9e2">${a.code}</text>` : ''}`;
  })
  .join('');
writeFileSync(
  'docs/demo-preview.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="760" viewBox="0 0 1280 760" role="img" aria-label="SkyTrace synthetic demo preview"><rect width="1280" height="760" rx="16" fill="#101d24"/><g font-family="Arial,sans-serif"><text x="40" y="56" fill="#d8eee3" font-size="27" font-weight="700">skytrace</text><text x="1240" y="52" text-anchor="end" fill="#9cb4aa" font-size="13">v${version} · STATIC DEMO · FICTIONAL FLIGHTS</text><path d="M40 80H1240" stroke="#31473f"/>${[
    ['FLIGHTS', String(data.summary.totalFlights)],
    ['AIRPORTS', String(airports.length)],
    ['COUNTRIES', String(data.summary.countries)],
    ['ROUTES', String(data.routes.length)],
  ]
    .map(
      ([label, value], i) =>
        `<text x="${40 + i * 305}" y="115" fill="#9cb4aa" font-size="11">${label}</text><text x="${40 + i * 305}" y="157" fill="#d8eee3" font-size="32">${value}</text>`,
    )
    .join(
      '',
    )}<g fill="#203941" stroke="#3b535b" stroke-width=".4">${land}</g><g fill="none" stroke-width="1.2" opacity=".85">${routes}</g>${dots}<text x="40" y="720" fill="#9cb4aa" font-size="12">3D globe · World map · Airport dots · Statistics and flight timeline · 中文 / English</text><text x="1240" y="720" text-anchor="end" fill="#9cb4aa" font-size="11">Natural Earth · Public airport geography</text></g></svg>`,
);
