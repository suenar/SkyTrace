import { airlineGroupKey } from './airline-history';
import { timingSafeEqual } from 'node:crypto';
import express, { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Store } from './database';
import { dashboard, parseFilters } from './analytics';
import { countryName, continentNames } from './catalog';
import { commitImport, exportFlights, previewImport } from './import-export';
import { ConflictError, NotFoundError, ValidationError } from './validation';
import type { ImportPreview } from '../shared/types';
import { version } from '../shared/version';
import { enrichmentStatus, enrichPreview } from './enrichment';
import { FlightEnrichment } from './flight-enrichment';
import { IntegrationSettings } from './integration-settings';

export function createApp(
  store: Store,
  integrations = new FlightEnrichment(new IntegrationSettings()),
  service?: { token: string; database: string; stop: () => void },
) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    // Reject cross-site writes, including multipart forms, on the local-only API.
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname)) {
        res.status(403).json({ error: '本地 API 仅接受回环主机名' });
        return;
      }
      const origin = req.get('origin');
      if (origin && origin !== `${req.protocol}://${req.get('host')}`) {
        res.status(403).json({ error: '不允许跨站访问本地数据' });
        return;
      }
      if (req.get('sec-fetch-site') === 'cross-site') {
        res.status(403).json({ error: '不允许跨站访问本地数据' });
        return;
      }
    }
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  const previews = new Map<
    string,
    { preview: ImportPreview; expires: number; attempted: Set<number>; busy: boolean }
  >();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  });
  app.get('/api/health', (_req, res) => res.json({ ok: true, version }));
  if (service) {
    const bearer = Buffer.from(`Bearer ${service.token}`);
    app.use('/api/local-service', (req, res, next) => {
      const auth = Buffer.from(req.get('authorization') || '');
      if (auth.length !== bearer.length || !timingSafeEqual(auth, bearer)) {
        res.sendStatus(403);
        return;
      }
      next();
    });
    app.get('/api/local-service', (_req, res) => res.json({ database: service.database }));
    app.post('/api/local-service', (_req, res) => {
      res.once('finish', service.stop);
      res.status(202).end();
    });
  }
  app.get('/api/enrichment/status', (_req, res) =>
    res.json(enrichmentStatus(integrations.settings.values())),
  );
  app.get('/api/integrations', (_req, res) => res.json(integrations.settings.status()));
  app.put('/api/integrations', (req, res) => res.json(integrations.settings.update(req.body)));
  app.post('/api/integrations/test-opensky', async (_req, res) =>
    res.json(await integrations.testOpenSky()),
  );
  app.post('/api/flight-enrichment/preview', async (req, res) =>
    res.json(await integrations.preview(store, req.body)),
  );
  app.post('/api/flight-enrichment/apply', (req, res) =>
    res.json(integrations.apply(store, req.body)),
  );
  app.get('/api/dashboard', (req, res) =>
    res.json(dashboard(store.all(), parseFilters(req.query))),
  );
  app.get('/api/options', (_req, res) => {
    const all = store.all();
    const unique = (key: 'airline' | 'alliance' | 'aircraft') =>
      [...new Set(all.map((f) => f[key] || '未知'))].sort();
    const airports = [...new Set(all.flatMap((f) => [f.origin, f.destination]))]
      .sort()
      .map((code) => store.airports.get(code));
    res.json({
      airlines: [
        ...new Map(
          all.map((f) => {
            const a = f.airlineIdentity;
            const value = airlineGroupKey(f);
            return [
              value,
              {
                value,
                label: a.resolved ? `${a.code} · ${a.nameZh}` : `${f.airline} · ${f.date} (待核对)`,
                labelEn: a.resolved
                  ? `${a.code} · ${a.name}`
                  : `${f.airline} · ${f.date} (unresolved)`,
              },
            ];
          }),
        ).values(),
      ].sort((a, b) => a.label.localeCompare(b.label)),
      alliances: unique('alliance'),
      aircraft: unique('aircraft'),
      airports,
      countries: [...new Set(all.map((f) => f.destinationAirport.country))]
        .sort()
        .map((code) => ({ code, name: countryName(code) })),
      continents: Object.entries(continentNames).map(([code, name]) => ({ code, name })),
      years: [...new Set(all.map((f) => f.date.slice(0, 4)))].sort().reverse(),
    });
  });
  app.get('/api/airports', (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    res.json(
      [...store.airports.values()]
        .filter((a) => [a.code, a.name, a.city, a.nameZh].join(' ').toLowerCase().includes(q))
        .slice(0, 80),
    );
  });
  app.post('/api/airport-aliases', (req, res) => {
    const input = z
      .object({
        alias: z.string().trim().min(1).max(200),
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{3}$/),
      })
      .safeParse(req.body);
    if (!input.success) throw new ValidationError('请输入机场别名和三位机场代码');
    store.addAlias(input.data.alias, input.data.code);
    res.json({ ok: true });
  });
  app.get('/api/flights/:id', (req, res) => res.json(store.get(Number(req.params.id))));
  app.post('/api/flights', (req, res) => res.status(201).json(store.create(req.body)));
  app.put('/api/flights/:id', (req, res) =>
    res.json(store.update(Number(req.params.id), req.body)),
  );
  app.delete('/api/flights/:id', (req, res) => {
    store.delete(Number(req.params.id));
    res.status(204).end();
  });
  app.post('/api/imports/preview', upload.single('file'), (req, res) => {
    if (!req.file) throw new ValidationError('请选择文件');
    for (const [key, value] of previews) if (value.expires < Date.now()) previews.delete(key);
    if (previews.size >= 20) previews.delete(previews.keys().next().value!);
    const preview = previewImport(store, req.file.buffer, req.file.originalname);
    previews.set(preview.token, {
      preview,
      expires: Date.now() + 10 * 60 * 1000,
      attempted: new Set(),
      busy: false,
    });
    res.json(preview);
  });
  app.post('/api/imports/enrich', async (req, res) => {
    const entry = previews.get(req.body?.token);
    if (!entry || entry.expires < Date.now())
      throw new ValidationError('预览已过期，请重新选择文件');
    if (entry.busy) throw new ValidationError('当前预览正在补全，请稍后再试');
    entry.busy = true;
    try {
      const result = await enrichPreview(
        entry.preview,
        entry.attempted,
        fetch,
        integrations.settings.values(),
      );
      entry.expires = Date.now() + 10 * 60 * 1000;
      res.json(result);
    } finally {
      entry.busy = false;
    }
  });
  app.post('/api/imports/commit', (req, res) => {
    const token = req.body?.token;
    const entry = previews.get(token);
    if (!entry || entry.expires < Date.now())
      throw new ValidationError('预览已过期或已提交，请重新选择文件');
    if (entry.busy) throw new ValidationError('请等待补全结束后再导入');
    const result = commitImport(store, entry.preview);
    previews.delete(token);
    res.json(result);
  });
  app.get('/api/export', (req, res) => {
    const format = String(req.query.format || 'xlsx');
    if (!['xlsx', 'xls', 'csv'].includes(format)) throw new ValidationError('导出格式不受支持');
    const template = req.query.template === '1';
    const flights = template ? [] : dashboard(store.all(), parseFilters(req.query)).flights;
    res.type(
      format === 'csv'
        ? 'text/csv; charset=utf-8'
        : format === 'xls'
          ? 'application/vnd.ms-excel'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.attachment(`skytrace-${template ? 'template' : 'flights'}.${format}`);
    res.send(
      exportFlights(
        flights,
        format as 'xlsx' | 'xls' | 'csv',
        template,
        req.query.lang === 'en' ? 'en' : 'zh-CN',
      ),
    );
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: '接口不存在' }));
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    const status =
      error instanceof ConflictError
        ? 409
        : error instanceof NotFoundError
          ? 404
          : error instanceof ValidationError ||
              error instanceof multer.MulterError ||
              error instanceof SyntaxError
            ? 400
            : 500;
    if (status === 500) console.error(error);
    res.status(status).json({
      error:
        status === 500
          ? '服务器错误，请查看本地日志'
          : error instanceof multer.MulterError
            ? '上传失败，文件不能超过 10 MB'
            : error.message,
    });
  };
  app.use(errors);
  return app;
}
