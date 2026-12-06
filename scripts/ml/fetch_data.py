"""Fetch real climate reanalysis data for Kabupaten Tabanan.

Sources
-------
- Open-Meteo Archive (ERA5 / ERA5-Land): daily rainfall, temperature, humidity,
  soil moisture, ET0, radiation, wind for 15 representative points.
- NOAA PSL: Oceanic Nino Index (ONI), used as an ENSO feature.

The raw responses are cached in scripts/.cache so training is reproducible
without re-downloading. Run: py -3 scripts/ml/fetch_data.py
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts" / ".cache"
CACHE.mkdir(parents=True, exist_ok=True)

START = "2015-01-01"
END = "2026-11-30"

# 10 kecamatan centroids (same points used by scripts/build-geo.mjs) plus the
# five IoT sampling locations from the proposal.
POINTS = [
    ("Selemadeg Barat", -8.468, 114.944),
    ("Pupuan", -8.352, 114.985),
    ("Selemadeg", -8.492, 115.018),
    ("Selemadeg Timur", -8.498, 115.063),
    ("Penebel", -8.415, 115.071),
    ("Baturiti", -8.327, 115.135),
    ("Kerambitan", -8.523, 115.083),
    ("Tabanan", -8.537, 115.125),
    ("Marga", -8.437, 115.168),
    ("Kediri", -8.573, 115.158),
    ("IOT-01", -8.5365, 115.1245),
    ("IOT-02", -8.573, 115.156),
    ("IOT-03", -8.493, 115.033),
    ("IOT-04", -8.418, 115.072),
    ("IOT-05", -8.332, 115.131),
]

DAILY = [
    "precipitation_sum",
    "temperature_2m_mean",
    "temperature_2m_max",
    "temperature_2m_min",
    "relative_humidity_2m_mean",
    "soil_moisture_0_to_7cm_mean",
    "soil_moisture_7_to_28cm_mean",
    "soil_moisture_28_to_100cm_mean",
    "et0_fao_evapotranspiration",
    "shortwave_radiation_sum",
    "wind_speed_10m_mean",
]


def fetch_json(url: str, tries: int = 6) -> dict:
    last = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "SIGAP-prototype/0.3"})
            with urllib.request.urlopen(req, timeout=180) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code == 429:
                wait = 30 * (attempt + 1)
                print(f"  rate limited, waiting {wait}s…")
                time.sleep(wait)
                continue
            time.sleep(2 + attempt * 3)
        except Exception as exc:  # noqa: BLE001 - retry network failures
            last = exc
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"fetch failed: {url}") from last


def fetch_climate() -> None:
    out = CACHE / "ml_climate.json"
    if out.exists():
        print(f"cached {out.relative_to(ROOT)}")
        return

    records = []
    # Small batches with a pause: the free archive endpoint limits burst traffic.
    batch_size = 3
    for i in range(0, len(POINTS), batch_size):
        batch = POINTS[i : i + batch_size]
        batch_cache = CACHE / f"ml_climate_batch_{i // batch_size}.json"
        if batch_cache.exists():
            print(f"cached batch {i + 1}-{i + len(batch)}")
            records.extend(json.loads(batch_cache.read_text()))
            continue

        params = {
            "latitude": ",".join(str(p[1]) for p in batch),
            "longitude": ",".join(str(p[2]) for p in batch),
            "start_date": START,
            "end_date": END,
            "daily": ",".join(DAILY),
            "timezone": "Asia/Makassar",
        }
        url = "https://archive-api.open-meteo.com/v1/archive?" + urllib.parse.urlencode(params)
        print(f"downloading {len(batch)} points ({i + 1}-{i + len(batch)})…")
        payload = fetch_json(url)
        items = payload if isinstance(payload, list) else [payload]
        batch_records = []
        for point, item in zip(batch, items, strict=True):
            name, lat, lng = point
            batch_records.append(
                {
                    "name": name,
                    "requested_lat": lat,
                    "requested_lng": lng,
                    "latitude": item["latitude"],
                    "longitude": item["longitude"],
                    "elevation": item.get("elevation"),
                    "daily": item["daily"],
                }
            )
        batch_cache.write_text(json.dumps(batch_records))
        records.extend(batch_records)
        time.sleep(20)

    out.write_text(json.dumps({"start": START, "end": END, "variables": DAILY, "points": records}))
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size / 1024:.0f} KB)")


def fetch_oni() -> None:
    out = CACHE / "oni.json"
    if out.exists():
        print(f"cached {out.relative_to(ROOT)}")
        return

    url = "https://psl.noaa.gov/data/correlation/oni.data"
    print("downloading NOAA ONI…")
    req = urllib.request.Request(url, headers={"User-Agent": "SIGAP-prototype/0.3"})
    with urllib.request.urlopen(req, timeout=60) as res:
        text = res.read().decode("utf-8", errors="replace")

    values: dict[str, float] = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) != 13 or not parts[0].isdigit():
            continue
        year = int(parts[0])
        if year < 2014 or year > 2027:
            continue
        for month, raw in enumerate(parts[1:], start=1):
            value = float(raw)
            if value <= -900:
                continue
            values[f"{year:04d}-{month:02d}"] = value

    if not values:
        raise RuntimeError("ONI file parsed to zero values")
    out.write_text(json.dumps(values, indent=0))
    print(f"wrote {out.relative_to(ROOT)} ({len(values)} months)")


def main() -> int:
    fetch_climate()
    fetch_oni()
    return 0


if __name__ == "__main__":
    sys.exit(main())
