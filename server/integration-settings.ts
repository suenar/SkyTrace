import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { ValidationError } from './validation';

const secret = z.string().trim().max(4096).optional();
const schema = z
  .object({
    openskyClientId: secret,
    openskyClientSecret: secret,
    aerodataboxKey: secret,
    historyDays: z.number().int().min(0).max(365).optional(),
    clearOpenSky: z.boolean().optional(),
    clearAeroDataBox: z.boolean().optional(),
  })
  .strict();
type SavedSettings = {
  openskyClientId?: string;
  openskyClientSecret?: string;
  aerodataboxKey?: string;
  historyDays?: number;
};

export class IntegrationSettings {
  private saved: SavedSettings = {};
  constructor(
    private path: string | null = 'data/private/api-settings.json',
    private env = process.env,
  ) {
    if (path && existsSync(path)) this.saved = JSON.parse(readFileSync(path, 'utf8'));
  }
  values() {
    const configuredDays = Number(this.env.AERODATABOX_HISTORY_DAYS ?? 180);
    return {
      openskyClientId: this.saved.openskyClientId ?? this.env.OPENSKY_CLIENT_ID ?? '',
      openskyClientSecret: this.saved.openskyClientSecret ?? this.env.OPENSKY_CLIENT_SECRET ?? '',
      aerodataboxKey: this.saved.aerodataboxKey ?? this.env.AERODATABOX_API_KEY ?? '',
      historyDays:
        this.saved.historyDays ??
        Math.max(0, Math.min(365, Number.isFinite(configuredDays) ? configuredDays : 180)),
    };
  }
  status() {
    const v = this.values();
    // Secrets are write-only over the local HTTP API, never returned to the browser.
    return {
      opensky: !!(v.openskyClientId && v.openskyClientSecret),
      aerodatabox: !!v.aerodataboxKey,
      adsbdb: true,
      historyDays: v.historyDays,
    };
  }
  update(input: unknown) {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new ValidationError('API 配置格式无效');
    const p = parsed.data;
    const next = { ...this.saved };
    if (!!p.openskyClientId !== !!p.openskyClientSecret)
      throw new ValidationError('请同时提供 OpenSky Client ID 和 Client Secret');
    if (p.openskyClientId && p.openskyClientSecret) {
      next.openskyClientId = p.openskyClientId;
      next.openskyClientSecret = p.openskyClientSecret;
    }
    if (p.aerodataboxKey) next.aerodataboxKey = p.aerodataboxKey;
    if (p.historyDays !== undefined) next.historyDays = p.historyDays;
    if (p.clearOpenSky) next.openskyClientId = next.openskyClientSecret = '';
    if (p.clearAeroDataBox) next.aerodataboxKey = '';
    if (this.path) {
      mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
      const temporary = `${this.path}.tmp`;
      writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
      chmodSync(temporary, 0o600);
      renameSync(temporary, this.path);
    }
    this.saved = next;
    return this.status();
  }
}
