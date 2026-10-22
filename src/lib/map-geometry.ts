import { geoDistance, geoInterpolate } from 'd3-geo';
export type Coordinate = [number, number, number];
// Clear the tessellated land mesh without the kilometre-scale floating pins of older views.
export const SURFACE_ALTITUDE = 0.0001;
export function routeAltitude(height: number, cameraAltitude: number) {
  // Flatten schematic arcs near the surface before the camera can enter them.
  return (
    SURFACE_ALTITUDE + Math.max(0, height - 0.008) * Math.min(1, (cameraAltitude * 0.12) / 0.108)
  );
}
const rad = Math.PI / 180;
const vector = ([lng, lat]: number[]) => [
  Math.cos(lat * rad) * Math.cos(lng * rad),
  Math.cos(lat * rad) * Math.sin(lng * rad),
  Math.sin(lat * rad),
];
export function routeCurve(
  start: [number, number],
  end: [number, number],
  index = 0,
  count = 1,
): Coordinate[] {
  const angle = geoDistance(start, end),
    interpolate = geoInterpolate(start, end);
  const a = vector(start),
    b = vector(end);
  let normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let length = Math.hypot(...normal);
  if (length < 1e-8) {
    normal = [-a[1], a[0], 0];
    length = Math.hypot(...normal) || 1;
  }
  normal = normal.map((n) => n / length);
  // A spherical sideways bow stays continuous at the dateline and preserves both endpoints.
  const spread = count > 1 ? index / (count - 1) - 0.5 : 0;
  const bend = Math.min(angle * 0.13, 0.12) * (1 + spread * 1.5);
  const height = Math.min(0.09, angle * 0.065) * (1 + spread * 0.4);
  const steps = Math.max(96, Math.ceil((angle / rad) * 3));
  return Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0) return [...start, 0.008];
    if (i === steps) return [...end, 0.008];
    const t = i / steps,
      wave = Math.sin(Math.PI * t),
      p = vector(interpolate(t));
    const offset = bend * wave;
    const q = p.map((n, j) => n * Math.cos(offset) + normal[j] * Math.sin(offset));
    return [
      Math.atan2(q[1], q[0]) / rad,
      Math.atan2(q[2], Math.hypot(q[0], q[1])) / rad,
      0.008 + height * wave,
    ];
  });
}
export function routeWidth(count: number, mode: string, zoom: number) {
  // These are screen pixels, not tube diameters in world space. Zoom changes emphasis gently.
  const base =
    mode === 'weighted'
      ? Math.min(2.6, 0.75 + Math.log2(count + 1) * 0.32)
      : mode === 'individual'
        ? 0.72
        : 1.05;
  return base * Math.max(0.85, Math.min(1.25, 0.94 + Math.log2(Math.max(0.2, zoom)) * 0.11));
}
