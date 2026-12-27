import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, Vector3 } from 'three'
import { attribute, clamp, dFdx, dFdy, exp, float, length, max, mix, smoothstep, vec2, vec3 } from 'three/tsl'
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { meteorLook as look } from '../config/meteors.ts'
import { starLook } from '../config/sky.ts'
import { meteorsAt, type Meteor } from '../game/meteors.ts'
import { useCampaign } from '../state/campaign.ts'
import { cloudOpacity } from './clouds.ts'
import { skyLift } from './photoShade.ts'
import { skyUniforms, viewDirection } from './skyNodes.ts'
import { starZoom } from './stars.ts'

/** How long after one goes out its trail can still be seen, seconds. */
const lingers = Math.max(look.wake, look.trailSeconds)

/** The meteors right now. None while Ginny sleeps, as with the gusts (air.ts): the clock runs so fast that they would flicker. */
function meteorsNow(): Meteor[] {
  const { live, sleep } = useCampaign.getState()
  return sleep && sleep.goal !== 'install' ? [] : meteorsAt(live.absSeconds, lingers)
}

/**
 * The meteors on the sky dome, in one draw call. Each is a flat strip along its whole path. The
 * shader lights each point of it by how long ago the head went by, so only the age changes from
 * frame to frame.
 */
export function createMeteors(radius: number) {
  const geometry = new BufferGeometry()
  const corners = look.most * 4
  const buffer = (size: number) => new BufferAttribute(new Float32Array(corners * size), size).setUsage(DynamicDrawUsage)
  const position = buffer(3)
  /** On the strip, radians: along from where it lights up, and across. Then the path's length, and its speed a second. */
  const place = buffer(4)
  /** Its age, the seconds it burns, its brightness, and how much brighter its flash is. */
  const burn = buffer(4)
  const tint = buffer(3)
  geometry.setAttribute('position', position)
  geometry.setAttribute('place', place)
  geometry.setAttribute('burn', burn)
  geometry.setAttribute('tint', tint)
  geometry.setIndex(Array.from({ length: look.most }, (_, i) => [0, 1, 2, 2, 1, 3].map((corner) => i * 4 + corner)).flat())

  const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const at = attribute('place', 'vec4') as unknown as Node<'vec4'>
  const burning = attribute('burn', 'vec4') as unknown as Node<'vec4'>
  const age = burning.x
  const [along, across, reach, speed] = [at.x, at.y, at.z, at.w]
  /** How bright it burns a share of the way along: up slowly, out fast. */
  const curve = (share: Node<'float'>) => {
    const s = clamp(share, 0, 1)
    const flash = exp(s.sub(0.86).div(0.045).pow2().negate()).mul(burning.w)
    return smoothstep(0, 0.65, s).mul(smoothstep(0.86, 1, s).oneMinus()).mul(flash.add(1))
  }
  // Points, like the stars: a zoom widens them far less than the picture, and they never thin to under a pixel.
  const zoomed = starZoom.pow(starLook.zoomShrink)
  const pixel = length(vec2(dFdx(across), dFdy(across)))
  const spread = (width: Node<'float'>, off: Node<'float'>) => exp(off.div(max(width, pixel.mul(0.8))).pow2().negate())

  const since = age.sub(along.div(speed))
  const passed = smoothstep(0, 0.012, since)
  const share = along.div(reach)
  // 1 at the head, 0 once the wake has gone: the streak is eaten from the back.
  const wake = smoothstep(look.wake, 0, since.max(0))
  // The streak is widest at the head and draws in behind it.
  const streak = spread(float(look.width).div(zoomed).mul(wake.mul(0.7).add(0.3)), across).mul(wake)
  // The trail spreads as it thins, and goes out from the back the same way.
  const old = smoothstep(look.trailSeconds, 0, since.max(0))
  const trail = spread(float(look.width).div(zoomed).mul(old.oneMinus().mul(0.8).add(0.7)), across)
    .mul(old).mul(smoothstep(0, look.trailFrom, burning.z)).mul(look.trail)
  const head = spread(float(look.head).div(zoomed), length(vec2(along.sub(age.mul(speed)), across)))
    .mul(curve(age.div(burning.y)))
  const lit = streak.add(trail).mul(curve(share)).mul(passed).add(head)

  // White hot at the head, its own colour behind.
  const colour = mix(attribute('tint', 'vec3') as unknown as Node<'vec3'>, vec3(1), wake.mul(passed).mul(0.6).max(head.min(1).mul(0.8)))
  const clear = smoothstep(0.02, 0.3, viewDirection().y)
  material.colorNode = colour.mul(lit).mul(burning.z).mul(skyLift())
  material.opacityNode = clear.mul(skyUniforms.stars).mul(cloudOpacity(viewDirection()).oneMinus())

  const mesh = new Mesh(geometry, material)
  mesh.name = 'meteors'
  mesh.frustumCulled = false
  mesh.renderOrder = -1

  const tints = look.tints.map((hex) => new Color(hex))
  const [from, to, path, side, corner] = Array.from({ length: 5 }, () => new Vector3())
  let drawn = 0

  const draw = (meteors: readonly Meteor[]) => {
    // Always drawn, even with none in the sky, so the first does not stop the game to build its shader.
    if (!meteors.length && !drawn) return
    drawn = Math.min(look.most, meteors.length)
    for (let i = 0; i < look.most; i += 1) {
      const meteor = meteors[i]
      if (!meteor) {
        for (let k = 0; k < 4; k += 1) position.setXYZ(i * 4 + k, 0, 0, 0)
        continue
      }
      from.set(meteor.from.x, meteor.from.y, meteor.from.z)
      to.set(meteor.to.x, meteor.to.y, meteor.to.z)
      side.crossVectors(from, to).normalize()
      const reach = from.distanceTo(to)
      path.subVectors(to, from).divideScalar(reach)
      const color = tints[Math.min(tints.length - 1, Math.floor(meteor.tint * tints.length))]
      for (let k = 0; k < 4; k += 1) {
        const x = k < 2 ? -look.margin : reach + look.margin
        const y = k % 2 ? look.margin : -look.margin
        corner.copy(from).addScaledVector(path, x).addScaledVector(side, y).multiplyScalar(radius)
        position.setXYZ(i * 4 + k, corner.x, corner.y, corner.z)
        place.setXYZW(i * 4 + k, x, y, reach, reach / meteor.seconds)
        burn.setXYZW(i * 4 + k, meteor.age, meteor.seconds, meteor.light, meteor.fireball ? look.flash : 0)
        tint.setXYZ(i * 4 + k, color.r, color.g, color.b)
      }
    }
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
