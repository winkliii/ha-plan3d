"""Cleaning the plan sent by the phone."""

from __future__ import annotations

import pytest

from custom_components.plan3d.plan import PlanError, clean_corrections, clean_plan, floor_id

from .conftest import sample_plan


def test_clean_keeps_the_plan():
    plan = clean_plan(sample_plan())
    assert len(plan["pereti"]) == 2
    assert plan["usi"][0]["deschisa"] is True
    assert plan["obiecte"][0]["c"] == "table"
    assert plan["camere"] == [{"nume": "Living", "c": [0.0, 0.0, 0.0]}]


@pytest.mark.parametrize(
    "change",
    [
        lambda p: p.update(v=2),
        lambda p: p["pereti"][0].update(t=[1, 2, 3]),
        lambda p: p["pereti"][0].update(d=[1, "x", 2]),
        lambda p: p["pereti"][0].update(d=[1, float("nan"), 2]),
        lambda p: p["pereti"][0].update(d=[1, 5000, 2]),
        lambda p: p["podele"][0].update(pc=[[0, 0, 0]]),
        lambda p: p.update(pereti=[], podele=[]),
        lambda p: p.update(pereti=[{"t": [0] * 16, "d": [1, 1, 0]}] * 6000),
        lambda p: p.update(camere="x"),
    ],
)
def test_bad_plans_are_refused(change):
    plan = sample_plan()
    change(plan)
    with pytest.raises(PlanError):
        clean_plan(plan)


def test_names_are_cleaned():
    plan = sample_plan()
    plan["camere"][0]["nume"] = "<script>Living</script>" + "x" * 100
    plan["obiecte"][0]["c"] = "ta<b>le!"
    clean = clean_plan(plan)
    assert "<" not in clean["camere"][0]["nume"] and len(clean["camere"][0]["nume"]) <= 60
    assert clean["obiecte"][0]["c"] == "table"


def test_floor_id():
    assert floor_id("Etaj 1") == "etaj_1"
    assert floor_id("Mansardă") == "mansarda"
    with pytest.raises(PlanError):
        floor_id("  ")


def test_diag_kept():
    from custom_components.plan3d.plan import clean_plan

    plan = sample_plan()
    plan["diag"] = {
        "app": "0.2.1",
        "camere": [{"plase": 12, "clasificate": 12, "geam": 3, "x": float("nan")}],
    }
    out = clean_plan(plan)
    assert out["diag"]["camere"][0]["plase"] == 12
    assert out["diag"]["camere"][0]["x"] is None


def test_recognised_kept() -> None:
    raw = {
        "v": 1,
        "pereti": [{"t": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], "d": [3, 2.5, 0.2]}],
        "recunoscute": [
            {"c": "thermostat", "t": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0.3, 0.1, 1], "d": [0.09, 0.09, 0.03], "q": 1, "n": 5},
            {"c": "<b>", "t": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], "d": [1, 1, 1], "n": True},
        ],
    }
    plan = clean_plan(raw)
    assert plan["recunoscute"][0]["c"] == "thermostat"
    assert plan["recunoscute"][0]["n"] == 5
    assert plan["recunoscute"][1]["c"] == "b"
    assert "n" not in plan["recunoscute"][1]
    assert clean_corrections({"recunoscute:0": "sters", "recunoscute:1": "c:radiator"}, plan)


def test_stair_opening_railing_kept():
    """The railing edges of a measured stair opening survive cleaning; bad values are dropped."""
    from custom_components.plan3d.plan import clean_plan

    t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    p = clean_plan({"v": 1, "pereti": [{"t": t, "d": [3, 2.5, 0.1]}],
                    "recunoscute": [{"c": "golscara", "t": t, "d": [1, 0.9, 2.4], "bal": [0, 2, 7, "x", 2]}]})
    assert p["recunoscute"][0]["bal"] == [0, 2]
