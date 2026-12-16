import { useMemo } from 'react'
import { AdditiveBlending, ConeGeometry, DoubleSide, Object3D } from 'three'
import { lightShining } from '../game/campaign.ts'
import { useCampaign } from '../state/campaign.ts'

/**
 * Ginny's landing light: a spot under the body, aimed ahead and down, with a
 * faint glow cone so it reads in the air. Lives in a group FlightWorld moves
 * with the craft each frame (forward is -z, up is +y in that frame). On only
 * while the light is fitted and switched on (L).
 */
const landingLightTuning = {
  /** Under the body, a little forward, m. */
  position: [0, -0.12, -0.08] as const,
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
} as const

export function LandingLight() {
  const on = useCampaign((state) => lightShining(state.live))
  const target = useMemo(() => new Object3D(), [])
  const t = landingLightTuning
  const aim = useMemo(() => [0, -Math.sin(t.dip) * 10, -Math.cos(t.dip) * 10] as const, [t.dip])
  // A cone with its tip at the lamp, opening along -y, then pitched onto the aim.
  const cone = useMemo(() => {
    const radius = Math.tan(t.angle) * t.coneLength
    const geometry = new ConeGeometry(radius, t.coneLength, 24, 1, true)
    geometry.translate(0, -t.coneLength / 2, 0)
    return geometry
  }, [t.angle, t.coneLength])

  // The spot stays in the scene at zero when off: adding and removing a light recompiles every material.
  return (
    <group position={t.position}>
      <primitive object={target} position={aim} />
      {/* The target sits in the same rig, so the scene's matrix update keeps the beam on the aim. */}
      <spotLight
        target={target}
        color={t.color}
        intensity={on ? t.intensity : 0}
        distance={t.distance}
        decay={t.decay}
        angle={t.angle}
        penumbra={t.penumbra}
        castShadow={false}
      />
      {/* Pitched so the cone's -y axis runs along the aim: dip below the nose (-z). */}
      <mesh visible={on} geometry={cone} rotation={[Math.PI / 2 - t.dip, 0, 0]} renderOrder={3} frustumCulled={false}>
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
      <mesh visible={on} position={[0, -0.01, 0]}>
        <sphereGeometry args={[0.025, 10, 8]} />
        <meshBasicMaterial color={t.color} toneMapped={false} />
      </mesh>
    </group>
  )
}
