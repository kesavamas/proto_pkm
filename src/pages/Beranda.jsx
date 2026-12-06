import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  CloudSun,
  Droplets,
  FlaskConical,
  Leaf,
  PackageCheck,
  Satellite,
  Sprout,
  Sun,
  Thermometer,
  Wheat,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useApp } from '../context/AppContext.jsx'
import { useGeoData } from '../hooks/useGeoData.js'
import {
  CROP_RECOMMENDATIONS,
  ML_METRICS,
  PREDICTION_7D,
  PREDICTION_SUMMARY,
  SUMMARY,
} from '../data/mock.js'
import MapView from '../components/MapView.jsx'
import { Badge, Card, CardHeader, ClassBadge, IconTile, Segmented } from '../components/ui.jsx'
import { CLASS_META, CLASS_ORDER, CROPS, cn, formatDateId, formatTimeId } from '../lib/utils.js'

const SUMMARY_ICONS = [Sprout, CalendarDays, CloudSun]
const PREDICTION_ICONS = {
  leaf: Leaf,
  calendar: CalendarCheck,
  harvest: PackageCheck,
  chart: BarChart3,
}

const METRICS = [
  { key: 'moisture', label: 'Kelembapan Tanah', icon: Droplets, unit: '%', color: 'text-blue-500' },
  { key: 'ph', label: 'pH Tanah', icon: FlaskConical, unit: '', color: 'text-brand-600' },
  { key: 'soilTemp', label: 'Suhu Tanah', icon: Thermometer, unit: '°C', color: 'text-orange-500' },
  { key: 'airTemp', label: 'Suhu Udara', icon: Sun, unit: '°C', color: 'text-amber-500' },
]

function SummaryCard({ index, label, value, badge, desc }) {
  const Icon = SUMMARY_ICONS[index]
  return (
    <Card className="flex items-start gap-3 p-3.5">
      <IconTile icon={Icon} tone={index === 2 ? 'blue' : 'green'} className="h-10 w-10" />
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-ink-500">{label}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <p className="text-[17px] font-extrabold leading-tight tracking-[-0.02em] text-ink-900">{value}</p>
          {badge ? <Badge tone="green">{badge}</Badge> : null}
        </div>
        <p className="mt-1 text-[10.5px] leading-snug text-ink-500">{desc}</p>
      </div>
    </Card>
  )
}

function CustomLegend() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pb-3">
      {CLASS_ORDER.map((k) => (
        <span key={k} className="flex items-center gap-1.5 text-[10.5px] font-medium text-ink-500">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CLASS_META[k].color }} />
          {k} ({k === 'S1' ? 'Sangat Sesuai' : k === 'S2' ? 'Sesuai' : k === 'S3' ? 'Marginal' : 'Tidak Sesuai'})
        </span>
      ))}
    </div>
  )
}

export default function Beranda() {
  const { sensors, clock, lastUpdate } = useApp()
  const { data } = useGeoData()
  const [basemap, setBasemap] = useState('satelit')
  const [selectedZone, setSelectedZone] = useState(null)
  const sensor = sensors[0]

  const metrics = [
    { ...METRICS[0], value: sensor ? Math.round(sensor.moisture) : 32 },
    { ...METRICS[1], value: sensor ? Number(sensor.ph).toFixed(1) : '6.5' },
    { ...METRICS[2], value: sensor ? Math.round(sensor.soilTemp) : 27 },
    { ...METRICS[3], value: sensor ? Math.round(sensor.airTemp) : 30 },
  ]

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard
          index={0}
          label="Kesesuaian Lahan"
          value={SUMMARY.kesesuaian.status}
          badge={`Kelas ${SUMMARY.kesesuaian.kelas}`}
          desc={SUMMARY.kesesuaian.desc}
        />
        <SummaryCard
          index={1}
          label="Rekomendasi Tanaman"
          value={SUMMARY.rekomendasi.periode}
          desc={SUMMARY.rekomendasi.desc}
        />
        <SummaryCard
          index={2}
          label="Prakiraan Cuaca (3 Bulan ke Depan)"
          value={`Curah hujan ${SUMMARY.cuaca.curahHujan}`}
          desc={`Suhu ${SUMMARY.cuaca.suhu} | Kelembapan ${SUMMARY.cuaca.kelembapan}`}
        />
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="flex flex-col overflow-hidden xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2.5 pt-3.5">
            <h3 className="text-[13px] font-bold tracking-[-0.01em] text-ink-900">
              Peta Kesesuaian Lahan – Kabupaten Tabanan
            </h3>
            <Segmented
              options={[
                { value: 'peta', label: 'Peta' },
                { value: 'satelit', label: 'Satelit' },
              ]}
              value={basemap}
              onChange={setBasemap}
            />
          </div>
          <div className="min-h-[380px] flex-1 px-3 pb-3">
            <MapView
              boundary={data?.boundary}
              districts={data?.districts}
              zones={data?.zones}
              sensors={sensors}
              basemap={basemap}
              showSensors={false}
              selectedZoneId={selectedZone?.id}
              onSelectZone={(zone) => setSelectedZone(zone)}
              className="h-full min-h-[380px]"
            />
          </div>
        </Card>

        <div className="flex flex-col gap-3 xl:col-span-4">
          <Card className="p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconTile icon={Leaf} tone="green" className="h-8 w-8" />
                <h3 className="text-[12.5px] font-bold text-ink-900">Kondisi Lahan (IoT)</h3>
              </div>
              <Badge tone="green" dot>
                Online
              </Badge>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {metrics.map((m) => (
                <div key={m.key} className="rounded-xl bg-[#f6f9f7] px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10.5px] font-medium text-ink-500">
                    <m.icon className={cn('h-3 w-3', m.color)} />
                    {m.label}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="text-[17px] font-extrabold tracking-[-0.02em] text-ink-900">{m.value}</span>
                    <span className="text-[10.5px] font-medium text-ink-500">{m.unit}</span>
                    <ArrowUpRight className="ml-auto h-3 w-3 text-emerald-500" />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-ink-500">
              Terakhir diperbarui: {formatDateId(clock, { short: true })}, {formatTimeId(lastUpdate)}
            </p>
          </Card>

          <Card className="group p-3.5 transition-colors hover:border-brand-200">
            <Link
              to="/kalender"
              className="flex w-full items-center justify-between"
              aria-label="Lihat kalender tanam"
            >
              <div className="flex items-center gap-2">
                <IconTile icon={Sprout} tone="lime" className="h-8 w-8" />
                <h3 className="text-[12.5px] font-bold text-ink-900">Status Tanaman</h3>
              </div>
              <ChevronRight className="h-4 w-4 text-ink-500 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </Link>
            <div className="mt-2.5 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-medium text-ink-500">Fase Pertumbuhan</p>
                <p className="mt-0.5 text-[12px] font-bold text-ink-900">Vegetatif (± 20 HST)</p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="text-[10px] text-ink-500">Kondisi</span>
                  <Badge tone="green">Baik</Badge>
                </div>
              </div>
              <img
                src={`${import.meta.env.BASE_URL}images/padi.png`}
                alt="Tanaman padi fase vegetatif"
                className="h-[52px] w-[72px] shrink-0 rounded-lg object-cover ring-1 ring-black/5"
              />
            </div>
          </Card>

          <Card className="flex-1">
            <CardHeader title="Ringkasan Prediksi" className="pb-1.5 pt-3.5" />
            <div className="space-y-0.5 px-3.5 pb-3">
              {PREDICTION_SUMMARY.map((item) => {
                const Icon = PREDICTION_ICONS[item.icon] || Leaf
                const tone = item.tone === 'blue' ? 'blue' : item.tone === 'amber' ? 'amber' : 'green'
                return (
                  <div key={item.label} className="flex items-center gap-2.5 rounded-lg py-1">
                    <span
                      className={cn(
                        'grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg',
                        tone === 'blue'
                          ? 'bg-blue-50 text-blue-600'
                          : tone === 'amber'
                            ? 'bg-amber-50 text-amber-600'
                            : 'bg-brand-50 text-brand-600',
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium text-ink-500">{item.label}</p>
                      <p className="truncate text-[11px] font-bold text-ink-900">{item.value}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader
            title="Prediksi Kesesuaian Lahan"
            subtitle="7 hari ke depan"
            action={<Badge tone="gray">R² rata-rata {ML_METRICS.avg_7d_r2.toFixed(2).replace('.', ',')}</Badge>}
            className="pb-1"
          />
          <div className="h-[190px] w-full px-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={PREDICTION_7D} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef3ef" />
                <XAxis
                  dataKey="hari"
                  tick={{ fontSize: 10, fill: '#64786c' }}
                  axisLine={false}
                  tickLine={false}
                  dy={4}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 10, fill: '#64786c' }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <ReTooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e6eee8',
                    fontSize: 11.5,
                    boxShadow: '0 12px 30px -12px rgba(16,35,26,.35)',
                  }}
                  labelStyle={{ fontWeight: 700, color: '#10231a' }}
                  formatter={(value, name) => [`${value}%`, name]}
                />
                {CLASS_ORDER.map((k) => (
                  <Line
                    key={k}
                    type="monotone"
                    dataKey={k}
                    stroke={CLASS_META[k].color}
                    strokeWidth={1.8}
                    dot={{ r: 2.2, strokeWidth: 0, fill: CLASS_META[k].color }}
                    activeDot={{ r: 4 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <CustomLegend />
        </Card>

        <Card className="overflow-hidden xl:col-span-5">
          <CardHeader
            title="Rekomendasi Tanaman"
            action={
              <Link
                to="/kalender"
                className="flex items-center gap-0.5 text-[10.5px] font-semibold text-brand-600 hover:text-brand-800"
              >
                Kalender <ChevronRight className="h-3 w-3" />
              </Link>
            }
            className="pb-2.5"
          />
          <div className="px-3.5 pb-3.5">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#f6f9f7] text-[10px] uppercase tracking-wide text-ink-500">
                  <th className="rounded-l-md py-2 pl-2.5 text-left font-semibold">Tanggal</th>
                  <th className="py-2 text-left font-semibold">Tanaman</th>
                  <th className="rounded-r-md py-2 pr-2.5 text-right font-semibold">Kesesuaian</th>
                </tr>
              </thead>
              <tbody>
                {CROP_RECOMMENDATIONS.map((row) => (
                  <tr key={row.tanggal} className="border-b border-[#f1f5f2] last:border-0">
                    <td className="py-2.5 pl-2.5 text-ink-700">{row.tanggal}</td>
                    <td className="py-2.5">
                      <span className="flex items-center gap-1.5 font-semibold text-ink-900">
                        <Wheat className="h-3 w-3 text-brand-500" />
                        {CROPS[row.crop].name}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2.5 text-right">
                      <ClassBadge kelas={row.kelas} short />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-brand-50/70 px-2.5 py-2">
              <Satellite className="mt-0.5 h-3 w-3 shrink-0 text-brand-600" />
              <p className="text-[10px] leading-relaxed text-ink-500">
                Prediksi dihasilkan model XGBoost + Ridge dari data iklim ERA5-Land dan ENSO (uji 2025–2026),
                digabungkan dengan karakteristik tanah. Pembacaan sensor IoT masih simulasi.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
