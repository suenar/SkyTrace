import { describe, it, expect } from 'vitest';
import { geoEquirectangular } from 'd3-geo';
import {
  clampMapPan,
  GLOBE_ALTITUDE,
  MAX_ZOOM,
  MIN_ZOOM,
  mapBaseScale,
  wheelZoom,
  zoomMap,
  selectRouteKeys,
} from '../src/lib/map-navigation';
import { routeCurve, routeAltitude, SURFACE_ALTITUDE } from '../src/lib/map-geometry';
import {
  airportMapScale,
  clampAirportMapView,
  initialAirportMapView,
  maxAirportMapZoom,
  zoomAirportMap,
} from '../src/lib/airport-map-camera';
import { airportMapHeight, airportMapWidth } from '../shared/airport-map';

describe('map navigation invariants', () => {
  it('normalizes wheel units and compounds trackpad deltas equally for both views', () => {
    expect(wheelZoom(2, 3, 1, 600)).toBeCloseTo(wheelZoom(2, 48, 0, 600));
    expect(wheelZoom(2, 0.08, 2, 600)).toBeCloseTo(wheelZoom(2, 48, 0, 600));
    let trackpad = 2;
    for (let i = 0; i < 8; i++) trackpad = wheelZoom(trackpad, -6, 0, 600);
    const mouse = wheelZoom(2, -48, 0, 600);
    expect(trackpad).toBeCloseTo(mouse);
    const altitude = GLOBE_ALTITUDE / mouse;
    expect(GLOBE_ALTITUDE / altitude / 2).toBeCloseTo(mouse / 2);
    expect(wheelZoom(2, -6, 0, 600, true)).toBeCloseTo(mouse);
    expect(wheelZoom(2, -6, 0, 600, true)).toBeGreaterThan(wheelZoom(2, -6, 0, 600));
  });
  it('caps repeated wheel gestures before the camera enters any route arc', () => {
    let zoom = 1;
    for (let i = 0; i < 100; i++) zoom = wheelZoom(zoom, -2000, 0, 600);
    expect(zoom).toBe(MAX_ZOOM);
    for (const magnification of [1, 6, 30, MAX_ZOOM]) {
      const altitude = GLOBE_ALTITUDE / magnification;
      const points = routeCurve([0, 0], [179, 0], 9, 10);
      expect(routeAltitude(points[0][2], altitude)).toBe(SURFACE_ALTITUDE);
      for (const point of points)
        expect(routeAltitude(point[2], altitude)).toBeLessThan(altitude * 0.15);
    }
    // A 50° vertical field of view at this altitude spans roughly a metropolitan area.
    const visibleKm = 2 * 6371 * (GLOBE_ALTITUDE / MAX_ZOOM) * Math.tan((25 * Math.PI) / 180);
    expect(visibleKm).toBeGreaterThan(65);
    expect(visibleKm).toBeLessThan(150);
    for (let i = 0; i < 100; i++) zoom = wheelZoom(zoom, 2000, 0, 600);
    expect(zoom).toBe(MIN_ZOOM);
  });
  it.each([
    [1400, 600],
    [390, 700],
    [800, 800],
  ])('keeps both poles outside the viewport at every pan limit (%i × %i)', (width, height) => {
    for (const zoom of [MIN_ZOOM, 1, MAX_ZOOM]) {
      for (const desired of [-1e6, 0, 1e6]) {
        const y = clampMapPan(desired, zoom, width, height);
        const halfWorld = (Math.PI * mapBaseScale(width, height) * zoom) / 2;
        expect(height / 2 + y - halfWorld).toBeLessThanOrEqual(1e-6);
        expect(height / 2 + y + halfWorld).toBeGreaterThanOrEqual(height - 1e-6);
      }
    }
  });
  it('keeps the geographic point beneath the cursor fixed when zooming away from a polar clamp', () => {
    const width = 1200,
      height = 600,
      x = 150,
      y = -70;
    const before = { longitude: 100, panY: 20, zoom: 2 };
    const after = zoomMap(before, 3, x, y, width, height);
    const project = (v: typeof before) =>
      geoEquirectangular()
        .rotate([-v.longitude, 0])
        .scale(mapBaseScale(width, height) * v.zoom)
        .translate([width / 2, height / 2 + v.panY]);
    const geographic = project(before).invert!([width / 2 + x, height / 2 + y])!;
    const screen = project(after)(geographic)!;
    expect(screen[0]).toBeCloseTo(width / 2 + x);
    expect(screen[1]).toBeCloseTo(height / 2 + y);
  });
  it('replaces plain selections and toggles additive selections without duplicates', () => {
    let keys = selectRouteKeys([], 'A', false);
    keys = selectRouteKeys(keys, 'B', true);
    expect(keys).toEqual(['A', 'B']);
    expect(selectRouteKeys(keys, 'A', true)).toEqual(['B']);
    expect(selectRouteKeys(keys, 'B', false)).toEqual(['B']);
  });
  it('anchors Airport dots zoom and resets pan when the world fits the viewport', () => {
    const size = { width: 1180, height: 600 };
    const before = { zoom: 4, x: 20, y: -30 };
    const anchor = { x: 135, y: -62 };
    const after = zoomAirportMap(before, 6, anchor.x, anchor.y, size);
    expect((anchor.x - after.x) / after.zoom).toBeCloseTo((anchor.x - before.x) / before.zoom);
    expect((anchor.y - after.y) / after.zoom).toBeCloseTo((anchor.y - before.y) / before.zoom);
    expect(zoomAirportMap(after, 0.1, anchor.x, anchor.y, size)).toEqual(initialAirportMapView);
    expect(zoomAirportMap(after, 1000, anchor.x, anchor.y, size).zoom).toBe(maxAirportMapZoom);
  });
  it('keeps the Airport dots viewport within the projected world when dragged at close range', () => {
    const size = { width: 390, height: 285 };
    const zoom = 8;
    const view = clampAirportMapView({ zoom, x: 1e6, y: -1e6 }, size);
    const scale = airportMapScale(size) * zoom;
    expect(view.x).toBeCloseTo((airportMapWidth * scale - size.width) / 2);
    expect(view.y).toBeCloseTo(-(airportMapHeight * scale - size.height) / 2);
    expect(clampAirportMapView(view, { width: 0, height: 0 })).toEqual({ zoom, x: 0, y: 0 });
  });
});
