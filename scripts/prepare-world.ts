import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { ShapeUtils, Vector2 } from 'three';
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import type { GlobeMeshPart } from '../shared/globe-assets';
import { prepareAirportLand } from './prepare-airport-land';

const radians = Math.PI / 180;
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
  const file = `world-${name}.bin.gz`;
  await writeFile(`public/geo/${file}`, packed);
  console.log(`${name}: ${positions.length / 3} vertices, ${packed.length} compressed bytes`);
  return {
    positions: positions.length,
    indices: indices.length,
    groups,
    file,
    sha256: hash(packed),
    bytes: packed.length,
  };
}

function ringVertices(ring: number[][]) {
  const points = ring.map(([lng, lat]) => new Vector2(lng * radians, lat * radians));
  if (points.at(-1)?.equals(points[0])) points.pop();
  return points;
}

export function triangulateWorldPolygon(polygon: number[][][]) {
  const rings = polygon.map(ringVertices);
  // Earcut preserves every coastline vertex and polygon hole; no runtime SVG tessellation is needed.
  const faces = ShapeUtils.triangulateShape(rings[0], rings.slice(1));
  return { positions: rings.flat().flatMap((p) => [p.x, p.y, 0]), indices: faces.flat() };
}

async function saveLines(name: string, lines: number[][][]) {
  const positions: number[] = [],
    indices: number[] = [];
  for (const line of lines) {
    const offset = positions.length / 3;
    for (const [lng, lat] of line) positions.push(lng * radians, lat * radians, 0);
    for (let i = 1; i < line.length; i++) {
      // Source polygons are cut at the antimeridian; never draw a seam across the entire world.
      if (Math.abs(line[i][0] - line[i - 1][0]) <= 180) indices.push(offset + i - 1, offset + i);
    }
  }
  return saveMesh(name, positions, indices);
}

export async function prepareWorld() {
  const countryBytes = await readFile('public/geo/countries.json');
  const provinceBytes = await readFile('public/geo/provinces.json');
  const countries = JSON.parse(countryBytes.toString()) as FeatureCollection<
    Polygon | MultiPolygon
  >;
  const provinces = JSON.parse(provinceBytes.toString()) as FeatureCollection;
  const positions: number[] = [],
    indices: number[] = [],
    groups: GlobeMeshPart['groups'] = [];
  for (const continent of new Set(
    countries.features.map((f) => String(f.properties?.continent || '')),
  )) {
    const start = indices.length;
    for (const f of countries.features.filter((f) => f.properties?.continent === continent)) {
      for (const polygon of f.geometry.type === 'Polygon'
        ? [f.geometry.coordinates]
        : f.geometry.coordinates) {
        const mesh = triangulateWorldPolygon(polygon);
        const offset = positions.length / 3;
        for (const v of mesh.positions) positions.push(v);
        for (const i of mesh.indices) indices.push(offset + i);
      }
    }
    groups.push({ start, count: indices.length - start, continent });
  }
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
  await writeFile(
    'public/geo/world-manifest.json',
    JSON.stringify({
      version: 1,
      sourceHashes: { countries: hash(countryBytes), provinces: hash(provinceBytes) },
      land,
      country,
      province,
    }),
  );
  await prepareAirportLand(countries, countryBytes);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await prepareWorld();
