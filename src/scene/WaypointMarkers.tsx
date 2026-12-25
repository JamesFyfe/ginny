import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three'
import { waypointTuning } from '../config/exploration.ts'
import { liveWaypoints, waypointColor, waypointKey, waypointPoint } from '../game/waypoints.ts'
import { useCampaign } from '../state/campaign.ts'
import { waypointOverlay } from './filterOverlay.ts'
import { recordingNow } from './recording.ts'
import { cameraDetached } from './freeFly.ts'
import { useFlightHud } from './hud.ts'

/**
 * A diamond at each waypoint in the onboard camera, in its colour and the same size on
 * screen at any distance, so T can be aimed at one to take it off. Drawn through the
 * ground and kept off photos.
 */
export function WaypointMarkers() {
  const group = useRef<Group>(null)
  const points = useRef(new Map<string, { x: number; y: number; z: number } | null>())

  // One marker per colour slot, made once: a coloured diamond over a darker, wider one.
  useEffect(() => {
    const root = group.current
    if (!root) return
    const face = new RingGeometry(0.5, 1, 4)
    const edge = new RingGeometry(0.35, 1.2, 4)
    const material = (color: string, opacity: number) =>
      new MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false, fog: false })
    const materials: MeshBasicMaterial[] = []
    for (let slot = 0; slot < waypointTuning.max; slot += 1) {
      const marker = new Group()
      marker.visible = false
      for (const [geometry, color, opacity, order] of [
        [edge, '#000000', waypointTuning.markerOpacity / 2, 21],
        [face, waypointColor(slot), waypointTuning.markerOpacity, 22],
      ] as const) {
        const look = material(color, opacity)
        materials.push(look)
        const mesh = new Mesh(geometry, look)
        mesh.renderOrder = order
        mesh.frustumCulled = false
        marker.add(mesh)
      }
      root.add(marker)
    }
    waypointOverlay.group = root
    return () => {
      root.clear()
      for (const look of materials) look.dispose()
      face.dispose()
      edge.dispose()
      if (waypointOverlay.group === root) waypointOverlay.group = null
    }
  }, [])

  useFrame(({ camera }) => {
    const root = group.current
    if (!root) return
    const hud = useFlightHud.getState()
    root.visible = hud.cameraMode === 'drone' && !hud.crashed && !cameraDetached() && !recordingNow()
    if (!root.visible) return
    const list = liveWaypoints(useCampaign.getState().live)
    root.children.forEach((marker, slot) => {
      const item = list.find((other) => other.color === slot)
      const at = item ? pointOf(points.current, waypointKey(item), () => waypointPoint(item)) : null
      marker.visible = at != null
      if (!at) return
      const distance = camera.position.distanceTo(marker.position.set(at.x, at.y, at.z))
      marker.scale.setScalar((distance * waypointTuning.markerAngle) / Math.max(1, hud.cameraZoom))
      marker.quaternion.copy(camera.quaternion)
    })
  })

  return <group ref={group} />
}

/** A waypoint's point, worked out once: the ground under it does not move. */
function pointOf<T>(cache: Map<string, T>, key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key) as T
}
