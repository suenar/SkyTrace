import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plane,
} from 'lucide-react';
import type { Dashboard, Flight, Route } from '../../shared/types';
import { airlineName, airportName, fmt } from '../api';
import { getLocale, t } from '../i18n';
import './Journey.css';

const pageSize = 12;
const flightStatuses = { completed: '已完成', planned: '待出行', cancelled: '已取消' };
const monthFormat = {
  en: new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', timeZone: 'UTC' }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', timeZone: 'UTC' }),
};

function flightDuration(minutes: number) {
  return t`${fmt(Math.floor(minutes / 60))} 小时 ${minutes % 60} 分`;
}

function TimelineFlight({ flight, onEdit }: { flight: Flight; onEdit?: (flight: Flight) => void }) {
  const arrivalDate = flight.arrivalDate || flight.inferredArrivalDate;
  const details = [
    [t('当地出发时间'), flight.departureTime],
    [
      t('当地到达时间'),
      [
        arrivalDate &&
          `${flight.inferredArrivalDate && !flight.arrivalDate ? '≈ ' : ''}${arrivalDate}`,
        flight.arrivalTime,
      ]
        .filter(Boolean)
        .join(' '),
    ],
    [t('飞行时长'), flight.durationMinutes === null ? '' : flightDuration(flight.durationMinutes)],
    [t('机型'), flight.aircraft],
    [t('飞机注册号'), flight.registration],
    [t('记录状态'), t(flightStatuses[flight.status])],
  ];

  return (
    <details className="journey-flight">
      <summary>
        <time dateTime={flight.date}>{flight.date.slice(-2)}</time>
        <span className="journey-leg">
          <span>
            <strong>{flight.origin}</strong>
            <small>{airportName(flight.originAirport)}</small>
          </span>
          <Plane aria-hidden="true" size={16} />
          <span>
            <strong>{flight.destination}</strong>
            <small>{airportName(flight.destinationAirport)}</small>
          </span>
        </span>
        <span className="journey-flight-number">
          <strong>{flight.flightNumber}</strong>
          <small>{airlineName(flight)}</small>
        </span>
        <ChevronDown className="journey-disclosure" aria-hidden="true" size={16} />
      </summary>
      <div className="journey-flight-detail">
        <dl>
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
          <div>
            <dt>{t('飞行里程')}</dt>
            <dd>
              {flight.distanceKm === null
                ? '—'
                : `${flight.distanceEstimated ? '≈ ' : ''}${fmt(flight.distanceKm)} km`}
            </dd>
          </div>
        </dl>
        {onEdit && (
          <button type="button" className="text-link" onClick={() => onEdit(flight)}>
            {t('编辑记录')}
            <ArrowUpRight size={14} />
          </button>
        )}
      </div>
    </details>
  );
}

interface Props {
  data: Dashboard;
  page: number;
  onPage: (page: number) => void;
  onRoute: (route: Route) => void;
  onEdit?: (flight: Flight) => void;
}

export function Journey({ data, page, onPage, onRoute, onEdit }: Props) {
  const { flights, routes, summary } = data;
  const pageCount = Math.max(1, Math.ceil(flights.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  // The dashboard already sorts by departure-local date and preserves historical airport snapshots.
  const timeline = new Map<string, Flight[]>();
  for (const flight of flights.slice(start, start + pageSize)) {
    const month = flight.date.slice(0, 7);
    const group = timeline.get(month);
    if (group) group.push(flight);
    else timeline.set(month, [flight]);
  }
  const aircraft = (summary.breakdowns.aircraft || []).filter((item) => item.label !== '未知');
  const totals = [
    { label: '飞行次数', value: fmt(summary.totalFlights), unit: '' },
    {
      label: '飞行里程',
      value: `${summary.estimatedDistanceCount ? '≈ ' : ''}${fmt(summary.distanceKm)}`,
      unit: 'km',
    },
    {
      label: '已记录飞行时长',
      value: summary.knownDurationCount ? fmt(Math.floor(summary.durationMinutes / 60)) : '—',
      unit: summary.knownDurationCount ? t`小时 ${summary.durationMinutes % 60} 分` : '',
    },
  ];

  return (
    <div className="journey">
      <section className="journey-overview" aria-label={t('航程概览')}>
        <dl className="journey-totals">
          {totals.map(({ label, value, unit }) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>
                {value}
                {unit && (
                  <>
                    {' '}
                    <small>{unit}</small>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <div className="journey-footprint">
          <span>{t`${fmt(summary.routes)} 条航线`}</span>
          <span>{t`${fmt(summary.airports)} 座机场`}</span>
          <span>{t`${fmt(summary.countries)} 个国家 / 地区`}</span>
        </div>
      </section>
      <div className="journey-grid">
        <section className="journey-panel">
          <h2>{t('飞行时间线')}</h2>
          {timeline.size ? (
            Array.from(timeline, ([month, group]) => (
              <div className="journey-month" key={month}>
                <h3>{monthFormat[getLocale()].format(new Date(`${month}-01T00:00:00Z`))}</h3>
                {group.map((flight) => (
                  <TimelineFlight key={flight.id} flight={flight} onEdit={onEdit} />
                ))}
              </div>
            ))
          ) : (
            <p className="journey-empty">{t('这个范围内暂无记录')}</p>
          )}
          {pageCount > 1 && (
            <div className="journey-pagination">
              <button
                type="button"
                className="icon-button"
                aria-label={t('上一页')}
                disabled={currentPage === 1}
                onClick={() => onPage(currentPage - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              <span>
                {currentPage} / {pageCount}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={t('下一页')}
                disabled={currentPage === pageCount}
                onClick={() => onPage(currentPage + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </section>
        <div className="journey-aside">
          <section className="journey-panel">
            <h2>{t('高频航线')}</h2>
            {routes.slice(0, 5).map((route) => (
              <button
                key={route.key}
                type="button"
                className="journey-route"
                onClick={() => onRoute(route)}
                title={t('在地图上查看航线')}
              >
                <span>
                  <strong>
                    {route.origin.code}
                    <ArrowRight aria-hidden="true" size={14} />
                    {route.destination.code}
                  </strong>
                  <small>
                    {airportName(route.origin)} → {airportName(route.destination)}
                  </small>
                </span>
                <span>
                  {t`${fmt(route.count)} 次飞行`} <ArrowUpRight aria-hidden="true" size={14} />
                </span>
              </button>
            ))}
            {!routes.length && <p className="journey-empty">{t('暂无航线')}</p>}
          </section>
          <section className="journey-panel">
            <h2>{t('已登记机型')}</h2>
            {aircraft.slice(0, 5).map(({ label, count, percent }) => (
              <div className="journey-aircraft" key={label}>
                <div>
                  <span>{label}</span>
                  <small>{t`${fmt(count)} 次飞行`}</small>
                </div>
                <div className="journey-aircraft-track" aria-hidden="true">
                  <span style={{ width: `${percent}%` }} />
                </div>
              </div>
            ))}
            {!aircraft.length && <p className="journey-empty">{t('暂无机型记录')}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
