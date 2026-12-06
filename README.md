# SIGAP — Prototype WebGIS

Prototipe **SIGAP (Sistem Informasi Geospasial untuk Analisis Kondisi Lahan dan Kesesuaian Tanam)** untuk Kabupaten Tabanan, Bali. Dibuat berdasarkan proposal PKM-KC dan desain dasbor pada `Picture.png`.

Prediksi kekeringan dan kesesuaian lahan dihasilkan oleh **model machine learning nyata** (XGBoost + Ridge) yang dilatih dari data iklim publik, bukan angka hardcoded.

## Fitur

- **Beranda** — ringkasan kesesuaian lahan, rekomendasi tanam, prakiraan cuaca, peta kesesuaian (Peta/Satelit), kondisi lahan IoT, status tanaman, ringkasan prediksi, grafik 7 hari (dengan R² model), dan tabel rekomendasi.
- **Peta Prediksi** — peta interaktif dengan layer zona, batas kecamatan, titik IoT, label wilayah; **prediksi tanggal target future** (Des 2026–Nov 2027) yang dipetakan ke horizon mingguan/triwulanan/tahunan; detail zona (skor, keyakinan, kelembapan tanah prediksi); sebaran kelas; ringkasan per kecamatan; ekspor CSV.
- **Kalender Tanam** — kalender November 2026 dengan jendela tanam 15 Nov – 5 Des, kartu komoditas, catatan tanam dari model, dan linimasa rencana tanam.
- **Monitoring IoT** — 5 node sensor, simulasi realtime, grafik kelembapan/suhu, parameter tanah, peta sebaran sensor, peringatan, dan tabel perangkat.
- **Riwayat** — filter jenis/rentang waktu, pencarian, detail kejadian, tindak lanjut, ekspor CSV.
- **Pengaturan** — profil, kanal notifikasi, ambang batas, perangkat IoT, tab **Model Machine Learning** (arsitektur, metrik uji, perbandingan algoritma, fitur terpenting, batasan), serta info tim/sumber data.
- Simulasi sensor berjalan tiap 4 detik, notifikasi otomatis saat ambang terlampaui, toast, dropdown notifikasi, dan sidebar responsif.
- **Responsif & aksesibel** — tabel beradaptasi di mobile, focus ring keyboard, skip link, aria-label, dukungan `prefers-reduced-motion`, serta skeleton loading peta.

## Model machine learning

### Data
- **Open-Meteo Archive (ERA5 / ERA5-Land)**: curah hujan, suhu, kelembapan relatif, kelembapan tanah 0–7/7–28/28–100 cm, ET0, radiasi, angin. 15 titik di Tabanan, harian 2015-01-01 – 2026-11-30.
- **NOAA PSL ONI**: indeks ENSO bulanan.
- **geoBoundaries**: batas Tabanan dan geometri 103 zona.

### Target dan arsitektur
- Target: kelembapan tanah permukaan 0–7 cm sebagai proksi kekeringan pertanian (VHI/NDVI satelit belum tersedia).
- **XGBoost residual** untuk H+1 … H+7 (prediksi = kondisi hari ini + koreksi model).
- **Ridge** untuk rata-rata 1, 2, 3, dan 6 bulan ke depan.
- Horizon tahunan = skenario dari model 6 bulan (`z_tahunan = 0,6 × z_180`), bukan prediksi tahunan dengan skill teruji.
- Pembanding: Random Forest, XGBoost, MLP, persistensi, klimatologi.
- 78 fitur: lag & rolling curah hujan/kelembapan tanah/suhu, ET0, neraca air, anomali hujan 3/6/12 bulan, ONI + lag, siklus musiman, elevasi/koordinat.

### Evaluasi (time split: latih 2015–2023, validasi 2024, uji 2025–2026)
| Horizon | R² | RMSE | MAE |
|---|---|---|---|
| H+1 | 0,927 | 0,0190 | 0,0141 |
| H+4 | 0,662 | 0,0408 | 0,0311 |
| H+7 | 0,558 | 0,0467 | 0,0354 |
| **Rata-rata 7 hari** | **0,701** | — | — |
| 1 bulan | 0,687 | 0,0340 | 0,0258 |
| 2 bulan | 0,704 | 0,0316 | 0,0241 |
| **3 bulan** | **0,684** | **0,0311** | **0,0238** |
| 6 bulan | 0,398 | 0,0339 | 0,0264 |

Perbandingan 3 bulan: Ridge 0,684 > Random Forest 0,530 > XGBoost 0,484 > MLP 0,302 > persistensi 0,264 > klimatologi 0,208.

### Pipeline
```bash
# butuh Python 3.13 + numpy, pandas, scikit-learn, xgboost, joblib
py -3 scripts/ml/fetch_data.py   # unduh & cache data iklim + ONI
py -3 scripts/ml/train.py        # latih, evaluasi, tulis public/data/ml-*.json + src/data/ml.js
```

Model dilatih offline; aplikasi membaca hasil inferensi 103 zona dari `src/data/ml.js`. Artefak model disimpan di `scripts/.cache/models/` (lokal).

### Weight model (artefak terversi)
Hasil latihan selain berupa prediksi juga di-*dump* sebagai **weight terpakai ulang**:

```bash
py -3 scripts/ml/dump_weights.py   # salin weight ke models/ + tulis MANIFEST + features.json
py -3 scripts/ml/reuse_weights.py  # bukti: regenerasi prediksi dari weight >> sama dgn yg dikirim app
py -3 scripts/ml/verify_ridge_json.py  # bukti: weight json = joblib
```

- `models/xgboost/xgb_short_h1..7.json` — **bobot XGBoost** (poohon + bobot leaf, format booster resmi).
- `models/ridge/ridge_h30..180.joblib` **dan** `ridge_h30..180.json` — pipeline Ridge + payload koefisien/scaler portabel.
- `models/features.json` — urutan 78 kolom fitur (wajib untuk memakai ulang).
- `models/MANIFEST.json` — metadata + SHA-256 tiap file; backend inference dapat memuat weight ini kapan pun.

### Prediksi tanggal target (future)
Aplikasi berisi skenario tetap (12 Okt 2026), tetapi model juga dapat memprediksi **tanggal target masa depan** (1 Des 2026 – 30 Nov 2027). Tanggal target dipetakan ke horizon model terlatih terdekat; tidak ada observasi baru yang dikarang.

```bash
py -3 scripts/ml/forecast.py --target 2027-02-28 --out public/data/ml-forecast-target.json  # satu target
py -3 scripts/ml/forecast.py --future-out public/data/ml-forecast-future.json              # preset +7/+30/+60/+90/+180/+365 hari
npm run ml:forecast-api          # REST: /forecast?target=YYYY-MM-DD (+ /health, /forecast?date=YYYY-MM-DD)
```

- Pemetaan target: offset ≤7 hari → **XGBoost H+n**; ≤30 → **Ridge 30**; ≤60 → **Ridge 60**; ≤90 → **Ridge 90**; ≤180 → **Ridge 180**; >180 → **skenario tahunan** (`0,6 × z_180`).
- Di halaman **Peta Prediksi** panel **Prediksi target** meminta tanggal target (bukan tanggal dasar), dengan preset 1 minggu/1 bulan/3 bulan/6 bulan/1 tahun. Jika API lokal aktif hasilnya dihitung langsung dari `models/`; bila tidak, dipakai target preset terdekat dari `public/data/ml-forecast-future.json`.
- Berat forecast adalah **asli**: XGBoost residual H+1…H+7 dan Ridge (z) 30/60/90/180 hari, dijalankan terhadap fitur hari observasi terakhir (30 Nov 2026).
- **Semantik periode:** model harian menunjuk **satu hari** (H+n); model bulanan memprediksi **rata-rata kelembapan tanah sepanjang periode** (bukan satu titik pada tanggal target). UI menampilkan periode proyeksi sebenarnya, mis. target 28 Feb 2027 → 1 Des 2026 – 28 Feb 2027.
- Validasi: `py -3 scripts/ml/verify_forecast_scenario.py` membuktikan forecast 12 Okt 2026 identik dengan prediksi bawaan (selisih = 0); `py -3 scripts/ml/verify_forecast_target.py` membuktikan 6 preset target identik dengan engine + pemetaan horizon/periode benar.

## Menjalankan

Butuh Node.js 18+.

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`.

Build produksi:

```bash
npm run build
npm run preview
```

### API forecast lokal

```bash
npm run ml:forecast-api        # http://127.0.0.1:8899
```

Frontend memakai `VITE_API_BASE_URL` (default lokal `http://127.0.0.1:8899`). Untuk produksi, isi
variabel itu dengan URL API Azure saat build, atau kosongkan untuk mode statis (hanya 6 preset target).

### Deploy ke Azure

Panduan lengkap: [`DEPLOY_AZURE.md`](DEPLOY_AZURE.md). Ringkasnya:
- Frontend → **Azure Static Web Apps** (`dist`, SPA fallback sudah disiapkan).
- API → **Azure Container Apps** atau **App Service** dari `Dockerfile` (port 8000).
- Wajib set `VITE_API_BASE_URL` (frontend) dan `ALLOWED_ORIGINS` (API).

## Struktur

```
public/
  data/          batas Tabanan, kecamatan, zona, sensor, keluaran model (JSON)
  images/        foto status tanaman
scripts/
  build-geo.mjs  mengunduh & mengolah GeoJSON Tabanan + membuat zona
  ml/            pipeline Python: fetch_data, features, train, eksperimen
  qa.mjs         screenshot QA desktop + mobile semua halaman (Chrome headless)
  test.mjs       uji interaksi end-to-end
src/
  components/    MapView, UI, Toaster
  context/       simulasi sensor, notifikasi, pengaturan
  data/          ml.js (auto-generated), mock.js (data operasional)
  hooks/         pemuat GeoJSON
  layout/        sidebar, topbar, layout
  lib/           util, toast
  pages/         Beranda, PetaPrediksi, KalenderTanam, MonitoringIoT, Riwayat, Pengaturan
```

## Data dan batasan

- Batas Kabupaten Tabanan: **geoBoundaries** (BPS, WFP, OCHA), CC BY 3.0 IGO.
- Zona kesesuaian: Voronoi dari batas Tabanan; atribut statis + prediksi model (bukan peta resmi kesesuaian lahan).
- Peta dasar: **Esri World Imagery** (satelit) dan **OpenStreetMap/CARTO** (peta).
- Pembacaan sensor dan riwayat operasional: **simulasi**.
- VHI/NDVI satelit belum tersedia; kelembapan tanah ERA5-Land dipakai sebagai proksi kekeringan.
- Horizon tahunan adalah skenario, bukan prediksi tervalidasi.
- ONI bulan yang belum terbit (NOAA menulis `-99.9`) dianggap data hilang dan diteruskan dari bulan terakhir yang tersedia.
- Sensor IoT belum dipakai untuk retraining.

Regenerasi data peta:

```bash
npm run geo
```

## Catatan prototype

- Tanggal skenario dipatok **12 Oktober 2026, 10:24 WITA** agar konsisten dengan desain.
- Panel **Prediksi target** memilih **tanggal target masa depan** (1 Des 2026 – 30 Nov 2027), bukan tanggal dasar observasi. Data observasi berakhir **30 November 2026**; setiap target dipetakan ke horizon model terlatih terdekat dan UI menampilkan periode proyeksi sebenarnya (mis. target 28 Feb 2027 → 1 Des 2026 – 28 Feb 2027). Target >180 hari adalah skenario tahunan tanpa skor skill independen.
- Pengaturan dan data sensor disimpan di memori; memuat ulang halaman mengembalikan kondisi awal.
- Peta dasar memerlukan koneksi internet.
- Struktur data dan context dibuat agar mudah diganti dengan API inference nyata.
