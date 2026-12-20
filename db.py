"""SQLite persistence for 《云上花巫》 — save slots holding SaveState JSON docs.

Physical schema (API_SPEC.md §3):
  slots(slot INTEGER PRIMARY KEY, doc TEXT, updated_at TEXT)   -- 7 save slots
  meta(key TEXT PRIMARY KEY, value TEXT)                       -- active_slot
  slot_backups(id PK, slot, doc, updated_at, day, coins, backed_up_at)
      -- automatic snapshots kept whenever a slot is overwritten (new/import/save/restore)

Every call opens its own connection (thread-safe for Flask's threaded server).
DB path: env CLOUDBLOOM_DB or <project root>/cloudbloom.db.
"""
import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / "cloudbloom.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS slots (
    slot       INTEGER PRIMARY KEY,
    doc        TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
);
CREATE TABLE IF NOT EXISTS slot_backups (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    slot         INTEGER NOT NULL,
    doc          TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    day          INTEGER,
    coins        INTEGER,
    backed_up_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_slot_backups_slot ON slot_backups(slot, id);
"""

BACKUP_KEEP = 3  # keep at most this many backups per slot (newest first)


def db_path():
    return os.environ.get("CLOUDBLOOM_DB") or str(DEFAULT_DB)


def now_iso():
    return datetime.now().isoformat(timespec="seconds")


def _conn():
    c = sqlite3.connect(db_path(), timeout=10)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    c = _conn()
    try:
        c.executescript(SCHEMA)
        c.commit()
    finally:
        c.close()


def get_active_slot():
    c = _conn()
    try:
        row = c.execute("SELECT value FROM meta WHERE key = 'active_slot'").fetchone()
    finally:
        c.close()
    if not row or row["value"] in (None, ""):
        return None
    try:
        return int(row["value"])
    except ValueError:
        return None


def set_active_slot(slot):
    c = _conn()
    try:
        if slot is None:
            c.execute("DELETE FROM meta WHERE key = 'active_slot'")
        else:
            c.execute(
                "INSERT INTO meta(key, value) VALUES('active_slot', ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (str(int(slot)),),
            )
        c.commit()
    finally:
        c.close()


def load_doc(slot):
    c = _conn()
    try:
        row = c.execute("SELECT doc FROM slots WHERE slot = ?", (int(slot),)).fetchone()
    finally:
        c.close()
    return json.loads(row["doc"]) if row else None


def save_doc(slot, doc):
    """Write save doc into slot (doc['updated_at'] must already be set)."""
    c = _conn()
    try:
        c.execute(
            "INSERT INTO slots(slot, doc, updated_at) VALUES(?, ?, ?) "
            "ON CONFLICT(slot) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at",
            (int(slot), json.dumps(doc, ensure_ascii=False), doc.get("updated_at", now_iso())),
        )
        c.commit()
    finally:
        c.close()


def all_slot_rows():
    """Return {slot: doc} for existing slots."""
    c = _conn()
    try:
        rows = c.execute("SELECT slot, doc FROM slots ORDER BY slot").fetchall()
    finally:
        c.close()
    return {int(r["slot"]): json.loads(r["doc"]) for r in rows}


def backup_slot(slot, keep=BACKUP_KEEP):
    """Copy the doc currently in `slot` into slot_backups (call BEFORE overwriting).

    No-op when the slot is empty. Keeps the newest `keep` backups per slot.
    """
    c = _conn()
    try:
        row = c.execute("SELECT doc, updated_at FROM slots WHERE slot = ?", (int(slot),)).fetchone()
        if not row:
            return False
        try:
            doc = json.loads(row["doc"])
        except ValueError:
            doc = {}
        c.execute(
            "INSERT INTO slot_backups(slot, doc, updated_at, day, coins, backed_up_at) VALUES(?, ?, ?, ?, ?, ?)",
            (int(slot), row["doc"], row["updated_at"], doc.get("day"), doc.get("coins"), now_iso()),
        )
        c.execute(
            "DELETE FROM slot_backups WHERE slot = ? AND id NOT IN "
            "(SELECT id FROM slot_backups WHERE slot = ? ORDER BY id DESC LIMIT ?)",
            (int(slot), int(slot), int(keep)),
        )
        c.commit()
        return True
    finally:
        c.close()


def list_backups(slot):
    """Return backups of `slot`, newest first."""
    c = _conn()
    try:
        rows = c.execute(
            "SELECT id, updated_at, day, coins, backed_up_at FROM slot_backups WHERE slot = ? ORDER BY id DESC",
            (int(slot),),
        ).fetchall()
    finally:
        c.close()
    return [dict(r) for r in rows]


def load_backup(backup_id):
    """Return (slot, doc) of a backup row, or (None, None)."""
    c = _conn()
    try:
        row = c.execute("SELECT slot, doc FROM slot_backups WHERE id = ?", (int(backup_id),)).fetchone()
    finally:
        c.close()
    if not row:
        return None, None
    return int(row["slot"]), json.loads(row["doc"])
