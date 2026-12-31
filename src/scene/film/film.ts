import { BackSide, Color, CylinderGeometry, Euler, Fog, Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PointLight, Quaternion, Scene, SphereGeometry, SpotLight, TorusGeometry, Vector3 } from 'three'
import { Fn, Loop, float, floor, fract, hash, length, max, mix, pass, screenUV, sin, smoothstep, time, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { PMREMGenerator, RenderPipeline, type Node, type WebGPURenderer } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { filmJobs, filmTiming, type FilmJob as Job } from '../../config/ending.ts'
import type { FilmMoment } from '../../game/ending.ts'
import { drawWhileCompiling, shadersWaiting } from '../backgroundCompile.ts'
import { softShoulder } from '../softShoulder.ts'
import { buildCave, cave, caveGlow, caveMiddle } from './cave.ts'
import { loadGinny, partNames, type FilmGinny, type PartName } from './ginny.ts'
import { buildArm, buildProbe, type Arm, type Probe } from './probes.ts'
import { buildHallway, buildRoom, disposeAll, doorLight, hallway, room, shell, shipGlow } from './ship.ts'

/**
 * The ending's film, drawn by the game's own renderer in place of the game (PostEffects.tsx).
 * Everything is seen from Ginny's camera, never from outside: of Ginny only the two front legs show,
 * at the edges, as they would from under the belly. Whoever carries Ginny is always behind the camera.
 */
export type Film = {
  /** Everything has loaded and its shaders are built. */
  ready: () => boolean
  /** Builds shaders behind the black, one picture at a time. */
  warm: () => void
  draw: (moment: FilmMoment, dt: number) => void
  dispose: () => void
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
const span = (from: number, to: number, value: number) => smooth((value - from) / (to - from))

/** A value that eases from key to key: [seconds, value] in order. */
function keyed(at: number, keys: readonly (readonly [number, number])[]): number {
  if (at <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i += 1) {
    if (at < keys[i][0]) return MathUtils.lerp(keys[i - 1][1], keys[i][1], span(keys[i - 1][0], keys[i][0], at))
  }
  return keys[keys.length - 1][1]
}

/** Unsteady, never repeating soon: about -1..1. */
const sway = (t: number, seed: number) => 0.5 * Math.sin(t * 1.13 + seed * 5.1) + 0.32 * Math.sin(t * 2.37 + seed * 2.3) + 0.18 * Math.sin(t * 5.1 + seed * 9.7)

const { taking, giving } = filmJobs

const eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }
const euler = new Euler(0, 0, 0, 'YXZ')
const a = new Vector3(), b = new Vector3(), c = new Vector3(), aim = new Vector3(), exit = new Vector3()
const matrix = new Matrix4()
const still = new Quaternion(), size = new Vector3()
/** From Ginny's frame to the camera's: under the belly, looking ahead and a little down. */
const fromLens = new Matrix4().makeTranslation(0, 0.2, 0.05).multiply(new Matrix4().makeRotationX(-0.35)).invert()
const green = new Color(0.25, 1, 0.55), cold = new Color(0.72, 0.92, 1), ember = new Color(1, 0.74, 0.5)

/** Hot flecks that fly, fall and bounce. */
class Sparks {
  readonly mesh = new InstancedMesh(new SphereGeometry(1, 6, 4), new MeshBasicMaterial({ color: 0xffffff }), 140)
  private readonly flecks = Array.from({ length: 140 }, () => ({ at: new Vector3(0, -9, 0), by: new Vector3(), age: 1, life: 0 }))
  private next = 0
  constructor() {
    const hot = new Color()
    for (let i = 0; i < this.flecks.length; i += 1) this.mesh.setColorAt(i, i % 5 ? hot.setRGB(5, 2.6 + (i % 3), 0.9) : hot.setRGB(1.4, 5, 2.6))
    this.mesh.frustumCulled = false
  }
  burst(from: Vector3, count: number, speed = 1.6) {
    for (let i = 0; i < count; i += 1) {
      const fleck = this.flecks[this.next]
      this.next = (this.next + 1) % this.flecks.length
      fleck.at.copy(from)
      fleck.by.set(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()))
      fleck.age = 0
      fleck.life = 0.3 + Math.random() * 0.8
    }
  }
  step(dt: number, ground: number) {
    this.flecks.forEach((fleck, i) => {
      fleck.age += dt
      const left = 1 - fleck.age / Math.max(0.01, fleck.life)
      if (left > 0) {
        fleck.by.y -= 3.7 * dt
        fleck.at.addScaledVector(fleck.by, dt)
        if (fleck.at.y < ground) {
          fleck.at.y = ground
          fleck.by.y *= -0.4
        }
      }
      this.mesh.setMatrixAt(i, matrix.compose(fleck.at, still, size.setScalar(left > 0 ? 0.0045 * (0.4 + left) : 0)))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

export function createFilm(gl: WebGPURenderer, owned: readonly string[]): Film {
  const scene = new Scene()
  const camera = new PerspectiveCamera(62, 16 / 9, 0.02, 90)
  scene.background = new Color(0x000000)
  scene.fog = new Fog(0x010303, 6, 40)

  // One set of lights for every scene: a different number of them would be new shaders.
  const hemi = new HemisphereLight(0x9fd8cc, 0x0a1512, 0.2)
  const spot = new SpotLight(0xeafff6, 0, 9, 0.62, 0.55, 1.4)
  spot.castShadow = true
  spot.shadow.mapSize.set(1536, 1536)
  spot.shadow.camera.near = 0.4
  spot.shadow.camera.far = 6
  spot.shadow.bias = -0.0006
  spot.shadow.normalBias = 0.012
  const points = [new PointLight(0xffffff, 0, 14, 1.7), new PointLight(0xffffff, 0, 14, 1.7), new PointLight(0xffffff, 0, 14, 1.7)]
  scene.add(hemi, spot, spot.target, ...points)

  const caveSet = buildCave()
  // The smooth doorway the cave ends in.
  const doorway = new Mesh(new CylinderGeometry(2.6, 2.6, 0.05, 40), doorLight())
  doorway.rotation.x = Math.PI / 2
  doorway.position.copy(caveMiddle(cave.length)).setY(1.25)
  const frame = new Mesh(new TorusGeometry(1.5, 0.24, 24, 72), shell({ fine: 4, pale: 0.15 }))
  frame.position.copy(caveMiddle(cave.length - 0.6)).setY(1.25)
  caveSet.add(frame)
  caveSet.add(doorway)
  const hall = buildHallway()
  const chamber = buildRoom()
  const sparks = new Sparks()
  const petals: Object3D[] = []
  hall.traverse((child) => child.name === 'petal' && petals.push(child))
  const armsGroup = new Group()
  const arms: Arm[] = Array.from({ length: 5 }, (_, k) => {
    const angle = (k / 5) * Math.PI * 2 + 0.55
    const base = new Vector3(Math.cos(angle) * 1.75, 3.55, Math.sin(angle) * 1.75)
    const arm = buildArm(base, new Vector3(Math.cos(angle), 0.4, Math.sin(angle)))
    armsGroup.add(arm.root)
    return arm
  })
  const armBase = arms.map((_, k) => new Vector3(Math.cos((k / 5) * Math.PI * 2 + 0.55) * 1.75, 3.55, Math.sin((k / 5) * Math.PI * 2 + 0.55) * 1.75))
  const probe: Probe = buildProbe(new Vector3(0, 4.4, 0))
  // Dark plating behind the lamp, so the dome does not end in a point.
  const cap = new Mesh(new SphereGeometry(1.5, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), shell({ fine: 2 }))
  cap.scale.y = 0.35
  cap.position.y = 3.75
  chamber.add(armsGroup, probe.root, cap)
  scene.add(caveSet, hall, chamber, sparks.mesh)

  let ginny: FilmGinny | null = null
  let failed = false
  let gone = false
  loadGinny(owned).then((loaded) => {
    if (gone) return
    ginny = loaded
    // Inside the body there is nothing to see but its walls.
    loaded.parts.body.holder.visible = false
    scene.add(loaded.root)
  }, () => {
    // The film goes on without its star rather than leave the screen black for good.
    failed = true
  })

  // Dim reflections, or the wet dark shells would be plain black.
  const surroundings = new Scene()
  const glowAt = (x: number, y: number, z: number, wide: number, r: number, g: number, bl: number) => {
    const ball = new Mesh(new SphereGeometry(wide, 20, 12), new MeshBasicMaterial({ color: new Color(r, g, bl) }))
    ball.position.set(x, y, z)
    surroundings.add(ball)
  }
  surroundings.add(new Mesh(new SphereGeometry(20, 24, 12), new MeshBasicMaterial({ color: new Color(0.012, 0.022, 0.024), side: BackSide })))
  glowAt(0, 9, 0, 2.6, 1.7, 2.3, 2.1)
  glowAt(9, 1, -3, 1.4, 0.2, 1.7, 0.9)
  glowAt(-9, 0, 4, 1.6, 0.15, 1.2, 0.8)
  glowAt(2, -2, 10, 1.2, 0.5, 0.8, 0.9)
  const generator = new PMREMGenerator(gl)
  const environment = generator.fromScene(surroundings, 0.02, 0.1, 60)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.55

  // The picture: Ginny's lens, and how awake the camera is.
  const sight = uniform(0), blur = uniform(0), glitch = uniform(0), flood = uniform(0), warmth = uniform(0), grainy = uniform(0.032)
  const scenePass = pass(scene, camera, { samples: 4 })
  const picture = scenePass.getTextureNode('output')
  const halo = bloom(picture, 0.27, 0.65, 1)
  // Missing from three's types.
  const haloAt = (halo as unknown as { getTextureNode: () => typeof picture }).getTextureNode()
  const seen = Fn(() => {
    const centred = screenUV.sub(0.5)
    const out = length(centred.mul(vec2(1.25, 1)))
    // A small wide lens bends the edges in, and lines of the picture slip when the power does.
    const line = floor(screenUV.y.mul(110)).add(floor(time.mul(22)).mul(37))
    const slip = hash(line).sub(0.5).mul(hash(line.mul(1.7)).greaterThan(0.82).select(float(1), float(0.06))).mul(glitch).mul(0.16)
    const bent = centred.mul(out.mul(out).mul(0.16).add(0.93)).add(0.5).add(vec2(slip, 0))
    const total = vec3(0).toVar(), weights = vec3(0).toVar()
    const taps = 14
    // Turned differently at each pixel, or the taps would show as a pattern.
    const turned = fract(sin(screenUV.dot(vec2(91.17, 47.63)).add(time)).mul(15731.743)).mul(6.283)
    Loop({ start: 0, end: taps, type: 'int', condition: '<' }, ({ i }) => {
      const k = float(i as unknown as Node<'int'>)
      const t = k.div(taps - 1)
      const angle = k.mul(2.39996).add(turned)
      const away = vec2(sin(angle.add(Math.PI / 2)).mul(0.5625), sin(angle)).mul(k.add(0.5).div(taps).sqrt()).mul(blur)
      // Red, green and blue land a hair apart toward the corners.
      const split = centred.mul(t.sub(0.5)).mul(out.mul(0.016).add(glitch.mul(0.02)).add(0.0015))
      const share = vec3(smoothstep(0.75, 0.1, t), float(1).sub(t.sub(0.5).abs().mul(1.7)).max(0.05), smoothstep(0.25, 0.9, t))
      total.addAssign(picture.sample(bent.add(away).add(split)).rgb.min(vec3(14)).mul(share))
      weights.addAssign(share)
    })
    const colour = total.div(weights).add(haloAt.sample(bent).rgb).toVar()
    const grey = colour.dot(vec3(0.3, 0.59, 0.11))
    colour.assign(mix(colour, vec3(grey).mul(vec3(1.08, 0.98, 0.86)), warmth))
    colour.addAssign(vec3(0.28, 1.5, 0.72).mul(flood))
    colour.mulAssign(smoothstep(0.92, 0.28, out).mul(0.9).add(0.1))
    const noise = fract(sin(screenUV.dot(vec2(12.9898, 78.233)).add(time.mul(3.7))).mul(43758.5453)).sub(0.5)
    colour.addAssign(noise.mul(grainy).mul(grey.mul(0.8).add(0.35)))
    // Lids: soft, bowed, closing from above and below.
    const lid = centred.y.abs().add(centred.x.mul(centred.x).mul(0.35))
    const open = smoothstep(-0.16, 0.1, sight.mul(0.84).sub(lid.mul(1.12)).add(sight.sub(1).mul(0.05)))
    return softShoulder(max(colour, 0)).mul(open).mul(smoothstep(0, 0.3, sight))
  })
  const pipeline = new RenderPipeline(gl, vec4(seen() as unknown as Node<'vec3'>, 1))

  const light = (i: number, at: Vector3 | readonly [number, number, number], colour: Color, power: number) => {
    const point = points[i]
    if (at instanceof Vector3) point.position.copy(at)
    else point.position.set(...at)
    point.color.copy(colour)
    point.intensity = power
  }

  let clock = 0
  let shown: FilmMoment['scene'] | null = null

  function placeEye(shake: number) {
    camera.position.set(eye.x + sway(clock * 1.6, 1) * shake, eye.y + sway(clock * 1.9, 2) * shake, eye.z + sway(clock * 1.7, 3) * shake)
    euler.set(eye.pitch + sway(clock * 1.4, 4) * shake * 1.3, eye.yaw + sway(clock * 1.2, 5) * shake * 1.3, eye.roll + sway(clock, 6) * shake * 1.6)
    camera.quaternion.setFromEuler(euler)
    camera.updateMatrixWorld(true)
    if (!ginny) return
    // The rest of Ginny goes wherever the camera does.
    ginny.root.matrixAutoUpdate = false
    ginny.root.matrix.multiplyMatrices(camera.matrixWorld, fromLens)
    ginny.root.updateMatrixWorld(true)
  }

  const scenes: Record<FilmMoment['scene'], (at: number, share: number, dt: number) => void> = {
    crash() {},
    gone() {},
    ground(at) {
      const lift = filmTiming.lifted
      // Lying on one side, half buried in grit. Then gone from the floor in a moment.
      const up = at < lift ? 0 : 1 - Math.exp(-(at - lift) * 3.6) * Math.cos((at - lift) * 5.2)
      const jolt = at < lift ? 0 : Math.exp(-(at - lift) * 1.7)
      eye.x = 0.05 * up
      eye.y = 0.17 + 1.11 * up
      eye.z = 0.25 + 0.25 * up
      eye.roll = MathUtils.lerp(0.62, 0.16, up) + 0.3 * jolt * Math.sin((at - lift) * 7)
      eye.pitch = MathUtils.lerp(-0.06, -0.62, up) + span(lift + 2, lift + 4.4, at) * 0.45
      eye.yaw = 0.05 + 0.24 * jolt * Math.sin((at - lift) * 5)
      placeEye(at < lift ? 0.0015 : 0.012 + 0.05 * jolt)
      const crackle = Math.random() < 0.1 * (1 - span(5, lift, at)) + (at < 1.2 ? 0.14 : 0)
      if (crackle) sparks.burst(a.set(-0.3 + Math.random() * 0.2, 0.1, -0.5), 5 + Math.random() * 12)
      light(0, [-0.2, 0.32, -0.5], ember, crackle ? 2.6 : points[0].intensity * 0.8)
      // Something pale comes up from behind.
      const near = span(4.6, lift, at)
      light(1, [0.8 - near * 0.5, 1.9, 2.8 - near * 1.7], cold, near * 9 + (at > lift ? 3 : 0))
      light(2, [0, 2.6, -4], green, 2.6)
      hemi.intensity = 0.1
      caveGlow.value = 1.25
      warmth.value = 0.35 * (1 - near)
      glitch.value = Math.max(0, 1 - at / 2.4) + jolt * 0.5 + (Math.sin(at * 3.1) > 0.94 ? 0.4 : 0)
      sparks.step(0.0166, 0.03)
    },
    cave(at) {
      const d = 6.5 + at * 1.95
      caveMiddle(d)
      const here = caveMiddle(d), ahead = caveMiddle(d + 2.6)
      // Carried in long, even steps.
      const step = at * Math.PI * 2 * filmTiming.steps
      eye.x = here.x + 0.05 * Math.sin(step * 0.5)
      eye.y = 1.2 + 0.045 * Math.abs(Math.sin(step * 0.5))
      eye.z = here.z
      eye.yaw = -Math.atan2(ahead.x - here.x, 2.6) + 0.12 * sway(at * 0.6, 8)
      eye.pitch = 0.12 + 0.07 * Math.sin(at * 0.7)
      eye.roll = 0.17 + 0.07 * Math.sin(step * 0.5 + 0.6)
      placeEye(0.012)
      light(0, a.copy(here).add(b.set(0.15, 2.1, 1.1)), cold, 5.5)
      light(1, a.copy(caveMiddle(cave.length)).add(b.set(0, 1.3, 1)), green, 18)
      light(2, a.copy(caveMiddle(d + 4)).add(b.set(0, 0.8, 0)), green, 3.4)
      hemi.intensity = 0.12
      caveGlow.value = 1.3
      warmth.value = 0.25
      glitch.value = Math.sin(at * 2.3) > 0.97 ? 0.35 : 0.03
    },
    hallway(at) {
      const { bay, length: long } = hallway
      const z = -1 - at * 2.35
      eye.x = 0.05 * sway(at * 0.5, 9)
      eye.y = 1.08
      eye.z = z
      // On its back at first, watching the lights go over, then propped up to see the door.
      eye.pitch = keyed(at, [[0, 1.0], [4, 0.82], [7.6, 0.2], [11, 0.12]])
      eye.yaw = 0.14 * sway(at * 0.55, 10)
      eye.roll = 0.1 * sway(at * 0.5, 11) - 0.05
      placeEye(0.004)
      // The lights stay with the ribs they belong to, as they pass.
      const lit = Math.round(-z / (bay * 2)) * bay * 2 + bay * 0.68
      light(0, [0, 2.2, -lit], cold, 6)
      light(1, [0, 2.2, -lit - bay * 2], green, 7)
      light(2, [0, 1.4, -long + 1.6], green, 3 + 16 * span(7, 9, at))
      hemi.intensity = 0.3
      shipGlow.value = 1.5
      const open = span(filmTiming.doorOpens, filmTiming.doorOpens + 2.4, at)
      for (const petal of petals) {
        petal.position.x = open * 2.1
        petal.rotation.z = open * 0.5
      }
      warmth.value = 0.1
      glitch.value = Math.sin(at * 1.9) > 0.98 ? 0.3 : 0.02
    },
    bed(at) {
      // In over the bed, looking down at it; then laid on it, looking up.
      eye.x = 0.12 * (1 - span(0, 3.5, at))
      eye.y = keyed(at, [[0, 1.95], [3.4, 1.72], [5.8, room.bed + 0.24]])
      eye.z = keyed(at, [[0, 3.1], [3.6, 0.75], [5.8, 0.42]])
      eye.pitch = keyed(at, [[0, -0.42], [2.6, -0.78], [3.7, -0.7], [6.2, 1.18]])
      eye.yaw = 0.1 * sway(at * 0.5, 12)
      eye.roll = keyed(at, [[0, 0.1], [3, -0.06], [6, 0.05]])
      const thud = at > filmTiming.laid ? Math.exp(-(at - filmTiming.laid) * 6) : 0
      placeEye(0.004 + thud * 0.05)
      const on = at < filmTiming.lampsOn ? 0 : at < filmTiming.lampsOn + 0.5 ? (Math.sin(at * 70) > 0.2 ? 0.8 : 0.1) : 1
      lampsTo(0.25 + 0.75 * on)
      spot.intensity = 26 + 55 * on
      light(0, [2.6, 1.5, 2.2], green, 5)
      light(1, [-2.8, 1.2, -1.8], green, 5)
      light(2, [0, 2.4, 2.4], cold, 3)
      hemi.intensity = 0.3
      rest(at)
      probe.pose(a.set(0, 3.55, 0.1), 0, at * 0.12, 0.12)
      shipGlow.value = 0.65
      warmth.value = 0.05
      glitch.value = thud * 0.6 + (Math.sin(at * 2.7) > 0.985 ? 0.3 : 0.01)
    },
    probe(at) {
      eye.x = 0
      eye.y = room.bed + 0.24
      eye.z = 0.42
      eye.pitch = 1.28 + 0.03 * sway(at * 0.6, 13)
      eye.yaw = 0.05 * sway(at * 0.5, 14)
      eye.roll = 0.04 * sway(at * 0.4, 15)
      const close = span(6.8, 9.3, at)
      placeEye(0.002 + 0.01 * close)
      // Down to have a look, a pause while it opens, then right up to the lens.
      const y = keyed(at, [[0.2, 3.5], [3, 2.55], [4.2, 2.5], [6.2, 1.98], [6.9, 2.02], [9.2, 1.43]])
      const look = span(1, 4, at)
      a.set(0.05 * sway(at * 0.9, 16), y, MathUtils.lerp(0.1, 0.3, look) + 0.04 * sway(at * 0.8, 17))
      probe.pose(a, span(3.4, 5.6, at) - 0.35 * close, at * 0.5 + span(5.5, 9.5, at) * 5, 0.25 + 0.75 * span(2.8, 4, at) + close * 1.6)
      lampsTo(1 - 0.5 * close)
      spot.intensity = 22 * (1 - 0.6 * close)
      light(0, [1.6, 1.5, 1.6], green, 5)
      light(1, [-1.8, 1.3, -0.9], green, 5)
      light(2, [0.5, room.bed + 0.5, 0.9], cold, 2.4 * (1 - 0.7 * close))
      hemi.intensity = 0.3
      rest(at + 10)
      shipGlow.value = 0.6
      warmth.value = 0
      glitch.value = close * 0.35
      flood.value = span(8.7, 9.5, at) * 1.4
    },
    apart(at, _share, dt) {
      // Lying where the probe left Ginny, looking up, unable to do anything about it.
      const [last] = filmJobs.taking.slice(-1)
      const taken = span(last.hold, last.away, at)
      onBed(taken)
      eye.roll += 0.1 * sway(at * 0.4, 18)
      let pull = 0
      for (const job of taking) if (at > job.hold - 0.7 && at < job.hold + 0.25) pull = Math.max(pull, at < job.hold ? 0.35 : 1)
      placeEye(0.004 + 0.022 * pull + 0.03 * taken)
      roomLight(at, 1)
      // From beside the lens, so what is carried past is not only a shadow.
      light(2, a.copy(camera.position).add(b.set(-0.45, 0.12, 0.3)), cold, 6)
      work(at, dt, taking, false)
      flood.value = 0.9 * (1 - span(0, 0.9, at))
      glitch.value = 0.03 + 0.3 * pull + 0.5 * taken
      warmth.value = 0.12
    },
    together(at, _share, dt) {
      const [first] = filmJobs.giving
      onBed(1 - span(0.2, first.hold, at))
      eye.roll += 0.06 * sway(at * 0.4, 19)
      let knock = 0
      for (const job of giving) if (at > job.hold) knock = Math.max(knock, Math.exp(-(at - job.hold) * 7))
      placeEye(0.003 + 0.02 * knock)
      roomLight(at, 0.8 - 0.5 * span(8, 12, at))
      work(at, dt, giving, true)
      // What has come back glows behind the camera too, and flickers as the blades begin to turn through it.
      let back = 0
      for (const job of giving) back += span(job.hold - 0.6, job.hold + 0.6, at) / giving.length
      turned += dt * (2 + 30 * span(11.2, 15, at) ** 2)
      const blades = span(11.2, 12, at) * (0.5 + 0.5 * Math.sin(turned * 4))
      light(2, a.copy(camera.position).add(b.set(0, -0.02, 0.22)), green, 2.6 * back * (1 - 0.6 * blades) * (1 + 2 * span(11, 14, at)))
      flood.value = 0.7 * span(12, 15, at) + 0.05 * back
      glitch.value = 0.01 + 0.25 * knock + 0.2 * span(11, 14, at) * (Math.sin(at * 9) > 0.6 ? 1 : 0)
      warmth.value = 0
    },
  }

  /** On the back on the bed. `up`: how far a probe holds the camera up off it, 0..1. */
  function onBed(up: number) {
    eye.x = 0.12 * up
    eye.y = room.bed + 0.24 + 0.5 * up
    eye.z = 0.42 - 0.1 * up
    eye.pitch = 1.24 - 0.35 * up
    eye.yaw = 0.25 * up
    eye.roll = 0.04 + 0.5 * up
  }

  const ringLamp = chamber.getObjectByName('ring') as Mesh | undefined
  function lampsTo(level: number) {
    const material = ringLamp?.material as { emissiveIntensity: number } | undefined
    if (material) material.emissiveIntensity = level
  }

  function roomLight(at: number, lamps: number) {
    // Dim enough to see what is held up against it.
    lampsTo(0.5 * lamps)
    spot.intensity = 34 * lamps
    light(0, [-1.7, 1.7, -1.3], green, 3.2)
    light(1, [2.2, 1.5, 1.6], cold, 5 * lamps)
    light(2, [-0.9, 1.3, 1.7], cold, 2.6 * lamps)
    hemi.intensity = 0.3
    shipGlow.value = 0.5
    probe.pose(a.set(0, 3.3, -0.1), 0.1, at * 0.1, 0.4)
  }

  /** Arms with nothing to do hang back in the dark, never quite still. */
  function hang(k: number, at: number, tip: Vector3) {
    const base = armBase[k]
    tip.set(base.x * 0.86 + 0.09 * sway(at * 0.8, k + 20), 2.35 + 0.1 * sway(at * 0.7, k + 30), base.z * 0.86 + 0.09 * sway(at * 0.9, k + 40))
  }

  function rest(at: number) {
    arms.forEach((arm, k) => {
      hang(k, at, a)
      arm.pose(a, aim.set(-armBase[k].x * 0.25, -1, -armBase[k].z * 0.25).normalize(), 0.25 + 0.2 * sway(at, k))
    })
  }

  const tips = arms.map(() => new Vector3()), aims = arms.map(() => new Vector3()), opens = arms.map(() => 0)
  const spins = new Map<PartName, number>()

  /** The probes take the parts off one by one, or bring them back. */
  function work(at: number, dt: number, jobs: readonly Job[], back: boolean) {
    if (!ginny) return rest(at)
    ahead.set(0, 0, -1).applyQuaternion(camera.quaternion)
    arms.forEach((_, k) => {
      hang(k, at, tips[k])
      aims[k].set(-armBase[k].x * 0.25, -1, -armBase[k].z * 0.25).normalize()
      opens[k] = 0.3
    })
    const busy = new Set<number>()
    for (const job of jobs) {
      const part = ginny.parts[job.part]
      const { holder, home } = part
      const base = armBase[job.arm]
      const leg = job.part.startsWith('leg')
      // The last to go, and the first to come back, is the camera itself.
      const lens = job.part === 'body'
      const grip = lens ? a.copy(camera.position).addScaledVector(ahead, 0.085) : ginny.root.localToWorld(a.copy(home))
      exit.set(base.x * 1.05, 2.9, base.z * 1.05)
      // Legs are taken from the side, the rest from above.
      const from = b.set(base.x, 0, base.z).normalize()
      if (lens) aim.copy(ahead).negate()
      else aim.set(-from.x * (leg ? 0.7 : 0.3), -1, -from.z * (leg ? 0.7 : 0.3)).normalize()
      const start = back ? job.reach : job.hold
      const end = back ? job.hold : job.away
      // How far the part is from its place, 0 on Ginny to 1 out of sight.
      let out: number
      if (back) out = 1 - smooth((at - start) / (end - start)) ** 0.85
      else out = at < start ? 0 : smooth(((at - start) / (end - start)) ** 1.35)
      const held = back ? at < job.hold + 0.25 : at > job.hold - 0.25
      const tug = !back && at > job.hold - 0.7 && at < job.hold ? 0.012 * Math.sin(at * 46) : 0
      // Held up in front of the lens on the way, close enough to see what it is.
      const show = job.part.startsWith('rotor') ? 1.05 : leg ? 0.6 : 0.62
      way.copy(camera.position).addScaledVector(ahead, show)
      way.x += from.x * 0.12
      way.z += from.z * 0.1
      if (lens) c.copy(grip)
      else if (out < 0.5) c.lerpVectors(grip, way, smooth(out * 2))
      else c.lerpVectors(way, exit, smooth(out * 2 - 1))
      c.x += tug
      c.y += Math.abs(tug)
      if (!lens) {
        // The part follows the claw.
        holder.visible = out < 0.995
        holder.position.copy(ginny.root.worldToLocal(tip.copy(c)))
      }
      const turn = smooth((out - 0.05) / 0.6)
      if (!spins.has(job.part)) spins.set(job.part, (job.arm % 2 ? 1 : -1) * (0.5 + 0.2 * job.arm))
      // Rotors and panel turn flat side on to the lens as they pass.
      holder.rotation.set(turn * (leg ? 0.5 * Math.sign(base.z) : -1.15), turn * (spins.get(job.part) ?? 0), turn * -0.5 * Math.sign(base.x))
      part.glow.value = back ? 0.95 + 0.25 * Math.sin(clock * 2 + job.arm) + 1.5 * span(11, 14.6, at) : 0
      if (!back && at > job.hold && at - dt <= job.hold) sparks.burst(grip, 26, 2)
      if (back && at > job.hold && at - dt <= job.hold) sparks.burst(grip, 12, 1.1)
      // The arm: in from where it hangs, closed on the part, and off with it.
      const active = back ? at > job.reach - 0.6 && at < job.away : at > job.reach && at < job.away + 0.6
      if (!active || (busy.has(job.arm) && !held)) continue
      busy.add(job.arm)
      const tipNow = tips[job.arm]
      const idle = tip.copy(tipNow)
      if (back) {
        if (at <= job.hold) tipNow.lerpVectors(idle, c, smooth((at - job.reach + 0.6) / 0.6))
        else tipNow.lerpVectors(c, idle, smooth((at - job.hold - 0.25) / (job.away - job.hold - 0.25)))
        opens[job.arm] = at < job.hold ? 0.06 : 0.06 + 0.7 * smooth((at - job.hold) / 0.4)
      } else {
        if (at < job.hold) tipNow.lerpVectors(idle, c, smooth((at - job.reach) / (job.hold - 0.45 - job.reach)))
        else if (at < job.away) tipNow.copy(c)
        else tipNow.lerpVectors(c, idle, smooth((at - job.away) / 0.6))
        opens[job.arm] = at < job.hold - 0.35 ? 0.85 : 0.85 - 0.8 * smooth((at - job.hold + 0.35) / 0.3)
      }
      aims[job.arm].copy(aim)
    }
    arms.forEach((arm, k) => arm.pose(tips[k], aims[k], opens[k]))
    sparks.step(dt, room.bed + 0.06)
  }
  let turned = 0
  const tip = new Vector3(), way = new Vector3(), ahead = new Vector3()

  function set(name: FilmMoment['scene']) {
    if (shown === name) return
    shown = name
    caveSet.visible = name === 'ground' || name === 'cave'
    hall.visible = name === 'hallway'
    chamber.visible = name === 'bed' || name === 'probe' || name === 'apart' || name === 'together'
    if (ginny) {
      for (const part of partNames) {
        const { holder, home, glow } = ginny.parts[part]
        holder.position.copy(home)
        holder.rotation.set(0, 0, 0)
        holder.visible = part !== 'body' && name !== 'together'
        glow.value = 0
      }
    }
    sparks.mesh.visible = name === 'ground' || name === 'apart' || name === 'together'
    spot.position.set(name === 'probe' ? 1.5 : 0.35, 3.0, name === 'probe' ? 1.7 : 0.45)
    spot.target.position.set(0, room.bed, 0)
    spot.intensity = 0
    flood.value = 0
    turned = 0
    const fog = scene.fog as Fog
    const [near, far] = caveSet.visible ? [3, 24] : hall.visible ? [7, 40] : [7, 30]
    fog.near = near
    fog.far = far
  }

  let warmed = 0
  const fit = () => {
    const { width, height } = gl.domElement
    const aspect = width / Math.max(1, height)
    if (Math.abs(camera.aspect - aspect) > 1e-3) {
      camera.aspect = aspect
      // Tall screens still see across the bed.
      camera.fov = aspect < 1.2 ? 78 : 62
      camera.updateProjectionMatrix()
    }
  }

  return {
    ready: () => (ginny != null || failed) && warmed > 3 && shadersWaiting() === 0,
    warm() {
      if (!ginny && !failed) return
      fit()
      // Everything at once, wherever it is, so nothing is left to build in the middle of a scene.
      shown = null
      const all: Object3D[] = []
      scene.traverse((child) => {
        if (!child.visible || child.frustumCulled) all.push(child)
      })
      const before = all.map((child) => [child.visible, child.frustumCulled] as const)
      for (const child of all) {
        child.visible = child.name !== 'Cube002'
        child.frustumCulled = false
      }
      sight.value = 0
      drawWhileCompiling(() => pipeline.render(), true)
      all.forEach((child, i) => ([child.visible, child.frustumCulled] = before[i]))
      warmed += 1
    },
    draw(moment, dt) {
      clock += dt
      fit()
      set(moment.scene)
      scenes[moment.scene](moment.at, moment.share, dt)
      sight.value = moment.sight
      // Sight comes back soft before it comes back sharp.
      blur.value = (1 - smooth(moment.sight * 1.15 - 0.1)) * 0.045 + 0.0004
      pipeline.render()
    },
    dispose() {
      gone = true
      disposeAll(caveSet)
      disposeAll(hall)
      disposeAll(chamber)
      sparks.mesh.geometry.dispose()
      sparks.mesh.dispose()
      environment.dispose()
      generator.dispose()
      pipeline.dispose()
      scenePass.dispose()
      for (const name of partNames) ginny?.parts[name].holder.clear()
    },
  }
}
