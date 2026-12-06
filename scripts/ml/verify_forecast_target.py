"""Verify target-date forecasts: bundled presets match the engine and the
horizon mapping / period semantics are correct.

Run: py -3 scripts/ml/verify_forecast_target.py
"""

import json
import sys
from pathlib import Path

import forecast

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = ROOT / "public/data/ml-forecast-future.json"

engine = forecast.ForecastEngine()
bundle = json.loads(BUNDLE.read_text(encoding="utf-8"))
base = bundle["baseDate"]
assert base == "2026-11-30", base
assert bundle["targetRange"] == ["2026-12-01", "2027-11-30"], bundle["targetRange"]

max_delta = 0.0
failures = []


def close(a, b):
    global max_delta
    d = abs(float(a) - float(b))
    max_delta = max(max_delta, d)
    return d <= 1e-9


for target, shipped in bundle["targets"].items():
    live = engine.serialize_target(target)
    for field in ("targetDate", "requestedDays", "horizonDays", "modelDays", "horizonKey", "model"):
        if live[field] != shipped[field]:
            failures.append(f"{target}: {field} {live[field]!r} != {shipped[field]!r}")
    for field in ("start", "end", "label"):
        if live["period"][field] != shipped["period"][field]:
            failures.append(f"{target}: period.{field} mismatch")
    if live["metrics"].get("r2") != shipped["metrics"].get("r2"):
        failures.append(f"{target}: metrics.r2 mismatch")
    for zid, pred in shipped["zones"].items():
        ref = live["zones"][zid]
        for field in ("skor", "sm", "z", "keyakinan"):
            if not close(pred[field], ref[field]):
                failures.append(f"{target}/{zid}/{field}: {pred[field]} != {ref[field]}")

# Mapping and period semantics.
cases = {
    "2026-12-07": ("XGBoost H+7", "2026-12-07", "2026-12-07"),
    "2026-12-30": ("Ridge 30 hari (rata-rata)", "2026-12-01", "2026-12-30"),
    "2027-02-28": ("Ridge 90 hari (rata-rata)", "2026-12-01", "2027-02-28"),
    "2027-05-29": ("Ridge 180 hari (rata-rata)", "2026-12-01", "2027-05-29"),
    "2027-11-30": ("Skenario tahunan (0,6 x model 6 bulan)", "2026-12-01", "2027-11-30"),
}
for target, (model, start, end) in cases.items():
    p = engine.target_payload(target)
    if p["model"] != model:
        failures.append(f"{target}: model {p['model']!r} != {model!r}")
    if (p["period"]["start"], p["period"]["end"]) != (start, end):
        failures.append(f"{target}: period {p['period']} != {start}..{end}")
if engine.target_payload("2027-11-30")["metrics"]["r2"] is not None:
    failures.append("annual scenario must not report an independent R2")

for bad in ("2026-11-30", "2027-12-01"):
    try:
        engine.target_payload(bad)
    except ValueError:
        pass
    else:
        failures.append(f"{bad}: expected ValueError")

print(f"targets compared: {len(bundle['targets'])} x {len(bundle['targets'][list(bundle['targets'])[0]]['zones'])} zones")
print(f"max numeric mismatch: {max_delta:.6f}")
if failures:
    print("failures:")
    for row in failures[:15]:
        print("  ", row)
else:
    print("bundled target forecasts match the engine; horizon mapping and period semantics are correct")
print("RESULT:", "PASS" if not failures else "FAIL")
sys.exit(0 if not failures else 1)
