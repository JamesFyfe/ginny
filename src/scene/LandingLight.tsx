import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, Object3D, Quaternion, type Group, type Mesh, type MeshBasicMaterial, type SpotLight } from 'three'
import { lightShining } from '../game/campaign.ts'
import { approach } from '../game/motion.ts'
import { useCampaign } from '../state/campaign.ts'
import { airLight } from './airLight.ts'
import { finaleLive } from './finale.ts'

/**
 * Ginny's landing light: a wide spot under the body that points straight down,
 * however she leans, as a lamp hung level would. Lives in a group FlightWorld moves
 * with the craft each frame (forward is -z, up is +y in that frame). On only
 * while the light is fitted and switched on (L). The filament takes a moment to come up,
 * from a dull orange to white, and dies away faster.
 */
const landingLightTuning = {
  /** The lamp's glass under the front of the belly, left of the camera (light-1 in scripts/generate-upgrades.py), m from her feet. */
  position: [-0.061, 0.107, -0.053] as const,
  color: '#fff1dc',
  /** Candela-ish; the renderer uses physical falloff. */
  intensity: 50,
  distance: 60,
  decay: 1,
  /** Half-angle of the beam, radians. */
  angle: 1.02,
  /** Share of the beam that fades out toward its edge. */
  penumbra: 0.75,
  /** Brightness on dust in the beam a metre from the lamp, noon being 1. */
  onDust: 1.2,
  /** How quickly the filament heats and cools, 1/s, and its colour while still dull. */
  warm: 5,
  cool: 14,
  dull: '#ff8a3a',
} as const

const white = new Color(landingLightTuning.color)
const dull = new Color(landingLightTuning.dull)
const glow = new Color()
const turn = new Quaternion()

export function LandingLight() {
  const spot = useRef<SpotLight>(null)
  const rig = useRef<Group>(null)
  const bulb = useRef<Mesh>(null)
  const heat = useRef(0)
  const target = useMemo(() => new Object3D(), [])
  const t = landingLightTuning
  useEffect(() => {
    airLight.lampEdge.value = Math.cos(t.angle)
    airLight.lampCore.value = Math.cos(t.angle * (1 - t.penumbra))
  }, [t])

  useFrame((_, dt) => {
    const on = lightShining(useCampaign.getState().live)
    if (rig.current && (on || heat.current > 0)) {
      // Straight down in the world, in the frame of the leaning craft.
      target.position.set(0, -10, 0).applyQuaternion(rig.current.getWorldQuaternion(turn).invert())
      target.updateMatrixWorld()
    }
    if (spot.current && heat.current > 0) {
      spot.current.getWorldPosition(airLight.lampAt.value)
      target.getWorldPosition(airLight.lampAim.value).sub(airLight.lampAt.value).normalize()
    }
    const goal = on ? finaleLive.lamp : 0
    if (heat.current === goal && bulb.current?.visible === on) return
    heat.current += (goal - heat.current) * approach(goal > heat.current ? t.warm : t.cool, dt)
    if (Math.abs(goal - heat.current) < 0.004) heat.current = goal
    if (!spot.current || !bulb.current) return
    // Light rises much faster than heat does.
    const lit = heat.current ** 3
    glow.copy(dull).lerp(white, heat.current ** 2)
    spot.current.intensity = t.intensity * lit
    spot.current.color.copy(glow)
    airLight.lamp.value.copy(glow).multiplyScalar(t.onDust * lit)
    ;(bulb.current.material as MeshBasicMaterial).color.copy(glow).multiplyScalar(0.05 + 0.95 * heat.current)
    bulb.current.visible = heat.current > 0
  })

  // The spot stays in the scene at zero when off: adding and removing a light recompiles every material.
  return (
    <group ref={rig} position={t.position}>
      <primitive object={target} />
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
      <mesh ref={bulb} visible={false}>
        <sphereGeometry args={[0.0115, 12, 8]} />
        <meshBasicMaterial color={t.color} toneMapped={false} />
      </mesh>
    </group>
  )
}
