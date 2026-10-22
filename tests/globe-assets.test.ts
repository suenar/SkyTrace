import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector3,
  type Intersection,
} from 'three';
import { meshArrays, type GlobeAssetManifest, type GlobeMeshPart } from '../shared/globe-assets';
import {
  createGlobeLand,
  createGlobeBorder,
  loadGlobeMesh,
  prepareGlobePicking,
  raycastGlobeSphere,
} from '../src/lib/globe-geometry';

const manifest = JSON.parse(
  readFileSync('public/geo/globe-manifest.json', 'utf8'),
) as GlobeAssetManifest;
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
afterEach(() => vi.unstubAllGlobals());

describe('prepared globe assets', () => {
  it('matches the complete geographic sources and has no stale or truncated buffers', () => {
    expect(manifest.sourceHashes.countries).toBe(hash(readFileSync('public/geo/countries.json')));
    expect(manifest.sourceHashes.provinces).toBe(hash(readFileSync('public/geo/provinces.json')));
    for (const part of [manifest.land, manifest.country, manifest.province]) {
      const packed = readFileSync(`public/geo/${part.file}`);
      expect(hash(packed)).toBe(part.sha256);
      const bytes = gunzipSync(packed);
      const buffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      const arrays = meshArrays(buffer, part);
      expect(arrays.indices.every((i) => i < arrays.positions.length / 3)).toBe(true);
      expect(arrays.positions.every(Number.isFinite)).toBe(true);
      const mesh =
        part === manifest.land
          ? createGlobeLand({ part, buffer })
          : createGlobeBorder({ part, buffer });
      expect(mesh.geometry.attributes.position.array.buffer).toBe(buffer);
      const hits: Intersection[] = [];
      mesh.raycast(new Raycaster(new Vector3(0, 0, 300), new Vector3(0, 0, -1)), hits);
      expect(hits).toHaveLength(0);
      mesh.geometry.dispose();
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
    }
    const source = JSON.parse(
      readFileSync('public/geo/countries.json', 'utf8'),
    ) as import('geojson').FeatureCollection<
      import('geojson').Polygon | import('geojson').MultiPolygon
    >;
    expect(manifest.sourcePolygons).toBe(
      source.features.reduce(
        (n, f) => n + (f.geometry.type === 'Polygon' ? 1 : f.geometry.coordinates.length),
        0,
      ),
    );
    expect(manifest.land.groups.length).toBeLessThanOrEqual(8);
    let end = 0;
    for (const group of manifest.land.groups) {
      expect(group.start).toBe(end);
      expect(group.count % 3).toBe(0);
      end += group.count;
    }
    expect(end).toBe(manifest.land.indices);
  });

  it('rejects a truncated binary instead of displaying broken geography', () => {
    expect(() => meshArrays(new ArrayBuffer(12), manifest.land)).toThrow('Invalid globe');
  });
});

describe('sphere picking', () => {
  it('uses analytic intersections after transforms and respects near/far clipping', () => {
    const material = new MeshBasicMaterial();
    const sphere = new Mesh(new SphereGeometry(100, 16, 8), material);
    sphere.position.set(4, 0, 0);
    sphere.scale.setScalar(2);
    sphere.updateMatrixWorld();
    sphere.raycast = raycastGlobeSphere;
    const ray = new Raycaster(new Vector3(4, 0, 500), new Vector3(0, 0, -1));
    expect(ray.intersectObject(sphere)[0].distance).toBeCloseTo(300);
    ray.far = 299;
    expect(ray.intersectObject(sphere)).toHaveLength(0);
    ray.far = 1000;
    ray.near = 301;
    expect(ray.intersectObject(sphere)).toHaveLength(0);
    ray.near = 0;
    ray.ray.direction.set(1, 0, 0);
    expect(ray.intersectObject(sphere)).toHaveLength(0);
    sphere.geometry.dispose();
    material.dispose();
  });

  it('keeps the globe selectable while excluding its decorative atmosphere', () => {
    const surface = new MeshBasicMaterial(),
      glow = new MeshBasicMaterial();
    const earth = new Mesh(new SphereGeometry(100, 16, 8), surface);
    const atmosphere = new Mesh(earth.geometry, glow);
    atmosphere.scale.setScalar(1.13);
    const scene = new Scene();
    scene.add(earth, atmosphere);
    scene.updateMatrixWorld();
    prepareGlobePicking(scene, [surface]);
    const hits = new Raycaster(new Vector3(0, 0, 300), new Vector3(0, 0, -1)).intersectObject(
      scene,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].object).toBe(earth);
    earth.geometry.dispose();
    surface.dispose();
    glow.dispose();
  });
});

describe('compressed asset loading', () => {
  const bytes = new Uint8Array(new Float32Array([100, 0, 0]).buffer);
  const part = (file: string): GlobeMeshPart => ({
    file,
    sha256: file,
    bytes: 12,
    positions: 3,
    indices: 0,
    groups: [],
  });
  it('accepts browser-decoded Content-Encoding and reuses the same decoded asset', async () => {
    const fetch = vi.fn(
      async () => new Response(bytes, { headers: { 'Content-Encoding': 'gzip' } }),
    );
    vi.stubGlobal('fetch', fetch);
    const p = part('decoded');
    const a = await loadGlobeMesh(p),
      b = await loadGlobeMesh(p);
    expect(a).toBe(b);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new Float32Array(a.buffer)[0]).toBe(100);
  });
  it('decompresses plain static responses and allows retry after failed downloads', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockImplementation(async () => new Response(gzipSync(bytes)));
    vi.stubGlobal('fetch', fetch);
    const p = part('compressed');
    await expect(loadGlobeMesh(p)).rejects.toThrow();
    expect(new Float32Array((await loadGlobeMesh(p)).buffer)[0]).toBe(100);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
