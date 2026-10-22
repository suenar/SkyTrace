import { readFileSync } from 'node:fs';
import type { AirlineIdentity } from '../shared/types';
export interface AirlineAssignment {
  id: string;
  code: string;
  name: string;
  nameZh: string;
  aliases: string[];
  validFrom: string;
  validTo: string;
  remark?: string;
}
export const airlineAssignments: AirlineAssignment[] = JSON.parse(
  readFileSync(new URL('../data/airline-history.json', import.meta.url), 'utf8'),
);
export function resolveAirline(
  input: string,
  date: string,
  identity = '',
  assignments = airlineAssignments,
): AirlineIdentity {
  const value = input.trim(),
    normalized = value.toLocaleLowerCase();
  const matches = assignments.filter(
    (a) =>
      date >= a.validFrom &&
      (!a.validTo || date < a.validTo) &&
      (!identity || a.id === identity) &&
      [a.code, a.name, a.nameZh, ...a.aliases].some((v) => v.toLocaleLowerCase() === normalized),
  );
  // Codes are time-scoped assignments, never company identifiers. Ambiguous assignments stay unresolved.
  if (matches.length !== 1)
    return {
      id: '',
      code: /^[a-z0-9]{2}$/i.test(value) ? value.toUpperCase() : '',
      name: value,
      nameZh: value,
      resolved: false,
      remark: matches.length
        ? 'Ambiguous historical airline assignment'
        : 'Outside the curated airline assignment coverage',
    };
  const { id, code, name, nameZh, validFrom, validTo } = matches[0];
  return { id, code, name, nameZh, validFrom, validTo, resolved: true };
}
export { airlineGroupKey } from '../shared/display-data';

export function airlineDisplayIdentity(
  snapshot: AirlineIdentity,
  date: string,
  assignments = airlineAssignments,
): AirlineIdentity {
  if (!snapshot.resolved) return snapshot;
  // Correct display aliases only within the saved company/code/date assignment; never reassign history.
  const matches = assignments.filter(
    (a) =>
      a.id === snapshot.id &&
      a.code === snapshot.code &&
      date >= a.validFrom &&
      (!a.validTo || date < a.validTo),
  );
  return matches.length === 1
    ? { ...snapshot, name: matches[0].name, nameZh: matches[0].nameZh }
    : snapshot;
}
