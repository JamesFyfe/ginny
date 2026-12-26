import { useEffect, useMemo } from 'react'
import { Layers, type Texture } from 'three'
import { buildBasalt } from './basalt.ts'
import { shadowLayers } from '../config/graphics.ts'

/** The tube's roof shades the ground in both sun shadow maps: the near one (layer 0) and the terrain's. */
const tubeLayers = new Layers()
tubeLayers.enable(shadowLayers.terrain)

export function UmbraTube({ grain }: { grain: Texture }) {
  const rock = useMemo(() => buildBasalt(grain), [grain])
  useEffect(() => () => rock.dispose(), [rock])
  return (
    <group>
      {rock.pieces.map((geometry, i) =>
        <mesh key={i} geometry={geometry} material={rock.material} layers={tubeLayers} castShadow receiveShadow />)}
      {rock.small.map((geometry, i) => <mesh key={`small ${i}`} geometry={geometry} material={rock.material} receiveShadow />)}
      {rock.spikes.map((geometry, i) => <mesh key={`spikes ${i}`} geometry={geometry} material={rock.glass} receiveShadow />)}
    </group>
  )
}
