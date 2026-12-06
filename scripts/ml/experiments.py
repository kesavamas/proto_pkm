"""Compare linear, tree and residual models for selected horizons."""

from __future__ import annotations

import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from features import (
    add_climatology,
    add_oni,
    add_rain_anomaly,
    build_features,
    load_climate,
    make_samples,
    time_split,
)


def score(y, p):
    return r2_score(y, p), np.sqrt(mean_squared_error(y, p)), mean_absolute_error(y, p)


def main() -> None:
    base, _ = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, features = build_features(base)
    samples = make_samples(feat, features)
    train, val, test = time_split(samples)

    for h in (7, 30, 90, 365):
        tr = train[train["h"] == h]
        va = val[val["h"] == h]
        te = test[test["h"] == h]
        Xtr, Xva, Xte = (tr[features].astype(np.float32), va[features].astype(np.float32), te[features].astype(np.float32))
        ytr, yva = tr["target_z"], va["target_z"]

        print(f"\n=== h={h} n_train={len(tr)} n_test={len(te)} ===")

        # Ridge on standardised features
        for alpha in (1, 10, 100, 1000):
            ridge = make_pipeline(StandardScaler(), Ridge(alpha=alpha))
            ridge.fit(Xtr, ytr)
            pz = ridge.predict(Xte)
            psm = pz * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
            print(f"ridge a={alpha:<5} zR2={score(te['target_z'], pz)[0]: .3f} smR2={score(te['target'], psm)[0]: .3f} smRMSE={score(te['target'], psm)[1]:.4f}")

        # XGBoost on the anomaly
        xgb = XGBRegressor(
            n_estimators=800, max_depth=6, learning_rate=0.03, subsample=0.85,
            colsample_bytree=0.85, min_child_weight=5, reg_lambda=1.0,
            tree_method="hist", n_jobs=-1, random_state=42,
            early_stopping_rounds=50, eval_metric="rmse",
        )
        xgb.fit(Xtr, ytr, eval_set=[(Xva, yva)], verbose=False)
        pz = xgb.predict(Xte)
        psm = pz * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
        print(f"xgb        it={xgb.best_iteration:<4} zR2={score(te['target_z'], pz)[0]: .3f} smR2={score(te['target'], psm)[0]: .3f} smRMSE={score(te['target'], psm)[1]:.4f}")

        # Residual XGBoost anchored on current soil moisture
        delta_tr = tr["target"].to_numpy() - tr["sm0_now"].to_numpy()
        delta_va = va["target"].to_numpy() - va["sm0_now"].to_numpy()
        res = XGBRegressor(
            n_estimators=800, max_depth=6, learning_rate=0.03, subsample=0.85,
            colsample_bytree=0.85, min_child_weight=5, reg_lambda=1.0,
            tree_method="hist", n_jobs=-1, random_state=42,
            early_stopping_rounds=50, eval_metric="rmse",
        )
        res.fit(Xtr, delta_tr, eval_set=[(Xva, delta_va)], verbose=False)
        psm = te["sm0_now"].to_numpy() + res.predict(Xte)
        print(f"residual   it={res.best_iteration:<4} smR2={score(te['target'], psm)[0]: .3f} smRMSE={score(te['target'], psm)[1]:.4f}")

        # Simple ensemble of XGB anomaly and ridge
        ridge = make_pipeline(StandardScaler(), Ridge(alpha=100))
        ridge.fit(Xtr, ytr)
        pz = 0.5 * xgb.predict(Xte) + 0.5 * ridge.predict(Xte)
        psm = pz * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
        print(f"ens xgb+ridge zR2={score(te['target_z'], pz)[0]: .3f} smR2={score(te['target'], psm)[0]: .3f} smRMSE={score(te['target'], psm)[1]:.4f}")


if __name__ == "__main__":
    main()
