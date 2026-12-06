"""Feature engineering for the SIGAP drought model.

The model predicts surface soil moisture (0-7 cm) h days ahead from
lagged rainfall, soil moisture, temperature, humidity, ET0, radiation,
seasonality and ENSO (ONI). Features only use information available on or
before the prediction day. Targets are shifted forward, so there is no
target leakage across the time split.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts" / ".cache"

# Horizons (days) used by the app: 7-day chart, 3-month outlook, annual scenario.
HORIZONS = [1, 2, 3, 4, 5, 6, 7, 30, 60, 90, 180, 365]

CLASS_ORDER = ["Normal", "Watch", "Alert", "Danger"]
# Standardised soil-moisture anomaly thresholds (10th / 20th / 30th percentile).
Z_WATCH = -0.524
Z_ALERT = -0.842
Z_DANGER = -1.282


def load_climate() -> tuple[pd.DataFrame, list[dict]]:
    raw = json.loads((CACHE / "ml_climate.json").read_text())
    frames = []
    meta = []
    for point in raw["points"]:
        daily = pd.DataFrame(point["daily"])
        daily["point"] = point["name"]
        daily["elev"] = float(point["elevation"] or 0)
        daily["lat"] = float(point["latitude"])
        daily["lon"] = float(point["longitude"])
        frames.append(daily)
        meta.append(
            {
                "name": point["name"],
                "lat": point["latitude"],
                "lng": point["longitude"],
                "elevation": point["elevation"],
            }
        )
    df = pd.concat(frames, ignore_index=True)
    df["date"] = pd.to_datetime(df["time"])
    df = df.rename(
        columns={
            "precipitation_sum": "precip",
            "temperature_2m_mean": "tmean",
            "temperature_2m_max": "tmax",
            "temperature_2m_min": "tmin",
            "relative_humidity_2m_mean": "rh",
            "soil_moisture_0_to_7cm_mean": "sm0",
            "soil_moisture_7_to_28cm_mean": "sm7",
            "soil_moisture_28_to_100cm_mean": "sm28",
            "et0_fao_evapotranspiration": "et0",
            "shortwave_radiation_sum": "rad",
            "wind_speed_10m_mean": "wind",
        }
    )
    df = df.sort_values(["point", "date"]).reset_index(drop=True)
    return df, meta


def add_oni(df: pd.DataFrame) -> pd.DataFrame:
    oni = json.loads((CACHE / "oni.json").read_text())
    df = df.copy()
    df["ym"] = df["date"].dt.strftime("%Y-%m")
    df["oni"] = pd.to_numeric(df["ym"].map(oni), errors="coerce")
    # NOAA encodes months that are not published yet as -99.9 (see 2026-11 and
    # 2026-12 in the cache). Leaving that sentinel in the features makes any
    # forecast from late 2026 look extremely wet. Treat it as missing and carry
    # the last published anomaly forward, which is the standard persistence
    # assumption for an unknown ENSO state.
    df.loc[df["oni"] <= -90, "oni"] = np.nan
    # A monthly index is interpolated over days for lag features.
    df["oni"] = df.groupby("point")["oni"].transform(lambda s: s.interpolate(limit_direction="both"))
    g = df.groupby("point", sort=False)
    for lag in (30, 90, 180, 365):
        df[f"oni_lag{lag}"] = g["oni"].shift(lag)
    return df.drop(columns=["ym"])


def add_rain_anomaly(df: pd.DataFrame) -> pd.DataFrame:
    """Standardised 3/6/12-month rainfall anomalies (lagged one month)."""
    df = df.copy()
    df["ym"] = df["date"].dt.to_period("M")
    monthly = (
        df.groupby(["point", "ym"], as_index=False)["precip"]
        .sum()
        .sort_values(["point", "ym"])
    )
    monthly["month"] = monthly["ym"].dt.month
    for w in (3, 6, 12):
        monthly[f"rain{w}"] = monthly.groupby("point")["precip"].transform(
            lambda s: s.rolling(w, min_periods=w).sum()
        )
        train = monthly[monthly["ym"] <= "2023-12"]
        stats = (
            train.groupby(["point", "month"])[f"rain{w}"]
            .agg(["mean", "std"])
            .reset_index()
            .rename(columns={"mean": f"mean{w}", "std": f"std{w}"})
        )
        monthly = monthly.merge(stats, on=["point", "month"], how="left")
        monthly[f"anom{w}"] = (monthly[f"rain{w}"] - monthly[f"mean{w}"]) / monthly[f"std{w}"].clip(lower=1)
        monthly[f"anom{w}_lag1"] = monthly.groupby("point")[f"anom{w}"].shift(1)

    keep = monthly[["point", "ym"] + [f"anom{w}_lag1" for w in (3, 6, 12)]]
    df = df.merge(keep, on=["point", "ym"], how="left").drop(columns=["ym"])
    return df


def add_climatology(df: pd.DataFrame) -> pd.DataFrame:
    """Z-score of surface soil moisture against the 2015-2023 seasonal cycle."""
    df = df.copy()
    df["doy"] = df["date"].dt.day_of_year
    train = df[df["date"] <= "2023-12-31"]
    clim = (
        train.groupby(["point", "doy"])["sm0"]
        .agg(["mean", "std"])
        .reset_index()
        .sort_values(["point", "doy"])
    )
    # Smooth the seasonal cycle; 11 years per day-of-year is noisy on its own.
    for col in ("mean", "std"):
        clim[col] = clim.groupby("point")[col].transform(
            lambda s: s.rolling(31, center=True, min_periods=7).mean()
        )
    clim["std"] = clim["std"].clip(lower=0.004)
    df = df.merge(clim.rename(columns={"mean": "clim_mean", "std": "clim_std"}), on=["point", "doy"], how="left")
    df["z"] = (df["sm0"] - df["clim_mean"]) / df["clim_std"]
    return df


def build_features(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    df = df.copy()
    g = df.groupby("point", sort=False)

    def lag(col: str, n: int) -> pd.Series:
        return g[col].shift(n)

    def roll(col: str, w: int, how: str = "mean") -> pd.Series:
        return g[col].transform(
            lambda s: getattr(s.rolling(w, min_periods=max(3, w // 2)), how)()
        )

    for n in (1, 2, 3, 7, 14, 30, 60, 90, 180, 365):
        df[f"precip_lag{n}"] = lag("precip", n)
    for w in (7, 14, 30, 90, 180, 365):
        df[f"precip_sum{w}"] = roll("precip", w, "sum")
    df["precip_anom30"] = df["precip_sum30"] - df.groupby("point")["precip_sum30"].transform(
        lambda s: s.rolling(365, min_periods=180).mean()
    )
    df["dry_days_30"] = g["precip"].transform(
        lambda s: (s < 1).shift(1).rolling(30, min_periods=20).sum()
    )

    for n in (1, 2, 3, 7, 14, 30, 90, 180, 365):
        df[f"sm0_lag{n}"] = lag("sm0", n)
    for w in (7, 30, 90):
        df[f"sm0_mean{w}"] = roll("sm0", w)
    df["sm0_now"] = df["sm0"]
    df["sm7_now"] = df["sm7"]
    df["sm28_now"] = df["sm28"]
    df["z_now"] = df["z"]
    for n in (1, 7, 30, 90):
        df[f"z_lag{n}"] = lag("z", n)
    for w in (7, 30, 90):
        df[f"z_mean{w}"] = roll("z", w)
    for n in (1, 7, 30):
        df[f"sm7_lag{n}"] = lag("sm7", n)
    df["sm7_mean30"] = roll("sm7", 30)
    df["sm28_mean30"] = roll("sm28", 30)

    for n in (1, 2, 7, 30):
        df[f"tmean_lag{n}"] = lag("tmean", n)
    for w in (7, 30):
        df[f"tmean_mean{w}"] = roll("tmean", w)
    df["tmax_mean7"] = roll("tmax", 7)
    df["tmin_mean7"] = roll("tmin", 7)
    df["rh_lag1"] = lag("rh", 1)
    df["rh_mean7"] = roll("rh", 7)
    for w in (7, 30):
        df[f"et0_sum{w}"] = roll("et0", w, "sum")
    df["rad_mean7"] = roll("rad", 7)
    df["wind_mean7"] = roll("wind", 7)
    df["water_balance30"] = df["precip_sum30"] - df["et0_sum30"]

    doy = df["date"].dt.day_of_year
    df["doy_sin"] = np.sin(2 * np.pi * doy / 365.25)
    df["doy_cos"] = np.cos(2 * np.pi * doy / 365.25)
    df["doy2_sin"] = np.sin(4 * np.pi * doy / 365.25)
    df["doy2_cos"] = np.cos(4 * np.pi * doy / 365.25)

    points = sorted(df["point"].unique())
    df["point_code"] = df["point"].map({p: i for i, p in enumerate(points)})

    features = [
        "h",
        "precip_lag1", "precip_lag2", "precip_lag3", "precip_lag7", "precip_lag14",
        "precip_lag30", "precip_lag60", "precip_lag90", "precip_lag180", "precip_lag365",
        "precip_sum7", "precip_sum14", "precip_sum30", "precip_sum90", "precip_sum180",
        "precip_sum365", "precip_anom30", "dry_days_30",
        "anom3_lag1", "anom6_lag1", "anom12_lag1",
        "sm0_now", "sm7_now", "sm28_now",
        "sm0_lag1", "sm0_lag2", "sm0_lag3", "sm0_lag7", "sm0_lag14", "sm0_lag30",
        "sm0_lag90", "sm0_lag180", "sm0_lag365",
        "sm0_mean7", "sm0_mean30", "sm0_mean90",
        "z_now", "z_lag1", "z_lag7", "z_lag30", "z_lag90", "z_mean7", "z_mean30", "z_mean90",
        "sm7_lag1", "sm7_lag7", "sm7_lag30", "sm7_mean30", "sm28_mean30",
        "tmean_lag1", "tmean_lag2", "tmean_lag7", "tmean_lag30", "tmean_mean7",
        "tmean_mean30", "tmax_mean7", "tmin_mean7",
        "rh_lag1", "rh_mean7", "et0_sum7", "et0_sum30", "rad_mean7", "wind_mean7",
        "water_balance30",
        "doy_sin", "doy_cos", "doy2_sin", "doy2_cos",
        "oni", "oni_lag30", "oni_lag90", "oni_lag180", "oni_lag365",
        "elev", "lat", "lon", "point_code",
    ]
    df = df.dropna(subset=[c for c in features if c != "h"]).reset_index(drop=True)
    df["h"] = 0
    return df, features


# A planning horizon is a period, not a single day. For the weekly chart we
# predict each day; for quarterly/annual outlooks we predict the mean condition
# over the whole forward period. This reduces day-to-day noise and matches how
# the app presents "7 hari / 3 bulan / 1 tahun ke depan".
def make_samples(df: pd.DataFrame, features: list[str], horizons=HORIZONS) -> pd.DataFrame:
    frames = []
    for h in horizons:
        s = df.copy()
        s["h"] = h
        g = s.groupby("point", sort=False)
        if h <= 7:
            roll_sm = g["sm0"].transform(lambda x: x.rolling(1).mean())
            roll_mean = s["clim_mean"]
            roll_std = s["clim_std"]
        else:
            roll_sm = g["sm0"].transform(lambda x: x.rolling(h, min_periods=h).mean())
            roll_mean = g["clim_mean"].transform(lambda x: x.rolling(h, min_periods=h).mean())
            roll_std = g["clim_std"].transform(lambda x: x.rolling(h, min_periods=h).mean())
        # rolling(h).shift(-h) at row t = mean of days t+1 .. t+h.
        s["target"] = roll_sm.groupby(s["point"], sort=False).shift(-h)
        s["target_date"] = g["date"].shift(-h)
        s["target_clim_mean"] = roll_mean.groupby(s["point"], sort=False).shift(-h)
        s["target_clim_std"] = roll_std.groupby(s["point"], sort=False).shift(-h)
        s["target_z"] = (s["target"] - s["target_clim_mean"]) / s["target_clim_std"]
        s = s.dropna(
            subset=features
            + ["target", "target_z", "target_date", "target_clim_mean", "target_clim_std"]
        )
        frames.append(s)
    out = pd.concat(frames, ignore_index=True)
    out["target_class"] = pd.cut(
        out["target_z"],
        bins=[-np.inf, Z_DANGER, Z_ALERT, Z_WATCH, np.inf],
        labels=["Danger", "Alert", "Watch", "Normal"],
    ).astype(str)
    return out


def class_from_z(z: np.ndarray) -> np.ndarray:
    z = np.asarray(z)
    out = np.full(z.shape, "Normal", dtype=object)
    out[z < Z_WATCH] = "Watch"
    out[z < Z_ALERT] = "Alert"
    out[z < Z_DANGER] = "Danger"
    return out


def time_split(samples: pd.DataFrame):
    train = samples[samples["date"] <= "2023-12-31"]
    val = samples[(samples["date"] >= "2024-01-01") & (samples["date"] <= "2024-12-31")]
    test = samples[samples["date"] >= "2025-01-01"]
    return train, val, test


if __name__ == "__main__":
    base, meta = load_climate()
    base = add_oni(base)
    base = add_rain_anomaly(base)
    base = add_climatology(base)
    feat, cols = build_features(base)
    samples = make_samples(feat, cols)
    print("points", len(meta), "feature rows", len(feat), "samples", len(samples))
    print("features", len(cols))
    print("date range", feat["date"].min().date(), feat["date"].max().date())
    print("class mix")
    print(samples["target_class"].value_counts(normalize=True).round(3).to_string())
    print("sm0 range", feat["sm0"].min(), feat["sm0"].max())
