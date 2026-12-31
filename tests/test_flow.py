"""Card ↔ integration ↔ phone app."""

from __future__ import annotations

import time

from homeassistant import config_entries
from homeassistant.data_entry_flow import FlowResultType

from custom_components.plan3d.const import DOMAIN
from custom_components.plan3d.frontend import CARD_URL, STATIC_URL

from .conftest import sample_plan


async def test_config_flow_once(hass):
    r = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert r["type"] is FlowResultType.FORM
    r = await hass.config_entries.flow.async_configure(r["flow_id"], {})
    assert r["type"] is FlowResultType.CREATE_ENTRY
    r = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert r["type"] is FlowResultType.ABORT


async def test_card_and_library_are_served(hass, hass_client, setup_plan3d):
    from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL

    assert CARD_URL in hass.data[DATA_EXTRA_MODULE_URL].urls
    client = await hass_client()
    for name, text in (
        ("plan3d-card.js", "plan3d-card"),
        ("plan3d-three.js", "WebGLRenderer"),
        ("deschide.html", "plan3d://scan"),
        ("plan3d-desen.js", "deseneazaPlan"),
    ):
        resp = await client.get(f"{STATIC_URL}/{name}")
        assert resp.status == 200
        assert text in await resp.text()


async def test_scan_upload_and_card_update(hass, hass_ws_client, hass_client_no_auth, setup_plan3d):
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "plan3d/subscribe"})
    assert (await ws.receive_json())["success"]

    await ws.send_json({"id": 2, "type": "plan3d/cod", "nume": "Parter"})
    r = await ws.receive_json()
    assert r["success"]
    cod = r["result"]["cod"]
    assert r["result"]["etaj"] == "parter"
    assert r["result"]["cale"] == f"/api/plan3d/primeste/{cod}"

    client = await hass_client_no_auth()
    resp = await client.get(f"/api/plan3d/primeste/{cod}")
    assert resp.status == 200 and (await resp.json())["nume"] == "Parter"

    resp = await client.post(
        f"/api/plan3d/primeste/{cod}", json={"nume": "Parter", "plan": sample_plan()}
    )
    assert resp.status == 200, await resp.text()
    assert (await resp.json())["camere"] == 1

    ev = await ws.receive_json()
    assert ev["id"] == 1 and ev["event"]["etaj"] == "parter"
    assert ev["event"]["etaje"][0]["nume"] == "Parter"

    # the code works only once
    resp = await client.post(
        f"/api/plan3d/primeste/{cod}", json={"nume": "Parter", "plan": sample_plan()}
    )
    assert resp.status == 403

    await ws.send_json({"id": 3, "type": "plan3d/etaje"})
    r = await ws.receive_json()
    assert [e["id"] for e in r["result"]["etaje"]] == ["parter"]
    await ws.send_json({"id": 4, "type": "plan3d/plan", "etaj": "parter"})
    r = await ws.receive_json()
    assert r["result"]["plan"]["camere"][0]["nume"] == "Living"

    await ws.send_json({"id": 5, "type": "plan3d/sterge", "etaj": "parter"})
    got = {(x := await ws.receive_json())["id"]: x for _ in range(2)}
    assert got[5]["success"] and got[1]["event"]["etaje"] == []
    await ws.send_json({"id": 6, "type": "plan3d/plan", "etaj": "parter"})
    assert not (await ws.receive_json())["success"]


async def test_bad_upload_keeps_the_code(hass, hass_ws_client, hass_client_no_auth, setup_plan3d):
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "plan3d/cod", "nume": "Etaj"})
    cod = (await ws.receive_json())["result"]["cod"]
    client = await hass_client_no_auth()
    resp = await client.post(f"/api/plan3d/primeste/{cod}", json={"plan": {"v": 1}})
    assert resp.status == 400
    resp = await client.post(f"/api/plan3d/primeste/{cod}", data=b"not json")
    assert resp.status == 400
    resp = await client.post(f"/api/plan3d/primeste/{cod}", json={"plan": sample_plan()})
    assert resp.status == 200


async def test_wrong_or_expired_code(
    hass, hass_ws_client, hass_client_no_auth, setup_plan3d, freezer
):
    client = await hass_client_no_auth()
    resp = await client.post("/api/plan3d/primeste/nimic", json={"plan": sample_plan()})
    assert resp.status == 403
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "plan3d/cod", "nume": "Pod"})
    cod = (await ws.receive_json())["result"]["cod"]
    freezer.move_to(time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + 3700)))
    resp = await client.post(f"/api/plan3d/primeste/{cod}", json={"plan": sample_plan()})
    assert resp.status == 403


async def test_code_needs_admin(hass, hass_ws_client, hass_admin_user, setup_plan3d):
    hass_admin_user.groups = []
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "plan3d/cod", "nume": "Parter"})
    r = await ws.receive_json()
    assert not r["success"] and r["error"]["code"] == "unauthorized"
    await ws.send_json({"id": 2, "type": "plan3d/etaje"})
    assert (await ws.receive_json())["success"]


async def test_plan_survives_restart(hass, hass_ws_client, hass_client_no_auth, setup_plan3d):
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "plan3d/cod", "nume": "Parter"})
    cod = (await ws.receive_json())["result"]["cod"]
    client = await hass_client_no_auth()
    assert (
        await client.post(f"/api/plan3d/primeste/{cod}", json={"plan": sample_plan()})
    ).status == 200
    await hass.config_entries.async_reload(setup_plan3d.entry_id)
    await hass.async_block_till_done()
    assert [f["id"] for f in hass.data[DOMAIN].floor_list()] == ["parter"]
    assert (await hass.data[DOMAIN].async_plan("parter"))["pereti"]


async def test_corrections_saved_and_dropped_by_new_scan(
    hass, hass_ws_client, hass_client_no_auth, setup_plan3d
):
    data = hass.data["plan3d"]
    await data.async_save("parter", "Parter", sample_plan())
    ws = await hass_ws_client(hass)
    good = {
        "pereti:1": "grinda",
        "pereti:0": "v:-35:1",
        "ferestre:0": "usa",
        "obiecte:0": "c:radiator",
        "usi:0": "ambele_invers",
    }
    await ws.send_json({"id": 1, "type": "plan3d/corectii", "etaj": "parter", "corectii": good})
    res = await ws.receive_json()
    assert res["success"], res
    plan = await data.async_plan("parter")
    assert plan["corectii"] == good
    for i, bad in enumerate(
        (
            {"pereti:9": "grinda"},  # no such wall
            {"usi:0": "grinda"},  # only walls are beams
            {"pereti:0": "usa"},
            {"ferestre:0": "c:radiator"},
            {"obiecte:0": "<script>"},
            {"altceva:0": "sters"},
            {"usi:0": "v:10:1"},  # a roof window sits on a wall
            {"pereti:0": "balama_invers"},
            {"pereti:0": "v:10:2"},
            {"pereti:0": "intors"},
            {"obiecte:0": "c:sink;c:bed"},
            {"obiecte:0": "m:1,2;grinda"},
            {"nou:0": "o:radiator:1,2,3"},
            {"nou:x": "o:radiator:1,2,3,4"},
        ),
        start=2,
    ):
        await ws.send_json({"id": i, "type": "plan3d/corectii", "etaj": "parter", "corectii": bad})
        res = await ws.receive_json()
        assert not res["success"], bad
    await ws.send_json({"id": 20, "type": "plan3d/corectii", "etaj": "nu_exista", "corectii": {}})
    assert (await ws.receive_json())["error"]["code"] == "not_found"
    # a new scan from the phone replaces the plan and drops the corrections
    await ws.send_json({"id": 21, "type": "plan3d/cod", "nume": "Parter", "etaj": "parter"})
    cod = (await ws.receive_json())["result"]["cod"]
    client = await hass_client_no_auth()
    resp = await client.post(
        f"/api/plan3d/primeste/{cod}", json={"nume": "Parter", "plan": sample_plan()}
    )
    assert resp.status == 200
    assert "corectii" not in await data.async_plan("parter")
