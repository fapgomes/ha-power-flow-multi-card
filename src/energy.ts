import type { CardConfig, HassLike } from './types';

/** One row of recorder/statistics_during_period; start in epoch ms. */
export interface StatRow { start: number; change?: number | null; mean?: number | null }

/** Today's kWh per energy counter (null: not fetched, failed or without statistics), and today's low-carbon kWh. */
export interface EnergySnapshot { values: Record<string, number | null>; lowCarbon: number | null }

/** Every energy counter in the config, once each, in config order. */
export function energyStatIds(config: CardConfig): string[] {
  const ids = [
    config.grid.energy?.consumption, config.grid.energy?.production,
    config.solar?.energy, ...(config.solar?.sources ?? []).map((s) => s.energy),
    ...(config.battery?.banks ?? []).flatMap((b) => [b.energy?.charge, b.energy?.discharge]),
    config.home?.energy, ...(config.consumers?.devices ?? []).map((d) => d.energy),
  ];
  return [...new Set(ids.filter((id): id is string => !!id))];
}

/** The wall-clock fields of `date` in `timeZone`. */
function wallClock(timeZone: string, date: Date): { y: number; m: number; d: number; h: number; min: number; s: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') };
}

/** How far (ms) `timeZone` is ahead of UTC at `date`. */
function offsetMs(timeZone: string, date: Date): number {
  const w = wallClock(timeZone, date);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s) - Math.floor(date.getTime() / 1000) * 1000;
}

/** Midnight of the day `now` falls on, in `timeZone`. */
export function startOfDay(timeZone: string, now: Date): Date {
  const w = wallClock(timeZone, now);
  const guess = Date.UTC(w.y, w.m - 1, w.d);
  // The offset at midnight may differ from the one at `guess` around a DST change: check once more.
  const first = guess - offsetMs(timeZone, new Date(guess));
  return new Date(guess - offsetMs(timeZone, new Date(first)));
}

/** The day `now` falls on in `timeZone`, as YYYY-MM-DD. */
export function dayKey(timeZone: string, now: Date): string {
  const w = wallClock(timeZone, now);
  return `${w.y}-${String(w.m).padStart(2, '0')}-${String(w.d).padStart(2, '0')}`;
}

/**
 * Today's low-carbon kWh, as the Energy dashboard counts it: each hour's import times that hour's
 * non-fossil share. Hours without a fossil mean, and the part of today the hourly rows do not cover
 * yet, use the current share.
 */
export function lowCarbonKwh(importRows: StatRow[], fossilRows: StatRow[], importToday: number | null, currentFossilPct: number | null): number | null {
  if (importToday === null) return null;
  if (!fossilRows.length && currentFossilPct === null) return null;
  const meanAt = new Map(fossilRows.filter((r) => r.mean !== null && r.mean !== undefined).map((r) => [r.start, r.mean as number]));
  const share = (pct: number | null | undefined) => (pct === null || pct === undefined ? 0 : 1 - pct / 100);
  let hourly = 0;
  let total = 0;
  for (const r of importRows) {
    const change = r.change ?? 0;
    hourly += change;
    total += change * share(meanAt.get(r.start) ?? currentFossilPct);
  }
  return total + Math.max(0, importToday - hourly) * share(currentFossilPct);
}

const timeZoneOf = (hass: HassLike) => hass.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;

function numberState(hass: HassLike, entity: string | undefined): number | null {
  const s = entity ? hass.states[entity]?.state : undefined;
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Fetches today's change of every energy counter from the recorder and keeps the latest snapshot. */
export class EnergyStore {
  snapshot: EnergySnapshot = { values: {}, lowCarbon: null };
  private generation = 0;
  private day?: string;

  constructor(private readonly onChange: () => void) {}

  /** Whether the day has turned since the last refresh. */
  dayChanged(hass: HassLike, now = new Date()): boolean {
    return this.day !== undefined && dayKey(timeZoneOf(hass), now) !== this.day;
  }

  async refresh(hass: HassLike, config: CardConfig, now = new Date()): Promise<void> {
    const generation = ++this.generation;
    const tz = timeZoneOf(hass);
    const ids = energyStatIds(config);
    const empty = (): EnergySnapshot => ({ values: Object.fromEntries(ids.map((id) => [id, null])), lowCarbon: null });
    const day = dayKey(tz, now);
    // Yesterday's totals must not stay on screen as today's while the new ones load.
    if (day !== this.day) {
      this.day = day;
      this.snapshot = empty();
      this.onChange();
    }
    const callWS = hass.callWS;
    if (!callWS) {
      this.snapshot = empty();
      this.onChange();
      return;
    }

    const today = (id: string) => callWS<{ change?: number | null }>({
      type: 'recorder/statistic_during_period', statistic_id: id, calendar: { period: 'day' }, types: ['change'], units: { energy: 'kWh' },
    }).then((r) => (typeof r?.change === 'number' ? r.change : null), () => null);

    const importId = config.grid.energy?.consumption;
    const fossilId = config.low_carbon?.entity;
    const hourly = importId && fossilId
      ? callWS<Record<string, StatRow[]>>({
        type: 'recorder/statistics_during_period', start_time: startOfDay(tz, now).toISOString(),
        statistic_ids: [importId, fossilId], period: 'hour', types: ['change', 'mean'], units: { energy: 'kWh' },
      }).then((r) => r ?? {}, () => null)
      : Promise.resolve(null);

    const [values, rows] = await Promise.all([Promise.all(ids.map(today)), hourly]);
    if (generation !== this.generation) return;
    const byId = Object.fromEntries(ids.map((id, i) => [id, values[i]]));
    this.snapshot = {
      values: byId,
      lowCarbon: rows && importId && fossilId
        ? lowCarbonKwh(rows[importId] ?? [], rows[fossilId] ?? [], byId[importId] ?? null, numberState(hass, fossilId))
        : null,
    };
    this.onChange();
  }
}
