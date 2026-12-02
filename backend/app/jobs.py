"""Background jobs for DATA HANDLE (v2.0.0).

Long-running work (ML training, report generation) runs in a daemon thread
so the HTTP request returns immediately with {job_id, status: "queued"}.
Progress and the final result live in the SQLite jobs table (storage.py),
so a job survives a page reload; the in-memory registry only tracks which
threads are currently running.

Retry policy: a failed attempt is retried up to `max_retries` (default 2)
with the retry count recorded on the job. Cancellation sets status
"cancelled" — a running step checks the flag between stages and stops.

Supported kinds:
- ml_train: payload is an MLTrainRequest dict. Result is the train_model
  dict (metrics + model_id). Progress: 0.1 queued/started, 0.5 training,
  1.0 done.
- report: payload is a ReportRequest dict. Result is the generate_report
  dict plus download_url. Progress: 0.1 started, 0.6 rendered, 1.0 done.
"""
from __future__ import annotations

import threading
import time

from . import engines, storage

_RUNNING: dict[str, threading.Thread] = {}
_CANCEL: set[str] = set()
_LOCK = threading.Lock()


def _is_cancelled(job_id: str) -> bool:
    return job_id in _CANCEL


def start_job(job_id: str) -> None:
    """Spawn the worker thread for an already-created job row."""
    job = storage.get_job(job_id)
    if not job:
        return
    t = threading.Thread(target=_run_with_retries, args=(job_id,), daemon=True)
    with _LOCK:
        _RUNNING[job_id] = t
    t.start()


def cancel_job(job_id: str) -> bool:
    job = storage.get_job(job_id)
    if not job:
        return False
    if job["status"] in ("completed", "failed", "cancelled"):
        return False
    _CANCEL.add(job_id)
    storage.update_job(job_id, status="cancelled", error="cancelled by user")
    return True


def _run_with_retries(job_id: str) -> None:
    job = storage.get_job(job_id)
    if not job:
        return
    attempt = 0
    while True:
        try:
            _run_once(job_id, job)
            return
        except Exception as e:  # noqa: BLE001 - record + retry, never crash thread
            if _is_cancelled(job_id):
                return
            attempt += 1
            storage.update_job(job_id, error=str(e), retries=attempt)
            if attempt > job.get("max_retries", 2):
                storage.update_job(job_id, status="failed")
                return
            time.sleep(1.0)  # brief back-off before retry
            job = storage.get_job(job_id)
            if not job or _is_cancelled(job_id):
                return


def _run_once(job_id: str, job: dict) -> None:
    kind = job["kind"]
    payload = job.get("payload") or {}
    storage.update_job(job_id, status="running", progress=0.1)
    if kind == "ml_train":
        from .models import MLTrainRequest

        req = MLTrainRequest(**payload)
        df = storage.load_dataset(req.dataset_id)
        if _is_cancelled(job_id):
            return
        storage.update_job(job_id, progress=0.5)
        result = engines.train_model(df, req.target, req.features, req.task,
                                     req.model, req.test_size)
        if _is_cancelled(job_id):
            return
        storage.update_job(job_id, status="completed", progress=1.0, result=result)
    elif kind == "report":
        from .models import ReportRequest

        req = ReportRequest(**payload)
        df = storage.load_dataset(req.dataset_id)
        if _is_cancelled(job_id):
            return
        storage.update_job(job_id, progress=0.6)
        result = engines.generate_report(df, req.title, req.format,
                                         storage.REPORTS_DIR)
        result = {**result, "download_url": f"/reports/{result['filename']}"}
        if _is_cancelled(job_id):
            return
        storage.update_job(job_id, status="completed", progress=1.0, result=result)
    else:
        raise ValueError(f"unknown job kind: {kind}")
