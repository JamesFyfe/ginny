import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import { DoubleSide, type Group, type MeshBasicMaterial } from 'three'
import { droneVisual } from '../config/tuning.ts'

type DroneProps = {
  rotorSpeed: RefObject<number>
}

export function Drone({ rotorSpeed }: DroneProps) {
  return (
    <group>
      <Skid x={-0.13} />
      <Skid x={0.13} />
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[0.22, 0.1, 0.28]} />
        <meshStandardMaterial color={droneVisual.bodyColor} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.2, -0.16]}>
        <boxGeometry args={[0.08, 0.05, 0.04]} />
        <meshStandardMaterial color={droneVisual.noseColor} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.28, 0.16]}>
        <boxGeometry args={[0.012, 0.1, 0.05]} />
        <meshStandardMaterial color={droneVisual.noseColor} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.268, 0.02]}>
        <boxGeometry args={[0.3, 0.014, 0.2]} />
        <meshStandardMaterial color={droneVisual.panelColor} roughness={0.35} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.4, 0]}>
        <cylinderGeometry args={[0.014, 0.02, 0.28, 8]} />
        <meshStandardMaterial color={droneVisual.frameColor} roughness={0.7} />
      </mesh>
      <Rotor y={0.48} direction={1} rotorSpeed={rotorSpeed} />
      <Rotor y={0.58} direction={-1} rotorSpeed={rotorSpeed} />
    </group>
  )
}

function Skid({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.48, 6]} />
        <meshStandardMaterial color={droneVisual.frameColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.11, 0.12]}>
        <boxGeometry args={[0.012, 0.18, 0.012]} />
        <meshStandardMaterial color={droneVisual.frameColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.11, -0.12]}>
        <boxGeometry args={[0.012, 0.18, 0.012]} />
        <meshStandardMaterial color={droneVisual.frameColor} roughness={0.8} />
      </mesh>
    </group>
  )
}

function Rotor({
  y,
  direction,
  rotorSpeed,
}: {
  y: number
  direction: 1 | -1
  rotorSpeed: RefObject<number>
}) {
  const hub = useRef<Group>(null)
  const disc = useRef<MeshBasicMaterial>(null)

  useFrame((_, dt) => {
    const speed = rotorSpeed.current ?? 0
    if (hub.current) hub.current.rotation.y += direction * speed * droneVisual.spin * dt
    if (disc.current) disc.current.opacity = speed * 0.28
  })

  const radius = droneVisual.rotorRadius
  return (
    <group position={[0, y, 0]}>
      <group ref={hub}>
        <mesh>
          <boxGeometry args={[radius * 2, 0.012, 0.055]} />
          <meshStandardMaterial color={droneVisual.noseColor} roughness={0.45} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[radius * 2, 0.012, 0.055]} />
          <meshStandardMaterial color={droneVisual.noseColor} roughness={0.45} />
        </mesh>
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius, 24]} />
        <meshBasicMaterial
          ref={disc}
          color="#ffffff"
          transparent
          opacity={0}
          depthWrite={false}
          side={DoubleSide}
        />
      </mesh>
    </group>
  )
}
