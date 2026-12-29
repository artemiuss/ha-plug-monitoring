# Plug Monitoring

[Project catalog](https://artemiuss.github.io/ha-power-suite/) · [Installation diagnostics](https://github.com/artemiuss/ha-power-suite/blob/main/docs/diagnostics.md)

See which plugs used the most energy in the last 24 hours and seven days. Compare live power with the whole-home load, spot unusually high daily use and estimate standby consumption.

[![CI](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/ci.yml)
[![HACS validation](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/hacs.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/hacs.yml)
[![Release](https://img.shields.io/github/v/release/artemiuss/ha-plug-monitoring)](https://github.com/artemiuss/ha-plug-monitoring/releases/latest)

[Download the latest release](https://github.com/artemiuss/ha-plug-monitoring/releases/latest) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

## Sensor compatibility

The browser tests use synthetic sensors modeled on [Home Assistant's TP-Link fixtures](https://github.com/home-assistant/core/blob/2026.12.3/tests/components/tplink/snapshots/test_sensor.ambr) and [Shelly fixtures](https://github.com/home-assistant/core/blob/2026.12.3/tests/components/shelly/snapshots/test_sensor.ambr). Physical hardware can expose different entities.

- For a metered TP-Link device with a switch, discovery pairs current consumption in W with total consumption in kWh on the same device. Check the entity registry if the total is disabled. Daily and monthly totals can reset.
- For a Shelly-style meter, choose imported energy. Automatic pairing excludes returned and exported energy.
- For a power strip, use matching channel prefixes such as `strip_socket_a_power` and `strip_socket_a_energy`. A shared device ID alone cannot identify which channel to use. Review each channel and avoid counting the strip total too.
- Wh meters and kW power readings need conversion before use. No plug firmware or network pairing is involved.

## Add a new plug

[Preview registration with the CLI or Codex skill](docs/registration.md). Find already paired devices, check W and cumulative kWh sensors, then add one plug to the dashboard card or to both Sankey dashboards. Each save requires a reviewed preview code and a new backup file.

![Plug Monitoring with simulated readings](docs/preview.png)

## Dashboard card

![Live plug readings, energy rankings, a daily increase and estimated standby use with sample data](docs/card.png)

1. In Home Assistant Marketplace or HACS, add the custom repository **https://github.com/artemiuss/ha-plug-monitoring** under dashboard resources (Dashboard in HACS). Install the latest release and reload the browser. For a manual install, download [ha-plug-monitoring.js](https://github.com/artemiuss/ha-plug-monitoring/releases/latest/download/ha-plug-monitoring.js) into config/www and register **/local/ha-plug-monitoring.js** as a JavaScript module. Use just one installation method.
2. Edit the dashboard, choose **Add card** and find **Plug Monitoring**. The card type is **custom:ha-plug-monitoring**.
3. Review the suggested entities. **Detect sensors** replaces the draft selections. Adjust the fields, click **Apply settings**, inspect the preview and save. An invalid draft cannot replace a working configuration through Apply.

Choose the whole-home load in watts. The editor suggests plug, socket and outlet power sensors paired with cumulative kWh meters by ID or shared device. A generic switch alone does not qualify. Discovery uses a plug, socket or outlet power ID or a switch with the outlet device class. Meters assigned to different devices are rejected. Check every suggested pair and add missing plugs manually. The live view hides the remainder if a reading is missing or the sum exceeds the total. The built-in statistics graph needs long-term statistics and shows seven days of daily consumption.

The dashboard card includes the analysis below. It needs no third-party chart dependencies or extra configuration. The separate Sankey examples support custom flows and date selection.

### Reading the results

The example shows Office using 3.60 kWh over 24 hours against a usual 0.90 kWh. Kitchen leads the week at 16.80 kWh. Studio appears to draw 3.5 W in standby, adding up to 0.39 kWh over 112 observed hours.

- **Top energy users** shows the three highest totals among configured plugs for each period. Each bar compares a plug with the leader in its column. Other loads are excluded. A missing or duplicate hourly record or a decrease in the Recorder sum invalidates that period for that plug. Unchanged sums count as zero use. The card reports how many plugs qualified.
- **Unusually high use** compares the latest 24 hours with the median of at least four complete 24-hour periods from the previous six. The increase must exceed all three thresholds of 0.10 kWh, 50% of the median and three median absolute deviations. An instantaneous wattage spike alone cannot trigger a warning. Check for longer runs, changed routines or meter problems.
- **Estimated standby** shows the average power and energy during sustained low-load hours over the last week. At least 48 hours of valid power statistics are required. The card looks for at least six hours across two or more 24-hour periods in stretches of at least three consecutive hours. Gaps break a stretch. The appliance must also have spent at least two hours drawing 25 W or more and at least three times its typical low power.

Standby candidates stay between 0.3 and 15 W. The hourly range must fit within 0.5 W or 20% of the mean, whichever is larger. Each hourly mean must be within 0.3 W or 20% of the median candidate, whichever is larger. A small continuous load without a distinct active state does not qualify. Some appliances use low power while working, so treat standby as an estimate. Only observed low-load hours contribute to the displayed kWh.

### History requirements

The card reads hourly statistics from Home Assistant Recorder for the configured meters in one request on load and refreshes five minutes after each hour. It retries failed requests after five minutes. The displayed end time uses the browser's time zone. The rolling windows cover 24 and 168 elapsed hours, so they can differ from calendar days on the daily graph.

For rankings and daily comparisons, enable long-term statistics on cumulative energy meters. The card subtracts the Recorder sum at the start from the sum at the end, allowing for meter resets handled by Home Assistant. Each window needs an initial sum plus one for every hour. Standby uses hourly minimum, mean and maximum statistics from power sensors with the measurement state class. If a result is missing, check the sensors in **Developer Tools → Statistics** and confirm that Recorder includes them. The card reads data only. It does not control plugs or send notifications.

To restore the previous card, reinstall v0.7.1 and reload the browser. The YAML examples are independent.

### Mobile previews

![Light mobile preview](docs/mobile-light.png) ![Dark mobile preview](docs/mobile-dark.png)

These are Chromium renders of the dashboard card at mobile width with synthetic readings. The host statistics graph is separate.

## Offline setup

[Download setup.html](https://github.com/artemiuss/ha-plug-monitoring/releases/latest/download/setup.html) from the latest release and verify its checksum. Open the downloaded file in a recent desktop browser. It works offline, requires no token and makes no changes to Home Assistant. Save the output before closing the tab.

Enter both whole-home meters and a pair of sensors for each plug. Add or remove rows to match your home. Download both YAML files from the preview menu. Paste them into separate Manual cards after installing Sankey Chart. The optional discovery example stays separate.

![Offline setup with example sensors](docs/setup.png)

## Install the YAML examples

1. Install [Sankey Chart](https://github.com/MindFreeze/ha-sankey-chart) from your community store. The live example was rendered with v6.5.0.
2. Paste [power.yaml](power.yaml) into a Manual card. Replace the total load sensor and all sample plug IDs in both nodes and links. Use watts throughout. Each load must be counted once.
3. Paste [energy.yaml](energy.yaml) into another Manual card. Replace the total and plug **energy** meters in kWh throughout. Use cumulative sensors with long-term statistics. Keep the shared collection key on all three cards. History appears after statistics accumulate.
4. Optionally install [Config Template Card](https://github.com/iantrich/config-template-card) and use [discover.yaml](discover.yaml) for Shelly discovery instead of the fixed live list. Update the watched entities at the top, including the example plug. The template finds power IDs starting with `sensor.shellyplug` and ending with `_power` each time a watched sensor updates.

## Reading the diagram

The example has 721 W total and 615 W across four plugs, leaving 106 W for other loads. A missing meter can inflate the remainder. If child totals exceed the main meter, check sampling times, overlapping loads and units. The energy diagram reconciles the parent against its children. The historical list is explicit, so remember to add new plugs to that list.

The screenshots use simulated readings. Third-party cards are separate dependencies and retain their own licenses.

## Upgrade and rollback

The offline setup page is optional. Existing installations can keep their current configuration. The example files are unchanged from v0.2.0.

Export the current cards from the dashboard editor. Compare the new YAML with your saved version, retaining entity IDs, names, colors and the shared collection key. Test on a separate view and compare totals for the same time range. To revert, paste back the saved YAML. No meter history needs to be deleted.

## Verification

CI tests offline downloads, invalid inputs and mobile layout in Chromium. Simulated hourly statistics cover gaps, delayed responses, counter resets, spikes and insufficient history. It also checks live and historical diagram links, meter consistency, shared date selection and JavaScript discovery with simulated plugs. See [local test instructions](CONTRIBUTING.md) and [private security reporting](SECURITY.md).

## Home Assistant Power

[Battery Tray](https://github.com/artemiuss/ha-battery-tray) · [Battery Forecast](https://github.com/artemiuss/ha-battery-forecast) · [Grid Load Manager](https://github.com/artemiuss/ha-grid-load-manager) · [Power-Aware Updates](https://github.com/artemiuss/ha-power-aware-updates) · **Plug Monitoring**

[Browse the collection](https://github.com/search?q=user%3Aartemiuss+topic%3Aha-power-suite&type=repositories)
