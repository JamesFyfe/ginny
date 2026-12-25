import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, Vector3 } from 'three'
import {
  attribute,
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraViewMatrix,
  cameraWorldMatrix,
  cross,
  exp,
  float,
  fract,
  length,
  max,
  mix,
  normalize,
  perspectiveDepthToViewZ,
  positionView,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
} from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { stormLook } from '../config/storm.ts'
import { airLight, lampOnDust } from './airLight.ts'
import { dustUniforms } from './dustNodes.ts'
import { wisps } from './dustNoise.ts'

const look = stormLook

/** Written each frame by DustStorm.tsx. */
export const blownUniforms = {
  /** Metres the dust has blown, east, up and south, wrapped at `blownWrap`. */
  drift: uniform(new Vector3()),
  /** The dust's velocity past Ginny, m/s: what it smears along. */
  past: uniform(new Vector3(0, 0, 1)),
  /** Ground level under the camera, m. */
  floor: uniform(0),
}

/** `count` quads: a random place in the unit box, the corner, and two random numbers, each the same for all four corners. */
function quads(count: number): BufferGeometry {
  const seeds = new Float32Array(count * 4 * 3)
  const corners = new Float32Array(count * 4 * 4)
  const index = new Uint32Array(count * 6)
  for (let i = 0; i < count; i += 1) {
    const seed = [Math.random(), Math.random(), Math.random()]
    const size = Math.random()
    const kind = Math.random()
    for (let c = 0; c < 4; c += 1) {
      seeds.set(seed, (i * 4 + c) * 3)
      corners.set([c < 2 ? -1 : 1, c % 2 === 0 ? -1 : 1, size, kind], (i * 4 + c) * 4)
    }
    const v = i * 4
    index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(seeds, 3))
  geometry.setAttribute('corner', new BufferAttribute(corners, 4))
  geometry.setIndex(new BufferAttribute(index, 1))
  return geometry
}

function mesh(geometry: BufferGeometry, material: MeshBasicNodeMaterial, order: number): Mesh {
  const made = new Mesh(geometry, material)
  made.frustumCulled = false
  made.renderOrder = order
  return made
}

/** Share of a gust's dust at this height, 1 at the ground: down to a third over `up` metres or so, and never gone. */
const lifted = (up: number) => exp(positionWorld.y.sub(blownUniforms.floor).max(0).div(-up)).mul(0.7).add(0.3)

const plain = () => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })

/**
 * Ragged clouds of dust streaming past: soft billboards in a box that wraps round the
 * camera, stretched along the wind. In a gust they are thickest near the ground.
 */
export function dustClouds(): Mesh {
  const { across, up } = look.cloudBox
  const box = vec3(across, up, across)
  const corner = attribute<'vec4'>('corner', 'vec4')
  const centre = fract(attribute<'vec3'>('position', 'vec3').add(blownUniforms.drift.sub(cameraPosition).div(box))).sub(0.5).mul(box)
  const material = plain()
  const size = corner.z.mul(4.4).add(2.6)
  // Facing the camera, long side along the wind as it looks on screen.
  const wind = cameraViewMatrix.mul(vec4(normalize(blownUniforms.past), 0)).xy
  const side = length(wind)
  const long = normalize(wind.add(vec2(1e-3, 0)))
  const flat = long.mul(corner.x.mul(side.mul(1.1).add(1))).add(vec2(long.y.negate(), long.x).mul(corner.y)).mul(size)
  const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz
  const above = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz
  material.positionNode = cameraPosition.add(centre).add(right.mul(flat.x)).add(above.mul(flat.y))

  const at = corner.xy.mul(0.13).add(vec2(corner.w.mul(7.3), corner.z.mul(3.1)))
  const ragged = texture(wisps, at).r.mul(0.65).add(texture(wisps, at.mul(2.3)).g.mul(0.35))
  const round = float(1).sub(smoothstep(0.15, 1, length(corner.xy)))
  const shape = smoothstep(0.3, 0.8, ragged.mul(round.mul(0.55).add(0.55))).mul(round)
  const away = length(centre)
  const fade = smoothstep(3, 11, away).mul(float(1).sub(smoothstep(across * 0.3, across * 0.48, away)))
  const behind = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar)
  const clearance = positionView.z.sub(behind).div(2.5).clamp(0, 1)
  const amount = max(dustUniforms.haze.mul(0.85), dustUniforms.gust.mul(lifted(look.gustUp.clouds)))
  const thick = mix(uniform(new Color('#643d25')), uniform(new Color('#c8946a')), corner.w)
  const sunny = uniform(new Color(look.gustDust)).mul(corner.w.mul(0.3).add(0.7))
  material.colorNode = mix(sunny, thick, smoothstep(0, 0.4, dustUniforms.haze)).mul(airLight.sky.mul(dustUniforms.light).add(varying(lampOnDust(cameraPosition.add(centre)))))
  material.opacityNode = shape.mul(fade).mul(clearance).mul(amount)
  return mesh(quads(look.clouds), material, 2.5)
}

/** Sand in the air: small soft grains in a box round the camera, each smeared along its path past Ginny. */
export function blownSand(): Mesh {
  const box = look.gritBox
  const corner = attribute<'vec4'>('corner', 'vec4')
  const centre = fract(attribute<'vec3'>('position', 'vec3').add(blownUniforms.drift.sub(cameraPosition).div(box))).sub(0.5).mul(box)
  const material = plain()
  const along = normalize(blownUniforms.past)
  const wide = normalize(cross(along, centre).add(vec3(0, 1e-4, 0)))
  const size = corner.z.mul(corner.z)
  const away = length(centre)
  // Never thinner than about a pixel, or it sparkles.
  const thick = size.mul(0.0075).add(0.003).max(away.mul(0.0011))
  const smear = length(blownUniforms.past).mul(look.gritSmear * 0.5).mul(size.mul(0.7).add(0.3)).add(thick)
  material.positionNode = cameraPosition.add(centre).add(along.mul(corner.x.mul(smear))).add(wide.mul(corner.y.mul(thick)))
  // Soft all round, so a grain is a blur and not a dash.
  const soft = float(1).sub(corner.x.mul(corner.x)).mul(float(1).sub(corner.y.mul(corner.y)))
  const fade = smoothstep(1.4, 3.6, away).mul(float(1).sub(smoothstep(box * 0.24, box * 0.5, away)))
  const amount = max(dustUniforms.haze, dustUniforms.gust.mul(lifted(look.gustUp.sand)))
  // Dark grains against the glow and paler ones against the ground, none far from the dust's own colour.
  material.colorNode = mix(uniform(new Color('#5c3821')), uniform(new Color('#b07c52')), corner.w).mul(airLight.sky.mul(dustUniforms.light).add(varying(lampOnDust(cameraPosition.add(centre)))))
  material.opacityNode = soft.mul(fade).mul(amount).mul(0.6)
  return mesh(quads(look.grit), material, 3)
}
