# Plug Monitoring

Compare the total house load against individual smart plugs. The remaining flow is **Other Loads**. Switch to the history card to compare energy over a chosen period.

[Download v0.1.0](https://github.com/artemiuss/ha-plug-monitoring/releases/tag/v0.1.0) · [MIT license](LICENSE)

![Plug Monitoring with simulated readings](docs/preview.png)

## Install

1. Install [Sankey Chart](https://github.com/MindFreeze/ha-sankey-chart) from your community store. The live example was rendered with v6.5.0.
2. Paste [power.yaml](power.yaml) into a Manual card. Replace the total load sensor and all sample plug IDs in both nodes and links. Use watts throughout. Each load must be counted once.
3. Paste [energy.yaml](energy.yaml) into another Manual card. Replace the total and plug **energy** meters in kWh throughout. Use cumulative sensors with long-term statistics. Keep the shared collection key on all three cards. History appears after statistics accumulate.
4. Optionally install [Config Template Card](https://github.com/iantrich/config-template-card) and use [discover.yaml](discover.yaml) for Shelly discovery instead of the fixed live list. Update the watched entities at the top, including the example plug. The template finds power IDs starting with `sensor.shellyplug` and ending with `_power` each time a watched sensor updates.

## Reading the diagram

The example has 721 W total and 615 W across four plugs, leaving 106 W for other loads. A missing meter can inflate the remainder. If child totals exceed the main meter, check sampling times, overlapping loads and units. The energy diagram reconciles the parent against its children. The historical list is explicit, so remember to add new plugs to that list.

The screenshots use simulated readings. Third-party cards are separate dependencies and retain their own licenses.

## Home Assistant Power

[Battery Tray](https://github.com/artemiuss/ha-battery-tray) · [Battery Forecast](https://github.com/artemiuss/ha-battery-forecast) · [Grid Load Manager](https://github.com/artemiuss/ha-grid-load-manager) · [Power-Aware Updates](https://github.com/artemiuss/ha-power-aware-updates) · **Plug Monitoring**

[Browse the collection](https://github.com/artemiuss?tab=repositories&q=topic%3Aha-power-suite)
