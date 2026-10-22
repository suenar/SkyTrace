import { assetUrl } from './environment';
import {
  BufferAttribute,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Sphere,
  Vector3,
  type Object3D,
  type Material,
  type Raycaster,
  type Intersection,
  type SphereGeometry,
} from 'three';
import { meshArrays, type GlobeAssetManifest, type GlobeMeshPart } from '../../shared/globe-assets';

export type GlobeMeshAsset = { part: GlobeMeshPart; buffer: ArrayBuffer };
const ignoreRaycast = () => {};

export function raycastGlobeSphere(this: Mesh, raycaster: Raycaster, hits: Intersection[]) {
  const radius = (this.geometry as SphereGeometry).parameters.radius;
  const sphere = new Sphere(new Vector3(), radius).applyMatrix4(this.matrixWorld);
  const point = raycaster.ray.intersectSphere(sphere, new Vector3());
  if (!point) return;
  const distance = raycaster.ray.origin.distanceTo(point);
  if (distance >= raycaster.near && distance <= raycaster.far)
    hits.push({ distance, point, object: this });
}

export function prepareGlobePicking(scene: Object3D, surfaces: Material[]) {
  scene.traverse((object) => {
    if (!(object instanceof Mesh) || object.geometry.type !== 'SphereGeometry') return;
    // The surface is an exact sphere: picking needs one intersection, not 500,000 triangle tests.
    // The atmosphere uses the same sphere geometry but must never intercept flight selection.
    object.raycast = surfaces.includes(object.material) ? raycastGlobeSphere : ignoreRaycast;
  });
}

export function createGlobeGeometry({ part, buffer }: GlobeMeshAsset) {
  const arrays = meshArrays(buffer, part);
  const geometry = new BufferGeometry();
  // Typed views avoid copying or parsing hundreds of thousands of coordinates on the UI thread.
  geometry.setAttribute('position', new BufferAttribute(arrays.positions, 3));
  geometry.setIndex(new BufferAttribute(arrays.indices, 1));
  part.groups.forEach((g, i) => geometry.addGroup(g.start, g.count, i));
  geometry.boundingSphere = new Sphere(new Vector3(), 101);
  return geometry;
}

export function createGlobeLand(asset: GlobeMeshAsset) {
  const mesh = new Mesh(
    createGlobeGeometry(asset),
    asset.part.groups.map(() => new MeshBasicMaterial()),
  );
  // Land is decorative. Raycasting every triangle on pointer movement defeats batching.
  mesh.raycast = ignoreRaycast;
  return mesh;
}

export function createGlobeBorder(asset: GlobeMeshAsset) {
  const line = new LineSegments(
    createGlobeGeometry(asset),
    new LineBasicMaterial({ transparent: true, depthWrite: false }),
  );
  line.raycast = ignoreRaycast;
  return line;
}

let manifestPromise: Promise<GlobeAssetManifest> | undefined;
const meshPromises = new Map<string, Promise<GlobeMeshAsset>>();
export function loadGlobeManifest() {
  return (manifestPromise ??= fetch(assetUrl('geo/globe-manifest.json'))
    .then(async (r) => {
      if (!r.ok) throw new Error('地图基础数据加载失败');
      const manifest = (await r.json()) as GlobeAssetManifest;
      if (manifest.version !== 1) throw new Error('地图基础数据加载失败');
      return manifest;
    })
    .catch((error) => {
      manifestPromise = undefined;
      throw error;
    }));
}

export function loadGlobeMesh(part: GlobeMeshPart) {
  const key = `${part.file}?v=${part.sha256}`;
  let pending = meshPromises.get(key);
  if (!pending) {
    pending = fetch(assetUrl(`geo/${key}`))
      .then(async (r) => {
        if (!r.ok || !r.body) throw new Error('地图基础数据加载失败');
        // Vite serves .gz with Content-Encoding; plain static hosts may leave it compressed.
        const buffer = r.headers.get('Content-Encoding')?.includes('gzip')
          ? await r.arrayBuffer()
          : await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        meshArrays(buffer, part);
        return { part, buffer };
      })
      .catch((error) => {
        meshPromises.delete(key);
        throw error;
      });
    meshPromises.set(key, pending);
  }
  return pending;
}
