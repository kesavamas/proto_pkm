import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Info,
  Leaf,
  Sprout,
  Thermometer,
  Trees,
  Wheat,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { CALENDAR_NOTES, CROP_SCHEDULE, ML_HORIZONS, ML_METRICS, WEATHER } from '../data/mock.js'
import { Badge, Card, CardHeader, ClassBadge } from '../components/ui.jsx'
import { CROPS, DAYS_ID, MONTHS_ID, cn, formatNumber, modelConfidence } from '../lib/utils.js'

const CONFIDENCE = modelConfidence(ML_METRICS.medium['90'].r2)
const PADI_CLASS = CROP_SCHEDULE.find((c) => c.key === 'padi')?.kelas
const RECOMMENDED_HA = ML_HORIZONS.triwulanan.summary.distribusi
  .filter((d) => d.kelas === 'S1' || d.kelas === 'S2')
  .reduce((acc, d) => acc + d.ha, 0)
const TOTAL_HA = ML_HORIZONS.triwulanan.summary.luas_ha

const WINDOW_START = Date.UTC(2026, 10, 15)
const WINDOW_END = Date.UTC(2026, 11, 5)
const OPTIMAL_END = Date.UTC(2026, 10, 30)

const CROP_ICON = { padi: Wheat, jagung: Sprout, kacang: Leaf, ubi: Trees }

function dayMs(y, m, d) {
  return Date.UTC(y, m, d)
}

function parseDateMs(str) {
  const [y, m, d] = str.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function NoteIcon({ tone }) {
  if (tone === 'warning') return <AlertTriangle className="h-4 w-4 text-amber-600" />
  if (tone === 'success') return <CheckCircle2 className="h-4 w-4 text-emerald-600" />
  return <Info className="h-4 w-4 text-blue-600" />
}

export default function KalenderTanam() {
  const { clock } = useApp()
  const [cursor, setCursor] = useState({ year: 2026, month: 10 })

  const today = useMemo(() => {
    const d = new Date(clock + 8 * 3600 * 1000)
    return dayMs(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  }, [clock])

  const cells = useMemo(() => {
    const { year, month } = cursor
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay()
    const offset = (firstWeekday + 6) % 7 // Monday-first grid
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
    const total = Math.ceil((offset + daysInMonth) / 7) * 7
    return Array.from({ length: total }, (_, i) => {
      const dayNum = i - offset + 1
      const dt = new Date(Date.UTC(year, month, dayNum))
      return {
        key: i,
        day: dt.getUTCDate(),
        month: dt.getUTCMonth(),
        year: dt.getUTCFullYear(),
        ms: dayMs(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
        inMonth: dt.getUTCMonth() === month,
      }
    })
  }, [cursor])

  const cropStarts = useMemo(
    () =>
      CROP_SCHEDULE.map((c) => ({
        ...c,
        startMs: parseDateMs(c.start),
        endMs: parseDateMs(c.end),
      })),
    [],
  )

  const move = (delta) => {
    setCursor(({ year, month }) => {
      const d = new Date(Date.UTC(year, month + delta, 1))
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
    })
  }

  const goToday = () => {
    const d = new Date(clock + 8 * 3600 * 1000)
    setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() })
  }

  const rangeStart = dayMs(2026, 9, 12)
  const rangeEnd = dayMs(2027, 0, 1)
  const totalRange = rangeEnd - rangeStart
  const pos = (ms) => ((ms - rangeStart) / totalRange) * 100

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-ink-900">Kalender Tanam</h1>
          <p className="mt-0.5 text-[11px] text-ink-500">
            Jendela tanam optimal Kabupaten Tabanan · {WEATHER.periode}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="green" dot>
            Jendela tanam: 15 Nov – 5 Des 2026
          </Badge>
        </div>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef3ef] px-4 py-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-brand-600" />
              <div>
                <h3 className="text-[13px] font-bold text-ink-900">
                  {MONTHS_ID[cursor.month]} {cursor.year}
                </h3>
                <p className="text-[10.5px] text-ink-500">Kalender tanam & jendela rekomendasi</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => move(-1)}
                className="grid h-7 w-7 place-items-center rounded-md border border-[#e6eee8] text-ink-700 hover:bg-brand-50"
                aria-label="Bulan sebelumnya"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={goToday}
                className="rounded-md border border-[#e6eee8] px-2 py-1 text-[10.5px] font-semibold text-ink-700 hover:bg-brand-50"
              >
                Hari ini
              </button>
              <button
                type="button"
                onClick={() => move(1)}
                className="grid h-7 w-7 place-items-center rounded-md border border-[#e6eee8] text-ink-700 hover:bg-brand-50"
                aria-label="Bulan berikutnya"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="p-3">
            <div className="grid grid-cols-7 gap-1">
              {DAYS_ID.map((d) => (
                <div key={d} className="pb-1 text-center text-[10px] font-bold uppercase tracking-wide text-ink-500">
                  {d}
                </div>
              ))}
              {cells.map((cell) => {
                const inWindow = cell.ms >= WINDOW_START && cell.ms <= WINDOW_END
                const optimal = inWindow && cell.ms <= OPTIMAL_END
                const late = inWindow && cell.ms > OPTIMAL_END
                const isToday = cell.ms === today
                const isWindowStart = cell.ms === WINDOW_START
                const isWindowEnd = cell.ms === WINDOW_END
                const starts = cropStarts.filter((c) => c.startMs === cell.ms)
                return (
                  <div
                    key={cell.key}
                    title={starts.map((s) => `Awal tanam ${CROPS[s.key].name}`).join(', ') || undefined}
                    className={cn(
                      'relative flex h-[80px] flex-col overflow-hidden rounded-lg border p-1.5 transition-colors sm:h-[90px]',
                      cell.inMonth ? 'border-[#f0f5f2]' : 'border-transparent opacity-45',
                      optimal && 'border-brand-200 bg-brand-50',
                      late && 'border-amber-200 bg-amber-50',
                      !inWindow && cell.inMonth && 'bg-white',
                      isToday && 'ring-2 ring-brand-500 ring-offset-1',
                    )}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span
                        className={cn(
                          'whitespace-nowrap text-[11px] font-semibold',
                          cell.inMonth ? 'text-ink-900' : 'text-ink-500',
                          isToday && 'grid h-5 w-5 place-items-center rounded-full bg-brand-700 text-white',
                        )}
                      >
                        {cell.day}
                        {!cell.inMonth ? (
                          <span className="ml-0.5 text-[9px] font-medium text-ink-500/90">
                            {MONTHS_ID[cell.month].slice(0, 3)}
                          </span>
                        ) : null}
                      </span>
                      {isWindowStart && cell.inMonth ? (
                        <span className="hidden rounded-full bg-brand-600 px-1.5 py-0.5 text-[8.5px] font-bold text-white sm:inline">
                          MULAI
                        </span>
                      ) : isWindowEnd && cell.inMonth ? (
                        <span className="hidden rounded-full bg-amber-500 px-1.5 py-0.5 text-[8.5px] font-bold text-white sm:inline">
                          AKHIR
                        </span>
                      ) : null}
                    </div>

                    {starts.length > 0 ? (
                      <div className="mt-auto flex min-w-0 flex-wrap gap-0.5">
                        {starts.map((s) => {
                          const Icon = CROP_ICON[s.key]
                          return (
                            <span
                              key={s.key}
                              className="inline-flex max-w-full items-center gap-0.5 rounded px-1 py-0.5 text-[8.5px] font-bold leading-none text-white sm:text-[9.5px]"
                              style={{ backgroundColor: CROPS[s.key].color }}
                              title={`Awal tanam ${CROPS[s.key].name}`}
                            >
                              <Icon className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{CROPS[s.key].name.split(' ')[0]}</span>
                            </span>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#f0f5f2] pt-2.5">
              <span className="flex items-center gap-1.5 text-[10.5px] text-ink-500">
                <span className="h-2.5 w-2.5 rounded-sm border border-brand-200 bg-brand-50" /> Jendela optimal
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] text-ink-500">
                <span className="h-2.5 w-2.5 rounded-sm border border-amber-200 bg-amber-50" /> Akhir jendela (5 Des)
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] text-ink-500">
                <span className="h-2.5 w-2.5 rounded-sm ring-2 ring-brand-500 ring-offset-1" /> Hari ini
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] text-ink-500">
                <span className="h-2 w-2 rounded-full bg-brand-600" /> Awal tanam komoditas
              </span>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-500">
              Jendela optimal berlangsung 15 Nov – 5 Des 2026. Tanggal dari bulan lain ditandai redup beserta nama
              bulannya.
            </p>
          </div>
        </Card>

        <div className="space-y-3.5 xl:col-span-4">
          <Card className="bg-gradient-to-br from-brand-700 to-brand-800 text-white">
            <div className="p-4">
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15">
                  <CalendarCheck2 className="h-4.5 w-4.5" />
                </span>
                <Badge tone="green" className="bg-white/15 text-white ring-white/20">
                  Keyakinan {CONFIDENCE}%
                </Badge>
              </div>
              <p className="mt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-brand-100">
                Jendela Tanam Optimal
              </p>
              <p className="mt-1 text-[19px] font-extrabold leading-tight">15 Nov – 5 Des 2026</p>
              <p className="mt-1 text-[11px] leading-relaxed text-brand-100">
                Berdasarkan {WEATHER.ringkas} Proyeksi curah hujan {WEATHER.curahHujan} dan kebutuhan air tanaman.
              </p>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-[10px] text-brand-100">
                  <span>Keyakinan model</span>
                  <span>{CONFIDENCE}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                  <div className="h-full rounded-full bg-brand-200" style={{ width: `${CONFIDENCE}%` }} />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/15 pt-3">
                <div className="flex items-center gap-1.5">
                  <Droplets className="h-3.5 w-3.5 text-brand-200" />
                  <div>
                    <p className="text-[9.5px] text-brand-100">Curah hujan</p>
                    <p className="text-[11px] font-bold">{WEATHER.curahHujan}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Thermometer className="h-3.5 w-3.5 text-brand-200" />
                  <div>
                    <p className="text-[9.5px] text-brand-100">Suhu</p>
                    <p className="text-[11px] font-bold">{WEATHER.suhu}</p>
                  </div>
                </div>
              </div>
              {PADI_CLASS === 'N' || PADI_CLASS === 'S3' ? (
                <p className="mt-2.5 rounded-lg bg-white/10 px-2 py-1.5 text-[10px] leading-relaxed text-brand-100">
                  Padi dinilai <strong className="text-white">{PADI_CLASS}</strong> pada skenario ini — prioritaskan
                  jagung, kacang tanah, atau ubi pada lahan yang paling kering.
                </p>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Catatan Tanam" subtitle="Rekomendasi operasional" />
            <div className="space-y-2 px-4 pb-4">
              {CALENDAR_NOTES.map((note) => (
                <div key={note.title} className="flex gap-2.5 rounded-lg bg-[#f7faf8] p-2.5">
                  <span className="mt-0.5 shrink-0">
                    <NoteIcon tone={note.tone} />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold text-ink-900">{note.title}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">{note.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {CROP_SCHEDULE.map((row) => {
          const crop = CROPS[row.key]
          const Icon = CROP_ICON[row.key]
          return (
            <Card key={row.key} className="p-3.5">
              <div className="flex items-start justify-between">
                <span
                  className="grid h-9 w-9 place-items-center rounded-xl text-white"
                  style={{ backgroundColor: crop.color }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <ClassBadge kelas={row.kelas} />
              </div>
              <p className="mt-2 text-[13px] font-bold text-ink-900">{crop.name}</p>
              <p className="text-[10.5px] text-ink-500">Awal tanam {crop.tanggal}</p>
              <div className="mt-2.5 space-y-1 border-t border-[#f0f5f2] pt-2 text-[10.5px]">
                <div className="flex justify-between">
                  <span className="text-ink-500">Umur</span>
                  <span className="font-semibold text-ink-900">{crop.durasi}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-500">Kebutuhan air</span>
                  <span className="font-semibold text-ink-900">{crop.air}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-500">Produktivitas</span>
                  <span className="font-semibold text-ink-900">{crop.produktivitas}</span>
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      <Card className="overflow-hidden">
        <CardHeader
          title="Linimasa Rencana Tanam"
          subtitle="Oktober – Desember 2026"
          action={
            <span className="hidden items-center gap-1 text-[10.5px] text-ink-500 sm:flex">
              <Info className="h-3 w-3" /> Geser bulan pada kalender untuk detail
            </span>
          }
          className="pb-2"
        />
        <div className="px-4 pb-4">
          <div className="relative mb-1.5 ml-0 sm:ml-[92px]">
            <div className="flex text-[10px] font-bold uppercase tracking-wide text-ink-500">
              <span className="flex-1">Oktober 2026</span>
              <span className="flex-1">November 2026</span>
              <span className="flex-1">Desember 2026</span>
            </div>
          </div>
          <div className="space-y-1.5">
            {cropStarts.map((row) => {
              const crop = CROPS[row.key]
              const left = pos(row.startMs)
              const width = pos(row.endMs) - left
              return (
                <div key={row.key} className="flex items-center gap-2">
                  <div className="flex w-[84px] shrink-0 items-center gap-1.5 sm:w-[92px]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: crop.color }} />
                    <span className="truncate text-[10.5px] font-semibold text-ink-700">{crop.name}</span>
                  </div>
                  <div className="relative h-7 flex-1 overflow-hidden rounded-md bg-[#f3f7f4]">
                    <div className="absolute inset-y-0 left-0 w-px bg-[#e1eae4]" />
                    <div className="absolute inset-y-0 left-1/3 w-px bg-[#e1eae4]" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-[#e1eae4]" />
                    <div
                      className="absolute top-1 flex h-5 items-center rounded-[5px] px-1.5 text-[9px] font-bold text-white shadow-sm"
                      style={{ left: `${left}%`, width: `${width}%`, backgroundColor: crop.color }}
                      title={`${crop.name}: ${crop.tanggal}`}
                    >
                      <span className="hidden truncate sm:inline">
                        {row.start.slice(8)} Nov – {row.end.slice(8)} Des
                      </span>
                    </div>
                    {today >= rangeStart && today <= rangeEnd ? (
                      <div
                        className="absolute inset-y-0 w-0.5 bg-brand-800/70"
                        style={{ left: `${pos(today)}%` }}
                        title="Hari ini"
                      />
                    ) : null}
                  </div>
                  <span className="hidden w-16 text-right text-[10px] text-ink-500 sm:block">{crop.durasi}</span>
                </div>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-50/60 px-3 py-2">
            <p className="text-[10.5px] text-ink-500">
              Total luas berkelas S1–S2 pada horizon 3 bulan:{' '}
              <strong className="text-ink-900">± {formatNumber(RECOMMENDED_HA)} ha</strong> dari{' '}
              {formatNumber(TOTAL_HA)} ha wilayah kajian.
            </p>
            <div className="flex items-center gap-2">
              {CROP_SCHEDULE.map((s) => (
                <span key={s.key} className="flex items-center gap-1 text-[9.5px] text-ink-500">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CROPS[s.key].color }} />
                  {CROPS[s.key].name}
                </span>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
