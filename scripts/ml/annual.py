"""Test a parsimonious ENSO model for the annual scenario."""

from __future__ import annotations

import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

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
    train, _, test = time_split(samples)

    sets = {
        "oni only": ["oni", "oni_lag30", "oni_lag90", "oni_lag180", "oni_lag365"],
        "oni+rain": ["oni", "oni_lag30", "oni_lag90", "oni_lag180", "oni_lag365", "anom3_lag1", "anom6_lag1", "anom12_lag1"],
        "oni+static": ["oni", "oni_lag30", "oni_lag90", "oni_lag180", "oni_lag365", "elev", "lat", "lon"],
    }
    for h in (180, 365):
        tr = train[train["h"] == h]
        te = test[test["h"] == h]
        print(f"\nh={h}")
        for name, cols in sets.items():
            model = make_pipeline(StandardScaler(), Ridge(alpha=10))
            model.fit(tr[cols], tr["target_z"])
            p = model.predict(te[cols])
            print(f"  {name:12s} R2={r2_score(te['target_z'], p): .3f}  (climatology R2=0.000)")


if __name__ == "__main__":
    main()
