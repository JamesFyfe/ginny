import { useGLTF } from '@react-three/drei'
import { AdditiveBlending, Color, CylinderGeometry, FrontSide, Group, InstancedMesh, type Material, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector3 } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { materialOpacity, normalView, positionViewDirection, time, uv } from 'three/tsl'
import { shadowLayers } from '../config/graphics.ts'
import { bridlePoints, landingLook } from '../config/landing.ts'
import { modelFiles, modelUrl } from '../config/models.ts'
import { physics } from '../config/tuning.ts'
import type { LandingPose } from '../game/landing.ts'
import { createRope, stepRope, type Rope } from '../game/rope.ts'
import { markCraftShadows } from './craftShadows.ts'
import { softGlow } from './glow.ts'
import { materialsByName } from './materialsByName.ts'

const skycraneUrl = modelUrl(modelFiles.skycrane)
const perseveranceUrl = modelUrl(modelFiles.perseverance)

/** Pieces the coiled cable is drawn in. */
const cablePieces = 170
/** Joints of a cut bridle. */
const ropePieces = 14

export type Skycrane = {
  /** The stage. Its origin is where the bridles leave it. */
  group: Group
  /** The bridles and the cable, in world space. */
  lines: Group
  show: (visible: boolean) => void
  update: (pose: LandingPose, percy: Object3D, seconds: number, dt: number) => void
  dispose: () => void
}

/** The skycrane's parts from the model (scripts/generate-skycrane.py), in Percy's paints, or loading. Only a new game asks for it. */
export function useSkycraneModel(): { stage: Object3D; paints: Object3D } {
  const { scene: stage } = useGLTF(skycraneUrl)
  const { scene: paints } = useGLTF(perseveranceUrl)
  return { stage, paints }
}

export function loadSkycrane() {
  useGLTF.preload(skycraneUrl)
}

const up = new Vector3(0, 1, 0)
const right = new Vector3(1, 0, 0)
const from = new Vector3()
const to = new Vector3()
const point = new Vector3()
const before = new Vector3()
const along = new Vector3()
const side = new Vector3()
const across = new Vector3()
const dummy = new Object3D()

/** An engine's exhaust: barely there, as hydrazine's is, brightest at the throat and gone by its end. */
function plumeMaterial(colour: string, falloff: number): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ color: colour, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: FrontSide })
  material.toneMapped = false
  material.fog = false
  const facing = normalView.dot(positionViewDirection).clamp(0, 1)
  // It ripples as it goes down.
  const ripple = uv().y.mul(38).add(time.mul(60)).sin().mul(0.12).add(0.88)
  material.opacityNode = materialOpacity.mul(uv().y.pow(falloff)).mul(facing.mul(facing)).mul(ripple)
  return material
}

export function createSkycrane(source: Object3D, paintedLike: Object3D): Skycrane {
  const group = new Group()
  group.name = 'skycrane'
  const stage = source.clone(true)
  const paints = materialsByName(paintedLike)
  stage.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const paint = paints.get((child.material as Material).name)
    // The stage has no texture coordinates. Its foil is creased in the model instead, in its own paint.
    if (paint && !(paint as MeshStandardMaterial).normalMap) child.material = paint
  })
  group.add(stage)

  const { plume, bridle, cable } = landingLook
  const plumeGeometry = new CylinderGeometry(plume.throat, plume.mouth, plume.length, 24, 1, true).translate(0, -plume.length / 2, 0)
  const coreGeometry = new CylinderGeometry(plume.throat * 0.9, plume.throat * 0.35, plume.length * 0.32, 20, 1, true).translate(0, -plume.length * 0.16, 0)
  const glowGeometry = new SphereGeometry(plume.throat * 1.5, 16, 12)
  /** The engines that hover, and the ones that only brake and climb. */
  const banks = [0, 1].map(() => ({ plume: plumeMaterial(plume.colour, 1.7), core: plumeMaterial(plume.core, 0.8), glow: softGlow(plume.colour) }))
  for (let index = 0; index < 8; index += 1) {
    const mouth = stage.getObjectByName(`engine_${index}`)
    if (!mouth) continue
    const bank = banks[index % 2]
    for (const [geometry, material] of [
      [plumeGeometry, bank.plume],
      [coreGeometry, bank.core],
      [glowGeometry, bank.glow],
    ] as const) {
      const mesh = new Mesh(geometry, material)
      mesh.renderOrder = 3
      mouth.add(mesh)
    }
  }
  markCraftShadows(group, shadowLayers.percy)

  const lines = new Group()
  const bridleGeometry = new CylinderGeometry(bridle.radius, bridle.radius, 1, 6)
  const cableGeometry = new CylinderGeometry(cable.radius, cable.radius, 1, 5)
  const bridleMaterial = new MeshStandardMaterial({ color: bridle.colour, roughness: 0.8 })
  const cableMaterial = new MeshStandardMaterial({ roughness: 0.85 })
  const bridles = bridlePoints.stage.map(() => new InstancedMesh(bridleGeometry, bridleMaterial, ropePieces * 3))
  const cord = new InstancedMesh(cableGeometry, cableMaterial, cablePieces)
  const cloth = new Color(cable.colour)
  const band = new Color(cable.band)
  for (let i = 0; i < cablePieces; i += 1) cord.setColorAt(i, i % cable.bandEvery === 0 ? band : cloth)
  for (const mesh of [...bridles, cord]) {
    mesh.frustumCulled = false
    lines.add(mesh)
  }
  markCraftShadows(lines, shadowLayers.percy)

  /** Lays `mesh`'s pieces from one end to the other through `at`, share 0..1 along. */
  const lay = (mesh: InstancedMesh, pieces: number, at: (share: number, out: Vector3) => void) => {
    at(0, before)
    for (let i = 0; i < pieces; i += 1) {
      at((i + 1) / pieces, point)
      along.subVectors(point, before)
      const length = along.length()
      dummy.position.addVectors(before, point).multiplyScalar(0.5)
      dummy.quaternion.setFromUnitVectors(up, along.divideScalar(length || 1))
      // A little over, so the joints do not gape.
      dummy.scale.set(1, length * 1.04, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      before.copy(point)
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  const lineEnds = [...bridlePoints.stage.map((stage, index) => ({ stage, percy: bridlePoints.percy[index] })), bridlePoints.cable]
  /** The bridles and the cable once they are cut, or null while they hold Percy. */
  let loose: Rope[] | null = null
  const cutLoose = (percy: Object3D): Rope[] =>
    lineEnds.map((ends, index) => {
      from.copy(ends.stage).applyMatrix4(group.matrixWorld)
      to.copy(ends.percy).applyMatrix4(percy.matrixWorld)
      const { recoil, aside } = landingLook.loose
      const angle = index * 2.2 + 0.6
      return createRope(from, to, ropePieces, (share) => ({ x: Math.cos(angle) * aside * share, y: recoil * share * share, z: Math.sin(angle) * aside * share }))
    })
  /** The line `index` through the world, share 0..1 from the stage. */
  const lineFrom = (index: number, percy: Object3D): ((share: number, out: Vector3) => void) => {
    const rope = loose?.[index]
    if (!rope) {
      from.copy(lineEnds[index].stage).applyMatrix4(group.matrixWorld)
      to.copy(lineEnds[index].percy).applyMatrix4(percy.matrixWorld)
      return (share, out) => void out.lerpVectors(from, to, share)
    }
    return (share, out) => {
      const at = Math.min(share * ropePieces, ropePieces - 1e-6)
      const i = Math.floor(at)
      out.copy(rope.points[i]).lerp(to.copy(rope.points[i + 1]), at - i)
    }
  }

  return {
    group,
    lines,
    show(visible) {
      group.visible = visible
      lines.visible = visible
    },
    update(pose, percy, seconds, dt) {
      group.updateMatrixWorld(true)
      percy.updateWorldMatrix(true, false)
      ;[pose.hover, pose.assist].forEach((thrust, index) => {
        const flicker = 0.9 + 0.1 * Math.sin(seconds * 47 + index)
        const bank = banks[index]
        bank.plume.opacity = plume.opacity * thrust * flicker
        bank.core.opacity = Math.min(1, plume.opacity * 1.5) * thrust
        bank.glow.opacity = thrust * flicker
      })
      if (pose.attached) loose = null
      else loose ??= cutLoose(percy)
      loose?.forEach((rope, index) => {
        from.copy(lineEnds[index].stage).applyMatrix4(group.matrixWorld)
        stepRope(rope, from, dt, { gravity: physics.gravity, drag: landingLook.loose.drag })
      })
      bridles.forEach((mesh, index) => lay(mesh, ropePieces * 3, lineFrom(index, percy)))

      // The cable coils round its own line: the shorter that is, the wider the coils.
      const line = lineFrom(bridles.length, percy)
      line(0, point)
      line(1, along)
      const reach = Math.min(cable.metres, along.distanceTo(point))
      const coil = Math.sqrt(cable.metres ** 2 - reach ** 2) / (2 * Math.PI * cable.turns)
      along.sub(point).normalize()
      side.crossVectors(along, right).normalize()
      across.crossVectors(along, side)
      lay(cord, cablePieces, (share, out) => {
        const angle = share * cable.turns * Math.PI * 2
        // Straight where it is plugged in at each end.
        const wide = coil * Math.min(1, 12 * share, 12 * (1 - share))
        line(share, out)
        out.addScaledVector(side, Math.cos(angle) * wide).addScaledVector(across, Math.sin(angle) * wide)
      })
    },
    dispose() {
      for (const item of [plumeGeometry, coreGeometry, glowGeometry, bridleGeometry, cableGeometry, bridleMaterial, cableMaterial, cord, ...bridles]) item.dispose()
      for (const bank of banks) for (const material of Object.values(bank)) material.dispose()
    },
  }
}
