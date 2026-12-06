"""Compare a forecast generated from the dumped weights for 2026-10-12
against the shipped ml-predictions.json — must be identical (delta = 0).

Run: py -3 scripts/ml/verify_forecast_scenario.py
"""

import json
import sys
from pathlib import Path

import forecast

ROOT = Path(__file__).resolve().parents[2]
fc = forecast.run("2026-10-12", out=None)
shipped = json.loads((ROOT / "public/data/ml-predictions.json").read_text())

fields = ["skor", "sm", "z", "keyakinan"]
max_delta = 0.0
bad = []
for key in ("mingguan", "triwulanan", "tahunan"):
    for zid in shipped["horizons"][key]["zones"]:
        a = fc["horizons"][key]["zones"][zid]
        b = shipped["horizons"][key]["zones"][zid]
        for f in fields:
            d = abs(a[f] - b[f])
            max_delta = max(max_delta, d)
            if d > 1e-9:
                bad.append((key, zid, f, a[f], b[f]))
print(f"zones compared: {len(shipped['horizons']['mingguan']['zones'])} x 3 horizons")
print(f"max numeric mismatch: {max_delta:.6f}")
if bad:
    print("mismatches (max 10):")
    for row in bad[:10]:
        print("  ", row)
else:
    print("forecast.py reproduces the shipped predictions exactly for 2026-10-12")
print("RESULT:", "PASS" if max_delta <= 1e-6 else "FAIL")
sys.exit(0 if max_delta <= 1e-6 else 1)