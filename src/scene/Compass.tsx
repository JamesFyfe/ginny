import { compassPoint } from '../game/compass.ts'
import { formatCompassDist } from '../game/finding.ts'

/**
 * A heading-up compass. The top of the dial is where the camera is looking; the
 * card turns underneath. Ginny's craft mark turns to her nose. An orange tick
 * on the rim points at Percy when she is more than 5 m away, a blue one at the
 * board's mission target when it has a place to go, and a dot in its own colour
 * at each waypoint, a diamond at the patch the next upgrade needs, and a hollow ring at each deposit the
 * last Resource scanner pulse found. Mission distance is coarse; the pip hides
 * once Ginny is inside the search area.
 */

export type CompassMark = {
  /** Degrees clockwise from north, from Ginny to the target. */
  bearing: number
  metres: number
}

type CompassProps = {
  /** Camera look heading, degrees clockwise from north. */
  headingDeg: number
  /** Ginny's nose heading, so the craft mark can turn against the camera. */
  craftHeadingDeg: number
  /** Null when Ginny is close enough that the mark would only clutter the dial. */
  percy: CompassMark | null
  mission: CompassMark | null
  /** Waypoints, each in its colour, with a short name. */
  waypoints?: readonly (CompassMark & { color: string; label: string })[]
  /** The nearest patch the next upgrade needs, in its material's colour. */
  goal?: (CompassMark & { color: string; label: string }) | null
  /** Deposits the last scanner pulse found, each in its material's colour, nearest first. */
  scans?: readonly (CompassMark & { color: string; label: string })[]
  /** Where the wind blows from, degrees clockwise from north, and its speed. */
  wind: { fromDeg: number; speed: number }
}

const size = 72
const c = size / 2
const rim = 32

const cardinals = [
  { label: 'N', deg: 0 },
  { label: 'E', deg: 90 },
  { label: 'S', deg: 180 },
  { label: 'W', deg: 270 },
] as const

function polar(relativeDeg: number, radius: number) {
  const a = (relativeDeg * Math.PI) / 180
  return { x: c + Math.sin(a) * radius, y: c - Math.cos(a) * radius }
}

function formatMetres(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`
}

function Pip({ mark, heading, className }: { mark: CompassMark; heading: number; className: string }) {
  // A short tick across the rim.
  const rel = mark.bearing - heading
  const outer = polar(rel, rim + 2)
  const inner = polar(rel, rim - 5)
  return <line className={className} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} />
}

/** A diamond on the rim, so it reads apart from the waypoints' dots and the scanner's rings. */
function GoalPip({ mark, heading }: { mark: CompassMark & { color: string }; heading: number }) {
  const at = polar(mark.bearing - heading, rim + 1)
  return <path className="compass-patch" d={`M${at.x} ${at.y - 4.5}L${at.x + 4.5} ${at.y}L${at.x} ${at.y + 4.5}L${at.x - 4.5} ${at.y}Z`} style={{ fill: mark.color }} />
}

export function Compass({ headingDeg, craftHeadingDeg, percy, mission, waypoints = [], goal = null, scans = [], wind }: CompassProps) {
  const heading = ((headingDeg % 360) + 360) % 360
  const craftTurn = ((((craftHeadingDeg - heading) % 360) + 360) % 360)
  const ticks = Array.from({ length: 24 }, (_, i) => i * 15)
  return (
    <div className="hud-compass">
      <svg className="compass-dial" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="compass-face" cx={c} cy={c} r={rim} />
        {ticks.map((deg) => {
          const major = deg % 90 === 0
          const inner = polar(deg - heading, rim - (major ? 6 : 3))
          const outer = polar(deg - heading, rim)
          return (
            <line
              key={deg}
              className={major ? 'compass-tick major' : 'compass-tick'}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
            />
          )
        })}
        {cardinals.map(({ label, deg }) => {
          const at = polar(deg - heading, rim - 13)
          return (
            <text key={label} className={label === 'N' ? 'compass-letter north' : 'compass-letter'} x={at.x} y={at.y}>
              {label}
            </text>
          )
        })}
        {waypoints.map((mark, index) => {
          const at = polar(mark.bearing - heading, rim + 1)
          return <circle key={index} className="compass-waypoint" cx={at.x} cy={at.y} r={3.2} style={{ fill: mark.color }} />
        })}
        {scans.map((mark, index) => {
          const at = polar(mark.bearing - heading, rim + 1)
          return <circle key={`scan-${index}`} className="compass-scan" cx={at.x} cy={at.y} r={2.6} style={{ stroke: mark.color }} />
        })}
        {goal ? <GoalPip mark={goal} heading={heading} /> : null}
        {mission ? <Pip mark={mission} heading={heading} className="compass-pip goal" /> : null}
        {percy ? <Pip mark={percy} heading={heading} className="compass-pip percy" /> : null}
        {/* Ginny in the middle, nose along her heading, and the lubber mark for the camera. */}
        <polygon
          className="compass-craft"
          points={`${c},${c - 6} ${c - 4},${c + 5} ${c},${c + 3} ${c + 4},${c + 5}`}
          transform={`rotate(${craftTurn} ${c} ${c})`}
        />
        <polygon className="compass-lubber" points={`${c},${c - rim + 7} ${c - 4},${c - rim - 1} ${c + 4},${c - rim - 1}`} />
      </svg>
      <div className="compass-legend">
        <span className="compass-heading">
          {compassPoint(heading)} <small>{Math.round(heading) % 360}°</small>
        </span>
        {percy ? <span className="compass-key percy">Percy {formatMetres(percy.metres)}</span> : null}
        {mission ? <span className="compass-key goal">Mission {formatCompassDist(mission.metres)}</span> : null}
        {goal ? (
          <span className="compass-key patch" style={{ ['--waypoint' as string]: goal.color }}>
            {goal.label} {formatMetres(goal.metres)}
          </span>
        ) : null}
        {waypoints.map((mark, index) => (
          <span key={index} className="compass-key waypoint" style={{ ['--waypoint' as string]: mark.color }}>
            {mark.label} {formatMetres(mark.metres)}
          </span>
        ))}
        {scans.length > 0 ? (
          <span className="compass-key scan" style={{ ['--waypoint' as string]: scans[0].color }}>
            Scan: {scans[0].label} {formatMetres(scans[0].metres)}
            {scans.length > 1 ? ` +${scans.length - 1}` : ''}
          </span>
        ) : null}
        <span className="compass-key wind">
          Wind {wind.speed.toFixed(1)} m/s from {compassPoint(wind.fromDeg)}
        </span>
      </div>
    </div>
  )
}
