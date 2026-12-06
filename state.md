# State — Prototype SIGAP

**Proyek:** SIGAP (Sistem Informasi Geospasial untuk Analisis Kondisi Lahan dan Kesesuaian Tanam)
**Referensi:** Proposal PKM-KC + `Picture.png` (desain dasbor)
**Stack:** React 18 + Vite + Tailwind CSS v4 + Leaflet + Recharts; Python 3.13 (scikit-learn, XGBoost) untuk pipeline ML
**Status:** ✅ Prototype v0.3 — model machine learning nyata terlatih, terekam, dan terintegrasi ke UI
**Terakhir diperbarui:** 6 Desember 2026

---

## 1. Keputusan yang sudah dikonfirmasi

- [x] Stack: React + Vite + Tailwind + Leaflet
- [x] Peta: GeoJSON batas Tabanan dari sumber publik
- [x] Cakupan: semua halaman sidebar
- [x] Bahasa UI: Indonesia
- [x] Tanggal skenario: 12 Oktober 2026, 10:24 WITA (mengikuti desain)
- [x] Model ML nyata (bukan angka hardcoded): XGBoost + Ridge, dilatih dari data iklim publik
- [x] Target prediksi: kelembapan tanah permukaan 0–7 cm sebagai proksi kekeringan pertanian

## 2. Progress

- [x] Setup project (Vite, Tailwind, dependencies)
- [x] Ambil & olah GeoJSON Tabanan (batas asli + 10 kecamatan + 103 zona)
- [x] Layout aplikasi (sidebar, topbar, routing)
- [x] Halaman Beranda (dashboard sesuai desain)
- [x] Halaman Peta Prediksi
- [x] Halaman Kalender Tanam
- [x] Halaman Monitoring IoT
- [x] Halaman Riwayat
- [x] Halaman Pengaturan
- [x] Simulasi realtime + notifikasi + toast
- [x] QA build, screenshot desktop/mobile, uji interaksi
- [x] Polish UI/UX v0.2: tipografi, kalender, layout kosong, interaksi, aksesibilitas
- [x] Pipeline data iklim nyata: 15 titik × 2015–2026 (ERA5-Land/Open-Meteo) + ONI NOAA
- [x] Rekayasa 78 fitur lag/rolling/anomali/ENSO/musim
- [x] Latih + evaluasi XGBoost (1–7 hari), Ridge (1/2/3/6 bulan), RF/MLP/persistensi/klimatologi
- [x] Inferensi 103 zona untuk skenario 12 Okt 2026 → `src/data/ml.js`
- [x] Integrasi hasil model ke Beranda, Peta Prediksi, Kalender Tanam, Riwayat
- [x] Tab **Model Machine Learning** di Pengaturan (metrik, perbandingan, fitur, batasan)
- [x] **Dump weight terpakai ulang** di `models/` (XGBoost booster + Ridge joblib/JSON + `features.json` + `MANIFEST.json`)
- [x] Verifikasi weight: `reuse_weights.py` (reproduksi prediksi 103 zona = 0 selisih), `verify_ridge_json.py` (JSON = joblib, = 0 selisih)
- [x] **Prediksi tanggal target**: `forecast.py` (engine + CLI `--target`/`--future-out` + REST API `?target=`), panel **Prediksi target** di Peta Prediksi, `verify_forecast_scenario.py` (=0 selisih) & `test-forecast.mjs` (target future)
- [x] **Persiapan deploy Azure**: `VITE_API_BASE_URL`, API bind `0.0.0.0` + `ALLOWED_ORIGINS`, `Dockerfile`, `requirements.txt`, `staticwebapp.config.json`, `DEPLOY_AZURE.md`

## 3. Model machine learning

### Sumber data (nyata)
- **Open-Meteo Archive (ERA5 / ERA5-Land)** — curah hujan, suhu min/mean/max, kelembapan relatif, kelembapan tanah 0–7 / 7–28 / 28–100 cm, ET0, radiasi, angin; 15 titik (10 kecamatan + 5 lokasi IoT), harian 2015-01-01 – 2026-11-30.
- **NOAA PSL Oceanic Niño Index (ONI)** — fitur ENSO bulanan, diinterpolasi harian + lag 30/90/180/365 hari.
- **geoBoundaries** — batas Kabupaten Tabanan dan geometri 103 zona.

### Target
Kelembapan tanah 0–7 cm (`soil_moisture_0_to_7cm_mean`) sebagai proksi kekeringan pertanian karena VHI/NDVI satelit belum tersedia. Untuk horizon bulanan, target adalah **rata-rata kelembapan tanah sepanjang periode** (bukan satu hari), agar sesuai makna "3 bulan ke depan".

### Arsitektur
| Horizon | Model | Target | Catatan |
|---|---|---|---|
| H+1 … H+7 | **XGBoost residual** per hari | selisih kelembapan tanah vs hari ini | prediksi = kondisi sekarang + koreksi model |
| 1, 2, 3, 6 bulan | **Ridge** (StandardScaler) | anomali-z kelembapan tanah | linear, tahan terhadap data iklim yang saling berkorelasi |
| Tahunan | **Skenario** dari model 6 bulan | `z_tahunan = 0,6 × z_180` | bukan prediksi tahunan dengan skill teruji |

Pembanding: Random Forest, XGBoost, MLP, persistensi (kondisi hari ini), dan klimatologi.

### Pembagian data (time-based, tanpa kebocoran)
- Latih: 2015–2023 (525.960 sampel)
- Validasi/early stopping: 2024 (65.880)
- Uji: 2025–2026 (114.525)

### Hasil uji 2025–2026 (nyata, dari `scripts/ml/train.py`)
| Horizon | R² | RMSE | MAE |
|---|---|---|---|
| H+1 | 0,927 | 0,0190 | 0,0141 |
| H+2 | 0,815 | 0,0302 | 0,0229 |
| H+3 | 0,731 | 0,0364 | 0,0277 |
| H+4 | 0,662 | 0,0408 | 0,0311 |
| H+5 | 0,621 | 0,0432 | 0,0329 |
| H+6 | 0,591 | 0,0449 | 0,0342 |
| H+7 | 0,558 | 0,0467 | 0,0354 |
| **Rata-rata 7 hari** | **0,701** | — | — |

| Horizon bulanan | R² | RMSE | MAE | Akurasi kelas |
|---|---|---|---|---|
| 1 bulan | 0,687 | 0,0340 | 0,0258 | 0,555 |
| 2 bulan | 0,704 | 0,0316 | 0,0241 | 0,553 |
| **3 bulan** | **0,684** | **0,0311** | **0,0238** | **0,596** |
| 6 bulan | 0,398 | 0,0339 | 0,0264 | 0,688 |

### Perbandingan algoritma pada horizon 3 bulan (data uji)
| Algoritma | R² | RMSE |
|---|---|---|
| Ridge ★ | 0,684 | 0,0311 |
| Random Forest | 0,530 | 0,0380 |
| XGBoost | 0,484 | 0,0398 |
| Jaringan saraf (MLP) | 0,302 | 0,0463 |
| Persistensi | 0,264 | 0,0475 |
| Klimatologi | 0,208 | 0,0493 |

Pada horizon 7 hari, XGBoost residual (R² 0,558) mengungguli Random Forest residual (0,550), persistensi (0,474), dan klimatologi. Model terbaik per horizon yang dipakai di aplikasi, bukan satu algoritma untuk semua horizon.

### Inferensi ke aplikasi
- Untuk setiap zona, model memprediksi kelembapan tanah pada titik iklim terdekat.
- Skor kesesuaian = `0,62 × skor dinamis (dari persentil anomali-z) + 0,38 × skor statis zona`, lalu diklasifikasikan `S1 ≥ 78`, `S2 ≥ 73`, `S3 ≥ 67`, selain itu `N`.
- Keyakinan = `60 + 35·R²`, dikurangi koreksi jarak titik iklim, dibatasi 45–97%.
- Keluaran: `public/data/ml-predictions.json`, `public/data/ml-metrics.json`, `src/data/ml.js` (dibundel ke frontend).

### Dump weight (bisa dipakai ulang kapan pun)
Agar **weight asli** (bukan hanya hasil prediksi) tidak hilang saat cache dibersihkan, weight di-dump ke folder terversi `models/`:

- `models/xgboost/xgb_short_h1..7.json` — booster XGBoost (pohon + bobot leaf).
- `models/ridge/ridge_h30..180.joblib` + `ridge_h30..180.json` — Ridge pipeline dan payload koefisien/scaler portabel (JSON bebas library).
- `models/features.json` — urutan 78 fitur (wajib untuk eksekusi ulang).
- `models/MANIFEST.json` — metadata, instruksi load, SHA-256.

Verifikasi:
- `py -3 scripts/ml/reuse_weights.py` → meregenerasi prediksi 103 zona dari weight saja dan membuktikan **identik** dengan `ml-predictions.json` (selisih = 0).
- `py -3 scripts/ml/verify_ridge_json.py` → membuktikan weight JSON = joblib (selisih = 0).

### Prediksi tanggal target (future)
- `scripts/ml/forecast.py` — engine yang memuat weight dari `models/` dan memprediksi **tanggal target masa depan** (1 Des 2026 – 30 Nov 2027), bukan hanya tanggal observasi:
  - CLI satu target: `py -3 scripts/ml/forecast.py --target 2027-02-28 --out public/data/ml-forecast-target.json`
  - CLI preset: `py -3 scripts/ml/forecast.py --future-out public/data/ml-forecast-future.json` (+7/+30/+60/+90/+180/+365 hari)
  - API stdlib (tanpa FastAPI): `--serve 8899` → `GET /health` (memuat `targetRange` + `futureOffsets`), `GET /forecast?target=YYYY-MM-DD`; `GET /forecast?date=YYYY-MM-DD` tetap tersedia untuk kompatibilitas (CORS aktif).
- **Halaman Peta Prediksi** punya panel **Prediksi target**: input tanggal target (min 1 Des 2026, max 30 Nov 2027) + preset 1 minggu/1 bulan/3 bulan/6 bulan/1 tahun. Saat halaman dibuka, target default **+90 hari (28 Feb 2027)** dimuat otomatis sehingga peta tidak pernah tampil sebagai tanggal dasar. Jika API lokal aktif hasilnya dihitung langsung dari `models/`; bila tidak, dipakai target preset terdekat dari `public/data/ml-forecast-future.json` dan UI menandainya "Preset terdekat".
- **Pemetaan target → model terlatih:** offset ≤7 hari → XGBoost H+n; ≤30 → Ridge 30; ≤60 → Ridge 60; ≤90 → Ridge 90; ≤180 → Ridge 180; >180 → skenario tahunan (`0,6 × z_180`). Tidak ada observasi baru yang dikarang.
- **Semantik periode:** model harian (XGBoost H+n) menunjuk **satu hari**; model bulanan memprediksi **rata-rata kelembapan tanah sepanjang periode** (bukan satu titik pada tanggal target). Payload memuat `requestedDays`, `horizonDays`, `modelDays`, `model`, dan `period` (start/end/label) sehingga UI menampilkan periode sebenarnya (mis. target 28 Feb 2027 → 1 Des 2026 – 28 Feb 2027).
- Setiap target membawa `metrics` uji 2025–2026 sesuai horizon terpilih; skenario tahunan membawa `r2: null` + catatan eksplisit.
- **Perbaikan data ONI:** bulan yang belum diterbitkan NOAA ditulis sebagai `-99,9` (2026-11, 2026-12). Nilai itu kini diperlakukan sebagai data hilang lalu diteruskan dari bulan terakhir yang tersedia; sebelumnya sentinel tersebut masuk ke fitur dan membuat forecast akhir 2026 tampak 100% S1.
- Validasi: `py -3 scripts/ml/verify_forecast_scenario.py` (forecast 12 Okt 2026 = prediksi bawaan, selisih 0), `node scripts/test-forecast.mjs` (target 28 Feb 2027, preset 6 bulan, skenario tahunan).

### Keterbatasan (dinyatakan terbuka di UI)
- VHI/NDVI satelit belum tersedia; kelembapan tanah ERA5-Land adalah proksi, bukan indeks kekeringan resmi.
- Horizon tahunan adalah skenario, bukan prediksi dengan skill teruji.
- Data sensor IoT masih simulasi dan belum dipakai untuk melatih ulang model.
- Skenario 12 Okt 2026 memakai ONI 2,73 (El Niño kuat) dari berkas NOAA; kondisi ENSO ini mendominasi narasi kekeringan.
- ONI November–Desember 2026 belum terbit; sistem memakai nilai bulan terakhir yang tersedia (persistensi), bukan prakiraan ENSO resmi.

### Deploy Azure (ringkas)
- **Frontend**: Azure Static Web Apps, build `npm ci && npm run build`, output `dist`, env build-time `VITE_API_BASE_URL=https://<api>`.
- **API**: Azure Container Apps (atau App Service custom container) dari `Dockerfile`, port **8000**, env `ALLOWED_ORIGINS=https://<frontend>`, min replica 1.
- **Static-only**: set `VITE_API_BASE_URL` kosong → hanya 6 preset target, tanpa API.
- Cache runtime wajib ikut: `scripts/.cache/ml_climate.json` + `oni.json`; model `models/`; geometri `public/data/zones.geojson` + metrik `public/data/ml-metrics.json`. Panduan lengkap di `DEPLOY_AZURE.md`.

## 4. Yang sudah dibuat

### Halaman
| Halaman | Isi utama |
|---|---|
| **Beranda** | 3 kartu ringkasan (dari model), peta kesesuaian, IoT 2×2, status tanaman, ringkasan prediksi, grafik 7 hari (R² nyata), tabel rekomendasi |
| **Peta Prediksi** | Peta layer (zona/batas/IoT/label), **prediksi tanggal target future** (Des 2026–Nov 2027) dengan horizon mingguan–triwulanan–tahunan, detail zona + kelembapan tanah prediksi, sebaran kelas, tabel 10 kecamatan, ekspor CSV, fokus wilayah |
| **Kalender Tanam** | Kalender November 2026, jendela 15 Nov–5 Des, badge awal tanam per komoditas, kartu 4 komoditas, catatan (dari model), linimasa Okt–Des |
| **Monitoring IoT** | 5 node, simulasi 4 detik, grafik area/line, pH scale, parameter, peta sensor, peringatan, tabel perangkat |
| **Riwayat** | 10+ catatan (detail memakai angka model), filter jenis/rentang, pencarian, modal detail, tindak lanjut, ekspor CSV |
| **Pengaturan** | Profil, notifikasi, ambang batas, perangkat, **Model Machine Learning**, tentang tim/sumber data, reset demo |

### Infrastruktur
- `src/context/AppContext.jsx` — clock skenario, simulasi sensor, riwayat pembacaan, notifikasi, pengaturan.
- `src/components/MapView.jsx` — Leaflet + GeoJSON + basemap + marker sensor + legenda.
- `src/lib/toast.js` + `Toaster` — notifikasi ringan tanpa dependency.
- `src/hooks/useGeoData.js` — cache pemuatan GeoJSON.
- `src/data/ml.js` — hasil inferensi model (auto-generated).
- `scripts/ml/` — pipeline Python: `fetch_data.py`, `features.py`, `train.py`, `dump_weights.py` (weight terversi), `reuse_weights.py` (verifikasi reproduksi), `verify_ridge_json.py` (verifikasi weight JSON = joblib), plus eksperimen.
- `models/` — **dump weight**: `xgboost/` (booster H+1..7), `ridge/` (joblib + JSON), `features.json`, `MANIFEST.json` (metadata + SHA-256).

### Data
- `public/data/tabanan.geojson` — batas Kabupaten Tabanan asli (geoBoundaries/BPS).
- `public/data/kecamatan.geojson` — 10 kecamatan (Voronoi dari titik pusat, dipotong batas kabupaten).
- `public/data/zones.geojson` — 103 zona kesesuaian (Voronoi + atribut statis).
- `public/data/sensors.json` — 5 titik sensor.
- `public/data/ml-predictions.json`, `public/data/ml-metrics.json` — keluaran model.
- `public/images/padi.png` — thumbnail status tanaman.

## 5. QA

- `npm run build` — sukses.
- `py -3 scripts/ml/train.py` — sukses, mencetak metrik uji dan menulis ulang `ml.js`.
- `py -3 scripts/ml/dump_weights.py` — menyegarkan `models/` dari weight terbaru.
- `py -3 scripts/ml/reuse_weights.py` — semua prediksi 103 zona identik dengan `ml-predictions.json` (selisih 0).
- `py -3 scripts/ml/verify_ridge_json.py` — weight JSON = joblib (selisih 0).
- `py -3 scripts/ml/verify_forecast_scenario.py` — forecast 12 Okt 2026 = prediksi bawaan (selisih 0).
- `py -3 scripts/ml/forecast.py --target 2027-02-28 --no-out` — target 90 hari → Ridge 90, periode 1 Des 2026 – 28 Feb 2027, metrik R² 0,684.
- `py -3 scripts/ml/forecast.py --future-out public/data/ml-forecast-future.json` — 6 preset target (+7/+30/+60/+90/+180/+365), semua S2/S1 wajar (bukan 100% S1).
- `py -3 scripts/ml/verify_forecast_target.py` — 6 preset × 103 zona identik dengan engine (selisih 0), pemetaan horizon/periode dan skenario tahunan (`r2: null`) benar.
- Screenshot QA desktop 1440×900 + mobile 390×844 untuk semua halaman: `qa/*.png` (termasuk `pengaturan-model.png`).
- `node scripts/test.mjs` — 12/12 lulus (realtime, basemap, horizon, tabel, fokus, node sensor, pencarian, modal, simpan pengaturan, propagasi ambang, notifikasi, menu mobile).
- `node scripts/test-forecast.mjs` — 15/15 lulus: auto-load target future, kontrol target, rentang Des 2026–Nov 2027, target 28 Feb 2027, periode future, Ridge 90/R² 0,684, preset 6 bulan, skenario tahunan, fallback preset terdekat saat API mati, tidak ada NaN/undefined.
- `node scripts/qa.mjs` - 13 screenshot, 0 error console/pageerror.
- Preview produksi statis (`npm run preview`, tanpa API): target future otomatis 28 Feb 2027, 0 request ke `127.0.0.1:8899`, fallback preset terdekat untuk 15 Jan 2027 → 29 Jan 2027, tanpa NaN/undefined.
- Runtime API disimulasikan dengan hanya file yang disalin `Dockerfile` (18 MB): `forecast.py --target 2027-02-28` sukses, metrik Ridge 90 terbaca.

## 6. Batasan yang diketahui

- Pembacaan sensor dan riwayat operasional masih **simulasi**; prediksi dan cuaca berasal dari model nyata.
- Pengaturan dan state sensor disimpan di memori; reload mengembalikan kondisi awal.
- Zona kesesuaian bukan peta resmi; dibuat untuk keperluan visual prototipe.
- Peta dasar memerlukan internet (Esri/CARTO).
- Autentikasi, backend inference, dan penyimpanan permanen belum ada.

## 7. Langkah berikutnya (jika dilanjutkan)

1. Tambah backend inference (FastAPI) agar model dapat dilatih ulang dan dipanggil real-time.
2. Ingest data IoT nyata (MQTT/LoRaWAN) dan pakai untuk validasi/retraining.
3. Tambah data VHI/NDVI satelit (MODIS/Sentinel) sebagai target pembanding.
4. Gunakan batas kecamatan resmi (BPS/ADM3) dan data tanah (SoilGrids) bila tersedia.
5. Ekspor PDF laporan, PWA/offline, dan pengujian aksesibilitas lanjutan.

## 8. Cara menjalankan

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
npm run preview
npm run geo      # regenerasi GeoJSON Tabanan

# pipeline ML (butuh Python 3.13 + numpy, pandas, scikit-learn, xgboost, joblib)
py -3 scripts/ml/fetch_data.py   # unduh & cache data iklim + ONI
py -3 scripts/ml/train.py        # latih, evaluasi, tulis src/data/ml.js

# dump & verifikasi weight terpakai ulang
py -3 scripts/ml/dump_weights.py      # salin weight ke models/ + MANIFEST + features.json
py -3 scripts/ml/reuse_weights.py     # regenerasi prediksi dari weight (harus = 0 selisih)
py -3 scripts/ml/verify_ridge_json.py # verifikasi weight JSON = joblib (harus = 0 selisih)

# prediksi target masa depan (opsional, API)
py -3 scripts/ml/forecast.py --target 2027-02-28   # CLI satu target
py -3 scripts/ml/forecast.py --future-out public/data/ml-forecast-future.json  # preset
npm run ml:forecast-api              # REST: http://127.0.0.1:8899/forecast?target=YYYY-MM-DD
py -3 scripts/ml/verify_forecast_scenario.py  # bukti forecast skenario = prediksi bawaan
```

Dokumentasi lengkap: `README.md`.
