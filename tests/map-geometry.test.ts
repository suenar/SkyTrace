import { describe, it, expect } from 'vitest';
import { routeCurve, routeWidth } from '../src/lib/map-geometry';
import { geoDistance } from 'd3-geo';
import { readFileSync } from 'node:fs';
describe('continuous route geometry', () => {
  it.each([
    [
      [116.4, 40],
      [121.5, 31],
    ],
    [
      [179, 20],
      [-179, 25],
    ],
    [
      [0, 89],
      [160, 85],
    ],
  ] as [[number, number], [number, number]][])(
    'preserves both airport endpoints and keeps all segments continuous',
    (a, b) => {
      const points = routeCurve(a, b, 0, 3);
      expect(points[0]).toEqual([...a, 0.008]);
      expect(points.at(-1)).toEqual([...b, 0.008]);
      for (let i = 1; i < points.length; i++) {
        expect(points[i].every(Number.isFinite)).toBe(true);
        expect(
          geoDistance(
            points[i - 1].slice(0, 2) as [number, number],
            points[i].slice(0, 2) as [number, number],
          ),
        ).toBeLessThan(0.04);
      }
    },
  );
  it('fans repeated flights without shifting endpoints and caps screen widths', () => {
    const a: [number, number] = [116, 40],
      b: [number, number] = [110, 20];
    const first = routeCurve(a, b, 0, 8),
      last = routeCurve(a, b, 7, 8);
    expect(first[0]).toEqual(last[0]);
    expect(first.at(-1)).toEqual(last.at(-1));
    expect(first[48]).not.toEqual(last[48]);
    expect(routeWidth(500, 'weighted', 100)).toBeLessThanOrEqual(3.25);
    expect(routeWidth(500, 'individual', 100)).toBeLessThan(1);
  });
  it('keeps DBF padding out of country identifiers used by localized map labels', () => {
    const countries = JSON.parse(readFileSync('public/geo/countries.json', 'utf8'));
    const china = countries.features.find(
      (f: { properties: { iso: string } }) => f.properties.iso === 'CN',
    );
    expect(china.properties).toMatchObject({ iso: 'CN', continent: 'Asia' });
    expect(china.properties.name).toContain('China');
    for (const feature of countries.features)
      for (const value of Object.values(feature.properties))
        expect(String(value)).not.toContain('\0');
  });
});
