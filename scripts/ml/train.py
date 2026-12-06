"""Train the SIGAP drought model and generate app predictions.

Pipeline
--------
1. Load 15-point ERA5-Land / Open-Meteo daily climate data (2015-2026) and
   NOAA ONI.
2. Build lagged features and a seasonal soil-moisture anomaly target.
3. Train and evaluate:
   - XGBoost residual models for days 1-7 (7-day chart)
   - Ridge models for 1, 2, 3 and 6 month mean conditions
   - Random Forest / MLP / persistence / climatology baselines
4. Run inference for the fixed scenario date (12 Oct 2026) on all 103 zones
   and write JSON consumed by the React app.

Run: py -3 scripts/ml/train.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from scipy.stats import norm
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, mean_squared_error, r2_score
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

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

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts" / ".cache"
MODELS = CACHE / "models"
PUBLIC = ROOT / "public" / "data"
SRC = ROOT / "src" / "data"
SCENARIO = pd.Timestamp("2026-10-12")
MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]

CLASS_LABEL = {
    "S1": "Sangat Sesuai",
    "S2": "Sesuai",
    "S3": "Sesuai Marginal",
    "N": "Tidak Sesuai",
}
CLASS_STATUS = {"S1": "Sesuai", "S2": "Cukup Sesuai", "S3": "Marginal", "N": "Tidak Sesuai"}


def native(value):
    if isinstance(value, dict):
        return {str(k): native(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [native(v) for v in value]
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    return value


def reg_metrics(y_true, y_pred) -> dict:
    return {
        "r2": float(r2_score(y_true, y_pred)),
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(np.sqrt(mean_squared_error(y_true, y_pred))),
        "n": int(len(y_true)),
    }


def class_metrics(y_true, z_pred) -> dict:
    pred = class_from_z(z_pred)
    true_drought = np.isin(y_true, ["Alert", "Danger"])
    pred_drought = np.isin(pred, ["Alert", "Danger"])
    return {
        "accuracy": float(accuracy_score(y_true, pred)),
        "f1_macro": float(f1_score(y_true, pred, average="macro")),
        "f1_drought": float(f1_score(true_drought, pred_drought)),
    }


def make_xgb(seed: int = 42, depth: int = 7) -> XGBRegressor:
    return XGBRegressor(
        n_estimators=1000,
        max_depth=depth,
        learning_rate=0.03,
        subsample=0.85,
        colsample_bytree=0.85,
        min_child_weight=5,
        reg_lambda=1.0,
        tree_method="hist",
        n_jobs=-1,
        random_state=seed,
        early_stopping_rounds=50,
        eval_metric="rmse",
    )


def train_short(train, val, test, features):
    models, metrics = {}, {}
    for h in range(1, 8):
        tr, va, te = train[train["h"] == h], val[val["h"] == h], test[test["h"] == h]
        dtr = tr["target"].to_numpy() - tr["sm0_now"].to_numpy()
        dva = va["target"].to_numpy() - va["sm0_now"].to_numpy()
        model = make_xgb(depth=7)
        model.fit(
            tr[features].astype(np.float32),
            dtr,
            eval_set=[(va[features].astype(np.float32), dva)],
            verbose=False,
        )
        pred_sm = te["sm0_now"].to_numpy() + model.predict(te[features].astype(np.float32))
        z = (pred_sm - te["target_clim_mean"].to_numpy()) / te["target_clim_std"].to_numpy()
        m = reg_metrics(te["target"], pred_sm)
        m.update(class_metrics(te["target_class"], z))
        m["iters"] = int(model.best_iteration)
        metrics[h] = m
        models[h] = model
        model.save_model(str(MODELS / f"xgb_short_h{h}.json"))
        print(
            f"  h={h}: R2={m['r2']:.3f} RMSE={m['rmse']:.4f} "
            f"MAE={m['mae']:.4f} acc={m['accuracy']:.3f} it={m['iters']}"
        )
    return models, metrics


def train_medium(train, test, features):
    models, metrics = {}, {}
    for h in (30, 60, 90, 180):
        tr, te = train[train["h"] == h], test[test["h"] == h]
        model = make_pipeline(StandardScaler(), Ridge(alpha=10))
        model.fit(tr[features], tr["target_z"])
        z = model.predict(te[features])
        sm = z * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
        m = reg_metrics(te["target"], sm)
        m["z_r2"] = float(r2_score(te["target_z"], z))
        m.update(class_metrics(te["target_class"], z))
        metrics[h] = m
        models[h] = model
        joblib.dump(model, MODELS / f"ridge_h{h}.joblib")
        print(
            f"  h={h}: R2={m['r2']:.3f} RMSE={m['rmse']:.4f} "
            f"MAE={m['mae']:.4f} zR2={m['z_r2']:.3f} acc={m['accuracy']:.3f}"
        )
    return models, metrics


def model_comparison(train, val, test, features, short_metrics, medium_metrics):
    rows = []

    # 7-day horizon: tree models on the residual, persistence baseline.
    h = 7
    tr, va, te = train[train["h"] == h], val[val["h"] == h], test[test["h"] == h]
    dtr = tr["target"].to_numpy() - tr["sm0_now"].to_numpy()
    dva = va["target"].to_numpy() - va["sm0_now"].to_numpy()
    Xtr, Xva, Xte = (
        tr[features].astype(np.float32),
        va[features].astype(np.float32),
        te[features].astype(np.float32),
    )
    rows.append({"horizon": "7 hari", "algorithm": "XGBoost (residual)", **{k: short_metrics[7][k] for k in ("r2", "mae", "rmse")}})
    rf = RandomForestRegressor(
        n_estimators=300, max_depth=18, min_samples_leaf=4, max_features=0.6, n_jobs=-1, random_state=42
    )
    rf.fit(Xtr, dtr)
    p = te["sm0_now"].to_numpy() + rf.predict(Xte)
    m = reg_metrics(te["target"], p)
    rows.append({"horizon": "7 hari", "algorithm": "Random Forest (residual)", **{k: m[k] for k in ("r2", "mae", "rmse")}})
    m = reg_metrics(te["target"], te["sm0_now"])
    rows.append({"horizon": "7 hari", "algorithm": "Persistensi", **{k: m[k] for k in ("r2", "mae", "rmse")}})

    # 3-month horizon: all four algorithm families, persistence and climatology.
    h = 90
    tr, va, te = train[train["h"] == h], val[val["h"] == h], test[test["h"] == h]
    Xtr, Xva, Xte = (
        tr[features].astype(np.float32),
        va[features].astype(np.float32),
        te[features].astype(np.float32),
    )
    rows.append({"horizon": "3 bulan", "algorithm": "Ridge", **{k: medium_metrics[90][k] for k in ("r2", "mae", "rmse")}})

    xgb = make_xgb(depth=6)
    xgb.fit(Xtr, tr["target_z"], eval_set=[(Xva, va["target_z"])], verbose=False)
    z = xgb.predict(Xte)
    sm = z * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
    m = reg_metrics(te["target"], sm)
    rows.append({"horizon": "3 bulan", "algorithm": "XGBoost", **{k: m[k] for k in ("r2", "mae", "rmse")}})

    rf = RandomForestRegressor(
        n_estimators=250, max_depth=16, min_samples_leaf=4, max_features=0.6, n_jobs=-1, random_state=42
    )
    rf.fit(Xtr, tr["target_z"])
    z = rf.predict(Xte)
    sm = z * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
    m = reg_metrics(te["target"], sm)
    rows.append({"horizon": "3 bulan", "algorithm": "Random Forest", **{k: m[k] for k in ("r2", "mae", "rmse")}})

    mlp = make_pipeline(
        StandardScaler(),
        MLPRegressor(
            hidden_layer_sizes=(64, 32),
            alpha=1e-4,
            max_iter=300,
            early_stopping=True,
            n_iter_no_change=20,
            random_state=42,
        ),
    )
    mlp.fit(tr[features], tr["target_z"])
    z = mlp.predict(te[features])
    sm = z * te["target_clim_std"].to_numpy() + te["target_clim_mean"].to_numpy()
    m = reg_metrics(te["target"], sm)
    rows.append({"horizon": "3 bulan", "algorithm": "Jaringan Saraf (MLP)", **{k: m[k] for k in ("r2", "mae", "rmse")}})

    m = reg_metrics(te["target"], te["sm0_now"])
    rows.append({"horizon": "3 bulan", "algorithm": "Persistensi", **{k: m[k] for k in ("r2", "mae", "rmse")}})
    m = reg_metrics(te["target"], te["target_clim_mean"])
    rows.append({"horizon": "3 bulan", "algorithm": "Klimatologi", **{k: m[k] for k in ("r2", "mae", "rmse")}})

    return rows


def centroid(geometry) -> tuple[float, float]:
    if geometry["type"] == "Polygon":
        rings = [geometry["coordinates"][0]]
    else:
        rings = [poly[0] for poly in geometry["coordinates"]]
    # Use the largest ring by bounding-box area (zones are single polygons).
    ring = max(rings, key=lambda r: (max(p[0] for p in r) - min(p[0] for p in r)) * (max(p[1] for p in r) - min(p[1] for p in r)))
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def nearest_point(lng: float, lat: float, meta: list[dict]) -> tuple[dict, float]:
    best, best_d = None, 1e9
    for p in meta:
        dx = (p["lng"] - lng) * math.cos(math.radians(lat)) * 111.32
        dy = (p["lat"] - lat) * 110.57
        d = math.hypot(dx, dy)
        if d < best_d:
            best, best_d = p, d
    return best, best_d


def score_from_z(z: float, static: float, elev: float) -> dict:
    percentile = float(norm.cdf(z) * 100)
    dynamic = 55 + 0.45 * percentile
    final = 0.62 * dynamic + 0.38 * static
    padi = 0.70 * dynamic + 0.30 * static + 1 - max(0, elev - 250) * 0.015
    jagung = 0.55 * dynamic + 0.45 * static + 4
    kacang = 0.50 * dynamic + 0.50 * static + 5
    ubi = 0.42 * dynamic + 0.58 * static + 7

    def clamp(v):
        return int(round(min(99, max(20, v))))

    return {
        "skor": clamp(final),
        "padi": clamp(padi),
        "jagung": clamp(jagung),
        "kacang": clamp(kacang),
        "ubi": clamp(ubi),
        "persentil": round(percentile, 1),
    }


def class_of(score: float) -> str:
    if score >= 78:
        return "S1"
    if score >= 73:
        return "S2"
    if score >= 67:
        return "S3"
    return "N"


def confidence(r2: float, dist_km: float) -> int:
    return int(round(min(97, max(45, 60 + 35 * r2 - dist_km * 0.4))))


def summarize(zones: dict, meta_by_id: dict) -> dict:
    total = sum(meta_by_id[k]["luas_ha"] for k in zones)
    counts = {k: 0 for k in CLASS_LABEL}
    weighted = 0.0
    for zid, pred in zones.items():
        area = meta_by_id[zid]["luas_ha"]
        counts[pred["kelas"]] += area
        weighted += pred["skor"] * area
    dominant = max(counts, key=counts.get)
    return {
        "skor": int(round(weighted / total)) if total else 0,
        "kelas": dominant,
        "luas_ha": int(round(total)),
        "distribusi": [
            {"kelas": k, "ha": int(round(counts[k])), "pct": round(100 * counts[k] / total, 1) if total else 0}
            for k in CLASS_LABEL
        ],
    }


def main() -> None:
    MODELS.mkdir(parents=True, exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)

    print("loading data and building features…")
    base, meta = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, features = build_features(base)
    samples = make_samples(feat, features)
    train, val, test = time_split(samples)
    print(
        f"  points={len(meta)} features={len(features)} train={len(train):,} "
        f"val={len(val):,} test={len(test):,}"
    )

    print("\ntraining 7-day XGBoost residual models")
    short_models, short_metrics = train_short(train, val, test, features)
    print("\ntraining 1-6 month Ridge models")
    medium_models, medium_metrics = train_medium(train, test, features)

    print("\ncomparing algorithms")
    comparison = model_comparison(train, val, test, features, short_metrics, medium_metrics)
    for row in comparison:
        print(f"  {row['horizon']:8s} {row['algorithm']:28s} R2={row['r2']: .3f} RMSE={row['rmse']:.4f}")

    # Feature importance for the two deployed model families.
    imp = short_models[7].get_booster().get_score(importance_type="gain")
    short_imp = [
        {"feature": k, "value": float(v), "kind": "gain"}
        for k, v in sorted(imp.items(), key=lambda kv: kv[1], reverse=True)[:12]
    ]
    ridge = medium_models[90].named_steps["ridge"]
    coefs = sorted(zip(features, ridge.coef_), key=lambda kv: abs(kv[1]), reverse=True)[:12]
    medium_imp = [{"feature": k, "value": float(v), "kind": "coef"} for k, v in coefs]

    # ------------------------------------------------------------------
    # Scenario inference for the 103 zones.
    # ------------------------------------------------------------------
    zones_geo = json.loads((ROOT / "public" / "data" / "zones.geojson").read_text())
    scenario = feat[feat["date"] == SCENARIO].copy()
    if len(scenario) != len(meta):
        raise RuntimeError(f"scenario rows {len(scenario)} != points {len(meta)}")

    # Seasonal climatology table from the training years only, so it also
    # covers future target dates beyond the end of the observed series.
    train_base = base[base["date"] <= "2023-12-31"].copy()
    train_base["doy"] = train_base["date"].dt.day_of_year
    clim_table = (
        train_base.groupby(["point", "doy"])["sm0"]
        .agg(["mean", "std"])
        .reset_index()
        .sort_values(["point", "doy"])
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

    zone_meta = {}
    zone_rows = {}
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

    def predict_zone(zid: str, kind: str) -> dict:
        zm = zone_meta[zid]
        row = zone_rows[zid]
        X = row[features].to_numpy(dtype=np.float32).reshape(1, -1)
        if kind == "short7":
            pred_sm = float(row["sm0_now"]) + float(short_models[7].predict(X)[0])
            cm, cs = clim_for(zm["point"], SCENARIO + pd.Timedelta(days=7))
            z = (pred_sm - cm) / cs
        elif kind == "medium90":
            z = float(medium_models[90].predict(X)[0])
            cm, cs = period_clim(zm["point"], 90)
            pred_sm = z * cs + cm
        elif kind == "annual":
            z90 = float(medium_models[180].predict(X)[0])
            z = 0.6 * z90
            cm, cs = period_clim(zm["point"], 180)
            pred_sm = z * cs + cm
        else:
            raise ValueError(kind)

        sc = score_from_z(z, zm["static"], zm["elev"])
        r2 = short_metrics[7]["r2"] if kind == "short7" else medium_metrics[90 if kind == "medium90" else 180]["r2"]
        base_conf = 60 + 35 * r2 if kind != "annual" else 55 + 25 * medium_metrics[180]["r2"]
        conf = int(round(min(97, max(45, base_conf - zm["dist_km"] * 0.4))))
        out = {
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
        return out

    horizons = {}
    for key, kind, label, desc in (
        ("mingguan", "short7", "Mingguan", "7 hari ke depan"),
        ("triwulanan", "medium90", "Triwulanan", "3 bulan ke depan"),
        ("tahunan", "annual", "Tahunan", "skenario 6–12 bulan"),
    ):
        preds = {zid: predict_zone(zid, kind) for zid in zone_meta}
        metrics = (
            short_metrics[7]
            if kind == "short7"
            else medium_metrics[90]
            if kind == "medium90"
            else {**medium_metrics[180], "r2": None, "note": "Skenario berbasis model 6 bulan"}
        )
        horizon_metrics = {
            k: metrics[k]
            for k in metrics
            if k in ("r2", "mae", "rmse", "n", "accuracy", "f1_macro", "f1_drought", "note")
        }
        if kind == "short7":
            horizon_metrics["avg_r2"] = float(np.mean([short_metrics[h]["r2"] for h in range(1, 8)]))
            horizon_metrics["avg_rmse"] = float(np.mean([short_metrics[h]["rmse"] for h in range(1, 8)]))
        horizons[key] = {
            "label": label,
            "desc": desc,
            "metrics": horizon_metrics,
            "zones": preds,
            "summary": summarize(preds, zone_meta),
        }

    # 7-day class-area series (day 0 observed, days 1-7 forecast).
    series = []
    total_area = sum(zm["luas_ha"] for zm in zone_meta.values())
    for d in range(0, 8):
        date = SCENARIO + pd.Timedelta(days=d)
        counts = {k: 0.0 for k in CLASS_LABEL}
        for zid, zm in zone_meta.items():
            row = zone_rows[zid]
            if d == 0:
                z = float((row["sm0_now"] - row["clim_mean"]) / row["clim_std"])
            else:
                X = row[features].to_numpy(dtype=np.float32).reshape(1, -1)
                pred_sm = float(row["sm0_now"]) + float(short_models[d].predict(X)[0])
                cm, cs = clim_for(zm["point"], date)
                z = (pred_sm - cm) / cs
            sc = score_from_z(z, zm["static"], zm["elev"])
            counts[class_of(sc["skor"])] += zm["luas_ha"]
        series.append(
            {
                "hari": f"{date.day} {MONTHS[date.month - 1]}",
                **{k: int(round(100 * counts[k] / total_area)) for k in CLASS_LABEL},
            }
        )
    horizons["mingguan"]["series"] = series

    # ------------------------------------------------------------------
    # Weather / recommendation summaries.
    # ------------------------------------------------------------------
    windows = []
    for year in range(2015, 2026):
        start, end = pd.Timestamp(f"{year}-10-13"), pd.Timestamp(f"{year + 1}-01-10")
        part = base[(base["date"] >= start) & (base["date"] <= end)].copy()
        if part["date"].max() >= end:
            part["window_year"] = year
            windows.append(part)
    hist = pd.concat(windows, ignore_index=True)
    # Total rainfall per historical season, averaged over the 11 seasons, then
    # reported as the across-point range for a normal Oct–Jan period.
    season_rain = hist.groupby(["window_year", "point"])["precip"].sum().groupby("point").mean()
    rain = season_rain
    suhu_min = float(hist["tmin"].quantile(0.05))
    suhu_max = float(hist["tmax"].quantile(0.95))
    rh_min = float(hist["rh"].quantile(0.05))
    rh_max = float(hist["rh"].quantile(0.95))
    oni_now = float(scenario["oni"].iloc[0])
    if oni_now > 1.5:
        ringkas = "El Niño kuat: curah hujan berpotensi jauh di bawah normal, waspadai kekeringan."
    elif oni_now > 0.5:
        ringkas = "El Niño lemah–sedang: curah hujan cenderung di bawah normal."
    elif oni_now < -1.5:
        ringkas = "La Niña kuat: curah hujan berpotensi jauh di atas normal."
    elif oni_now < -0.5:
        ringkas = "La Niña lemah–sedang: curah hujan cenderung di atas normal."
    else:
        ringkas = "ENSO netral: curah hujan mendekati normal, waspadai awal kemarau."
    weather = {
        "curahHujan": f"{int(round(rain.min() / 10) * 10)}–{int(round(rain.max() / 10) * 10)} mm",
        "suhu": f"{int(round(suhu_min))}–{int(round(suhu_max))} °C",
        "kelembapan": f"{int(round(rh_min))}–{int(round(rh_max))}%",
        "periode": "12 Okt 2026 – 10 Jan 2027",
        "ringkas": ringkas,
        "oni": round(oni_now, 2),
    }

    avg_crop = {}
    for crop in ("padi", "jagung", "kacang", "ubi"):
        avg_crop[crop] = sum(horizons["mingguan"]["zones"][z][crop] * zm["luas_ha"] for z, zm in zone_meta.items()) / total_area

    rec_dates = {"padi": "15 Nov 2026", "jagung": "20 Nov 2026", "kacang": "25 Nov 2026", "ubi": "30 Nov 2026"}
    rec_conf = horizons["mingguan"]["zones"][next(iter(zone_meta))]["keyakinan"]
    recommendations = [
        {
            "tanggal": rec_dates[c],
            "crop": c,
            "kelas": class_of(avg_crop[c]),
            "keyakinan": confidence(medium_metrics[90]["r2"], 0),
            "skor": int(round(avg_crop[c])),
        }
        for c in ("padi", "jagung", "kacang", "ubi")
    ]

    crop_schedule = [
        {"key": "padi", "start": "2026-11-15", "end": "2026-12-05", "kelas": class_of(avg_crop["padi"])},
        {"key": "jagung", "start": "2026-11-20", "end": "2026-12-10", "kelas": class_of(avg_crop["jagung"])},
        {"key": "kacang", "start": "2026-11-25", "end": "2026-12-15", "kelas": class_of(avg_crop["kacang"])},
        {"key": "ubi", "start": "2026-11-30", "end": "2026-12-20", "kelas": class_of(avg_crop["ubi"])},
    ]

    summary = horizons["mingguan"]["summary"]
    dominant = summary["kelas"]
    dominant_pct = next(d["pct"] for d in summary["distribusi"] if d["kelas"] == dominant)
    summary_block = {
        "kesesuaian": {
            "status": CLASS_STATUS[dominant],
            "kelas": dominant,
            "desc": f"Model memprediksi {dominant_pct:.0f}% luas wilayah pada kelas {dominant}.",
        },
        "rekomendasi": {
            "periode": "15 Nov – 5 Des 2026",
            "desc": "Berdasarkan model XGBoost/Ridge, kelembapan tanah, dan kebutuhan air tanaman.",
        },
        "cuaca": weather,
    }

    prediction_summary = [
        {"icon": "leaf", "label": "Kesesuaian Lahan", "value": f"{dominant} — {CLASS_LABEL[dominant]}", "tone": "green"},
        {"icon": "calendar", "label": "Tanggal Tanam Optimal", "value": "15 Nov – 5 Des 2026", "tone": "blue"},
        {"icon": "harvest", "label": "Perkiraan Panen", "value": "± 110–120 HST", "tone": "amber"},
        {"icon": "chart", "label": "Keyakinan Model (7 hari)", "value": f"{confidence(short_metrics[7]['r2'], 0)}%", "tone": "green"},
    ]

    calendar_notes = [
        {
            "tone": "warning" if oni_now > 0.5 else "info",
            "title": "Prakiraan awal musim",
            "text": f"{ringkas} Proyeksi klimatologis 12 Okt 2026 – 10 Jan 2027: {weather['curahHujan']}.",
        },
        {
            "tone": "info",
            "title": "Pergiliran tanaman",
            "text": "Lahan S2–S3 disarankan menanam jagung atau kacang tanah untuk mengurangi kebutuhan air.",
        },
        {
            "tone": "success",
            "title": "Jendela tanam terbaik",
            "text": f"Keyakinan model 3 bulan {confidence(medium_metrics[90]['r2'], 0)}% (R² {medium_metrics[90]['r2']:.2f}, uji 2025–2026).",
        },
    ]

    model_meta = {
        "name": "XGBoost + Ridge",
        "short": "XGBoost residual (7 hari)",
        "medium": "Ridge (1–6 bulan)",
        "target": "Kelembapan tanah 0–7 cm (ERA5-Land)",
        "training": "2015–2023",
        "validation": "2024",
        "test": "2025–2026",
        "points": len(meta),
        "features": len(features),
        "samples": int(len(samples)),
        "scenario": SCENARIO.strftime("%Y-%m-%d"),
        "dataSources": [
            "Open-Meteo Archive — ERA5 / ERA5-Land (curah hujan, suhu, kelembapan, kelembapan tanah, ET0, radiasi, angin)",
            "NOAA PSL — Oceanic Niño Index (ONI)",
            "geoBoundaries — batas Kabupaten Tabanan",
        ],
        "limitations": [
            "VHI satelit belum tersedia; kelembapan tanah ERA5-Land dipakai sebagai proksi kekeringan pertanian.",
            "Horizon tahunan adalah skenario, bukan prediksi dengan skill teruji.",
            "Data sensor IoT masih simulasi dan belum dipakai untuk melatih ulang model.",
        ],
    }

    payload = {
        "generatedAt": pd.Timestamp.utcnow().isoformat(),
        "scenario": {"date": SCENARIO.strftime("%Y-%m-%d"), "label": "12 Oktober 2026"},
        "model": model_meta,
        "metrics": {
            "short": {str(k): v for k, v in short_metrics.items()},
            "medium": {str(k): v for k, v in medium_metrics.items()},
            "avg_7d_r2": float(np.mean([short_metrics[h]["r2"] for h in range(1, 8)])),
        },
        "comparison": comparison,
        "importance": {"short": short_imp, "medium": medium_imp},
        "weather": weather,
        "summary": summary_block,
        "predictionSummary": prediction_summary,
        "recommendations": recommendations,
        "cropSchedule": crop_schedule,
        "calendarNotes": calendar_notes,
        "horizons": horizons,
    }
    payload = native(payload)

    (PUBLIC / "ml-predictions.json").write_text(
        json.dumps(payload, ensure_ascii=False), encoding="utf-8"
    )
    (PUBLIC / "ml-metrics.json").write_text(
        json.dumps(
            {
                "model": model_meta,
                "metrics": payload["metrics"],
                "comparison": comparison,
                "importance": payload["importance"],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (SRC / "ml.js").write_text(
        "// AUTO-GENERATED by scripts/ml/train.py — do not edit by hand.\n"
        f"export const ML = {json.dumps(payload, ensure_ascii=False)}\n"
        "export default ML\n",
        encoding="utf-8",
    )

    print("\n7-day metrics")
    for h in range(1, 8):
        m = short_metrics[h]
        print(f"  h={h}: R2={m['r2']:.3f} RMSE={m['rmse']:.4f} MAE={m['mae']:.4f}")
    print(f"  average R2 = {payload['metrics']['avg_7d_r2']:.3f}")
    print("\n3-month metrics")
    m = medium_metrics[90]
    print(f"  R2={m['r2']:.3f} RMSE={m['rmse']:.4f} MAE={m['mae']:.4f} acc={m['accuracy']:.3f}")
    print(f"\nwrote {PUBLIC / 'ml-predictions.json'}")
    print(f"wrote {SRC / 'ml.js'}")


if __name__ == "__main__":
    main()
