---
name: ha-register-plug
description: Discover already paired smart plugs in Home Assistant and add metered devices to a Plug Monitoring card or linked live and historical Sankey dashboards. Use for checking coverage, previewing register changes and restoring a saved dashboard pair. Excludes radio pairing and device control.
---

# Register a metered plug

Run `node scripts/register.cjs` from this skill directory with Node.js 22.15+ and an authorized Home Assistant session. Use the user's existing credential mechanism to supply HA_URL and HA_TOKEN in process memory. Never ask for a token in chat, print it or write it into the skill. Use HTTPS. Only use --allow-http when the user accepts plaintext transport for that host.

Choose the dashboard URL path without slashes. Use `--card PATH` for one Plug Monitoring card, or `--live PATH --history PATH` for two storage dashboards using the project's Sankey layouts. Run with those flags first. Inspect the power and cumulative energy candidates by device. Report missing and conflicting devices separately. A new plug needs an existing registry entry, W and cumulative kWh.

For one new device, repeat with `--power sensor.example_plug_power --name "Desk"`. Supply `--energy sensor.example_plug_energy` when required. Confirm the meter measures consumption. For a Shelly discovery template the live label comes from the template, and the new history entry uses the supplied name. Leave unrelated sensors, names, colors, templates and controls alone.

Show the proposed sensor pair, label and target dashboards. Before applying, obtain approval for that change. Repeat the same command with `--apply PREVIEW_CODE --backup NEW_PRIVATE_FILE` in a private location outside repositories. Each file contains dashboard data. Never post it. Avoid concurrent edits.

After a save, rescan and confirm the pair is registered. Stop on readback or conflict errors. Inspect state before retrying. To revert a verified save, use the same dashboard flags and `--restore TRUSTED_BACKUP`. Review the preview, then apply with a new confirmation and a different backup file. Never restore an untrusted file. The tool checks current data against the prior write.

Keep update schedules, load shedding, firmware and actual switch states outside registration.
