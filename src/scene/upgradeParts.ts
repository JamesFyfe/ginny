import { Box3, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Object3D } from 'three'
import { particleTuning } from '../config/particles.ts'
import { installAreas, installTuning, type InstallArea } from '../config/rover.ts'
import { terrainTuning } from '../config/tuning.ts'
import { legIds } from '../game/craft.ts'
import { partPath } from '../game/installWork.ts'
import { smooth } from '../game/motion.ts'
import { terrainHeight } from '../game/terrain.ts'
import { upgradeById } from '../game/upgrades.ts'
import type { Vec3 } from '../game/vec.ts'
import { rigWhip, type Whip } from './ginnyMotion.ts'
import { materialsByName } from './materialsByName.ts'
import { emitCount, emitParticle } from './particlePool.ts'

/*
 * The hardware of Ginny's fitted upgrades. The parts come from public/models/ginny_parts.glb
 * (scripts/generate-upgrades.py), each named after its upgrade id and modelled where it sits,
 * in metres from her feet, so the script owns the layout. Panel parts hang on the solar panel
 * and leg parts on the legs, so they go with one that breaks off. Geometry is shared; only
 * the objects are per fit.
 */

export const upgradeLook = {
  /** Blade paint for the Efficient blades. */
  rotors: { color: '#e08a4c' },
  /** Stronger motors: a brighter paint and slightly longer tips. */
  rotors2: { color: '#f2c14e', tipScale: 1.05 },
  /** Composite blades: nearly black. */
  rotorsCarbon: { color: '#1d1f23' },
  /** Dust-shedding coat: a violet sheen on the cells. */
  coating: { color: '#5a4f9a', amount: 0.35 },
  /** Where each leg part's middle sits, as a share of the way from hip to foot. */
  legs: { fairing: 0.22, thick: 0.54, sturdy: 0.6, padHeight: 0.008 },
  /** Paint and blade tips change over this share of the install, and Percy's Sample rack grows in. */
  growFrom: 0.3,
  growTo: 0.85,
} as const

/**
 * The sample arm (Sample scoop): a telescoping rod that lives inside the body. Only its
 * shoulder shows, low on the body's back, when it is stowed; F aims it at the ground `out`
 * metres to the side and the nested sections slide out to it, with the tool on the tip.
 */
const sampleArmLook = {
  /** Length of a section in the model. */
  section: 0.21,
  sections: 4,
  out: 0.25,
  /** The tip stops this far above the ground. */
  toolHeight: 0.016,
  /** On the ground: how far the drill bites in, metres, and its turns; how far the scoop tips to dig and curls up after, radians. */
  work: { drillFeed: 0.016, drillTurns: 7, dig: 0.65, curl: -0.75 },
} as const

/** Upgrades whose parts sit on Ginny as modelled, and what they hang on. */
const seats = {
  attach_battery: [
    'battery-pack', 'battery-dense', 'battery-solid', 'backup-cell', 'charge-lead', 'charge-converter', 'camera-tele', 'camera-2',
    'scanner-1', 'spectrometer', 'light-1', 'winch-1', 'radar-1', 'sample-box-1', 'sample-box-2', 'fairing-1', 'rotors-motors', 'boost-1',
  ],
  panel: ['solar-wide', 'solar-tandem', 'antenna-mast', 'antenna-power', 'gyro-1'],
} as const

/** Materials of the solar cells, stock and added: they take the panel's dust and coat. */
export const cellMaterials: ReadonlySet<string> = new Set(['chopper_sp', 'part_cells_wide', 'part_cells_tandem'])

const efficientColor = new Color(upgradeLook.rotors.color)
const rotors2Color = new Color(upgradeLook.rotors2.color)
const carbonColor = new Color(upgradeLook.rotorsCarbon.color)
const coatingColor = new Color(upgradeLook.coating.color)

/** Parts keyed here never grow in: hardware already on the craft. */
export const fixedParts = 'fixed'

export type FittedUpgrades = {
  /** Hardware per upgrade id, so the one being fitted can grow in; the rest under `fixedParts`. */
  parts: Map<string, Object3D[]>
  /** Stronger motors' longer tips are on, or going on. */
  rotorTips: boolean
  /** Spinning reaction wheels. */
  spinners: Object3D[]
  /** The sample arm's joints, when the Sample scoop is on. */
  arm: SampleArmRig | null
  /** Antenna masts, which sway. */
  whips: Whip[]
  /** Colours the part being fitted changes, from and to. */
  tints: { material: MeshStandardMaterial; from: Color; to: Color }[]
  dispose: () => void
}

/** A part as the gripper brings it: the model, its middle from its own origin, how small it is carried, and its middle once on, if it has one place. `kept`: it stays in the fingers until it is on, with nothing drawn on its way. */
export type CarriedPart = { object: Object3D; middle: Vector3; size: number; seat: Vector3 | null; kept: boolean }

/** Parts whose upgrade goes by another name in the model. */
const carriedNames: Record<string, string> = { 'scoop-1': 'scoop-1_knob', 'sampler-1': 'sampler-1_head' }
const partBox = new Box3()

/** What the gripper carries for an upgrade, or null when there is nothing to bolt on. */
export function carriedPart(library: Object3D, id: string): CarriedPart | null {
  const object = library.getObjectByName(carriedNames[id] ?? id)
  if (!object) return null
  object.updateWorldMatrix(true, true)
  partBox.setFromObject(object)
  const centre = partBox.getCenter(new Vector3())
  const extent = partBox.getSize(new Vector3())
  const area = installAreas[upgradeById(id)?.part ?? 'battery']
  const placed = area === 'body' || area === 'panel'
  // The drill goes on the sample arm, which is modelled about its own end.
  const seat = id === 'sampler-1' ? library.getObjectByName('scoop-1_knob')?.position.clone() ?? null : placed ? centre.clone() : null
  return {
    object,
    middle: centre.sub(object.position),
    size: Math.min(1, installTuning.carrySize / Math.max(extent.x, extent.y, extent.z, 1e-3)),
    seat,
    kept: !placed || id === 'sampler-1',
  }
}

/** A part on its way: its own place and its anchor's in the model's frame, and the carried part it moves with. */
type Coming = { place: Vector3; at: Vector3; origin: Vector3; lead: CarriedPart; area: InstallArea }

/**
 * A new part on its way onto Ginny, `progress` through the install: it leaves the gripper's
 * fingers at `held`, goes round to its place, opening out if it was carried small, and is
 * there by the time the welder gets going. Parts with no one place grow where they go.
 */
export function bringIn(mesh: Object3D, progress: number, held: Vec3) {
  const coming = mesh.userData.coming as Coming | undefined
  const { showFrom, seated } = installTuning
  const share = smooth((progress - showFrom) / (seated - showFrom))
  mesh.visible = progress > showFrom
  if (!coming?.lead.seat) {
    mesh.scale.setScalar(Math.max(share, 0.01))
    return
  }
  // Scaled about the carried part's middle, so an upgrade made of several pieces stays together.
  const { place, at, origin, lead, area } = coming
  const size = lead.size + (1 - lead.size) * share
  const middle = partPath(area, held, coming.lead.seat, share)
  mesh.scale.setScalar(size)
  mesh.position
    .copy(place)
    .sub(origin)
    .sub(lead.middle)
    .multiplyScalar(size)
    .add(middle as Vector3)
    .sub(at)
}

export type SampleArmRig = { anchor: Object3D; pivot: Object3D; sections: Object3D[]; tip: Object3D; bit: Object3D | null; carry: { value: number } }

const boneAxis = new Vector3(0, -1, 0)
const armSide = new Vector3(0, 0, 1)
const armWorld = new Vector3()
const armOut = new Vector3()
const armTarget = new Vector3()
const armToTarget = new Vector3()

/**
 * Poses the telescoping sample arm `reach` of the way (0 stowed, 1 on the ground).
 * It aims from the knob at the ground beside and below it, and the sections slide
 * out to cover `reach` of the distance, the widest first. Stowed, only the knob shows.
 * On the ground the tool works (`work`, 0..1): the drill turns and bites in, the scoop digs
 * and curls up with its load, and a little dust comes off.
 */
export function poseSampleArm(arm: SampleArmRig, reach: number, work: number, dt: number) {
  const { anchor, pivot, sections, tip } = arm
  const out = reach > 0.001
  for (const section of sections) section.visible = out
  tip.visible = out
  if (!out) return
  anchor.updateWorldMatrix(true, false)
  // Out to the side, level, then down to the ground there.
  pivot.getWorldPosition(armWorld)
  armOut.copy(armSide).transformDirection(anchor.matrixWorld).setY(0)
  if (armOut.lengthSq() < 1e-6) armOut.set(1, 0, 0)
  armOut.normalize().multiplyScalar(sampleArmLook.out)
  armTarget.copy(armWorld).add(armOut)
  armTarget.y = terrainHeight(armTarget.x, armTarget.z, terrainTuning) + sampleArmLook.toolHeight
  anchor.worldToLocal(armTarget)
  armToTarget.subVectors(armTarget, pivot.position)
  const distance = Math.min(armToTarget.length(), sampleArmLook.section * sections.length)
  pivot.quaternion.setFromUnitVectors(boneAxis, armToTarget.normalize())
  const length = distance * reach
  // Each section slides from inside the last: section k starts where k−1 ends, overlapping a little.
  const count = sections.length
  const each = length / count
  sections.forEach((section, index) => {
    const span = Math.min(sampleArmLook.section, each * 1.15)
    section.position.set(0, -each * index, 0)
    section.scale.set(1, Math.max(0.001, span / sampleArmLook.section), 1)
  })
  tip.position.set(0, -length, 0)
  const { drillFeed, drillTurns, dig, curl } = sampleArmLook.work
  if (arm.bit) {
    tip.position.y -= Math.sin(work * Math.PI) * drillFeed
    arm.bit.rotation.y = smooth(work) * drillTurns * Math.PI * 2
  } else {
    // Mouth down into the soil, then curled up to hold what it took until it is back.
    const digging = work <= 0 ? 0 : work < 0.4 ? smooth(work / 0.4) * dig : dig + (curl - dig) * smooth((work - 0.4) / 0.6)
    tip.rotation.set(digging, 0, 0)
  }
  if (work > 0 && work < 1) sampleDust(armTarget.applyMatrix4(anchor.matrixWorld), arm.carry, dt)
}

/** A little dust where the sample tool works the ground. */
function sampleDust(at: Vector3, carry: { value: number }, dt: number) {
  const puff = particleTuning.sampleDust
  const { dust } = particleTuning
  for (let i = emitCount(puff.rate, dt, carry); i > 0; i -= 1) {
    const angle = Math.random() * Math.PI * 2
    emitParticle({
      x: at.x,
      y: at.y,
      z: at.z,
      vx: Math.cos(angle) * puff.speed,
      vy: 0.1 + Math.random() * 0.2,
      vz: Math.sin(angle) * puff.speed,
      life: puff.life * (0.6 + Math.random() * 0.8),
      size: puff.size,
      grow: puff.grow,
      r: dust.r,
      g: dust.g,
      b: dust.b,
      alpha: puff.alpha,
      drag: 1.8,
      rise: -0.08,
      dusty: true,
      flat: 0.7,
    })
  }
}

const legRelative = new Matrix4()
const legInverse = new Matrix4()
const legQuat = new Quaternion()
const legPoint = new Vector3()
const legAxis = new Vector3()
const legDirection = new Vector3()
const yAxis = new Vector3(0, 1, 0)
const unitScale = new Vector3(1, 1, 1)
const hangMatrix = new Matrix4()

/** The dark carbon tube of a leg, which its hardware clamps round. */
const legTube = 'gunmetal_dark'

/**
 * Where a leg runs, in the model frame: the top and bottom ends of its tube, the middle of
 * the foot below, and the lowest point. Null for an empty leg.
 */
function legStrut(leg: Object3D, modelInverse: Matrix4): { hip: Vector3; foot: Vector3; pad: Vector3; bottom: number } | null {
  const all: Vector3[] = []
  const tube: Vector3[] = []
  const toModel = new Matrix4()
  leg.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const position = child.geometry.getAttribute('position')
    if (!position) return
    toModel.copy(modelInverse).multiply(child.matrixWorld)
    for (let i = 0; i < position.count; i += 1) {
      const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(toModel)
      all.push(point)
      if ((child.material as Material).name === legTube) tube.push(point)
    }
  })
  if (all.length === 0) return null
  const band = 0.015
  const end = (points: Vector3[], side: 1 | -1) => {
    const edge = Math.max(...points.map((p) => p.y * side))
    const near = points.filter((p) => p.y * side > edge - band)
    return near.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(near.length)
  }
  const strut = tube.length > 0 ? tube : all
  return { hip: end(strut, 1), foot: end(strut, -1), pad: end(all, -1), bottom: Math.min(...all.map((p) => p.y)) }
}

/** Hangs `mesh` on `leg` at a model-frame position and attitude, whatever the leg's own transform. */
function hang(leg: Object3D, mesh: Object3D, position: Vector3, quaternion: Quaternion) {
  hangMatrix.compose(position, quaternion, unitScale).premultiply(legInverse)
  hangMatrix.decompose(mesh.position, mesh.quaternion, mesh.scale)
  leg.add(mesh)
}

/** Where the attach points are at rest, in the model's frame, and the panel's as the panel sees it. */
type Rest = { body: Vector3; sampler: Vector3; panel: Vector3; onPanel: Matrix4 }

/** Measured at the first fit, before anything moves: later the body may be leaning on its legs. */
function restOf(model: Object3D): Rest | null {
  const known = model.userData.upgradeRest as Rest | undefined
  if (known) return known
  const find = (name: string) => model.getObjectByName(name)
  const [body, sampler, mount, panel] = [find('attach_battery'), find('attach_sampler'), find('attach_solar'), find('solar_panel')]
  if (!body || !sampler || !mount || !panel) return null
  model.updateMatrixWorld(true)
  const at = (object: Object3D) => model.worldToLocal(object.getWorldPosition(new Vector3()))
  const onPanel = new Matrix4().copy(panel.matrixWorld).invert().multiply(mount.matrixWorld)
  const rest: Rest = { body: at(body), sampler: at(sampler), panel: at(mount), onPanel }
  model.userData.upgradeRest = rest
  return rest
}

/**
 * From the pitch links' frame (y up the mast, z along the blades) to a rotor's own, where z
 * runs along the blades too and x up the mast or down it.
 */
function rotorFrame(model: Object3D, rotor: Object3D): Matrix4 {
  rotor.updateWorldMatrix(true, false)
  const up = new Vector3(1, 0, 0).transformDirection(rotor.matrixWorld).dot(new Vector3(0, 1, 0).transformDirection(model.matrixWorld)) < 0 ? -1 : 1
  return new Matrix4().makeBasis(new Vector3(0, -up, 0), new Vector3(up, 0, 0), new Vector3(0, 0, 1))
}

/**
 * Puts on the hardware for the owned upgrade ids, and for `withFitting`, the
 * ids counting the upgrade Percy is fitting now (its new hardware grows in).
 * Tints change over as the welder works.
 */
export function fitUpgrades(
  model: Object3D,
  library: Object3D,
  owned: Set<string>,
  withFitting: Set<string>,
  rotors: (Object3D | undefined)[],
): FittedUpgrades {
  const has = (id: string) => withFitting.has(id)
  const parts = new Map<string, Object3D[]>()
  const added: Object3D[] = []
  const spinners: Object3D[] = []
  const whips: Whip[] = []
  const ownMaterials = materialsByName(model)
  const rest = restOf(model)
  /** The rotors' own meshes, which the blade paint goes on: not the parts added below. */
  const painted: Mesh[] = []
  for (const rotor of rotors) rotor?.traverse((child) => child instanceof Mesh && painted.push(child))

  /** A copy of a part, in Ginny's own metals where it uses them. */
  const copyOf = (name: string): Object3D => {
    const copy = library.getObjectByName(name)?.clone(true) ?? new Group()
    copy.traverse((child) => {
      if (child instanceof Mesh) child.material = ownMaterials.get((child.material as Material).name) ?? child.material
    })
    return copy
  }
  /** Parts of an upgrade already owned stay as they are; those of the one being fitted grow in. */
  const keep = (id: string, object: Object3D) => {
    added.push(object)
    const key = owned.has(id) ? fixedParts : id
    const list = parts.get(key) ?? []
    list.push(object)
    parts.set(key, list)
    return object
  }
  /** A level frame in metres on something that has its own. */
  const frameOn = (parent: Object3D, matrix: Matrix4) => {
    const frame = new Group()
    matrix.decompose(frame.position, frame.quaternion, frame.scale)
    parent.add(frame)
    added.push(frame)
    return frame
  }
  /** Puts a part where it was modelled. `at` is the anchor's own place in the model's frame. */
  const seat = (id: string, name: string, anchor: Object3D, at: Vector3) => {
    const object = copyOf(name)
    object.position.sub(at)
    anchor.add(object)
    const area = upgradeById(id)?.part
    if (!owned.has(id) && area && installAreas[area] !== 'rotors' && installAreas[area] !== 'legs') {
      // The anchors are level and in metres, so a place in the model's frame is a plain step away.
      const lead = carriedPart(library, id)
      if (lead) object.userData.coming = { place: object.position.clone().add(at), at, origin: lead.object.position, lead, area: installAreas[area] } satisfies Coming
    }
    return keep(id, object)
  }
  const sway = (object: Object3D) => {
    // One being fitted is still in the gripper's fingers. The mast's own origin is its foot.
    const whip = object.userData.coming ? null : rigWhip(model, object, object.position.clone())
    if (whip) whips.push(whip)
  }

  const body = model.getObjectByName('attach_battery')
  const panel = model.getObjectByName('solar_panel')
  if (rest && body && panel) {
    // The Long lens takes the Telephoto's place in the clamp.
    const replaced = (id: string) => id === 'camera-tele' && has('camera-2')
    for (const id of seats.attach_battery) if (has(id) && !replaced(id)) seat(id, id, body, rest.body)
    const onPanel = seats.panel.some(has) ? frameOn(panel, rest.onPanel) : null
    for (const id of seats.panel) {
      if (!onPanel || !has(id)) continue
      const object = seat(id, id, onPanel, rest.panel)
      if (id === 'antenna-mast') sway(object)
      if (id === 'antenna-power') sway(seat(id, 'antenna-power_whip', onPanel, rest.panel))
      if (id === 'gyro-1') spinners.push(seat(id, 'gyro-1_wheel', onPanel, rest.panel))
    }
  }
  if (has('blade-pitch')) {
    for (const rotor of rotors) {
      if (!rotor) continue
      const links = keep('blade-pitch', copyOf('blade-pitch'))
      frameOn(rotor, rotorFrame(model, rotor)).add(links)
    }
  }
  let arm: SampleArmRig | null = null
  const sampleAnchor = has('scoop-1') || has('sampler-1') ? model.getObjectByName('attach_sampler') : undefined
  if (sampleAnchor && rest) {
    // The shoulder always shows, so the scoop can be seen to be fitted; the rod hides inside until F.
    const shoulder = seat('scoop-1', 'scoop-1_knob', sampleAnchor, rest.sampler)
    const pivot = new Group()
    pivot.position.copy(shoulder.position)
    sampleAnchor.add(pivot)
    added.push(pivot)
    const sections = Array.from({ length: sampleArmLook.sections }, (_, index) => {
      const section = copyOf(`scoop-1_section${index}`)
      section.visible = false
      pivot.add(section)
      return section
    })
    const tip = new Group()
    tip.visible = false
    pivot.add(tip)
    let bit: Object3D | null = null
    if (has('sampler-1')) {
      // Drill sampler: the coring bit takes the scoop's place on the arm.
      bit = copyOf('sampler-1_bit')
      tip.add(copyOf('sampler-1_head'), bit)
    } else {
      tip.add(copyOf('scoop-1_cup'))
    }
    arm = { anchor: sampleAnchor, pivot, sections, tip, bit, carry: { value: 0 } }
  }
  if (has('legs-thick') || has('legs-1') || has('fairing-1')) {
    model.updateMatrixWorld(true)
    const modelInverse = new Matrix4().copy(model.matrixWorld).invert()
    const { legs } = upgradeLook
    for (const id of legIds) {
      const leg = model.getObjectByName(id)
      const strut = leg ? legStrut(leg, modelInverse) : null
      if (!leg || !strut) continue
      // Hardware is placed in the model frame (metres, y up) and hung on the leg, so it breaks off with it.
      legRelative.copy(modelInverse).multiply(leg.matrixWorld)
      legInverse.copy(legRelative).invert()
      legAxis.subVectors(strut.foot, strut.hip)
      const onStrut = (upgrade: string, name: string, share: number) => {
        legPoint.copy(strut.hip).addScaledVector(legAxis, share)
        legQuat.setFromUnitVectors(yAxis, legDirection.copy(legAxis).normalize())
        hang(leg, keep(upgrade, copyOf(name)), legPoint, legQuat)
      }
      if (has('fairing-1')) onStrut('fairing-1', 'fairing-1_leg', legs.fairing)
      if (has('legs-thick')) onStrut('legs-thick', 'legs-thick', legs.thick)
      if (has('legs-1')) {
        onStrut('legs-1', 'legs-1', legs.sturdy)
        // The pad lies flat under the foot.
        legPoint.set(strut.pad.x, strut.bottom + legs.padHeight / 2, strut.pad.z)
        hang(leg, keep('legs-1', copyOf('legs-1_pad')), legPoint, legQuat.identity())
      }
    }
  }

  // Tints: swap in tinted copies and put the originals back on cleanup.
  const swapped: { mesh: Mesh; original: Material | Material[] }[] = []
  const efficient = has('rotors-1')
  const motors = has('rotors-motors')
  const carbon = has('rotors-carbon')
  const tints: FittedUpgrades['tints'] = []
  /** The colour with only the parts already on, for the one being fitted to come from. */
  const paint = (color: Color, on: (id: string) => boolean) => {
    if (on('rotors-1')) color.lerp(efficientColor, 0.6)
    if (on('rotors-motors')) color.lerp(rotors2Color, 0.45)
    if (on('rotors-carbon')) color.lerp(carbonColor, 0.75)
    return color
  }
  if (efficient || motors || carbon) {
    for (const mesh of painted) {
      const original = mesh.material as Material | Material[]
      const tint = (material: Material) => {
        const copy = material.clone()
        const color = (copy as Partial<MeshStandardMaterial>).color
        if (color instanceof Color) {
          const from = paint(color.clone(), (id) => owned.has(id))
          paint(color, has)
          if (!from.equals(color)) tints.push({ material: copy as MeshStandardMaterial, from, to: color.clone() })
        }
        return copy
      }
      mesh.material = Array.isArray(original) ? original.map(tint) : tint(original)
      swapped.push({ mesh, original })
    }
  }
  if (owned.has('coating-1')) {
    model.getObjectByName('solar_panel')?.traverse((child) => {
      if (!(child instanceof Mesh) || Array.isArray(child.material)) return
      const original = child.material as Material
      if (!cellMaterials.has(original.name)) return
      const copy = original.clone() as MeshStandardMaterial
      if (copy.color instanceof Color) copy.color.lerp(coatingColor, upgradeLook.coating.amount)
      if ('roughness' in copy) copy.roughness = Math.max(0.12, copy.roughness * 0.5)
      if ('metalness' in copy) copy.metalness = Math.min(1, copy.metalness + 0.25)
      child.material = copy
      swapped.push({ mesh: child, original })
    })
  }

  return {
    parts,
    rotorTips: has('rotors-motors'),
    spinners,
    arm,
    whips,
    tints,
    dispose() {
      for (const object of added) object.removeFromParent()
      for (const { mesh, original } of swapped) {
        const copies = mesh.material as Material | Material[]
        for (const copy of Array.isArray(copies) ? copies : [copies]) copy.dispose()
        mesh.material = original
      }
    },
  }
}
