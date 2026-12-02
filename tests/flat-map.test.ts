import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { geoEquirectangular } from 'd3-geo';
import { OrthographicCamera, Vector3 } from 'three';
import { meshArrays, type GlobeAssetManifest } from '../shared/globe-assets';
import { triangulateWorldPolygon } from '../scripts/prepare-world';
import { updateFlatCamera } from '../src/lib/flat-camera';
import { flatRouteSegments } from '../src/lib/flat-routes';
import { routeCurve } from '../src/lib/map-geometry';
import { mapBaseScale, zoomMap } from '../src/lib/map-navigation';
import {
  airportLandAsset,
  airportLandContains,
  airportLandHeaderBytes,
  airportLandMask,
  airportMapProjection,
} from '../shared/airport-map';
import {
  airportDotSpacing,
  airportMapScale,
  forEachAirportLandDot,
} from '../src/lib/airport-map-camera';

const landBytes = gunzipSync(readFileSync(`public/${airportLandAsset}`));
const land = airportLandMask(Uint8Array.from(landBytes).buffer);

it('keeps the offline land mask aligned with the airport projection and public source', () => {
  const hash = createHash('sha256').update(readFileSync('public/geo/countries.json')).digest('hex');
  expect(landBytes.subarray(0, airportLandHeaderBytes).toString('hex')).toBe(hash);
  const contains = (point: [number, number]) =>
    airportLandContains(land, ...airportMapProjection(point)!);
  for (const location of [
    [-100, 40],
    [83, 29],
    [25, -10],
    [134, -25],
  ] as [number, number][])
    expect(contains(location)).toBe(true);
  expect(contains([0, 0])).toBe(false);
  expect(contains([-140, 0])).toBe(false);
  expect(airportLandContains(land, 500, 500)).toBe(false);
});

it('draws more dots in the same land patch at higher zoom with a fixed screen interval', () => {
  const size = { width: 930, height: 490 };
  const [landX, landY] = airportMapProjection([-102, 40])!;
  const sample = (zoom: number) => {
    const scale = airportMapScale(size) * zoom;
    const extent = 1.85 * scale;
    const dots: [number, number][] = [];
    forEachAirportLandDot(
      land,
      size,
      scale,
      size.width / 2 - landX * scale,
      size.height / 2 - landY * scale,
      (x, y) => {
        if (Math.abs(x - size.width / 2) < extent && Math.abs(y - size.height / 2) < extent)
          dots.push([x, y]);
      },
    );
    return dots;
  };
  const smaller = sample(2);
  const larger = sample(4);
  expect(smaller.length).toBeGreaterThan(20);
  expect(larger.length).toBeGreaterThan(smaller.length * 3);
  for (const dots of [smaller, larger])
    expect(dots[1][0] - dots[0][0]).toBeCloseTo(airportDotSpacing(size));
});

describe('GPU flat map alignment', () => {
  it('keeps route endpoints, airport markers and geography aligned through off-center zoom and pan', () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const width = 1278,
      height = 608;
    const airports: [number, number][] = [
      [116.6, 40.08],
      [116.41, 39.51],
      [103.99, 1.36],
      [170, 20],
      [-175, -10],
    ];
    let view = { longitude: 100, panY: 0, zoom: 1 };
    for (const next of [1.25, 2.4, 12, 120, 1, 0.8]) {
      view = zoomMap(view, next, 150, -180, width, height);
      for (const verticalOffset of [0, 235, -317]) {
        const scale = mapBaseScale(width, height) * view.zoom;
        const panY = view.panY + verticalOffset;
        updateFlatCamera(camera, { width, height, scale, longitude: view.longitude, panY });
        const projection = geoEquirectangular()
          .rotate([-view.longitude, 0])
          .scale(scale)
          .translate([width / 2, height / 2 + panY]);
        for (let i = 1; i < airports.length; i++) {
          const segments = flatRouteSegments(routeCurve(airports[i - 1], airports[i]));
          for (const [offset, airport] of [
            [0, airports[i - 1]],
            [segments.length - 3, airports[i]],
          ] as const) {
            const vertex = new Vector3().fromArray(segments, offset);
            // Choose the same repeated world copy as the airport's normalized longitude.
            vertex.x +=
              Math.round(((view.longitude * Math.PI) / 180 - vertex.x) / (2 * Math.PI)) *
              2 *
              Math.PI;
            vertex.project(camera);
            const expected = projection(airport)!;
            expect(((vertex.x + 1) * width) / 2).toBeCloseTo(expected[0], 5);
            expect(((1 - vertex.y) * height) / 2).toBeCloseTo(expected[1], 5);
          }
        }
      }
    }
  });

  it('takes the short route across the dateline without a line across the whole world', () => {
    for (const [start, end] of [
      [
        [170, 20],
        [-175, 10],
      ],
      [
        [-175, 10],
        [170, 20],
      ],
    ] as [number, number][][]) {
      const segments = flatRouteSegments(routeCurve(start, end));
      for (let i = 0; i < segments.length; i += 6)
        expect(Math.abs(segments[i + 3] - segments[i])).toBeLessThan(0.1);
      expect(Math.abs(segments.at(-3)! - segments[0])).toBeLessThan(Math.PI / 6);
    }
  });

  it('preserves holes when triangulating a coastline', () => {
    const mesh = triangulateWorldPolygon([
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
      [
        [2, 2],
        [2, 4],
        [4, 4],
        [4, 2],
        [2, 2],
      ],
    ]);
    let area = 0;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = mesh.indices
        .slice(i, i + 3)
        .map((j) => mesh.positions.slice(j * 3, j * 3 + 2));
      area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    }
    expect(area / (Math.PI / 180) ** 2).toBeCloseTo(96, 8);
  });

  it('ships complete, current geographic buffers with valid triangle and border indices', () => {
    const manifest = JSON.parse(
      readFileSync('public/geo/world-manifest.json', 'utf8'),
    ) as GlobeAssetManifest;
    const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
    for (const source of ['countries', 'provinces'] as const)
      expect(manifest.sourceHashes[source]).toBe(hash(readFileSync(`public/geo/${source}.json`)));
    for (const part of [manifest.land, manifest.country, manifest.province]) {
      const packed = readFileSync(`public/geo/${part.file}`);
      expect(hash(packed)).toBe(part.sha256);
      const bytes = gunzipSync(packed);
      const { positions, indices } = meshArrays(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        part,
      );
      expect(positions.every(Number.isFinite)).toBe(true);
      expect(indices.every((i) => i < positions.length / 3)).toBe(true);
      expect(indices.length % (part === manifest.land ? 3 : 2)).toBe(0);
      if (part !== manifest.land) {
        let maxSpan = 0;
        for (let i = 0; i < indices.length; i += 2)
          maxSpan = Math.max(
            maxSpan,
            Math.abs(positions[indices[i] * 3] - positions[indices[i + 1] * 3]),
          );
        expect(maxSpan).toBeLessThanOrEqual(Math.PI + 1e-6);
      }
    }
  });
});
