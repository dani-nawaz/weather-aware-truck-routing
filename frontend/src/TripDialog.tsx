import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, MagnifyingGlass, X } from '@phosphor-icons/react'
import { api, localInput, type Place, type Trip } from './model'

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={onClose}>
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={id}>{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function PlaceField({
  label,
  initial,
  onSelect,
}: {
  label: string
  initial: Place
  onSelect: (p: Place | null) => void
}) {
  const [query, setQuery] = useState(initial.label)
  const [selected, setSelected] = useState(true)
  const [results, setResults] = useState<Place[]>([])
  const [note, setNote] = useState('')
  const id = useId()
  useEffect(() => {
    if (selected || query.trim().length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const data = await api<{ places: Place[] }>('/api/places?q=' + encodeURIComponent(query), {
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        setResults(data.places)
        setNote(data.places.length ? '' : 'No matches. Try a city and state.')
      } catch (err) {
        if (!controller.signal.aborted) setNote((err as Error).message)
      }
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, selected])
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="place-input">
        <MagnifyingGlass size={16} />
        <input
          id={id}
          value={query}
          autoComplete="off"
          required
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected(false)
            setResults([])
            setNote(e.target.value.trim().length >= 2 ? 'Searching…' : '')
            onSelect(null)
          }}
        />
      </div>
      {results.length > 0 && (
        <ul className="suggestions" aria-label={label + ' matches'}>
          {results.map((place) => (
            <li key={place.label + place.point.join(',')}>
              <button
                type="button"
                onClick={() => {
                  setQuery(place.label)
                  setSelected(true)
                  setResults([])
                  setNote('')
                  onSelect(place)
                }}
              >
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && <small role="status">{note}</small>}
    </div>
  )
}

export function TripDialog({
  trip,
  savedDeparture,
  onClose,
  onPlan,
}: {
  trip: Trip
  savedDeparture?: string
  onClose: () => void
  onPlan: (trip: Trip) => void
}) {
  const [origin, setOrigin] = useState<Place | null>(trip.origin),
    [destination, setDestination] = useState<Place | null>(trip.destination)
  const [zone, setZone] = useState(trip.zone)
  const [date, setDate] = useState(() => {
    if (!savedDeparture) return localInput(trip.zone)
    if (savedDeparture.length === 16) return savedDeparture
    return localInput(trip.zone, new Date(savedDeparture))
  })
  const [load, setLoad] = useState(String(trip.load)),
    [spacing, setSpacing] = useState(trip.spacing)
  const [error, setError] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!origin || !destination) {
      setError('Choose both places from the search results.')
      return
    }
    if (origin.point.join() === destination.point.join()) {
      setError('Choose two different stops.')
      return
    }
    onPlan({ origin, destination, zone, departure: date, load: Number(load), spacing })
  }
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = [
    ...new Set(
      [
        zone,
        origin?.zone,
        browserZone,
        'America/New_York',
        'America/Chicago',
        'America/Denver',
        'America/Los_Angeles',
        'UTC',
      ].filter((v): v is string => !!v),
    ),
  ]
  return (
    <Dialog title="Plan a trip" onClose={onClose}>
      <form onSubmit={submit}>
        <PlaceField
          label="Origin"
          initial={trip.origin}
          onSelect={(p) => {
            setOrigin(p)
            if (p?.zone) {
              setZone(p.zone)
            }
          }}
        />
        <PlaceField label="Destination" initial={trip.destination} onSelect={setDestination} />
        <div className="form-grid">
          <label>
            Departure
            <input
              type="datetime-local"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Time zone
            <select value={zone} onChange={(e) => setZone(e.target.value)}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="form-grid">
          <label>
            Cargo weight (lb)
            <input
              type="number"
              step="1"
              min="0"
              max="200000"
              required
              value={load}
              onChange={(e) => setLoad(e.target.value)}
            />
          </label>
          <label>
            Checkpoint spacing
            <select value={spacing} onChange={(e) => setSpacing(Number(e.target.value))}>
              {[10, 25, 50].map((v) => (
                <option key={v} value={v}>
                  {v} miles
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <button type="submit" className="primary form-submit">
          Compare live routes <ArrowRight size={17} />
        </button>
      </form>
    </Dialog>
  )
}
