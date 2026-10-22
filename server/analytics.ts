import type { Filters } from '../shared/types';
import { validDate, ValidationError } from './validation';
export { filterFlights, dashboard } from '../shared/analytics';

export function parseFilters(query: Record<string, unknown>): Partial<Filters> {
  const keys = [
    'from',
    'to',
    'airline',
    'alliance',
    'aircraft',
    'origin',
    'destination',
    'country',
    'continent',
    'status',
    'search',
  ] as const;
  const result: Partial<Filters> = {};
  for (const key of keys) {
    if (query[key] !== undefined && typeof query[key] !== 'string')
      throw new ValidationError(`无效筛选项 ${key}`);
    result[key] = ((query[key] as string) || '').trim();
  }
  if ((result.from && !validDate(result.from)) || (result.to && !validDate(result.to)))
    throw new ValidationError('日期筛选无效');
  if (result.from && result.to && result.from > result.to)
    throw new ValidationError('开始日期不能晚于结束日期');
  if (result.status && !['completed', 'planned', 'cancelled'].includes(result.status))
    throw new ValidationError('记录状态无效');
  return result;
}
