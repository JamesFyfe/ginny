/** Simple shapes for what hangs on the winch, folded on the line and standing where it was set. */
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import type { CargoKind } from '../game/workSteps.ts'

/** Height of each folded load, bottom to the ring the hook holds, m. */
export const foldedHeight: Record<CargoKind, number> = { marker: 0.24, station: 0.3, probe: 0.34, ear: 0.26 }

type Shapes = ReturnType<typeof makeShapes>
let made: Shapes | null = null

/** Made on first use and kept: every marker shares them, as Ginny's fitted parts share theirs. */
function shapes(): Shapes {
  return (made ??= makeShapes())
}

function makeShapes() {
  return {
    disc: new CylinderGeometry(1, 1.1, 1, 14),
    rod: new CylinderGeometry(1, 1, 1, 8),
    box: new BoxGeometry(1, 1, 1),
    ball: new SphereGeometry(1, 12, 9),
    tip: new CylinderGeometry(1, 0.15, 1, 10),
    ring: new TorusGeometry(1, 0.12, 6, 16),
    metal: new MeshStandardMaterial({ color: '#b9bec4', metalness: 0.7, roughness: 0.35 }),
    dark: new MeshStandardMaterial({ color: '#2b2d31', metalness: 0.4, roughness: 0.6 }),
    white: new MeshStandardMaterial({ color: '#e6e2d8', metalness: 0.1, roughness: 0.55 }),
    gold: new MeshStandardMaterial({ color: '#c9a24a', metalness: 0.6, roughness: 0.35 }),
    // A reflector catches any light there is, so a marker can be found from the air.
    reflector: new MeshStandardMaterial({ color: '#ff7a2e', emissive: '#ff6a1e', emissiveIntensity: 0.55, metalness: 0.1, roughness: 0.3 }),
    // The probe's own lamp: it is used at night, metres under Ginny.
    lamp: new MeshStandardMaterial({ color: '#ffd9a8', emissive: '#ffb45e', emissiveIntensity: 5, roughness: 0.4 }),
    foam: new MeshStandardMaterial({ color: '#4a4d55', roughness: 1 }),
  }
}

type Place = { at: [number, number, number]; size: [number, number, number]; turn?: [number, number, number] }

function add(group: Group, geometry: BufferGeometry, material: Material, { at, size, turn }: Place) {
  const mesh = new Mesh(geometry, material)
  mesh.position.set(...at)
  mesh.scale.set(...size)
  if (turn) mesh.rotation.set(...turn)
  mesh.castShadow = true
  group.add(mesh)
}

/** Three legs from a hub at `top`, their feet `out` from the middle. */
function legs(group: Group, top: number, out: number, width: number) {
  const { rod, metal } = shapes()
  const length = Math.hypot(top, out)
  for (let i = 0; i < 3; i += 1) {
    const leg = new Group()
    leg.rotation.y = (i * Math.PI * 2) / 3
    add(leg, rod, metal, { at: [0, top / 2, out / 2], size: [width, length, width], turn: [-Math.atan2(out, top), 0, 0] })
    group.add(leg)
  }
}

/** One unit of cargo, its bottom at the origin. `stood`: unfolded on the ground. */
export function cargoModel(kind: CargoKind, stood: boolean): Group {
  const s = shapes()
  const group = new Group()
  switch (kind) {
    case 'marker': {
      const pole = stood ? 0.9 : foldedHeight.marker
      add(group, s.disc, s.dark, { at: [0, 0.015, 0], size: [0.07, 0.03, 0.07] })
      add(group, s.rod, s.metal, { at: [0, pole / 2, 0], size: [0.006, pole, 0.006] })
      add(group, s.box, s.reflector, { at: [0, pole - 0.05, 0], size: [0.1, 0.1, 0.008] })
      add(group, s.box, s.reflector, { at: [0, pole - 0.05, 0], size: [0.008, 0.1, 0.1] })
      break
    }
    case 'station': {
      const lift = stood ? 0.16 : 0.05
      legs(group, lift + 0.06, stood ? 0.2 : 0.05, 0.007)
      add(group, s.box, s.gold, { at: [0, lift + 0.06, 0], size: [0.12, 0.08, 0.12] })
      add(group, s.box, s.dark, { at: [0, lift + 0.105, 0], size: [0.15, 0.006, 0.15] })
      const mast = stood ? 0.24 : 0.12
      add(group, s.rod, s.metal, { at: [0, lift + 0.1 + mast / 2, 0], size: [0.006, mast, 0.006] })
      add(group, s.ball, s.white, { at: [0.045, lift + 0.15, 0.03], size: [0.018, 0.018, 0.018] })
      // The hoop the hook goes through.
      add(group, s.ring, s.reflector, { at: [0, lift + 0.1 + mast, 0], size: [0.045, 0.045, 0.045] })
      break
    }
    case 'probe':
      add(group, s.tip, s.dark, { at: [0, 0.03, 0], size: [0.018, 0.06, 0.018] })
      add(group, s.rod, s.white, { at: [0, 0.18, 0], size: [0.018, 0.24, 0.018] })
      add(group, s.rod, s.reflector, { at: [0, 0.1, 0], size: [0.0195, 0.02, 0.0195] })
      add(group, s.rod, s.reflector, { at: [0, 0.26, 0], size: [0.0195, 0.02, 0.0195] })
      add(group, s.ball, s.lamp, { at: [0, 0.3, 0], size: [0.032, 0.032, 0.032] })
      add(group, s.rod, s.metal, { at: [0, 0.32, 0], size: [0.006, 0.04, 0.006] })
      break
    case 'ear': {
      const hub = stood ? 0.3 : 0.18
      legs(group, hub, stood ? 0.2 : 0.035, 0.005)
      add(group, s.disc, s.dark, { at: [0, hub, 0], size: [0.022, 0.025, 0.022] })
      add(group, s.ball, s.foam, { at: [0, hub + 0.05, 0], size: [0.036, 0.042, 0.036] })
      add(group, s.rod, s.reflector, { at: [0, hub + 0.012, 0], size: [0.024, 0.008, 0.024] })
      break
    }
  }
  return group
}

/** Everything on the hook: one load, or the bundle of what is left. */
export function hangingModel(kind: CargoKind, left: number): Group {
  const group = new Group()
  for (let i = 0; i < left; i += 1) {
    const unit = cargoModel(kind, false)
    if (left > 1) unit.position.set(Math.cos((i * Math.PI * 2) / left) * 0.07, 0, Math.sin((i * Math.PI * 2) / left) * 0.07)
    group.add(unit)
  }
  return group
}

export function hookModel(): Group {
  const { ring, rod, metal } = shapes()
  const group = new Group()
  add(group, ring, metal, { at: [0, 0.022, 0], size: [0.018, 0.022, 0.018] })
  add(group, rod, metal, { at: [0, 0.055, 0], size: [0.007, 0.03, 0.007] })
  return group
}
