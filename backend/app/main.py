"""DATA HANDLE backend — FastAPI app (v2.0.0). Real computations only.

Production hardening (see docs/SECURITY_AUDIT.md):
- CORS origins from env ALLOWED_ORIGINS (default: localhost dev origins
  only). Never "*" with credentials — a "*" value disables credentials.
- Upload size limit from env MAX_UPLOAD_MB (default 50), enforced on
  Content-Length AND on the bytes actually read (chunked bodies lie).
- Upload validation: extension allowlist + magic-byte sniffing, so an
  executable or binary blob cannot be smuggled in as a "CSV".
- Simple in-memory per-IP rate limiting on expensive write endpoints
  (/upload, /ml/train, /jobs) from env RATE_LIMIT_PER_MINUTE (default 60).
- Structured request logging (method/path/status/ms only — never bodies,
  headers or tokens) + security response headers.
- /health (liveness) and /ready (readiness: data dir writable).
- Background jobs: POST /jobs, GET /jobs/{id}, POST /jobs/{id}/cancel.
- Optional Firebase Admin token verification: POST /auth/verify returns
  501 unless FIREBASE_SERVICE_ACCOUNT_JSON is set and firebase-admin is
  installed (see app/auth.py). Nothing is faked.
"""
from __future__ import annotations

import io
import logging
import os
import time
from collections import defaultdict
from pathlib import Path
from threading import Lock

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import auth as fb_auth
from . import engines, jobs as job_runner, storage
from .models import (AnomalyRequest, CleanRequest, EDARequest, ForecastRequest,
                     InsightsRequest, JobCreate, MLPredictRequest,
                     MLTrainRequest, ProjectCreate, ReportRequest,
                     SegmentRequest, SQLRequest, VisualizeRequest)

VERSION = "2.0.0"

# ------------------------------------------------------------------ config
log = logging.getLogger("data-handle")
logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)


def _env_origins() -> tuple[list[str], bool]:
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return (["http://localhost:3000", "http://localhost:5173",
                 "http://127.0.0.1:3000", "http://127.0.0.1:5173",
                 "http://localhost:8000"], True)
    origins = [o.strip() for o in raw.split(",") if o.strip()]
    if "*" in origins:
        # A wildcard origin must never be combined with credentials.
        return (["*"], False)
    return (origins, True)


ALLOWED_ORIGINS, ALLOW_CREDENTIALS = _env_origins()
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "50"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
RATE_LIMIT_PER_MINUTE = int(os.environ.get("RATE_LIMIT_PER_MINUTE", "60"))

app = FastAPI(title="DATA HANDLE API", version=VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=ALLOW_CREDENTIALS,
    allow_methods=["*"], allow_headers=["*"],
)

# ------------------------------------------------------------------ middleware
@app.middleware("http")
async def _guards(request: Request, call_next):
    # Reject oversized request bodies early (Content-Length can be absent
    # on chunked bodies — /upload also checks the bytes actually read).
    clen = request.headers.get("content-length")
    if clen is not None and request.method in ("POST", "PUT", "PATCH"):
        try:
            if int(clen) > MAX_UPLOAD_BYTES:
                return JSONResponse(
                    {"detail": f"request body exceeds {MAX_UPLOAD_MB} MB limit"},
                    status_code=413)
        except ValueError:
            pass
    start = time.monotonic()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("unhandled error %s %s", request.method, request.url.path)
        raise
    ms = (time.monotonic() - start) * 1000
    # Structured access log: method/path/status/duration only. Never log
    # bodies, query values or headers — they may carry tokens or data.
    log.info("%s %s %s %.1fms", request.method, request.url.path,
             response.status_code, ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


# ------------------------------------------------------------------ rate limit
_RATE: dict[str, list[float]] = defaultdict(list)
_RATE_LOCK = Lock()


def _check_rate_limit(request: Request, endpoint: str) -> None:
    """Sliding-window per-IP limiter for expensive write endpoints."""
    ip = request.client.host if request.client else "unknown"
    key = f"{ip}:{endpoint}"
    now = time.monotonic()
    window = 60.0
    with _RATE_LOCK:
        hits = [t for t in _RATE[key] if now - t < window]
        if len(hits) >= RATE_LIMIT_PER_MINUTE:
            raise HTTPException(
                429,
                f"rate limit exceeded for {endpoint} "
                f"({RATE_LIMIT_PER_MINUTE}/min); try again shortly")
        hits.append(now)
        _RATE[key] = hits


REPORTS_DIR = storage.REPORTS_DIR


def _load(ds_id: str) -> pd.DataFrame:
    try:
        return storage.load_dataset(ds_id)
    except FileNotFoundError:
        raise HTTPException(404, f"dataset {ds_id} not found")


@app.get("/")
def root():
    return {"service": "data-handle", "version": VERSION, "docs": "/docs",
            "health": "/health", "ready": "/ready"}


@app.get("/health")
def health():
    return {"status": "ok", "service": "data-handle", "version": VERSION}


@app.get("/ready")
def ready():
    try:
        probe = storage.DATA_DIR / ".ready-probe"
        probe.write_text("ok")
        probe.unlink()
        return {"status": "ready", "service": "data-handle",
                "version": VERSION, "data_dir_writable": True}
    except Exception as e:
        raise HTTPException(503, f"data dir not writable: {e}")


# ------------------------------------------------------------------ auth (optional Firebase Admin)
@app.post("/auth/verify")
async def auth_verify(request: Request):
    """Verify a Firebase ID token with the Admin SDK.

    Body: {"id_token": "<Firebase ID token>"}. Returns {uid, email,
    email_verified} on success, 401 on a bad token, and 501 when no
    Firebase Admin credentials are configured on this server — the
    endpoint never pretends a token is valid.
    """
    body = await request.json()
    token = (body or {}).get("id_token", "")
    if not token:
        raise HTTPException(400, "id_token is required")
    if not fb_auth.admin_available():
        raise HTTPException(
            501,
            "Firebase Admin is not configured on this server: "
            f"{fb_auth.admin_status().get('reason')}. "
            "Set FIREBASE_SERVICE_ACCOUNT_JSON and install firebase-admin "
            "(backend/requirements-optional.txt).")
    try:
        return fb_auth.verify_id_token(token)
    except ValueError as e:
        raise HTTPException(401, str(e))
    except RuntimeError as e:
        raise HTTPException(501, str(e))


@app.get("/auth/status")
def auth_status():
    return {"firebase_admin": fb_auth.admin_status()}


# ------------------------------------------------------------------ jobs
@app.post("/jobs", status_code=202)
def create_job(req: JobCreate, request: Request):
    _check_rate_limit(request, "jobs")
    job = storage.create_job(req.kind, req.payload)
    job_runner.start_job(job["id"])
    return {"job_id": job["id"], "status": "queued", "kind": req.kind}


@app.get("/jobs")
def list_jobs():
    return {"jobs": storage.list_jobs()}


@app.get("/jobs/{job_id}")
def get_job(job_id: str):
    job = storage.get_job(job_id)
    if not job:
        raise HTTPException(404, "job not found")
    return {"job_id": job["id"], "kind": job["kind"], "status": job["status"],
            "progress": job["progress"], "result": job["result"],
            "error": job["error"], "retries": job["retries"],
            "created_at": job["created_at"], "updated_at": job["updated_at"]}


@app.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str):
    if not job_runner.cancel_job(job_id):
        job = storage.get_job(job_id)
        if not job:
            raise HTTPException(404, "job not found")
        raise HTTPException(400, f"job is already {job['status']}")
    return {"job_id": job_id, "status": "cancelled"}


# ------------------------------------------------------------------ datasets
@app.get("/datasets")
def list_datasets():
    return {"datasets": storage.list_datasets()}


_ALLOWED_EXTS = (".csv", ".xlsx", ".xls", ".json")


def _validate_upload(name: str, raw: bytes) -> str | None:
    """Return an error message, or None if the upload looks acceptable."""
    lower = name.lower()
    if not lower.endswith(_ALLOWED_EXTS):
        return ("unsupported file type — upload a .csv, .xlsx, .xls or .json file "
                f"(got {Path(name).suffix or 'no extension'})")
    if len(raw) > MAX_UPLOAD_BYTES:
        return f"file exceeds the {MAX_UPLOAD_MB} MB upload limit"
    if not raw:
        return "file is empty"
    if lower.endswith((".xlsx",)):
        # Real .xlsx is a ZIP archive (PK\x03\x04); anything else is a fake.
        if not raw.startswith(b"PK\x03\x04"):
            return "file claims to be .xlsx but is not a valid Excel/ZIP file"
    elif lower.endswith((".xls",)):
        if not (raw.startswith(b"PK\x03\x04") or raw.startswith(b"\xd0\xcf\x11\xe0")):
            return "file claims to be .xls but is not a valid Excel file"
    elif lower.endswith(".json"):
        stripped = raw.lstrip()
        if not stripped.startswith((b"{", b"[")):
            return "file claims to be .json but does not start with { or ["
    else:  # .csv — reject binary blobs (NUL bytes) masquerading as CSV
        if b"\x00" in raw[:4096]:
            return "file claims to be .csv but contains binary (NUL) bytes"
    return None


@app.post("/upload")
async def upload(request: Request, file: UploadFile = File(...),
                 sheet: str | None = Query(None)):
    _check_rate_limit(request, "upload")
    name = file.filename or "upload"
    raw = await file.read()
    err = _validate_upload(name, raw)
    if err:
        raise HTTPException(400, err)
    try:
        if name.lower().endswith((".xlsx", ".xls")):
            df = pd.read_excel(io.BytesIO(raw), sheet_name=sheet or 0)
            if isinstance(df, dict):
                df = next(iter(df.values()))
        elif name.lower().endswith(".json"):
            df = pd.read_json(io.BytesIO(raw))
        else:
            df = pd.read_csv(io.BytesIO(raw))
    except Exception as e:
        raise HTTPException(400, f"could not parse file: {e}")
    if df.empty:
        raise HTTPException(400, "file contains no rows")
    meta = storage.register_dataset(name, df)
    return meta


@app.get("/datasets/{ds_id}/preview")
def preview(ds_id: str, limit: int = Query(10, ge=1, le=1000)):
    df = _load(ds_id)
    return {"rows": df.head(limit).fillna("").astype(str).to_dict(orient="records"),
            "columns": list(df.columns), "total_rows": int(len(df))}


@app.get("/datasets/{ds_id}/profile")
def profile(ds_id: str):
    return engines.profile_dataset(_load(ds_id))


@app.post("/datasets/{ds_id}/clean")
def clean(ds_id: str, req: CleanRequest):
    df = _load(ds_id)
    storage.push_undo(ds_id, df)
    try:
        out, stats = engines.clean_dataset(df, req.strategy)
    except ValueError as e:
        raise HTTPException(400, str(e))
    storage.save_dataset(out, ds_id)
    return {**stats, "rows": int(len(out)), "columns": list(out.columns)}


@app.post("/datasets/{ds_id}/undo")
def undo(ds_id: str):
    prev = storage.pop_undo(ds_id)
    if prev is None:
        raise HTTPException(400, "nothing to undo")
    storage.save_dataset(prev, ds_id)
    return {"status": "undone", "rows": int(len(prev))}


@app.post("/datasets/{ds_id}/eda")
def eda(ds_id: str, req: EDARequest | None = None):
    return engines.eda_dataset(_load(ds_id), target=(req.target if req else None))


@app.post("/datasets/{ds_id}/visualize")
def visualize(ds_id: str, req: VisualizeRequest):
    try:
        return engines.visualize(_load(ds_id), req.chart_type, req.x, req.y,
                                 req.group_by, req.bins)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ------------------------------------------------------------------ ML
@app.post("/ml/train")
def ml_train(req: MLTrainRequest, request: Request):
    _check_rate_limit(request, "ml_train")
    try:
        return engines.train_model(_load(req.dataset_id), req.target, req.features,
                                   req.task, req.model, req.test_size)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/ml/models")
def ml_models():
    return {"models": engines.list_models()}


@app.post("/ml/predict")
def ml_predict(req: MLPredictRequest):
    try:
        return {"model_id": req.model_id,
                "predictions": engines.predict_with_model(req.model_id, req.rows)}
    except FileNotFoundError as e:
        raise HTTPException(404, str(e))


# ------------------------------------------------------------------ predict
@app.post("/predict/forecast")
def forecast(req: ForecastRequest):
    try:
        return engines.forecast_series(_load(req.dataset_id), req.date_col,
                                       req.value_col, req.periods)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/predict/anomaly")
def anomaly(req: AnomalyRequest):
    try:
        return engines.detect_anomalies(_load(req.dataset_id), req.columns,
                                        req.contamination)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/predict/segment")
def segment(req: SegmentRequest):
    try:
        return engines.segment(_load(req.dataset_id), req.features, req.n_clusters)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ------------------------------------------------------------------ insights
@app.post("/insights")
def insights(req: InsightsRequest):
    return engines.generate_insights(_load(req.dataset_id), question=req.question,
                                     target=req.target)


# ------------------------------------------------------------------ SQL
@app.post("/sql/query")
def sql_query(req: SQLRequest):
    df = _load(req.dataset_id) if req.dataset_id else None
    try:
        return engines.run_sql(df, req.sql, req.dataset_id)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(400, f"query failed: {e}")


# ------------------------------------------------------------------ reports
@app.post("/reports")
def create_report(req: ReportRequest):
    df = _load(req.dataset_id)
    result = engines.generate_report(df, req.title, req.format, REPORTS_DIR)
    return {**result, "download_url": f"/reports/{result['filename']}"}


@app.get("/reports/{filename}")
def download_report(filename: str):
    path = REPORTS_DIR / Path(filename).name
    if not path.exists():
        raise HTTPException(404, "report not found")
    return FileResponse(path, filename=filename)


# ------------------------------------------------------------------ projects
@app.post("/projects")
def create_project(req: ProjectCreate):
    return storage.create_project(req.name, req.description or "", req.dataset_id)


@app.get("/projects")
def list_projects():
    return {"projects": storage.list_projects()}


@app.get("/projects/{pid}")
def get_project(pid: str):
    proj = storage.get_project(pid)
    if not proj:
        raise HTTPException(404, "project not found")
    return proj


@app.delete("/projects/{pid}")
def delete_project(pid: str):
    if not storage.delete_project(pid):
        raise HTTPException(404, "project not found")
    return {"status": "deleted", "id": pid}
