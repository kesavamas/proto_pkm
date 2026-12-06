"""Quick per-horizon model comparison used while choosing the SIGAP model."""

from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, mean_squared_error, r2_score
from xgboost import XGBRegressor

from features import (
    HORIZONS,
    add_climatology,
    add_oni,
    add_rain_anomaly,
    build_features,
    class_from_z,
    load_climate,
    make_samples,
    time_split,
)

CACHE = Path(__file__).resolve().parents[1] / ".cache"


def reg_metrics(y_true, y_pred):
    return {
        "r2": float(r2_score(y_true, y_pred)),
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(np.sqrt(mean_squared_error(y_true, y_pred))),
    }


def main() -> None:
    base, meta = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, features = build_features(base)
    samples = make_samples(feat, features)
    train, val, test = time_split(samples)
    print(f"train {len(train):,} val {len(val):,} test {len(test):,} features {len(features)}")

    rows = []
    for h in HORIZONS:
        tr = train[train["h"] == h]
        va = val[val["h"] == h]
        te = test[test["h"] == h].copy()
        if len(te) == 0:
            continue
        Xtr, ytr = tr[features].astype(np.float32), tr["target_z"].astype(np.float32)
        Xva, yva = va[features].astype(np.float32), va["target_z"].astype(np.float32)
        Xte = te[features].astype(np.float32)

        t0 = time.time()
        model = XGBRegressor(
            n_estimators=1000,
            max_depth=7 if h <= 7 else 6,
            learning_rate=0.03,
            subsample=0.85,
            colsample_bytree=0.85,
            min_child_weight=5,
            reg_lambda=1.0,
            tree_method="hist",
            n_jobs=-1,
            random_state=42,
            early_stopping_rounds=60,
            eval_metric="rmse",
        )
        model.fit(Xtr, ytr, eval_set=[(Xva, yva)], verbose=False)
        pred_z = model.predict(Xte)
        pred_sm = pred_z * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
        base_z = te["z_now"].to_numpy()
        base_sm = te["sm0_now"].to_numpy()

        zm = reg_metrics(te["target_z"], pred_z)
        sm = reg_metrics(te["target"], pred_sm)
        bz = reg_metrics(te["target_z"], base_z)
        bsm = reg_metrics(te["target"], base_sm)
        pred_class = class_from_z(pred_z)
        acc = accuracy_score(te["target_class"], pred_class)
        f1m = f1_score(te["target_class"], pred_class, average="macro")
        true_drought = te["target_class"].isin(["Alert", "Danger"])
        pred_drought = np.isin(pred_class, ["Alert", "Danger"])
        f1d = f1_score(true_drought, pred_drought)
        rows.append(
            {
                "h": h,
                "n": int(len(te)),
                "z_r2": zm["r2"],
                "z_mae": zm["mae"],
                "sm_r2": sm["r2"],
                "sm_rmse": sm["rmse"],
                "acc": float(acc),
                "f1_macro": float(f1m),
                "f1_drought": float(f1d),
                "base_z_r2": bz["r2"],
                "base_sm_r2": bsm["r2"],
                "iters": int(model.best_iteration),
                "sec": round(time.time() - t0, 1),
            }
        )
        print(
            f"h={h:>3} n={len(te):>5} zR2={zm['r2']:.3f} smR2={sm['r2']:.3f} "
            f"smRMSE={sm['rmse']:.4f} acc={acc:.3f} F1m={f1m:.3f} F1dry={f1d:.3f} "
            f"| base zR2={bz['r2']:.3f} smR2={bsm['r2']:.3f} it={model.best_iteration} {time.time()-t0:.1f}s"
        )

    out = {"model": "XGBoost (target: standardised soil-moisture anomaly)", "features": features, "rows": rows}
    (CACHE / "ml_explore_z.json").write_text(json.dumps(out, indent=2))
    print(f"\nwrote {CACHE / 'ml_explore_z.json'}")


if __name__ == "__main__":
    main()
