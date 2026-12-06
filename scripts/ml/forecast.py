"""Run a real ML forecast for a future target date or an observed base date.

Two modes:

1. Target-date mode (used by the app) maps a requested future date to the
   nearest trained horizon and predicts suitability for that projection
   period. Base date = last climate observation (2026-11-30):

       py -3 scripts/ml/forecast.py --target 2027-02-28 --out public/data/ml-forecast-target.json
       py -3 scripts/ml/forecast.py --future-out public/data/ml-forecast-future.json

2. Base-date mode rebuilds all horizons from a date that has observed features:

       py -3 scripts/ml/forecast.py --date 2026-11-30 --out public/data/ml-forecast.json

Use --serve to start a tiny stdlib HTTP API:
GET /forecast?target=YYYY-MM-DD, GET /forecast?date=YYYY-MM-DD, GET /health.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from xgboost import XGBRegressor

from train import centroid, class_of, nearest_point, score_from_z, summarize
from features import add_climatology, add_oni, add_rain_anomaly, build_features, load_climate

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "models"
PUBLIC = ROOT / "public" / "data"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
CLASS_LABEL = {"S1": "Sangat Sesuai", "S2": "Sesuai", "S3": "Sesuai Marginal", "N": "Tidak Sesuai"}
DEFAULT_DATE = "2026-11-30"  # last day with observed climate features


class ForecastEngine:
    """Loads weights once, forecasts per-zone for any date."""

    def __init__(self) -> None:
        base, self.meta = load_climate()
        base = add_oni(base)
        base = add_rain_anomaly(base)
        base = add_climatology(base)
        self.base = base
        self.features = json.loads((MODELS / "features.json").read_text())
        if len(self.features) != 78:
            raise SystemExit(f"expected 78 features, got {len(self.features)}")

        self.short = {}
        for h in range(1, 8):
            m = XGBRegressor()
            m.load_model(str(MODELS / "xgboost" / f"xgb_short_h{h}.json"))
            self.short[h] = m
        self.ridge = {}
        for h in (30, 60, 90, 180):
            self.ridge[h] = joblib.load(str(MODELS / "ridge" / f"ridge_h{h}.joblib"))

        self.clim_lookup = self._clim_table()
        metrics_path = PUBLIC / "ml-metrics.json"
        self.test_metrics = (
            json.loads(metrics_path.read_text(encoding="utf-8"))["metrics"]
            if metrics_path.exists()
            else None
        )
        self.zone_meta, self.zone_rows = {}, {}
        self._rows_cache = {}
        self._init_zones()

    def _horizon_metrics(self, kind: str) -> dict:
        """Attach the holdout (2025-2026) scores that belong to each horizon."""
        if not self.test_metrics:
            return {}
        keys = ("r2", "rmse", "mae", "n", "accuracy")
        if kind == "short7":
            m = dict(self.test_metrics["short"]["7"])
            m["avg_r2"] = self.test_metrics["avg_7d_r2"]
            return {k: m[k] for k in keys + ("avg_r2",) if k in m}
        if kind == "medium90":
            m = self.test_metrics["medium"]["90"]
            return {k: m[k] for k in keys if k in m}
        m = self.test_metrics["medium"]["180"]
        out = {k: m[k] for k in keys if k in m}
        # The yearly map is a scenario derived from the 6-month model, so it has
        # no independent yearly skill score to report.
        out["r2"] = None
        out["note"] = "Skenario berbasis model 6 bulan"
        return out

    # -- context -----------------------------------------------------------------
    def _clim_table(self) -> dict:
        base = self.base
        train = base[base["date"] <= "2023-12-31"].copy()
        train["doy"] = train["date"].dt.day_of_year
        tbl = train.groupby(["point", "doy"])["sm0"].agg(["mean", "std"]).reset_index().sort_values(["point", "doy"])
        for col in ("mean", "std"):
            tbl[col] = tbl.groupby("point")[col].transform(
                lambda s: s.rolling(31, center=True, min_periods=7).mean()
            )
        tbl["std"] = tbl["std"].clip(lower=0.004)
        return {(r.point, int(r.doy)): (float(r.mean), float(r.std)) for r in tbl.itertuples()}

    def _init_zones(self) -> None:
        meta = self.meta
        zones_geo = json.loads((ROOT / "public" / "data" / "zones.geojson").read_text())
        # Feature rows for every point on the *latest* available day are the
        # anchor for a now-cast; a specific forecast date must be resolvable.
        anchor_date = self.base["date"].max()
        feat, _ = build_features(self.base)
        self.feat = feat
        self.anchor_date = anchor_date
        for f in zones_geo["features"]:
            p = f["properties"]
            lng, lat = centroid(f["geometry"])
            point, dist = nearest_point(lng, lat, meta)
            self.zone_meta[p["id"]] = {
                "kecamatan": p["kecamatan"],
                "luas_ha": float(p["luas_ha"]),
                "static": float(p["skor"]),
                "elev": float(point["elevation"] or 0),
                "point": point["name"],
                "dist_km": dist,
            }

    def _scenario_rows(self, date: str):
        key = str(pd.Timestamp(date).date())
        if key in self._rows_cache:
            return self._rows_cache[key]
        rows = self.feat[self.feat["date"] == pd.Timestamp(key)]
        if len(rows) != len(self.meta):
            raise ValueError(
                f"date {date!r} has {len(rows)} feature rows but {len(self.meta)} points. "
                f"Available range: {self.feat['date'].min().date()} .. {self.feat['date'].max().date()}"
            )
        by_point = {r.point: r._asdict() for r in rows.itertuples()}
        self._rows_cache[key] = by_point
        return by_point

    def clim_for(self, point: str, date: pd.Timestamp) -> tuple[float, float]:
        return self.clim_lookup[(point, int(date.day_of_year))]

    def period_clim(self, point: str, days: int, start_date: pd.Timestamp) -> tuple[float, float]:
        dates = pd.date_range(start_date + pd.Timedelta(days=1), start_date + pd.Timedelta(days=days))
        vals = [self.clim_lookup[(point, int(d.day_of_year))] for d in dates]
        return float(np.mean([v[0] for v in vals])), float(np.mean([v[1] for v in vals]))

    # -- prediction ---------------------------------------------------------------
    def predict_zone(self, zid: str, kind: str, date: str) -> dict:
        zm = self.zone_meta[zid]
        rows = self._scenario_rows(date)
        row = rows[zm["point"]]
        feats = self.features
        X = np.asarray([row[c] for c in feats], dtype=np.float32).reshape(1, -1)
        Xp = pd.DataFrame({c: [row[c]] for c in feats})
        d0 = pd.Timestamp(date)
        if kind == "daily":
            # first day of the (1..7) mini-period handled separately in series
            raise ValueError("use predict_series")
        if kind == "short7":
            pred_sm = float(row["sm0_now"]) + float(self.short[7].predict(X)[0])
            cm, cs = self.clim_for(zm["point"], d0 + pd.Timedelta(days=7))
            z = (pred_sm - cm) / cs
            r2 = self.test_metrics["short"]["7"]["r2"]
        elif kind == "medium90":
            z = float(self.ridge[90].predict(Xp)[0])
            cm, cs = self.period_clim(zm["point"], 90, d0)
            pred_sm = z * cs + cm
            r2 = self.test_metrics["medium"]["90"]["r2"]
        elif kind == "tahunan":
            z90 = float(self.ridge[180].predict(Xp)[0])
            z = 0.6 * z90
            cm, cs = self.period_clim(zm["point"], 180, d0)
            pred_sm = z * cs + cm
            r2 = self.test_metrics["medium"]["180"]["r2"]
        else:
            raise ValueError(kind)

        sc = score_from_z(z, zm["static"], zm["elev"])
        base_conf = 60 + 35 * r2 if kind != "tahunan" else 55 + 25 * r2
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

    def forecast(self, date: str) -> dict:
        """Full forecast payload for a date, mirroring the shipped shape."""
        d0 = pd.Timestamp(date)
        total_area = sum(zm["luas_ha"] for zm in self.zone_meta.values())

        horizons = {}
        for key, kind, label, desc in (
            ("mingguan", "short7", "Mingguan", "7 hari ke depan"),
            ("triwulanan", "medium90", "Triwulanan", "3 bulan ke depan"),
            ("tahunan", "tahunan", "Tahunan", "skenario 6–12 bulan"),
        ):
            preds = {zid: self.predict_zone(zid, kind, date) for zid in self.zone_meta}
            horizons[key] = {
                "label": label,
                "desc": desc,
                "metrics": self._horizon_metrics(kind),
                "zones": preds,
                "summary": summarize(preds, self.zone_meta),
            }
        return horizons

    # -- target-date forecast -----------------------------------------------------
    @staticmethod
    def _target_spec(offset: int) -> tuple[str, int]:
        """Pick the trained model whose horizon best matches the requested date."""
        if offset <= 7:
            return ("daily", offset)
        if offset <= 30:
            return ("ridge", 30)
        if offset <= 60:
            return ("ridge", 60)
        if offset <= 90:
            return ("ridge", 90)
        if offset <= 180:
            return ("ridge", 180)
        return ("annual", 180)

    def _target_metrics(self, spec: tuple[str, int]) -> dict:
        kind, h = spec
        keys = ("r2", "rmse", "mae", "n", "accuracy")
        if kind == "daily":
            m = self.test_metrics["short"][str(h)]
            return {k: m[k] for k in keys if k in m}
        if kind == "ridge":
            m = self.test_metrics["medium"][str(h)]
            return {k: m[k] for k in keys if k in m}
        m = self.test_metrics["medium"]["180"]
        out = {k: m[k] for k in keys if k in m}
        out["r2"] = None
        out["note"] = "Skenario tahunan dari model 6 bulan"
        return out

    def predict_target_zone(self, zid: str, spec: tuple[str, int], base: pd.Timestamp) -> dict:
        zm = self.zone_meta[zid]
        rows = self._scenario_rows(str(base.date()))
        row = rows[zm["point"]]
        X = np.asarray([row[c] for c in self.features], dtype=np.float32).reshape(1, -1)
        Xp = pd.DataFrame({c: [row[c]] for c in self.features})
        kind, h = spec
        if kind == "daily":
            pred_sm = float(row["sm0_now"]) + float(self.short[h].predict(X)[0])
            cm, cs = self.clim_for(zm["point"], base + pd.Timedelta(days=h))
            z = (pred_sm - cm) / cs
            r2 = self.test_metrics["short"][str(h)]["r2"]
        elif kind == "ridge":
            z = float(self.ridge[h].predict(Xp)[0])
            cm, cs = self.period_clim(zm["point"], h, base)
            pred_sm = z * cs + cm
            r2 = self.test_metrics["medium"][str(h)]["r2"]
        else:
            z90 = float(self.ridge[180].predict(Xp)[0])
            z = 0.6 * z90
            cm, cs = self.period_clim(zm["point"], 180, base)
            pred_sm = z * cs + cm
            r2 = self.test_metrics["medium"]["180"]["r2"]

        sc = score_from_z(z, zm["static"], zm["elev"])
        base_conf = 60 + 35 * r2 if kind != "annual" else 55 + 25 * r2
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

    def target_payload(self, target: str) -> dict:
        base = pd.Timestamp(self.base["date"].max()).normalize()
        target_ts = pd.Timestamp(target).normalize()
        offset = int((target_ts - base).days)
        if offset < 1 or offset > 365:
            raise ValueError(
                f"target {target!r} di luar jangkauan: pilih {base + pd.Timedelta(days=1)} .. "
                f"{base + pd.Timedelta(days=365)}"
            )
        spec = self._target_spec(offset)
        kind, h = spec
        model_days = offset if kind == "daily" else 365 if kind == "annual" else h
        if kind == "daily":
            # H+n predicts that single day, not a cumulative period mean.
            start = end = base + pd.Timedelta(days=h)
            period_label = f"{start.day} {MONTHS[start.month - 1]} {start.year}"
        else:
            start = base + pd.Timedelta(days=1)
            end = base + pd.Timedelta(days=model_days)
            period_label = (
                f"{start.day} {MONTHS[start.month - 1]} {start.year} – "
                f"{end.day} {MONTHS[end.month - 1]} {end.year}"
            )
        zones = {zid: self.predict_target_zone(zid, spec, base) for zid in self.zone_meta}
        horizon_key = "mingguan" if offset <= 7 else "triwulanan" if offset <= 90 else "tahunan"
        model_label = (
            f"XGBoost H+{h}"
            if kind == "daily"
            else f"Ridge {h} hari (rata-rata)"
            if kind == "ridge"
            else "Skenario tahunan (0,6 x model 6 bulan)"
        )
        return {
            "mode": "target",
            "baseDate": str(base.date()),
            "targetDate": str(target_ts.date()),
            "requestedDays": offset,
            "horizonDays": model_days,
            "modelDays": h,
            "horizonKey": horizon_key,
            "model": model_label,
            "label": f"Target {target_ts.day} {MONTHS[target_ts.month - 1]} {target_ts.year}",
            "period": {
                "start": str(start.date()),
                "end": str(end.date()),
                "label": period_label,
            },
            "metrics": self._target_metrics(spec),
            "zones": zones,
            "summary": summarize(zones, self.zone_meta),
        }

    def serialize_target(self, target: str) -> dict:
        payload = self.target_payload(target)
        payload["generatedAt"] = datetime.now(timezone.utc).isoformat()
        payload["sourceWeights"] = {
            "xgboost": "models/xgboost/xgb_short_h1..7.json",
            "ridge": "models/ridge/ridge_h30..180.joblib",
        }
        return payload

    # -- convenience --------------------------------------------------------------
    def serialize(self, date: str) -> dict:
        horizons = self.forecast(date)
        d0 = pd.Timestamp(date)
        # 7-day series rebuilt from each daily residual model.
        series = []
        total_area = sum(zm["luas_ha"] for zm in self.zone_meta.values())
        rows = self._scenario_rows(date)
        for d in range(0, 8):
            dt = pd.Timestamp(date) + pd.Timedelta(days=d)
            counts = {k: 0.0 for k in CLASS_LABEL}
            for zid, zm in self.zone_meta.items():
                row = rows[zm["point"]]
                if d == 0:
                    z = float((row["sm0_now"] - row["clim_mean"]) / row["clim_std"])
                else:
                    X = np.asarray([row[c] for c in self.features], dtype=np.float32).reshape(1, -1)
                    pred_sm = float(row["sm0_now"]) + float(self.short[d].predict(X)[0])
                    cm, cs = self.clim_for(zm["point"], dt)
                    z = (pred_sm - cm) / cs
                sc = score_from_z(z, zm["static"], zm["elev"])
                counts[class_of(sc["skor"])] += zm["luas_ha"]
            series.append(
                {"hari": f"{dt.day} {MONTHS[dt.month - 1]}",
                 **{k: int(round(100 * counts[k] / total_area)) for k in CLASS_LABEL}}
            )
        horizons["mingguan"]["series"] = series

        payload = {
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "forecastDate": date,
            "label": f"{d0.day} {MONTHS[d0.month - 1]} {d0.year}",
            "sourceWeights": {"xgboost": "models/xgboost/xgb_short_h1..7.json",
                              "ridge": "models/ridge/ridge_h30..180.joblib"},
            "horizons": horizons,
        }
        return payload


def run(date: str, out: Path | None = None) -> dict:
    engine = ForecastEngine()
    payload = engine.serialize(date)
    print(f"forecast date      : {date}")
    print(f"climate available  : {engine.base['date'].min().date()} .. {engine.base['date'].max().date()}")
    print(f"zones              : {len(engine.zone_meta)}")
    for key in ("mingguan", "triwulanan", "tahunan"):
        s = payload["horizons"][key]["summary"]
        print(f"  {key:11s} -> skor {s['skor']} kelas {s['kelas']} {s['luas_ha']} ha")
    print("  7-day series:")
    for row in payload["horizons"]["mingguan"]["series"]:
        print("     {0:10s} S1={1:3d}% S2={2:3d}% S3={3:3d}% N={4:3d}%".format(
            row["hari"], row["S1"], row["S2"], row["S3"], row["N"]))
    if out is not None:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        print(f"wrote {out}")
    return payload


def _target_range(engine: "ForecastEngine") -> tuple[str, str]:
    base = pd.Timestamp(engine.base["date"].max()).normalize()
    return (str((base + pd.Timedelta(days=1)).date()),
            str((base + pd.Timedelta(days=365)).date()))


def run_target(target: str, out: Path | None = None) -> dict:
    engine = ForecastEngine()
    payload = engine.serialize_target(target)
    print(f"target date        : {target}")
    print(f"base date          : {payload['baseDate']} (observasi terakhir)")
    print(f"requested offset   : +{payload['requestedDays']} hari")
    print(f"model horizon      : {payload['model']}")
    print(f"projection period  : {payload['period']['label']}")
    m = payload["metrics"]
    print(f"model metrics      : R2={m.get('r2')} RMSE={m.get('rmse')} MAE={m.get('mae')}")
    s = payload["summary"]
    print(f"summary            : skor {s['skor']} kelas {s['kelas']} {s['luas_ha']} ha")
    dist = " ".join(f"{d['kelas']}={d['pct']}%" for d in s["distribusi"])
    print(f"  distribusi       : {dist}")
    if out is not None:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        print(f"wrote {out}")
    return payload


FUTURE_OFFSETS = (7, 30, 60, 90, 180, 365)


def run_future(out: Path) -> dict:
    """Bundle one target payload per preset offset (1 minggu .. 1 tahun)."""
    engine = ForecastEngine()
    base = pd.Timestamp(engine.base["date"].max()).normalize()
    targets: dict[str, dict] = {}
    for off in FUTURE_OFFSETS:
        tgt = str((base + pd.Timedelta(days=off)).date())
        payload = engine.serialize_target(tgt)
        targets[tgt] = payload
        s = payload["summary"]
        top2 = " ".join(f"{d['kelas']}={d['pct']}%" for d in s["distribusi"][:3])
        print(f"  +{off:3d} hari -> {tgt}  {payload['model']:38s} "
              f"skor {s['skor']:5.1f} {s['kelas']:18s} {top2}")
    bundle = {
        "mode": "future-presets",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "baseDate": str(base.date()),
        "targetRange": _target_range(engine),
        "offsets": list(FUTURE_OFFSETS),
        "targets": targets,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(bundle, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {out}")
    return bundle


def serve(port: int, host: str = "127.0.0.1") -> None:
    """Tiny stdlib HTTP API. GET /forecast?date=Y | ?target=Y | GET /health.

    Production: bind 0.0.0.0 and restrict CORS with ALLOWED_ORIGINS
    (comma-separated, e.g. https://sigap.azurestaticapps.net).
    """
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from urllib.parse import parse_qs, urlparse

    allowed = [o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
    allowed = allowed or ["*"]

    def cors_origin(origin: str | None) -> str:
        if "*" in allowed:
            return "*"
        if origin and origin.rstrip("/") in allowed:
            return origin
        return allowed[0]

    engine = ForecastEngine()
    t_lo, t_hi = _target_range(engine)
    print("forecast API ready on http://%s:%d  (observasi %s .. %s | target %s .. %s)"
          % (host, port, engine.base["date"].min().date(), engine.base["date"].max().date(), t_lo, t_hi))

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _cors(self) -> str:
            return cors_origin(self.headers.get("Origin"))

        def _send_json(self, obj, code=200):
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", self._cors())
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", self._cors())
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_GET(self):
            parsed = urlparse(self.path)
            try:
                if parsed.path == "/health":
                    return self._send_json({"status": "ok",
                                            "dateRange": [str(engine.base["date"].min().date()),
                                                          str(engine.base["date"].max().date())],
                                            "targetRange": [t_lo, t_hi],
                                            "futureOffsets": list(FUTURE_OFFSETS)})
                if parsed.path == "/forecast":
                    qs = parse_qs(parsed.query)
                    target = (qs.get("target") or [None])[0]
                    date = (qs.get("date") or [None])[0]
                    if target:
                        payload = engine.serialize_target(target)
                    else:
                        if not date:
                            date = str(engine.base["date"].max().date())
                        payload = engine.serialize(date)
                    return self._send_json(payload)
                return self._send_json({"error": "not found"}, 404)
            except Exception as exc:  # noqa: BLE001
                return self._send_json({"error": str(exc)}, 400)

    ThreadingHTTPServer((host, port), Handler).serve_forever()


def main() -> int:
    ap = argparse.ArgumentParser(description="SIGAP forecast from dumped ML weights")
    ap.add_argument("--date", default=DEFAULT_DATE, help=f"forecast date (default {DEFAULT_DATE})")
    ap.add_argument("--target", help="future target date YYYY-MM-DD (2026-12-01 .. 2027-11-30)")
    ap.add_argument("--out", type=Path, default=None, help="write JSON payload")
    ap.add_argument("--future-out", type=Path, default=None,
                    help="write preset future targets (+7/+30/+60/+90/+180/+365 days)")
    ap.add_argument("--no-out", action="store_true", help="do not write JSON file")
    ap.add_argument("--serve", type=int, metavar="PORT", help="start stdlib HTTP API on PORT")
    ap.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"),
                    help="bind host for --serve (default 127.0.0.1; containers use 0.0.0.0)")
    args = ap.parse_args()

    if args.future_out:
        run_future(args.future_out)
        return 0
    if args.serve:
        serve(args.serve, args.host)
        return 0
    if args.target:
        run_target(args.target, None if args.no_out else args.out)
        return 0
    out = None if args.no_out else (args.out or PUBLIC / "ml-forecast.json")
    run(args.date, out)
    return 0


if __name__ == "__main__":
    sys.exit(main())