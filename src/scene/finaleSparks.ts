import type { FlightState } from '../game/flight.ts'
import { emitParticle } from './particlePool.ts'

let owed = 0

/** Sparks and a little smoke off Ginny as her power fails. `rate`: about 1 at the worst of it. */
export function finaleSparks({ position, velocity }: Pick<FlightState, 'position' | 'velocity'>, dt: number, rate: number) {
  // In bursts, not a steady fountain.
  owed += dt * 170 * rate * (Math.random() < 0.3 ? 2.6 : 0.3)
  while (owed >= 1) {
    owed -= 1
    const angle = Math.random() * Math.PI * 2
    const speed = 0.8 + Math.random() * 3.2
    const hot = Math.random()
    emitParticle({
      x: position.x + (Math.random() - 0.5) * 0.2,
      y: position.y + 0.25 + Math.random() * 0.3,
      z: position.z + (Math.random() - 0.5) * 0.2,
      vx: velocity.x + Math.cos(angle) * speed,
      vy: velocity.y + 0.4 + Math.random() * 2.4,
      vz: velocity.z + Math.sin(angle) * speed,
      life: 0.25 + Math.random() * 0.55,
      size: 0.03 + Math.random() * 0.05,
      grow: -0.7,
      alpha: 1,
      drag: 1.4,
      rise: -3.7,
      // White hot, orange, and now and then a green one.
      ...(hot < 0.2 ? { r: 0.8, g: 3, b: 1.6 } : hot < 0.6 ? { r: 3, g: 2.7, b: 2.1 } : { r: 3, g: 1.5, b: 0.4 }),
      glows: true,
    })
    // Now and then the arc itself, for a frame or two.
    if (Math.random() < 0.05) emitParticle({
      x: position.x + (Math.random() - 0.5) * 0.25, y: position.y + 0.3, z: position.z + (Math.random() - 0.5) * 0.25,
      vx: velocity.x, vy: velocity.y, vz: velocity.z,
      life: 0.09, size: 0.22 + Math.random() * 0.25, grow: 0.3, alpha: 0.32, drag: 0, rise: 0, r: 1.8, g: 2.4, b: 2.6, glows: true,
    })
    if (Math.random() < 0.09) emitParticle({
      x: position.x, y: position.y + 0.35, z: position.z,
      vx: velocity.x * 0.6, vy: velocity.y * 0.6 + 0.5, vz: velocity.z * 0.6,
      life: 1.6, size: 0.12, grow: 0.5, alpha: 0.22, drag: 1.5, rise: 0.4, r: 0.12, g: 0.11, b: 0.11,
    })
  }
}
