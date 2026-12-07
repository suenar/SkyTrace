import { useMemo, useState, type ReactNode } from 'react';
import { t, getLocale } from '../i18n';
import {
  ArrowRight,
  ArrowUpRight,
  Menu,
  Plane,
  MapPin,
  Globe2,
  Route as RouteIcon,
  Clock,
  Compass,
} from 'lucide-react';
import type { Breakdown, Route, Summary } from '../../shared/types';
import { aircraftModelBreakdown } from '../../shared/analytics';
import { airportName, fmt } from '../api';
import { readPreference, savePreference } from '../lib/environment';
import { useStatisticsOrder } from '../lib/use-statistics-order';
export function Metrics({ summary: s }: { summary: Summary }) {
  return (
    <div className="metrics">
      {[
        {
          label: t('飞行次数'),
          value: fmt(s.totalFlights),
          unit: t('次'),
          Icon: Plane,
          sub: t('当前筛选记录'),
        },
        {
          label: t('飞行里程'),
          value: fmt(s.distanceKm),
          unit: 'km',
          Icon: RouteIcon,
          sub: t`相当于绕地球 ${(s.distanceKm / 40075).toFixed(1)} 圈`,
        },
        {
          label: t('抵达机场'),
          value: fmt(s.airports),
          unit: t('座'),
          Icon: MapPin,
          sub: t`${s.routes} 条不同方向的航线`,
        },
        {
          label: t('国家 / 地区'),
          value: fmt(s.countries),
          unit: t('国家 / 地区'),
          Icon: Globe2,
          sub: t`跨越 ${s.continents} 个大洲`,
        },
      ].map(({ label, value, unit, Icon, sub }) => (
        <article key={label}>
          <div className="metric-label">
            {label}
            <Icon size={17} />
          </div>
          <div className="metric-value">
            {value}
            <span>{unit}</span>
          </div>
          <p>{sub}</p>
        </article>
      ))}
    </div>
  );
}
const breakdownTitles = {
  airline: '航空公司',
  aircraft: '机型',
  alliance: '航空联盟',
  origin: '出发机场',
  destination: '到达机场',
  country: '目的地国家 / 地区',
  continent: '目的地大洲',
};
const cardTitles = { ...breakdownTitles, routes: '高频航线' };
type Card = keyof typeof cardTitles;
const defaultOrder = Object.keys(cardTitles) as Card[];
const aircraftModeKey = 'skytrace.statistics.aircraftMode';

function barColor(index: number, count: number) {
  const accent = count > 1 ? 100 - (index / (count - 1)) * 60 : 100;
  return `color-mix(in oklab, var(--accent) ${accent}%, var(--surface))`;
}

export function BreakdownChart({
  summary,
  dimension,
  compact = false,
  detail,
  action,
}: {
  summary: Summary;
  dimension: keyof typeof breakdownTitles;
  compact?: boolean;
  detail?: { mode: 'model' | 'variant'; values: Breakdown[]; control: ReactNode };
  action?: ReactNode;
}) {
  const values = detail?.values ?? summary.breakdowns[dimension] ?? [];
  const displayed = compact ? values.slice(0, 5) : values;
  return (
    <article className={`chart-card ${compact ? 'compact' : ''}`}>
      <div className="section-heading">
        <div className="breakdown-title">
          <h3>{t(breakdownTitles[dimension])}</h3>
          {detail?.control}
        </div>
        <span className="subtle">
          {values.length}
          {t(' 类')}
        </span>
        {action}
      </div>
      {compact && !values.length && <p className="empty-chart">{t('这个范围内暂无记录')}</p>}
      {!!values.length && (
        <div className="bars" key={detail?.mode}>
          {displayed.map((v, i) => {
            const label = getLocale() === 'en' && v.labelEn ? v.labelEn : t(v.label);
            const color = barColor(i, displayed.length);
            return (
              <div className="bar-item" key={v.key ?? v.label}>
                <div>
                  <span>
                    <i style={{ background: color }} />
                    {label}
                  </span>
                  <small>
                    {v.count} <b>·</b> {v.percent.toFixed(1)}%
                  </small>
                </div>
                <div className="bar-track">
                  <span style={{ width: `${v.percent}%`, background: color }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function PopularRoutes({
  routes,
  onRoute,
  selected = [],
  limit = 4,
  action,
}: {
  routes: Route[];
  onRoute: (route: Route, additive: boolean) => void;
  selected?: string[];
  limit?: number;
  action?: ReactNode;
}) {
  return (
    <article className="popular-routes">
      <div className="section-heading">
        <div>
          <h3>{t('高频航线')}</h3>
        </div>
        {action ?? <ArrowUpRight size={18} />}
      </div>
      {routes.slice(0, limit).map((r, i) => (
        <button
          key={r.key}
          className={selected.includes(r.key) ? 'selected' : ''}
          onClick={(e) => onRoute(r, e.metaKey || e.ctrlKey)}
        >
          <span className="rank">0{i + 1}</span>
          <span className="route-label">
            <b>
              {r.origin.code}
              <ArrowRight size={13} />
              {r.destination.code}
            </b>
            <small>
              {airportName(r.origin)} · {airportName(r.destination)}
            </small>
          </span>
          <strong>
            {r.count}
            <small>{t(' 次')}</small>
          </strong>
        </button>
      ))}
      {!routes.length && <p className="empty-chart">{t('暂无航线')}</p>}
    </article>
  );
}

export function Statistics({
  summary: s,
  onYear,
  routes,
  onRoute,
}: {
  summary: Summary;
  onYear: (year: string) => void;
  routes: Route[];
  onRoute: (route: Route) => void;
}) {
  const [aircraftMode, setAircraftMode] = useState<'model' | 'variant'>(() =>
    readPreference(aircraftModeKey) === 'variant' ? 'variant' : 'model',
  );
  const [announcement, setAnnouncement] = useState('');
  const { grid, order, dragHandlers, handleKey } = useStatisticsOrder(
    defaultOrder,
    (card, position) => setAnnouncement(t`${t(cardTitles[card])}已移至第 ${position + 1} 位`),
  );
  // Older local services only send the variant breakdown. It contains all the counts we need.
  const mainModels = useMemo(
    () => s.breakdowns.aircraftModel ?? aircraftModelBreakdown(s.breakdowns.aircraft ?? []),
    [s.breakdowns],
  );
  const aircraftDetail = {
    mode: aircraftMode,
    values: aircraftMode === 'model' ? mainModels : (s.breakdowns.aircraft ?? []),
    control: (
      <div className="aircraft-grouping" role="group" aria-label={t('机型统计方式')}>
        {(['model', 'variant'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={aircraftMode === mode}
            onClick={() => {
              setAircraftMode(mode);
              savePreference(aircraftModeKey, mode);
            }}
          >
            {t(mode === 'model' ? '主型号' : '子型号')}
          </button>
        ))}
      </div>
    ),
  };
  const maximum = Math.max(...s.years.map((v) => v.count), 1);
  return (
    <>
      <div className="stats-top">
        <article className="chart-card year-chart">
          <div className="section-heading">
            <div>
              <h3>{t('年度飞行次数')}</h3>
            </div>
            <ArrowUpRight size={20} />
          </div>
          <div className="year-bars">
            {s.years.map((v) => (
              <button
                key={getLocale() === 'en' && v.labelEn ? v.labelEn : t(v.label)}
                title={t`${getLocale() === 'en' && v.labelEn ? v.labelEn : t(v.label)} 年 · ${v.count} 次，点击筛选`}
                onClick={() => onYear(v.label)}
              >
                <strong>{v.count}</strong>
                <span style={{ height: `${Math.max(4, (v.count / maximum) * 135)}px` }} />
                <small>{getLocale() === 'en' && v.labelEn ? v.labelEn : t(v.label)}</small>
              </button>
            ))}
          </div>
        </article>
        <article className="time-card">
          <Clock size={25} />
          <span>{t('累计飞行时长')}</span>
          <strong>
            {fmt(Math.floor(s.durationMinutes / 60))}
            <small>{t('小时')}</small>
          </strong>
          <p>
            {s.knownDurationCount} / {s.totalFlights}
            {t(' 条记录可计算时长')}
          </p>
        </article>
      </div>
      <div className="stats-grid" ref={grid} {...dragHandlers}>
        {order.map((card) => {
          const handle = (
            <button
              type="button"
              className="stats-handle"
              aria-label={t`调整${t(cardTitles[card])}的位置`}
              title={t('拖动或使用方向键调整位置')}
              onKeyDown={(event) => {
                if (handleKey(card, event.key)) event.preventDefault();
              }}
            >
              <Menu size={16} aria-hidden="true" />
            </button>
          );
          return (
            <div className="stats-card" key={card} data-stat-card={card}>
              <div className="stats-surface">
                {card === 'routes' ? (
                  <PopularRoutes routes={routes} onRoute={onRoute} limit={5} action={handle} />
                ) : (
                  <BreakdownChart
                    summary={s}
                    dimension={card}
                    detail={card === 'aircraft' ? aircraftDetail : undefined}
                    action={handle}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="stats-announcement" role="status">
        {announcement}
      </div>
      <p className="data-note">
        <Compass size={15} />
        {t('分类比例以当前筛选航班数为分母；国家与大洲分类按目的地，足迹总数统计起降两端。')}
        {s.estimatedDistanceCount}
        {t(' 条记录使用大圆估算里程。')}
      </p>
    </>
  );
}
