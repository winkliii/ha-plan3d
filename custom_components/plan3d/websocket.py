"""Websocket commands used by the dashboard card."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import APP_SCHEME, DOMAIN, SIGNAL_CHANGED, UPLOAD_URL
from .plan import PlanError, clean_corrections, clean_name, floor_id, valid_floor_id


@callback
def async_register(hass: HomeAssistant) -> None:
    for cmd in (ws_floors, ws_plan, ws_code, ws_delete, ws_corrections, ws_subscribe):
        websocket_api.async_register_command(hass, cmd)


@websocket_api.websocket_command({vol.Required("type"): "plan3d/etaje"})
@callback
def ws_floors(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    connection.send_result(msg["id"], {"etaje": hass.data[DOMAIN].floor_list()})


@websocket_api.websocket_command({vol.Required("type"): "plan3d/plan", vol.Required("etaj"): str})
@websocket_api.async_response
async def ws_plan(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    if not valid_floor_id(msg["etaj"]):
        connection.send_error(msg["id"], "invalid_format", "Etaj greșit")
        return
    plan = await hass.data[DOMAIN].async_plan(msg["etaj"])
    if plan is None:
        connection.send_error(msg["id"], "not_found", "Etajul nu există")
        return
    connection.send_result(msg["id"], {"plan": plan})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plan3d/cod",
        vol.Required("nume"): str,
        vol.Optional("etaj"): str,
    }
)
@websocket_api.require_admin
@callback
def ws_code(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """A one-time code for one floor; the card puts it in the link that opens the phone app."""
    name = clean_name(msg["nume"])
    try:
        fid = msg.get("etaj") or floor_id(name)
    except PlanError as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    if not valid_floor_id(fid) or not name:
        connection.send_error(msg["id"], "invalid_format", "Nume de etaj greșit")
        return
    info = hass.data[DOMAIN].new_code(fid, name, connection.user.id)
    connection.send_result(
        msg["id"],
        {
            "cod": info["cod"],
            "etaj": fid,
            "nume": name,
            "expira": info["expira"],
            "cale": UPLOAD_URL.format(cod=info["cod"]),
            "schema": APP_SCHEME,
        },
    )


@websocket_api.websocket_command({vol.Required("type"): "plan3d/sterge", vol.Required("etaj"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    ok = await hass.data[DOMAIN].async_delete(msg["etaj"])
    if not ok:
        connection.send_error(msg["id"], "not_found", "Etajul nu există")
        return
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plan3d/corectii",
        vol.Required("etaj"): str,
        vol.Required("corectii"): dict,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_corrections(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Save what the user corrected on the plan (a beam marked as such, a window that is a door, ...)."""
    data = hass.data[DOMAIN]
    plan = await data.async_plan(msg["etaj"]) if valid_floor_id(msg["etaj"]) else None
    if plan is None:
        connection.send_error(msg["id"], "not_found", "Etajul nu există")
        return
    try:
        corrections = clean_corrections(msg["corectii"], plan)
    except PlanError as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    await data.async_save_corrections(msg["etaj"], corrections)
    connection.send_result(msg["id"], {"corectii": corrections})


@websocket_api.websocket_command({vol.Required("type"): "plan3d/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Tell the card when a floor arrives from the phone, so it redraws by itself."""

    @callback
    def changed(fid: str) -> None:
        payload: dict[str, Any] = {"etaj": fid, "etaje": hass.data[DOMAIN].floor_list()}
        connection.send_message(websocket_api.event_message(msg["id"], payload))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_CHANGED, changed)
    connection.send_result(msg["id"])
