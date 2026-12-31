"""Constants for Plan 3D."""

from __future__ import annotations

DOMAIN = "plan3d"
VERSION = "0.2.16"

STORAGE_VERSION = 1
STORAGE_KEY = DOMAIN

# One-time upload code: the phone app gets it in the link from the dashboard card.
CODE_TTL = 3600
CODE_MAX_ACTIVE = 20

UPLOAD_URL = "/api/plan3d/primeste/{cod}"
SIGNAL_CHANGED = f"{DOMAIN}_changed"
APP_SCHEME = "plan3d"

# Limits for an uploaded plan (a whole floor from RoomPlan is a few hundred items).
MAX_ITEMS = 5000
MAX_ROOMS = 200
MAX_NAME = 60
MAX_BODY = 8 * 1024 * 1024

LISTS = (
    "pereti",
    "usi",
    "ferestre",
    "deschideri",
    "obiecte",
    "podele",
    "geamuri_acoperis",
    "dulapuri",
    "recunoscute",
)
