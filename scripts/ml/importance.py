"""Inspect feature importance and anomaly correlations for long horizons."""

from __future__ import annotations

import numpy as np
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


def main() -> None:
    base, _ = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, features = build_features(base)
    samples = make_samples(feat, features)
    train, val, test = time_split(samples)

    for h in (30, 90, 365):
        tr = train[train["h"] == h]
        va = val[val["h"] == h]
        model = XGBRegressor(
            n_estimators=600,
            max_depth=6,
            learning_rate=0.03,
            subsample=0.85,
            colsample_bytree=0.85,
            min_child_weight=5,
            tree_method="hist",
            n_jobs=-1,
            random_state=42,
        )
        model.fit(tr[features].astype(np.float32), tr["target_z"], verbose=False)
        imp = model.get_booster().get_score(importance_type="gain")
        top = sorted(imp.items(), key=lambda kv: kv[1], reverse=True)[:15]
        print(f"\nh={h} top gain")
        for k, v in top:
            print(f"  {k:24s} {v:10.1f}")

        # Correlations of the target anomaly with ENSO / rainfall anomaly features.
        cols = ["oni", "oni_lag90", "oni_lag180", "oni_lag365", "anom3_lag1", "anom6_lag1", "anom12_lag1"]
        print("  corr with target_z:")
        for c in cols:
            print(f"    {c:16s} {tr[c].corr(tr['target_z']): .3f}")


if __name__ == "__main__":
    main()
