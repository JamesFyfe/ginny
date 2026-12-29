import { useGLTF } from '@react-three/drei'
import { AdditiveBlending, CylinderGeometry, FrontSide, Group, InstancedMesh, type Material, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector3 } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { materialOpacity, normalView, positionViewDirection, time, uv } from 'three/tsl'
import { shadowLayers } from '../config/graphics.ts'
import { bridlePoints, landingLook, landingTuning } from '../config/landing.ts'
import { modelFiles, modelUrl } from '../config/models.ts'
import type { LandingPose } from '../game/landing.ts'
import { markCraftShadows } from './craftShadows.ts'
import { softGlow } from './glow.ts'
import { materialsByName } from './materialsByName.ts'

const skycraneUrl = modelUrl(modelFiles.skycrane)
const perseveranceUrl = modelUrl(modelFiles.perseverance)

/** Pieces each bridle is drawn in, and the coiled cable. */
const bridlePieces = 12
const cablePieces = 160

export type Skycrane = {
  /** The stage. Its origin is where the bridles leave it. */
  group: Group
  /** The bridles and the cable, in world space. */
  lines: Group
  update: (pose: LandingPose, percy: Object3D, trail: Vector3, seconds: number) => void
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
const from = new Vector3()
const to = new Vector3()
const bow = new Vector3()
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
  const cableMaterial = new MeshStandardMaterial({ color: cable.colour, roughness: 0.6 })
  const bridles = bridlePoints.stage.map(() => new InstancedMesh(bridleGeometry, bridleMaterial, bridlePieces))
  const cord = new InstancedMesh(cableGeometry, cableMaterial, cablePieces)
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

  /** The two ends of a line in the world, and which way it bows between them. Cut loose, it streams from the stage along `trail`. */
  const ends = (pose: LandingPose, percy: Object3D, trail: Vector3, stageAt: { x: number; y: number; z: number }, percyAt: { x: number; y: number; z: number }, seconds: number, index: number) => {
    from.set(stageAt.x, stageAt.y, stageAt.z).applyMatrix4(group.matrixWorld)
    if (pose.attached) {
      to.set(percyAt.x, percyAt.y, percyAt.z).applyMatrix4(percy.matrixWorld)
      const straight = from.distanceTo(to)
      const slack = Math.max(0, pose.bridle - (pose.stage.y - pose.percy - landingTuning.deck))
      // A shallow curve this much longer than its chord bows by about this.
      bow.subVectors(to, from).setY(0)
      if (bow.lengthSq() < 1e-4) bow.set(1, 0, 0)
      bow.normalize().multiplyScalar(Math.sqrt(0.375 * slack * straight))
      return
    }
    const since = seconds - landingTuning.cut
    const whip = Math.exp(-0.7 * since)
    to.copy(from).addScaledVector(trail, pose.bridle)
    // They spring up and thrash as the load comes off them.
    side.set(Math.sin(since * 5.1 + index * 2.1), 0, Math.cos(since * 4.3 + index * 1.7)).multiplyScalar(0.25 + 0.7 * whip)
    to.add(side)
    to.y += 1.6 * whip * Math.sin(Math.min(Math.PI, since * 5))
    bow.copy(side).multiplyScalar(-0.8)
  }
  const curve = (share: number, out: Vector3) => out.lerpVectors(from, to, share).addScaledVector(bow, 4 * share * (1 - share))

  return {
    group,
    lines,
    update(pose, percy, trail, seconds) {
      group.updateMatrixWorld(true)
      percy.updateWorldMatrix(true, false)
      ;[pose.hover, pose.assist].forEach((thrust, index) => {
        const flicker = 0.9 + 0.1 * Math.sin(seconds * 47 + index)
        const bank = banks[index]
        bank.plume.opacity = plume.opacity * thrust * flicker
        bank.core.opacity = Math.min(1, plume.opacity * 1.5) * thrust
        bank.glow.opacity = thrust * flicker
      })
      bridles.forEach((mesh, index) => {
        ends(pose, percy, trail, bridlePoints.stage[index], bridlePoints.percy[index], seconds, index)
        lay(mesh, bridlePieces, curve)
      })
      ends(pose, percy, trail, bridlePoints.cable.stage, bridlePoints.cable.percy, seconds, 3)
      along.subVectors(to, from).normalize()
      side.crossVectors(along, Math.abs(along.x) > 0.9 ? up : bow.set(1, 0, 0)).normalize()
      across.crossVectors(along, side)
      bow.set(0, 0, 0)
      const axis = side.clone()
      const other = across.clone()
      lay(cord, cablePieces, (share, out) => {
        const angle = share * cable.turns * Math.PI * 2
        // Straight where it is plugged in at each end.
        const wide = cable.coil * Math.min(1, 7 * share, 12 * (1 - share))
        curve(share, out).addScaledVector(axis, Math.cos(angle) * wide).addScaledVector(other, Math.sin(angle) * wide)
      })
    },
    dispose() {
      for (const item of [plumeGeometry, coreGeometry, glowGeometry, bridleGeometry, cableGeometry, bridleMaterial, cableMaterial, cord, ...bridles]) item.dispose()
      for (const bank of banks) for (const material of Object.values(bank)) material.dispose()
    },
  }
}
