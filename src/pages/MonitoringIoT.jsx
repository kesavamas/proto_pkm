import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  BatteryMedium,
  Clock,
  Droplets,
  FlaskConical,
  MapPin,
  Radio,
  Signal,
  Sun,
  Thermometer,
  Wifi,
} from 'lucide-react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useApp } from '../context/AppContext.jsx'
import { useGeoData } from '../hooks/useGeoData.js'
import MapView from '../components/MapView.jsx'
import { Badge, Card, CardHeader, Progress, Switch } from '../components/ui.jsx'
import { cn, formatTimeId } from '../lib/utils.js'

function StatStrip({ icon: Icon, label, value, sub, tone = 'green' }) {
  const tones = {
    green: 'bg-brand-50 text-brand-600',
    blue: 'bg-blue-50 text-blue-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-500',
  }
  return (
    <Card className="flex items-center gap-2.5 p-3">
      <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', tones[tone])}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-medium text-ink-500">{label}</p>
        <p className="truncate text-[13px] font-extrabold leading-tight text-ink-900">{value}</p>
        {sub ? <p className="text-[9.5px] text-ink-500">{sub}</p> : null}
      </div>
    </Card>
  )
}

export default function MonitoringIoT() {
  const { sensors, history, live, setLive, lastUpdate, notifications, clock, settings } = useApp()
  const { data } = useGeoData()
  const [selectedId, setSelectedId] = useState(sensors[0]?.id || 'IOT-01')
  const [mapFocus, setMapFocus] = useState(null)

  const selected = sensors.find((s) => s.id === selectedId) || sensors[0]
  const series = (history[selected.id] || []).map((p) => ({
    ...p,
    label: formatTimeId(p.t),
  }))

  const avgMoisture = sensors.length
    ? sensors.reduce((acc, s) => acc + s.moisture, 0) / sensors.length
    : 0
  const warnings = useMemo(
    () => notifications.filter((n) => n.type === 'warning' || n.type === 'danger').slice(0, 6),
    [notifications],
  )
  const criticalCount = sensors.filter(
    (s) =>
      s.moisture < settings.thresholds.moistureMin ||
      s.ph < settings.thresholds.phMin ||
      s.ph > settings.thresholds.phMax,
  ).length
  const batteryLow = sensors.filter((s) => s.battery < settings.thresholds.batteryMin).length

  const selectSensor = (sensor) => {
    setSelectedId(sensor.id)
    setMapFocus([
      [sensor.lat - 0.025, sensor.lng - 0.03],
      [sensor.lat + 0.025, sensor.lng + 0.03],
    ])
  }

  const phColor = selected.ph < settings.thresholds.phMin || selected.ph > settings.thresholds.phMax ? '#f59e0b' : '#2f9e44'
  const batteryColor = selected.battery < 30 ? '#e05b4b' : selected.battery < 60 ? '#f2c94c' : '#2f9e44'

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-ink-900">Monitoring IoT</h1>
          <p className="mt-0.5 text-[11px] text-ink-500">
            Jaringan 5 sensor lapangan · data diperbarui {formatTimeId(lastUpdate)} WITA
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-[#e2ece6] bg-white px-3 py-1.5">
          <span className={cn('relative flex h-2 w-2', live && 'text-emerald-500')}>
            <span
              className={cn(
                'absolute inline-flex h-full w-full rounded-full opacity-60',
                live ? 'animate-ping bg-emerald-400' : 'bg-slate-400',
              )}
            />
            <span className={cn('relative inline-flex h-2 w-2 rounded-full', live ? 'bg-emerald-500' : 'bg-slate-400')} />
          </span>
          <span className="text-[11px] font-semibold text-ink-700">{live ? 'Realtime aktif' : 'Simulasi dijeda'}</span>
          <Switch checked={live} onChange={setLive} label="Simulasi realtime" />
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatStrip icon={Radio} label="Perangkat online" value={`${sensors.filter((s) => s.status === 'online').length}/5 sensor`} sub="Sinyal rata-rata 84%" />
        <StatStrip icon={Droplets} label="Rata-rata kelembapan" value={`${avgMoisture.toFixed(1)}%`} sub={`Ambang kritis ${settings.thresholds.moistureMin}%`} tone="blue" />
        <StatStrip
          icon={AlertTriangle}
          label="Peringatan aktif"
          value={`${warnings.length} peringatan`}
          sub={`${criticalCount} sensor kritis · ${batteryLow} baterai rendah`}
          tone="amber"
        />
        <StatStrip icon={Clock} label="Pembaruan terakhir" value={`${formatTimeId(lastUpdate)} WITA`} sub="Interval 4 detik (simulasi)" tone="green" />
      </div>

      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-5">
        {sensors.map((s) => {
          const active = s.id === selectedId
          const low = s.moisture < settings.thresholds.moistureMin
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => selectSensor(s)}
              aria-pressed={active}
              aria-label={`Pilih ${s.name} di ${s.location}`}
              className={cn(
                'rounded-xl border bg-white p-3 text-left shadow-card transition-all',
                active ? 'border-brand-400 ring-2 ring-brand-200' : 'border-[#e4ece7] hover:border-brand-200',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink-900">
                  <span
                    className={cn('h-1.5 w-1.5 rounded-full', s.status === 'online' ? 'bg-emerald-500' : 'bg-slate-400')}
                  />
                  {s.name}
                </span>
                <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[9px] font-bold text-brand-700">
                  {s.id}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-ink-500">
                <MapPin className="h-2.5 w-2.5" /> {s.location}
              </p>
              <div className="mt-2 flex items-end gap-1">
                <span className={cn('text-[24px] font-extrabold leading-none tracking-[-0.03em]', low ? 'text-amber-600' : 'text-ink-900')}>
                  {s.moisture}%
                </span>
                <span className="pb-0.5 text-[9.5px] text-ink-500">kelembapan</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between border-t border-[#f1f5f2] pt-1.5 text-[9.5px] text-ink-500">
                <span className="flex items-center gap-0.5">
                  <BatteryMedium className="h-2.5 w-2.5" /> {s.battery}%
                </span>
                <span className="flex items-center gap-0.5">
                  <Signal className="h-2.5 w-2.5" /> {s.signal}%
                </span>
                <span className="flex items-center gap-0.5">
                  <Thermometer className="h-2.5 w-2.5" /> {s.soilTemp}°
                </span>
              </div>
            </button>
          )
        })}
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader
            title={`Riwayat Sensor — ${selected.name} (${selected.location})`}
            subtitle="Kelembapan tanah dan suhu, pembacaan terakhir"
            action={<Badge tone="blue">Live</Badge>}
          />
          <div className="h-[250px] w-full px-2">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="moistureFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef3ef" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9.5, fill: '#64786c' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={28}
                  dy={4}
                />
                <YAxis
                  yAxisId="moisture"
                  domain={[0, 70]}
                  ticks={[0, 20, 40, 60]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 9.5, fill: '#64786c' }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <YAxis
                  yAxisId="temp"
                  orientation="right"
                  domain={[15, 45]}
                  ticks={[15, 25, 35, 45]}
                  tickFormatter={(v) => `${v}°`}
                  tick={{ fontSize: 9.5, fill: '#64786c' }}
                  axisLine={false}
                  tickLine={false}
                  width={34}
                />
                <ReTooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e6eee8',
                    fontSize: 11.5,
                    boxShadow: '0 12px 30px -12px rgba(16,35,26,.35)',
                  }}
                  formatter={(value, name) => {
                    if (name === 'Kelembapan') return [`${value}%`, name]
                    return [`${value} °C`, name]
                  }}
                />
                <ReferenceLine
                  yAxisId="moisture"
                  y={settings.thresholds.moistureMin}
                  stroke="#e05b4b"
                  strokeDasharray="4 3"
                  label={{ value: 'Ambang kritis', position: 'insideTopRight', fontSize: 9.5, fill: '#a33428' }}
                />
                <Area
                  yAxisId="moisture"
                  type="monotone"
                  dataKey="moisture"
                  name="Kelembapan"
                  stroke="#3b82f6"
                  strokeWidth={1.8}
                  fill="url(#moistureFill)"
                  dot={false}
                />
                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="soilTemp"
                  name="Suhu tanah"
                  stroke="#f59e0b"
                  strokeWidth={1.5}
                  dot={false}
                />
                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="airTemp"
                  name="Suhu udara"
                  stroke="#f2c94c"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pb-3 text-[10px] text-ink-500">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-4 rounded-full bg-blue-500" /> Kelembapan tanah (%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-4 rounded-full bg-amber-500" /> Suhu tanah (°C)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-4 rounded-full bg-[#f2c94c]" /> Suhu udara (°C)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dashed border-red-500" /> Ambang kritis
            </span>
          </div>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader title="Parameter Tanah" subtitle={`${selected.name} · ${selected.location}`} action={<Badge tone="green" dot>Online</Badge>} />
          <div className="space-y-3 px-4 pb-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-[10.5px] font-medium text-ink-500">
                  <FlaskConical className="h-3 w-3" /> pH Tanah
                </span>
                <span className="text-[13px] font-extrabold text-ink-900">{Number(selected.ph).toFixed(1)}</span>
              </div>
              <div className="relative mt-1.5 h-2 rounded-full bg-gradient-to-r from-red-400 via-emerald-400 to-blue-400">
                <span
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
                  style={{ left: `${(selected.ph / 14) * 100}%`, backgroundColor: phColor }}
                />
              </div>
              <div className="mt-0.5 flex justify-between text-[9px] text-ink-500">
                <span>0</span>
                <span>Optimal {settings.thresholds.phMin}–{settings.thresholds.phMax}</span>
                <span>14</span>
              </div>
            </div>

            {[
              { label: 'Kelembapan tanah', value: selected.moisture, max: 70, unit: '%', color: '#3b82f6', icon: Droplets },
              { label: 'Suhu tanah', value: selected.soilTemp, max: 45, unit: '°C', color: '#f59e0b', icon: Thermometer },
              { label: 'Suhu udara', value: selected.airTemp, max: 45, unit: '°C', color: '#f2c94c', icon: Sun },
              { label: 'Baterai', value: selected.battery, max: 100, unit: '%', color: batteryColor, icon: BatteryMedium },
              { label: 'Sinyal', value: selected.signal, max: 100, unit: '%', color: '#2f9e44', icon: Wifi },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[10.5px] font-medium text-ink-500">
                    <row.icon className="h-3 w-3" /> {row.label}
                  </span>
                  <span className="text-[11px] font-bold text-ink-900">
                    {row.value}
                    <span className="ml-0.5 text-[9.5px] font-medium text-ink-500">{row.unit}</span>
                  </span>
                </div>
                <Progress value={row.value} max={row.max} color={row.color} className="mt-1" height={5} />
              </div>
            ))}

            <div className="rounded-lg bg-[#f7faf8] p-2.5">
              <p className="text-[10px] leading-relaxed text-ink-500">
                Pembacaan sensor pada prototipe ini disimulasikan tiap 4 detik. Pada implementasi lapangan, data
                LoRaWAN akan dipakai untuk memvalidasi prediksi dan memperbarui model.
              </p>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="flex flex-col overflow-hidden xl:col-span-7">
          <CardHeader
            title="Sebaran Titik Sensor"
            subtitle="Klik penanda untuk memilih perangkat"
            action={<Badge tone="gray">5 titik</Badge>}
            className="pb-2"
          />
          <div className="flex-1 px-3 pb-3">
            <MapView
              boundary={data?.boundary}
              districts={data?.districts}
              zones={data?.zones}
              sensors={sensors}
              basemap="satelit"
              showZones={false}
              showDistricts
              showSensors
              showLabels
              selectedSensorId={selectedId}
              onSelectSensor={selectSensor}
              focusBounds={mapFocus}
              legend={false}
              className="h-[300px] xl:h-full xl:min-h-[300px]"
            />
          </div>
        </Card>

        <Card className="flex flex-col xl:col-span-5">
          <CardHeader
            title="Peringatan Terbaru"
            subtitle="Ambang batas kelembapan, pH, dan baterai"
            action={<Badge tone="red">{warnings.length} aktif</Badge>}
          />
          <div className="flex flex-1 flex-col space-y-2 px-4 pb-4">
            {warnings.length === 0 ? (
              <p className="rounded-lg bg-brand-50 px-3 py-4 text-center text-[11px] text-brand-700">
                Semua parameter dalam batas normal.
              </p>
            ) : (
              warnings.slice(0, 4).map((n) => (
                <div key={n.id} className="flex gap-2.5 rounded-lg border border-amber-100 bg-amber-50/60 p-2.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-bold text-ink-900">{n.title}</p>
                      <span className="shrink-0 text-[9.5px] text-ink-500">
                        {Math.max(1, Math.round((clock - n.at) / 60000))} m
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">{n.message}</p>
                  </div>
                </div>
              ))
            )}
            <div className="flex items-center gap-2 rounded-lg bg-[#f7faf8] px-2.5 py-2">
              <Activity className="h-3.5 w-3.5 text-brand-600" />
              <p className="text-[10px] leading-relaxed text-ink-500">
                Notifikasi otomatis dikirim ketika kadar air tanah melewati ambang kritis.
              </p>
            </div>

            <div className="mt-auto rounded-lg border border-[#eef3ef] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-500">Ambang batas aktif</p>
                <Link
                  to="/pengaturan"
                  className="text-[10.5px] font-semibold text-brand-600 hover:text-brand-800"
                >
                  Ubah
                </Link>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Kelembapan', value: `< ${settings.thresholds.moistureMin}%` },
                  { label: 'pH', value: `${settings.thresholds.phMin}–${settings.thresholds.phMax}` },
                  { label: 'Baterai', value: `< ${settings.thresholds.batteryMin}%` },
                ].map((t) => (
                  <div key={t.label} className="rounded-md bg-[#f7faf8] px-1.5 py-1.5 text-center">
                    <p className="text-[9.5px] text-ink-500">{t.label}</p>
                    <p className="mt-0.5 text-[11px] font-bold text-ink-900">{t.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader title="Tabel Perangkat" subtitle="Status seluruh node sensor IoT" className="pb-2.5" />
        <div className="overflow-x-auto px-3.5 pb-3.5">
          <table className="w-full min-w-full border-collapse text-[11px] sm:min-w-[720px]">
            <thead>
              <tr className="bg-[#f6f9f7] text-[10px] uppercase tracking-wide text-ink-500">
                <th className="rounded-l-md py-2 pl-2.5 text-left font-semibold">Perangkat</th>
                <th className="py-2 text-left font-semibold">Lokasi</th>
                <th className="py-2 text-right font-semibold">Kelembapan</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">pH</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">Suhu tanah</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">Suhu udara</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">Baterai</th>
                <th className="hidden py-2 text-right font-semibold sm:table-cell">Sinyal</th>
                <th className="rounded-r-md py-2 pr-2.5 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {sensors.map((s) => (
                <tr key={s.id} className="border-b border-[#f1f5f2] last:border-0 hover:bg-brand-50/40">
                  <td className="py-2 pl-2.5">
                    <span className="font-semibold text-ink-900">{s.id}</span>
                    <span className="ml-1.5 text-[10px] text-ink-500">{s.name}</span>
                  </td>
                  <td className="py-2 text-ink-700">{s.location}</td>
                  <td className="py-2 text-right font-semibold text-ink-900">{s.moisture}%</td>
                  <td className="hidden py-2 text-right text-ink-700 sm:table-cell">{Number(s.ph).toFixed(1)}</td>
                  <td className="hidden py-2 text-right text-ink-700 sm:table-cell">{s.soilTemp} °C</td>
                  <td className="hidden py-2 text-right text-ink-700 sm:table-cell">{s.airTemp} °C</td>
                  <td className="hidden py-2 text-right text-ink-700 sm:table-cell">{s.battery}%</td>
                  <td className="hidden py-2 text-right text-ink-700 sm:table-cell">{s.signal}%</td>
                  <td className="py-2 pr-2.5 text-right">
                    <Badge tone={s.status === 'online' ? 'green' : 'gray'} dot>
                      {s.status === 'online' ? 'Online' : 'Offline'}
                    </Badge>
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
