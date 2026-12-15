import { clamp, type Vec3 } from './vec.ts'

/** xyzw, matching three.js. */
export type Quat = {
  x: number
  y: number
  z: number
  w: number
}

export const identityQuat: Quat = { x: 0, y: 0, z: 0, w: 1 }

/** Hamilton product. `quatMul(a, b)` applies b first, then a. */
export function quatMul(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}

export function quatInv(q: Quat): Quat {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w }
}

export function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w)
  if (len < 1e-8) return identityQuat
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len }
}

export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const qv = quatMul(quatMul(q, { x: v.x, y: v.y, z: v.z, w: 0 }), quatInv(q))
  return { x: qv.x, y: qv.y, z: qv.z }
}

/**
 * three.js `Quaternion.setFromEuler` for order YXZ.
 * `pitch` is X, `yaw` is Y, `roll` is Z, matching `rotation.set(pitch, yaw, roll, 'YXZ')`.
 */
export function eulerToQuat(pitch: number, yaw: number, roll: number): Quat {
  const c1 = Math.cos(pitch / 2)
  const s1 = Math.sin(pitch / 2)
  const c2 = Math.cos(yaw / 2)
  const s2 = Math.sin(yaw / 2)
  const c3 = Math.cos(roll / 2)
  const s3 = Math.sin(roll / 2)
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
    w: c1 * c2 * c3 + s1 * s2 * s3,
  }
}

/**
 * three.js `Quaternion.setFromEuler` for order XYZ.
 * Rocks are placed with `rotation.set(tilt, yaw, roll)`, which uses this order.
 */
export function eulerXYZToQuat(x: number, y: number, z: number): Quat {
  const c1 = Math.cos(x / 2)
  const s1 = Math.sin(x / 2)
  const c2 = Math.cos(y / 2)
  const s2 = Math.sin(y / 2)
  const c3 = Math.cos(z / 2)
  const s3 = Math.sin(z / 2)
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  }
}

/** three.js `Euler.setFromQuaternion` for order YXZ. */
export function quatToEuler(q: Quat): { pitch: number; yaw: number; roll: number } {
  const { x, y, z, w } = quatNormalize(q)
  const m11 = 1 - 2 * (y * y + z * z)
  const m13 = 2 * (x * z + w * y)
  const m21 = 2 * (x * y + w * z)
  const m22 = 1 - 2 * (x * x + z * z)
  const m23 = 2 * (y * z - w * x)
  const m31 = 2 * (x * z - w * y)
  const m33 = 1 - 2 * (x * x + y * y)
  const pitch = Math.asin(-clamp(m23, -1, 1))
  if (Math.abs(m23) < 0.9999999) {
    return { pitch, yaw: Math.atan2(m13, m33), roll: Math.atan2(m21, m22) }
  }
  return { pitch, yaw: Math.atan2(-m31, m11), roll: 0 }
}

/** Local +X right, +Y up, −Z forward. Same frame as `bodyAxes`. */
export function axesFromQuat(q: Quat): { right: Vec3; up: Vec3; forward: Vec3 } {
  const { x, y, z, w } = q
  const m11 = 1 - 2 * (y * y + z * z)
  const m12 = 2 * (x * y - w * z)
  const m13 = 2 * (x * z + w * y)
  const m21 = 2 * (x * y + w * z)
  const m22 = 1 - 2 * (x * x + z * z)
  const m23 = 2 * (y * z - w * x)
  const m31 = 2 * (x * z - w * y)
  const m32 = 2 * (y * z + w * x)
  const m33 = 1 - 2 * (x * x + y * y)
  return {
    right: { x: m11, y: m21, z: m31 },
    up: { x: m12, y: m22, z: m32 },
    forward: { x: -m13, y: -m23, z: -m33 },
  }
}

export function integrateQuat(q: Quat, spin: Vec3, dt: number): Quat {
  const omega: Quat = { x: spin.x, y: spin.y, z: spin.z, w: 0 }
  const dq = quatMul(omega, q)
  return quatNormalize({
    x: q.x + dq.x * 0.5 * dt,
    y: q.y + dq.y * 0.5 * dt,
    z: q.z + dq.z * 0.5 * dt,
    w: q.w + dq.w * 0.5 * dt,
  })
}

/** World spin that takes `q0` to `q1` in `dt` seconds. */
export function spinBetween(q0: Quat, q1: Quat, dt: number): Vec3 {
  const step = Math.max(dt, 1e-6)
  const dq: Quat = {
    x: ((q1.x - q0.x) * 2) / step,
    y: ((q1.y - q0.y) * 2) / step,
    z: ((q1.z - q0.z) * 2) / step,
    w: ((q1.w - q0.w) * 2) / step,
  }
  const omega = quatMul(dq, quatInv(quatNormalize(q0)))
  return { x: omega.x, y: omega.y, z: omega.z }
}

export function localToWorld(origin: Vec3, orientation: Quat, local: Vec3): Vec3 {
  const rotated = quatRotate(orientation, local)
  return { x: origin.x + rotated.x, y: origin.y + rotated.y, z: origin.z + rotated.z }
}
