"""Pydantic request/response schemas for DATA HANDLE backend (v2.0.0).

Bounds on every numeric/list field are a security control: they cap the
work a single request can force the server to do (huge histograms, giant
forecasts, oversized row payloads). See docs/SECURITY_AUDIT.md.
"""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class CleanRequest(BaseModel):
    strategy: Literal[
        "drop_duplicates", "fill_mean", "fill_median", "fill_mode", "fill_zero",
        "drop_nulls", "remove_outliers_iqr", "normalize", "standardize",
        "convert_types",
    ]


class EDARequest(BaseModel):
    target: Optional[str] = None


class VisualizeRequest(BaseModel):
    chart_type: Literal["bar", "line", "pie", "scatter", "histogram", "box", "heatmap"]
    x: Optional[str] = None
    y: Optional[str] = None
    group_by: Optional[str] = None
    bins: int = Field(default=20, ge=1, le=200)


class MLTrainRequest(BaseModel):
    dataset_id: str
    target: Optional[str] = None
    features: list[str] = Field(default_factory=list, max_length=100)
    task: Literal["classification", "regression", "clustering"]
    model: Literal["logistic", "linear", "tree", "forest", "kmeans"] = "forest"
    test_size: float = Field(default=0.2, ge=0.05, le=0.5)


class MLPredictRequest(BaseModel):
    model_id: str = Field(max_length=64)
    rows: list[dict[str, Any]] = Field(max_length=1000)


class ForecastRequest(BaseModel):
    dataset_id: str
    date_col: str
    value_col: str
    periods: int = Field(default=12, ge=1, le=365)


class AnomalyRequest(BaseModel):
    dataset_id: str
    columns: list[str] = Field(default_factory=list, max_length=100)
    contamination: float = Field(default=0.05, ge=0.001, le=0.5)


class SegmentRequest(BaseModel):
    dataset_id: str
    features: list[str] = Field(default_factory=list, max_length=100)
    n_clusters: int = Field(default=3, ge=2, le=20)


class InsightsRequest(BaseModel):
    dataset_id: str
    question: Optional[str] = Field(default=None, max_length=2000)
    target: Optional[str] = None


class SQLRequest(BaseModel):
    dataset_id: Optional[str] = None
    sql: str = Field(max_length=20000)


class ReportRequest(BaseModel):
    dataset_id: str
    format: Literal["pdf", "excel", "csv"] = "pdf"
    title: str = Field(default="DATA HANDLE Report", max_length=200)


class ProjectCreate(BaseModel):
    name: str = Field(max_length=200)
    description: Optional[str] = Field(default="", max_length=2000)
    dataset_id: Optional[str] = None


# ------------------------------------------------------------------ jobs
class JobCreate(BaseModel):
    """Create a background job. Currently supported kinds: ml_train, report."""
    kind: Literal["ml_train", "report"]
    payload: dict[str, Any] = Field(default_factory=dict)
