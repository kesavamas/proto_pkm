// Tiny toast store shared across the app without pulling in a dependency.
let toasts = []
let listeners = new Set()
let seq = 0

export function subscribeToasts(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getToasts() {
  return toasts
}

export function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id)
  listeners.forEach((fn) => fn(toasts))
}

export function toast({ title, message, type = 'info', duration = 4200 }) {
  const id = ++seq
  toasts = [...toasts.slice(-2), { id, title, message, type }]
  listeners.forEach((fn) => fn(toasts))
  window.setTimeout(() => dismissToast(id), duration)
  return id
}
