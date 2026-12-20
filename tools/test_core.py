"""ctypes test-suite for core/garden.dll.  Usage:  python tools/test_core.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from garden_core import *  # noqa: E402,F401,F403
from garden_core import GardenCore  # noqa: E402

core = GardenCore()
lib = core.lib
checks = 0


def ok(cond, msg):
    global checks
    checks += 1
    if not cond:
        sys.exit(f"FAIL: {msg}")


def near(a, b, msg, eps=1e-3):
    ok(abs(a - b) <= eps, f"{msg} (got {a}, want {b})")


# ---- meta -------------------------------------------------------------------
ok(lib.core_version() == 2, "version")
ok(lib.num_islands() == 7 and lib.num_weathers() == 7, "7 islands / 7 weathers")
ok(lib.num_flowers() == 21 and lib.beds_per_island() == 6, "21 flowers / 6 beds")
ok([lib.weather_theme(i) for i in range(7)] == list(range(7)), "theme weather == island id")
ok([lib.water_capacity(l) for l in (0, 1, 2, -1, 9)] == [3, 5, 7, 3, 7], "water_capacity")
ok([lib.island_goal(i) for i in range(7)] == [3, 4, 5, 6, 7, 8, 8], "island_goal")

# ---- flower table -----------------------------------------------------------
fl = core.flowers()
ok(len(fl) == 21, "21 flower rows")
for f in fl:
    ok(f["island"] == f["id"] // 3, f"flower {f['id']} island")
    ok(f["is_star"] == (f["id"] % 3 == 0), f"flower {f['id']} is_star")
    ok(f["like_wx"] == f["island"], f"flower {f['id']} likes its island weather")
    ok(f["price"] > 0 and 2 <= f["grow_days"] <= 5 and 35 <= f["water_need"] <= 80, f"flower {f['id']} stats")
# star flowers strictly most expensive on their island
for isl in range(7):
    grp = fl[isl * 3: isl * 3 + 3]
    ok(all(grp[0]["price"] > g["price"] for g in grp[1:]), f"island {isl} star flower priciest")
ok(fl[3]["flags"] == F_STAR | F_GIFT and fl[9]["flags"] == F_STAR | F_HYDRA, "dandelion / hydrangea flags")
ok(fl[12]["flags"] == F_STAR | F_SNOWFAST and fl[15]["flags"] == F_STAR | F_EPI, "wintersweet / epiphyllum flags")

# ---- weather ----------------------------------------------------------------
for isl in range(7):
    ok(all(lib.weather_for(1234, isl, d) == lib.weather_for(1234, isl, d) for d in range(20)), "weather deterministic")
N = 4000
for isl in range(7):
    counts = [0] * 7
    for d in range(N):
        w = lib.weather_for(20261219, isl, d)
        ok(0 <= w < 7, "weather in range")
        counts[w] += 1
    theme = max(range(7), key=lambda w: counts[w])
    ok(theme == isl, f"island {isl}: theme weather most frequent ({counts})")
    ok(counts[isl] / N > 0.40, f"island {isl}: theme >= 40% ({counts[isl] / N:.2f})")
    ok(all(c > 0 for c in counts), f"island {isl}: all 7 weathers occur ({counts})")
# aurora rare but real on non-aurora islands; calendar shape
cal = core.calendar(20261219, 0, 10)
ok(len(cal) == 10 and all(len(r) == 7 for r in cal), "calendar shape")
ok(0 < sum(lib.weather_for(20261219, 0, d) == WX_AURORA for d in range(N)) < N * 0.10, "aurora rare on island 0")

# ---- progress ---------------------------------------------------------------
H, G = [0] * 7, [0] * 7
ok(core.unlocked(0, H, G) and not core.unlocked(1, H, G), "island 0 open, 1 locked")
ok(not core.spirit_awake(0, 2) and core.spirit_awake(0, 3), "spirit_awake goal 3")
H[0], G[0] = 3, 0
ok(not core.unlocked(1, H, G), "need essence gift too")
G[0] = 1
ok(core.unlocked(1, H, G) and not core.unlocked(2, H, G), "island 1 opens after wake+gift")
ok(not core.unlocked(7, H, G) and core.unlocked(-1, H, G), "bounds")
ok(not core.story_complete(H, G), "story not complete")
H = [lib.island_goal(i) for i in range(7)]
G = [1] * 7
ok(core.story_complete(H, G) and core.unlocked(6, H, G), "story complete when all awake+gifted")
H[6] -= 1
ok(not core.story_complete(H, G), "last island goal matters")

# ---- dandelion gift ---------------------------------------------------------
ok(all(0 <= core.dandelion_gift(s) < 21 for s in range(500)), "gift in range")
ok(len({core.dandelion_gift(s) for s in range(300)}) == 21, "gift covers all 21 flowers")
ok(core.dandelion_gift(42) == core.dandelion_gift(42), "gift deterministic")


# ---- garden_tick ------------------------------------------------------------
def bed(flower, stage=0, growth=0.0, moisture=40.0, watered=1, tstate=0):
    return {"flower": flower, "stage": stage, "growth": growth, "moisture": moisture, "watered": watered, "tstate": tstate}


# daisy (1): grow 2, need 45, likes sun. seed -> sprout -> bloom in 2 watered neutral (glow) days
b = bed(1)
r = core.tick(0, WX_GLOW, [b])[0]
near(r["moisture"], 62, "daisy d1 moisture")
near(r["growth"], 1.0, "daisy d1 growth")
ok(r["stage"] == ST_SPROUT and r["events"] == EV_GREW, f"daisy d1 {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(0, WX_GLOW, [b])[0]
ok(r["stage"] == ST_BLOOM and r["events"] == EV_GREW | EV_BLOOM, f"daisy d2 {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(0, WX_GLOW, [b])[0]
ok(r["stage"] == ST_BLOOM and r["events"] == EV_GREW, f"daisy stays bloomed, no second EV_BLOOM {r}")
# in its favourite weather (sun) daisy banks +0.5 per day: 1.5 on day 1 -> bud
r = core.tick(0, WX_SUN, [bed(1)])[0]
near(r["growth"], 1.5, "daisy likes sun +0.5")
ok(r["stage"] == ST_BUD, f"daisy 1.5/2 is bud {r['stage']}")

# thirsty: no water + sun from 10 moisture -> 0 moisture, no growth, EV_THIRSTY, no regress
r = core.tick(0, WX_SUN, [bed(0, ST_BUD, 2.5, 10.0, watered=0)])[0]
ok(r["moisture"] == 0 and r["growth"] == 2.5 and r["stage"] == ST_BUD and r["events"] == EV_THIRSTY, f"thirsty {r}")
r = core.tick(0, WX_WIND, [bed(0, ST_BLOOM, 4.0, 0.0, watered=0)])[0]
ok(r["stage"] == ST_BLOOM and r["growth"] == 4.0 and r["events"] == EV_THIRSTY, f"bloom never regresses {r}")

# favourite weather bonus + mulch + clamps
r = core.tick(0, WX_SUN, [bed(0, moisture=80.0, watered=0)])[0]
near(r["growth"], 1.5, "sunflower likes sun (+0.5)")
near(r["moisture"], 58, "sun dries -22")
r = core.tick(0, WX_WIND, [bed(0, moisture=90.0, watered=0)])[0]
near(r["growth"], 1.0, "sunflower neutral in wind")
near(r["moisture"], 60, "wind dries -30")
r = core.tick(0, WX_SUN, [bed(0, moisture=20.0, watered=0)], mulch=1)[0]
near(r["moisture"], 2.4, "mulch keeps 20% (20 - 22*0.8)")
r = core.tick(0, WX_RAIN, [bed(0, moisture=90.0, watered=0)])[0]
ok(r["moisture"] == 100.0, "moisture clamps at 100")
r = core.tick(0, WX_RAIN, [bed(1, moisture=40.0, watered=0)])[0]
near(r["moisture"], 72, "rain adds +32"); near(r["growth"], 1.0, "rain grows non-rain-lover by 1.0")
r = core.tick(0, WX_AURORA, [bed(1, moisture=40.0, watered=0)])[0]
near(r["moisture"], 34, "aurora dries -6")

# 腊梅 (12): grow 4, need 40, snow-fast: snow day = 1.0 + 0.5 + 1.0 = 2.5
b = bed(12, moisture=60.0)
r = core.tick(4, WX_SNOW, [b])[0]
near(r["growth"], 2.5, "wintersweet snow growth 2.5")
ok(r["stage"] == ST_BUD, f"wintersweet 2.5/4 is bud {r['stage']}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(4, WX_SNOW, [b])[0]
ok(r["stage"] == ST_BLOOM and r["events"] & EV_BLOOM, f"wintersweet blooms on 2nd snow day {r}")
r = core.tick(4, WX_SUN, [bed(12, moisture=80.0, watered=0)])[0]
near(r["growth"], 1.0, "wintersweet normal day = 1.0")

# 昙花 (15): grow 3, need 50, likes star; blooms only on star night; lasts one night
b = bed(15, moisture=60.0)
r = core.tick(5, WX_SUN, [b])[0]
ok(r["stage"] == ST_SPROUT and not (r["events"] & EV_BLOOM), f"epi day1 {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(5, WX_GLOW, [b])[0]
ok(r["stage"] == ST_BUD and r["events"] == EV_GREW, f"epi day2 {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(5, WX_GLOW, [b])[0]
ok(r["stage"] == ST_BUD and (r["events"] & (EV_WAITING | EV_GREW)) == EV_WAITING | EV_GREW, f"epi waits {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(5, WX_STAR, [b])[0]
ok(r["stage"] == ST_BLOOM and r["events"] & EV_BLOOM, f"epi blooms on star night {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(5, WX_STAR, [b])[0]
ok(r["stage"] == ST_BUD and r["events"] == EV_CLOSED, f"epi closes after one night {r}")
near(r["growth"], 1.65, "epi back to 0.55*gd bud")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"])
r = core.tick(5, WX_STAR, [b])[0]
ok(r["stage"] == ST_BLOOM and r["events"] & EV_BLOOM, f"epi reblooms on next star night {r}")
# waiting epiphyllum does not bloom on sun even when very ready
r = core.tick(5, WX_SUN, [bed(15, ST_BUD, 2.9, 80.0)])[0]
ok(r["stage"] == ST_BUD and r["events"] == EV_GREW | EV_WAITING, f"epi sun no bloom {r}")

# 绣球 (9): grow 4, need 70, likes rain; rain day +1.5 growth & colour deepens 0->1->2
b = bed(9, moisture=40.0, tstate=0)
r = core.tick(3, WX_RAIN, [b])[0]
ok(r["moisture"] == 100.0 and r["tstate"] == 1 and r["stage"] == ST_SPROUT, f"hydra rain1 {r}")
near(r["growth"], 1.5, "hydrangea likes rain")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"], tstate=r["tstate"])
r = core.tick(3, WX_RAIN, [b])[0]
ok(r["tstate"] == 2 and r["stage"] == ST_BUD, f"hydra rain2 pink & bud {r}")
b.update(stage=r["stage"], growth=r["growth"], moisture=r["moisture"], tstate=r["tstate"])
r = core.tick(3, WX_RAIN, [b])[0]
ok(r["tstate"] == 2 and r["stage"] == ST_BLOOM, f"hydra rain3 blooms, colour capped at pink {r}")
r = core.tick(3, WX_SUN, [bed(9, moisture=90.0, watered=0, tstate=0)])[0]
ok(r["tstate"] == 0, "sunny day keeps colour")
ok(lib.hydrangea_color(9, 0) == 0 and lib.hydrangea_color(9, 1) == 1 and lib.hydrangea_color(9, 2) == 2, "hydrangea_color")
ok(lib.hydrangea_color(9, 7) == 2 and lib.hydrangea_color(0, 2) == 0, "hydrangea_color clamp/non-hydra")

# batch: mixed beds in one call + empty call
res = core.tick(0, WX_SUN, [bed(1, moisture=10.0, watered=0), bed(2), bed(0, moisture=70.0)])
ok(len(res) == 3 and res[0]["events"] == EV_THIRSTY and (res[1]["events"] & EV_GREW) and (res[2]["events"] & EV_GREW), "mixed batch")
ok(core.tick(0, WX_SUN, []) == [], "empty batch")

# ---- harvest_price ----------------------------------------------------------
p, q = core.harvest_price(1, 50, WX_WIND, 0, 0)      # daisy dry-ish? 50>=45 well-watered, not fav wx: 1.2
ok(p == 14 and q == Q_GOOD, f"daisy 1.2 -> 14 good ({p},{q})")
p, q = core.harvest_price(1, 50, WX_SUN, 0, 0)       # 1.3 -> 15.6 -> 16
ok(p == 16 and q == Q_GOOD, f"daisy 1.3 -> 16 good ({p},{q})")
p, q = core.harvest_price(1, 50, WX_SUN, 1, 0)       # 1.45 -> 17.4 -> 17
ok(p == 17 and q == Q_PERFECT, f"daisy 1.45 -> 17 perfect ({p},{q})")
p, q = core.harvest_price(1, 10, WX_RAIN, 0, 0)      # 1.0 -> 12 normal
ok(p == 12 and q == Q_NORMAL, f"daisy 1.0 -> 12 normal ({p},{q})")
p, q = core.harvest_price(0, 60, WX_SUN, 1, 0)       # sunflower: 1+0.2+0.1+0.15=1.45 -> 34.8 -> 35 perfect
ok(p == 35 and q == Q_PERFECT, f"sunflower 1.45 -> 35 perfect ({p},{q})")
# hydrangea colour adds 5% per step
p0, q0 = core.harvest_price(9, 80, WX_SUN, 1, 0)     # 1+0.2+0.15 = 1.35 good
p2, q2 = core.harvest_price(9, 80, WX_SUN, 1, 2)     # 1.45 perfect
ok(q0 == Q_GOOD and q2 == Q_PERFECT and abs((p2 - p0) - 3) <= 1, f"hydrangea colour bonus ({p0},{q0}) ({p2},{q2})")
# non-hydrangea ignores tstate
ok(core.harvest_price(1, 50, WX_SUN, 0, 2) == core.harvest_price(1, 50, WX_SUN, 0, 0), "tstate only for hydrangea")
# epiphyllum big price: 45 * 1.45 = 65.25 -> 65
p, q = core.harvest_price(15, 60, WX_STAR, 1, 0)
ok(p == 65 and q == Q_PERFECT, f"epiphyllum perfect ({p},{q})")

print(f"ALL {checks} CHECKS PASSED — garden core v{lib.core_version()} OK")
