import { compassPoint } from '../game/compass.ts'
import { formatCompassDist } from '../game/finding.ts'

/**
 * A heading-up compass. The top of the dial is where the camera is looking; the
 * card turns underneath. Ginny's craft mark turns to her nose. A blue tick
 * on the rim points at Percy when she is more than 5 m away, an orange one at each place
 * the board's mission needs next, a pink one at the dust devil while it lasts, and a dot in its own colour
 * at each waypoint. Hollow rings follow active scans. Mission distance is coarse. A mission pip hides once Ginny
 * is inside the search area.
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
  /** Every place the mission's open steps are at: more than one when they can be done in any order. */
  missions: readonly CompassMark[]
  /** The dust devil, while there is one. */
  devil: CompassMark | null
  /** Waypoints, each in its colour, with a short name. */
  waypoints?: readonly (CompassMark & { color: string; label: string })[]
  /** All highlighted deposits on the dial, only the longer-lived one in the legend. */
  scans?: readonly (CompassMark & { id: string; color: string; label: string; marked: boolean; opacity: number })[]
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

export function Compass({ headingDeg, craftHeadingDeg, percy, missions, devil, waypoints = [], scans = [], wind }: CompassProps) {
  const marked = scans.find((scan) => scan.marked)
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
        {scans.map((mark) => {
          const at = polar(mark.bearing - heading, rim + 1)
          return (
            <circle key={mark.id} className="compass-scan" cx={at.x} cy={at.y} r={mark.marked ? 3 : 2.2} stroke={mark.color} opacity={mark.opacity} />
          )
        })}
        {waypoints.map((mark, index) => {
          const at = polar(mark.bearing - heading, rim + 1)
          return <circle key={index} className="compass-waypoint" cx={at.x} cy={at.y} r={3.2} style={{ fill: mark.color }} />
        })}
        {missions.map((mark, index) => <Pip key={index} mark={mark} heading={heading} className="compass-pip goal" />)}
        {devil ? <Pip mark={devil} heading={heading} className="compass-pip devil" /> : null}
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
        {missions.length > 0 ? (
          <span className="compass-key goal">Mission {missions.map((mark) => formatCompassDist(mark.metres)).join(' · ')}</span>
        ) : null}
        {devil ? <span className="compass-key devil">Dust devil {formatCompassDist(devil.metres)}</span> : null}
        {waypoints.map((mark, index) => (
          <span key={index} className="compass-key waypoint" style={{ ['--waypoint' as string]: mark.color }}>
            {mark.label} {formatMetres(mark.metres)}
          </span>
        ))}
        {marked && (
          <span className="compass-key scan" style={{ ['--scan' as string]: marked.color, opacity: marked.opacity }}>
            {marked.label} {formatMetres(marked.metres)}
          </span>
        )}
        <span className="compass-key wind">
          Wind {wind.speed.toFixed(1)} m/s from {compassPoint(wind.fromDeg)}
        </span>
      </div>
    </div>
  )
}
