import { Color, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D } from 'three'
import { particleTuning } from '../config/particles.ts'
import { dustyMastTuning } from '../config/rotorWash.ts'
import type { Campaign } from '../game/campaign.ts'
import { missionById, missions } from '../game/mission.ts'
import { clearedShare } from '../game/rotorWash.ts'
import { stormCoat } from '../game/storm.ts'
import { emitCount, emitParticle } from './particlePool.ts'

/**
 * The dust a storm leaves on Percy's mast head (the Dusty cameras rescue). The head shares its
 * paints with the rest of Percy, so while it is dusty it wears copies tinted toward dust, glass
 * and all; they clear as Ginny's wash blows it clean, and then the shared paints go back on.
 */
type Coat = { mesh: Mesh; clean: Material | Material[]; paints: { from: MeshStandardMaterial; to: MeshStandardMaterial }[] }

export type DustyMast = { head: Object3D; coats: Coat[] | null; left: number; blowing: number; carry: { value: number } }

export function createDustyMast(head: Object3D): DustyMast {
  return { head, coats: null, left: 0, blowing: 0, carry: { value: 0 } }
}

const dustColor = new Color(dustyMastTuning.color)
const dustyShot = missionById(missions, dustyMastTuning.mission)?.shots[dustyMastTuning.step]
/** Seconds the puffs carry on after the dust last thinned: the rules and the scene do not step in the same order. */
const blowHold = 0.15

/** Share of the dust still on the cameras: none until the storm has put it there. */
function dustLeft(campaign: Campaign): number {
  const state = campaign.missions.find((mission) => mission.id === dustyMastTuning.mission)
  if (state?.status !== 'available' && state?.status !== 'active') return 0
  return 1 - clearedShare(campaign, dustyShot, dustyMastTuning.mission, dustyMastTuning.step)
}

/**
 * Blown clean while the storm's dust is still on the rest of Percy (dustCoat.ts): the head keeps its own
 * paints, which do not take that dust, until it has worn off. A later storm dusts the head like the rest.
 */
function cleanedFirst(campaign: Campaign): boolean {
  const status = campaign.missions.find((mission) => mission.id === dustyMastTuning.mission)?.status
  return status != null && status !== 'locked' && campaign.storms?.count === 1 && stormCoat(campaign.storms, campaign.absSeconds) > 0
}

export function animateDustyMast(mast: DustyMast, campaign: Campaign, dt: number): void {
  const left = dustLeft(campaign)
  const bare = left <= 0 && !cleanedFirst(campaign)
  if (bare && !mast.coats) return
  mast.blowing = left < mast.left ? blowHold : Math.max(0, mast.blowing - dt)
  if (bare) {
    mast.left = 0
    takeOff(mast)
    return
  }
  const fresh = mast.coats == null
  mast.coats ??= putOn(mast.head)
  if (fresh || left !== mast.left) for (const { paints } of mast.coats) for (const paint of paints) tint(paint.from, paint.to, left)
  mast.left = left
  if (mast.blowing > 0) emitOff(mast, dt)
}

function isGlass(material: Material): boolean {
  return material.transparent && !material.depthWrite
}

function putOn(head: Object3D): Coat[] {
  const coats: Coat[] = []
  // One copy of each paint, however many parts wear it.
  const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  head.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const clean = child.material as Material | Material[]
    const paints: Coat['paints'] = []
    const wear = (from: Material): Material => {
      if (!(from instanceof MeshStandardMaterial)) return from
      let to = copies.get(from)
      if (!to) {
        to = from.clone()
        // Dust on a lens hides what is printed behind it.
        if (isGlass(from)) to.map = null
        copies.set(from, to)
      }
      paints.push({ from, to })
      return to
    }
    child.material = Array.isArray(clean) ? clean.map(wear) : wear(clean)
    coats.push({ mesh: child, clean, paints })
  })
  return coats
}

function tint(from: MeshStandardMaterial, to: MeshStandardMaterial, left: number): void {
  const hidden = left * dustyMastTuning.hides
  to.color.copy(from.color).lerp(dustColor, hidden)
  to.roughness = from.roughness + (1 - from.roughness) * hidden
  to.metalness = from.metalness * (1 - hidden)
  if (isGlass(from)) to.opacity = from.opacity + (dustyMastTuning.glass - from.opacity) * left
}

function takeOff(mast: DustyMast): void {
  const copies = new Set<Material>()
  for (const { mesh, clean, paints } of mast.coats ?? []) {
    mesh.material = clean
    for (const { to } of paints) copies.add(to)
  }
  // The pictures on them are the shared paints' own, and stay.
  for (const copy of copies) copy.dispose()
  mast.coats = null
}

const headAt = new Vector3()

/** Dust streaming off the head, out and down on the wash. */
function emitOff(mast: DustyMast, dt: number): void {
  const { puffs, spread, speed } = dustyMastTuning
  const puff = particleTuning.clearing
  const { dust } = particleTuning
  mast.head.getWorldPosition(headAt)
  for (let i = emitCount(puffs, dt, mast.carry); i > 0; i -= 1) {
    const angle = Math.random() * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const pace = speed * (0.5 + Math.random() * 0.8)
    emitParticle({
      x: headAt.x + cos * spread,
      y: headAt.y + (Math.random() - 0.3) * spread,
      z: headAt.z + sin * spread,
      vx: cos * pace,
      vy: -0.2 - Math.random() * 0.6,
      vz: sin * pace,
      life: puff.life * (0.8 + Math.random() * 0.8),
      size: puff.size * 1.6,
      grow: puff.grow,
      r: dust.r,
      g: dust.g,
      b: dust.b,
      alpha: puff.alpha,
      drag: 2.2,
      rise: -0.2,
      dusty: true,
    })
  }
}
