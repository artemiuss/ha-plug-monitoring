# Register a smart plug

The optional CLI adds an already paired plug to **one** Plug Monitoring card or **two** storage dashboards based on this repository's live and historical Sankey examples. An agent can run the same CLI through the included Codex skill. The tool uses Node.js 22.15+ with no npm dependencies.

## Setup

1. Pair the device through its usual Home Assistant integration. Check that a W sensor and a cumulative kWh sensor belong to the same device. The detector looks for plug, socket or outlet power IDs or a switch with the outlet device class. It excludes common returned and exported energy IDs.
2. Download **ha-register-plug.zip** from the [release](https://github.com/artemiuss/ha-plug-monitoring/releases/latest), verify its SHA-256 and extract it. Alternatively use [the source directory](../skills/ha-register-plug/). Run commands inside `ha-register-plug`. To install the skill, copy that directory to `~/.codex/skills/` and start a new session. Ask `$ha-register-plug` to check your dashboards.
3. Supply `HA_URL` and `HA_TOKEN` through a trusted shell or secret manager. The URL should be your Home Assistant HTTPS origin without a path. Only use trusted hosts. The optional `--allow-http` flag sends the token in cleartext. Saving requires administrator rights. Keep credentials, terminal output and backups private. Close other dashboard editors before saving.

## Preview

Use the dashboard path from the URL, omitting slashes and the view name. For one custom card run

```sh
node scripts/register.cjs --card my-plugs
```

For separate live and history dashboards run

```sh
node scripts/register.cjs --live plug-monitoring --history plug-energy
node scripts/register.cjs --live plug-monitoring --history plug-energy \
  --power sensor.desk_plug_power --energy sensor.desk_plug_energy --name Desk
```

The first command lists devices. The second previews an addition. Replace the example paths and IDs. Check the physical channel and direction of energy flow. A device can expose several cumulative meters. Use the correct consumption sensor, especially for multi-outlet devices. A missing, partial or inconsistent mapping needs manual review.

For TP-Link consumption sensors the registry must identify the platform and expose a switch and the total consumption sensor. Without either one the plug is reported as **missing** or not listed. Daily and monthly TP-Link meters reset and are never offered. An **unresolved-channel** result means several W channels share a device without an unambiguous kWh match. Every W sensor of the device counts as a channel, whatever its name. Review each pair in the editor. The CLI leaves those channels untouched.

## Apply and restore

After reviewing the preview, repeat the selection command with `--apply PREVIEW_CODE --backup /private/path/new.json`. Use an unused filename outside the repository. The backup stores the complete before and after dashboards, which may include sensitive data. Edits invalidate the confirmation. Repeat the inventory to check the result.

For a rollback, run the same dashboard flags with `--restore /private/path/new.json` in place of the sensor flags. Use only your own trusted backup. Verify the preview and append the new apply code and a fresh backup path. Restore refuses to overwrite later edits.

## Supported layouts

- One dashboard with a single **custom:ha-plug-monitoring** card, or a pair of dashboards with a single power flow and a single history flow. History needs the linked date selector and statistics graph. Cards inside stacks, sections and conditional cards count too, so two copies shown under different conditions are refused as ambiguous.
- A static power chart receives one node and link. The Shelly template from **discover.yaml** already finds matching sensors dynamically. Registration adds its watched entity, leaving template code and live naming intact. Only matching Shelly IDs are supported in this mode.
- History receives a new node, link and statistics series. Existing names, colors and the date collection stay intact. New statistics may take time to appear.
- The CLI writes full dashboard configurations sequentially. It reads them back, attempts rollback on failure and stops on conflicts. A connection failure or simultaneous edits can require manual recovery. Inspect each dashboard against the backup before retrying.
- No switches, firmware, update schedules or load management rules are changed.
