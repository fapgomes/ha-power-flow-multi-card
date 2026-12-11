import { geometryFor } from './geometry';
import type { EnergySnapshot } from './energy';
import type { BankConfig, BankPower, CardConfig, DeviceConfig, HassLike, Readings } from './types';
import { toKwh, toWatts } from './units';

export const DEFAULT_CONSUMER_COLOR = '#9e9e9e';

export function normalizeConfig(config: CardConfig): CardConfig {
  if (!config?.grid?.entity) throw new Error('grid.entity is required');
  if (config.mode === 'energy' && !(config.grid.energy?.consumption && config.grid.energy?.production)) {
    throw new Error('grid.energy.consumption and grid.energy.production are required in energy mode');
  }
  config.solar?.sources?.forEach((s, i) => {
    if (!s?.entity) throw new Error(`solar.sources[${i}].entity is required`);
  });
  config.battery?.banks?.forEach((b, i) => {
    const p = b?.power;
    if (!p || (typeof p !== 'string' && !(p.charge && p.discharge))) throw new Error(`battery.banks[${i}].power is required`);
    if (!b.soc) throw new Error(`battery.banks[${i}].soc is required`);
  });
  const devices = config.consumers?.devices ?? [];
  devices.forEach((d, i) => {
    if (!d?.entity) throw new Error(`consumers.devices[${i}].entity is required`);
    if (d.parent === undefined) return;
    // One level only: the parent must be another device that has no parent itself.
    const parent = devices.find((p) => p?.entity === d.parent);
    if (!parent || parent === d || parent.parent) {
      throw new Error(`consumers.devices[${i}].parent must be another device without a parent`);
    }
  });
  if (!config.consumers) return config;
  const columns = Math.max(1, Math.floor(config.consumers.columns ?? 2));
  const capacity = geometryFor(config.layout).capacity(columns);
  return {
    ...config,
    consumers: {
      ...config.consumers,
      columns,
      max_visible: Math.max(0, Math.min(config.consumers.max_visible ?? 6, capacity)),
      min_power: config.consumers.min_power ?? 0,
      min_energy: config.consumers.min_energy ?? 0,
      sort_margin: config.consumers.sort_margin ?? 10,
      sort_hold: config.consumers.sort_hold ?? 30,
      devices: config.consumers.devices ?? [],
    },
  };
}

/** A consumer's minimum, by mode: min_energy (kWh) in energy mode, min_power (W) otherwise; the device's own first. */
export function consumerMin(config: CardConfig, device: DeviceConfig | undefined): number {
  return config.mode === 'energy'
    ? device?.min_energy ?? config.consumers?.min_energy ?? 0
    : device?.min_power ?? config.consumers?.min_power ?? 0;
}

function watts(hass: HassLike, entity: string | undefined): number | null {
  if (!entity) return null;
  const s = hass.states[entity];
  return s ? toWatts(s.state, s.attributes?.unit_of_measurement) : null;
}

function number(hass: HassLike, entity: string | undefined): number | null {
  if (!entity) return null;
  const s = hass.states[entity];
  if (!s || s.state.trim() === '') return null;
  const n = Number(s.state);
  return Number.isFinite(n) ? n : null;
}

/** A bank's capacity in kWh: the number written in the config, or the state of the entity named there. */
function capacity(hass: HassLike, c: number | string | undefined): number | null {
  if (c === undefined || c === '') return null;
  const n = Number(c);
  if (Number.isFinite(n)) return n;
  const s = hass.states[c as string];
  return s ? toKwh(s.state, s.attributes?.unit_of_measurement) : null;
}

function friendlyName(hass: HassLike, entity: string): string {
  return hass.states[entity]?.attributes?.friendly_name ?? entity;
}

/** Signed reading: positive = import/discharge, negative = export/charge. */
function signed(hass: HassLike, e: string | BankPower, invert = false): number | null {
  let w: number | null;
  if (typeof e === 'string') {
    w = watts(hass, e);
  } else {
    const p = watts(hass, e.discharge);
    const n = watts(hass, e.charge);
    w = p === null && n === null ? null : (p ?? 0) - (n ?? 0);
  }
  return w === null ? null : invert ? -w : w;
}

const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
/** Sum of the values, or null when none is known. */
const sumKnown = (xs: (number | null)[]) => (xs.some((x) => x !== null) ? sum(xs) : null);

/** The battery's state of charge: weighted by capacity when every bank has one, else the plain average. */
function batterySocOf(hass: HassLike, bankCfgs: BankConfig[], socs: (number | null)[]): number | null {
  const caps = bankCfgs.map((b) => capacity(hass, b.capacity));
  const withSoc = socs.map((soc, i) => ({ soc, cap: caps[i] })).filter((b) => b.soc !== null);
  if (!withSoc.length) return null;
  // Weighted only when every bank has a capacity, so a sensor that drops out falls back to the plain average.
  const weighted = caps.every((c) => c !== null && c > 0);
  const totalCap = weighted ? sum(withSoc.map((b) => b.cap!)) : withSoc.length;
  return sum(withSoc.map((b) => b.soc! * (weighted ? b.cap! : 1))) / totalCap;
}

function consumersOf(hass: HassLike, config: CardConfig, value: (d: DeviceConfig) => number | null): Readings['consumers'] {
  return (config.consumers?.devices ?? []).map((d) => ({
    id: d.entity,
    entity: d.entity,
    name: d.name ?? friendlyName(hass, d.entity),
    color: d.color ?? DEFAULT_CONSUMER_COLOR,
    icon: d.icon,
    w: value(d),
    parent: d.parent,
  }));
}

export function readState(hass: HassLike, config: CardConfig): Readings {
  let gridImport: number | null;
  let gridExport: number | null;
  const g = config.grid.entity;
  if (typeof g === 'string') {
    const grid = signed(hass, g, config.grid.invert);
    gridImport = grid === null ? null : Math.max(grid, 0);
    gridExport = grid === null ? null : Math.max(-grid, 0);
  } else {
    [gridImport, gridExport] = [watts(hass, g.consumption), watts(hass, g.production)];
    if (config.grid.invert) [gridImport, gridExport] = [gridExport, gridImport];
  }

  const solarSources = (config.solar?.sources ?? []).map((s) => ({
    entity: s.entity,
    name: s.name ?? friendlyName(hass, s.entity),
    w: watts(hass, s.entity),
  }));
  let solarTotal: number | null = null;
  if (config.solar) {
    solarTotal = config.solar.entity ? watts(hass, config.solar.entity) : sum(solarSources.map((s) => s.w));
  }

  const bankCfgs = config.battery?.banks ?? [];
  const banks = bankCfgs.map((b) => {
    const entity = typeof b.power === 'string' ? b.power : b.power.discharge;
    return { entity, name: b.name ?? friendlyName(hass, entity), w: signed(hass, b.power, b.invert), soc: number(hass, b.soc) };
  });
  const batteryNet = banks.length ? sum(banks.map((b) => b.w)) : null;
  const batterySoc = batterySocOf(hass, bankCfgs, banks.map((b) => b.soc));

  return {
    gridImport,
    gridExport,
    fossilPct: number(hass, config.low_carbon?.entity),
    solarSources,
    solarTotal,
    banks,
    batteryNet,
    batteryCharge: batteryNet === null ? null : Math.max(-batteryNet, 0),
    batteryDischarge: batteryNet === null ? null : Math.max(batteryNet, 0),
    batterySoc,
    homeEntityW: watts(hass, config.home?.entity),
    consumers: consumersOf(hass, config, (d) => watts(hass, d.entity)),
  };
}

/** Readings in energy mode: today's kWh of each `energy` counter, from the statistics snapshot. */
export function readEnergyState(hass: HassLike, config: CardConfig, snap: EnergySnapshot): Readings {
  const kwh = (id: string | undefined): number | null => (id ? snap.values[id] ?? null : null);
  let gridImport = kwh(config.grid.energy?.consumption);
  let gridExport = kwh(config.grid.energy?.production);
  if (config.grid.invert) [gridImport, gridExport] = [gridExport, gridImport];

  const solarSources = (config.solar?.sources ?? []).map((s) => ({
    entity: s.entity, name: s.name ?? friendlyName(hass, s.entity), w: kwh(s.energy),
  }));
  let solarTotal: number | null = null;
  if (config.solar) solarTotal = config.solar.energy ? kwh(config.solar.energy) : sum(solarSources.map((s) => s.w));

  const bankCfgs = config.battery?.banks ?? [];
  const banks = bankCfgs.map((b) => {
    const entity = typeof b.power === 'string' ? b.power : b.power.discharge;
    let charge = kwh(b.energy?.charge);
    let discharge = kwh(b.energy?.discharge);
    if (b.invert) [charge, discharge] = [discharge, charge];
    const w = charge === null && discharge === null ? null : (discharge ?? 0) - (charge ?? 0);
    return { entity, name: b.name ?? friendlyName(hass, entity), w, soc: number(hass, b.soc), charge, discharge };
  });
  const batteryCharge = sumKnown(banks.map((b) => b.charge));
  const batteryDischarge = sumKnown(banks.map((b) => b.discharge));

  return {
    gridImport,
    gridExport,
    fossilPct: number(hass, config.low_carbon?.entity),
    lowCarbon: snap.lowCarbon,
    solarSources,
    solarTotal,
    banks,
    batteryNet: batteryCharge === null && batteryDischarge === null ? null : (batteryDischarge ?? 0) - (batteryCharge ?? 0),
    batteryCharge,
    batteryDischarge,
    batterySoc: batterySocOf(hass, bankCfgs, banks.map((b) => b.soc)),
    homeEntityW: kwh(config.home?.energy),
    consumers: consumersOf(hass, config, (d) => kwh(d.energy)),
  };
}
