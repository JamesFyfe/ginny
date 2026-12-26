import { DataTexture, type Euler, ImageBitmapLoader, LinearFilter, Matrix3, Matrix4, NoColorSpace, RedFormat, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three'
import { asin, atan, clamp, dFdx, dFdy, floor, float, Fn, If, length, max, mix, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import fine from '../assets/milky-way-detail.webp'
import picture from '../assets/milky-way.webp'
import { deepStarLook as deep, milkyWayLook as look } from '../config/sky.ts'
import { deepStars } from './deepStars.ts'
import { galaxyAxes } from './galaxy.ts'
import { skyUniforms } from './skyNodes.ts'
import { createStarDust, scatterStars } from './starDust.ts'
import { starZoom } from './stars.ts'

/** The fine picture's two halves lie one over the other, each this many pixels wide with this many spare at both ends. */
const fineWidth = 8192
const spare = 8
/** What a pixel at full white in it stands for: this many times the light. */
const fineTop = 2.5

/**
 * The Milky Way in two parts: its glow and dust lanes, from NASA's survey (public/stars.txt),
 * lit into the sky dome behind the clouds, and a field of faint sharp stars (starDust.ts)
 * that crowds where the glow is bright. Both fade in once the sky is properly dark. A zoom
 * brings in a finer picture of the dust lanes, loaded the first time it is wanted, and more
 * stars (deepStars.ts).
 */
export function createMilkyWay(radius: number) {
  const dust = createStarDust(radius)
  /** From a direction in the world to the galaxy's axes. */
  const toGalaxy = uniform(new Matrix3())
  const turned = new Matrix4()
  const map = new TextureLoader().load(picture, ({ image }) => dust.fill(scatterStars(pixelsOf(image as HTMLImageElement))))
  map.colorSpace = SRGBColorSpace
  map.wrapS = RepeatWrapping
  // No smaller copies: they would draw a seam where the picture's ends meet.
  map.generateMipmaps = false
  map.minFilter = LinearFilter
  const half = (look.halfWidth * Math.PI) / 180
  const fineHalf = (deep.detailHalfWidth * Math.PI) / 180
  const none: Texture = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat)
  none.needsUpdate = true
  const fineMap = texture(none)
  /** 0 until the fine picture is here. */
  const fineShown = uniform(0)
  let wanted = false
  let disposed = false
  const loadFine = () => {
    wanted = true
    // Unpacked off the main thread: it is big enough to stop the game for a third of a second.
    const loader = new ImageBitmapLoader()
    loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    loader.load(fine, (image) => {
      if (disposed) return image.close()
      const next = new Texture(image)
      next.flipY = false
      next.format = RedFormat
      next.colorSpace = NoColorSpace
      next.generateMipmaps = false
      next.minFilter = LinearFilter
      next.needsUpdate = true
      fineMap.value = next
      fineShown.value = 1
    })
  }
  return {
    stars: dust.mesh,
    /** Skipped by day, and below the horizon at night. */
    light(dir: Node<'vec3'>): Node<'vec3'> {
      return Fn(() => {
        // Slopes have to be taken before any branch.
        const pixel = max(length(dFdx(dir)), length(dFdy(dir))).toVar()
        const sum = vec3(0).toVar()
        If(skyUniforms.stars.greaterThan(0.001).and(dir.y.greaterThan(0.02)), () => {
          sum.assign(this.band(dir, pixel))
        })
        return sum
      })()
    },
    band(dir: Node<'vec3'>, pixel: Node<'float'>): Node<'vec3'> {
      const at = toGalaxy.mul(dir)
      const along = atan(at.y, at.x)
      const up = asin(clamp(at.z, -1, 1))
      const round = along.div(-2 * Math.PI).add(0.5)
      const cloud = texture(map, vec2(round, clamp(up.div(2 * half).add(0.5), 0, 1))).level(float(0)).rgb
      // The left half of the band is the upper of the two.
      const right = floor(clamp(round.mul(2), 0, 1.9999))
      const fineSpot = vec2(
        round.mul(2).sub(right).mul(fineWidth).add(spare).div(fineWidth + 2 * spare),
        clamp(up.div(2 * fineHalf).add(0.5), 0.001, 0.999).add(right.oneMinus()).div(2),
      )
      const share = fineMap.sample(fineSpot).level(float(0)).r.pow(2).mul(fineTop).pow(deep.detailContrast)
      const close = smoothstep(deep.detailFrom, deep.detailFull, starZoom).mul(fineShown)
      const finer = cloud.mul(mix(float(1), share, close))
      const seen = smoothstep(0.02, 0.4, dir.y).mul(skyUniforms.stars.pow(2))
      return finer.mul(look.glow).add(deepStars(along, up, finer, pixel)).mul(seen)
    },
    /** `turn` is the stars' (starRotation); the view is in CSS pixels, `sharpness` the screen's pixels to each. */
    update(turn: Euler, view: { width: number; height: number }, sharpness: number, zoom: number) {
      toGalaxy.value.setFromMatrix4(turned.makeRotationFromEuler(turn).multiply(galaxyAxes).transpose())
      dust.mesh.visible = skyUniforms.stars.value > 0.05
      if (!wanted && dust.mesh.visible && zoom > 1.05) loadFine()
      dust.mesh.rotation.copy(turn)
      dust.resize(view.width, view.height, sharpness, zoom)
    },
    dispose() {
      disposed = true
      map.dispose()
      fineMap.value.dispose()
      dust.dispose()
    },
  }
}

/** The picture small enough to count through. */
function pixelsOf(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = 3072
  canvas.height = Math.round((canvas.width * image.height) / image.width)
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  return pen.getImageData(0, 0, canvas.width, canvas.height)
}
