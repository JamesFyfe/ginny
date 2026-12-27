import { BackSide, Color, LatheGeometry, Mesh, Vector2, Vector3 } from 'three'
import {
  Break,
  Fn,
  If,
  Loop,
  cameraFar,
  cameraNear,
  cameraPosition,
  cos,
  dot,
  exp,
  float,
  interleavedGradientNoise,
  length,
  log,
  max,
  min,
  mix,
  perspectiveDepthToViewZ,
  positionLocal,
  positionView,
  positionWorld,
  screenCoordinate,
  sin,
  smoothstep,
  sqrt,
  texture3DLevel,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
} from 'three/tsl'
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { dustDevilLook, dustDevilTuning } from '../config/urgent.ts'
import { sharedBillows } from './dustNoise.ts'
import { hazeShare, skyBase, skyUniforms, viewDirection } from './skyNodes.ts'
import { sharedUniform } from './sharedUniform.ts'

/**
 * The dust devil's column: a slender funnel of dust, hollow down the middle, marched
 * through for each pixel it may cover. Billows wind up it and turn faster at its foot,
 * where it drags a low cloud of dust round with it. Its frame: metres from its foot,
 * x east, y up, z south.
 */

const look = dustDevilLook
const { coreRadius, topRadius, height, lean, sway } = dustDevilTuning
/** The most the billows and the snaking push dust out past the column's radius, in shares of it and in metres. */
const ragged = 1.3
const loose = 2
/** How far below its foot dust is drawn, for ground that falls away. */
const under = 7
const skirtTop = look.skirt.height * 3.2

/** Written each frame by DustDevil.tsx. */
export const devilUniforms = {
  foot: sharedUniform(new Vector3()),
  /** Horizontal unit vector its top leans along. */
  toward: sharedUniform(new Vector2(1, 0)),
  /** 0 when there is none. */
  strength: sharedUniform(0),
  /** Real seconds since it formed. */
  time: sharedUniform(0),
  /** Daylight on it. */
  light: sharedUniform(1),
}

const u = devilUniforms

const radiusAt = (h: Node<'float'>) => h.max(0).mul((topRadius - coreRadius) / height).add(coreRadius)

/** The column's middle at height h. The same as devilLean in game/dustDevil.ts. */
function middleAt(h: Node<'float'>): Node<'vec2'> {
  const share = h.div(height).clamp(0, 1)
  const turn = u.time.mul(sway.pace)
  const snake = vec2(sin(h.div(sway.length).sub(turn)), sin(h.div(sway.length * 1.37).sub(turn.mul(0.83)).add(1.7)))
  return u.toward.mul(lean).add(snake.mul(sway.metres)).mul(share)
}

function columnMaterial(steps: number): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false })
  material.positionNode = positionLocal.add(vec3(u.toward.x, 0, u.toward.y).mul(positionLocal.y.mul(lean / height)))
  const volume = sharedBillows()

  const march = Fn(() => {
    const dir = viewDirection().toVar()
    const eye = cameraPosition.sub(u.foot).toVar()
    // Metres to whatever solid is behind it.
    const solid = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar).negate()
      .mul(length(positionView)).div(positionView.z.negate().max(1e-3)).toVar()

    const flat = (v: Node<'float'>) => v.abs().max(1e-4).mul(v.lessThan(0).select(float(-1), float(1)))
    /** Where the ray is between two heights. */
    const between = (low: number, high: number) => {
      const a = float(low).sub(eye.y).div(flat(dir.y))
      const b = float(high).sub(eye.y).div(flat(dir.y))
      return vec2(min(a, b), max(a, b))
    }

    // The leaning cone round the column: |xz - lean h| = r0 + r1 h.
    const slant = u.toward.mul(lean / height)
    const r1 = ((topRadius - coreRadius) / height) * ragged + sway.metres / height
    const o = eye.xz.sub(slant.mul(eye.y)).toVar()
    const d = dir.xz.sub(slant.mul(dir.y)).toVar()
    const wide = eye.y.mul(r1).add(coreRadius * ragged + loose).toVar()
    const grow = dir.y.mul(r1)
    const a = flat(dot(d, d).sub(grow.mul(grow))).toVar()
    const b = dot(o, d).sub(wide.mul(grow)).toVar()
    const c = dot(o, o).sub(wide.mul(wide))
    const inner = b.mul(b).sub(a.mul(c)).toVar()
    const root = sqrt(inner.max(0))
    const t0 = b.negate().sub(root).div(a)
    const t1 = b.negate().add(root).div(a)
    const slab = between(-under, height)
    const cone = vec2(1, 0).toVar()
    If(a.greaterThan(0), () => {
      If(inner.greaterThan(0), () => {
        cone.assign(vec2(min(t0, t1), max(t0, t1)))
      })
    }).Else(() => {
      // Steeper than its sides: it runs out of the open end.
      const up = vec2(max(t0, t1), 1e5)
      const down = vec2(-1e5, min(t0, t1))
      cone.assign(inner.lessThan(0).select(vec2(-1e5, 1e5), dir.y.greaterThan(0).select(up, down)))
    })
    cone.assign(vec2(max(max(cone.x, slab.x), 0), min(min(cone.y, slab.y), solid)))

    // The low cloud round its foot: a flat drum.
    const level = dot(dir.xz, dir.xz).max(1e-6)
    const half = dot(eye.xz, dir.xz)
    const drum = half.mul(half).sub(level.mul(dot(eye.xz, eye.xz).sub(look.skirt.radius ** 2))).toVar()
    const ring = vec2(1, 0).toVar()
    If(drum.greaterThan(0), () => {
      const low = between(-under, skirtTop)
      const reach = sqrt(drum)
      ring.assign(vec2(
        max(max(half.negate().sub(reach).div(level), low.x), 0),
        min(min(half.negate().add(reach).div(level), low.y), solid),
      ))
    })

    // The column always gets the middle steps, with the rest for the low cloud before and
    // behind it, or a line would show where a ray starts to cross the cloud too.
    const inRing = ring.y.greaterThan(ring.x)
    cone.assign(cone.y.greaterThan(cone.x).select(cone, ring))
    const from = min(cone.x, inRing.select(ring.x, float(1e5))).toVar()
    const to = max(cone.y, inRing.select(ring.y, float(0))).toVar()
    const outer = Math.round(steps * 0.24)
    const middle = steps - outer * 2
    // Light, redness, distance and how much is hidden, front to back.
    const seen = vec4(0).toVar()
    If(to.greaterThan(from), () => {
      const before = cone.x.sub(from).div(outer).toVar()
      const inside = cone.y.sub(cone.x).div(middle).toVar()
      const after = to.sub(cone.y).div(outer).toVar()
      const shift = interleavedGradientNoise(screenCoordinate.xy)
      const clear = float(1).toVar()
      const sun = skyUniforms.sunDirection
      const sunFlat = sun.xz.div(length(sun.xz).max(1e-3)).toVar()
      Loop(steps, ({ i }) => {
        const n = float(i).add(shift)
        const step = float(i).lessThan(outer).select(before, float(i).lessThan(outer + middle).select(inside, after)).toVar()
        const t = float(i).lessThan(outer).select(
          from.add(before.mul(n)),
          float(i).lessThan(outer + middle).select(cone.x.add(inside.mul(n.sub(outer))), cone.y.add(after.mul(n.sub(outer + middle)))),
        ).toVar()
        const p = eye.add(dir.mul(t)).toVar()
        const h = p.y.toVar()
        const q = p.xz.sub(middleAt(h)).toVar()
        const r = length(q).toVar()
        const wideHere = radiusAt(h).toVar()
        const x = r.div(wideHere).toVar()

        // Two sets of billows going round, small quick ones low down and big slow ones high up.
        // Trailing spirals: the further out, the further behind.
        const high = smoothstep(12, 95, h).toVar()
        const curl = log(x.add(0.25)).mul(1.1).add(h.mul(look.twist)).toVar()
        const wound = (spin: number, climb: number, size: number, tall = 0.62) => {
          const turn = u.time.mul(spin).add(curl)
          const cs = cos(turn)
          const sn = sin(turn)
          const at = vec3(q.x.mul(cs).sub(q.y.mul(sn)), h.sub(u.time.mul(climb)).mul(tall), q.x.mul(sn).add(q.y.mul(cs)))
          return texture3DLevel(volume, at.div(size), 0)
        }
        const puffs = vec4(0.4).toVar()
        // Too far out for even the most ragged billow to reach.
        const near = x.lessThan(1.7).toVar()
        If(near.and(high.lessThan(1)), () => {
          puffs.assign(wound(look.spin.low, look.climb.low, look.billows.low))
        })
        If(near.and(high.greaterThan(0)), () => {
          puffs.assign(mix(puffs, wound(look.spin.high, look.climb.high, look.billows.high), high))
        })
        const pile = puffs.r.mul(0.6).add(puffs.g.mul(0.4)).toVar()
        // Close to the ground, where Ginny can get near it, finer wisps too.
        If(near.and(h.lessThan(60)), () => {
          const fine = wound(look.spin.low * 1.25, look.climb.low * 1.2, look.billows.low * 0.36)
          pile.addAssign(fine.g.sub(0.45).mul(0.42).mul(float(1).sub(smoothstep(25, 60, h))))
        })

        // The wall of the column, ragged outside and thin down the middle.
        const edge = x.add(pile.sub(0.5).mul(-1.15)).toVar()
        const wall = float(1).sub(smoothstep(0.55, 1.12, edge)).mul(smoothstep(0.05, 0.7, x).mul(0.72).add(0.28))
        const lumps = smoothstep(0.22, 0.72, pile).mul(0.85).add(0.15)
        const share = h.div(height)
        const top = float(1).sub(smoothstep(0.42, 1, share.add(puffs.b.sub(0.5).mul(0.35))))
        const thin = float(coreRadius).div(wideHere).pow(1.25)
        const column = wall.mul(lumps).mul(top).mul(thin).mul(look.thick)

        // Dust dragged round its foot, thickest close in, in curling arms.
        const skirt = float(0).toVar()
        If(h.lessThan(skirtTop).and(r.lessThan(look.skirt.radius)), () => {
          const rolls = wound(look.spin.low * 0.55, look.climb.low * 0.25, look.billows.low * 1.15, 1.25)
          const out = float(1).sub(smoothstep(coreRadius * 0.6, look.skirt.radius, r.add(rolls.b.sub(0.5).mul(12)))).toVar()
          const heap = rolls.r.mul(0.55).add(rolls.g.mul(0.45))
          // Rounded heaps, tall close in and flat further out.
          const crown = out.mul(1.3).add(0.35).mul(heap.mul(1.5).add(0.25)).mul(look.skirt.height)
          skirt.assign(out.mul(float(1).sub(smoothstep(0.35, 1.5, h.max(0).div(crown)))).mul(smoothstep(0.22, 0.62, heap)).mul(look.skirt.thick)
            .mul(float(1).sub(smoothstep(look.skirt.radius * 0.8, look.skirt.radius, r))))
        })
        const thick = column.add(skirt).toVar()

        If(thick.greaterThan(0.0002), () => {
          // Dust between here and the sun: across the column, and in the billows themselves.
          const sunward = dot(q, sunFlat).div(wideHere).clamp(-1.2, 1.2)
          const buried = float(1).sub(sunward).mul(0.5).mul(mix(float(1), float(0.55), high))
          const creased = smoothstep(0.3, 0.7, pile)
          const lit = exp(buried.mul(-1.9)).mul(creased.mul(0.6).add(0.4))
          const hides = float(1).sub(exp(thick.mul(step).mul(u.strength).negate())).mul(clear).toVar()
          const red = max(exp(h.max(0).div(-16)), 0)
          seen.addAssign(vec4(lit.mul(hides), red.mul(hides), t.mul(hides), hides))
          clear.mulAssign(exp(thick.mul(step).mul(u.strength).negate()))
        })
        If(clear.lessThan(0.02), () => {
          Break()
        })
      })
    })

    const hidden = seen.a.max(1e-3)
    const lit = seen.r.div(hidden)
    const red = seen.g.div(hidden)
    const body = mix(uniform(new Color(look.shade)), mix(uniform(new Color(look.lit)), uniform(new Color(look.foot)), red.mul(0.7)), smoothstep(0.08, 0.72, lit))
    // Fine dust glows with the sun behind it.
    const through = exp(dot(dir, skyUniforms.sunDirection).sub(1).mul(5)).mul(0.45).mul(float(1).sub(seen.a.mul(0.5))).add(1)
    const own = body.mul(through).mul(u.light)
    const color = mix(own, skyBase(dir), hazeShare(seen.b.div(hidden)))
    return vec4(color, seen.a.clamp(0, 1))
  })()

  material.colorNode = march.xyz
  material.opacityNode = march.w
  return material
}

/** The column to put at its foot, with `steps` looks through it for each pixel. */
export function createDevilColumn(steps: number): { mesh: Mesh; dispose: () => void } {
  // A loose hull round the column and the dust at its foot. It leans in the shader.
  // No hollows in it: a ray must leave it only once, or the dust there would be drawn twice.
  const profile = [
    [0, -under - 1],
    [look.skirt.radius + 4, -under - 1],
    [topRadius * ragged + loose + sway.metres + 2, height + 1],
    [0, height + 1],
  ].map(([r, h]) => new Vector2(r, h))
  const geometry = new LatheGeometry(profile, 28)
  const material = columnMaterial(steps)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  // Before the puffs near the camera.
  mesh.renderOrder = 1.8
  return {
    mesh,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

/** The column's soft shadow, laid over the ground's colour. */
export const devilShadow = Fn(([ground]: [Node<'vec3'>]) => {
  const color = vec3(ground).toVar()
  If(u.strength.greaterThan(0.001), () => {
    const sun = skyUniforms.sunDirection
    const p = positionWorld.sub(u.foot)
    // How the way to the sun runs across the column, metres sideways for each metre up.
    const run = sun.xz.div(sun.y.max(0.05)).sub(u.toward.mul(lean / height)).toVar()
    const at = p.xz.sub(u.toward.mul(p.y.mul(lean / height)))
    // Where it passes nearest the middle.
    const h = dot(at, run).negate().div(dot(run, run).max(1e-3)).clamp(0, height)
    const wide = radiusAt(h)
    const off = length(at.add(run.mul(h))).div(wide)
    const thick = float(coreRadius).div(wide).pow(0.5).mul(float(1).sub(smoothstep(0.45, 0.95, h.div(height))))
    const shaded = exp(off.mul(off).mul(-1.3)).mul(thick).mul(u.strength)
      .mul(smoothstep(0.02, 0.15, sun.y)).mul(float(1).sub(skyUniforms.storm))
    color.mulAssign(float(1).sub(shaded.mul(look.shadow)))
  })
  return color
})
