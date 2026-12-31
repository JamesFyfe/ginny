import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, Color, ConeGeometry, DoubleSide, Object3D, type Mesh, type MeshBasicMaterial, type SpotLight } from 'three'
import { winchTuning } from '../config/winch.ts'
import { lightShining } from '../game/campaign.ts'
import { approach } from '../game/motion.ts'
import { useCampaign } from '../state/campaign.ts'
import { airLight } from './airLight.ts'
import { finaleLive } from './finale.ts'
import { winchLive } from './winch.ts'

/**
 * Ginny's landing light: a spot under the body, aimed ahead and down, with a
 * faint glow cone so it reads in the air. Lives in a group FlightWorld moves
 * with the craft each frame (forward is -z, up is +y in that frame). On only
 * while the light is fitted and switched on (L). The filament takes a moment to come up,
 * from a dull orange to white, and dies away faster.
 */
const landingLightTuning = {
  /** The lamp's glass under the front of the belly, left of the camera (light-1 in scripts/generate-upgrades.py), m from her feet. */
  position: [-0.061, 0.107, -0.053] as const,
  /** Aim: radians below the nose. */
  dip: 0.75,
  color: '#fff1dc',
  /** Candela-ish; the renderer uses physical falloff. */
  intensity: 60,
  distance: 60,
  decay: 1.4,
  /** Half-angle of the beam, radians. */
  angle: 0.55,
  penumbra: 0.6,
  /** The visible glow cone: length, m, and opacity at the lamp. */
  coneLength: 6,
  coneOpacity: 0.09,
  /** Brightness on dust in the beam a metre from the lamp, noon being 1. */
  onDust: 2,
  /** How quickly the filament heats and cools, 1/s, and its colour while still dull. */
  warm: 5,
  cool: 14,
  dull: '#ff8a3a',
} as const

const white = new Color(landingLightTuning.color)
const dull = new Color(landingLightTuning.dull)
const glow = new Color()

export function LandingLight() {
  const spot = useRef<SpotLight>(null)
  const beam = useRef<Mesh>(null)
  const bulb = useRef<Mesh>(null)
  const heat = useRef(0)
  const shown = useRef(1)
  const target = useMemo(() => new Object3D(), [])
  const t = landingLightTuning
  useEffect(() => {
    airLight.lampEdge.value = Math.cos(t.angle)
    airLight.lampCore.value = Math.cos(t.angle * (1 - t.penumbra))
  }, [t])
  const aim = useMemo(() => [0, -Math.sin(t.dip) * 10, -Math.cos(t.dip) * 10] as const, [t.dip])
  // A cone with its tip at the lamp, opening along -y, then pitched onto the aim.
  const cone = useMemo(() => {
    const radius = Math.tan(t.angle) * t.coneLength
    const geometry = new ConeGeometry(radius, t.coneLength, 24, 1, true)
    geometry.translate(0, -t.coneLength / 2, 0)
    return geometry
  }, [t.angle, t.coneLength])

  useFrame((_, dt) => {
    const on = lightShining(useCampaign.getState().live)
    if (spot.current && heat.current > 0) {
      spot.current.getWorldPosition(airLight.lampAt.value)
      target.getWorldPosition(airLight.lampAim.value).sub(airLight.lampAt.value).normalize()
    }
    const goal = on ? finaleLive.lamp : 0
    // The glow would hide the load hanging in it: it fades as the winch pays out.
    const out = winchLive.load && winchLive.cargo ? winchLive.load.length - winchTuning.stowed : 0
    const clear = 1 - Math.min(1, Math.max(0, out))
    if (heat.current === goal && beam.current?.visible === on && clear === shown.current) return
    shown.current = clear
    heat.current += (goal - heat.current) * approach(goal > heat.current ? t.warm : t.cool, dt)
    if (Math.abs(goal - heat.current) < 0.004) heat.current = goal
    if (!spot.current || !beam.current || !bulb.current) return
    // Light rises much faster than heat does.
    const lit = heat.current ** 3
    glow.copy(dull).lerp(white, heat.current ** 2)
    spot.current.intensity = t.intensity * lit
    spot.current.color.copy(glow)
    airLight.lamp.value.copy(glow).multiplyScalar(t.onDust * lit)
    const haze = beam.current.material as MeshBasicMaterial
    haze.opacity = t.coneOpacity * lit * clear
    haze.color.copy(glow)
    ;(bulb.current.material as MeshBasicMaterial).color.copy(glow).multiplyScalar(0.05 + 0.95 * heat.current)
    beam.current.visible = heat.current > 0
    bulb.current.visible = heat.current > 0
  })

  // The spot stays in the scene at zero when off: adding and removing a light recompiles every material.
  return (
    <group position={t.position}>
      <primitive object={target} position={aim} />
      {/* The target sits in the same rig, so the scene's matrix update keeps the beam on the aim. */}
      <spotLight
        ref={spot}
        target={target}
        color={t.color}
        intensity={0}
        distance={t.distance}
        decay={t.decay}
        angle={t.angle}
        penumbra={t.penumbra}
        castShadow={false}
      />
      {/* Pitched so the cone's -y axis runs along the aim: dip below the nose (-z). */}
      <mesh ref={beam} visible={false} geometry={cone} rotation={[Math.PI / 2 - t.dip, 0, 0]} renderOrder={3} frustumCulled={false}>
        <meshBasicMaterial
          color={t.color}
          transparent
          opacity={t.coneOpacity}
          blending={AdditiveBlending}
          depthWrite={false}
          fog={false}
          toneMapped={false}
          side={DoubleSide}
        />
      </mesh>
      <mesh ref={bulb} visible={false}>
        <sphereGeometry args={[0.0115, 12, 8]} />
        <meshBasicMaterial color={t.color} toneMapped={false} />
      </mesh>
    </group>
  )
}
