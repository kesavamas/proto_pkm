import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import {
  GeoJSON,
  MapContainer,
  Marker,
  Popup,
  ScaleControl,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
} from 'react-leaflet'
import { Crosshair, Layers3, Loader2 } from 'lucide-react'
import { BASEMAPS, TABANAN_BOUNDS, TABANAN_CENTER } from '../data/geo.js'
import { CLASS_META, CLASS_ORDER, cn, formatNumber } from '../lib/utils.js'

function FitBounds({ bounds, focusBounds }) {
  const map = useMap()
  useEffect(() => {
    if (focusBounds) map.fitBounds(focusBounds, { padding: [28, 28], maxZoom: 13 })
  }, [focusBounds, map])
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [16, 16] })
  }, [bounds, map])
  return null
}

function zonePopup(p) {
  const meta = CLASS_META[p.kelas] || CLASS_META.S2
  return `
    <div style="min-width:190px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <strong style="font-size:12.5px">Kec. ${p.kecamatan}</strong>
        <span style="background:${meta.soft};color:${meta.text};padding:1px 7px;border-radius:99px;font-size:10px;font-weight:700">${p.kelas}</span>
      </div>
      <div style="margin-top:6px;color:#64786c;font-size:11px;line-height:1.6">
        Skor kesesuaian <strong style="color:#10231a">${p.skor}</strong> · Keyakinan ${p.keyakinan}%<br/>
        Luas zona ± ${formatNumber(p.luas_ha)} ha<br/>
        Padi ${p.kelas_padi} · Jagung ${p.kelas_jagung}<br/>
        Kacang tanah ${p.kelas_kacang} · Ubi kayu ${p.kelas_ubi}
      </div>
      <div style="margin-top:7px;padding-top:7px;border-top:1px solid #eef3ef;color:${meta.text};font-size:10.5px;font-weight:600">
        ${meta.label}
      </div>
    </div>`
}

export default function MapView({
  boundary,
  districts,
  zones,
  sensors = [],
  basemap = 'satelit',
  showZones = true,
  showDistricts = true,
  showSensors = true,
  showLabels = false,
  selectedZoneId,
  selectedSensorId,
  onSelectZone,
  onSelectSensor,
  focusBounds,
  legend = true,
  className = 'h-[380px]',
  children,
}) {
  const mapRef = useRef(null)
  const tiles = BASEMAPS[basemap] || BASEMAPS.satelit

  const zoneStyle = useMemo(
    () => (feature) => {
      const meta = CLASS_META[feature.properties.kelas] || CLASS_META.S2
      return {
        color: 'rgba(255,255,255,0.92)',
        weight: 0.8,
        opacity: 0.9,
        fillColor: meta.color,
        fillOpacity: basemap === 'satelit' ? 0.56 : 0.68,
      }
    },
    [basemap],
  )

  const districtStyle = useMemo(
    () => ({
      color: basemap === 'satelit' ? 'rgba(255,255,255,0.85)' : 'rgba(23,93,57,0.55)',
      weight: 1.2,
      opacity: 0.9,
      fillOpacity: 0,
      dashArray: undefined,
    }),
    [basemap],
  )

  const sensorIcon = (selected) =>
    L.divIcon({
      className: '',
      html: `<span class="sensor-marker ${selected ? 'is-selected' : ''}"></span>`,
      iconSize: [15, 15],
      iconAnchor: [7.5, 7.5],
    })

  const zoneHandlers = useMemo(
    () => (feature, layer) => {
      const p = feature.properties
      layer.bindTooltip(`${p.kecamatan} · ${p.kelas}`, {
        className: 'zone-tooltip',
        direction: 'top',
        sticky: true,
      })
      layer.bindPopup(zonePopup(p), { maxWidth: 260 })
      layer.on({
        mouseover: (e) => {
          e.target.setStyle({ weight: 2, color: '#ffffff', fillOpacity: 0.85 })
          e.target.bringToFront()
        },
        mouseout: (e) => e.target.setStyle(zoneStyle(feature)),
        click: () => onSelectZone?.(p),
      })
    },
    [onSelectZone, zoneStyle],
  )

  const districtHandlers = useMemo(
    () => (feature, layer) => {
      if (showLabels) {
        layer.bindTooltip(feature.properties.name, {
          permanent: true,
          direction: 'center',
          className: 'district-label',
          interactive: false,
        })
      }
    },
    [showLabels],
  )

  return (
    <div
      role="region"
      aria-label="Peta interaktif Kabupaten Tabanan"
      className={cn('relative overflow-hidden rounded-xl bg-[#dce8e0]', className)}
    >
      {!boundary ? (
        <div
          role="status"
          aria-live="polite"
          aria-label="Memuat data spasial Tabanan"
          className="map-skeleton absolute inset-0 overflow-hidden"
        >
          <div className="absolute inset-0 opacity-80" aria-hidden="true">
            <div className="map-skeleton-blob absolute left-[16%] top-[20%] h-[54%] w-[46%] rounded-[42%]" />
            <div className="map-skeleton-blob absolute left-[48%] top-[14%] h-[34%] w-[26%] rounded-[45%]" />
            <div className="map-skeleton-blob absolute bottom-[18%] left-[34%] h-[16%] w-[18%] rounded-[45%]" />
          </div>
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-white/75 px-3 py-2.5 text-[11.5px] font-medium text-ink-700 backdrop-blur">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat data spasial Tabanan…
          </div>
        </div>
      ) : (
        <MapContainer
          ref={mapRef}
          center={TABANAN_CENTER}
          zoom={10}
          zoomControl={false}
          zoomSnap={0.25}
          zoomDelta={0.5}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer key={basemap} url={tiles.url} attribution={tiles.attribution} maxZoom={tiles.maxZoom} />
          <ZoomControl position="topleft" />
          <ScaleControl position="bottomright" imperial={false} maxWidth={90} />
          <FitBounds bounds={TABANAN_BOUNDS} focusBounds={focusBounds} />

          {showZones && zones ? (
            <GeoJSON
              key={`zones-${basemap}-${selectedZoneId || 'none'}`}
              data={zones}
              style={(feature) => {
                const base = zoneStyle(feature)
                if (selectedZoneId && feature.properties.id === selectedZoneId) {
                  return { ...base, weight: 2.4, color: '#ffffff', fillOpacity: 0.9 }
                }
                return base
              }}
              onEachFeature={zoneHandlers}
            />
          ) : null}

          {showDistricts && districts ? (
            <GeoJSON
              key={`districts-${basemap}-${showLabels}`}
              data={districts}
              style={districtStyle}
              onEachFeature={districtHandlers}
              interactive={false}
            />
          ) : null}

          {boundary ? (
            <GeoJSON
              data={boundary}
              style={{ color: '#ffffff', weight: 2.2, opacity: 0.95, fillOpacity: 0 }}
              interactive={false}
            />
          ) : null}

          {showSensors
            ? sensors.map((s) => (
                <Marker
                  key={s.id}
                  position={[s.lat, s.lng]}
                  icon={sensorIcon(selectedSensorId === s.id)}
                  eventHandlers={{ click: () => onSelectSensor?.(s) }}
                  title={`${s.name} · ${s.location}`}
                >
                  <Tooltip direction="top" offset={[0, -10]} className="zone-tooltip">
                    {s.name} · {s.location}
                  </Tooltip>
                  <Popup>
                    <div className="min-w-[160px]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-bold text-ink-900">
                          {s.name} — {s.location}
                        </p>
                        <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          {s.status === 'online' ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <div className="mt-1.5 text-[11px] leading-relaxed text-ink-500">
                        Kelembapan <strong className="text-ink-900">{s.moisture}%</strong> · pH{' '}
                        <strong className="text-ink-900">{Number(s.ph).toFixed(1)}</strong>
                        <br />
                        Suhu tanah {s.soilTemp} °C · udara {s.airTemp} °C
                      </div>
                    </div>
                  </Popup>
                </Marker>
              ))
            : null}

          {children}
        </MapContainer>
      )}

      {boundary ? (
        <button
          type="button"
          onClick={() =>
            mapRef.current?.flyToBounds(focusBounds || TABANAN_BOUNDS, { padding: [24, 24], duration: 0.6 })
          }
          className="absolute left-[10px] top-[88px] z-[500] grid h-[30px] w-[30px] place-items-center rounded-lg border border-[#e7efe9] bg-white text-brand-700 shadow-md transition-colors hover:bg-brand-50"
          title="Kembali ke Kabupaten Tabanan"
          aria-label="Kembali ke tampilan Kabupaten Tabanan"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      ) : null}

      {legend && boundary ? (
        <div className="map-legend pointer-events-none absolute bottom-3 left-3 z-[500] px-2.5 py-2">
          <div className="mb-1.5 flex items-center gap-1.5">
            <Layers3 className="h-3 w-3 text-brand-600" />
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-700">Kesesuaian Lahan</p>
          </div>
          <div className="space-y-1">
            {CLASS_ORDER.map((k) => (
              <div key={k} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: CLASS_META[k].color }} />
                <span className="text-[10px] font-medium text-ink-700">
                  {k} — {k === 'S1' ? 'Sangat Sesuai' : k === 'S2' ? 'Sesuai' : k === 'S3' ? 'Marginal' : 'Tidak Sesuai'}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
