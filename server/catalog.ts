import { readFileSync } from 'node:fs';
import type { Airport } from '../shared/types';

export const airportSeeds: Airport[] = JSON.parse(
  readFileSync(new URL('../data/airports.json', import.meta.url), 'utf8'),
);
export const airportAliases: Record<string, string> = JSON.parse(
  readFileSync(new URL('../data/airport-aliases.json', import.meta.url), 'utf8'),
);
export { continentNames, countryName } from '../shared/display-data';

const star = [
  'air-china',
  'shenzhen-airlines',
  'all-nippon-airways',
  'turkish-airlines',
  'egyptair',
  'united-airlines',
  'brussels-airlines',
];
const sky = ['china-eastern-airlines', 'shanghai-airlines', 'xiamenair'];
const one = ['japan-airlines', 'qatar-airways'];
const unaffiliated = [
  'china-united-airlines',
  'peach-aviation',
  'china-express-airlines',
  'sichuan-airlines',
  'grand-china-air',
  'tianjin-airlines',
  'pegasus-airlines',
  'shandong-airlines',
  'air-cairo',
  'jetstar-japan',
  'starflyer',
  'spring-airlines',
  'spring-japan',
  'eurowings',
  'hebei-airlines',
  'hainan-airlines',
  'solaseed-air',
  'qingdao-airlines',
  'beijing-capital-airlines',
  'hong-kong-airlines',
];
export function allianceFor(identity: string, date: string, override = ''): string {
  if (override) return override;
  // Membership belongs to a company, not a potentially reused IATA designator.
  if (!identity || date < '2015-01-01') return '未知';
  if (star.includes(identity)) return '星空联盟';
  if (sky.includes(identity)) return '天合联盟';
  if (one.includes(identity)) return '寰宇一家';
  if (identity === 'china-southern-airlines') return date < '2019-01-01' ? '天合联盟' : '无联盟';
  return unaffiliated.includes(identity) ? '无联盟' : '未知';
}
