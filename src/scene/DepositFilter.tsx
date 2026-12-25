import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Color, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three'
import { deposits, depositSize, type Deposit } from '../config/deposits.ts'
import { identifyTuning } from '../config/exploration.ts'
import { depositSubject } from '../game/deposits.ts'
import { materialById } from '../game/materials.ts'
import { hasMineralFilter } from '../game/upgrades.ts'
import { filterOutlines } from '../game/waypoints.ts'
import { useCampaign } from '../state/campaign.ts'
import { cameraDetached } from './freeFly.ts'
import { filterOverlay } from './filterOverlay.ts'
import { recordingNow } from './recording.ts'
import { useFlightHud } from './hud.ts'

/** What each ring mesh carries in userData. */
type RingData = { deposit: Deposit; subject: { x: number; y: number; z: number } }

const look = {
  /** Ring radius on screen, as a share of the distance at 1× zoom (about 1.4° across). */
  angular: 0.012,
  /** Never smaller than this share of the deposit's own size. */
  sizeShare: 0.65,
  /** Ring width as a share of its radius. */
  width: 0.18,
  opacity: 0.9,
}

/**
 * The mineral filter, part of the Long-range scanner (docs/upgrades.md): in the onboard camera, a ring in the
 * material's colour round every deposit in identify range and in sight. Drawn over
 * the ground, kept off photos. Which deposits is re-judged a few times a second.
 */
export function DepositFilter() {
  const group = useRef<Group>(null)
  const shown = useRef(new Set<string>())
  const lastCheck = useRef(-Infinity)

  // One ring per deposit, made once and hidden until the filter shows it.
  useEffect(() => {
    const root = group.current
    if (!root) return
    const geometry = new RingGeometry(1 - look.width, 1, 40)
    const made = deposits.map((deposit) => {
      const material = new MeshBasicMaterial({
        color: new Color(materialById(deposit.material)?.colour ?? '#ffffff'),
        transparent: true,
        opacity: look.opacity,
        depthTest: false,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      })
      const mesh = new Mesh(geometry, material)
      mesh.renderOrder = 20
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.userData = { deposit, subject: depositSubject(deposit) } satisfies RingData
      root.add(mesh)
      return mesh
    })
    filterOverlay.group = root
    return () => {
      for (const mesh of made) {
        root.remove(mesh)
        ;(mesh.material as MeshBasicMaterial).dispose()
      }
      geometry.dispose()
      if (filterOverlay.group === root) filterOverlay.group = null
    }
  }, [])

  useFrame(({ camera, clock }) => {
    const root = group.current
    if (!root) return
    const hud = useFlightHud.getState()
    const live = useCampaign.getState().live
    const on = hud.cameraMode === 'drone' && !hud.crashed && !cameraDetached() && !recordingNow() && hasMineralFilter(live.owned) && hud.view != null
    root.visible = on
    if (!on || !hud.view) return
    const now = clock.elapsedTime
    if (now - lastCheck.current >= identifyTuning.filterCheckSeconds) {
      lastCheck.current = now
      shown.current = new Set(filterOutlines(live, hud.view).map((deposit) => deposit.id))
    }
    const zoom = Math.max(1, hud.cameraZoom)
    for (const mesh of root.children) {
      const { deposit, subject } = mesh.userData as RingData
      const visible = shown.current.has(deposit.id)
      mesh.visible = visible
      if (!visible) continue
      const distance = camera.position.distanceTo(mesh.position.set(subject.x, subject.y, subject.z))
      const radius = Math.max((distance * look.angular) / zoom, (depositSize(deposit) / 2) * look.sizeShare)
      mesh.scale.setScalar(radius)
      mesh.quaternion.copy(camera.quaternion)
    }
  })

  return <group ref={group} />
}
