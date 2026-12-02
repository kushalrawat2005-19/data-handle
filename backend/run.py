"""Run the DATA HANDLE backend: python run.py  (uvicorn on <host>:<port>).

Port comes from env DATA_HANDLE_PORT (or legacy API_PORT, or PORT for
PaaS hosts like Render), default 8000. Host comes from DATA_HANDLE_HOST,
default 127.0.0.1 (desktop: local only). Container/PaaS deploys set
DATA_HANDLE_HOST=0.0.0.0 and PORT via the platform (see render.yaml /
Dockerfile). When frozen by PyInstaller, the backend dir (sys._MEIPASS)
is added to sys.path so the bundled `app` package imports.
"""
import os
import sys
from pathlib import Path

if getattr(sys, "frozen", False):
    # PyInstaller onedir: the `app` package lives in the bundle dir
    # (sys._MEIPASS) — make sure it is importable.
    _bundle_dir = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    if str(_bundle_dir) not in sys.path:
        sys.path.insert(0, str(_bundle_dir))
    # Also add the directory containing the executable (same as _MEIPASS
    # in onedir mode, but harmless if different).
    _exe_dir = Path(sys.executable).parent
    if str(_exe_dir) not in sys.path:
        sys.path.insert(0, str(_exe_dir))
else:
    # Source run: ensure the backend dir (this file's parent) is on sys.path
    # so `app.main` resolves even when launched from another cwd.
    _backend_dir = Path(__file__).resolve().parent
    if str(_backend_dir) not in sys.path:
        sys.path.insert(0, str(_backend_dir))

import uvicorn  # noqa: E402

from app.main import app  # noqa: E402


def _port() -> int:
    for var in ("DATA_HANDLE_PORT", "API_PORT", "PORT"):
        raw = os.environ.get(var)
        if raw:
            try:
                return int(raw)
            except ValueError:
                pass
    return 8000


def _host() -> str:
    return os.environ.get("DATA_HANDLE_HOST", "127.0.0.1")


if __name__ == "__main__":
    uvicorn.run(app, host=_host(), port=_port())
