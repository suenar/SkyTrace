import { useEffect, useRef, useState } from 'react';
import { KeyRound, SearchCheck } from 'lucide-react';
import {
  batchEnrichmentRecords,
  type BatchEnrichmentRecord,
  type EnrichmentProvider,
  type FlightEnrichmentPreview,
  type IntegrationStatus,
} from '../../shared/enrichment';
import type { Dashboard } from '../../shared/types';
import { api } from '../api';
import { t, translateMessage } from '../i18n';
import { ApiSettingsDialog, fillableFields, FlightEnrichmentReview } from './Enrichment';
import { Modal } from './Modal';

const sources = [
  { id: 'adsbdb', name: 'adsbdb', detail: '按注册号查询' },
  { id: 'opensky', name: 'OpenSky', detail: '历史航班候选' },
  { id: 'aerodatabox', name: 'AeroDataBox', detail: '航班详情' },
] as const;

interface Run {
  records: BatchEnrichmentRecord[];
  provider: EnrichmentProvider;
  index: number;
  applied: number;
  skipped: number;
}

export function BatchEnrichmentDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [options, setOptions] = useState<{
    status: IntegrationStatus;
    records: BatchEnrichmentRecord[];
  }>();
  const [provider, setProvider] = useState<EnrichmentProvider>('adsbdb');
  const [settings, setSettings] = useState(false);
  const [run, setRun] = useState<Run>();
  const [querying, setQuerying] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<FlightEnrichmentPreview>();
  const activeQuery = useRef<AbortController>(null);

  useEffect(() => {
    if (settings) return;
    const controller = new AbortController();
    setOptions(undefined);
    setError('');
    const options = { signal: controller.signal };
    Promise.all([
      api<IntegrationStatus>('/api/integrations', options),
      api<Dashboard>('/api/dashboard?status=completed', options),
    ])
      .then(([status, dashboard]) => {
        if (controller.signal.aborted) return;
        const records = batchEnrichmentRecords(dashboard.flights, status.historyDays);
        setOptions({ status, records });
        setProvider((current) => {
          const eligible = ({ id }: (typeof sources)[number]) =>
            status[id] && records.some((record) => record.providers.includes(id));
          return sources.some((source) => source.id === current && eligible(source))
            ? current
            : (sources.find(eligible)?.id ?? 'adsbdb');
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [settings]);

  useEffect(() => () => activeQuery.current?.abort(), []);

  async function scan(start: Run) {
    if (activeQuery.current) return;
    setPreview(undefined);
    setError('');
    setRun(start);
    if (start.index >= start.records.length) return;

    // Pause at the first usable preview. Later rows are queried only after a decision.
    const controller = new AbortController();
    activeQuery.current = controller;
    setQuerying(true);
    try {
      for (let index = start.index; index < start.records.length; index++) {
        const result = await api<FlightEnrichmentPreview>('/api/flight-enrichment/preview', {
          method: 'POST',
          body: JSON.stringify({ flightId: start.records[index].id, provider: start.provider }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (result.candidates.some((candidate) => fillableFields(candidate, result).length)) {
          setPreview(result);
          return;
        }
        setRun({ ...start, index: index + 1 });
      }
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      activeQuery.current = null;
      if (!controller.signal.aborted) setQuerying(false);
    }
  }

  const eligible = options?.records.filter((record) => record.providers.includes(provider)) ?? [];
  const current = run?.records[run.index];
  const close = () => {
    if (applying) return;
    activeQuery.current?.abort();
    onClose();
  };

  return (
    <Modal title={t('批量补全飞行资料')} onClose={close} wide>
      {!run ? (
        <>
          <p className="dialog-intro">
            {t('查询所有已完成航班的空缺机型或注册号。每条候选都需核对后才能补全。')}
          </p>
          <div className="enrichment-controls">
            <label>
              {t('数据来源')}
              <select
                value={provider}
                onChange={(event) => setProvider(event.target.value as EnrichmentProvider)}
                disabled={!options}
              >
                {sources.map(({ id, name, detail }) => (
                  <option key={id} value={id} disabled={!options?.status[id]}>
                    {name} · {t(detail)}
                    {options && !options.status[id] ? ` · ${t('未配置')}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="button secondary" onClick={() => setSettings(true)}>
              <KeyRound size={15} />
              {t('API 配置')}
            </button>
          </div>
          <p className="form-note" role="status">
            {options ? t`当前来源可查询 ${eligible.length} 条记录` : error ? '' : t('加载中…')}
          </p>
        </>
      ) : (
        <>
          <p className="dialog-intro" role="status">
            {current ? t`第 ${run.index + 1} / ${run.records.length} 条` : t('批量核查已完成')}
            {current &&
              ` · ${current.date} · ${current.flightNumber} · ${current.origin} → ${current.destination}`}
          </p>
          <p className="form-note">
            {t`已补全 ${run.applied} 条 · 已跳过 ${run.skipped} 条 · 无可补字段 ${run.index - run.applied - run.skipped} 条`}
          </p>
          {querying && <p role="status">{t('查询中…')}</p>}
          {preview && (
            <FlightEnrichmentReview
              key={preview.token}
              preview={preview}
              savedFlight
              onApplying={setApplying}
              onApplied={() => {
                onSaved();
                void scan({ ...run, index: run.index + 1, applied: run.applied + 1 });
              }}
            />
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {translateMessage(error)}
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="button secondary" disabled={applying} onClick={close}>
          {t(current ? '结束核查' : '关闭')}
        </button>
        {!run && (
          <button
            type="button"
            className="button primary"
            disabled={!options || !eligible.length}
            onClick={() =>
              void scan({ records: eligible, provider, index: 0, applied: 0, skipped: 0 })
            }
          >
            <SearchCheck size={16} />
            {t('开始批量查询')}
          </button>
        )}
        {run && current && !querying && (
          <>
            <button
              type="button"
              className="button secondary"
              disabled={applying}
              onClick={() => void scan(run)}
            >
              {t('重新查询本条')}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={applying}
              onClick={() => void scan({ ...run, index: run.index + 1, skipped: run.skipped + 1 })}
            >
              {t('跳过本条')}
            </button>
          </>
        )}
      </div>
      {settings && <ApiSettingsDialog onClose={() => setSettings(false)} />}
    </Modal>
  );
}
