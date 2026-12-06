import { useMemo, useState } from 'react'
import {
  Bell,
  BatteryMedium,
  BrainCircuit,
  Cpu,
  Database,
  Info,
  MapPin,
  RotateCcw,
  Save,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  User,
  Users,
  Wifi,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { Badge, Card, CardHeader, Progress, Switch } from '../components/ui.jsx'
import { ML_COMPARISON, ML_IMPORTANCE, ML_METRICS, ML_MODEL } from '../data/mock.js'
import { CLASS_META, cn } from '../lib/utils.js'
import { toast } from '../lib/toast.js'

const TABS = [
  { key: 'profil', label: 'Profil Pengguna', icon: User },
  { key: 'notifikasi', label: 'Notifikasi', icon: Bell },
  { key: 'ambang', label: 'Ambang Batas', icon: SlidersHorizontal },
  { key: 'perangkat', label: 'Perangkat IoT', icon: Cpu },
  { key: 'model', label: 'Model Machine Learning', icon: BrainCircuit },
  { key: 'tentang', label: 'Tentang SIGAP', icon: Info },
]

const NOTIF_CHANNELS = [
  { key: 'email', label: 'Email' },
  { key: 'push', label: 'Push browser' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'criticalOnly', label: 'Peringatan kritis' },
]

const TEAM = [
  { name: 'I Nyoman Kesava Mas Dhananjaya Rangkan', role: 'Ketua — data & machine learning, WebGIS' },
  { name: 'Ni Kadek Tania Alyana', role: 'Anggota — pengumpulan data, perangkat IoT' },
  { name: 'Diah Putu Raveina Laksmi', role: 'Anggota — analisis spasial, pengujian WebGIS' },
]

const fmt = (value, digits = 3) =>
  value == null || Number.isNaN(value)
    ? '—'
    : Number(value).toLocaleString('id-ID', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })

const shortRows = Object.entries(ML_METRICS.short)
  .map(([h, row]) => ({ h: Number(h), ...row }))
  .sort((a, b) => a.h - b.h)

const FEATURE_LABELS = {
  z_now: 'Anomali tanah saat ini',
  z_lag1: 'Anomali H-1',
  z_lag7: 'Anomali H-7',
  z_lag30: 'Anomali 30 hari',
  z_lag90: 'Anomali 90 hari',
  z_mean7: 'Anomali rata-rata 7 hr',
  z_mean30: 'Anomali rata-rata 30 hr',
  z_mean90: 'Anomali rata-rata 90 hr',
  oni: 'ONI (ENSO)',
  oni_lag30: 'ONI lag 1 bulan',
  oni_lag90: 'ONI lag 3 bulan',
  oni_lag180: 'ONI lag 6 bulan',
  oni_lag365: 'ONI lag 12 bulan',
  sm0_now: 'Kelembapan 0–7 cm',
  sm0_lag1: 'Kelembapan 0–7 H-1',
  sm0_mean7: 'Kelembapan rata-rata 7 hr',
  sm0_mean30: 'Kelembapan rata-rata 30 hr',
  sm0_mean90: 'Kelembapan rata-rata 90 hr',
  sm7_now: 'Kelembapan 7–28 cm',
  sm28_now: 'Kelembapan 28–100 cm',
  precip_sum90: 'Hujan kumulatif 90 hr',
  precip_sum180: 'Hujan kumulatif 180 hr',
  precip_anom30: 'Anomali hujan 30 hr',
  anom3_lag1: 'Anomali hujan 3 bulan',
  anom6_lag1: 'Anomali hujan 6 bulan',
  anom12_lag1: 'Anomali hujan 12 bulan',
  doy_sin: 'Musim (sin)',
  doy_cos: 'Musim (cos)',
  doy2_sin: 'Musim (sin 2×)',
  doy2_cos: 'Musim (cos 2×)',
  dry_days_30: 'Hari kering 30 hr',
  elev: 'Elevasi',
  lat: 'Lintang',
  lon: 'Bujur',
  tmean_mean30: 'Suhu rata-rata 30 hr',
  water_balance30: 'Neraca air 30 hr',
}

const featureLabel = (key) => FEATURE_LABELS[key] || key

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10.5px] font-semibold text-ink-700">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[10px] text-ink-500">{hint}</span> : null}
    </label>
  )
}

const inputClass =
  'w-full rounded-lg border border-[#e2ece6] bg-white px-2.5 py-2 text-[11px] text-ink-900 outline-none transition-colors placeholder:text-ink-500/70 focus:border-brand-400 focus:ring-2 focus:ring-brand-100'

function SaveBar({ onSave, onReset }) {
  return (
    <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#eef3ef] pt-3">
      <button
        type="button"
        onClick={onReset}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2ece6] px-3 py-1.5 text-[11px] font-semibold text-ink-700 hover:bg-slate-50"
      >
        <RotateCcw className="h-3 w-3" /> Batalkan
      </button>
      <button
        type="button"
        onClick={onSave}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-brand-800"
      >
        <Save className="h-3 w-3" /> Simpan perubahan
      </button>
    </div>
  )
}

export default function Pengaturan() {
  const { settings, updateSettings, sensors, resetDemo } = useApp()
  const [tab, setTab] = useState('profil')
  const [draft, setDraft] = useState(settings)

  const initials = useMemo(() => {
    const parts = draft.profile.name.split(' ').filter(Boolean)
    return ((parts[0]?.[0] || 'P') + (parts[1]?.[0] || '')).toUpperCase()
  }, [draft.profile.name])

  const patch = (key, value) =>
    setDraft((prev) => ({
      ...prev,
      [key]: typeof value === 'object' && value !== null ? { ...prev[key], ...value } : value,
    }))

  const save = () => {
    if (draft.thresholds.moistureMin >= draft.thresholds.moistureMax) {
      toast({ title: 'Ambang tidak valid', message: 'Batas bawah kelembapan harus lebih kecil dari batas atas.', type: 'warning' })
      return
    }
    if (draft.thresholds.phMin >= draft.thresholds.phMax) {
      toast({ title: 'Ambang pH tidak valid', message: 'pH minimum harus lebih kecil dari pH maksimum.', type: 'warning' })
      return
    }
    updateSettings(draft)
    toast({ title: 'Pengaturan disimpan', message: 'Perubahan berlaku pada simulasi dan notifikasi.', type: 'success' })
  }

  const resetDraft = () => {
    setDraft(settings)
    toast({ title: 'Perubahan dibatalkan', message: 'Formulir kembali ke pengaturan tersimpan.', type: 'info' })
  }

  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-ink-900">Pengaturan</h1>
        <p className="mt-0.5 text-[11px] text-ink-500">Kelola profil, notifikasi, ambang batas, dan perangkat SIGAP</p>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="h-fit min-w-0 p-2 xl:col-span-3">
          <div className="flex min-w-0 gap-1 overflow-x-auto xl:flex-col">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold transition-colors',
                  tab === t.key
                    ? 'bg-brand-100/70 text-brand-800'
                    : 'text-ink-500 hover:bg-brand-50 hover:text-brand-700',
                )}
              >
                <t.icon className={cn('h-3.5 w-3.5', tab === t.key ? 'text-brand-600' : 'text-ink-500')} />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 hidden rounded-lg bg-[#f7faf8] p-2.5 xl:block">
            <p className="flex items-center gap-1 text-[10px] font-bold text-ink-700">
              <ShieldCheck className="h-3 w-3 text-brand-600" /> Prototipe lokal
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-ink-500">
              Pengaturan disimpan di memori sesi. Hubungkan API untuk penyimpanan permanen.
            </p>
          </div>
        </Card>

        <Card className="xl:col-span-9">
          <div className="border-b border-[#eef3ef] px-4 py-3">
            <h2 className="text-[13px] font-bold text-ink-900">{TABS.find((t) => t.key === tab)?.label}</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-500">
              {tab === 'profil' && 'Informasi akun yang tampil pada dasbor dan laporan.'}
              {tab === 'notifikasi' && 'Pilih kanal peringatan yang ingin diterima.'}
              {tab === 'ambang' && 'Batas kritis untuk memicu notifikasi otomatis.'}
              {tab === 'perangkat' && 'Status dan konfigurasi lima node sensor lapangan.'}
              {tab === 'model' && 'Arsitektur, evaluasi uji, dan keterbatasan model prediksi kekeringan.'}
              {tab === 'tentang' && 'Informasi sistem, tim, dan sumber data.'}
            </p>
          </div>

          <div className="p-4">
            {tab === 'profil' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-xl bg-[#f7faf8] p-3">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-brand-100 text-[16px] font-extrabold text-brand-700">
                    {initials}
                  </span>
                  <div>
                    <p className="text-[12px] font-bold text-ink-900">{draft.profile.name}</p>
                    <p className="text-[10.5px] text-ink-500">{draft.profile.role}</p>
                    <Badge tone="green" className="mt-1">
                      Akun demo
                    </Badge>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Nama lengkap">
                    <input
                      className={inputClass}
                      value={draft.profile.name}
                      onChange={(e) => patch('profile', { name: e.target.value })}
                    />
                  </Field>
                  <Field label="Peran">
                    <select
                      className={inputClass}
                      value={draft.profile.role}
                      onChange={(e) => patch('profile', { role: e.target.value })}
                    >
                      <option>Penyuluh Pertanian</option>
                      <option>Petani / Subak</option>
                      <option>Peneliti</option>
                      <option>Pemerintah Daerah</option>
                    </select>
                  </Field>
                  <Field label="Email">
                    <input
                      type="email"
                      className={inputClass}
                      value={draft.profile.email}
                      onChange={(e) => patch('profile', { email: e.target.value })}
                    />
                  </Field>
                  <Field label="Wilayah kerja">
                    <input
                      className={inputClass}
                      value={draft.profile.wilayah}
                      onChange={(e) => patch('profile', { wilayah: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="flex items-start gap-2 rounded-lg bg-blue-50/70 px-2.5 py-2">
                  <Info className="mt-0.5 h-3 w-3 shrink-0 text-blue-600" />
                  <p className="text-[10px] leading-relaxed text-ink-500">
                    Profil ini hanya tersimpan selama sesi prototype berjalan.
                  </p>
                </div>
                <SaveBar onSave={save} onReset={resetDraft} />
              </div>
            ) : null}

            {tab === 'notifikasi' ? (
              <div className="space-y-2">
                {[
                  { key: 'email', label: 'Email', desc: 'Ringkasan harian dan peringatan kritis ke email.', icon: Bell },
                  { key: 'push', label: 'Push browser', desc: 'Notifikasi langsung saat ambang terlampaui.', icon: Wifi },
                  { key: 'whatsapp', label: 'WhatsApp', desc: 'Kirim peringatan ke nomor penyuluh (simulasi).', icon: Signal },
                  { key: 'criticalOnly', label: 'Hanya peringatan kritis', desc: 'Abaikan pembaruan rutin dan info.', icon: ShieldCheck },
                ].map((row) => (
                  <div key={row.key} className="flex items-center gap-3 rounded-lg border border-[#eef3ef] px-3 py-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                      <row.icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-ink-900">{row.label}</p>
                      <p className="text-[10px] text-ink-500">{row.desc}</p>
                    </div>
                    <Switch
                      checked={draft.notifications[row.key]}
                      onChange={(v) => patch('notifications', { [row.key]: v })}
                      label={row.label}
                    />
                  </div>
                ))}
                <div className="mt-2 flex items-center gap-2 rounded-lg bg-[#f7faf8] px-2.5 py-2">
                  <Bell className="h-3.5 w-3.5 text-brand-600" />
                  <p className="text-[10px] text-ink-500">
                    Notifikasi contoh akan muncul saat simulasi sensor melewati ambang batas.
                  </p>
                </div>
                <SaveBar onSave={save} onReset={resetDraft} />
              </div>
            ) : null}

            {tab === 'ambang' ? (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Kelembapan tanah minimum (%)" hint="Peringatan dikirim bila kadar air di bawah nilai ini.">
                    <input
                      type="number"
                      className={inputClass}
                      value={draft.thresholds.moistureMin}
                      onChange={(e) => patch('thresholds', { moistureMin: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Kelembapan tanah maksimum (%)">
                    <input
                      type="number"
                      className={inputClass}
                      value={draft.thresholds.moistureMax}
                      onChange={(e) => patch('thresholds', { moistureMax: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="pH minimum">
                    <input
                      type="number"
                      step="0.1"
                      className={inputClass}
                      value={draft.thresholds.phMin}
                      onChange={(e) => patch('thresholds', { phMin: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="pH maksimum">
                    <input
                      type="number"
                      step="0.1"
                      className={inputClass}
                      value={draft.thresholds.phMax}
                      onChange={(e) => patch('thresholds', { phMax: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Baterai minimum (%)">
                    <input
                      type="number"
                      className={inputClass}
                      value={draft.thresholds.batteryMin}
                      onChange={(e) => patch('thresholds', { batteryMin: Number(e.target.value) })}
                    />
                  </Field>
                </div>
                <div className="rounded-lg bg-amber-50/70 px-2.5 py-2">
                  <p className="text-[10px] leading-relaxed text-ink-700">
                    Ambang ini dipakai bersama oleh halaman Monitoring IoT dan simulasi notifikasi. Nilai saat ini:
                    kelembapan {settings.thresholds.moistureMin}%, pH {settings.thresholds.phMin}–{settings.thresholds.phMax},
                    baterai {settings.thresholds.batteryMin}%.
                  </p>
                </div>
                <SaveBar onSave={save} onReset={resetDraft} />
              </div>
            ) : null}

            {tab === 'perangkat' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-lg bg-brand-50 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-brand-800">
                    <Cpu className="h-3.5 w-3.5" /> {sensors.length} perangkat terdaftar
                  </p>
                  <Badge tone="green" dot>
                    {sensors.filter((s) => s.status === 'online').length} online
                  </Badge>
                </div>
                {sensors.map((s) => (
                  <div key={s.id} className="rounded-lg border border-[#eef3ef] px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold text-ink-900">
                          {s.id} · {s.name}
                        </p>
                        <p className="flex items-center gap-1 text-[10px] text-ink-500">
                          <MapPin className="h-2.5 w-2.5" /> {s.location} · {s.kecamatan}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-ink-500">
                        <span className="flex items-center gap-1">
                          <BatteryMedium className="h-3 w-3" /> {s.battery}%
                        </span>
                        <span className="flex items-center gap-1">
                          <Signal className="h-3 w-3" /> {s.signal}%
                        </span>
                        <Badge tone={s.status === 'online' ? 'green' : 'gray'} dot>
                          {s.status === 'online' ? 'Online' : 'Offline'}
                        </Badge>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <Progress value={s.battery} color={s.battery < 60 ? '#f2c94c' : '#2f9e44'} height={4} className="flex-1" />
                      <button
                        type="button"
                        onClick={() =>
                          toast({
                            title: 'Kalibrasi dijadwalkan',
                            message: `${s.id} akan dikalibrasi pada kunjungan berikutnya.`,
                            type: 'info',
                          })
                        }
                        className="rounded-md border border-[#e2ece6] px-2 py-1 text-[10px] font-semibold text-ink-700 hover:bg-brand-50"
                      >
                        Kalibrasi
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex items-center gap-2 rounded-lg bg-[#f7faf8] px-2.5 py-2">
                  <Wifi className="h-3.5 w-3.5 text-brand-600" />
                  <p className="text-[10px] text-ink-500">Data dikirim tiap 30 detik melalui LoRaWAN ke server SIGAP.</p>
                </div>
              </div>
            ) : null}

            {tab === 'model' ? (
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: 'Algoritma', value: ML_MODEL.name, sub: 'XGBoost harian · Ridge bulanan' },
                    { label: 'Target prediksi', value: 'Kelembapan tanah', sub: ML_MODEL.target },
                    {
                      label: 'Total sampel',
                      value: `${Math.round(ML_MODEL.samples / 1000)} rb`,
                      sub: `${ML_MODEL.points} titik · ${ML_MODEL.features} fitur`,
                    },
                    {
                      label: 'Skema evaluasi',
                      value: 'Uji 2025–2026',
                      sub: `Latih ${ML_MODEL.training} · validasi ${ML_MODEL.validation}`,
                    },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-[#f7faf8] px-3 py-2.5">
                      <p className="text-[10px] font-medium text-ink-500">{item.label}</p>
                      <p className="mt-0.5 text-[13px] font-extrabold tracking-[-0.01em] text-ink-900">{item.value}</p>
                      <p className="mt-0.5 text-[9.5px] leading-snug text-ink-500">{item.sub}</p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { label: 'R² rata-rata 7 hari', value: fmt(ML_METRICS.avg_7d_r2, 3), note: 'H+1 sampai H+7' },
                    { label: 'R² horizon 3 bulan', value: fmt(ML_METRICS.medium['90'].r2, 3), note: 'Ridge, uji 2025–2026' },
                    {
                      label: 'Akurasi kelas 3 bulan',
                      value: fmt(ML_METRICS.medium['90'].accuracy, 3),
                      note: 'Normal / Watch / Alert / Danger',
                    },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-[#eef3ef] px-3 py-2.5">
                      <p className="text-[10px] font-medium text-ink-500">{item.label}</p>
                      <p className="mt-0.5 text-[18px] font-extrabold tracking-[-0.02em] text-brand-700">{item.value}</p>
                      <p className="text-[9.5px] text-ink-500">{item.note}</p>
                    </div>
                  ))}
                </div>

                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold text-ink-900">
                    <BrainCircuit className="h-3.5 w-3.5 text-brand-600" /> Metrik per horizon 7 hari (XGBoost residual)
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[10.5px]">
                      <thead>
                        <tr className="bg-[#f6f9f7] text-[9.5px] uppercase tracking-wide text-ink-500">
                          <th className="rounded-l-md py-1.5 pl-2.5 text-left font-semibold">Horizon</th>
                          <th className="py-1.5 text-right font-semibold">R²</th>
                          <th className="py-1.5 text-right font-semibold">RMSE</th>
                          <th className="py-1.5 text-right font-semibold">MAE</th>
                          <th className="rounded-r-md py-1.5 pr-2.5 text-right font-semibold">Akurasi kelas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shortRows.map((row) => (
                          <tr key={row.h} className="border-b border-[#f1f5f2] last:border-0">
                            <td className="py-1.5 pl-2.5 font-semibold text-ink-900">H+{row.h}</td>
                            <td className="py-1.5 text-right text-ink-700">{fmt(row.r2)}</td>
                            <td className="py-1.5 text-right text-ink-700">{fmt(row.rmse, 4)}</td>
                            <td className="py-1.5 text-right text-ink-700">{fmt(row.mae, 4)}</td>
                            <td className="py-1.5 pr-2.5 text-right text-ink-700">{fmt(row.accuracy)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10.5px] font-bold text-ink-900">Perbandingan algoritma (data uji 2025–2026)</p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] border-collapse text-[10.5px]">
                      <thead>
                        <tr className="bg-[#f6f9f7] text-[9.5px] uppercase tracking-wide text-ink-500">
                          <th className="rounded-l-md py-1.5 pl-2.5 text-left font-semibold">Horizon</th>
                          <th className="py-1.5 text-left font-semibold">Algoritma</th>
                          <th className="py-1.5 text-right font-semibold">R²</th>
                          <th className="py-1.5 text-right font-semibold">RMSE</th>
                          <th className="rounded-r-md py-1.5 pr-2.5 text-right font-semibold">MAE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ML_COMPARISON.map((row) => {
                          const best = row.r2 === Math.max(...ML_COMPARISON.filter((r) => r.horizon === row.horizon).map((r) => r.r2))
                          return (
                            <tr key={`${row.horizon}-${row.algorithm}`} className="border-b border-[#f1f5f2] last:border-0">
                              <td className="py-1.5 pl-2.5 text-ink-500">{row.horizon}</td>
                              <td className={cn('py-1.5', best ? 'font-bold text-brand-700' : 'text-ink-700')}>
                                {row.algorithm}
                                {best ? ' ★' : ''}
                              </td>
                              <td className="py-1.5 text-right text-ink-700">{fmt(row.r2)}</td>
                              <td className="py-1.5 text-right text-ink-700">{fmt(row.rmse, 4)}</td>
                              <td className="py-1.5 pr-2.5 text-right text-ink-700">{fmt(row.mae, 4)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-[10.5px] font-bold text-ink-900">Fitur terpenting — 7 hari (gain)</p>
                    <div className="space-y-1">
                      {ML_IMPORTANCE.short.slice(0, 8).map((item) => (
                        <div key={item.feature} className="flex items-center gap-2">
                          <span
                            className="w-[132px] shrink-0 truncate text-[10px] font-medium text-ink-700"
                            title={item.feature}
                          >
                            {featureLabel(item.feature)}
                          </span>
                          <Progress
                            value={(item.value / ML_IMPORTANCE.short[0].value) * 100}
                            color={CLASS_META.S1.color}
                            className="flex-1"
                            height={5}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-[10.5px] font-bold text-ink-900">Fitur terpenting — 3 bulan (koefisien)</p>
                    <div className="space-y-1">
                      {ML_IMPORTANCE.medium.slice(0, 8).map((item) => {
                        const max = Math.max(...ML_IMPORTANCE.medium.map((m) => Math.abs(m.value)))
                        const positive = item.value >= 0
                        return (
                          <div key={item.feature} className="flex items-center gap-2">
                            <span
                              className="w-[132px] shrink-0 truncate text-[10px] font-medium text-ink-700"
                              title={item.feature}
                            >
                              {featureLabel(item.feature)}
                            </span>
                            <Progress
                              value={(Math.abs(item.value) / max) * 100}
                              color={positive ? CLASS_META.S1.color : CLASS_META.N.color}
                              className="flex-1"
                              height={5}
                            />
                            <span
                              className={cn(
                                'w-9 text-right text-[9px] font-semibold',
                                positive ? 'text-brand-700' : 'text-red-500',
                              )}
                            >
                              {positive ? '+' : '−'}
                              {fmt(Math.abs(item.value), 2)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-amber-50/70 px-2.5 py-2">
                  <p className="text-[10px] font-semibold text-ink-900">Keterbatasan yang dinyatakan terbuka</p>
                  <ul className="mt-1 space-y-0.5 text-[10px] leading-relaxed text-ink-700">
                    {ML_MODEL.limitations.map((text) => (
                      <li key={text}>• {text}</li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-start gap-2 rounded-lg bg-[#f7faf8] px-2.5 py-2">
                  <Info className="mt-0.5 h-3 w-3 shrink-0 text-brand-600" />
                  <p className="text-[10px] leading-relaxed text-ink-500">
                    Model dilatih offline di Python (scikit-learn, XGBoost) dari data ERA5-Land/Open-Meteo dan NOAA
                    ONI, lalu hasil inferensi 103 zona dibundel ke <code>src/data/ml.js</code>. Jalankan{' '}
                    <code>py -3 scripts/ml/train.py</code> untuk melatih ulang.
                  </p>
                </div>
              </div>
            ) : null}

            {tab === 'tentang' ? (
              <div className="space-y-3">
                <div className="flex items-start gap-3 rounded-xl bg-gradient-to-br from-brand-700 to-brand-800 p-3.5 text-white">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15">
                    <SproutMark />
                  </span>
                  <div>
                    <p className="text-[13px] font-extrabold">SIGAP</p>
                    <p className="text-[10.5px] leading-relaxed text-brand-100">
                      Sistem Informasi Geospasial untuk Analisis Kondisi Lahan dan Kesesuaian Tanam — Kabupaten
                      Tabanan, Bali.
                    </p>
                    <p className="mt-1.5 text-[9.5px] text-brand-200">Prototipe v0.3 · PKM-KC 2026</p>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold text-ink-900">
                    <Users className="h-3.5 w-3.5 text-brand-600" /> Tim pengusul
                  </p>
                  <div className="space-y-1.5">
                    {TEAM.map((t) => (
                      <div key={t.name} className="rounded-lg border border-[#eef3ef] px-2.5 py-2">
                        <p className="text-[11px] font-semibold text-ink-900">{t.name}</p>
                        <p className="text-[10px] text-ink-500">{t.role}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold text-ink-900">
                    <Database className="h-3.5 w-3.5 text-brand-600" /> Sumber data
                  </p>
                  <ul className="space-y-1 text-[10.5px] leading-relaxed text-ink-500">
                    <li>• Iklim & kelembapan tanah: Open-Meteo Archive (ERA5 / ERA5-Land), 15 titik, 2015–2026.</li>
                    <li>• ENSO: NOAA PSL Oceanic Niño Index (ONI).</li>
                    <li>• Batas administrasi: geoBoundaries (BPS, WFP, OCHA) — CC BY 3.0 IGO.</li>
                    <li>• Peta dasar: Esri World Imagery dan OpenStreetMap/CARTO.</li>
                    <li>• Sensor IoT: 5 node (kelembapan, pH, suhu tanah & udara) masih disimulasikan.</li>
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f7faf8] px-3 py-2.5">
                  <div>
                    <p className="text-[10.5px] font-semibold text-ink-900">Reset data demo</p>
                    <p className="text-[10px] text-ink-500">Kembalikan sensor, riwayat, dan pengaturan ke kondisi awal.</p>
                  </div>
                  <button
                    type="button"
                    onClick={resetDemo}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-red-600 hover:bg-red-50"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader
            title="Ringkasan Konfigurasi"
            subtitle="Nilai yang saat ini dipakai oleh simulasi dan notifikasi"
          />
          <div className="grid gap-3 px-4 pb-4 lg:grid-cols-[1.35fr_1fr]">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  label: 'Notifikasi aktif',
                  value: `${Object.values(settings.notifications).filter(Boolean).length}/4`,
                  sub: 'kanal peringatan',
                },
                {
                  label: 'Ambang kelembapan',
                  value: `${settings.thresholds.moistureMin}–${settings.thresholds.moistureMax}%`,
                  sub: 'batas kritis',
                },
                {
                  label: 'Rentang pH',
                  value: `${settings.thresholds.phMin}–${settings.thresholds.phMax}`,
                  sub: 'tanah optimal',
                },
                {
                  label: 'Perangkat online',
                  value: `${sensors.filter((s) => s.status === 'online').length}/${sensors.length}`,
                  sub: 'node sensor',
                },
              ].map((item) => (
                <div key={item.label} className="rounded-xl bg-[#f7faf8] px-3 py-2.5">
                  <p className="text-[10.5px] font-medium text-ink-500">{item.label}</p>
                  <p className="mt-0.5 text-[15px] font-extrabold tracking-[-0.02em] text-ink-900">{item.value}</p>
                  <p className="text-[9.5px] text-ink-500">{item.sub}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[#eef3ef] px-3 py-2.5">
              <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-500">Kanal notifikasi</p>
              <div className="mt-1.5 space-y-1.5">
                {NOTIF_CHANNELS.map((channel) => {
                  const active = settings.notifications[channel.key]
                  return (
                    <div key={channel.key} className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-ink-700">{channel.label}</span>
                      <Badge tone={active ? 'green' : 'gray'}>{active ? 'Aktif' : 'Nonaktif'}</Badge>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader title="Catatan Prototipe" subtitle="Batasan yang perlu diketahui" />
          <div className="space-y-2 px-4 pb-4">
            {[
              { icon: ShieldCheck, text: 'Pengaturan hanya tersimpan selama sesi berjalan; reload mengembalikan nilai awal.' },
              { icon: SlidersHorizontal, text: 'Ambang batas langsung memengaruhi Monitoring IoT dan simulasi notifikasi.' },
              { icon: RotateCcw, text: 'Reset data demo tersedia pada tab Tentang SIGAP.' },
            ].map((note) => (
              <div key={note.text} className="flex gap-2.5 rounded-lg bg-[#f7faf8] px-2.5 py-2">
                <note.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                <p className="text-[10.5px] leading-relaxed text-ink-500">{note.text}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

function SproutMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden="true">
      <path d="M16 6c-5 3.2-7.6 6.4-7.6 10.7a7.6 7.6 0 0 0 15.2 0C23.6 12.4 21 9.2 16 6Z" fill="#b4e1c3" />
      <path d="M16 12v12M16 17l3.5-3M16 21l-3.5-3" stroke="#175d39" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  )
}
