import { flightDistance, flightTime } from '../game/flightRecord.ts'
import { useCampaign } from '../state/campaign.ts'

/** Menu page: every flight so far, added up. */
export function FlightRecordPage() {
  const record = useCampaign((state) => state.live.record)
  const rows: [string, string][] = [
    ['Flights', String(record.flights)],
    ['Time in the air', flightTime(record.seconds)],
    ['Distance flown', flightDistance(record.metres)],
    ['Longest flight', flightDistance(record.longest)],
    ['Greatest height', `${record.highest.toFixed(1)} m`],
    ['Top speed', `${record.fastest.toFixed(1)} m/s`],
  ]
  return (
    <>
      <dl className="flight-record">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt className="label">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="menu-text">The real Ingenuity made 72 flights on Mars and covered 17 km.</p>
    </>
  )
}
