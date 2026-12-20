"""Flask backend for 《云上花巫》 Cloudbloom Witch — implements API_SPEC.md.

Run:   python app.py            (default http://127.0.0.1:5000)
Env:   PORT (default 5000), CLOUDBLOOM_DB (default ./cloudbloom.db)
"""
import os
import threading
import traceback
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

import constants as K
import db
import game
from game import ApiError

ROOT = Path(__file__).resolve().parent
LOCK = threading.RLock()


# ---------------------------------------------------------------------------
# request helpers
# ---------------------------------------------------------------------------
def body_json():
    if not request.get_data():
        return {}
    data = request.get_json(silent=True)
    if data is None:
        raise ApiError("BAD_REQUEST", "请求体不是合法的 JSON。", 400)
    if not isinstance(data, dict):
        raise ApiError("BAD_REQUEST", "请求体应是 JSON 对象。", 400)
    return data


def req_int(data, key, lo, hi):
    return game.int_field(data, key, lo, hi)


def opt_int(data, key, lo, hi, default=None):
    if key not in data or data[key] is None:
        return default
    return game.int_field(data, key, lo, hi)


def _active():
    with LOCK:
        return game.active_game()


def _mutate(fn):
    """Run fn(doc) under the lock, auto-save to the active slot, return envelope."""
    with LOCK:
        slot, doc = game.active_game()
        result = fn(doc)
        doc["updated_at"] = db.now_iso()
        db.save_doc(slot, doc)
        return jsonify({"ok": True, "result": result, "state": game.build_state(doc, slot)})


# ---------------------------------------------------------------------------
# app factory
# ---------------------------------------------------------------------------
def create_app():
    db.init_db()
    app = Flask(__name__, static_folder=str(ROOT / "static"), static_url_path="/static")
    app.json.ensure_ascii = False
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0  # 本地游戏：静态文件不缓存，改完刷新即生效

    # --- error handling ----------------------------------------------------
    @app.errorhandler(ApiError)
    def handle_api_error(e):
        return jsonify({"ok": False, "error": {"code": e.code, "message": e.message}}), e.status

    @app.errorhandler(HTTPException)
    def handle_http_error(e):
        if request.path.startswith("/api/"):
            code = "NOT_FOUND" if e.code == 404 else "BAD_REQUEST"
            return jsonify({"ok": False, "error": {"code": code, "message": e.description or e.name}}), e.code
        return e

    @app.errorhandler(Exception)
    def handle_unexpected(e):
        app.logger.error("unhandled error on %s %s\n%s", request.method, request.path, traceback.format_exc())
        return jsonify({"ok": False, "error": {"code": "INTERNAL", "message": "服务器出了点小差错。"}}), 500

    # --- frontend (static/index.html; assets are served under /static/) -----
    @app.get("/")
    def index():
        return send_from_directory(str(ROOT / "static"), "index.html")

    # --- meta ---------------------------------------------------------------
    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "version": K.SAVE_VERSION, "core_version": game.get_core().lib.core_version()})

    # --- C2: read-only ------------------------------------------------------
    @app.get("/api/state")
    def state():
        with LOCK:
            slot, doc = game.active_game()
            return jsonify({"ok": True, "state": game.build_state(doc, slot)})

    @app.get("/api/almanac")
    def almanac():
        with LOCK:
            _, doc = game.active_game()
            return jsonify({"ok": True, "almanac": game.almanac_view(doc)})

    @app.get("/api/shop")
    def shop_get():
        with LOCK:
            _, doc = game.active_game()
            return jsonify({"ok": True, "shop": game.shop_view(doc)})

    # --- C3: plant / water / harvest ---------------------------------------
    @app.post("/api/plant")
    def plant():
        b = body_json()
        island = req_int(b, "island", 0, 6)
        slot = req_int(b, "slot", 0, 5)
        flower = req_int(b, "flower", 0, 20)
        return _mutate(lambda doc: game.op_plant(doc, island, slot, flower))

    @app.post("/api/water")
    def water():
        b = body_json()
        island = req_int(b, "island", 0, 6)
        slot = req_int(b, "slot", 0, 5)
        return _mutate(lambda doc: game.op_water(doc, island, slot))

    @app.post("/api/harvest")
    def harvest():
        b = body_json()
        island = req_int(b, "island", 0, 6)
        slot = req_int(b, "slot", 0, 5)
        return _mutate(lambda doc: game.op_harvest(doc, island, slot))

    # --- C4: cast / brew / shop buy ----------------------------------------
    @app.post("/api/cast")
    def cast():
        b = body_json()
        island = req_int(b, "island", 0, 6)
        spell = req_int(b, "spell", 0, 6)
        return _mutate(lambda doc: game.op_cast(doc, island, spell))

    @app.post("/api/brew")
    def brew():
        b = body_json()
        island = req_int(b, "island", 0, 6)
        return _mutate(lambda doc: game.op_brew(doc, island))

    @app.post("/api/shop")
    def shop_post():
        b = body_json()
        return _mutate(lambda doc: game.op_shop_buy(doc, b))

    @app.post("/api/sell")
    def sell_post():
        b = body_json()
        return _mutate(lambda doc: game.op_sell(doc, b))

    # --- C5: next_day / gift ------------------------------------------------
    @app.post("/api/next_day")
    def next_day():
        body_json()  # tolerate {} / empty body; reject malformed JSON
        return _mutate(game.op_next_day)

    @app.post("/api/gift")
    def gift():
        b = body_json()
        island = req_int(b, "island", 0, 6)
        return _mutate(lambda doc: game.op_gift(doc, island))

    # --- C6: save slots -----------------------------------------------------
    @app.get("/api/save")
    def save_get():
        with LOCK:
            return jsonify({"ok": True, **game.save_list()})

    @app.post("/api/save")
    def save_post():
        b = body_json()
        action = b.get("action")
        with LOCK:
            if action == "list":
                return jsonify({"ok": True, "result": game.save_list()})

            if action == "new":
                slot = opt_int(b, "slot", 1, K.MAX_SLOTS, 1)
                seed = opt_int(b, "seed", 0, 2**31 - 1, None)
                result, doc = game.new_game(slot, seed)
                return jsonify({"ok": True, "result": result, "state": game.build_state(doc, slot)})

            if action == "load":
                slot = req_int(b, "slot", 1, K.MAX_SLOTS)
                result, doc = game.load_game(slot)
                return jsonify({"ok": True, "result": result, "state": game.build_state(doc, slot)})

            if action == "save":
                slot = req_int(b, "slot", 1, K.MAX_SLOTS)
                active, doc = game.active_game()
                result = game.save_snapshot(active, doc, slot)
                return jsonify({"ok": True, "result": result, "state": game.build_state(doc, active)})

            if action == "export":
                active, doc = game.active_game()
                return jsonify({
                    "ok": True,
                    "result": {"data": doc},
                    "state": game.build_state(doc, active),
                })

            if action == "import":
                if "data" not in b:
                    raise ApiError("BAD_REQUEST", "缺少 data 字段。", 400)
                default_slot = db.get_active_slot() or 1
                slot = opt_int(b, "slot", 1, K.MAX_SLOTS, default_slot)
                result, doc = game.import_game(slot, b["data"])
                return jsonify({"ok": True, "result": result, "state": game.build_state(doc, slot)})

            if action == "restore_backup":
                slot = req_int(b, "slot", 1, K.MAX_SLOTS)
                backup_id = req_int(b, "backup_id", 1, 2**31 - 1)
                result, doc = game.restore_backup(slot, backup_id)
                return jsonify({"ok": True, "result": result, "state": game.build_state(doc, slot)})

            raise ApiError("BAD_REQUEST", "action 应是 new / load / save / list / export / import / restore_backup。", 400)

    return app


app = create_app()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")), debug=False)
