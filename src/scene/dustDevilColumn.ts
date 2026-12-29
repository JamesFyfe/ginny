import { BackSide, Color, HalfFloatType, LatheGeometry, LinearFilter, Mesh, NoBlending, RGBAFormat, Scene, Vector2, Vector3, type Camera } from 'three'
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
  screenSize,
  screenUV,
  sin,
  smoothstep,
  texture,
  texture3DLevel,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
} from 'three/tsl'
import { MeshBasicNodeMaterial, NodeMaterial, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu'
import { dustDevilLook, dustDevilTuning } from '../config/urgent.ts'
import { sharedBillows } from './dustNoise.ts'
import { hazeShare, skyBase, skyUniforms, viewDirection } from './skyNodes.ts'
import { sharedUniform } from './sharedUniform.ts'

/**
 * The dust devil's column: a slender funnel of dust, hollow down the middle, that leans over
 * in a curve. Billows wind up it and turn faster at its foot, where it drags a low cloud of
 * dust round with it. It is marched through into a picture of its own, smaller than the screen,
 * and that picture is laid over the scene at full size: the dust is soft, so few pixels do, and
 * whatever stands before it keeps its sharp edges. Its frame: metres from its foot, x east,
 * y up, z south.
 */

const look = dustDevilLook
const { coreRadius, topRadius, height, lean, bend, sway } = dustDevilTuning
/** Billows reach this far out at most, in shares of the column's radius. */
const ragged = 1.7
/** The column is never further than this from the straight line up its middle, m. */
const strays = 0.0963 * bend * lean + sway.metres
/** Safe share of the sideways distance to the column to step along a ray, however hard it leans there. */
const stride = 1 / Math.hypot(1, ((1 + bend / 2) * lean) / height + sway.metres / sway.length)
/** How far below its foot dust is drawn, for ground that falls away. */
const under = 7
const skirtTop = look.skirt.height * 3.2

/** Written each frame by DustDevil.tsx. */
export const devilUniforms = {
  foot: sharedUniform(new Vector3()),
  /** Horizontal unit vector its top leans along. */
  toward: sharedUniform(new Vector2(1, 0)),
  /** How the ground under it slopes, metres up for each metre east and south. */
  slope: sharedUniform(new Vector2()),
  /** 0 when there is none. */
  strength: sharedUniform(0),
  /** Real seconds since it formed. */
  time: sharedUniform(0),
  /** Its picture's size as a share of the screen's. */
  scale: sharedUniform(1),
  /** Daylight on it. */
  light: sharedUniform(1),
}

const u = devilUniforms

const radiusAt = (h: Node<'float'>) => h.max(0).mul((topRadius - coreRadius) / height).add(coreRadius)

/** How far over it leans at a share of its height, 0..1 of its lean. */
const curveAt = (share: Node<'float'>) => mix(share, share.mul(share).mul(float(3).sub(share.mul(2))), bend)

/** The column's middle at height h. The same as devilLean in game/dustDevil.ts. */
function middleAt(h: Node<'float'>): Node<'vec2'> {
  const share = h.div(height).clamp(0, 1)
  const turn = u.time.mul(sway.pace)
  const snake = vec2(sin(h.div(sway.length).sub(turn)), sin(h.div(sway.length * 1.37).sub(turn.mul(0.83)).add(1.7)))
  return u.toward.mul(lean).mul(curveAt(share)).add(snake.mul(sway.metres).mul(share))
}

/** Leans the hull with the column. */
const hullPosition = () => positionLocal.add(vec3(u.toward.x, 0, u.toward.y).mul(positionLocal.y.mul(lean / height)))

/** Marches through the dust: light, its distance, where it starts, and how much it hides, the first three times the last. */
function marchMaterial(steps: number): NodeMaterial {
  const material = new NodeMaterial()
  material.side = BackSide
  material.blending = NoBlending
  material.depthTest = false
  material.depthWrite = false
  material.positionNode = hullPosition()
  const volume = sharedBillows()

  material.fragmentNode = Fn(() => {
    const dir = viewDirection().toVar()
    const eye = cameraPosition.sub(u.foot).toVar()
    const flat = (v: Node<'float'>) => v.abs().max(1e-4).mul(v.lessThan(0).select(float(-1), float(1)))
    // Between the ground and its top. The ground is taken as an even slope: what it hides exactly is left to the laying over.
    const a = float(-under).sub(eye.y).div(flat(dir.y))
    const b = float(height).sub(eye.y).div(flat(dir.y))
    const over = eye.y.sub(dot(eye.xz, u.slope)).add(1.5)
    const sinks = dot(dir.xz, u.slope).sub(dir.y)
    const ground = over.greaterThan(0).and(sinks.greaterThan(1e-4)).select(over.div(sinks.max(1e-4)), float(1e5))
    const from = max(min(a, b), 0).toVar()
    const to = min(min(max(a, b), ground), length(eye).add(Math.hypot(height, lean) + topRadius * ragged)).toVar()

    const shift = interleavedGradientNoise(screenCoordinate.xy).toVar()
    const sun = skyUniforms.sunDirection
    const sunFlat = sun.xz.div(length(sun.xz).max(1e-3)).toVar()
    const seen = vec4(0).toVar()
    const start = float(-1).toVar()
    const clear = float(1).toVar()
    const reached = from.toVar()
    Loop(steps, () => {
      If(reached.greaterThan(to).or(clear.lessThan(0.02)), () => {
        Break()
      })
      // How far off the dust is: all of that can be stepped over at once.
      const here = eye.add(dir.mul(reached)).toVar()
      const wideThere = radiusAt(here.y).toVar()
      const aside = length(here.xz.sub(middleAt(here.y))).toVar()
      const toColumn = aside.sub(wideThere.mul(ragged)).toVar()
      const toSkirt = max(aside.sub(look.skirt.radius), here.y.sub(skirtTop))
      // Short steps in the column, by its width, and longer ones in the thin cloud round its foot.
      const fine = max(wideThere.mul(look.step), reached.mul(0.006))
      const step = max(min(toColumn, toSkirt).mul(stride), max(fine, toColumn.mul(stride).min(look.skirtStep))).toVar()
      If(min(toColumn, toSkirt).lessThan(step), () => {
        const t = reached.add(step.mul(shift)).toVar()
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
        const near = x.lessThan(ragged).toVar()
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
        const top = float(1).sub(smoothstep(0.52, 1, share.add(puffs.b.sub(0.5).mul(0.35))))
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
          const passes = exp(thick.mul(step).mul(u.strength).negate()).toVar()
          const hides = float(1).sub(passes).mul(clear).toVar()
          start.assign(start.lessThan(0).select(reached, start))
          seen.addAssign(vec4(lit.mul(hides), t.mul(hides), 0, hides))
          clear.mulAssign(passes)
        })
      })
      reached.addAssign(step)
    })
    return vec4(seen.xy, start.max(0).mul(seen.a), seen.a)
  })()
  return material
}

/** Lays the picture over the scene, behind whatever is nearer than the dust. */
function layMaterial(picture: RenderTarget): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false })
  material.positionNode = hullPosition()

  const laid = Fn(() => {
    const dir = viewDirection().toVar()
    // Four looks a little apart smooth out the grain of the march.
    const texel = u.scale.mul(screenSize).reciprocal().mul(0.75).toVar()
    const look4 = (x: number, y: number) => texture(picture.texture, screenUV.add(texel.mul(vec2(x, y))))
    const seen = look4(1, 0.4).add(look4(-0.4, 1)).add(look4(-1, -0.4)).add(look4(0.4, -1)).mul(0.25).toVar()
    const hidden = seen.a.max(1e-3).toVar()
    const lit = seen.r.div(hidden)
    const away = seen.g.div(hidden).toVar()
    const start = seen.b.div(hidden).toVar()

    // Metres to whatever is drawn there, and the share of the dust in front of it: half of it is nearer than its middle.
    const solid = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar).negate()
      .mul(length(positionView)).div(positionView.z.negate().max(1e-3))
    const before = solid.sub(start).div(away.sub(start).mul(2).max(0.5)).clamp(0, 1)
    const cover = float(1).sub(float(1).sub(seen.a.clamp(0, 0.995)).pow(before))

    const red = exp(cameraPosition.y.sub(u.foot.y).add(dir.y.mul(away)).max(0).div(-16))
    const body = mix(uniform(new Color(look.shade)), mix(uniform(new Color(look.lit)), uniform(new Color(look.foot)), red.mul(0.7)), smoothstep(0.08, 0.72, lit))
    // Fine dust glows with the sun behind it.
    const through = exp(dot(dir, skyUniforms.sunDirection).sub(1).mul(5)).mul(0.45).mul(float(1).sub(cover.mul(0.5))).add(1)
    const own = body.mul(through).mul(u.light)
    return vec4(mix(own, skyBase(dir), hazeShare(away)), cover)
  })()

  material.colorNode = laid.xyz
  material.opacityNode = laid.w
  return material
}

export type DevilColumn = {
  /** The column, for the scene, to put at its foot. */
  mesh: Mesh
  /** Draws this frame's picture of it. Once the camera has moved, before the scene is drawn. */
  draw: (renderer: WebGPURenderer, camera: Camera) => void
  dispose: () => void
}

/** `steps`: the most looks through it for each pixel of its picture. `scale`: the picture's size, as a share of the screen's. */
export function createDevilColumn(steps: number, scale: number): DevilColumn {
  // A loose hull round the column and the dust at its foot. It leans in the shader.
  // No hollows in it: a ray must leave it only once, or the dust there would be laid twice.
  const profile = [
    [0, -under - 1],
    [look.skirt.radius + 4, -under - 1],
    [topRadius * ragged + strays + 4, height + 1],
    [0, height + 1],
  ].map(([r, h]) => new Vector2(r, h))
  const geometry = new LatheGeometry(profile, 28)
  const picture = new RenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false })
  picture.texture.minFilter = picture.texture.magFilter = LinearFilter
  picture.texture.generateMipmaps = false
  const march = marchMaterial(steps)
  const alone = new Mesh(geometry, march)
  alone.frustumCulled = false
  const scene = new Scene()
  scene.add(alone)
  const material = layMaterial(picture)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  // Before the puffs near the camera.
  mesh.renderOrder = 1.8
  u.scale.value = scale

  const size = new Vector2()
  const clearColor = new Color()
  return {
    mesh,
    draw(renderer, camera) {
      renderer.getDrawingBufferSize(size).multiplyScalar(scale).ceil()
      picture.setSize(Math.max(1, size.x), Math.max(1, size.y))
      alone.position.copy(mesh.position)
      const back = renderer.getRenderTarget()
      renderer.getClearColor(clearColor as Parameters<WebGPURenderer['getClearColor']>[0])
      const clearAlpha = renderer.getClearAlpha()
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(picture)
      renderer.render(scene, camera)
      renderer.setRenderTarget(back)
      renderer.setClearColor(clearColor, clearAlpha)
    },
    dispose() {
      geometry.dispose()
      picture.dispose()
      march.dispose()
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
    // Sideways to the sun for each metre up, and from there to the column's middle at height h.
    const run = sun.xz.div(sun.y.max(0.05)).toVar()
    const gap = (h: Node<'float'>) => p.xz.add(run.mul(h.sub(p.y))).sub(u.toward.mul(lean).mul(curveAt(h.div(height)))).toVar()
    // Where the way to the sun passes nearest the column: as if it leaned evenly, then twice more along its curve.
    const h = float(0).toVar()
    for (let i = 0; i < 3; i += 1) {
      const share = h.div(height)
      const steep = i === 0 ? float(1) : float(1 - bend).add(share.mul(float(1).sub(share)).mul(6 * bend))
      const drift = run.sub(u.toward.mul(steep.mul(lean / height))).toVar()
      h.assign(h.sub(dot(gap(h), drift).div(dot(drift, drift).max(0.02))).clamp(0, height))
    }
    const wide = radiusAt(h)
    const off = length(gap(h)).div(wide)
    const thick = float(coreRadius).div(wide).pow(0.5).mul(float(1).sub(smoothstep(0.45, 0.95, h.div(height))))
    const shaded = exp(off.mul(off).mul(-1.3)).mul(thick).mul(u.strength)
      .mul(smoothstep(0.02, 0.15, sun.y)).mul(float(1).sub(skyUniforms.storm))
    color.mulAssign(float(1).sub(shaded.mul(look.shadow)))
  })
  return color
})
