"""The card and the 3D library, served by the integration (no resource to add by hand)."""

from __future__ import annotations

from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant

from .const import DOMAIN, VERSION

CARD_FILE = "plan3d-card.js"
STATIC_URL = f"/{DOMAIN}_static"
FRONTEND_DIR = Path(__file__).parent / "www"
CARD_URL = f"{STATIC_URL}/{CARD_FILE}?v={VERSION}"


async def async_setup_frontend(hass: HomeAssistant) -> None:
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), True)]
    )
    frontend.add_extra_js_url(hass, CARD_URL)
