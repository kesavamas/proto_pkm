import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Info,
  LogOut,
  Menu,
  Settings,
  UserRound,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { cn, formatDateId, formatTimeId } from '../lib/utils.js'

function relativeTime(clock, at) {
  const diff = Math.max(0, clock - at)
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'baru saja'
  if (min < 60) return `${min} menit lalu`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} jam lalu`
  return `${Math.floor(hr / 24)} hari lalu`
}

const NTF_ICON = {
  warning: { icon: AlertTriangle, className: 'bg-amber-50 text-amber-600' },
  info: { icon: Info, className: 'bg-blue-50 text-blue-600' },
  success: { icon: CheckCheck, className: 'bg-emerald-50 text-emerald-600' },
  danger: { icon: AlertTriangle, className: 'bg-red-50 text-red-600' },
}

export default function Topbar({ onMenu }) {
  const { clock, notifications, unreadCount, markAllRead, settings } = useApp()
  const [openNotif, setOpenNotif] = useState(false)
  const [openUser, setOpenUser] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    if (!openNotif && !openUser) return
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpenNotif(false)
        setOpenUser(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openNotif, openUser])

  const recent = useMemo(() => notifications.slice(0, 5), [notifications])
  const initials = useMemo(() => {
    const parts = (settings.profile.name || 'Pengguna SIGAP').split(' ').filter(Boolean)
    return (parts[0]?.[0] || 'P') + (parts[1]?.[0] || '')
  }, [settings.profile.name])

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[#e6eee8] bg-white/95 px-3 backdrop-blur sm:px-5">
      <button
        type="button"
        onClick={onMenu}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-700 hover:bg-slate-100 lg:hidden"
        aria-label="Buka menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-semibold leading-tight text-ink-900 sm:text-[12px]">
          Sistem Prediksi Kesesuaian Lahan dan
        </p>
        <p className="truncate text-[11px] font-semibold leading-tight text-ink-900 sm:text-[12px]">
          Rekomendasi Waktu Tanam
        </p>
      </div>

      <div className="hidden items-center gap-2 rounded-lg px-2 py-1.5 text-right sm:flex">
        <CalendarDays className="h-4 w-4 text-ink-500" />
        <div className="leading-tight">
          <p className="text-[11px] font-semibold text-ink-900">{formatDateId(clock)}</p>
          <p className="text-[10.5px] text-ink-500">{formatTimeId(clock)} WITA</p>
        </div>
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setOpenNotif((v) => !v)
            setOpenUser(false)
          }}
          className="relative grid h-9 w-9 place-items-center rounded-lg text-ink-700 transition-colors hover:bg-slate-100"
          aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}
          aria-expanded={openNotif}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unreadCount > 0 ? (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
          ) : null}
        </button>

        {openNotif ? (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpenNotif(false)} />
            <div className="fade-in absolute right-0 top-11 z-50 w-[calc(100vw-24px)] max-w-[310px] overflow-hidden rounded-xl border border-[#e6eee8] bg-white shadow-float">
              <div className="flex items-center justify-between border-b border-[#eef3ef] px-3.5 py-2.5">
                <p className="text-xs font-bold text-ink-900">Notifikasi</p>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-[10.5px] font-semibold text-brand-600 hover:text-brand-800"
                  >
                    Tandai dibaca
                  </button>
                ) : null}
              </div>
              <div className="max-h-[320px] overflow-y-auto">
                {recent.map((n) => {
                  const meta = NTF_ICON[n.type] || NTF_ICON.info
                  const Icon = meta.icon
                  return (
                    <div
                      key={n.id}
                      className={cn(
                        'flex gap-2.5 border-b border-[#f3f7f4] px-3.5 py-2.5 last:border-0',
                        !n.read && 'bg-brand-50/40',
                      )}
                    >
                      <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg', meta.className)}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[11px] font-semibold leading-snug text-ink-900">{n.title}</p>
                          {!n.read ? <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" /> : null}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-ink-500">{n.message}</p>
                        <p className="mt-1 text-[10px] text-ink-500/80">{relativeTime(clock, n.at)}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpenNotif(false)
                  navigate('/riwayat')
                }}
                className="w-full border-t border-[#eef3ef] py-2 text-[11px] font-semibold text-brand-700 hover:bg-brand-50"
              >
                Lihat semua riwayat
              </button>
            </div>
          </>
        ) : null}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setOpenUser((v) => !v)
            setOpenNotif(false)
          }}
          className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-1.5 transition-colors hover:bg-slate-100 sm:pr-2"
          aria-label={`Menu pengguna ${settings.profile.name}`}
          aria-expanded={openUser}
          aria-haspopup="menu"
        >
          <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-100 text-brand-700 ring-2 ring-white">
            <span className="text-[11px] font-extrabold">{initials.toUpperCase()}</span>
          </span>
          <span className="hidden text-left leading-tight sm:block">
            <span className="block text-[11px] font-bold text-ink-900">{settings.profile.name}</span>
            <span className="block text-[10.5px] text-ink-500">{settings.profile.role}</span>
          </span>
          <ChevronDown className="hidden h-3.5 w-3.5 text-ink-500 sm:block" />
        </button>

        {openUser ? (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpenUser(false)} />
            <div
              role="menu"
              className="fade-in absolute right-0 top-11 z-50 w-52 overflow-hidden rounded-xl border border-[#e6eee8] bg-white py-1 shadow-float"
            >
              <div className="border-b border-[#eef3ef] px-3 py-2">
                <p className="text-[11px] font-bold text-ink-900">{settings.profile.name}</p>
                <p className="text-[10.5px] text-ink-500">{settings.profile.email}</p>
              </div>
              <Link
                to="/pengaturan"
                role="menuitem"
                onClick={() => setOpenUser(false)}
                className="flex items-center gap-2 px-3 py-2 text-[11px] text-ink-700 hover:bg-slate-50"
              >
                <UserRound className="h-3.5 w-3.5" /> Profil pengguna
              </Link>
              <Link
                to="/pengaturan"
                role="menuitem"
                onClick={() => setOpenUser(false)}
                className="flex items-center gap-2 px-3 py-2 text-[11px] text-ink-700 hover:bg-slate-50"
              >
                <Settings className="h-3.5 w-3.5" /> Pengaturan
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => setOpenUser(false)}
                className="flex w-full items-center gap-2 border-t border-[#eef3ef] px-3 py-2 text-[11px] text-ink-500 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" /> Keluar (demo)
              </button>
            </div>
          </>
        ) : null}
      </div>
    </header>
  )
}
