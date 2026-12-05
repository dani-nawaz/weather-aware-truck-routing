import type { StyleSpecification } from 'maplibre-gl'
import type { Corridor, Point } from './model'

const mapAttribution =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a> · <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>'

export function baseStyle(example: boolean): StyleSpecification {
  return {
    version: 8,
    glyphs: example
      ? location.origin + '/map/font/{fontstack}/{range}.pbf'
      : 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      atlas: example
        ? {
            type: 'vector',
            tiles: [location.origin + '/map/{z}/{x}/{y}.pbf'],
            minzoom: 5,
            maxzoom: 7,
            bounds: [-92, 36.9, -81.6, 44.7],
            attribution: mapAttribution,
          }
        : {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet',
            attribution: mapAttribution,
          },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': '#f0eee4' } },
      {
        id: 'cover',
        type: 'fill',
        source: 'atlas',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        paint: { 'fill-color': '#d7dfcb', 'fill-opacity': 0.73 },
      },
      {
        id: 'parks',
        type: 'fill',
        source: 'atlas',
        'source-layer': 'park',
        paint: { 'fill-color': '#d3dfc8', 'fill-opacity': 0.65 },
      },
      {
        id: 'lakes',
        type: 'fill',
        source: 'atlas',
        'source-layer': 'water',
        paint: { 'fill-color': '#b4d9d9' },
      },
      {
        id: 'rivers',
        type: 'line',
        source: 'atlas',
        'source-layer': 'waterway',
        paint: { 'line-color': '#abcacb', 'line-width': 1.2 },
      },
      {
        id: 'borders',
        type: 'line',
        source: 'atlas',
        'source-layer': 'boundary',
        filter: ['<=', ['get', 'admin_level'], 4],
        paint: { 'line-color': '#abae9f', 'line-width': 1.2, 'line-dasharray': [4, 3] },
      },
      {
        id: 'roads',
        type: 'line',
        source: 'atlas',
        'source-layer': 'transportation',
        filter: [
          'in',
          ['get', 'class'],
          ['literal', ['motorway', 'trunk', 'primary', 'secondary']],
        ],
        paint: {
          'line-color': '#d0bfa7',
          'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 9, 2.4],
        },
      },
      {
        id: 'towns',
        type: 'symbol',
        source: 'atlas',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'state']]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 12],
          'text-size': ['match', ['get', 'class'], 'state', 13, 'city', 12, 10],
          'text-letter-spacing': 0.03,
          'text-padding': 4,
        },
        paint: { 'text-color': '#485c52', 'text-halo-color': '#f3f1e8', 'text-halo-width': 1.4 },
      },
    ],
  }
}

export function weatherSurface(grid: Corridor) {
  const [dx, dy] = grid.size
  const xs = grid.points.map((p) => p[0]),
    ys = grid.points.map((p) => p[1])
  const left = Math.min(...xs) - dx * 1.5,
    top = Math.max(...ys) + dy * 1.5
  const w = Math.round((Math.max(...xs) - Math.min(...xs)) / dx) + 3
  const h = Math.round((Math.max(...ys) - Math.min(...ys)) / dy) + 3
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const palette = ['#79b89e', '#e4c45f', '#ef9652', '#d95c60', '#8b4165']
  const coords: [Point, Point, Point, Point] = [
    [left, top],
    [left + w * dx, top],
    [left + w * dx, top - h * dy],
    [left, top - h * dy],
  ]
  function draw(hour: number) {
    ctx.clearRect(0, 0, w, h)
    grid.points.forEach(([x, y], i) => {
      const risk = grid.frames[hour][i]
      if (risk !== null) {
        ctx.fillStyle = palette[risk]
        ctx.fillRect(Math.floor((x - left) / dx), Math.floor((top - y) / dy), 1, 1)
      }
    })
  }
  return { canvas, coords, draw }
}
