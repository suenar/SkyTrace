import { t, getLocale } from '../i18n';
import {
  ArrowUpRight,
  Plane,
  MapPin,
  Globe2,
  Route as RouteIcon,
  Clock,
  Compass,
} from 'lucide-react';
import type { Summary } from '../../shared/types';
import { fmt } from '../api';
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
const titles: Record<string, string> = {
  airline: '航空公司',
  aircraft: '机型',
  alliance: '航空联盟',
  origin: '出发机场',
  destination: '到达机场',
  country: '目的地国家 / 地区',
  continent: '目的地大洲',
};
const breakdownColors = [
  'var(--accent)',
  'color-mix(in srgb, var(--accent) 74%, var(--surface))',
  'color-mix(in srgb, var(--accent) 54%, var(--surface))',
  'color-mix(in srgb, var(--accent) 40%, var(--surface))',
  'color-mix(in srgb, var(--accent) 32%, var(--surface))',
];
export function BreakdownChart({
  summary,
  dimension,
  compact = false,
}: {
  summary: Summary;
  dimension: string;
  compact?: boolean;
}) {
  const values = summary.breakdowns[dimension] || [];
  const displayed = compact ? values.slice(0, 5) : values;
  return (
    <article className={`chart-card ${compact ? 'compact' : ''}`}>
      <div className="section-heading">
        <div>
          <h3>{t(titles[dimension])}</h3>
        </div>
        <span className="subtle">
          {values.length}
          {t(' 类')}
        </span>
      </div>
      {!values.length ? (
        <p className="empty-chart">{t('这个范围内暂无记录')}</p>
      ) : (
        <div className="bars">
          {displayed.map((v, i) => (
            <div
              className="bar-item"
              key={getLocale() === 'en' && v.labelEn ? v.labelEn : t(v.label)}
            >
              <div>
                <span>
                  <i
                    style={{
                      background: breakdownColors[i % breakdownColors.length],
                    }}
                  />
                  {getLocale() === 'en' && v.labelEn ? v.labelEn : t(v.label)}
                </span>
                <small>
                  {v.count} <b>·</b> {v.percent.toFixed(1)}%
                </small>
              </div>
              <div className="bar-track">
                <span
                  style={{
                    width: `${v.percent}%`,
                    background: breakdownColors[i % breakdownColors.length],
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
export function Statistics({
  summary: s,
  onYear,
}: {
  summary: Summary;
  onYear: (year: string) => void;
}) {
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
      <div className="stats-grid">
        {Object.keys(titles).map((key) => (
          <BreakdownChart key={key} summary={s} dimension={key} />
        ))}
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
