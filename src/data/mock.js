// ---------------------------------------------------------------------------
// Application data for the SIGAP prototype.
//
// Prediction, weather and recommendation values below are NOT hand-written:
// they are produced by scripts/ml/train.py (XGBoost + Ridge trained on
// ERA5-Land / Open-Meteo climate reanalysis and NOAA ONI) and emitted to
// src/data/ml.js. Sensor readings remain simulated.
// ---------------------------------------------------------------------------

import { ML } from './ml.js'

export const SCENARIO_START = new Date('2026-10-12T10:24:00+08:00').getTime()

export const ML_MODEL = ML.model
export const ML_METRICS = ML.metrics
export const ML_COMPARISON = ML.comparison
export const ML_IMPORTANCE = ML.importance
export const ML_HORIZONS = ML.horizons
export const ML_SCENARIO = ML.scenario

const CROP_LABEL = { padi: 'Padi', jagung: 'Jagung', kacang: 'Kacang tanah', ubi: 'Ubi kayu' }

export const WEATHER = ML.weather

export const SUMMARY = ML.summary

export const PREDICTION_7D = ML.horizons.mingguan.series

export const CROP_RECOMMENDATIONS = ML.recommendations

export const PREDICTION_SUMMARY = ML.predictionSummary

export const SENSOR_BASE = [
  {
    id: 'IOT-01',
    name: 'Titik 1',
    location: 'Tabanan',
    kecamatan: 'Tabanan',
    lat: -8.5365,
    lng: 115.1245,
    moisture: 32,
    ph: 6.5,
    soilTemp: 27,
    airTemp: 30,
    battery: 87,
    signal: 92,
    status: 'online',
  },
  {
    id: 'IOT-02',
    name: 'Titik 2',
    location: 'Kediri',
    kecamatan: 'Kediri',
    lat: -8.573,
    lng: 115.156,
    moisture: 29,
    ph: 6.3,
    soilTemp: 28,
    airTemp: 31,
    battery: 76,
    signal: 86,
    status: 'online',
  },
  {
    id: 'IOT-03',
    name: 'Titik 3',
    location: 'Selemadeg',
    kecamatan: 'Selemadeg',
    lat: -8.493,
    lng: 115.033,
    moisture: 24,
    ph: 6.1,
    soilTemp: 29,
    airTemp: 32,
    battery: 63,
    signal: 79,
    status: 'online',
  },
  {
    id: 'IOT-04',
    name: 'Titik 4',
    location: 'Penebel',
    kecamatan: 'Penebel',
    lat: -8.418,
    lng: 115.072,
    moisture: 38,
    ph: 6.7,
    soilTemp: 25,
    airTemp: 28,
    battery: 91,
    signal: 95,
    status: 'online',
  },
  {
    id: 'IOT-05',
    name: 'Titik 5',
    location: 'Baturiti',
    kecamatan: 'Baturiti',
    lat: -8.332,
    lng: 115.131,
    moisture: 45,
    ph: 5.9,
    soilTemp: 22,
    airTemp: 24,
    battery: 55,
    signal: 71,
    status: 'online',
  },
]

export const DEFAULT_SETTINGS = {
  thresholds: {
    moistureMin: 25,
    moistureMax: 60,
    phMin: 5.5,
    phMax: 7.5,
    batteryMin: 20,
  },
  notifications: {
    email: true,
    push: true,
    whatsapp: false,
    criticalOnly: false,
  },
  profile: {
    name: 'Pengguna SIGAP',
    role: 'Penyuluh Pertanian',
    email: 'pengguna@sigap.id',
    wilayah: 'Kabupaten Tabanan, Bali',
  },
}

export const INITIAL_NOTIFICATIONS = [
  {
    id: 'ntf-1',
    type: 'warning',
    title: 'Kelembapan tanah rendah',
    message: 'Titik 3 (Selemadeg) tercatat 24% — di bawah ambang kritis 25%.',
    at: SCENARIO_START - 18 * 60 * 1000,
    read: false,
  },
  {
    id: 'ntf-2',
    type: 'info',
    title: 'Prediksi diperbarui',
    message: 'Peta kesesuaian lahan periode 15 Nov – 5 Des 2026 telah diperbarui.',
    at: SCENARIO_START - 2 * 60 * 60 * 1000,
    read: false,
  },
  {
    id: 'ntf-3',
    type: 'success',
    title: 'Sinkronisasi sensor',
    message: '5 dari 5 perangkat IoT terhubung dan mengirim data.',
    at: SCENARIO_START - 3 * 60 * 60 * 1000,
    read: true,
  },
  {
    id: 'ntf-4',
    type: 'warning',
    title: 'Baterai lemah',
    message: 'Titik 5 (Baturiti) 55% — periksa panel surya.',
    at: SCENARIO_START - 5 * 60 * 60 * 1000,
    read: true,
  },
]

export const HISTORY_RECORDS = [
  {
    id: 'H-1024',
    type: 'Peringatan',
    title: 'Kelembapan tanah kritis — Titik 3',
    detail:
      'Sensor IOT-03 di Selemadeg mencatat kelembapan 24%, di bawah ambang kritis 25%. Sistem mengirim notifikasi ke penyuluh.',
    at: SCENARIO_START - 18 * 60 * 1000,
    status: 'Aktif',
    tone: 'warning',
  },
  {
    id: 'H-1023',
    type: 'Prediksi',
    title: 'Pembaruan peta kesesuaian lahan',
    detail: `Model XGBoost + Ridge memperbarui prediksi 7 hari ke depan. Rata-rata skor kesesuaian ${ML.horizons.mingguan.summary.skor} (${ML.horizons.mingguan.summary.kelas}).`,
    at: SCENARIO_START - 2 * 60 * 60 * 1000,
    status: 'Selesai',
    tone: 'info',
  },
  {
    id: 'H-1022',
    type: 'Sensor',
    title: 'Sinkronisasi 5 perangkat IoT',
    detail: 'Seluruh perangkat mengirim data terakhir pada 10:20 WITA. Kualitas sinyal rata-rata 84%.',
    at: SCENARIO_START - 3 * 60 * 60 * 1000,
    status: 'Berhasil',
    tone: 'success',
  },
  {
    id: 'H-1021',
    type: 'Rekomendasi',
    title: 'Rekomendasi tanam diperbarui',
    detail: `Model menilai ${ML.recommendations
      .map((r) => `${CROP_LABEL[r.crop]} (${r.kelas}, skor ${r.skor})`)
      .join('; ')} untuk jendela tanam 15 Nov – 5 Des 2026.`,
    at: SCENARIO_START - 6 * 60 * 60 * 1000,
    status: 'Selesai',
    tone: 'success',
  },
  {
    id: 'H-1020',
    type: 'Peringatan',
    title: 'Baterai Titik 5 di bawah 60%',
    detail: 'Baterai IOT-05 tersisa 55%. Panel surya perlu dibersihkan dari debu dan naungan.',
    at: SCENARIO_START - 8 * 60 * 60 * 1000,
    status: 'Dipantau',
    tone: 'warning',
  },
  {
    id: 'H-1019',
    type: 'Sensor',
    title: 'Kalibrasi sensor pH — Titik 4',
    detail: 'Kalibrasi dua titik (pH 4,0 dan 7,0) selesai. Selisih pembacaan 0,08 pH.',
    at: SCENARIO_START - 26 * 60 * 60 * 1000,
    status: 'Berhasil',
    tone: 'success',
  },
  {
    id: 'H-1018',
    type: 'Prediksi',
    title: 'Prediksi 7 hari ke depan',
    detail: `Kelas N diprediksi ${ML.horizons.mingguan.series[0].N > ML.horizons.mingguan.series.at(-1).N ? 'turun' : 'naik'} dari ${ML.horizons.mingguan.series[0].N}% ke ${ML.horizons.mingguan.series.at(-1).N}% luas wilayah pada ${ML.horizons.mingguan.series.at(-1).hari} 2026.`,
    at: SCENARIO_START - 30 * 60 * 60 * 1000,
    status: 'Selesai',
    tone: 'info',
  },
  {
    id: 'H-1017',
    type: 'Rekomendasi',
    title: 'Jendela tanam optimal ditetapkan',
    detail: `Berdasarkan ENSO (ONI ${String(ML.weather.oni).replace('.', ',')}) dan proyeksi curah hujan ${ML.weather.curahHujan}, jendela tanam 15 Nov – 5 Des 2026.`,
    at: SCENARIO_START - 48 * 60 * 60 * 1000,
    status: 'Selesai',
    tone: 'success',
  },
  {
    id: 'H-1016',
    type: 'Peringatan',
    title: 'Curah hujan di bawah normal',
    detail: `${ML.weather.ringkas} Proyeksi klimatologis 12 Okt 2026 – 10 Jan 2027: ${ML.weather.curahHujan}.`,
    at: SCENARIO_START - 72 * 60 * 60 * 1000,
    status: 'Dipantau',
    tone: 'warning',
  },
  {
    id: 'H-1015',
    type: 'Sensor',
    title: 'Perangkat IOT-02 kembali online',
    detail: 'Koneksi terputus 42 menit akibat gangguan jaringan seluler. Data tersinkron ulang.',
    at: SCENARIO_START - 96 * 60 * 60 * 1000,
    status: 'Berhasil',
    tone: 'success',
  },
]

export const CALENDAR_WINDOW = {
  start: new Date('2026-11-15T00:00:00+08:00').getTime(),
  end: new Date('2026-12-05T23:59:59+08:00').getTime(),
  label: '15 Nov – 5 Des 2026',
}

export const CROP_SCHEDULE = ML.cropSchedule

export const CALENDAR_NOTES = ML.calendarNotes

// Deterministic-ish history so charts look alive on first load.
export function seedSensorHistory(base, count = 30) {
  const points = []
  for (let i = count - 1; i >= 0; i--) {
    const t = SCENARIO_START - i * 5 * 60 * 1000
    const wave = Math.sin((count - i) / 2.4) * 2.6 + Math.cos((count - i) / 4.1) * 1.4
    points.push({
      t,
      moisture: Number((base.moisture + wave).toFixed(1)),
      ph: Number((base.ph + Math.sin((count - i) / 3.2) * 0.08).toFixed(2)),
      soilTemp: Number((base.soilTemp + Math.cos((count - i) / 3.6) * 0.9).toFixed(1)),
      airTemp: Number((base.airTemp + Math.sin((count - i) / 4.4) * 1.2).toFixed(1)),
    })
  }
  return points
}

export function buildInitialHistory() {
  const history = {}
  for (const sensor of SENSOR_BASE) history[sensor.id] = seedSensorHistory(sensor)
  return history
}
