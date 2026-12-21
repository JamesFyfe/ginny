import {
  AdditiveBlending,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { campaignTuning } from '../config/campaign.ts'
import { roverChargeArmTuning as tuning, roverPadTuning as pad } from '../config/rover.ts'
import { roverLive } from './roverRig.ts'

/**
 * Percy's pad charger (roverChargeArmTuning): a pin that rises from the well in
 * the middle of the open pad, then leans and telescopes to Ginny's belly. Its
 * pose follows the campaign's charge link (roverLive.chargeLink, 0 stowed .. 1
 * plugged in), so it is seen to reach her exactly as Percy's power starts to
 * flow. Unplugged, it drops back into the well. Hidden while the pad is folded.
 */
export type ChargeArm = {
  group: Group
  well: Object3D
  /** Ball joint: local +Y aims at Ginny's belly socket. */
  aim: Group
  pin: Object3D
  plug: Object3D
  glow: Mesh
  pulses: Mesh[]
  /** Shown pose, 0 stowed .. 1 plugged in. Follows the link up, retracts on its own down. */
  shown: number
}

export type ChargeReach = {
  /** Unit direction from the well to the socket, charger-group local. */
  dir: { x: number; y: number; z: number }
  /** Pin length to the plug seat, metres. */
  length: number
}

const pulseMaterial = new MeshBasicMaterial({
  color: tuning.pulseColour,
  transparent: true,
  opacity: 0.9,
  blending: AdditiveBlending,
  depthWrite: false,
})
const glowMaterial = new MeshBasicMaterial({
  color: tuning.pulseColour,
  transparent: true,
  opacity: 0,
  blending: AdditiveBlending,
  depthWrite: false,
})

function clonePart(parts: Object3D, name: string): Object3D {
  const source = parts.getObjectByName(name)
  const copy = source ? source.clone(true) : new Group()
  copy.position.set(0, 0, 0)
  copy.rotation.set(0, 0, 0)
  return copy
}

/** Builds the charger from the pad GLB and adds it to Percy's model root. */
export function createChargeArm(root: Object3D, parts: Object3D): ChargeArm {
  const group = new Group()
  group.name = 'pad_charger'
  group.position.set(pad.x, pad.y, pad.z)
  const well = clonePart(parts, 'pad_charger')
  const aim = new Group()
  aim.name = 'pad_charger_aim'
  const pin = clonePart(parts, 'pad_charger_pin')
  const plug = clonePart(parts, 'pad_charger_plug')
  const glow = new Mesh(new SphereGeometry(1, 12, 8), glowMaterial)
  glow.renderOrder = 3
  glow.visible = false
  const pulseGeometry = new SphereGeometry(tuning.pulseRadius, 8, 6)
  const pulses = Array.from({ length: tuning.pulseCount }, () => {
    const pulse = new Mesh(pulseGeometry, pulseMaterial)
    pulse.renderOrder = 3
    pulse.visible = false
    aim.add(pulse)
    return pulse
  })
  aim.add(pin)
  group.add(well, aim, plug, glow)
  root.add(group)
  const arm: ChargeArm = { group, well, aim, pin, plug, glow, pulses, shown: 0 }
  pose(arm, 0, 0)
  return arm
}

const port = new Vector3()
const up = new Vector3()
const localUp = new Vector3()
const aimDir = new Vector3()
const plugSeat = new Vector3()
const yAxis = new Vector3(0, 1, 0)
const targetQ = new Quaternion()
const plugQ = new Quaternion()
const restQ = new Quaternion()
const invGroup = new Matrix4()

/** Each frame: rise from the hub while linking, follow the link, and show power flowing when it does. */
export function animateChargeArm(arm: ChargeArm, root: Object3D, dt: number, time: number) {
  const open = roverLive.padShare >= 1
  arm.group.visible = open
  if (!open) {
    arm.shown = 0
    pose(arm, 0, time)
    return
  }
  const linking = roverLive.charging
  if (linking) {
    arm.shown = Math.max(roverLive.chargeLink, arm.shown - dt / tuning.retractSeconds)
  } else {
    arm.shown = Math.max(0, arm.shown - dt / tuning.retractSeconds)
  }
  pose(arm, arm.shown, time, root)
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/**
 * Where the pin has to point, and how long it has to be, to seat in a socket
 * at `port` relative to the well. Ginny can sit anywhere on the pad, so the
 * socket is often off to one side of the hub.
 */
export function chargerReach(
  port: { x: number; y: number; z: number },
  plugLength = tuning.plugLength,
  pinStowed = tuning.pinStowed,
): ChargeReach {
  const dist = Math.hypot(port.x, port.y, port.z)
  if (dist < 1e-6) return { dir: { x: 0, y: 1, z: 0 }, length: pinStowed }
  return {
    dir: { x: port.x / dist, y: port.y / dist, z: port.z / dist },
    length: Math.max(pinStowed, dist - plugLength),
  }
}

/** Ginny's belly socket in the charger group's local frame, and her up in that frame. */
function readPort(group: Group) {
  up.set(roverLive.panel.x - roverLive.craft.x, roverLive.panel.y - roverLive.craft.y, roverLive.panel.z - roverLive.craft.z)
  if (up.lengthSq() > 1e-6) up.normalize()
  else up.set(0, 1, 0)
  port
    .set(roverLive.craft.x, roverLive.craft.y, roverLive.craft.z)
    .addScaledVector(up, tuning.portHeight)
  group.worldToLocal(port)
  localUp.copy(up).transformDirection(invGroup.copy(group.matrixWorld).invert())
}

/**
 * The pin rises out of the well, then leans and telescopes to Ginny's belly.
 * Retracting runs it backwards.
 */
function pose(arm: ChargeArm, shown: number, time: number, root?: Object3D) {
  const rise = smooth(shown / tuning.riseShare)
  const seat = smooth((shown - tuning.riseShare) / (1 - tuning.riseShare))
  let reach: ChargeReach = { dir: { x: 0, y: 1, z: 0 }, length: tuning.portHeight - tuning.plugLength }
  if (root && shown > 0) {
    arm.group.updateWorldMatrix(true, false)
    readPort(arm.group)
    reach = chargerReach(port)
  }
  const risen = tuning.pinStowed + (Math.min(reach.length, tuning.portHeight - tuning.plugLength) - tuning.pinStowed) * rise
  const length = risen + (reach.length - risen) * seat
  targetQ.setFromUnitVectors(yAxis, aimDir.set(reach.dir.x, reach.dir.y, reach.dir.z))
  arm.aim.quaternion.copy(restQ).slerp(targetQ, seat)
  arm.pin.scale.y = Math.max(0.05, length / tuning.pinModel)
  arm.pin.position.y = 0

  // Plug rides the pin until the seat, then turns to meet the socket square-on.
  aimDir.set(0, length, 0).applyQuaternion(arm.aim.quaternion)
  const seatPort = root && shown > 0
  if (seatPort) {
    plugSeat.copy(port).addScaledVector(localUp, -tuning.plugLength)
    arm.plug.position.copy(aimDir).lerp(plugSeat, seat)
    plugQ.setFromUnitVectors(yAxis, localUp)
    arm.plug.quaternion.copy(arm.aim.quaternion).slerp(plugQ, seat)
  } else {
    arm.plug.position.copy(aimDir)
    arm.plug.quaternion.copy(arm.aim.quaternion)
  }
  showPower(arm, shown >= 1 ? roverLive.percyWatts : 0, length, time)
}

/**
 * Plugged in with Percy's power flowing: bright pulses run up the pin to Ginny
 * and the plug throbs. The charge lead and converter run them faster: the supercharge look.
 */
function showPower(arm: ChargeArm, watts: number, length: number, time: number) {
  const on = watts > 0
  arm.glow.visible = on
  for (const pulse of arm.pulses) pulse.visible = on
  if (!on) return
  const boost = watts / campaignTuning.percyChargeWatts
  const speed = tuning.pulseSpeed * (0.6 + 0.4 * boost)
  const count = arm.pulses.length
  const span = Math.max(0.02, length)
  arm.pulses.forEach((pulse, index) => {
    const along = (((time * speed) / span + index / count) % 1 + 1) % 1
    pulse.position.set(0, along * span, 0)
    pulse.scale.setScalar(0.7 + 0.6 * along)
  })
  const beat = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * tuning.glowHz * (0.7 + 0.3 * boost))
  arm.glow.position.copy(arm.plug.position).addScaledVector(localUp, tuning.plugLength)
  arm.glow.scale.setScalar(tuning.glowRadius * (0.8 + 0.4 * beat))
  ;(arm.glow.material as MeshBasicMaterial).opacity = 0.25 + 0.35 * beat
}
