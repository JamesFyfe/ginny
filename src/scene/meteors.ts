import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, Vector3 } from 'three'
import { attribute, clamp, dFdx, dFdy, exp, float, length, max, mix, smoothstep, vec2, vec3 } from 'three/tsl'
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { meteorLook as look, meteorTuning } from '../config/meteors.ts'
import { starLook } from '../config/sky.ts'
import { meteorsAt, streakDistance, type Meteor, type MeteorStreak } from '../game/meteors.ts'
import { useCampaign } from '../state/campaign.ts'
import { cloudOpacity } from './clouds.ts'
import { skyLift } from './photoShade.ts'
import { skyUniforms, viewDirection } from './skyNodes.ts'
import { starZoom } from './stars.ts'

/** How long after one goes out its trail can still be seen, seconds. */
const lingers = Math.max(look.wake.max, look.trailSeconds)
const strips = look.most * (1 + meteorTuning.breakup.pieces.length)

/** The meteors right now. None while Ginny sleeps, as with the gusts (air.ts): the clock runs so fast that they would flicker. */
function meteorsNow(): Meteor[] {
  const { live, sleep } = useCampaign.getState()
  return sleep && sleep.goal !== 'install' ? [] : meteorsAt(live.absSeconds, lingers)
}

/** One strip per streak in one draw call. Every piece follows the very same chord across the sky as its parent. */
export function createMeteors(radius: number) {
  const geometry = new BufferGeometry()
  const buffer = (size: number) => new BufferAttribute(new Float32Array(strips * 4 * size), size).setUsage(DynamicDrawUsage)
  const position = buffer(3)
  /** Radians behind the head and across the path, distance in seconds at the initial speed, and drag. */
  const place = buffer(4)
  /** Age, lifetime, peak light and size. */
  const burn = buffer(4)
  /** RGB and the time of the flash. */
  const tint = buffer(4)
  geometry.setAttribute('position', position)
  geometry.setAttribute('place', place)
  geometry.setAttribute('burn', burn)
  geometry.setAttribute('tint', tint)
  geometry.setIndex(Array.from({ length: strips }, (_, i) => [0, 1, 2, 2, 1, 3].map((corner) => i * 4 + corner)).flat())
  geometry.setDrawRange(0, 6)

  const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  material.forceSinglePass = true
  const at = attribute('place', 'vec4') as unknown as Node<'vec4'>
  const burning = attribute('burn', 'vec4') as unknown as Node<'vec4'>
  const hue = attribute('tint', 'vec4') as unknown as Node<'vec4'>
  const [behind, across, distance, drag] = [at.x, at.y, at.z, at.w]
  const [age, seconds, light, size] = [burning.x, burning.y, burning.z, burning.w]
  const flashAt = hue.w

  // Invert streakDistance to find when the head went by. Even a slowing fragment leaves its light in place.
  const passage = distance.max(0).pow2().mul(drag).add(distance)
  const since = age.sub(passage).max(0)
  const curve = (time: Node<'float'>) => {
    const share = clamp(time.div(seconds), 0, 1)
    // Pieces are already hot when they separate.
    const rise = mix(float(0.65), 0.12, drag.sign())
    const glow = smoothstep(0, rise, share).mul(smoothstep(0.72, 1, share).oneMinus())
    const flash = exp(time.sub(flashAt).div(look.flashSeconds).pow2().negate()).mul(look.flash)
    return glow.mul(flash.add(1))
  }

  // As with stars, the camera zoom widens a point of light less than it does the picture.
  const zoomed = starZoom.pow(starLook.zoomShrink)
  const pixel = length(vec2(dFdx(across), dFdy(across)))
  const bySize = (range: { min: number; max: number }) => mix(float(range.min), range.max, size)
  const width = bySize(look.width).div(zoomed)
  const radiusAtHead = max(bySize(look.head).div(zoomed), pixel.mul(0.8))
  const off = length(vec2(behind, across))
  const spread = (width: Node<'float'>, distance: Node<'float'>) => exp(distance.div(max(width, pixel.mul(0.55))).pow2().negate())
  const core = spread(radiusAtHead, off)
  const halo = spread(radiusAtHead.mul(look.halo.scale), off).mul(look.halo.light)
  const head = vec3(core).add(hue.rgb.mul(halo)).mul(curve(age))

  // A bright, sharply tapered wake gives way to a much fainter train that spreads as it fades.
  const afterFlash = smoothstep(0, look.flashSeconds * 2, passage.sub(flashAt))
  const wakeSeconds = bySize(look.wake).mul(mix(float(1), look.wakeAfterFlash, afterFlash))
  const wake = clamp(since.div(wakeSeconds), 0, 1).oneMinus().pow2()
  const streak = spread(width.mul(wake.mul(0.6).add(0.4)), across).mul(wake)
  const old = clamp(since.div(look.trailSeconds), 0, 1)
  const trail = spread(width.mul(old.add(1)), across).mul(old.oneMinus().pow2()).mul(size.pow2())
    .mul(look.trail).mul(mix(float(1), look.trailAfterFlash, afterFlash))
  const passed = smoothstep(0, radiusAtHead, behind)
  const colour = mix(hue.rgb, vec3(1), wake.mul(0.55))
  const tail = colour.mul(streak.add(trail)).mul(curve(passage)).mul(passed)
  const clear = smoothstep(0.02, 0.3, viewDirection().y)
  material.colorNode = head.add(tail).mul(light).mul(skyLift())
  material.opacityNode = clear.mul(skyUniforms.stars).mul(cloudOpacity(viewDirection()).oneMinus())

  const mesh = new Mesh(geometry, material)
  mesh.name = 'meteors'
  mesh.frustumCulled = false
  mesh.renderOrder = -1

  const tints = look.tints.map((hex) => new Color(hex))
  const [from, to, path, side, corner] = Array.from({ length: 5 }, () => new Vector3())
  let drawn = 0

  const draw = (meteors: readonly Meteor[]) => {
    if (!meteors.length && !drawn) return
    drawn = 0
    const margin = (3 * look.head.max * look.halo.scale) / starZoom.value ** starLook.zoomShrink
    for (let i = 0; i < Math.min(look.most, meteors.length); i += 1) {
      const meteor = meteors[i]
      from.set(meteor.from.x, meteor.from.y, meteor.from.z)
      to.set(meteor.to.x, meteor.to.y, meteor.to.z)
      side.crossVectors(from, to).normalize()
      path.subVectors(to, from)
      const speed = path.length() / meteor.seconds
      if (speed === 0) continue
      path.normalize()
      const color = tints[Math.min(tints.length - 1, Math.floor(meteor.tint * tints.length))]

      const strip = (streak: MeteorStreak, start: number, drag: number, flash: number) => {
        const age = meteor.age - start
        if (age < 0 || age >= streak.seconds + lingers) return
        const head = speed * streakDistance(age, drag)
        const reach = speed * streakDistance(streak.seconds, drag)
        for (let k = 0; k < 4; k += 1) {
          const j = drawn * 4 + k
          const x = k < 2 ? -margin : reach + margin
          const y = k % 2 ? margin : -margin
          corner.copy(from).addScaledVector(path, speed * start + x).addScaledVector(side, y).multiplyScalar(radius)
          position.setXYZ(j, corner.x, corner.y, corner.z)
          place.setXYZW(j, head - x, y, x / speed, drag)
          burn.setXYZW(j, age, streak.seconds, streak.light, streak.size)
          // Put an absent flare safely beyond burnout.
          tint.setXYZW(j, color.r, color.g, color.b, flash || streak.seconds + 1)
        }
        drawn += 1
      }
      strip(meteor, 0, 0, meteor.flashAt)
      for (const piece of meteor.fragments) strip(piece, meteor.flashAt, piece.drag, 0)
    }

    // Keep one empty strip when the sky is clear, so the first meteor does not stop the game to build its shader.
    if (!drawn) position.array.fill(0, 0, 12)
    geometry.setDrawRange(0, Math.max(1, drawn) * 6)
    for (const each of [position, place, burn, tint]) each.needsUpdate = true
  }

  return {
    mesh,
    draw,
    update() {
      // By day the sky hides them.
      draw(skyUniforms.stars.value > 0 ? meteorsNow() : [])
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
