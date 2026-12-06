import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'
import Topbar from './Topbar.jsx'

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setSidebarOpen(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#konten-utama"
        className="sr-only z-[100] rounded-lg bg-brand-700 px-3 py-2 text-xs font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Lewati ke konten
      </a>
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="lg:pl-[208px]">
        <Topbar onMenu={() => setSidebarOpen(true)} />
        <main
          id="konten-utama"
          className="mx-auto w-full max-w-[1420px] px-3 py-4 sm:px-4 lg:px-5 lg:py-5"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
