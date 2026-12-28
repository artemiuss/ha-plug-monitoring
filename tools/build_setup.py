"""Build a single offline setup page directly from the release templates."""

import base64
import hashlib
import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
FILES = ['power.yaml', 'energy.yaml']
templates = {}
for filename in FILES:
    text = (ROOT / filename).read_text(encoding="utf-8")
    templates[filename] = yaml.safe_load(text)
page = (ROOT / "tools/setup.html").read_text(encoding="utf-8")
payload = json.dumps(templates, ensure_ascii=True).replace("<", "\\u003c")
# Authorize only the two inline blocks from this release, including its YAML.
page = page.replace("__TEMPLATES__", payload)
for tag in ("script", "style"):
    block, = re.findall(f"<{tag}>(.*?)</{tag}>", page, flags=re.DOTALL)
    digest = base64.b64encode(hashlib.sha256(block.encode("utf-8")).digest()).decode("ascii")
    page = page.replace(f"__{tag.upper()}_HASH__", f"sha256-{digest}")
(ROOT / "setup.html").write_text(page, encoding="utf-8", newline="\n")
