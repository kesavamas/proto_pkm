"""Check the plain-JSON Ridge weights in models/ridge/*.json are faithful.

Compares predictions computed manually from the JSON weights (coef + scaler)
against the joblib pipeline predictions for every scenario feature row.

Run: py -3 scripts/ml/verify_ridge_json.py
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from features import add_climatology, add_oni, add_rain_anomaly, build_features, load_climate

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "models"
SCENARIO = pd.Timestamp("2026-10-12")

features = json.loads((MODELS / "features.json").read_text())

base, _meta = load_climate()
base = add_oni(base)
base = add_rain_anomaly(base)
base = add_climatology(base)
feat, _ = build_features(base)
scenario = feat[feat["date"] == SCENARIO]


def manual_predict(payload: dict, row_df: pd.DataFrame) -> np.ndarray:
    X = row_df[payload["features"]].to_numpy(dtype=np.float64)
    std = np.maximum(np.asarray(payload["scaler_scale"]), 1e-12)
    xz = (X - np.asarray(payload["scaler_mean"])) / std
    return xz @ np.asarray(payload["coefficients"]) + payload["intercept"]


worst = 0.0
for h in (30, 60, 90, 180):
    pipe = joblib.load(str(MODELS / "ridge" / f"ridge_h{h}.joblib"))
    payload = json.loads((MODELS / "ridge" / f"ridge_h{h}.json").read_text())
    rows = scenario.sort_values("point")
    z_pipe = pipe.predict(rows[features]).astype(float)
    z_json = manual_predict(payload, rows)
    diff = float(np.max(np.abs(z_pipe - z_json)))
    worst = max(worst, diff)
    print(f"ridge_h{h}: max |joblib - json| = {diff:.3e}  (rows={len(rows)})")

print(f"\nworst absolute difference: {worst:.3e}")
ok = worst <= 1e-8
print("RESULT:", "PASS" if ok else "FAIL")
raise SystemExit(0 if ok else 1)