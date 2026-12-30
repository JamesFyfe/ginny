import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, type Sprite } from 'three'
import { depositById, type Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { workshopTuning } from '../config/workshop.ts'
import { depositRemaining, depositSubject } from '../game/deposits.ts'
import { goalPatch, liveGoal } from '../game/goal.ts'
import { unknownDeposit } from '../game/lab.ts'
import { materialName, materialScanColour } from '../game/materials.ts'
import { pulseScanner, scanDiscovery, type ScanHit } from '../game/scanner.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { workshopUpgrades } from '../state/sandbox.ts'
import { scannerOverlay } from './filterOverlay.ts'
import { recordingNow } from './recording.ts'
import { useFlightHud } from './hud.ts'
import { useMenu } from './menu.ts'
import { usePadPress } from './pad.ts'
import { scanLabel } from './scanLabel.ts'
import { scanOutline } from './scanOutline.ts'
import { realSeconds, scanOpacity, useScanner } from './scanner.ts'
import { useWorkshop } from './workshop.ts'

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

/** The sweep reveals a dotted outline and name at each deposit for a while. A waypoint on one keeps them up. */
export function ResourceScanner() {
  const overlay = useRef<Group>(null)
  const sweep = useRef<Mesh>(null)
  const pulse = useScanner()
  // As one string, so this renders again only when a waypoint comes or goes.
  const pinned = useCampaign((state) => state.live.waypoints.flatMap((item) => ('deposit' in item ? [item.deposit] : [])).join())
  const kept = pinned.split(',').flatMap((id) => depositById(id) ?? [])
  const marked = [...pulse.hits.map((hit) => hit.deposit), ...kept.filter((deposit) => !pulse.hits.some((hit) => hit.deposit === deposit))]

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

  useFrame(() => {
    const root = overlay.current
    if (!root) return
    root.visible = !recordingNow()
    if (!root.visible) return
    const now = realSeconds()
    const ring = sweep.current
    if (ring) {
      const t = (now - pulse.at) / scannerTuning.sweepSeconds
      ring.visible = t >= 0 && t < 1
      if (ring.visible) {
        ring.scale.setScalar(Math.max(0.01, t * pulse.range))
        ;(ring.material as MeshBasicMaterial).opacity = scannerTuning.sweepOpacity * (1 - t * 0.6)
      }
    }
  })

  return (
    <group ref={overlay}>
      <GoalPointer />
      <mesh ref={sweep} position={[pulse.x, pulse.y, pulse.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={21} visible={false} frustumCulled={false}>
        <ringGeometry args={[1 - scannerTuning.sweepWidth, 1, 96]} />
        <meshBasicMaterial
          color={scannerTuning.color}
          transparent
          depthTest={false}
          depthWrite={false}
          side={DoubleSide}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      {marked.map((deposit) => (
        <DepositMarker key={deposit.id} deposit={deposit} hit={pulse.hits.find((hit) => hit.deposit === deposit)} pinned={kept.includes(deposit)} />
      ))}
    </group>
  )
}

/** A deposit from the last scan (`hit`), one with a waypoint on it (`pinned`), or neither: the workshop's pointer. */
function DepositMarker({ deposit, hit, pinned = false }: { deposit: Deposit; hit?: ScanHit; pinned?: boolean }) {
  const marker = useRef<Group>(null)
  const sprite = useRef<Sprite>(null)
  const line = useRef<MeshBasicMaterial>(null)
  const at = depositSubject(deposit)
  const discovery = useCampaign((state) => scanDiscovery(state.live, deposit.material))
  const known = discovery === 'known'
  const color = known ? materialScanColour(deposit.material) : scannerTuning.unknownColor
  const nameText = known ? materialName(deposit.material) : hit?.magnetic ? 'Magnetic signal' : unknownDeposit
  const scanned = hit != null || pinned
  const label = scanLabel(scanned ? nameText : '', color)
  const lift = scanned ? scannerTuning.labelLiftPixels / scannerTuning.labelPixels : 0
  const outline = useMemo(() => scanned ? scanOutline(deposit) : null, [scanned, deposit])
  useEffect(() => () => outline?.dispose(), [outline])

  useFrame(({ camera, size }) => {
    const group = marker.current
    const name = sprite.current
    if (!group || !name) return
    const pulse = useScanner.getState()
    const now = realSeconds()
    const live = useCampaign.getState().live
    const opacity = hit && !pinned ? scanOpacity(pulse, hit, now) : 1
    // A scan or a waypoint replaces the workshop pointer at the same patch.
    group.visible = (pinned || hit?.magnetic === true || discovery !== 'hidden') && opacity > 0 && depositRemaining(live, deposit) &&
      (scanned || !live.waypoints.some((item) => 'deposit' in item && item.deposit === deposit.id) && !pulse.hits.some((find) => find.deposit === deposit && scanOpacity(pulse, find, now) > 0))
    if (!group.visible) return
    if (line.current) line.current.opacity = (known ? scannerTuning.outline.opacity : scannerTuning.unknownOutlineOpacity) * opacity
    name.material.opacity = opacity
    const pixel = 2 / (size.height * camera.projectionMatrix.elements[5])
    const high = pixel * (scanned ? scannerTuning.labelPixels : scannerTuning.pointerPixels)
    name.scale.set(high * label.aspect, high, 1)
  })

  return (
    <group ref={marker} visible={false}>
      {outline && (
        <mesh geometry={outline} renderOrder={2}>
          <meshBasicMaterial
            ref={line}
            color={color}
            transparent
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        </mesh>
      )}
      <sprite ref={sprite} position={[at.x, at.y, at.z]} center={[0.5, -lift]} renderOrder={22}>
        <spriteMaterial map={label.texture} transparent depthTest={false} depthWrite={false} sizeAttenuation={false} fog={false} toneMapped={false} />
      </sprite>
    </group>
  )
}

/** A small pointer at the patch the next upgrade needs, once Ginny is near enough. */
function GoalPointer() {
  const live = useCampaign((state) => state.live)
  const x = useFlightHud((state) => Math.round(state.craftX / 10) * 10)
  const z = useFlightHud((state) => Math.round(state.craftZ / 10) * 10)
  const patch = goalPatch(live, liveGoal(live, workshopUpgrades()), x, z)
  if (!patch || patch.metres > workshopTuning.goalMarkerMetres) return null
  return <DepositMarker deposit={patch.deposit} />
}
