/* garden.c — C core for 《云上花巫》 Cloudbloom Witch (v2)
 *
 * A watercolor picture-book garden game on seven floating cloud islands.
 * This C core is the authoritative rule engine; Flask loads it via ctypes:
 *
 *   weather_for()      deterministic daily weather per island / day
 *   garden_tick()      daily growth tick per planted bed (moisture, growth,
 *                      stage, flower traits, events)
 *   harvest_price()    harvest price + quality tier (care / weather / charm)
 *   spirit_awake() / island_unlocked() / story_complete()   progress checks
 *   dandelion_gift()   which seed a windy-day dandelion harvest gifts
 *   flower_*()         flower data table accessors
 *
 * Seven islands (chapter order) = seven weathers = seven spells:
 *   0 晨露岛 晨晴 WX_SUN    · 1 风铃岛 长风 WX_WIND  · 2 晚霞岛 暖霞 WX_GLOW
 *   3 雨后岛 阵雨 WX_RAIN   · 4 雪霁岛 飘雪 WX_SNOW  · 5 星夜岛 星夜 WX_STAR
 *   6 极光岛 极光 WX_AURORA
 * 21 flowers: 3 per island (flower id = island*3 + k, k=0 is the ★ island flower).
 *
 * Build:  python tools/build_core.py   ->  core/garden.dll
 * Test:   python tools/test_core.py
 */
#include <math.h>

#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API
#endif

#define NUM_ISLANDS     7
#define NUM_WX          7
#define NUM_FLOWERS     21
#define BEDS_PER_ISLAND 6

/* weather ids == island theme weathers == spell ids (spell i summons weather i) */
enum { WX_SUN = 0, WX_WIND, WX_GLOW, WX_RAIN, WX_SNOW, WX_STAR, WX_AURORA };

/* flower trait flags */
enum {
    F_STAR     = 1,   /* ★ island flower (its essence is the spirit's gift)          */
    F_GIFT     = 2,   /* 蒲公英: wind-day harvest also gifts a random seed             */
    F_HYDRA    = 4,   /* 绣球: colour deepens with rainy days 蓝(0)→紫(1)→粉(2)        */
    F_SNOWFAST = 8,   /* 腊梅: extra +1.0 growth on snow days                          */
    F_EPI      = 16   /* 昙花: blooms only on starry nights, and only for one night    */
};

/* garden_tick events bitmask */
enum {
    EV_GREW    = 1,   /* grew today                                       */
    EV_BLOOM   = 2,   /* just reached full bloom (stage 2 -> 3)           */
    EV_THIRSTY = 4,   /* not enough moisture: growth paused (no regress)  */
    EV_CLOSED  = 8,   /* 昙花 bloom closed after one night (not picked)   */
    EV_WAITING = 16   /* 昙花 ready but waiting for a starry night        */
};

/* growth stages */
enum { ST_SEED = 0, ST_SPROUT = 1, ST_BUD = 2, ST_BLOOM = 3 };

/* harvest quality tiers */
enum { Q_NORMAL = 0, Q_GOOD = 1, Q_PERFECT = 2 };

#define WATER_ADD 38.0f   /* moisture added by one watering          */
#define MULCH_KEEP 0.80f  /* evaporation multiplier when mulch is on */

/* daily weather weights per island, out of 100 (each row sums to 100).
 * The island's own theme weather dominates; aurora is rare elsewhere. */
static const int WX_WEIGHT[NUM_ISLANDS][NUM_WX] = {
    /*              SUN  WIND GLOW RAIN SNOW STAR AURORA */
    /* 0 晨露岛 */ { 55,  12,  10,  10,   2,   6,   5 },
    /* 1 风铃岛 */ { 15,  50,  10,  12,   2,   8,   3 },
    /* 2 晚霞岛 */ { 12,  12,  50,  10,   2,  10,   4 },
    /* 3 雨后岛 */ { 14,  10,  10,  48,   3,  10,   5 },
    /* 4 雪霁岛 */ { 12,  10,   8,   8,  48,  10,   4 },
    /* 5 星夜岛 */ { 10,   8,  10,   8,   4,  50,  10 },
    /* 6 极光岛 */ {  8,   8,   8,   4,  12,  15,  45 },
};

/* moisture change per daily tick (negative = evaporation, reduced by mulch) */
static const float WX_MOIST[NUM_WX] = {
    -22.0f,  /* 晨晴: bright sun dries the soil     */
    -30.0f,  /* 长风: drying wind                   */
    -16.0f,  /* 暖霞: mild warm evening             */
    +32.0f,  /* 阵雨: rain waters the beds          */
     -8.0f,  /* 飘雪: cold, slow evaporation        */
    -10.0f,  /* 星夜: cool night with dew           */
     -6.0f   /* 极光: still frosty air              */
};

/* flowers harvested on island i needed to wake its cloud spirit (花香唤醒) */
static const int ISLAND_GOAL[NUM_ISLANDS] = { 3, 4, 5, 6, 7, 8, 8 };

typedef struct {
    int island;      /* which island the flower belongs to           */
    int price;       /* base harvest price in coins                  */
    int grow_days;   /* growth points needed to bloom (1.0 per day)  */
    int water_need;  /* moisture threshold needed to grow            */
    int like_wx;     /* favourite weather (growth +0.5, price +10%)  */
    int flags;       /* F_* bits                                     */
} Flower;

/* 21 flowers, 3 per island; first of each island is the ★ island flower */
static const Flower FLOWERS[NUM_FLOWERS] = {
    /* 0 晨露岛 · 向阳盘花类 · 希望/期待 */
    { 0, 24, 4, 55, WX_SUN,  F_STAR },              /*  0 ★向日葵 */
    { 0, 12, 2, 45, WX_SUN,  0 },                   /*  1 雏菊     */
    { 0, 14, 3, 45, WX_SUN,  0 },                   /*  2 金盏花   */
    /* 1 风铃岛 · 风媒飘絮类 · 自由/勇气 */
    { 1, 20, 3, 35, WX_WIND, F_STAR | F_GIFT },     /*  3 ★蒲公英  */
    { 1, 16, 3, 45, WX_WIND, 0 },                   /*  4 风铃草   */
    { 1, 15, 3, 45, WX_WIND, 0 },                   /*  5 矢车菊   */
    /* 2 晚霞岛 · 薄瓣杯状类 · 温柔/依恋 */
    { 2, 28, 4, 45, WX_GLOW, F_STAR },              /*  6 ★虞美人  */
    { 2, 18, 3, 40, WX_GLOW, 0 },                   /*  7 花菱草   */
    { 2, 22, 4, 50, WX_GLOW, 0 },                   /*  8 郁金香   */
    /* 3 雨后岛 · 雨后水色类 · 释怀/治愈 */
    { 3, 30, 4, 70, WX_RAIN, F_STAR | F_HYDRA },    /*  9 ★绣球    */
    { 3, 20, 3, 60, WX_RAIN, 0 },                   /* 10 鸢尾     */
    { 3, 25, 4, 80, WX_RAIN, 0 },                   /* 11 荷花     */
    /* 4 雪霁岛 · 傲雪花木类 · 坚韧/沉静 */
    { 4, 32, 4, 40, WX_SNOW, F_STAR | F_SNOWFAST }, /* 12 ★腊梅    */
    { 4, 24, 4, 45, WX_SNOW, 0 },                   /* 13 红山茶   */
    { 4, 18, 3, 40, WX_SNOW, 0 },                   /* 14 雪滴花   */
    /* 5 星夜岛 · 夜开白花类 · 宁静/思念 */
    { 5, 45, 3, 50, WX_STAR, F_STAR | F_EPI },      /* 15 ★昙花    */
    { 5, 26, 3, 45, WX_STAR, 0 },                   /* 16 月见草   */
    { 5, 24, 4, 50, WX_STAR, 0 },                   /* 17 夜来香   */
    /* 6 极光岛 · 蓝紫幻光类 · 惊奇/憧憬 */
    { 6, 50, 5, 55, WX_AURORA, F_STAR },            /* 18 ★绿绒蒿  */
    { 6, 34, 4, 55, WX_AURORA, 0 },                 /* 19 蓝花楹   */
    { 6, 30, 4, 50, WX_AURORA, 0 },                 /* 20 蓝铃花   */
};

static int clamp_i(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }
static int clamp_island(int i) { return clamp_i(i, 0, NUM_ISLANDS - 1); }
static int clamp_flower(int f) { return clamp_i(f, 0, NUM_FLOWERS - 1); }

static unsigned int mix32(unsigned int s, unsigned int k, unsigned int salt) {
    unsigned int h = s * 0x9E3779B1u + k * 0x85EBCA77u + salt * 0xC2B2AE3Du;
    h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15;
    return h;
}
static float hashf(unsigned int seed, unsigned int k, unsigned int salt) {
    return (float)(mix32(seed, k, salt) & 0xFFFFFFu) / 16777216.0f;
}

/* ---------- meta ---------- */
API int core_version(void)      { return 2; }
API int num_islands(void)       { return NUM_ISLANDS; }
API int num_weathers(void)      { return NUM_WX; }
API int num_flowers(void)       { return NUM_FLOWERS; }
API int beds_per_island(void)   { return BEDS_PER_ISLAND; }

/* ---------- weather ---------- */
API int weather_theme(int island) { return clamp_island(island); }

API int weather_for(int seed, int island, int day) {
    island = clamp_island(island);
    if (day < 0) day = 0;
    float r = hashf((unsigned int)seed, (unsigned int)(day * 7 + island), 5u) * 100.0f;
    float acc = 0.0f;
    for (int w = 0; w < NUM_WX; w++) {
        acc += (float)WX_WEIGHT[island][w];
        if (r < acc) return w;
    }
    return clamp_island(island);
}

/* ---------- flower data table ---------- */
API int flower_island(int f)    { return FLOWERS[clamp_flower(f)].island; }
API int flower_price(int f)     { return FLOWERS[clamp_flower(f)].price; }
API int flower_grow_days(int f) { return FLOWERS[clamp_flower(f)].grow_days; }
API int flower_water_need(int f){ return FLOWERS[clamp_flower(f)].water_need; }
API int flower_like_wx(int f)   { return FLOWERS[clamp_flower(f)].like_wx; }
API int flower_flags(int f)     { return FLOWERS[clamp_flower(f)].flags; }
API int flower_is_star(int f)   { return (FLOWERS[clamp_flower(f)].flags & F_STAR) ? 1 : 0; }

/* ---------- helpers / progress ---------- */
API int water_capacity(int level) { return 3 + 2 * clamp_i(level, 0, 2); }
API int island_goal(int island)   { return ISLAND_GOAL[clamp_island(island)]; }

/* number of rainy days a hydrangea needs to reach each colour (0 blue 1 purple 2 pink) */
API int hydrangea_color(int flower, int tstate) {
    if (!(FLOWERS[clamp_flower(flower)].flags & F_HYDRA)) return 0;
    return clamp_i(tstate, 0, 2);
}

/* has the cloud spirit of this island woken up from the fragrance of its garden? */
API int spirit_awake(int island, int harvests_on_island) {
    island = clamp_island(island);
    return harvests_on_island >= ISLAND_GOAL[island] ? 1 : 0;
}

/* island 0 is always open; island i opens when island i-1's spirit is awake
 * AND it has been gifted a bottle of that island's ★ flower essence. */
API int island_unlocked(int island, const int *harvests, const int *gifted) {
    if (island <= 0) return 1;
    if (island >= NUM_ISLANDS) return 0;
    int prev = island - 1;
    int h = harvests ? harvests[prev] : 0;
    int g = gifted ? gifted[prev] : 0;
    return (h >= ISLAND_GOAL[prev] && g) ? 1 : 0;
}

/* the story is complete when every island's spirit has woken and received its essence */
API int story_complete(const int *harvests, const int *gifted) {
    for (int i = 0; i < NUM_ISLANDS; i++) {
        int h = harvests ? harvests[i] : 0;
        int g = gifted ? gifted[i] : 0;
        if (h < ISLAND_GOAL[i] || !g) return 0;
    }
    return 1;
}

/* seed gifted by harvesting a dandelion on a windy day (returns a flower id 0..20) */
API int dandelion_gift(int seed) {
    return (int)(mix32((unsigned int)seed, 77u, 99u) % (unsigned int)NUM_FLOWERS);
}

/* ---------- daily garden tick ----------
 * length n: one entry per planted bed (pass only planted beds).
 *   flower[i]     flower id 0..20
 *   stage/growth  current stage (0..3) and growth points
 *   moisture      current soil moisture 0..100
 *   watered[i]    1 if watered today
 *   tstate[i]     trait state: hydrangea rain-day count (0..2); 0 for others
 * outputs (may alias the inputs): stage_out, growth_out, moisture_out, tstate_out, events_out
 * events_out bitmask: EV_* above.
 *
 * Rules: growth pauses (never regresses) when moisture < water_need after today's
 * water/weather. Base +1.0 per growing day, +0.5 in the flower's favourite weather,
 * +1.0 more for 腊梅 on snow days. 昙花 only opens on starry nights and closes the
 * next night if not picked. 绣球 deepens colour with every rainy day.
 */
API void garden_tick(int island, int weather, int mulch, int n,
                     const int *flower,
                     const int *stage, const float *growth, const float *moisture,
                     const int *watered, const int *tstate,
                     int *stage_out, float *growth_out, float *moisture_out,
                     int *tstate_out, int *events_out) {
    (void)island; /* grass grows the same on every island; kept for API symmetry */
    weather = clamp_i(weather, 0, NUM_WX - 1);
    float evap = mulch ? MULCH_KEEP : 1.0f;
    float dwx = WX_MOIST[weather];
    if (dwx < 0.0f) dwx *= evap;

    for (int i = 0; i < n; i++) {
        int fl = clamp_flower(flower[i]);
        const Flower *F = &FLOWERS[fl];
        float gd = (float)F->grow_days;

        float m = moisture[i];
        if (watered && watered[i]) m += WATER_ADD;
        m += dwx;
        if (m < 0.0f) m = 0.0f;
        if (m > 100.0f) m = 100.0f;

        int ev = 0;
        float g = growth[i];
        int st = stage[i];
        int ts = tstate ? tstate[i] : 0;

        /* 昙花: a bloom lasts a single night. Still here next tick -> it closes. */
        if ((F->flags & F_EPI) && st == ST_BLOOM) {
            stage_out[i] = ST_BUD;
            growth_out[i] = gd * 0.55f;
            moisture_out[i] = m;
            if (tstate_out) tstate_out[i] = 0;
            events_out[i] = EV_CLOSED;
            continue;
        }

        if (m >= (float)F->water_need) {
            g += 1.0f;
            if (F->like_wx == weather) g += 0.5f;
            if ((F->flags & F_SNOWFAST) && weather == WX_SNOW) g += 1.0f;
            ev |= EV_GREW;
        } else {
            ev |= EV_THIRSTY;
        }

        /* 绣球: each rainy day deepens the colour 蓝 -> 紫 -> 粉 (max 2) */
        if ((F->flags & F_HYDRA) && weather == WX_RAIN && ts < 2) ts += 1;

        if (g >= gd) {
            if (F->flags & F_EPI) {
                if (weather == WX_STAR) {
                    if (st != ST_BLOOM) ev |= EV_BLOOM;
                    st = ST_BLOOM;
                } else {
                    st = ST_BUD;          /* waits, keeping its bud, for a starry night */
                    ev |= EV_WAITING;
                }
            } else {
                if (st != ST_BLOOM) ev |= EV_BLOOM;
                st = ST_BLOOM;
            }
        } else if (g >= gd * 0.60f) {
            st = ST_BUD;
        } else if (g >= gd * 0.25f) {
            st = ST_SPROUT;
        } else {
            st = ST_SEED;
        }

        stage_out[i] = st;
        growth_out[i] = g;
        moisture_out[i] = m;
        if (tstate_out) tstate_out[i] = ts;
        events_out[i] = ev;
    }
}

/* ---------- harvest price ----------
 * mult = 1.0 + 0.20 well-watered + 0.10 favourite weather + 0.15 lucky bell charm
 *        + 0.05 * hydrangea colour (blue 0, purple +5%, pink +10%)
 * quality: mult >= 1.45 perfect(2), >= 1.20 good(1), else normal(0).
 * Returns the coin price (rounded); writes quality to *quality_out if non-NULL.
 */
API int harvest_price(int flower, int moisture, int weather, int bell, int tstate, int *quality_out) {
    int fl = clamp_flower(flower);
    const Flower *F = &FLOWERS[fl];
    float mult = 1.0f;
    if (moisture >= F->water_need) mult += 0.20f;
    if (F->like_wx == clamp_i(weather, 0, NUM_WX - 1)) mult += 0.10f;
    if (bell) mult += 0.15f;
    if (F->flags & F_HYDRA) mult += 0.05f * (float)clamp_i(tstate, 0, 2);
    int q = Q_NORMAL;
    if (mult >= 1.45f) q = Q_PERFECT;
    else if (mult >= 1.20f) q = Q_GOOD;
    if (quality_out) *quality_out = q;
    return (int)lroundf((float)F->price * mult);
}
