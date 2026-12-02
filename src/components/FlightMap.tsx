import { useNavigationProfile } from '../lib/use-navigation-profile';
import FlatMapBase from './FlatMapBase';
import AirportDotMap, { loadAirportLand } from './AirportDotMap';
import {
  airportMapScale,
  clampAirportMapView,
  initialAirportMapView,
  maxAirportMapZoom,
  zoomAirportMap,
} from '../lib/airport-map-camera';
import { worldPath, worldGraticule } from '../lib/world-projection';
import { offlineGlobeImageUrl } from '../lib/environment';
import { t, getLocale } from '../i18n';
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type Ref,
  type ReactNode,
} from 'react';
import { geoEquirectangular, geoDistance } from 'd3-geo';
import type { GlobeMethods, GlobeProps } from 'react-globe.gl';
import { MeshBasicMaterial, type PerspectiveCamera } from 'three';
import {
  Globe2,
  Grid3X3,
  Map as MapIcon,
  Network,
  Minus,
  Plus,
  RotateCcw,
  Layers3,
  Pause,
  Play,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import type { Airport, Route } from '../../shared/types';
import { airportName, countryName } from '../api';
import { useGlobeGeometry, globeObject, keepGlobeObject } from '../lib/use-globe-geometry';
import {
  createGlobeRoute,
  updateGlobeRoute,
  globeAnchor,
  type GlobeRoute,
} from '../lib/globe-routes';
import { prepareGlobePicking } from '../lib/globe-geometry';
import { routeCurve, routeWidth, SURFACE_ALTITUDE } from '../lib/map-geometry';
import {
  clampMapPan,
  clampZoom,
  GLOBE_ALTITUDE,
  MIN_ZOOM,
  MAX_ZOOM,
  mapBaseScale,
  wheelZoom,
  zoomMap,
} from '../lib/map-navigation';
import {
  continentNames,
  getMapPalette,
  readMapAppearance,
  routePalettes,
  saveMapAppearance,
  type MapAppearance,
} from '../lib/map-appearance';
import type { ThemeColor, ThemeMode } from '../lib/app-theme';
const Globe = lazy(() =>
  import('react-globe.gl').then(({ default: GlobeComponent }) => ({
    // The library forwards React refs at runtime, but its declaration only permits object refs.
    default: GlobeComponent as ComponentType<
      GlobeProps & { ref?: Ref<GlobeMethods>; globeTileEngineMaxLevel?: number }
    >,
  })),
);
const nasaTileUrl = (x: number, y: number, level: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${level}/${y}/${x}.jpeg`;
type Mode = 'globe' | 'map' | 'network' | 'airports';
type Boundary = 'country' | 'province' | 'continent' | 'none';
type LineMode = 'weighted' | 'uniform' | 'individual';
class GlobeError extends Component<
  { children: ReactNode; fallback: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="map-fallback">
        {t('当前设备无法加载 3D 视图。')}
        <button onClick={this.props.fallback}>{t('切换到 2D 地图')}</button>
      </div>
    ) : (
      this.props.children
    );
  }
}

export default function FlightMap({
  routes,
  color,
  appMode,
  onSelect,
  onSelectAirport,
  selected,
  onClear,
}: {
  routes: Route[];
  color: ThemeColor;
  appMode: ThemeMode;
  onSelect: (r: Route, additive: boolean) => void;
  onSelectAirport: (siteId: string) => void;
  selected: string[];
  onClear: () => void;
}) {
  const [appearance, setAppearance] = useState(readMapAppearance);
  const mapMode = appearance.theme === 'app' ? appMode : appearance.theme;
  const theme = useMemo(() => getMapPalette(color, mapMode), [color, mapMode]);
  const mapColors = useMemo(
    () =>
      ({
        colorScheme: mapMode,
        '--map-background': theme.background,
        '--map-panel': theme.panel,
        '--map-text': theme.text,
        '--map-muted': theme.muted,
        '--map-frame': theme.frame,
        '--map-grid': theme.grid,
        '--map-marker': theme.dot,
      }) as CSSProperties,
    [theme, mapMode],
  );
  const palette = useMemo(
    () => ({ ...routePalettes[mapMode], ...appearance.colors[mapMode] }),
    [mapMode, appearance.colors],
  );
  const routeColor = useCallback(
    (r: Route) => palette[r.destination.continent] || palette.AS,
    [palette],
  );
  useEffect(() => saveMapAppearance(appearance), [appearance]);
  const [mode, setMode] = useState<Mode>('globe');
  const airportView = mode === 'airports';
  const [airportLand, setAirportLand] = useState<Uint8Array | 'failed'>();
  useEffect(() => {
    if (!airportView || airportLand) return;
    let active = true;
    loadAirportLand().then(
      (land) => active && setAirportLand(land),
      () => active && setAirportLand('failed'),
    );
    return () => {
      active = false;
    };
  }, [airportView, airportLand]);
  const [boundary, setBoundary] = useState<Boundary>('country');
  const [lineMode, setLineMode] = useState<LineMode>('weighted');
  const [satellite, setSatellite] = useState(false);
  const [onlineImagery, setOnlineImagery] = useState(false);
  const globeGeometry = useGlobeGeometry(mode === 'globe', boundary, satellite, theme);
  const [autoRotate, setAutoRotate] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const profile = useNavigationProfile(navigating);
  const navigationTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const markNavigating = useCallback(() => {
    setNavigating(true);
    clearTimeout(navigationTimer.current);
    navigationTimer.current = setTimeout(() => setNavigating(false), 160);
  }, []);
  useEffect(() => () => clearTimeout(navigationTimer.current), []);
  const [showSettings, setShowSettings] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', escape);
    };
  }, [expanded]);
  const [flatReady, setFlatReady] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [size, setSize] = useState({ width: 800, height: 610 });
  const [longitude, setLongitude] = useState(100);
  const [zoom, setZoom] = useState(1);
  const [panY, setPanY] = useState(0);
  const [airportCamera, setAirportCamera] = useState(initialAirportMapView);
  const airportCameraRef = useRef(airportCamera);
  airportCameraRef.current = airportCamera;
  const airportDrag = useRef<{ id: number; x: number; y: number; panX: number; panY: number }>(
    null,
  );
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [pov, setPov] = useState({ lat: 28, lng: 105, altitude: 2.15 });
  const mapView = useRef({ longitude, zoom, panY });
  mapView.current = { longitude, zoom, panY };
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLayoutRevision((v) => v + 1));
    return () => cancelAnimationFrame(frame);
  }, [size, mode]);
  const lastZoom = useRef(0);
  const zoomTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(zoomTimer.current), []);
  const [hover, setHover] = useState<string>('');
  const host = useRef<HTMLDivElement>(null);
  const globe = useRef<GlobeMethods | undefined>(undefined);
  const readyFrame = useRef<number | undefined>(undefined);
  useEffect(() => () => cancelAnimationFrame(readyFrame.current || 0), []);
  const rotationRef = useRef(autoRotate);
  rotationRef.current = autoRotate;
  const satelliteMaterial = useMemo(() => new MeshBasicMaterial({ color: '#ffffff' }), []);
  const material = useMemo(() => new MeshBasicMaterial({ color: '#0b2330' }), []);
  const updateClipPlanes = (instance: GlobeMethods, altitude: number) => {
    // A fixed tiny near plane loses depth precision at globe scale and produces land speckles.
    const camera = instance.camera() as PerspectiveCamera;
    const radius = instance.getGlobeRadius();
    camera.near = Math.max(0.01, radius * altitude * 0.1);
    camera.far = radius * (altitude + 4);
    camera.updateProjectionMatrix();
  };
  const attachGlobe = useCallback(
    (instance: GlobeMethods | null) => {
      globe.current = instance || undefined;
      cancelAnimationFrame(readyFrame.current || 0);
      if (!instance) return;
      // A plain globe can become ready before the library subscribes to onGlobeReady.
      // Initialize from the attached ref, after the renderer has installed OrbitControls.
      readyFrame.current = requestAnimationFrame(() => {
        prepareGlobePicking(instance.scene(), [material, satelliteMaterial]);
        const controls = instance.controls();
        const radius = instance.getGlobeRadius();
        controls.autoRotate = rotationRef.current;
        controls.autoRotateSpeed = 0.25;
        // Route heights flatten with the camera; allow city-scale views without entering the surface.
        controls.minDistance = radius * (1 + GLOBE_ALTITUDE / MAX_ZOOM);
        controls.maxDistance = radius * (1 + GLOBE_ALTITUDE / MIN_ZOOM);
        instance.pointOfView({ lat: 28, lng: 105, altitude: GLOBE_ALTITUDE });
        updateClipPlanes(instance, GLOBE_ALTITUDE);
        setPov({ lat: 28, lng: 105, altitude: GLOBE_ALTITUDE });
      });
    },
    [material, satelliteMaterial],
  );
  const zoomGlobe = useCallback(
    (next: number, x?: number, y?: number) => {
      const g = globe.current;
      if (!g) return;
      g.camera().lookAt(0, 0, 0);
      g.camera().updateMatrixWorld();
      const anchor =
        x !== undefined && y !== undefined
          ? globeAnchor(g.camera(), x, y, size.width, size.height, g.getGlobeRadius())
          : null;
      g.pointOfView({ ...g.pointOfView(), altitude: GLOBE_ALTITUDE / clampZoom(next) });
      // OrbitControls updates orientation on the next frame. Refresh it before anchoring.
      if (anchor && x !== undefined && y !== undefined)
        for (let i = 0; i < 3; i++) {
          g.camera().lookAt(0, 0, 0);
          const after = globeAnchor(g.camera(), x, y, size.width, size.height, g.getGlobeRadius());
          if (after) {
            const p = g.pointOfView();
            g.pointOfView({
              ...p,
              lat: Math.max(-89.9, Math.min(89.9, p.lat + anchor.lat - after.lat)),
              lng: p.lng + (((anchor.lng - after.lng + 540) % 360) - 180),
            });
          }
        }
      g.camera().lookAt(0, 0, 0);
    },
    [size],
  );
  const applyMapZoom = useCallback(
    (next: number, x = 0, y = 0) => {
      const v = zoomMap(mapView.current, next, x, y, size.width, size.height);
      mapView.current = v;
      setLongitude(v.longitude);
      setPanY(v.panY);
      setZoom(v.zoom);
    },
    [size],
  );
  const applyAirportZoom = useCallback(
    (next: number, x = 0, y = 0) =>
      setAirportCamera((view) => zoomAirportMap(view, next, x, y, size)),
    [size],
  );
  const changeZoom = (factor: number) => {
    if (mode === 'globe' && globe.current) {
      const p = globe.current.pointOfView();
      zoomGlobe((GLOBE_ALTITUDE / p.altitude) * factor);
    } else if (airportView) applyAirportZoom(airportCamera.zoom * factor);
    else applyMapZoom(mapView.current.zoom * factor);
  };
  useEffect(() => {
    const el = host.current;
    let frame = 0;
    let pending: { zoom: number; x: number; y: number } | undefined;
    const handleWheel = (e: WheelEvent) => {
      if (
        mode === 'network' ||
        (e.target as Element).closest('.map-settings, .map-tools, .map-selection')
      )
        return;
      e.preventDefault();
      markNavigating();
      // Capture before OrbitControls: its changing zoomSpeed otherwise produces a different gain.
      e.stopImmediatePropagation();
      if (!el || (mode === 'globe' && !globe.current)) return;
      const currentZoom =
        mode === 'globe'
          ? GLOBE_ALTITUDE / globe.current!.pointOfView().altitude
          : airportView
            ? airportCameraRef.current.zoom
            : mapView.current.zoom;
      const next = wheelZoom(
        pending?.zoom ?? currentZoom,
        e.deltaY,
        e.deltaMode,
        size.height,
        e.ctrlKey,
      );
      const rect = el.getBoundingClientRect();
      pending = { zoom: next, x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          const target = pending;
          pending = undefined;
          if (!target) return;
          if (mode === 'globe') zoomGlobe(target.zoom, target.x, target.y);
          else if (airportView)
            applyAirportZoom(target.zoom, target.x - size.width / 2, target.y - size.height / 2);
          else applyMapZoom(target.zoom, target.x - size.width / 2, target.y - size.height / 2);
        });
    };
    el?.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      el?.removeEventListener('wheel', handleWheel, { capture: true });
    };
  }, [mode, size, airportView, applyMapZoom, applyAirportZoom, zoomGlobe, markNavigating]);
  useEffect(() => {
    setPanY((y) => clampMapPan(y, zoom, size.width, size.height));
  }, [zoom, size]);
  useEffect(() => {
    setAirportCamera((view) => clampAirportMapView(view, size));
  }, [size]);
  const gesture = useRef({ x: 0, y: 0, moved: false });
  const routeClicked = useRef(false);
  const dragging = useRef<{ x: number; y: number; lon: number; panY: number } | null>(null);
  useEffect(() => {
    material.color.set(theme.ocean);
  }, [material, theme]);
  useEffect(
    () => () => {
      material.dispose();
      satelliteMaterial.map?.dispose();
      satelliteMaterial.dispose();
    },
    [material, satelliteMaterial],
  );
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ width: r.width, height: r.height });
    });
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const airports = useMemo(() => {
    const sites = new Map<string, Airport>();
    const flights = routes.flatMap((r) => r.flights).sort((a, b) => a.date.localeCompare(b.date));
    for (const f of flights)
      for (const a of [f.originAirport, f.destinationAirport]) sites.set(a.siteId!, a);
    return [...sites.values()];
  }, [routes]);
  const points = useMemo(
    () =>
      airports.map((a) => ({
        ...a,
        visits: routes.reduce(
          (s, r) =>
            s + (r.origin.siteId === a.siteId || r.destination.siteId === a.siteId ? r.count : 0),
          0,
        ),
      })),
    [airports, routes],
  );
  const routePaths = useMemo(
    () =>
      routes.flatMap((r) =>
        (lineMode === 'individual' ? r.flights : [null]).map((f, i) => ({
          route: r,
          key: f?.id || r.key,
          coordinates: routeCurve(
            [r.origin.lng, r.origin.lat],
            [r.destination.lng, r.destination.lat],
            i,
            lineMode === 'individual' ? r.count : 1,
          ),
        })),
      ),
    [routes, lineMode],
  );
  const scale =
    mode === 'globe' ? GLOBE_ALTITUDE / pov.altitude : airportView ? airportCamera.zoom : zoom;
  const labelBudget = scale < 1.3 ? 12 : scale < 2.5 ? 26 : scale < 5 ? 55 : 120;
  const countryLabels = globeGeometry.labels;
  const globeRoutes = useMemo(() => routePaths.map(createGlobeRoute), [routePaths]);
  const globeObjects = useMemo(
    () => [...globeGeometry.objects, ...globeRoutes],
    [globeGeometry.objects, globeRoutes],
  );
  useEffect(() => {
    for (const line of globeRoutes) {
      line.object.material.color.set(
        selected.length && !selected.includes(line.route.key) ? theme.dim : routeColor(line.route),
      );
      line.object.material.resolution.set(size.width, size.height);
      updateGlobeRoute(line, globe.current?.pointOfView().altitude ?? pov.altitude, lineMode);
    }
  }, [globeRoutes, selected, theme.dim, routeColor, size, lineMode]);
  useEffect(
    () => () => {
      for (const line of globeRoutes) {
        line.object.geometry.dispose();
        line.object.material.dispose();
      }
    },
    [globeRoutes],
  );
  const projection = useMemo(
    () =>
      geoEquirectangular()
        .rotate([-longitude, 0])
        .scale(mapBaseScale(size.width, size.height) * zoom)
        .translate([size.width / 2, size.height / 2 + panY]),
    [size, longitude, zoom, panY],
  );
  const flatRoutes = useMemo(
    () =>
      routePaths.map((line) => ({
        ...line,
        d: worldPath({ type: 'LineString', coordinates: line.coordinates }) || '',
      })),
    [routePaths],
  );
  const flatScale = mapBaseScale(size.width, size.height) * zoom;
  const flatLongitude = ((((longitude + 180) % 360) + 360) % 360) - 180;
  const mapLabels = useMemo(() => {
    const occupied: { x: number; y: number; width: number }[] = [];
    const labels: {
      x: number;
      y: number;
      text: string;
      place?: boolean;
      key: string;
      lng: number;
      lat: number;
    }[] = [];
    const project = (lng: number, lat: number) => {
      if (mode === 'globe') {
        if (
          !globe.current ||
          geoDistance([lng, lat], [pov.lng, pov.lat]) > Math.acos(1 / (1 + pov.altitude)) - 0.025
        )
          return null;
        const p = globe.current.getScreenCoords(lat, lng, SURFACE_ALTITUDE);
        return [p.x, p.y];
      }
      return projection([lng, lat]);
    };
    const add = (lng: number, lat: number, text: string, key: string, place = false) => {
      const p = project(lng, lat);
      if (!p || p[0] < 20 || p[0] > size.width - 30 || p[1] < 20 || p[1] > size.height - 20) return;
      const width = [...text].reduce((n, c) => n + (/[\u3400-\u9fff]/.test(c) ? 11 : 6.4), 14);
      if (p[0] < width / 2 + 8 || p[0] > size.width - width / 2 - 8) return;
      if (
        occupied.some(
          (q) =>
            Math.abs(p[0] - q.x) < (width + q.width) / 2 &&
            Math.abs(p[1] - q.y) < (place ? 30 : 21),
        )
      )
        return;
      occupied.push({ x: p[0], y: p[1], width });
      labels.push({ x: p[0], y: p[1], text, key, place, lng, lat });
    };
    for (const a of [...points].sort((a, b) => b.visits - a.visits)) {
      if (labels.length >= labelBudget) break;
      add(
        a.lng,
        a.lat,
        scale > 5
          ? `${a.code} · ${getLocale() === 'en' ? a.city.split(' (')[0] : airportName(a)}`
          : a.code,
        a.siteId!,
      );
    }
    if (scale > 1.5)
      for (const c of countryLabels || [])
        add(
          c.coordinates[0],
          c.coordinates[1],
          c.iso && /^[A-Z]{2}$/.test(c.iso) ? countryName(c.iso) : c.name,
          `country-${c.name}`,
          true,
        );
    return labels;
  }, [
    points,
    projection,
    pov,
    size,
    mode,
    scale,
    labelBudget,
    countryLabels,
    getLocale(),
    layoutRevision,
  ]);
  const globeHtml = useMemo(
    () => [
      ...points.map((a) => ({
        lat: a.lat,
        lng: a.lng,
        kind: 'dot',
        text: `${a.code} · ${airportName(a)}`,
        size: Math.min(7, 4 + Math.log2(a.visits + 1) * 0.4),
      })),
      ...mapLabels.map((l) => ({ ...l, kind: l.place ? 'place' : 'label', size: 0 })),
    ],
    [points, mapLabels, getLocale()],
  );
  const htmlElement = useCallback((data: object) => {
    const d = data as (typeof globeHtml)[number];
    const el = document.createElement('div');
    el.className = `globe-${d.kind}`;
    el.style.pointerEvents = d.kind === 'dot' ? 'auto' : 'none';
    if (d.kind === 'dot') {
      el.style.width = `${d.size}px`;
      el.style.height = `${d.size}px`;
      el.title = d.text;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        setHover(d.text);
      });
    } else el.textContent = d.text;
    return el;
  }, []);
  const reset = () => {
    if (airportView) {
      setAirportCamera(initialAirportMapView);
      return;
    }
    globe.current?.pointOfView({ lat: 28, lng: 105, altitude: GLOBE_ALTITUDE });
    setLongitude(100);
    setZoom(1);
    setPanY(0);
  };
  useEffect(() => {
    if (globe.current) globe.current.controls().autoRotate = autoRotate;
  }, [autoRotate]);
  const networkPoints = useMemo(
    () =>
      new Map(
        [...points]
          .sort((a, b) => b.visits - a.visits)
          .map((a, i, arr) => {
            const angle = ((i - 1) * 2 * Math.PI) / Math.max(1, arr.length - 1) - Math.PI / 2;
            const r = Math.min(size.width * 0.36, size.height * 0.34);
            return [
              a.siteId!,
              {
                x: i === 0 ? size.width / 2 : size.width / 2 + r * Math.cos(angle),
                y: i === 0 ? size.height / 2 : size.height / 2 + r * Math.sin(angle),
                a,
              },
            ];
          }),
      ),
    [points, size],
  );
  const dotsReady = airportLand instanceof Uint8Array;
  const geometryReady =
    mode === 'globe'
      ? globeGeometry.ready && !!globe.current
      : mode === 'map'
        ? flatReady
        : mode === 'network' || dotsReady;
  const mapError =
    mode === 'globe'
      ? globeGeometry.error
      : mode === 'map'
        ? geoError
        : airportView && airportLand === 'failed'
          ? '地图基础数据加载失败'
          : '';
  return (
    <section
      className={`map-card map-theme-${mapMode} ${airportView ? 'map-footprint-mode' : ''} ${satellite && mode === 'globe' ? 'satellite-view' : ''} ${expanded ? 'expanded' : ''}`}
      style={mapColors}
      aria-label={t('飞行航线地图')}
    >
      <div className="map-top">
        <div className="map-tabs" role="tablist" aria-label={t('地图模式')}>
          {(
            [
              ['globe', Globe2, '3D 地球'],
              ['map', MapIcon, '世界地图'],
              ['network', Network, '机场网络'],
              ['airports', Grid3X3, '机场点阵'],
            ] as const
          ).map(([m, Icon, label]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              className={mode === m ? 'active' : ''}
              onClick={() => {
                setHover('');
                airportDrag.current = null;
                setMode(m);
              }}
            >
              <Icon size={15} />
              <span>{t(label)}</span>
            </button>
          ))}
        </div>
      </div>
      <div
        className="map-canvas"
        ref={host}
        data-zoom={scale.toFixed(3)}
        data-geometry-ready={geometryReady}
        data-pan-y={(airportView ? airportCamera.y : panY).toFixed(2)}
        onPointerDownCapture={(e) => {
          setNavigating(false);
          gesture.current = { x: e.clientX, y: e.clientY, moved: false };
          routeClicked.current = false;
          if (
            airportView &&
            e.isPrimary &&
            e.button === 0 &&
            !(e.target as Element).closest('.map-settings, .map-tools, .map-selection')
          ) {
            airportDrag.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              panX: airportCamera.x,
              panY: airportCamera.y,
            };
          }
        }}
        onPointerMoveCapture={(e) => {
          if (Math.hypot(e.clientX - gesture.current.x, e.clientY - gesture.current.y) > 4)
            gesture.current.moved = true;
          const drag = airportDrag.current;
          if (
            !airportView ||
            !drag ||
            drag.id !== e.pointerId ||
            e.buttons !== 1 ||
            !gesture.current.moved ||
            airportCamera.zoom <= 1
          )
            return;
          if (!e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.setPointerCapture(e.pointerId);
          const x = drag.panX + e.clientX - drag.x;
          const y = drag.panY + e.clientY - drag.y;
          setAirportCamera((view) => clampAirportMapView({ zoom: view.zoom, x, y }, size));
        }}
        onPointerUpCapture={(e) => {
          if (airportDrag.current?.id === e.pointerId) airportDrag.current = null;
        }}
        onPointerCancelCapture={(e) => {
          if (airportDrag.current?.id === e.pointerId) airportDrag.current = null;
        }}
        onClick={(e) => {
          if (
            !(e.target as Element).closest(
              '.map-settings, .map-tools, .map-selection, [role="button"], .globe-dot',
            ) &&
            !gesture.current.moved &&
            !routeClicked.current
          )
            onClear();
          routeClicked.current = false;
        }}
      >
        {profile.enabled && (
          <output ref={profile.output} className="map-profile">
            Navigation profiling ready
          </output>
        )}
        {mapError ? (
          <div className="map-fallback">
            {t(mapError)}
            <button onClick={() => location.reload()}>{t('重新加载')}</button>
          </div>
        ) : mode === 'globe' ? (
          <GlobeError fallback={() => setMode('map')}>
            <Suspense fallback={<div className="map-fallback">{t('正在加载 3D 引擎…')}</div>}>
              <Globe
                ref={attachGlobe}
                width={size.width}
                height={size.height}
                backgroundColor="#00000000"
                enablePointerInteraction={!navigating}
                globeCurvatureResolution={0.5}
                globeTileEngineUrl={satellite && onlineImagery ? nasaTileUrl : null}
                globeTileEngineMaxLevel={8}
                globeImageUrl={satellite ? offlineGlobeImageUrl() : undefined}
                globeMaterial={satellite ? satelliteMaterial : material}
                showAtmosphere
                atmosphereColor={theme.atmosphere}
                atmosphereAltitude={0.13}
                animateIn={false}
                onZoom={(p) => {
                  if (globe.current) updateClipPlanes(globe.current, p.altitude);
                  for (const line of globeRoutes) updateGlobeRoute(line, p.altitude, lineMode);
                  // Ignore floating-point altitude drift during rotation, while retaining the zoom cap.
                  if (performance.now() - lastZoom.current > 80) {
                    lastZoom.current = performance.now();
                    setPov({ ...p, altitude: Math.round(p.altitude * 1e9) / 1e9 });
                  }
                  clearTimeout(zoomTimer.current);
                  zoomTimer.current = setTimeout(
                    () => setPov({ ...p, altitude: Math.round(p.altitude * 1e9) / 1e9 }),
                    90,
                  );
                }}
                customLayerData={globeObjects}
                customThreeObject={globeObject}
                customThreeObjectUpdate={keepGlobeObject}
                htmlElementsData={globeHtml}
                htmlLat="lat"
                htmlLng="lng"
                htmlAltitude={SURFACE_ALTITUDE}
                htmlElement={htmlElement}
                htmlTransitionDuration={0}
                customLayerLabel={(data) => {
                  const r = (data as Partial<GlobeRoute>).route;
                  return r ? `${r.origin.code} → ${r.destination.code} · ${r.count}` : '';
                }}
                onCustomLayerClick={(data, e) => {
                  const r = (data as Partial<GlobeRoute>).route;
                  if (r) {
                    routeClicked.current = true;
                    if (!gesture.current.moved) onSelect(r, e.metaKey || e.ctrlKey);
                  }
                }}
              />
            </Suspense>
          </GlobeError>
        ) : airportView ? (
          dotsReady ? (
            <AirportDotMap
              points={points}
              land={airportLand}
              landColor={theme.footprint}
              size={size}
              scale={airportMapScale(size) * airportCamera.zoom}
              panX={airportCamera.x}
              panY={airportCamera.y}
              onSelect={onSelectAirport}
            />
          ) : (
            <div className="map-fallback">{t('加载中…')}</div>
          )
        ) : (
          <>
            {mode === 'map' && (
              <FlatMapBase
                routes={flatRoutes}
                selected={selected}
                routeColor={routeColor}
                lineMode={lineMode}
                zoom={zoom}
                width={size.width}
                height={size.height}
                scale={flatScale}
                longitude={flatLongitude}
                panY={panY}
                boundary={boundary}
                theme={theme}
                onReady={setFlatReady}
                onError={setGeoError}
              />
            )}
            <svg
              width={size.width}
              height={size.height}
              className={`atlas-svg ${mode}`}
              viewBox={`0 0 ${size.width} ${size.height}`}
              aria-label={mode === 'map' ? t('可拖动经度的世界航线图') : t('机场航线网络图')}
              onPointerDown={(e) => {
                if (mode === 'map') {
                  dragging.current = { x: e.clientX, y: e.clientY, lon: longitude, panY };
                }
              }}
              onPointerMove={(e) => {
                if (
                  dragging.current &&
                  Math.abs(e.clientX - dragging.current.x) +
                    Math.abs(e.clientY - dragging.current.y) >
                    3
                ) {
                  markNavigating();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setLongitude(
                    (dragging.current.lon -
                      ((e.clientX - dragging.current.x) * 180) /
                        Math.PI /
                        mapBaseScale(size.width, size.height) /
                        zoom) %
                      360,
                  );
                  setPanY(
                    clampMapPan(
                      dragging.current.panY + e.clientY - dragging.current.y,
                      zoom,
                      size.width,
                      size.height,
                    ),
                  );
                }
              }}
              onPointerUp={() => (dragging.current = null)}
              onPointerCancel={() => (dragging.current = null)}
            >
              <defs>
                <marker
                  id="route-arrow"
                  viewBox="0 0 10 10"
                  refX="5"
                  refY="5"
                  markerWidth="4"
                  markerHeight="4"
                  orient="auto-start-reverse"
                >
                  <path d="M0 0 10 5 0 10 3 5Z" fill="context-stroke" />
                </marker>
              </defs>
              {mode === 'map' &&
                [-1, 0, 1].map((copy) => (
                  <g
                    key={copy}
                    transform={`translate(${size.width / 2 + (copy * 2 * Math.PI - (flatLongitude * Math.PI) / 180) * flatScale},${size.height / 2 + panY}) scale(${flatScale})`}
                  >
                    <path
                      d={worldGraticule}
                      fill="none"
                      stroke={theme.grid}
                      strokeWidth="0.5"
                      vectorEffect="non-scaling-stroke"
                    />
                    {flatRoutes.map((line) => {
                      const r = line.route;
                      return (
                        <g
                          key={line.key}
                          role="button"
                          tabIndex={copy === 0 ? 0 : -1}
                          aria-label={t`${r.key} ${r.count} 次飞行`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelect(r, e.metaKey || e.ctrlKey);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!gesture.current.moved) onSelect(r, e.metaKey || e.ctrlKey);
                          }}
                          onMouseEnter={() =>
                            setHover(
                              t`${r.origin.code} → ${r.destination.code} · ${r.count} 次飞行`,
                            )
                          }
                          onMouseLeave={() => setHover('')}
                        >
                          <path
                            d={line.d}
                            fill="none"
                            stroke="transparent"
                            strokeWidth="10"
                            vectorEffect="non-scaling-stroke"
                          />
                        </g>
                      );
                    })}
                  </g>
                ))}
              {mode === 'network' && (
                <>
                  <circle
                    cx={size.width / 2}
                    cy={size.height / 2}
                    r={Math.min(size.width * 0.36, size.height * 0.34)}
                    fill="none"
                    stroke={theme.border}
                    strokeDasharray="3 8"
                  />
                  <circle
                    cx={size.width / 2}
                    cy={size.height / 2}
                    r="65"
                    fill={theme.land}
                    stroke={theme.border}
                  />
                </>
              )}
              {mode === 'network' &&
                routePaths.map((line, i) => {
                  const r = line.route;
                  let d: string | null = null;
                  {
                    const a = networkPoints.get(r.origin.siteId!)!,
                      b = networkPoints.get(r.destination.siteId!)!;
                    const dx = b.x - a.x,
                      dy = b.y - a.y;
                    const k = 0.16 + (lineMode === 'individual' ? (i % r.count) * 0.016 : 0);
                    d = `M${a.x},${a.y} Q${(a.x + b.x) / 2 - dy * k},${(a.y + b.y) / 2 + dx * k} ${b.x},${b.y}`;
                  }
                  return (
                    <g
                      key={line.key}
                      role="button"
                      tabIndex={0}
                      aria-label={t`${r.key} ${r.count} 次飞行`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(r, e.metaKey || e.ctrlKey);
                        }
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!gesture.current.moved) onSelect(r, e.metaKey || e.ctrlKey);
                      }}
                      onMouseEnter={() =>
                        setHover(t`${r.origin.code} → ${r.destination.code} · ${r.count} 次飞行`)
                      }
                      onMouseLeave={() => setHover('')}
                    >
                      <path
                        d={d || ''}
                        fill="none"
                        stroke={routeColor(r)}
                        opacity={selected.length && !selected.includes(r.key) ? 0.15 : 0.85}
                        strokeWidth={routeWidth(r.count, lineMode, zoom)}
                        strokeLinecap="round"
                        markerEnd="url(#route-arrow)"
                      />
                      <path d={d || ''} fill="none" stroke="transparent" strokeWidth="10" />
                    </g>
                  );
                })}
              {points.map((a) => {
                const p =
                  mode === 'map'
                    ? projection([a.lng, a.lat])
                    : [networkPoints.get(a.siteId!)!.x, networkPoints.get(a.siteId!)!.y];
                if (!p) return null;
                return (
                  <g key={a.siteId} transform={`translate(${p[0]},${p[1]})`}>
                    <circle r={Math.min(5, 2 + Math.log2(a.visits + 1) * 0.5)} fill={theme.dot} />
                    {mode === 'network' && (
                      <text
                        y={-9}
                        fontSize={mode === 'network' && points.length > 35 ? 8 : 10}
                        textAnchor="middle"
                        fill={theme.text}
                      >
                        {a.code}
                      </text>
                    )}
                    <title>
                      {airportName(a)} · {a.visits}
                      {t(' 次起降')}
                    </title>
                  </g>
                );
              })}
            </svg>
          </>
        )}
        {mode === 'map' && (
          <div className="map-labels" aria-hidden="true">
            {mapLabels.map((l) => (
              <span
                key={l.key}
                className={l.place ? 'place-label' : 'airport-label'}
                style={{ left: l.x, top: l.y }}
              >
                {l.text}
              </span>
            ))}
          </div>
        )}
        <div className="map-legend">
          {airportView ? (
            <span>
              <i />
              {t('当前筛选的机场')}
            </span>
          ) : (
            <>
              <strong>{t('航线颜色 · 到达大洲')}</strong>
              {Object.entries(continentNames)
                .filter(([code]) => routes.some((r) => r.destination.continent === code))
                .map(([code, name]) => (
                  <span key={code}>
                    <i
                      style={{
                        background: routeColor({ destination: { continent: code } } as Route),
                      }}
                    />
                    {t(name)}
                  </span>
                ))}
              <small>{t('点击空白取消 · ⌘ / Ctrl + 点击多选')}</small>
            </>
          )}
        </div>
        {selected.length > 0 && (
          <div className="map-selection">
            <span>{t`已选 ${selected.length} 条航线`}</span>
            <button onClick={onClear}>{t('清除选择')}</button>
          </div>
        )}
        <div className="map-tools">
          <button
            aria-label={t('地图图层设置')}
            title={t('地图图层设置')}
            onClick={() => setShowSettings(!showSettings)}
            className={showSettings ? 'active' : ''}
          >
            <Layers3 size={18} />
          </button>
          <span />
          <button
            aria-label={t('放大地图')}
            disabled={
              mode === 'network' || scale >= (airportView ? maxAirportMapZoom : MAX_ZOOM) - 0.001
            }
            onClick={() => changeZoom(1.25)}
          >
            <Plus size={18} />
          </button>
          <button
            aria-label={t('缩小地图')}
            disabled={mode === 'network' || scale <= (airportView ? 1 : MIN_ZOOM) + 0.001}
            onClick={() => changeZoom(1 / 1.25)}
          >
            <Minus size={18} />
          </button>
          <button aria-label={t('重置地图视角')} onClick={reset}>
            <RotateCcw size={16} />
          </button>
          {mode === 'globe' && (
            <button
              aria-label={autoRotate ? t('暂停旋转') : t('自动旋转')}
              onClick={() => setAutoRotate(!autoRotate)}
            >
              {autoRotate ? <Pause size={16} /> : <Play size={16} />}
            </button>
          )}
          <button
            aria-label={expanded ? t('退出全屏') : t('全屏地图')}
            aria-pressed={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
        {showSettings && (
          <div className="map-settings">
            <h4>{t('地图呈现')}</h4>
            <label>
              {t('地图主题')}
              <select
                value={appearance.theme}
                onChange={(e) =>
                  setAppearance((a) => ({ ...a, theme: e.target.value as MapAppearance['theme'] }))
                }
              >
                <option value="app">{t('跟随日夜模式')}</option>
                <option value="dark">{t('深色')}</option>
                <option value="light">{t('浅色')}</option>
              </select>
            </label>
            {mode === 'globe' && (
              <label>
                {t('地球底图')}
                <select
                  value={satellite ? (onlineImagery ? 'online' : 'satellite') : 'plain'}
                  onChange={(e) => {
                    setSatellite(e.target.value !== 'plain');
                    setOnlineImagery(e.target.value === 'online');
                  }}
                >
                  <option value="plain">{t('普通地图')}</option>
                  <option value="satellite">{t('卫星影像 · 离线')}</option>
                  <option value="online">{t('高清卫星 · NASA 在线')}</option>
                </select>
              </label>
            )}
            {!airportView && (
              <>
                <label>
                  {t('边界层级')}
                  <select
                    value={boundary}
                    onChange={(e) => setBoundary(e.target.value as Boundary)}
                  >
                    <option value="country">{t('国家 / 地区')}</option>
                    <option value="province">{t('国家 + 省 / 州')}</option>
                    <option value="continent">{t('大洲分区')}</option>
                    <option value="none">{t('仅陆地轮廓')}</option>
                  </select>
                </label>
                <fieldset className="route-colors">
                  <legend>{t('航线颜色 · 到达大洲')}</legend>
                  {Object.entries(continentNames).map(([code, name]) => (
                    <label key={code}>
                      {t(name)}
                      <input
                        type="color"
                        value={palette[code]}
                        aria-label={t`${t(name)}航线颜色`}
                        onInput={(e) => {
                          const color = e.currentTarget.value;
                          setAppearance((a) => ({
                            ...a,
                            colors: {
                              ...a.colors,
                              [mapMode]: { ...a.colors[mapMode], [code]: color },
                            },
                          }));
                        }}
                      />
                    </label>
                  ))}
                  <button
                    onClick={() =>
                      setAppearance((a) => ({ ...a, colors: { ...a.colors, [mapMode]: {} } }))
                    }
                  >
                    {t('恢复当前主题默认配色')}
                  </button>
                </fieldset>
                <label>
                  {t('重复航线')}
                  <select
                    value={lineMode}
                    onChange={(e) => setLineMode(e.target.value as LineMode)}
                  >
                    <option value="weighted">{t('按飞行频次加粗')}</option>
                    <option value="uniform">{t('合并显示 · 等宽')}</option>
                    <option value="individual">{t('每次飞行单独显示')}</option>
                  </select>
                </label>
                <p>
                  {t('航线为机场间示意曲线。')}
                  {mode === 'globe' && (
                    <>
                      <br />
                      {t(
                        onlineImagery && satellite
                          ? 'NASA Blue Marble 高清卫星图，需联网；不是实时影像。'
                          : '卫星影像为静态 NASA Blue Marble。',
                      )}
                    </>
                  )}
                  {mode === 'globe' && satellite && onlineImagery && (
                    <>
                      <br />
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => setOnlineImagery(false)}
                      >
                        {t('加载缓慢？切换离线影像')}
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        )}
        {hover && <div className="map-hover">{hover}</div>}
        {!routes.length && geometryReady && (
          <div className="map-empty">{t('这个范围内还没有飞行记录')}</div>
        )}
      </div>
      <div className="map-bottom">
        <span>
          <i />
          {routes.length}
          {t(' 条航线 ')}
          <b>·</b> {airports.length}
          {t(' 座机场')}
        </span>
        <span className="map-hint">
          {mode === 'globe'
            ? t('拖动旋转 · 滚轮缩放')
            : mode === 'map'
              ? t('拖动平移 · 滚轮在鼠标位置缩放')
              : t(airportView ? '拖动平移 · 滚轮缩放 · 点击机场查看航线' : '点击航线查看记录')}
        </span>
        <small>Natural Earth{satellite && mode === 'globe' ? ' · NASA' : ''}</small>
      </div>
    </section>
  );
}
