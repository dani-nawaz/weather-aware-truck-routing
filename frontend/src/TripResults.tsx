import { lazy, Suspense, useState } from 'react'
import {
  ArrowRight,
  CalendarBlank,
  Clock,
  MapPin,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Wind,
} from '@phosphor-icons/react'
import { colors, duration, levels, localTime, number, type Plan, type Route } from './model'
import { Checkpoints } from './Checkpoints'
import { Forecast } from './Forecast'
const RouteMap = lazy(() => import('./RouteMap'))
function Legend() {
  return (
    <div className="legend" aria-label="Weather risk levels">
      {levels.map((label, i) => (
        <span key={label}>
          <i style={{ background: colors[i] }} />
          {label}
        </span>
      ))}
    </div>
  )
}
function RouteChoice({
  route,
  active,
  best,
  onClick,
}: {
  route: Route
  active: boolean
  best: boolean
  onClick: () => void
}) {
  return (
    <button
      className={'route-choice ' + (active ? 'selected' : '')}
      aria-pressed={active}
      onClick={onClick}
    >
      <span className="route-top">
        <span className="route-id">{route.id}</span>
        {best && (
          <span className="best">
            <ShieldCheck size={13} weight="fill" />
            Recommended
          </span>
        )}
        {route.status !== 'eligible' && (
          <span className="blocked">{route.status === 'blocked' ? 'No Travel' : 'Incomplete'}</span>
        )}
        <span className="radio-dot" />
      </span>
      <strong>Via {route.name}</strong>
      <span className="route-meta">
        <Clock size={14} />
        {duration(route.seconds)}
        <i /> {number(route.miles)} mi
      </span>
      <span className="exposure" aria-hidden="true">
        {route.milesByRisk.map(
          (m, i) => m > 0 && <i key={i} style={{ flex: m, background: colors[i] }} />,
        )}
      </span>
      <span className="risk-summary">
        {number(route.severeMiles)} severe mi <b>·</b> {number(route.highMiles)} high mi
      </span>
    </button>
  )
}

export function TripResults({ plan, onEdit }: { plan: Plan; onEdit: () => void }) {
  const [selectedId, setSelectedId] = useState(plan.recommended ?? plan.routes[0].id)
  const [hour, setHour] = useState(0),
    [stop, setStop] = useState<number | null>(null)
  const selected = plan.routes.find((r) => r.id === selectedId) ?? plan.routes[0]
  function choose(id: string, index?: number) {
    setSelectedId(id)
    setStop(index ?? null)
  }
  return (
    <>
      <section className="trip-banner">
        <div className="trip-symbol">
          <Truck size={28} />
        </div>
        <div className="trip-info">
          <div className="trip-name">
            <h2>
              {plan.trip.origin.label} <ArrowRight size={19} /> {plan.trip.destination.label}
            </h2>
            <span className="source-tag">
              {plan.source === 'example' ? 'Example trip' : 'Live forecast'}
            </span>
          </div>
          <div className="trip-spec">
            <span>
              <CalendarBlank />
              {localTime(plan.trip.departure, plan.trip.zone, true)}
            </span>
            <span>
              <Truck />
              {number(plan.trip.load)} lb cargo
            </span>
            <span>
              <MapPin />
              {plan.trip.spacing} mi spacing
            </span>
          </div>
        </div>
        <button className="edit" onClick={onEdit}>
          <SlidersHorizontal size={17} />
          Edit trip
        </button>
      </section>
      <div className="workspace-grid">
        <aside className="comparison">
          <div className="aside-title">
            <h2>Route options</h2>
            <span>{plan.routes.length}</span>
          </div>
          <div className="route-list">
            {[...plan.routes]
              .sort((a, b) => Number(b.id === plan.recommended) - Number(a.id === plan.recommended))
              .map((r) => (
                <RouteChoice
                  key={r.id}
                  route={r}
                  active={r.id === selectedId}
                  best={r.id === plan.recommended}
                  onClick={() => choose(r.id)}
                />
              ))}
          </div>
          {plan.routes.length < 3 && (
            <p className="limited">
              The routing provider returned {plan.routes.length} distinct{' '}
              {plan.routes.length === 1 ? 'route' : 'routes'}.
            </p>
          )}
          <div className="decision">
            <ShieldCheck size={20} />
            <div>
              <h3>
                {plan.recommended
                  ? 'Why ' + plan.recommended + ' is recommended'
                  : 'No eligible route'}
              </h3>
              <p>{plan.reason}</p>
            </div>
          </div>
        </aside>
        <section className="map-panel">
          <Suspense fallback={<div className="mapstage initial">Loading corridor map…</div>}>
            <RouteMap plan={plan} selected={selected} hour={hour} stop={stop} select={choose} />
          </Suspense>
          <div className="legend-row">
            <span>Weather risk</span>
            <Legend />
          </div>
          <Forecast key={plan.created} plan={plan} hour={hour} setHour={setHour} />
        </section>
      </div>
      <Checkpoints
        key={selected.id + plan.created}
        route={selected}
        zone={plan.trip.zone}
        active={stop}
        onSelect={setStop}
      />
      <footer>
        <span>
          <Wind size={16} />
          Haulcast
        </span>
        <span>
          {plan.source === 'example'
            ? 'Example weather scenario'
            : 'Forecast retrieved ' + localTime(plan.created, plan.trip.zone, true)}{' '}
          · {plan.source === 'example' ? 'OpenStreetMap / Valhalla' : 'TomTom / Open-Meteo'}
        </span>
      </footer>
    </>
  )
}
