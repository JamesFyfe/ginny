import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, Sprite } from 'three'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { workshopTuning } from '../config/workshop.ts'
import { goalPatch, liveGoal } from '../game/goal.ts'
import { materialName, materialScanColour } from '../game/materials.ts'
import { pulseScanner, type ScanHit } from '../game/scanner.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { workshopUpgrades } from '../state/sandbox.ts'
import { scannerOverlay } from './filterOverlay.ts'
import { recordingNow } from './recording.ts'
import { useFlightHud } from './hud.ts'
import { useMenu } from './menu.ts'
import { usePadPress } from './pad.ts'
import { scanLabel } from './scanLabel.ts'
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
  /** The other finds' ground rings, and how long they take to fade at the end of scannerTuning.flashSeconds. */
  flashOpacity: 0.7,
  flashFadeSeconds: 3,
  /** Each find's name over it: metres above the ground, and its height as a share of the screen's. */
  labelLift: 5,
  labelScreen: 0.026,
}

/** G, or d-pad right: a pulse from where Ginny is, or a word on why not. */
function sendPulse() {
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

/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse. A ring sweeps out from
 * Ginny to the fitted range, and each deposit it passes with samples left gets a ring and
 * its name, in its material's scan colour, for scannerTuning.flashSeconds. One stays marked,
 * with a faint beacon too, for scannerTuning.showSeconds: the nearest, or the nearest of
 * the material a mission wants. Kept out of photos.
 * Rules in src/game/scanner.ts.
 */
export function ResourceScanner() {
  const overlay = useRef<Group>(null)
  const group = useRef<Group>(null)
  const sweep = useRef<Mesh>(null)
  const pulse = useScanner()

  usePadPress((button) => {
    if (button === 'right') sendPulse()
    // The landing light is the d-pad's other side, as L is on the keyboard (useFlightInput.ts).
    if (button === 'left') useCampaign.getState().toggleLight()
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'KeyG' || event.repeat || event.metaKey || event.ctrlKey) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      sendPulse()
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

  useFrame(({ camera }) => {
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
        since == null ? 0 : Math.max(0, marked ? Math.min(1, (scannerTuning.showSeconds - age) / look.fadeSeconds) : Math.min(1, (scannerTuning.flashSeconds - since) / look.flashFadeSeconds))
      child.visible = fade > 0
      child.traverse((part) => {
        if (part instanceof Mesh) {
          const material = part.material as MeshBasicMaterial
          material.opacity = (part.userData.base as number) * fade
        } else if (part instanceof Sprite) {
          part.material.opacity = fade
          // The same size on screen at any distance and zoom.
          const high = (2 * look.labelScreen) / camera.projectionMatrix.elements[5]
          part.scale.set(high * (part.userData.aspect as number), high, 1)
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
          const label = scanLabel(materialName(deposit.material), color)
          const radius = Math.max(look.markMinRadius, deposit.radius * look.markRadiusTimes)
          return (
            <group key={`${pulse.at}-${deposit.id}`} userData={{ hit }} position={[deposit.x, ground, deposit.z]} visible={false}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]} renderOrder={21} userData={{ base: ringOpacity }}>
                <ringGeometry args={[radius * 0.85, radius, 48]} />
                <meshBasicMaterial color={color} transparent opacity={ringOpacity} depthTest={false} depthWrite={false} side={DoubleSide} toneMapped={false} />
              </mesh>
              <sprite position={[0, look.labelLift, 0]} center={[0.5, 0]} renderOrder={22} userData={{ aspect: label.aspect }}>
                <spriteMaterial map={label.texture} transparent opacity={0} depthTest={false} depthWrite={false} sizeAttenuation={false} fog={false} toneMapped={false} />
              </sprite>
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
  const patch = goalPatch(live, liveGoal(live, workshopUpgrades()), x, z)
  if (!patch || patch.metres > workshopTuning.goalRingMetres) return null
  const { deposit } = patch
  const color = materialScanColour(deposit.material)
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
