import { useEffect, useMemo, useState } from 'react';
import type { Object3D } from 'three';
import type { GlobeAssetManifest, GlobeMeshPart } from '../../shared/globe-assets';
import {
  createGlobeBorder,
  createGlobeLand,
  loadGlobeManifest,
  loadGlobeMesh,
  type GlobeMeshAsset,
} from './globe-geometry';
import { mapThemes } from './map-appearance';

const continents = [
  'Asia',
  'Europe',
  'Africa',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
];
export const globeObject = (d: object) => (d as { object: Object3D }).object;
// Supplying an update callback prevents the globe library from clearing static objects on updates.
export const keepGlobeObject = () => {};

function useMesh(part: GlobeMeshPart | undefined, enabled: boolean, fail: (error: string) => void) {
  const [asset, setAsset] = useState<GlobeMeshAsset>();
  useEffect(() => {
    if (!part || !enabled) return;
    let active = true;
    loadGlobeMesh(part)
      .then((value) => {
        if (active) setAsset(value);
      })
      .catch(() => {
        if (active) fail('地图基础数据加载失败');
      });
    return () => {
      active = false;
    };
  }, [part, enabled, fail]);
  return asset;
}

export function useGlobeGeometry(
  enabled: boolean,
  boundary: string,
  satellite: boolean,
  theme: typeof mapThemes.dark,
) {
  const [manifest, setManifest] = useState<GlobeAssetManifest>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    loadGlobeManifest()
      .then((value) => {
        if (active) setManifest(value);
      })
      .catch(() => {
        if (active) setError('地图基础数据加载失败');
      });
    return () => {
      active = false;
    };
  }, []);
  const landAsset = useMesh(manifest?.land, enabled && !satellite, setError);
  const countryAsset = useMesh(
    manifest?.country,
    enabled && (boundary === 'country' || boundary === 'province'),
    setError,
  );
  const provinceAsset = useMesh(manifest?.province, enabled && boundary === 'province', setError);
  const land = useMemo(() => landAsset && createGlobeLand(landAsset), [landAsset]);
  const country = useMemo(() => countryAsset && createGlobeBorder(countryAsset), [countryAsset]);
  const province = useMemo(
    () => provinceAsset && createGlobeBorder(provinceAsset),
    [provinceAsset],
  );
  const landEntry = useMemo(() => land && { object: land }, [land]);
  const countryEntry = useMemo(() => country && { object: country }, [country]);
  const provinceEntry = useMemo(() => province && { object: province }, [province]);
  const objects = useMemo(
    () => [landEntry, countryEntry, provinceEntry].filter((o): o is NonNullable<typeof o> => !!o),
    [landEntry, countryEntry, provinceEntry],
  );
  useEffect(() => {
    if (land && landAsset) {
      land.visible = !satellite;
      land.material.forEach((m, i) => {
        const index = continents.indexOf(landAsset.part.groups[i].continent);
        m.color.set(boundary === 'continent' && index >= 0 ? theme.continents[index] : theme.land);
      });
    }
    if (country) {
      country.visible = boundary === 'country' || boundary === 'province';
      country.material.color.set(satellite ? '#e7edf1' : theme.border);
      country.material.opacity = 0.9;
    }
    if (province) {
      province.visible = boundary === 'province';
      province.material.color.set(satellite ? '#e7edf1' : theme.border);
      province.material.opacity = 0.75;
    }
  }, [land, landAsset, country, province, satellite, boundary, theme]);
  // Each mesh owns its GPU resources; decoded source buffers are cached for later view switches.
  useEffect(
    () => () => {
      land?.geometry.dispose();
      land?.material.forEach((m) => m.dispose());
    },
    [land],
  );
  useEffect(
    () => () => {
      country?.geometry.dispose();
      country?.material.dispose();
    },
    [country],
  );
  useEffect(
    () => () => {
      province?.geometry.dispose();
      province?.material.dispose();
    },
    [province],
  );
  const ready =
    !!manifest &&
    (satellite || !!land) &&
    (!['country', 'province'].includes(boundary) || !!country) &&
    (boundary !== 'province' || !!province);
  return { objects, labels: manifest?.labels, error, ready };
}
