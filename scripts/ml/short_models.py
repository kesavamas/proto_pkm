"""Short-horizon (1-7 day) model comparison."""

from __future__ import annotations

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_squared_error, r2_score
from sklearn.neural_network import MLPRegressor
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


def r2(y, p):
    return r2_score(y, p)


def main() -> None:
    base, _ = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, features = build_features(base)
    samples = make_samples(feat, features)
    train, val, test = time_split(samples)

    print("per-horizon XGB residual")
    for h in range(1, 8):
        tr = train[train["h"] == h]
        va = val[val["h"] == h]
        te = test[test["h"] == h]
        dtr = tr["target"].to_numpy() - tr["sm0_now"].to_numpy()
        dva = va["target"].to_numpy() - va["sm0_now"].to_numpy()
        m = XGBRegressor(
            n_estimators=900, max_depth=7, learning_rate=0.03, subsample=0.85,
            colsample_bytree=0.85, min_child_weight=5, reg_lambda=1.0,
            tree_method="hist", n_jobs=-1, random_state=42,
            early_stopping_rounds=50, eval_metric="rmse",
        )
        m.fit(tr[features].astype(np.float32), dtr, eval_set=[(va[features].astype(np.float32), dva)], verbose=False)
        p = te["sm0_now"].to_numpy() + m.predict(te[features].astype(np.float32))
        print(f"  h={h} R2={r2(te['target'], p):.3f} RMSE={np.sqrt(mean_squared_error(te['target'], p)):.4f} it={m.best_iteration}")

    # Joint model with h as a feature.
    tr = train[train["h"] <= 7]
    va = val[val["h"] <= 7]
    te = test[test["h"] <= 7]
    dtr = tr["target"].to_numpy() - tr["sm0_now"].to_numpy()
    dva = va["target"].to_numpy() - va["sm0_now"].to_numpy()
    joint = XGBRegressor(
        n_estimators=1200, max_depth=7, learning_rate=0.03, subsample=0.85,
        colsample_bytree=0.85, min_child_weight=5, reg_lambda=1.0,
        tree_method="hist", n_jobs=-1, random_state=42,
        early_stopping_rounds=60, eval_metric="rmse",
    )
    joint.fit(tr[features].astype(np.float32), dtr, eval_set=[(va[features].astype(np.float32), dva)], verbose=False)
    p = te["sm0_now"].to_numpy() + joint.predict(te[features].astype(np.float32))
    print("\njoint h=1..7")
    for h in range(1, 8):
        part = te["h"] == h
        print(f"  h={h} R2={r2(te.loc[part, 'target'], p[part]):.3f}")

    # h=7: RF and MLP residual, plus blend with persistence.
    tr7, va7, te7 = train[train["h"] == 7], val[val["h"] == 7], test[test["h"] == 7]
    dtr7 = tr7["target"].to_numpy() - tr7["sm0_now"].to_numpy()
    dva7 = va7["target"].to_numpy() - va7["sm0_now"].to_numpy()
    Xtr, Xva, Xte = tr7[features].astype(np.float32), va7[features].astype(np.float32), te7[features].astype(np.float32)

    rf = RandomForestRegressor(n_estimators=300, max_depth=18, min_samples_leaf=4, max_features=0.6, n_jobs=-1, random_state=42)
    rf.fit(Xtr, dtr7)
    prf = te7["sm0_now"].to_numpy() + rf.predict(Xte)
    print(f"\nRF residual h=7 R2={r2(te7['target'], prf):.3f}")

    mlp = make_pipeline(StandardScaler(), MLPRegressor(hidden_layer_sizes=(96, 48), alpha=1e-4, max_iter=300, early_stopping=True, random_state=42))
    mlp.fit(Xtr, dtr7)
    pmlp = te7["sm0_now"].to_numpy() + mlp.predict(Xte)
    print(f"MLP residual h=7 R2={r2(te7['target'], pmlp):.3f}")

    # Blend XGB residual with persistence, weight chosen on validation.
    m7 = XGBRegressor(
        n_estimators=900, max_depth=7, learning_rate=0.03, subsample=0.85,
        colsample_bytree=0.85, min_child_weight=5, reg_lambda=1.0,
        tree_method="hist", n_jobs=-1, random_state=42,
        early_stopping_rounds=50, eval_metric="rmse",
    )
    m7.fit(Xtr, dtr7, eval_set=[(Xva, dva7)], verbose=False)
    pv = va7["sm0_now"].to_numpy() + m7.predict(Xva)
    pt = te7["sm0_now"].to_numpy() + m7.predict(Xte)
    best = (None, -9)
    for w in np.linspace(0, 1, 21):
        p = w * va7["sm0_now"].to_numpy() + (1 - w) * pv
        s = r2(va7["target"], p)
        if s > best[1]:
            best = (w, s)
    w = best[0]
    p_blend = w * te7["sm0_now"].to_numpy() + (1 - w) * pt
    print(f"blend h=7 w_persist={w:.2f} valR2={best[1]:.3f} testR2={r2(te7['target'], p_blend):.3f}")


if __name__ == "__main__":
    main()
