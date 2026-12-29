import { FloatType, NearestFilter, RedFormat, type Camera } from 'three'
import { Fn, If, float, perspectiveDepthToViewZ, rtt, uv, vec4 } from 'three/tsl'
import type { Node, NodeMaterial, TextureNode } from 'three/webgpu'
import GTAONode from 'three/addons/tsl/display/GTAONode.js'

/**
 * Farther than the shade's end by this much is still worked out, as a share of the distance: the
 * smoothing reads neighbours a little farther off (depthShare in src/scene/smoothOcclusion.ts).
 */
const margin = 1.05

/**
 * The scene's depth at the size the occlusion is drawn, keeping the nearest of the pixels under each texel.
 * Up close the occlusion looks far across the screen from every pixel, and in the full picture each look
 * is a new trip to memory: that was most of its cost.
 */
export function occlusionDepth(depth: TextureNode, resolutionScale: number): TextureNode {
  const nearest = Fn(() => {
    const around = (depth as unknown as Gathering).gather().sample(uv())
    return around.x.min(around.y).min(around.z.min(around.w))
  })()
  const small = rtt(nearest, null, null, { resolutionScale, format: RedFormat, type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
  // GTAONode picks the nearest of four for the point it shades. That is done here.
  ;(small as unknown as Gathering).gather = () => ({ sample: (at) => vec4(small.sample(at).r) })
  return small
}

type Gathering = { gather: () => { sample: (at: Node<'vec2'>) => Node<'vec4'> } }

/** Whether what is drawn at this texel is nearer than `end`, metres. */
export function reaches(depth: TextureNode, end: Node<'float'>, near: Node<'float'>, far: Node<'float'>): Node<'bool'> {
  return perspectiveDepthToViewZ(depth.sample(uv()).r, near, far).negate().lessThan(end.mul(margin))
}

/** What GTAONode keeps to itself. */
type Insides = { _ao: () => Node<'float'>; _material: NodeMaterial }

/** three's ambient occlusion, worked out only where `wanted`. Everywhere else is left unshaded. */
export class NearOcclusion extends GTAONode {
  private wanted: () => Node<'bool'>

  constructor(depth: TextureNode, normal: Node, camera: Camera, wanted: () => Node<'bool'>) {
    super(depth, normal, camera)
    this.wanted = wanted
  }

  setup(builder: unknown) {
    const picture = (GTAONode.prototype as unknown as { setup(builder: unknown): TextureNode }).setup.call(this, builder)
    const insides = this as unknown as Insides
    const everywhere = insides._ao
    insides._ao = Fn(() => {
      const shade = float(1).toVar()
      If(this.wanted(), () => {
        shade.assign(everywhere())
      })
      return shade
    })
    insides._material.fragmentNode = insides._ao()
    return picture
  }
}
