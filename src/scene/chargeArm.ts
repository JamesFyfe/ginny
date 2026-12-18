import {
  AdditiveBlending,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import { campaignTuning } from '../config/campaign.ts'
import { roverChargeArmTuning as tuning } from '../config/rover.ts'
import { roverLive } from './roverRig.ts'

/**
 * Percy's charge arm (roverChargeArmTuning): a swivel post at the front of the deck
 * and a telescoping boom that docks on top of Ginny's mast. Its pose follows the
 * campaign's charge link (roverLive.chargeLink, 0 stowed .. 1 plugged in), so it is
 * seen to reach her exactly as Percy's power starts to flow. Unplugged, it pulls
 * back in and lies down along the deck.
 */
export type ChargeArm = {
  group: Group
  /** The inner post, scaled up as it telescopes. */
  riser: Mesh
  yaw: Group
  pitch: Group
  tubes: Mesh[]
  plug: Mesh
  glow: Mesh
  pulses: Mesh[]
  /** Shown pose, 0 stowed .. 1 plugged in. Follows the link up, retracts on its own down. */
  shown: number
  /** The last aim at Ginny's port, kept for the retract after she leaves. */
  aim: { yaw: number; pitch: number; length: number }
}

const stowLength = tuning.segmentLength
const maxLength = tuning.segmentLength + (tuning.segments - 1) * (tuning.segmentLength - tuning.overlap)

const tubeMaterial = new MeshStandardMaterial({ color: tuning.tubeColour, metalness: 0.75, roughness: 0.35 })
const plugMaterial = new MeshStandardMaterial({ color: tuning.plugColour, metalness: 0.8, roughness: 0.3 })
const postMaterial = new MeshStandardMaterial({ color: '#3a3936', metalness: 0.5, roughness: 0.55 })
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

/** A tube lying along +z from 0 to `length`. */
function tubeGeometry(radius: number, length: number): CylinderGeometry {
  const geometry = new CylinderGeometry(radius, radius, length, 10)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, 0, length / 2)
  return geometry
}

/** Builds the arm and adds it to Percy's model root (the rover's frame). */
export function createChargeArm(root: Object3D): ChargeArm {
  const group = new Group()
  group.name = 'charge_arm'
  group.position.set(tuning.mount.x, tuning.mount.y, tuning.mount.z)
  const post = new Mesh(new CylinderGeometry(tuning.postRadius, tuning.postRadius * 1.3, tuning.postHeight, 12), postMaterial)
  post.position.y = tuning.postHeight / 2
  // The inner post spans 0..1 in y and is stretched to the height it has risen to.
  const riserGeometry = new CylinderGeometry(tuning.postRadius * 0.6, tuning.postRadius * 0.6, 1, 10)
  riserGeometry.translate(0, 0.5, 0)
  const riser = new Mesh(riserGeometry, tubeMaterial)
  const yaw = new Group()
  yaw.position.y = tuning.postHeight
  const pitch = new Group()
  yaw.add(pitch)
  const hub = new Mesh(new SphereGeometry(tuning.postRadius * 0.9, 12, 8), postMaterial)
  pitch.add(hub)
  const segments: number = tuning.segments
  const tubes = Array.from({ length: segments }, (_, index) => {
    const share = segments > 1 ? index / (segments - 1) : 0
    const radius = tuning.radiusOuter + (tuning.radiusInner - tuning.radiusOuter) * share
    const tube = new Mesh(tubeGeometry(radius, tuning.segmentLength), tubeMaterial)
    pitch.add(tube)
    return tube
  })
  const plugGeometry = new CylinderGeometry(tuning.plugRadius * 0.7, tuning.plugRadius, tuning.plugLength, 10)
  plugGeometry.rotateX(Math.PI / 2)
  plugGeometry.translate(0, 0, tuning.plugLength / 2)
  const plug = new Mesh(plugGeometry, plugMaterial)
  pitch.add(plug)
  const glow = new Mesh(new SphereGeometry(1, 12, 8), glowMaterial)
  glow.renderOrder = 3
  glow.visible = false
  pitch.add(glow)
  const pulseGeometry = new SphereGeometry(tuning.pulseRadius, 8, 6)
  const pulses = Array.from({ length: tuning.pulseCount }, () => {
    const pulse = new Mesh(pulseGeometry, pulseMaterial)
    pulse.renderOrder = 3
    pulse.visible = false
    pitch.add(pulse)
    return pulse
  })
  group.add(post, riser, yaw)
  root.add(group)
  const arm: ChargeArm = {
    group,
    riser,
    yaw,
    pitch,
    tubes,
    plug,
    glow,
    pulses,
    shown: 0,
    aim: { yaw: tuning.stowYaw, pitch: tuning.stowPitch, length: stowLength },
  }
  pose(arm, 0, 0)
  return arm
}

const port = new Vector3()
const pivot = new Vector3()
const toPercy = new Vector3()
const up = new Vector3()

/** Each frame: aim at Ginny's port while linking, follow the link, and show power flowing when it does. */
export function animateChargeArm(arm: ChargeArm, root: Object3D, dt: number, time: number) {
  const linking = roverLive.charging
  if (linking) {
    aimAtPort(arm, root)
    // Up with the link exactly, so it is plugged in the moment power flows.
    arm.shown = Math.max(roverLive.chargeLink, arm.shown - dt / tuning.retractSeconds)
  } else {
    arm.shown = Math.max(0, arm.shown - dt / tuning.retractSeconds)
  }
  pose(arm, arm.shown, time)
}

/** Ginny's port in the rover's frame, as yaw, pitch and boom length from the pivot. */
function aimAtPort(arm: ChargeArm, root: Object3D) {
  root.updateWorldMatrix(true, false)
  arm.yaw.getWorldPosition(pivot)
  // Her up axis, from her feet to the panel, so the port tilts with her on a slope.
  up.set(roverLive.panel.x - roverLive.craft.x, roverLive.panel.y - roverLive.craft.y, roverLive.panel.z - roverLive.craft.z)
  if (up.lengthSq() > 1e-6) up.normalize()
  else up.set(0, 1, 0)
  // On top of her mast, nudged toward Percy's pivot.
  toPercy.set(pivot.x - roverLive.craft.x, 0, pivot.z - roverLive.craft.z)
  if (toPercy.lengthSq() > 1e-6) toPercy.normalize()
  port
    .set(roverLive.craft.x, roverLive.craft.y, roverLive.craft.z)
    .addScaledVector(up, tuning.portHeight)
    .addScaledVector(toPercy, tuning.portInset)
  root.worldToLocal(port)
  // From the pivot as it stands once the post is up.
  port.sub(arm.group.position)
  port.y -= tuning.postRaised
  const flat = Math.hypot(port.x, port.z)
  arm.aim.yaw = swingYaw(Math.atan2(port.x, port.z))
  arm.aim.pitch = Math.atan2(port.y, flat)
  arm.aim.length = Math.min(maxLength, Math.max(stowLength, port.length() - tuning.plugLength))
}

/**
 * The yaw to swing to, written so a straight sweep from the stowed yaw never passes
 * the mast: into the turn of the circle that starts just past the mast.
 */
function swingYaw(yaw: number): number {
  const twoPi = Math.PI * 2
  const from = tuning.mastYaw - twoPi
  return from + ((((yaw - from) % twoPi) + twoPi) % twoPi)
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/**
 * The post rises first, then the boom swings round level, high over the deck; last
 * it pitches down toward Ginny as it telescopes out. Retracting runs it backwards.
 */
function pose(arm: ChargeArm, shown: number, time: number) {
  const swingEnd = tuning.riseShare + tuning.swingShare
  const rise = smooth(shown / tuning.riseShare)
  const swing = smooth((shown - tuning.riseShare) / tuning.swingShare)
  const reach = smooth((shown - swingEnd) / (1 - swingEnd))
  const height = tuning.postHeight + (tuning.postRaised - tuning.postHeight) * rise
  arm.riser.scale.y = height
  arm.yaw.position.y = height
  arm.yaw.rotation.y = tuning.stowYaw + (arm.aim.yaw - tuning.stowYaw) * swing
  // Rotating +z about x by -pitch tips it up for a positive pitch.
  arm.pitch.rotation.x = -(tuning.stowPitch + (arm.aim.pitch - tuning.stowPitch) * reach)
  const length = stowLength + (arm.aim.length - stowLength) * reach
  const step = arm.tubes.length > 1 ? (length - tuning.segmentLength) / (arm.tubes.length - 1) : 0
  arm.tubes.forEach((tube, index) => {
    tube.position.z = index * step
  })
  arm.plug.position.z = length
  showPower(arm, shown >= 1 ? roverLive.percyWatts : 0, length, time)
}

/**
 * Plugged in with Percy's power flowing: bright pulses run down the boom to Ginny
 * and the plug throbs. Each Charge link runs them faster: the supercharge look.
 */
function showPower(arm: ChargeArm, watts: number, length: number, time: number) {
  const on = watts > 0
  arm.glow.visible = on
  for (const pulse of arm.pulses) pulse.visible = on
  if (!on) return
  const boost = watts / campaignTuning.percyChargeWatts
  const speed = tuning.pulseSpeed * (0.6 + 0.4 * boost)
  const count = arm.pulses.length
  arm.pulses.forEach((pulse, index) => {
    const along = (((time * speed) / length + index / count) % 1 + 1) % 1
    pulse.position.z = along * length
    // Each pulse swells as it nears the plug.
    pulse.scale.setScalar(0.7 + 0.6 * along)
  })
  const beat = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * tuning.glowHz * (0.7 + 0.3 * boost))
  arm.glow.position.z = length + tuning.plugLength
  arm.glow.scale.setScalar(tuning.glowRadius * (0.8 + 0.4 * beat))
  ;(arm.glow.material as MeshBasicMaterial).opacity = 0.25 + 0.35 * beat
}
