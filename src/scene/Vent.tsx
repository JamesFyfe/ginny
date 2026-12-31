import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Layers, type Texture } from 'three'
import { shadowLayers } from '../config/graphics.ts'
import { terrainTuning } from '../config/tuning.ts'
import { groundColor } from '../game/groundColor.ts'
import { smooth } from '../game/motion.ts'
import { fbm, hash2 } from '../game/noise.ts'
import { ventLength, ventMesh, ventMouth } from '../game/vent.ts'
import { flowColors, ventRock } from './ventRock.ts'

const layers = new Layers()
layers.enable(shadowLayers.terrain)

const span = (from: number, to: number, value: number) => smooth(Math.min(1, Math.max(0, (value - from) / (to - from))))

const seep = [0.168, 0.138, 0.122]

/** The walls and the lip, coloured flow by flow, with the daylight dying away down the shaft. */
function dressed(): BufferGeometry {
  const { positions, indices, along, outside } = ventMesh()
  const count = along.length
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal')
  const colors = new Float32Array(count * 3)
  const rock = new Float32Array(count * 4)
  const ground = new Float32Array(3)
  for (let v = 0; v < count; v += 1) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2]
    const down = Math.max(0, along[v])
    const up = normals.getY(v)
    const bed = Math.floor((y + 2.6 * fbm(x, z, 21, 2, 9104)) / 4.4)
    const flow = flowColors[Math.floor(hash2(bed, 8, 9110) * flowColors.length)]
    // Rust has bled across from flow to flow, so no band runs clean round the shaft.
    const bled = 0.65 * span(-0.3, 0.3, fbm(x + y * 0.8, z - y * 0.6, 12, 3, 9114))
    const shade = 0.85 + 0.35 * fbm(x + y, z - y, 6, 3, 9111)
    // Dust lies on the ledges near the top and thins out below.
    const settled = span(0.45, 0.9, up) * (1 - span(10, 90, down)) * 0.7
    // The spatter is bare rock, with the crater's dust blown into its hollows and over its foot.
    const drifted = outside[v] * (0.25 + 0.75 * span(-0.15, 0.3, fbm(x, z, 2.4, 3, 9113)))
    const dust = Math.max(drifted, settled)
    groundColor(x, z, { x: normals.getX(v), y: up, z: normals.getZ(v) }, terrainTuning, ground, 0, ventMouth.y)
    for (let c = 0; c < 3; c += 1) colors[v * 3 + c] = ((flow[c] + (seep[c] - flow[c]) * bled) * shade * (1 - dust) + ground[c] * dust) * (along[v] < 0 ? 0.66 : 1)
    const sky = along[v] <= 0 ? 1 : Math.max(0.0012, 0.95 * Math.exp(-down / 17) * (1 - span(60, 110, down)))
    const patch = span(-0.25, 0.35, fbm(x + y * 0.7, z - y * 0.5, 19, 2, 9112))
    const veins = span(62, 190, down) * (0.25 + 0.75 * patch)
    rock.set([sky, dust, veins, along[v]], v * 4)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setAttribute('rock', new BufferAttribute(rock, 4))
  geometry.name = `vent ${Math.round(ventLength)} m`
  return geometry
}

/** The volcano's vent (game/vent.ts). */
export function Vent({ grain }: { grain: Texture }) {
  const geometry = useMemo(() => dressed(), [])
  const material = useMemo(() => ventRock(grain), [grain])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])
  return <mesh geometry={geometry} material={material} layers={layers} castShadow receiveShadow />
}
