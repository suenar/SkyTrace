import {
  Box3,
  Matrix4,
  Ray,
  Raycaster,
  Sphere,
  Vector2,
  Vector3,
  type Camera,
  type Intersection,
} from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { Route } from '../../shared/types';
import { routeAltitude, routeWidth } from './map-geometry';
import { GLOBE_ALTITUDE } from './map-navigation';

const radians = Math.PI / 180;
const raycaster = new Raycaster();
const pointer = new Vector2();
const hit = new Vector3();
const sphere = new Sphere(new Vector3(), 100);

/** Zoom anchors intersect only the globe, never every route, tile and decorative mesh. */
export function globeAnchor(
  camera: Camera,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 100,
) {
  camera.updateMatrixWorld();
  pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2);
  raycaster.setFromCamera(pointer, camera);
  sphere.radius = radius;
  if (!raycaster.ray.intersectSphere(sphere, hit)) return null;
  return {
    lat: Math.atan2(hit.y, Math.hypot(hit.x, hit.z)) / radians,
    lng: Math.atan2(hit.x, hit.z) / radians,
  };
}

export interface GlobeRoute {
  object: Line2;
  route: Route;
  directions: Float32Array;
  heights: Float32Array;
  altitude: number;
}

export function createGlobeRoute(path: { route: Route; coordinates: number[][] }): GlobeRoute {
  // Densify once. Close views need short chords, but no trigonometry or buffer allocation on zoom.
  const samples: number[][] = [];
  for (let i = 1; i < path.coordinates.length; i++) {
    const a = path.coordinates[i - 1],
      b = path.coordinates[i];
    const dlng = ((b[0] - a[0] + 540) % 360) - 180;
    const steps = Math.max(1, Math.ceil(Math.hypot(dlng, b[1] - a[1]) / 0.12));
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      samples.push([a[0] + dlng * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  samples.push(path.coordinates[path.coordinates.length - 1]);
  const directions = new Float32Array(samples.length * 3);
  const heights = new Float32Array(samples.length);
  samples.forEach(([lng, lat, height], i) => {
    directions.set(
      [
        Math.cos(lat * radians) * Math.sin(lng * radians),
        Math.sin(lat * radians),
        Math.cos(lat * radians) * Math.cos(lng * radians),
      ],
      i * 3,
    );
    heights[i] = height;
  });
  const geometry = new LineGeometry();
  geometry.setPositions(directions);
  // Bound the full flattening envelope once. A globe-sized bound would test every segment
  // of every route on each hover frame, even when the pointer is far from that route.
  const bounds = new Box3();
  const vertex = new Vector3();
  for (let i = 0; i < heights.length; i++) {
    for (const altitude of [0, GLOBE_ALTITUDE]) {
      vertex
        .fromArray(directions, i * 3)
        .multiplyScalar(100 * (1 + routeAltitude(heights[i], altitude)));
      bounds.expandByPoint(vertex);
    }
  }
  bounds.expandByScalar(0.001);
  geometry.boundingBox = bounds;
  geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
  const object = new Line2(geometry, new LineMaterial({ color: '#74d6c3', linewidth: 1 }));
  object.frustumCulled = false;
  const result = { object, route: path.route, directions, heights, altitude: NaN };
  updateGlobeRoute(result, GLOBE_ALTITUDE, 'weighted');
  const originalRaycast = object.raycast;
  const previousRay = new Ray();
  const previousCamera = new Matrix4();
  const previousProjection = new Matrix4();
  let previousVersion = -1,
    previousWidth = -1,
    previousResolution = '';
  let cachedHits: Intersection[] = [];
  object.raycast = function (ray, intersections) {
    const camera = ray.camera;
    const version = (
      geometry.getAttribute('instanceStart') as import('three').InterleavedBufferAttribute
    ).data.version;
    const resolution = `${object.material.resolution.x}:${object.material.resolution.y}`;
    // The renderer asks for hover hits every frame, even with a stationary pointer/camera.
    if (
      camera &&
      (version !== previousVersion ||
        previousWidth !== object.material.linewidth ||
        resolution !== previousResolution ||
        !previousRay.equals(ray.ray) ||
        !previousCamera.equals(camera.matrixWorld) ||
        !previousProjection.equals(camera.projectionMatrix))
    ) {
      cachedHits = [];
      originalRaycast.call(this, ray, cachedHits);
      previousVersion = version;
      previousWidth = object.material.linewidth;
      previousResolution = resolution;
      previousRay.copy(ray.ray);
      previousCamera.copy(camera.matrixWorld);
      previousProjection.copy(camera.projectionMatrix);
    }
    if (camera)
      intersections.push(
        ...cachedHits.filter((hit) => hit.distance >= ray.near && hit.distance <= ray.far),
      );
  };
  return result;
}

export function updateGlobeRoute(line: GlobeRoute, altitude: number, mode: string) {
  line.object.material.linewidth = routeWidth(line.route.count, mode, GLOBE_ALTITUDE / altitude);
  if (Math.abs(line.altitude - altitude) < 1e-9) return;
  line.altitude = altitude;
  const attribute = line.object.geometry.getAttribute('instanceStart');
  // LineGeometry shares a six-float segment buffer between instanceStart and instanceEnd.
  const buffer = (attribute as import('three').InterleavedBufferAttribute).data;
  const positions = buffer.array;
  for (let i = 0; i < line.heights.length; i++) {
    const radius = 100 * (1 + routeAltitude(line.heights[i], altitude));
    for (let axis = 0; axis < 3; axis++) {
      const value = line.directions[i * 3 + axis] * radius;
      if (i < line.heights.length - 1) positions[i * 6 + axis] = value;
      if (i > 0) positions[(i - 1) * 6 + 3 + axis] = value;
    }
  }
  buffer.needsUpdate = true;
}
