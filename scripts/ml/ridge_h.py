"""Evaluate Ridge on medium/long horizons and classification skill."""

from __future__ import annotations

import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from features import (
    add_climatology,
    add_oni,
    add_rain_anomaly,
    build_features,
    class_from_z,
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

    print(f"{'h':>4} {'n':>6} {'zR2':>7} {'smR2':>7} {'RMSE':>7} {'Acc':>6} {'F1mac':>6} {'F1dry':>6}")
    for h in (30, 60, 90, 180, 365):
        tr = train[train["h"] == h]
        te = test[test["h"] == h].copy()
        model = make_pipeline(StandardScaler(), Ridge(alpha=10))
        model.fit(tr[features].astype(np.float32), tr["target_z"])
        pz = model.predict(te[features].astype(np.float32))
        psm = pz * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
        zr2 = r2_score(te["target_z"], pz)
        smr2 = r2_score(te["target"], psm)
        rmse = np.sqrt(mean_squared_error(te["target"], psm))
        pc = class_from_z(pz)
        acc = accuracy_score(te["target_class"], pc)
        f1m = f1_score(te["target_class"], pc, average="macro")
        true_d = te["target_class"].isin(["Alert", "Danger"])
        pred_d = np.isin(pc, ["Alert", "Danger"])
        f1d = f1_score(true_d, pred_d)
        print(f"{h:>4} {len(te):>6} {zr2:>7.3f} {smr2:>7.3f} {rmse:>7.4f} {acc:>6.3f} {f1m:>6.3f} {f1d:>6.3f}")


if __name__ == "__main__":
    main()
