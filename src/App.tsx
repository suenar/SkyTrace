import { t, translateMessage, useLocale } from './i18n';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Sun,
  Moon,
  Filter,
  Globe2,
  Milestone,
  MapPin,
  Navigation,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Upload,
  X,
  Pencil,
  Trash2,
  Plane,
  CheckCircle2,
  CalendarDays,
  SearchCheck,
  KeyRound,
} from 'lucide-react';
import type { Airport, Dashboard, Filters, Flight, Route } from '../shared/types';
import { defaultFilters } from '../shared/types';
import { selectRouteKeys } from './lib/map-navigation';
import { UserGuide } from './components/UserGuide';
import { AccentPicker } from './components/AccentPicker';
import { Journey } from './components/Journey';
import { isDemo, readPreference, savePreference } from './lib/environment';
import { appThemes, themeColors, type ThemeMode } from './lib/app-theme';
import { api, airportName, airlineName, countryName, fmt } from './api';
const FlightMap = lazy(() => import('./components/FlightMap'));
import { AliasDialog, FlightForm, ImportDialog, Modal } from './components/Dialogs';
import { ApiSettingsDialog, FlightEnrichmentPanel } from './components/Enrichment';
import { BreakdownChart, Metrics, Statistics } from './components/Statistics';
interface Options {
  airlines: { value: string; label: string; labelEn: string }[];
  alliances: string[];
  aircraft: string[];
  airports: Airport[];
  countries: { code: string; name: string }[];
  continents: { code: string; name: string }[];
  years: string[];
}
const tabs = [
  { id: 'atlas', label: '飞行版图', en: 'Flight atlas', Icon: Globe2 },
  { id: 'journey', label: '我的航程', en: 'Journey', Icon: Milestone },
  { id: 'stats', label: '飞行统计', en: 'Statistics', Icon: BarChart3 },
  { id: 'records', label: '飞行记录', en: 'Flight journal', Icon: BookOpen },
] as const;
const recordsPageSize = 20;
const recordsPageCount = (count: number) => Math.max(1, Math.ceil(count / recordsPageSize));

export default function App() {
  const { locale, setLocale } = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = locale === 'en' ? 'SkyTrace · Flight atlas' : 'SkyTrace · 飞行版图';
  }, [locale]);
  const [hash, setHash] = useState(() => location.hash);
  const [theme, setTheme] = useState<ThemeMode>(() =>
    readPreference('skytrace.theme') === 'dark' ? 'dark' : 'light',
  );
  const [accent, setAccent] = useState(() => {
    const saved = readPreference('skytrace.accent');
    return themeColors.find(({ id }) => id === saved)?.id ?? themeColors[0].id;
  });
  useLayoutEffect(() => {
    const root = document.documentElement;
    const palette = appThemes[accent];
    root.dataset.theme = theme;
    root.dataset.accent = accent;
    for (const [role, value] of Object.entries(palette[theme]))
      root.style.setProperty(`--${role}`, value);
    root.style.setProperty('--accent-hero-start', palette.hero[0]);
    root.style.setProperty('--accent-hero-end', palette.hero[1]);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', palette[theme].paper);
    savePreference('skytrace.theme', theme);
    savePreference('skytrace.accent', accent);
  }, [theme, accent]);
  useEffect(() => {
    const changed = () => setHash(location.hash);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const route = hash.slice(1).split('/');
  const tab = ['journey', 'stats', 'records', 'guide'].includes(route[0]) ? route[0] : 'atlas';
  const setTab = (next: string) => {
    location.hash = next;
  };
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [options, setOptions] = useState<Options>();
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [moreFilters, setMoreFilters] = useState(false);
  const [dialog, setDialog] = useState<'import' | 'flight' | 'aliases' | null>(null);
  const [editing, setEditing] = useState<Flight>();
  const [reviewing, setReviewing] = useState<Flight>();
  const [apiSettings, setApiSettings] = useState(false);
  const [deleting, setDeleting] = useState<Flight>();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedRoutes, setSelectedRoutes] = useState<string[]>([]);
  const [toast, setToast] = useState('');
  const [page, setPage] = useState(1);
  const [journeyPage, setJourneyPage] = useState(1);
  const [search, setSearch] = useState('');
  const request = useRef(0);
  const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
  const query = params.toString();
  const totalRecordPages = recordsPageCount(data?.flights.length ?? 0);
  const recordPageStart = (page - 1) * recordsPageSize;
  const pageFlights = data?.flights.slice(recordPageStart, recordPageStart + recordsPageSize) ?? [];
  // Filter changes start a new result set. Refreshing an edit keeps the current page.
  useEffect(() => setPage(1), [query]);
  useEffect(() => {
    const controller = new AbortController();
    api<Options>('/api/options', { signal: controller.signal })
      .then(setOptions)
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const id = ++request.current;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api<Dashboard>(`/api/dashboard?${query}`, { signal: controller.signal })
      .then((result) => {
        if (request.current === id) {
          setData(result);
          setPage((current) => Math.min(current, recordsPageCount(result.flights.length)));
          setSelectedRoutes([]);
        }
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => {
        if (request.current === id) setLoading(false);
      });
    setJourneyPage(1);
    return () => controller.abort();
  }, [query, revision]);
  useEffect(() => {
    const timer = setTimeout(() => setFilters((f) => ({ ...f, search })), 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  const setFilter = (key: keyof Filters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));
  const refresh = (message = '记录已保存', { preservePage = false } = {}) => {
    setDialog(null);
    setEditing(undefined);
    if (!preservePage) setPage(1);
    setRevision((v) => v + 1);
    setToast(message);
  };
  const routesSelected = data?.routes.filter((r) => selectedRoutes.includes(r.key)) || [];
  const selectRoute = (r: Route, additive = false) =>
    setSelectedRoutes((keys) => selectRouteKeys(keys, r.key, additive));
  const extraCount = Object.entries(filters).filter(
    ([k, v]) => v && !['status', 'search'].includes(k),
  ).length;
  const resetFilters = () => {
    setFilters(defaultFilters);
    setSearch('');
  };
  const exportUrl = `/api/export?${query}&lang=${locale}`;
  const select = (
    key: keyof Filters,
    label: string,
    values: { value: string; label: string }[],
  ) => (
    <label className="filter-field" key={key}>
      <span>{t(label)}</span>
      <select
        aria-label={t(label)}
        value={filters[key]}
        onChange={(e) => setFilter(key, e.target.value)}
      >
        <option value="">
          {t('全部')}
          {t(label)}
        </option>
        {values.map((v) => (
          <option key={v.value} value={v.value}>
            {t(v.label)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href={isDemo ? '#' : import.meta.env.BASE_URL}
          aria-label={t('SkyTrace 首页')}
        >
          <span className="brand-icon">
            <Navigation size={23} fill="currentColor" />
          </span>
          <span>skytrace</span>
        </a>
        <nav>
          {tabs.map(({ id, label, en, Icon }) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              <Icon size={19} />
              <span>
                {t(label)}
                {locale === 'zh-CN' && <small>{en}</small>}
              </span>
              {tab === id && <i />}
            </button>
          ))}
        </nav>
        {!isDemo && (
          <>
            <div className="sidebar-divider" />
            <div className="nav-label">{t('数据管理')}</div>
            <button className="side-action" onClick={() => setDialog('import')}>
              <Upload size={18} />
              {t('导入飞行记录')}
            </button>
            <button className="side-action" onClick={() => setDialog('aliases')}>
              <Settings2 size={18} />
              {t('机场别名')}
            </button>
          </>
        )}
        <div className="sidebar-bottom">
          <button onClick={() => setTab('guide')}>
            <BookOpen size={15} />
            {t('使用指南')}
            <ArrowUpRight size={14} />
          </button>
          <small>SKYTRACE / v0.3</small>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span>
            <Compass size={15} />
            {t(' 旅程档案 ')}
            <span>/</span>{' '}
            {t(tab === 'guide' ? '使用指南' : tabs.find((t) => t.id === tab)?.label || '')}
          </span>
          <div>
            <select
              className="language-select"
              aria-label="Language / 语言"
              value={locale}
              onChange={(e) => setLocale(e.target.value as 'en' | 'zh-CN')}
            >
              <option value="zh-CN">中文</option>
              <option value="en">English</option>
            </select>
            <button
              className="theme-toggle icon-button"
              aria-label={t(theme === 'light' ? '切换至夜间模式' : '切换至日间模式')}
              title={t(theme === 'light' ? '切换至夜间模式' : '切换至日间模式')}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <AccentPicker color={accent} onChange={setAccent} />
            <button
              className="avatar"
              aria-label={t('查看使用指南')}
              onClick={() => setTab('guide')}
            >
              S
            </button>
          </div>
        </header>
        <main>
          {isDemo && (
            <div className="demo-banner">
              {t('演示模式 · 全部行程为虚构数据')}
              <span>{t('仅供浏览')}</span>
            </div>
          )}
          {tab === 'guide' ? (
            <UserGuide section={route[1] || ''} />
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    {t(tab === 'guide' ? '使用指南' : tabs.find((t) => t.id === tab)?.label || '')}
                  </h1>
                </div>
                {!isDemo && (
                  <div className="heading-actions">
                    <button className="button secondary" onClick={() => setDialog('import')}>
                      <Upload size={16} />
                      {t('导入记录')}
                    </button>
                    <button
                      className="button primary"
                      onClick={() => {
                        setEditing(undefined);
                        setDialog('flight');
                      }}
                    >
                      <Plus size={17} />
                      {t('添加飞行')}
                    </button>
                  </div>
                )}
              </div>
              <div className="filter-bar">
                <CalendarDays size={17} />
                <select
                  aria-label={t('快捷年份')}
                  value={
                    filters.from &&
                    filters.from.endsWith('-01-01') &&
                    filters.to === `${filters.from.slice(0, 4)}-12-31`
                      ? filters.from.slice(0, 4)
                      : ''
                  }
                  onChange={(e) => {
                    const year = e.target.value;
                    setFilters((f) => ({
                      ...f,
                      from: year ? `${year}-01-01` : '',
                      to: year ? `${year}-12-31` : '',
                    }));
                  }}
                >
                  <option value="">{t('全部时间')}</option>
                  {options?.years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
                <span className="filter-separator" />
                <select
                  aria-label={t('记录状态筛选')}
                  value={filters.status}
                  onChange={(e) => setFilter('status', e.target.value)}
                >
                  <option value="completed">{t('已完成飞行')}</option>
                  <option value="planned">{t('待出行')}</option>
                  <option value="cancelled">{t('已取消')}</option>
                  <option value="">{t('全部状态')}</option>
                </select>
                <span className="filter-separator" />
                <select
                  aria-label={t('航空公司筛选')}
                  value={filters.airline}
                  onChange={(e) => setFilter('airline', e.target.value)}
                >
                  <option value="">{t('全部航空公司')}</option>
                  {options?.airlines.map((a) => (
                    <option key={a.value} value={a.value}>
                      {locale === 'en' ? a.labelEn : a.label}
                    </option>
                  ))}
                </select>
                <button
                  className={`filter-toggle ${moreFilters ? 'selected' : ''}`}
                  onClick={() => setMoreFilters(!moreFilters)}
                >
                  <SlidersHorizontal size={15} />
                  {t('更多筛选')}
                  {extraCount > 0 && <b>{extraCount}</b>}
                  <ChevronDown size={14} />
                </button>
                <span className="filter-spacer" />
                {(extraCount > 0 || filters.status !== 'completed' || filters.search) && (
                  <button className="reset-filters" onClick={resetFilters}>
                    {t('重置')}
                  </button>
                )}
                <span className="filter-result">
                  {loading ? t('更新中…') : t`${data?.flights.length || 0} 条记录`}
                </span>
              </div>
              {moreFilters && (
                <div className="expanded-filters">
                  <label className="filter-field">
                    <span>{t('开始日期')}</span>
                    <input
                      type="date"
                      aria-label={t('开始日期')}
                      value={filters.from}
                      onChange={(e) => setFilter('from', e.target.value)}
                    />
                  </label>
                  <label className="filter-field">
                    <span>{t('结束日期')}</span>
                    <input
                      type="date"
                      aria-label={t('结束日期')}
                      value={filters.to}
                      onChange={(e) => setFilter('to', e.target.value)}
                    />
                  </label>
                  {select(
                    'alliance',
                    t('航空联盟'),
                    (options?.alliances || []).map((v) => ({ value: v, label: v })),
                  )}
                  {select(
                    'aircraft',
                    t('机型'),
                    (options?.aircraft || []).map((v) => ({ value: v, label: v })),
                  )}
                  {select(
                    'origin',
                    t('出发机场'),
                    (options?.airports || []).map((a) => ({
                      value: a.code,
                      label: `${a.code} · ${airportName(a)}`,
                    })),
                  )}
                  {select(
                    'destination',
                    t('到达机场'),
                    (options?.airports || []).map((a) => ({
                      value: a.code,
                      label: `${a.code} · ${airportName(a)}`,
                    })),
                  )}
                  {select(
                    'country',
                    t('目的地国家/地区'),
                    (options?.countries || []).map((c) => ({
                      value: c.code,
                      label: countryName(c.code),
                    })),
                  )}
                  {select(
                    'continent',
                    t('目的地大洲'),
                    (options?.continents || []).map((c) => ({ value: c.code, label: t(c.name) })),
                  )}
                  <label className="filter-field">
                    <span>{t('搜索航班、机场、备注')}</span>
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t('航班、机场、备注')}
                    />
                  </label>
                </div>
              )}
              {error && (
                <div className="error" role="alert">
                  {translateMessage(error)}
                  <button className="text-link" onClick={() => setRevision((v) => v + 1)}>
                    {t('重试')}
                  </button>
                </div>
              )}
              {!data ? (
                <div className="loading-state">
                  <Navigation size={30} />
                  <p>{t('正在读取你的飞行档案…')}</p>
                </div>
              ) : (
                <div className={loading ? 'content updating' : 'content'} aria-busy={loading}>
                  {tab !== 'journey' && <Metrics summary={data.summary} />}
                  {tab === 'journey' && (
                    <Journey
                      data={data}
                      page={journeyPage}
                      onPage={setJourneyPage}
                      onRoute={(route) => {
                        setSelectedRoutes([route.key]);
                        setTab('atlas');
                      }}
                      onEdit={
                        isDemo
                          ? undefined
                          : (flight) => {
                              setEditing(flight);
                              setDialog('flight');
                            }
                      }
                    />
                  )}
                  {tab === 'atlas' && (
                    <>
                      <div className="atlas-layout">
                        <Suspense
                          fallback={
                            <div className="map-card">
                              <div className="map-canvas map-fallback">
                                {t('正在加载 3D 引擎…')}
                              </div>
                            </div>
                          }
                        >
                          <FlightMap
                            routes={data.routes}
                            color={accent}
                            appMode={theme}
                            selected={selectedRoutes}
                            onClear={() => setSelectedRoutes([])}
                            onSelect={selectRoute}
                            onSelectAirport={(siteId) =>
                              setSelectedRoutes(
                                data.routes
                                  .filter(
                                    (route) =>
                                      route.origin.siteId === siteId ||
                                      route.destination.siteId === siteId,
                                  )
                                  .map((route) => route.key),
                              )
                            }
                          />
                        </Suspense>
                        <div className="atlas-aside">
                          {routesSelected.length > 0 ? (
                            <article className="route-detail">
                              <div className="section-heading">
                                <button
                                  className="icon-button"
                                  aria-label={t('关闭航线详情')}
                                  onClick={() => setSelectedRoutes([])}
                                >
                                  <X size={16} />
                                </button>
                              </div>
                              {routesSelected.map((route) => (
                                <div key={route.key} className="selected-route-detail">
                                  <div className="route-airports">
                                    <strong>{route.origin.code}</strong>
                                    <Plane size={20} />
                                    <strong>{route.destination.code}</strong>
                                  </div>
                                  <p>
                                    {airportName(route.origin)} → {airportName(route.destination)}
                                  </p>
                                  <div className="route-info">
                                    <span>
                                      {route.count}
                                      {t(' 次飞行')}
                                    </span>
                                    <span>{fmt(route.distanceKm)} km</span>
                                  </div>
                                  <div className="route-flight-list">
                                    {route.flights.map((f) => (
                                      <button
                                        key={f.id}
                                        onClick={() => {
                                          if (isDemo) {
                                            setTab('records');
                                            return;
                                          }
                                          setEditing(f);
                                          setDialog('flight');
                                        }}
                                      >
                                        <span>
                                          {f.date}
                                          <small>{airlineName(f)}</small>
                                        </span>
                                        <strong>
                                          {f.flightNumber}
                                          <ArrowUpRight size={13} />
                                        </strong>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </article>
                          ) : (
                            <BreakdownChart summary={data.summary} dimension="airline" compact />
                          )}
                          <article className="popular-routes">
                            <div className="section-heading">
                              <div>
                                <h3>{t('高频航线')}</h3>
                              </div>
                              <ArrowUpRight size={18} />
                            </div>
                            {data.routes.slice(0, 4).map((r, i) => (
                              <button
                                key={r.key}
                                className={selectedRoutes.includes(r.key) ? 'selected' : ''}
                                onClick={(e) => selectRoute(r, e.metaKey || e.ctrlKey)}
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
                            {!data.routes.length && <p className="empty-chart">{t('暂无航线')}</p>}
                          </article>
                        </div>
                      </div>
                      <div className="section-heading journal-heading">
                        <div>
                          <h3>{t('最近的飞行')}</h3>
                        </div>
                        <button className="text-link" onClick={() => setTab('records')}>
                          {t('查看全部记录')}
                          <ArrowRight size={15} />
                        </button>
                      </div>
                      <div className="recent-flights">
                        {data.flights.slice(0, 3).map((f) => (
                          <button
                            key={f.id}
                            className="flight-ticket"
                            onClick={() => {
                              if (isDemo) {
                                setTab('records');
                                return;
                              }
                              setEditing(f);
                              setDialog('flight');
                            }}
                          >
                            <div>
                              <span>{airlineName(f)}</span>
                              <small>{f.date}</small>
                            </div>
                            <p>
                              <strong>{f.origin}</strong>
                              <span>
                                <Plane size={16} />
                                <i />
                              </span>
                              <strong>{f.destination}</strong>
                            </p>
                            <div>
                              <small>{airportName(f.originAirport)}</small>
                              <small>{airportName(f.destinationAirport)}</small>
                            </div>
                            <footer>
                              <span>{f.flightNumber}</span>
                              <span>
                                {fmt(f.distanceKm || 0)} km <ArrowUpRight size={13} />
                              </span>
                            </footer>
                          </button>
                        ))}
                      </div>
                      {data.total === 0 && (
                        <div className="welcome-empty">
                          <h3>{t('暂无飞行记录')}</h3>
                          <p>{t('支持行程 Excel，或手动添加你的第一次飞行。')}</p>
                          <button className="button primary" onClick={() => setDialog('import')}>
                            <Upload size={16} />
                            {t('导入飞行记录')}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {tab === 'stats' && (
                    <Statistics
                      summary={data.summary}
                      onYear={(year) =>
                        setFilters((f) => ({ ...f, from: `${year}-01-01`, to: `${year}-12-31` }))
                      }
                    />
                  )}
                  {tab === 'records' && (
                    <section className="records-card">
                      <div className="records-toolbar">
                        <div>
                          <h3>
                            {t('飞行记录 ')}
                            <span>{data.flights.length}</span>
                          </h3>
                        </div>
                        <div>
                          <label className="search-input">
                            <Search size={16} />
                            <input
                              type="search"
                              aria-label={t('搜索飞行记录')}
                              value={search}
                              onChange={(e) => setSearch(e.target.value)}
                              placeholder={t('搜索航班、机场、备注…')}
                            />
                          </label>
                          {!isDemo && (
                            <>
                              <button
                                className="button secondary"
                                onClick={() => setApiSettings(true)}
                              >
                                <KeyRound size={15} />
                                {t('API 配置')}
                              </button>
                              <details className="export-menu">
                                <summary>
                                  <ArrowDownToLine size={16} />
                                  {t('导出')}
                                  <ChevronDown size={13} />
                                </summary>
                                <div>
                                  <a href={`${exportUrl}&format=xlsx`}>Excel (.xlsx)</a>
                                  <a href={`${exportUrl}&format=xls`}>Excel 97 (.xls)</a>
                                  <a href={`${exportUrl}&format=csv`}>CSV (.csv)</a>
                                </div>
                              </details>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="table-scroll">
                        <table className="flights-table">
                          <thead>
                            <tr>
                              <th>{t('日期 / 航班')}</th>
                              <th>{t('航空公司')}</th>
                              <th>{t('出发机场')}</th>
                              <th>{t('到达机场')}</th>
                              <th>{t('里程 / 时长')}</th>
                              <th>{t('机型 / 注册号')}</th>
                              <th>{t('状态')}</th>
                              {!isDemo && <th>{t('操作')}</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {pageFlights.map((f) => (
                              <tr key={f.id}>
                                <td>
                                  <b>{f.date}</b>
                                  <small className="mono">{f.flightNumber}</small>
                                </td>
                                <td>
                                  {airlineName(f)}
                                  <small>{t(f.alliance)}</small>
                                </td>
                                <td>
                                  <b>{f.origin}</b> <span>{f.departureTime}</span>
                                  <small title={f.originAirport.remark}>
                                    {airportName(f.originAirport)}
                                  </small>
                                </td>
                                <td>
                                  <b>{f.destination}</b> <span>{f.arrivalTime}</span>
                                  <small title={f.destinationAirport.remark}>
                                    {airportName(f.destinationAirport)}
                                  </small>
                                </td>
                                <td>
                                  {fmt(f.distanceKm || 0)} km{f.distanceEstimated ? ' ≈' : ''}
                                  <small title={translateMessage(f.timeWarning)}>
                                    {f.durationMinutes
                                      ? `${Math.floor(f.durationMinutes / 60)}h ${f.durationMinutes % 60}m${f.durationSource === 'inferred' ? ' ≈' : ''}`
                                      : t('时长未知')}
                                  </small>
                                </td>
                                <td>
                                  {f.aircraft || t('未知')}
                                  <small>{f.registration || '—'}</small>
                                </td>
                                <td>
                                  <span className={`status-badge ${f.status}`}>
                                    {f.status === 'completed'
                                      ? t('已完成')
                                      : f.status === 'planned'
                                        ? t('待出行')
                                        : t('已取消')}
                                  </span>
                                </td>
                                {!isDemo && (
                                  <td>
                                    <div className="row-actions">
                                      <button
                                        aria-label={t`核查 ${f.flightNumber} ${f.date}`}
                                        title={t('资料核查与补全')}
                                        onClick={() => setReviewing(f)}
                                      >
                                        <SearchCheck size={15} />
                                      </button>
                                      <button
                                        aria-label={t`编辑 ${f.flightNumber} ${f.date}`}
                                        onClick={() => {
                                          if (isDemo) {
                                            setTab('records');
                                            return;
                                          }
                                          setEditing(f);
                                          setDialog('flight');
                                        }}
                                      >
                                        <Pencil size={15} />
                                      </button>
                                      <button
                                        aria-label={t`删除 ${f.flightNumber} ${f.date}`}
                                        onClick={() => setDeleting(f)}
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {!data.flights.length && (
                          <div className="empty-table">
                            <Plane size={27} />
                            <h3>{t('没有符合筛选的飞行记录')}</h3>
                            <button className="text-link" onClick={resetFilters}>
                              {t('清除筛选')}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="pagination">
                        <span>
                          {t('共 ')}
                          {data.flights.length}
                          {t(' 条 · 每页 20 条 · ≈ 表示估算或日期推断')}
                        </span>
                        <div>
                          <button
                            aria-label={t('上一页')}
                            disabled={page === 1}
                            onClick={() => setPage((p) => p - 1)}
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <span>
                            {page} / {totalRecordPages}
                          </span>
                          <button
                            aria-label={t('下一页')}
                            disabled={page >= totalRecordPages}
                            onClick={() => setPage((p) => p + 1)}
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      </div>
                    </section>
                  )}
                </div>
              )}
            </>
          )}
          <footer className="page-footer">
            <span>skytrace </span>
            {data?.flights.some((f) => f.enrichmentSource.includes('AeroDataBox;')) && (
              <a href="https://aerodatabox.com" target="_blank" rel="noreferrer">
                {t('航班详情来源')}: AeroDataBox
              </a>
            )}
            {data?.flights.some((f) => f.enrichmentSource.includes('OpenSky')) && (
              <a href="https://opensky-network.org" target="_blank" rel="noreferrer">
                OpenSky Network
              </a>
            )}
            {data?.flights.some((f) => f.enrichmentSource.includes('adsbdb')) && (
              <a href="https://www.adsbdb.com" target="_blank" rel="noreferrer">
                adsbdb
              </a>
            )}
            <a href="#guide">{t('使用指南')}</a>
          </footer>
        </main>
      </div>
      {!isDemo && dialog === 'flight' && (
        <FlightForm
          flight={editing}
          onClose={() => setDialog(null)}
          onSaved={() => refresh(undefined, { preservePage: !!editing })}
        />
      )}
      {!isDemo && dialog === 'import' && (
        <ImportDialog onClose={() => setDialog(null)} onSaved={refresh} />
      )}
      {!isDemo && dialog === 'aliases' && (
        <AliasDialog onClose={() => setDialog(null)} onSaved={refresh} />
      )}
      {!isDemo && apiSettings && <ApiSettingsDialog onClose={() => setApiSettings(false)} />}
      {!isDemo && reviewing && (
        <Modal title={t('核查已有飞行记录')} onClose={() => setReviewing(undefined)} wide>
          <p className="dialog-intro">
            {reviewing.date} · {reviewing.flightNumber} · {reviewing.origin} →{' '}
            {reviewing.destination}
          </p>
          <FlightEnrichmentPanel
            flight={reviewing}
            flightId={reviewing.id}
            onApplied={() => {
              setReviewing(undefined);
              refresh(t('空缺字段已补全'), { preservePage: true });
            }}
          />
        </Modal>
      )}
      {!isDemo && deleting && (
        <Modal title={t('删除这条飞行记录？')} onClose={() => setDeleting(undefined)}>
          <p className="dialog-intro">
            {deleting.date} · {deleting.flightNumber} · {deleting.origin} → {deleting.destination}
          </p>
          <p>{t('删除后会从地图和统计中移除。需要恢复时可重新导入。')}</p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setDeleting(undefined)}>
              {t('保留记录')}
            </button>
            <button
              className="button danger-button"
              disabled={deleteBusy}
              onClick={async () => {
                setDeleteBusy(true);
                try {
                  await api(`/api/flights/${deleting.id}`, { method: 'DELETE' });
                  setDeleting(undefined);
                  refresh(t('记录已删除'));
                } catch (e) {
                  setToast((e as Error).message);
                } finally {
                  setDeleteBusy(false);
                }
              }}
            >
              {t('确认删除')}
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {t(toast)}
          <button aria-label={t('关闭提示')} onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
