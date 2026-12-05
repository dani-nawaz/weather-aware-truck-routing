import { useEffect, useRef, useState } from 'react'
import maplibregl, { type CanvasSource, type GeoJSONSource, type Map as MapView } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { FeatureCollection, LineString, Point as GeoPoint } from 'geojson'
import { ArrowsOutSimple, Minus, Plus, Stack, MapTrifold } from '@phosphor-icons/react'
import { baseStyle, weatherSurface } from './cartography'
import { color, duration, levelName, localTime, number, type Plan, type Route } from './model'

type Props = {
  plan: Plan
  selected: Route
  hour: number
  stop: number | null
  select: (id: string, index?: number) => void
}
export default function RouteMap({ plan, selected, hour, stop, select }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapView | null>(null)
  const surface = useRef<ReturnType<typeof weatherSurface> | null>(null)
  const fit = useRef<() => void>(() => {})
  const latest = useRef({ select, selected, hour, stop })
  const [ready, setReady] = useState(0)
  const [heat, setHeat] = useState(true)
  const [failure, setFailure] = useState(false)
  useEffect(() => {
    latest.current = { select, selected, hour, stop }
  }, [select, selected, hour, stop])

  useEffect(() => {
    if (!container.current) return
    let m: MapView
    setFailure(false)
    try {
      m = new maplibregl.Map({
        container: container.current,
        style: baseStyle(plan.source === 'example'),
        center: plan.trip.origin.point,
        zoom: 6,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        maxPitch: 0,
        renderWorldCopies: false,
        maxZoom: plan.source === 'example' ? 10 : 16,
        ...(plan.source === 'example'
          ? {
              minZoom: 4.5,
              maxBounds: [
                [-94, 35],
                [-79, 47],
              ] as [[number, number], [number, number]],
            }
          : {}),
      })
    } catch {
      setFailure(true)
      return
    }
    map.current = m
    m.touchZoomRotate.disableRotation()
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    const bounds = new maplibregl.LngLatBounds()
    plan.routes.forEach((r) => r.geometry.forEach((p) => bounds.extend(p)))
    fit.current = () =>
      m.fitBounds(bounds, {
        padding: { top: 64, bottom: 65, left: 48, right: 48 },
        duration: 0,
        maxZoom: 10,
      })
    const size = new ResizeObserver(() => {
      m.resize()
      fit.current()
    })
    size.observe(container.current)
    const markers: maplibregl.Marker[] = []
    const subscriptions: { unsubscribe: () => void }[] = []
    const onLoad = () => {
      fit.current()
      const layer = weatherSurface(plan.corridor)
      surface.current = layer
      layer.draw(latest.current.hour)
      m.addSource('weather', {
        type: 'canvas',
        canvas: layer.canvas,
        coordinates: layer.coords,
        animate: false,
      })
      m.addLayer(
        {
          id: 'weather',
          source: 'weather',
          type: 'raster',
          paint: { 'raster-opacity': 0.55, 'raster-fade-duration': 0 },
        },
        'towns',
      )
      const routes: FeatureCollection<LineString> = {
        type: 'FeatureCollection',
        features: plan.routes.map((r) => ({
          type: 'Feature',
          properties: { id: r.id },
          geometry: { type: 'LineString', coordinates: r.geometry },
        })),
      }
      m.addSource('routes', { type: 'geojson', data: routes })
      m.addLayer({
        id: 'route-edge',
        source: 'routes',
        type: 'line',
        paint: { 'line-color': '#fffdf4', 'line-width': 6 },
      })
      m.addLayer({
        id: 'alternates',
        source: 'routes',
        type: 'line',
        paint: { 'line-color': '#627d83', 'line-width': 3, 'line-dasharray': [2, 1] },
      })
      m.addLayer({
        id: 'chosen',
        source: 'routes',
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#145e49', 'line-width': 4.6 },
      })
      m.addLayer({
        id: 'route-hit',
        source: 'routes',
        type: 'line',
        paint: { 'line-width': 14, 'line-opacity': 0 },
      })
      m.addSource('stops', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'checkpoints',
        source: 'stops',
        type: 'circle',
        paint: {
          'circle-radius': ['case', ['get', 'active'], 8, 4.5],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#fffdf4',
          'circle-stroke-width': 2,
        },
      })
      m.addLayer({
        id: 'stop-hit',
        source: 'stops',
        type: 'circle',
        paint: { 'circle-radius': 11, 'circle-opacity': 0 },
      })
      subscriptions.push(
        m.on('click', (e) => {
          const hit = m.queryRenderedFeatures(e.point, { layers: ['stop-hit', 'route-hit'] })[0]
          if (hit)
            latest.current.select(
              hit.properties.id,
              hit.layer.id === 'stop-hit' ? Number(hit.properties.index) : undefined,
            )
        }),
      )
      for (const layerId of ['stop-hit', 'route-hit']) {
        subscriptions.push(
          m.on('mouseenter', layerId, () => {
            m.getCanvas().style.cursor = 'pointer'
          }),
        )
        subscriptions.push(
          m.on('mouseleave', layerId, () => {
            m.getCanvas().style.cursor = ''
          }),
        )
      }
      for (const [i, place] of [plan.trip.origin, plan.trip.destination].entries()) {
        const el = document.createElement('div')
        el.className = 'endpoint'
        el.textContent = i ? 'B' : 'A'
        el.title = place.label
        el.setAttribute('aria-label', place.label)
        markers.push(new maplibregl.Marker({ element: el }).setLngLat(place.point).addTo(m))
      }
      setReady((n) => n + 1)
    }
    m.once('load', onLoad)
    return () => {
      m.off('load', onLoad)
      subscriptions.forEach((listener) => listener.unsubscribe())
      size.disconnect()
      markers.forEach((marker) => marker.remove())
      m.remove()
      map.current = null
      surface.current = null
    }
  }, [plan])

  useEffect(() => {
    const m = map.current
    if (!m?.getSource('stops')) return
    m.setFilter('chosen', ['==', ['get', 'id'], selected.id])
    const stops: FeatureCollection<GeoPoint> = {
      type: 'FeatureCollection',
      features: plan.routes
        .flatMap((r) =>
          r.checkpoints.map((s, index) => ({
            type: 'Feature' as const,
            properties: {
              id: r.id,
              index,
              active: r.id === selected.id && index === stop,
              color: color(s.risk),
            },
            geometry: { type: 'Point' as const, coordinates: s.point },
          })),
        )
        .sort(
          (a, b) =>
            Number(a.properties.id === selected.id) - Number(b.properties.id === selected.id),
        ),
    }
    ;(m.getSource('stops') as GeoJSONSource).setData(stops)
  }, [plan, selected, stop, ready])

  useEffect(() => {
    const m = map.current
    const source = m?.getSource('weather') as CanvasSource | undefined
    if (!source || !m) return
    m.setLayoutProperty('weather', 'visibility', heat ? 'visible' : 'none')
    if (heat) {
      surface.current?.draw(hour)
      source.play()
      source.pause()
      m.triggerRepaint()
    }
  }, [hour, heat, ready])

  const checkpoint = stop === null ? null : selected.checkpoints[stop]
  return (
    <div className="mapstage" aria-label="Truck routes and weather corridor">
      <div className="mapcanvas" ref={container} />
      <div className="map-title">
        <MapTrifold size={18} />
        <span>Corridor map</span>
      </div>
      <button
        className={'map-layer ' + (heat ? 'layer-on' : '')}
        aria-pressed={heat}
        onClick={() => setHeat((v) => !v)}
      >
        <Stack size={16} />
        Weather layer
      </button>
      {failure && (
        <p className="map-failure" role="status">
          Map graphics are unavailable in this browser. Route details and weather readings are
          listed below.
        </p>
      )}
      <div className="map-readout">
        <strong>
          {selected.id} · Via {selected.name}
        </strong>
        <span>
          {checkpoint
            ? 'Mile ' +
              number(checkpoint.mile) +
              ' · ' +
              levelName(checkpoint.risk) +
              ' · ' +
              localTime(checkpoint.eta, plan.trip.zone)
            : duration(selected.seconds) +
              ' · ' +
              number(selected.miles) +
              ' mi · Arrives ' +
              localTime(selected.checkpoints.at(-1)!.eta, plan.trip.zone)}
        </span>
      </div>
      <div className="map-controls">
        <button aria-label="Zoom in" onClick={() => map.current?.zoomIn({ duration: 0 })}>
          <Plus />
        </button>
        <button aria-label="Zoom out" onClick={() => map.current?.zoomOut({ duration: 0 })}>
          <Minus />
        </button>
        <button aria-label="Fit all routes" onClick={() => fit.current()}>
          <ArrowsOutSimple />
        </button>
      </div>
    </div>
  )
}
