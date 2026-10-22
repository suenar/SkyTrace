export const MIN_ZOOM = 0.8;
// About a 100–150 km vertical field of view: PEK and PKX fit together at the closest view.
export const MAX_ZOOM = 120;
export const GLOBE_ALTITUDE = 2.15;
export const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));

export function wheelZoom(
  zoom: number,
  delta: number,
  mode: number,
  height: number,
  pinch = false,
) {
  // Normalize line/page wheels to pixels; the same exponential gain serves both renderers.
  // Browsers encode trackpad pinch as Ctrl+wheel with much smaller deltas than scrolling.
  const pixels = delta * (mode === 1 ? 16 : mode === 2 ? height : 1) * (pinch ? 8 : 1);
  return clampZoom(zoom * Math.exp(-Math.max(-240, Math.min(240, pixels)) * 0.0015));
}

export const mapBaseScale = (width: number, height: number) =>
  Math.max(width, height * 2) / (2 * Math.PI * MIN_ZOOM);

export function clampMapPan(pan: number, zoom: number, width: number, height: number) {
  const halfWorld = (Math.PI * mapBaseScale(width, height) * zoom) / 2;
  const limit = Math.max(0, halfWorld - height / 2);
  return Math.max(-limit, Math.min(limit, pan));
}

export function zoomMap(
  view: { longitude: number; panY: number; zoom: number },
  next: number,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const zoom = clampZoom(next);
  return {
    zoom,
    longitude:
      view.longitude +
      ((x * 180) / Math.PI / mapBaseScale(width, height)) * (1 / view.zoom - 1 / zoom),
    panY: clampMapPan(y - ((y - view.panY) * zoom) / view.zoom, zoom, width, height),
  };
}

export function selectRouteKeys(keys: string[], key: string, additive: boolean) {
  if (!additive) return [key];
  return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
}
