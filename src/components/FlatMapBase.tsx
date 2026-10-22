import { updateFlatCamera } from '../lib/flat-camera';
import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
} from 'three';
import { createGlobeGeometry, loadGlobeMesh } from '../lib/globe-geometry';
import { assetUrl } from '../lib/environment';
import { createFlatRouteBatches, type FlatRoute } from '../lib/flat-routes';
import { routeWidth } from '../lib/map-geometry';
import type { Route } from '../../shared/types';
import { mapThemes } from '../lib/map-appearance';
import type { GlobeAssetManifest } from '../../shared/globe-assets';

type Manifest = Pick<GlobeAssetManifest, 'version' | 'land' | 'country' | 'province'>;
let pendingManifest: Promise<Manifest> | undefined;
const loadManifest = () =>
  (pendingManifest ??= fetch(assetUrl('geo/world-manifest.json'))
    .then(async (r) => {
      if (!r.ok) throw new Error('地图基础数据加载失败');
      const manifest = (await r.json()) as Manifest;
      if (manifest.version !== 1) throw new Error('地图基础数据加载失败');
      return manifest;
    })
    .catch((e) => {
      pendingManifest = undefined;
      throw e;
    }));
const continents = [
  'Asia',
  'Europe',
  'Africa',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
];
type Props = {
  routes: FlatRoute[];
  selected: string[];
  lineMode: string;
  routeColor: (route: Route) => string;
  zoom: number;
  width: number;
  height: number;
  scale: number;
  longitude: number;
  panY: number;
  boundary: string;
  theme: typeof mapThemes.dark;
  onReady: (ready: boolean) => void;
  onError: (error: string) => void;
};

export default function FlatMapBase(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const engine = useRef<{ draw: () => void; loadProvince: () => void } | undefined>(undefined);
  useEffect(() => {
    let disposed = false;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: canvas.current!, antialias: true, alpha: true });
    } catch {
      latest.current.onError('当前设备无法加载地图，请切换机场网络。');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const scene = new Scene(),
      camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const copies = [-1, 0, 1].map((i) => {
      const group = new Group();
      group.position.x = i * 2 * Math.PI;
      scene.add(group);
      return group;
    });
    const geometries = new Set<BufferGeometry>();
    const landMaterials: MeshBasicMaterial[] = [];
    const countryMaterial = new LineBasicMaterial({
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    });
    const provinceMaterial = new LineBasicMaterial({
      depthTest: false,
      transparent: true,
      opacity: 0.75,
    });
    let manifest: Manifest | undefined,
      provincePending = false;
    let routeBatches: ReturnType<typeof createFlatRouteBatches> = [];
    let routeInput: Pick<Props, 'routes' | 'selected' | 'routeColor' | 'lineMode'> | undefined;
    const routeCopies: Group[] = copies.map((group) => {
      const routes = new Group();
      group.add(routes);
      return routes;
    });
    const disposeRoutes = () => {
      routeCopies.forEach((group) => group.clear());
      routeBatches.forEach(({ object }) => {
        object.geometry.dispose();
        object.material.dispose();
      });
    };
    const draw = () => {
      if (disposed) return;
      const { width, height, scale, longitude, panY, boundary, theme } = latest.current;
      const box = renderer.domElement;
      if (Number(box.dataset.width) !== width || Number(box.dataset.height) !== height) {
        renderer.setSize(width, height, false);
        box.dataset.width = String(width);
        box.dataset.height = String(height);
      }
      // Geometry stays on the GPU. Navigation changes only the orthographic camera matrix.
      updateFlatCamera(camera, latest.current);
      landMaterials.forEach((material, i) =>
        material.color.set(
          boundary === 'continent'
            ? theme.continents[continents.indexOf(manifest!.land.groups[i].continent)] || theme.land
            : theme.land,
        ),
      );
      countryMaterial.color.set(theme.border);
      countryMaterial.visible = boundary === 'country' || boundary === 'province';
      provinceMaterial.color.set(theme.border);
      provinceMaterial.visible = boundary === 'province';
      const current = latest.current;
      if (
        !routeInput ||
        routeInput.routes !== current.routes ||
        routeInput.selected !== current.selected ||
        routeInput.routeColor !== current.routeColor ||
        routeInput.lineMode !== current.lineMode
      ) {
        disposeRoutes();
        routeInput = current;
        routeBatches = createFlatRouteBatches(
          current.routes,
          current.lineMode,
          current.selected,
          current.routeColor,
        );
        routeBatches.forEach(({ object }) =>
          routeCopies.forEach((group) => group.add(object.clone())),
        );
      }
      for (const { count, object } of routeBatches) {
        object.material.linewidth = routeWidth(count, current.lineMode, current.zoom);
        object.material.resolution.set(width, height);
      }
      renderer.render(scene, camera);
    };
    const add = async (part: Manifest['country'], kind: 'land' | 'country' | 'province') => {
      const asset = await loadGlobeMesh(part);
      if (disposed) return;
      const geometry = createGlobeGeometry(asset);
      geometry.computeBoundingSphere();
      geometries.add(geometry);
      if (kind === 'land')
        landMaterials.push(
          ...part.groups.map(() => new MeshBasicMaterial({ side: DoubleSide, depthTest: false })),
        );
      for (const group of copies) {
        const object =
          kind === 'land'
            ? new Mesh(geometry, landMaterials)
            : new LineSegments(geometry, kind === 'country' ? countryMaterial : provinceMaterial);
        object.renderOrder = kind === 'land' ? 0 : kind === 'country' ? 1 : 2;
        object.raycast = () => {};
        group.add(object);
      }
      draw();
    };
    const onError = () => {
      if (!disposed) latest.current.onError('地图基础数据加载失败');
    };
    const loadProvince = () => {
      if (!manifest || provincePending || latest.current.boundary !== 'province') return;
      provincePending = true;
      void add(manifest.province, 'province').catch(onError);
    };
    engine.current = { draw, loadProvince };
    latest.current.onReady(false);
    void loadManifest()
      .then(async (data) => {
        manifest = data;
        await Promise.all([add(data.land, 'land'), add(data.country, 'country')]);
        if (!disposed) {
          latest.current.onReady(true);
          loadProvince();
        }
      })
      .catch(onError);
    return () => {
      disposed = true;
      engine.current = undefined;
      disposeRoutes();
      geometries.forEach((g) => g.dispose());
      landMaterials.forEach((m) => m.dispose());
      countryMaterial.dispose();
      provinceMaterial.dispose();
      renderer.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    engine.current?.draw();
    engine.current?.loadProvince();
  });
  return <canvas ref={canvas} className="flat-map-base" aria-hidden="true" />;
}
