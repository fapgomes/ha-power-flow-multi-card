import { describe, expect, it, vi } from 'vitest';
import { dayKey, EnergyStore, energyStatIds, lowCarbonKwh, startOfDay } from '../src/energy';
import type { CardConfig } from '../src/types';

const energyCfg: CardConfig = {
  type: 't', mode: 'energy',
  grid: { entity: 'g', energy: { consumption: 'gi', production: 'ge' } },
  solar: { sources: [{ entity: 's1', energy: 's1e' }] },
};

describe('energyStatIds', () => {
  it('lists every energy counter once, in config order', () => {
    expect(energyStatIds({
      type: 't', mode: 'energy',
      grid: { entity: 'g', energy: { consumption: 'gi', production: 'ge' } },
      solar: { energy: 'st', sources: [{ entity: 's1', energy: 's1e' }, { entity: 's2' }] },
      battery: { banks: [{ power: 'b', soc: 'c', energy: { charge: 'bc', discharge: 'bd' } }] },
      home: { energy: 'he' }, consumers: { devices: [{ entity: 'd1', energy: 'd1e' }, { entity: 'd2', energy: 'gi' }] },
    })).toEqual(['gi', 'ge', 'st', 's1e', 'bc', 'bd', 'he', 'd1e']);
  });
});

describe('days', () => {
  it('finds the start of the day in a given time zone', () => {
    const now = new Date('2026-07-01T23:30:00Z'); // 00:30 in Lisbon (UTC+1), 19:30 in New York
    expect(startOfDay('Europe/Lisbon', now).toISOString()).toBe('2026-07-01T23:00:00.000Z');
    expect(dayKey('Europe/Lisbon', now)).toBe('2026-07-02');
    expect(startOfDay('America/New_York', now).toISOString()).toBe('2026-07-01T04:00:00.000Z');
    expect(startOfDay('UTC', now).toISOString()).toBe('2026-07-01T00:00:00.000Z');
  });
});

describe('lowCarbonKwh', () => {
  it('sums low-carbon hour by hour and the current hour with the current share', () => {
    const rows = [{ start: 0, change: 2 }, { start: 3_600_000, change: 1 }];
    const fossil = [{ start: 0, mean: 50 }]; // second hour has no mean: uses current 20 %
    // 2×0.5 + 1×0.8 + (4 − 3)×0.8 = 2.6
    expect(lowCarbonKwh(rows, fossil, 4, 20)).toBeCloseTo(2.6);
    expect(lowCarbonKwh(rows, fossil, null, 20)).toBeNull();
    expect(lowCarbonKwh([], [], 4, null)).toBeNull();
  });
});

describe('EnergyStore', () => {
  it('reads today\'s change per counter and nulls what fails', async () => {
    const callWS = vi.fn(async (m: any) => {
      if (m.statistic_id === 'gi') return { change: 7.5 };
      if (m.statistic_id === 'ge') throw new Error('boom');
      return {};
    });
    const onChange = vi.fn();
    const store = new EnergyStore(onChange);
    await store.refresh({ states: {}, callWS, config: { time_zone: 'Europe/Lisbon' } } as any, energyCfg);
    expect(store.snapshot.values).toEqual({ gi: 7.5, ge: null, s1e: null });
    expect(callWS).toHaveBeenCalledWith(expect.objectContaining({
      type: 'recorder/statistic_during_period', statistic_id: 'gi', calendar: { period: 'day' }, types: ['change'], units: { energy: 'kWh' },
    }));
    expect(onChange).toHaveBeenCalled();
  });

  it('drops the answers of a refresh overtaken by a newer one', async () => {
    let release!: () => void;
    const slow = new Promise<void>((r) => { release = r; });
    let n = 0;
    const callWS = vi.fn(async () => { const mine = ++n; if (mine <= 3) await slow; return { change: mine <= 3 ? 1 : 2 }; });
    const store = new EnergyStore(() => {});
    const h = { states: {}, callWS } as any;
    const first = store.refresh(h, energyCfg);
    await store.refresh(h, energyCfg);
    release(); await first;
    expect(Object.values(store.snapshot.values)).toEqual([2, 2, 2]);
  });

  it('clears yesterday\'s values when the day changes', async () => {
    const store = new EnergyStore(() => {});
    const h = { states: {}, callWS: async () => ({ change: 3 }), config: { time_zone: 'UTC' } } as any;
    await store.refresh(h, energyCfg, new Date('2026-12-10T23:58:00Z'));
    expect(store.dayChanged(h, new Date('2026-12-10T23:59:00Z'))).toBe(false);
    expect(store.dayChanged(h, new Date('2026-12-11T00:01:00Z'))).toBe(true);
    void store.refresh({ ...h, callWS: () => new Promise(() => {}) }, energyCfg, new Date('2026-12-11T00:01:00Z'));
    expect(Object.values(store.snapshot.values).every((v) => v === null)).toBe(true);
  });

  it('nulls every value when hass has no callWS', async () => {
    const store = new EnergyStore(() => {});
    await store.refresh({ states: {} }, energyCfg);
    expect(store.snapshot).toEqual({ values: { gi: null, ge: null, s1e: null }, lowCarbon: null });
  });

  it('computes low-carbon from the hourly statistics', async () => {
    const cfg: CardConfig = { ...energyCfg, low_carbon: { entity: 'sensor.fossil' } };
    const callWS = vi.fn(async (m: any) => {
      if (m.type === 'recorder/statistics_during_period') return { gi: [{ start: 0, change: 2 }], 'sensor.fossil': [{ start: 0, mean: 50 }] };
      return { change: m.statistic_id === 'gi' ? 3 : 1 };
    });
    const store = new EnergyStore(() => {});
    const h = { states: { 'sensor.fossil': { state: '20', attributes: {} } }, callWS, config: { time_zone: 'UTC' } } as any;
    await store.refresh(h, cfg, new Date('2026-12-11T10:30:00Z'));
    expect(store.snapshot.lowCarbon).toBeCloseTo(1.8);
    expect(callWS).toHaveBeenCalledWith(expect.objectContaining({
      type: 'recorder/statistics_during_period', start_time: '2026-12-11T00:00:00.000Z', period: 'hour',
      types: ['change', 'mean'], statistic_ids: ['gi', 'sensor.fossil'], units: { energy: 'kWh' },
    }));
  });
});
