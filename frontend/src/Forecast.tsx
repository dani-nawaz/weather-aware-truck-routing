import { useEffect, useState } from 'react'
import { CloudSun, Play, Pause } from '@phosphor-icons/react'
import { localTime, type Plan } from './model'
export function Forecast({
  plan,
  hour,
  setHour,
}: {
  plan: Plan
  hour: number
  setHour: (h: number) => void
}) {
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    if (hour >= 48) return
    const timer = setTimeout(() => {
      if (hour === 47) setPlaying(false)
      setHour(hour + 1)
    }, 520)
    return () => clearTimeout(timer)
  }, [playing, hour, setHour])
  return (
    <section className="forecast" aria-label="Forecast timeline">
      <div className="forecast-title">
        <span>
          <CloudSun size={20} />
          Forecast timeline
        </span>
        <time>
          {localTime(Date.parse(plan.trip.departure) + hour * 3600000, plan.trip.zone, true)}
        </time>
      </div>
      <div className="slider-row">
        <button
          className="play"
          aria-label={playing ? 'Pause forecast' : 'Play forecast'}
          onClick={() => {
            if (!playing && hour === 48) setHour(0)
            setPlaying((v) => !v)
          }}
        >
          {playing ? <Pause weight="fill" /> : <Play weight="fill" />}
        </button>
        <div className="slider-stack">
          <input
            type="range"
            min="0"
            max="48"
            value={hour}
            aria-label="Hours after departure"
            aria-valuetext={hour + ' hours after departure'}
            style={{
              background:
                'linear-gradient(to right, #24684e ' +
                (hour / 48) * 100 +
                '%, #d6ddd6 ' +
                (hour / 48) * 100 +
                '%)',
            }}
            onChange={(e) => {
              setPlaying(false)
              setHour(+e.target.value)
            }}
          />
          <div className="ticks">
            {[0, 12, 24, 36, 48].map((n) => (
              <span key={n}>{n ? '+' + n + 'h' : 'Departure'}</span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
