import { GuideLink } from './UserGuide';
import { useEffect, useId, useState } from 'react';
import { Check, KeyRound, SearchCheck, Upload } from 'lucide-react';
import { api } from '../api';
import { t, translateMessage } from '../i18n';
import { Modal } from './Modal';
import type { FlightInput } from '../../shared/types';
import type {
  AircraftCandidate,
  EnrichmentProvider,
  EnrichmentField,
  FlightEnrichmentPreview,
  IntegrationStatus,
} from '../../shared/enrichment';

const fieldLabels: Record<EnrichmentField, string> = {
  aircraft: '机型',
  registration: '飞机注册号',
  arrivalDate: '到达日期（可选）',
};
export function ApiSettingsDialog({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<IntegrationStatus>();
  const [clientId, setClientId] = useState(''),
    [clientSecret, setClientSecret] = useState(''),
    [key, setKey] = useState('');
  const [days, setDays] = useState(180),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  useEffect(() => {
    api<IntegrationStatus>('/api/integrations')
      .then((s) => {
        setStatus(s);
        setDays(s.historyDays);
      })
      .catch((e) => setError(e.message));
  }, []);
  async function save(clear?: 'opensky' | 'aerodatabox') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const updated = await api<IntegrationStatus>('/api/integrations', {
        method: 'PUT',
        body: JSON.stringify(
          clear
            ? clear === 'opensky'
              ? { clearOpenSky: true }
              : { clearAeroDataBox: true }
            : {
                openskyClientId: clientId,
                openskyClientSecret: clientSecret,
                aerodataboxKey: key,
                historyDays: days,
              },
        ),
      });
      setStatus(updated);
      setClientId('');
      setClientSecret('');
      setKey('');
      setMessage('配置已保存在本机');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('API 配置')} onClose={onClose}>
      <GuideLink chapter={6} label="API 配置说明" />
      <section className="api-provider-settings">
        <h3>
          OpenSky <span className="api-status">{status?.opensky ? t('已配置') : t('未配置')}</span>
        </h3>
        <p className="form-note">
          {t('使用 OAuth2 Client ID / Client Secret，不使用登录用户名和密码。')}
        </p>
        <label className="button secondary credential-upload">
          <Upload size={15} />
          {t('读取凭据 JSON')}
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (!file) return;
              try {
                if (file.size > 16384) throw Error('凭据文件过大');
                const c = JSON.parse(await file.text()),
                  id = c.clientId || c.client_id,
                  secret = c.clientSecret || c.client_secret;
                if (typeof id !== 'string' || typeof secret !== 'string' || !id || !secret)
                  throw Error('凭据文件缺少 clientId / clientSecret');
                setClientId(id);
                setClientSecret(secret);
                setError('');
                setMessage('凭据已读入，请保存配置');
              } catch {
                setError('凭据文件格式无效，请选择 OpenSky 下载的 JSON 文件');
              }
            }}
          />
        </label>
        <div className="form-grid">
          <label>
            Client ID
            <input
              type="password"
              autoComplete="off"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
          </label>
          <label>
            Client Secret
            <input
              type="password"
              autoComplete="new-password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
            />
          </label>
        </div>
        <div className="api-actions">
          <button
            type="button"
            className="button secondary"
            disabled={busy || !status?.opensky}
            onClick={async () => {
              setBusy(true);
              setError('');
              setMessage('');
              try {
                const r = await api<{ message: string }>('/api/integrations/test-opensky', {
                  method: 'POST',
                });
                setMessage(r.message);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('测试已保存的 OpenSky 配置')}
          </button>
          <button
            type="button"
            className="text-link"
            disabled={busy || !status?.opensky}
            onClick={() => void save('opensky')}
          >
            {t('移除 OpenSky 配置')}
          </button>
        </div>
      </section>
      <section className="api-provider-settings">
        <h3>
          AeroDataBox{' '}
          <span className="api-status">{status?.aerodatabox ? t('已配置') : t('未配置')}</span>
        </h3>
        <div className="form-grid">
          <label>
            RapidAPI key
            <input
              type="password"
              autoComplete="new-password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <label>
            {t('套餐历史窗口（天）')}
            <input
              type="number"
              min={0}
              max={365}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
          </label>
        </div>
        <p className="form-note">{t('历史窗口仅限制查询范围，不代表套餐一定有相应权限。')}</p>
        <button
          type="button"
          className="text-link"
          disabled={busy || !status?.aerodatabox}
          onClick={() => void save('aerodatabox')}
        >
          {t('移除 AeroDataBox 配置')}
        </button>
      </section>

      {error && (
        <p className="error" role="alert">
          {translateMessage(error)}
        </p>
      )}
      {message && (
        <p className="success-message" role="status">
          {translateMessage(message)}
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onClose}>
          {t('关闭')}
        </button>
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={() => void save()}
        >
          <Check size={15} />
          {busy ? t('处理中…') : t('保存配置')}
        </button>
      </div>
    </Modal>
  );
}

type EnrichmentResult = {
  patch: Partial<Record<EnrichmentField, string>>;
  enrichmentSource: string;
  saved: boolean;
};

export function fillableFields(candidate: AircraftCandidate, preview: FlightEnrichmentPreview) {
  return (Object.keys(candidate.fields) as EnrichmentField[]).filter(
    (field) => !preview.current[field] && candidate.fields[field],
  );
}

export function FlightEnrichmentPanel({
  flight,
  flightId,
  onApplied,
}: {
  flight: Partial<FlightInput>;
  flightId?: number;
  onApplied: (result: EnrichmentResult) => void;
}) {
  const [status, setStatus] = useState<IntegrationStatus>(),
    [settings, setSettings] = useState(false);
  const [provider, setProvider] = useState<EnrichmentProvider>(
    flight.registration ? 'adsbdb' : 'opensky',
  );
  const [callsign, setCallsign] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [preview, setPreview] = useState<FlightEnrichmentPreview>();
  const fingerprint = JSON.stringify(flight);
  useEffect(() => {
    setPreview(undefined);
    setError('');
  }, [fingerprint, provider, callsign]);
  useEffect(() => {
    if (!settings)
      api<IntegrationStatus>('/api/integrations')
        .then(setStatus)
        .catch((e) => setError(e.message));
  }, [settings]);
  return (
    <section className="enrichment-panel">
      <div className="section-heading">
        <h3>{t('资料核查与补全')}</h3>
        <button type="button" className="text-link" onClick={() => setSettings(true)}>
          <KeyRound size={14} />
          {t('API 配置')}
        </button>
      </div>
      <div className="enrichment-controls">
        <label>
          {t('数据来源')}
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as EnrichmentProvider)}
            disabled={busy}
          >
            <option value="opensky">OpenSky · {t('历史航班候选')}</option>
            <option value="adsbdb">adsbdb · {t('按注册号查询')}</option>
            <option value="aerodatabox">AeroDataBox · {t('航班详情')}</option>
          </select>
        </label>
        {provider === 'opensky' && (
          <label>
            {t('实际 ICAO 呼号（可选）')}
            <input
              value={callsign}
              maxLength={8}
              placeholder="CCA1234"
              disabled={busy}
              onChange={(e) => setCallsign(e.target.value.toUpperCase())}
            />
          </label>
        )}
        <button
          type="button"
          className="button secondary"
          disabled={busy || (provider !== 'adsbdb' && !status?.[provider])}
          onClick={async () => {
            setBusy(true);
            setError('');
            setPreview(undefined);
            try {
              const p = await api<FlightEnrichmentPreview>('/api/flight-enrichment/preview', {
                method: 'POST',
                body: JSON.stringify({
                  provider,
                  ...(flightId ? { flightId } : { flight }),
                  callsign,
                }),
              });
              setPreview(p);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <SearchCheck size={16} />
          {busy ? t('查询中…') : t('查询并预览')}
        </button>
      </div>
      <GuideLink chapter={8} label="查询与隐私说明" />
      {provider !== 'adsbdb' && !status?.[provider] && (
        <p className="form-note">{t('请先通过 API 配置保存此服务的凭据。')}</p>
      )}
      {error && (
        <p className="error" role="alert">
          {translateMessage(error)}
        </p>
      )}
      {preview && (
        <FlightEnrichmentReview
          key={preview.token}
          preview={preview}
          savedFlight={!!flightId}
          onApplied={(result) => {
            setPreview(undefined);
            onApplied(result);
          }}
          onApplying={setBusy}
        />
      )}
      {settings && <ApiSettingsDialog onClose={() => setSettings(false)} />}
    </section>
  );
}

export function FlightEnrichmentReview({
  preview,
  savedFlight,
  onApplied,
  onApplying,
}: {
  preview: FlightEnrichmentPreview;
  savedFlight: boolean;
  onApplied: (result: EnrichmentResult) => void;
  onApplying?: (applying: boolean) => void;
}) {
  const candidateGroup = useId();
  const initial = preview.candidates.length === 1 ? preview.candidates[0] : undefined;
  const [candidate, setCandidate] = useState(initial);
  const [selectedFields, setSelectedFields] = useState<EnrichmentField[]>(() =>
    initial ? fillableFields(initial, preview) : [],
  );
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function select(next: AircraftCandidate) {
    setCandidate(next);
    setConfirmed(false);
    setSelectedFields(fillableFields(next, preview));
  }
  return (
    <div className="enrichment-result" aria-busy={busy}>
      {error && (
        <p className="error" role="alert">
          {translateMessage(error)}
        </p>
      )}
      <p>{translateMessage(preview.message)}</p>
      {preview.remainingCredits !== undefined && (
        <small>
          {t('OpenSky 剩余额度')}: {preview.remainingCredits}
        </small>
      )}
      {preview.candidates.map((c) => (
        <label key={c.id} className="candidate-choice">
          <input
            type="radio"
            name={candidateGroup}
            value={c.id}
            checked={candidate?.id === c.id}
            onChange={() => select(c)}
            disabled={busy}
          />
          <span>
            {c.fields.registration || c.details.ICAO24 || c.source} ·{' '}
            {c.fields.aircraft || t('机型未知')}
          </span>
        </label>
      ))}
      {candidate && (
        <>
          <dl className="aircraft-facts">
            {Object.entries(candidate.details)
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          <div className="enrichment-comparison">
            <table>
              <thead>
                <tr>
                  <th>{t('字段')}</th>
                  <th>{t('当前值')}</th>
                  <th>{t('查询结果')}</th>
                </tr>
              </thead>
              <tbody>
                {(Object.entries(candidate.fields) as [EnrichmentField, string][])
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <tr key={k}>
                      <td>
                        <label>
                          <input
                            type="checkbox"
                            checked={selectedFields.includes(k)}
                            disabled={busy || !!preview.current[k]}
                            onChange={(e) =>
                              setSelectedFields((fields) =>
                                e.target.checked ? [...fields, k] : fields.filter((f) => f !== k),
                              )
                            }
                          />
                          {t(fieldLabels[k])}
                        </label>
                      </td>
                      <td>
                        {preview.current[k] || '—'}
                        {preview.current[k] && <small>{t('保留原值')}</small>}
                      </td>
                      <td>{v}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {candidate.warnings.map((w) => (
            <p className="form-note" key={w}>
              {translateMessage(w)}
            </p>
          ))}
          {candidate.historicalReview && (
            <label className="historical-confirm">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t('我已核对这些机身资料适用于这次历史飞行。')}
            </label>
          )}
          <button
            type="button"
            className="button primary"
            disabled={busy || !selectedFields.length || (candidate.historicalReview && !confirmed)}
            onClick={async () => {
              setBusy(true);
              onApplying?.(true);
              setError('');
              try {
                const result = await api<EnrichmentResult>('/api/flight-enrichment/apply', {
                  method: 'POST',
                  body: JSON.stringify({
                    token: preview.token,
                    candidateId: candidate.id,
                    fields: selectedFields,
                    historicalConfirmed: confirmed,
                  }),
                });
                onApplied(result);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
                onApplying?.(false);
              }
            }}
          >
            {t(savedFlight ? '确认补全空缺字段' : '填入表单空缺字段')}
          </button>
          <small className="enrichment-credit">
            {t('来源')}: {candidate.source} · {preview.queriedAt}
          </small>
        </>
      )}
    </div>
  );
}
