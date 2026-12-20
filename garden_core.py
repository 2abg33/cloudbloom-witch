"""ctypes wrapper around core/garden.dll — the C rule engine of 《云上花巫》.

Flask (app.py) and the tests both go through this wrapper; nothing else calls
the DLL directly.  Build the DLL first:  python tools/build_core.py
"""
import ctypes as C
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_LIB = ROOT / "core" / ("garden.dll" if os.name == "nt" else "garden.so")

# --- constants mirrored from core/garden.c -------------------------------
# weather ids == island theme weathers == spell ids
WX_SUN, WX_WIND, WX_GLOW, WX_RAIN, WX_SNOW, WX_STAR, WX_AURORA = range(7)
WX_KEYS = ["sun", "wind", "glow", "rain", "snow", "star", "aurora"]

# flower trait flags
F_STAR, F_GIFT, F_HYDRA, F_SNOWFAST, F_EPI = 1, 2, 4, 8, 16

# garden_tick events bitmask
EV_GREW, EV_BLOOM, EV_THIRSTY, EV_CLOSED, EV_WAITING = 1, 2, 4, 8, 16

# growth stages
ST_SEED, ST_SPROUT, ST_BUD, ST_BLOOM = 0, 1, 2, 3

# harvest quality
Q_NORMAL, Q_GOOD, Q_PERFECT = 0, 1, 2

_i, _f = C.c_int, C.c_float
_ip, _fp = C.POINTER(_i), C.POINTER(_f)


class GardenCore:
    def __init__(self, path=None):
        self.lib = lib = C.CDLL(str(path or os.environ.get("GARDEN_DLL") or DEFAULT_LIB))
        sig = [
            ("core_version", _i, []), ("num_islands", _i, []), ("num_weathers", _i, []),
            ("num_flowers", _i, []), ("beds_per_island", _i, []),
            ("weather_theme", _i, [_i]), ("weather_for", _i, [_i, _i, _i]),
            ("flower_island", _i, [_i]), ("flower_price", _i, [_i]),
            ("flower_grow_days", _i, [_i]), ("flower_water_need", _i, [_i]),
            ("flower_like_wx", _i, [_i]), ("flower_flags", _i, [_i]),
            ("flower_is_star", _i, [_i]),
            ("water_capacity", _i, [_i]), ("island_goal", _i, [_i]),
            ("hydrangea_color", _i, [_i, _i]),
            ("spirit_awake", _i, [_i, _i]),
            ("island_unlocked", _i, [_i, _ip, _ip]),
            ("story_complete", _i, [_ip, _ip]),
            ("dandelion_gift", _i, [_i]),
            ("garden_tick", None, [_i, _i, _i, _i, _ip, _ip, _fp, _fp, _ip, _ip, _ip, _fp, _fp, _ip, _ip]),
            ("harvest_price", _i, [_i, _i, _i, _i, _i, _ip]),
        ]
        for name, res, args in sig:
            fn = getattr(lib, name)
            fn.restype, fn.argtypes = res, args

    # --- data table ------------------------------------------------------
    def flower(self, f):
        L = self.lib
        return {
            "id": f, "island": L.flower_island(f), "price": L.flower_price(f),
            "grow_days": L.flower_grow_days(f), "water_need": L.flower_water_need(f),
            "like_wx": L.flower_like_wx(f), "flags": L.flower_flags(f),
            "is_star": bool(L.flower_is_star(f)),
        }

    def flowers(self):
        return [self.flower(f) for f in range(self.lib.num_flowers())]

    # --- rules -----------------------------------------------------------
    def weather_for(self, seed, island, day):
        return self.lib.weather_for(seed, island, day)

    def calendar(self, seed, day, days=1):
        """[[weather per island] for each day]  shape days x 7"""
        return [[self.lib.weather_for(seed, isl, day + d) for isl in range(self.lib.num_islands())]
                for d in range(days)]

    def tick(self, island, weather, beds, mulch=0):
        """beds: list of dicts with keys flower, stage, growth, moisture, watered, tstate.
        Returns a list of dicts with stage, growth, moisture, tstate, events."""
        n = len(beds)
        if n == 0:
            return []
        fl = (_i * n)(*[int(b["flower"]) for b in beds])
        st = (_i * n)(*[int(b.get("stage", 0)) for b in beds])
        gr = (_f * n)(*[float(b.get("growth", 0.0)) for b in beds])
        mo = (_f * n)(*[float(b.get("moisture", 0.0)) for b in beds])
        wa = (_i * n)(*[int(b.get("watered", 0)) for b in beds])
        ts = (_i * n)(*[int(b.get("tstate", 0)) for b in beds])
        so, go, moo, tso, eo = (_i * n)(), (_f * n)(), (_f * n)(), (_i * n)(), (_i * n)()
        self.lib.garden_tick(island, weather, mulch, n, fl, st, gr, mo, wa, ts, so, go, moo, tso, eo)
        return [{"stage": so[k], "growth": go[k], "moisture": moo[k], "tstate": tso[k], "events": eo[k]}
                for k in range(n)]

    def harvest_price(self, flower, moisture, weather, bell=0, tstate=0):
        q = _i(0)
        price = self.lib.harvest_price(int(flower), int(moisture), int(weather), int(bell), int(tstate), C.byref(q))
        return price, q.value

    def spirit_awake(self, island, harvests_on_island):
        return bool(self.lib.spirit_awake(int(island), int(harvests_on_island)))

    def unlocked(self, island, harvests, gifted):
        n = self.lib.num_islands()
        h = (_i * n)(*[int(x) for x in harvests])
        g = (_i * n)(*[int(x) for x in gifted])
        return bool(self.lib.island_unlocked(int(island), h, g))

    def story_complete(self, harvests, gifted):
        n = self.lib.num_islands()
        h = (_i * n)(*[int(x) for x in harvests])
        g = (_i * n)(*[int(x) for x in gifted])
        return bool(self.lib.story_complete(h, g))

    def dandelion_gift(self, seed):
        return self.lib.dandelion_gift(int(seed))


if __name__ == "__main__":
    core = GardenCore()
    print("garden core v%d: %d islands, %d weathers, %d flowers" % (
        core.lib.core_version(), core.lib.num_islands(), core.lib.num_weathers(), core.lib.num_flowers()))
