"""Where the floors live: one storage file for the list, one per floor for the plan."""

from __future__ import annotations

import secrets
import time
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store

from .const import CODE_MAX_ACTIVE, CODE_TTL, SIGNAL_CHANGED, STORAGE_KEY, STORAGE_VERSION


class Plan3dData:
    """Floors, their plans and the one-time upload codes."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._index = Store[dict[str, Any]](hass, STORAGE_VERSION, STORAGE_KEY)
        self.floors: dict[str, dict[str, Any]] = {}
        self._codes: dict[str, dict[str, Any]] = {}

    async def async_load(self) -> None:
        data = await self._index.async_load() or {}
        self.floors = data.get("etaje", {})

    def _plan_store(self, fid: str) -> Store[dict[str, Any]]:
        return Store(self.hass, STORAGE_VERSION, f"{STORAGE_KEY}.{fid}")

    def floor_list(self) -> list[dict[str, Any]]:
        out = [{"id": fid, **info} for fid, info in self.floors.items()]
        return sorted(out, key=lambda f: (f.get("ordine", 0), f["nume"].lower()))

    async def async_plan(self, fid: str) -> dict[str, Any] | None:
        if fid not in self.floors:
            return None
        return await self._plan_store(fid).async_load()

    async def async_save(self, fid: str, name: str, plan: dict[str, Any]) -> dict[str, Any]:
        await self._plan_store(fid).async_save(plan)
        old = self.floors.get(fid, {})
        self.floors[fid] = {
            "nume": name,
            "actualizat": time.time(),
            "camere": len(plan.get("camere", [])),
            "pereti": len(plan.get("pereti", [])),
            "ordine": old.get("ordine", len(self.floors)),
        }
        await self._index.async_save({"etaje": self.floors})
        async_dispatcher_send(self.hass, SIGNAL_CHANGED, fid)
        return {"id": fid, **self.floors[fid]}

    async def async_save_corrections(self, fid: str, corrections: dict[str, str]) -> None:
        """Keep the card's corrections with the plan (a new scan replaces the plan and drops them)."""
        plan = await self.async_plan(fid)
        if plan is None:
            raise KeyError(fid)
        plan["corectii"] = corrections
        await self._plan_store(fid).async_save(plan)
        async_dispatcher_send(self.hass, SIGNAL_CHANGED, fid)

    async def async_delete(self, fid: str) -> bool:
        if fid not in self.floors:
            return False
        del self.floors[fid]
        await self._plan_store(fid).async_remove()
        await self._index.async_save({"etaje": self.floors})
        async_dispatcher_send(self.hass, SIGNAL_CHANGED, fid)
        return True

    @callback
    def new_code(self, fid: str, name: str, user_id: str | None) -> dict[str, Any]:
        self._drop_expired()
        if len(self._codes) >= CODE_MAX_ACTIVE:
            oldest = min(self._codes, key=lambda c: self._codes[c]["expira"])
            del self._codes[oldest]
        code = secrets.token_urlsafe(24)
        self._codes[code] = {
            "etaj": fid,
            "nume": name,
            "user_id": user_id,
            "expira": time.time() + CODE_TTL,
        }
        return {"cod": code, **self._codes[code]}

    @callback
    def check_code(self, code: str) -> dict[str, Any] | None:
        self._drop_expired()
        info = self._codes.get(code or "")
        if info is None:
            return None
        return dict(info)

    @callback
    def use_code(self, code: str) -> None:
        self._codes.pop(code, None)

    @callback
    def _drop_expired(self) -> None:
        now = time.time()
        for code in [c for c, i in self._codes.items() if i["expira"] < now]:
            del self._codes[code]
