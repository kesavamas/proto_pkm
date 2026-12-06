import fs from 'node:fs'
import * as turf from '@turf/turf'

const DATA = 'public/data'
const CACHE = 'scripts/.cache'
fs.mkdirSync(CACHE, { recursive: true })
const ADM2 = `${CACHE}/adm2.geojson`
if (!fs.existsSync(ADM2)) {
  console.log('downloading geoBoundaries ADM2…')
  const url =
    'https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/IDN/ADM2/geoBoundaries-IDN-ADM2_simplified.geojson'
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download failed: ${res.status}`)
  fs.writeFileSync(ADM2, Buffer.from(await res.arrayBuffer()))
}
const raw = JSON.parse(fs.readFileSync(ADM2, 'utf8'))
const tabanan = raw.features.find((f) => /^tabanan$/i.test(f.properties.shapeName))
if (!tabanan) throw new Error('Tabanan not found')

// Keep the largest polygon if MultiPolygon, then simplify for the web.
let boundary = tabanan
if (boundary.geometry.type === 'MultiPolygon') {
  const polys = boundary.geometry.coordinates.map((coords, i) => ({
    type: 'Feature',
    properties: { i },
    geometry: { type: 'Polygon', coordinates: coords },
  }))
  polys.sort((a, b) => turf.area(b) - turf.area(a))
  boundary = polys[0]
}
boundary = turf.simplify(boundary, { tolerance: 0.0012, highQuality: true, mutate: false })
boundary.properties = { name: 'Kabupaten Tabanan', provinsi: 'Bali' }

const bbox = turf.bbox(boundary)
console.log('bbox', bbox)
console.log('area km2', turf.area(boundary) / 1e6)

// ---------------------------------------------------------------------------
// Kecamatan: approximate administrative centroids inside Tabanan.
// Voronoi cells are clipped to the regency boundary so the map reads like
// sub-district polygons without shipping a 60 MB national ADM3 file.
// ---------------------------------------------------------------------------
const KECAMATAN = [
  { name: 'Selemadeg Barat', lat: -8.468, lng: 114.944 },
  { name: 'Pupuan', lat: -8.352, lng: 114.985 },
  { name: 'Selemadeg', lat: -8.492, lng: 115.018 },
  { name: 'Selemadeg Timur', lat: -8.498, lng: 115.063 },
  { name: 'Penebel', lat: -8.415, lng: 115.071 },
  { name: 'Baturiti', lat: -8.327, lng: 115.135 },
  { name: 'Kerambitan', lat: -8.523, lng: 115.083 },
  { name: 'Tabanan', lat: -8.537, lng: 115.125 },
  { name: 'Marga', lat: -8.437, lng: 115.168 },
  { name: 'Kediri', lat: -8.573, lng: 115.158 },
]

const points = turf.featureCollection(
  KECAMATAN.map((k, i) => turf.point([k.lng, k.lat], { ...k, idx: i })),
)
const voronoi = turf.voronoi(points, { bbox })
const districtFeatures = []
for (const cell of voronoi.features) {
  const meta = KECAMATAN[cell.properties.idx]
  let clipped
  try {
    clipped = turf.intersect(turf.featureCollection([cell, boundary]))
  } catch {
    continue
  }
  if (!clipped) continue
  clipped = turf.simplify(clipped, { tolerance: 0.0008, highQuality: true, mutate: false })
  clipped.properties = { name: meta.name }
  districtFeatures.push(clipped)
}

// ---------------------------------------------------------------------------
// Suitability zones: jittered seed points -> Voronoi -> clipped to Tabanan.
// Irregular cells read like the patchwork of land units in the design.
// ---------------------------------------------------------------------------
let seed = 20261012
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
const step = 0.026
const seedPoints = []
for (let lat = bbox[1] + step * 0.45; lat < bbox[3]; lat += step) {
  for (let lng = bbox[0] + step * 0.45; lng < bbox[2]; lng += step) {
    const pt = turf.point([lng + (rnd() - 0.5) * step * 0.72, lat + (rnd() - 0.5) * step * 0.72])
    if (turf.booleanPointInPolygon(pt, boundary)) seedPoints.push(pt)
  }
}
const voronoiZones = turf.voronoi(turf.featureCollection(seedPoints), { bbox })
const center = [-8.49, 115.1]
const zones = []
let zi = 0
for (const cell of voronoiZones.features) {
  let piece
  try {
    piece = turf.intersect(turf.featureCollection([cell, boundary]))
  } catch {
    continue
  }
  if (!piece) continue
  const areaHa = turf.area(piece) / 10000
  if (areaHa < 45) continue
  piece = turf.simplify(piece, { tolerance: 0.0006, highQuality: true, mutate: false })

  const c = turf.centroid(piece)
  const [lng, lat] = c.geometry.coordinates
  const distKm = turf.distance(turf.point([center[1], center[0]]), c, { units: 'kilometers' })
  // North / highland is less suitable for paddy; the southern plain is best.
  const northness = Math.max(0, (lat + 8.46) * -1) * 180
  const noise = Math.sin(lng * 71.3) * 5.2 + Math.cos(lat * 93.7) * 4.6 + Math.sin((lng + lat) * 41.1) * 3.4
  const score = 92 - distKm * 0.85 - northness - noise * 0.55

  // Which district does the cell fall in?
  let district = 'Tabanan'
  for (const d of districtFeatures) {
    try {
      if (turf.booleanPointInPolygon(c, d)) {
        district = d.properties.name
        break
      }
    } catch {
      /* ignore */
    }
  }

  const padi = score + 1 - northness * 0.35
  const jagung = score + 5 - northness * 0.12
  const kacang = score + 3 - northness * 0.08
  const ubi = score + 9

  zones.push({
    type: 'Feature',
    properties: {
      id: `Z${String(++zi).padStart(3, '0')}`,
      kecamatan: district,
      skor: Math.round(Math.max(20, Math.min(99, score))),
      padi: Math.round(Math.max(20, Math.min(99, padi))),
      jagung: Math.round(Math.max(20, Math.min(99, jagung))),
      kacang: Math.round(Math.max(20, Math.min(99, kacang))),
      ubi: Math.round(Math.max(20, Math.min(99, ubi))),
      luas_ha: Math.round(areaHa),
      keyakinan: Math.round(72 + Math.abs(Math.sin(lng * 17 + lat * 29)) * 24),
    },
    geometry: piece.geometry,
  })
}

// Quantile classes so the map has the same visual mix as the design.
const sorted = [...zones].sort((a, b) => a.properties.skor - b.properties.skor)
const q = (p) => sorted[Math.floor((sorted.length - 1) * p)].properties.skor
const t1 = q(0.07) // N below
const t2 = q(0.25) // S3 below
const t3 = q(0.55) // S2 below
const classOf = (s) => (s <= t1 ? 'N' : s <= t2 ? 'S3' : s <= t3 ? 'S2' : 'S1')
const CROP_CLASS = (s) => (s >= 78 ? 'S1' : s >= 62 ? 'S2' : s >= 46 ? 'S3' : 'N')
for (const z of zones) {
  const p = z.properties
  p.kelas = classOf(p.skor)
  p.kelas_padi = CROP_CLASS(p.padi)
  p.kelas_jagung = CROP_CLASS(p.jagung)
  p.kelas_kacang = CROP_CLASS(p.kacang)
  p.kelas_ubi = CROP_CLASS(p.ubi)
}
console.log('zones', zones.length, 'thresholds', t1, t2, t3)
console.log(
  'class mix',
  ['S1', 'S2', 'S3', 'N'].map((k) => `${k}:${zones.filter((z) => z.properties.kelas === k).length}`).join(' '),
)

// Aggregate per district for the side panels.
for (const d of districtFeatures) {
  const inside = zones.filter((z) => z.properties.kecamatan === d.properties.name)
  const luas = inside.reduce((s, z) => s + z.properties.luas_ha, 0)
  const avg = inside.length
    ? Math.round(inside.reduce((s, z) => s + z.properties.skor, 0) / inside.length)
    : 0
  const counts = { S1: 0, S2: 0, S3: 0, N: 0 }
  inside.forEach((z) => (counts[z.properties.kelas] += z.properties.luas_ha))
  const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'S2'
  d.properties = {
    name: d.properties.name,
    kelas: dominant,
    skor: avg,
    luas_ha: Math.round(luas),
    zona: inside.length,
    s1_ha: Math.round(counts.S1),
    s2_ha: Math.round(counts.S2),
    s3_ha: Math.round(counts.S3),
    n_ha: Math.round(counts.N),
  }
}

// ---------------------------------------------------------------------------
// IoT sensor points (5 nodes, as in the proposal).
// ---------------------------------------------------------------------------
const sensors = [
  { id: 'IOT-01', name: 'Titik 1 — Tabanan', kecamatan: 'Tabanan', lat: -8.5365, lng: 115.1245 },
  { id: 'IOT-02', name: 'Titik 2 — Kediri', kecamatan: 'Kediri', lat: -8.573, lng: 115.156 },
  { id: 'IOT-03', name: 'Titik 3 — Selemadeg', kecamatan: 'Selemadeg', lat: -8.493, lng: 115.033 },
  { id: 'IOT-04', name: 'Titik 4 — Penebel', kecamatan: 'Penebel', lat: -8.418, lng: 115.072 },
  { id: 'IOT-05', name: 'Titik 5 — Baturiti', kecamatan: 'Baturiti', lat: -8.332, lng: 115.131 },
].map((s) => ({ ...s, status: 'online' }))

const roundCoords = (coords) =>
  Array.isArray(coords[0])
    ? coords.map(roundCoords)
    : coords.map((n) => Math.round(n * 10000) / 10000)

for (const f of [boundary, ...districtFeatures, ...zones]) {
  f.geometry.coordinates = roundCoords(f.geometry.coordinates)
}

const fc = (features) => ({ type: 'FeatureCollection', features })
fs.writeFileSync(`${DATA}/tabanan.geojson`, JSON.stringify(fc([boundary])))
fs.writeFileSync(`${DATA}/kecamatan.geojson`, JSON.stringify(fc(districtFeatures)))
fs.writeFileSync(`${DATA}/zones.geojson`, JSON.stringify(fc(zones)))
fs.writeFileSync(`${DATA}/sensors.json`, JSON.stringify(sensors, null, 2))

const size = (f) => `${(fs.statSync(`${DATA}/${f}`).size / 1024).toFixed(1)} KB`
console.log('written', ['tabanan.geojson', 'kecamatan.geojson', 'zones.geojson', 'sensors.json'].map((f) => `${f} ${size(f)}`).join(' | '))
