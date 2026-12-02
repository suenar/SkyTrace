import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { geoStream } from 'd3-geo';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import {
  airportLandAsset,
  airportLandHeight,
  airportLandWidth,
  airportMapHeight,
  airportMapProjection,
  airportMapWidth,
} from '../shared/airport-map';

export async function prepareAirportLand(
  countries: FeatureCollection<Polygon | MultiPolygon>,
  sourceBytes: Uint8Array,
) {
  const land = Buffer.alloc((airportLandWidth * airportLandHeight) / 8);
  const rows = new Map<number, number[]>();
  let first: [number, number] | undefined;
  let previous: [number, number] | undefined;

  function addEdge([x0, y0]: [number, number], [x1, y1]: [number, number]) {
    if (y0 === y1) return;
    const from = Math.max(0, Math.ceil(Math.min(y0, y1) - 0.5));
    const to = Math.min(airportLandHeight, Math.ceil(Math.max(y0, y1) - 0.5));
    const slope = (x1 - x0) / (y1 - y0);
    for (let row = from; row < to; row++) {
      const x = x0 + (row + 0.5 - y0) * slope;
      const crossings = rows.get(row);
      if (crossings) crossings.push(x);
      else rows.set(row, [x]);
    }
  }

  geoStream(
    countries,
    airportMapProjection.stream({
      polygonStart() {},
      lineStart() {
        first = previous = undefined;
      },
      point(x, y) {
        const point: [number, number] = [
          (x / airportMapWidth + 0.5) * airportLandWidth,
          (y / airportMapHeight + 0.5) * airportLandHeight,
        ];
        if (previous) addEdge(previous, point);
        else first = point;
        previous = point;
      },
      lineEnd() {
        if (first && previous) addEdge(previous, first);
      },
      polygonEnd() {
        // Fill alternating spans per polygon to retain holes, then union them in the shared mask.
        for (const [row, crossings] of rows) {
          crossings.sort((a, b) => a - b);
          const rowStart = row * airportLandWidth;
          for (let i = 0; i + 1 < crossings.length; i += 2) {
            const start = rowStart + Math.max(0, Math.ceil(crossings[i] - 0.5));
            const end = rowStart + Math.min(airportLandWidth, Math.ceil(crossings[i + 1] - 0.5));
            for (let index = start; index < end; index++) land[index >> 3] |= 1 << (index & 7);
          }
        }
        rows.clear();
      },
    }),
  );
  const sourceHash = createHash('sha256').update(sourceBytes).digest();
  await writeFile(
    `public/${airportLandAsset}`,
    gzipSync(Buffer.concat([sourceHash, land]), { level: 9 }),
  );
}
