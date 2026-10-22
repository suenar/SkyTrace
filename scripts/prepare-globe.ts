import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { geoCentroid, geoDistance, geoInterpolate } from 'd3-geo';
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import type { GlobeAssetManifest, GlobeMeshPart } from '../shared/globe-assets';
import { SURFACE_ALTITUDE } from '../src/lib/map-geometry';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
async function saveMesh(
  name: string,
  positions: number[],
  indices: number[],
  groups: GlobeMeshPart['groups'] = [],
): Promise<GlobeMeshPart> {
  const bytes = Buffer.concat([
    Buffer.from(new Float32Array(positions).buffer),
    Buffer.from(new Uint32Array(indices).buffer),
  ]);
  const packed = gzipSync(bytes, { level: 9 });
  const file = `globe-${name}.bin.gz`;
  await writeFile(`public/geo/${file}`, packed);
  console.log(
    `${name}: ${positions.length / 3} vertices, ${indices.length} indices, ${packed.length} compressed bytes`,
  );
  return {
    positions: positions.length,
    indices: indices.length,
    groups,
    file,
    sha256: hash(packed),
    bytes: packed.length,
  };
}

async function saveLines(name: string, lines: number[][][]) {
  const positions: number[] = [],
    indices: number[] = [];
  const rad = Math.PI / 180,
    radius = 100 * (1 + SURFACE_ALTITUDE * 0.8);
  const add = ([lng, lat]: number[]) => {
    positions.push(
      radius * Math.cos(lat * rad) * Math.sin(lng * rad),
      radius * Math.sin(lat * rad),
      radius * Math.cos(lat * rad) * Math.cos(lng * rad),
    );
  };
  for (const line of lines) {
    if (line.length < 2) continue;
    add(line[0]);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1] as [number, number],
        b = line[i] as [number, number];
      const steps = Math.max(1, Math.ceil(geoDistance(a, b) / rad / 0.15));
      const at = steps > 1 ? geoInterpolate(a, b) : null;
      for (let j = 1; j <= steps; j++) {
        const previous = positions.length / 3 - 1;
        add(j === steps ? b : at!(j / steps));
        indices.push(previous, previous + 1);
      }
    }
  }
  return saveMesh(name, positions, indices);
}

export async function prepareGlobe() {
  const start = performance.now();
  // The geometry library probes window.THREE even in Node. Only its offline builder needs this shim.
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
  const { default: ConicPolygonGeometry } = await import('three-conic-polygon-geometry');
  const countryBytes = await readFile('public/geo/countries.json');
  const provinceBytes = await readFile('public/geo/provinces.json');
  const countries = JSON.parse(countryBytes.toString()) as FeatureCollection<
    Polygon | MultiPolygon
  >;
  const provinces = JSON.parse(provinceBytes.toString()) as FeatureCollection;
  const positions: number[] = [],
    indices: number[] = [],
    groups: GlobeMeshPart['groups'] = [];
  const continents = [
    ...new Set(countries.features.map((f) => String(f.properties?.continent || ''))),
  ];
  let sourcePolygons = 0;
  const triangulationStart = performance.now();
  for (const continent of continents) {
    const start = indices.length;
    for (const f of countries.features.filter((f) => f.properties?.continent === continent)) {
      const polygons =
        f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const polygon of polygons) {
        // Match the previous renderer's full-resolution cap tessellation; only its scheduling changes.
        const geometry = new ConicPolygonGeometry(polygon, 0, 100, false, true, false, 0.5);
        const offset = positions.length / 3;
        for (const n of geometry.getAttribute('position').array) positions.push(n * 1.00006);
        for (const i of geometry.index!.array) indices.push(i + offset);
        geometry.dispose();
        sourcePolygons++;
      }
    }
    groups.push({ start, count: indices.length - start, continent });
  }
  console.log(
    `Runtime tessellation removed: ${Math.round(performance.now() - triangulationStart)} ms; ${sourcePolygons} land meshes -> ${groups.length} draw groups`,
  );
  const land = await saveMesh('land', positions, indices, groups);
  const country = await saveLines(
    'country',
    countries.features.flatMap((f) =>
      f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat(),
    ),
  );
  const province = await saveLines(
    'province',
    provinces.features.flatMap((f) =>
      f.geometry.type === 'LineString'
        ? [f.geometry.coordinates]
        : f.geometry.type === 'MultiLineString'
          ? f.geometry.coordinates
          : [],
    ),
  );
  const manifest: GlobeAssetManifest = {
    version: 1,
    sourceHashes: { countries: hash(countryBytes), provinces: hash(provinceBytes) },
    land,
    country,
    province,
    sourcePolygons,
    labels: countries.features
      .filter((f) => f.properties?.name !== 'Antarctica')
      .map((f) => ({
        coordinates: geoCentroid(f),
        name: f.properties?.name || '',
        iso: f.properties?.iso,
      })),
  };
  await writeFile('public/geo/globe-manifest.json', JSON.stringify(manifest));
  console.log(`Prepared full-detail globe assets in ${Math.round(performance.now() - start)} ms`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await prepareGlobe();
