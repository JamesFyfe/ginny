import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  CircleGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three'
import { siteById } from '../config/sites.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { winchRules, winchTuning } from '../config/winch.ts'
import type { Campaign } from '../game/campaign.ts'
import { createRope, stepRope, type Rope } from '../game/rope.ts'
import { terrainHeight } from '../game/terrain.ts'
import { placedFor } from '../game/winch.ts'
import { openWork } from '../game/work.ts'
import { useCampaign } from '../state/campaign.ts'
import { cargoModel, foldedHeight, hangingModel, hookModel } from './cargoModels.ts'
import { winchOverlay } from './filterOverlay.ts'
import { useFlightHud } from './hud.ts'
import { recordingNow } from './recording.ts'
import { winchLive } from './winch.ts'

const up = new Vector3(0, 1, 0)
const top = new Vector3()
const roller = new Vector3()
const end = new Vector3()
const along = new Vector3()
const side = new Vector3()
const point = new Vector3()
const before = new Vector3()
const spot = new Vector3()
const lean = new Quaternion()
const turn = new Quaternion()
const dummy = new Object3D()

/** Ginny as drawn this frame, between two physics steps: the line starts at her drum. */
const drawn = { position: new Vector3(), quaternion: new Quaternion(), yaw: 0 }

export function winchDrawnFrom(position: Vector3, quaternion: Quaternion, yaw: number) {
  drawn.position.copy(position)
  drawn.quaternion.copy(quaternion)
  drawn.yaw = yaw
}

/** Line pieces: enough for it to hang and whip in a smooth curve. */
const pieces = 24
const still = () => ({ x: 0, y: 0, z: 0 })
/** An end moved further than this in a frame was put somewhere else, m. */
const jump = 6
const targetDots = 36

/**
 * The winch's line and load, the gear Ginny has set down, and the marks that show where the
 * load will land. Drawn from winchLive (winch.ts), which FlightWorld steps with the flight.
 */
export function Winch() {
  const load = useRef<Group>(null)
  const marks = useRef<Group>(null)
  const ring = useRef<Mesh>(null)
  const dot = useRef<Mesh>(null)
  const hung = useRef('')
  const yaw = useRef(0)
  const rope = useRef<Rope | null>(null)

  const parts = useMemo(() => {
    const lineGeometry = new CylinderGeometry(0.004, 0.004, 1, 5)
    const lineMaterial = new MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.7, metalness: 0.1 })
    const line = new InstancedMesh(lineGeometry, lineMaterial, pieces)
    line.frustumCulled = false
    line.visible = false
    const mark = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false, fog: false })
    const target = new MeshBasicMaterial({ color: '#5aa9ff', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, fog: false })
    const ringGeometry = new RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2)
    const dotGeometry = new CircleGeometry(1, 16).rotateX(-Math.PI / 2)
    const circle = new InstancedMesh(dotGeometry, target, targetDots)
    circle.frustumCulled = false
    circle.visible = false
    return { line, mark, target, ringGeometry, dotGeometry, circle, lineGeometry, lineMaterial }
  }, [])

  useEffect(() => {
    const root = marks.current
    winchOverlay.group = root
    return () => {
      if (winchOverlay.group === root) winchOverlay.group = null
      parts.line.dispose()
      parts.circle.dispose()
      for (const item of [parts.mark, parts.target, parts.ringGeometry, parts.dotGeometry, parts.lineGeometry, parts.lineMaterial]) item.dispose()
    }
  }, [parts])

  const circleFor = useRef('')

  useFrame((_, dt) => {
    const root = load.current
    if (!root || !marks.current || !ring.current || !dot.current) return
    const { cargo, dropped } = winchLive
    const now = winchLive.load
    const key = cargo ? `${cargo.kind}/${cargo.left}` : dropped ? 'station/1' : 'hook'
    if (hung.current !== key) {
      hung.current = key
      root.clear()
      root.add(cargo ? hangingModel(cargo.kind, cargo.left) : dropped ? hangingModel('station', 1) : hookModel())
    }
    const out = now != null && (cargo != null || now.length > winchTuning.stowedHook + 0.05)
    root.visible = out || dropped != null
    parts.line.visible = out
    marks.current.visible = false
    if (!out) {
      rope.current = null
      if (dropped) {
        root.position.set(dropped.x, dropped.y, dropped.z)
        root.quaternion.identity()
      }
      return
    }

    // The load keeps its place under the drum as drawn, so it does not judder against her.
    top.set(0, winchTuning.anchorHeight, 0).applyQuaternion(drawn.quaternion).add(drawn.position)
    end.set(now.position.x - now.anchor.x, now.position.y - now.anchor.y, now.position.z - now.anchor.z).add(top)
    const height = cargo ? foldedHeight[cargo.kind] : 0.07
    along.subVectors(top, end)
    const reach = along.length()
    const turned = Math.atan2(Math.sin(drawn.yaw - yaw.current), Math.cos(drawn.yaw - yaw.current))
    yaw.current += turned * (1 - Math.exp(-2.5 * dt))
    turn.setFromAxisAngle(up, yaw.current)
    if (now.resting) {
      // Down: it stands, or leans over when Ginny sits lower than it is tall.
      const room = top.y - end.y
      lean.setFromAxisAngle(side.set(1, 0, 0), room >= height ? 0 : Math.acos(Math.max(0.12, room / height)))
      root.quaternion.multiplyQuaternions(turn, lean)
    } else {
      lean.setFromUnitVectors(up, along.divideScalar(reach || 1))
      root.quaternion.multiplyQuaternions(lean, turn)
    }
    root.position.copy(end)
    point.set(0, height, 0).applyQuaternion(root.quaternion).add(end)
    const { roller: lead } = winchTuning
    roller.set(lead.x, lead.y, lead.z).applyQuaternion(drawn.quaternion).add(drawn.position)
    const line = Math.max(now.length - height, roller.distanceTo(point), 0.01) * winchTuning.lineGive
    if (!rope.current || roller.distanceTo(before.copy(rope.current.points[0] as Vector3)) > jump) rope.current = createRope(roller, point, pieces, still)
    rope.current.spacing = line / pieces
    stepRope(rope.current, roller, Math.min(dt, 0.05), { gravity: flightTuning.gravity, drag: winchTuning.lineDrag }, { tail: point, wind: winchLive.wind, floor: winchLive.floor + 0.01 })
    drawLine(parts.line, rope.current)

    placeMarks(marks.current, ring.current, dot.current, now.resting || !useFlightHud.getState().airborne)
    drawTarget(useCampaign.getState().live)
  })

  /** A ring on the ground under the load, closing to its own size as it comes down. */
  function placeMarks(root: Group, circle: Mesh, middle: Mesh, down: boolean) {
    const over = end.y - winchLive.floor
    root.visible = !recordingNow()
    circle.visible = middle.visible = !down && over > 0.08
    const size = 0.22 + Math.min(1.1, Math.max(0, over) * 0.09)
    circle.position.set(end.x, winchLive.floor + 0.07, end.z)
    circle.scale.setScalar(size)
    middle.position.copy(circle.position)
    middle.scale.setScalar(0.05)
  }

  /** Dots round the circle the load has to come down in, or round the gear to hook. */
  function drawTarget(live: Campaign) {
    const target = targetNow(live)
    parts.circle.visible = target != null
    if (!target) return
    const key = `${target.x}/${target.z}/${target.radius}`
    if (circleFor.current === key) return
    circleFor.current = key
    for (let i = 0; i < targetDots; i += 1) {
      const angle = (i * Math.PI * 2) / targetDots
      const x = target.x + Math.cos(angle) * target.radius
      const z = target.z + Math.sin(angle) * target.radius
      dummy.position.set(x, terrainHeight(x, z, terrainTuning) + 0.1, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(0.07)
      dummy.updateMatrix()
      parts.circle.setMatrixAt(i, dummy.matrix)
    }
    parts.circle.instanceMatrix.needsUpdate = true
  }

  return (
    <>
      <group ref={load} visible={false} />
      <primitive object={parts.line} />
      <group ref={marks} visible={false}>
        <mesh ref={ring} geometry={parts.ringGeometry} material={parts.mark} renderOrder={4} frustumCulled={false} />
        <mesh ref={dot} geometry={parts.dotGeometry} material={parts.mark} renderOrder={4} frustumCulled={false} />
        <primitive object={parts.circle} />
      </group>
      <PlacedCargo />
    </>
  )
}

/** Within this of a target its circle is drawn, m. */
const targetSeen = 150

function targetNow(live: Campaign): { x: number; z: number; radius: number } | null {
  for (const { def, shot, step } of openWork(live, 'winch')) {
    let target: { x: number; z: number; radius: number } | null = null
    if (step.job === 'collect') {
      const standing = placedFor(live, def.id, step.cargo)
      if (standing) target = { x: standing.x, z: standing.z, radius: winchRules.hookReach }
    } else if (step.job === 'set' && live.cargo?.missionId === def.id) {
      const site = siteById(shot.site ?? '')
      if (site) target = { x: site.x, z: site.z, radius: shot.radius ?? 0 }
    }
    if (target && Math.hypot(target.x - drawn.position.x, target.z - drawn.position.z) < targetSeen) return target
  }
  return null
}

/** The line as short straight pieces, end to end. */
function drawLine(mesh: InstancedMesh, { points }: Rope) {
  for (let i = 0; i < pieces; i += 1) {
    before.copy(points[i] as Vector3)
    spot.copy(points[i + 1] as Vector3)
    along.subVectors(spot, before)
    const size = along.length()
    dummy.position.addVectors(before, spot).multiplyScalar(0.5)
    if (size > 1e-5) dummy.quaternion.setFromUnitVectors(up, along.divideScalar(size))
    dummy.scale.set(1, Math.max(size, 1e-4), 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
}

/** Gear standing where Ginny set it, for good, or until she hooks it again. */
function PlacedCargo() {
  const placed = useCampaign((state) => state.live.placed)
  const models = useMemo(
    () =>
      (placed ?? []).map((item) => {
        const model = cargoModel(item.kind, true)
        model.position.set(item.x, terrainHeight(item.x, item.z, terrainTuning), item.z)
        // Turned a little differently each, from where they stand.
        model.rotation.y = (item.x * 1.7 + item.z * 2.3) % (Math.PI * 2)
        return { key: `${item.missionId}/${item.index}`, model }
      }),
    [placed],
  )
  return (
    <>
      {models.map(({ key, model }) => (
        <primitive key={key} object={model} />
      ))}
    </>
  )
}
