import { airportLandContains, airportMapHeight, airportMapWidth } from '../../shared/airport-map';

type Viewport = { width: number; height: number };
type AirportMapView = { zoom: number; x: number; y: number };
export const initialAirportMapView: AirportMapView = { zoom: 1, x: 0, y: 0 };
export const maxAirportMapZoom = 32;

export function airportMapScale({ width, height }: Viewport) {
  return Math.max(0, Math.min((width - 32) / airportMapWidth, (height - 94) / airportMapHeight));
}

export function airportDotSpacing(size: Viewport) {
  return Math.min(8, Math.max(3, airportMapScale(size)));
}

export function forEachAirportLandDot(
  land: Uint8Array,
  size: Viewport,
  scale: number,
  centerX: number,
  centerY: number,
  visit: (x: number, y: number) => void,
) {
  if (scale <= 0) return;
  const spacing = airportDotSpacing(size);
  const firstColumn = Math.ceil(-centerX / spacing);
  const lastColumn = Math.floor((size.width - centerX) / spacing);
  const firstRow = Math.ceil(-centerY / spacing);
  const lastRow = Math.floor((size.height - centerY) / spacing);
  // Anchor the lattice to the map origin, but sample land at a constant screen spacing.
  for (let row = firstRow; row <= lastRow; row++) {
    const y = row * spacing;
    for (let column = firstColumn; column <= lastColumn; column++) {
      const x = column * spacing;
      if (airportLandContains(land, x / scale, y / scale)) visit(centerX + x, centerY + y);
    }
  }
}

export function clampAirportMapView(view: AirportMapView, size: Viewport): AirportMapView {
  const scale = airportMapScale(size) * view.zoom;
  const limitX = Math.max(0, (airportMapWidth * scale - size.width) / 2);
  const limitY = Math.max(0, (airportMapHeight * scale - size.height) / 2);
  return {
    zoom: view.zoom,
    x: limitX ? Math.max(-limitX, Math.min(limitX, view.x)) : 0,
    y: limitY ? Math.max(-limitY, Math.min(limitY, view.y)) : 0,
  };
}

export function zoomAirportMap(
  view: AirportMapView,
  next: number,
  anchorX: number,
  anchorY: number,
  size: Viewport,
) {
  const zoom = Math.max(1, Math.min(maxAirportMapZoom, next));
  const ratio = zoom / view.zoom;
  // Preserve the projected point under the pointer unless the map reaches a pan limit.
  return clampAirportMapView(
    {
      zoom,
      x: anchorX - (anchorX - view.x) * ratio,
      y: anchorY - (anchorY - view.y) * ratio,
    },
    size,
  );
}
