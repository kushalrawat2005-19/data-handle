"""Storage: dataset files on disk + JSON metadata registry, projects in SQLite.

Data directory resolution (in priority order):
1. env DATA_HANDLE_DATA_DIR — explicit override (used by tests, E2E runs and
   Electron, which passes app.getPath('userData')/data).
2. Frozen (PyInstaller) build with no override — the bundle dir is read-only
   / not user-writable, so use ~/DATA HANDLE/data.
3. Source checkout — backend/data next to this file.
MODELS_DIR / REPORTS_DIR always live under the same data dir.
"""
from __future__ import annotations

import json
import os
import sqlite3
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd


def resolve_data_dir() -> Path:
    """Return the data directory following the rules above."""
    env_dir = os.environ.get("DATA_HANDLE_DATA_DIR")
    if env_dir:
        return Path(env_dir).expanduser()
    if getattr(sys, "frozen", False):
        return Path.home() / "DATA HANDLE" / "data"
    return Path(__file__).resolve().parent.parent / "data"


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = resolve_data_dir()
MODELS_DIR = DATA_DIR / "models"
REPORTS_DIR = DATA_DIR / "reports"
REGISTRY = DATA_DIR / "datasets.json"
DB_PATH = DATA_DIR / "app.db"

for _d in (DATA_DIR, MODELS_DIR, REPORTS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------- datasets
def _load_registry() -> dict:
    if REGISTRY.exists():
        try:
            return json.loads(REGISTRY.read_text())
        except Exception:
            return {}
    return {}


def _save_registry(reg: dict) -> None:
    # Atomic write (temp file + os.replace) so a crash mid-write cannot
    # corrupt datasets.json and lose the whole registry.
    tmp = REGISTRY.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(reg, indent=2))
    os.replace(tmp, REGISTRY)


def register_dataset(name: str, df: pd.DataFrame, source: str = "upload",
                     owner: str = "local") -> dict:
    ds_id = uuid.uuid4().hex[:12]
    path = DATA_DIR / f"{ds_id}.parquet"
    try:
        df.to_parquet(path, index=False)
        fmt = "parquet"
    except Exception:
        path = DATA_DIR / f"{ds_id}.csv"
        df.to_csv(path, index=False)
        fmt = "csv"
    meta = {
        "id": ds_id,
        "name": name,
        "rows": int(len(df)),
        "columns": list(df.columns),
        "source": source,
        "format": fmt,
        "owner": owner,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    reg = _load_registry()
    reg[ds_id] = meta
    _save_registry(reg)
    return meta


def list_datasets(owner: str | None = None) -> list[dict]:
    """All datasets, or only one owner's when `owner` is given.

    Desktop is single-user (owner "local"). In cloud mode the backend
    passes the verified Firebase uid so users only ever see their own
    datasets — see docs/SECURITY_AUDIT.md § user isolation.
    """
    all_ds = list(_load_registry().values())
    if owner is None:
        return all_ds
    return [d for d in all_ds if d.get("owner", "local") == owner]


def get_dataset_meta(ds_id: str) -> dict | None:
    return _load_registry().get(ds_id)


def load_dataset(ds_id: str) -> pd.DataFrame:
    meta = get_dataset_meta(ds_id)
    if meta is None:
        raise FileNotFoundError(f"dataset {ds_id} not found")
    path = DATA_DIR / f"{ds_id}.{meta.get('format', 'parquet')}"
    if not path.exists():  # tolerate format mismatch
        for ext in ("parquet", "csv"):
            cand = DATA_DIR / f"{ds_id}.{ext}"
            if cand.exists():
                path = cand
                break
    if path.suffix == ".parquet":
        return pd.read_parquet(path)
    return pd.read_csv(path)


def save_dataset(df: pd.DataFrame, ds_id: str) -> None:
    meta = get_dataset_meta(ds_id)
    fmt = (meta or {}).get("format", "parquet")
    path = DATA_DIR / f"{ds_id}.{fmt}"
    if fmt == "parquet":
        df.to_parquet(path, index=False)
    else:
        df.to_csv(path, index=False)
    if meta:
        meta["rows"] = int(len(df))
        meta["columns"] = list(df.columns)
        reg = _load_registry()
        reg[ds_id] = meta
        _save_registry(reg)


# ---------------------------------------------------------------- undo stack
_UNDO: dict[str, list[pd.DataFrame]] = {}


def push_undo(ds_id: str, df: pd.DataFrame, max_depth: int = 10) -> None:
    stack = _UNDO.setdefault(ds_id, [])
    stack.append(df.copy(deep=True))
    if len(stack) > max_depth:
        stack.pop(0)


def pop_undo(ds_id: str) -> pd.DataFrame | None:
    stack = _UNDO.get(ds_id, [])
    if not stack:
        return None
    return stack.pop()


# ---------------------------------------------------------------- projects
def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            dataset_id TEXT,
            created_at TEXT,
            owner TEXT DEFAULT 'local'
        )"""
    )
    # Migrate pre-v2.0 databases that lack the owner column.
    cols = [r[1] for r in conn.execute("PRAGMA table_info(projects)")]
    if "owner" not in cols:
        conn.execute("ALTER TABLE projects ADD COLUMN owner TEXT DEFAULT 'local'")
    conn.execute(
        """CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'queued',
            progress REAL NOT NULL DEFAULT 0.0,
            payload TEXT DEFAULT '{}',
            result TEXT,
            error TEXT,
            retries INTEGER NOT NULL DEFAULT 0,
            max_retries INTEGER NOT NULL DEFAULT 2,
            owner TEXT DEFAULT 'local',
            created_at TEXT,
            updated_at TEXT
        )"""
    )
    conn.commit()
    return conn


# ---------------------------------------------------------------- jobs
def create_job(kind: str, payload: dict, owner: str = "local",
               max_retries: int = 2) -> dict:
    jid = uuid.uuid4().hex[:12]
    now = datetime.now(timezone.utc).isoformat()
    conn = _conn()
    conn.execute(
        "INSERT INTO jobs (id, kind, status, progress, payload, retries, "
        "max_retries, owner, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (jid, kind, "queued", 0.0, json.dumps(payload), 0, max_retries, owner, now, now),
    )
    conn.commit()
    conn.close()
    return get_job(jid)


def get_job(jid: str) -> dict | None:
    conn = _conn()
    row = conn.execute("SELECT * FROM jobs WHERE id=?", (jid,)).fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    d["payload"] = json.loads(d.get("payload") or "{}")
    d["result"] = json.loads(d["result"]) if d.get("result") else None
    return d


def update_job(jid: str, **fields) -> dict | None:
    allowed = {"status", "progress", "result", "error", "retries"}
    sets, vals = [], []
    for k, v in fields.items():
        if k not in allowed:
            continue
        sets.append(f"{k}=?")
        vals.append(json.dumps(v) if k == "result" else v)
    if not sets:
        return get_job(jid)
    sets.append("updated_at=?")
    vals.append(datetime.now(timezone.utc).isoformat())
    vals.append(jid)
    conn = _conn()
    conn.execute(f"UPDATE jobs SET {', '.join(sets)} WHERE id=?", vals)
    conn.commit()
    conn.close()
    return get_job(jid)


def list_jobs(owner: str | None = None, limit: int = 50) -> list[dict]:
    conn = _conn()
    if owner is None:
        rows = conn.execute(
            "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM jobs WHERE owner=? ORDER BY created_at DESC LIMIT ?",
            (owner, limit)).fetchall()
    conn.close()
    out = []
    for r in rows:
        d = dict(r)
        d["payload"] = json.loads(d.get("payload") or "{}")
        d["result"] = json.loads(d["result"]) if d.get("result") else None
        out.append(d)
    return out


# ---------------------------------------------------------------- projects (continued)


def create_project(name: str, description: str = "", dataset_id: str | None = None,
                   owner: str = "local") -> dict:
    pid = uuid.uuid4().hex[:12]
    now = datetime.now(timezone.utc).isoformat()
    conn = _conn()
    conn.execute(
        "INSERT INTO projects (id, name, description, dataset_id, created_at, owner) VALUES (?,?,?,?,?,?)",
        (pid, name, description, dataset_id, now, owner),
    )
    conn.commit()
    conn.close()
    return {"id": pid, "name": name, "description": description,
            "dataset_id": dataset_id, "created_at": now, "owner": owner}


def list_projects(owner: str | None = None) -> list[dict]:
    conn = _conn()
    if owner is None:
        rows = conn.execute("SELECT * FROM projects ORDER BY created_at DESC").fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM projects WHERE owner=? ORDER BY created_at DESC",
            (owner,)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_project(pid: str) -> dict | None:
    conn = _conn()
    row = conn.execute("SELECT * FROM projects WHERE id=?", (pid,)).fetchone()
    conn.close()
    return dict(row) if row else None


def delete_project(pid: str) -> bool:
    conn = _conn()
    cur = conn.execute("DELETE FROM projects WHERE id=?", (pid,))
    conn.commit()
    conn.close()
    return cur.rowcount > 0
