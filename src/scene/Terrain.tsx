import { useEffect, useMemo } from 'react'
import { BufferAttribute, DoubleSide, PlaneGeometry } from 'three'
import { rangeMarkers, terrainTuning } from '../config/tuning.ts'
import { terrainHeight } from '../game/terrain.ts'

export function Terrain({ color }: { color: string }) {
  const geometry = useMemo(() => buildTerrainGeometry(), [])

  useEffect(() => {
    return () => geometry.dispose()
  }, [geometry])

  return (
    <group>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={color} vertexColors roughness={1} metalness={0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <ringGeometry args={[11.2, 14, 64]} />
        <meshStandardMaterial color="#d5d5d5" roughness={1} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.05, -2.2]}>
        <boxGeometry args={[0.3, 0.02, 4.2]} />
        <meshStandardMaterial color="#5c5c5c" roughness={1} />
      </mesh>
      {rangeMarkers.map((marker) => {
        const ground = terrainHeight(0, marker.z, terrainTuning)
        return (
          <mesh key={marker.z} position={[0, ground + marker.height / 2, marker.z]}>
            <boxGeometry args={[0.45, marker.height, 0.45]} />
            <meshStandardMaterial color="#e4e4e4" roughness={1} />
          </mesh>
        )
      })}
    </group>
  )
}

function buildTerrainGeometry(): PlaneGeometry {
  const { size, segments, amplitude } = terrainTuning
  const geometry = new PlaneGeometry(size, size, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index += 1) {
    const height = terrainHeight(position.getX(index), position.getZ(index), terrainTuning)
    position.setY(index, height)
    const shade = 0.9 + (height / amplitude) * 0.12
    colors[index * 3] = shade
    colors[index * 3 + 1] = shade
    colors[index * 3 + 2] = shade
  }
  position.needsUpdate = true
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
