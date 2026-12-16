import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, InstancedMesh, MeshStandardMaterial, Object3D } from 'three'
import { mapLayout } from '../config/map.ts'
import { tubeRoof } from '../game/tube.ts'

const dummy = new Object3D()

/**
 * Umbra Tube's roof: flat slabs over the trench the height field cuts, open at
 * the skylights. The same slabs are fixed boxes in the collision world
 * (game/tube.ts), so what the craft hits is what is drawn. Dark inside is enough.
 */
export function UmbraTube() {
  const mesh = useRef<InstancedMesh>(null)
  const pieces = tubeRoof(mapLayout)
  const geometry = useMemo(() => new BoxGeometry(2, 2, 2), [])
  const material = useMemo(() => new MeshStandardMaterial({ color: mapLayout.tube.roofColor, roughness: 0.95 }), [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useLayoutEffect(() => {
    const roof = mesh.current
    if (!roof) return
    pieces.forEach((piece, index) => {
      dummy.position.set(piece.x, piece.y, piece.z)
      dummy.rotation.set(0, piece.yaw, 0)
      // The unit box is 2 m on a side, so half-sizes scale it.
      dummy.scale.set(piece.halfLength, piece.halfHeight, piece.halfWidth)
      dummy.updateMatrix()
      roof.setMatrixAt(index, dummy.matrix)
    })
    roof.instanceMatrix.needsUpdate = true
    roof.computeBoundingSphere()
  }, [pieces])

  return <instancedMesh ref={mesh} args={[geometry, material, pieces.length]} castShadow receiveShadow />
}
