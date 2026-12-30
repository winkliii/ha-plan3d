"""Plan 3D: the floor plan scanned with the iPhone LiDAR (RoomPlan), drawn in a dashboard card."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    from .frontend import async_setup_frontend  # noqa: PLC0415
    from .http import Plan3dUploadView  # noqa: PLC0415
    from .store import Plan3dData  # noqa: PLC0415
    from .websocket import async_register  # noqa: PLC0415

    flags = hass.data.setdefault(f"{DOMAIN}_once", {})
    data = Plan3dData(hass)
    await data.async_load()
    hass.data[DOMAIN] = data
    # Views, commands and static paths cannot be removed again: register them once per start.
    if not flags.get("done"):
        flags["done"] = True
        hass.http.register_view(Plan3dUploadView())
        async_register(hass)
        await async_setup_frontend(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return True
