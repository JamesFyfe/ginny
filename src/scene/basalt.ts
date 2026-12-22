import {
  BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils,
  RepeatWrapping, type Texture,
} from 'three'
import { type Node, DirectionalLightNode, MeshStandardNodeMaterial, PhysicalLightingModel } from 'three/webgpu'
import { attribute, float, materialColor, normalView, positionView, positionWorld, sin, smoothstep, texture, triplanarTexture, mix } from 'three/tsl'
import { terrainTuning } from '../config/tuning.ts'
import { compileMap, openingEdge, rimNormal, tubeDatum } from '../game/map.ts'
import { terrainNormal } from '../game/terrain.ts'
import { groundColor } from '../game/groundColor.ts'
import { sites } from '../config/sites.ts'
import { fbm } from '../game/noise.ts'
import { tubeSections, type RockMesh } from '../game/tube.ts'

const map = compileMap(terrainTuning.map)

function crustHeight(x: number, y: number) {
  const warp = fbm(x, y, 85, 4, 761)
  const seam = Math.abs(fbm(x + warp * 34, y, 54, 5, 769))
  const grit = fbm(x, y, 8, 4, 777)
  return 0.64 + warp * 0.26 + grit * 0.52 - 0.35 * Math.exp(-seam * 18)
}

/** A repeating height map of folded crust. Blend opposite edges before
 * taking the ridges so both the colour and bump samples wrap cleanly. */
function basaltTexture() {
  const size = 512
  const pixels = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size
      const a = crustHeight(i, j) * (1 - u) + crustHeight(i - size, j) * u
      const b = crustHeight(i, j - size) * (1 - u) + crustHeight(i - size, j - size) * u
      const h = Math.max(15, Math.min(255, 255 * (a * (1 - v) + b * v)))
      pixels.set([h, h, h, 255], (j * size + i) * 4)
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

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
}

const deepShade = 0.0015

/** Occlude sky illumination for the cave and objects placed beneath its roof. */
export function caveMaterial(sky: Node<'float'> = float(deepShade)) {
  const material = new MeshStandardNodeMaterial()
  material.setupLightingModel = () => new CaveLighting(sky)
  material.aoNode = sky
  return material
}

function basaltGeometry(mesh: RockMesh, ceiling: boolean, rimStart = Infinity) {
  const geometry = new BufferGeometry()
  const colors = new Float32Array(mesh.positions.length)
  const dust = new Float32Array(3)
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal')
  const up = { x: 0, y: 1, z: 0 }
  const ice = sites['dim-eye']
  const levels = new Float32Array(mesh.positions.length / 3)
  const sky = new Float32Array(levels.length)
  const sand = new Float32Array(levels.length)
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2]
    const h = y - tubeDatum(z, map.tube)
    levels[i / 3] = h
    const rim = i >= rimStart
    const edge = rim ? 0 : openingEdge(x, z, map)
    const lip = map.tube.points[1]
    const down = z - lip.z
    // Filter out metre-scale fractures for bounced light. Use the actual
    // broken edge for the dust and the bright upper walls of each shaft.
    let distance = Math.hypot(x - lip.x, Math.min(0, down)) - map.tube.halfWidth
    for (const { p, radius } of map.skylights) {
      distance = Math.min(distance, Math.hypot(x - p.x, z - p.z) - radius)
    }
    const spill = 1 - MathUtils.smoothstep(distance, 0, 80)
    const shaft = 1 - MathUtils.smoothstep(distance, -7, 9)
    const fan = MathUtils.smoothstep(down, -21, 2)
    const dustCover = ceiling ? 1 - MathUtils.smoothstep(edge, 0, 6) : 0
    const blend = Math.max(fan, dustCover)
    const exposure = ceiling ? 0.6 : 0.5 + 0.35 * shaft
    const indirect = deepShade + (exposure - deepShade) * spill * spill
    sky[i / 3] = MathUtils.lerp(indirect, 1, blend)
    sand[i / 3] = blend
    const vein = fbm(x + y, z - y, 5, 4, 781)
    const oxide = Math.max(0, Math.min(1, 0.42 + vein + 0.26 * Math.cos(h * 1.7)))
    const shade = 0.82 + vein * 0.58 + fbm(x, z + y, 1.7, 2, 788) * 0.38
    colors[i] = shade * (0.16 + oxide * 0.13)
    colors[i + 1] = shade * (0.082 + oxide * 0.058)
    colors[i + 2] = shade * (0.047 + oxide * 0.025)

    // Use the same mineral patch as the survey map at the drill site.
    const onIce = h < 0.8 && Math.hypot(x - ice.x, z - ice.z) < 9
    if (onIce || blend > 0) {
      const normal = rim ? rimNormal(x, z, map) : fan > 0 && !ceiling ? terrainNormal(x, z, terrainTuning) : up
      if (rim) normals.setXYZ(i / 3, normal.x, normal.y, normal.z)
      if (fan > 0 && !ceiling) {
        const v = i / 3
        normals.setXYZ(v,
          normals.getX(v) * (1 - fan) + normal.x * fan,
          normals.getY(v) * (1 - fan) + normal.y * fan,
          normals.getZ(v) * (1 - fan) + normal.z * fan)
      }
      groundColor(x, z, normal, terrainTuning, dust, 0, y)
      for (let c = 0; c < 3; c++) {
        colors[i + c] += (dust[c] - colors[i + c]) * (onIce ? 0.75 : blend)
      }
    }
  }
  geometry.setAttribute('sky', new BufferAttribute(sky, 1))
  geometry.setAttribute('sand', new BufferAttribute(sand, 1))
  geometry.setAttribute('level', new BufferAttribute(levels, 1))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

export function buildBasalt(grain: Texture) {
  const stone = basaltTexture()
  const material = caveMaterial(attribute('sky', 'float'))
  material.vertexColors = true
  material.roughness = 0.83
  // World-space projections keep the vesicles sharp around the arch.
  const p = positionWorld
  const sample = texture(stone)
  const grit = triplanarTexture(sample, null, null, float(0.22)).r
  const crust = triplanarTexture(sample, null, null, float(0.066)).r
  const h = attribute('level', 'float')
  const level = h.add(sin(p.x.mul(0.19).add(p.z.mul(0.12))).mul(0.21)).add(crust.mul(0.51)).add(grit.mul(0.14))
  // Successive lava stands left dark undercuts below pale projecting lips.
  const flow = sin(level.mul(19).add(sin(level.mul(2.7)).mul(1.1)))
  const sand = attribute('sand', 'float')
  const rock = float(1).sub(sand)
  const dust = triplanarTexture(texture(grain), null, null, float(1 / 3.5)).rgb
  const bank = smoothstep(0.15, 0.28, h).mul(float(1).sub(smoothstep(0.42, 0.61, h))).mul(rock)
  const bands = smoothstep(0.6, 0.96, flow).mul(0.37).sub(smoothstep(0.48, 0.95, flow.negate()).mul(0.55))
  const relief = grit.mul(1.95).add(crust.mul(1.5)).sub(1.03).clamp(0.12, 1.9)
  const basalt = relief.mul(bands.mul(bank).add(1))
  material.colorNode = materialColor.mul(mix(dust, basalt, rock))
  // Perturb the normal with the same flow ledges and pits on every face.
  const height = grit.mul(0.08).add(crust.mul(0.16)).add(flow.mul(bank).mul(0.025)).mul(rock)
  const dx = positionView.dFdx()
  const dy = positionView.dFdy()
  const u = dy.cross(normalView)
  const v = normalView.cross(dx)
  const det = dx.dot(u)
  const grad = u.mul(height.dFdx()).add(v.mul(height.dFdy()))
  material.normalNode = normalView.mul(det.abs()).sub(grad.mul(det.sign())).normalize()
  const pieces = tubeSections(terrainTuning).flatMap(({ ceiling, floor }) =>
    [basaltGeometry(ceiling, true, floor.positions.length), basaltGeometry(floor, false)])
  return {
    material,
    pieces,
    dispose() {
      pieces.forEach(piece => piece.dispose())
      material.dispose()
      stone.dispose()
    },
  }
}
