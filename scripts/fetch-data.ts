import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { find } from 'geo-tz';
import { unzipSync } from 'fflate';
import { read } from 'shapefile';
import { prepareGlobe } from './prepare-globe';
import { prepareWorld } from './prepare-world';
const XLSX = createRequire(import.meta.url)('xlsx') as typeof import('xlsx');

const base = 'https://raw.githubusercontent.com/';
const sources = {
  airports: `${base}davidmegginson/ourairports-data/main/airports.csv`,
  countries: 'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip',
  provincesFull:
    'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces_lines.zip',
  satellite: 'https://svs.gsfc.nasa.gov/vis/a000000/a002900/a002915/bluemarble-2048.png',
};
await mkdir('public/geo', { recursive: true });
await mkdir('data', { recursive: true });
const provenance: object[] = [];
async function download(name: keyof typeof sources) {
  const mirror = sources[name]
    .replace('https://raw.githubusercontent.com/', 'https://fastly.jsdelivr.net/gh/')
    .replace('/main/', '@main/')
    .replace('/master/', '@master/');
  const response = await fetch(mirror, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  provenance.push({
    name,
    url: sources[name],
    ...(name === 'satellite'
      ? {
          sourcePage: 'https://svs.gsfc.nasa.gov/2915/',
          terms: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
          credit:
            'NASA/Goddard Space Flight Center Scientific Visualization Studio; Reto Stockli (NASA/GSFC) and NASA Earth Observatory',
        }
      : {}),
    retrieved: new Date().toISOString(),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
  return bytes;
}
// Five decimal places retain sub-metre coordinates without shipping floating-point noise.
const compactCoordinates = (_key: string, value: unknown) =>
  typeof value === 'number' ? Math.round(value * 1e5) / 1e5 : value;
const geometryOnly = process.argv.includes('--geometry-only');
const results = await Promise.allSettled([
  (async () => {
    if (geometryOnly) return;
    const bytes = await download('airports');
    const sheet = XLSX.read(bytes.toString('utf8'), { type: 'string', raw: true }).Sheets.Sheet1;
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);
    const airports = new Map<string, object>();
    // Prefer active scheduled airports when historical records reuse an IATA code.
    const priority = (a: Record<string, string>) =>
      (a.scheduled_service === 'yes' ? 10 : 0) +
      (a.type === 'large_airport' ? 3 : a.type === 'medium_airport' ? 2 : 1);
    for (const r of rows.sort((a, b) => priority(a) - priority(b))) {
      if (!/^[A-Z]{3}$/.test(r.iata_code)) continue;
      const lat = Number(r.latitude_deg),
        lng = Number(r.longitude_deg);
      airports.set(r.iata_code, {
        code: r.iata_code,
        icao: r.icao_code || r.gps_code,
        name: r.name,
        city: r.municipality || r.name,
        country: r.iso_country,
        continent: r.continent || 'NA',
        lat,
        lng,
        timezone: r.iso_country === 'CN' ? 'Asia/Shanghai' : find(lat, lng)[0] || '',
      });
    }
    await writeFile('data/airports.json', JSON.stringify([...airports.values()]));
    console.log(`Saved ${airports.size} airport records`);
  })(),
  (async () => {
    const files = unzipSync(await download('countries'));
    const filename = Object.keys(files).find((name) => name.endsWith('.shp'))!;
    const geo = await read(
      files[filename].buffer as ArrayBuffer,
      files[filename.replace('.shp', '.dbf')].buffer as ArrayBuffer,
    );
    // DBF fixed-width strings may retain NUL padding; it breaks ISO/name lookups.
    const clean = (value: unknown) =>
      String(value ?? '')
        .replaceAll('\0', '')
        .trim();
    for (const f of geo.features)
      f.properties = {
        name: clean(f.properties?.NAME_EN || f.properties?.NAME),
        continent: clean(f.properties?.CONTINENT),
        iso: clean(f.properties?.ISO_A2_EH || f.properties?.ISO_A2),
      };
    await writeFile('public/geo/countries.json', JSON.stringify(geo, compactCoordinates));
    console.log(`Saved ${geo.features.length} countries`);
  })(),
  (async () => {
    const files = unzipSync(await download('provincesFull'));
    const filename = Object.keys(files).find((name) => name.endsWith('.shp'))!;
    const geo = await read(files[filename].buffer as ArrayBuffer);
    // Preserve the full Natural Earth 1:10m geometry for close views.
    geo.features = geo.features.filter(
      (f) => f.geometry && ['LineString', 'MultiLineString'].includes(f.geometry.type),
    );
    for (const f of geo.features) {
      f.properties = {};
    }
    await writeFile('public/geo/provinces.json', JSON.stringify(geo, compactCoordinates));
    console.log(`Saved ${geo.features.length} administrative lines`);
  })(),
  (async () => {
    if (geometryOnly) return;
    await writeFile('public/geo/earth-blue-marble.png', await download('satellite'));
    console.log('Saved satellite texture');
  })(),
]);
const previous = JSON.parse(await readFile('data/sources.json', 'utf8').catch(() => '[]')) as {
  name: string;
}[];
const refreshed = new Set(provenance.map((p) => (p as { name: string }).name));
await writeFile(
  'data/sources.json',
  JSON.stringify([...previous.filter((p) => !refreshed.has(p.name)), ...provenance], null, 2) +
    '\n',
);
for (const result of results) if (result.status === 'rejected') console.error(result.reason);
if (results.some((r) => r.status === 'rejected')) process.exitCode = 1;
if (results[1].status === 'fulfilled' && results[2].status === 'fulfilled') {
  await prepareGlobe();
  await prepareWorld();
}
