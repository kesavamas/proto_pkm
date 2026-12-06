import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  ChevronRight,
  Clock3,
  Download,
  Radio,
  Search,
  SearchX,
  Sprout,
  X,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { HISTORY_RECORDS } from '../data/mock.js'
import { Badge, Card, EmptyState, Modal } from '../components/ui.jsx'
import { toast } from '../lib/toast.js'
import { cn, downloadCsv, formatDateId, formatTimeId } from '../lib/utils.js'

const TYPES = ['Semua', 'Prediksi', 'Peringatan', 'Sensor', 'Rekomendasi']

const TYPE_META = {
  Prediksi: { icon: BarChart3, className: 'bg-blue-50 text-blue-600' },
  Peringatan: { icon: AlertTriangle, className: 'bg-amber-50 text-amber-600' },
  Sensor: { icon: Radio, className: 'bg-emerald-50 text-emerald-600' },
  Rekomendasi: { icon: Sprout, className: 'bg-brand-50 text-brand-600' },
}

const STATUS_TONE = {
  Selesai: 'green',
  Berhasil: 'green',
  Aktif: 'red',
  Dipantau: 'amber',
}

function statusTone(status) {
  return STATUS_TONE[status] || 'gray'
}

export default function Riwayat() {
  const { clock, notifications, pushNotification } = useApp()
  const [type, setType] = useState('Semua')
  const [query, setQuery] = useState('')
  const [range, setRange] = useState('all')
  const [selected, setSelected] = useState(null)

  const liveRecords = useMemo(
    () =>
      notifications
        .filter((n) => n.id.startsWith('ntf-live'))
        .map((n) => ({
          id: n.id,
          type: 'Peringatan',
          title: n.title,
          detail: n.message,
          at: n.at,
          status: 'Aktif',
          tone: 'warning',
        })),
    [notifications],
  )

  const records = useMemo(
    () => [...liveRecords, ...HISTORY_RECORDS].sort((a, b) => b.at - a.at),
    [liveRecords],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const wita = new Date(clock + 8 * 3600 * 1000)
    const dayStart = Date.UTC(wita.getUTCFullYear(), wita.getUTCMonth(), wita.getUTCDate()) - 8 * 3600 * 1000
    const minAt =
      range === 'today' ? dayStart : range === '7d' ? clock - 7 * 86400000 : range === '30d' ? clock - 30 * 86400000 : 0
    return records.filter((r) => {
      if (type !== 'Semua' && r.type !== type) return false
      if (r.at < minAt) return false
      if (q && !`${r.title} ${r.detail} ${r.type} ${r.status}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [records, type, query, range, clock])

  const counts = useMemo(() => {
    const base = { Semua: records.length }
    for (const t of TYPES.slice(1)) base[t] = records.filter((r) => r.type === t).length
    return base
  }, [records])

  const exportCsv = () => {
    downloadCsv('sigap-riwayat.csv', [
      ['ID', 'Waktu', 'Jenis', 'Kejadian', 'Detail', 'Status'],
      ...filtered.map((r) => [
        r.id,
        `${formatDateId(r.at)} ${formatTimeId(r.at)} WITA`,
        r.type,
        r.title,
        r.detail,
        r.status,
      ]),
    ])
    toast({
      title: 'CSV berhasil diunduh',
      message: `${filtered.length} catatan sesuai filter saat ini.`,
      type: 'success',
    })
  }

  const followUp = () => {
    pushNotification({
      type: 'success',
      title: 'Tindak lanjut dicatat',
      message: `Riwayat ${selected.id} telah ditandai untuk ditindaklanjuti oleh penyuluh.`,
      at: clock,
    })
    setSelected(null)
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-ink-900">Riwayat</h1>
          <p className="mt-0.5 text-[11px] text-ink-500">
            Catatan prediksi, peringatan sensor, dan rekomendasi tanam
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfe9e3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-700 shadow-sm transition-colors hover:bg-brand-50 hover:text-brand-700"
        >
          <Download className="h-3.5 w-3.5" /> Ekspor CSV
        </button>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total catatan', value: counts.Semua, tone: 'bg-brand-50 text-brand-600', icon: Clock3 },
          { label: 'Prediksi', value: counts.Prediksi, tone: 'bg-blue-50 text-blue-600', icon: BarChart3 },
          { label: 'Peringatan', value: counts.Peringatan, tone: 'bg-amber-50 text-amber-600', icon: AlertTriangle },
          { label: 'Sensor & rekomendasi', value: counts.Sensor + counts.Rekomendasi, tone: 'bg-emerald-50 text-emerald-600', icon: Radio },
        ].map((s) => (
          <Card key={s.label} className="flex items-center gap-2.5 p-3">
            <span className={cn('grid h-8 w-8 place-items-center rounded-lg', s.tone)}>
              <s.icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[10px] font-medium text-ink-500">{s.label}</p>
              <p className="text-[15px] font-extrabold text-ink-900">{s.value}</p>
            </div>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#eef3ef] px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-1">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors',
                  type === t
                    ? 'bg-brand-700 text-white shadow-sm'
                    : 'text-ink-500 hover:bg-brand-50 hover:text-brand-700',
                )}
              >
                {t}
                <span
                  className={cn(
                    'ml-1 rounded-full px-1.5 py-0.5 text-[9.5px]',
                    type === t ? 'bg-white/20 text-white' : 'bg-slate-100 text-ink-500',
                  )}
                >
                  {counts[t]}
                </span>
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-1 items-center gap-2 sm:flex-none">
            <div className="relative flex-1 sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari riwayat…"
                className="w-full rounded-lg border border-[#e2ece6] bg-white py-1.5 pl-8 pr-7 text-[11px] text-ink-900 outline-none transition-colors placeholder:text-ink-500/70 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-500 hover:text-ink-900"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="rounded-lg border border-[#e2ece6] bg-white px-2 py-1.5 text-[11px] font-medium text-ink-700 outline-none focus:border-brand-400"
            >
              <option value="all">Semua waktu</option>
              <option value="today">Hari ini</option>
              <option value="7d">7 hari terakhir</option>
              <option value="30d">30 hari terakhir</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-full border-collapse text-[11px] sm:min-w-[760px]">
            <thead>
              <tr className="bg-[#f6f9f7] text-[10px] uppercase tracking-wide text-ink-500">
                <th className="py-2 pl-3 text-left font-semibold sm:pl-4">Waktu</th>
                <th className="hidden py-2 text-left font-semibold sm:table-cell">Jenis</th>
                <th className="py-2 pl-3 text-left font-semibold">Kejadian</th>
                <th className="py-2 text-left font-semibold">Status</th>
                <th className="py-2 pr-3 text-right font-semibold sm:pr-4">
                  <span className="hidden sm:inline">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const meta = TYPE_META[r.type] || TYPE_META.Sensor
                const Icon = meta.icon
                return (
                  <tr
                    key={r.id}
                    onClick={() => setSelected(r)}
                    className="cursor-pointer border-b border-[#f1f5f2] transition-colors last:border-0 hover:bg-brand-50/40"
                  >
                    <td className="whitespace-nowrap py-2.5 pl-3 sm:pl-4">
                      <p className="font-semibold text-ink-900">{formatTimeId(r.at)} WITA</p>
                      <p className="text-[10px] text-ink-500">{formatDateId(r.at, { short: true })}</p>
                    </td>
                    <td className="hidden py-2.5 sm:table-cell">
                      <span className="flex items-center gap-1.5">
                        <span className={cn('grid h-6 w-6 place-items-center rounded-lg', meta.className)}>
                          <Icon className="h-3 w-3" />
                        </span>
                        <span className="font-medium text-ink-700">{r.type}</span>
                      </span>
                    </td>
                    <td className="max-w-[130px] py-2.5 pl-3 sm:max-w-[420px]">
                      <p className="truncate font-semibold text-ink-900">{r.title}</p>
                      <p className="truncate text-[10.5px] text-ink-500">{r.detail}</p>
                    </td>
                    <td className="py-2.5">
                      <Badge tone={statusTone(r.status)} dot>
                        {r.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3 text-right sm:pr-4">
                      <button
                        type="button"
                        aria-label={`Detail ${r.title}`}
                        className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[10.5px] font-semibold text-brand-600 hover:bg-brand-50"
                      >
                        <span className="hidden sm:inline">Detail</span>
                        <ChevronRight className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={SearchX} title="Tidak ada riwayat" message="Coba ubah kata kunci, jenis, atau rentang waktu." />
        ) : (
          <div className="flex items-center justify-between border-t border-[#eef3ef] px-4 py-2.5 text-[10.5px] text-ink-500">
            <span>
              Menampilkan {filtered.length} dari {records.length} catatan
            </span>
            <span>Zona waktu: WITA (UTC+8)</span>
          </div>
        )}
      </Card>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={selected ? `${selected.type} · ${selected.id}` : ''}
      >
        {selected ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(selected.status)} dot>
                {selected.status}
              </Badge>
              <Badge tone="gray">{selected.type}</Badge>
              <span className="text-[10.5px] text-ink-500">
                {formatDateId(selected.at)} · {formatTimeId(selected.at)} WITA
              </span>
            </div>
            <div className="rounded-xl bg-[#f7faf8] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Detail kejadian</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-700">{selected.detail}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-[#eef3ef] p-2.5">
                <p className="text-[9.5px] text-ink-500">Sumber</p>
                <p className="text-[11px] font-semibold text-ink-900">Model & sensor SIGAP</p>
              </div>
              <div className="rounded-lg border border-[#eef3ef] p-2.5">
                <p className="text-[9.5px] text-ink-500">Wilayah</p>
                <p className="text-[11px] font-semibold text-ink-900">Kabupaten Tabanan</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[#eef3ef] pt-3">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg border border-[#e2ece6] px-3 py-1.5 text-[11px] font-semibold text-ink-700 hover:bg-slate-50"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={followUp}
                className="rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-brand-800"
              >
                Tandai tindak lanjut
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
