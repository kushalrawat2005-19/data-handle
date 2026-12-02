"""Real analytics engines for DATA HANDLE — pandas / numpy / scipy /
scikit-learn / duckdb. No fake stats: every number is computed from the data.
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats as scipy_stats

# Models live under the storage data dir (env override / frozen-home aware),
# so PyInstaller builds and E2E temp dirs share one location with storage.
from .storage import MODELS_DIR


def _clean(v):
    """Make a value JSON-safe."""
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        f = float(v)
        return f if np.isfinite(f) else None
    if isinstance(v, (np.bool_,)):
        return bool(v)
    if pd.isna(v):
        return None
    if isinstance(v, (pd.Timestamp,)):
        return v.isoformat()
    return v


def _num(x):
    try:
        f = float(x)
        return f if np.isfinite(f) else None
    except Exception:
        return None


# ------------------------------------------------------------------ profile
def profile_dataset(df: pd.DataFrame) -> dict:
    numeric = df.select_dtypes(include=[np.number])
    columns: dict[str, Any] = {}
    for col in df.columns:
        s = df[col]
        info: dict[str, Any] = {
            "dtype": str(s.dtype),
            "missing": int(s.isna().sum()),
            "missing_pct": round(float(s.isna().mean() * 100), 2),
            "unique": int(s.nunique(dropna=True)),
        }
        if pd.api.types.is_numeric_dtype(s):
            sn = pd.to_numeric(s, errors="coerce").dropna()
            if len(sn):
                info.update({
                    "mean": _num(sn.mean()), "median": _num(sn.median()),
                    "mode": _clean(sn.mode().iloc[0]) if len(sn.mode()) else None,
                    "variance": _num(sn.var()), "std": _num(sn.std()),
                    "min": _num(sn.min()), "max": _num(sn.max()),
                    "skewness": _num(sn.skew()), "kurtosis": _num(sn.kurtosis()),
                    "q1": _num(sn.quantile(0.25)), "q3": _num(sn.quantile(0.75)),
                })
                vc = sn.value_counts(bins=min(10, max(1, len(sn.unique()))), sort=False)
                info["distribution"] = [
                    {"bin": str(k), "count": int(v)} for k, v in vc.items()
                ]
        else:
            vc = s.astype(str).value_counts(dropna=False).head(10)
            info["top_values"] = [{"value": str(k), "count": int(v)} for k, v in vc.items()]
            try:
                info["mode"] = str(s.mode(dropna=True).iloc[0])
            except Exception:
                info["mode"] = None
        columns[str(col)] = info
    corr: dict[str, dict[str, float]] = {}
    if numeric.shape[1] >= 2:
        c = numeric.corr(numeric_only=True)
        corr = {str(a): {str(b): _num(v) for b, v in row.items() if _num(v) is not None}
                for a, row in c.iterrows()}
    return {
        "rows": int(len(df)), "columns": int(len(df.columns)),
        "column_names": list(df.columns),
        "dtypes": {str(k): str(v) for k, v in df.dtypes.items()},
        "duplicate_rows": int(df.duplicated().sum()),
        "total_missing": int(df.isna().sum().sum()),
        "columns_detail": columns,
        "correlation": corr,
    }


# ------------------------------------------------------------------ cleaning
def clean_dataset(df: pd.DataFrame, strategy: str) -> tuple[pd.DataFrame, dict]:
    before = {"rows": int(len(df)), "missing": int(df.isna().sum().sum()),
              "duplicates": int(df.duplicated().sum())}
    out = df.copy()
    detail: dict[str, Any] = {}
    num_cols = out.select_dtypes(include=[np.number]).columns.tolist()
    if strategy == "drop_duplicates":
        out = out.drop_duplicates()
        detail["removed"] = before["rows"] - len(out)
    elif strategy == "fill_mean":
        for c in num_cols:
            out[c] = out[c].fillna(out[c].mean())
        detail["filled_columns"] = num_cols
    elif strategy == "fill_median":
        for c in num_cols:
            out[c] = out[c].fillna(out[c].median())
        detail["filled_columns"] = num_cols
    elif strategy == "fill_mode":
        for c in out.columns:
            m = out[c].mode(dropna=True)
            if len(m):
                out[c] = out[c].fillna(m.iloc[0])
        detail["filled_columns"] = list(out.columns)
    elif strategy == "fill_zero":
        out = out.fillna(0)
        detail["filled_columns"] = list(out.columns)
    elif strategy == "drop_nulls":
        out = out.dropna()
        detail["removed"] = before["rows"] - len(out)
    elif strategy == "remove_outliers_iqr":
        removed = 0
        mask = pd.Series(True, index=out.index)
        for c in num_cols:
            q1, q3 = out[c].quantile(0.25), out[c].quantile(0.75)
            iqr = q3 - q1
            mask &= (out[c] >= q1 - 1.5 * iqr) & (out[c] <= q3 + 1.5 * iqr)
        removed = int((~mask).sum())
        out = out[mask]
        detail["removed_outliers"] = removed
    elif strategy == "normalize":
        for c in num_cols:
            mn, mx = out[c].min(), out[c].max()
            if pd.notna(mn) and pd.notna(mx) and mx != mn:
                out[c] = (out[c] - mn) / (mx - mn)
        detail["scaled_columns"] = num_cols
    elif strategy == "standardize":
        for c in num_cols:
            sd = out[c].std()
            if pd.notna(sd) and sd != 0:
                out[c] = (out[c] - out[c].mean()) / sd
        detail["scaled_columns"] = num_cols
    elif strategy == "convert_types":
        for c in out.columns:
            if out[c].dtype == object:
                conv = pd.to_numeric(out[c], errors="coerce")
                if conv.notna().sum() >= 0.5 * out[c].notna().sum() and conv.notna().sum() > 0:
                    out[c] = conv
                    continue
                try:
                    out[c] = pd.to_datetime(out[c], errors="raise")
                except Exception:
                    pass
        detail["converted"] = {str(c): str(out[c].dtype) for c in out.columns}
    else:
        raise ValueError(f"unknown strategy: {strategy}")
    after = {"rows": int(len(out)), "missing": int(out.isna().sum().sum()),
             "duplicates": int(out.duplicated().sum())}
    return out, {"strategy": strategy, "before": before, "after": after, "detail": detail}


# ------------------------------------------------------------------ EDA
def eda_dataset(df: pd.DataFrame, target: str | None = None) -> dict:
    prof = profile_dataset(df)
    insights = generate_insights(df, target=target)
    return {"profile": prof, "insights": insights["insights"],
            "recommendations": insights["recommendations"]}


# ------------------------------------------------------------------ visualize
def visualize(df: pd.DataFrame, chart_type: str, x: str | None, y: str | None,
               group_by: str | None = None, bins: int = 20) -> dict:
    if chart_type == "heatmap":
        num = df.select_dtypes(include=[np.number])
        corr = num.corr(numeric_only=True)
        return {"chart_type": "heatmap", "x": list(corr.columns), "y": list(corr.columns),
                "values": [[_num(v) for v in row] for _, row in corr.iterrows()]}
    if chart_type == "histogram":
        if not x or x not in df.columns:
            raise ValueError("histogram needs x (numeric column)")
        s = pd.to_numeric(df[x], errors="coerce").dropna()
        counts, edges = np.histogram(s, bins=bins)
        return {"chart_type": "histogram", "x": x,
                "bins": [round(float(e), 4) for e in edges],
                "counts": [int(c) for c in counts]}
    if chart_type == "box":
        if not x or x not in df.columns:
            raise ValueError("box needs x (numeric column)")
        groups = df.groupby(group_by)[x] if group_by and group_by in df.columns else None
        series = []
        if groups is not None:
            for name, g in groups:
                g = pd.to_numeric(g, errors="coerce").dropna()
                if len(g):
                    series.append({"group": str(name), **_five_num(g)})
        else:
            s = pd.to_numeric(df[x], errors="coerce").dropna()
            series.append({"group": "all", **_five_num(s)})
        return {"chart_type": "box", "x": x, "group_by": group_by, "series": series}
    if chart_type in ("bar", "line", "pie"):
        if not x or x not in df.columns:
            raise ValueError(f"{chart_type} needs x")
        if y and y in df.columns and pd.api.types.is_numeric_dtype(df[y]):
            agg = df.groupby(x, dropna=False)[y].sum().reset_index()
            labels = [str(v) for v in agg[x]]
            values = [_num(v) for v in agg[y]]
        else:
            vc = df[x].astype(str).value_counts()
            labels, values = list(vc.index), [int(v) for v in vc.values]
        if chart_type == "line":
            # keep natural order if x is date-like
            try:
                order = pd.to_datetime(pd.Series(labels))
                idx = np.argsort(order.values)
                labels = [labels[i] for i in idx]
                values = [values[i] for i in idx]
            except Exception:
                pass
        return {"chart_type": chart_type, "x": x, "y": y,
                "labels": labels, "values": values}
    if chart_type == "scatter":
        if not x or not y or x not in df.columns or y not in df.columns:
            raise ValueError("scatter needs x and y")
        d = df[[x, y]].dropna()
        pts = [{"x": _num(a), "y": _num(b)} for a, b in zip(d[x], d[y])]
        return {"chart_type": "scatter", "x": x, "y": y, "points": pts}
    raise ValueError(f"unknown chart_type: {chart_type}")


def _five_num(s: pd.Series) -> dict:
    q = s.quantile([0, 0.25, 0.5, 0.75, 1.0])
    return {"min": _num(q.iloc[0]), "q1": _num(q.iloc[1]), "median": _num(q.iloc[2]),
            "q3": _num(q.iloc[3]), "max": _num(q.iloc[4])}


# ------------------------------------------------------------------ ML
def _prep(df: pd.DataFrame, features: list[str], target: str | None):
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler

    cols = [c for c in features if c in df.columns]
    num = [c for c in cols if pd.api.types.is_numeric_dtype(df[c])]
    cat = [c for c in cols if c not in num]
    transformers = []
    if num:
        transformers.append(("num", Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler())]), num))
    if cat:
        transformers.append(("cat", Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore"))]), cat))
    pre = ColumnTransformer(transformers) if transformers else "passthrough"
    X = df[cols]
    y = df[target] if target else None
    return X, y, pre, cols


def train_model(df: pd.DataFrame, target: str | None, features: list[str],
                task: str, model_name: str, test_size: float) -> dict:
    import joblib
    from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
    from sklearn.linear_model import LinearRegression, LogisticRegression
    from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score,
                                 mean_absolute_error, mean_squared_error,
                                 precision_score, r2_score, recall_score)
    from sklearn.model_selection import train_test_split
    from sklearn.pipeline import Pipeline
    from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
    from sklearn.cluster import KMeans

    if task == "clustering":
        feats = features or df.select_dtypes(include=[np.number]).columns.tolist()
        X, _, pre, cols = _prep(df, feats, None)
        km = KMeans(n_clusters=3, n_init=10, random_state=42)
        pipe = Pipeline([("pre", pre), ("model", km)])
        pipe.fit(X)
        labels = pipe.predict(X)
        sizes = pd.Series(labels).value_counts().sort_index()
        model_id = _save_model(pipe, {"task": task, "model": "kmeans",
                                      "features": cols, "target": None})
        return {"task": task, "model": "kmeans", "model_id": model_id,
                "features": cols,
                "cluster_sizes": {str(k): int(v) for k, v in sizes.items()},
                "inertia": float(km.inertia_)}

    if not target or target not in df.columns:
        raise ValueError("target column is required and must exist")
    feats = features or [c for c in df.columns if c != target]
    X, y, pre, cols = _prep(df, feats, target)
    if task == "classification":
        models = {"logistic": LogisticRegression(max_iter=1000),
                  "tree": DecisionTreeClassifier(random_state=42),
                  "forest": RandomForestClassifier(n_estimators=200, random_state=42)}
        est = models.get(model_name, models["forest"])
        strat = y if y.nunique() > 1 and y.nunique() < len(y) else None
        Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=test_size,
                                             random_state=42, stratify=strat)
        pipe = Pipeline([("pre", pre), ("model", est)])
        pipe.fit(Xtr, ytr)
        pred = pipe.predict(Xte)
        cm = confusion_matrix(yte, pred)
        labels = [str(v) for v in sorted(pd.Series(y).unique())]
        fi = _feature_importances(pipe, cols)
        model_id = _save_model(pipe, {"task": task, "model": model_name,
                                      "features": cols, "target": target,
                                      "classes": labels})
        return {"task": task, "model": model_name, "model_id": model_id,
                "target": target, "features": cols,
                "accuracy": float(accuracy_score(yte, pred)),
                "precision": float(precision_score(yte, pred, average="weighted", zero_division=0)),
                "recall": float(recall_score(yte, pred, average="weighted", zero_division=0)),
                "f1": float(f1_score(yte, pred, average="weighted", zero_division=0)),
                "confusion_matrix": cm.tolist(),
                "confusion_labels": labels,
                "feature_importances": fi}
    # regression
    models = {"linear": LinearRegression(),
              "tree": DecisionTreeRegressor(random_state=42),
              "forest": RandomForestRegressor(n_estimators=200, random_state=42)}
    est = models.get(model_name, models["forest"])
    y = pd.to_numeric(y, errors="coerce")
    mask = y.notna()
    X, y = X[mask], y[mask]
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=test_size, random_state=42)
    pipe = Pipeline([("pre", pre), ("model", est)])
    pipe.fit(Xtr, ytr)
    pred = pipe.predict(Xte)
    fi = _feature_importances(pipe, cols)
    model_id = _save_model(pipe, {"task": task, "model": model_name,
                                  "features": cols, "target": target})
    return {"task": task, "model": model_name, "model_id": model_id,
            "target": target, "features": cols,
            "r2": float(r2_score(yte, pred)),
            "mae": float(mean_absolute_error(yte, pred)),
            "rmse": float(np.sqrt(mean_squared_error(yte, pred))),
            "feature_importances": fi}


def _feature_importances(pipe, cols: list[str]) -> list[dict]:
    try:
        model = pipe.named_steps["model"]
        if not hasattr(model, "feature_importances_"):
            return []
        pre = pipe.named_steps["pre"]
        names = list(cols)
        if hasattr(pre, "get_feature_names_out"):
            try:
                names = list(pre.get_feature_names_out())
            except Exception:
                pass
        imp = model.feature_importances_
        pairs = sorted(zip(names, imp), key=lambda t: -t[1])
        return [{"feature": str(n), "importance": float(v)} for n, v in pairs]
    except Exception:
        return []


def _save_model(pipe, meta: dict) -> str:
    import joblib
    import uuid
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    mid = uuid.uuid4().hex[:12]
    joblib.dump({"pipeline": pipe, "meta": meta}, MODELS_DIR / f"{mid}.joblib")
    return mid


#: Model ids are uuid hex (12 chars) issued by _save_model. Anything else
#: is rejected outright — a crafted id such as "../../etc/passwd" must never
#: reach the filesystem (joblib.load unpickles, so path control = RCE).
MODEL_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _model_path(model_id: str) -> Path:
    if not MODEL_ID_RE.match(model_id or ""):
        raise FileNotFoundError(f"model {model_id} not found")
    return MODELS_DIR / f"{model_id}.joblib"


def list_models() -> list[dict]:
    import joblib
    out = []
    for p in sorted(MODELS_DIR.glob("*.joblib")):
        try:
            meta = joblib.load(p)["meta"]
        except Exception:
            meta = {}
        out.append({"model_id": p.stem, **meta})
    return out


def predict_with_model(model_id: str, rows: list[dict]) -> list:
    import joblib
    path = _model_path(model_id)
    if not path.exists():
        raise FileNotFoundError(f"model {model_id} not found")
    bundle = joblib.load(path)
    pipe, meta = bundle["pipeline"], bundle["meta"]
    df = pd.DataFrame(rows)
    for c in meta.get("features", []):
        if c not in df.columns:
            df[c] = np.nan
    preds = pipe.predict(df[meta.get("features", [])])
    return [_clean(v) for v in preds]


# ------------------------------------------------------------------ forecast
def forecast_series(df: pd.DataFrame, date_col: str, value_col: str, periods: int) -> dict:
    from sklearn.linear_model import LinearRegression
    d = df[[date_col, value_col]].copy()
    d[date_col] = pd.to_datetime(d[date_col], errors="coerce")
    d[value_col] = pd.to_numeric(d[value_col], errors="coerce")
    d = d.dropna().sort_values(date_col)
    if len(d) < 3:
        raise ValueError("need at least 3 valid observations to forecast")
    # aggregate to daily totals so irregular rows still work
    daily = d.groupby(d[date_col].dt.date)[value_col].sum()
    idx = pd.to_datetime(daily.index)
    y = daily.values.astype(float)
    t = np.arange(len(y)).reshape(-1, 1)
    lr = LinearRegression().fit(t, y)
    trend = lr.predict(t)
    # seasonal-naive: repeat last 7-day pattern (or last value) on top of trend
    season = 7 if len(y) >= 14 else 1
    resid = y - trend
    seasonal = np.array([resid[max(0, i - season):i].mean() if i else 0.0
                         for i in range(len(y))])
    future_t = np.arange(len(y), len(y) + periods).reshape(-1, 1)
    future_trend = lr.predict(future_t)
    future_dates = pd.date_range(idx[-1] + pd.Timedelta(days=1), periods=periods, freq="D")
    fc = []
    for i, (dt_, tr) in enumerate(zip(future_dates, future_trend)):
        s = resid[-(season - (i % season))] if season > 1 else 0.0
        fc.append({"date": dt_.date().isoformat(), "forecast": float(tr + s)})
    return {
        "date_col": date_col, "value_col": value_col, "periods": periods,
        "method": "linear-trend + seasonal-naive (7-day)",
        "slope_per_day": float(lr.coef_[0]), "intercept": float(lr.intercept_),
        "r2": float(lr.score(t, y)),
        "fitted": [{"date": dt_.date().isoformat(), "actual": float(a),
                    "fitted": float(f)} for dt_, a, f in zip(idx, y, trend)],
        "forecast": fc,
    }


# ------------------------------------------------------------------ anomaly
def detect_anomalies(df: pd.DataFrame, columns: list[str], contamination: float) -> dict:
    from sklearn.ensemble import IsolationForest
    cols = columns or df.select_dtypes(include=[np.number]).columns.tolist()
    cols = [c for c in cols if c in df.columns]
    if not cols:
        raise ValueError("no numeric columns available for anomaly detection")
    X = df[cols].apply(pd.to_numeric, errors="coerce").fillna(df[cols].median(numeric_only=True))
    iso = IsolationForest(contamination=contamination, random_state=42)
    labels = iso.fit_predict(X)
    scores = iso.decision_function(X)
    anom_idx = np.where(labels == -1)[0]
    rows = []
    for i in anom_idx:
        rec = {str(c): _clean(df.iloc[i][c]) for c in df.columns}
        rec["_anomaly_score"] = float(scores[i])
        rows.append(rec)
    return {"columns": cols, "n_anomalies": int(len(anom_idx)),
            "anomaly_rate": float(len(anom_idx) / max(len(df), 1)),
            "anomaly_rows": rows}


# ------------------------------------------------------------------ segments
def segment(df: pd.DataFrame, features: list[str], n_clusters: int) -> dict:
    from sklearn.cluster import KMeans
    from sklearn.preprocessing import StandardScaler
    feats = features or df.select_dtypes(include=[np.number]).columns.tolist()
    feats = [c for c in feats if c in df.columns]
    X = df[feats].apply(pd.to_numeric, errors="coerce")
    X = X.fillna(X.median(numeric_only=True))
    Xs = StandardScaler().fit_transform(X)
    km = KMeans(n_clusters=n_clusters, n_init=10, random_state=42).fit(Xs)
    centroids = StandardScaler().fit(X).inverse_transform(km.cluster_centers_)
    sizes = pd.Series(km.labels_).value_counts().sort_index()
    return {
        "features": feats, "n_clusters": n_clusters,
        "sizes": {str(k): int(v) for k, v in sizes.items()},
        "centroids": [{feats[j]: float(centroids[i][j]) for j in range(len(feats))}
                      for i in range(n_clusters)],
        "inertia": float(km.inertia_),
        "labels": [int(v) for v in km.labels_],
    }


# ------------------------------------------------------------------ insights
def generate_insights(df: pd.DataFrame, question: str | None = None,
                      target: str | None = None) -> dict:
    insights: list[str] = []
    recs: list[str] = []
    prof = profile_dataset(df)
    n, m = prof["rows"], prof["columns"]
    insights.append(f"Dataset has {n} rows and {m} columns.")
    if prof["duplicate_rows"]:
        insights.append(f"{prof['duplicate_rows']} duplicate rows found "
                        f"({prof['duplicate_rows'] / max(n, 1) * 100:.1f}% of data).")
        recs.append("Remove duplicate rows with the drop_duplicates cleaning strategy.")
    for col, d in prof["columns_detail"].items():
        if d["missing_pct"] > 0:
            insights.append(f"Column '{col}' has {d['missing']} missing values ({d['missing_pct']}%).")
            if d["missing_pct"] > 20:
                recs.append(f"Column '{col}' is missing over 20% of values — consider dropping it or investigating the source.")
    # correlations
    corr = prof["correlation"]
    pairs = []
    for a, row in corr.items():
        for b, v in row.items():
            if a < b and abs(v) >= 0.3:
                pairs.append((abs(v), a, b, v))
    pairs.sort(reverse=True)
    for _, a, b, v in pairs[:5]:
        direction = "positively" if v > 0 else "negatively"
        insights.append(f"'{a}' and '{b}' are {direction} correlated (r = {v:.2f}).")
    if pairs:
        _, a, b, v = pairs[0]
        recs.append(f"Strongest relationship: '{a}' vs '{b}' (r = {v:.2f}) — chart it with a scatter plot.")
    # skewed columns
    for col, d in prof["columns_detail"].items():
        sk = d.get("skewness")
        if sk is not None and abs(sk) > 1:
            insights.append(f"Column '{col}' is heavily skewed (skewness {sk:.2f}).")
            recs.append(f"Consider a log transform or outlier check for '{col}'.")
    # outliers via IQR
    for col in df.select_dtypes(include=[np.number]).columns:
        s = pd.to_numeric(df[col], errors="coerce").dropna()
        if len(s) < 4:
            continue
        q1, q3 = s.quantile(0.25), s.quantile(0.75)
        iqr = q3 - q1
        out_n = int(((s < q1 - 1.5 * iqr) | (s > q3 + 1.5 * iqr)).sum())
        if out_n:
            insights.append(f"Column '{col}' has {out_n} outliers by the IQR rule.")
    # best predictor vs target
    if target and target in corr and corr[target]:
        cands = {k: v for k, v in corr[target].items() if k != target}
        if cands:
            best = max(cands, key=lambda k: abs(cands[k]))
            insights.append(f"Best predictor of '{target}' is '{best}' (correlation {cands[best]:.2f}).")
            recs.append(f"Use '{best}' as a key feature when training a model for '{target}'.")
    # chart suggestions
    num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    cat_cols = [c for c in df.columns if c not in num_cols]
    suggestions = []
    if num_cols:
        suggestions.append({"chart": "histogram", "x": num_cols[0],
                            "reason": "distribution of a numeric column"})
    if len(num_cols) >= 2:
        suggestions.append({"chart": "scatter", "x": num_cols[0], "y": num_cols[1],
                            "reason": "relationship between two numeric columns"})
    if cat_cols and num_cols:
        suggestions.append({"chart": "bar", "x": cat_cols[0], "y": num_cols[0],
                            "reason": "numeric measure broken down by category"})
    if len(num_cols) >= 2:
        suggestions.append({"chart": "heatmap", "reason": "correlation matrix of numeric columns"})
    if not recs:
        recs.append("Data looks clean — run EDA and train a model to go deeper.")
    result: dict[str, Any] = {"insights": insights, "recommendations": recs,
                              "chart_suggestions": suggestions}
    # question answering: if a column name is mentioned, report its real stats
    if question:
        q = question.lower()
        # match whole words only (so "age" does not match inside "average"),
        # preferring the longest column name
        matched = [c for c in sorted(df.columns, key=lambda c: -len(str(c)))
                   if re.search(r"(?<![A-Za-z0-9_])" + re.escape(str(c).lower())
                                + r"(?![A-Za-z0-9_])", q)]
        if matched:
            col = matched[0]
            d = prof["columns_detail"][col]
            parts = [f"Column '{col}': {d['unique']} unique values, "
                     f"{d['missing']} missing ({d['missing_pct']}%)."]
            for k in ("mean", "median", "std", "min", "max", "skewness"):
                if d.get(k) is not None:
                    parts.append(f"{k} = {d[k]:.2f}" if isinstance(d[k], float) else f"{k} = {d[k]}")
            if d.get("top_values"):
                top = ", ".join(f"{t['value']} ({t['count']})" for t in d["top_values"][:3])
                parts.append(f"most common: {top}")
            result["answer"] = " ".join(parts)
            result["column"] = col
        else:
            result["answer"] = ("I could not match a column name in your question. "
                                "Ask about one of: " + ", ".join(map(str, df.columns)))
    return result


# ------------------------------------------------------------------ SQL
FORBIDDEN_SQL = re.compile(
    r"\b(DROP|DELETE|INSERT|UPDATE|CREATE|ALTER|TRUNCATE|GRANT|REVOKE|COPY|ATTACH|DETACH|CALL|PRAGMA)\b",
    re.IGNORECASE)

# DuckDB table functions that escape the in-memory `dataset` view: they can
# read arbitrary local files (read_csv('/etc/passwd')), reach the network
# (http_get), or load extensions. Blocked even inside a SELECT — the query
# may only touch the registered `dataset` view. See docs/SECURITY_AUDIT.md.
FORBIDDEN_SQL_FUNCTIONS = re.compile(
    r"\b(read_csv|read_csv_auto|read_parquet|read_json|read_json_auto|read_ndjson|"
    r"read_text|read_blob|parquet_scan|csv_scan|parquet_metadata|st_read|st_read_osm|"
    r"glob|file_exists|http_get|http_post|load_extension|install_extension|"
    r"community_extension|pragma_database_list|dbgen|iceberg_scan|sqlite_scan|"
    r"postgres_scan|mysql_scan|delta_scan)\b",
    re.IGNORECASE)

#: Maximum rows a single SQL query may return. Prevents a SELECT over a
#: large dataset from exhausting server memory; clients page with LIMIT.
MAX_SQL_ROWS = 10000


def run_sql(df: pd.DataFrame | None, sql: str, dataset_id: str | None = None) -> dict:
    import duckdb
    s = sql.strip()
    if not s:
        raise ValueError("empty SQL")
    if FORBIDDEN_SQL.search(s):
        raise ValueError("only SELECT/WITH queries are allowed")
    if FORBIDDEN_SQL_FUNCTIONS.search(s):
        raise ValueError("file/network/extension functions are not allowed in SQL queries")
    if not re.match(r"(?is)^\s*(SELECT|WITH)\b", s):
        raise ValueError("only SELECT/WITH queries are allowed")
    # One statement only: a trailing semicolon is fine, an embedded one is not.
    if ";" in s.rstrip(";"):
        raise ValueError("only a single SQL statement is allowed")
    con = duckdb.connect()
    try:
        if df is not None:
            con.register("dataset", df)
        cur = con.execute(s)
        cols = [d[0] for d in cur.description] if cur.description else []
        rows = cur.fetchmany(MAX_SQL_ROWS + 1)
        truncated = len(rows) > MAX_SQL_ROWS
        rows = rows[:MAX_SQL_ROWS]
        return {"columns": cols,
                "rows": [[_clean(v) for v in r] for r in rows],
                "row_count": len(rows),
                "truncated": truncated,
                "max_rows": MAX_SQL_ROWS}
    finally:
        con.close()


# ------------------------------------------------------------------ reports
def generate_report(df: pd.DataFrame, title: str, fmt: str,
                    reports_dir: Path) -> dict:
    reports_dir.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", title).strip("_") or "report"
    # Never silently overwrite an existing report of the same title:
    # append -1, -2, ... so a download URL always points at the file just made.
    def _unique(base: str, ext: str) -> Path:
        cand = reports_dir / f"{base}.{ext}"
        n = 1
        while cand.exists():
            n += 1
            cand = reports_dir / f"{base}-{n}.{ext}"
        return cand
    prof = profile_dataset(df)
    if fmt == "pdf":
        try:
            from reportlab.lib.pagesizes import A4
            from reportlab.lib.units import cm
            from reportlab.pdfgen import canvas
            path = _unique(safe, "pdf")
            fname = path.name
            c = canvas.Canvas(str(path), pagesize=A4)
            c.setFont("Helvetica-Bold", 16)
            c.drawString(2 * cm, 27 * cm, title)
            c.setFont("Helvetica", 11)
            y = 25.5 * cm
            lines = [
                f"Rows: {prof['rows']}   Columns: {prof['columns']}",
                f"Duplicate rows: {prof['duplicate_rows']}   Total missing: {prof['total_missing']}",
                "",
                "Columns:",
            ]
            for col, d in prof["columns_detail"].items():
                line = f"- {col} ({d['dtype']}): {d['unique']} unique, {d['missing']} missing"
                if d.get("mean") is not None:
                    line += f", mean {d['mean']:.2f}, std {d['std']:.2f}"
                lines.append(line)
            lines.append("")
            lines.append("Top correlations:")
            pairs = []
            for a, row in prof["correlation"].items():
                for b, v in row.items():
                    if a < b:
                        pairs.append((abs(v), a, b, v))
            for _, a, b, v in sorted(pairs, reverse=True)[:5]:
                lines.append(f"- {a} vs {b}: r = {v:.2f}")
            for line in lines:
                if y < 2 * cm:
                    c.showPage()
                    c.setFont("Helvetica", 11)
                    y = 27 * cm
                c.drawString(2 * cm, y, line[:110])
                y -= 0.6 * cm
            c.save()
            return {"filename": fname, "format": "pdf", "path": str(path)}
        except ImportError:
            fmt = "excel"  # fall through to Excel fallback
    if fmt == "excel":
        path = _unique(safe, "xlsx")
        fname = path.name
        with pd.ExcelWriter(path, engine="openpyxl") as w:
            pd.DataFrame([{"metric": k, "value": v} for k, v in
                          [("title", title), ("rows", prof["rows"]),
                           ("columns", prof["columns"]),
                           ("duplicate_rows", prof["duplicate_rows"]),
                           ("total_missing", prof["total_missing"])]]).to_excel(
                w, sheet_name="Summary", index=False)
            rows = []
            for col, d in prof["columns_detail"].items():
                rows.append({"column": col, "dtype": d["dtype"], "unique": d["unique"],
                             "missing": d["missing"], "mean": d.get("mean"),
                             "median": d.get("median"), "std": d.get("std"),
                             "min": d.get("min"), "max": d.get("max")})
            pd.DataFrame(rows).to_excel(w, sheet_name="Profile", index=False)
            df.head(1000).to_excel(w, sheet_name="Data (first 1000)", index=False)
        note = "PDF library (reportlab) not available; generated Excel instead." \
            if fmt != "excel" else None
        return {"filename": fname, "format": "excel", "path": str(path),
                **({"note": note} if note else {})}
    # csv fallback
    path = _unique(safe, "csv")
    fname = path.name
    rows = [{"column": col, "dtype": d["dtype"], "unique": d["unique"],
             "missing": d["missing"], "mean": d.get("mean"),
             "median": d.get("median"), "std": d.get("std")}
            for col, d in prof["columns_detail"].items()]
    pd.DataFrame(rows).to_csv(path, index=False)
    return {"filename": fname, "format": "csv", "path": str(path)}
