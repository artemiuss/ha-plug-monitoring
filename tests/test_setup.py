"""Parse the actual downloads produced by the offline browser."""

import json
from pathlib import Path
import subprocess

import yaml

ROOT = Path(__file__).resolve().parents[1]
if not __debug__:
    raise RuntimeError("Enable assertions")
result = json.loads(subprocess.check_output(["node", str(ROOT / "tests/setup.cjs")]))
original = result["defaults"]
custom = result["custom"]
assert set(original) == set(custom) == {"power.yaml", "energy.yaml"}
for name, text in original.items():
    assert yaml.safe_load(text) == yaml.safe_load((ROOT / name).read_text())
live = yaml.safe_load(custom["power.yaml"])
selector, chart, energy = yaml.safe_load(custom["energy.yaml"])["cards"]
for card, source, meter in (
    (live, "sensor.home_watts", "sensor.lab_power"),
    (energy, "sensor.home_kwh", "sensor.lab_energy"),
):
    parent, plug, remainder = card["nodes"]
    assert parent["id"] == source and plug["id"] == meter
    assert plug["name"] == 'Lab: "A" #1 <b>'
    assert card["links"] == [{"source": source, "target": target} for target in [meter, remainder["id"]]]
assert chart["entities"] == [{"entity": meter, "name": plug["name"], "color": plug["color"]}]
assert selector["collection_key"] == chart["collection_key"] == energy["energy_collection_key"]
print("PASS offline setup, mobile layout, validation and both card downloads")
