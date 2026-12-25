import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { workshopTuning } from '../config/workshop.ts'
import { goalPatch, liveGoal } from '../game/goal.ts'
import { materialById } from '../game/materials.ts'
import { pulseScanner, type ScanHit } from '../game/scanner.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { scannerOverlay } from './filterOverlay.ts'
import { recordingNow } from './recording.ts'
import { useFlightHud } from './hud.ts'
import { useMenu } from './menu.ts'
import { realSeconds, scanColor, scanHitAge, useScanner } from './scanner.ts'
import { useWorkshop } from './workshop.ts'

const look = {
  /** Sweep ring width as a share of its radius. */
  sweepWidth: 0.025,
  sweepOpacity: 0.55,
  /** Ground ring round each found deposit: never smaller than this, m, or this many times its radius. */
  markMinRadius: 3,
  markRadiusTimes: 1.6,
  markOpacity: 0.85,
  beamRadius: 0.5,
  beamOpacity: 0.45,
  /** The next upgrade's patch: quieter than a scan, and a beacon this share of a scan's height. */
  goalOpacity: 0.55,
  goalBeacon: 0.4,
  /** The mark fades over the last this many seconds. */
  fadeSeconds: 6,
  /** The other finds' ground rings, over scannerTuning.flashSeconds. */
  flashOpacity: 0.7,
}

/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse. A ring sweeps out from
 * Ginny to the fitted range, and the ground lights up for a moment round each deposit
 * it passes with samples left. Only the nearest one is marked, with a ring and a faint
 * beacon in its material's colour, for scannerTuning.showSeconds. Kept out of photos.
 * Rules in src/game/scanner.ts.
 */
export function ResourceScanner() {
  const overlay = useRef<Group>(null)
  const group = useRef<Group>(null)
  const sweep = useRef<Mesh>(null)
  const pulse = useScanner()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'KeyG' || event.repeat || event.metaKey || event.ctrlKey) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (useMenu.getState().page != null || useWorkshop.getState().open) return
      const hud = useFlightHud.getState()
      const campaign = useCampaign.getState()
      const now = realSeconds()
      const ground = terrainHeight(hud.craftX, hud.craftZ, terrainTuning)
      const eye = { x: hud.craftX, y: ground + hud.agl + scannerTuning.eyeHeight, z: hud.craftZ }
      const verdict = pulseScanner(campaign.live, eye, now, useScanner.getState().at, hud.crashed)
      campaign.notify(verdict.message)
      if (!verdict.ok) return
      useScanner.setState({ at: now, x: hud.craftX, y: ground + Math.min(hud.agl, 20) + 0.5, z: hud.craftZ, range: verdict.range, hits: verdict.hits })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const root = overlay.current
    scannerOverlay.group = root
    return () => {
      if (scannerOverlay.group === root) scannerOverlay.group = null
    }
  }, [])

  useFrame(() => {
    const root = group.current
    if (!root) return
    const state = useScanner.getState()
    const age = realSeconds() - state.at
    root.visible = age >= 0 && age <= scannerTuning.showSeconds && !recordingNow()
    if (!root.visible) return
    const ring = sweep.current
    if (ring) {
      const t = age / scannerTuning.sweepSeconds
      ring.visible = t < 1
      if (ring.visible) {
        ring.scale.setScalar(Math.max(0.01, t * state.range))
        ;(ring.material as MeshBasicMaterial).opacity = look.sweepOpacity * (1 - t * 0.6)
      }
    }
    for (const child of root.children) {
      const hit = child.userData.hit as ScanHit | undefined
      if (!hit) continue
      const marked = hit === state.hits[0]
      const since = scanHitAge(state, hit)
      const fade =
        since == null ? 0 : Math.max(0, marked ? Math.min(1, (scannerTuning.showSeconds - age) / look.fadeSeconds) : 1 - since / scannerTuning.flashSeconds)
      child.visible = fade > 0
      child.traverse((part) => {
        if (part instanceof Mesh) {
          const material = part.material as MeshBasicMaterial
          material.opacity = (part.userData.base as number) * fade
        }
      })
    }
  })

  return (
    <group ref={overlay}>
      <GoalRing />
      <group ref={group} visible={false}>
        <mesh ref={sweep} position={[pulse.x, pulse.y, pulse.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={21} frustumCulled={false}>
          <ringGeometry args={[1 - look.sweepWidth, 1, 96]} />
          <meshBasicMaterial
            color={scannerTuning.color}
            transparent
            opacity={look.sweepOpacity}
            depthTest={false}
            depthWrite={false}
            side={DoubleSide}
            blending={AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        {pulse.hits.map((hit, index) => {
          const marked = index === 0
          const ringOpacity = marked ? look.markOpacity : look.flashOpacity
          const { deposit } = hit
          const ground = terrainHeight(deposit.x, deposit.z, terrainTuning)
          const color = scanColor(hit)
          const radius = Math.max(look.markMinRadius, deposit.radius * look.markRadiusTimes)
          return (
            <group key={`${pulse.at}-${deposit.id}`} userData={{ hit }} position={[deposit.x, ground, deposit.z]} visible={false}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]} renderOrder={21} userData={{ base: ringOpacity }}>
                <ringGeometry args={[radius * 0.85, radius, 48]} />
                <meshBasicMaterial color={color} transparent opacity={ringOpacity} depthTest={false} depthWrite={false} side={DoubleSide} toneMapped={false} />
              </mesh>
              {marked ? (
                <mesh position={[0, scannerTuning.beaconHeight / 2, 0]} userData={{ base: look.beamOpacity }}>
                  <cylinderGeometry args={[look.beamRadius, look.beamRadius, scannerTuning.beaconHeight, 8, 1, true]} />
                  <meshBasicMaterial color={color} transparent opacity={look.beamOpacity} depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
                </mesh>
              ) : null}
            </group>
          )
        })}
      </group>
    </group>
  )
}

/** A ring and a low beacon at the patch the next upgrade needs, once Ginny is near enough to look for it. */
function GoalRing() {
  const live = useCampaign((state) => state.live)
  const x = useFlightHud((state) => Math.round(state.craftX / 10) * 10)
  const z = useFlightHud((state) => Math.round(state.craftZ / 10) * 10)
  const patch = goalPatch(live, liveGoal(live), x, z)
  if (!patch || patch.metres > workshopTuning.goalRingMetres) return null
  const { deposit } = patch
  const color = materialById(deposit.material)?.colour ?? scannerTuning.color
  const radius = Math.max(look.markMinRadius, deposit.radius * look.markRadiusTimes)
  const height = scannerTuning.beaconHeight * look.goalBeacon
  return (
    <group position={[deposit.x, terrainHeight(deposit.x, deposit.z, terrainTuning), deposit.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]} renderOrder={21}>
        <ringGeometry args={[radius * 0.92, radius, 48]} />
        <meshBasicMaterial color={color} transparent opacity={look.goalOpacity} depthTest={false} depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[look.beamRadius / 2, look.beamRadius / 2, height, 8, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={look.goalOpacity / 2} depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
      </mesh>
    </group>
  )
}
