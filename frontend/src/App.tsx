import { useEffect, useRef, useState } from 'react'
import { ArrowClockwise, BookOpen, Circle, Path, Plus, Warning } from '@phosphor-icons/react'
import { TripDialog } from './TripDialog'
import { TripResults } from './TripResults'
import { Methodology } from './Methodology'
import { api, type Plan, type Trip } from './model'
function Header({ onHelp }: { onHelp: () => void }) {
  return (
    <header className="topbar">
      <div className="nav-inner">
        <a className="brand" href="/" aria-label="Haulcast home">
          <img alt="" src="/mark.svg" />
          Haulcast
        </a>
        <div className="nav-separator" />
        <span className="nav-active">
          <Path size={17} />
          Route planner
        </span>
        <button className="method" onClick={onHelp}>
          <BookOpen size={17} />
          Methodology
        </button>
      </div>
    </header>
  )
}
export default function App() {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [dialog, setDialog] = useState<'trip' | 'help' | null>(null)
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'error'; message?: string }>({
    status: 'idle',
  })
  const [lastTrip, setLastTrip] = useState<Trip | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    api<Plan>('/example.json', { signal: controller.signal })
      .then(setPlan)
      .catch((e) => {
        if (!controller.signal.aborted) setState({ status: 'error', message: e.message })
      })
    return () => {
      controller.abort()
      request.current?.abort()
    }
  }, [])
  async function compare(trip: Trip) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLastTrip(trip)
    setDialog(null)
    setState({ status: 'loading' })
    try {
      const next = await api<Plan>('/api/trips/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trip),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setPlan(next)
      setState({ status: 'idle' })
    } catch (e) {
      if (!controller.signal.aborted) setState({ status: 'error', message: (e as Error).message })
    }
  }
  return (
    <>
      <a className="skip" href="#workspace">
        Skip to trip planner
      </a>
      <Header onHelp={() => setDialog('help')} />
      <main id="workspace">
        <div className="page-heading">
          <div>
            <h1>Trip overview</h1>
            <p>Compare routes against the weather ahead.</p>
          </div>
          <button className="primary" disabled={!plan} onClick={() => setDialog('trip')}>
            <Plus weight="bold" size={17} />
            Plan a trip
          </button>
        </div>
        {state.status === 'error' && (
          <div role="alert" className="alert">
            <Warning size={18} />
            <span>{state.message}</span>
            {lastTrip ? (
              <button onClick={() => compare(lastTrip)}>
                <ArrowClockwise size={14} />
                Retry
              </button>
            ) : (
              <button onClick={() => location.reload()}>Reload</button>
            )}
          </div>
        )}
        {state.status === 'loading' && (
          <div role="status" className="working">
            <Circle size={12} weight="fill" />
            Calculating live routes and arrival forecasts…
          </div>
        )}
        {plan ? (
          <TripResults key={plan.created} plan={plan} onEdit={() => setDialog('trip')} />
        ) : (
          state.status !== 'error' && (
            <div className="initial" role="status">
              Loading example trip…
            </div>
          )
        )}
        {dialog === 'trip' && plan && (
          <TripDialog
            trip={lastTrip || plan.trip}
            savedDeparture={
              lastTrip?.departure ?? (plan.source === 'live' ? plan.trip.departure : undefined)
            }
            onClose={() => setDialog(null)}
            onPlan={compare}
          />
        )}
        {dialog === 'help' && <Methodology onClose={() => setDialog(null)} />}
      </main>
    </>
  )
}
