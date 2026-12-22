import { Matrix4, Object3D, Vector3, type DirectionalLight, type LightShadow, type OrthographicCamera } from 'three'
import { Fn, min, shadow } from 'three/tsl'
import { ShadowBaseNode, type Node, type NodeBuilder } from 'three/webgpu'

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
  /** The only layer the far map draws: the terrain's. */
  layer: number
  /** A layer nothing uses, so the near map keeps its own mask instead of copying the camera's. */
  nearLayer: number
}

const corner = new Vector3()
const lookAt = new Matrix4()
const toLight = new Matrix4()

/**
 * The sun's shadow from two maps. The near map is the light's own shadow, kept
 * round Ginny every frame (MarsSky.tsx followSunShadow) for her, Percy and the
 * rocks. The far map holds only the terrain over a wide square and is drawn
 * again only when the camera or the sun has moved enough, so ridges, crater rims
 * and canyon walls cast long shadows for the cost of an occasional extra pass.
 * Each point takes the darker of the two.
 */
export class SunShadowNode extends ShadowBaseNode {
  private readonly near: ShadowCaster
  private readonly far: ShadowCaster
  private readonly nearNode: Node<'vec4'>
  private readonly farNode: Node<'vec4'>
  private readonly options: FarShadowOptions
  private readonly lastCentre = new Vector3(Number.NaN, 0, 0)
  private readonly lastSun = new Vector3()

  constructor(light: DirectionalLight, options: FarShadowOptions) {
    super(light)
    this.options = options
    this.near = new ShadowCaster(light.shadow)
    // Terrain draws only into the far map.
    light.shadow.camera.layers.set(0)
    light.shadow.camera.layers.enable(options.nearLayer)
    const farShadow = light.shadow.clone()
    farShadow.mapSize.set(options.mapSize, options.mapSize)
    farShadow.bias = options.bias
    farShadow.normalBias = options.normalBias
    farShadow.radius = options.radius
    farShadow.autoUpdate = false
    farShadow.camera.layers.set(options.layer)
    this.far = new ShadowCaster(farShadow)
    this.nearNode = shadow(this.near as unknown as DirectionalLight, light.shadow) as unknown as Node<'vec4'>
    this.farNode = shadow(this.far as unknown as DirectionalLight, farShadow) as unknown as Node<'vec4'>
  }

  /**
   * Move the far map to `centre` (on the ground under the camera) for the sun in
   * `sunDirection`, and draw it again, if either has moved past the limits.
   */
  follow(centre: Vector3, sunDirection: Vector3, moveBy: number, turnBy: number, force = false) {
    const moved = !(this.lastCentre.distanceTo(centre) < moveBy)
    const turned = this.lastSun.dot(sunDirection) < Math.cos(turnBy)
    if (!force && !moved && !turned) return
    this.lastCentre.copy(centre)
    this.lastSun.copy(sunDirection)
    const o = this.options
    const far = this.far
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
      return min(this.nearNode, this.farNode)
    })()
  }

  build(builder: NodeBuilder, output?: string | null) {
    // Run updateBefore ahead of the two shadow nodes.
    ;(builder as NodeBuilder & { addSequentialNode(node: object): void }).addSequentialNode(this)
    return super.build(builder, output)
  }

  updateBefore(): undefined {
    const light = this.light as DirectionalLight
    const parent = light.parent
    if (!parent) return undefined
    for (const caster of [this.near, this.far]) {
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
    for (const caster of [this.near, this.far]) {
      caster.parent?.remove(caster.target)
      caster.parent?.remove(caster)
    }
    this.far.shadow.dispose()
    super.dispose()
  }
}
