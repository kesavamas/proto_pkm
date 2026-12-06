export const TABANAN_BOUNDS = [
  [-8.6357, 114.9159],
  [-8.242, 115.2174],
]

export const TABANAN_CENTER = [-8.44, 115.07]

export const BASEMAPS = {
  satelit: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 18,
  },
  peta: {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    maxZoom: 19,
  },
}
