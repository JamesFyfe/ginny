import { useEffect, useMemo } from 'react'
import type { Texture } from 'three'
import { buildBasalt } from './basalt.ts'

export function UmbraTube({ grain }: { grain: Texture }) {
  const rock = useMemo(() => buildBasalt(grain), [grain])
  useEffect(() => () => rock.dispose(), [rock])
  return (
    <group>
      {rock.pieces.map((geometry, i) =>
        <mesh key={i} geometry={geometry} material={rock.material} castShadow receiveShadow />)}
    </group>
  )
}
