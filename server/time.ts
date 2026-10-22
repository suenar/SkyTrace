import { Temporal } from '@js-temporal/polyfill';
import type { Airport, Flight, FlightInput } from '../shared/types';

export function flightTime(
  f: FlightInput,
  origin: Airport,
  destination: Airport,
): Pick<Flight, 'durationMinutes' | 'durationSource' | 'inferredArrivalDate' | 'timeWarning'> {
  const unknown = (warning: string) => ({
    durationMinutes: null,
    durationSource: 'unknown' as const,
    inferredArrivalDate: '',
    timeWarning: warning,
  });
  if (f.durationMinutes !== null)
    return {
      durationMinutes: f.durationMinutes,
      durationSource: 'manual',
      inferredArrivalDate: '',
      timeWarning: '',
    };
  if (!f.departureTime || !f.arrivalTime || !origin.timezone || !destination.timezone)
    return unknown('缺少时间或机场时区');
  try {
    // Reject repeated and nonexistent wall-clock times at DST transitions instead of choosing silently.
    const depart = Temporal.PlainDateTime.from(`${f.date}T${f.departureTime}`).toZonedDateTime(
      origin.timezone,
      { disambiguation: 'reject' },
    );
    const dates = f.arrivalDate
      ? [f.arrivalDate]
      : [-1, 0, 1, 2].map((offset) =>
          Temporal.PlainDate.from(f.date).add({ days: offset }).toString(),
        );
    const candidates: { date: string; minutes: number }[] = [];
    let ambiguous = false;
    for (const date of dates) {
      try {
        const arrive = Temporal.PlainDateTime.from(`${date}T${f.arrivalTime}`).toZonedDateTime(
          destination.timezone,
          { disambiguation: 'reject' },
        );
        const minutes = Number(
          (arrive.epochNanoseconds - depart.epochNanoseconds) / 60_000_000_000n,
        );
        // Without an arrival date, choose only a unique positive duration within 24h.
        if (minutes > 0 && minutes <= (f.arrivalDate ? 3000 : 1440))
          candidates.push({ date, minutes });
      } catch {
        ambiguous = true;
      }
    }
    if (ambiguous) return unknown('夏令时切换存在时间歧义，请填写实际飞行时长');
    if (candidates.length !== 1) return unknown('无法唯一确定到达日期，请补充到达日期或飞行时长');
    return {
      durationMinutes: candidates[0].minutes,
      durationSource: f.arrivalDate ? 'timezone' : 'inferred',
      inferredArrivalDate: f.arrivalDate ? '' : candidates[0].date,
      timeWarning: f.arrivalDate ? '' : '到达日期按 24 小时内的唯一正时长推断，请核对',
    };
  } catch {
    return unknown('时区或夏令时转换存在歧义，请填写实际飞行时长');
  }
}
