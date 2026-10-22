import { GuideLink } from './UserGuide';
import { t, translateMessage, getLocale } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { UploadCloud, Check, FileSpreadsheet, Sparkles, AlertCircle } from 'lucide-react';
import type { Airport, Flight, FlightInput, ImportPreview } from '../../shared/types';
import { api, airportName } from '../api';

import { Modal } from './Modal';
import { FlightEnrichmentPanel } from './Enrichment';
export { Modal } from './Modal';

const blank: FlightInput = {
  date: new Date().toLocaleDateString('en-CA'),
  flightNumber: '',
  airline: '',
  airlineId: '',
  origin: '',
  destination: '',
  departureTime: '',
  arrivalTime: '',
  arrivalDate: '',
  durationMinutes: null,
  distanceKm: null,
  aircraft: '',
  registration: '',
  cabin: '',
  seat: '',
  ticketNumber: '',
  ticketStatus: '',
  status: 'completed',
  allianceOverride: '',
  notes: '',
  enrichmentSource: '',
};
export function FlightForm({
  flight,
  onClose,
  onSaved,
}: {
  flight?: Flight;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FlightInput>(
    flight
      ? {
          ...flight,
          distanceKm: flight.distanceEstimated ? null : flight.distanceKm,
          durationMinutes: flight.durationSource === 'manual' ? flight.durationMinutes : null,
        }
      : { ...blank },
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Airport[]>([]);
  const update = (key: keyof FlightInput, value: unknown) =>
    setForm((f) => ({
      ...f,
      ...(['airline', 'date'].includes(key) ? { airlineId: '' } : {}),
      [key]: value,
    }));
  const searchAirports = async (q: string) => {
    try {
      setChoices(await api<Airport[]>(`/api/airports?q=${encodeURIComponent(q)}`));
    } catch {
      setChoices([]);
    }
  };
  const input = (
    key: keyof FlightInput,
    label: string,
    type = 'text',
    required = false,
    placeholder = '',
  ) => (
    <label key={key}>
      {t(label)}
      {required && <em> *</em>}
      <input
        type={type}
        value={form[key] ?? ''}
        required={required}
        placeholder={placeholder}
        onChange={(e) =>
          update(
            key,
            type === 'number'
              ? e.target.value === ''
                ? null
                : Number(e.target.value)
              : e.target.value,
          )
        }
        {...(type === 'number' ? { min: 1 } : {})}
      />
    </label>
  );
  return (
    <Modal title={flight ? t('编辑飞行记录') : t('添加飞行记录')} onClose={onClose} wide>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await api(flight ? `/api/flights/${flight.id}` : '/api/flights', {
              method: flight ? 'PUT' : 'POST',
              body: JSON.stringify(form),
            });
            onSaved();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          {input('date', t('出发日期'), 'date', true)}
          {input('flightNumber', t('航班号'), 'text', true, 'CA1234')}
          {input('airline', t('航空公司 / 两字码'), 'text', true, t('中国国航 / CA'))}
          {(['origin', 'destination'] as const).map((key) => (
            <label key={key}>
              {key === 'origin' ? t('出发机场') : t('到达机场')}
              <em> *</em>
              <input
                list="airport-options"
                value={form[key]}
                required
                placeholder={t('三字码、四字码或机场名称')}
                onChange={(e) => {
                  update(key, e.target.value);
                  void searchAirports(e.target.value);
                }}
              />
            </label>
          ))}
          <datalist id="airport-options">
            {choices.map((a) => (
              <option key={a.code} value={a.code}>
                {airportName(a)} · {a.name}
              </option>
            ))}
          </datalist>
          <label>
            {t('记录状态')}
            <select value={form.status} onChange={(e) => update('status', e.target.value)}>
              <option value="completed">{t('已完成')}</option>
              <option value="planned">{t('待出行')}</option>
              <option value="cancelled">{t('已取消')}</option>
            </select>
          </label>
          {input('departureTime', t('起飞时间（出发地本地）'), 'time')}
          {input('arrivalTime', t('到达时间（目的地本地）'), 'time')}
          {input('arrivalDate', t('到达日期（可选）'), 'date')}
          {input('distanceKm', t('里程（公里）'), 'number', false, t('留空按大圆距离估算'))}
          {input(
            'durationMinutes',
            t('实际时长（分钟）'),
            'number',
            false,
            t('留空按机场时区换算'),
          )}
          {input('aircraft', t('机型'), 'text', false, 'Airbus A320 / Boeing 737-800')}
          {input('registration', t('飞机注册号'), 'text', false, 'B-1234')}
          {input('cabin', t('舱位'))}
          {input('seat', t('座位'))}
          {input('ticketNumber', t('客票号'))}
          {input('ticketStatus', t('客票状态'))}
          <label>
            {t('联盟覆盖')}
            <select
              value={form.allianceOverride}
              onChange={(e) => update('allianceOverride', e.target.value)}
            >
              <option value="">{t('按航司和日期推断')}</option>
              {['星空联盟', '天合联盟', '寰宇一家', '无联盟', '未知'].map((a) => (
                <option key={a} value={a}>
                  {t(a)}
                </option>
              ))}
            </select>
          </label>
          <label className="full-width">
            {t('备注')}
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => update('notes', e.target.value)}
            />
          </label>
        </div>
        <FlightEnrichmentPanel
          flight={form}
          onApplied={({ patch, enrichmentSource }) => {
            setForm((f) => ({
              ...f,
              ...Object.fromEntries(
                Object.entries(patch).filter(([key]) => !f[key as keyof FlightInput]),
              ),
              enrichmentSource: [f.enrichmentSource, enrichmentSource]
                .filter(Boolean)
                .join(' | ')
                .slice(-300),
            }));
          }}
        />
        <GuideLink chapter={3} label="时间与跨日说明" />
        {flight && !flight.airlineIdentity.resolved && (
          <p className="form-note">
            {t('航司归属待核对')} · {flight.airline}
          </p>
        )}
        {flight && (
          <div className="airport-detail">
            {flight.enrichmentSource && (
              <small>
                {t('补全来源')}: {flight.enrichmentSource}
              </small>
            )}
            {flight.inferredArrivalDate && (
              <small>
                {t('推断到达日期')}: {flight.inferredArrivalDate} ·{' '}
                {translateMessage(flight.timeWarning)}
              </small>
            )}
            <span>
              {getLocale() === 'en' ? flight.originAirport.name : airportName(flight.originAirport)}{' '}
              · {flight.originAirport.timezone}
            </span>
            <span>
              {getLocale() === 'en'
                ? flight.destinationAirport.name
                : airportName(flight.destinationAirport)}{' '}
              · {flight.destinationAirport.timezone}
            </span>
            {flight.originAirport.remark && <small>{flight.originAirport.remark}</small>}
            {flight.destinationAirport.remark && <small>{flight.destinationAirport.remark}</small>}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {translateMessage(error)}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            {t('取消')}
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? (
              t('正在保存…')
            ) : (
              <>
                <Check size={16} />
                {t('保存记录')}
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ImportDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [preview, setPreview] = useState<ImportPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<{
    configured: boolean;
    provider: string;
    historyDays: number;
  }>();
  const [showAll, setShowAll] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    api<typeof status>('/api/enrichment/status')
      .then(setStatus)
      .catch(() => {});
  }, []);
  const upload = async (selected?: File) => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', selected);
      setPreview(await api<ImportPreview>('/api/imports/preview', { method: 'POST', body }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rows =
    preview?.rows.filter((r) => showAll || r.state === 'invalid' || r.state === 'ready') || [];
  return (
    <Modal title={t('导入飞行记录')} onClose={onClose} wide>
      <p className="dialog-intro">{t('导入行程，或使用标准 CSV / Excel 模板。先预览，再保存。')}</p>
      <input
        ref={file}
        type="file"
        accept=".csv,.xls,.xlsx"
        hidden
        aria-label={t('选择行程文件')}
        onChange={(e) => void upload(e.target.files?.[0])}
      />
      <button
        className="dropzone"
        disabled={busy}
        onClick={() => file.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void upload(e.dataTransfer.files[0]);
        }}
      >
        <UploadCloud size={30} />
        <strong>
          {busy ? t('正在处理文件…') : preview ? preview.filename : t('选择文件，或拖放到这里')}
        </strong>
        <span>{t('CSV、XLS、XLSX · 最大 10 MB · 最多 10,000 条')}</span>
      </button>
      <a className="text-link" href={`/api/export?template=1&format=xlsx&lang=${getLocale()}`}>
        <FileSpreadsheet size={15} />
        {t('下载 Excel 导入模板')}
      </a>
      {preview && (
        <>
          <div className="import-counts">
            {(
              [
                ['ready', '可导入'],
                ['duplicate', '重复跳过'],
                ['excluded', '无效票排除'],
                ['invalid', '需要修正'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className={key === 'invalid' && preview.counts[key] ? 'danger' : ''}>
                <strong>{preview.counts[key]}</strong>
                <span>{t(label)}</span>
              </div>
            ))}
          </div>
          <div className="enrichment">
            <Sparkles size={20} />
            <div>
              <strong>{t('补全机型与注册号')}</strong>
              <p>
                {status?.configured
                  ? t`AeroDataBox 已配置 · 可尝试最近 ${status.historyDays} 天的记录。每次最多查询 10 条，只补空缺字段。`
                  : t(
                      '可选 AeroDataBox API。配置本地 AERODATABOX_API_KEY 后启用；免费/试用额度及历史覆盖取决于服务套餐。',
                    )}
              </p>
              <small>
                {t('启用查询会向服务提供商发送航班号、日期及起降机场，不发送客票号或备注。')}
              </small>
            </div>
            <button
              className="button secondary"
              disabled={!status?.configured || busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  setPreview(
                    await api<ImportPreview>('/api/imports/enrich', {
                      method: 'POST',
                      body: JSON.stringify({ token: preview.token }),
                    }),
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('查询并补全')}
            </button>
          </div>
          <div className="preview-heading">
            <strong>{t('导入预览')}</strong>
            <label>
              <input
                type="checkbox"
                checked={showAll}
                onChange={(e) => setShowAll(e.target.checked)}
              />
              {t('显示跳过的记录')}
            </label>
          </div>
          <div className="preview-table">
            <table>
              <thead>
                <tr>
                  <th>{t('来源 / 行')}</th>
                  <th>{t('日期 · 航班')}</th>
                  <th>{t('起降机场')}</th>
                  <th>{t('机型 / 注册号')}</th>
                  <th>{t('处理结果')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.sheet}-${r.row}-${i}`}>
                    <td>
                      {r.sheet}
                      <small>
                        {t('第 ')}
                        {r.row}
                        {t(' 行')}
                      </small>
                    </td>
                    <td>
                      {r.flight?.date || '—'}
                      <small>{r.flight?.flightNumber}</small>
                    </td>
                    <td>{r.flight ? `${r.flight.origin} → ${r.flight.destination}` : '—'}</td>
                    <td>
                      {r.flight?.aircraft || t('未知')}
                      <small>{r.flight?.registration || ''}</small>
                    </td>
                    <td className={r.state === 'invalid' ? 'danger' : ''}>
                      {translateMessage(r.message)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          <AlertCircle size={16} />
          {translateMessage(error)}
        </p>
      )}
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose}>
          {t('关闭')}
        </button>
        <button
          className="button primary"
          disabled={!preview || !preview.counts.ready || busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const result = await api<{ imported: number; duplicates: number }>(
                '/api/imports/commit',
                { method: 'POST', body: JSON.stringify({ token: preview!.token }) },
              );
              onSaved(t`成功导入 ${result.imported} 条，跳过 ${result.duplicates} 条重复记录`);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('确认导入 ')}
          {preview?.counts.ready || 0}
          {t(' 条')}
        </button>
      </div>
    </Modal>
  );
}

export function AliasDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t('机场别名')} onClose={onClose}>
      <p className="dialog-intro">
        {t(
          '将导入文件中的中文或其他语言名称映射到标准 IATA 代码。迁址、同址更名按航班日期匹配机场版本。',
        )}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api('/api/airport-aliases', {
              method: 'POST',
              body: JSON.stringify({ alias, code }),
            });
            onSaved(t('机场别名已保存，可重新预览导入文件'));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid two">
          <label>
            {t('机场别名')}
            <input
              required
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder={t('例如 青岛流亭国际机场')}
            />
          </label>
          <label>
            {t('对应 IATA 代码')}
            <input
              required
              value={code}
              maxLength={3}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="TAO"
            />
          </label>
        </div>
        <p className="form-note">
          {t(
            '新增迁址历史可在 data/airport-history.json 维护生效区间与坐标。已有记录保存了版本快照，编辑保存记录时可重新匹配。',
          )}
        </p>
        {error && <p className="error">{translateMessage(error)}</p>}
        <div className="modal-actions">
          <button className="button primary" disabled={busy}>
            {t('保存别名')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
