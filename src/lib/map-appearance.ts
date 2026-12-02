import { appThemes, type ThemeColor, type ThemeMode } from './app-theme';
import { readPreference, savePreference } from './environment';

type MapTheme = ThemeMode | 'app';
export const routePalettes: Record<ThemeMode, Record<string, string>> = {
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
const continentFills = {
  dark: ['#163e43', '#253f53', '#3c433b', '#303f50', '#284e46', '#3d3d52', '#354958'],
  light: ['#d4e9de', '#dde5f2', '#f0e6d5', '#d9e7f0', '#dcebd5', '#e8dff1', '#eef2f3'],
};

function blend(base: string, color: string, amount: number) {
  const a = Number.parseInt(base.slice(1), 16);
  const b = Number.parseInt(color.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const start = (a >> shift) & 255;
    const end = (b >> shift) & 255;
    return Math.round(start + (end - start) * amount)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

export function getMapPalette(color: ThemeColor, mode: ThemeMode) {
  const app = appThemes[color][mode];
  const dark = mode === 'dark';
  // Use resolved hex colors so the WebGL materials and map controls share a palette.
  const background = blend(app.page, app.accent, dark ? 0.06 : 0.1);
  const ocean = dark ? blend(background, app.surface, 0.56) : blend(background, app.accent, 0.08);
  const land = dark ? blend(app.surface, app.accent, 0.1) : app.paper;
  return {
    background,
    ocean,
    land,
    border: blend(land, app.muted, dark ? 0.44 : 0.4),
    grid: blend(background, app.muted, 0.18),
    dot: app.accent,
    text: app.ink,
    muted: app.muted,
    panel: app.paper,
    frame: app.border,
    atmosphere: blend(ocean, app.accent, dark ? 0.68 : 0.58),
    footprint: blend(background, app.muted, dark ? 0.62 : 0.56),
    dim: blend(ocean, app.muted, 0.3),
    continents: continentFills[mode].map((fill) => blend(land, fill, 0.55)),
  };
}
export type MapPalette = ReturnType<typeof getMapPalette>;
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
  colors: Record<ThemeMode, Record<string, string>>;
}
export function readMapAppearance(): MapAppearance {
  const result: MapAppearance = { theme: 'app', colors: { dark: {}, light: {} } };
  try {
    const stored = JSON.parse(readPreference(preferenceKey) || '{}');
    if (stored.theme === 'light' || stored.theme === 'dark') result.theme = stored.theme;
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
  savePreference(preferenceKey, JSON.stringify(value));
}
