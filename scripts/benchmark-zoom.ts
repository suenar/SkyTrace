import { performance } from 'node:perf_hooks';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { Vector3 } from 'three';
import { createGlobeRoute, updateGlobeRoute } from '../src/lib/globe-routes';
import { routeCurve, routeAltitude } from '../src/lib/map-geometry';
import { demoFlights } from '../src/demo/api';
import { dashboard } from '../shared/analytics';

// Synthetic workload only. CPU preparation cost, not browser frame rate or GPU timing.
const routes = dashboard(demoFlights, {}).routes;
const lines = Array.from({ length: 128 }, (_, i) => {
  const route = routes[i % routes.length];
  return createGlobeRoute({
    route,
    coordinates: routeCurve(
      [route.origin.lng, route.origin.lat],
      [route.destination.lng, route.destination.lat],
    ),
  });
});
const geo = new LineGeometry();
const iterations = 100;
function measure(rebuild: boolean) {
  const start = performance.now();
  for (let step = 0; step < iterations; step++) {
    const altitude = 2.15 * Math.exp(-step / 22);
    for (const line of lines) {
      if (rebuild) {
        // Reproduce the former path layer's coordinate/vector and GPU-buffer reconstruction.
        const points = Array.from(line.heights, (height, i) => {
          const x = line.directions[i * 3],
            y = line.directions[i * 3 + 1],
            z = line.directions[i * 3 + 2];
          const lng = Math.atan2(x, z),
            lat = Math.atan2(y, Math.hypot(x, z));
          const radius = 100 * (1 + routeAltitude(height, altitude));
          return new Vector3(
            radius * Math.cos(lat) * Math.sin(lng),
            radius * Math.sin(lat),
            radius * Math.cos(lat) * Math.cos(lng),
          );
        });
        geo.setPositions(points.flatMap((p) => p.toArray()));
      } else updateGlobeRoute(line, altitude, 'weighted');
    }
  }
  return (performance.now() - start) / iterations;
}
measure(false);
const previous = measure(true),
  current = measure(false);
console.log(
  JSON.stringify(
    {
      routes: lines.length,
      points: lines.reduce((n, l) => n + l.heights.length, 0),
      rebuildMsPerStep: +previous.toFixed(2),
      reuseMsPerStep: +current.toFixed(2),
      speedup: +(previous / current).toFixed(1),
    },
    null,
    2,
  ),
);
geo.dispose();
for (const line of lines) {
  line.object.geometry.dispose();
  line.object.material.dispose();
}
