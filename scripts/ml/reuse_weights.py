"""Prove the dumped weights in models/ are complete and reproducible.

Rebuilds the zone predictions using ONLY the weight files under models/
(no in-memory training objects) and compares them against the bundled
predictions shipped to the app (public/data/ml-predictions.json).

If every zone matches within float tolerance, the weight dump is proven
usable anytime: load weights -> rebuild features -> run inference.

Run: py -3 scripts/ml/reuse_weights.py
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from xgboost import XGBRegressor

from train import centroid, class_of, nearest_point, score_from_z
from features import add_climatology, add_oni, add_rain_anomaly, build_features, load_climate

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "models"
PUBLIC = ROOT / "public" / "data"
SCENARIO = pd.Timestamp("2026-10-12")
MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
CLASS_LABEL = {"S1": "Sangat Sesuai", "S2": "Sesuai", "S3": "Sesuai Marginal", "N": "Tidak Sesuai"}


def load_short_horizons(features) -> dict[int, XGBRegressor]:
    models = {}
    for h in range(1, 8):
        m = XGBRegressor()
        m.load_model(str(MODELS / "xgboost" / f"xgb_short_h{h}.json"))
        models[h] = m
    return models


def build_scenario_context(base: pd.DataFrame, meta: list[dict], features: list[str]):
    """Replicate the scenario setup from train.py's main()."""
    feat, _ = build_features(base)

    scenario = feat[feat["date"] == SCENARIO].copy()
    assert len(scenario) == len(meta), f"scenario rows {len(scenario)} != points {len(meta)}"

    # Seasonal climatology table from training years only (2015-2023).
    train_base = base[base["date"] <= "2023-12-31"].copy()
    train_base["doy"] = train_base["date"].dt.day_of_year
    clim_table = (
        train_base.groupby(["point", "doy"])["sm0"].agg(["mean", "std"]).reset_index().sort_values(["point", "doy"])
    )
    for col in ("mean", "std"):
        clim_table[col] = clim_table.groupby("point")[col].transform(
            lambda s: s.rolling(31, center=True, min_periods=7).mean()
        )
    clim_table["std"] = clim_table["std"].clip(lower=0.004)
    clim_lookup = {(r.point, int(r.doy)): (float(r.mean), float(r.std)) for r in clim_table.itertuples()}

    def clim_for(point: str, date: pd.Timestamp) -> tuple[float, float]:
        return clim_lookup[(point, int(date.day_of_year))]

    def period_clim(point: str, days: int) -> tuple[float, float]:
        dates = pd.date_range(SCENARIO + pd.Timedelta(days=1), SCENARIO + pd.Timedelta(days=days))
        vals = [clim_lookup[(point, int(d.day_of_year))] for d in dates]
        return float(np.mean([v[0] for v in vals])), float(np.mean([v[1] for v in vals]))

    zones_geo = json.loads((ROOT / "public" / "data" / "zones.geojson").read_text())
    zone_meta, zone_rows = {}, {}
    for f in zones_geo["features"]:
        p = f["properties"]
        lng, lat = centroid(f["geometry"])
        point, dist = nearest_point(lng, lat, meta)
        row = scenario[scenario["point"] == point["name"]].iloc[0]
        zone_meta[p["id"]] = {
            "kecamatan": p["kecamatan"],
            "luas_ha": float(p["luas_ha"]),
            "static": float(p["skor"]),
            "elev": float(point["elevation"] or 0),
            "point": point["name"],
            "dist_km": dist,
        }
        zone_rows[p["id"]] = row
    ctx = {
        "zone_meta": zone_meta, "zone_rows": zone_rows, "clim_for": clim_for, "period_clim": period_clim,
    }
    return scenario, ctx


def main() -> None:
    base, meta = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)

    features = json.loads((MODELS / "features.json").read_text())
    assert len(features) == 78, f"expected 78 features, got {len(features)}"

    scenario, ctx = build_scenario_context(base, meta, features)
    zone_meta, zone_rows = ctx["zone_meta"], ctx["zone_rows"]
    clim_for, period_clim = ctx["clim_for"], ctx["period_clim"]

    short = load_short_horizons(features)
    ridge90 = joblib.load(str(MODELS / "ridge" / "ridge_h90.joblib"))
    ridge180 = joblib.load(str(MODELS / "ridge" / "ridge_h180.joblib"))

    metrics = json.loads((PUBLIC / "ml-metrics.json").read_text(encoding="utf-8"))["metrics"]
    r2_short7 = metrics["short"]["7"]["r2"]
    r2_90 = metrics["medium"]["90"]["r2"]
    r2_180 = metrics["medium"]["180"]["r2"]

    def predict_zone(zid: str, kind: str) -> dict:
        zm = zone_meta[zid]
        row = zone_rows[zid]
        X = row[features].to_numpy(dtype=np.float32).reshape(1, -1)
        Xp = pd.DataFrame({c: [row[c]] for c in features})
        if kind == "short7":
            pred_sm = float(row["sm0_now"]) + float(short[7].predict(X)[0])
            cm, cs = clim_for(zm["point"], SCENARIO + pd.Timedelta(days=7))
            z = (pred_sm - cm) / cs
            r2 = r2_short7
        elif kind == "medium90":
            z = float(ridge90.predict(Xp)[0])
            cm, cs = period_clim(zm["point"], 90)
            pred_sm = z * cs + cm
            r2 = r2_90
        elif kind == "annual":
            z90 = float(ridge180.predict(Xp)[0])
            z = 0.6 * z90
            cm, cs = period_clim(zm["point"], 180)
            pred_sm = z * cs + cm
            r2 = r2_180
        else:
            raise ValueError(kind)

        sc = score_from_z(z, zm["static"], zm["elev"])
        base_conf = 60 + 35 * r2 if kind != "annual" else 55 + 25 * r2_180
        conf = int(round(min(97, max(45, base_conf - zm["dist_km"] * 0.4))))
        return {
            **sc,
            "sm": round(pred_sm, 4),
            "z": round(z, 3),
            "keyakinan": conf,
            "kelas": class_of(sc["skor"]),
            "kelas_padi": class_of(sc["padi"]),
            "kelas_jagung": class_of(sc["jagung"]),
            "kelas_kacang": class_of(sc["kacang"]),
            "kelas_ubi": class_of(sc["ubi"]),
        }

    shipped = json.loads((PUBLIC / "ml-predictions.json").read_text())["horizons"]

    # 7-day series (day 0 observed, days 1-7 forecast) rebuilt from weights.
    total_area = sum(zm["luas_ha"] for zm in zone_meta.values())
    series = []
    for d in range(0, 8):
        date = SCENARIO + pd.Timedelta(days=d)
        counts = {k: 0.0 for k in CLASS_LABEL}
        for zid, zm in zone_meta.items():
            row = zone_rows[zid]
            if d == 0:
                z = float((row["sm0_now"] - row["clim_mean"]) / row["clim_std"])
            else:
                X = row[features].to_numpy(dtype=np.float32).reshape(1, -1)
                pred_sm = float(row["sm0_now"]) + float(short[d].predict(X)[0])
                cm, cs = clim_for(zm["point"], date)
                z = (pred_sm - cm) / cs
            sc = score_from_z(z, zm["static"], zm["elev"])
            counts[class_of(sc["skor"])] += zm["luas_ha"]
        series.append(
            {"hari": f"{date.day} {MONTHS[date.month - 1]}",
             **{k: int(round(100 * counts[k] / total_area)) for k in CLASS_LABEL}}
        )

    rebuilt = {}
    for key, kind in (("mingguan", "short7"), ("triwulanan", "medium90"), ("tahunan", "annual")):
        rebuilt[key] = {zid: predict_zone(zid, kind) for zid in zone_meta}
    rebuilt["mingguan"]["series"] = series

    # Compare numeric fields only.
    fields = ["skor", "sm", "z", "keyakinan"]
    max_delta = 0.0
    diffs = []
    for horizon_key, kind in (("mingguan", "short7"), ("triwulanan", "medium90"), ("tahunan", "annual")):
        for zid in zone_meta:
            a, b = rebuilt[horizon_key][zid], shipped[horizon_key]["zones"][zid]
            for fld in fields:
                delta = abs(a[fld] - b[fld])
                max_delta = max(max_delta, delta)
                if delta > 1e-9:
                    diffs.append((horizon_key, zid, fld, a[fld], b[fld], delta))
    # Series
    for i, (a, b) in enumerate(zip(rebuilt["mingguan"]["series"], shipped["mingguan"]["series"])):
        for k in CLASS_LABEL:
            delta = abs(a[k] - b[k])
            max_delta = max(max_delta, delta)
            if delta > 1e-9:
                diffs.append(("series", i, k, a[k], b[k], delta))

    print(f"zones rebuilt from weights: {len(zone_meta)}  (3 horizons + 8-day series)")
    print(f"max numeric mismatch vs shipped ml-predictions.json: {max_delta:.6f}")
    if diffs:
        print("\nnon-identical values (max 20 shown):")
        for row in diffs[:20]:
            print("  ", row)
    else:
        print("ALL VALUES IDENTICAL — the dumped weights reproduce the shipped predictions exactly.")
    ok = max_delta <= 1e-6
    print("\nRESULT:", "PASS" if ok else "FAIL")
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()