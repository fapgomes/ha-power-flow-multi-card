import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/power-flow-multi-card';
import type { CardConfig, HassLike } from '../src/types';

type Card = HTMLElement & { setConfig(c: CardConfig): void; hass: HassLike; updateComplete: Promise<boolean> };

function hass(states: Record<string, string>): HassLike {
  const out: HassLike['states'] = {};
  for (const [id, v] of Object.entries(states)) {
    out[id] = { state: v, attributes: { unit_of_measurement: id.includes('soc') || id.includes('fossil') ? '%' : 'W', friendly_name: id } };
  }
  return { states: out };
}

const full: CardConfig = {
  type: 'custom:power-flow-multi-card',
  grid: { entity: 'sensor.grid' },
  low_carbon: { entity: 'sensor.fossil' },
  solar: { sources: [{ entity: 'sensor.s1', name: 'Telhado S' }, { entity: 'sensor.s2' }, { entity: 'sensor.s3' }] },
  battery: { banks: [{ power: 'sensor.b1', soc: 'sensor.soc1' }, { power: 'sensor.b2', soc: 'sensor.soc2' }] },
  consumers: {
    columns: 2, max_visible: 6, min_power: 5,
    devices: ['ac', 'forno', 'mlr', 'frig', 'tv', 'pc', 'router'].map((n, i) => ({ entity: `sensor.${n}`, name: n, color: i === 0 ? '#e53935' : undefined })),
  },
};

const fullStates = {
  'sensor.grid': '320', 'sensor.fossil': '40', 'sensor.s1': '1200', 'sensor.s2': '800', 'sensor.s3': '500',
  'sensor.b1': '-320', 'sensor.b2': '-290', 'sensor.soc1': '62', 'sensor.soc2': '58',
  'sensor.ac': '900', 'sensor.forno': '600', 'sensor.mlr': '300', 'sensor.frig': '150', 'sensor.tv': '90', 'sensor.pc': '80', 'sensor.router': '25',
};

async function mount(config: CardConfig, states: Record<string, string>): Promise<Card> {
  const el = document.createElement('power-flow-multi-card') as Card;
  el.setConfig(config);
  el.hass = hass(states);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}
const q = (el: Card, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel));

afterEach(() => { document.body.innerHTML = ''; });

describe('power-flow-multi-card', () => {
  it('renders sources, banks and top consumers in grid mode at normal size', async () => {
    const el = await mount(full, fullStates);
    expect(q(el, '[data-node="solar-source"]')).toHaveLength(3);
    expect(q(el, '[data-node="solar-source"] text.value').every((t) => /^\d+(\.\d)? k?W$/.test(t.textContent!.trim()))).toBe(true);
    expect(q(el, '[data-node="bank"]')).toHaveLength(2);
    const consumers = q(el, '[data-node="consumer"]');
    expect(consumers).toHaveLength(6);
    for (const c of consumers) expect(c.querySelector('circle')!.getAttribute('r')).toBe('32');
  });

  it('uses normal size with 4 or fewer consumers on', async () => {
    const el = await mount(full, { ...fullStates, 'sensor.frig': '0', 'sensor.tv': '0', 'sensor.pc': '0', 'sensor.router': '0' });
    const consumers = q(el, '[data-node="consumer"]');
    expect(consumers).toHaveLength(3);
    for (const c of consumers) expect(c.querySelector('circle')!.getAttribute('r')).toBe('32');
  });

  it('hides a consumer below its own min_power even when above the global one', async () => {
    const cfg = structuredClone(full);
    cfg.consumers!.devices[0] = { ...cfg.consumers!.devices[0], min_power: 1000 };
    const el = await mount(cfg, fullStates);
    const titles = q(el, '[data-node="consumer"] title').map((t) => t.textContent);
    expect(titles.some((t) => t!.startsWith('ac:'))).toBe(false);
    expect(titles).toHaveLength(6);
  });

  it('drops the grid ↔ battery line when battery.grid_link is false', async () => {
    const night = { ...fullStates, 'sensor.grid': '1000', 'sensor.s1': '0', 'sensor.s2': '0', 'sensor.s3': '0' };
    let el = await mount(full, night);
    expect(q(el, 'path[data-flow="grid-battery"]')).toHaveLength(1);
    expect(q(el, '[data-dot="grid-battery"]')).toHaveLength(1);
    document.body.innerHTML = '';
    el = await mount({ ...full, battery: { ...full.battery!, grid_link: false } }, night);
    expect(q(el, 'path[data-flow="grid-battery"]')).toHaveLength(0);
    expect(q(el, '[data-dot="grid-battery"]')).toHaveLength(0);
    expect(q(el, '[data-dot="grid-home"]')).toHaveLength(1);
  });

  it('hides the solar sources when solar is idle, unless show_idle_sources is set', async () => {
    const night = { ...fullStates, 'sensor.s1': '0', 'sensor.s2': 'unavailable', 'sensor.s3': '1' };
    let el = await mount(full, night);
    expect(q(el, '[data-node="solar-source"]')).toHaveLength(0);
    expect(q(el, '[data-flow="solar-source"]')).toHaveLength(0);
    expect(q(el, '[data-node="solar"]')).toHaveLength(1);
    document.body.innerHTML = '';
    el = await mount({ ...full, solar: { ...full.solar!, show_idle_sources: true } }, night);
    expect(q(el, '[data-node="solar-source"] text.value').map((t) => t.textContent!.trim())).toEqual(['0 W', '0 W', '1 W']);
  });

  it('draws the vertical layout: grid above home, solar left of battery, consumers in rows below home', async () => {
    const el = await mount({ ...full, layout: 'vertical' }, fullStates);
    const centre = (kind: string) => {
      const c = q(el, `[data-node="${kind}"] circle`)[0];
      return { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')), r: Number(c.getAttribute('r')) };
    };
    const [grid, home, solar, battery] = ['grid', 'home', 'solar', 'battery'].map(centre);
    expect(grid.x).toBe(home.x);
    expect(grid.y).toBeLessThan(home.y);
    expect(solar.y).toBe(battery.y);
    expect(solar.x).toBeLessThan(battery.x);
    const consumers = q(el, '[data-node="consumer"] circle').map((c) => Number(c.getAttribute('cy')));
    expect(consumers).toHaveLength(6);
    expect(consumers.every((y) => y > home.y)).toBe(true);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).toMatch(/^0 \d+ 376 /);
    expect(q(el, '[data-node="grid"] text.value').map((t) => t.textContent!.trim())).toContain('Grid');
  });

  it('puts names inside the circles by default', async () => {
    const el = await mount(full, fullStates);
    const values = (sel: string) => q(el, `${sel} text.value`).map((t) => t.textContent!.trim());
    expect(q(el, '[data-node="consumer"] text.label')).toHaveLength(0);
    expect(values('[data-node="consumer"]')).toContain('ac');
    expect(values('[data-node="solar"]')).toContain('Solar');
    expect(values('[data-node="battery"]')).toContain('Battery');
    expect(q(el, 'text.label').map((t) => t.textContent)).not.toContain('Solar');
    expect(q(el, 'text.label').map((t) => t.textContent)).not.toContain('Battery');
  });

  it('hides the Solar and Battery names when show_name is false', async () => {
    const el = await mount({ ...full, solar: { ...full.solar!, show_name: false }, battery: { ...full.battery!, show_name: false } }, fullStates);
    const all = q(el, 'text').map((t) => t.textContent!.trim());
    expect(all).not.toContain('Solar');
    expect(all).not.toContain('Battery');
  });

  it('draws bigger grid, low-carbon and home circles with bigger text', async () => {
    const el = await mount(full, fullStates);
    const r = (kind: string) => Number(q(el, `[data-node="${kind}"] circle`)[0].getAttribute('r'));
    expect(r('grid')).toBe(38);
    expect(r('low-carbon')).toBe(34);
    expect(r('home')).toBe(40);
    expect(q(el, '[data-node="grid"] text.value').map((t) => t.getAttribute('font-size'))).toEqual(['11', '11', '9']);
    expect(q(el, '[data-node="home"] text.value')[0].getAttribute('font-size')).toBe('13');
  });

  it('draws bigger Solar and Battery circles with readable names', async () => {
    const el = await mount(full, fullStates);
    for (const kind of ['solar', 'battery']) {
      const n = q(el, `[data-node="${kind}"]`)[0];
      expect(Number(n.querySelector('circle')!.getAttribute('r'))).toBe(38);
      const name = Array.from(n.querySelectorAll('text.value')).find((t) => /Solar|Battery/.test(t.textContent!))!;
      expect(Number(name.getAttribute('font-size'))).toBeGreaterThanOrEqual(9);
    }
  });

  it('hides consumer names when show_name is false and shows one while hovering its circle', async () => {
    const el = await mount({ ...full, consumers: { ...full.consumers!, show_name: false } }, fullStates);
    const consumer = q(el, '[data-node="consumer"]')[0];
    expect(Array.from(consumer.querySelectorAll('text')).map((t) => t.textContent!.trim())).toEqual(['900 W']);
    expect(q(el, '[data-hover-name]')).toHaveLength(0);
    consumer.dispatchEvent(new Event('pointerenter'));
    await el.updateComplete;
    expect(q(el, '[data-hover-name] text').map((t) => t.textContent)).toEqual(['ac']);
    consumer.dispatchEvent(new Event('pointerleave'));
    await el.updateComplete;
    expect(q(el, '[data-hover-name]')).toHaveLength(0);
  });

  it('writes Grid inside its circle by default, outside or not at all by option', async () => {
    const gridTexts = async (grid: CardConfig['grid']) => {
      document.body.innerHTML = '';
      const el = await mount({ ...full, grid }, fullStates);
      return {
        inside: q(el, '[data-node="grid"] text.value').map((t) => t.textContent!.trim()).includes('Grid'),
        outside: q(el, 'text.label').map((t) => t.textContent).includes('Grid'),
      };
    };
    expect(await gridTexts({ entity: 'sensor.grid' })).toEqual({ inside: true, outside: false });
    expect(await gridTexts({ entity: 'sensor.grid', name_inside: false })).toEqual({ inside: false, outside: true });
    expect(await gridTexts({ entity: 'sensor.grid', show_name: false })).toEqual({ inside: false, outside: false });
  });

  it('writes Low-carbon inside its circle by default, outside or not at all by option', async () => {
    const texts = async (low_carbon: CardConfig['low_carbon']) => {
      document.body.innerHTML = '';
      const el = await mount({ ...full, low_carbon }, fullStates);
      return {
        inside: q(el, '[data-node="low-carbon"] text.value').map((t) => t.textContent!.trim()).includes('Low-carbon'),
        outside: q(el, 'text.label').map((t) => t.textContent).includes('Low-carbon'),
      };
    };
    expect(await texts({ entity: 'sensor.fossil' })).toEqual({ inside: true, outside: false });
    expect(await texts({ entity: 'sensor.fossil', name_inside: false })).toEqual({ inside: false, outside: true });
    expect(await texts({ entity: 'sensor.fossil', show_name: false })).toEqual({ inside: false, outside: false });
  });

  it('trims the empty space above the drawing when no name sits above it', async () => {
    const top = async (config: CardConfig) => {
      document.body.innerHTML = '';
      const el = await mount(config, fullStates);
      const [x, y, w, h] = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number);
      return { x, y, w, bottom: y + h };
    };
    const vertical = { ...full, layout: 'vertical' as const };
    const inside = await top(vertical);
    const outside = await top({ ...vertical, low_carbon: { entity: 'sensor.fossil', name_inside: false } });
    expect(inside.x).toBe(0);
    expect(inside.y).toBeGreaterThan(outside.y);
    expect(inside.y).toBeGreaterThanOrEqual(15);
    // Only the top is trimmed.
    expect(inside.bottom).toBe(outside.bottom);
    // Grid and low-carbon still fit.
    for (const kind of ['grid', 'low-carbon']) {
      document.body.innerHTML = '';
      const el = await mount(vertical, fullStates);
      const c = el.shadowRoot!.querySelector(`[data-node="${kind}"] circle`)!;
      expect(Number(c.getAttribute('cy')) - Number(c.getAttribute('r'))).toBeGreaterThan(inside.y);
    }
  });

  it('puts names outside when name_inside is false', async () => {
    const cfg = { ...full, solar: { ...full.solar!, name_inside: false }, battery: { ...full.battery!, name_inside: false },
      consumers: { ...full.consumers!, name_inside: false } };
    const el = await mount(cfg, fullStates);
    expect(q(el, '[data-node="consumer"] text.label').map((t) => t.textContent)).toContain('ac');
    expect(q(el, '[data-node="solar"] text.value').map((t) => t.textContent!.trim())).not.toContain('Solar');
    expect(q(el, 'text.label').map((t) => t.textContent)).toEqual(expect.arrayContaining(['Solar', 'Battery']));
  });

  it('shows each child share as a ring arc on the parent and a percentage on the pill', async () => {
    const cfg = structuredClone(full);
    cfg.consumers!.devices[5] = { ...cfg.consumers!.devices[5], parent: 'sensor.ac' };
    let el = await mount(cfg, fullStates);
    expect(q(el, '[data-ring="child"]')).toHaveLength(1);
    expect(q(el, '[data-node="child"] text.value').map((t) => t.textContent!.trim())).toEqual(['80 W', '9%']);
    document.body.innerHTML = '';
    cfg.consumers!.show_percent = false;
    el = await mount(cfg, fullStates);
    expect(q(el, '[data-ring="child"]')).toHaveLength(1);
    expect(q(el, '[data-node="child"] text.value').map((t) => t.textContent!.trim())).toEqual(['80 W']);
  });

  it('shows a child consumer as a pill on its parent, outside the ranking', async () => {
    const cfg = structuredClone(full);
    cfg.consumers!.devices[5] = { ...cfg.consumers!.devices[5], parent: 'sensor.ac' };
    const el = await mount(cfg, fullStates);
    const titles = q(el, '[data-node="consumer"] title').map((t) => t.textContent!.split(':')[0]);
    expect(titles).toEqual(['ac', 'forno', 'mlr', 'frig', 'tv', 'router']);
    const child = q(el, '[data-node="child"]');
    expect(child).toHaveLength(1);
    expect(child[0].querySelector('title')!.textContent).toBe('pc: 80 W');
    expect(child[0].querySelector('circle')!.getAttribute('r')).toBe('16');
    expect(child[0].querySelector('text.value')!.textContent!.trim()).toBe('80 W');
    expect(q(el, '[data-flow="child"]')).toHaveLength(1);
    expect(q(el, '[data-dot="child-0-0"]')).toHaveLength(1);
  });

  it('hides a child that is off or whose parent is not visible', async () => {
    const cfg = structuredClone(full);
    cfg.consumers!.devices[5] = { ...cfg.consumers!.devices[5], parent: 'sensor.ac' };
    expect(q(await mount(cfg, { ...fullStates, 'sensor.pc': '0' }), '[data-node="child"]')).toHaveLength(0);
    document.body.innerHTML = '';
    cfg.consumers!.devices[0] = { ...cfg.consumers!.devices[0], min_power: 1000 };
    expect(q(await mount(cfg, fullStates), '[data-node="child"]')).toHaveLength(0);
  });

  it('centres the icon and a single value vertically in the circle', async () => {
    const el = await mount(full, fullStates);
    const home = q(el, '[data-node="home"]')[0];
    const cy = 210;
    const iconTop = Number(home.querySelector('foreignObject')!.getAttribute('y'));
    const baseline = Number(home.querySelector('text.value')!.getAttribute('y'));
    expect(Math.abs((cy - iconTop) - (baseline - cy))).toBeLessThanOrEqual(1);
  });

  it('keeps the Solar and Battery names close to their circles when they go outside', async () => {
    const el = await mount({ ...full, solar: { ...full.solar!, name_inside: false }, battery: { ...full.battery!, name_inside: false } }, fullStates);
    for (const [name, c] of [['Solar', { x: 170, y: 95 }], ['Battery', { x: 170, y: 325 }]] as const) {
      const t = q(el, 'text.label').find((x) => x.textContent === name)!;
      const d = Math.hypot(Number(t.getAttribute('x')) - c.x, Number(t.getAttribute('y')) - c.y);
      expect(d).toBeLessThanOrEqual(38 + 14);
    }
  });

  it('points the grid arrows the way the energy goes in each layout', async () => {
    const gridTexts = async (layout?: 'vertical') => {
      document.body.innerHTML = '';
      const el = await mount({ ...full, layout }, fullStates);
      return q(el, '[data-node="grid"] text.value').map((t) => t.textContent!.trim()).slice(0, 2);
    };
    expect(await gridTexts()).toEqual(['← 0 W', '→ 320 W']);
    expect(await gridTexts('vertical')).toEqual(['↑ 0 W', '↓ 320 W']);
  });

  it('sizes each child arc by its share of the whole parent', async () => {
    const cfg = structuredClone(full);
    cfg.consumers!.devices[4] = { ...cfg.consumers!.devices[4], parent: 'sensor.ac' };
    cfg.consumers!.devices[5] = { ...cfg.consumers!.devices[5], parent: 'sensor.ac' };
    const el = await mount(cfg, { ...fullStates, 'sensor.ac': '1000', 'sensor.tv': '200', 'sensor.pc': '500' });
    const arcs = Array.from(q(el, '[data-ring="child"]')[0].querySelectorAll('circle')).slice(1);
    const share = (c: Element) => {
      const [, , len, circ] = c.getAttribute('stroke-dasharray')!.split(' ').map(Number);
      return Math.round((len / circ) * 100);
    };
    expect(arcs.map(share)).toEqual([20, 50]);
  });

  it('shows the visible consumers as an inner ring on home, unless home.show_consumers is false', async () => {
    let el = await mount(full, fullStates);
    const ring = q(el, '[data-ring="home"]');
    expect(ring).toHaveLength(1);
    // Background circle plus one arc per visible consumer.
    expect(ring[0].querySelectorAll('circle')).toHaveLength(1 + 6);
    expect(Array.from(ring[0].querySelectorAll('circle')).slice(1).map((c) => c.getAttribute('stroke'))[0]).toBe('#e53935');
    document.body.innerHTML = '';
    el = await mount({ ...full, home: { show_consumers: false } }, fullStates);
    expect(q(el, '[data-ring="home"]')).toHaveLength(0);
  });

  it('makes every text bold when bold is set', async () => {
    let el = await mount(full, fullStates);
    expect(el.shadowRoot!.querySelector('svg')!.classList.contains('bold')).toBe(false);
    document.body.innerHTML = '';
    el = await mount({ ...full, bold: true }, fullStates);
    expect(el.shadowRoot!.querySelector('svg')!.classList.contains('bold')).toBe(true);
    const css = (el.constructor as unknown as { styles: { cssText: string } }).styles.cssText;
    expect(css).toMatch(/\.bold text\s*{\s*font-weight:\s*bold/);
  });

  it('marks discharge with an up arrow and charge with a down arrow', async () => {
    const texts = async (b1: string, b2: string) => {
      document.body.innerHTML = '';
      const el = await mount(full, { ...fullStates, 'sensor.b1': b1, 'sensor.b2': b2 });
      return q(el, '[data-node="battery"] text.value').map((t) => t.textContent!.trim());
    };
    expect(await texts('-320', '-290')).toEqual(expect.arrayContaining(['↑ 0 W', '↓ 610 W']));
    expect(await texts('500', '317')).toEqual(expect.arrayContaining(['↑ 817 W', '↓ 0 W']));
  });

  it('shows the battery SoC above an icon that follows the charge, with the flows below', async () => {
    const el = await mount(full, fullStates);
    const b = q(el, '[data-node="battery"]')[0];
    const icon = b.querySelector('ha-icon') as HTMLElement & { icon: string };
    expect(icon.icon).toBe('mdi:battery-60');
    const fo = b.querySelector('foreignObject')!;
    const texts = Array.from(b.querySelectorAll('text.value'));
    expect(texts.map((t) => t.getAttribute('font-size'))).toEqual(['11', '11', '11', '9']);
    expect(texts[3].textContent!.trim()).toBe('Battery');
    expect(Number(texts[3].getAttribute('y'))).toBeLessThan(325 + 38 - 4);
    const iconTop = Number(fo.getAttribute('y'));
    const iconBottom = iconTop + Number(fo.getAttribute('height'));
    expect(Number(texts[0].getAttribute('y'))).toBeLessThan(iconTop);
    expect(Number(texts[1].getAttribute('y')) - 7).toBeGreaterThan(iconBottom);
  });

  it('omits optional sections cleanly', async () => {
    const el = await mount({ type: 'custom:power-flow-multi-card', grid: { entity: 'sensor.grid' } }, { 'sensor.grid': '100' });
    expect(q(el, '[data-node="battery"]')).toHaveLength(0);
    expect(q(el, '[data-node="solar"]')).toHaveLength(0);
    expect(q(el, '[data-node="low-carbon"]')).toHaveLength(0);
    expect(q(el, '[data-node="home"]')).toHaveLength(1);
    expect(el.shadowRoot!.innerHTML).not.toContain('NaN');
  });

  it('shows a dash for unavailable entities', async () => {
    const el = await mount(full, { ...fullStates, 'sensor.grid': 'unavailable' });
    expect(q(el, '[data-node="grid"]')[0].textContent).toContain('—');
    expect(el.shadowRoot!.innerHTML).not.toContain('NaN');
  });

  it('applies consumer colour to circle and path', async () => {
    const el = await mount(full, fullStates);
    const ac = q(el, '[data-node="consumer"]')[0];
    expect(ac.querySelector('circle')!.getAttribute('stroke')).toBe('#e53935');
    expect(q(el, 'path[data-flow="consumer"]')[0].getAttribute('stroke')).toBe('#e53935');
  });

  it('opens more-info on tap', async () => {
    const el = await mount(full, fullStates);
    let detail: any;
    el.addEventListener('hass-more-info', (e) => { detail = (e as CustomEvent).detail; });
    (q(el, '[data-node="solar-source"]')[0] as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(detail).toEqual({ entityId: 'sensor.s1' });
  });

  describe('battery hold action', () => {
    const press = (n: Element, type: string, button = 0) => {
      const e = new Event(type, { bubbles: true, composed: true });
      Object.defineProperty(e, 'button', { value: button });
      n.dispatchEvent(e);
    };
    const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    const withHold = (hold_action: NonNullable<CardConfig['battery']>['hold_action']): CardConfig =>
      ({ ...full, battery: { ...full.battery!, hold_action } });
    const opened = (el: Card) => {
      const ids: string[] = [];
      el.addEventListener('hass-more-info', (e) => ids.push((e as CustomEvent).detail.entityId));
      return ids;
    };

    afterEach(() => { vi.useRealTimers(); });

    it('opens more-info of the configured entity after a long press, and swallows the click that follows', async () => {
      const el = await mount(withHold({ action: 'more-info', entity: 'sensor.soc_all' }), fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      const node = q(el, '[data-node="battery"]')[0];
      press(node, 'pointerdown');
      vi.advanceTimersByTime(499);
      expect(ids).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(ids).toEqual(['sensor.soc_all']);
      press(node, 'pointerup');
      click(node);
      expect(ids).toEqual(['sensor.soc_all']);
      // The next tap works as usual.
      press(node, 'pointerdown');
      press(node, 'pointerup');
      click(node);
      expect(ids).toEqual(['sensor.soc_all', 'sensor.b1']);
    });

    it('defaults more-info to the first bank state of charge', async () => {
      const el = await mount(withHold({ action: 'more-info' }), fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      press(q(el, '[data-node="battery"]')[0], 'pointerdown');
      vi.advanceTimersByTime(500);
      expect(ids).toEqual(['sensor.soc1']);
    });

    it('keeps the tap when the press is short, leaves the circle or uses another button', async () => {
      const el = await mount(withHold({ action: 'more-info', entity: 'sensor.soc_all' }), fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      const node = q(el, '[data-node="battery"]')[0];
      press(node, 'pointerdown');
      vi.advanceTimersByTime(200);
      press(node, 'pointerup');
      click(node);
      vi.advanceTimersByTime(1000);
      expect(ids).toEqual(['sensor.b1']);
      press(node, 'pointerdown');
      press(node, 'pointerleave');
      vi.advanceTimersByTime(1000);
      press(node, 'pointerdown', 2);
      vi.advanceTimersByTime(1000);
      expect(ids).toEqual(['sensor.b1']);
    });

    it('navigates on hold', async () => {
      const el = await mount(withHold({ action: 'navigate', navigation_path: '/lovelace-energia/solar' }), fullStates);
      const ids = opened(el);
      let changed = 0;
      const onChange = () => { changed++; };
      window.addEventListener('location-changed', onChange);
      vi.useFakeTimers();
      press(q(el, '[data-node="battery"]')[0], 'pointerdown');
      vi.advanceTimersByTime(500);
      window.removeEventListener('location-changed', onChange);
      expect(window.location.pathname).toBe('/lovelace-energia/solar');
      expect(changed).toBe(1);
      expect(ids).toEqual([]);
    });

    it('runs the tap action instead of the default more-info', async () => {
      const el = await mount({ ...full, battery: { ...full.battery!, tap_action: { action: 'more-info', entity: 'sensor.soc_all' } } }, fullStates);
      const ids = opened(el);
      click(q(el, '[data-node="battery"]')[0]);
      expect(ids).toEqual(['sensor.soc_all']);
      const off = await mount({ ...full, battery: { ...full.battery!, tap_action: { action: 'none' } } }, fullStates);
      const none = opened(off);
      click(q(off, '[data-node="battery"]')[0]);
      expect(none).toEqual([]);
    });

    it('tells a double tap from a tap', async () => {
      const el = await mount({ ...full, battery: { ...full.battery!, double_tap_action: { action: 'more-info' } } }, fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      const node = q(el, '[data-node="battery"]')[0];
      click(node);
      expect(ids).toEqual([]);
      vi.advanceTimersByTime(250);
      expect(ids).toEqual(['sensor.b1']);
      click(node);
      vi.advanceTimersByTime(100);
      click(node);
      vi.advanceTimersByTime(1000);
      expect(ids).toEqual(['sensor.b1', 'sensor.soc1']);
    });

    it('runs the actions of each bank on its own pill', async () => {
      const banks = full.battery!.banks;
      const el = await mount({ ...full, battery: { banks: [
        { ...banks[0], hold_action: { action: 'more-info' }, double_tap_action: { action: 'more-info', entity: 'sensor.soc_all' } },
        { ...banks[1], tap_action: { action: 'more-info', entity: 'sensor.other' }, hold_action: { action: 'more-info' } },
      ] } }, fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      const [first, second] = q(el, '[data-node="bank"]');
      // A hold opens that bank's state of charge by default.
      press(second, 'pointerdown');
      vi.advanceTimersByTime(500);
      press(second, 'pointerup');
      click(second);
      expect(ids).toEqual(['sensor.soc2']);
      click(second);
      expect(ids).toEqual(['sensor.soc2', 'sensor.other']);
      // The first bank waits for a double tap; its tap keeps the default.
      click(first);
      vi.advanceTimersByTime(250);
      expect(ids).toEqual(['sensor.soc2', 'sensor.other', 'sensor.b1']);
      click(first);
      click(first);
      vi.advanceTimersByTime(1000);
      expect(ids).toEqual(['sensor.soc2', 'sensor.other', 'sensor.b1', 'sensor.soc_all']);
    });

    it('does not take taps on two different nodes for a double tap', async () => {
      const banks = full.battery!.banks.map((b) => ({ ...b, double_tap_action: { action: 'more-info' as const } }));
      const el = await mount({ ...full, battery: { banks } }, fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      const [first, second] = q(el, '[data-node="bank"]');
      click(first);
      vi.advanceTimersByTime(100);
      click(second);
      expect(ids).toEqual(['sensor.b1']);
      vi.advanceTimersByTime(250);
      expect(ids).toEqual(['sensor.b1', 'sensor.b2']);
    });

    it('does nothing on a long press without a hold action', async () => {
      const el = await mount(full, fullStates);
      const ids = opened(el);
      vi.useFakeTimers();
      const node = q(el, '[data-node="battery"]')[0];
      press(node, 'pointerdown');
      vi.advanceTimersByTime(1000);
      expect(ids).toEqual([]);
      press(node, 'pointerup');
      click(node);
      expect(ids).toEqual(['sensor.b1']);
    });
  });

  it('keeps the power pills\' font size, even on the small vertical pills', async () => {
    const four = { ...full, layout: 'vertical' as const, solar: { sources: [...full.solar!.sources, { entity: 'sensor.s4' }] } };
    const el = await mount(four, { ...fullStates, 'sensor.s4': '1200' });
    for (const n of q(el, '[data-node="solar-source"]')) {
      const r = Number(n.querySelector('circle')!.getAttribute('r'));
      expect(Number(n.querySelector('text.value')!.getAttribute('font-size'))).toBeCloseTo(Math.min(8, r * 0.62));
    }
  });

  it('only animates flows above zero', async () => {
    const el = await mount(full, fullStates);
    // grid import 320 → grid-to-home dot exists; nothing exported → no solar-to-grid dot
    expect(q(el, '[data-dot="grid-home"]')).toHaveLength(1);
    expect(q(el, '[data-dot="solar-grid"]')).toHaveLength(0);
  });

  it('rejects config without grid', () => {
    const el = document.createElement('power-flow-multi-card') as Card;
    expect(() => el.setConfig({ type: 'x' } as any)).toThrow('grid.entity is required');
  });
});

describe('review fixes (card)', () => {
  it('hides unavailable consumers and truncates long names', async () => {
    const cfg: CardConfig = { ...full, consumers: { ...full.consumers!, name_inside: false, devices: [
      { entity: 'sensor.ac', name: 'Ar Condicionado da Sala' }, { entity: 'sensor.forno', name: 'Forno' }, { entity: 'sensor.dead', name: 'Dead' }] } };
    const el = await mount(cfg, { ...fullStates, 'sensor.dead': 'unavailable' });
    const consumers = q(el, '[data-node="consumer"]');
    expect(consumers).toHaveLength(2);
    expect(consumers[0].querySelector('text.label')!.textContent).toBe('Ar Condicionado…');
    expect(consumers[0].querySelector('title')!.textContent).toContain('Ar Condicionado da Sala');
  });
});

describe('energy mode', () => {
  const energyFull: CardConfig = {
    ...full, mode: 'energy',
    grid: { entity: 'sensor.grid', energy: { consumption: 'e.gi', production: 'e.ge' } },
    solar: { sources: [{ entity: 'sensor.s1', energy: 'e.s1' }, { entity: 'sensor.s2', energy: 'e.s2' }] },
    battery: { banks: [
      { power: 'sensor.b1', soc: 'sensor.soc1', energy: { charge: 'e.b1c', discharge: 'e.b1d' } },
      { power: 'sensor.b2', soc: 'sensor.soc2', energy: { charge: 'e.b2c', discharge: 'e.b2d' } },
    ] },
    consumers: { columns: 2, max_visible: 6, min_energy: 0.1, devices: [
      { entity: 'sensor.ac', name: 'ac', energy: 'e.ac' },
      { entity: 'sensor.forno', name: 'forno', energy: 'e.forno', min_energy: 2 },
      { entity: 'sensor.tv', name: 'tv', energy: 'e.tv' },
    ] },
  };
  const kwh: Record<string, number> = {
    'e.gi': 3.2, 'e.ge': 1, 'e.s1': 12.44, 'e.s2': 1, 'e.b1c': 3, 'e.b1d': 4, 'e.b2c': 2, 'e.b2d': 0, 'e.ac': 0.354, 'e.forno': 1.5, 'e.tv': 3,
  };
  const flush = async (el: Card) => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await el.updateComplete;
  };
  const answer = (values: Record<string, number>) => vi.fn(async (m: any) => (m.statistic_id ? { change: values[m.statistic_id] } : {}));
  async function mountEnergy(config: CardConfig, callWS: (m: any) => Promise<unknown> = answer(kwh), states = fullStates): Promise<Card> {
    const el = document.createElement('power-flow-multi-card') as Card;
    el.setConfig(config);
    el.hass = { ...hass(states), callWS: callWS as HassLike['callWS'], config: { time_zone: 'UTC' } };
    document.body.appendChild(el);
    await el.updateComplete;
    await flush(el);
    return el;
  }
  const texts = (el: Card, sel: string) => q(el, `${sel} text.value`).map((t) => t.textContent!.trim());

  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('shows today\'s kWh from the statistics', async () => {
    const el = await mountEnergy(energyFull);
    expect(texts(el, '[data-node="grid"]').slice(0, 2)).toEqual(['← 1.00 kWh', '→ 3.20 kWh']);
    expect(texts(el, '[data-node="solar-source"]')).toEqual(['12.4 kWh', '1.00 kWh']);
    expect(texts(el, '[data-node="consumer"]')).toContain('0.35 kWh');
  });

  it('shows a dash before the statistics answer and for counters without statistics', async () => {
    const pending = await mountEnergy(energyFull, () => new Promise(() => {}));
    expect(texts(pending, '[data-node="grid"]').slice(0, 2)).toEqual(['← —', '→ —']);
    document.body.innerHTML = '';
    const none = await mountEnergy(energyFull, async () => ({}), { ...fullStates, 'sensor.grid': '500' });
    const all = q(none, 'text.value').map((t) => t.textContent!);
    expect(texts(none, '[data-node="grid"]').slice(0, 2)).toEqual(['← —', '→ —']);
    expect(all.some((t) => t.includes('500') || / k?W$/.test(t))).toBe(false);
  });

  it('ranks consumers by today\'s kWh and applies min_energy', async () => {
    const el = await mountEnergy(energyFull);
    const titles = q(el, '[data-node="consumer"] > title').map((t) => t.textContent!);
    expect(titles[0]).toMatch(/^tv:/);
    expect(titles.some((t) => t.startsWith('forno'))).toBe(false);
    expect(titles).toHaveLength(2);
  });

  it('shows the battery\'s daily discharge and charge separately', async () => {
    const el = await mountEnergy(energyFull);
    expect(texts(el, '[data-node="battery"]')).toEqual(expect.arrayContaining(['↑ 4.00 kWh', '↓ 5.00 kWh']));
  });

  it('shows a dash for home, solar and the source pills when their counters have no values', async () => {
    const el = await mountEnergy({ ...energyFull, solar: { ...energyFull.solar!, show_idle_sources: true } }, async () => ({}));
    expect(texts(el, '[data-node="home"]')).toEqual(['—']);
    expect(texts(el, '[data-node="solar"]')[0]).toBe('—');
    expect(texts(el, '[data-node="solar-source"]')).toEqual(['—', '—']);
  });

  it('fetches again when it is shown again', async () => {
    const callWS = answer(kwh);
    const el = await mountEnergy(energyFull, callWS);
    const round = callWS.mock.calls.length;
    el.remove();
    document.body.appendChild(el);
    await flush(el);
    expect(callWS.mock.calls.length).toBe(2 * round);
  });

  it('fits long kWh values inside the small pills', async () => {
    const el = await mountEnergy(energyFull, answer({ ...kwh, 'e.s1': 9.8, 'e.s2': 6.2 }));
    for (const n of q(el, '[data-node="solar-source"]')) {
      const r = Number(n.querySelector('circle')!.getAttribute('r'));
      const t = n.querySelector('text.value')!;
      expect(t.textContent!.trim().length * 0.55 * Number(t.getAttribute('font-size'))).toBeLessThanOrEqual(2 * r - 2);
    }
  });

  it('opens the energy counter on tap', async () => {
    const el = await mountEnergy(energyFull);
    let detail: any;
    el.addEventListener('hass-more-info', (e) => { detail = (e as CustomEvent).detail; });
    (q(el, '[data-node="solar-source"]')[0] as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(detail).toEqual({ entityId: 'e.s1' });
  });

  it('never calls callWS in power mode', async () => {
    const callWS = vi.fn(async () => ({}));
    await mountEnergy(full, callWS);
    expect(callWS).not.toHaveBeenCalled();
  });

  it('refreshes every five minutes and stops once removed', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const callWS = answer(kwh);
    const el = await mountEnergy(energyFull, callWS);
    const round = callWS.mock.calls.length;
    expect(round).toBeGreaterThan(0);
    vi.advanceTimersByTime(300_000);
    await flush(el);
    expect(callWS.mock.calls.length).toBe(2 * round);
    el.remove();
    vi.advanceTimersByTime(600_000);
    expect(callWS.mock.calls.length).toBe(2 * round);
  });

  it('fetches again when the config changes', async () => {
    const callWS = answer(kwh);
    const el = await mountEnergy(energyFull, callWS);
    const round = callWS.mock.calls.length;
    expect(round).toBeGreaterThan(0);
    el.setConfig({ ...energyFull, layout: 'vertical' });
    await el.updateComplete;
    await flush(el);
    expect(callWS.mock.calls.length).toBe(2 * round);
  });
});

describe('link_dashboard', () => {
  it('links to the Energy dashboard only when set, in both modes', async () => {
    expect(q(await mount(full, fullStates), '[data-link="energy"]')).toHaveLength(0);
    document.body.innerHTML = '';
    for (const config of [{ ...full, link_dashboard: true }, {
      ...full, mode: 'energy' as const, link_dashboard: true, grid: { entity: 'sensor.grid', energy: { consumption: 'e.gi', production: 'e.ge' } },
    }]) {
      const el = await mount(config, fullStates);
      const link = q(el, '[data-link="energy"]');
      expect(link).toHaveLength(1);
      expect(link[0].textContent!.trim()).toBe('Energy dashboard →');
      const push = vi.spyOn(history, 'pushState');
      let navigated = false;
      const onNav = () => { navigated = true; };
      window.addEventListener('location-changed', onNav);
      (link[0] as HTMLElement).click();
      window.removeEventListener('location-changed', onNav);
      expect(push).toHaveBeenCalledWith(null, '', '/energy');
      expect(navigated).toBe(true);
      push.mockRestore();
      document.body.innerHTML = '';
    }
  });
});
