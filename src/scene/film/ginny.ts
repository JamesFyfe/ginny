import { Color, Group, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { time, uniform } from 'three/tsl'
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu'
import { modelFiles, modelUrl, rotorNames } from '../../config/models.ts'
import { giftId } from '../../config/gift.ts'
import { glowing } from '../giftGlow.ts'
import { fitUpgrades } from '../upgradeParts.ts'

export const partNames = ['solar_panel', rotorNames.upper, rotorNames.lower, 'leg_01', 'leg_02', 'leg_03', 'leg_04', 'body'] as const
export type PartName = (typeof partNames)[number]

export type FilmPart = {
  /** Its pivot is where the probe takes hold, so it turns about the claw. */
  holder: Group
  /** Where the holder stands when the part is on Ginny. */
  home: Vector3
  /** 0 as it was, 1 glowing green. */
  glow: { value: number }
}

export type FilmGinny = { root: Group; parts: Record<PartName, FilmPart> }

/** A copy of Ginny for the film, with everything fitted, that comes apart. The game's own stays as it is. */
export async function loadGinny(owned: readonly string[]): Promise<FilmGinny> {
  const loader = new GLTFLoader()
  const [{ scene: model }, { scene: library }] = await Promise.all([
    loader.loadAsync(modelUrl(modelFiles.ingenuity)),
    loader.loadAsync(modelUrl(modelFiles.ginnyParts)),
  ])
  const upper = model.getObjectByName(rotorNames.upper), lower = model.getObjectByName(rotorNames.lower)
  const fitted = new Set(owned.filter((id) => id !== giftId))
  fitUpgrades(model, library, fitted, fitted, [upper, lower])
  const housing = model.getObjectByName('camera')?.getObjectByName('Cube002')
  if (housing) housing.visible = false
  const root = new Group()
  root.add(model)
  root.updateMatrixWorld(true)
  const parts = {} as Record<PartName, FilmPart>
  const middle = new Vector3()
  // The body last: the others hang on it.
  for (const name of partNames) {
    const object = model.getObjectByName(name)
    const holder = new Group()
    const glow = uniform(0)
    if (object) {
      gripOf(name, object, middle)
      holder.position.copy(middle)
      root.add(holder)
      root.updateMatrixWorld(true)
      holder.attach(object)
      wearGlow(object, glow as unknown as Node<'float'>)
    }
    parts[name] = { holder, home: holder.position.clone(), glow: glow as unknown as { value: number } }
  }
  return { root, parts }
}

/** Where a claw closes on a part. */
function gripOf(name: PartName, object: Object3D, out: Vector3) {
  object.getWorldPosition(out)
  if (name === 'body') out.set(0, 0.26, 0)
  else if (name.startsWith('leg')) {
    // Half way down the leg, not at the hip.
    const box = new Vector3()
    let count = 0
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return
      child.geometry.computeBoundingBox()
      box.add(child.localToWorld(child.geometry.boundingBox!.getCenter(new Vector3())))
      count += 1
    })
    if (count) out.copy(box.divideScalar(count))
  } else {
    out.x = 0
    out.z = 0
  }
}

/** Every paint in a part gets a copy of its own that can glow. */
function wearGlow(root: Object3D, amount: Node<'float'>) {
  const copies = new Map<Material, Material>()
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    child.castShadow = child.receiveShadow = true
    const own = (material: Material) => {
      const known = copies.get(material)
      if (known) return known
      const copy = material.clone()
      if (copy instanceof MeshStandardMaterial && !copy.transparent) {
        // Scuffed and dusty from the fall.
        copy.color.lerp(new Color('#6d4a35'), 0.18)
        ;(copy as unknown as MeshStandardNodeMaterial).emissiveNode = glowing(amount, time)
      }
      copies.set(material, copy)
      return copy
    }
    child.material = Array.isArray(child.material) ? child.material.map(own) : own(child.material)
  })
}
