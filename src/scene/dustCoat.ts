import { Color, Matrix4, Mesh, type Material, type MeshStandardMaterial, type Object3D } from 'three'
import { If, Fn, materialColor, materialMetalness, materialRoughness, mix, normalWorldGeometry, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu'
import { stormLook } from '../config/storm.ts'
import { wisps } from './dustNoise.ts'
import { sharedUniform } from './sharedUniform.ts'

/**
 * The dust a storm leaves on Ginny and Percy (src/game/storm.ts stormCoat). It lies thickest on what
 * faces up, gathers there first, and wears off in patches, the sides before the top. It is part of
 * the craft's own paints, so nothing is added to draw and nothing is swapped when a storm comes.
 */
export type DustCoat = {
  /** 0 clean .. 1 covered. Written each frame. */
  amount: { value: number }
  /** Colour, and how much of the paint is hidden, at the shaded point. */
  cover: Node<'float'>
  /** Light the paint gives off by itself, if the craft can glow. */
  glow?: Node<'vec3'>
}

const look = stormLook.coat
const dust = uniform(new Color(look.color))

/** A coat for everything in `root`'s frame, metres and y up: `patch` metres to a tile of its patches, hiding `most` of what faces up. `glow`: its own light, by height on the craft. */
export function createDustCoat(root: Object3D, patch: number, most: number = look.top, glow?: (height: Node<'float'>) => Node<'vec3'>): DustCoat {
  const amount = sharedUniform(0)
  // Read as it is drawn, once everything has moved, or the patches would slide about on a moving craft.
  const inverse = new Matrix4()
  const toCraft = uniform(inverse).onRenderUpdate(() => inverse.copy(root.matrixWorld).invert())
  const cover = Fn(() => {
    const covered = amount.mul(0).toVar()
    If(amount.greaterThan(0.001), () => {
      const p = toCraft.mul(vec4(positionWorld, 1)).xyz
      const up = toCraft.mul(vec4(normalWorldGeometry, 0)).xyz.normalize().y.mul(0.5).add(0.5)
      const at = p.xz.add(vec2(p.y.mul(0.7), p.y.mul(-0.45)))
      const patches = smoothstep(0.25, 0.75, texture(wisps, at.div(patch)).r.mul(0.6).add(texture(wisps, at.div(patch * 0.28)).g.mul(0.4)))
      // 0 where it settles first and leaves last.
      const late = patches.mul(0.6).add(up.oneMinus().mul(0.4))
      const settled = smoothstep(0, 0.5, amount.mul(1.5).sub(late))
      // Never an even coat of paint: thinner in places, and thinner all over as it wears.
      const thick = patches.oneMinus().mul(look.uneven).oneMinus().mul(amount.mul(0.5).add(0.5))
      covered.assign(settled.mul(thick).mul(mix(Math.min(look.under, most), most, smoothstep(0.2, 0.9, up))))
    })
    return covered
  })() as unknown as Node<'float'>
  return { amount, cover, glow: glow?.(toCraft.mul(vec4(positionWorld, 1)).y as unknown as Node<'float'>) }
}

/** Every solid paint in `root` takes `coat`, unless it has one already or `takes` says no. Glass, overlays and glows stay clear. */
export function wearCoat(root: Object3D, coat: DustCoat, takes: (mesh: Mesh, material: Material) => boolean = () => true): void {
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    for (const material of [child.material].flat() as Material[]) {
      if (material.transparent || !isStandard(material) || coated.has(material) || !takes(child, material)) continue
      // The renderer carries these over to the node version of a plain material.
      const paint = material as unknown as MeshStandardNodeMaterial
      if (!paint.colorNode) solid.set(material, coat)
      coated.add(material)
      coatPaint(paint, coat, vec3((paint.colorNode ?? materialColor) as Node<'vec3'>), materialRoughness, materialMetalness)
    }
  })
}

/** Lays `coat` over a paint of this colour, roughness and metalness. */
export function coatPaint(paint: MeshStandardNodeMaterial, coat: DustCoat, colour: Node<'vec3'>, roughness: Node<'float'>, metalness: Node<'float'>): void {
  paint.colorNode = mix(colour, dust, coat.cover)
  paint.roughnessNode = mix(roughness, 1, coat.cover)
  paint.metalnessNode = mix(metalness, 0, coat.cover)
  if (coat.glow) paint.emissiveNode = coat.glow
}

const coated = new WeakSet<Material>()
/** Those with nothing but the coat added to them. */
const solid = new WeakMap<Material, DustCoat>()

/** The coat a paint wears, if that is all it has besides its own settings. */
export const coatOf = (material: Material): DustCoat | undefined => solid.get(material)

function isStandard(material: Material): boolean {
  return (material as MeshStandardMaterial).isMeshStandardMaterial === true || (material as MeshStandardNodeMaterial).isMeshStandardNodeMaterial === true
}
