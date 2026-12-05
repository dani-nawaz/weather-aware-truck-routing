import { useState } from 'react'
import { MapPin, CaretDown } from '@phosphor-icons/react'
import { color, levelName, localTime, number, type Route, type Stop } from './model'
export function Checkpoints({
  route,
  zone,
  active,
  onSelect,
}: {
  route: Route
  zone: string
  active: number | null
  onSelect: (i: number) => void
}) {
  const selected = active !== null ? route.checkpoints[active] : null
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? route.checkpoints : route.checkpoints.slice(0, 4)
  function reading(value: number | null, digits: number, unit: string) {
    return value === null ? 'Unknown' : value.toFixed(digits) + ' ' + unit
  }
  return (
    <section className="checkpoint-section" id="checkpoint-detail">
      <div className="section-head">
        <div>
          <h2>Checkpoint weather</h2>
          <p>
            {route.id} · Via {route.name} · {route.checkpoints.length} checkpoints
          </p>
        </div>
        <MapPin size={24} />
      </div>
      {selected && (
        <div className="stop-detail" role="status">
          <MapPin size={17} />
          <span>
            <b>Mile {number(selected.mile)}</b> · {localTime(selected.eta, zone, true)} ·{' '}
            {levelName(selected.risk)} risk. {selected.reason}.
          </span>
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Checkpoint</th>
              <th>Arrival</th>
              <th>Wind</th>
              <th>Rain</th>
              <th>Snow</th>
              <th>Risk at arrival</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s: Stop, i) => (
              <tr key={s.mile} className={i === active ? 'active-stop' : ''}>
                <th>
                  <button onClick={() => onSelect(i)}>
                    <MapPin size={14} />
                    {i === 0
                      ? 'Origin'
                      : i === route.checkpoints.length - 1
                        ? 'Destination'
                        : 'Mile ' + number(s.mile)}
                  </button>
                </th>
                <td>{localTime(s.eta, zone)}</td>
                <td>{reading(s.wind, 0, 'mph')}</td>
                <td>{reading(s.rain, 2, 'in/hr')}</td>
                <td>{reading(s.snow, 2, 'in/hr')}</td>
                <td>
                  <span className="risk-label">
                    <i style={{ background: color(s.risk) }} />
                    {levelName(s.risk)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {route.checkpoints.length > 4 && (
        <button className="expand" onClick={() => setExpanded((v) => !v)}>
          {expanded
            ? 'Show fewer checkpoints'
            : 'Show all ' + route.checkpoints.length + ' checkpoints'}
          <CaretDown size={14} />
        </button>
      )}
    </section>
  )
}
