import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { dismissToast, getToasts, subscribeToasts } from '../lib/toast.js'
import { cn } from '../lib/utils.js'

const TONE = {
  success: { icon: CheckCircle2, ring: 'ring-emerald-200', iconColor: 'text-emerald-600', bar: 'bg-emerald-500' },
  warning: { icon: AlertTriangle, ring: 'ring-amber-200', iconColor: 'text-amber-600', bar: 'bg-amber-500' },
  info: { icon: Info, ring: 'ring-blue-200', iconColor: 'text-blue-600', bar: 'bg-blue-500' },
}

export default function Toaster() {
  const [items, setItems] = useState(getToasts())
  useEffect(() => subscribeToasts(setItems), [])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1300] flex flex-col items-center gap-2 p-3 sm:items-end sm:p-5">
      {items.map((t) => {
        const tone = TONE[t.type] || TONE.info
        const Icon = tone.icon
        return (
          <div
            key={t.id}
            className={cn(
              'toast-in pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-xl bg-white p-3 pl-4 shadow-float ring-1',
              tone.ring,
            )}
          >
            <span className={cn('absolute inset-y-0 left-0 w-1', tone.bar)} />
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tone.iconColor)} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink-900">{t.title}</p>
              {t.message ? <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{t.message}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="rounded-md p-0.5 text-ink-500 transition-colors hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
