"""Name / asset / pricing tables of 《云上花巫》 — mirrors API_SPEC.md §5 (Appendix A).

Numeric flower stats live in core/garden.c and are read at runtime through
GardenCore; this module only holds presentation names, asset paths and the
pricing rules frozen in API_SPEC.md §1.
"""

SAVE_VERSION = 1
NUM_ISLANDS = 7
NUM_FLOWERS = 21
BEDS_PER_ISLAND = 6
MAX_SLOTS = 7            # 7 save slots; overwritten slots keep backups in slot_backups

# --- weather / islands / spells / spirits (id 0..6) ---------------------------
WX_KEYS = ["sun", "wind", "glow", "rain", "snow", "star", "aurora"]
WX_NAMES = ["晨晴", "长风", "暖霞", "阵雨", "飘雪", "星夜", "极光"]

# 2026-12-20 诗意改名：岛名/云灵名（显示层；id 不变）
ISLAND_NAMES = ["晓雾岛", "风吟岛", "栖霞岛", "新雨岛", "映雪岛", "星垂岛", "极光岛"]
ISLAND_EMOTIONS = ["希望/期待", "自由/勇气", "温柔/依恋", "释怀/治愈", "坚韧/沉静", "宁静/思念", "惊奇/憧憬"]
SPELL_NAMES = ["唤晴术", "御风术", "暖霞术", "唤雨术", "护寒术", "唤月术", "极光术"]
SPIRIT_NAMES = ["露晞", "扶摇", "晚晴", "霁月", "听雪", "望舒", "惊鸿"]

ISLAND_ASSETS = [f"img/island{i + 1}.webp" for i in range(NUM_ISLANDS)]
SPIRIT_ASSETS = [f"img/spirits/spirit{i + 1}.webp" for i in range(NUM_ISLANDS)]

# --- collectibles -------------------------------------------------------------
COLLECTIBLE_KEYS = ["dew", "cloud", "star", "snow"]
COLLECTIBLE_NAMES = {"dew": "露水", "cloud": "云絮", "star": "星屑", "snow": "雪晶"}
# weather id -> collectible key dropped on a new day
COLLECTIBLE_OF_WEATHER = ["dew", "cloud", "cloud", "dew", "snow", "star", "star"]
# island i's own collectible (theme weather == island id)
ISLAND_COLLECTIBLE = COLLECTIBLE_OF_WEATHER

# --- flowers (id 0..20 = island*3 + k) ----------------------------------------
FLOWER_NAMES = [
    "向日葵", "雏菊", "金盏花",
    "蒲公英", "风铃草", "矢车菊",
    "虞美人", "花菱草", "郁金香",
    "绣球", "鸢尾", "荷花",
    "腊梅", "红山茶", "雪滴花",
    "昙花", "月见草", "夜来香",
    "绿绒蒿", "蓝花楹", "蓝铃花",
]
FLOWER_FILES = [
    "sunflower", "daisy", "marigold",
    "dandelion", "bellflower", "cornflower",
    "poppy", "california_poppy", "tulip",
    "hydrangea", "iris", "lotus",
    "wintersweet", "camellia", "snowdrop",
    "epiphyllum", "evening_primrose", "night_jasmine",
    "blue_poppy", "jacaranda", "bluebell",
]
HYDRANGEA_COLORS = ["blue", "purple", "pink"]  # tstate 0 / 1 / 2
HYDRANGEA_ASSETS = {c: f"img/flowers/hydrangea_{c}.webp" for c in HYDRANGEA_COLORS}

# flower trait flag bits (mirror garden_core / garden.c)
F_STAR, F_GIFT, F_HYDRA, F_SNOWFAST, F_EPI = 1, 2, 4, 8, 16
TRAIT_LABELS = [(F_STAR, "★"), (F_GIFT, "赠种"), (F_HYDRA, "雨变色"), (F_SNOWFAST, "雪快长"), (F_EPI, "夜开")]

# --- frozen rules / prices (API_SPEC.md §1) -----------------------------------
STARTER_COINS = 40
MAGIC_MAX = 3
STARTER_CAN_LEVEL = 0
STARTER_SEEDS = {0: 2, 1: 3, 2: 2}  # 向日葵×2, 雏菊×3, 金盏花×2
WATER_ADD = 38.0
INITIAL_MOISTURE = 40.0

# 2026-12-20 整体调价：一次性成长/便利与每日草垫对齐每日约 25–45 金的收入曲线
CAN_PRICES = [40, 80]  # price to go 0->1, 1->2
BELL_PRICE = 90        # +15% 收获价（永久）≈ 25–30 次收获回本
MULCH_PRICE = 10       # 每天少蒸发 20%（一岛一天）

# --- perks (2026-12-20 续调：不再在商店出售) -----------------------------------
# 拈花咒 dbl_harvest = 默认本领（一直都会）；甘霖咒 water_all = 水壶升到 Lv.2（满级 7 格）自动学会。
# PERK_KEYS 只保留存档文档里的旧字段名（旧存档 / 导出导入兼容，见 game.has_perk / validate_import）。
PERK_KEYS = ["dbl_harvest", "water_all"]
WATER_ALL_CAN_LEVEL = 2

# --- selling (2026-12-20 续改：收获先入库，手动售出才得金币) ---------------------
# 花朵按收获时的价格快照存进 inventory.flower_stock（见 game.py）；采集物按固定单价回收
COLLECTIBLE_PRICES = {"dew": 2, "cloud": 2, "star": 4, "snow": 3}


def seed_price(flower_price):
    """Shop seed price from the flower's base harvest price."""
    return (int(flower_price) * 2 + 2) // 5


def traits_of(flags):
    return [label for bit, label in TRAIT_LABELS if flags & bit]


def flower_asset(flower, tstate=0, is_hydrangea=False):
    """Asset path relative to static/ (hydrangea follows its colour tstate)."""
    if is_hydrangea:
        t = min(2, max(0, int(tstate)))
        return HYDRANGEA_ASSETS[HYDRANGEA_COLORS[t]]
    return f"img/flowers/{FLOWER_FILES[flower]}.webp"
