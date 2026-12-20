"""API tests for 《云上花巫》 Cloudbloom Witch — exercises API_SPEC.md.

Usage:  python tools/test_api.py
Uses a throw-away SQLite DB (CLOUDBLOOM_DB env var), never touches cloudbloom.db.
Growth/moisture expectations are computed independently through GardenCore.tick /
harvest_price, so the test verifies the Flask service really delegates to core.
"""
import copy
import os
import sys
import tempfile
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

TMPDIR = Path(tempfile.mkdtemp(prefix="cbw_api_test_"))
os.environ["CLOUDBLOOM_DB"] = str(TMPDIR / "test.db")

import app as app_module  # noqa: E402
import game  # noqa: E402
from garden_core import (  # noqa: E402
    GardenCore, WX_SUN, WX_WIND, WX_GLOW, WX_RAIN, WX_SNOW, WX_STAR, WX_AURORA,
    EV_GREW, EV_BLOOM, EV_THIRSTY, ST_SEED, ST_SPROUT, ST_BUD, ST_BLOOM, Q_GOOD,
)

client = app_module.app.test_client()
core = GardenCore()
checks = 0
SEED = 20261219  # same seed as tools/test_core.py; day1 sun, day2 star on island 0


def ok(cond, msg):
    global checks
    checks += 1
    if not cond:
        sys.exit(f"FAIL: {msg}")


def POST(path, body=None):
    r = client.post(path, json=body if body is not None else {})
    return r.status_code, r.get_json()


def GET(path):
    r = client.get(path)
    return r.status_code, r.get_json()


def err(j):
    return (j.get("error") or {}).get("code")


def expect_tick(flower, stage, growth, moisture, tstate, weather, mulch=0):
    """Independent oracle: the C core tick for a single bed with watered=0."""
    return core.tick(0, weather, [{
        "flower": flower, "stage": stage, "growth": growth,
        "moisture": moisture, "watered": 0, "tstate": tstate,
    }], mulch=mulch)[0]


def check_bed(api_bed, exp, msg):
    ok(api_bed["stage"] == exp["stage"], f"{msg}: stage {api_bed['stage']} != {exp['stage']}")
    ok(abs(api_bed["growth"] - round(exp["growth"], 2)) < 1e-9, f"{msg}: growth {api_bed['growth']} != {exp['growth']}")
    ok(abs(api_bed["moisture"] - round(exp["moisture"], 2)) < 1e-9, f"{msg}: moisture {api_bed['moisture']} != {exp['moisture']}")
    ok(api_bed["tstate"] == exp["tstate"], f"{msg}: tstate {api_bed['tstate']} != {exp['tstate']}")


def find_seed(*conds):
    for s in range(1, 500000):
        if all(core.weather_for(s, i, d) == t for i, d, t in conds):
            return s
    raise RuntimeError(f"no seed for {conds}")


def new_game(seed=SEED, slot=1):
    st, j = POST("/api/save", {"action": "new", "slot": slot, "seed": seed})
    assert st == 200 and j["ok"], (st, j)
    return j


def import_doc(doc, slot=1):
    st, j = POST("/api/save", {"action": "import", "slot": slot, "data": doc})
    assert st == 200 and j["ok"], (st, j)
    return j


# ===========================================================================
print("== C1: health / NO_GAME / routing ==")
st, j = GET("/api/health")
ok(st == 200 and j["ok"] and j["version"] == 1 and j["core_version"] == 2, f"health {j}")

for path in ("/api/state", "/api/almanac", "/api/shop"):
    st, j = GET(path)
    ok(st == 404 and err(j) == "NO_GAME", f"{path} without game -> NO_GAME ({st}, {j})")
st, j = POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
ok(st == 404 and err(j) == "NO_GAME", "mutate without game -> NO_GAME")
st, j = GET("/api/save")
ok(st == 200 and j["ok"] and j["active_slot"] is None and len(j["slots"]) == 7, f"fresh save list {j}")
ok(all(s == {"slot": i + 1, "exists": False} for i, s in enumerate(j["slots"])), "fresh slots all empty")
st, j = GET("/api/nope")
ok(st == 404 and err(j) == "NOT_FOUND", f"unknown route -> NOT_FOUND ({st}, {j})")
st, j = GET("/api/plant")
ok(st == 405 and j["ok"] is False, f"wrong method -> JSON error ({st})")

# ===========================================================================
print("== C2: new game, state, almanac, shop (initial) ==")
j = new_game()
ok(j["result"] == {"slot": 1, "max_slot": 7}, f"new result {j['result']}")
s = j["state"]
ok(s["version"] == 1 and s["slot"] == 1 and s["seed"] == SEED and s["day"] == 1, "state header")
ok(s["coins"] == 40 and s["magic"] == 3 and s["magic_max"] == 3, "state resources")
ok(s["can_level"] == 0 and s["water_left"] == 3 and s["water_max"] == 3 and s["bell"] == 0, "state water/bell")
ok(s["story_complete"] is False and s["unlocked_islands"] == [0], "state progress")
ok(len(s["islands"]) == 7 and all(len(isl["beds"]) == 6 and all(b is None for b in isl["beds"]) for isl in s["islands"]), "7 islands x 6 empty beds")
i0 = s["islands"][0]
ok(i0["name"] == "晓雾岛" and i0["unlocked"] is True and i0["goal"] == 3, "island 0 meta")
ok(i0["weather"] == core.weather_for(SEED, 0, 1) and i0["weather_natural"] == i0["weather"] and i0["weather_overridden"] is False, "island 0 weather")
ok(i0["spell"] == {"id": 0, "name": "唤晴术", "unlocked": True} and i0["collectible"] == "dew" and i0["collectible_name"] == "露水", "island 0 spell/collectible")
ok(all(not s["islands"][i]["unlocked"] and not s["islands"][i]["spell"]["unlocked"] for i in range(1, 7)), "islands 1-6 locked")
ok(s["inventory"]["seeds"] == [2, 3, 2] + [0] * 18, "starter seeds")
ok(s["inventory"]["flowers"] == [0] * 21 and s["inventory"]["essences"] == [0] * 7, "empty flowers/essences")
ok(s["inventory"]["collectibles"] == {"dew": 0, "cloud": 0, "star": 0, "snow": 0}, "empty collectibles")
ok(s["almanac"] == {"seen_count": 0, "total": 21, "complete": False}, "almanac summary")
ok(s["stats"] == {"total_harvests": 0, "total_coins_earned": 0, "brews": 0, "gifts": 0}, "stats zero")

st, j = GET("/api/state")
ok(st == 200 and j["state"] == s, "GET state equals POST state")

st, j = GET("/api/almanac")
a = j["almanac"]
ok(st == 200 and a["total"] == 21 and a["seen_count"] == 0 and a["complete"] is False, "almanac totals")
ok(a["hydrangea_colors"] == {"blue": False, "purple": False, "pink": False}, "hydrangea colors initial")
ok(len(a["islands"]) == 7 and all(len(isl["flowers"]) == 3 for isl in a["islands"]), "almanac 7x3")
f0 = a["islands"][0]["flowers"][0]
ok(f0["id"] == 0 and f0["name"] == "向日葵" and f0["is_star"] is True and f0["traits"] == ["★"], f"almanac sunflower {f0}")
ok(f0["price"] == 24 and f0["grow_days"] == 4 and f0["water_need"] == 55 and f0["like_wx"] == 0 and f0["flags"] == 1, "sunflower stats from core")
ok(f0["seen"] is False and f0["best_quality"] is None and f0["assets"] == {"default": "img/flowers/sunflower.webp"}, "sunflower unseen/assets")
f9 = a["islands"][3]["flowers"][0]
ok(f9["name"] == "绣球" and f9["assets"] == {
    "blue": "img/flowers/hydrangea_blue.webp",
    "purple": "img/flowers/hydrangea_purple.webp",
    "pink": "img/flowers/hydrangea_pink.webp",
}, f"hydrangea assets {f9['assets']}")
ok(set(f9["traits"]) == {"★", "雨变色"}, f"hydrangea traits {f9['traits']}")
# 2026-12-20 续改：花事簿卡片带金币 / 解锁 / 买种 / 库存 字段
ok(a["coins"] == 40 and a["islands"][0]["unlocked"] is True and all(a["islands"][i]["unlocked"] is False for i in range(1, 7)), "almanac coins + unlocked flags")
ok(f0["seed_price"] == 10 and f0["seed_owned"] == 2 and f0["stock"] == 0 and f0["stock_value"] == 0 and f0["stock_top"] == 0, f"almanac sunflower seed/stock fields {f0}")
ok(a["islands"][0]["flowers"][1]["seed_price"] == 5 and a["islands"][0]["flowers"][1]["seed_owned"] == 3, "almanac daisy seed fields")
ok(a["islands"][0]["emotion"] == "希望/期待" and a["islands"][0]["spirit"] == "露晞" and a["islands"][6]["name"] == "极光岛", "island names/emotions/spirits")
ok(a["islands"][1]["flowers"][0]["traits"] == ["★", "赠种"], "dandelion traits")
ok(set(a["islands"][4]["flowers"][0]["traits"]) == {"★", "雪快长"} and set(a["islands"][5]["flowers"][0]["traits"]) == {"★", "夜开"}, "wintersweet/epiphyllum traits")

st, j = GET("/api/shop")
sh = j["shop"]
ok(st == 200 and sh["coins"] == 40, "shop coins")
ok([(x["flower"], x["name"], x["price"], x["owned"]) for x in sh["seeds"]] == [
    (0, "向日葵", 10, 2), (1, "雏菊", 5, 3), (2, "金盏花", 6, 2)], f"shop seeds {sh['seeds']}")
ok(sh["upgrades"]["can"] == {"level": 0, "next_level": 1, "capacity": 3, "next_capacity": 5, "price": 40}, "shop can upgrade")
ok(sh["bell"] == {"price": 90, "owned": False}, "shop bell")
ok(sh["mulch"] == {"price": 10, "islands": [{"island": 0, "active": False}]}, "shop mulch")
ok(sh["collectible_prices"] == {"dew": 2, "cloud": 2, "star": 4, "snow": 3}, f"shop collectible prices {sh.get('collectible_prices')}")
ok(sh["perks"] == [], f"shop no longer sells perks {sh['perks']}")

# ---- bad requests -----------------------------------------------------------
for body, msg in [
    ({"island": 7, "slot": 0, "flower": 1}, "island range"),
    ({"island": "0", "slot": 0, "flower": 1}, "island type"),
    ({"island": 0, "slot": 6, "flower": 1}, "slot range"),
    ({"island": 0, "slot": 1.0, "flower": 1}, "slot float"),
    ({"island": 0, "slot": 0, "flower": 21}, "flower range"),
    ({"island": 0, "slot": 0}, "missing flower"),
    ({}, "empty body"),
]:
    st, j = POST("/api/plant", body)
    ok(st == 400 and err(j) == "BAD_REQUEST", f"bad plant ({msg}) -> {st} {j}")
r = client.post("/api/plant", data="{bad json", content_type="application/json")
ok(r.status_code == 400 and err(r.get_json()) == "BAD_REQUEST", "malformed JSON -> BAD_REQUEST")

# ===========================================================================
print("== C3: plant / water / harvest (daisy flow, seed 20261219) ==")
w1 = core.weather_for(SEED, 0, 1)
w2 = core.weather_for(SEED, 0, 2)
ok(w1 == WX_SUN and w2 == WX_STAR, f"test seed weather sanity ({w1},{w2})")

st, j = POST("/api/plant", {"island": 1, "slot": 0, "flower": 1})
ok(st == 403 and err(j) == "LOCKED_ISLAND", "plant on locked island")
st, j = POST("/api/plant", {"island": 0, "slot": 0, "flower": 5})
ok(st == 409 and err(j) == "NO_SEED", "plant without seed")
st, j = POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
ok(st == 200 and j["result"]["bed"] == {
    "slot": 0, "flower": 1, "flower_name": "雏菊", "asset": "img/flowers/daisy.webp",
    "stage": 0, "growth": 0.0, "moisture": 40.0, "watered": 0, "tstate": 0}, f"plant bed {j['result']}")
ok(j["state"]["inventory"]["seeds"][1] == 2, "seed consumed")
st, j = POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
ok(st == 409 and err(j) == "BED_OCCUPIED", "plant on occupied bed")
st, j = POST("/api/plant", {"island": 0, "slot": 1, "flower": 1})
ok(st == 200, "plant second daisy")

# water: immediate +38, watered flag, drops decrement
st, j = POST("/api/water", {"island": 0, "slot": 3})
ok(st == 409 and err(j) == "BED_EMPTY", "water empty bed")
st, j = POST("/api/water", {"island": 0, "slot": 0})
ok(st == 200 and j["result"]["bed"]["moisture"] == 78.0 and j["result"]["bed"]["watered"] == 1 and j["result"]["water_left"] == 2, f"water #1 {j['result']}")
st, j = POST("/api/water", {"island": 0, "slot": 0})
ok(st == 200 and j["result"]["bed"]["moisture"] == 100.0, "water clamps at 100")
# reset and do the real day-1 watering (slot0 x1 → 78, slot1 untouched)
new_game()
POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
POST("/api/plant", {"island": 0, "slot": 1, "flower": 1})
st, j = POST("/api/water", {"island": 0, "slot": 0})
ok(st == 200 and j["state"]["water_left"] == 2, "day1 water")
st, j = POST("/api/harvest", {"island": 0, "slot": 0})
ok(st == 409 and err(j) == "NOT_BLOOMED", "harvest seed -> NOT_BLOOMED")
st, j = POST("/api/harvest", {"island": 0, "slot": 3})
ok(st == 409 and err(j) == "BED_EMPTY", "harvest empty")

st, j = POST("/api/next_day")
ok(st == 200 and j["ok"], "next_day d1")
res = j["result"]
s = j["state"]
ok(res["settled_day"] == 1 and res["new_day"] == 2 and s["day"] == 2, "next_day day numbers")
ok(res["islands"][0]["island"] == 0 and res["islands"][0]["weather"] == w1, "d1 settled weather")
ok([b["slot"] for b in res["islands"][0]["beds"]] == [0, 1], "d1 beds listed by slot")
e0 = expect_tick(1, 0, 0.0, 78.0, 0, w1)   # watered already applied → tick watered=0
e1 = expect_tick(1, 0, 0.0, 40.0, 0, w1)   # never watered
check_bed(res["islands"][0]["beds"][0], e0, "d1 bed0")
check_bed(res["islands"][0]["beds"][1], e1, "d1 bed1")
ok(e0["events"] == EV_GREW and res["islands"][0]["beds"][0]["event_keys"] == ["grew"], "d1 bed0 events")
ok(e1["events"] == EV_THIRSTY and res["islands"][0]["beds"][1]["event_keys"] == ["thirsty"], "d1 bed1 thirsty")
ok(res["new_weathers"] == [core.weather_for(SEED, i, 2) for i in range(7)], "d1 new_weathers")
ok(res["collect"] == [{"island": 0, "weather": w2, "type": "star", "type_name": "星屑", "qty": 1}], f"d1 collect {res['collect']}")
ok(s["inventory"]["collectibles"]["star"] == 1, "d1 bag star")
ok(res["magic"] == 3 and res["water_left"] == 3 and s["water_left"] == 3, "d1 refill")
ok(s["islands"][0]["beds"][0] == {
    "slot": 0, "flower": 1, "flower_name": "雏菊", "asset": "img/flowers/daisy.webp",
    "stage": e0["stage"], "growth": round(e0["growth"], 2), "moisture": round(e0["moisture"], 2),
    "watered": 0, "tstate": 0}, f"state bed0 after tick {s['islands'][0]['beds'][0]}")
ok(s["islands"][0]["beds"][1]["moisture"] == round(e1["moisture"], 2) and s["islands"][0]["beds"][1]["stage"] == ST_SEED, "state bed1 after tick")

# day 2: water both, then settle (star weather)
st, j = POST("/api/harvest", {"island": 0, "slot": 0})
ok(st == 409 and err(j) == "NOT_BLOOMED", "bud is not harvestable")
st, j = POST("/api/water", {"island": 0, "slot": 0})
ok(st == 200 and j["result"]["bed"]["moisture"] == round(e0["moisture"], 2) + 38.0, "day2 water bed0")
st, j = POST("/api/water", {"island": 0, "slot": 1})
ok(st == 200 and j["state"]["water_left"] == 1, "day2 water bed1")
bag_before = dict(j["state"]["inventory"]["collectibles"])
st, j = POST("/api/next_day")
res = j["result"]; s = j["state"]
ok(res["settled_day"] == 2 and s["day"] == 3, "d2 day numbers")
e0b = expect_tick(1, e0["stage"], e0["growth"], round(e0["moisture"], 2) + 38.0, 0, w2)
check_bed(res["islands"][0]["beds"][0], e0b, "d2 bed0")
ok(e0b["stage"] == ST_BLOOM and e0b["events"] == EV_GREW | EV_BLOOM, f"d2 daisy blooms {e0b}")
ok(res["islands"][0]["beds"][0]["event_keys"] == ["grew", "bloom"], "d2 event keys")
bag_after = s["inventory"]["collectibles"]
for c in res["collect"]:
    ok(bag_after[c["type"]] - bag_before[c["type"]] == c["qty"], f"collect drop {c}")
ok(res["islands"][0]["weather"] == w2 and s["islands"][0]["beds"][0]["stage"] == ST_BLOOM, "bloom persisted")

# harvest (day 3, natural weather)
wx3 = core.weather_for(SEED, 0, 3)
coins_before = s["coins"]
st, j = POST("/api/harvest", {"island": 0, "slot": 0})
ok(st == 200 and j["ok"], f"harvest {j}")
r = j["result"]; s = j["state"]
price, q = core.harvest_price(1, int(round(e0b["moisture"])), wx3, 0, 0)
ok(r["flower"] == 1 and r["flower_name"] == "雏菊" and r["price"] == price and r["quality"] == q, f"harvest price {r} vs core {(price, q)}")
ok(price == 14 and q == Q_GOOD, f"daisy price sanity ({(price, q)})")
ok(r["coins"] == coins_before and s["coins"] == coins_before, "harvest does NOT add coins directly")
ok(r["stock"] == 1 and r["stock_value"] == price, f"harvest stock recorded {r}")
ok(r["harvests"] == 1 and r["goal"] == 3 and r["spirit_awake_now"] is False and r["unlocked_new"] == [], "harvest progress")
ok(r["dandelion_gift"] is None, "no dandelion gift for daisy")
ok(r["almanac"] == {"new_entry": True, "best_quality": q}, f"harvest almanac {r['almanac']}")
ok(s["inventory"]["flowers"][1] == 1 and s["stats"] == {"total_harvests": 1, "total_coins_earned": 0, "brews": 0, "gifts": 0}, "harvest inventory/stats (coins only on sell)")
ok(s["almanac"] == {"seen_count": 1, "total": 21, "complete": False}, "state almanac summary")
ok(s["islands"][0]["beds"][0] is None, "bed cleared after harvest")
st, j = POST("/api/harvest", {"island": 0, "slot": 0})
ok(st == 409 and err(j) == "BED_EMPTY", "harvest cleared bed -> BED_EMPTY")

# ---- 手动售出（/api/sell）：花事簿库存 ----
st, j = GET("/api/almanac")
am = j["almanac"]
fm = am["islands"][0]["flowers"][1]
ok(am["coins"] == 40 and fm["stock"] == 1 and fm["stock_value"] == price and fm["stock_top"] == price, f"almanac shows stock {fm}")
ok(fm["seed_price"] == 5 and fm["seed_owned"] == s["inventory"]["seeds"][1] and am["islands"][0]["unlocked"] is True, f"almanac buy-seed fields {fm}")
st, j = POST("/api/sell", {"item": "flower", "flower": 1})
ok(st == 200 and j["result"] == {"item": "flower", "flower": 1, "name": "雏菊", "qty": 1, "gained": price,
                                 "coins": 40 + price, "left": 0, "stock_value": 0}, f"sell daisy {j.get('result')}")
s = j["state"]
ok(s["coins"] == 40 + price and s["inventory"]["flowers"][1] == 0 and s["stats"]["total_coins_earned"] == price and s["stats"]["total_harvests"] == 1, "sell credits coins & stats")
st, j = POST("/api/sell", {"item": "flower", "flower": 1})
ok(st == 409 and err(j) == "NO_STOCK", "sell empty flower stock -> NO_STOCK")
st, j = POST("/api/sell", {"item": "flower", "flower": 99})
ok(st == 400 and err(j) == "BAD_REQUEST", "sell bad flower id -> BAD_REQUEST")
st, j = POST("/api/sell", {"item": "nope"})
ok(st == 400 and err(j) == "BAD_REQUEST", "sell bad item -> BAD_REQUEST")
st, j = POST("/api/sell", {"item": "collectible", "key": "dew"})
ok(st == 409 and err(j) == "NO_STOCK", "sell empty collectible -> NO_STOCK")
st, j = POST("/api/sell", {"item": "collectible", "key": "lava"})
ok(st == 400 and err(j) == "BAD_REQUEST", "sell bad collectible key -> BAD_REQUEST")

# ---- dandelion gift on a windy day ------------------------------------------
print("   dandelion gift (windy day)...")
doc = game.new_doc(SEED)
doc["islands"][0]["harvests"] = 3; doc["islands"][0]["gifted"] = 1  # unlocks island 1 → 御风术
doc["inventory"]["seeds"][3] = 1  # dandelion seed
j = import_doc(doc)
ok(j["state"]["unlocked_islands"] == [0, 1] and j["state"]["islands"][1]["spell"]["unlocked"] is True, "unlocked island 1 → wind spell")
st, j = POST("/api/plant", {"island": 0, "slot": 2, "flower": 3})
ok(st == 200 and j["result"]["bed"]["flower_name"] == "蒲公英", "plant dandelion")
POST("/api/water", {"island": 0, "slot": 2})
st, j = POST("/api/next_day")
e1 = expect_tick(3, 0, 0.0, 78.0, 0, w1)
check_bed(j["result"]["islands"][0]["beds"][0], e1, "dandelion d1")
ok(e1["growth"] == 1.0 and e1["stage"] == ST_SPROUT and e1["moisture"] == 56.0, f"dandelion d1 {e1}")
POST("/api/water", {"island": 0, "slot": 2})  # 56+38 = 94
st, j = POST("/api/next_day")
e2 = expect_tick(3, e1["stage"], e1["growth"], 94.0, 0, w2)
check_bed(j["result"]["islands"][0]["beds"][0], e2, "dandelion d2")
ok(e2["stage"] == ST_BUD and e2["growth"] == 2.0, f"dandelion d2 bud {e2}")
POST("/api/water", {"island": 0, "slot": 2})  # 84+38 = 100 (clamped)
w3 = core.weather_for(SEED, 0, 3)
st, j = POST("/api/next_day")
e3 = expect_tick(3, e2["stage"], e2["growth"], 100.0, 0, w3)
check_bed(j["result"]["islands"][0]["beds"][0], e3, "dandelion d3")
ok(e3["stage"] == ST_BLOOM and e3["events"] & EV_BLOOM, f"dandelion d3 bloom {e3}")
# day 4: make sure it is windy today (cast 御风术 if nature is not wind), then harvest
w4 = core.weather_for(SEED, 0, 4)
if w4 != WX_WIND:
    st, j = POST("/api/cast", {"island": 0, "spell": 1})
    ok(st == 200 and j["result"]["weather_before"] == w4 and j["result"]["weather_after"] == WX_WIND and j["result"]["magic"] == 2, "cast wind for harvest day")
seeds_before = j["state"]["inventory"]["seeds"]
bed_moist = int(round(e3["moisture"]))
st, j = POST("/api/harvest", {"island": 0, "slot": 2})
r = j["result"]; s = j["state"]
bonus = core.dandelion_gift((SEED + 4 * 131 + 0 * 17 + 2) & 0x7FFFFFFF)
ok(r["dandelion_gift"] == {"flower": bonus, "name": game.K.FLOWER_NAMES[bonus]}, f"dandelion gift payload {r['dandelion_gift']} want {bonus}")
ok(s["inventory"]["seeds"][bonus] == seeds_before[bonus] + 1, "dandelion gift seed added")
price, q = core.harvest_price(3, bed_moist, WX_WIND, 0, 0)
ok(r["price"] == price and r["quality"] == q, f"dandelion wind price {r['price']},{r['quality']} vs {(price, q)}")
ok(r["quality"] == Q_GOOD, f"dandelion good quality on wind day ({price}, {q})")

# ---- hydrangea colour → tstate / assets / almanac colours / price -----------
print("   hydrangea colour...")
doc = game.new_doc(SEED)
doc["islands"][0]["beds"][0] = {"flower": 9, "stage": 3, "growth": 4.0, "moisture": 80.0, "watered": 0, "tstate": 2}
j = import_doc(doc)
ok(j["state"]["islands"][0]["beds"][0]["asset"] == "img/flowers/hydrangea_pink.webp", "hydrangea tstate 2 → pink asset")
st, j = POST("/api/harvest", {"island": 0, "slot": 0})
price, q = core.harvest_price(9, 80, w1, 0, 2)
ok(j["result"]["price"] == price and j["result"]["quality"] == q, f"hydrangea price with colour {j['result']['price']},{j['result']['quality']} vs {(price, q)}")
st, j = GET("/api/almanac")
ok(j["almanac"]["hydrangea_colors"] == {"blue": False, "purple": False, "pink": True}, f"almanac hydrangea {j['almanac']['hydrangea_colors']}")
ok(j["almanac"]["islands"][3]["flowers"][0]["seen"] is True, "hydrangea seen in almanac")

# ===========================================================================
print("== C4: cast / brew / shop buy ==")
new_game()
st, j = POST("/api/cast", {"island": 0, "spell": 0})
ok(st == 409 and err(j) == "SAME_WEATHER", "cast current weather -> SAME_WEATHER")
ok(j is not None, "error body present")
st, j = GET("/api/state")
ok(j["state"]["magic"] == 3, "SAME_WEATHER costs no magic")
st, j = POST("/api/cast", {"island": 0, "spell": 1})
ok(st == 403 and err(j) == "SPELL_LOCKED", "cast locked spell -> SPELL_LOCKED")
st, j = POST("/api/cast", {"island": 1, "spell": 3})
ok(st == 403 and err(j) == "LOCKED_ISLAND", "cast on locked island -> LOCKED_ISLAND")
st, j = POST("/api/cast", {"island": 0, "spell": 7})
ok(st == 400 and err(j) == "BAD_REQUEST", "cast bad spell id")
st, j = POST("/api/cast", {"island": 0, "spell": 3})
ok(st == 403 and err(j) == "SPELL_LOCKED", "new game: rain spell locked (island 3 locked)")
st, j = GET("/api/state")
ok(j["state"]["magic"] == 3, "failed casts cost no magic")

print("   unlocked islands / multiple casts / tick under cast weather...")
doc = game.new_doc(SEED)
doc["islands"][0]["harvests"] = 3; doc["islands"][0]["gifted"] = 1
doc["islands"][1]["harvests"] = 4; doc["islands"][1]["gifted"] = 1
doc["islands"][2]["harvests"] = 5; doc["islands"][2]["gifted"] = 1
j = import_doc(doc)
s = j["state"]
ok(s["unlocked_islands"] == [0, 1, 2, 3], f"unlocked chain {s['unlocked_islands']}")
ok(s["islands"][3]["spell"] == {"id": 3, "name": "唤雨术", "unlocked": True}, "spell 3 unlocked")
ok(all(not s["islands"][i]["unlocked"] for i in range(4, 7)), "islands 4-6 still locked")
POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
POST("/api/water", {"island": 0, "slot": 0})
st, j = POST("/api/cast", {"island": 0, "spell": 3})
ok(st == 200 and j["result"] == {"island": 0, "spell": 3, "weather_before": 0, "weather_after": 3, "magic": 2}, f"cast rain #1 {j.get('result')}")
s = j["state"]
ok(s["islands"][0]["weather"] == 3 and s["islands"][0]["weather_natural"] == 0 and s["islands"][0]["weather_overridden"] is True, "override in state")
st, j = POST("/api/cast", {"island": 0, "spell": 3})
ok(st == 409 and err(j) == "SAME_WEATHER", "re-cast same override -> SAME_WEATHER")
st, j = GET("/api/state")
ok(j["state"]["magic"] == 2, "SAME_WEATHER costs no magic")
st, j = GET("/api/shop")
ok(len(j["shop"]["seeds"]) == 12 and j["shop"]["seeds"][0]["flower"] == 0 and j["shop"]["seeds"][-1]["flower"] == 11, "shop lists 4 unlocked islands' seeds")
ok(len(j["shop"]["mulch"]["islands"]) == 4, "shop mulch lists 4 unlocked islands")
st, j = POST("/api/cast", {"island": 0, "spell": 4})
ok(st == 403 and err(j) == "SPELL_LOCKED", "spell 4 still locked")
st, j = POST("/api/cast", {"island": 0, "spell": 2})
ok(st == 200 and j["result"]["weather_before"] == 3 and j["result"]["weather_after"] == 2 and j["result"]["magic"] == 1, f"re-cast 3→2 {j['result']}")
st, j = POST("/api/cast", {"island": 0, "spell": 0})
ok(st == 200 and j["result"]["weather_before"] == 2 and j["result"]["weather_after"] == 0 and j["result"]["magic"] == 0, f"re-cast 2→0 {j['result']}")
st, j = POST("/api/cast", {"island": 0, "spell": 3})
ok(st == 409 and err(j) == "NO_MAGIC", "out of magic -> NO_MAGIC")
st, j = POST("/api/next_day")
ok(j["result"]["islands"][0]["weather"] == 0 and j["result"]["magic"] == 1, "settles with last override (sun), magic 0→1")
e = expect_tick(1, 0, 0.0, 78.0, 0, WX_SUN)
check_bed(j["result"]["islands"][0]["beds"][0], e, "daisy tick under cast sun")

# cast rain actually drives the C tick (rain moisture +32, no fav bonus)
doc = game.new_doc(SEED)
doc["islands"][0]["harvests"] = 3; doc["islands"][0]["gifted"] = 1
doc["islands"][1]["harvests"] = 4; doc["islands"][1]["gifted"] = 1
doc["islands"][2]["harvests"] = 5; doc["islands"][2]["gifted"] = 1
import_doc(doc)
POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
POST("/api/water", {"island": 0, "slot": 0})
POST("/api/plant", {"island": 0, "slot": 1, "flower": 0})  # sunflower, unwatered
POST("/api/cast", {"island": 0, "spell": 3})
st, j = POST("/api/next_day")
b = j["result"]["islands"][0]["beds"]
er = expect_tick(1, 0, 0.0, 78.0, 0, WX_RAIN)
check_bed(b[0], er, "daisy under rain")
ok(b[0]["moisture"] == 100.0 and b[0]["growth"] == 1.0 and b[0]["stage"] == ST_SPROUT, f"rain 78+32→100, neutral growth 1.0 {b[0]}")
es = expect_tick(0, 0, 0.0, 40.0, 0, WX_RAIN)
check_bed(b[1], es, "sunflower under rain (grown without watering by rain)")
ok(b[1]["moisture"] == 72.0 and b[1]["growth"] == 1.0, f"sunflower rain 40+32=72, no fav bonus: growth 1.0 {b[1]}")

# NO_MAGIC even when weather matches (magic checked first)
doc = game.new_doc(SEED); doc["magic"] = 0
import_doc(doc)
st, j = POST("/api/cast", {"island": 0, "spell": 0})
ok(st == 409 and err(j) == "NO_MAGIC", "magic 0 checked before SAME_WEATHER")

print("   brew...")
doc = game.new_doc(SEED)
import_doc(doc)
st, j = POST("/api/brew", {"island": 0})
ok(st == 409 and err(j) == "NO_FLOWER", "brew without ★flower")
doc["inventory"]["flowers"][0] = 1
import_doc(doc)
st, j = POST("/api/brew", {"island": 0})
ok(st == 409 and err(j) == "NO_COLLECTIBLE", "brew without collectible")
doc["inventory"]["collectibles"]["dew"] = 2
import_doc(doc)
st, j = POST("/api/brew", {"island": 1})
ok(st == 403 and err(j) == "LOCKED_ISLAND", "brew on locked island")
st, j = POST("/api/brew", {"island": 0})
ok(st == 200 and j["result"] == {"island": 0, "essence": 1, "consumed": {"flower": 0, "collectible": "dew", "qty": 2}}, f"brew ok {j['result']}")
s = j["state"]
ok(s["inventory"]["essences"] == [1, 0, 0, 0, 0, 0, 0] and s["inventory"]["flowers"][0] == 0 and s["inventory"]["collectibles"]["dew"] == 0, "brew consumed materials")
ok(s["stats"]["brews"] == 1, "brew stat")
st, j = POST("/api/brew", {"island": 0})
ok(st == 409 and err(j) == "ESSENCE_READY", "brew while bottle ready -> ESSENCE_READY")
doc["inventory"]["essences"][0] = 1
import_doc(doc)
st, j = POST("/api/brew", {"island": 0})
ok(st == 409 and err(j) == "ESSENCE_READY", "ESSENCE_READY before material checks")

print("   shop buy...")
doc = game.new_doc(SEED)
import_doc(doc)
st, j = POST("/api/shop", {"item": "seed", "flower": 1})
ok(st == 200 and j["result"] == {"item": "seed", "flower": 1, "price": 5, "coins": 35}, f"buy seed {j['result']}")
ok(j["state"]["inventory"]["seeds"][1] == 4 and j["state"]["coins"] == 35, "seed added")
st, j = POST("/api/shop", {"item": "seed", "flower": 5})
ok(st == 403 and err(j) == "LOCKED_ISLAND", "buy seed of locked island")
st, j = POST("/api/shop", {"item": "can"})
ok(st == 409 and err(j) == "NOT_ENOUGH_COINS", "can L1 too expensive (35 < 40)")
doc["coins"] = 40
import_doc(doc)
st, j = POST("/api/shop", {"item": "can"})
ok(st == 200 and j["result"] == {"item": "can", "can_level": 1, "water_left": 5, "price": 40, "coins": 0}, f"buy can {j['result']}")
ok(j["state"]["water_max"] == 5 and j["state"]["water_left"] == 5 and j["state"]["can_level"] == 1, "can level 1 state")
st, j = POST("/api/shop", {"item": "can"})
ok(st == 409 and err(j) == "NOT_ENOUGH_COINS", "can L2 too expensive")
for item_body in ({"item": "bell"}, {"item": "mulch", "island": 0}, {"item": "seed", "flower": 2}):
    st, j = POST("/api/shop", item_body)
    ok(st == 409 and err(j) == "NOT_ENOUGH_COINS", f"poor: {item_body}")
for item_body, code in (({"item": "hat"}, "BAD_REQUEST"), ({"item": "seed"}, "BAD_REQUEST"),
                        ({"item": "seed", "flower": 99}, "BAD_REQUEST"), ({"item": "mulch"}, "BAD_REQUEST"),
                        ({}, "BAD_REQUEST")):
    st, j = POST("/api/shop", item_body)
    ok(st == 400 and err(j) == code, f"shop bad request {item_body}")

doc["coins"] = 500
doc["can_level"] = 1; doc["water_left"] = 5
import_doc(doc)
st, j = POST("/api/shop", {"item": "can"})
ok(st == 200 and j["result"] == {"item": "can", "can_level": 2, "water_left": 7, "price": 80, "coins": 420}, f"buy can L2 {j['result']}")
ok(j["state"]["water_max"] == 7, "water_max 7")
st, j = POST("/api/shop", {"item": "can"})
ok(st == 409 and err(j) == "MAX_LEVEL", "can max level")
st, j = GET("/api/shop")
ok(j["shop"]["upgrades"]["can"] is None, "shop can upgrade null at max")
st, j = POST("/api/shop", {"item": "bell"})
ok(st == 200 and j["result"] == {"item": "bell", "bell": 1, "price": 90, "coins": 330} and j["state"]["bell"] == 1, f"buy bell {j['result']}")
st, j = POST("/api/shop", {"item": "bell"})
ok(st == 409 and err(j) == "ALREADY_OWNED", "bell already owned")
st, j = POST("/api/shop", {"item": "mulch", "island": 0})
ok(st == 200 and j["result"] == {"item": "mulch", "island": 0, "mulch": True, "price": 10, "coins": 320}, f"buy mulch {j['result']}")
ok(j["state"]["islands"][0]["mulch"] is True, "mulch flag in state")
st, j = POST("/api/shop", {"item": "mulch", "island": 0})
ok(st == 409 and err(j) == "MULCH_ACTIVE", "mulch twice a day")
st, j = POST("/api/shop", {"item": "mulch", "island": 1})
ok(st == 403 and err(j) == "LOCKED_ISLAND", "mulch locked island")
st, j = POST("/api/shop", {"item": "seed", "flower": 0})
ok(st == 200 and j["result"]["coins"] == 310 and j["state"]["inventory"]["seeds"][0] == 3, "buy sunflower seed")
st, j = POST("/api/next_day")
ok(j["result"]["water_left"] == 7 and j["state"]["water_left"] == 7 and j["state"]["islands"][0]["mulch"] is False, "next day resets water to 7 and clears mulch")
st, j = GET("/api/shop")
ok(j["shop"]["bell"]["owned"] is True and j["shop"]["mulch"]["islands"][0]["active"] is False, "shop reflects owned/inactive")

# ===========================================================================
print("== C5: next_day extras (mulch / drops) & gift ==")
doc = game.new_doc(SEED)
doc["islands"][0]["beds"][0] = {"flower": 1, "stage": 0, "growth": 0.0, "moisture": 20.0, "watered": 0, "tstate": 0}
doc["mulch"][0] = 1
import_doc(doc)
st, j = POST("/api/next_day")
em = expect_tick(1, 0, 0.0, 20.0, 0, w1, mulch=1)
check_bed(j["result"]["islands"][0]["beds"][0], em, "mulch tick")
ok(j["result"]["islands"][0]["beds"][0]["moisture"] == 2.4 and j["result"]["islands"][0]["beds"][0]["event_keys"] == ["thirsty"], f"mulch keeps 20% evap {j['result']['islands'][0]['beds'][0]}")
ok(j["state"]["islands"][0]["mulch"] is False, "mulch consumed")

doc = game.new_doc(SEED)
doc["islands"][0]["harvests"] = 3; doc["islands"][0]["gifted"] = 1
doc["islands"][1]["harvests"] = 4; doc["islands"][1]["gifted"] = 1
doc["islands"][2]["harvests"] = 5; doc["islands"][2]["gifted"] = 1
import_doc(doc)
st, j = POST("/api/next_day")
res = j["result"]; s = j["state"]
want = []
bag = {"dew": 0, "cloud": 0, "star": 0, "snow": 0}
for i in range(4):
    wi = core.weather_for(SEED, i, 2)
    ck = game.K.COLLECTIBLE_OF_WEATHER[wi]
    qty = 2 if wi == i else 1
    want.append({"island": i, "weather": wi, "type": ck, "type_name": game.K.COLLECTIBLE_NAMES[ck], "qty": qty})
    bag[ck] += qty
ok(res["collect"] == want, f"collect only unlocked islands {res['collect']} vs {want}")
ok(s["inventory"]["collectibles"] == bag, f"bag equals drops {s['inventory']['collectibles']} vs {bag}")
ok(res["new_weathers"] == [core.weather_for(SEED, i, 2) for i in range(7)], "new_weathers 7")

doc = game.new_doc(SEED); doc["islands"][0]["harvests"] = 2; doc["inventory"]["essences"][0] = 1
import_doc(doc)
st, j = POST("/api/gift", {"island": 0})
ok(st == 409 and err(j) == "NOT_AWAKE", "gift not awake -> NOT_AWAKE")
doc["islands"][0]["harvests"] = 3; doc["inventory"]["essences"][0] = 0
import_doc(doc)
st, j = POST("/api/gift", {"island": 0})
ok(st == 409 and err(j) == "NO_ESSENCE", "gift without essence -> NO_ESSENCE")
st, j = POST("/api/gift", {"island": 1})
ok(st == 403 and err(j) == "LOCKED_ISLAND", "gift locked island")
doc["inventory"]["essences"][0] = 1
import_doc(doc)
st, j = POST("/api/gift", {"island": 0})
ok(st == 200 and j["result"] == {"island": 0, "gifted": True, "unlocked_new": [1], "story_complete": False}, f"gift ok {j['result']}")
s = j["state"]
ok(s["unlocked_islands"] == [0, 1] and s["islands"][1]["unlocked"] is True and s["islands"][1]["spell"]["unlocked"] is True, "gift unlocks next island + spell")
ok(s["inventory"]["essences"][0] == 0 and s["islands"][0]["gifted"] == 1 and s["stats"]["gifts"] == 1, "gift bookkeeping")
st, j = POST("/api/gift", {"island": 0})
ok(st == 409 and err(j) == "ALREADY_GIFTED", "gift twice -> ALREADY_GIFTED")
st, j = POST("/api/gift", {"island": 1})
ok(st == 409 and err(j) == "NOT_AWAKE", "island 1 spirit not awake")

doc = game.new_doc(SEED)
for i, (h, g) in enumerate(zip([3, 4, 5, 6, 7, 8, 8], [1, 1, 1, 1, 1, 1, 0])):
    doc["islands"][i]["harvests"] = h; doc["islands"][i]["gifted"] = g
doc["inventory"]["essences"][6] = 1
j = import_doc(doc)
ok(j["state"]["unlocked_islands"] == [0, 1, 2, 3, 4, 5, 6] and j["state"]["story_complete"] is False, "all unlocked, story not yet complete")
st, j = POST("/api/gift", {"island": 6})
ok(st == 200 and j["result"] == {"island": 6, "gifted": True, "unlocked_new": [], "story_complete": True}, f"final gift {j['result']}")
ok(j["state"]["story_complete"] is True, "state story_complete")

# ===========================================================================
print("== C6: save slots / export / import ==")
shutil.rmtree(TMPDIR, ignore_errors=True)
TMPDIR.mkdir(parents=True, exist_ok=True)
# fresh DB for the save tests → recreate app (init_db makes the schema again)
app_module.app = app_module.create_app()
client = app_module.app.test_client()

st, j = GET("/api/save")
ok(st == 200 and j["active_slot"] is None and all(not s["exists"] for s in j["slots"]), "fresh DB: no slots")
st, j = POST("/api/save", {"action": "new", "slot": 2, "seed": 777})
ok(st == 200 and j["result"]["slot"] == 2 and j["state"]["slot"] == 2 and j["state"]["seed"] == 777, "new in slot 2")
st, j = POST("/api/save", {"action": "load", "slot": 3})
ok(st == 404 and err(j) == "SLOT_EMPTY", "load empty slot -> SLOT_EMPTY")
st, j = POST("/api/save", {"action": "load", "slot": 1})
ok(st == 404 and err(j) == "SLOT_EMPTY", "load empty slot 1 -> SLOT_EMPTY")
st, j = POST("/api/save", {"action": "save", "slot": 3})
ok(st == 200 and j["result"]["slot"] == 3 and "saved_at" in j["result"] and j["state"]["slot"] == 2, "snapshot slot 2 → 3, active stays 2")
st, j = POST("/api/plant", {"island": 0, "slot": 0, "flower": 1})
ok(st == 200 and j["state"]["islands"][0]["beds"][0] is not None, "play on slot 2")
st, j = POST("/api/save", {"action": "load", "slot": 3})
ok(st == 200 and j["state"]["slot"] == 3 and j["state"]["islands"][0]["beds"][0] is None, "slot 3 snapshot has no planted bed")
st, j = POST("/api/save", {"action": "load", "slot": 2})
ok(st == 200 and j["state"]["islands"][0]["beds"][0] is not None, "slot 2 kept planted bed")
st, j = GET("/api/save")
sl = j["slots"]
ok(j["active_slot"] == 2 and sl[0] == {"slot": 1, "exists": False} and sl[1]["exists"] and sl[2]["exists"], f"save list {sl}")
ok(sl[1]["day"] == 1 and sl[1]["coins"] == 40 and sl[1]["islands_unlocked"] == 1 and sl[1]["story_complete"] is False and sl[1]["updated_at"], "slot meta fields")
st, j2 = POST("/api/save", {"action": "list"})
ok(st == 200 and j2["result"] == {"active_slot": 2, "slots": sl}, "action list equals GET")

st, j = POST("/api/save", {"action": "export"})
data = j["result"]["data"]
ok(st == 200 and data["version"] == 1 and data["seed"] == 777 and len(data["islands"]) == 7 and len(data["islands"][0]["beds"]) == 6, "export doc shape")
ok(data["islands"][0]["beds"][0]["flower"] == 1 and "updated_at" in data, "export has live state")
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": data})
ok(st == 200 and j["result"] == {"slot": 1} and j["state"]["slot"] == 1 and j["state"]["seed"] == 777 and j["state"]["islands"][0]["beds"][0]["flower"] == 1, "import into slot 1 → active")
st, j = POST("/api/save", {"action": "export"})
data2 = j["result"]["data"]
a = {k: v for k, v in data.items() if k != "updated_at"}
b = {k: v for k, v in data2.items() if k != "updated_at"}
ok(a == b, "export → import → export round-trip identical")

bad = dict(data); bad["version"] = 2
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import version 2 -> INVALID_SAVE")
bad = copy.deepcopy(data); bad["islands"][0]["beds"] = bad["islands"][0]["beds"][:5]
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import short beds -> INVALID_SAVE")
bad = copy.deepcopy(data); bad["islands"][0]["beds"][0]["flower"] = 99
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import bad flower id -> INVALID_SAVE")
bad = copy.deepcopy(data); bad["coins"] = -1
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import negative coins -> INVALID_SAVE")
st, j = POST("/api/save", {"action": "import", "slot": 1})
ok(st == 400 and err(j) == "BAD_REQUEST", "import without data")
st, j = POST("/api/save", {"action": "explode"})
ok(st == 400 and err(j) == "BAD_REQUEST", "unknown save action")
st, j = POST("/api/save", {"action": "new", "slot": 8})
ok(st == 400 and err(j) == "BAD_REQUEST", "slot out of range")
st, j = POST("/api/save", {"action": "new", "slot": 7, "seed": 9})
ok(st == 200 and j["result"]["slot"] == 7 and j["state"]["slot"] == 7, "slot 7 is the last valid slot")

# C8: overwriting a slot keeps a backup; restore_backup brings the old doc back
st, j = POST("/api/save", {"action": "new", "slot": 2})
ok(st == 200 and j["result"]["slot"] == 2 and j["state"]["seed"] != 777 and j["state"]["slot"] == 2, f"new random-seed doc overwrites slot 2 ({st}, {j.get('result')})")
st, j = GET("/api/save")
s2 = [s for s in j["slots"] if s["slot"] == 2][0]
ok(len(s2.get("backups", [])) == 1 and s2["backups"][0]["day"] == 1 and s2["backups"][0]["coins"] == 40, f"overwrite keeps backup of old doc {s2.get('backups')}")
ok(s2["backups"][0]["updated_at"] and s2["backups"][0]["backed_up_at"], "backup meta fields")
bid = s2["backups"][0]["id"]
ok("backups" not in [s for s in j["slots"] if s["slot"] == 5][0], "empty slot has no backups key")
st, j = POST("/api/save", {"action": "restore_backup", "slot": 2, "backup_id": bid})
ok(st == 200 and j["result"] == {"slot": 2, "restored_from": bid} and j["state"]["seed"] == 777 and j["state"]["islands"][0]["beds"][0]["flower"] == 1 and j["state"]["slot"] == 2, "restore_backup brings old doc back into slot 2")
st, j = GET("/api/save")
s2 = [s for s in j["slots"] if s["slot"] == 2][0]
ok(len(s2["backups"]) == 2 and j["active_slot"] == 2, "restore keeps a backup of what it replaced")
st, j = POST("/api/save", {"action": "restore_backup", "slot": 2, "backup_id": 99999})
ok(st == 404 and err(j) == "NO_BACKUP", "unknown backup -> NO_BACKUP")
st, j = POST("/api/save", {"action": "restore_backup", "slot": 1, "backup_id": bid})
ok(st == 404 and err(j) == "NO_BACKUP", "backup of another slot rejected")
st, j = POST("/api/save", {"action": "restore_backup", "slot": 2})
ok(st == 400 and err(j) == "BAD_REQUEST", "restore_backup without backup_id")
# snapshot into another occupied slot also backs it up; same-slot snapshot does not
st, j = POST("/api/save", {"action": "save", "slot": 7})
ok(st == 200, "snapshot active (2) onto occupied slot 7")
st, j = GET("/api/save")
s7 = [s for s in j["slots"] if s["slot"] == 7][0]
ok(len(s7["backups"]) == 1 and s7["backups"][0]["day"] == 1 and s7["day"] == 1, "snapshot overwrite backs up old slot 7")
st, j = POST("/api/save", {"action": "save", "slot": 2})
st, j = GET("/api/save")
ok(len([s for s in j["slots"] if s["slot"] == 2][0]["backups"]) == 2, "same-slot snapshot adds no backup")
# backup retention: keep at most 3 per slot
for _ in range(4):
    POST("/api/save", {"action": "new", "slot": 7, "seed": 5})
st, j = GET("/api/save")
ok(len([s for s in j["slots"] if s["slot"] == 7][0]["backups"]) == 3, "backups capped at 3 per slot")
# import over an occupied slot backs it up
ex = POST("/api/save", {"action": "export"})[1]["result"]["data"]
st, j = POST("/api/save", {"action": "import", "slot": 7, "data": ex})
st, j = GET("/api/save")
s7 = [s for s in j["slots"] if s["slot"] == 7][0]
ok(st == 200 and len(s7["backups"]) == 3 and s7["day"] == 1, "import overwrite keeps backup (capped at 3)")
st, j = POST("/api/save", {"action": "load", "slot": 1})
ok(st == 200 and j["state"]["seed"] == 777 and j["state"]["islands"][0]["beds"][0]["flower"] == 1, "load slot 1 back as active for restart check")

# persistence across a fresh app instance (simulates server restart)
app_module.app = app_module.create_app()
client = app_module.app.test_client()
st, j = GET("/api/state")
ok(st == 200 and j["state"]["seed"] == 777 and j["state"]["islands"][0]["beds"][0]["flower"] == 1, "state survives app restart (slot 1 active)")
st, j = POST("/api/save", {"action": "new", "slot": 2})
ok(st == 200 and j["result"]["slot"] == 2 and j["state"]["day"] == 1 and j["state"]["slot"] == 2 and isinstance(j["state"]["seed"], int), "new with random seed + default slot")


# ===========================================================================
print("== C7: natural playthrough (API only, no crafted saves) ==")
# Evaporation per weather, mirrored from core/garden.c WX_MOIST (bot planning only).
WX_MOIST = [-22.0, -30.0, -16.0, 32.0, -8.0, -10.0, -6.0]
# Cheapest fast flower per island used for harvest-goal farming (★ flower planted separately once per island for brewing).
FILLER = [1, 4, 7, 10, 14, 16, 20]


def api_ok(path, body=None):
    st, j = POST(path, body or {})
    if not (st == 200 and j and j.get("ok")):
        raise AssertionError(f"API {path} {body} -> {st} {j}")
    return j


def play_one_day(core_):
    """A simple greedy player: harvest → brew/gift → buy seeds & plant → water."""
    st = GET("/api/state")[1]["state"]
    # 1) harvest every bloomed bed on unlocked islands
    for isl in st["islands"]:
        if not isl["unlocked"]:
            continue
        for bed in isl["beds"]:
            if bed and bed["stage"] == ST_BLOOM:
                api_ok("/api/harvest", {"island": isl["id"], "slot": bed["slot"]})

    # 2) brew + gift whenever a spirit is awake and materials allow
    for _ in range(7):
        st = GET("/api/state")[1]["state"]
        acted = False
        for isl in st["islands"]:
            i = isl["id"]
            if not isl["unlocked"] or isl["gifted"] or not isl["spirit_awake"]:
                continue
            inv = st["inventory"]
            if inv["essences"][i] == 0:
                star = i * 3
                if inv["flowers"][star] >= 1 and inv["collectibles"][isl["collectible"]] >= 2:
                    api_ok("/api/brew", {"island": i})
                    acted = True
                    break
            else:
                api_ok("/api/gift", {"island": i})
                acted = True
                break
        if not acted:
            break

    # 2.5) 2026-12-20 续改：收获不再直接给金币 → 把花事簿库存手动售出（要留 ★花 给还没送礼的岛熬花露）
    st = GET("/api/state")[1]["state"]
    al = GET("/api/almanac")[1]["almanac"]
    for isl_a in al["islands"]:
        i = isl_a["id"]
        keep_star = (not st["islands"][i]["gifted"]) and st["inventory"]["essences"][i] == 0
        for fl in isl_a["flowers"]:
            if fl["stock"] <= 0:
                continue
            if keep_star and fl["id"] == i * 3:
                if fl["stock"] > 1:
                    api_ok("/api/sell", {"item": "flower", "flower": fl["id"], "qty": fl["stock"] - 1})
            else:
                api_ok("/api/sell", {"item": "flower", "flower": fl["id"]})

    # 3) buy the next watering-can upgrade when comfortably affordable
    st = GET("/api/state")[1]["state"]
    up = GET("/api/shop")[1]["shop"]["upgrades"]["can"]
    if up and st["coins"] - up["price"] >= 25:
        api_ok("/api/shop", {"item": "can"})

    # 4) plant: ★ flower first (for brewing), then fillers until goal is covered
    for i in range(7):
        st = GET("/api/state")[1]["state"]
        isl = st["islands"][i]
        if not isl["unlocked"]:
            continue
        inv = st["inventory"]
        star = i * 3
        growing = [b for b in isl["beds"] if b]
        has_star = any(b["flower"] == star for b in growing)
        need_star = (not isl["gifted"]) and inv["essences"][i] == 0 and inv["flowers"][star] == 0 and not has_star
        queue = [star] if need_star else []
        missing = isl["goal"] - isl["harvests"] - len(growing) - (1 if need_star else 0)
        queue += [FILLER[i]] * max(0, missing)
        for f in queue:
            st = GET("/api/state")[1]["state"]
            isl = st["islands"][i]
            inv = st["inventory"]
            price = game.K.seed_price(core_.flower(f)["price"])
            if inv["seeds"][f] == 0:
                if st["coins"] < price:
                    continue  # wait for coins from the next harvest
                api_ok("/api/shop", {"item": "seed", "flower": f})
            empty = next((s for s, b in enumerate(isl["beds"]) if b is None), None)
            if empty is None:
                break
            api_ok("/api/plant", {"island": i, "slot": empty, "flower": f})

    # 5) water whichever beds would drop below their water_need after today's weather
    st = GET("/api/state")[1]["state"]
    needs = []
    for isl in st["islands"]:
        if not isl["unlocked"]:
            continue
        delta = WX_MOIST[isl["weather"]] * (0.8 if isl["mulch"] else 1.0)
        for b in isl["beds"]:
            if not b:
                continue
            need_w = core_.flower(b["flower"])["water_need"]
            proj = min(100.0, max(0.0, b["moisture"] + delta))
            if proj < need_w - 1e-6:
                needs.append((proj - need_w, isl["id"], b["slot"]))
    needs.sort()
    for _, isl_id, slot_id in needs:
        st2 = GET("/api/state")[1]["state"]
        if st2["water_left"] < 1:
            break
        api_ok("/api/water", {"island": isl_id, "slot": slot_id})


PLAY_SEED = 20261219
PLAY_MAX_DAYS = 150
j = api_ok("/api/save", {"action": "new", "slot": 1, "seed": PLAY_SEED})
ok(j["state"]["day"] == 1 and j["state"]["coins"] == 40, "natural playthrough starts from a fresh save")
days_played = 0
for _ in range(PLAY_MAX_DAYS):
    play_one_day(core)
    st = GET("/api/state")[1]["state"]
    days_played = st["day"]
    # invariants after every day
    ok(st["coins"] >= 0 and 0 <= st["magic"] <= st["magic_max"] and 0 <= st["water_left"] <= st["water_max"], f"invariants day {st['day']}")
    if st["story_complete"]:
        break
    j = api_ok("/api/next_day")
    ok(j["result"]["settled_day"] == st["day"] and j["result"]["new_day"] == st["day"] + 1, f"next_day day chain at day {st['day']}")

st = GET("/api/state")[1]["state"]
ok(st["story_complete"] is True, f"natural playthrough reaches story_complete within {PLAY_MAX_DAYS} days (day {st['day']})")
ok(st["unlocked_islands"] == [0, 1, 2, 3, 4, 5, 6], "all 7 islands unlocked in natural play")
ok(all(isl["gifted"] == 1 for isl in st["islands"]), "every spirit gifted")
ok(all(isl["harvests"] >= isl["goal"] for isl in st["islands"]), "every island goal met")
st_a, al = GET("/api/almanac")
ok(al["almanac"]["seen_count"] >= 14, f"almanac recorded natural harvests (seen {al['almanac']['seen_count']}/21)")
ok(st["stats"]["gifts"] == 7 and st["stats"]["brews"] >= 7 and st["stats"]["total_harvests"] >= 41, f"stats {st['stats']}")
print(f"   natural playthrough finished on day {days_played}: coins={st['coins']} harvests={st['stats']['total_harvests']} "
      f"brews={st['stats']['brews']} gifts={st['stats']['gifts']} almanac={al['almanac']['seen_count']}/21 can_level={st['can_level']}")

# ===========================================================================
print("== C9: sell flowers / collectibles, stock sync, legacy import (2026-12-20) ==")
print("   sell flowers (LIFO price snapshots)...")
new_game(seed=SEED, slot=1)
doc = game.new_doc(SEED)
doc["inventory"]["flowers"][0] = 3
doc["inventory"]["flower_stock"][0] = [24, 28, 30]   # 越来越好；售出从最新入库的开始
doc["inventory"]["collectibles"].update({"dew": 10, "cloud": 1, "star": 3, "snow": 2})
import_doc(doc)
st, j = GET("/api/almanac")
fl0 = j["almanac"]["islands"][0]["flowers"][0]
ok(fl0["stock"] == 3 and fl0["stock_value"] == 82 and fl0["stock_top"] == 30, f"almanac stock value {fl0}")
st, j = POST("/api/sell", {"item": "flower", "flower": 0, "qty": 1})
ok(st == 200 and j["result"] == {"item": "flower", "flower": 0, "name": "向日葵", "qty": 1, "gained": 30, "coins": 70, "left": 2, "stock_value": 52}, f"sell one newest {j.get('result')}")
st, j = GET("/api/almanac")
ok(j["almanac"]["islands"][0]["flowers"][0]["stock_top"] == 28, "stock_top moves to the next snapshot after selling one")
st, j = POST("/api/sell", {"item": "flower", "flower": 0, "qty": 5})
ok(st == 409 and err(j) == "NOT_ENOUGH_STOCK", "sell more than stock -> NOT_ENOUGH_STOCK")
for badq in (0, -1, 1.5, "two", True):
    st, j = POST("/api/sell", {"item": "flower", "flower": 0, "qty": badq})
    ok(st == 400 and err(j) == "BAD_REQUEST", f"sell bad qty {badq!r} -> BAD_REQUEST")
st, j = POST("/api/sell", {"item": "flower", "flower": 0, "qty": "all"})
ok(st == 200 and j["result"] == {"item": "flower", "flower": 0, "name": "向日葵", "qty": 2, "gained": 52, "coins": 122, "left": 0, "stock_value": 0}, f"sell rest (all) {j.get('result')}")
ok(j["state"]["inventory"]["flowers"][0] == 0 and j["state"]["stats"]["total_coins_earned"] == 82, "sold flowers leave inventory")

print("   sell collectibles (the little dots)...")
st, j = POST("/api/sell", {"item": "collectible", "key": "dew", "qty": 4})
ok(st == 200 and j["result"] == {"item": "collectible", "key": "dew", "name": "露水", "price": 2, "qty": 4, "gained": 8, "coins": 130, "left": 6}, f"sell 4 dew {j.get('result')}")
for badq in (0, -2, 2.5, "much"):
    st, j = POST("/api/sell", {"item": "collectible", "key": "dew", "qty": badq})
    ok(st == 400 and err(j) == "BAD_REQUEST", f"sell collectible bad qty {badq!r} -> BAD_REQUEST")

st, j = POST("/api/sell", {"item": "collectible", "key": "dew"})
ok(st == 200 and j["result"]["qty"] == 6 and j["result"]["gained"] == 12 and j["result"]["left"] == 0 and j["result"]["coins"] == 142, f"sell all dew {j.get('result')}")

st, j = POST("/api/sell", {"item": "collectible", "key": "star"})
ok(st == 200 and j["result"]["qty"] == 3 and j["result"]["price"] == 4 and j["result"]["gained"] == 12 and j["state"]["inventory"]["collectibles"]["star"] == 0, f"sell all star dust @4 {j.get('result')}")
st, j = POST("/api/sell", {"item": "collectible", "key": "snow"})
ok(st == 200 and j["result"]["gained"] == 6 and j["result"]["coins"] == 160, "sell snow @3")
st, j = POST("/api/sell", {"item": "collectible", "key": "cloud", "qty": 2})
ok(st == 409 and err(j) == "NOT_ENOUGH_STOCK", "sell more collectibles than owned -> NOT_ENOUGH_STOCK")
st, j = POST("/api/sell", {"item": "collectible", "key": "cloud"})
ok(st == 200 and j["result"]["gained"] == 2 and j["result"]["coins"] == 162, "sell cloud @2")

print("   brew pops the newest ★flower snapshot; legacy docs derive stock...")
doc = game.new_doc(SEED)
doc["islands"][0]["harvests"] = 3
doc["inventory"]["flowers"][0] = 2
doc["inventory"]["flower_stock"][0] = [24, 30]
doc["inventory"]["collectibles"]["dew"] = 2
import_doc(doc)
st, j = POST("/api/brew", {"island": 0})
ok(st == 200 and j["state"]["inventory"]["flowers"][0] == 1, "brew consumes one star flower from stock")
st, j = POST("/api/sell", {"item": "flower", "flower": 0})
ok(st == 200 and j["result"]["gained"] == 24 and j["result"]["left"] == 0, f"brew popped the newest snapshot (30), leaving 24 {j.get('result')}")
bp = core.flower(5)["price"]
doc = game.new_doc(SEED); doc["inventory"]["flowers"][5] = 2; del doc["inventory"]["flower_stock"]
import_doc(doc)
st, j = GET("/api/almanac")
ok(j["almanac"]["islands"][1]["flowers"][2]["stock"] == 2 and j["almanac"]["islands"][1]["flowers"][2]["stock_value"] == 2 * bp, f"legacy import derives stock at base price {j['almanac']['islands'][1]['flowers'][2]}")
bad = game.new_doc(SEED); bad["inventory"]["flower_stock"][0] = "oops"
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import non-list flower_stock entry -> INVALID_SAVE")
bad = game.new_doc(SEED); bad["inventory"]["flower_stock"] = [[], []]
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import short flower_stock array -> INVALID_SAVE")
bad = game.new_doc(SEED); bad["inventory"]["flower_stock"][0] = [-5]
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 400 and err(j) == "INVALID_SAVE", "import negative flower_stock price -> INVALID_SAVE")
# structure valid but length off → _ensure_stock pads/truncates instead of rejecting
bad = game.new_doc(SEED); bad["inventory"]["flowers"][0] = 2; bad["inventory"]["flower_stock"][0] = [30]
st, j = POST("/api/save", {"action": "import", "slot": 1, "data": bad})
ok(st == 200 and j["ok"], f"import short stock list tolerated {j.get('error')}")
st, j = POST("/api/sell", {"item": "flower", "flower": 0})
ok(st == 200 and j["result"]["qty"] == 2 and j["result"]["gained"] == 30 + 24, f"padded stock = [30, base 24], sold newest-first {j.get('result')}")

# ===========================================================================
print("== C8: perks (拈花咒 default / 甘霖咒 at can Lv.2, 2026-12-20 续调) ==")
j = new_game(seed=SEED, slot=1)
ok(j["state"]["perks"] == {"dbl_harvest": True, "water_all": False}, f"new state: dbl_harvest default on, water_all locked {j['state']['perks']}")
st, j = GET("/api/shop")
ok(st == 200 and j["shop"]["perks"] == [], f"shop perks list empty {j.get('shop', {}).get('perks')}")
for key in ("dbl_harvest", "water_all", "nope"):
    st, j = POST("/api/shop", {"item": "perk", "key": key})
    ok(st == 400 and err(j) == "BAD_REQUEST", f"buying perk '{key}' is gone -> BAD_REQUEST ({st}, {j})")
ok(j and GET("/api/state")[1]["state"]["coins"] == 40, "no coins spent on removed perk purchase")
# can Lv.1: capacity 5, still no 甘霖咒
doc = game.new_doc(SEED); doc["coins"] = 40; import_doc(doc)
st, j = POST("/api/shop", {"item": "can"})
ok(st == 200 and j["state"]["can_level"] == 1 and j["state"]["water_max"] == 5 and j["state"]["perks"] == {"dbl_harvest": True, "water_all": False}, f"can Lv.1: no water_all yet {j['state']['perks']}")
# can Lv.2: capacity 7 + 甘霖咒 unlocked automatically
doc = game.new_doc(SEED); doc["coins"] = 500; import_doc(doc)
POST("/api/shop", {"item": "can"})
st, j = POST("/api/shop", {"item": "can"})
ok(st == 200 and j["result"] == {"item": "can", "can_level": 2, "water_left": 7, "price": 80, "coins": 380}, f"can Lv.2 {j.get('result')}")
ok(j["state"]["perks"] == {"dbl_harvest": True, "water_all": True}, f"can Lv.2 unlocks water_all {j['state']['perks']}")
st, j = POST("/api/shop", {"item": "can"})
ok(st == 409 and err(j) == "MAX_LEVEL", "can Lv.2 -> MAX_LEVEL")
# legacy save that bought water_all before the rework keeps it even with can_level 0
doc = game.new_doc(SEED); doc["perks"] = {"dbl_harvest": 0, "water_all": 1}; import_doc(doc)
st, j = GET("/api/state")
ok(j["state"]["perks"] == {"dbl_harvest": True, "water_all": True}, f"legacy water_all=1 kept {j['state']['perks']}")
# export / import keeps legacy perks field; old export without perks → defaults 0 (no water_all at can Lv.0)
doc = game.new_doc(SEED); doc["perks"] = {"dbl_harvest": 0, "water_all": 0}; import_doc(doc)
st, j = POST("/api/save", {"action": "export"})
data = j["result"]["data"]
ok(data.get("perks") == {"dbl_harvest": 0, "water_all": 0}, f"export keeps perks doc field {data.get('perks')}")
old = {k: v for k, v in data.items() if k != "perks"}
st, j = POST("/api/save", {"action": "import", "slot": 2, "data": old})
ok(st == 200 and j["state"]["perks"] == {"dbl_harvest": True, "water_all": False}, "import old save without perks -> defaults 0 (dbl_harvest still default on)")

shutil.rmtree(TMPDIR, ignore_errors=True)
print(f"ALL {checks} API CHECKS PASSED — C1–C9 endpoints OK")
