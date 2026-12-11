# Power Flow Multi Card

Lovelace card for Home Assistant inspired by
[power-flow-card-plus](https://github.com/flixlix/power-flow-card-plus), with:

- **multiple solar sources**: a large circle with the total and a small pill per source;
- **multiple batteries / banks**: a large circle with the SoC and net power, and a pill per bank;
- **many consumers**: only the biggest ones are shown, in a grid with a configurable number of
  columns, each with its own colour, and with a stable order (they don't "dance" around);
- **child consumers**: a device that is part of another one (e.g. an EV charger on a floor
  circuit) is drawn as a small pill attached to its parent;
- **two layouts**: horizontal, as in the original, or vertical, which renders everything bigger in a
  narrow column;
- **names inside the circles**, inner rings with each consumer's share of home and each child's
  share of its parent, and optional bold text;
- **energy mode**: today's kWh in every circle, from the same statistics as the Energy dashboard,
  and an optional link to that dashboard.

| Horizontal | Vertical |
|---|---|
| ![Horizontal layout](images/horizontal.png) | ![Vertical layout](images/vertical.png) |

Flows between grid, solar, battery and home are computed from the totals. The card never
attributes flows to an individual panel or bank.

## Installation

**HACS:**

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=fapgomes&repository=ha-power-flow-multi-card&category=plugin)

Or by hand: HACS → ⋮ → Custom repositories → this repository's URL, category *Dashboard*. HACS
downloads `power-flow-multi-card.js` from the GitHub release assets, so every release has the
built file attached.

**Manual:**

1. `npm ci && npm run build`
2. Copy `dist/power-flow-multi-card.js` to `/config/www/`
3. Settings → Dashboards → ⋮ → Resources → add `/local/power-flow-multi-card.js` as a
   *JavaScript module*

## Configuration

The card has a visual editor (Grid, Solar, Battery, Home and Consumers sections, with lists to
add, reorder and remove sources, banks and devices). Everything the editor does can also be
written in YAML:

```yaml
type: custom:power-flow-multi-card
layout: vertical                     # or horizontal (default)
bold: true
grid:
  entity: sensor.grid_power          # + import, − export
  # or: entity: { consumption: sensor.grid_import, production: sensor.grid_export }
  invert: false
low_carbon:
  entity: sensor.grid_fossil_fuel_percentage
  show_name: false                   # hides "Low-carbon"
solar:
  entity: sensor.pv_total            # optional; defaults to the sum of the sources
  name_inside: false                 # writes "Solar" outside the circle
  sources:
    - entity: sensor.pv_roof_south
      name: Roof S
    - entity: sensor.pv_roof_east
      name: Roof E
    - entity: sensor.pv_garage
      name: Garage
battery:
  banks:
    - power: sensor.bat1_power       # + discharge, − charge (or {charge, discharge})
      soc: sensor.bat1_soc
      name: Bank 1
      capacity: 5                    # kWh or an entity, optional
    - power: sensor.bat2_power
      soc: sensor.bat2_soc
      name: Bank 2
home:
  entity: sensor.house_power         # optional
consumers:
  columns: 2
  max_visible: 6
  min_power: 5
  sort_margin: 10
  sort_hold: 30
  show_percent: true
  devices:
    - entity: sensor.ground_floor_power
      name: Ground floor
      color: "#e53935"
      icon: mdi:home-floor-0
    - entity: sensor.oven_power
      name: Oven
      color: "#fb8c00"
      min_power: 50                  # optional; overrides consumers.min_power
    - entity: sensor.ev_charger_power
      name: EV Charger
      parent: sensor.ground_floor_power  # optional; shown as a pill on the parent
```

### Options

| Option | Default | Description |
|---|---|---|
| `mode` | `power` | `power`: instantaneous power (W); `energy`: today's energy (kWh) from the `energy` counters (see [Energy mode](#energy-mode)) |
| `link_dashboard` | `false` | Adds a link to the Energy dashboard (`/energy`) under the drawing, in either mode |
| `layout` | `horizontal` | `horizontal`: consumers to the right of home; `vertical`: grid on top, consumers in three columns below home (see below) |
| `bold` | `false` | Makes all text in the card bold |
| `grid.entity` | required | Signed entity (+ import) or `{consumption, production}` |
| `grid.energy` | — | Energy mode: `{consumption, production}`, the import and export counters; required in energy mode |
| `grid.invert` | `false` | Inverts the grid sign (power only: the energy counters are named, so it leaves them alone) |
| `grid.show_name` | `true` | Shows the "Grid" name; `false` hides it |
| `grid.name_inside` | `true` | Writes "Grid" inside the circle; `false` puts it outside |
| `low_carbon.entity` | — | Grid fossil fuel percentage; low-carbon = import × (1 − %) |
| `low_carbon.show_name` | `true` | Shows the "Low-carbon" name; `false` hides it |
| `low_carbon.name_inside` | `true` | Writes "Low-carbon" inside the circle; `false` puts it outside |
| `solar.entity` | sum of the sources | Total solar production |
| `solar.energy` | sum of the sources' `energy` | Energy mode: total production counter |
| `solar.sources[]` | — | `entity`, `name`, `icon` and, for energy mode, `energy` per source |
| `solar.show_name` | `true` | Shows the "Solar" name; `false` hides it |
| `solar.name_inside` | `true` | Writes "Solar" inside the circle; `false` puts it outside |
| `solar.show_idle_sources` | `false` | Keeps the source pills visible while solar is idle (total below 10 W); by default they are hidden |
| `battery.show_name` | `true` | Shows the "Battery" name; `false` hides it |
| `battery.name_inside` | `true` | Writes "Battery" inside the circle; `false` puts it outside |
| `battery.banks[]` | — | `power` (+ discharge) or `{charge, discharge}`, `soc`, `name`, `energy` (energy mode: `{charge, discharge}` counters), `capacity` (kWh, or an entity reporting it in Wh, kWh or MWh; weights the battery's state of charge), `invert`, and `tap_action`, `hold_action`, `double_tap_action` for the bank's own pill (as on the battery, defaulting to that bank's `power` and `soc`) |
| `battery.grid_link` | `true` | Flows between battery and grid; `false` (battery can neither charge from nor export to the grid) never attributes them and hides the line between the two |
| `battery.tap_action` | more-info of the first bank's power | What a tap on the battery circle does: `{action: more-info, entity: …}`, `{action: navigate, navigation_path: …}`, `{action: url, url_path: …}` or `{action: none}` |
| `battery.hold_action` | — | What a long press on the battery circle does; same actions, and `more-info` defaults to the first bank's `soc` |
| `battery.double_tap_action` | — | What a double tap on the battery circle does; same as `hold_action`. When set, a single tap acts 250 ms later |
| `home.entity` | computed | Home consumption; defaults to the balance of the flows |
| `home.energy` | computed | Energy mode: home consumption counter; defaults to the balance of the flows |
| `home.show_consumers` | `true` | Inner ring on home with one arc per visible consumer, in its colour, sized by its share of home; the rest stays grey |
| `consumers.columns` | `2` | Grid columns to the right of home (horizontal layout only) |
| `consumers.max_visible` | `6` | Maximum visible consumers (capped at `2 + 3 × columns`, or 12 in the vertical layout) |
| `consumers.min_power` | `0` | Consumers below this (W) are hidden |
| `consumers.min_energy` | `0` | Energy mode: consumers below this today (kWh) are hidden; replaces `min_power` |
| `consumers.sort_margin` | `10` | % by which a consumer must beat another to swap places |
| `consumers.sort_hold` | `30` | Seconds that difference must last before swapping |
| `consumers.show_name` | `true` | Shows consumer names; `false` hides them and shows a name only while hovering its circle |
| `consumers.name_inside` | `true` | Names inside full-size consumer circles; `false` puts them outside. Shrunken circles always have the name outside |
| `consumers.show_percent` | `true` | Shows each child's share of its parent (%) on the child pill |
| `consumers.devices[]` | — | `entity`, `name`, `color`, `icon`, `min_power` (W, overrides the global one for this device), `parent` (entity of another device; see below), and for energy mode `energy` (counter) and `min_energy` (kWh, overrides the global one) |

### Consumer layout (horizontal)

- **Up to 4 visible:** as in the original. One above home, one below, and two in the right
  column, at normal size.
- **More than 4:** a grid with the home column (above and below) and `columns` columns to the
  right, each filled middle, top, bottom. The bigger the consumer, the closer to home. Circles keep
  the normal size while they fit in 480 px (up to 2 columns); with more columns, the columns with
  the smallest consumers shrink first.

### Vertical layout

With `layout: vertical` the same cross of flows is turned on its side: grid on top, home below it,
solar on the left and battery on the right. Consumers go in three staggered columns: the biggest
straight below home, the next two beside it, and the rest below them, closest to home first; paths
to the lower circles run down the gaps between the columns. The drawing is narrower, so at the same
card width every circle and text is about 28 % bigger. The card keeps the same height for up to 8
consumers, so it does not jump as consumers come and go, and only grows from the 9th (up to 12).
The empty band above the drawing is trimmed when no name sits above it (e.g. with the Low-carbon
name inside its circle).

### Child consumers

A device with `parent` hangs off another one (for example, the EV charger on the ground floor
circuit). The parent's value already includes the child's, so the child:

- stays out of the ranking and takes no slot in the grid;
- is drawn as a small pill attached to the parent, with a line and moving dots, when the parent is
  visible and the child is above its minimum power;
- sits at the first free spot around the parent, starting on the side facing away from home;
- shows its share of the parent as an arc of an inner ring on the parent, in the child's colour, and
  (unless `show_percent: false`) as a percentage on the pill.

There is only one level: a parent cannot be a child of another device.

Power values accept `W`, `kW` and `MW` (read from `unit_of_measurement`).

### Energy mode

With `mode: energy` the card draws the same diagram with today's energy instead of power. Each
power entity takes an `energy` counter next to it, so one config serves both modes: for both
views, use two cards with the same config and a different `mode`.

```yaml
type: custom:power-flow-multi-card
mode: energy
link_dashboard: true                  # link to the Energy dashboard
grid:
  entity: sensor.grid_power
  energy:                             # required in energy mode
    consumption: sensor.grid_import_energy
    production: sensor.grid_export_energy
low_carbon:
  entity: sensor.grid_fossil_fuel_percentage
solar:
  energy: sensor.pv_total_energy      # optional; defaults to the sum of the sources
  sources:
    - entity: sensor.pv_roof_south
      energy: sensor.pv_roof_south_energy
battery:
  banks:
    - power: sensor.bat1_power
      soc: sensor.bat1_soc
      energy:
        charge: sensor.bat1_charge_energy
        discharge: sensor.bat1_discharge_energy
home:
  energy: sensor.house_energy         # optional; defaults to the balance of the flows
consumers:
  min_energy: 0.1                     # kWh; replaces min_power
  devices:
    - entity: sensor.oven_power
      energy: sensor.oven_energy
      min_energy: 0.5
```

- Values are each counter's change since midnight (Home Assistant's time zone), read from the
  recorder statistics, as the Energy dashboard does, so the numbers match. Use the same counters
  as the Energy dashboard: they need a `state_class` (`total` or `total_increasing`). A counter
  without statistics shows `—`, never its lifetime total.
- The card fetches the totals when it is shown, every 5 minutes and when the day turns. Until they
  arrive, or when a counter has no statistics, the values that depend on it show `—`.
- Grid and banks always take two counters (import/export, charge/discharge): energy has no signed
  readings, and `invert` does not apply to them. Flows between grid, solar, battery and home come
  from the day's totals.
- Low-carbon is summed hour by hour: each hour's import times that hour's non-fossil share.
- The battery shows its current state of charge and the day's discharge (↑) and charge (↓).
- The power entities are still required; a tap opens the energy counter when there is one.

## Development

```bash
npm install
npm test          # unit tests (vitest)
npm run dev       # demo page with simulated data
npm run build     # builds dist/power-flow-multi-card.js
```

## Support the project

If this project is useful to you, consider buying me a coffee to help keep it going:

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-fapgomes-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/fapgomes)

## License

[GPL-3.0](LICENSE).
