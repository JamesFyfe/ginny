import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
  type Object3D,
} from 'three'
import { time } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { breakPartIds, partPivotOffset, partScale, type BreakPartId } from '../game/craft.ts'
import type { FlightState } from '../game/flight.ts'
import { quatRotate } from '../game/quat.ts'
import { shadowLayers } from '../config/graphics.ts'
import { modelFiles, modelUrl, rotorNames } from '../config/models.ts'
import { roverChargeArmTuning } from '../config/rover.ts'
import { dustTuning } from '../config/campaign.ts'
import { stormLook } from '../config/storm.ts'
import { giftGlowTuning, giftId } from '../config/gift.ts'
import { droneVisual } from '../config/tuning.ts'
import { smooth } from '../game/motion.ts'
import { stormCoat } from '../game/storm.ts'
import { batteryFraction } from '../game/power.ts'
import { powerFor } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { reportLoading } from '../state/loading.ts'
import { createDustCoat, wearCoat, type DustCoat } from './dustCoat.ts'
import { makeDustTextures } from './dustTexture.ts'
import { useFlightHud } from './hud.ts'
import { landingLive } from './landing.ts'
import { softGlow } from './glow.ts'
import { giftGlow, glowing } from './giftGlow.ts'
import { fitLaser } from './laser.ts'
import { createGinnyMotion, type GinnyMotion, type StatusLight, type Whip } from './ginnyMotion.ts'
import { cleaningRemoved, installing, roverLive } from './roverRig.ts'
import { sampleArmReach, sampleArmWork } from './sampleArm.ts'
import { markCraftShadows } from './craftShadows.ts'
import { drawTogether, type DrawnTogether } from './drawTogether.ts'
import { bringIn, cellMaterials, fitUpgrades, fixedParts, poseSampleArm, upgradeLook, type FittedUpgrades } from './upgradeParts.ts'

const ingenuityUrl = modelUrl(modelFiles.ingenuity)
const chargePortUrl = modelUrl(modelFiles.chargePort)
const partsUrl = modelUrl(modelFiles.ginnyParts)
useGLTF.preload(ingenuityUrl)
useGLTF.preload(chargePortUrl)
useGLTF.preload(partsUrl)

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

const pivotOffsets = Object.fromEntries(breakPartIds.map((id) => [id, partPivotOffset(id)])) as Record<
  BreakPartId,
  ReturnType<typeof partPivotOffset>
>

export function Drone({ rotorSpeed, flight }: DroneProps) {
  const { scene: model } = useGLTF(ingenuityUrl)
  const { scene: chargePort } = useGLTF(chargePortUrl)
  const { scene: library } = useGLTF(partsUrl)
  useEffect(() => reportLoading('ginny'), [])
  const world = useThree((state) => state.scene)
  const parts = useRef(new Map<BreakPartId, PartRest>())
  const upper = model.getObjectByName(rotorNames.upper)
  const lower = model.getObjectByName(rotorNames.lower)
  const motion = useRef<GinnyMotion | null>(null)
  const ownedKey = useCampaign((state) => idsKey(state.live.owned))
  // With the upgrade Percy is fitting right now: its hardware grows in as the install runs.
  const fittingKey = useCampaign((state) =>
    state.sleep?.goal === 'install' && state.sleep.upgradeId
      ? idsKey([...state.live.owned, state.sleep.upgradeId])
      : '',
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
    const moving = createGinnyMotion(model, upper, lower)
    motion.current = moving
    return () => {
      motion.current = null
      moving.dispose()
      for (const rest of saved.values()) {
        rest.parent.add(rest.object)
        rest.object.position.copy(rest.position)
        rest.object.quaternion.copy(rest.quaternion)
        rest.object.scale.copy(rest.scale)
      }
    }
  }, [model, upper, lower])

  useLayoutEffect(() => {
    const owned = parseIds(ownedKey)
    const withFitting = fittingKey ? parseIds(fittingKey) : owned
    const fit = fitUpgrades(model, library, owned, withFitting, [upper, lower])
    fitted.current = fit
    return () => {
      fit.dispose()
      fitted.current = null
    }
  }, [model, library, upper, lower, ownedKey, fittingKey])

  const laser = useRef<ReturnType<typeof fitLaser> | null>(null)
  useLayoutEffect(() => {
    const fit = fitLaser(model)
    laser.current = fit
    return () => {
      fit.dispose()
      laser.current = null
    }
  }, [model])

  // After the parts, so new cells and hardware take the dust too.
  const dust = useRef<DustLook | null>(null)
  useLayoutEffect(() => {
    const look = fitDust(model, [upper, lower])
    dust.current = look
    return () => {
      look.dispose()
      dust.current = null
    }
  }, [model, library, upper, lower, ownedKey, fittingKey])

  useLayoutEffect(() => {
    const port = chargePort.clone(true)
    port.name = 'charge_port'
    // Mating face on the belly; the GLB origin is that face, +Y into the body.
    port.position.set(0, roverChargeArmTuning.portHeight, 0)
    model.add(port)
    return () => {
      model.remove(port)
    }
  }, [model, chargePort])

  useLayoutEffect(() => {
    const camera = model.getObjectByName('camera')
    if (!camera?.parent) return
    // The GLTF scene is cached, so remember the rest pose instead of reading a pose we already seated.
    const stored = camera.userData.restPosition as [number, number, number] | undefined
    const rest = stored ? new Vector3().fromArray(stored) : camera.position.clone()
    camera.userData.restPosition = rest.toArray() as [number, number, number]
    camera.position.copy(rest)
    camera.updateWorldMatrix(true, true)
    const up = new Vector3(0, 1, 0).transformDirection(model.matrixWorld).normalize()
    const local = camera.parent.worldToLocal(camera.getWorldPosition(new Vector3()).addScaledVector(up, droneVisual.cameraSeat))
    camera.position.copy(local)
    // The carbon-fiber housing reads as a pale ring under the belly. Keep the lenses.
    const housing = camera.getObjectByName('Cube002')
    const housingVisible = housing?.visible
    if (housing) housing.visible = false
    return () => {
      camera.position.copy(rest)
      if (housing && housingVisible != null) housing.visible = housingVisible
    }
  }, [model])

  useLayoutEffect(() => {
    markCraftShadows(model, shadowLayers.ginny)
  }, [model, ownedKey, fittingKey, chargePort])

  // A storm's dust. Last, so it goes on everything she has fitted, new paint included.
  const coat = useRef<GinnyCoat | null>(null)
  const halo = useRef<Mesh>(null)
  useLayoutEffect(() => {
    coat.current ??= createGinnyCoat(model)
    coat.current.wear([upper, lower])
  }, [model, library, upper, lower, ownedKey, fittingKey, chargePort])

  // After all of the above: whatever changes her parts or their paint takes this apart first.
  const together = useRef<DrawnTogether | null>(null)
  useLayoutEffect(() => {
    // Broken-off pieces may fly anywhere.
    const drawn = drawTogether(model, { layer: shadowLayers.ginny, shadowLayer: shadowLayers.ginnyShadow, reach: null })
    together.current = drawn
    return () => {
      drawn.dispose()
      together.current = null
    }
  }, [model, library, upper, lower, ownedKey, fittingKey, chargePort])

  useFrame((_, frameDt) => {
    // The menu freezes everything, rotors included.
    const dt = useFlightHud.getState().paused ? 0 : frameDt
    // While Percy's puff is running the panel clears gradually; the campaign value drops at its end.
    dust.current?.show(useCampaign.getState().live.panelDust * (1 - cleaningRemoved()))
    const state = flight.current
    const { debris } = state.damage
    // The fuselage is the parent of the other parts. Detach those first.
    for (const id of breakPartIds) if (id !== 'body') placePart(parts.current.get(id), pieceOf(debris, id), world)
    placePart(parts.current.get('body'), pieceOf(debris, 'body'), world)

    const speed = state.crashed ? 0 : (rotorSpeed.current ?? 0)
    coat.current?.show(speed, dt)
    showGift(dt)
    if (halo.current) halo.current.visible = giftGlow.value > 0 && !state.crashed
    // Upgrade hardware: bring in the part being fitted, stretch the blade tips, spin the gyro.
    const fit = fitted.current
    let span = 1
    if (fit) {
      const job = installing()
      const fitting = job && !job.repair ? job : null
      const share = fitting ? smooth((fitting.progress - upgradeLook.growFrom) / (upgradeLook.growTo - upgradeLook.growFrom)) : 1
      for (const [id, parts] of fit.parts) {
        if (id !== fixedParts) for (const part of parts) bringIn(part, fitting?.id === id ? fitting.progress : 1, roverLive.partHeld)
      }
      for (const tint of fit.tints) tint.material.color.copy(tint.from).lerp(tint.to, share)
      const grown = (id: string) => (fitting?.id === id ? share : 1)
      span = fit.rotorTips ? 1 + (upgradeLook.rotors2.tipScale - 1) * grown('rotors-motors') : 1
      stretchRotor(upper, parts.current.get('rotor_upper'), pieceOf(debris, 'rotor_upper') != null, span)
      stretchRotor(lower, parts.current.get('rotor_lower'), pieceOf(debris, 'rotor_lower') != null, span)
      // The reaction wheel idles slowly and runs up with the rotors.
      for (const wheel of fit.spinners) wheel.rotation.y += (1.5 + speed * 30) * dt
      if (fit.arm) poseSampleArm(fit.arm, sampleArmReach(), sampleArmWork(), dt)
    }
    laser.current?.update()
    motion.current?.update({
      dt,
      state,
      rotorSpeed: speed,
      whips: fit?.whips ?? noWhips,
      status: statusOf(state),
      stowed: landingLive,
      knock: landingLive.knock,
    })
    together.current?.follow()
  })

  return (
    <>
      <primitive object={model} />
      <mesh ref={halo} material={haloPaint} position={[0, 0.25, 0]} scale={giftGlowTuning.halo.radius} visible={false} renderOrder={3}>
        <sphereGeometry args={[1, 24, 16]} />
      </mesh>
    </>
  )
}

type Piece = FlightState['damage']['debris'][number]

const noWhips: readonly Whip[] = []

/** The broken-off piece a part has become, or undefined while it is still on her. */
function pieceOf(debris: readonly Piece[], id: BreakPartId): Piece | undefined {
  for (const piece of debris) if (piece.part === id) return piece
  return undefined
}

/** What Ginny's status light says. */
function statusOf(state: FlightState): StatusLight {
  const { live } = useCampaign.getState()
  if (batteryFraction(live.batteryWh, powerFor(live)) < lowBattery && roverLive.percyWatts <= 0) return 'low'
  if (state.airborne) return 'flying'
  return roverLive.percyWatts > 0 ? 'charging' : 'ready'
}

/** Below this share of a full pack the light turns red. */
const lowBattery = 0.2

function placePart(rest: PartRest | undefined, piece: Piece | undefined, world: Object3D) {
  if (!rest) return
  const { object } = rest
  if (piece) {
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

/** Blades run along the rotor's z: stretch the span, keep the chord. */
function stretchRotor(rotor: Object3D | undefined, rest: PartRest | undefined, loose: boolean, span: number) {
  if (rotor && rest && !loose) rotor.scale.set(rest.scale.x, rest.scale.y, rest.scale.z * span)
}

function idsKey(ids: readonly string[]): string {
  return [...new Set(ids)].sort().join(',')
}

function parseIds(key: string): Set<string> {
  return new Set(key.split(',').filter(Boolean))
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
    if (cellMaterials.has(material.name)) cells.push(child)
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

  // Body tint: every material outside the rotors, the panel cells and the dust overlays.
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

/** Seconds of turning in which the rotors throw off a storm's dust. */
const rotorsShed = 2

let giftBeat = 0
const haloPaint = softGlow('#2dff86')

/** Ginny's green glow, once Ginny is back from the vent: it swells and sinks slowly. */
function showGift(dt: number) {
  const { level, swell, beat } = giftGlowTuning
  giftBeat = (giftBeat + dt / beat) % 1
  const has = useCampaign.getState().live.owned.includes(giftId)
  giftGlow.value = has ? level + swell * Math.sin(giftBeat * Math.PI * 2) : 0
  haloPaint.opacity = giftGlow.value * giftGlowTuning.halo.strength
}

type GinnyCoat = { wear: (rotors: (Object3D | undefined)[]) => void; show: (rotorSpeed: number, dt: number) => void }

/**
 * The dust a storm leaves on her (stormCoat), wearing off on its own. The rotors throw theirs off as
 * they turn. The cells take it only as far as the panel is really dusty, so cleaning it shows.
 */
function createGinnyCoat(model: Object3D): GinnyCoat {
  const inPaint = (height: Node<'float'>) => glowing(giftGlow, time, height)
  const body: DustCoat = createDustCoat(model, stormLook.coat.ginny, undefined, inPaint)
  const blades: DustCoat = createDustCoat(model, stormLook.coat.ginny, undefined, inPaint)
  const cells: DustCoat = createDustCoat(model, stormLook.coat.ginny, stormLook.coat.cells, inPaint)
  let last: number | null = null
  let onBlades = 0
  return {
    wear(rotors) {
      const turning = new Set<Object3D>()
      for (const rotor of rotors) rotor?.traverse((child) => turning.add(child))
      // The hubs share the body's metals, so the body goes first.
      wearCoat(model, cells, (mesh, material) => !turning.has(mesh) && cellMaterials.has(material.name))
      wearCoat(model, body, (mesh) => !turning.has(mesh))
      wearCoat(model, blades)
    },
    show(rotorSpeed, dt) {
      const { live } = useCampaign.getState()
      const dust = stormCoat(live.storms, live.absSeconds)
      onBlades = last == null ? dust : Math.min(dust, onBlades + Math.max(0, dust - last))
      if (rotorSpeed > 0) onBlades = Math.max(0, onBlades - dt / rotorsShed)
      last = dust
      body.amount.value = dust
      blades.amount.value = onBlades
      cells.amount.value = dust * Math.min(1, (live.panelDust * (1 - cleaningRemoved())) / stormLook.coatPanel)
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
