"""Test variance calibration for drought-class thresholds."""

from __future__ import annotations

import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import accuracy_score, f1_score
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


def report(name, y, p):
    pc = class_from_z(p)
    acc = accuracy_score(y, pc)
    f1m = f1_score(y, pc, average="macro")
    true_d = np.isin(y, ["Alert", "Danger"])
    pred_d = np.isin(pc, ["Alert", "Danger"])
    f1d = f1_score(true_d, pred_d)
    print(f"  {name:12s} acc={acc:.3f} F1mac={f1m:.3f} F1dry={f1d:.3f} std={np.std(p):.3f}")


def main() -> None:
    base, _ = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, features = build_features(base)
    samples = make_samples(feat, features)
    train, val, test = time_split(samples)

    for h in (30, 60, 90, 180):
        tr = train[train["h"] == h]
        va = val[val["h"] == h]
        te = test[test["h"] == h]
        model = make_pipeline(StandardScaler(), Ridge(alpha=10))
        model.fit(tr[features].astype(np.float32), tr["target_z"])
        pv = model.predict(va[features].astype(np.float32))
        pt = model.predict(te[features].astype(np.float32))
        # linear calibration to restore variance, fitted on validation
        b = np.cov(pv, va["target_z"])[0, 1] / np.var(pv)
        a = va["target_z"].mean() - b * pv.mean()
        cal = a + b * pt
        print(f"h={h} a={a:.3f} b={b:.3f} true_std={va['target_z'].std():.3f} pred_std={pv.std():.3f}")
        report("raw", te["target_class"], pt)
        report("calibrated", te["target_class"], cal)


if __name__ == "__main__":
    main()
