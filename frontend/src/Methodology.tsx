import { Dialog } from './TripDialog'
export function Methodology({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How routes are ranked" onClose={onClose}>
      <div className="explanation">
        <p>
          Each checkpoint uses the forecast for the truck’s expected arrival. The highest of wind,
          liquid rain and snowfall determines its risk.
        </p>
        <ol>
          <li>Fewest miles in Severe weather</li>
          <li>Fewest miles in High weather</li>
          <li>Lowest distance-weighted average risk</li>
          <li>Shortest travel time</li>
        </ol>
        <h3>Load adjustments</h3>
        <p>
          Winds of 55 mph or more block travel. At 45–54 mph, cargo over 30,000 lb also blocks
          travel. At 35–44 mph, cargo over 40,000 lb raises the risk to Severe.
        </p>
        <p>
          Each stretch inherits the higher of its two checkpoint risks. A blocked route or a route
          with incomplete coverage is ineligible for recommendation.
        </p>
        <h3>Forecast timeline</h3>
        <p>
          The slider inspects regional weather at one time. Checkpoint ratings stay anchored to each
          arrival. The example uses real road geometry and illustrative weather. Live trips use
          TomTom and Open-Meteo.
        </p>
      </div>
    </Dialog>
  )
}
