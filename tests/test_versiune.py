"""The card URL carries the version: const, manifest and card must agree, or browsers keep the old card."""

import json
import re
from pathlib import Path

from custom_components.plan3d.const import VERSION

BAZA = Path(__file__).parent.parent / "custom_components" / "plan3d"


def test_versions_agree() -> None:
    manifest = json.loads((BAZA / "manifest.json").read_text())["version"]
    card = re.search(r'P3_VER = "([0-9.]+)"', (BAZA / "www" / "plan3d-card.js").read_text()).group(1)
    assert VERSION == manifest == card
