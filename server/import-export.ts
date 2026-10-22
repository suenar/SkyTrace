import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import type { Flight, FlightInput, ImportPreview, ImportRow } from '../shared/types';
import { Store } from './database';
import { ConflictError, uniqueKey, ValidationError } from './validation';
const XLSX = createRequire(import.meta.url)('xlsx') as typeof import('xlsx');

export const columns: Record<keyof FlightInput, string> = {
  date: '日期',
  flightNumber: '航班号',
  airline: '航空公司',
  airlineId: '航司身份',
  origin: '出发机场',
  destination: '到达机场',
  departureTime: '出发时间',
  arrivalTime: '到达时间',
  arrivalDate: '到达日期',
  durationMinutes: '飞行时长(分钟)',
  distanceKm: '里程数',
  aircraft: '机型',
  registration: '机身注册号',
  cabin: '舱位',
  seat: '座位',
  ticketNumber: '客票号',
  ticketStatus: '客票状态',
  status: '记录状态',
  allianceOverride: '联盟覆盖',
  notes: '备注',
  enrichmentSource: '补全来源',
};
const aliases: Record<string, string[]> = {
  origin: ['出发城市', '出发机场代码'],
  destination: ['到达城市', '到达机场代码'],
  distanceKm: ['里程', '飞行里程'],
  date: ['出发日期', '飞行日期'],
  aircraft: ['飞机型号'],
  durationMinutes: ['飞行时长'],
};
const clean = (v: unknown) =>
  String(v ?? '')
    .trim()
    .replace(/^'(?=[=+@-])/, '');
const empty = (v: unknown) => ['', '--', '—', 'N/A'].includes(clean(v));
function dateValue(v: unknown): string {
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return '';
    return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const match = clean(v).match(/^(\d{4})[年/.-](\d{1,2})[月/.-](\d{1,2})日?$/);
  return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : clean(v);
}
function timeValue(v: unknown) {
  if (empty(v)) return '';
  if (typeof v === 'number' && v >= 0 && v < 1) {
    const m = Math.round(v * 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  const m = clean(v).match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : clean(v);
}
function numeric(v: unknown, unit: RegExp): number | null {
  if (empty(v)) return null;
  const text = clean(v).replace(/,/g, '').replace(unit, '').trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new ValidationError(`无效数值：${clean(v)}`);
  return Number(text);
}
export function previewImport(store: Store, bytes: Buffer, filename: string): ImportPreview {
  if (!/\.(csv|xls|xlsx)$/i.test(filename))
    throw new ValidationError('仅支持 CSV、XLS 和 XLSX 文件');
  if (bytes.length > 10 * 1024 * 1024) throw new ValidationError('文件不能超过 10 MB');
  let book: import('xlsx').WorkBook;
  try {
    if (/\.csv$/i.test(filename)) {
      let csv: string;
      if (bytes[0] === 0xff && bytes[1] === 0xfe) csv = new TextDecoder('utf-16le').decode(bytes);
      else {
        try {
          csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          csv = new TextDecoder('gb18030').decode(bytes);
        }
      }
      book = XLSX.read(csv.replace(/^\uFEFF/, ''), { type: 'string', raw: true });
    } else book = XLSX.read(bytes, { type: 'buffer', cellDates: false, raw: true });
  } catch {
    throw new ValidationError('无法读取文件，请检查格式或移除文件密码');
  }
  const rows: ImportRow[] = [];
  const seen = new Set(store.all().map(uniqueKey));
  for (const sheet of book.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sheet], {
      header: 1,
      defval: '',
      blankrows: true,
    });
    if (!grid.length || grid.every((row) => row.every(empty))) continue;
    const headerIndex = grid
      .slice(0, 20)
      .findIndex(
        (row) =>
          row.some((v) => ['航班号', 'flightNumber'].includes(clean(v))) &&
          row.some((v) => ['日期', '出发日期', '飞行日期', 'date'].includes(clean(v))),
      );
    if (headerIndex < 0) {
      rows.push({
        sheet,
        row: 1,
        state: 'invalid',
        message: '找不到表头，需要日期、航班号、航空公司和起降机场列',
      });
      continue;
    }
    const headers = grid[headerIndex].map(clean);
    for (let index = headerIndex + 1; index < grid.length; index++) {
      const row = grid[index];
      if (row.every(empty)) continue;
      if (rows.length >= 10000) throw new ValidationError('单次最多导入 10,000 条，请拆分文件');
      const entry: ImportRow = { sheet, row: index + 1, state: 'ready', message: '' };
      rows.push(entry);
      const get = (key: keyof FlightInput) => {
        const idx = headers.findIndex(
          (h) => h === key || h === columns[key] || aliases[key]?.includes(h),
        );
        return idx < 0 ? '' : row[idx];
      };
      const ticket = clean(get('ticketStatus'));
      if (/无效票/.test(sheet) || /已退票|已换开|作废/.test(ticket)) {
        entry.state = 'excluded';
        entry.message = '无效客票不计入飞行记录';
        continue;
      }
      try {
        const origin = store.resolveAirport(clean(get('origin'))),
          destination = store.resolveAirport(clean(get('destination')));
        if (!origin || !destination)
          throw new ValidationError(
            `未匹配机场：${!origin ? clean(get('origin')) : clean(get('destination'))}。请在「机场别名」中映射后重新预览`,
          );
        const statusValue = clean(get('status'));
        const statusNames: Record<string, string> = {
          已完成: 'completed',
          待出行: 'planned',
          已取消: 'cancelled',
        };
        const status = statusValue
          ? statusNames[statusValue] || statusValue
          : /待出行/.test(sheet) || ticket === '未使用'
            ? 'planned'
            : 'completed';
        const input: Record<string, unknown> = {
          date: dateValue(get('date')),
          flightNumber: clean(get('flightNumber')),
          airline: clean(get('airline')),
          origin,
          destination,
          status,
          departureTime: timeValue(get('departureTime')),
          arrivalTime: timeValue(get('arrivalTime')),
          arrivalDate: empty(get('arrivalDate')) ? '' : dateValue(get('arrivalDate')),
          distanceKm: numeric(get('distanceKm'), /\s*(公里|km)$/i),
          durationMinutes: numeric(get('durationMinutes'), /\s*(分钟|min)$/i),
        };
        for (const key of [
          'airlineId',
          'aircraft',
          'registration',
          'cabin',
          'seat',
          'ticketNumber',
          'ticketStatus',
          'allianceOverride',
          'notes',
          'enrichmentSource',
        ] as const)
          input[key] = empty(get(key)) ? '' : clean(get(key));
        entry.flight = store.validate(input);
        const key = uniqueKey(entry.flight);
        if (seen.has(key)) {
          entry.state = 'duplicate';
          entry.message = '组合键重复，将跳过';
        } else {
          seen.add(key);
          entry.message =
            status === 'planned' ? '待出行' : status === 'cancelled' ? '已取消' : '已完成';
        }
      } catch (error) {
        entry.state = 'invalid';
        entry.message = error instanceof Error ? error.message : '记录无效';
      }
    }
  }
  if (!rows.length) throw new ValidationError('文件中没有可读取的记录');
  const counts = { ready: 0, duplicate: 0, invalid: 0, excluded: 0 };
  for (const row of rows) counts[row.state]++;
  return { token: randomUUID(), filename, rows, counts };
}
export function commitImport(store: Store, preview: ImportPreview) {
  return store.transaction(() => {
    let imported = 0,
      duplicates = preview.counts.duplicate;
    for (const row of preview.rows) {
      if (row.state !== 'ready' || !row.flight) continue;
      // Recheck uniqueness inside the transaction; the preview may be stale.
      try {
        store.create(row.flight);
        imported++;
      } catch (error) {
        if (error instanceof ConflictError) duplicates++;
        else throw error;
      }
    }
    return {
      imported,
      duplicates,
      invalid: preview.counts.invalid,
      excluded: preview.counts.excluded,
    };
  });
}
export function exportFlights(
  flights: Flight[],
  format: 'xlsx' | 'xls' | 'csv',
  template = false,
  language = 'zh-CN',
) {
  const keys = Object.keys(columns) as (keyof FlightInput)[];
  const data = flights.map((f) =>
    keys.map((k) =>
      (k === 'distanceKm' && f.distanceEstimated) ||
      (k === 'durationMinutes' && f.durationSource !== 'manual')
        ? null
        : f[k],
    ),
  );
  // Apostrophe-prefix untrusted formula-like text in CSV. XLS/XLSX use explicit string cells.
  const safe =
    format === 'csv'
      ? data.map((row) =>
          row.map((v) => (typeof v === 'string' && /^[\s]*[=+@-]/.test(v) ? `'${v}` : v)),
        )
      : data;
  const sheet = XLSX.utils.aoa_to_sheet([
    keys.map((k) => (language === 'en' ? k : columns[k])),
    ...safe,
  ]);
  sheet['!cols'] = keys.map((k) => ({ wch: k === 'notes' ? 40 : 20 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    sheet,
    language === 'en' ? (template ? 'Template' : 'Flights') : template ? '导入模板' : '飞行记录',
  );
  return XLSX.write(book, {
    type: 'buffer',
    bookType: format === 'xls' ? 'biff8' : format,
  }) as Buffer;
}
