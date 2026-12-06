import { Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider } from './context/AppContext.jsx'
import AppLayout from './layout/AppLayout.jsx'
import Toaster from './components/Toaster.jsx'
import Beranda from './pages/Beranda.jsx'
import PetaPrediksi from './pages/PetaPrediksi.jsx'
import KalenderTanam from './pages/KalenderTanam.jsx'
import MonitoringIoT from './pages/MonitoringIoT.jsx'
import Riwayat from './pages/Riwayat.jsx'
import Pengaturan from './pages/Pengaturan.jsx'

export default function App() {
  return (
    <AppProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Beranda />} />
          <Route path="peta" element={<PetaPrediksi />} />
          <Route path="kalender" element={<KalenderTanam />} />
          <Route path="monitoring" element={<MonitoringIoT />} />
          <Route path="riwayat" element={<Riwayat />} />
          <Route path="pengaturan" element={<Pengaturan />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toaster />
    </AppProvider>
  )
}
