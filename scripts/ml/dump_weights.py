"""Dump the trained SIGAP model weights into a durable, reusable location.

Why this exists
---------------
Training saves the weight files into ``scripts/.cache/models/`` which is
gitignored and treated as scratch space. If that cache is ever cleaned the
weights are gone and only the *prediction outputs* remain. This script copies
the real weights (XGBoost boosters + Ridge pipelines) into a tracked folder
``models/`` together with:

* the exact feature-column order (``features.json``)
* plain-JSON weights for the Ridge pipelines (``ridge/*.json``) as a portable
  fallback next to the joblib pickle
* a manifest (``MANIFEST.json``) with metadata, load instructions, and SHA-256
  checksums so files can be verified later

Run: py -3 scripts/ml/dump_weights.py
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import joblib
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from xgboost import XGBRegressor

from features import build_features, load_climate, add_oni, add_rain_anomaly, add_climatology

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts" / ".cache"
SRC_MODELS = CACHE / "models"
OUT = ROOT / "models"
XGB_DIR = OUT / "xgboost"
RIDGE_DIR = OUT / "ridge"
FEATURES_BASE = (ROOT / "public" / "data" / "ml-metrics.json") if (ROOT / "public" / "data" / "ml-metrics.json").exists() else None

SHORT_HORIZONS = list(range(1, 8))
MEDIUM_HORIZONS = [30, 60, 90, 180]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def dump_feature_order() -> list[str]:
    """Rebuild the exact 78-feature column order used at training time."""
    base, _meta = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    _feat, features = build_features(base)
    return features


def dump_ridge_json(model: Pipeline, features: list[str], out_path: Path) -> None:
    """Write plain-JSON weights for a Ridge pipeline (portable, no joblib needed)."""
    scaler = model.named_steps["standardscaler"]
    ridge: Ridge = model.named_steps["ridge"]
    payload = {
        "format": "sigap-ridge-weights-v1",
        "feature_count": len(features),
        "features": features,
        "alpha": float(ridge.alpha),
        "intercept": float(ridge.intercept_[0]) if getattr(ridge.intercept_, "ndim", 0) else float(ridge.intercept_),
        "coefficients": [float(c) for c in ridge.coef_],
        "scaler_mean": [float(v) for v in scaler.mean_],
        "scaler_scale": [float(v) for v in scaler.scale_],
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def main() -> None:
    if not SRC_MODELS.exists():
        raise SystemExit(
            f"source weights not found at {SRC_MODELS}. Run `py -3 scripts/ml/train.py` first."
        )

    XGB_DIR.mkdir(parents=True, exist_ok=True)
    RIDGE_DIR.mkdir(parents=True, exist_ok=True)

    features = dump_feature_order()
    (OUT / "features.json").write_text(json.dumps(features, ensure_ascii=False), encoding="utf-8")
    print(f"features.json: {len(features)} features")

    entries: dict[str, dict] = {}
    for h in SHORT_HORIZONS:
        src = SRC_MODELS / f"xgb_short_h{h}.json"
        if not src.exists():
            raise SystemExit(f"missing {src}")
        dst = XGB_DIR / f"xgb_short_h{h}.json"
        dst.write_bytes(src.read_bytes())
        entries[f"xgb_short_h{h}"] = {
            "type": "xgboost-booster",
            "horizon_days": h,
            "file": f"xgboost/xgb_short_h{h}.json",
            "sha256": sha256(dst),
            "bytes": dst.stat().st_size,
        }
        print(f"  copied xgboost h+{h} -> {dst.relative_to(ROOT)}")

    for h in MEDIUM_HORIZONS:
        src = SRC_MODELS / f"ridge_h{h}.joblib"
        if not src.exists():
            raise SystemExit(f"missing {src}")
        dst = RIDGE_DIR / f"ridge_h{h}.joblib"
        dst.write_bytes(src.read_bytes())
        # Portable plain-JSON weights, derived from the same pickle.
        model = joblib.load(dst)
        json_dst = RIDGE_DIR / f"ridge_h{h}.json"
        dump_ridge_json(model, features, json_dst)
        entries[f"ridge_h{h}"] = {
            "type": "ridge-pipeline",
            "horizon_days": h,
            "file": f"ridge/ridge_h{h}.joblib",
            "json_weights": f"ridge/ridge_h{h}.json",
            "sha256": sha256(dst),
            "bytes": dst.stat().st_size,
        }
        print(f"  copied ridge h+{h} -> {dst.relative_to(ROOT)} (+ json weights)")

    # Keep the public metrics around so the manifest documents model quality.
    metrics = {}
    if FEATURES_BASE is not None:
        metrics = json.loads(FEATURES_BASE.read_text())

    manifest = {
        "format": "sigap-model-weights-v1",
        "generatedAt": json.dumps("").strip(),  # filled below
        "source": str(SRC_MODELS),
        "training": {
            "target": "Soil moisture 0-7cm (ERA5-Land) as drought proxy",
            "short_horizons": SHORT_HORIZONS,
            "medium_horizons": MEDIUM_HORIZONS,
            "annual_note": "annual horizon is a scenario from the 6-month model",
        },
        "features": {
            "count": len(features),
            "file": "features.json",
        },
        "models": entries,
        "load_instructions": {
            "xgboost": (
                "import xgboost as xgb; b = xgb.Booster(); b.load_model('models/xgboost/xgb_short_h1.json');"
                " y = b.predict(xgb.DMatrix(X[feature_order]))"
            ),
            "ridge": (
                "import joblib; pipe = joblib.load('models/ridge/ridge_h90.joblib'); y = pipe.predict(X[feature_order])"
                "  # or read models/ridge/ridge_h90.json for plain coefficients"
            ),
        },
        "verification": "py -3 scripts/ml/reuse_weights.py",
    }

    from datetime import datetime, timezone

    manifest["generatedAt"] = datetime.now(timezone.utc).isoformat()
    (OUT / "MANIFEST.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nmanifest written: {OUT / 'MANIFEST.json'}")
    print("model dump complete.")


if __name__ == "__main__":
    main()