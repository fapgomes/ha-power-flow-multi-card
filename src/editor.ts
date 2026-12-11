import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import {
  actionFromForm, actionToForm, bankFromForm, bankToForm, compact, deviceFromForm, deviceToForm, gridFromForm, gridToForm, moveItem, offOnly, removeItem,
  replaceItem, withSection, type ActionKey, type ActionName, type BankForm, type DeviceForm, type GridForm,
} from './editor-config';
import type { ActionsConfig, BankConfig, CardConfig, DeviceConfig, HassLike, SolarSourceConfig } from './types';

type EditorHass = HassLike & { locale?: { language?: string }; language?: string };
type Schema = Record<string, unknown> & { name: string };
type Data = Record<string, any>;

const MDI = {
  up: 'M13,20H11V8L5.5,13.5L4.08,12.08L12,4.16L19.92,12.08L18.5,13.5L13,8V20Z',
  down: 'M11,4H13V16L18.5,10.5L19.92,11.92L12,19.84L4.08,11.92L5.5,10.5L11,16V4Z',
  remove: 'M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z',
  add: 'M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z',
};

/** Colours handed to new consumers, so each one starts distinguishable. */
const PALETTE = ['#29b6f6', '#ef5350', '#ff7043', '#ab47bc', '#d4e157', '#26a69a', '#ec407a', '#7e57c2', '#ffca28', '#8d6e63'];

const TEXT = {
  en: {
    grid: 'Grid', low_carbon: 'Low-carbon', home: 'Home', solar: 'Solar', battery: 'Battery', consumers: 'Consumers',
    sources: 'Sources', banks: 'Banks', devices: 'Devices', add: 'Add', up: 'Move up', down: 'Move down', remove: 'Remove',
    new_item: 'New', mode: 'Power entities', single: 'One signed entity', split: 'Two entities',
    entity: 'Entity', grid_entity: 'Grid power', consumption: 'Import', production: 'Export', invert: 'Invert sign',
    fossil: 'Fossil fuel percentage', home_entity: 'Home consumption (optional)', solar_total: 'Total production (optional)',
    power: 'Power', charge: 'Charge power', discharge: 'Discharge power', soc: 'State of charge', name: 'Name',
    capacity: 'Capacity', icon: 'Icon', color: 'Colour', columns: 'Columns', max_visible: 'Maximum visible',
    min_power: 'Minimum power', sort_margin: 'Overtake margin', sort_hold: 'Overtake delay',
    h_grid: '+ import, − export', h_power: '+ discharge, − charge', h_home: 'Computed from the flows when empty',
    bold: 'Bold text',
    show_consumers: 'Consumers ring', h_show_consumers: 'Inner ring with each visible consumer\'s share of home; the rest stays grey',
    layout: 'Layout', horizontal: 'Horizontal (consumers to the right)', vertical: 'Vertical (consumers below, bigger circles)',
    h_layout: 'Vertical is taller and draws everything about 28 % bigger',
    h_columns: 'Horizontal layout only; the vertical one shows 3 per row',
    show_name: 'Show the name', show_names: 'Show the names', h_show_names: 'When off, a name shows while hovering its circle',
    name_inside: 'Names inside the circles', name_inside_one: 'Name inside the circle', show_percent: 'Children share (%)',
    h_name_inside: 'Only on full-size circles; otherwise the name goes outside',
    h_percent: 'Shown on each child pill; the inner ring on the parent is always shown',
    h_solar: 'Sum of the sources when empty', show_idle: 'Show sources when solar is idle',
    h_idle: 'By default the source pills are hidden while solar is below 10 W', h_min_power: 'Consumers below this are hidden',
    h_sort: 'A consumer only overtakes another after beating it by this margin for this long',
    h_device_min: 'Overrides the global minimum power when set',
    parent: 'Parent', h_parent: 'Shown as a small pill on the parent, whose value already includes this one',
    grid_link: 'Battery ↔ grid flows', h_grid_link: 'Turn off when the battery can neither charge from nor export to the grid; the line between them is hidden',
    actions: 'Interactions', tap: 'Tap action', hold: 'Hold action', double_tap: 'Double tap action',
    act_none: 'Nothing', act_more_info: 'More info', act_navigate: 'Navigate', act_url: 'Open URL',
    action_entity: 'Entity', action_path: 'Navigation path', action_url: 'URL',
    h_tap_entity: 'Power of the first bank when empty', h_hold_entity: 'State of charge of the first bank when empty',
    h_bank_tap_entity: 'Power of this bank when empty', h_bank_hold_entity: 'State of charge of this bank when empty',
    capacity_mode: 'Capacity from', cap_value: 'Typed value', cap_entity: 'Sensor', capacity_entity: 'Capacity sensor',
    h_capacity_entity: 'In Wh, kWh or MWh; kWh when it has no unit',
    card_mode: 'Mode', mode_power: 'Power', mode_energy: 'Energy', link_dashboard: 'Link to the Energy dashboard',
    energy: 'Energy', energy_import: 'Imported energy', energy_export: 'Exported energy',
    energy_charge: 'Charged energy', energy_discharge: 'Discharged energy',
    solar_energy: 'Total energy (optional)', home_energy: 'Home energy (optional)',
    min_energy: 'Minimum energy', h_min_energy: 'Consumers below this today are hidden',
    h_device_min_energy: 'When set, replaces the global minimum energy',
    h_energy: 'A counter with statistics, as in the Energy dashboard',
  },
  pt: {
    grid: 'Rede', low_carbon: 'Low-carbon', home: 'Casa', solar: 'Solar', battery: 'Bateria', consumers: 'Consumos',
    sources: 'Fontes', banks: 'Bancos', devices: 'Aparelhos', add: 'Adicionar', up: 'Subir', down: 'Descer', remove: 'Remover',
    new_item: 'Novo', mode: 'Entidades de potência', single: 'Uma entidade com sinal', split: 'Duas entidades',
    entity: 'Entidade', grid_entity: 'Potência da rede', consumption: 'Importação', production: 'Exportação',
    invert: 'Inverter sinal', fossil: 'Percentagem de combustíveis fósseis', home_entity: 'Consumo da casa (opcional)',
    solar_total: 'Produção total (opcional)', power: 'Potência', charge: 'Potência de carga',
    discharge: 'Potência de descarga', soc: 'Estado de carga', name: 'Nome', capacity: 'Capacidade', icon: 'Ícone',
    color: 'Cor', columns: 'Colunas', max_visible: 'Máximo visível', min_power: 'Potência mínima',
    sort_margin: 'Margem para ultrapassar', sort_hold: 'Tempo para ultrapassar',
    h_grid: '+ importação, − exportação', h_power: '+ descarga, − carga', h_home: 'Se vazio, é calculado pelos fluxos',
    bold: 'Texto a negrito',
    show_consumers: 'Anel dos consumos', h_show_consumers: 'Anel interior com a parte de cada consumo visível no total da casa; o resto fica cinzento',
    layout: 'Layout', horizontal: 'Horizontal (consumos à direita)', vertical: 'Vertical (consumos por baixo, círculos maiores)',
    h_layout: 'O vertical é mais alto e desenha tudo cerca de 28 % maior',
    h_columns: 'Só no layout horizontal; o vertical mostra 3 por linha',
    show_name: 'Mostrar o nome', show_names: 'Mostrar os nomes', h_show_names: 'Desligado, o nome aparece ao passar o rato sobre o círculo',
    name_inside: 'Nomes dentro dos círculos', name_inside_one: 'Nome dentro do círculo', show_percent: 'Percentagem das filhas',
    h_name_inside: 'Só nos círculos de tamanho normal; caso contrário, o nome fica por fora',
    h_percent: 'Aparece em cada pastilha filha; o anel interior na mãe aparece sempre',
    h_solar: 'Se vazio, é a soma das fontes', show_idle: 'Mostrar fontes com o solar parado',
    h_idle: 'Por omissão, as fontes ficam escondidas enquanto o solar está abaixo de 10 W', h_min_power: 'Os consumos abaixo disto não aparecem',
    h_sort: 'Um consumo só ultrapassa outro se o superar por esta margem durante este tempo',
    h_device_min: 'Se preenchida, substitui a potência mínima global',
    parent: 'Mãe', h_parent: 'Aparece como pastilha na mãe, cujo valor já inclui este',
    grid_link: 'Fluxos bateria ↔ rede', h_grid_link: 'Desligar se a bateria não carrega da rede nem exporta para ela; a linha entre as duas fica escondida',
    actions: 'Interações', tap: 'Ação ao tocar', hold: 'Ação ao manter premido', double_tap: 'Ação ao tocar duas vezes',
    act_none: 'Nada', act_more_info: 'Mais informações', act_navigate: 'Navegar', act_url: 'Abrir URL',
    action_entity: 'Entidade', action_path: 'Caminho de navegação', action_url: 'URL',
    h_tap_entity: 'Se vazia, é a potência do primeiro banco', h_hold_entity: 'Se vazia, é o estado de carga do primeiro banco',
    h_bank_tap_entity: 'Se vazia, é a potência deste banco', h_bank_hold_entity: 'Se vazia, é o estado de carga deste banco',
    capacity_mode: 'Origem da capacidade', cap_value: 'Valor escrito', cap_entity: 'Sensor', capacity_entity: 'Sensor da capacidade',
    h_capacity_entity: 'Em Wh, kWh ou MWh; kWh se não tiver unidade',
    card_mode: 'Modo', mode_power: 'Potência', mode_energy: 'Energia', link_dashboard: 'Link para o dashboard de Energia',
    energy: 'Energia', energy_import: 'Energia importada', energy_export: 'Energia exportada',
    energy_charge: 'Energia carregada', energy_discharge: 'Energia descarregada',
    solar_energy: 'Energia total (opcional)', home_energy: 'Energia da casa (opcional)',
    min_energy: 'Energia mínima', h_min_energy: 'Os consumos abaixo disto hoje não aparecem',
    h_device_min_energy: 'Se preenchida, substitui a energia mínima global',
    h_energy: 'Um contador com estatísticas, como no dashboard de Energia',
  },
};
type Key = keyof typeof TEXT.en;

const sensor = { entity: { filter: { domain: 'sensor' } } };

function powerSchema(mode: string | undefined, single: Schema[], split: Schema[], t: (k: Key) => string): Schema[] {
  return [
    {
      name: 'mode',
      selector: { select: { mode: 'box', options: [{ value: 'single', label: t('single') }, { value: 'split', label: t('split') }] } },
    },
    ...(mode === 'split' ? split : single),
  ];
}

export class PowerFlowMultiCardEditor extends LitElement {
  @property({ attribute: false }) hass?: EditorHass;
  @state() private config?: CardConfig;

  setConfig(config: CardConfig): void {
    this.config = config;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void loadHaForm();
  }

  private t = (key: Key): string => {
    const lang = this.hass?.locale?.language ?? this.hass?.language ?? 'en';
    return (lang.startsWith('pt') ? TEXT.pt : TEXT.en)[key];
  };

  private emit(config: CardConfig): void {
    this.config = config;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }

  private form(name: string, data: Data, schema: Schema[], onChange: (v: Data) => void, labels: Partial<Record<string, Key>> = {}): TemplateResult {
    return html`<ha-form
      data-form=${name}
      .hass=${this.hass}
      .data=${data}
      .schema=${schema}
      .computeLabel=${(s: Schema) => this.t(labels[s.name] ?? (s.name as Key))}
      .computeHelper=${(s: Schema) => (s.helper ? this.t(s.helper as Key) : undefined)}
      @value-changed=${(e: CustomEvent) => { e.stopPropagation(); onChange(e.detail.value ?? {}); }}
    ></ha-form>`;
  }

  private list<T>(key: string, items: T[], title: (item: T) => string, body: (item: T, i: number) => TemplateResult,
    onChange: (items: T[]) => void, create: () => T, titled = true): TemplateResult {
    const button = (action: keyof typeof MDI, i: number, disabled = false, fn: () => void) => html`<ha-icon-button
      data-list=${key} data-index=${i} data-action=${action} .label=${this.t(action)} .path=${MDI[action]}
      ?disabled=${disabled} @click=${fn}></ha-icon-button>`;
    return html`
      ${titled ? html`<div class="list-title">${this.t(key as Key)}</div>` : nothing}
      ${items.map((item, i) => html`<div class="item">
        <div class="item-header">
          <span>${i + 1}. ${title(item) || this.t('new_item')}</span>
          ${button('up', i, i === 0, () => onChange(moveItem(items, i, -1)))}
          ${button('down', i, i === items.length - 1, () => onChange(moveItem(items, i, 1)))}
          ${button('remove', i, false, () => onChange(removeItem(items, i)))}
        </div>
        ${body(item, i)}
      </div>`)}
      <button class="add" data-list=${key} data-action="add" @click=${() => onChange([...items, create()])}>
        <ha-svg-icon .path=${MDI.add}></ha-svg-icon>${this.t('add')}
      </button>`;
  }

  private name(entity: string | undefined, name: string | undefined): string {
    return name || (entity && this.hass?.states[entity]?.attributes?.friendly_name) || entity || '';
  }

  private panel(key: Key, icon: string, content: TemplateResult): TemplateResult {
    return html`<ha-expansion-panel outlined .header=${this.t(key)} data-panel=${key}>
      <ha-icon slot="leading-icon" .icon=${icon}></ha-icon>
      <div class="content">${content}</div>
    </ha-expansion-panel>`;
  }

  /** A collapsed panel inside a section, for the parts that are seldom edited. */
  private subPanel(key: string, header: string, content: TemplateResult): TemplateResult {
    return html`<ha-expansion-panel outlined .header=${header} data-panel=${key}>
      <div class="content">${content}</div>
    </ha-expansion-panel>`;
  }

  protected render() {
    const cfg = this.config;
    if (!cfg) return nothing;
    const t = this.t;
    const solar: NonNullable<CardConfig['solar']> = cfg.solar ?? { sources: [] };
    const sources = solar.sources ?? [];
    const banks = cfg.battery?.banks ?? [];
    const consumers = cfg.consumers ?? { devices: [] };
    const devices = consumers.devices ?? [];
    const { devices: _d, ...settings } = consumers;
    // Energy fields show only in energy mode; their values stay in the config either way.
    const energyMode = cfg.mode === 'energy';
    const energyField = (name: string, helper = 'h_energy'): Schema[] => (energyMode ? [{ name, selector: sensor, helper }] : []);
    const kwh = { number: { min: 0, step: 0.01, mode: 'box', unit_of_measurement: 'kWh' } };

    const setSolar = (patch: { entity?: string; energy?: string; sources?: SolarSourceConfig[]; show_idle_sources?: boolean; name_inside?: boolean; show_name?: boolean }) => {
      const next = {
        entity: solar.entity, energy: solar.energy, sources, show_idle_sources: solar.show_idle_sources, name_inside: solar.name_inside, show_name: solar.show_name, ...patch,
      };
      const list = next.sources ?? [];
      this.emit(withSection(cfg, 'solar', next.entity || next.energy || list.length
        ? {
          ...compact({ entity: next.entity, energy: next.energy, show_idle_sources: next.show_idle_sources }),
          ...offOnly({ show_name: next.show_name, name_inside: next.name_inside }), sources: list,
        }
        : undefined));
    };
    const setBattery = (patch: Partial<NonNullable<CardConfig['battery']>>) => {
      const b = cfg.battery;
      const next = {
        banks, name_inside: b?.name_inside, show_name: b?.show_name, grid_link: b?.grid_link,
        tap_action: b?.tap_action, hold_action: b?.hold_action, double_tap_action: b?.double_tap_action, ...patch,
      };
      this.emit(withSection(cfg, 'battery', next.banks.length
        ? { banks: next.banks, ...offOnly({ show_name: next.show_name, name_inside: next.name_inside, grid_link: next.grid_link }),
          ...compact({ tap_action: next.tap_action, hold_action: next.hold_action, double_tap_action: next.double_tap_action }) }
        : undefined));
    };
    const setBanks = (list: BankConfig[]) => setBattery({ banks: list });
    // A tap opens the power (of the first bank, on the battery) unless told otherwise; hold and double tap do nothing.
    const ACTIONS: [ActionKey, ActionName][] = [['tap', 'more-info'], ['hold', 'none'], ['double_tap', 'none']];
    /** The three action fields of the battery or of one bank; the helpers name what more-info opens when left empty. */
    const actionForm = (source: ActionsConfig | undefined, tapHelper: Key, holdHelper: Key) => {
      const data: Record<string, string> = Object.assign({}, ...ACTIONS.map(([k, fallback]) =>
        actionToForm(source?.[`${k}_action`], k, fallback)));
      const labels: Partial<Record<string, Key>> = {};
      const schema: Schema[] = ACTIONS.flatMap(([k]) => {
        const action = data[k];
        labels[`${k}_entity`] = 'action_entity';
        labels[`${k}_path`] = action === 'url' ? 'action_url' : 'action_path';
        return [
          {
            name: k,
            selector: { select: { mode: 'dropdown', options: [
              { value: 'none', label: t('act_none') }, { value: 'more-info', label: t('act_more_info') },
              { value: 'navigate', label: t('act_navigate') }, { value: 'url', label: t('act_url') },
            ] } },
          },
          ...(action === 'more-info' ? [{ name: `${k}_entity`, selector: { entity: {} }, helper: k === 'tap' ? tapHelper : holdHelper }] : []),
          ...(action === 'navigate' ? [{ name: `${k}_path`, selector: { navigation: {} } }] : []),
          ...(action === 'url' ? [{ name: `${k}_path`, selector: { text: { type: 'url' } } }] : []),
        ];
      });
      return { data, schema, labels };
    };
    const actionsFromForm = (v: Data): ActionsConfig => compact({
      tap_action: actionFromForm(v, 'tap', 'more-info'), hold_action: actionFromForm(v, 'hold'),
      double_tap_action: actionFromForm(v, 'double_tap'),
    });
    const batteryActions = actionForm(cfg.battery, 'h_tap_entity', 'h_hold_entity');
    /** A bank: its entities, then its own actions in a collapsed panel. The entity form knows nothing of the actions, so they are carried over. */
    const bankBody = (b: BankConfig, i: number): TemplateResult => {
      const f = bankToForm(b);
      const { tap_action, hold_action, double_tap_action, ...entities } = b;
      const a = actionForm(b, 'h_bank_tap_entity', 'h_bank_hold_entity');
      return html`
        ${this.form(`bank-${i}`, f, bankSchema(f), (v) => setBanks(replaceItem(banks, i,
          { ...bankFromForm(v as BankForm), ...compact({ tap_action, hold_action, double_tap_action }) })))}
        ${this.subPanel(`bank-${i}-actions`, t('actions'), this.form(`bank-${i}-actions`, a.data, a.schema,
          (v) => setBanks(replaceItem(banks, i, { ...entities, ...actionsFromForm(v) })), a.labels))}`;
    };
    /** The grid entity form knows nothing of the name options, so they are carried over here. */
    const setGrid = (next: CardConfig['grid']) => {
      // Read the latest config: two changes can land before the next render.
      const current = this.config ?? cfg;
      const { show_name, name_inside, energy, ...rest } = {
        show_name: current.grid?.show_name, name_inside: current.grid?.name_inside, energy: current.grid?.energy, ...next,
      };
      this.emit(withSection(current, 'grid', { ...rest, ...(energy ? { energy } : {}), ...offOnly({ show_name, name_inside }) }));
    };
    const setConsumers = (s: Data, list: DeviceConfig[]) => {
      const { show_name, name_inside, show_percent, ...rest } = s;
      const kept = { ...compact(rest), ...offOnly({ show_name, name_inside, show_percent }) };
      this.emit(withSection(cfg, 'consumers', list.length || Object.keys(kept).length ? { ...kept, devices: list } : undefined));
    };

    const grid = gridToForm(cfg.grid);
    const gridSchema = powerSchema(grid.mode, [{ name: 'entity', selector: sensor, helper: 'h_grid' }],
      [{ name: 'consumption', selector: sensor }, { name: 'production', selector: sensor }], t)
      .concat({ name: 'invert', selector: { boolean: {} } });

    const bankSchema = (f: BankForm): Schema[] => [
      { name: 'name', selector: { text: {} } },
      ...powerSchema(f.mode, [{ name: 'power', selector: sensor, helper: 'h_power' }],
        [{ name: 'charge', selector: sensor }, { name: 'discharge', selector: sensor }], t),
      { name: 'soc', selector: sensor },
      {
        name: 'capacity_mode',
        selector: { select: { mode: 'box', options: [{ value: 'value', label: t('cap_value') }, { value: 'entity', label: t('cap_entity') }] } },
      },
      f.capacity_mode === 'entity'
        ? { name: 'capacity_entity', selector: { entity: { filter: { domain: ['sensor', 'number', 'input_number'] } } }, helper: 'h_capacity_entity' }
        : { name: 'capacity', selector: { number: { min: 0, step: 0.1, mode: 'box', unit_of_measurement: 'kWh' } } },
      { name: 'invert', selector: { boolean: {} } },
      ...energyField('energy_charge'), ...energyField('energy_discharge'),
    ];
    const deviceSchema: Schema[] = [
      { name: 'entity', selector: sensor },
      { name: 'name', selector: { text: {} } },
      { name: 'icon', selector: { icon: {} } },
      { name: 'color', selector: { color_rgb: {} } },
      { name: 'min_power', selector: { number: { min: 0, mode: 'box', unit_of_measurement: 'W' } }, helper: 'h_device_min' },
      ...energyField('energy'),
      ...(energyMode ? [{ name: 'min_energy', selector: kwh, helper: 'h_device_min_energy' }] : []),
    ];
    // A child can hang from any other top-level device (one level only).
    const withParent = (d: DeviceConfig): Schema[] => [...deviceSchema, {
      name: 'parent',
      selector: { entity: { include_entities: devices.filter((o) => o.entity && o.entity !== d.entity && !o.parent).map((o) => o.entity) } },
      helper: 'h_parent',
    }];
    const number = (min: number, max: number | undefined, unit: string) =>
      ({ number: { min, ...(max === undefined ? {} : { max }), mode: 'box', unit_of_measurement: unit } });
    const consumerSchema: Schema[] = [
      { name: 'columns', selector: number(1, 6, ''), helper: 'h_columns' },
      { name: 'max_visible', selector: number(0, 20, '') },
      { name: 'min_power', selector: number(0, undefined, 'W'), helper: 'h_min_power' },
      ...(energyMode ? [{ name: 'min_energy', selector: kwh, helper: 'h_min_energy' }] : []),
      { name: 'sort_margin', selector: number(0, 100, '%'), helper: 'h_sort' },
      { name: 'sort_hold', selector: number(0, 600, 's') },
      { name: 'show_name', selector: { boolean: {} }, helper: 'h_show_names' },
      { name: 'name_inside', selector: { boolean: {} }, helper: 'h_name_inside' },
      { name: 'show_percent', selector: { boolean: {} }, helper: 'h_percent' },
    ];
    const nameOptions = [{ name: 'show_name', selector: { boolean: {} } }, { name: 'name_inside', selector: { boolean: {} } }];
    const nameLabels = { show_name: 'show_name', name_inside: 'name_inside_one' } as const;

    const layoutSchema: Schema[] = [{ name: 'layout', selector: { select: { mode: 'dropdown', options: [
      { value: 'horizontal', label: t('horizontal') }, { value: 'vertical', label: t('vertical') }] } }, helper: 'h_layout' },
      { name: 'bold', selector: { boolean: {} } },
      { name: 'mode', selector: { select: { mode: 'box', options: [{ value: 'power', label: t('mode_power') }, { value: 'energy', label: t('mode_energy') }] } } },
      { name: 'link_dashboard', selector: { boolean: {} } }];
    const gridEnergy = compact({ consumption: cfg.grid?.energy?.consumption, production: cfg.grid?.energy?.production });

    return html`
      ${this.form('layout', { layout: cfg.layout ?? 'horizontal', bold: !!cfg.bold, mode: cfg.mode ?? 'power', link_dashboard: !!cfg.link_dashboard },
        layoutSchema, (v) => {
          let next = this.config ?? cfg;
          next = withSection(next, 'layout', v.layout === 'vertical' ? 'vertical' : undefined);
          next = withSection(next, 'bold', v.bold ? true : undefined);
          next = withSection(next, 'mode', v.mode === 'energy' ? 'energy' : undefined);
          this.emit(withSection(next, 'link_dashboard', v.link_dashboard ? true : undefined));
        }, { mode: 'card_mode' })}
      ${this.panel('grid', 'mdi:transmission-tower', html`
        ${this.form('grid', grid, gridSchema, (v) => setGrid(gridFromForm(v as GridForm)), { entity: 'grid_entity' })}
        ${energyMode ? this.form('grid-energy', gridEnergy, [...energyField('consumption'), ...energyField('production')],
          (v) => setGrid({ ...(this.config ?? cfg).grid, energy: v.consumption || v.production
            ? { consumption: v.consumption ?? '', production: v.production ?? '' } : undefined }),
          { consumption: 'energy_import', production: 'energy_export' }) : nothing}
        ${this.form('grid-name', { show_name: cfg.grid?.show_name !== false, name_inside: cfg.grid?.name_inside !== false }, nameOptions,
          (v) => setGrid({ ...(this.config ?? cfg).grid, show_name: v.show_name as boolean, name_inside: v.name_inside as boolean }), nameLabels)}
        ${this.form('low_carbon', {
          ...compact({ entity: cfg.low_carbon?.entity }),
          show_name: cfg.low_carbon?.show_name !== false, name_inside: cfg.low_carbon?.name_inside !== false,
        }, [{ name: 'entity', selector: sensor }, ...nameOptions],
          (v) => this.emit(withSection(this.config ?? cfg, 'low_carbon', v.entity
            ? { entity: v.entity as string, ...offOnly({ show_name: v.show_name as boolean | undefined, name_inside: v.name_inside as boolean | undefined }) }
            : undefined)), { entity: 'fossil', ...nameLabels })}`)}

      ${this.panel('solar', 'mdi:solar-power', html`
        ${this.form('solar', {
          ...compact({ entity: solar.entity, energy: solar.energy, show_idle_sources: solar.show_idle_sources }),
          show_name: solar.show_name !== false, name_inside: solar.name_inside !== false,
        }, [{ name: 'entity', selector: sensor, helper: 'h_solar' }, ...energyField('energy', 'h_solar'),
          { name: 'show_idle_sources', selector: { boolean: {} }, helper: 'h_idle' }, ...nameOptions],
          (v) => setSolar({ entity: v.entity, energy: v.energy, show_idle_sources: v.show_idle_sources, show_name: v.show_name, name_inside: v.name_inside }),
          { entity: 'solar_total', energy: 'solar_energy', show_idle_sources: 'show_idle', ...nameLabels })}
        ${this.list<SolarSourceConfig>('sources', sources, (s) => this.name(s.entity, s.name),
          (s, i) => this.form(`source-${i}`, compact({ entity: s.entity, name: s.name, icon: s.icon, energy: s.energy }), [...deviceSchema.slice(0, 3), ...energyField('energy')],
            (v) => setSolar({ sources: replaceItem(sources, i, { entity: v.entity ?? '', ...compact({ name: v.name, icon: v.icon, energy: v.energy }) }) })),
          (list) => setSolar({ sources: list }), () => ({ entity: '' }))}`)}

      ${this.panel('battery', 'mdi:battery-high', html`
        ${this.form('battery', {
          show_name: cfg.battery?.show_name !== false, name_inside: cfg.battery?.name_inside !== false, grid_link: cfg.battery?.grid_link !== false,
        }, [...nameOptions, { name: 'grid_link', selector: { boolean: {} }, helper: 'h_grid_link' }],
          (v) => setBattery({ show_name: v.show_name, name_inside: v.name_inside, grid_link: v.grid_link }), nameLabels)}
        ${this.subPanel('banks', `${t('banks')} (${banks.length})`, this.list<BankConfig>('banks', banks,
          (b) => b.name || (typeof b.power === 'string' ? this.name(b.power, undefined) : ''),
          bankBody, setBanks, () => ({ power: '', soc: '' }), false))}
        ${banks.length ? this.subPanel('actions', t('actions'), this.form('battery-actions', batteryActions.data, batteryActions.schema,
          (v) => setBattery({ tap_action: undefined, hold_action: undefined, double_tap_action: undefined, ...actionsFromForm(v) }),
          batteryActions.labels)) : nothing}`)}

      ${this.panel('home', 'mdi:home', this.form('home', { ...compact({ entity: cfg.home?.entity, energy: cfg.home?.energy }), show_consumers: cfg.home?.show_consumers !== false },
        [{ name: 'entity', selector: sensor, helper: 'h_home' }, ...energyField('energy', 'h_home'),
          { name: 'show_consumers', selector: { boolean: {} }, helper: 'h_show_consumers' }],
        (v) => {
          const home = {
            ...compact({ entity: v.entity as string | undefined, energy: v.energy as string | undefined }),
            ...offOnly({ show_consumers: v.show_consumers as boolean | undefined }),
          };
          this.emit(withSection(cfg, 'home', Object.keys(home).length ? home : undefined));
        }, { entity: 'home_entity', energy: 'home_energy' }))}

      ${this.panel('consumers', 'mdi:power-plug', html`
        ${this.form('consumers', { ...settings, show_name: consumers.show_name !== false, name_inside: consumers.name_inside !== false, show_percent: consumers.show_percent !== false },
          consumerSchema, (v) => setConsumers(v, devices), { show_name: 'show_names' })}
        ${this.list<DeviceConfig>('devices', devices, (d) => this.name(d.entity, d.name),
          (d, i) => this.form(`device-${i}`, deviceToForm(d), withParent(d),
            (v) => setConsumers(settings, replaceItem(devices, i, deviceFromForm(v as DeviceForm)))),
          (list) => setConsumers(settings, list), () => ({ entity: '', color: PALETTE[devices.length % PALETTE.length] }))}`)}
    `;
  }

  static styles = css`
    ha-expansion-panel {
      display: block;
      margin-bottom: 8px;
    }
    .content ha-expansion-panel {
      margin-bottom: 0;
    }
    .content {
      padding: 8px 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .list-title {
      font-weight: 500;
      margin-top: 4px;
    }
    .item {
      border: 1px solid var(--divider-color, #444);
      border-radius: 8px;
      padding: 4px 8px 8px;
    }
    .item ha-expansion-panel {
      margin-top: 8px;
    }
    .item-header {
      display: flex;
      align-items: center;
      gap: 0;
    }
    .item-header span {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .add {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      border: 1px solid var(--primary-color, #03a9f4);
      border-radius: 18px;
      background: none;
      color: var(--primary-color, #03a9f4);
      font: inherit;
      cursor: pointer;
    }
  `;
}

/** ha-form is lazy-loaded by HA; opening a built-in card editor makes sure it is defined. */
async function loadHaForm(): Promise<void> {
  if (customElements.get('ha-form')) return;
  const load = (window as unknown as { loadCardHelpers?: () => Promise<any> }).loadCardHelpers;
  if (!load) return;
  try {
    const helpers = await load();
    const card = await helpers.createCardElement({ type: 'tile', entity: 'sun.sun' });
    await card.constructor.getConfigElement?.();
  } catch {
    // The editor still works once HA loads ha-form itself.
  }
}

if (!customElements.get('power-flow-multi-card-editor')) {
  customElements.define('power-flow-multi-card-editor', PowerFlowMultiCardEditor);
}
