import { Color } from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Route } from '../../shared/types';
import type { Coordinate } from './map-geometry';

export type FlatRoute = { route: Route; coordinates: Coordinate[] };
export function flatRouteSegments(coordinates: Coordinate[]) {
  const positions: number[] = [];
  let longitude = coordinates[0][0];
  const radians = Math.PI / 180;
  for (let i = 1; i < coordinates.length; i++) {
    const previous = longitude;
    // Unwrap adjacent longitudes so dateline routes remain short, then repeat the world in x.
    longitude += ((coordinates[i][0] - previous + 540) % 360) - 180;
    positions.push(
      previous * radians,
      coordinates[i - 1][1] * radians,
      0,
      longitude * radians,
      coordinates[i][1] * radians,
      0,
    );
  }
  return positions;
}

export function createFlatRouteBatches(
  routes: FlatRoute[],
  mode: string,
  selected: string[],
  color: (route: Route) => string,
) {
  const batches = new Map<
    string,
    { count: number; dim: boolean; positions: number[]; colors: number[] }
  >();
  for (const line of routes) {
    const count = mode === 'weighted' ? line.route.count : 1;
    const dim = selected.length > 0 && !selected.includes(line.route.key);
    const key = `${count}:${dim}`;
    if (!batches.has(key)) batches.set(key, { count, dim, positions: [], colors: [] });
    const batch = batches.get(key)!;
    const rgb = new Color(color(line.route));
    const positions = flatRouteSegments(line.coordinates);
    for (const p of positions) batch.positions.push(p);
    for (let i = 0; i < positions.length; i += 3) batch.colors.push(rgb.r, rgb.g, rgb.b);
  }
  // Batch equal-width routes; a busy map needs a handful of draws rather than one draw per flight.
  return [...batches.values()].map((batch) => {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(batch.positions);
    geometry.setColors(batch.colors);
    const material = new LineMaterial({
      vertexColors: true,
      transparent: true,
      opacity: batch.dim ? 0.15 : 0.85,
      depthTest: false,
      depthWrite: false,
    });
    const object = new LineSegments2(geometry, material);
    object.renderOrder = 3;
    object.raycast = () => {};
    return { count: batch.count, object };
  });
}
