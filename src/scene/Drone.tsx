import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import {
  CircleGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three'
import { breakPartIds, partPivotOffset, partScale, type BreakPartId } from '../game/craft.ts'
import type { FlightState } from '../game/flight.ts'
import { quatRotate } from '../game/quat.ts'
import { modelFiles, modelUrl, rotorNames } from '../config/models.ts'
import { droneVisual } from '../config/tuning.ts'

const ingenuityUrl = modelUrl(modelFiles.ingenuity)
useGLTF.preload(ingenuityUrl)

type DroneProps = {
  rotorSpeed: RefObject<number>
  flight: RefObject<FlightState>
}

type PartRest = {
  object: Object3D
  parent: Object3D
  position: Vector3
  quaternion: Quaternion
  scale: Vector3
}

const blurGeometry = new CircleGeometry(droneVisual.rotorRadius, 40)
blurGeometry.rotateY(Math.PI / 2)

const pivotOffsets = Object.fromEntries(breakPartIds.map((id) => [id, partPivotOffset(id)])) as Record<
  BreakPartId,
  ReturnType<typeof partPivotOffset>
>

export function Drone({ rotorSpeed, flight }: DroneProps) {
  const { scene: model } = useGLTF(ingenuityUrl)
  const world = useThree((state) => state.scene)
  const parts = useRef(new Map<BreakPartId, PartRest>())
  const upper = model.getObjectByName(rotorNames.upper)
  const lower = model.getObjectByName(rotorNames.lower)
  const upperBlur = useRef<MeshBasicMaterial>(null)
  const lowerBlur = useRef<MeshBasicMaterial>(null)

  useLayoutEffect(() => {
    const saved = new Map<BreakPartId, PartRest>()
    for (const id of breakPartIds) {
      const object = model.getObjectByName(id)
      if (!object?.parent) continue
      saved.set(id, {
        object,
        parent: object.parent,
        position: object.position.clone(),
        quaternion: object.quaternion.clone(),
        scale: object.scale.clone(),
      })
    }
    parts.current = saved
    const created = [upper, lower].flatMap((rotor) => (rotor ? [attachBlur(rotor)] : []))
    upperBlur.current = created[0]?.material ?? null
    lowerBlur.current = created[1]?.material ?? null
    return () => {
      for (const rest of saved.values()) {
        rest.parent.add(rest.object)
        rest.object.position.copy(rest.position)
        rest.object.quaternion.copy(rest.quaternion)
        rest.object.scale.copy(rest.scale)
      }
      for (const disc of created) {
        disc.removeFromParent()
        disc.material.dispose()
      }
      upperBlur.current = null
      lowerBlur.current = null
    }
  }, [model, upper, lower])

  useFrame((_, dt) => {
    const damage = flight.current.damage
    const loose = new Set(damage.debris.map((piece) => piece.part))
    // The fuselage is the parent of the other parts. Detach those first.
    for (const id of breakPartIds) {
      if (id === 'body') continue
      placePart(parts.current.get(id), loose.has(id), damage.debris.find((piece) => piece.part === id), world)
    }
    placePart(
      parts.current.get('body'),
      loose.has('body'),
      damage.debris.find((piece) => piece.part === 'body'),
      world,
    )

    const speed = flight.current.crashed ? 0 : (rotorSpeed.current ?? 0)
    const step = speed * droneVisual.spin * dt
    if (upper && !loose.has('rotor_upper')) upper.rotateX(step)
    if (lower && !loose.has('rotor_lower')) lower.rotateX(step)
    if (upperBlur.current) upperBlur.current.opacity = loose.has('rotor_upper') ? 0 : speed * 0.22
    if (lowerBlur.current) lowerBlur.current.opacity = loose.has('rotor_lower') ? 0 : speed * 0.22
  })

  return <primitive object={model} />
}

function placePart(
  rest: PartRest | undefined,
  loose: boolean,
  piece: FlightState['damage']['debris'][number] | undefined,
  world: Object3D,
) {
  if (!rest) return
  const { object } = rest
  if (loose && piece) {
    if (object.parent !== world) world.attach(object)
    const offset = quatRotate(piece.quat, pivotOffsets[piece.part])
    const scale = partScale(piece.part)
    object.quaternion.set(piece.quat.x, piece.quat.y, piece.quat.z, piece.quat.w)
    object.position.set(piece.position.x - offset.x, piece.position.y - offset.y, piece.position.z - offset.z)
    object.scale.set(scale.x, scale.y, scale.z)
    return
  }
  if (object.parent !== rest.parent) {
    rest.parent.attach(object)
    object.position.copy(rest.position)
    object.quaternion.copy(rest.quaternion)
    object.scale.copy(rest.scale)
  }
}

function attachBlur(rotor: Object3D): Mesh<CircleGeometry, MeshBasicMaterial> {
  const mesh = new Mesh(
    blurGeometry,
    new MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
    }),
  )
  mesh.position.copy(rotor.position)
  mesh.quaternion.copy(rotor.quaternion)
  mesh.renderOrder = 1
  rotor.parent?.add(mesh)
  return mesh
}
