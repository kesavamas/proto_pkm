import { NavLink } from 'react-router-dom'
import {
  Activity,
  CalendarDays,
  History,
  LayoutDashboard,
  Map,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react'
import { cn } from '../lib/utils.js'

const NAV = [
  { to: '/', label: 'Beranda', icon: LayoutDashboard, end: true },
  { to: '/peta', label: 'Peta Prediksi', icon: Map },
  { to: '/kalender', label: 'Kalender Tanam', icon: CalendarDays },
  { to: '/monitoring', label: 'Monitoring IoT', icon: Activity },
  { to: '/riwayat', label: 'Riwayat', icon: History },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
]

function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#175d39" />
      <path
        d="M20 7.5c-6 4-9.2 8-9.2 13.4a9.2 9.2 0 0 0 18.4 0C29.2 15.5 26 11.5 20 7.5Z"
        fill="#83ca9f"
      />
      <path
        d="M20 14.5v14.2M20 21l4.2-3.8M20 26.5 15.8 23"
        stroke="#175d39"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

export default function Sidebar({ open, onClose }) {
  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className={cn(
          'fixed inset-0 z-40 bg-ink-900/35 backdrop-blur-[1px] transition-opacity lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[208px] flex-col border-r border-[#e6eee8] bg-[#f8fbf9] transition-transform duration-200 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center gap-2.5 px-5">
          <LogoMark className="h-9 w-9" />
          <div className="leading-none">
            <p className="text-[21px] font-extrabold tracking-[-0.03em] text-brand-800">SIGAP</p>
            <p className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.13em] text-ink-500">
              Tabanan · Bali
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="absolute right-3 top-4 grid h-8 w-8 place-items-center rounded-lg text-ink-500 hover:bg-white hover:text-ink-900 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-2 pt-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-500/80">Menu Utama</p>
        </div>

        <nav aria-label="Menu utama" className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[12.5px] transition-colors',
                  isActive
                    ? 'bg-brand-100/70 font-bold text-brand-800 shadow-[inset_0_0_0_1px_rgba(29,117,70,0.08)]'
                    : 'font-medium text-ink-700 hover:bg-white hover:text-brand-800',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    className={cn('h-[17px] w-[17px]', isActive ? 'text-brand-600' : 'text-ink-500')}
                    strokeWidth={isActive ? 2.3 : 2}
                  />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="m-3 rounded-xl border border-[#e2ece6] bg-white p-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <p className="text-[11px] font-bold text-ink-900">Sistem Online</p>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-ink-500">
            <ShieldCheck className="h-3 w-3 text-brand-600" />
            <span>5/5 sensor terhubung</span>
          </div>
          <p className="mt-2 border-t border-[#eef3ef] pt-2 text-[10px] text-ink-500">
            Prototipe v0.3 · PKM-KC 2026
          </p>
        </div>
      </aside>
    </>
  )
}
