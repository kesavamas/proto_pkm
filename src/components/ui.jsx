import { useEffect } from 'react'
import { X } from 'lucide-react'
import { CLASS_META, cn } from '../lib/utils.js'

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#e4ece7] bg-white shadow-card',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action, className, icon: Icon }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {Icon ? <Icon className="h-4 w-4 text-brand-600" strokeWidth={2.2} /> : null}
          <h3 className="truncate text-[13.5px] font-bold tracking-[-0.01em] text-ink-900">{title}</h3>
        </div>
        {subtitle ? <p className="mt-0.5 text-[11.5px] text-ink-500">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  )
}

const BADGE_TONES = {
  green: 'bg-brand-50 text-brand-700 ring-brand-200',
  lime: 'bg-[#f0f7e3] text-[#557a1a] ring-[#dcebc2]',
  yellow: 'bg-[#fdf6e0] text-[#8a6a10] ring-[#f3e3ae]',
  red: 'bg-[#fdecea] text-[#a33428] ring-[#f6cbc6]',
  gray: 'bg-slate-100 text-slate-600 ring-slate-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
}

export function Badge({ tone = 'gray', className, children, dot = false }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        BADGE_TONES[tone] || BADGE_TONES.gray,
        className,
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  )
}

export function ClassBadge({ kelas, short = false, className }) {
  const meta = CLASS_META[kelas] || CLASS_META.S2
  return (
    <span
      className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold', className)}
      style={{ backgroundColor: meta.soft, color: meta.text }}
    >
      {short ? meta.short : meta.label}
    </span>
  )
}

export function IconTile({ icon: Icon, tone = 'green', className }) {
  const tones = {
    green: 'bg-brand-50 text-brand-600',
    lime: 'bg-[#f1f8e6] text-[#6b9226]',
    blue: 'bg-blue-50 text-blue-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-500',
    slate: 'bg-slate-100 text-slate-500',
  }
  return (
    <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', tones[tone], className)}>
      <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
    </span>
  )
}

export function Segmented({ options, value, onChange, size = 'sm', className }) {
  return (
    <div className={cn('inline-flex items-center gap-0.5 rounded-lg bg-[#f1f5f2] p-0.5', className)}>
      {options.map((opt) => {
        const val = typeof opt === 'string' ? opt : opt.value
        const label = typeof opt === 'string' ? opt : opt.label
        const active = value === val
        return (
          <button
            key={val}
            type="button"
            onClick={() => onChange(val)}
            className={cn(
              'rounded-md font-semibold transition-colors',
              size === 'sm' ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-xs',
              active
                ? 'bg-brand-700 text-white shadow-sm'
                : 'text-ink-500 hover:bg-white hover:text-ink-900',
            )}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

export function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
        checked ? 'bg-brand-600' : 'bg-slate-300',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}

export function Progress({ value, max = 100, color = '#2f9e44', className, height = 6 }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className={cn('w-full overflow-hidden rounded-full bg-[#edf2ee]', className)} style={{ height }}>
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  )
}

export function Modal({ open, onClose, title, subtitle, children, width = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Tutup"
        onClick={onClose}
        className="absolute inset-0 bg-ink-900/40 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'fade-in relative w-full rounded-t-2xl bg-white shadow-float sm:rounded-2xl',
          width,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#eef3ef] px-5 py-4">
          <div>
            <h3 className="text-sm font-bold text-ink-900">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-[11.5px] text-ink-500">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            autoFocus
            className="rounded-lg p-1 text-ink-500 transition-colors hover:bg-slate-100 hover:text-ink-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, message }) {
  return (
    <div className="grid place-items-center gap-2 px-4 py-10 text-center">
      {Icon ? (
        <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-slate-400">
          <Icon className="h-5 w-5" />
        </span>
      ) : null}
      <p className="text-xs font-semibold text-ink-700">{title}</p>
      {message ? <p className="max-w-xs text-[11.5px] text-ink-500">{message}</p> : null}
    </div>
  )
}
