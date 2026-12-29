import { RedFormat, UnsignedByteType } from 'three'
import { Fn, If, abs, float, int, perspectiveDepthToViewZ, rtt, textureSize, uv, vec2 } from 'three/tsl'
import type { Node, TextureNode } from 'three/webgpu'

/** Texels to each side: a square of five, the size of the pattern the occlusion pass turns its samples by. */
const reach = 2
/** How much nearer or farther a neighbour may be, as a share of the distance, and still count. */
const depthShare = 0.03

/**
 * The ambient occlusion with its grain averaged out. The pass looks a different way from each pixel,
 * which on pale, even things such as Percy's landing pad shows as dark specks. Each texel takes the
 * mean of those round it at about its own distance, so the shade under one thing does not leak onto another.
 * Where it is not `wanted`, there is none (src/scene/nearOcclusion.ts).
 */
export function smoothOcclusion(occlusion: TextureNode, depth: TextureNode, near: Node<'float'>, far: Node<'float'>, wanted: () => Node<'bool'>, resolutionScale: number) {
  const distanceAt = (at: Node<'vec2'>) => perspectiveDepthToViewZ(depth.sample(at).r, near, far).negate()
  const smooth = Fn(() => {
    const shade = float(1).toVar()
    If(wanted(), () => {
      const here = uv()
      const texel = vec2(1).div(vec2(textureSize(occlusion, int(0)) as unknown as Node<'ivec2'>))
      const distance = distanceAt(here).toVar()
      const slack = distance.mul(depthShare)
      const sum = occlusion.sample(here).r.toVar()
      const weight = float(1).toVar()
      for (let x = -reach; x <= reach; x += 1) {
        for (let y = -reach; y <= reach; y += 1) {
          if (x === 0 && y === 0) continue
          const at = here.add(texel.mul(vec2(x, y))).toVar()
          const share = float(1).sub(abs(distanceAt(at).sub(distance)).div(slack)).max(0).toVar()
          sum.addAssign(occlusion.sample(at).r.mul(share))
          weight.addAssign(share)
        }
      }
      shade.assign(sum.div(weight))
    })
    return shade
  })()
  return rtt(smooth, null, null, { resolutionScale, format: RedFormat, type: UnsignedByteType, depthBuffer: false })
}
