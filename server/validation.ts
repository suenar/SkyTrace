import { z } from 'zod';
import type { FlightInput } from '../shared/types';

const text = (length = 200) => z.string().trim().max(length).default('');
const code = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/, '请输入三位 IATA 机场代码'));
export const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value &&
  value >= '1900-01-01' &&
  value <= '2100-12-31';
const time = text(5).refine((v) => !v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), '时间格式应为 HH:mm');
export const flightSchema = z
  .object({
    date: z.string().refine(validDate, '请输入有效的出发日期 YYYY-MM-DD'),
    flightNumber: z
      .string()
      .transform((v) => v.replace(/\s/g, '').toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/, '请输入有效的航班号，例如 CA1234')),
    airline: z.string().trim().min(1, '请填写航空公司').max(100),
    airlineId: text(100),
    origin: code,
    destination: code,
    departureTime: time,
    arrivalTime: time,
    arrivalDate: text(10).refine((v) => !v || validDate(v), '到达日期无效'),
    durationMinutes: z.number().int().positive().max(3000).nullable().default(null),
    distanceKm: z.number().positive().max(50000).nullable().default(null),
    aircraft: text(100),
    registration: text(50),
    cabin: text(50),
    seat: text(20),
    ticketNumber: text(100),
    ticketStatus: text(50),
    status: z.enum(['completed', 'planned', 'cancelled']).default('completed'),
    allianceOverride: z
      .enum(['', '星空联盟', '天合联盟', '寰宇一家', '无联盟', '未知'])
      .default(''),
    notes: text(2000),
    enrichmentSource: text(300),
  })
  .refine((v) => v.origin !== v.destination, {
    message: '出发机场与到达机场不能相同',
    path: ['destination'],
  });

export function validateFlight(input: unknown): FlightInput {
  const result = flightSchema.safeParse(input);
  if (!result.success)
    throw new ValidationError(
      result.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('；'),
    );
  return result.data;
}
export class ValidationError extends Error {}
export class ConflictError extends Error {}
export class NotFoundError extends Error {}
export const uniqueKey = (f: FlightInput) =>
  [f.date, f.flightNumber, f.origin, f.destination].join('|');
