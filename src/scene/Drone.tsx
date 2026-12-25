import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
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
import { installAreas, installTuning, roverChargeArmTuning } from '../config/rover.ts'
import { dustTuning } from '../config/campaign.ts'
import { droneVisual, terrainTuning } from '../config/tuning.ts'
import { smooth } from '../game/motion.ts'
import { batteryFraction } from '../game/power.ts'
import { powerFor, upgradeById, type UpgradePart } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { reportLoading } from '../state/loading.ts'
import { makeDustTextures } from './dustTexture.ts'
import { useFlightHud } from './hud.ts'
import { particleTuning } from '../config/particles.ts'
import { createGinnyMotion, rigWhip, type GinnyMotion, type StatusLight, type Whip } from './ginnyMotion.ts'
import { emitCount, emitParticle } from './particlePool.ts'
import { cleaningRemoved, installing, roverLive } from './roverRig.ts'
import { sampleArmReach, sampleArmWork } from './sampleArm.ts'
import { markCraftShadows } from './craftShadows.ts'
import { terrainHeight } from '../game/terrain.ts'

const ingenuityUrl = modelUrl(modelFiles.ingenuity)
const chargePortUrl = modelUrl(modelFiles.chargePort)
useGLTF.preload(ingenuityUrl)
useGLTF.preload(chargePortUrl)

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
    const fit = fitUpgrades(model, owned, withFitting, [upper, lower])
    fitted.current = fit
    return () => {
      fit.dispose()
      fitted.current = null
    }
  }, [model, upper, lower, ownedKey, fittingKey])

  const dust = useRef<DustLook | null>(null)
  useLayoutEffect(() => {
    const look = fitDust(model, [upper, lower])
    dust.current = look
    return () => {
      look.dispose()
      dust.current = null
    }
  }, [model, upper, lower])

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
    markCraftShadows(model)
  }, [model, ownedKey, fittingKey, chargePort])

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
    // Upgrade hardware: bring in the part being fitted, stretch long blades, spin the gyro.
    const fit = fitted.current
    let span = 1
    if (fit) {
      const job = installing()
      const fitting = job && !job.repair ? job : null
      const share = fitting ? smooth((fitting.progress - upgradeLook.growFrom) / (upgradeLook.growTo - upgradeLook.growFrom)) : 1
      for (const [id, meshes] of fit.meshes) {
        if (id !== fixedMeshes) for (const mesh of meshes) bringIn(mesh, fitting?.id === id ? fitting.progress : 1)
      }
      for (const tint of fit.tints) tint.material.color.copy(tint.from).lerp(tint.to, share)
      const grown = (id: string) => (fitting?.id === id ? share : 1)
      const long = fit.longBlades ? 1 + (upgradeLook.longBlades.scale - 1) * grown('rotors-long') : 1
      const tips = fit.rotorTips ? 1 + (upgradeLook.rotors2.tipScale - 1) * grown('rotors-motors') : 1
      span = long * tips
      stretchRotor(upper, parts.current.get('rotor_upper'), pieceOf(debris, 'rotor_upper') != null, span)
      stretchRotor(lower, parts.current.get('rotor_lower'), pieceOf(debris, 'rotor_lower') != null, span)
      // The reaction wheel idles slowly and runs up with the rotors.
      for (const wheel of fit.spinners) wheel.rotation.y += (1.5 + speed * 30) * dt
      if (fit.arm) poseSampleArm(fit.arm, sampleArmReach(), sampleArmWork(), dt)
    }
    motion.current?.update({
      dt,
      state,
      rotorSpeed: speed,
      span,
      whips: fit?.whips ?? noWhips,
      status: statusOf(state),
    })
  })

  return <primitive object={model} />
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

/**
 * A new part on its way onto Ginny, `progress` through the install: it comes in small in the
 * gripper's fingers, where the arm holds it, slides into its place as it opens out, and is
 * there by the time the welder gets going. Parts with nowhere to come from grow on the spot.
 */
function bringIn(mesh: Mesh, progress: number) {
  const coming = mesh.userData.coming as { seat: Vector3; slide: Vector3 } | undefined
  const { showFrom, seated } = installTuning
  const share = coming
    ? smooth((progress - showFrom) / (seated - showFrom))
    : smooth((progress - upgradeLook.growFrom) / (upgradeLook.growTo - upgradeLook.growFrom))
  mesh.visible = coming ? progress > showFrom : share > 0.01
  if (coming) {
    // Scaled about its attach point, so a part made of several pieces stays together.
    const size = 0.3 + 0.7 * share
    mesh.scale.setScalar(size)
    mesh.position.copy(coming.seat).multiplyScalar(size).addScaledVector(coming.slide, 1 - share)
  } else mesh.scale.setScalar(Math.max(share, 0.01))
}

/*
 * Placeholder hardware for installed upgrades. The attach_* empties are
 * world-aligned and in metres, so offsets below are plain model metres. Leg
 * add-ons hang off the leg nodes, so they go with a leg that breaks off.
 * Geometry and materials are shared; only the meshes are per fit.
 */

const upgradeLook = {
  /**
   * A flat gold-foil pack strapped under the body, centred so the craft stays balanced.
   * attach_battery sits mid-body; the body's underside is about 0.09 m below it.
   */
  battery: { size: [0.12, 0.022, 0.1], offset: [0, -0.103, 0.062], strap: '#3a3632', color: '#c9a24a' },
  /** Whip mast on the solar panel, where Ingenuity's radio antenna sits. */
  antenna: { height: 0.17, radius: 0.004, tip: 0.016, color: '#d9d4cc' },
  /** Wider cell sheet just under the stock panel, so its rim shows all round. */
  solar: { size: [0.53, 0.006, 0.23], offset: [0.025, -0.019, 0], color: '#22314f' },
  /** Dense cells: a second flat pack under the extra pack, or under the body if that pack is not fitted. */
  battery2: { size: [0.12, 0.02, 0.1], offset: [0, -0.125, 0.062] },
  /** Deep-cycle pack: slim packs down each side, matched left and right. */
  battery3: { size: [0.035, 0.085, 0.08], offset: [0.1, -0.02, -0.002], color: '#d8d2c4' },
  /** Battery heater: a white insulating wrap over the packs, or a blanket on the body's back with none. */
  heater: { margin: 0.006, blanket: [0.15, 0.1, 0.004], blanketOffset: [0, -0.02, 0.09], color: '#f1ede4' },
  /** Stronger transmitter: a small amplifier box at the mast foot, or a stub mast if the bigger mast is not fitted. */
  antenna2: { height: 0.13, radius: 0.003, bar: 0.06, color: '#e6e2da', box: [0.028, 0.016, 0.02] },
  /** Better cells: a darker sheet under the wider cells, or under the stock panel. */
  solar2: { size: [0.6, 0.006, 0.27], offset: [0.03, -0.024, 0], color: '#1b2a48' },
  /** Charge lead: a thicker contact ring round the belly socket Percy's pad charger plugs into. */
  chargeLink: { radius: 0.02, length: 0.008, offset: [0, -0.1, 0], color: '#1c1c1e', plug: '#c9a24a' },
  /** Charge converter: a second ring round the lead, or round the stock socket. */
  chargeLink2: { radius: 0.024, length: 0.006, offset: [0, -0.104, 0] },
  /** Blade tint for the efficient blades. */
  rotors: { color: '#e08a4c' },
  /** Stronger motors: a brighter tint and slightly longer tips. */
  rotors2: { color: '#f2c14e', tipScale: 1.05 },
  /** Camera II: a zoom barrel under the camera, pointing down and forward. */
  camera: { radius: 0.013, length: 0.035, offset: [0, -0.02, -0.004], tilt: 0.4, color: '#2a2a2e', ring: '#c9a24a' },
  /** Multispectral filter: a thin filter-wheel disc in front of the camera, tinted glass windows round its rim. */
  filter: { radius: 0.016, thickness: 0.004, offset: [0, -0.012, -0.03], color: '#3a3632', glass: '#7a5bd0' },
  /** A small sensor box beside the camera. */
  spectrometer: { size: [0.03, 0.022, 0.028], offset: [0.034, -0.012, 0.004], color: '#8c939c', window: '#3fa7c9' },
  /** Lamp housing under the body beside the camera; the beam is LandingLight.tsx's. */
  flashlight: { radius: 0.012, height: 0.018, offset: [-0.034, -0.012, 0.004], color: '#3a3632', lens: '#fff6d8' },
  /** A short coring drill hanging under the body, toward the back, clear of the battery packs. */
  sampler: { offset: [-0.078, 0.088, 0.03], body: [0.026, 0.03, 0.026], bit: 0.045, bitRadius: 0.005, color: '#9aa1a8', bitColor: '#5b5f66' },
  /** A flat radar plate under the body, below the battery packs. */
  radar: { size: [0.1, 0.005, 0.07], offset: [0.01, 0.066, 0.02], color: '#c7c2b6', edge: '#e08a4c' },
  /**
   * The sample arm (Sample scoop): a telescoping rod that lives inside the body.
   * Only a small knob shows on the body's side (anchor +z) when it is stowed; F
   * aims the knob at the ground `out` metres to the side and the nested sections
   * slide out to it, with the scoop cup on the tip. Metres; sections from widest.
   */
  scoop: {
    shoulder: [0, 0.085, 0.075],
    knob: { radius: 0.016, depth: 0.018 },
    section: 0.21,
    radii: [0.0085, 0.007, 0.0055, 0.0042],
    out: 0.25,
    cup: [0.03, 0.016, 0.034],
    /** On the ground: how far the drill bites in, metres, and its turns; how far the scoop tips to dig and curls up after, radians. */
    work: { drillFeed: 0.016, drillTurns: 7, dig: 0.65, curl: -0.75 },
    color: '#b8bcc2',
    knobColor: '#6d7480',
  },
  /** How much longer the long blades are (span only; the chord stays). Big enough to see from the chase view. */
  longBlades: { scale: 1.3 },
  /**
   * A shock sleeve on each leg, centred between sleeveFrom and sleeveTo of the way
   * from hip to foot (measured off the leg mesh), and a flat pad under the foot. Metres.
   */
  legs: { sleeveFrom: 0.45, sleeveTo: 0.78, sleeveLength: 0.13, sleeveRadius: 0.011, pad: 0.04, padHeight: 0.008, color: '#d0643a' },
  /** Thicker legs: a plain sleeve on each strut, without the wide pads. */
  legsThick: { sleeveFrom: 0.38, sleeveTo: 0.7, sleeveLength: 0.11, sleeveRadius: 0.009, color: '#8a6a4a' },
  /** A violet sheen on the cells. */
  coating: { color: '#5a4f9a', amount: 0.35 },
  /** Reaction-wheel puck on the panel, beside the mast. */
  gyro: { radius: 0.032, height: 0.024, offset: [0.085, 0.032, 0], color: '#b9bec6', hub: '#e08a4c' },
  /** Resource scanner: a placeholder puck on the panel opposite the gyro, wider with each tier, with a glowing sensor dome. */
  scanner: { radii: [0.016, 0.021, 0.026], height: 0.012, offset: [-0.085, 0.022, 0.03], color: '#4a5560', dome: '#7fe3ff' },
  /** Steeper blades: a bright cuff on the mast under each rotor. */
  bladePitch: { radius: 0.03, height: 0.01, offset: [0, 0.016, 0], color: '#e08a4c' },
  /** Sample boxes: a small lidded box on the body's back; the double box adds a second beside it. */
  sampleBox: { size: [0.05, 0.05, 0.024], offset: [0.052, -0.02, 0.102], color: '#d8d2c4', lid: '#e08a4c' },
  /** Smooth fairing: a sloped hood over the body's top. */
  fairing: { top: 0.045, bottom: 0.128, height: 0.04, offset: [0, 0.072, 0], color: '#c9cdd2' },
  /** Leg fairings: a tapered cover over the top of each leg. */
  legFairing: { from: 0.08, to: 0.36, length: 0.1, top: 0.02, bottom: 0.01 },
  /** Tail fin: a thin upright blade behind the body. */
  windFin: { size: [0.004, 0.07, 0.07], offset: [0, 0.008, 0.127], color: '#e08a4c' },
  /** Edge cells: a strip at each end of the solar panel. */
  solarTrim: { size: [0.024, 0.005, 0.15], offset: [0.226, -0.012, 0], color: '#2f4a80' },
  /** Layered cells: the widest sheet, under all the others. */
  solarTandem: { size: [0.66, 0.006, 0.3], offset: [0.025, -0.03, 0], color: '#3a2b5c' },
  /** Wider charge contacts: a gold disc round the belly socket. */
  chargePlug: { radius: 0.03, length: 0.004, offset: [0, -0.095, 0] },
  /** Solid-state pack: a flat pack across the body's front. */
  battery4: { size: [0.13, 0.08, 0.02], offset: [0, 0, -0.102], color: '#5f8f8a' },
  /** Carbon blades: nearly black. */
  rotorsCarbon: { color: '#1d1f23' },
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
const thickLegs = upgradeLook.legsThick
const thickSleeveGeometry = new CylinderGeometry(thickLegs.sleeveRadius, thickLegs.sleeveRadius, thickLegs.sleeveLength, 10)
const thickLegMaterial = new MeshStandardMaterial({ color: thickLegs.color, metalness: 0.55, roughness: 0.45 })
const cuff = upgradeLook.bladePitch
const cuffGeometry = new CylinderGeometry(cuff.radius, cuff.radius, cuff.height, 20)
const cuffMaterial = new MeshStandardMaterial({ color: cuff.color, metalness: 0.5, roughness: 0.4 })
const sampleBox = upgradeLook.sampleBox
const sampleBoxGeometry = new BoxGeometry(...sampleBox.size)
const sampleLidGeometry = new BoxGeometry(sampleBox.size[0] + 0.004, 0.006, sampleBox.size[2] + 0.004)
sampleLidGeometry.translate(0, sampleBox.size[1] / 2, 0)
const sampleBoxMaterial = new MeshStandardMaterial({ color: sampleBox.color, metalness: 0.4, roughness: 0.5 })
const sampleLidMaterial = new MeshStandardMaterial({ color: sampleBox.lid, metalness: 0.4, roughness: 0.5 })
const hood = upgradeLook.fairing
/** Four-sided, turned so its flats line up with the body. */
const hoodGeometry = new CylinderGeometry(hood.top, hood.bottom, hood.height, 4, 1, true)
hoodGeometry.rotateY(Math.PI / 4)
const hoodMaterial = new MeshStandardMaterial({ color: hood.color, metalness: 0.4, roughness: 0.35, side: DoubleSide })
const legHood = upgradeLook.legFairing
const legHoodGeometry = new CylinderGeometry(legHood.bottom, legHood.top, legHood.length, 12)
const finGeometry = new BoxGeometry(...upgradeLook.windFin.size)
const finMaterial = new MeshStandardMaterial({ color: upgradeLook.windFin.color, metalness: 0.3, roughness: 0.5 })
const solarTrimGeometry = new BoxGeometry(...upgradeLook.solarTrim.size)
const solarTrimMaterial = new MeshStandardMaterial({ color: upgradeLook.solarTrim.color, metalness: 0.4, roughness: 0.25 })
const solarTandemGeometry = new BoxGeometry(...upgradeLook.solarTandem.size)
const solarTandemMaterial = new MeshStandardMaterial({ color: upgradeLook.solarTandem.color, metalness: 0.45, roughness: 0.25 })
const chargePlugRingGeometry = new CylinderGeometry(upgradeLook.chargePlug.radius, upgradeLook.chargePlug.radius, upgradeLook.chargePlug.length, 20)
const battery4Geometry = new BoxGeometry(...upgradeLook.battery4.size)
const battery4Material = new MeshStandardMaterial({ color: upgradeLook.battery4.color, metalness: 0.6, roughness: 0.35 })
const scannerGeometries = upgradeLook.scanner.radii.map((radius) => new CylinderGeometry(radius, radius * 1.1, upgradeLook.scanner.height, 18))
const scannerDomeGeometries = upgradeLook.scanner.radii.map((radius) => new SphereGeometry(radius * 0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2))
const scannerMaterial = new MeshStandardMaterial({ color: upgradeLook.scanner.color, metalness: 0.6, roughness: 0.4 })
const scannerDomeMaterial = new MeshStandardMaterial({ color: upgradeLook.scanner.dome, emissive: upgradeLook.scanner.dome, emissiveIntensity: 0.5, roughness: 0.2 })
const gyroGeometry = new CylinderGeometry(upgradeLook.gyro.radius, upgradeLook.gyro.radius, upgradeLook.gyro.height, 20)
const gyroHubGeometry = new BoxGeometry(upgradeLook.gyro.radius * 1.6, upgradeLook.gyro.height * 1.15, 0.008)
const gyroMaterial = new MeshStandardMaterial({ color: upgradeLook.gyro.color, metalness: 0.8, roughness: 0.3 })
const gyroHubMaterial = new MeshStandardMaterial({ color: upgradeLook.gyro.hub, metalness: 0.4, roughness: 0.5 })
const battery2Geometry = new BoxGeometry(...upgradeLook.battery2.size)
const strap2Geometry = new BoxGeometry(upgradeLook.battery2.size[0] + 0.006, 0.012, upgradeLook.battery2.size[2] + 0.006)
const battery3Geometry = new BoxGeometry(...upgradeLook.battery3.size)
const battery3Material = new MeshStandardMaterial({ color: upgradeLook.battery3.color, metalness: 0.6, roughness: 0.4 })
const heaterMaterial = new MeshStandardMaterial({ color: upgradeLook.heater.color, metalness: 0.15, roughness: 0.85 })
const blanketGeometry = new BoxGeometry(...upgradeLook.heater.blanket)
/** The heater's wrap round a pack: a little wider and deeper, a little shorter, so gold shows top and bottom. */
const wrapGeometries = new Map<BoxGeometry, BoxGeometry>()
function wrapGeometry(pack: BoxGeometry, size: readonly number[]): BoxGeometry {
  let wrap = wrapGeometries.get(pack)
  if (!wrap) {
    const margin = upgradeLook.heater.margin
    wrap = new BoxGeometry(size[0] + margin, size[1] - margin, size[2] + margin)
    wrapGeometries.set(pack, wrap)
  }
  return wrap
}
const antenna2 = upgradeLook.antenna2
const mast2Geometry = new CylinderGeometry(antenna2.radius, antenna2.radius, antenna2.height, 8)
mast2Geometry.translate(0, antenna2.height / 2, 0)
const barGeometry = new BoxGeometry(antenna2.bar, 0.004, 0.004)
const antenna2Material = new MeshStandardMaterial({ color: antenna2.color, metalness: 0.5, roughness: 0.4 })
const transmitterGeometry = new BoxGeometry(...antenna2.box)
const transmitterMaterial = new MeshStandardMaterial({ color: '#c9a24a', metalness: 0.65, roughness: 0.35 })
const solar2Geometry = new BoxGeometry(...upgradeLook.solar2.size)
const solar2Material = new MeshStandardMaterial({ color: upgradeLook.solar2.color, metalness: 0.45, roughness: 0.25 })
const chargeLeadGeometry = new CylinderGeometry(upgradeLook.chargeLink.radius, upgradeLook.chargeLink.radius, upgradeLook.chargeLink.length, 16)
const chargePlugGeometry = new CylinderGeometry(upgradeLook.chargeLink.radius * 0.55, upgradeLook.chargeLink.radius * 0.55, 0.006, 12)
chargePlugGeometry.translate(0, -0.004, 0)
const chargeLeadMaterial = new MeshStandardMaterial({ color: upgradeLook.chargeLink.color, metalness: 0.3, roughness: 0.6 })
const chargePlugMaterial = new MeshStandardMaterial({ color: upgradeLook.chargeLink.plug, metalness: 0.7, roughness: 0.35 })
const chargeLead2Geometry = new CylinderGeometry(upgradeLook.chargeLink2.radius, upgradeLook.chargeLink2.radius, upgradeLook.chargeLink2.length, 16)
const cam = upgradeLook.camera
const barrelGeometry = new CylinderGeometry(cam.radius, cam.radius * 1.1, cam.length, 16)
barrelGeometry.translate(0, -cam.length / 2, 0)
const barrelMaterial = new MeshStandardMaterial({ color: cam.color, metalness: 0.5, roughness: 0.35 })
const ringGeometry = new CylinderGeometry(cam.radius * 1.15, cam.radius * 1.15, 0.005, 16)
ringGeometry.translate(0, -cam.length * 0.6, 0)
const ringMaterial = new MeshStandardMaterial({ color: cam.ring, metalness: 0.8, roughness: 0.3 })
const filterLook = upgradeLook.filter
const filterWheelGeometry = new CylinderGeometry(filterLook.radius, filterLook.radius, filterLook.thickness, 20)
filterWheelGeometry.rotateX(Math.PI / 2)
const filterGlassGeometry = new CircleGeometry(filterLook.radius * 0.32, 12)
const filterWheelMaterial = new MeshStandardMaterial({ color: filterLook.color, metalness: 0.5, roughness: 0.45 })
const filterGlassMaterial = new MeshStandardMaterial({ color: filterLook.glass, metalness: 0.2, roughness: 0.15, emissive: filterLook.glass, emissiveIntensity: 0.25 })
const spec = upgradeLook.spectrometer
const specGeometry = new BoxGeometry(...spec.size)
const specMaterial = new MeshStandardMaterial({ color: spec.color, metalness: 0.6, roughness: 0.4 })
const specWindowGeometry = new CircleGeometry(0.007, 12)
specWindowGeometry.rotateX(Math.PI / 2)
specWindowGeometry.translate(0, -spec.size[1] / 2 - 0.0005, 0)
const specWindowMaterial = new MeshStandardMaterial({ color: spec.window, metalness: 0.2, roughness: 0.1, side: DoubleSide })
const lamp = upgradeLook.flashlight
const lampGeometry = new CylinderGeometry(lamp.radius, lamp.radius * 0.85, lamp.height, 14)
const lampMaterial = new MeshStandardMaterial({ color: lamp.color, metalness: 0.5, roughness: 0.5 })
const lensGeometry = new CircleGeometry(lamp.radius * 0.75, 14)
lensGeometry.rotateX(Math.PI / 2)
lensGeometry.translate(0, -lamp.height / 2 - 0.0005, 0)
const lensMaterial = new MeshStandardMaterial({ color: lamp.lens, emissive: lamp.lens, emissiveIntensity: 0.6, side: DoubleSide })
const drill = upgradeLook.sampler
const drillBodyGeometry = new BoxGeometry(...drill.body)
const drillBitGeometry = new CylinderGeometry(drill.bitRadius, drill.bitRadius * 0.4, drill.bit, 8)
drillBitGeometry.translate(0, -drill.body[1] / 2 - drill.bit / 2, 0)
const drillMaterial = new MeshStandardMaterial({ color: drill.color, metalness: 0.7, roughness: 0.35 })
const drillBitMaterial = new MeshStandardMaterial({ color: drill.bitColor, metalness: 0.9, roughness: 0.3 })
const scoopLook = upgradeLook.scoop
const scoopCupGeometry = new BoxGeometry(...scoopLook.cup)
scoopCupGeometry.translate(0, -scoopLook.cup[1] / 2, 0)
/** Telescope sections hang along -y from the knob, so scaling y slides one out. */
const scoopSectionGeometries = scoopLook.radii.map((radius) => {
  const geometry = new CylinderGeometry(radius, radius, scoopLook.section, 8)
  geometry.translate(0, -scoopLook.section / 2, 0)
  return geometry
})
/** The knob on the body's side: a short stub along the arm's side axis, always there. */
const scoopKnobGeometry = new CylinderGeometry(scoopLook.knob.radius, scoopLook.knob.radius * 1.15, scoopLook.knob.depth, 12)
scoopKnobGeometry.rotateX(Math.PI / 2)
const scoopKnobMaterial = new MeshStandardMaterial({ color: scoopLook.knobColor, metalness: 0.6, roughness: 0.45 })
const scoopMaterial = new MeshStandardMaterial({ color: scoopLook.color, metalness: 0.75, roughness: 0.35 })
const radarLook = upgradeLook.radar
const radarGeometry = new BoxGeometry(...radarLook.size)
const radarEdgeGeometry = new BoxGeometry(radarLook.size[0] + 0.004, radarLook.size[1] * 0.6, 0.006)
radarEdgeGeometry.translate(0, -radarLook.size[1] * 0.3, radarLook.size[2] / 2)
const radarMaterial = new MeshStandardMaterial({ color: radarLook.color, metalness: 0.3, roughness: 0.6 })
const radarEdgeMaterial = new MeshStandardMaterial({ color: radarLook.edge, metalness: 0.3, roughness: 0.6 })
const tintColors: Partial<Record<UpgradePart, Color>> = {
  rotors: new Color(upgradeLook.rotors.color),
}
const rotors2Color = new Color(upgradeLook.rotors2.color)
const carbonColor = new Color(upgradeLook.rotorsCarbon.color)

/** Meshes keyed here never grow in: hardware already on the craft. */
const fixedMeshes = 'fixed'

function idsKey(ids: readonly string[]): string {
  return [...new Set(ids)].sort().join(',')
}

function parseIds(key: string): Set<string> {
  return new Set(key.split(',').filter(Boolean))
}
const coatingColor = new Color(upgradeLook.coating.color)

type FittedUpgrades = {
  /** Hardware meshes per upgrade id, so the one being fitted can grow in; the rest under `fixedMeshes`. */
  meshes: Map<string, Mesh[]>
  /** Long blades are on, or going on. */
  longBlades: boolean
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

type SampleArmRig = { anchor: Object3D; pivot: Object3D; sections: Mesh[]; tip: Object3D; bit: Object3D | null; carry: { value: number } }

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
function poseSampleArm(arm: SampleArmRig, reach: number, work: number, dt: number) {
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
  armOut.normalize().multiplyScalar(scoopLook.out)
  armTarget.copy(armWorld).add(armOut)
  armTarget.y = terrainHeight(armTarget.x, armTarget.z, terrainTuning) + scoopLook.cup[1]
  anchor.worldToLocal(armTarget)
  armToTarget.subVectors(armTarget, pivot.position)
  const distance = Math.min(armToTarget.length(), scoopLook.section * sections.length)
  pivot.quaternion.setFromUnitVectors(boneAxis, armToTarget.normalize())
  const length = distance * reach
  // Each section slides from inside the last: section k starts where k−1 ends, overlapping a little.
  const count = sections.length
  const each = length / count
  sections.forEach((section, index) => {
    const span = Math.min(scoopLook.section, each * 1.15)
    section.position.set(0, -each * index, 0)
    section.scale.set(1, Math.max(0.001, span / scoopLook.section), 1)
  })
  tip.position.set(0, -length, 0)
  const { drillFeed, drillTurns, dig, curl } = scoopLook.work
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

/** An attach point's place in the model's frame, metres from her feet. */
function anchorAt(model: Object3D, anchor: Object3D): Vector3 {
  model.updateMatrixWorld(true)
  return model.worldToLocal(anchor.getWorldPosition(new Vector3()))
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
 * Puts on the hardware for the owned upgrade ids, and for `withFitting`, the
 * ids counting the upgrade Percy is fitting now (its new hardware grows in).
 * Tints change over as the welder works.
 */
function fitUpgrades(
  model: Object3D,
  owned: Set<string>,
  withFitting: Set<string>,
  rotors: (Object3D | undefined)[],
): FittedUpgrades {
  const has = (id: string) => withFitting.has(id)
  const meshes = new Map<string, Mesh[]>()
  const added: Mesh[] = []
  const spinners: Object3D[] = []
  const joints: Object3D[] = []
  const whips: Whip[] = []
  const sway = (mesh: Mesh | null) => {
    // One being fitted is still in the gripper's fingers.
    const whip = mesh && !mesh.userData.coming ? rigWhip(model, mesh, new Vector3()) : null
    if (whip) whips.push(whip)
  }
  /** Meshes for an upgrade already owned stay fixed; the one being fitted grows in. */
  const keep = (id: string, mesh: Mesh) => {
    mesh.castShadow = true
    added.push(mesh)
    const key = owned.has(id) ? fixedMeshes : id
    const list = meshes.get(key) ?? []
    list.push(mesh)
    meshes.set(key, list)
    return mesh
  }
  const fit = (id: string, point: string, mesh: Mesh, offset: readonly number[]) => {
    const anchor = model.getObjectByName(point)
    if (!anchor) return null
    mesh.position.set(offset[0] ?? 0, offset[1] ?? 0, offset[2] ?? 0)
    anchor.add(mesh)
    const area = upgradeById(id)?.part
    if (!owned.has(id) && area && installAreas[area] !== 'rotors' && installAreas[area] !== 'legs') {
      // The attach points are level and in metres, so the gripper's spot is a plain step away.
      const spot = installTuning.spots[installAreas[area]][0]
      const slide = new Vector3(spot.x, spot.y, spot.z).sub(anchorAt(model, anchor)).clampLength(0, 0.2)
      mesh.userData.coming = { seat: mesh.position.clone(), slide }
    }
    return keep(id, mesh)
  }
  // Battery packs, one list so the heater can wrap each.
  const packs: { geometry: BoxGeometry; size: readonly number[]; offset: readonly number[]; id: string }[] = []
  if (has('battery-pack')) packs.push({ geometry: batteryGeometry, size: upgradeLook.battery.size, offset: upgradeLook.battery.offset, id: 'battery-pack' })
  if (has('battery-dense')) {
    const offset = has('battery-pack') ? upgradeLook.battery2.offset : upgradeLook.battery.offset
    packs.push({ geometry: battery2Geometry, size: upgradeLook.battery2.size, offset, id: 'battery-dense' })
  }
  for (const pack of packs) {
    fit(pack.id, 'attach_battery', new Mesh(pack.geometry, pack.id === 'battery-dense' ? battery3Material : batteryMaterial), pack.offset)
    fit(pack.id, 'attach_battery', new Mesh(pack.id === 'battery-pack' ? strapGeometry : strap2Geometry, strapMaterial), pack.offset)
  }
  if (has('battery-deep')) {
    const [x, y, z] = upgradeLook.battery3.offset
    for (const side of [1, -1]) {
      const offset = [x * side, y, z]
      fit('battery-deep', 'attach_battery', new Mesh(battery3Geometry, battery3Material), offset)
      packs.push({ geometry: battery3Geometry, size: upgradeLook.battery3.size, offset, id: 'battery-deep' })
    }
  }
  if (has('battery-solid')) {
    const { size, offset } = upgradeLook.battery4
    fit('battery-solid', 'attach_battery', new Mesh(battery4Geometry, battery4Material), offset)
    packs.push({ geometry: battery4Geometry, size, offset, id: 'battery-solid' })
  }
  if (has('heater-1')) {
    const heater = upgradeLook.heater
    if (packs.length === 0) {
      fit('heater-1', 'attach_battery', new Mesh(blanketGeometry, heaterMaterial), heater.blanketOffset)
    }
    for (const pack of packs) {
      fit('heater-1', 'attach_battery', new Mesh(wrapGeometry(pack.geometry, pack.size), heaterMaterial), pack.offset)
    }
  }
  if (has('antenna-mast')) {
    sway(fit('antenna-mast', 'attach_solar', new Mesh(mastGeometry, antennaMaterial), [0, 0, 0]))
    sway(fit('antenna-mast', 'attach_solar', new Mesh(tipGeometry, antennaMaterial), [0, upgradeLook.antenna.height, 0]))
  }
  if (has('antenna-power')) {
    const mastTop = has('antenna-mast') ? upgradeLook.antenna.height : antenna2.height
    if (!has('antenna-mast')) {
      sway(fit('antenna-power', 'attach_solar', new Mesh(mast2Geometry, antenna2Material), [0, 0, 0]))
    }
    fit('antenna-power', 'attach_solar', new Mesh(transmitterGeometry, transmitterMaterial), [0.03, 0.01, 0])
    sway(fit('antenna-power', 'attach_solar', new Mesh(barGeometry, antenna2Material), [0, mastTop, 0]))
  }
  if (has('solar-wide')) {
    fit('solar-wide', 'attach_solar', new Mesh(solarGeometry, solarMaterial), upgradeLook.solar.offset)
  }
  if (has('solar-grade')) {
    const offset = has('solar-wide') ? upgradeLook.solar2.offset : upgradeLook.solar.offset
    fit('solar-grade', 'attach_solar', new Mesh(solar2Geometry, solar2Material), offset)
  }
  if (has('solar-trim')) {
    const [x, y, z] = upgradeLook.solarTrim.offset
    // The panel is centred on the body, 25 mm from its anchor.
    for (const side of [1, -1]) {
      fit('solar-trim', 'attach_solar', new Mesh(solarTrimGeometry, solarTrimMaterial), [upgradeLook.solar.offset[0] + x * side, y, z])
    }
  }
  if (has('solar-tandem')) {
    fit('solar-tandem', 'attach_solar', new Mesh(solarTandemGeometry, solarTandemMaterial), upgradeLook.solarTandem.offset)
  }
  if (has('charge-plug')) {
    fit('charge-plug', 'attach_battery', new Mesh(chargePlugRingGeometry, chargePlugMaterial), upgradeLook.chargePlug.offset)
  }
  if (has('blade-pitch')) {
    for (const point of ['attach_rotor_lower', 'attach_rotor_upper']) {
      fit('blade-pitch', point, new Mesh(cuffGeometry, cuffMaterial), upgradeLook.bladePitch.offset)
    }
  }
  if (has('sample-box-1') || has('sample-box-2')) {
    const [x, y, z] = sampleBox.offset
    const boxes: [id: string, side: number][] = [['sample-box-1', 1]]
    if (has('sample-box-2')) boxes.push(['sample-box-2', -1])
    for (const [id, side] of boxes) {
      fit(id, 'attach_battery', new Mesh(sampleBoxGeometry, sampleBoxMaterial), [x * side, y, z])
      fit(id, 'attach_battery', new Mesh(sampleLidGeometry, sampleLidMaterial), [x * side, y, z])
    }
  }
  if (has('fairing-1')) fit('fairing-1', 'attach_battery', new Mesh(hoodGeometry, hoodMaterial), hood.offset)
  if (has('wind-fin')) fit('wind-fin', 'attach_battery', new Mesh(finGeometry, finMaterial), upgradeLook.windFin.offset)
  if (has('charge-lead')) {
    fit('charge-lead', 'attach_battery', new Mesh(chargeLeadGeometry, chargeLeadMaterial), upgradeLook.chargeLink.offset)
    fit('charge-lead', 'attach_battery', new Mesh(chargePlugGeometry, chargePlugMaterial), upgradeLook.chargeLink.offset)
  }
  if (has('charge-converter')) {
    fit('charge-converter', 'attach_battery', new Mesh(chargeLead2Geometry, chargeLeadMaterial), upgradeLook.chargeLink2.offset)
    fit('charge-converter', 'attach_battery', new Mesh(chargePlugGeometry, chargePlugMaterial), upgradeLook.chargeLink2.offset)
  }
  if (has('gyro-1')) {
    const wheel = fit('gyro-1', 'attach_solar', new Mesh(gyroGeometry, gyroMaterial), upgradeLook.gyro.offset)
    if (wheel) {
      const hub = new Mesh(gyroHubGeometry, gyroHubMaterial)
      wheel.add(hub)
      spinners.push(wheel)
    }
  }
  // Resource scanner: only the highest tier fitted (or being fitted) is drawn.
  const scannerTier = ['scanner-3', 'scanner-2', 'scanner-1'].find((id) => has(id))
  if (scannerTier) {
    const tier = Number(scannerTier.slice(-1)) - 1
    const puck = fit(scannerTier, 'attach_solar', new Mesh(scannerGeometries[tier], scannerMaterial), upgradeLook.scanner.offset)
    if (puck) {
      const dome = new Mesh(scannerDomeGeometries[tier], scannerDomeMaterial)
      dome.position.y = upgradeLook.scanner.height / 2
      puck.add(dome)
    }
  }
  if (has('camera-2')) {
    const barrel = fit('camera-2', 'attach_camera', new Mesh(barrelGeometry, barrelMaterial), cam.offset)
    if (barrel) {
      barrel.rotation.x = cam.tilt
      barrel.add(new Mesh(ringGeometry, ringMaterial))
    }
  }
  if (has('filter-1')) {
    const wheel = fit('filter-1', 'attach_camera', new Mesh(filterWheelGeometry, filterWheelMaterial), filterLook.offset)
    if (wheel) {
      for (const angle of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
        const glass = new Mesh(filterGlassGeometry, filterGlassMaterial)
        glass.position.set(Math.cos(angle) * filterLook.radius * 0.55, Math.sin(angle) * filterLook.radius * 0.55, -filterLook.thickness / 2 - 0.0005)
        glass.rotation.y = Math.PI
        wheel.add(glass)
      }
    }
  }
  if (has('spectrometer')) {
    const box = fit('spectrometer', 'attach_spectrometer', new Mesh(specGeometry, specMaterial), spec.offset)
    box?.add(new Mesh(specWindowGeometry, specWindowMaterial))
  }
  if (has('light-1')) {
    const housing = fit('light-1', 'attach_camera', new Mesh(lampGeometry, lampMaterial), lamp.offset)
    housing?.add(new Mesh(lensGeometry, lensMaterial))
  }
  let arm: SampleArmRig | null = null
  const sampleAnchor = has('scoop-1') || has('sampler-1') ? model.getObjectByName('attach_sampler') : undefined
  if (sampleAnchor) {
    // The knob always shows, so the scoop can be seen to be fitted; the rod hides inside until F.
    const knob = keep('scoop-1', new Mesh(scoopKnobGeometry, scoopKnobMaterial))
    knob.position.set(...scoopLook.shoulder)
    sampleAnchor.add(knob)
    const pivot = new Group()
    pivot.position.set(...scoopLook.shoulder)
    const sections = scoopSectionGeometries.map((geometry) => {
      const section = keep('scoop-1', new Mesh(geometry, scoopMaterial))
      section.visible = false
      pivot.add(section)
      return section
    })
    const tip = new Group()
    tip.visible = false
    let bit: Mesh | null = null
    if (has('sampler-1')) {
      // Drill sampler: the coring bit sits on the scoop arm, not as a separate hanging tool.
      const head = keep('sampler-1', new Mesh(drillBodyGeometry, drillMaterial))
      tip.add(head)
      bit = keep('sampler-1', new Mesh(drillBitGeometry, drillBitMaterial))
      head.add(bit)
    } else {
      tip.add(keep('scoop-1', new Mesh(scoopCupGeometry, scoopMaterial)))
    }
    pivot.add(tip)
    sampleAnchor.add(pivot)
    joints.push(knob, pivot)
    arm = { anchor: sampleAnchor, pivot, sections, tip, bit, carry: { value: 0 } }
  }
  if (has('radar-1')) {
    const plate = fit('radar-1', 'attach_radar', new Mesh(radarGeometry, radarMaterial), radarLook.offset)
    plate?.add(new Mesh(radarEdgeGeometry, radarEdgeMaterial))
  }
  if (has('legs-thick') || has('legs-1') || has('fairing-2')) {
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
      if (has('legs-thick')) {
        const middle = (thickLegs.sleeveFrom + thickLegs.sleeveTo) / 2
        legPoint.copy(strut.hip).addScaledVector(along, length * middle)
        legQuat.setFromUnitVectors(yAxis, along)
        hang(leg, keep('legs-thick', new Mesh(thickSleeveGeometry, thickLegMaterial)), legPoint, legQuat)
      }
      if (has('fairing-2')) {
        legPoint.copy(strut.hip).addScaledVector(along, (length * (legHood.from + legHood.to)) / 2)
        legQuat.setFromUnitVectors(yAxis, along)
        hang(leg, keep('fairing-2', new Mesh(legHoodGeometry, hoodMaterial)), legPoint, legQuat)
      }
      if (has('legs-1')) {
        const middle = (legs.sleeveFrom + legs.sleeveTo) / 2
        legPoint.copy(strut.hip).addScaledVector(along, length * middle)
        legQuat.setFromUnitVectors(yAxis, along)
        hang(leg, keep('legs-1', new Mesh(sleeveGeometry, legMaterial)), legPoint, legQuat)
        // The pad lies flat under the foot.
        legPoint.set(strut.foot.x, strut.bottom + legs.padHeight / 2, strut.foot.z)
        legQuat.identity()
        hang(leg, keep('legs-1', new Mesh(padGeometry, legMaterial)), legPoint, legQuat)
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
    if (on('rotors-1')) color.lerp(tintColors.rotors!, 0.6)
    if (on('rotors-motors')) color.lerp(rotors2Color, 0.45)
    if (on('rotors-carbon')) color.lerp(carbonColor, 0.75)
    return color
  }
  if (efficient || motors || carbon) {
    for (const rotor of rotors) {
      rotor?.traverse((child) => {
        if (!(child instanceof Mesh)) return
        const original = child.material as Material | Material[]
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
        child.material = Array.isArray(original) ? original.map(tint) : tint(original)
        swapped.push({ mesh: child, original })
      })
    }
  }
  if (owned.has('coating-1')) {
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
    longBlades: has('rotors-long'),
    rotorTips: has('rotors-motors'),
    spinners,
    arm,
    whips,
    tints,
    dispose() {
      for (const mesh of added) mesh.removeFromParent()
      for (const joint of joints) joint.removeFromParent()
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
