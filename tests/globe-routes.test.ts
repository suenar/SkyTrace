import { describe, expect, it } from 'vitest';
import { InterleavedBufferAttribute, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { createGlobeRoute, globeAnchor, updateGlobeRoute } from '../src/lib/globe-routes';
import { routeCurve, SURFACE_ALTITUDE } from '../src/lib/map-geometry';
import { GLOBE_ALTITUDE, MAX_ZOOM } from '../src/lib/map-navigation';
import { dashboard } from '../shared/analytics';
import { demoApi, demoFlights } from '../src/demo/api';

const route = dashboard(demoFlights, {}).routes[0];
const position = (lng: number, lat: number) =>
  new Vector3().setFromSphericalCoords(
    100 * (1 + SURFACE_ALTITUDE),
    ((90 - lat) * Math.PI) / 180,
    (lng * Math.PI) / 180,
  );

describe('persistent globe routes', () => {
  it('preserves endpoint positions and buffers from world view to maximum zoom', () => {
    const line = createGlobeRoute({ route, coordinates: routeCurve([170, 45], [-175, 38]) });
    const geometry = line.object.geometry;
    const attribute = geometry.getAttribute('instanceStart') as InterleavedBufferAttribute;
    const buffer = attribute.data;
    const array = buffer.array;
    for (const altitude of [2.15, 0.5, 0.05, GLOBE_ALTITUDE / MAX_ZOOM, 2.15]) {
      updateGlobeRoute(line, altitude, 'individual');
      expect(attribute.data).toBe(buffer);
      expect(attribute.data.array).toBe(array);
      expect(
        new Vector3(...Array.from(array.slice(0, 3))).distanceTo(position(170, 45)),
      ).toBeLessThan(0.00002);
      expect(
        new Vector3(...Array.from(array.slice(-3))).distanceTo(position(-175, 38)),
      ).toBeLessThan(0.00002);
      expect(Array.from(array).every(Number.isFinite)).toBe(true);
      for (let i = 0; i < line.heights.length; i++) {
        const r = new Vector3(
          ...Array.from(
            array.slice(Math.min(i * 6, array.length - 3), Math.min(i * 6, array.length - 3) + 3),
          ),
        ).length();
        expect(r).toBeGreaterThan(100);
        expect(r).toBeLessThan(100 * (1 + altitude));
      }
    }
    line.object.geometry.dispose();
    line.object.material.dispose();
  });
  it('anchors the pointer directly on the sphere at both zoom limits and misses empty space', () => {
    const camera = new PerspectiveCamera(50, 1, 0.01, 1000);
    for (const altitude of [2.15, GLOBE_ALTITUDE / MAX_ZOOM]) {
      camera.position.set(0, 0, 100 * (1 + altitude));
      camera.lookAt(0, 0, 0);
      expect(globeAnchor(camera, 400, 400, 800, 800)).toEqual({ lat: 0, lng: 0 });
      const anchor = globeAnchor(camera, 440, 400, 800, 800)!;
      expect(anchor.lng).toBeGreaterThan(0);
      expect(Math.abs(anchor.lat)).toBeLessThan(1e-8);
    }
    camera.position.set(0, 0, 315);
    expect(globeAnchor(camera, 0, 0, 800, 800)).toBeNull();
  });
  it('picks a route after in-place vertex updates', () => {
    const line = createGlobeRoute({ route, coordinates: routeCurve([-10, 0], [10, 0]) });
    const camera = new PerspectiveCamera(50, 1, 0.01, 1000);
    for (const altitude of [2.15, 0.05]) {
      updateGlobeRoute(line, altitude, 'uniform');
      line.object.material.resolution.set(800, 800);
      const attr = line.object.geometry.getAttribute('instanceStart');
      const target = new Vector3().fromBufferAttribute(attr, Math.floor(attr.count / 2));
      camera.position
        .copy(target)
        .normalize()
        .multiplyScalar(100 * (1 + altitude));
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(0, 0), camera);
      expect(ray.intersectObject(line.object).length).toBeGreaterThan(0);
    }
    line.object.geometry.dispose();
    line.object.material.dispose();
  });
});

describe('static demonstration', () => {
  it('uses the shared filtering and aggregation without private flight fields', () => {
    const result = demoApi('/api/dashboard?from=2024-01-01&to=2024-12-31&origin=PEK') as ReturnType<
      typeof dashboard
    >;
    expect(result.flights.length).toBeGreaterThan(0);
    expect(result.flights.every((f) => f.date.startsWith('2024') && f.origin === 'PEK')).toBe(true);
    expect(
      demoFlights.every(
        (f) =>
          f.notes.includes('Fictional') &&
          !f.ticketNumber &&
          !f.registration &&
          !f.enrichmentSource,
      ),
    ).toBe(true);
    expect(
      new Set(demoFlights.map((f) => `${f.date}-${f.flightNumber}-${f.origin}-${f.destination}`))
        .size,
    ).toBe(demoFlights.length);
  });
  it('rejects edits and credential endpoints instead of contacting a backend', () => {
    expect(() => demoApi('/api/flights', { method: 'POST' })).toThrow('read only');
    expect(() => demoApi('/api/settings')).toThrow('unavailable');
  });
});
