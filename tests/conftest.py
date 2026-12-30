"""Shared fixtures."""

from __future__ import annotations

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.plan3d.const import DOMAIN


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    return


@pytest.fixture
async def setup_plan3d(hass):
    entry = MockConfigEntry(domain=DOMAIN, unique_id=DOMAIN, title="Plan 3D", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


def m(x=0.0, y=0.0, z=0.0) -> list[float]:
    """A column-major 4x4 translation, as RoomPlan's simd_float4x4."""
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]


def sample_plan() -> dict:
    return {
        "v": 1,
        "pereti": [
            {"t": m(0, 1.25, -2), "d": [4, 2.5, 0]},
            {"t": m(0, 1.25, 2), "d": [4, 2.5, 0]},
        ],
        "usi": [{"t": m(1, 1, 2), "d": [0.9, 2, 0], "deschisa": True}],
        "ferestre": [{"t": m(-1, 1.4, -2), "d": [1.2, 1.2, 0]}],
        "deschideri": [],
        "obiecte": [{"t": m(0, 0.4, 0), "d": [2, 0.8, 1], "c": "table"}],
        "podele": [{"pc": [[-2, 0, -2], [2, 0, -2], [2, 0, 2], [-2, 0, 2]]}],
        "camere": [{"nume": "Living", "c": [0, 0, 0]}],
    }
