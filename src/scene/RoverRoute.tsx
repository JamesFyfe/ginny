import { Html } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { markerTuning } from '../config/markers.ts'
import { mapLabels, offRouteFlights, plan, roverRoutePlan, routeStops, type PlanPoint } from '../config/map.ts'
import { terrainTuning } from '../config/tuning.ts'
import { resamplePolyline } from '../game/map.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useSandbox } from '../state/sandbox.ts'
import { SleepTimeLapse } from './Sleep.tsx'
import { useSurvey } from './survey.ts'

/** Same blue as the mission circles, kept thin and faint so it guides without covering the ground. */
const routeStyle = { width: 0.35, step: 3, color: markerTuning.color, opacity: 0.5 } as const
const flightStyle = { width: 1.2, step: 3, dash: 14, gap: 10, color: markerTuning.color } as const
const poleHeight = 9

type P = { x: number; z: number }

/**
 * The rover's route from docs/map.md, painted on the ground, with a pole at each
 * stop. The blue path and the flags are a sandbox guide; Percy still drives this
 * line either way (src/game/rover.ts). Near the pad its wheels leave the painted
 * start to skirt the helicopter's pad (padExit in config/rover.ts).
 * It also hosts the sleep time-lapse camera.
 */
export function RoverRoute() {
  const sandbox = useSandbox((state) => state.on)
  const route = useMemo(() => ribbon(roverRoutePlan, routeStyle.width, routeStyle.step), [])
  const flights = useMemo(
    () => offRouteFlights.map((line) => ribbon(line, flightStyle.width, flightStyle.step, flightStyle)),
    [],
  )
  useEffect(() => () => [route, ...flights].forEach((geometry) => geometry.dispose()), [route, flights])

  return (
    <group>
      {sandbox ? (
        <mesh geometry={route} renderOrder={1}>
          <meshBasicMaterial
            color={routeStyle.color}
            transparent
            opacity={routeStyle.opacity}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        </mesh>
      ) : null}
      {flights.map((geometry, index) => (
        <mesh key={index} geometry={geometry} renderOrder={1}>
          <meshBasicMaterial
            color={flightStyle.color}
            toneMapped={false}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        </mesh>
      ))}
      {routeStops.map((stop) => (
        <StopPole key={stop.name} name={stop.name} at={stop.at} flag={sandbox} />
      ))}
      <MapLabels />
      {/* The sleep time-lapse camera lives in the flight scene; see Sleep.tsx. */}
      <SleepTimeLapse />
    </group>
  )
}

function StopPole({ name, at, flag }: { name: string; at: PlanPoint; flag: boolean }) {
  const survey = useSurvey((state) => state.on)
  if (!flag && !survey) return null
  const { x, z } = plan(at)
  const ground = terrainHeight(x, z, terrainTuning)
  return (
    <group position={[x, ground, z]}>
      {flag ? (
        <>
          <mesh position={[0, poleHeight / 2, 0]}>
            <cylinderGeometry args={[0.12, 0.12, poleHeight, 6]} />
            <meshBasicMaterial color="#f4efe4" />
          </mesh>
          <mesh position={[0.9, poleHeight - 0.6, 0]}>
            <boxGeometry args={[1.8, 1.1, 0.05]} />
            <meshBasicMaterial color="#e0533a" />
          </mesh>
        </>
      ) : null}
      {survey ? (
        <Html position={[0, poleHeight + 4, 0]} center zIndexRange={[20, 0]}>
          <span className="map-label stop">{name}</span>
        </Html>
      ) : null}
    </group>
  )
}

function MapLabels() {
  const survey = useSurvey((state) => state.on)
  if (!survey) return null
  return (
    <>
      {mapLabels.map((label) => {
        const { x, z } = plan(label.at)
        const y = terrainHeight(x, z, terrainTuning) + (label.minor ? 12 : 30)
        return (
          <Html key={label.name} position={[x, y, z]} center zIndexRange={[10, 0]}>
            <span className={label.minor ? 'map-label minor' : 'map-label'}>{label.name}</span>
          </Html>
        )
      })}
    </>
  )
}

/**
 * Flat strip draped on the terrain. Each edge vertex takes the highest ground
 * nearby, so the strip clears the coarse map mesh between its grid points.
 */
function ribbon(
  planPoints: readonly PlanPoint[],
  width: number,
  step: number,
  dashed?: { dash: number; gap: number },
): BufferGeometry {
  const points = resamplePolyline(
    planPoints.map((point) => plan(point)),
    step,
  )
  const positions: number[] = []
  const indices: number[] = []
  let travelled = 0
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)]
    const next = points[Math.min(points.length - 1, i + 1)]
    if (i > 0) travelled += Math.hypot(points[i].x - prev.x, points[i].z - prev.z)
    const dx = next.x - prev.x
    const dz = next.z - prev.z
    const length = Math.hypot(dx, dz) || 1
    const side = { x: -dz / length, z: dx / length }
    for (const sign of [-1, 1]) {
      const x = points[i].x + side.x * sign * (width / 2)
      const z = points[i].z + side.z * sign * (width / 2)
      positions.push(x, drapeHeight({ x, z }), z)
    }
    if (i === 0) continue
    const visible = !dashed || (travelled % (dashed.dash + dashed.gap)) < dashed.dash
    if (!visible) continue
    const a = (i - 1) * 2
    const b = i * 2
    // Counter-clockwise seen from above, so the strip faces up.
    indices.push(a, a + 1, b, a + 1, b + 1, b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function drapeHeight(point: P): number {
  const half = terrainTuning.size / 2
  const onPatch = Math.abs(point.x) < half && Math.abs(point.z) < half
  if (onPatch) return terrainHeight(point.x, point.z, terrainTuning) + 0.08
  let top = -Infinity
  for (const [ox, oz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) {
    top = Math.max(top, terrainHeight(point.x + ox, point.z + oz, terrainTuning))
  }
  return top + 0.5
}
