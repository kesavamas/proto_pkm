import { useEffect, useState } from 'react'

let cache = null
let inflight = null

async function load() {
  if (cache) return cache
  if (!inflight) {
    const base = import.meta.env.BASE_URL
    inflight = Promise.all([
      fetch(`${base}data/tabanan.geojson`).then((r) => r.json()),
      fetch(`${base}data/kecamatan.geojson`).then((r) => r.json()),
      fetch(`${base}data/zones.geojson`).then((r) => r.json()),
    ]).then(([boundary, districts, zones]) => {
      cache = { boundary, districts, zones }
      return cache
    })
  }
  return inflight
}

export function useGeoData() {
  const [data, setData] = useState(cache)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    if (!cache) {
      load()
        .then((d) => !cancelled && setData(d))
        .catch((e) => !cancelled && setError(e))
    }
    return () => {
      cancelled = true
    }
  }, [])

  return { data, error, loading: !data && !error }
}
