import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three'
import { breakPartIds, legIds, partPivotOffset, partScale, type BreakPartId } from '../game/craft.ts'
import type { FlightState } from '../game/flight.ts'
import { quatRotate } from '../game/quat.ts'
import { modelFiles, modelUrl, rotorNames } from '../config/models.ts'
import { dustTuning } from '../config/campaign.ts'
import { droneVisual } from '../config/tuning.ts'
import { ownedParts, upgradeById, type UpgradePart } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { makeDustTextures } from './dustTexture.ts'
import { useFlightHud } from './hud.ts'
import { cleaningRemoved, installing } from './roverRig.ts'

const ingenuityUrl = modelUrl(modelFiles.ingenuity)
useGLTF.preload(ingenuityUrl)

type DroneProps = {
  rotorSpeed: RefObject<number>
  flight: RefObject<FlightState>
}

type PartRest = {
  object: Object3D
  parent: Object3D
  position: Vector3
  quaternion: Quaternion
  scale: Vector3
}

const blurGeometry = new CircleGeometry(droneVisual.rotorRadius, 40)
blurGeometry.rotateY(Math.PI / 2)

const pivotOffsets = Object.fromEntries(breakPartIds.map((id) => [id, partPivotOffset(id)])) as Record<
  BreakPartId,
  ReturnType<typeof partPivotOffset>
>

export function Drone({ rotorSpeed, flight }: DroneProps) {
  const { scene: model } = useGLTF(ingenuityUrl)
  const world = useThree((state) => state.scene)
  const parts = useRef(new Map<BreakPartId, PartRest>())
  const upper = model.getObjectByName(rotorNames.upper)
  const lower = model.getObjectByName(rotorNames.lower)
  const upperBlur = useRef<MeshBasicMaterial>(null)
  const lowerBlur = useRef<MeshBasicMaterial>(null)
  const upperBlurMesh = useRef<Mesh | null>(null)
  const lowerBlurMesh = useRef<Mesh | null>(null)
  const partsKey = useCampaign((state) => [...ownedParts(state.live.owned)].sort().join(','))
  // The part Percy is fitting right now: its hardware grows in as the install runs.
  const fittingPart = useCampaign((state) =>
    state.sleep?.goal === 'install' && state.sleep.upgradeId ? (upgradeById(state.sleep.upgradeId)?.part ?? '') : '',
  )
  const fitted = useRef<FittedUpgrades | null>(null)

  useLayoutEffect(() => {
    const saved = new Map<BreakPartId, PartRest>()
    for (const id of breakPartIds) {
      const object = model.getObjectByName(id)
      if (!object?.parent) continue
      saved.set(id, {
        object,
        parent: object.parent,
        position: object.position.clone(),
        quaternion: object.quaternion.clone(),
        scale: object.scale.clone(),
      })
    }
    parts.current = saved
    const created = [upper, lower].flatMap((rotor) => (rotor ? [attachBlur(rotor)] : []))
    upperBlur.current = created[0]?.material ?? null
    lowerBlur.current = created[1]?.material ?? null
    upperBlurMesh.current = created[0] ?? null
    lowerBlurMesh.current = created[1] ?? null
    return () => {
      for (const rest of saved.values()) {
        rest.parent.add(rest.object)
        rest.object.position.copy(rest.position)
        rest.object.quaternion.copy(rest.quaternion)
        rest.object.scale.copy(rest.scale)
      }
      for (const disc of created) {
        disc.removeFromParent()
        disc.material.dispose()
      }
      upperBlur.current = null
      lowerBlur.current = null
      upperBlurMesh.current = null
      lowerBlurMesh.current = null
    }
  }, [model, upper, lower])

  useLayoutEffect(() => {
    const owned = new Set(partsKey.split(',').filter(Boolean) as UpgradePart[])
    const fit = fitUpgrades(model, owned, fittingPart ? (fittingPart as UpgradePart) : null, [upper, lower])
    fitted.current = fit
    return () => {
      fit.dispose()
      fitted.current = null
    }
  }, [model, upper, lower, partsKey, fittingPart])

  const dust = useRef<DustLook | null>(null)
  useLayoutEffect(() => {
    const look = fitDust(model, [upper, lower])
    dust.current = look
    return () => {
      look.dispose()
      dust.current = null
    }
  }, [model, upper, lower])

  useFrame((_, frameDt) => {
    // The menu freezes everything, rotors included.
    const dt = useFlightHud.getState().paused ? 0 : frameDt
    // While Percy's puff is running the panel clears gradually; the campaign value drops at its end.
    dust.current?.show(useCampaign.getState().live.panelDust * (1 - cleaningRemoved()))
    const damage = flight.current.damage
    const loose = new Set(damage.debris.map((piece) => piece.part))
    // The fuselage is the parent of the other parts. Detach those first.
    for (const id of breakPartIds) {
      if (id === 'body') continue
      placePart(parts.current.get(id), loose.has(id), damage.debris.find((piece) => piece.part === id), world)
    }
    placePart(
      parts.current.get('body'),
      loose.has('body'),
      damage.debris.find((piece) => piece.part === 'body'),
      world,
    )

    const speed = flight.current.crashed ? 0 : (rotorSpeed.current ?? 0)
    const step = speed * droneVisual.spin * dt
    if (upper && !loose.has('rotor_upper')) upper.rotateX(step)
    if (lower && !loose.has('rotor_lower')) lower.rotateX(step)

    // Upgrade hardware: grow the part being fitted, stretch long blades, spin the gyro.
    const fit = fitted.current
    if (fit) {
      const job = installing()
      const growth = (part: UpgradePart) =>
        job && job.part === part ? smooth((job.progress - upgradeLook.growFrom) / (upgradeLook.growTo - upgradeLook.growFrom)) : 1
      for (const [part, meshes] of fit.meshes) {
        const g = growth(part)
        for (const mesh of meshes) {
          mesh.visible = g > 0.01
          mesh.scale.setScalar(Math.max(g, 0.01))
        }
      }
      const blade = fit.longBlades ? 1 + (upgradeLook.longBlades.scale - 1) * growth('longBlades') : 1
      for (const [rotor, id] of [[upper, 'rotor_upper'], [lower, 'rotor_lower']] as const) {
        const rest = parts.current.get(id)
        if (!rotor || !rest || loose.has(id)) continue
        rotor.scale.set(rest.scale.x, rest.scale.y * blade, rest.scale.z * blade)
      }
      upperBlurMesh.current?.scale.set(1, blade, blade)
      lowerBlurMesh.current?.scale.set(1, blade, blade)
      // The reaction wheel idles slowly and runs up with the rotors.
      for (const wheel of fit.spinners) wheel.rotation.y += (1.5 + speed * 30) * dt
    }
    if (upperBlur.current) upperBlur.current.opacity = loose.has('rotor_upper') ? 0 : speed * 0.22
    if (lowerBlur.current) lowerBlur.current.opacity = loose.has('rotor_lower') ? 0 : speed * 0.22
  })

  return <primitive object={model} />
}

function placePart(
  rest: PartRest | undefined,
  loose: boolean,
  piece: FlightState['damage']['debris'][number] | undefined,
  world: Object3D,
) {
  if (!rest) return
  const { object } = rest
  if (loose && piece) {
    if (object.parent !== world) world.attach(object)
    const offset = quatRotate(piece.quat, pivotOffsets[piece.part])
    const scale = partScale(piece.part)
    object.quaternion.set(piece.quat.x, piece.quat.y, piece.quat.z, piece.quat.w)
    object.position.set(piece.position.x - offset.x, piece.position.y - offset.y, piece.position.z - offset.z)
    object.scale.set(scale.x, scale.y, scale.z)
    return
  }
  if (object.parent !== rest.parent) {
    rest.parent.attach(object)
    object.position.copy(rest.position)
    object.quaternion.copy(rest.quaternion)
    object.scale.copy(rest.scale)
  }
}

function attachBlur(rotor: Object3D): Mesh<CircleGeometry, MeshBasicMaterial> {
  const mesh = new Mesh(
    blurGeometry,
    new MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
    }),
  )
  mesh.position.copy(rotor.position)
  mesh.quaternion.copy(rotor.quaternion)
  mesh.renderOrder = 1
  rotor.parent?.add(mesh)
  return mesh
}

/*
 * Placeholder hardware for installed upgrades. The attach_* empties are
 * world-aligned and in metres, so offsets below are plain model metres. Leg
 * add-ons hang off the leg nodes, so they go with a leg that breaks off.
 * Geometry and materials are shared; only the meshes are per fit.
 */

const upgradeLook = {
  /** A gold-foil pack strapped to the back of the body, where the chase camera sees it. */
  battery: { size: [0.12, 0.085, 0.04], offset: [0, -0.02, 0.1], strap: '#3a3632', color: '#c9a24a' },
  /** Whip mast on the solar panel, where Ingenuity's radio antenna sits. */
  antenna: { height: 0.17, radius: 0.004, tip: 0.016, color: '#d9d4cc' },
  /** Wider cell sheet just under the stock panel, so its rim shows all round. */
  solar: { size: [0.53, 0.006, 0.23], offset: [0.025, -0.019, 0], color: '#22314f' },
  /** Blade tint for the reshaped rotors. */
  rotors: { color: '#e08a4c' },
  /** Graphite tint for the carbon leading edges. */
  bladeEdges: { color: '#2b2d31' },
  /** How much longer the long blades are. */
  longBlades: { scale: 1.15 },
  /**
   * A shock sleeve on each leg, centred between sleeveFrom and sleeveTo of the way
   * from hip to foot (measured off the leg mesh), and a flat pad under the foot. Metres.
   */
  legs: { sleeveFrom: 0.45, sleeveTo: 0.78, sleeveLength: 0.13, sleeveRadius: 0.011, pad: 0.04, padHeight: 0.008, color: '#d0643a' },
  /** A violet sheen on the cells. */
  coating: { color: '#5a4f9a', amount: 0.35 },
  /** Reaction-wheel puck on the panel, beside the mast. */
  gyro: { radius: 0.032, height: 0.024, offset: [0.085, 0.032, 0], color: '#b9bec6', hub: '#e08a4c' },
  /** The install's growth runs over this share of its progress. */
  growFrom: 0.3,
  growTo: 0.85,
} as const

const batteryGeometry = new BoxGeometry(...upgradeLook.battery.size)
const batteryMaterial = new MeshStandardMaterial({ color: upgradeLook.battery.color, metalness: 0.7, roughness: 0.35 })
const strapGeometry = new BoxGeometry(upgradeLook.battery.size[0] + 0.006, 0.012, upgradeLook.battery.size[2] + 0.006)
const strapMaterial = new MeshStandardMaterial({ color: upgradeLook.battery.strap, metalness: 0.2, roughness: 0.7 })
const mastGeometry = new CylinderGeometry(upgradeLook.antenna.radius, upgradeLook.antenna.radius, upgradeLook.antenna.height, 8)
mastGeometry.translate(0, upgradeLook.antenna.height / 2, 0)
const tipGeometry = new SphereGeometry(upgradeLook.antenna.tip, 12, 8)
const antennaMaterial = new MeshStandardMaterial({ color: upgradeLook.antenna.color, metalness: 0.5, roughness: 0.4 })
const solarGeometry = new BoxGeometry(...upgradeLook.solar.size)
const solarMaterial = new MeshStandardMaterial({ color: upgradeLook.solar.color, metalness: 0.4, roughness: 0.3 })
const legs = upgradeLook.legs
const sleeveGeometry = new CylinderGeometry(legs.sleeveRadius, legs.sleeveRadius, legs.sleeveLength, 10)
const padGeometry = new CylinderGeometry(legs.pad, legs.pad * 1.1, legs.padHeight, 16)
const legMaterial = new MeshStandardMaterial({ color: legs.color, metalness: 0.6, roughness: 0.4 })
const gyroGeometry = new CylinderGeometry(upgradeLook.gyro.radius, upgradeLook.gyro.radius, upgradeLook.gyro.height, 20)
const gyroHubGeometry = new BoxGeometry(upgradeLook.gyro.radius * 1.6, upgradeLook.gyro.height * 1.15, 0.008)
const gyroMaterial = new MeshStandardMaterial({ color: upgradeLook.gyro.color, metalness: 0.8, roughness: 0.3 })
const gyroHubMaterial = new MeshStandardMaterial({ color: upgradeLook.gyro.hub, metalness: 0.4, roughness: 0.5 })
const tintColors: Partial<Record<UpgradePart, Color>> = {
  rotors: new Color(upgradeLook.rotors.color),
  bladeEdges: new Color(upgradeLook.bladeEdges.color),
}
const coatingColor = new Color(upgradeLook.coating.color)

/** 0..1 eased in and out. */
function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

type FittedUpgrades = {
  /** Hardware meshes per part, so the one being fitted can grow in. */
  meshes: Map<UpgradePart, Mesh[]>
  /** Long blades are on, or going on. */
  longBlades: boolean
  /** Spinning reaction wheels. */
  spinners: Object3D[]
  dispose: () => void
}

const legRelative = new Matrix4()
const legInverse = new Matrix4()
const legQuat = new Quaternion()
const legPoint = new Vector3()
const legAxis = new Vector3()
const yAxis = new Vector3(0, 1, 0)
const unitScale = new Vector3(1, 1, 1)
const hangMatrix = new Matrix4()

/**
 * Where a leg runs, in the model frame: the mean of its top vertices (the hip),
 * of its bottom ones (the foot), and the lowest point. Null for an empty leg.
 */
function legStrut(leg: Object3D, modelInverse: Matrix4): { hip: Vector3; foot: Vector3; bottom: number } | null {
  const points: Vector3[] = []
  const toModel = new Matrix4()
  leg.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const position = child.geometry.getAttribute('position')
    if (!position) return
    toModel.copy(modelInverse).multiply(child.matrixWorld)
    for (let i = 0; i < position.count; i += 1) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(toModel))
  })
  if (points.length === 0) return null
  let low = Infinity
  let high = -Infinity
  for (const point of points) {
    low = Math.min(low, point.y)
    high = Math.max(high, point.y)
  }
  const mean = (keep: (point: Vector3) => boolean) => {
    const sum = new Vector3()
    let count = 0
    for (const point of points) {
      if (!keep(point)) continue
      sum.add(point)
      count += 1
    }
    return sum.divideScalar(Math.max(1, count))
  }
  const band = 0.015
  return { hip: mean((p) => p.y > high - band), foot: mean((p) => p.y < low + band), bottom: low }
}

/** Hangs `mesh` on `leg` at a model-frame position and attitude, whatever the leg's own transform. */
function hang(leg: Object3D, mesh: Mesh, position: Vector3, quaternion: Quaternion) {
  hangMatrix.compose(position, quaternion, unitScale).premultiply(legInverse)
  hangMatrix.decompose(mesh.position, mesh.quaternion, mesh.scale)
  leg.add(mesh)
}

/**
 * Puts on the hardware for `owned` parts, and for `fitting`, the one Percy is
 * fitting now. Tints only change once a part is owned.
 */
function fitUpgrades(
  model: Object3D,
  owned: Set<UpgradePart>,
  fitting: UpgradePart | null,
  rotors: (Object3D | undefined)[],
): FittedUpgrades {
  const parts = new Set(owned)
  if (fitting) parts.add(fitting)
  const meshes = new Map<UpgradePart, Mesh[]>()
  const added: Mesh[] = []
  const spinners: Object3D[] = []
  const keep = (part: UpgradePart, mesh: Mesh) => {
    mesh.castShadow = true
    added.push(mesh)
    const list = meshes.get(part) ?? []
    list.push(mesh)
    meshes.set(part, list)
    return mesh
  }
  const fit = (part: UpgradePart, point: string, mesh: Mesh, offset: readonly number[]) => {
    const anchor = model.getObjectByName(point)
    if (!anchor) return null
    mesh.position.set(offset[0] ?? 0, offset[1] ?? 0, offset[2] ?? 0)
    anchor.add(mesh)
    return keep(part, mesh)
  }
  if (parts.has('battery')) {
    fit('battery', 'attach_battery', new Mesh(batteryGeometry, batteryMaterial), upgradeLook.battery.offset)
    fit('battery', 'attach_battery', new Mesh(strapGeometry, strapMaterial), upgradeLook.battery.offset)
  }
  if (parts.has('antenna')) {
    fit('antenna', 'attach_solar', new Mesh(mastGeometry, antennaMaterial), [0, 0, 0])
    fit('antenna', 'attach_solar', new Mesh(tipGeometry, antennaMaterial), [0, upgradeLook.antenna.height, 0])
  }
  if (parts.has('solar')) {
    fit('solar', 'attach_solar', new Mesh(solarGeometry, solarMaterial), upgradeLook.solar.offset)
  }
  if (parts.has('gyro')) {
    const wheel = fit('gyro', 'attach_solar', new Mesh(gyroGeometry, gyroMaterial), upgradeLook.gyro.offset)
    if (wheel) {
      const hub = new Mesh(gyroHubGeometry, gyroHubMaterial)
      wheel.add(hub)
      spinners.push(wheel)
    }
  }
  if (parts.has('legs')) {
    model.updateMatrixWorld(true)
    const modelInverse = new Matrix4().copy(model.matrixWorld).invert()
    for (const id of legIds) {
      const leg = model.getObjectByName(id)
      const strut = leg ? legStrut(leg, modelInverse) : null
      if (!leg || !strut) continue
      // Hardware is placed in the model frame (metres, y up) and hung on the leg, so it breaks off with it.
      legRelative.copy(modelInverse).multiply(leg.matrixWorld)
      legInverse.copy(legRelative).invert()
      const along = legAxis.subVectors(strut.foot, strut.hip)
      const length = along.length()
      along.divideScalar(length)
      const middle = (legs.sleeveFrom + legs.sleeveTo) / 2
      legPoint.copy(strut.hip).addScaledVector(along, length * middle)
      legQuat.setFromUnitVectors(yAxis, along)
      hang(leg, keep('legs', new Mesh(sleeveGeometry, legMaterial)), legPoint, legQuat)
      // The pad lies flat under the foot.
      legPoint.set(strut.foot.x, strut.bottom + legs.padHeight / 2, strut.foot.z)
      legQuat.identity()
      hang(leg, keep('legs', new Mesh(padGeometry, legMaterial)), legPoint, legQuat)
    }
  }

  // Tints: swap in tinted copies and put the originals back on cleanup.
  const swapped: { mesh: Mesh; original: Material | Material[] }[] = []
  const tints = (['rotors', 'bladeEdges'] as const).filter((part) => owned.has(part))
  if (tints.length > 0) {
    for (const rotor of rotors) {
      rotor?.traverse((child) => {
        if (!(child instanceof Mesh)) return
        const original = child.material as Material | Material[]
        const tint = (material: Material) => {
          const copy = material.clone()
          const color = (copy as Partial<MeshStandardMaterial>).color
          if (color instanceof Color) for (const part of tints) color.lerp(tintColors[part]!, 0.6)
          return copy
        }
        child.material = Array.isArray(original) ? original.map(tint) : tint(original)
        swapped.push({ mesh: child, original })
      })
    }
  }
  if (owned.has('coating')) {
    model.getObjectByName('solar_panel')?.traverse((child) => {
      if (!(child instanceof Mesh) || Array.isArray(child.material)) return
      const original = child.material as Material
      if (original.name !== 'chopper_sp') return
      const copy = original.clone() as MeshStandardMaterial
      if (copy.color instanceof Color) copy.color.lerp(coatingColor, upgradeLook.coating.amount)
      if ('roughness' in copy) copy.roughness = Math.max(0.12, copy.roughness * 0.5)
      if ('metalness' in copy) copy.metalness = Math.min(1, copy.metalness + 0.25)
      child.material = copy
      swapped.push({ mesh: child, original })
    })
  }

  return {
    meshes,
    longBlades: parts.has('longBlades'),
    spinners,
    dispose() {
      for (const mesh of added) mesh.removeFromParent()
      for (const spinner of spinners) spinner.clear()
      for (const { mesh, original } of swapped) {
        const copies = mesh.material as Material | Material[]
        for (const copy of Array.isArray(copies) ? copies : [copies]) copy.dispose()
        mesh.material = original
      }
    },
  }
}

/*
 * Dust. The panel gets an overlay of the cell sheet, masked by one of four dust
 * textures that step up with the campaign's panel dust. The rest of the craft
 * takes a faint dusty tint. Rotors shed their dust as they spin, so they stay clean.
 */

type DustLook = { show: (amount: number) => void; dispose: () => void }

const dustColor = new Color('#b88a62')
const dustBodyTint = 0.32
const panelLift = 0.0015
const toRoot = new Matrix4()
const normalToRoot = new Matrix3()

function fitDust(model: Object3D, rotors: (Object3D | undefined)[]): DustLook {
  const textures = makeDustTextures()
  const overlays: Mesh[] = []
  const panel = model.getObjectByName('solar_panel')
  model.updateMatrixWorld(true)
  const cells: Mesh[] = []
  panel?.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const material = child.material as Material
    if (material.name === 'chopper_sp') cells.push(child)
  })
  for (const cell of cells) {
    const geometry = panelOverlay(cell, model)
    if (!geometry) continue
    textures.forEach((texture, index) => {
      const material = new MeshStandardMaterial({
        color: dustColor,
        roughness: 1,
        metalness: 0,
        transparent: true,
        opacity: 0.9,
        alphaMap: texture,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      const overlay = new Mesh(geometry, material)
      overlay.name = `panel_dust_${index + 1}`
      overlay.visible = false
      overlay.renderOrder = 1
      cell.add(overlay)
      overlays.push(overlay)
    })
  }

  // Body tint: every material outside the rotors, the panel cells and the blur discs.
  const skip = new Set<Object3D>()
  for (const rotor of rotors) rotor?.traverse((child) => skip.add(child))
  for (const overlay of overlays) skip.add(overlay)
  const tinted = new Map<MeshStandardMaterial, Color>()
  model.traverse((child) => {
    if (!(child instanceof Mesh) || skip.has(child) || cells.includes(child)) return
    const list = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of list) {
      if (material instanceof MeshStandardMaterial && !material.transparent && !tinted.has(material)) {
        tinted.set(material, material.color.clone())
      }
    }
  })

  let shownLevel = -1
  let shownTint = -1
  return {
    show(amount) {
      const dust = Math.min(1, Math.max(0, amount))
      let level = 0
      for (const threshold of dustTuning.levels) if (dust >= threshold) level += 1
      if (level !== shownLevel) {
        shownLevel = level
        overlays.forEach((overlay, index) => {
          overlay.visible = index % textures.length === level - 1
        })
      }
      const tint = Math.round(dust * 50) / 50
      if (tint !== shownTint) {
        shownTint = tint
        for (const [material, original] of tinted) material.color.copy(original).lerp(dustColor, tint * dustBodyTint)
      }
    },
    dispose() {
      for (const overlay of overlays) {
        overlay.removeFromParent()
        ;(overlay.material as Material).dispose()
      }
      new Set(overlays.map((overlay) => overlay.geometry)).forEach((geometry) => geometry.dispose())
      for (const texture of textures) texture.dispose()
      for (const [material, original] of tinted) material.color.copy(original)
    },
  }
}

/**
 * The upward-facing triangles of the cell sheet, lifted a hair off it, with UVs
 * laid flat across the panel so the dust mask covers it once.
 */
function panelOverlay(cell: Mesh, model: Object3D): BufferGeometry | null {
  const source = cell.geometry as BufferGeometry
  const position = source.getAttribute('position')
  const normals = source.getAttribute('normal')
  if (!position || !normals) return null
  toRoot.copy(model.matrixWorld).invert().multiply(cell.matrixWorld)
  normalToRoot.getNormalMatrix(toRoot)
  const index = source.index ? Array.from(source.index.array) : Array.from({ length: position.count }, (_, i) => i)
  source.computeBoundingBox()
  const box = source.boundingBox!
  const size = new Vector3()
  box.getSize(size)
  // The two largest extents span the panel face.
  const axes = (['x', 'y', 'z'] as const).slice().sort((a, b) => size[b] - size[a])
  const [uAxis, vAxis] = axes
  const out: number[] = []
  const uvs: number[] = []
  const outNormals: number[] = []
  const p = new Vector3()
  const n = new Vector3()
  for (let t = 0; t + 2 < index.length; t += 3) {
    n.set(0, 0, 0)
    for (let k = 0; k < 3; k += 1) n.add(new Vector3().fromBufferAttribute(normals, index[t + k]))
    const up = n.clone().applyMatrix3(normalToRoot).normalize()
    if (up.y < 0.3) continue
    for (let k = 0; k < 3; k += 1) {
      const i = index[t + k]
      p.fromBufferAttribute(position, i)
      n.fromBufferAttribute(normals, i)
      out.push(p.x + n.x * panelLift, p.y + n.y * panelLift, p.z + n.z * panelLift)
      outNormals.push(n.x, n.y, n.z)
      uvs.push((p[uAxis] - box.min[uAxis]) / Math.max(size[uAxis], 1e-6), (p[vAxis] - box.min[vAxis]) / Math.max(size[vAxis], 1e-6))
    }
  }
  if (out.length === 0) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(out), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(outNormals), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  return geometry
}
