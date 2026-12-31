import { BufferAttribute, BufferGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, TorusGeometry, Vector2, CylinderGeometry, type Material } from 'three'
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { attribute, cameraViewMatrix, float, mix, normalWorldGeometry, positionGeometry, positionWorld, sin, smoothstep, time, uniform, vec3 } from 'three/tsl'
import { skinTexture } from '../caveTexture.ts'
import { skinLayer } from '../basalt.ts'

/**
 * The place under the vent: grown as much as built, dark and wet looking, with green light running
 * in its seams. Nobody who lives there is ever shown, not even by a shadow.
 */
export const shipGlow = uniform(1)
const skin = skinTexture()

/** `glow`: which parts shine, 0..1 for each corner. Without it the whole thing is plain dark shell. */
export function shell({ glow = false, moving = false, fine = 2.4, pale = 0 } = {}) {
  const material = new MeshStandardNodeMaterial()
  // On something that moves, the texture has to move with it.
  const p = (moving ? positionGeometry : positionWorld) as Node<'vec3'>
  const n = normalWorldGeometry
  const weights = n.abs().pow(4)
  const facing = weights.div(weights.x.add(weights.y).add(weights.z))
  const near = skinLayer(skin, p, facing, fine)
  const wide = skinLayer(skin, p, facing, fine * 0.27)
  const height = near.height.mul(0.45).add(wide.height.mul(0.55))
  const base = mix(vec3(0.03, 0.036, 0.042), vec3(0.17, 0.185, 0.19), float(pale))
  material.colorNode = base.mul(height.mul(1.3).add(0.35))
  material.roughnessNode = mix(float(0.5), float(0.2), smoothstep(0.35, 0.7, height))
  material.metalness = 0.55
  material.normalNode = n.sub(near.slope.mul(0.16).add(wide.slope.mul(0.2))).normalize().transformDirection(cameraViewMatrix)
  if (glow) {
    const shine = attribute('glow', 'float') as Node<'float'>
    const run = sin(positionWorld.z.mul(1.4).add(positionWorld.y.mul(2)).sub(time.mul(3.4))).mul(0.5).add(0.5)
    material.emissiveNode = vec3(0.1, 1, 0.5).mul(shine).mul(run.mul(0.45).add(0.55)).mul(shipGlow)
  }
  return material
}

export function lamp(r: number, g: number, b: number) {
  const material = new MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff })
  material.emissive.setRGB(r, g, b)
  return material
}

/** The light past a doorway: brightest in the middle, with nothing to be made out in it. */
export function doorLight() {
  const material = new MeshBasicNodeMaterial({ fog: false })
  const out = positionGeometry.xz.length().div(2.6)
  material.colorNode = mix(vec3(1.5, 1.9, 1.75), vec3(0.06, 0.5, 0.3), smoothstep(0, 0.62, out))
  return material
}

type Swept = { rings: number; corners: number; at: (ring: number, corner: number) => { x: number; y: number; z: number; glow?: number } }

/** A tube or dome from a grid of points, seen from inside. */
export function swept({ rings, corners, at }: Swept): BufferGeometry {
  const positions = new Float32Array(rings * (corners + 1) * 3)
  const glow = new Float32Array(rings * (corners + 1))
  const indices: number[] = []
  for (let i = 0; i < rings; i += 1) {
    for (let k = 0; k <= corners; k += 1) {
      const v = i * (corners + 1) + k
      const point = at(i, k % corners)
      positions.set([point.x, point.y, point.z], v * 3)
      glow[v] = point.glow ?? 0
      if (i === rings - 1 || k === corners) continue
      const a = v, b = v + 1, c = v + corners + 1, d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('glow', new BufferAttribute(glow, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export const hallway = { length: 34, bay: 2.1, width: 1.75, height: 3.1 } as const

/** A tall ribbed passage like the inside of a throat, with light between every other pair of ribs. */
export function buildHallway(): Group {
  const group = new Group()
  const { length, bay, width, height } = hallway
  const step = 0.075
  const rings = Math.round(length / step) + 1
  const corners = 96
  const geometry = swept({
    rings,
    corners,
    at(ring, corner) {
      const z = -ring * step
      const angle = (corner / corners) * Math.PI * 2
      const c = Math.cos(angle), s = Math.sin(angle)
      // A pointed arch: broad low down, drawn in to a keel overhead. The floor is flat.
      const arch = s > 0 ? 1 - 0.34 * s ** 3 : 1
      const along = (((-z) % bay) + bay) % bay / bay
      const rib = smooth(0.0, 0.09, along) * (1 - smooth(0.24, 0.36, along))
      const small = 0.5 + 0.5 * Math.sin(along * Math.PI * 2 * 5)
      const inset = rib * 0.34 + (1 - rib) * small * 0.035
      const lit = (1 - rib) * Math.exp(-(((along - 0.68) / 0.045) ** 2)) * (s > -0.25 ? 1 : 0)
      const even = Math.floor(-z / bay) % 2 === 0 ? 1 : 0.12
      let x = c * (width - inset) * arch
      let y = height * 0.42 + s * (height * 0.58 - inset)
      const floor = -0.02 + 0.03 * smooth(0.45, 0.5, along) * (1 - smooth(0.5, 0.55, along))
      let glow = lit * even * 1.6
      if (y < floor + 0.12) {
        // Channels along the foot of each wall carry a line of light the whole way.
        const edge = Math.exp(-(((Math.abs(x) - 1.02) / 0.045) ** 2))
        y = Math.max(y, floor - edge * 0.05)
        if (y < floor + 0.1) y = floor - edge * 0.05
        glow = edge * 1.4
      }
      x += 0.02 * Math.sin(z * 3.1 + corner)
      return { x, y, z, glow }
    },
  })
  const walls = new Mesh(geometry, shell({ glow: true }))
  walls.receiveShadow = true
  group.add(walls)
  // Pipes that wander along the walls, like veins under skin.
  const pipe = shell({ fine: 5 })
  for (let k = 0; k < 6; k += 1) {
    const side = k % 2 ? 1 : -1
    const high = 0.75 + Math.floor(k / 2) * 0.62
    const tube = swept({
      rings: 240,
      corners: 10,
      at(ring, corner) {
        const z = (-ring / 239) * length
        const a = (corner / 10) * Math.PI * 2
        const r = 0.05 + 0.014 * Math.sin(z * 6 + k)
        const y = high + 0.12 * Math.sin(z * 0.8 + k * 2)
        const lean = Math.sqrt(Math.max(0, 1 - ((y - 1.3) / 2.1) ** 2))
        return { x: side * (1.2 * lean + 0.05 * Math.sin(z * 1.7 + k)) + Math.cos(a) * -r, y: y + Math.sin(a) * r, z }
      },
    })
    group.add(new Mesh(tube, pipe))
  }
  // The door at the end: petals that draw back.
  const door = new Group()
  door.name = 'door'
  const petal = shell({ fine: 3, pale: 0.25 })
  for (let k = 0; k < 8; k += 1) {
    const holder = new Group()
    holder.rotation.z = (k / 8) * Math.PI * 2
    const blade = new Mesh(wedge(2.3, Math.PI / 8 + 0.03), petal)
    blade.name = 'petal'
    holder.add(blade)
    door.add(holder)
  }
  door.position.set(0, 1.35, -length + 0.4)
  group.add(door)
  const beyond = new Mesh(new CylinderGeometry(2.6, 2.6, 0.05, 40), doorLight())
  beyond.rotation.x = Math.PI / 2
  beyond.position.set(0, 1.35, -length - 1.2)
  beyond.name = 'beyond'
  group.add(beyond)
  return group
}

/** One petal of the door: a thick, slightly bowed wedge with its tip at the middle. */
function wedge(radius: number, half: number): BufferGeometry {
  const steps = 12
  return swept({
    rings: steps + 1,
    corners: 24,
    at(ring, corner) {
      const r = 0.02 + (radius * ring) / steps
      const u = corner / 24
      const across = u < 0.5 ? u * 4 - 1 : 3 - u * 4
      const front = u < 0.5 ? 1 : -1
      const a = across * half
      return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: front * (0.05 + 0.05 * (1 - across * across)) * (0.5 + ring / steps) }
    },
  })
}

export const room = { radius: 5.2, height: 4.4, bed: 0.92 } as const

/** A domed chamber with a bed in the middle, under a ring of light. */
export function buildRoom(): Group {
  const group = new Group()
  const { radius, height } = room
  const corners = 160
  const rings = 90
  const dome = swept({
    rings,
    corners,
    at(ring, corner) {
      const t = ring / (rings - 1)
      const angle = (corner / corners) * Math.PI * 2
      const wave = Math.abs(((angle / (Math.PI * 2)) * 12) % 1 - 0.5) * 2
      const rib = 1 - smooth(0.12, 0.3, wave)
      const up = Math.sin(t * Math.PI * 0.5)
      const r = radius * Math.cos(t * Math.PI * 0.5) ** 0.7
      const inset = rib * 0.42 * (1 - 0.6 * t)
      const band = Math.exp(-(((t - 0.3) / 0.012) ** 2)) + 0.8 * Math.exp(-(((t - 0.56) / 0.01) ** 2))
      const seam = Math.exp(-(((wave - 0.42) / 0.05) ** 2)) * smooth(0.02, 0.1, t) * (1 - smooth(0.6, 0.85, t)) * 0.8
      const rr = Math.max(0.05, r - inset)
      return { x: Math.cos(angle) * rr, y: height * up, z: -Math.sin(angle) * rr, glow: (band * (1 - rib) + seam * (1 - rib)) * 0.8 }
    },
  })
  const wall = new Mesh(dome, shell({ glow: true, fine: 1.7 }))
  wall.receiveShadow = true
  group.add(wall)
  const floor = swept({
    rings: 60,
    corners: 96,
    at(ring, corner) {
      const r = 0.02 + (ring / 59) * (radius + 0.1)
      const a = (corner / 96) * Math.PI * 2
      const groove = Math.exp(-(((r - 1.75) / 0.03) ** 2)) + Math.exp(-(((r - 3.4) / 0.04) ** 2))
      return { x: Math.cos(a) * r, y: -groove * 0.04, z: Math.sin(a) * r, glow: groove * 0.7 }
    },
  })
  const ground = new Mesh(floor, shell({ glow: true, fine: 1.4 }))
  ground.receiveShadow = true
  group.add(ground)
  group.add(buildBed(), buildLamps())
  return group
}

/** A smooth slab on a single stem, hollowed a little, with light under its lip. */
function buildBed(): Group {
  const bed = new Group()
  const profile: [number, number, number][] = [
    // How far out as a share of the full size, height, glow.
    [0.02, 0, 0], [0.5, 0.0, 0], [0.8, 0.012, 0], [0.9, 0.04, 0], [0.955, 0.055, 0], [0.985, 0.045, 0], [1, 0.015, 0], [1, -0.02, 0.2],
    [0.985, -0.045, 1.1], [0.96, -0.055, 1.1], [0.93, -0.08, 0.1], [0.72, -0.15, 0], [0.4, -0.24, 0], [0.24, -0.36, 0], [0.19, -0.55, 0], [0.22, -0.74, 0], [0.4, -0.9, 0],
  ]
  const corners = 80
  const slab = swept({
    rings: profile.length,
    corners,
    at(ring, corner) {
      const [out, y, glow] = profile[ring]
      const a = (corner / corners) * Math.PI * 2
      // A rounded oblong: 1.25 m wide and 2.3 m long.
      const c = Math.cos(a), s = Math.sin(a)
      const round = (Math.abs(c) ** 3.2 + Math.abs(s) ** 3.2) ** (-1 / 3.2)
      const long = out < 0.45 && y < -0.2 ? 0.8 : 1.15
      return { x: c * round * out * 0.66, y, z: s * round * out * long, glow }
    },
  })
  const top = new Mesh(slab, shell({ glow: true, fine: 1.2, pale: 0.55 }))
  top.castShadow = top.receiveShadow = true
  bed.add(top)
  bed.position.y = room.bed
  return bed
}

/** The operating light: a ring overhead, round the shaft the big probe comes down. */
function buildLamps(): Group {
  const lamps = new Group()
  const housing = new Mesh(new TorusGeometry(1.12, 0.13, 20, 80), shell({ fine: 4, pale: 0.2 }))
  const light = new Mesh(new TorusGeometry(1.12, 0.045, 12, 80), lamp(1.7, 2.1, 2.0))
  light.position.y = -0.115
  light.name = 'ring'
  housing.rotation.x = light.rotation.x = Math.PI / 2
  const shaft = new Mesh(
    new LatheGeometry([[0.62, 0.9], [0.62, 0.25], [0.7, 0.12], [0.86, 0.06], [0.9, 0], [0.8, -0.04], [0.6, 0], [0.55, 0.15], [0.55, 0.9]].map(([x, y]) => new Vector2(x, y)), 48),
    shell({ fine: 3 }),
  )
  shaft.position.y = 0.12
  lamps.add(housing, light, shaft)
  const strut = shell({ fine: 5 })
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * Math.PI * 2
    const bar = new Mesh(new CylinderGeometry(0.03, 0.045, 0.95, 10), strut)
    bar.position.set(Math.cos(a) * 1.12, 0.45, Math.sin(a) * 1.12)
    lamps.add(bar)
  }
  lamps.position.y = 3.15
  return lamps
}

export function disposeAll(root: Group) {
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    child.geometry.dispose()
    for (const material of [child.material].flat() as Material[]) material.dispose()
  })
}
