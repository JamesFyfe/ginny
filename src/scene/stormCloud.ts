import { BackSide, Color, HalfFloatType, LinearFilter, Mesh, NoBlending, RGBAFormat, RepeatWrapping, SphereGeometry, Vector3 } from 'three'
import {
  Break,
  Fn,
  If,
  Loop,
  abs,
  asin,
  atan,
  cameraFar,
  cameraNear,
  cameraPosition,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  interleavedGradientNoise,
  length,
  max,
  min,
  mix,
  perspectiveDepthToViewZ,
  positionLocal,
  positionView,
  screenCoordinate,
  sign,
  sin,
  smoothstep,
  texture,
  texture3DLevel,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
} from 'three/tsl'
import { MeshBasicNodeMaterial, NodeMaterial, QuadMesh, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu'
import { stormLook } from '../config/storm.ts'
import { sharedBillows } from './dustNoise.ts'
import { skyBase, skyUniforms, viewDirection } from './skyNodes.ts'

/**
 * The storm's cloud: a bank of dust kilometres deep, marched through for each direction
 * round the camera into a small picture of the whole sky, then laid over the scene. The
 * picture holds directions, not screen pixels, so turning the camera costs nothing, a
 * running average can smooth it, and photos see the same cloud.
 *
 * Its frame: x upwind from the camera, y across, h up from the ground at Ginny, all metres.
 */

const look = stormLook
/** Distances in the picture are stored as a share of this, m. */
const reach = 6000
/** Share of the picture's height below the horizon, and how it crowds rows near the horizon. */
const below = 0.28
const crowd = 1.5
const half = Math.PI / 2
/** Side of the squares the picture is drawn in, by turns, pixels: big enough for the graphics card to skip whole. */
const squareSize = 8

function cloudUniforms() {
  return {
    /** Horizontal unit vectors: upwind, and across. */
    upwind: uniform(new Vector3(0, 0, -1)),
    across: uniform(new Vector3(1, 0, 0)),
    /** Where the camera is across the wind, and above the ground at Ginny, m. */
    side: uniform(0),
    height: uniform(0),
    /** Metres upwind to its front and its back. */
    front: uniform(0),
    back: uniform(0),
    /** Seconds its billows have rolled. */
    time: uniform(0),
    /** Shifts the steps from frame to frame, 0..1. */
    jitter: uniform(0),
    /** 0 or 1: which of the squares are drawn this frame. */
    turn: uniform(0),
    /** Share of the new frame in the running average. */
    blend: uniform(1),
    haze: uniform(0),
    light: uniform(1),
    /** The clear day's haze distance, m: a storm far off fades into it. */
    clearFar: uniform(1250),
  }
}

type CloudUniforms = ReturnType<typeof cloudUniforms>

/** The direction drawn at a point of the picture. */
const directionAt = Fn(([at]: [Node<'vec2'>]) => {
  const turn = at.x.mul(Math.PI * 2)
  const w = at.y.sub(below).div(1 - below)
  const up = sign(w).mul(abs(w).pow(crowd)).mul(half)
  return vec3(sin(turn).mul(cos(up)), sin(up), cos(turn).negate().mul(cos(up)))
})

/** Where a direction is in the picture. */
const placeOf = Fn(([dir]: [Node<'vec3'>]) => {
  const up = asin(dir.y.clamp(-1, 1)).div(half)
  const w = sign(up).mul(abs(up).pow(1 / crowd))
  return vec2(atan(dir.x, dir.z.negate()).div(Math.PI * 2), w.mul(1 - below).add(below).clamp(0.003, 0.997))
})

function marchMaterial(u: CloudUniforms, volume: ReturnType<typeof sharedBillows>, before: Node<'vec4'>) {
  const billows = (p: Node<'vec3'>) => texture3DLevel(volume, p, 0)

  /** How deep a point is inside the bank, about -1 outside .. 1 well in, before its billows. `s` is metres behind the front. */
  const depthIn = (s: Node<'float'>, h: Node<'float'>, swell: Node<'float'>) => {
    const rise = h.div(look.height).max(0)
    // It leans back as it rises, over a blunt nose, and thins out toward a ragged tail.
    const lean = rise.pow(1.7).mul(look.lean).sub(rise.mul(float(0.55).sub(rise).max(0)).mul(500))
    const fromFront = s.sub(lean).add(swell.mul(240)).div(230)
    const fromTop = float(look.height).mul(swell.mul(0.5).add(1)).sub(h).div(210)
    const fromBack = u.back.sub(u.front).sub(s).sub(rise.mul(260)).add(swell.mul(420)).div(520)
    return min(min(fromFront, fromTop), fromBack).clamp(-1.6, 1)
  }

  const march = Fn(() => {
    // Half the picture is marched each frame, in squares like a chessboard's; the rest keeps what it had.
    const was = before.toVar()
    const square = floor(screenCoordinate.xy.div(squareSize)).toVar()
    const resting = square.x.add(square.y).add(u.turn).mod(2).greaterThan(0.5).and(u.blend.lessThan(1))
    const next = was.toVar()
    If(resting.not(), () => {
      const dir = directionAt(uv())
      const along = dot(dir, u.upwind)
      const over = dot(dir, u.across)
      // The stretch of the ray that can hold dust: between its skirt ahead and behind, and under its top.
      const safe = sign(along).mul(max(abs(along), 1e-4))
      const toFront = u.front.sub(look.skirt).div(safe)
      const toBack = u.back.add(look.skirt).div(safe)
      const from = max(min(toFront, toBack), 0)
      const ceiling = float(look.height * 1.5).sub(u.height).max(1).div(max(dir.y, 1e-3))
      const to = min(min(max(toFront, toBack), ceiling), reach)
      // Shade, distance and how much is hidden, front to back.
      const seen = vec4(0).toVar()
      If(to.greaterThan(from), () => {
        const span = min(to.sub(from), float(2600)).toVar()
        // Inside, take short steps close by and longer ones further off.
        const inside = float(1).sub(smoothstep(0, 260, from))
        const power = mix(float(1), float(1.9), inside)
        const shift = fract(interleavedGradientNoise(screenCoordinate.xy).add(u.jitter)).toVar()
        const clear = float(1).toVar()
        const last = float(0).toVar()
        Loop(look.steps, ({ i }) => {
          const share = float(i).add(shift).add(0.5).div(look.steps).pow(power)
          const t = from.add(span.mul(share)).toVar()
          const step = t.sub(last.add(from.mul(float(i).lessThan(1).select(float(1), float(0))))).max(1).toVar()
          last.assign(t)
          const h = u.height.add(dir.y.mul(t)).toVar()
          const s = along.mul(t).sub(u.front).toVar()
          const p = vec3(over.mul(t).add(u.side), h, s.add(u.time.mul(look.churn))).toVar()
          // Broad swells shape its face; big billows roll up it, bent by the swells, with finer ones on them.
          const swell = billows(p.div(vec3(2300, 1500, 2300)).add(vec3(0, u.time.mul(-0.002), 0))).b.sub(0.5).toVar()
          // Thin dust hugging the ground runs ahead of it and trails after it.
          const ahead = smoothstep(-look.skirt, 80, s).mul(smoothstep(-look.skirt, 80, u.back.sub(u.front).sub(s))).toVar()
          const deep = depthIn(s, h, swell).toVar()
          // Clear air: too far out for the tallest billow, and too high or too far off for the thin dust.
          If(deep.greaterThan(-0.9).or(ahead.greaterThan(0).and(h.lessThan(430))), () => {
            const bend = billows(p.div(610).add(vec3(0.31, u.time.mul(-0.011), 0.17))).b.sub(0.5)
            const rolled = p.sub(vec3(0, u.time.mul(look.roll), 0)).add(vec3(bend.mul(70), bend.mul(-46), swell.mul(90))).toVar()
            const big = billows(rolled.div(vec3(760, 640, 760))).r.toVar()
            const fine = billows(rolled.sub(vec3(0, u.time.mul(look.roll * 0.8), 0)).div(238)).g
            const pile = big.mul(0.62).add(fine.mul(0.38)).toVar()
            const dense = smoothstep(0.02, 0.42, deep.add(pile.sub(0.52).mul(1.9))).mul(mix(float(0.3), float(1), smoothstep(0.32, 0.62, pile)))
            const low = ahead.mul(exp(h.max(0).div(-85))).mul(smoothstep(0.25, 0.75, fine.mul(0.5).add(bend.add(0.5).mul(0.5)))).mul(0.085)
            const thick = dense.div(look.clearPath).add(low.div(look.clearPath)).toVar()
            If(thick.greaterThan(0.00001), () => {
              // How much dust stands between here and the sun: one look a little way toward it.
              const sun = skyUniforms.sunDirection
              const toSun = vec3(dot(sun, u.across), sun.y.max(0.12), dot(sun, u.upwind))
              const lit = rolled.add(toSun.mul(75))
              const shaded = depthIn(s.add(toSun.z.mul(75)), h.add(toSun.y.mul(75)), swell).add(billows(lit.div(vec3(760, 640, 760))).r.sub(0.52).mul(1.9))
              const glow = exp(smoothstep(-0.25, 1.05, shaded).mul(-2.3))
              // Creases between the billows hold shadow, and it is darker toward the ground.
              const open = smoothstep(0.28, 0.72, pile).mul(0.55).add(0.45)
              const tall = smoothstep(-0.05, 0.75, h.div(look.height)).mul(0.5).add(0.5)
              const hides = float(1).sub(exp(thick.mul(step).negate())).mul(clear)
              seen.addAssign(vec4(glow.mul(open).mul(hides), open.mul(tall).mul(hides), t.div(reach).mul(hides), hides))
              clear.mulAssign(exp(thick.mul(step).negate()))
            })
          })
          If(clear.lessThan(0.015), () => {
            Break()
          })
        })
      })
      next.assign(mix(was, seen, u.blend))
    })
    return next
  })

  const material = new NodeMaterial()
  material.blending = NoBlending
  material.depthTest = false
  material.depthWrite = false
  material.fragmentNode = march()
  return material
}

/** Lays the picture over the scene, behind whatever is nearer than the dust. */
function layMaterial(u: CloudUniforms, picture: Node<'vec4'>) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false })
  material.positionNode = positionLocal.add(cameraPosition)
  const dir = viewDirection()
  const hidden = picture.a.max(1e-3)
  const glow = picture.r.div(hidden)
  const open = picture.g.div(hidden)
  const away = picture.b.div(hidden).mul(reach)

  const body = mix(uniform(new Color(look.crease)), uniform(new Color(look.body)), smoothstep(0.25, 0.8, open))
  const lit = mix(body, uniform(new Color(look.crest)), smoothstep(0.08, 0.72, glow))
  // Dust between here and the sun glows; from inside there is no telling where the sun is, and little light.
  const sunward = exp(dot(dir, skyUniforms.sunDirection).sub(1).mul(4)).mul(u.haze.oneMinus()).mul(0.4).add(1)
  const own = lit.mul(open.mul(0.55).add(0.5)).mul(sunward).mul(u.light).mul(mix(float(1), float(look.cloudLight), u.haze))
  // Far off it stands in the day's haze, deepest along the ground; close to, it is the haze.
  const veil = smoothstep(u.clearFar.mul(0.25), u.clearFar.mul(2.3), away)
    .mul(exp(dir.y.max(0).mul(-7)).mul(0.5).add(0.42))
  const air = max(veil.mul(float(1).sub(u.haze)), u.haze.mul(exp(dir.y.max(0).mul(-6)).mul(0.72).add(0.22)))
  material.colorNode = mix(own, skyBase(dir), air)

  // Metres to whatever is drawn there. Things in the dust sink into it bit by bit.
  const behind = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar)
  const distance = behind.negate().mul(length(positionView)).div(positionView.z.negate().max(1e-3))
  const cover = smoothstep(away.mul(0.5), away.mul(1.05).add(20), distance)
  material.opacityNode = picture.a.mul(cover).clamp(0, 1)
  return material
}

export type StormCloud = {
  /** The cloud, for the scene. */
  mesh: Mesh
  u: CloudUniforms
  /** Draw this frame's picture. `fresh`: start over, with nothing to average with. */
  draw: (renderer: WebGPURenderer, fresh: boolean) => void
  dispose: () => void
}

export function createStormCloud(width: number, height: number): StormCloud {
  const u = cloudUniforms()
  const volume = sharedBillows()
  const target = () => {
    const made = new RenderTarget(width, height, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false })
    made.texture.wrapS = RepeatWrapping
    made.texture.minFilter = made.texture.magFilter = LinearFilter
    made.texture.generateMipmaps = false
    return made
  }
  let now = target()
  let before = target()
  const previous = texture(before.texture, uv())
  const picture = texture(now.texture, placeOf(viewDirection()))
  const march = marchMaterial(u, volume, previous)
  const quad = new QuadMesh(march)
  const material = layMaterial(u, picture)
  const mesh = new Mesh(new SphereGeometry(40, 24, 16), material)
  mesh.frustumCulled = false
  // Before the puffs near the camera.
  mesh.renderOrder = 1.2

  return {
    mesh,
    u,
    draw(renderer, fresh) {
      ;[now, before] = [before, now]
      previous.value = before.texture
      picture.value = now.texture
      u.blend.value = fresh ? 1 : look.blend
      u.turn.value = 1 - u.turn.value
      u.jitter.value = (u.jitter.value + 0.618034) % 1
      const back = renderer.getRenderTarget()
      renderer.setRenderTarget(now)
      quad.render(renderer)
      renderer.setRenderTarget(back)
    },
    dispose() {
      now.dispose()
      before.dispose()
      march.dispose()
      material.dispose()
      mesh.geometry.dispose()
    },
  }
}
