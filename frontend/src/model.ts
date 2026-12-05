export type Point = [number, number]
export type Place = { label: string; point: Point; zone?: string | null }
export type Trip = {
  origin: Place
  destination: Place
  departure: string
  zone: string
  load: number
  spacing: number
}
export type Risk = 0 | 1 | 2 | 3 | 4 | null
export type Stop = {
  mile: number
  point: Point
  eta: string
  risk: Risk
  reason: string
  wind: number | null
  rain: number | null
  snow: number | null
}
export type Route = {
  id: string
  name: string
  miles: number
  seconds: number
  geometry: Point[]
  checkpoints: Stop[]
  status: 'eligible' | 'blocked' | 'incomplete'
  milesByRisk: number[]
  severeMiles: number
  highMiles: number
  averageRisk: number | null
}
export type Corridor = { points: Point[]; size: Point; frames: Risk[][] }
export type Plan = {
  source: 'example' | 'live'
  created: string
  trip: Trip
  routes: Route[]
  recommended: string | null
  reason: string
  corridor: Corridor
}
export const levels = ['Low', 'Moderate', 'High', 'Severe', 'No Travel']
export const colors = ['#368760', '#c5982c', '#ce6e34', '#bc4043', '#602639']
export const color = (level: Risk) => (level === null ? '#788280' : colors[level])
export const levelName = (level: Risk) => (level === null ? 'Unknown' : levels[level])
export const number = (n: number) => Math.round(n).toLocaleString('en-US')
export const duration = (s: number) => {
  const mins = Math.round(s / 60)
  return mins >= 60
    ? Math.floor(mins / 60) + 'h ' + String(mins % 60).padStart(2, '0') + 'm'
    : mins + 'm'
}
export const localTime = (iso: string | number, zone: string, date = false) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    ...(date ? ({ month: 'short', day: 'numeric' } as const) : {}),
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso))
export function localInput(zone: string, when = new Date(Date.now() + 3600000)) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(when)
  return parts.replace(' ', 'T')
}
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options)
  let value
  try {
    value = await response.json()
  } catch {
    throw new Error('The server could not respond. Please try again shortly.')
  }
  if (!response.ok) throw new Error(value.error || 'The request failed. Please try again.')
  return value as T
}
