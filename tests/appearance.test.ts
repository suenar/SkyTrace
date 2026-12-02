import { afterEach, expect, it, vi } from 'vitest';
import { appThemes, themeColors } from '../src/lib/app-theme';
import { getMapPalette, readMapAppearance, saveMapAppearance } from '../src/lib/map-appearance';

function luminance(hex: string) {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(a: string, b: string) {
  const [first, second] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (first + 0.05) / (second + 0.05);
}

afterEach(() => vi.unstubAllGlobals());

it.each(['light', 'dark'] as const)(
  'keeps %s app and map palettes distinct and readable',
  (mode) => {
    for (const { id } of themeColors) {
      const app = appThemes[id][mode];
      for (const surface of [app.page, app.paper, app.surface]) {
        expect(contrast(app.ink, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(app.muted, surface)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(app.accent, app['accent-on'])).toBeGreaterThanOrEqual(4.5);
      const map = getMapPalette(id, mode);
      for (const surface of [map.panel, map.background, map.land, map.ocean]) {
        expect(contrast(map.text, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(map.dot, surface)).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(map.footprint, map.background)).toBeGreaterThanOrEqual(1.5);
    }
    for (const key of ['background', 'ocean', 'land', 'panel', 'muted', 'footprint'] as const)
      expect(new Set(themeColors.map(({ id }) => getMapPalette(id, mode)[key])).size).toBe(4);
  },
);

it('defaults to matching the app and carries existing map overrides forward', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  expect(readMapAppearance().theme).toBe('app');
  storage.set(
    'skytrace-map-appearance',
    JSON.stringify({ theme: 'dark', colors: { dark: { AS: '#123456', EU: 'invalid' } } }),
  );
  const legacy = readMapAppearance();
  expect(legacy).toEqual({ theme: 'dark', colors: { dark: { AS: '#123456' }, light: {} } });
  saveMapAppearance({ ...legacy, theme: 'app' });
  expect(readMapAppearance()).toEqual({ ...legacy, theme: 'app' });
});
