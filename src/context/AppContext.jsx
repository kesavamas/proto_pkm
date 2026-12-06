import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  INITIAL_NOTIFICATIONS,
  SCENARIO_START,
  SENSOR_BASE,
  buildInitialHistory,
} from '../data/mock.js'
import { clamp } from '../lib/utils.js'
import { toast } from '../lib/toast.js'

const AppContext = createContext(null)

const rand = (min, max) => min + Math.random() * (max - min)

function initialFlags(settings) {
  const flags = new Set()
  for (const s of SENSOR_BASE) {
    if (s.moisture < settings.thresholds.moistureMin) flags.add(`${s.id}-moisture`)
    if (s.ph < settings.thresholds.phMin || s.ph > settings.thresholds.phMax) flags.add(`${s.id}-ph`)
    if (s.battery < settings.thresholds.batteryMin) flags.add(`${s.id}-battery`)
  }
  return flags
}

export function AppProvider({ children }) {
  const [clock, setClock] = useState(SCENARIO_START)
  const [live, setLive] = useState(true)
  const [sensors, setSensors] = useState(() => SENSOR_BASE.map((s) => ({ ...s })))
  const [history, setHistory] = useState(buildInitialHistory)
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS)
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [lastUpdate, setLastUpdate] = useState(SCENARIO_START)
  const sensorsRef = useRef(sensors)
  const settingsRef = useRef(settings)
  const flagsRef = useRef(initialFlags(DEFAULT_SETTINGS))
  const notificationSeq = useRef(100)

  useEffect(() => {
    sensorsRef.current = sensors
  }, [sensors])

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  // Simulated WITA clock (the prototype is pinned to 12 Oct 2026).
  useEffect(() => {
    const id = window.setInterval(() => setClock((c) => c + 1000), 1000)
    return () => window.clearInterval(id)
  }, [])

  const pushNotification = useCallback((notification) => {
    const id = `ntf-live-${++notificationSeq.current}`
    setNotifications((prev) => [{ id, read: false, ...notification }, ...prev].slice(0, 40))
    toast({
      title: notification.title,
      message: notification.message,
      type: notification.type === 'danger' ? 'warning' : notification.type,
    })
  }, [])

  // Simulated realtime sensor stream.
  useEffect(() => {
    if (!live) return
    const id = window.setInterval(() => {
      const { thresholds } = settingsRef.current
      const next = sensorsRef.current.map((s) => {
        const moisture = clamp(s.moisture + rand(-0.7, 0.7), 10, 62)
        const ph = clamp(s.ph + rand(-0.04, 0.04), 4.2, 8.2)
        const soilTemp = clamp(s.soilTemp + rand(-0.3, 0.3), 15, 40)
        const airTemp = clamp(s.airTemp + rand(-0.4, 0.4), 18, 40)
        const battery = clamp(s.battery - rand(0, 0.03), 0, 100)
        const signal = clamp(s.signal + rand(-1, 1), 30, 100)
        return {
          ...s,
          moisture: Number(moisture.toFixed(1)),
          ph: Number(ph.toFixed(2)),
          soilTemp: Number(soilTemp.toFixed(1)),
          airTemp: Number(airTemp.toFixed(1)),
          battery: Number(battery.toFixed(0)),
          signal: Math.round(signal),
        }
      })

      const now = Date.now()
      setSensors(next)
      setLastUpdate((prev) => prev + 4000)
      setHistory((prev) => {
        const copy = { ...prev }
        for (const s of next) {
          const arr = copy[s.id] ? [...copy[s.id]] : []
          arr.push({ t: now, moisture: s.moisture, ph: s.ph, soilTemp: s.soilTemp, airTemp: s.airTemp })
          copy[s.id] = arr.slice(-40)
        }
        return copy
      })

      // Threshold crossings, once per event.
      for (const s of next) {
        const moistureKey = `${s.id}-moisture`
        if (s.moisture < thresholds.moistureMin && !flagsRef.current.has(moistureKey)) {
          flagsRef.current.add(moistureKey)
          pushNotification({
            type: 'warning',
            title: 'Kelembapan tanah rendah',
            message: `${s.name} (${s.location}) tercatat ${s.moisture}% — di bawah ambang ${thresholds.moistureMin}%.`,
            at: now,
          })
        } else if (s.moisture >= thresholds.moistureMin) {
          flagsRef.current.delete(moistureKey)
        }

        const phKey = `${s.id}-ph`
        if ((s.ph < thresholds.phMin || s.ph > thresholds.phMax) && !flagsRef.current.has(phKey)) {
          flagsRef.current.add(phKey)
          pushNotification({
            type: 'warning',
            title: 'pH tanah di luar rentang optimal',
            message: `${s.name} (${s.location}) tercatat pH ${s.ph.toFixed(1)} (optimal ${thresholds.phMin}–${thresholds.phMax}).`,
            at: now,
          })
        } else if (s.ph >= thresholds.phMin && s.ph <= thresholds.phMax) {
          flagsRef.current.delete(phKey)
        }

        const batteryKey = `${s.id}-battery`
        if (s.battery < thresholds.batteryMin && !flagsRef.current.has(batteryKey)) {
          flagsRef.current.add(batteryKey)
          pushNotification({
            type: 'warning',
            title: 'Baterai perangkat lemah',
            message: `${s.name} (${s.location}) tersisa ${s.battery}%. Periksa panel surya.`,
            at: now,
          })
        } else if (s.battery >= thresholds.batteryMin) {
          flagsRef.current.delete(batteryKey)
        }
      }
    }, 4000)
    return () => window.clearInterval(id)
  }, [live, pushNotification])

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  }, [])

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      thresholds: { ...prev.thresholds, ...(patch.thresholds || {}) },
      notifications: { ...prev.notifications, ...(patch.notifications || {}) },
      profile: { ...prev.profile, ...(patch.profile || {}) },
    }))
  }, [])

  const resetDemo = useCallback(() => {
    setSensors(SENSOR_BASE.map((s) => ({ ...s })))
    setHistory(buildInitialHistory())
    setNotifications(INITIAL_NOTIFICATIONS)
    setSettings(DEFAULT_SETTINGS)
    setLastUpdate(SCENARIO_START)
    setClock(SCENARIO_START)
    flagsRef.current = initialFlags(DEFAULT_SETTINGS)
    toast({ title: 'Data demo direset', message: 'Sensor, riwayat, dan pengaturan kembali ke kondisi awal.', type: 'info' })
  }, [])

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications])

  const value = useMemo(
    () => ({
      clock,
      live,
      setLive,
      sensors,
      history,
      lastUpdate,
      notifications,
      unreadCount,
      markAllRead,
      pushNotification,
      settings,
      updateSettings,
      resetDemo,
    }),
    [
      clock,
      live,
      sensors,
      history,
      lastUpdate,
      notifications,
      unreadCount,
      markAllRead,
      pushNotification,
      settings,
      updateSettings,
      resetDemo,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
