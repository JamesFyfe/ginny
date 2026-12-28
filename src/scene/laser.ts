import { AdditiveBlending, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, SpotLight, Vector2, Vector3, Vector4, type Material, type Object3D } from 'three'
import { Fn, diffuseColor, exp, mix, positionWorld, smoothstep, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { laserTuning as tuning } from '../config/laser.ts'
import { laserShine } from '../game/laser.ts'
import { approach } from '../game/motion.ts'
import { airLight } from './airLight.ts'
import { sharedUniform } from './sharedUniform.ts'

/** How brightly the laser is lit now, 0..1: the part on her belly glows by it. */
export const laserLive = { shine: 0 }

/** The spot where it lands, and in w how brightly it is lit, 0..1. */
const lands = sharedUniform(new Vector4())

const glow = (out: Node<'float'>, radius: number) => exp(out.div(radius).pow(2).negate())
/** The spot itself is even to near its edge, as a laser's is. */
const spot = (out: Node<'float'>) => exp(out.div(tuning.spot).pow(4).negate())
const near = (above: Node<'float'>) => smoothstep(tuning.depth, tuning.depth * 0.8, above.abs())

/**
 * What the dot does to the colour of a white surface in full sun, for its material to multiply by. Such a surface is
 * already as bright as the picture goes, so red light alone would only turn it pink; a camera shows the dot as red.
 */
export const laserStain = Fn((): Node<'vec3'> => {
  const from = positionWorld.sub(lands.xyz)
  const out = from.xz.length()
  const share = spot(out).max(glow(out, tuning.halo.radius).mul(tuning.halo.stain))
  return mix(vec3(1), vec3(1, tuning.stain, tuning.stain), share.mul(near(from.y)).mul(lands.w))
})

/** A dot round the beam, only on the first surface it meets: the light casts no shadow map. */
const dot = Fn((): Node<'vec3'> => {
  const from = positionWorld.sub(lands.xyz)
  const out = from.xz.length()
  // As a camera shows it: as red on dark ground as on the white pad, where more light would only turn it pale.
  const evened = diffuseColor.r.max(tuning.darkest).reciprocal()
  return vec3(spot(out).add(glow(out, tuning.hot.radius).mul(tuning.hot.strength)).add(glow(out, tuning.halo.radius).mul(tuning.halo.strength)).mul(near(from.y)).mul(evened))
})

export type LaserCraft = {
  position: { x: number; y: number; z: number }
  orientation: Quaternion
  airborne: boolean
  crashed: boolean
  speed: number
}

/** The laser's light: the dot (a real light, so it lies on the pad, Percy, rocks and slopes as they are) and the faint beam to it. */
export function createLaser() {
  // Wide enough for the dot's glow at touchdown. The pattern does the rest.
  const light = new SpotLight(tuning.color, 0, 2 * tuning.height.none, 0.7, 0.1, 0)
  // Nearer than this the renderer leaves the pattern out and lights the whole cone: a big red circle under her as she
  // lands (0.5 m by default). So nearer than anything ever is.
  light.shadow.camera.near = 0.01
  // The renderer reads this on spot lights; the types do not list it.
  ;(light as SpotLight & { colorNode: typeof dot }).colorNode = dot
  const material = new MeshBasicMaterial({ color: tuning.color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false })
  const beam = new Mesh(new CylinderGeometry(tuning.beam.radius, tuning.beam.radius, 1, 6, 1, true).translate(0, -0.5, 0), material)
  beam.name = 'laser_beam'
  beam.visible = false
  beam.renderOrder = 3
  // It stays in the scene at zero when off: adding and removing a light recompiles every material.
  const group = new Group()
  group.add(light, light.target, beam)
  const lens = new Vector3()

  return {
    group,
    /**
     * Each frame, after Ginny and Percy are placed. `shown` is false while her own camera has the view: it would be
     * in the pictures. `surfaceUnder` finds the height of the first surface straight down from a point, or null.
     */
    update(craft: LaserCraft, shown: boolean, dt: number, surfaceUnder: (from: Vector3, depth: number) => number | null) {
      // Only the first surface in range counts: a pad or a rock hides what is under it.
      lens.set(tuning.at.x, tuning.at.y, tuning.at.z).applyQuaternion(craft.orientation).add(craft.position)
      const looking = shown && craft.airborne && !craft.crashed && craft.speed < tuning.speed.none
      const y = looking ? surfaceUnder(lens, tuning.height.none + tuning.at.y) : null
      const goal = y == null ? 0 : laserShine({ ...craft, below: craft.position.y - y })
      let shine = shown ? laserLive.shine + (goal - laserLive.shine) * approach(tuning.ease, dt) : 0
      if (goal === 0 && shine < 0.004) shine = 0
      laserLive.shine = shine
      light.intensity = 0
      lands.value.w = 0
      beam.visible = false
      if (shine === 0 || y == null) return
      const daylight = Math.min(1, airLight.sky.value.g)
      const between = (night: number, day: number) => shine * (night + (day - night) * daylight)
      light.intensity = between(tuning.night, tuning.day)
      light.position.copy(lens)
      light.target.position.set(lens.x, lens.y - 1, lens.z)
      lands.value.set(lens.x, y, lens.z, shine)
      beam.visible = true
      beam.position.copy(lens)
      beam.position.y -= tuning.ball
      beam.scale.y = Math.max(1e-3, beam.position.y - y)
      material.opacity = between(tuning.beam.night, tuning.beam.day)
    },
    dispose() {
      light.dispose()
      beam.geometry.dispose()
      material.dispose()
    },
  }
}

/**
 * The laser itself: a metal collar on her belly, and in it a ball with the lens that keeps itself level.
 * On the body, so it stays with it in a wreck. In her own metals, so it takes the dust as they do.
 */
export function fitLaser(model: Object3D) {
  const own = new Map<string, Material>()
  model.traverse((child) => {
    if (!(child instanceof Mesh)) return
    for (const material of [child.material].flat() as Material[]) own.set(material.name, material)
  })
  const spare = new MeshStandardMaterial({ color: '#2a2726', metalness: 1, roughness: 0.5 })
  const metal = own.get('gunmetal_dark') ?? own.get('gunmetal') ?? spare
  const glass = new MeshStandardMaterial({ color: tuning.glass, roughness: 0.12, metalness: 0, emissive: new Color(tuning.color), emissiveIntensity: 0 })
  const { collar, ball: radius } = tuning
  const belly = 0.1315 - tuning.at.y
  const turned = (points: [number, number][], segments = 32) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), segments)
  // A flange on the belly, the tube, and a rolled lip that holds the ball.
  const housing = new Mesh(turned([
    [radius * 0.98, belly], [radius * 0.98, -0.0012], [collar - 0.0014, -0.0022], [collar - 0.0004, -0.0016], [collar - 0.0004, belly - 0.0024], [collar + 0.0008, belly - 0.0018], [collar + 0.0008, belly],
  ].reverse() as [number, number][]), metal)
  const ball = new Group()
  // The ball, cut flat at the bottom for a sunk lens.
  const cut = 0.62
  const bare = new Mesh(new SphereGeometry(radius, 28, 18, 0, Math.PI * 2, 0, Math.PI - cut), metal)
  const lens = new Mesh(new SphereGeometry(radius * 0.93, 24, 8, 0, Math.PI * 2, Math.PI - cut, cut), glass)
  ball.add(bare, lens)
  const part = new Group()
  part.name = 'landing_laser'
  part.add(housing, ball)
  const body = model.getObjectByName('attach_battery') ?? model
  model.updateWorldMatrix(true, true)
  part.position.copy(body.worldToLocal(model.localToWorld(new Vector3(tuning.at.x, tuning.at.y, tuning.at.z))))
  body.add(part)
  const turn = new Quaternion()
  const up = new Vector3()
  const level = new Vector3(0, 1, 0)

  return {
    update() {
      glass.emissiveIntensity = laserLive.shine * tuning.lens
      // Straight down in the world, as the ball sees it.
      part.getWorldQuaternion(turn).invert()
      ball.quaternion.setFromUnitVectors(level, up.copy(level).applyQuaternion(turn))
    },
    dispose() {
      part.removeFromParent()
      for (const mesh of [housing, bare, lens]) mesh.geometry.dispose()
      glass.dispose()
      spare.dispose()
    },
  }
}
