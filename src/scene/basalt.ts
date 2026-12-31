import { BufferAttribute, BufferGeometry, MathUtils, type Texture } from 'three'
import { type Node, DirectionalLightNode, MeshStandardNodeMaterial, PhysicalLightingModel } from 'three/webgpu'
import { attribute, cameraViewMatrix, diffuseColor, float, materialColor, max, mix, normalView, normalWorldGeometry, positionViewDirection, positionWorld, smoothstep, specularColor, specularColorBlended, specularF90, texture, triplanarTexture, vec2, vec3 } from 'three/tsl'
import { terrainTuning } from '../config/tuning.ts'
import { deposits } from '../config/deposits.ts'
import { compileMap, openingEdge, rimNormal, tubeDatum, tubeToDaylight } from '../game/map.ts'
import { terrainNormal } from '../game/terrain.ts'
import { groundColor } from '../game/groundColor.ts'
import { sites } from '../config/sites.ts'
import { fbm } from '../game/noise.ts'
import { tubeDressing, tubeParts, type DrawnMesh } from '../game/tubeDetail.ts'
import type { RockMesh } from '../game/tube.ts'
import { fromSkylight } from '../game/tubeShaft.ts'
import { skinSlope, skinTexture, skinTile, stainTexture, stainTile } from './caveTexture.ts'
import { lavaTexture } from './lavaTexture.ts'
import { sharedUniform } from './sharedUniform.ts'

const map = compileMap(terrainTuning.map)

/** Light carried by the free fly camera (MarsSky.tsx sets it): 0 leaves the cave as dark as it is. */
export const caveLamp = sharedUniform(0)

// Ambient occlusion alone leaves the directional fill shining through
// solid rock. Attenuate both sky lights, leaving the landing spot alone.
class CaveLighting extends PhysicalLightingModel {
  private readonly sky: Node<'float'>

  constructor(sky: Node<'float'>) {
    super()
    this.sky = sky
  }

  override direct(...[data, builder]: Parameters<PhysicalLightingModel['direct']>) {
    if (data.lightNode instanceof DirectionalLightNode) {
      data = { ...data, lightColor: this.sky.mul(data.lightColor as Node<'vec3'>) }
    }
    super.direct(data, builder)
  }

  // After the occlusion, which would black the lamp out too. It fades where daylight takes over,
  // and faces turned away from the camera stay darker, so the rock keeps its shape.
  override ambientOcclusion(builder: Parameters<PhysicalLightingModel['ambientOcclusion']>[0]) {
    super.ambientOcclusion(builder)
    const { indirectDiffuse } = (builder.context as { reflectedLight: { indirectDiffuse: Node<'vec3'> } }).reflectedLight
    const facing = normalView.dot(positionViewDirection).clamp().mul(0.75).add(0.25)
    indirectDiffuse.addAssign(diffuseColor.rgb.mul(caveLamp).mul(facing).mul(float(1).sub(this.sky)))
  }
}

const deepShade = 0.0015

/** Occlude sky illumination for the cave and objects placed beneath its roof. */
export function caveMaterial(sky: Node<'float'> = float(deepShade)) {
  const material = new MeshStandardNodeMaterial()
  material.setupLightingModel = () => new CaveLighting(sky)
  material.aoNode = sky
  return material
}

/** Pale crust the water left: frost round the ice, and minerals in the squeeze. */
const crusts = [
  ...deposits.filter((deposit) => deposit.id.startsWith('tube-ice')).map(({ x, z }) => ({ x, z, reach: 11 })),
  ...terrainTuning.map.tube.halls.slice(2, 4).map(({ at: [x, north], radius }) => ({ x, z: -north, reach: radius * 1.15 })),
]

/** `block` is a stone inside, `rim` one lying out in the sun, `drip` hangs from the roof and `stack` stands under one. */
type Kind = 'ceiling' | 'floor' | 'block' | 'rim' | 'drip' | 'stack'

/** Fill in how each vertex is lit and coloured. `cave` holds the sky's share of light, sand, height over the floor and crust. */
function dress(geometry: BufferGeometry, mesh: DrawnMesh & { tip?: Float32Array }, kind: Kind, rimFrom = Infinity, rimTo = Infinity) {
  const ceiling = kind === 'ceiling' || kind === 'drip'
  const { positions } = mesh
  const count = positions.length / 3
  const colors = new Float32Array(positions.length)
  const cave = new Float32Array(count * 4)
  const dust = new Float32Array(3)
  const normals = new BufferAttribute(mesh.normals, 3)
  const level = { x: 0, y: 1, z: 0 }
  const ice = sites['dim-eye']
  const lip = map.tube.points[1]
  for (let v = 0; v < count; v += 1) {
    const i = v * 3
    const x = positions[i], y = positions[i + 1], z = positions[i + 2]
    const h = y - tubeDatum(z, map.tube)
    const rim = v >= rimFrom && v < rimTo
    const edge = rim ? 0 : openingEdge(x, z, map)
    const down = z - lip.z
    // Daylight comes along the passages, never through the rock between them.
    const distance = tubeToDaylight(x, z, map)
    const spill = 1 - MathUtils.smoothstep(distance, 0, 80)
    const shaft = 1 - MathUtils.smoothstep(distance, -7, 9)
    // Sand has blown in at the mouth.
    const fan = MathUtils.smoothstep(down, -26, -3) * (ceiling ? 0 : 1)
    const lit = kind === 'rim' ? 1 : ceiling ? 1 - MathUtils.smoothstep(edge, 0, 6) : fan
    // Sand falls in through the skylights too, and lies in drifts under them. None of it sticks to the roof.
    const hole = fromSkylight(x, z, map)
    const up = normals.getY(v)
    const drift = ceiling || kind === 'rim' || hole > 24 ? 0
      : (1 - MathUtils.smoothstep(hole + 9 * fbm(x, z, 8, 3, 784), -1, 15)) * MathUtils.smoothstep(up, 0.62, 0.9) * (1 - MathUtils.smoothstep(h, 2.2, 4)) * (kind === 'floor' ? 1 : 0.42)
    const blend = Math.max(fan, drift)
    const exposure = ceiling ? 0.6 : 0.5 + 0.35 * shaft
    const indirect = deepShade + (exposure - deepShade) * spill * spill
    let crust = 0
    for (const spot of crusts) crust = Math.max(crust, 1 - Math.hypot(x - spot.x, z - spot.z) / spot.reach)
    cave.set([MathUtils.lerp(indirect, 1, lit), blend, h, Math.max(0, crust)], v * 4)
    // Grey, brown and rusty stretches, and dust settled on whatever faces up.
    // The rust came with the dust, so the roof has little of it.
    const region = MathUtils.smoothstep(fbm(x, z, 46, 2, 781), -0.35, 0.4) * (1 - 0.65 * MathUtils.smoothstep(-up, -0.1, 0.6))
    const settled = MathUtils.smoothstep(up, 0.55, 0.95) * (kind === 'floor' ? 0.75 : kind === 'rim' ? 0.2 : 0.45)
    // Broken faces are fresh, dark rock.
    const fresh = kind === 'rim' ? 1 : 1 - MathUtils.smoothstep(hole, 1, 13)
    const tip = mesh.tip?.[v] ?? 1
    const glaze = kind === 'drip' ? 0.45 + 0.55 * MathUtils.smoothstep(tip, 0, 0.4) : kind === 'stack' ? 0.8 : 0
    const dusted = kind === 'stack' ? 1 - MathUtils.smoothstep(tip, 0.02, 0.45) : settled
    const weathered = MathUtils.smoothstep(down, -24, -6)
    const shade = 0.92 + 0.3 * fbm(x + y, z - y, 5, 3, 788)
    for (let c = 0; c < 3; c += 1) {
      const worn = MathUtils.lerp(MathUtils.lerp(greyRock[c], brownRock[c], region), freshRock[c], fresh)
      const rock = MathUtils.lerp(MathUtils.lerp(worn, cliffRock[c], weathered), glazedRock[c], glaze)
      colors[i + c] = shade * MathUtils.lerp(rock, floorDust[c], dusted)
    }
    // Use the same mineral patch as the survey map at the drill site.
    const onIce = h < 0.8 && Math.hypot(x - ice.x, z - ice.z) < 9
    if (drift > fan) for (let c = 0; c < 3; c += 1) colors[i + c] = MathUtils.lerp(colors[i + c], redSand[c] * (0.7 + 0.3 * shade), drift)
    if (onIce || fan > 0 || rim) {
      const normal = rim ? rimNormal(x, z, map) : fan > 0 ? terrainNormal(x, z, terrainTuning) : level
      if (rim) normals.setXYZ(v, normal.x, normal.y, normal.z)
      else if (fan > 0) {
        normals.setXYZ(v,
          MathUtils.lerp(normals.getX(v), normal.x, fan),
          MathUtils.lerp(normals.getY(v), normal.y, fan),
          MathUtils.lerp(normals.getZ(v), normal.z, fan))
      }
      groundColor(x, z, normal, terrainTuning, dust, 0, y)
      for (let c = 0; c < 3; c++) colors[i + c] += (dust[c] - colors[i + c]) * (onIce ? 0.75 : rim ? 0 : fan)
    }
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', normals)
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setAttribute('cave', new BufferAttribute(cave, 4))
  return geometry
}

function indexed(mesh: DrawnMesh & { tip?: Float32Array }, kind: Kind, rimFrom?: number, rimTo?: number) {
  const geometry = dress(new BufferGeometry(), mesh, kind, rimFrom, rimTo)
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  return geometry
}

/** Every face of a block is flat, so none of them share corners. */
function faceted({ positions, indices }: RockMesh, kind: 'block' | 'rim') {
  const corners = new Float32Array(indices.length * 3)
  indices.forEach((v, i) => corners.set(positions.subarray(v * 3, v * 3 + 3), i * 3))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(corners, 3))
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal').array as Float32Array
  return dress(geometry, { positions: corners, normals, indices }, kind)
}

const greyRock = [0.24, 0.205, 0.185]
const brownRock = [0.31, 0.19, 0.12]
/** The cliff the tube opens in, as scene/terrainMaterial.ts draws it. */
const cliffRock = [0.168, 0.098, 0.062]
const floorDust = [0.32, 0.185, 0.108]
/** Where the roof broke off. */
const freshRock = [0.15, 0.142, 0.138]
/** Melt that froze to dark glass. */
const glazedRock = [0.062, 0.05, 0.045]
/** Sand blown in from the plateau. */
const redSand = [0.47, 0.232, 0.122]

/** Takes bare rock down to the brightness of the ground outside, and offsets some of the red in the sky's light. */
const sunTint = vec3(0.5, 0.52, 0.54)

/** Matches blown sand to the ground outside, where scene/terrainMaterial.ts shades it further. */
const sandTint = vec3(0.86, 0.82, 0.76)

/** Which way the ropes on the floor were flowing: toward the lake, on the whole. */
const flow = { x: 0.85, z: -0.53 }

/**
 * One size of the glazed skin over rock at `p`, laid on from the three sides `facing` weighs.
 * Slopes add up as a gradient in the world, so the light catches every bead from the right side.
 */
export function skinLayer(skin: Texture, p: Node<'vec3'>, facing: Node<'vec3'>, scale: number) {
  const from = (uv: Node<'vec2'>) => texture(skin, uv.mul(scale / skinTile))
  const x = from(p.zy), y = from(p.xz), z = from(p.xy)
  const slope = (s: Node<'vec4'>) => s.xy.mul(2).sub(1).mul(skinSlope)
  const sx = slope(x), sy = slope(y), sz = slope(z)
  return {
    height: x.z.mul(facing.x).add(y.z.mul(facing.y)).add(z.z.mul(facing.z)),
    crack: x.w.mul(facing.x).add(y.w.mul(facing.y)).add(z.w.mul(facing.z)),
    slope: vec3(0, sx.y, sx.x).mul(facing.x).add(vec3(sy.x, 0, sy.y).mul(facing.y)).add(vec3(sz.x, sz.y, 0).mul(facing.z)),
  }
}

export function buildBasalt(grain: Texture) {
  const skin = skinTexture()
  const ropes = lavaTexture()
  const stains = stainTexture()
  const cave = attribute('cave', 'vec4')
  const material = caveMaterial(cave.x)
  material.vertexColors = true
  const p = positionWorld
  const n = normalWorldGeometry
  const h = cave.z
  const weights = n.abs().pow(4)
  const facing = weights.div(weights.x.add(weights.y).add(weights.z))

  // Two sizes of the same skin, and frozen ropes on the floor.
  const layer = (scale: number) => skinLayer(skin, p, facing, scale)
  const near = layer(1.55)
  const wide = layer(0.31)
  // Thin sand lies in the hollows first, so its edge follows the rock.
  const thin = cave.y.mul(float(1).sub(cave.y)).mul(4)
  const sand = smoothstep(0.3, 0.7, cave.y.add(float(0.5).sub(near.height.mul(0.5).add(wide.height.mul(0.5))).mul(thin).mul(0.9)))
  const rock = float(1).sub(sand)
  const floor = smoothstep(0.55, 0.9, n.y)
  const across = p.x.mul(-flow.z).add(p.z.mul(flow.x)), along = p.x.mul(flow.x).add(p.z.mul(flow.z))
  const rope = texture(ropes, vec2(across.div(7.2), along.div(24)))
  const ropeSlope = rope.xy.mul(2).sub(1).mul(-1.6)
  const ropeWorld = vec3(ropeSlope.x.mul(-flow.z).add(ropeSlope.y.mul(flow.x)), 0, ropeSlope.x.mul(flow.x).add(ropeSlope.y.mul(flow.z)))
  const slope = mix(near.slope.mul(0.5).add(wide.slope.mul(0.5)), ropeWorld.mul(0.34).add(near.slope.mul(0.32)), floor).mul(rock)
  material.normalNode = n.sub(slope).normalize().transformDirection(cameraViewMatrix)

  const height = mix(near.height.mul(0.55).add(wide.height.mul(0.45)), rope.z.mul(0.6).add(near.height.mul(0.4)), floor)
  const crack = max(wide.crack, near.crack.mul(0.3)).mul(float(1).sub(floor.mul(0.6)))
  const hollow = smoothstep(0.12, 0.62, height).mul(0.95).add(0.3).mul(float(1).sub(crack.mul(0.6)))

  // Stains run along the passage. They follow the wall, dipping and pinching with the rock.
  const stain = texture(stains, vec2(p.x.sub(p.z).div(stainTile.along), h.add(wide.height.mul(1.3)).add(p.x.mul(0.021)).div(stainTile.up)))
  // Weather and dust have dulled them near daylight.
  const wall = float(1).sub(floor).mul(float(1).sub(cave.x.mul(0.75)))
  const rusty = mix(materialColor, vec3(0.52, 0.2, 0.06), stain.x.mul(wall).mul(smoothstep(-0.75, 0.05, n.y)).mul(float(1).sub(smoothstep(0.04, 0.45, cave.x).mul(0.85))).mul(0.75))
  const glazed = mix(rusty, vec3(0.055, 0.045, 0.042), stain.z.mul(wall).mul(0.6))
  const pale = mix(glazed, vec3(0.72, 0.62, 0.5), stain.y.mul(wall).mul(smoothstep(0.2, 0.6, near.height)).mul(0.7))
  const frost = smoothstep(0.42, 0.72, cave.w.mul(0.95).add(near.height.mul(0.45)).sub(wide.height.mul(0.25)))
  const basalt = mix(pale, vec3(0.8, 0.77, 0.73), frost.mul(0.8)).mul(hollow)
  const dust = triplanarTexture(texture(grain), null, null, float(1 / 3.5)).rgb
  // Out in the sun, bare rock is no brighter or greyer than the ground beside it.
  const sunlit = mix(vec3(1), sunTint, smoothstep(0.1, 0.8, cave.x))
  material.colorNode = mix(basalt.mul(sunlit), materialColor.mul(dust).mul(sandTint), sand)
  // The glaze still shines a little where nothing has settled on it.
  material.roughnessNode = mix(float(0.88), float(0.5), rock.mul(wall).mul(smoothstep(0.35, 0.7, near.height)).mul(float(1).sub(stain.y)))

  // Dust hardly shines, and the ground outside does not either.
  const shine = mix(float(0.04), float(0.014), max(floor, smoothstep(0.05, 0.4, cave.x)))
  material.setupSpecular = () => {
    specularColor.assign(vec3(shine))
    specularColorBlended.assign(vec3(shine))
    specularF90.assign(shine.mul(20))
  }

  // Drips are glass, with a finer skin than the walls.
  const glass = caveMaterial(cave.x)
  glass.vertexColors = true
  glass.colorNode = materialColor.mul(sunlit)
  glass.normalNode = n.sub(layer(5.5).slope.mul(0.42)).normalize().transformDirection(cameraViewMatrix)
  glass.roughness = 0.46

  const { blocks, rim, gravel, rimGravel, drips, stacks } = tubeDressing(terrainTuning)
  const some = <T extends RockMesh>(meshes: readonly T[]) => meshes.filter((mesh) => mesh.indices.length)
  const pieces = tubeParts(terrainTuning).flatMap(({ ceiling, floor, rimFrom, rimTo }) =>
    [indexed(ceiling, 'ceiling', rimFrom, rimTo), indexed(floor, 'floor')])
  pieces.push(...some(blocks).map((mesh) => faceted(mesh, 'block')), ...some(rim).map((mesh) => faceted(mesh, 'rim')))
  // Too small to throw a shadow worth drawing.
  const small = [...some(gravel).map((mesh) => faceted(mesh, 'block')), ...some(rimGravel).map((mesh) => faceted(mesh, 'rim'))]
  const spikes = [...some(drips).map((mesh) => indexed(mesh, 'drip')), ...some(stacks).map((mesh) => indexed(mesh, 'stack'))]
  return {
    material,
    glass,
    pieces,
    small,
    spikes,
    dispose() {
      for (const piece of [...pieces, ...small, ...spikes]) piece.dispose()
      material.dispose()
      glass.dispose()
      for (const map of [skin, ropes, stains]) map.dispose()
    },
  }
}
