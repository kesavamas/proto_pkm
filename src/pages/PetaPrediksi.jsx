import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Crosshair,
  Download,
  Info,
  Layers3,
  Loader2,
  MapPin,
  Radar,
  Sparkles,
  Sprout,
  TrendingUp,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { toast } from '../lib/toast.js'
import { useGeoData } from '../hooks/useGeoData.js'
import MapView from '../components/MapView.jsx'
import { Badge, Card, CardHeader, ClassBadge, Progress, Segmented } from '../components/ui.jsx'
import { ML_HORIZONS, ML_METRICS, ML_SCENARIO } from '../data/mock.js'
import {
  CLASS_META,
  CLASS_ORDER,
  CROPS,
  classFromScore,
  cn,
  downloadCsv,
  formatNumber,
  sumBy,
} from '../lib/utils.js'

const HORIZONS = [
  { value: 'mingguan', label: 'Mingguan', desc: 'proyeksi 7 hari' },
  { value: 'triwulanan', label: 'Triwulanan', desc: 'proyeksi 3 bulan' },
  { value: 'tahunan', label: 'Tahunan', desc: 'proyeksi 1 tahun' },
]

// Local dev defaults to the Python API on 8899. Production must set
// VITE_API_BASE_URL=https://<api-host>; when unset it runs in static-only mode.
const API_BASE_ENV = import.meta.env.VITE_API_BASE_URL
const API_BASE = (
  API_BASE_ENV === undefined ? (import.meta.env.DEV ? 'http://127.0.0.1:8899' : '') : API_BASE_ENV
).replace(/\/$/, '')

const CROP_PROPS = { padi: 'padi', jagung: 'jagung', kacang: 'kacang', ubi: 'ubi' }

// Forecast engine base = last observed climate day (scripts/ml/forecast.py).
// Target window = base+1 .. base+365; keep in sync with the Python engine.
const FORECAST_BASE = '2026-11-30'
const TARGET_MIN = '2026-12-01'
const TARGET_MAX = '2027-11-30'
const TARGET_PRESETS = [
  { label: '1 minggu', days: 7 },
  { label: '1 bulan', days: 30 },
  { label: '3 bulan', days: 90 },
  { label: '6 bulan', days: 180 },
  { label: '1 tahun', days: 365 },
]

function decimal(value) {
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 3 })
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function shiftDate(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

function formatDateId(d) {
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

function isoShift(iso, days) {
  return shiftDate(iso, days).toISOString().slice(0, 10)
}

function nearestTargetKey(targets, iso) {
  if (!targets) return null
  const wanted = new Date(`${iso}T00:00:00Z`).getTime()
  let best = null
  let bestDiff = Infinity
  for (const key of Object.keys(targets)) {
    const diff = Math.abs(new Date(`${key}T00:00:00Z`).getTime() - wanted)
    if (diff < bestDiff) {
      bestDiff = diff
      best = key
    }
  }
  return best
}

function geometryBounds(geometry) {
  let minLat = 90
  let maxLat = -90
  let minLng = 180
  let maxLng = -180
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      minLat = Math.min(minLat, c[0])
      maxLat = Math.max(maxLat, c[0])
      minLng = Math.min(minLng, c[1])
      maxLng = Math.max(maxLng, c[1])
    } else {
      c.forEach(walk)
    }
  }
  walk(geometry.coordinates)
  return [
    [minLat, minLng],
    [maxLat, maxLng],
  ]
}

function LayerChip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-semibold transition-colors',
        active
          ? 'border-brand-200 bg-brand-50 text-brand-700'
          : 'border-[#e6eee8] bg-white text-ink-500 hover:bg-slate-50',
      )}
    >
      <span
        className={cn(
          'grid h-3 w-3 place-items-center rounded-[3px] border',
          active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white',
        )}
      >
        {active ? <Check className="h-2.5 w-2.5" strokeWidth={3.5} /> : null}
      </span>
      {children}
    </button>
  )
}

function ScoreRing({ score, color }) {
  return (
    <div className="relative grid h-[70px] w-[70px] place-items-center">
      <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="#eef3ef" strokeWidth="4" />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray={`${score} ${100 - score}`}
        />
      </svg>
      <div className="absolute text-center leading-none">
        <p className="text-[17px] font-extrabold text-ink-900">{score}</p>
        <p className="mt-0.5 text-[9px] font-semibold text-ink-500">SKOR</p>
      </div>
    </div>
  )
}

export default function PetaPrediksi() {
  const { sensors } = useApp()
  const { data } = useGeoData()
  const [horizon, setHorizon] = useState('mingguan')
  const [basemap, setBasemap] = useState('satelit')
  const [showZones, setShowZones] = useState(true)
  const [showDistricts, setShowDistricts] = useState(true)
  const [showSensors, setShowSensors] = useState(true)
  const [showLabels, setShowLabels] = useState(true)
  const [selectedId, setSelectedId] = useState(null)
  const [focusBounds, setFocusBounds] = useState(null)

  // ——— kekeringan: prediksi tanggal target masa depan (berat: scripts/ml/forecast.py) ———
  const [forecastTarget, setForecastTarget] = useState(isoShift(FORECAST_BASE, 90))
  const [forecastData, setForecastData] = useState(null)
  const [forecastLoading, setForecastLoading] = useState(false)
  const [forecastError, setForecastError] = useState(null)

  const runForecast = async (e, override, opts = {}) => {
    e?.preventDefault()
    setForecastLoading(true)
    setForecastError(null)
    const target = override || forecastTarget || TARGET_MIN
    try {
      // 1) API Python lokal/produksi: ?target=YYYY-MM-DD
      if (!API_BASE) throw new Error('VITE_API_BASE_URL kosong (mode statis)')
      const api = await fetch(`${API_BASE}/forecast?target=${target}`, {
        signal: AbortSignal.timeout(25000),
      })
      if (!api.ok) throw new Error(`API ${api.status}`)
      const payload = await api.json()
      if (payload.mode !== 'target') throw new Error('API lama belum mendukung mode target')
      setForecastData(payload)
      setForecastTarget(payload.targetDate ?? target)
      if (!opts.silent) {
        toast({
          title: 'Prediksi selesai',
          message: `${payload.label} · ${payload.model}. Proyeksi ${payload.period.label}.`,
          type: 'success',
        })
      }
      return
    } catch (err) {
      // 2) Fallback: preset target terdekat dari public/data/ml-forecast-future.json
      try {
        const file = await fetch('/data/ml-forecast-future.json')
        if (!file.ok) throw new Error('file tidak tersedia')
        const bundle = await file.json()
        const key = nearestTargetKey(bundle.targets, target)
        if (!key) throw new Error('target tidak tersedia')
        const payload = bundle.targets[key]
        setForecastData(payload)
        if (!opts.silent) {
          toast({
            title: 'Prediksi preset terdekat',
            message: `API lokal tidak aktif; memakai ${payload.label} (${payload.model}) dari berkas model.`,
            type: 'info',
          })
        }
      } catch (e2) {
        setForecastError('API belum aktif dan berkas prediksi tidak tersedia. Jalankan `npm run ml:forecast-api`.')
        if (!opts.silent) {
          toast({ title: 'Prediksi gagal', message: 'API forecast tidak tersedia.', type: 'error' })
        }
      }
    } finally {
      setForecastLoading(false)
    }
  }

  // Load a future target by default so the page never opens on a base date.
  const didAutoForecast = useRef(false)
  useEffect(() => {
    if (didAutoForecast.current) return
    didAutoForecast.current = true
    runForecast(null, isoShift(FORECAST_BASE, 90), { silent: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const targetForecast = forecastData?.mode === 'target' ? forecastData : null
  const predictionsFor = (key) => targetForecast?.zones ?? ML_HORIZONS[key]?.zones ?? {}

  const displayZones = useMemo(() => {
    if (!data?.zones) return []
    const predictions = predictionsFor(horizon)
    return data.zones.features.map((f) => {
      const p = f.properties
      const pred = predictions[p.id]
      if (!pred) return f
      return {
        ...f,
        properties: {
          ...p,
          skor: pred.skor,
          kelas: pred.kelas,
          keyakinan: pred.keyakinan,
          persentil: pred.persentil,
          padi: pred.padi,
          jagung: pred.jagung,
          kacang: pred.kacang,
          ubi: pred.ubi,
          kelas_padi: pred.kelas_padi,
          kelas_jagung: pred.kelas_jagung,
          kelas_kacang: pred.kelas_kacang,
          kelas_ubi: pred.kelas_ubi,
          sm: pred.sm,
          z: pred.z,
        },
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, horizon, forecastData])

  useEffect(() => {
    if (selectedId || displayZones.length === 0) return
    const best = [...displayZones].sort((a, b) => b.properties.skor - a.properties.skor)[0]
    setSelectedId(best.properties.id)
  }, [displayZones, selectedId])

  const selected = useMemo(
    () => displayZones.find((z) => z.properties.id === selectedId) || null,
    [displayZones, selectedId],
  )

  const distribution = useMemo(() => {
    const total = sumBy(displayZones, (z) => z.properties.luas_ha)
    return CLASS_ORDER.map((k) => {
      const rows = displayZones.filter((z) => z.properties.kelas === k)
      const ha = sumBy(rows, (z) => z.properties.luas_ha)
      return { kelas: k, ha, pct: total ? (ha / total) * 100 : 0, count: rows.length }
    })
  }, [displayZones])

  const districtRows = useMemo(() => {
    const groups = new Map()
    for (const z of displayZones) {
      const p = z.properties
      if (!groups.has(p.kecamatan)) {
        groups.set(p.kecamatan, {
          name: p.kecamatan,
          luas: 0,
          weighted: 0,
          counts: { S1: 0, S2: 0, S3: 0, N: 0 },
          cropScores: { padi: 0, jagung: 0, kacang: 0, ubi: 0 },
        })
      }
      const g = groups.get(p.kecamatan)
      g.luas += p.luas_ha
      g.weighted += p.skor * p.luas_ha
      g.counts[p.kelas] += p.luas_ha
      for (const c of Object.keys(CROP_PROPS)) g.cropScores[c] += p[c] * p.luas_ha
    }
    return [...groups.values()]
      .map((g) => {
        const skor = g.luas ? Math.round(g.weighted / g.luas) : 0
        const dominant = Object.entries(g.counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'S2'
        const avg = (key) => (g.luas ? g.cropScores[key] / g.luas : 0)
        const bestCrop =
          avg('padi') >= 78
            ? 'padi'
            : avg('jagung') >= 74
              ? 'jagung'
              : avg('kacang') >= 68
                ? 'kacang'
                : avg('ubi') >= 55
                  ? 'ubi'
                  : 'padi'
        const cropScore = Math.round(avg(bestCrop))
        return {
          ...g,
          skor,
          kelas: dominant,
          bestCrop,
          cropScore,
          cropKelas: classFromScore(cropScore),
        }
      })
      .sort((a, b) => b.skor - a.skor)
  }, [displayZones])

  const totalHa = useMemo(() => sumBy(displayZones, (z) => z.properties.luas_ha), [displayZones])
  const avgScore = useMemo(
    () => (displayZones.length ? Math.round(sumBy(displayZones, (z) => z.properties.skor) / displayZones.length) : 0),
    [displayZones],
  )

  const activeHorizon = targetForecast?.horizonKey ?? horizon
  const horizonMeta = ML_HORIZONS[activeHorizon]
  const fcMeta = targetForecast ? null : forecastData?.horizons?.[horizon]
  const targetMismatch = Boolean(targetForecast && targetForecast.targetDate !== forecastTarget)
  const metrics = targetForecast?.metrics ?? fcMeta?.metrics ?? horizonMeta?.metrics ?? {}
  const baseDate = targetForecast?.baseDate ?? forecastData?.forecastDate ?? ML_SCENARIO.date
  const periodLabel =
    targetForecast?.period?.label ??
    (horizon === 'mingguan'
      ? `${formatDateId(shiftDate(baseDate, 1))} – ${formatDateId(shiftDate(baseDate, 7))}`
      : horizon === 'triwulanan'
        ? `${formatDateId(shiftDate(baseDate, 1))} – ${formatDateId(shiftDate(baseDate, 90))}`
        : `${formatDateId(shiftDate(baseDate, 1))} – ${formatDateId(shiftDate(baseDate, 365))} (skenario dari model 6 bulan)`)
  const metricText = targetForecast
    ? targetForecast.metrics?.r2 == null
      ? `${targetForecast.model}. Skenario tanpa skor tahunan teruji; diturunkan dari model 6 bulan (R² ${decimal(
          ML_METRICS.medium['180'].r2,
        )} pada uji 2025–2026), bukan prediksi tahunan independen.`
      : `${targetForecast.model} · target +${targetForecast.requestedDays} hari dari observasi ${formatDateId(
          new Date(`${targetForecast.baseDate}T00:00:00Z`),
        )}. Uji 2025–2026: R² ${decimal(metrics.r2)} · RMSE ${decimal(metrics.rmse)} · MAE ${decimal(metrics.mae)}.`
    : horizon === 'tahunan'
      ? `Skenario 6–12 bulan diturunkan dari model 6 bulan (R² ${decimal(
          ML_METRICS.medium['180'].r2,
        )} pada uji 2025–2026); bukan prediksi tahunan dengan skill teruji.`
      : `Uji 2025–2026: R² ${decimal(metrics.r2)} · RMSE ${decimal(metrics.rmse)} · MAE ${decimal(metrics.mae)}${
          metrics.avg_r2 ? ` · rata-rata R² 7 hari ${decimal(metrics.avg_r2)}` : ''
        }.`

  const focusDistrict = (name) => {
    const feature = data?.districts?.features.find((f) => f.properties.name === name)
    if (!feature) return
    setFocusBounds(geometryBounds(feature.geometry))
    const zonesIn = displayZones.filter((z) => z.properties.kecamatan === name)
    if (zonesIn.length) {
      const best = [...zonesIn].sort((a, b) => b.properties.skor - a.properties.skor)[0]
      setSelectedId(best.properties.id)
    }
  }

  const chooseHorizon = (value) => {
    setHorizon(value)
    if (targetForecast) {
      const days = value === 'mingguan' ? 7 : value === 'triwulanan' ? 90 : 365
      runForecast(null, isoShift(FORECAST_BASE, days))
    }
  }

  const exportCsv = () => {
    downloadCsv(`sigap-kesesuaian-${targetForecast?.targetDate ?? activeHorizon}.csv`, [
      ['Kecamatan', 'Kelas dominan', 'Skor', 'Luas (ha)', 'S1 (ha)', 'S2 (ha)', 'S3 (ha)', 'N (ha)', 'Rekomendasi'],
      ...districtRows.map((r) => [
        r.name,
        r.kelas,
        r.skor,
        r.luas,
        Math.round(r.counts.S1),
        Math.round(r.counts.S2),
        Math.round(r.counts.S3),
        Math.round(r.counts.N),
        CROPS[r.bestCrop].name,
      ]),
    ])
    toast({
      title: 'CSV berhasil diunduh',
      message: `${districtRows.length} kecamatan · target ${targetForecast?.label ?? HORIZONS.find((h) => h.value === activeHorizon)?.label}.`,
      type: 'success',
    })
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-ink-900">Peta Prediksi Kesesuaian Lahan</h1>
          <p className="mt-0.5 text-[11px] text-ink-500">
            Kabupaten Tabanan · {HORIZONS.find((h) => h.value === activeHorizon)?.desc} · {periodLabel} ·{' '}
            {formatNumber(totalHa)} ha dianalisis
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented options={HORIZONS} value={activeHorizon} onChange={chooseHorizon} size="md" />
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfe9e3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-700 shadow-sm transition-colors hover:bg-brand-50 hover:text-brand-700"
          >
            <Download className="h-3.5 w-3.5" /> Ekspor CSV
          </button>
        </div>
      </div>

      <Card className="px-4 py-3">
        <form onSubmit={runForecast} className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink-800">
            <Radar className="h-3.5 w-3.5 text-brand-600" /> Prediksi target
          </span>
          <input
            type="date"
            value={forecastTarget}
            min={TARGET_MIN}
            max={TARGET_MAX}
            onChange={(e) => setForecastTarget(e.target.value)}
            aria-label="Tanggal target prediksi"
            className="rounded-lg border border-[#e2ece6] bg-white px-2.5 py-1.5 text-[11px] text-ink-900 outline-none transition-colors focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
          <button
            type="submit"
            disabled={forecastLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-brand-800 disabled:opacity-60"
          >
            {forecastLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {forecastLoading ? 'Menghitung…' : 'Prediksi tanggal ini'}
          </button>
          <div className="flex flex-wrap items-center gap-1">
            {TARGET_PRESETS.map((preset) => {
              const date = isoShift(FORECAST_BASE, preset.days)
              const active = targetForecast?.targetDate === date
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setForecastTarget(date)
                    runForecast(null, date)
                  }}
                  className={cn(
                    'rounded-md border px-1.5 py-1 text-[10px] font-semibold transition-colors',
                    active
                      ? 'border-brand-300 bg-brand-50 text-brand-700'
                      : 'border-[#e6eee8] bg-white text-ink-500 hover:bg-slate-50',
                  )}
                >
                  +{preset.label}
                </button>
              )
            })}
          </div>
          {targetForecast ? (
            <Badge tone={targetMismatch ? 'amber' : 'green'}>
              {targetMismatch ? `Preset terdekat · ${targetForecast.label}` : `Target aktif · ${targetForecast.label}`}
            </Badge>
          ) : null}
          {forecastError ? (
            <span className="text-[10.5px] text-[#a33428]">
              API belum aktif dan berkas prediksi tidak tersedia. Jalankan `npm run ml:forecast-api`.
            </span>
          ) : (
            <span className="text-[10.5px] text-ink-500">
              {targetForecast
                ? `Proyeksi ${targetForecast.period.label} · ${targetForecast.model}.`
                : 'Observasi berakhir 30 Nov 2026. Pilih target Des 2026–Nov 2027; model memakai horizon terlatih terdekat.'}
            </span>
          )}
        </form>
      </Card>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="flex flex-col overflow-hidden xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3.5">
            <div className="flex items-center gap-2">
              <Layers3 className="h-4 w-4 text-brand-600" />
              <h3 className="text-[13px] font-bold text-ink-900">Kesesuaian Lahan — Kabupaten Tabanan</h3>
            </div>
            <Segmented
              options={[
                { value: 'peta', label: 'Peta' },
                { value: 'satelit', label: 'Satelit' },
              ]}
              value={basemap}
              onChange={setBasemap}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2.5">
            <LayerChip active={showZones} onClick={() => setShowZones((v) => !v)}>
              Zona kesesuaian
            </LayerChip>
            <LayerChip active={showDistricts} onClick={() => setShowDistricts((v) => !v)}>
              Batas kecamatan
            </LayerChip>
            <LayerChip active={showSensors} onClick={() => setShowSensors((v) => !v)}>
              Titik IoT
            </LayerChip>
            <LayerChip active={showLabels} onClick={() => setShowLabels((v) => !v)}>
              Label wilayah
            </LayerChip>
            {focusBounds ? (
              <button
                type="button"
                onClick={() => setFocusBounds(null)}
                className="ml-auto inline-flex items-center gap-1 text-[10.5px] font-semibold text-brand-600 hover:text-brand-800"
              >
                <Crosshair className="h-3 w-3" /> Reset fokus
              </button>
            ) : null}
          </div>
          <div className="min-h-[470px] flex-1 px-3 pb-3">
            <MapView
              boundary={data?.boundary}
              districts={data?.districts}
              zones={data?.zones ? { ...data.zones, features: displayZones } : null}
              sensors={sensors}
              basemap={basemap}
              showZones={showZones}
              showDistricts={showDistricts}
              showSensors={showSensors}
              showLabels={showLabels}
              selectedZoneId={selectedId}
              onSelectZone={(p) => setSelectedId(p.id)}
              focusBounds={focusBounds}
              className="h-full min-h-[470px]"
            />
          </div>
        </Card>

        <div className="space-y-3.5 xl:col-span-4">
          <Card>
            <CardHeader
              title="Detail Zona"
              subtitle={selected ? `${selected.properties.id} · Kec. ${selected.properties.kecamatan}` : 'Pilih zona pada peta'}
              action={<Badge tone="blue">{HORIZONS.find((h) => h.value === activeHorizon)?.label}</Badge>}
            />
            {selected ? (
              <div className="px-4 pb-4">
                <div className="flex items-center gap-3 rounded-xl bg-[#f6f9f7] p-3">
                  <ScoreRing score={selected.properties.skor} color={CLASS_META[selected.properties.kelas].color} />
                  <div className="min-w-0">
                    <ClassBadge kelas={selected.properties.kelas} />
                    <p className="mt-1.5 text-[11px] font-semibold leading-snug text-ink-700">
                      {CLASS_META[selected.properties.kelas].desc}
                    </p>
                    <p className="mt-1 text-[10.5px] text-ink-500">
                      Keyakinan model <strong className="text-ink-900">{selected.properties.keyakinan}%</strong> ·{' '}
                      {formatNumber(selected.properties.luas_ha)} ha
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-ink-500">
                      Kelembapan tanah prediksi{' '}
                      <strong className="text-ink-900">{decimal((selected.properties.sm ?? 0) * 100)}%</strong> · anomali z{' '}
                      {decimal(selected.properties.z ?? 0)}
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wide text-ink-500">
                    Kesesuaian komoditas
                  </p>
                  <div className="space-y-1.5">
                    {Object.entries(CROP_PROPS).map(([key, prop]) => {
                      const kelas = selected.properties[`kelas_${prop}`]
                      const score = selected.properties[prop]
                      return (
                        <div key={key} className="flex items-center gap-2">
                          <span className="w-[86px] shrink-0 text-[11px] font-medium text-ink-700">
                            {CROPS[key].name}
                          </span>
                          <Progress value={score} color={CLASS_META[kelas].color} className="flex-1" height={5} />
                          <span className="w-6 text-right text-[10.5px] font-bold text-ink-900">{score}</span>
                          <ClassBadge kelas={kelas} short className="w-7 justify-center" />
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-3 flex items-start gap-2 rounded-lg bg-brand-50 px-2.5 py-2">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  <p className="text-[10.5px] leading-relaxed text-ink-700">
                    Rekomendasi utama: <strong>{CROPS[districtRows.find((r) => r.name === selected.properties.kecamatan)?.bestCrop || 'padi'].name}</strong>{' '}
                    pada periode {periodLabel}.
                  </p>
                </div>
              </div>
            ) : (
              <p className="px-4 pb-5 text-[11px] text-ink-500">Klik salah satu zona berwarna untuk melihat detail.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Sebaran Kelas" subtitle={`Rata-rata skor ${avgScore} · ${formatNumber(totalHa)} ha`} />
            <div className="px-4 pb-4">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full">
                {distribution.map((d) => (
                  <div
                    key={d.kelas}
                    style={{ width: `${d.pct}%`, backgroundColor: CLASS_META[d.kelas].color }}
                    title={`${d.kelas}: ${formatNumber(d.ha)} ha`}
                  />
                ))}
              </div>
              <div className="mt-3 space-y-1.5">
                {distribution.map((d) => (
                  <div key={d.kelas} className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: CLASS_META[d.kelas].color }} />
                    <span className="flex-1 text-[11px] font-medium text-ink-700">{CLASS_META[d.kelas].label}</span>
                    <span className="text-[10.5px] text-ink-500">{formatNumber(d.ha)} ha</span>
                    <span className="w-9 text-right text-[10.5px] font-bold text-ink-900">{d.pct.toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="bg-gradient-to-br from-brand-700 to-brand-800 text-white">
            <div className="flex items-start gap-2.5 p-4">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/15">
                <TrendingUp className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-brand-100">Kesimpulan model</p>
                <p className="mt-1 text-[12px] font-bold leading-snug">
                  {avgScore >= 78
                    ? 'Wilayah didominasi lahan S1 — sangat sesuai untuk komoditas utama.'
                    : avgScore >= 62
                      ? 'Wilayah dominan S2–S3 — perlu pengelolaan air dan pilihan komoditas adaptif.'
                      : 'Wilayah marginal — prioritaskan tanaman toleran kekeringan.'}
                </p>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-brand-100">{metricText}</p>
                <p className="mt-1 text-[10px] font-semibold text-brand-200">Periode: {periodLabel}</p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader
          title="Ringkasan per Kecamatan"
          subtitle="Klik baris untuk memfokuskan peta pada wilayah tersebut"
          action={
            <span className="hidden items-center gap-1 text-[10.5px] text-ink-500 sm:flex">
              <Info className="h-3 w-3" /> Prediksi model · uji 2025–2026
            </span>
          }
          className="pb-2.5"
        />
        <div className="overflow-x-auto px-3.5 pb-3.5">
          <table className="w-full min-w-full border-collapse text-[11px] sm:min-w-[760px]">
            <thead>
              <tr className="bg-[#f6f9f7] text-[10px] uppercase tracking-wide text-ink-500">
                <th className="rounded-l-md py-2 pl-2.5 text-left font-semibold">Kecamatan</th>
                <th className="hidden py-2 text-left font-semibold sm:table-cell">Kelas dominan</th>
                <th className="py-2 text-right font-semibold">Skor</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">Luas (ha)</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">S1</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">S2</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">S3</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">N</th>
                <th className="rounded-r-md py-2 pl-3 pr-2.5 text-left font-semibold">Rekomendasi</th>
              </tr>
            </thead>
            <tbody>
              {districtRows.map((row) => (
                <tr
                  key={row.name}
                  onClick={() => focusDistrict(row.name)}
                  className="cursor-pointer border-b border-[#f1f5f2] transition-colors last:border-0 hover:bg-brand-50/50"
                >
                  <td className="py-2 pl-2.5">
                    <span className="flex items-center gap-1.5 font-semibold text-ink-900">
                      <MapPin className="h-3 w-3 text-brand-500" /> {row.name}
                    </span>
                  </td>
                  <td className="hidden py-2 sm:table-cell">
                    <ClassBadge kelas={row.kelas} short />
                  </td>
                  <td className="py-2 text-right font-bold text-ink-900">{row.skor}</td>
                  <td className="hidden py-2 text-right text-ink-700 sm:table-cell">{formatNumber(row.luas)}</td>
                  <td className="hidden py-2 text-right text-ink-500 sm:table-cell">{formatNumber(Math.round(row.counts.S1))}</td>
                  <td className="hidden py-2 text-right text-ink-500 sm:table-cell">{formatNumber(Math.round(row.counts.S2))}</td>
                  <td className="hidden py-2 text-right text-ink-500 sm:table-cell">{formatNumber(Math.round(row.counts.S3))}</td>
                  <td className="hidden py-2 text-right text-ink-500 sm:table-cell">{formatNumber(Math.round(row.counts.N))}</td>
                  <td className="py-2 pl-3 pr-2.5">
                    <span className="flex items-center gap-1 text-ink-700">
                      <Sprout className="h-3 w-3 text-brand-500" /> {CROPS[row.bestCrop].name}
                      <ClassBadge kelas={row.cropKelas} short className="ml-1" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
