import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Vector2, Vector3 } from 'three'
import { abs, attribute, cameraProjectionMatrix, clamp, float, Fn, If, length, modelViewMatrix, modelWorldMatrix, smoothstep, uniform, varying, vec4 } from 'three/tsl'
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { milkyWayLook as look } from '../config/sky.ts'
import { cloudOpacity } from './clouds.ts'
import { galacticDirection } from './galaxy.ts'
import { skyLift } from './photoShade.ts'
import { skyUniforms } from './skyNodes.ts'

type Picture = { width: number; height: number; data: Uint8ClampedArray }
export type StarDust = { spots: Float32Array; tints: Float32Array }

/** Repeatable random numbers: the same faint stars every night. */
function randoms(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The faint stars, too many to list: as directions on the star chart and colours. Some lie
 * all over the sky. The rest crowd where the picture of the Milky Way is bright, so its
 * clouds break up into stars and its dust lanes stay bare.
 */
export function scatterStars(picture: Picture): StarDust {
  const { width, height, data } = picture
  const random = randoms(4711)
  const total = look.skyStars + look.bandStars
  const spots = new Float32Array(total * 3)
  const tints = new Float32Array(total * 3)
  // How many of the band's stars come before each pixel.
  const before = new Float32Array(width * height + 1)
  for (let i = 0; i < width * height; i += 1) {
    const light = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 765
    before[i + 1] = before[i] + light ** look.crowding
  }
  const all = before[width * height]
  const at = new Vector3()
  const tint = new Color()
  const blue = new Color(0.66, 0.8, 1)
  const gold = new Color(1, 0.74, 0.46)
  for (let i = 0; i < total; i += 1) {
    if (i < look.skyStars) {
      at.set(random() - 0.5, random() - 0.5, random() - 0.5)
      while (at.lengthSq() > 0.25 || at.lengthSq() < 1e-4) at.set(random() - 0.5, random() - 0.5, random() - 0.5)
      at.normalize()
      tint.lerpColors(blue, gold, random() ** 1.4)
    } else {
      const wanted = random() * all
      let low = 0
      let high = width * height
      while (high - low > 1) {
        const middle = (low + high) >> 1
        if (before[middle] <= wanted) low = middle
        else high = middle
      }
      const x = low % width
      const y = Math.floor(low / width)
      galacticDirection((x + random()) / width, 1 - (y + random()) / height, at)
      // Partly the colour of the cloud it is in.
      const brightest = Math.max(1, data[low * 4], data[low * 4 + 1], data[low * 4 + 2])
      const cloud = new Color(data[low * 4] / brightest, data[low * 4 + 1] / brightest, data[low * 4 + 2] / brightest)
      tint.lerpColors(blue, gold, random()).lerp(cloud, 0.4)
    }
    // Many faint, few bright.
    tint.multiplyScalar(Math.min(look.brightest, look.faintest * (1 - random()) ** -look.spread))
    at.toArray(spots, i * 3)
    tint.toArray(tints, i * 3)
  }
  return { spots, tints }
}

/** One draw call for all of them: sharp points a pixel or so across at any zoom. */
export function createStarDust(radius: number) {
  const plane = new PlaneGeometry(2, 2)
  const geometry = new InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.attributes.position)
  geometry.setAttribute('normal', plane.attributes.normal)
  // There from the start, empty: a material first drawn without them would never look for them again.
  const total = look.skyStars + look.bandStars
  const places = new InstancedBufferAttribute(new Float32Array(total * 3), 3)
  const colors = new InstancedBufferAttribute(new Float32Array(total * 3), 3)
  geometry.setAttribute('spot', places)
  geometry.setAttribute('tint', colors)
  geometry.instanceCount = 0
  const half = uniform(new Vector2(640, 360))
  /** A star's radius, in the screen's own pixels. */
  const size = uniform(0.7)

  const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false })
  const corner = (attribute('position', 'vec3') as unknown as Node<'vec3'>).xy
  const direction = attribute('spot', 'vec3') as unknown as Node<'vec3'>
  const tint = attribute('tint', 'vec3') as unknown as Node<'vec3'>
  const onScreen = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(direction.mul(radius), 1))
  // A pixel of margin for the soft edge.
  const reach = size.add(1)
  material.vertexNode = vec4(onScreen.xy.add(corner.mul(reach).div(half).mul(onScreen.w)), onScreen.zw)
  const world = modelWorldMatrix.mul(vec4(direction, 0)).xyz
  // The clouds are most of the work, and most of these stars are out of view or under the horizon.
  const seen = Fn(() => {
    const share = float(0).toVar()
    const inView = onScreen.w.greaterThan(0).and(abs(onScreen.x).lessThan(onScreen.w.mul(1.05))).and(abs(onScreen.y).lessThan(onScreen.w.mul(1.05)))
    If(world.y.greaterThan(0.03).and(inView), () => {
      share.assign(smoothstep(0.03, 0.4, world.y).mul(skyUniforms.stars.pow(2)).mul(cloudOpacity(world).oneMinus()))
    })
    return share
  })()
  const off = length(varying(corner)).mul(reach)
  material.colorNode = varying(tint).mul(skyLift())
  material.opacityNode = clamp(size.add(0.5).sub(off), 0, 1).mul(varying(seen))

  const mesh = new Mesh(geometry, material)
  mesh.name = 'star-dust'
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return {
    mesh,
    fill({ spots, tints }: StarDust) {
      places.set(spots)
      colors.set(tints)
      places.needsUpdate = true
      colors.needsUpdate = true
      geometry.instanceCount = total
    },
    /** The view in CSS pixels, the screen's pixels to each, and the zoom. */
    resize(width: number, height: number, sharpness: number, zoom: number) {
      half.value.set((width * sharpness) / 2, (height * sharpness) / 2)
      size.value = Math.max(0.55, look.pointSize * sharpness) * zoom ** 0.3
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
