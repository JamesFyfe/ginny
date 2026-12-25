import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, Vector3 } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, float, mix, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { particleTuning } from '../config/particles.ts'
import { siteDustLook } from '../config/rotorWash.ts'
import type { FlightState } from '../game/flight.ts'
import { bodyAxes } from '../game/flight.ts'
import type { TerrainSampler } from '../game/terrain.ts'
import { airLight, lampOnDust } from './airLight.ts'
import { wisps } from './dustNoise.ts'
import { emitCount, emitParticle } from './particlePool.ts'

/**
 * The dust Ginny's downwash lifts. The air comes down through the rotor, meets the ground
 * where the disc points, and spreads: a thin sheet races outward along the surface in
 * streaks (one small mesh draped over the ground), then slows, curls up and rolls off as
 * low puffs (particlePool.ts) that the wind carries away.
 */
const wash = particleTuning.rotorWash
const spokes = 28
const rings = 6
/** Metres the streaks have run, wrapped where their pattern repeats. */
const runWrap = 24

function drape(): BufferGeometry {
  const geometry = new BufferGeometry()
  const points = (spokes + 1) * (rings + 1)
  const positions = new BufferAttribute(new Float32Array(points * 3), 3)
  positions.setUsage(DynamicDrawUsage)
  // Turn round the middle, 0..1, and distance out, 0..1.
  const polar = new Float32Array(points * 2)
  const index: number[] = []
  for (let i = 0; i <= spokes; i += 1) {
    for (let j = 0; j <= rings; j += 1) {
      const v = i * (rings + 1) + j
      polar[v * 2] = i / spokes
      polar[v * 2 + 1] = j / rings
      if (i < spokes && j < rings) index.push(v, v + 1, v + rings + 1, v + 1, v + rings + 2, v + rings + 1)
    }
  }
  geometry.setAttribute('position', positions)
  geometry.setAttribute('polar', new BufferAttribute(polar, 2))
  geometry.setIndex(index)
  return geometry
}

export type RotorWash = {
  mesh: Mesh
  /** `clearing`: how fast she is clearing dust for a mission, 0..1 (game/rotorWash.ts). Loose dust lifts from higher up, and more of it. */
  update: (state: FlightState, terrain: TerrainSampler, dt: number, clearing?: number) => void
  dispose: () => void
}

export function createRotorWash(): RotorWash {
  const geometry = drape()
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  const run = uniform(0)
  const strength = uniform(0)
  const radius = uniform(1)
  const { dust } = particleTuning
  const polar = attribute<'vec2'>('polar', 'vec2')
  const metres = polar.y.mul(radius)
  // Long streaks along the flow, slightly swirled by the rotor, over broader surges.
  const turn = polar.x.add(polar.y.mul(0.05))
  const streaks = texture(wisps, vec2(turn.mul(2), metres.sub(run).div(12))).r
  const threads = texture(wisps, vec2(turn.mul(5), metres.sub(run.mul(1.5)).div(12))).g
  const surges = texture(wisps, vec2(turn, metres.sub(run.mul(0.5)).div(6))).g
  const flow = streaks.mul(0.45).add(threads.mul(0.2)).add(surges.mul(0.45))
  // Nothing right under the hub, thickest where the flow speeds up, thinning as it spreads.
  const ring = smoothstep(0.04, 0.26, polar.y).mul(float(1).sub(smoothstep(0.38, 1, polar.y)))
  material.colorNode = vec3(dust.r, dust.g, dust.b).mul(mix(0.8, 1.08, streaks)).mul(airLight.sky.mul(airLight.puffs).add(lampOnDust(positionWorld)))
  material.opacityNode = smoothstep(0.4, 0.78, flow).mul(ring).mul(strength).mul(wash.sheet.alpha)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1.9
  mesh.visible = false
  const carry = { value: 0 }
  const down = new Vector3()

  return {
    mesh,
    update(state, terrain, dt, clearing = 0) {
      const { x, y, z } = state.position
      const agl = Math.max(0, y - terrain.height(x, z))
      const near = 1 - agl / wash.height
      const plain = state.crashed || near <= 0 || state.rotorSpeed <= 0.15 ? 0 : state.rotorSpeed * state.rotorSpeed * near
      const { least, most } = siteDustLook.wash
      const amount = clearing > 0 && !state.crashed ? Math.max(plain, least + (most - least) * clearing) : plain
      const rate = wash.rate * amount * (clearing > 0 ? siteDustLook.puffs : 1)
      strength.value = amount
      mesh.visible = amount > 0.02
      if (amount <= 0) return
      run.value = (run.value + wash.sheet.speed * (0.5 + 0.5 * amount) * dt) % runWrap
      radius.value = wash.sheet.radius * (0.55 + 0.45 * amount)

      // Tilted, the wash lands behind her and runs out faster that way.
      const up = bodyAxes(state.pitch, state.roll, state.yaw).up
      down.set(-up.x, 0, -up.z).divideScalar(Math.max(0.5, up.y))
      const cx = x + down.x * agl
      const cz = z + down.z * agl

      if (mesh.visible) {
        const spots = geometry.getAttribute('position') as BufferAttribute
        for (let i = 0; i < spokes; i += 1) {
          const angle = (i / spokes) * Math.PI * 2
          const cos = Math.cos(angle)
          const sin = Math.sin(angle)
          const reach = radius.value * (1 + Math.max(-0.35, (cos * down.x + sin * down.z) * 1.2))
          for (let j = 0; j <= rings; j += 1) {
            const r = (j / rings) * reach
            const px = cx + cos * r
            const pz = cz + sin * r
            spots.setXYZ(i * (rings + 1) + j, px, terrain.height(px, pz) + wash.sheet.lift, pz)
          }
        }
        for (let j = 0; j <= rings; j += 1) spots.setXYZ(spokes * (rings + 1) + j, spots.getX(j), spots.getY(j), spots.getZ(j))
        spots.needsUpdate = true
      }

      for (let i = emitCount(rate, dt, carry); i > 0; i -= 1) {
        const angle = Math.random() * Math.PI * 2
        const ring = wash.ring + Math.random() * wash.ringSpread
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const px = cx + cos * ring
        const pz = cz + sin * ring
        const speed = (wash.speed + Math.random() * wash.speedSpread) * (0.35 + 0.65 * amount)
        const shade = 0.88 + Math.random() * 0.2
        const size = wash.size * (0.6 + Math.random() * 0.8)
        emitParticle({
          x: px,
          y: terrain.height(px, pz) + size * wash.flat * 0.35,
          z: pz,
          vx: cos * speed + down.x * speed * 0.8,
          vy: wash.lift * (0.3 + Math.random()),
          vz: sin * speed + down.z * speed * 0.8,
          life: wash.life + Math.random() * wash.lifeSpread,
          size,
          grow: wash.grow,
          r: dust.r * shade,
          g: dust.g * shade,
          b: dust.b * shade,
          alpha: wash.alpha * (0.45 + 0.55 * amount) * (0.6 + 0.4 * Math.random()),
          drag: wash.drag,
          rise: wash.rise,
          dusty: true,
          flat: wash.flat,
        })
      }
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
