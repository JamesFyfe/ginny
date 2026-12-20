import { compassPoint } from '../game/compass.ts'

/**
 * A heading-up compass. The top of the dial is where Ginny's nose points; the
 * card turns underneath. An orange tick on the rim always points at Percy, a
 * blue one (the mission circles' blue) at the board's mission target when it has a
 * place to go, and a dot in its own colour at each waypoint (tagged deposits).
 */

export type CompassMark = {
  /** Degrees clockwise from north, from Ginny to the target. */
  bearing: number
  metres: number
}

type CompassProps = {
  headingDeg: number
  percy: CompassMark
  mission: CompassMark | null
  /** Waypoints on tagged deposits, each in its colour, with a short name. */
  waypoints?: readonly (CompassMark & { color: string; label: string })[]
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

export function Compass({ headingDeg, percy, mission, waypoints = [], wind }: CompassProps) {
  const heading = ((headingDeg % 360) + 360) % 360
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
        {mission ? <Pip mark={mission} heading={heading} className="compass-pip goal" /> : null}
        <Pip mark={percy} heading={heading} className="compass-pip percy" />
        {/* Ginny in the middle, nose up, and the lubber mark it reads against. */}
        <polygon className="compass-craft" points={`${c},${c - 6} ${c - 4},${c + 5} ${c},${c + 3} ${c + 4},${c + 5}`} />
        <polygon className="compass-lubber" points={`${c},${c - rim + 7} ${c - 4},${c - rim - 1} ${c + 4},${c - rim - 1}`} />
      </svg>
      <div className="compass-legend">
        <span className="compass-heading">
          {compassPoint(heading)} <small>{Math.round(heading) % 360}°</small>
        </span>
        <span className="compass-key percy">Percy {formatMetres(percy.metres)}</span>
        {mission ? <span className="compass-key goal">Mission {formatMetres(mission.metres)}</span> : null}
        {waypoints.map((mark, index) => (
          <span key={index} className="compass-key waypoint" style={{ ['--waypoint' as string]: mark.color }}>
            {mark.label} {formatMetres(mark.metres)}
          </span>
        ))}
        <span className="compass-key wind">
          Wind {wind.speed.toFixed(1)} m/s from {compassPoint(wind.fromDeg)}
        </span>
      </div>
    </div>
  )
}
