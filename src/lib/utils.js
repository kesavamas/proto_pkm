export function cn(...args) {
  return args.filter(Boolean).join(' ')
}

export const CLASS_META = {
  S1: {
    key: 'S1',
    short: 'S1',
    label: 'S1 — Sangat Sesuai',
    color: '#2f9e44',
    soft: '#e6f4ea',
    text: '#1b6b33',
    desc: 'Lahan memiliki kondisi baik untuk tanaman.',
  },
  S2: {
    key: 'S2',
    short: 'S2',
    label: 'S2 — Sesuai',
    color: '#8cc63f',
    soft: '#f0f7e3',
    text: '#557a1a',
    desc: 'Sesuai dengan faktor pembatas ringan.',
  },
  S3: {
    key: 'S3',
    short: 'S3',
    label: 'S3 — Sesuai Marginal',
    color: '#f2c94c',
    soft: '#fdf6e0',
    text: '#8a6a10',
    desc: 'Sesuai marginal, perlu perbaikan input.',
  },
  N: {
    key: 'N',
    short: 'N',
    label: 'N — Tidak Sesuai',
    color: '#e05b4b',
    soft: '#fdecea',
    text: '#a33428',
    desc: 'Tidak sesuai untuk komoditas utama.',
  },
}

export const CLASS_ORDER = ['S1', 'S2', 'S3', 'N']

export const CROPS = {
  padi: {
    key: 'padi',
    name: 'Padi',
    color: '#2f9e44',
    air: 'Tinggi',
    durasi: '110–120 HST',
    produktivitas: '6,5–7,5 ton/ha',
    tanggal: '15 Nov 2026',
    kelas: 'S1',
    catatan: 'Komoditas utama dengan ketersediaan air cukup.',
  },
  jagung: {
    key: 'jagung',
    name: 'Jagung',
    color: '#d9a514',
    air: 'Sedang',
    durasi: '95–105 HST',
    produktivitas: '5,0–6,0 ton/ha',
    tanggal: '20 Nov 2026',
    kelas: 'S2',
    catatan: 'Alternatif saat debit irigasi mulai menurun.',
  },
  kacang: {
    key: 'kacang',
    name: 'Kacang Tanah',
    color: '#b7791f',
    air: 'Rendah–sedang',
    durasi: '90–100 HST',
    produktivitas: '1,8–2,4 ton/ha',
    tanggal: '25 Nov 2026',
    kelas: 'S2',
    catatan: 'Cocok untuk pergiliran pola tanam subak.',
  },
  ubi: {
    key: 'ubi',
    name: 'Ubi Kayu',
    color: '#7c6f3f',
    air: 'Rendah',
    durasi: '8–10 bulan',
    produktivitas: '20–30 ton/ha',
    tanggal: '30 Nov 2026',
    kelas: 'S3',
    catatan: 'Toleran kekeringan, untuk lahan marginal.',
  },
}

export const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

export const DAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

export function formatNumber(n, digits = 0) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(Number(n) || 0)
}

export function formatDateId(ms, opts = {}) {
  // Render in WITA (UTC+8) regardless of the machine timezone.
  const d = new Date(ms + 8 * 3600 * 1000)
  const day = d.getUTCDate()
  const month = MONTHS_ID[d.getUTCMonth()]
  const year = d.getUTCFullYear()
  if (opts.short) return `${day} ${month.slice(0, 3)} ${year}`
  return `${day} ${month} ${year}`
}

export function formatTimeId(ms, withSeconds = false) {
  const d = new Date(ms + 8 * 3600 * 1000)
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  const ss = String(d.getUTCSeconds()).padStart(2, '0')
  return withSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n))
}

export function sumBy(arr, fn) {
  return arr.reduce((acc, item) => acc + fn(item), 0)
}

export function classFromScore(score) {
  // Thresholds mirror scripts/ml/train.py (class_of) and build-geo.mjs.
  if (score >= 78) return 'S1'
  if (score >= 73) return 'S2'
  if (score >= 67) return 'S3'
  return 'N'
}

// Mirrors the confidence mapping used in scripts/ml/train.py: model skill (R²)
// mapped to a 45-97% confidence band so the UI and data agree.
export function modelConfidence(r2) {
  if (r2 == null || Number.isNaN(r2)) return 45
  return Math.round(Math.min(97, Math.max(45, 60 + 35 * r2)))
}

export function cropClass(zone, cropKey) {
  const map = { padi: 'kelas_padi', jagung: 'kelas_jagung', kacang: 'kelas_kacang', ubi: 'kelas_ubi' }
  return zone?.[map[cropKey]] || zone?.kelas || 'S2'
}

export function downloadCsv(filename, rows) {
  const escape = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`
  const csv = rows.map((r) => r.map(escape).join(';')).join('\r\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
