export type MapTheme = 'dark' | 'light';
export const routePalettes: Record<MapTheme, Record<string, string>> = {
  dark: {
    AS: '#72d8bd',
    EU: '#f4bf78',
    NA: '#92b9ee',
    AF: '#d2b4ef',
    SA: '#e59f9a',
    OC: '#c5d988',
    AN: '#cbd5df',
  },
  light: {
    AS: '#087e70',
    EU: '#b96a12',
    NA: '#346abd',
    AF: '#8052b0',
    SA: '#bb4e56',
    OC: '#6e7e1e',
    AN: '#536979',
  },
};
export const mapThemes = {
  dark: {
    ocean: '#0b2330',
    land: '#19323e',
    border: '#496773',
    grid: '#26404c',
    dot: '#b3e5c7',
    text: '#d1e4e5',
    dim: '#365665',
    continents: ['#163e43', '#253f53', '#3c433b', '#303f50', '#284e46', '#3d3d52', '#354958'],
  },
  light: {
    ocean: '#e5eff3',
    land: '#f8faf7',
    border: '#b7c9cc',
    grid: '#cfdee3',
    dot: '#125e58',
    text: '#244c55',
    dim: '#bdcbd0',
    continents: ['#d4e9de', '#dde5f2', '#f0e6d5', '#d9e7f0', '#dcebd5', '#e8dff1', '#eef2f3'],
  },
};
export const continentNames: Record<string, string> = {
  AS: '亚洲',
  EU: '欧洲',
  NA: '北美洲',
  AF: '非洲',
  SA: '南美洲',
  OC: '大洋洲',
  AN: '南极洲',
};
const preferenceKey = 'skytrace-map-appearance';
export interface MapAppearance {
  theme: MapTheme;
  colors: Record<MapTheme, Record<string, string>>;
}
export function readMapAppearance(): MapAppearance {
  const result: MapAppearance = { theme: 'dark', colors: { dark: {}, light: {} } };
  try {
    const stored = JSON.parse(localStorage.getItem(preferenceKey) || '{}');
    if (stored.theme === 'light') result.theme = 'light';
    for (const theme of ['dark', 'light'] as const)
      for (const code of Object.keys(continentNames)) {
        const color = stored.colors?.[theme]?.[code];
        if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
          result.colors[theme][code] = color;
      }
  } catch {
    /* Invalid or unavailable browser storage falls back to accessible defaults. */
  }
  return result;
}
export function saveMapAppearance(value: MapAppearance) {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(value));
  } catch {
    /* Preferences remain usable for this session. */
  }
}
