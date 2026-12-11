export type PowerEntity = string | { consumption: string; production: string };
export type BankPower = string | { charge: string; discharge: string };
/** Energy counters (kWh): energy has no signed readings, so grid and banks always take two. */
export interface EnergyPair { consumption: string; production: string }
export interface BankEnergy { charge: string; discharge: string }

export interface SolarSourceConfig { entity: string; name?: string; icon?: string; energy?: string }
/** capacity: kWh, or an entity that reports it (Wh, kWh or MWh). */
export interface BankConfig extends ActionsConfig { power: BankPower; soc: string; name?: string; capacity?: number | string; invert?: boolean; energy?: BankEnergy }
export interface DeviceConfig { entity: string; name?: string; color?: string; icon?: string; min_power?: number; parent?: string; energy?: string; min_energy?: number }

/** What a tap, long press or double tap does; a subset of the Home Assistant actions. */
export type ActionConfig =
  | { action: 'more-info'; entity?: string }
  | { action: 'navigate'; navigation_path: string }
  | { action: 'url'; url_path: string }
  | { action: 'none' };

/** The actions of a battery circle or of one of its bank pills. */
export interface ActionsConfig { tap_action?: ActionConfig; hold_action?: ActionConfig; double_tap_action?: ActionConfig }

export interface ConsumersConfig {
  columns?: number;
  max_visible?: number;
  min_power?: number;
  /** Energy mode's min_power (kWh today). */
  min_energy?: number;
  sort_margin?: number;
  sort_hold?: number;
  /** Consumer names (default true); when false a name only shows while hovering its circle. */
  show_name?: boolean;
  /** Name inside full-size circles (default true). */
  name_inside?: boolean;
  /** Child share as a percentage on each child pill (default true). */
  show_percent?: boolean;
  devices: DeviceConfig[];
}

export interface CardConfig {
  type: string;
  /** horizontal (default): consumers right of home; vertical: grid on top, consumers in rows below home. */
  layout?: 'horizontal' | 'vertical';
  /** power (default): instantaneous W; energy: today's kWh from the recorder statistics of the `energy` counters. */
  mode?: 'power' | 'energy';
  /** A link to the Energy dashboard (/energy) under the drawing. */
  link_dashboard?: boolean;
  /** All text in bold (default false). */
  bold?: boolean;
  grid: { entity: PowerEntity; energy?: EnergyPair; invert?: boolean; show_name?: boolean; name_inside?: boolean };
  low_carbon?: { entity: string; show_name?: boolean; name_inside?: boolean };
  solar?: { entity?: string; energy?: string; sources: SolarSourceConfig[]; show_idle_sources?: boolean; name_inside?: boolean; show_name?: boolean };
  /**
   * grid_link: flows between battery and grid (default true); false drops them and their line.
   * tap_action: what a tap on the battery circle does (default: more-info of the first bank's power).
   * hold_action, double_tap_action: what a long press and a double tap do (default nothing).
   * Each bank takes the same three for its own pill, defaulting to that bank's power and state of charge.
   */
  battery?: ActionsConfig & { banks: BankConfig[]; name_inside?: boolean; show_name?: boolean; grid_link?: boolean };
  /** show_consumers: inner ring with the visible consumers' shares of home (default true). */
  home?: { entity?: string; energy?: string; show_consumers?: boolean };
  consumers?: ConsumersConfig;
}

export interface HassEntity { state: string; attributes: Record<string, any> }
export interface HassLike {
  states: Record<string, HassEntity>;
  callWS?: <T>(msg: Record<string, unknown>) => Promise<T>;
  config?: { time_zone?: string };
}

/** Every `w` is in W in power mode and in kWh (today) in energy mode. */
export interface Readings {
  gridImport: number | null;
  gridExport: number | null;
  fossilPct: number | null;
  /** Today's low-carbon kWh from the statistics (energy mode only); in power mode it comes from the flows. */
  lowCarbon?: number | null;
  solarSources: { entity: string; name: string; w: number | null }[];
  solarTotal: number | null;
  /** w: + discharge, − charge */
  banks: { entity: string; name: string; w: number | null; soc: number | null; charge?: number | null; discharge?: number | null }[];
  batteryNet: number | null;
  /** Total charge and discharge: from the net in power mode, from each bank's counters in energy mode. */
  batteryCharge: number | null;
  batteryDischarge: number | null;
  batterySoc: number | null;
  homeEntityW: number | null;
  consumers: { id: string; entity: string; name: string; color: string; icon?: string; w: number | null; parent?: string }[];
}
