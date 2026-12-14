import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import {
  CircleGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three'
import { modelFiles, modelUrl, rotorNames } from '../config/models.ts'
import { droneVisual } from '../config/tuning.ts'

const ingenuityUrl = modelUrl(modelFiles.ingenuity)
useGLTF.preload(ingenuityUrl)

type DroneProps = {
  rotorSpeed: RefObject<number>
}

const blurGeometry = new CircleGeometry(droneVisual.rotorRadius, 40)
blurGeometry.rotateY(Math.PI / 2)

export function Drone({ rotorSpeed }: DroneProps) {
  const { scene } = useGLTF(ingenuityUrl)
  const upper = scene.getObjectByName(rotorNames.upper)
  const lower = scene.getObjectByName(rotorNames.lower)
  const upperBlur = useRef<MeshBasicMaterial>(null)
  const lowerBlur = useRef<MeshBasicMaterial>(null)

  useLayoutEffect(() => {
    const created = [upper, lower].flatMap((rotor) => (rotor ? [attachBlur(rotor)] : []))
    upperBlur.current = created[0]?.material ?? null
    lowerBlur.current = created[1]?.material ?? null
    return () => {
      for (const disc of created) {
        disc.removeFromParent()
        disc.material.dispose()
      }
      upperBlur.current = null
      lowerBlur.current = null
    }
  }, [upper, lower])

  useFrame((_, dt) => {
    const speed = rotorSpeed.current ?? 0
    const step = speed * droneVisual.spin * dt
    // Local X is the mast. The lower rotor's X points down, so the same
    // local spin turns the two rotors in opposite directions.
    upper?.rotateX(step)
    lower?.rotateX(step)
    if (upperBlur.current) upperBlur.current.opacity = speed * 0.22
    if (lowerBlur.current) lowerBlur.current.opacity = speed * 0.22
  })

  return <primitive object={scene} />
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
