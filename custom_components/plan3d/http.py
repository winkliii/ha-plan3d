"""The upload the phone app makes, authorised by the one-time code from the card link."""

from __future__ import annotations

import json
import logging
from http import HTTPStatus

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN, MAX_BODY, UPLOAD_URL
from .plan import PlanError, clean_name, clean_plan

_LOGGER = logging.getLogger(__name__)


class Plan3dUploadView(HomeAssistantView):
    """POST /api/plan3d/primeste/{cod} with the plan JSON."""

    url = UPLOAD_URL
    name = "api:plan3d:primeste"
    requires_auth = False  # the code in the URL is the authorisation

    async def get(self, request: web.Request, cod: str) -> web.Response:
        """Let the app check the code before scanning (no plan is sent)."""
        hass: HomeAssistant = request.app["hass"]
        info = _data(hass).check_code(cod)
        if info is None:
            return self.json_message("Codul nu mai e valabil", HTTPStatus.FORBIDDEN)
        return self.json(
            {"ok": True, "etaj": info["etaj"], "nume": info["nume"], "expira": info["expira"]}
        )

    async def post(self, request: web.Request, cod: str) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        data = _data(hass)
        info = data.check_code(cod)
        if info is None:
            return self.json_message("Codul nu mai e valabil", HTTPStatus.FORBIDDEN)
        if request.content_length and request.content_length > MAX_BODY:
            return self.json_message("Planul e prea mare", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        body = await request.read()
        if len(body) > MAX_BODY:
            return self.json_message("Planul e prea mare", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        try:
            payload = json.loads(body)
            plan = clean_plan(payload.get("plan") if isinstance(payload, dict) else None)
        except (ValueError, PlanError) as err:
            return self.json_message(f"Plan respins: {err}", HTTPStatus.BAD_REQUEST)
        name = clean_name(payload.get("nume"), info["nume"]) or info["nume"]
        # The floor is the one in the code: a phone cannot write over another floor.
        floor = await data.async_save(info["etaj"], name, plan)
        data.use_code(cod)
        _LOGGER.info("Plan 3D: etajul %s primit (%s camere)", floor["id"], floor["camere"])
        return self.json({"ok": True, "etaj": floor["id"], "camere": floor["camere"]})


def _data(hass: HomeAssistant):
    return hass.data[DOMAIN]
