# Changelog

## v0.10.3

- Stop the registration CLI from pairing one outlet of a power strip with the energy meter of another. Such outlets are now reported as **unresolved-channel**.
- Leave a TP-Link plug unpaired when its switch or total consumption sensor is missing. The editor and the CLI suggested the daily meter, which resets. Daily and monthly TP-Link meters with their default entity IDs are no longer suggested.
- Stop counting a second appliance cycle when the load only fluctuates at its resting level after a run. A new cycle now needs to reach the start threshold again.
- Find dashboard cards inside conditional cards when registering a plug. The CLI missed a nested Plug Monitoring card, or updated another one without noticing that there were two.
- Show **Other loads** as 0 W when the plugs add up exactly to the whole home. The live view could warn that they exceed the total because of rounding.
- Keep all 24 hours of **Appliance cycles** while Recorder is late. The first five minutes were missing, which could turn a cycle into a partial one.

[Compare with v0.10.2](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.10.2...v0.10.3)

## v0.10.2

- Use the Home Assistant font. On Windows the card used the system font next to cards in Roboto.
- Stop the interval buttons from taking taps meant for the hours field when the row wraps on a narrow card.

[Compare with v0.10.1](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.10.1...v0.10.2)

## v0.10.1

- Rank **Other loads** by size when sorting by power. It was always last, even as one of the largest loads.
- Mark both column headers with arrows, so it is clear that they sort the list.
- Show every plug when sorting by name. A short list by name could hide the largest loads.
- Open in the configured order after a reload or tab change. Only the interval is remembered.
- List plugs with partial history even while the list is folded.
- Enlarge the touch areas of buttons without changing their look.

[Compare with v0.10.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.10.0...v0.10.1)

## v0.10.0

- Sort plugs by power, highest first, or by name. Other loads stays last and every plug keeps its color.
- Choose an interval of 1 h, 24 h, 7 d or 30 d, or type 1 to 720 hours, to see average watts and kWh from the energy meters. Plugs with partial history are marked.
- Add an optional whole-home energy meter, `total_energy`, to show Other loads for an interval.
- Show each plug on one line and the first six above a **Show all** button. Set `max_plugs: 0` to always list every plug.
- Keep the selected order and interval when switching dashboards. Live updates no longer interrupt typing or keyboard focus.
- Add `sort`, `hours`, `max_plugs`, `show_insights` and `show_graph` to YAML and the editor. The unusual use warning appears even when the analysis is hidden. Existing card settings still work.
- Add browser tests for sorting, intervals, meter resets, gaps and 18 plugs. Refresh the card previews.

[Compare with v0.9.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.9.0...v0.10.0)

## v0.9.0

- Detect appliance cycles over the last 24 hours, with running time, duration, estimated energy and repeat interval.
- Separate active runs from standby, constant loads, switched-off plugs and missing data. Runs with an unknown start or end are marked partial.
- Recognize a second resting level, such as a washer panel that stays lit, so it does not extend a cycle.
- Load 5-minute statistics only when the section opens, then request just the last hour for updates.
- Add an optional start threshold for each plug and an option to start with the section open. Existing card settings still work.
- Add browser tests for cycle detection, caching and 18 plugs. Refresh the mobile previews.

[Compare with v0.8.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.8.0...v0.9.0)

## v0.8.0

- Rank the three highest energy users over the last 24 hours and seven days.
- Flag unusually high daily consumption against each plug's recent median.
- Estimate standby power, observed hours and energy from sustained low-load periods.
- Keep the rankings available when the whole-home reading is offline. Show coverage when statistics are incomplete.
- Add browser tests and refresh desktop and mobile previews. Existing card settings still work.

[Compare with v0.7.1](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.7.1...v0.8.0)

## v0.7.1

- Pair TP-Link consumption meters and avoid cross-channel assignments or returned energy in card and CLI discovery.
- Add browser compatibility tests, an installation checklist and HACS validation.

[Compare with v0.7.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.7.0...v0.7.1)

## v0.7.0

- Add an optional Node.js registration CLI and Codex skill for paired plugs.
- Check sensor pairing, duplicate entries, dashboard drift and rollback before publishing.
- Include the skill and CLI together in ha-register-plug.zip.

[Compare with v0.6.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.6.0...v0.7.0)

## v0.6.0

- Restrict the offline setup page to verified inline blocks. Exercise meter validation, text rendering, function coverage and both mobile themes.
- Link to the [collection site](https://artemiuss.github.io/ha-power-suite/).
- Configure weekly Dependabot checks for the repository workflows.

[Compare with v0.4.1](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.4.1...v0.6.0)

## v0.4.1

- Require a plug-like power ID or an outlet-class switch for automatic discovery.
- Skip conflicting device IDs and test unrelated inverter switches alongside real outlets.

[Compare with v0.4.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.4.0...v0.4.1)

## v0.4.0

- Install a dashboard card through Marketplace or HACS as a custom repository.
- Discover compatible sensors, review assignments and validate in the dashboard editor.
- Run browser tests for the card, editor, rejected inputs and unavailable states.

[Compare with v0.3.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.3.0...v0.4.0)

## v0.3.0

- Build live and historical cards together from a single editable list of meters.
- Download setup.html from the release and generate files locally without a token.
- Test mobile layout, invalid inputs and downloaded files in offline Chromium on both CI versions of Home Assistant.

[Compare with v0.2.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.2.0...v0.3.0)

## v0.2.0

- Run checks against Home Assistant Core 2026.11.3 and 2026.12.3.
- Test live and historical diagram links, meter consistency, shared date selection and JavaScript discovery with simulated plugs.
- Publish tested assets with SHA-256 checksums when a version tag passes CI.
- Document upgrades, rollback, contributions and private security reporting.

The packaged files match v0.1.0 byte for byte. Existing installations can keep their current configuration.

[Compare with v0.1.0](https://github.com/artemiuss/ha-plug-monitoring/compare/v0.1.0...v0.2.0)

## v0.1.0

Live power diagrams, a period selector, energy history and an optional Shelly discovery template.

[Initial release](https://github.com/artemiuss/ha-plug-monitoring/releases/tag/v0.1.0)
