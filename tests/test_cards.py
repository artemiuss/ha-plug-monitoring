"""Check card references and evaluate the shipped discovery expressions."""

import json
from pathlib import Path
import subprocess

from homeassistant.util.yaml import load_yaml

ROOT = Path(__file__).resolve().parents[1]


def check_flow(card, source, unit):
    assert card["type"] == "custom:sankey-chart"
    parent, *plugs, remainder = card["nodes"]
    assert parent["id"] == source
    assert remainder["type"] == "remaining_parent_state"
    assert remainder["unit_of_measurement"] == unit
    targets = [item["id"] for item in plugs + [remainder]]
    assert source not in targets and len(set(targets)) == len(targets)
    assert len(plugs) == 4
    assert all(link["source"] == source for link in card["links"])
    assert sorted(link["target"] for link in card["links"]) == sorted(targets)
    print("PASS", unit, "flow topology")
    return {plug["id"]: (plug["name"], plug["color"]) for plug in plugs}


def main():
    live = load_yaml(str(ROOT / "power.yaml"))
    selector, chart, energy = load_yaml(str(ROOT / "energy.yaml"))["cards"]
    power_plugs = check_flow(live, "sensor.inverter_load_power", "W")
    meters = check_flow(energy, "sensor.inverter_total_load_consumption", "kWh")
    assert {key.replace("_power", "_energy"): v for key, v in power_plugs.items()} == meters
    assert chart["stat_types"] == ["change"]
    assert selector["collection_key"] == chart["collection_key"] == energy["energy_collection_key"]
    assert chart["energy_date_selection"] and energy["energy_date_selection"]
    assert len(chart["entities"]) == len(meters)
    assert {e["entity"]: (e["name"], e["color"]) for e in chart["entities"]} == meters
    print("PASS power and history labels, meter lists and date selection")
    discovery = load_yaml(str(ROOT / "discover.yaml"))
    subprocess.run(
        ["node", str(ROOT / "tests/register.cjs")],
        input=json.dumps(dict(live=live, history=load_yaml(str(ROOT / "energy.yaml")), discovery=discovery)),
        text=True, check=True,
    )
    assert "sensor.inverter_load_power" in discovery["entities"]
    subprocess.run(
        ["node", str(ROOT / "tests/discovery.cjs")],
        input=json.dumps(discovery["card"]), text=True, check=True
    )


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    main()
