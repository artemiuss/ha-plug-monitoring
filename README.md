# Plug Monitoring

[Project catalog](https://artemiuss.github.io/ha-power-suite/) · [Installation diagnostics](https://github.com/artemiuss/ha-power-suite/blob/main/docs/diagnostics.md)

See which plugs used the most energy in the last 24 hours and seven days. Compare live power with the whole-home load, detect appliance cycles, spot unusually high daily use and estimate standby consumption.

[![CI](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/ci.yml)
[![HACS validation](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/hacs.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-plug-monitoring/actions/workflows/hacs.yml)
[![Release](https://img.shields.io/github/v/release/artemiuss/ha-plug-monitoring)](https://github.com/artemiuss/ha-plug-monitoring/releases/latest)

[Download the latest release](https://github.com/artemiuss/ha-plug-monitoring/releases/latest) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

## Sensor compatibility

The browser tests use synthetic sensors modeled on [Home Assistant's TP-Link fixtures](https://github.com/home-assistant/core/blob/2026.12.3/tests/components/tplink/snapshots/test_sensor.ambr) and [Shelly fixtures](https://github.com/home-assistant/core/blob/2026.12.3/tests/components/shelly/snapshots/test_sensor.ambr). Physical hardware can expose different entities.

- For a metered TP-Link device with a switch, discovery pairs current consumption in W with total consumption in kWh on the same device. Check the entity registry if the total is disabled. Without the switch or the total the plug is not suggested. Daily and monthly totals reset, so discovery skips them. It recognizes them by their default entity IDs, so check the energy sensor if you renamed yours.
- For a Shelly-style meter, choose imported energy. Automatic pairing excludes returned and exported energy.
- For a power strip, use matching channel prefixes such as `strip_socket_a_power` and `strip_socket_a_energy`. A shared device ID alone cannot identify which channel to use. Review each channel and avoid counting the strip total too.
- Wh meters and kW power readings need conversion before use. No plug firmware or network pairing is involved.

## Add a new plug

[Preview registration with the CLI or Codex skill](docs/registration.md). Find already paired devices, check W and cumulative kWh sensors, then add one plug to the dashboard card or to both Sankey dashboards. Each save requires a reviewed preview code and a new backup file.

![Plug Monitoring with simulated readings](docs/preview.png)

## Dashboard card

![Live plug readings, energy rankings, a daily increase and estimated standby use with sample data](docs/card.png)

1. In HACS or the Home Assistant Marketplace, search for **Plug Monitoring**, download it and reload the browser. If the search finds nothing, add **https://github.com/artemiuss/ha-plug-monitoring** as a custom repository of type Dashboard instead. For a manual install, download [ha-plug-monitoring.js](https://github.com/artemiuss/ha-plug-monitoring/releases/latest/download/ha-plug-monitoring.js) into config/www and register **/local/ha-plug-monitoring.js** as a JavaScript module. Use just one installation method.
2. Edit the dashboard, choose **Add card** and find **Plug Monitoring**. The card type is **custom:ha-plug-monitoring**.
3. Review the suggested entities. **Detect sensors** replaces the draft selections. Adjust the fields, click **Apply settings**, inspect the preview and save. An invalid draft cannot replace a working configuration through Apply.

Choose the whole-home load in watts. The editor suggests plug, socket and outlet power sensors paired with cumulative kWh meters by ID or shared device. A generic switch alone does not qualify. Discovery uses a plug, socket or outlet power ID or a switch with the outlet device class. Meters assigned to different devices are rejected. Check every suggested pair and add missing plugs manually. The live view hides the remainder if a reading is missing or the sum exceeds the total. The built-in statistics graph needs long-term statistics and shows seven days of daily consumption.

The dashboard card includes the analysis below. It needs no third-party chart dependencies or extra configuration. The separate Sankey examples support custom flows and date selection.

### Sorting and intervals

![Average watts and energy over seven days with sample data](docs/interval.png)

- **Sort.** Plugs are listed by power, highest first. Select **Name** or **Power** above the list to change the order. An arrow marks the order in use. By power **Other loads** takes its place by size, by name it comes last. Plugs without a reading follow the others when sorting by power. Each plug keeps its color in every order.
- **Interval.** **Now** shows live watts. Select 1 h, 24 h, 7 d or 30 d, or type 1 to 720 hours, to see each plug's average watts and kWh. The power order then uses the average.
- **Long lists.** By power, the first six plugs are shown. By name, all of them are. **Show all** lists the rest. Set `max_plugs: 0` to always show every plug.

The kWh value is the difference between two Recorder sums of the energy meter, so without a mark it matches a Home Assistant statistics graph for the same period. It allows for meter resets. Average watts are that energy divided by the hours. Up to 24 hours the card reads 5-minute statistics, above that hourly ones. The time below the list is the end of the last finished period.

A plug marked **\*** has no reading at the start or end of the interval, for example because it was added three days ago. Its kWh and average cover only the measured time, which is listed below. The card also restarts from a point where the sum decreases. A gap between two readings needs no mark because the meter keeps counting. **No history** means that there is nothing to compare. Missing readings never count as zero.

To see **Other loads** in an interval, set `total_energy` to a cumulative whole-home meter in kWh. The whole-home power sensor is not used for this because averaged watts and metered energy are different sources. The row is hidden if a plug or the whole-home meter has partial or no history, or if the plugs add up to more than the whole home.

The browser tab remembers the selected interval when you switch dashboards or reload. The order always starts from the configured one. A new tab, or a change to the card settings, starts from the configured defaults. All of these settings are optional and are also in the editor:

```yaml
type: custom:ha-plug-monitoring
sort: power              # power or name, default power
hours: 0                 # 1 to 720, default 0 for live watts
max_plugs: 6             # plugs before Show all, 0 for every plug, default 6
show_insights: true      # rankings and standby, default true
show_graph: true         # daily energy graph, default true
total: sensor.home_load_power
total_energy: sensor.home_load_energy   # only for Other loads in intervals, default empty
plugs:
  - name: Desk fan
    power: sensor.fan_plug_power
    energy: sensor.fan_plug_energy
```

### Reading the results

The example shows Office using 3.60 kWh over 24 hours against a usual 0.90 kWh. Kitchen leads the week at 16.80 kWh. Studio appears to draw 3.5 W in standby, adding up to 0.39 kWh over 112 observed hours.

- **Top energy users** shows the three highest totals among configured plugs for each period. Each bar compares a plug with the leader in its column. Other loads are excluded. A missing or duplicate hourly record or a decrease in the Recorder sum invalidates that period for that plug. Unchanged sums count as zero use. The card reports how many plugs qualified.
- **Unusually high use** compares the latest 24 hours with the median of at least four complete 24-hour periods from the previous six. The increase must exceed all three thresholds of 0.10 kWh, 50% of the median and three median absolute deviations. An instantaneous wattage spike alone cannot trigger a warning. Check for longer runs, changed routines or meter problems. With `show_insights: false` only this warning is shown, and only when there is an increase.
- **Estimated standby** shows the average power and energy during sustained low-load hours over the last week. At least 48 hours of valid power statistics are required. The card looks for at least six hours across two or more 24-hour periods in stretches of at least three consecutive hours. Gaps break a stretch. The appliance must also have spent at least two hours drawing 25 W or more and at least three times its typical low power.

Standby candidates stay between 0.3 and 15 W. The hourly range must fit within 0.5 W or 20% of the mean, whichever is larger. Each hourly mean must be within 0.3 W or 20% of the median candidate, whichever is larger. A small continuous load without a distinct active state does not qualify. Some appliances use low power while working, so treat standby as an estimate. Only observed low-load hours contribute to the displayed kWh.

### Appliance cycles

![Appliance cycles over 24 hours with sample data](docs/cycles.png)

Open **Appliance cycles** below the main card to see what ran in the last 24 hours. It shows running appliances first, then plugs with recent activity. Every other plug takes one line. Detection uses 5-minute average power:

- **Resting level** is the lowest load sustained for 15 minutes. Detection needs at least three hours of readings.
- **Start and end.** A run starts at 10 W above the resting level or twice that level, whichever is higher. It continues while power stays above the midpoint between the resting level and the start threshold. Two consecutive readings below the midpoint end it, so a single 5-minute pause does not split a cycle.
- **Second resting level.** Some appliances stay at a slightly higher level after working, such as a washer with its panel lit. At least 30 steady minutes at up to 1.5 times the start threshold count as rest if the same run peaks at four times that level or more. After such a rest a new cycle begins only when power reaches the start threshold again, or 1.5 times that threshold if the appliance rested above it.
- **Cycles** have an observed start and end and use at least 5 Wh above the resting level. With three or more, the card shows the median duration and energy. With four or more at regular intervals, it also shows how often they repeat.
- **Partial** runs touch missing data or were already active when the window began. They are not counted as cycles. A running appliance with an unknown start shows "over" before its duration.
- **Always on** covers loads that never rest at 15 W or less, or are active for more than 90% of the readings. They show average power while on and no cycles. A small steady load with no active period also appears here. If it was off for part of the day, the card shows it as standby.
- **Off** means the latest reading is below 0.3 W. **No recent data** means the latest reading is missing. Missing readings never count as zero.

Times are accurate to about five minutes and energy is an estimate from average power. A long low-power phase, such as dishwasher drying, can end a cycle early or split it. A resting level that varies or is too high for the rule above can extend a run. If automatic detection does not suit an appliance, set **Cycle start (W)** for that plug in the editor. **Detect sensors** clears these values along with the other plug selections. Cycle times use the browser's time zone. Both settings are optional in YAML:

```yaml
type: custom:ha-plug-monitoring
cycles_open: true        # start with the section open, default false
total: sensor.home_load_power
plugs:
  - name: Desk fan
    power: sensor.fan_plug_power
    energy: sensor.fan_plug_energy
    cycle_watts: 6       # start threshold in watts, default automatic
```

### History requirements

Appliance cycles read 5-minute statistics from the power sensors, which need the measurement state class. Home Assistant keeps these for the Recorder retention period, 10 days by default. Nothing is requested until the section opens. The first request covers 24 hours and one earlier 5-minute period, which completes the window when the newest one is late. While the section stays open, the card requests just the last hour every five minutes and reuses the rest. If the newest period is missing for every plug, the card reads the last hour once more after 30 seconds. A failed update keeps the previous results and is retried in the next 5-minute period.

An interval is requested when you select it and kept while the card is open. It is refreshed every five minutes, or every hour above 24 hours, by reading just the end of the interval. A failed update keeps the previous results and is retried after five minutes. 5-minute statistics are only available for the Recorder retention period.

For the other analysis, the card reads hourly statistics from Home Assistant Recorder for the configured meters in one request on load and refreshes five minutes after each hour. It retries failed requests after five minutes. The displayed end time uses the browser's time zone. The rolling windows cover 24 and 168 elapsed hours, so they can differ from calendar days on the daily graph.

For rankings and daily comparisons, enable long-term statistics on cumulative energy meters. The card subtracts the Recorder sum at the start from the sum at the end, allowing for meter resets handled by Home Assistant. Each window needs an initial sum plus one for every hour. Standby uses hourly minimum, mean and maximum statistics from power sensors with the measurement state class. If a result is missing, check the sensors in **Developer Tools → Statistics** and confirm that Recorder includes them. The card reads data only. It does not control plugs or send notifications.

To restore the previous card, reinstall v0.9.0 and reload the browser. It ignores the settings added in v0.10.0. The YAML examples are independent.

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

CI tests offline downloads, invalid inputs and mobile layout in Chromium. Simulated hourly statistics cover gaps, delayed responses, counter resets, spikes and insufficient history. Simulated 5-minute statistics cover complete, repeated, running and partial cycles, constant loads, caching and an 18-plug mobile layout. Interval tests compare the kWh with the rule Home Assistant uses for statistics graphs and cover resets, gaps, partial history, delayed replies and typing during live updates. It also checks live and historical diagram links, meter consistency, shared date selection and JavaScript discovery with simulated plugs. See [local test instructions](CONTRIBUTING.md) and [private security reporting](SECURITY.md).

## Home Assistant Power

[Battery Tray](https://github.com/artemiuss/ha-battery-tray) · [Battery Forecast](https://github.com/artemiuss/ha-battery-forecast) · [Grid Load Manager](https://github.com/artemiuss/ha-grid-load-manager) · [Power-Aware Updates](https://github.com/artemiuss/ha-power-aware-updates) · **Plug Monitoring**

[Browse the collection](https://github.com/search?q=user%3Aartemiuss+topic%3Aha-power-suite&type=repositories)
