"""Checking and cleaning a floor plan sent by the phone app (RoomPlan, converted on the phone)."""

from __future__ import annotations

import math
import re
from typing import Any

from homeassistant.util import slugify

from .const import LISTS, MAX_ITEMS, MAX_NAME, MAX_ROOMS


class PlanError(ValueError):
    """The plan is not in the expected form."""


def floor_id(name: str) -> str:
    """Stable id from a floor name ("Parter" -> "parter")."""
    fid = slugify(name.strip())[:32] if name and name.strip() else ""
    if not fid or fid == "unknown":
        raise PlanError("numele etajului lipsește")
    return fid


def valid_floor_id(fid: str) -> bool:
    return bool(re.fullmatch(r"[a-z0-9_]{1,32}", fid or ""))


def clean_name(name: Any, default: str = "") -> str:
    text = str(name if name is not None else default).strip()
    text = re.sub(r"[\x00-\x1f<>]", "", text)
    return text[:MAX_NAME]


def _nums(value: Any, count: int, what: str) -> list[float]:
    if not isinstance(value, list) or len(value) != count:
        raise PlanError(f"{what}: trebuie {count} numere")
    out = []
    for v in value:
        if isinstance(v, bool) or not isinstance(v, int | float) or not math.isfinite(v):
            raise PlanError(f"{what}: valoare care nu e număr")
        if abs(v) > 1000:
            raise PlanError(f"{what}: valoare prea mare ({v})")
        out.append(round(float(v), 4))
    return out


def _points(value: Any, what: str) -> list[list[float]]:
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > 200:
        raise PlanError(f"{what}: listă de puncte greșită")
    return [_nums(p, 3, what) for p in value]


def clean_plan(raw: Any) -> dict[str, Any]:
    """Return a clean copy of the plan or raise PlanError."""
    if not isinstance(raw, dict):
        raise PlanError("planul trebuie să fie un obiect JSON")
    if raw.get("v") != 1:
        raise PlanError("versiune de plan necunoscută")
    plan: dict[str, Any] = {"v": 1}
    total = 0
    for key in LISTS:
        items = raw.get(key) or []
        if not isinstance(items, list):
            raise PlanError(f"{key}: trebuie listă")
        total += len(items)
        if total > MAX_ITEMS:
            raise PlanError("prea multe elemente în plan")
        out = []
        for i, item in enumerate(items):
            if not isinstance(item, dict):
                raise PlanError(f"{key}[{i}]: trebuie obiect")
            what = f"{key}[{i}]"
            el: dict[str, Any] = {}
            if key == "podele":
                el["pc"] = _points(item.get("pc"), what)
                if len(el["pc"]) < 3:
                    raise PlanError(f"{what}: podeaua are nevoie de cel puțin 3 colțuri")
            else:
                el["t"] = _nums(item.get("t"), 16, what)
                el["d"] = _nums(item.get("d"), 3, what)
            if key in ("obiecte", "recunoscute"):
                el["c"] = re.sub(r"[^a-zA-Z_]", "", str(item.get("c") or "obiect"))[:30] or "obiect"
                attrs = item.get("a")
                if isinstance(attrs, list):
                    # RoomPlan attributes: dining / stool / swivel, star, coffee, circularElliptic, lShaped, cabinet, shelf…
                    el["a"] = [
                        re.sub(r"[^a-zA-Z]", "", str(x))[:30]
                        for x in attrs[:8]
                        if isinstance(x, str)
                    ]
            if key != "podele" and item.get("q") in (0, 1, 2):
                el["q"] = item["q"]
            if key == "pereti" and isinstance(item.get("pc"), list) and 3 <= len(item["pc"]) <= 60:
                # the real outline of the wall in its own x / y (sloped attic walls)
                el["pc"] = [_nums(p, 2, what) for p in item["pc"]]
            if key == "recunoscute" and isinstance(item.get("bal"), list):
                # stair opening: edges with a railing seen by LiDAR (0 = -x, 1 = +x, 2 = -z, 3 = +z)
                el["bal"] = sorted({int(b) for b in item["bal"] if isinstance(b, int) and 0 <= b <= 3})
            if key == "recunoscute" and item.get("det") == 1:
                el["det"] = 1  # found by the YOLO detector (box measured with LiDAR)
            if key == "recunoscute" and isinstance(item.get("n"), int) and not isinstance(item.get("n"), bool):
                # how many distinct moments the phone saw it
                el["n"] = max(0, min(item["n"], 9999))
            if key == "usi" and item.get("deschisa") is True:
                el["deschisa"] = True
            if key == "usi":
                # seen by LiDAR on the open leaf: side it opens to (±1 along the door's z), hinge side (±1 along x), leaf width
                for k in ("sens", "balama"):
                    if item.get(k) in (-1, 1):
                        el[k] = item[k]
                f = item.get("foaie")
                if isinstance(f, int | float) and not isinstance(f, bool) and 0.4 <= f <= 1.5:
                    el["foaie"] = round(float(f), 3)
            out.append(el)
        plan[key] = out
    rooms = raw.get("camere") or []
    if not isinstance(rooms, list) or len(rooms) > MAX_ROOMS:
        raise PlanError("camere: listă greșită")
    plan["camere"] = []
    for i, room in enumerate(rooms):
        if not isinstance(room, dict):
            raise PlanError(f"camere[{i}]: trebuie obiect")
        plan["camere"].append(
            {
                "nume": clean_name(room.get("nume"), f"Camera {i + 1}") or f"Camera {i + 1}",
                "c": _nums(room.get("c"), 3, f"camere[{i}]"),
            }
        )
    diag = raw.get("diag")
    if isinstance(diag, dict):
        # what the phone saw (mesh pieces, classified faces): small numbers only, for checking the detection
        def simple(v: Any, depth: int = 0) -> Any:
            if isinstance(v, bool) or v is None:
                return v
            if isinstance(v, int | float):
                return v if math.isfinite(v) else None
            if isinstance(v, str):
                return clean_name(v)
            if isinstance(v, list) and depth < 3:
                return [simple(x, depth + 1) for x in v[:MAX_ROOMS]]
            if isinstance(v, dict) and depth < 3:
                return {clean_name(k)[:20]: simple(x, depth + 1) for k, x in list(v.items())[:20]}
            return None

        plan["diag"] = simple(diag)
    if not plan["pereti"] and not plan["podele"]:
        raise PlanError("planul nu are nici pereți, nici podea")
    return plan


_VELUX = re.compile(r"v:-?\d{1,4}:-?1")
_DOOR_FLAGS = re.compile(r"u:(inv|bal|geam)(,(inv|bal|geam)){0,2}")
_CORR_KEY = re.compile(
    r"(pereti|usi|ferestre|deschideri|obiecte|geamuri_acoperis|dulapuri|recunoscute):\d{1,4}"
)


_OBJ_PART = re.compile(r"c:[a-zA-Z]{1,20}|m:-?\d{1,5},-?\d{1,5}|intors")
_NEW_KEY = re.compile(r"nou:\d{1,3}")
_NEW_VALUE = re.compile(r"o:[a-zA-Z]{1,20}:-?\d{1,5},-?\d{1,5},-?\d{1,5},-?\d{1,3}")


def _object_value(value: str) -> bool:
    """Furniture: "sters", or parts joined by ";" — c:<kind>, m:<x>,<z> (moved, cm), intors (turned around)."""
    if value == "sters":
        return True
    parts = value.split(";")
    kinds = [p[:2] if p != "intors" else p for p in parts]
    return (
        0 < len(parts) <= 3
        and all(_OBJ_PART.fullmatch(p) for p in parts)
        and len(set(kinds)) == len(kinds)
    )


def clean_corrections(raw: Any, plan: dict[str, Any]) -> dict[str, str]:
    """Corrections made in the card: {"pereti:15": "grinda", ...}; keys must point at elements of the plan.

    "nou:<n>" keys are objects added in the card: "o:<kind>:<x>,<y>,<z>,<angle>" (cm, degrees).
    """
    if not isinstance(raw, dict) or len(raw) > 500:
        raise PlanError("corecturi greșite")
    out: dict[str, str] = {}
    for key, value in raw.items():
        if not isinstance(key, str) or not isinstance(value, str):
            raise PlanError(f"corectură greșită: {key}")
        if _NEW_KEY.fullmatch(key):
            if not _NEW_VALUE.fullmatch(value):
                raise PlanError(f"obiect adăugat greșit: {key}")
            out[key] = value
            continue
        if not _CORR_KEY.fullmatch(key):
            raise PlanError(f"corectură greșită: {key}")
        lista, idx = key.split(":")
        if int(idx) >= len(plan.get(lista) or []):
            raise PlanError(f"nu există elementul {key}")
        ok = {
            "pereti": value in ("grinda", "sters") or _VELUX.fullmatch(value) is not None,
            "usi": value
            in ("fereastra", "gol", "sters", "deschide_invers", "balama_invers", "ambele_invers")
            or _DOOR_FLAGS.fullmatch(value) is not None,
            "ferestre": value in ("usa", "gol", "sters"),
            "deschideri": value in ("usa", "fereastra", "sters"),
            "obiecte": _object_value(value),
            "recunoscute": _object_value(value),
            "geamuri_acoperis": value == "sters",
            "dulapuri": value == "sters",
        }.get(lista, False)
        if not ok:
            raise PlanError(f"{key} nu poate fi {value}")
        out[key] = value
    return out
