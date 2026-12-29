import { Matrix4, Object3D, Vector3, type DirectionalLight, type LightShadow, type OrthographicCamera } from 'three'
import { Fn, If, dot, min, positionWorld, shadow, vec4 } from 'three/tsl'
import { ShadowBaseNode, type Node, type NodeBuilder } from 'three/webgpu'
import { sharedUniform } from './sharedUniform.ts'

/** A stand-in light that only carries a shadow, as three's cascaded shadows use. */
class ShadowCaster extends Object3D {
  readonly target = new Object3D()
  castShadow = true
  shadow: LightShadow
  constructor(shadow: LightShadow) {
    super()
    this.shadow = shadow
  }
}

export type FarShadowOptions = {
  /** Half-width of the ground the far map covers round the camera, metres. */
  halfSize: number
  mapSize: number
  /** Metres from the map's centre to the stand-in light, along the sun. */
  lightDistance: number
  /** Ground relief the map's box must hold below and above its centre, metres. */
  below: number
  above: number
  bias: number
  normalBias: number
  radius: number
}

/** A craft's own map: Ginny's or Percy's. */
export type CraftShadowOptions = {
  mapSize: number
  lightDistance: number
  /** Metres. */
  bias: number
  normalBias: number
  radius: number
}

/** `near` is a layer nothing uses, so the near map keeps its own mask instead of copying the camera's. */
export type ShadowLayers = { terrain: number; ginny: number; percy: number; percyShadow: number; ginnyShadow: number; near: number }

/** A shadow like `shadow` with its own map, drawing only `layer`. */
function copyShadow(shadow: LightShadow, options: { mapSize: number; bias: number; normalBias: number; radius: number }, layer: number): LightShadow {
  const copy = shadow.clone()
  copy.mapSize.set(options.mapSize, options.mapSize)
  copy.bias = options.bias
  copy.normalBias = options.normalBias
  copy.radius = options.radius
  copy.camera.layers.set(layer)
  return copy
}

/** A small, fine map that follows one craft, read only inside the beam of sunlight its box covers. */
class CraftMap {
  readonly caster: ShadowCaster
  private readonly options: CraftShadowOptions
  /** The beam: a point on its middle, its direction, and its radius squared to the box's corners. 0 for no beam. */
  private readonly beamAt = sharedUniform(new Vector3())
  private readonly beamAlong = sharedUniform(new Vector3(0, 1, 0))
  private readonly beamRadiusSq = sharedUniform(0)

  constructor(light: DirectionalLight, options: CraftShadowOptions, layer: number) {
    this.options = options
    this.caster = new ShadowCaster(copyShadow(light.shadow, options, layer))
  }

  /** Keep the map round `centre` for the sun in `sunDirection`. It reaches `drop` metres past it, to the ground. */
  follow(centre: Vector3, sunDirection: Vector3, halfSize: number, drop: number) {
    const { caster, options: o } = this
    caster.shadow.autoUpdate = true
    caster.target.position.copy(centre)
    caster.position.copy(centre).addScaledVector(sunDirection, o.lightDistance)
    caster.updateMatrixWorld()
    caster.target.updateMatrixWorld()
    const camera = caster.shadow.camera as OrthographicCamera
    camera.left = camera.bottom = -halfSize
    camera.right = camera.top = halfSize
    camera.near = 1
    camera.far = o.lightDistance + halfSize + drop
    camera.updateProjectionMatrix()
    caster.shadow.bias = -o.bias / (camera.far - camera.near)
    this.beamAt.value.copy(centre)
    this.beamAlong.value.copy(sunDirection)
    this.beamRadiusSq.value = 2 * (halfSize * 1.05) ** 2
  }

  /** Neither draw nor read it until it follows again. */
  rest() {
    this.caster.shadow.autoUpdate = false
    this.beamRadiusSq.value = 0
  }

  /** Darken `darkest` by the map's `node`. Few pixels are anywhere near a craft's shadow. */
  darken(darkest: ReturnType<Node<'vec4'>['toVar']>, node: Node<'vec4'>) {
    const from = positionWorld.sub(this.beamAt)
    const along = dot(from, this.beamAlong)
    If(dot(from, from).sub(along.mul(along)).lessThan(this.beamRadiusSq), () => {
      darkest.assign(min(darkest, node))
    })
  }
}

const corner = new Vector3()
const lookAt = new Matrix4()
const toLight = new Matrix4()

/**
 * The sun's shadow from up to four maps. The near map is the light's own shadow, kept
 * round the camera every frame (MarsSky.tsx followSunShadow) for the rocks.
 * Ginny and Percy each have a small, fine map of their own, so thin legs, blades and
 * the mast draw a clear shadow. The far map (Quality) holds only the terrain over a wide square and
 * is drawn again only when the camera or the sun has moved enough, so ridges, crater rims
 * and canyon walls cast long shadows for the cost of an occasional extra pass.
 * Each point takes the darkest of them. With the sun down none is drawn or read (`shine`).
 * In Quality the ground's shader reads 15 textures, one short of the most WebGPU promises. With
 * more than 16 the ground is not drawn at all (groundTiles.ts).
 */
export class SunShadowNode extends ShadowBaseNode {
  private readonly near: ShadowCaster
  readonly ginny: CraftMap
  readonly percy: CraftMap
  private readonly far: ShadowCaster | null
  private readonly nodes: Node<'vec4'>[]
  private readonly farOptions: FarShadowOptions | null
  private readonly lastCentre = new Vector3(Number.NaN, 0, 0)
  private readonly lastSun = new Vector3()
  /** 1 while the sun gives light. A uniform: taking the shadow off the light would rebuild every material at dusk and dawn. */
  private readonly lit = sharedUniform(1)

  constructor(light: DirectionalLight, layers: ShadowLayers, ginny: CraftShadowOptions, percy: CraftShadowOptions, far: FarShadowOptions | null) {
    super(light)
    this.farOptions = far
    this.near = new ShadowCaster(light.shadow)
    // The terrain, Ginny and Percy draw only into their own maps.
    light.shadow.camera.layers.set(0)
    light.shadow.camera.layers.enable(layers.near)
    this.ginny = new CraftMap(light, ginny, layers.ginny)
    this.percy = new CraftMap(light, percy, layers.percy)
    this.ginny.caster.shadow.camera.layers.enable(layers.ginnyShadow)
    this.percy.caster.shadow.camera.layers.enable(layers.percyShadow)
    this.far = far && new ShadowCaster(copyShadow(light.shadow, far, layers.terrain))
    if (this.far) this.far.shadow.autoUpdate = false
    this.nodes = this.casters().map((caster) => shadow(caster as unknown as DirectionalLight, caster.shadow) as unknown as Node<'vec4'>)
  }

  private casters(): ShadowCaster[] {
    const casters = [this.near, this.ginny.caster, this.percy.caster]
    return this.far ? [...casters, this.far] : casters
  }

  /** Whether the sun gives any light now. The craft maps start again when they next follow, and the far map keeps to its own rules (follow). */
  shine(on: boolean) {
    this.lit.value = on ? 1 : 0
    this.near.shadow.autoUpdate = on
    if (on) return
    this.ginny.rest()
    this.percy.rest()
  }

  /**
   * Move the far map to `centre` (on the ground under the camera) for the sun in
   * `sunDirection`, and draw it again, if either has moved past the limits.
   */
  follow(centre: Vector3, sunDirection: Vector3, moveBy: number, turnBy: number, force = false) {
    const { far, farOptions: o } = this
    if (!far || !o) return
    const moved = !(this.lastCentre.distanceTo(centre) < moveBy)
    const turned = this.lastSun.dot(sunDirection) < Math.cos(turnBy)
    if (!force && !moved && !turned) return
    this.lastCentre.copy(centre)
    this.lastSun.copy(sunDirection)
    far.target.position.copy(centre)
    far.position.copy(centre).addScaledVector(sunDirection, o.lightDistance)
    far.updateMatrixWorld()
    far.target.updateMatrixWorld()
    // Fit the box to the ground square as the sun sees it: at a low sun this
    // spends the map's height on the ground, not on empty sky.
    lookAt.lookAt(far.position, far.target.position, far.up)
    lookAt.setPosition(far.position)
    toLight.copy(lookAt).invert()
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const dy of [-o.below, o.above]) {
          corner.set(centre.x + sx * o.halfSize, centre.y + dy, centre.z + sz * o.halfSize).applyMatrix4(toLight)
          minX = Math.min(minX, corner.x)
          maxX = Math.max(maxX, corner.x)
          minY = Math.min(minY, corner.y)
          maxY = Math.max(maxY, corner.y)
        }
      }
    }
    const camera = far.shadow.camera as OrthographicCamera
    camera.left = minX
    camera.right = maxX
    camera.bottom = minY
    camera.top = maxY
    camera.near = 1
    camera.far = o.lightDistance * 2
    camera.updateProjectionMatrix()
    far.shadow.needsUpdate = true
  }

  setup() {
    // With no parameters, TSL hands the function the builder.
    return Fn((inner: unknown) => {
      this.setupShadowPosition(inner as NodeBuilder)
      const darkest = vec4(1).toVar()
      If(this.lit.greaterThan(0), () => {
        const [near, ginny, percy, far] = this.nodes
        darkest.assign(far ? min(near, far) : near)
        this.ginny.darken(darkest, ginny)
        this.percy.darken(darkest, percy)
      })
      return darkest
    })()
  }

  build(builder: NodeBuilder, output?: string | null) {
    // Run updateBefore ahead of the shadow nodes.
    ;(builder as NodeBuilder & { addSequentialNode(node: object): void }).addSequentialNode(this)
    return super.build(builder, output)
  }

  updateBefore(): undefined {
    const light = this.light as DirectionalLight
    const parent = light.parent
    if (!parent) return undefined
    for (const caster of this.casters()) {
      if (caster.parent === null) {
        parent.add(caster.target)
        parent.add(caster)
      }
    }
    // The near map rides with the light, which followSunShadow moves each frame.
    this.near.position.copy(light.position)
    this.near.target.position.copy(light.target.position)
    this.near.updateMatrixWorld()
    this.near.target.updateMatrixWorld()
    return undefined
  }

  dispose() {
    for (const caster of this.casters()) {
      caster.parent?.remove(caster.target)
      caster.parent?.remove(caster)
    }
    this.ginny.caster.shadow.dispose()
    this.percy.caster.shadow.dispose()
    this.far?.shadow.dispose()
    super.dispose()
  }
}
