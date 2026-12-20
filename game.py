"""Rule service for 《云上花巫》 — wraps GardenCore and implements API_SPEC.md §1/§4.

Pure state-in / result-out functions over a SaveState dict (`doc`): they mutate
`doc` in place and return the endpoint's `result` payload, or raise ApiError.
Persistence lives in db.py; HTTP lives in app.py.
"""
import copy
import math
import random

import constants as K
import db
from garden_core import (
    GardenCore, F_GIFT, F_HYDRA,
    EV_GREW, EV_BLOOM, EV_THIRSTY, EV_CLOSED, EV_WAITING,
    ST_SEED, ST_BLOOM,
)

EVENT_KEYS = [
    (EV_GREW, "grew"),
    (EV_BLOOM, "bloom"),
    (EV_THIRSTY, "thirsty"),
    (EV_CLOSED, "closed"),
    (EV_WAITING, "waiting"),
]


class ApiError(Exception):
    """Business/validation error mapped to the JSON error envelope by app.py."""

    def __init__(self, code, message, status=409):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


_core = None


def get_core():
    global _core
    if _core is None:
        _core = GardenCore()
    return _core


# ---------------------------------------------------------------------------
# field validation helpers
# ---------------------------------------------------------------------------
def is_strict_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def int_field(data, key, lo, hi):
    v = data.get(key)
    if not is_strict_int(v) or not (lo <= v <= hi):
        raise ApiError("BAD_REQUEST", f"参数 {key} 应是 {lo}..{hi} 的整数。", 400)
    return int(v)


def _r2(x):
    return round(float(x), 2)


def _now():
    return db.now_iso()


def _flags(fid):
    return get_core().flower(fid)["flags"]


# ---------------------------------------------------------------------------
# save doc construction / derived helpers
# ---------------------------------------------------------------------------
def new_doc(seed):
    seeds = [0] * K.NUM_FLOWERS
    for fid, n in K.STARTER_SEEDS.items():
        seeds[fid] = n
    return {
        "version": K.SAVE_VERSION,
        "seed": int(seed),
        "day": 1,
        "coins": K.STARTER_COINS,
        "magic": K.MAGIC_MAX,
        "magic_max": K.MAGIC_MAX,
        "can_level": K.STARTER_CAN_LEVEL,
        "water_left": get_core().lib.water_capacity(K.STARTER_CAN_LEVEL),
        "bell": 0,
        "perks": {k: 0 for k in K.PERK_KEYS},
        "overrides": [None] * K.NUM_ISLANDS,
        "mulch": [0] * K.NUM_ISLANDS,
        "islands": [
            {"harvests": 0, "gifted": 0, "beds": [None] * K.BEDS_PER_ISLAND}
            for _ in range(K.NUM_ISLANDS)
        ],
        "inventory": {
            "seeds": seeds,
            "flowers": [0] * K.NUM_FLOWERS,
            # 每朵收获入库的花对应一个“收获时的售价”（quality/天气/幸运铃都已算进 price）；长度 == flowers[f]
            "flower_stock": [[] for _ in range(K.NUM_FLOWERS)],
            "collectibles": {k: 0 for k in K.COLLECTIBLE_KEYS},
            "essences": [0] * K.NUM_ISLANDS,
        },
        "almanac": {
            "best_quality": [-1] * K.NUM_FLOWERS,
            "hydrangea": {c: False for c in K.HYDRANGEA_COLORS},
        },
        "stats": {"total_harvests": 0, "total_coins_earned": 0, "brews": 0, "gifts": 0},
        "updated_at": _now(),
    }


def _ensure_stock(doc):
    """Make inventory.flower_stock (per-flower list of sale-price snapshots) match inventory.flowers.

    Old saves / hand-crafted docs without flower_stock get base-price (普通) entries so they
    stay playable and the held flowers remain sellable. Always called after loading a doc.
    """
    inv = doc.get("inventory")
    if not isinstance(inv, dict):
        return doc
    flowers = inv.get("flowers")
    if not isinstance(flowers, list) or len(flowers) != K.NUM_FLOWERS:
        return doc
    stock = inv.get("flower_stock")
    if not isinstance(stock, list) or len(stock) != K.NUM_FLOWERS:
        stock = [None] * K.NUM_FLOWERS
    core = get_core()
    for f in range(K.NUM_FLOWERS):
        lst = stock[f]
        if isinstance(lst, list):
            lst = [int(v) for v in lst if is_strict_int(v) and v >= 0]
        else:
            lst = []
        n = max(0, int(flowers[f]))
        if len(lst) < n:
            lst = lst + [int(core.flower(f)["price"])] * (n - len(lst))
        elif len(lst) > n:
            lst = lst[:n]
        stock[f] = lst
    inv["flower_stock"] = stock
    return doc


def _harvests_gifted(doc):
    harvests = [isl["harvests"] for isl in doc["islands"]]
    gifted = [isl["gifted"] for isl in doc["islands"]]
    return harvests, gifted


def unlocked_list(doc):
    core = get_core()
    h, g = _harvests_gifted(doc)
    return [core.unlocked(i, h, g) for i in range(K.NUM_ISLANDS)]


def eff_weather(doc, island):
    ov = doc["overrides"][island]
    if ov is not None:
        return int(ov)
    return get_core().weather_for(doc["seed"], island, doc["day"])


def _require_unlocked(doc, island):
    if not unlocked_list(doc)[island]:
        raise ApiError("LOCKED_ISLAND", "这座岛还藏在雾里。", 403)


def bed_view(bed, slot):
    core = get_core()
    f = bed["flower"]
    return {
        "slot": slot,
        "flower": f,
        "flower_name": K.FLOWER_NAMES[f],
        "asset": K.flower_asset(f, bed["tstate"], bool(_flags(f) & F_HYDRA)),
        "stage": int(bed["stage"]),
        "growth": _r2(bed["growth"]),
        "moisture": _r2(bed["moisture"]),
        "watered": int(bed["watered"]),
        "tstate": int(bed["tstate"]),
    }


def water_all_unlocked(doc):
    """甘霖咒：水壶升到 Lv.2 自动学会；旧档里曾单独买过（perks.water_all=1）的也算。"""
    return has_perk(doc, "water_all") or int(doc.get("can_level", 0) or 0) >= K.WATER_ALL_CAN_LEVEL


def has_perk(doc, key):
    """Legacy save-doc perk flags (dbl_harvest / water_all); old saves without the field read as False."""
    p = doc.get("perks")
    if not isinstance(p, dict):
        return False
    try:
        return bool(int(p.get(key, 0) or 0))
    except (TypeError, ValueError):
        return False


def _perk_map(doc):
    p = doc.get("perks")
    if not isinstance(p, dict):
        p = {}
        doc["perks"] = p
    for k in K.PERK_KEYS:
        p.setdefault(k, 0)
    return p


def build_state(doc, slot):
    core = get_core()
    lib = core.lib
    seed, day = doc["seed"], doc["day"]
    harvests, gifted = _harvests_gifted(doc)
    unlocked = [core.unlocked(i, harvests, gifted) for i in range(K.NUM_ISLANDS)]
    islands = []
    for i in range(K.NUM_ISLANDS):
        isl = doc["islands"][i]
        natural = core.weather_for(seed, i, day)
        ov = doc["overrides"][i]
        beds = []
        for s in range(K.BEDS_PER_ISLAND):
            b = isl["beds"][s]
            beds.append(bed_view(b, s) if b is not None else None)
        ckey = K.ISLAND_COLLECTIBLE[i]
        islands.append({
            "id": i,
            "name": K.ISLAND_NAMES[i],
            "unlocked": bool(unlocked[i]),
            "spirit_awake": bool(core.spirit_awake(i, isl["harvests"])),
            "harvests": isl["harvests"],
            "goal": lib.island_goal(i),
            "gifted": isl["gifted"],
            "collectible": ckey,
            "collectible_name": K.COLLECTIBLE_NAMES[ckey],
            "spell": {"id": i, "name": K.SPELL_NAMES[i], "unlocked": bool(unlocked[i])},
            "weather": int(ov) if ov is not None else natural,
            "weather_natural": natural,
            "weather_overridden": ov is not None,
            "mulch": bool(doc["mulch"][i]),
            "beds": beds,
        })
    inv = doc["inventory"]
    seen = sum(1 for q in doc["almanac"]["best_quality"] if q >= 0)
    return {
        "version": doc["version"],
        "slot": slot,
        "seed": seed,
        "day": day,
        "coins": doc["coins"],
        "magic": doc["magic"],
        "magic_max": doc["magic_max"],
        "can_level": doc["can_level"],
        "water_left": doc["water_left"],
        "water_max": lib.water_capacity(doc["can_level"]),
        "bell": doc["bell"],
        # 2026-12-20 续调：拈花咒默认就会；甘霖咒随水壶升到 Lv.2 解锁（旧档买过的保留）
        "perks": {"dbl_harvest": True, "water_all": bool(water_all_unlocked(doc))},
        "story_complete": bool(core.story_complete(harvests, gifted)),
        "unlocked_islands": [i for i in range(K.NUM_ISLANDS) if unlocked[i]],
        "islands": islands,
        "inventory": {
            "seeds": list(inv["seeds"]),
            "flowers": list(inv["flowers"]),
            "collectibles": {k: int(inv["collectibles"][k]) for k in K.COLLECTIBLE_KEYS},
            "essences": list(inv["essences"]),
        },
        "almanac": {"seen_count": seen, "total": K.NUM_FLOWERS, "complete": seen == K.NUM_FLOWERS},
        "stats": dict(doc["stats"]),
    }


def almanac_view(doc):
    core = get_core()
    lib = core.lib
    _ensure_stock(doc)
    inv = doc["inventory"]
    unlocked = unlocked_list(doc)
    best = doc["almanac"]["best_quality"]
    seen_count = sum(1 for q in best if q >= 0)
    islands = []
    for i in range(K.NUM_ISLANDS):
        isl = doc["islands"][i]
        flowers = []
        for fid in range(i * 3, i * 3 + 3):
            row = core.flower(fid)
            flags = row["flags"]
            assets = (
                {c: K.HYDRANGEA_ASSETS[c] for c in K.HYDRANGEA_COLORS}
                if flags & F_HYDRA
                else {"default": K.flower_asset(fid)}
            )
            flowers.append({
                "id": fid,
                "name": K.FLOWER_NAMES[fid],
                "is_star": row["is_star"],
                "price": row["price"],
                "grow_days": row["grow_days"],
                "water_need": row["water_need"],
                "like_wx": row["like_wx"],
                "flags": flags,
                "traits": K.traits_of(flags),
                "seen": best[fid] >= 0,
                "best_quality": best[fid] if best[fid] >= 0 else None,
                "assets": assets,
                # 2026-12-20 续改：花事簿卡片上直接买种 / 看库存 / 手动售出
                "seed_price": K.seed_price(row["price"]),
                "seed_owned": int(inv["seeds"][fid]),
                "stock": int(inv["flowers"][fid]),
                "stock_value": int(sum(inv["flower_stock"][fid])),
                # 最新入库那朵的售价快照（下一次「卖 1 朵」/ 熬花露会取到它）；没有库存时为 0
                "stock_top": int(inv["flower_stock"][fid][-1]) if inv["flower_stock"][fid] else 0,
            })
        islands.append({
            "id": i,
            "name": K.ISLAND_NAMES[i],
            "emotion": K.ISLAND_EMOTIONS[i],
            "spirit": K.SPIRIT_NAMES[i],
            "unlocked": bool(unlocked[i]),
            "spirit_awake": bool(core.spirit_awake(i, isl["harvests"])),
            "gifted": bool(isl["gifted"]),
            "goal": lib.island_goal(i),
            "harvests": isl["harvests"],
            "flowers": flowers,
        })
    return {
        "coins": int(doc["coins"]),
        "total": K.NUM_FLOWERS,
        "seen_count": seen_count,
        "complete": seen_count == K.NUM_FLOWERS,
        "hydrangea_colors": {c: bool(doc["almanac"]["hydrangea"][c]) for c in K.HYDRANGEA_COLORS},
        "islands": islands,
    }


# ---------------------------------------------------------------------------
# C3: plant / water / harvest
# ---------------------------------------------------------------------------
def op_plant(doc, island, slot, flower):
    _require_unlocked(doc, island)
    beds = doc["islands"][island]["beds"]
    if beds[slot] is not None:
        raise ApiError("BED_OCCUPIED", "这块花圃已经种了花。")
    seeds = doc["inventory"]["seeds"]
    if seeds[flower] < 1:
        raise ApiError("NO_SEED", "种子袋里没有这种种子。")
    seeds[flower] -= 1
    bed = {
        "flower": flower,
        "stage": ST_SEED,
        "growth": 0.0,
        "moisture": K.INITIAL_MOISTURE,
        "watered": 0,
        "tstate": 0,
    }
    beds[slot] = bed
    return {"island": island, "slot": slot, "bed": bed_view(bed, slot)}


def op_water(doc, island, slot):
    _require_unlocked(doc, island)
    bed = doc["islands"][island]["beds"][slot]
    if bed is None:
        raise ApiError("BED_EMPTY", "这块花圃还没种东西呢。")
    if doc["water_left"] < 1:
        raise ApiError("NO_WATER", "今天的水壶空了。")
    bed["moisture"] = min(100.0, float(bed["moisture"]) + K.WATER_ADD)
    bed["watered"] = 1
    doc["water_left"] -= 1
    return {"island": island, "slot": slot, "bed": bed_view(bed, slot), "water_left": doc["water_left"]}


def op_harvest(doc, island, slot):
    core = get_core()
    _require_unlocked(doc, island)
    isl = doc["islands"][island]
    bed = isl["beds"][slot]
    if bed is None:
        raise ApiError("BED_EMPTY", "这块花圃还没种东西呢。")
    if bed["stage"] != ST_BLOOM:
        raise ApiError("NOT_BLOOMED", "花还没开呢，再等等。")
    f = bed["flower"]
    flags = _flags(f)
    wx = eff_weather(doc, island)
    price, quality = core.harvest_price(
        f, int(round(bed["moisture"])), wx, doc["bell"], bed["tstate"]
    )

    # inventory / stats / progress（2026-12-20 续改：收获不再直接得金币——花先入库，手动售出才加金币）
    inv = doc["inventory"]
    _ensure_stock(doc)
    doc["stats"]["total_harvests"] += 1
    isl["harvests"] += 1
    inv["flowers"][f] += 1
    inv["flower_stock"][f].append(int(price))

    # almanac
    best = doc["almanac"]["best_quality"]
    new_entry = best[f] < 0
    best[f] = max(best[f], quality)
    if flags & F_HYDRA:
        color = K.HYDRANGEA_COLORS[min(2, max(0, int(bed["tstate"])))]
        doc["almanac"]["hydrangea"][color] = True

    # dandelion gift on a windy day
    dg = None
    if (flags & F_GIFT) and wx == 1:  # WX_WIND
        seedv = (doc["seed"] + doc["day"] * 131 + island * 17 + slot) & 0x7FFFFFFF
        bonus = core.dandelion_gift(seedv)
        inv["seeds"][bonus] += 1
        dg = {"flower": bonus, "name": K.FLOWER_NAMES[bonus]}

    isl["beds"][slot] = None
    return {
        "island": island,
        "slot": slot,
        "flower": f,
        "flower_name": K.FLOWER_NAMES[f],
        "price": price,          # 这朵花的售价（已入库，等玩家在花事簿里手动售出）
        "quality": quality,
        "coins": doc["coins"],   # 收获本身不加金币
        "stock": inv["flowers"][f],
        "stock_value": int(sum(inv["flower_stock"][f])),
        "harvests": isl["harvests"],
        "goal": core.lib.island_goal(island),
        "spirit_awake_now": bool(core.spirit_awake(island, isl["harvests"])),
        "unlocked_new": [],
        "dandelion_gift": dg,
        "almanac": {"new_entry": new_entry, "best_quality": best[f]},
    }


# ---------------------------------------------------------------------------
# C4: cast / brew / shop
# ---------------------------------------------------------------------------
def op_cast(doc, island, spell):
    _require_unlocked(doc, island)
    if not unlocked_list(doc)[spell]:
        raise ApiError("SPELL_LOCKED", "这个法术还没学会呢。", 403)
    if doc["magic"] < 1:
        raise ApiError("NO_MAGIC", "今天的魔力点用完了。")
    before = eff_weather(doc, island)
    if spell == before:
        raise ApiError("SAME_WEATHER", "这里现在就是这种天气呀。")
    doc["magic"] -= 1
    doc["overrides"][island] = spell
    return {
        "island": island,
        "spell": spell,
        "weather_before": before,
        "weather_after": spell,
        "magic": doc["magic"],
    }


def op_brew(doc, island):
    _require_unlocked(doc, island)
    isl = doc["islands"][island]
    inv = doc["inventory"]
    if isl["gifted"]:
        raise ApiError("ALREADY_GIFTED", "这座岛的云灵已经收到花露了。")
    if inv["essences"][island] != 0:
        raise ApiError("ESSENCE_READY", "花露已经熬好了，先送给云灵吧。")
    star = island * 3
    if inv["flowers"][star] < 1:
        raise ApiError("NO_FLOWER", f"还缺一朵{('★' + K.FLOWER_NAMES[star])}。")
    ckey = K.ISLAND_COLLECTIBLE[island]
    if inv["collectibles"][ckey] < 2:
        raise ApiError("NO_COLLECTIBLE", f"还缺{ K.COLLECTIBLE_NAMES[ckey] }（要 2 个）。")
    _ensure_stock(doc)
    inv["flowers"][star] -= 1
    inv["flower_stock"][star].pop()   # 熬花露用掉一朵 ★花：连同它的售价快照一起出库
    inv["collectibles"][ckey] -= 2
    inv["essences"][island] = 1
    doc["stats"]["brews"] += 1
    return {
        "island": island,
        "essence": 1,
        "consumed": {"flower": star, "collectible": ckey, "qty": 2},
    }


def _sell_qty(data, have):
    """qty: omitted / None / "all" → sell everything; otherwise a strict int in 1..have."""
    q = data.get("qty")
    if "qty" not in data or q is None or q == "all":
        return have
    if not is_strict_int(q) or q < 1:
        raise ApiError("BAD_REQUEST", 'qty 应为正整数或 "all"。', 400)
    if q > have:
        raise ApiError("NOT_ENOUGH_STOCK", "库存没有这么多可以卖。")
    return int(q)


def op_sell(doc, data):
    """手动售出：花朵（花事簿里的收获库存）或采集物（顶栏那几个小圆点）换金币。"""
    item = data.get("item")
    if not isinstance(item, str) or item not in ("flower", "collectible"):
        raise ApiError("BAD_REQUEST", "item 应是 flower / collectible。", 400)
    inv = doc["inventory"]

    if item == "flower":
        flower = int_field(data, "flower", 0, K.NUM_FLOWERS - 1)
        _ensure_stock(doc)
        stock = inv["flower_stock"][flower]
        have = len(stock)
        if have < 1:
            raise ApiError("NO_STOCK", "花事簿里还没有这种花的库存。")
        qty = _sell_qty(data, have)
        sold = stock[-qty:]          # 从最新入库的那朵开始出
        del stock[-qty:]
        inv["flowers"][flower] -= qty
        gained = int(sum(sold))
        doc["coins"] += gained
        doc["stats"]["total_coins_earned"] += gained
        return {
            "item": "flower",
            "flower": flower,
            "name": K.FLOWER_NAMES[flower],
            "qty": qty,
            "gained": gained,
            "coins": doc["coins"],
            "left": inv["flowers"][flower],
            "stock_value": int(sum(stock)),
        }

    key = data.get("key")
    if not isinstance(key, str) or key not in K.COLLECTIBLE_KEYS:
        raise ApiError("BAD_REQUEST", "key 应是 " + " / ".join(K.COLLECTIBLE_KEYS) + "。", 400)
    bag = inv["collectibles"]
    have = int(bag[key])
    if have < 1:
        raise ApiError("NO_STOCK", "这种采集物还没有库存。")
    qty = _sell_qty(data, have)
    price = int(K.COLLECTIBLE_PRICES[key])
    gained = qty * price
    bag[key] = have - qty
    doc["coins"] += gained
    doc["stats"]["total_coins_earned"] += gained
    return {
        "item": "collectible",
        "key": key,
        "name": K.COLLECTIBLE_NAMES[key],
        "price": price,
        "qty": qty,
        "gained": gained,
        "coins": doc["coins"],
        "left": bag[key],
    }


def shop_view(doc):
    core = get_core()
    lib = core.lib
    unlocked = unlocked_list(doc)
    seeds = []
    for f in range(K.NUM_FLOWERS):
        if unlocked[f // 3]:
            seeds.append({
                "flower": f,
                "name": K.FLOWER_NAMES[f],
                "price": K.seed_price(core.flower(f)["price"]),
                "owned": doc["inventory"]["seeds"][f],
            })
    lvl = doc["can_level"]
    can = None
    if lvl < 2:
        can = {
            "level": lvl,
            "next_level": lvl + 1,
            "capacity": lib.water_capacity(lvl),
            "next_capacity": lib.water_capacity(lvl + 1),
            "price": K.CAN_PRICES[lvl],
        }
    return {
        "coins": doc["coins"],
        "seeds": seeds,
        "collectible_prices": {k: int(K.COLLECTIBLE_PRICES[k]) for k in K.COLLECTIBLE_KEYS},
        "upgrades": {"can": can},
        "bell": {"price": K.BELL_PRICE, "owned": bool(doc["bell"])},
        "perks": [],   # 小魔法不再出售：拈花咒默认就会，甘霖咒随水壶升级学会
        "mulch": {
            "price": K.MULCH_PRICE,
            "islands": [
                {"island": i, "active": bool(doc["mulch"][i])}
                for i in range(K.NUM_ISLANDS) if unlocked[i]
            ],
        },
    }


def op_shop_buy(doc, data):
    item = data.get("item")
    if not isinstance(item, str) or item not in ("seed", "can", "bell", "mulch"):
        raise ApiError("BAD_REQUEST", "item 应是 seed / can / bell / mulch。", 400)

    def pay(price):
        if doc["coins"] < price:
            raise ApiError("NOT_ENOUGH_COINS", "金币不够啦。")
        doc["coins"] -= price

    if item == "seed":
        flower = int_field(data, "flower", 0, K.NUM_FLOWERS - 1)
        if not unlocked_list(doc)[flower // 3]:
            raise ApiError("LOCKED_ISLAND", "这座岛还藏在雾里。", 403)
        price = K.seed_price(get_core().flower(flower)["price"])
        pay(price)
        doc["inventory"]["seeds"][flower] += 1
        return {"item": "seed", "flower": flower, "price": price, "coins": doc["coins"]}

    if item == "can":
        lvl = doc["can_level"]
        if lvl >= 2:
            raise ApiError("MAX_LEVEL", "水壶已经是最好的啦。")
        price = K.CAN_PRICES[lvl]
        pay(price)
        lib = get_core().lib
        doc["water_left"] += lib.water_capacity(lvl + 1) - lib.water_capacity(lvl)
        doc["can_level"] = lvl + 1
        return {
            "item": "can",
            "can_level": doc["can_level"],
            "water_left": doc["water_left"],
            "price": price,
            "coins": doc["coins"],
        }

    if item == "bell":
        if doc["bell"]:
            raise ApiError("ALREADY_OWNED", "幸运铃已经挂在扫帚上啦。")
        pay(K.BELL_PRICE)
        doc["bell"] = 1
        return {"item": "bell", "bell": 1, "price": K.BELL_PRICE, "coins": doc["coins"]}

    # mulch
    island = int_field(data, "island", 0, K.NUM_ISLANDS - 1)
    if not unlocked_list(doc)[island]:
        raise ApiError("LOCKED_ISLAND", "这座岛还藏在雾里。", 403)
    if doc["mulch"][island]:
        raise ApiError("MULCH_ACTIVE", "这座岛今天已经铺过护根草垫了。")
    pay(K.MULCH_PRICE)
    doc["mulch"][island] = 1
    return {"item": "mulch", "island": island, "mulch": True, "price": K.MULCH_PRICE, "coins": doc["coins"]}


# ---------------------------------------------------------------------------
# C5 (next_day / gift) is implemented here as well so the service is complete
# ---------------------------------------------------------------------------
def _event_keys(events):
    return [name for bit, name in EVENT_KEYS if events & bit]


def op_next_day(doc):
    core = get_core()
    lib = core.lib
    seed = doc["seed"]
    settled_day = doc["day"]
    islands_result = []

    for i in range(K.NUM_ISLANDS):
        ov = doc["overrides"][i]
        w = int(ov) if ov is not None else core.weather_for(seed, i, settled_day)
        isl = doc["islands"][i]
        slots = [s for s in range(K.BEDS_PER_ISLAND) if isl["beds"][s] is not None]
        # Moisture from `water` is already applied immediately (API_SPEC §1),
        # so the tick must always see watered=0.
        tick_in = [
            {
                "flower": isl["beds"][s]["flower"],
                "stage": isl["beds"][s]["stage"],
                "growth": isl["beds"][s]["growth"],
                "moisture": isl["beds"][s]["moisture"],
                "watered": 0,
                "tstate": isl["beds"][s]["tstate"],
            }
            for s in slots
        ]
        outs = core.tick(i, w, tick_in, mulch=int(doc["mulch"][i])) if slots else []
        beds_res = []
        for s, out in zip(slots, outs):
            bed = isl["beds"][s]
            bed["stage"] = int(out["stage"])
            bed["growth"] = float(out["growth"])
            bed["moisture"] = float(out["moisture"])
            bed["tstate"] = int(out["tstate"])
            ev = int(out["events"])
            beds_res.append({
                "slot": s,
                "flower": bed["flower"],
                "events": ev,
                "event_keys": _event_keys(ev),
                "stage": bed["stage"],
                "growth": _r2(bed["growth"]),
                "moisture": _r2(bed["moisture"]),
                "tstate": bed["tstate"],
            })
        doc["mulch"][i] = 0
        islands_result.append({"island": i, "weather": w, "beds": beds_res})

    # advance the day
    doc["day"] = settled_day + 1
    new_day = doc["day"]
    doc["overrides"] = [None] * K.NUM_ISLANDS
    doc["magic"] = min(doc["magic_max"], doc["magic"] + 1)
    doc["water_left"] = lib.water_capacity(doc["can_level"])
    for isl in doc["islands"]:
        for bed in isl["beds"]:
            if bed is not None:
                bed["watered"] = 0

    # morning drops for the new day (unlocked islands only)
    unlocked = unlocked_list(doc)
    collect = []
    bag = doc["inventory"]["collectibles"]
    for i in range(K.NUM_ISLANDS):
        if not unlocked[i]:
            continue
        w_new = core.weather_for(seed, i, new_day)
        ckey = K.COLLECTIBLE_OF_WEATHER[w_new]
        qty = 2 if w_new == i else 1
        bag[ckey] += qty
        collect.append({
            "island": i,
            "weather": w_new,
            "type": ckey,
            "type_name": K.COLLECTIBLE_NAMES[ckey],
            "qty": qty,
        })
    new_weathers = [core.weather_for(seed, i, new_day) for i in range(K.NUM_ISLANDS)]
    return {
        "settled_day": settled_day,
        "new_day": new_day,
        "islands": islands_result,
        "new_weathers": new_weathers,
        "collect": collect,
        "magic": doc["magic"],
        "water_left": doc["water_left"],
    }


def op_gift(doc, island):
    core = get_core()
    _require_unlocked(doc, island)
    isl = doc["islands"][island]
    inv = doc["inventory"]
    if isl["gifted"]:
        raise ApiError("ALREADY_GIFTED", "这座岛的云灵已经收到花露了。")
    if not core.spirit_awake(island, isl["harvests"]):
        raise ApiError("NOT_AWAKE", "云灵还没被花香唤醒呢（多摘几朵岛上的花）。")
    if inv["essences"][island] < 1:
        raise ApiError("NO_ESSENCE", "还没有熬好的情绪花露。")
    before = unlocked_list(doc)
    inv["essences"][island] -= 1
    isl["gifted"] = 1
    doc["stats"]["gifts"] += 1
    after = unlocked_list(doc)
    unlocked_new = [i for i in range(K.NUM_ISLANDS) if after[i] and not before[i]]
    h, g = _harvests_gifted(doc)
    return {
        "island": island,
        "gifted": True,
        "unlocked_new": unlocked_new,
        "story_complete": bool(core.story_complete(h, g)),
    }


# ---------------------------------------------------------------------------
# C6: save slots / export / import validation
# ---------------------------------------------------------------------------
def _invalid(msg):
    raise ApiError("INVALID_SAVE", f"存档数据不合法：{msg}", 400)


def _v_int(v, lo, hi, name):
    if not is_strict_int(v) or not (lo <= v <= hi):
        _invalid(name)
    return int(v)


def _v_num(v, lo, hi, name):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not (lo <= v <= hi):
        _invalid(name)
    return float(v)


def _expect_list(v, n, name):
    if not isinstance(v, list) or len(v) != n:
        _invalid(f"{name} 应为长度 {n} 的数组")
    return v


def validate_import(data):
    """Validate an exported SaveState document and return a clean copy."""
    if not isinstance(data, dict):
        _invalid("顶层应为对象")
    if data.get("version") != K.SAVE_VERSION or isinstance(data.get("version"), bool):
        _invalid("version 不受支持")
    seed = _v_int(data.get("seed"), 0, 2**31 - 1, "seed")
    day = _v_int(data.get("day"), 1, 10**7, "day")
    coins = _v_int(data.get("coins"), 0, 10**9, "coins")
    magic_max = _v_int(data.get("magic_max"), 3, 3, "magic_max")
    magic = _v_int(data.get("magic"), 0, magic_max, "magic")
    can_level = _v_int(data.get("can_level"), 0, 2, "can_level")
    water_left = _v_int(data.get("water_left"), 0, 7, "water_left")
    bell = _v_int(data.get("bell"), 0, 1, "bell")
    perks_in = data.get("perks")
    perks = {}
    for k in K.PERK_KEYS:
        v = perks_in.get(k) if isinstance(perks_in, dict) else None
        if v is None:
            v = 0
        if isinstance(v, bool):
            v = int(v)
        if not is_strict_int(v) or v not in (0, 1):
            _invalid(f"perks.{k}")
        perks[k] = int(v)

    overrides_in = _expect_list(data.get("overrides"), K.NUM_ISLANDS, "overrides")
    overrides = [None if o is None else _v_int(o, 0, 6, "overrides[]") for o in overrides_in]
    mulch_in = _expect_list(data.get("mulch"), K.NUM_ISLANDS, "mulch")
    mulch = [_v_int(m, 0, 1, "mulch[]") for m in mulch_in]

    islands_in = _expect_list(data.get("islands"), K.NUM_ISLANDS, "islands")
    islands = []
    for ii, isl in enumerate(islands_in):
        if not isinstance(isl, dict):
            _invalid(f"islands[{ii}] 应为对象")
        beds_in = _expect_list(isl.get("beds"), K.BEDS_PER_ISLAND, f"islands[{ii}].beds")
        beds = []
        for bi, b in enumerate(beds_in):
            if b is None:
                beds.append(None)
                continue
            if not isinstance(b, dict):
                _invalid(f"islands[{ii}].beds[{bi}] 应为对象或 null")
            beds.append({
                "flower": _v_int(b.get("flower"), 0, K.NUM_FLOWERS - 1, f"beds[{bi}].flower"),
                "stage": _v_int(b.get("stage"), 0, 3, f"beds[{bi}].stage"),
                "growth": _v_num(b.get("growth"), 0.0, 1000.0, f"beds[{bi}].growth"),
                "moisture": _v_num(b.get("moisture"), 0.0, 100.0, f"beds[{bi}].moisture"),
                "watered": _v_int(b.get("watered"), 0, 1, f"beds[{bi}].watered"),
                "tstate": _v_int(b.get("tstate"), 0, 2, f"beds[{bi}].tstate"),
            })
        islands.append({
            "harvests": _v_int(isl.get("harvests"), 0, 10**9, f"islands[{ii}].harvests"),
            "gifted": _v_int(isl.get("gifted"), 0, 1, f"islands[{ii}].gifted"),
            "beds": beds,
        })

    inv = data.get("inventory")
    if not isinstance(inv, dict):
        _invalid("inventory 应为对象")
    seeds_in = _expect_list(inv.get("seeds"), K.NUM_FLOWERS, "inventory.seeds")
    seeds = [_v_int(x, 0, 10**9, "inventory.seeds[]") for x in seeds_in]
    flowers_in = _expect_list(inv.get("flowers"), K.NUM_FLOWERS, "inventory.flowers")
    flowers = [_v_int(x, 0, 10**9, "inventory.flowers[]") for x in flowers_in]
    # 2026-12-20 续改：flower_stock（每朵库存花的售价快照列表）；旧版导出没有该字段 → 载入时按基础价补齐
    # （只校验形状/类型；长度与 flowers 对不上时由 _ensure_stock 补齐或截断）
    stock_in = inv.get("flower_stock")
    flower_stock = None
    if stock_in is not None:
        if not isinstance(stock_in, list) or len(stock_in) != K.NUM_FLOWERS:
            _invalid(f"inventory.flower_stock 应为长度 {K.NUM_FLOWERS} 的数组")
        flower_stock = []
        for fi, lst in enumerate(stock_in):
            if not isinstance(lst, list):
                _invalid(f"inventory.flower_stock[{fi}] 应为数组")
            vals = [_v_int(v, 0, 10**6, f"inventory.flower_stock[{fi}][]") for v in lst]
            flower_stock.append(vals)   # 长度若与 flowers 不一致，交给 _ensure_stock 补齐/截断
    coll_in = inv.get("collectibles")
    if not isinstance(coll_in, dict):
        _invalid("inventory.collectibles 应为对象")
    collectibles = {
        k: _v_int(coll_in.get(k), 0, 10**9, f"inventory.collectibles.{k}")
        for k in K.COLLECTIBLE_KEYS
    }
    ess_in = _expect_list(inv.get("essences"), K.NUM_ISLANDS, "inventory.essences")
    essences = [_v_int(x, 0, 99, "inventory.essences[]") for x in ess_in]

    alm = data.get("almanac")
    if not isinstance(alm, dict):
        _invalid("almanac 应为对象")
    bq_in = _expect_list(alm.get("best_quality"), K.NUM_FLOWERS, "almanac.best_quality")
    best_quality = [_v_int(x, -1, 2, "almanac.best_quality[]") for x in bq_in]
    hyd_in = alm.get("hydrangea")
    if not isinstance(hyd_in, dict):
        _invalid("almanac.hydrangea 应为对象")
    hydrangea = {}
    for c in K.HYDRANGEA_COLORS:
        v = hyd_in.get(c)
        if not isinstance(v, (bool, int)) or isinstance(v, float) or int(v) not in (0, 1):
            _invalid(f"almanac.hydrangea.{c}")
        hydrangea[c] = bool(v)

    st = data.get("stats")
    if not isinstance(st, dict):
        _invalid("stats 应为对象")
    stats = {
        k: _v_int(st.get(k), 0, 10**9, f"stats.{k}")
        for k in ("total_harvests", "total_coins_earned", "brews", "gifts")
    }

    doc = {
        "version": K.SAVE_VERSION,
        "seed": seed,
        "day": day,
        "coins": coins,
        "magic": magic,
        "magic_max": magic_max,
        "can_level": can_level,
        "water_left": water_left,
        "bell": bell,
        "perks": perks,
        "overrides": overrides,
        "mulch": mulch,
        "islands": islands,
        "inventory": {
            "seeds": seeds,
            "flowers": flowers,
            "flower_stock": flower_stock,
            "collectibles": collectibles,
            "essences": essences,
        },
        "almanac": {"best_quality": best_quality, "hydrangea": hydrangea},
        "stats": stats,
        "updated_at": _now(),
    }
    _ensure_stock(doc)   # old exports without flower_stock → base-price entries
    return doc


def active_game():
    """Return (slot, doc) for the active save slot or raise NO_GAME."""
    slot = db.get_active_slot()
    doc = db.load_doc(slot) if slot is not None else None
    if doc is None:
        raise ApiError("NO_GAME", "还没有翻开新的花事簿。", 404)
    _ensure_stock(doc)   # 旧档迁移：补上 flower_stock
    return slot, doc


def save_list():
    core = get_core()
    rows = db.all_slot_rows()
    slots = []
    for s in range(1, K.MAX_SLOTS + 1):
        if s in rows:
            doc = rows[s]
            h, g = _harvests_gifted(doc)
            slots.append({
                "slot": s,
                "exists": True,
                "day": doc.get("day"),
                "coins": doc.get("coins"),
                "islands_unlocked": sum(1 for i in range(K.NUM_ISLANDS) if core.unlocked(i, h, g)),
                "story_complete": bool(core.story_complete(h, g)),
                "updated_at": doc.get("updated_at"),
                "backups": db.list_backups(s),
            })
        else:
            slots.append({"slot": s, "exists": False})
    return {"active_slot": db.get_active_slot(), "slots": slots}


def new_game(slot, seed=None):
    if seed is None:
        seed = random.randint(0, 2**31 - 1)
    doc = new_doc(seed)
    db.backup_slot(slot)          # keep the overwritten save (no-op on an empty slot)
    db.save_doc(slot, doc)
    db.set_active_slot(slot)
    return {"slot": slot, "max_slot": K.MAX_SLOTS}, doc


def load_game(slot):
    doc = db.load_doc(slot)
    if doc is None:
        raise ApiError("SLOT_EMPTY", "这个存档位还是空的。", 404)
    _ensure_stock(doc)
    db.set_active_slot(slot)
    return {"slot": slot}, doc


def save_snapshot(active_slot, doc, target_slot):
    snap = copy.deepcopy(doc)
    snap["updated_at"] = _now()
    if target_slot != active_slot:
        db.backup_slot(target_slot)   # overwriting another save → keep its old version
    db.save_doc(target_slot, snap)
    return {"slot": target_slot, "saved_at": snap["updated_at"]}


def import_game(slot, data):
    doc = validate_import(data)
    db.backup_slot(slot)
    db.save_doc(slot, doc)
    db.set_active_slot(slot)
    return {"slot": slot}, doc


def restore_backup(slot, backup_id):
    """Put a slot's backup back into that slot (the replaced doc is backed up too)."""
    owner, doc = db.load_backup(backup_id)
    if doc is None or owner != slot:
        raise ApiError("NO_BACKUP", "找不到这份旧档备份。", 404)
    _ensure_stock(doc)
    doc["updated_at"] = _now()
    db.backup_slot(slot)
    db.save_doc(slot, doc)
    db.set_active_slot(slot)
    return {"slot": slot, "restored_from": backup_id}, doc
