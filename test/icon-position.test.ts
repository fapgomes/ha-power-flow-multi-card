import { afterEach, describe, expect, it } from 'vitest';
import '../src/power-flow-multi-card';
import type { CardConfig, HassLike } from '../src/types';

// Like HA's ha-icon: an open shadow root holding ha-svg-icon, whose :host is position: relative.
class StubSvgIcon extends HTMLElement {
  constructor() {
    super();
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':host { display: inline-flex; position: relative; }');
    this.attachShadow({ mode: 'open' }).adoptedStyleSheets = [sheet];
  }
}
class StubIcon extends HTMLElement {
  icon = '';
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).appendChild(document.createElement('ha-svg-icon'));
  }
}
const defineIcons = () => {
  customElements.define('ha-svg-icon', StubSvgIcon);
  customElements.define('ha-icon', StubIcon);
};

type Card = HTMLElement & { setConfig(c: CardConfig): void; hass: HassLike; updateComplete: Promise<boolean> };

afterEach(() => { document.body.innerHTML = ''; });

describe('icons inside the SVG', () => {
  // WebKit draws a positioned element inside <foreignObject> without the SVG's viewBox scale
  // (WebKit bug 23113), so the icons land outside their circles in Safari.
  const mount = async (): Promise<Card> => {
    const el = document.createElement('power-flow-multi-card') as Card;
    el.setConfig({ type: 'custom:power-flow-multi-card', grid: { entity: 'sensor.grid' }, consumers: { devices: [{ entity: 'sensor.pc', icon: 'mdi:desktop-classic' }] } });
    el.hass = { states: { 'sensor.grid': { state: '140', attributes: { unit_of_measurement: 'W' } }, 'sensor.pc': { state: '80', attributes: { unit_of_measurement: 'W' } } } };
    document.body.appendChild(el);
    await el.updateComplete;
    return el;
  };
  const positions = (el: Card) => Array.from(el.shadowRoot!.querySelectorAll('ha-icon'))
    .map((icon) => getComputedStyle(icon.shadowRoot!.querySelector('ha-svg-icon')!).position);

  // Runs first: ha-icon is not defined yet, as when HA loads it after the card.
  it('fixes the icons once ha-icon is defined after the card rendered', async () => {
    const el = await mount();
    defineIcons();
    await customElements.whenDefined('ha-icon');
    await el.updateComplete;
    const got = positions(el);
    expect(got.length).toBeGreaterThanOrEqual(3);
    expect(got.every((p) => p === 'static')).toBe(true);
  });

  it('take ha-svg-icon out of positioned layout, so WebKit scales them with the SVG', async () => {
    const got = positions(await mount());
    expect(got.length).toBeGreaterThanOrEqual(3);
    expect(got.every((p) => p === 'static')).toBe(true);
  });
});
