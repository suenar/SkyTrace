import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, Vector3 } from 'three';
import type { GlobeAssetManifest } from '../shared/globe-assets';
import { createGlobeLand, createGlobeBorder, raycastGlobeSphere } from '../src/lib/globe-geometry';

const manifest = JSON.parse(
  readFileSync('public/geo/globe-manifest.json', 'utf8'),
) as GlobeAssetManifest;
const start = performance.now();
const meshes = [manifest.land, manifest.country, manifest.province].map((part) => {
  const bytes = gunzipSync(readFileSync(`public/geo/${part.file}`));
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return part === manifest.land
    ? createGlobeLand({ part, buffer })
    : createGlobeBorder({ part, buffer });
});
console.log(
  `Read, decompress and construct all full-detail layers: ${(performance.now() - start).toFixed(1)} ms`,
);
const sphere = new Mesh(new SphereGeometry(100, 720, 360), new MeshBasicMaterial());
const ray = new Raycaster(new Vector3(0, 0, 300), new Vector3(0, 0, -1));
const benchmark = (runs: number) => {
  const begin = performance.now();
  for (let i = 0; i < runs; i++) ray.intersectObject(sphere);
  return (performance.now() - begin) / runs;
};
console.log(`Sphere triangle picking: ${benchmark(20).toFixed(3)} ms/query`);
sphere.raycast = raycastGlobeSphere;
console.log(`Analytic sphere picking: ${benchmark(10000).toFixed(3)} ms/query`);
console.log(
  `Land draw groups: ${manifest.land.groups.length} (previous: ${manifest.sourcePolygons} meshes)`,
);
for (const mesh of [...meshes, sphere]) {
  mesh.geometry.dispose();
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
}
