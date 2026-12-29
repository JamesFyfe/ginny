import { BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Path, Shape, TubeGeometry, Vector3, type Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { deployTuning } from '../config/landing.ts'

/**
 * The arm under Percy's belly that turned Ginny upright and set her down (Landing.tsx). It is part of
 * Percy: once she is off it folds up into its cradle, and rides there for the rest of the game.
 *
 * Measured from its hinge, hanging straight down as when it lets her go: x is Percy's right, y up, z back.
 */
export type DeployArm = { base: Group; link: Group; wrist: Group; fingers: [Group, Group]; sleeve: Group; rod: Group }

const { hinge, back, arm: size } = deployTuning
const paint = size.paint
const down = new Vector3(0, -1, 0)
const across = new Vector3(0, 0, 1)
const strutAt = new Vector3()
const strutTo = new Vector3()
const strutWay = new Vector3()

/** Percy's own, since there is one Percy. */
let fitted: DeployArm | null = null

const metal = new MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42 })
const matte = new MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.7 })

/** Adds the arm to Percy's model root, folded away. */
export function fitDeployArm(root: Object3D): DeployArm {
  const base = new Group()
  base.name = 'deploy_arm'
  base.position.set(hinge.x, hinge.y, back)
  const link = new Group()
  const wrist = new Group()
  wrist.position.set(-size.wristOut, -size.down, 0)
  const fingers: [Group, Group] = [new Group(), new Group()]
  const sleeve = new Group()
  const rod = new Group()
  link.add(wrist)
  wrist.add(...fingers)
  base.add(link, sleeve, rod)
  paintBase(base)
  paintLink(link)
  paintWrist(wrist)
  fingers.forEach((finger, index) => paintFinger(finger, index === 0 ? -1 : 1))
  paintStrut(sleeve, rod)
  root.add(base)
  fitted = { base, link, wrist, fingers, sleeve, rod }
  poseDeployArm(0, 1, 0)
  return fitted
}

/** `swing`: 0 up against the belly .. 1 hanging down. `folded`: the wrist, 0 out to her side .. 1 back along the arm. `open`: its fingers, 0..1. */
export function poseDeployArm(swing: number, folded: number, open: number) {
  if (!fitted) return
  const { link, wrist, fingers, sleeve, rod } = fitted
  link.quaternion.setFromAxisAngle(across, (1 - swing) * (Math.PI / 2))
  wrist.quaternion.setFromAxisAngle(across, -folded * (Math.PI / 2))
  fingers.forEach((finger, index) => finger.rotation.set(0, (index === 0 ? -1 : 1) * open * size.fingers.open, 0))
  // The strut reaches from the belly to a pin on the link.
  const { strut } = size
  strutAt.set(-strut.from, 0, strut.z)
  strutTo.set(0, -strut.pin, strut.z).applyQuaternion(link.quaternion)
  strutWay.subVectors(strutTo, strutAt).normalize()
  sleeve.position.copy(strutAt)
  rod.position.copy(strutTo)
  sleeve.quaternion.setFromUnitVectors(down, strutWay)
  rod.quaternion.copy(sleeve.quaternion)
}

/** Collects painted shapes, and hangs them on a group as one mesh for each material. */
function shop(group: Group) {
  const shapes = new Map<MeshStandardMaterial, BufferGeometry[]>()
  const add = (material: MeshStandardMaterial, colour: string, shape: BufferGeometry) => {
    const plain = shape.index ? shape.toNonIndexed() : shape
    const { r, g, b } = new Color(colour)
    const count = plain.getAttribute('position').count
    plain.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3))
    shapes.set(material, [...(shapes.get(material) ?? []), plain])
  }
  return {
    box(material: MeshStandardMaterial, colour: string, w: number, h: number, d: number, x: number, y: number, z: number) {
      add(material, colour, new BoxGeometry(w, h, d).translate(x, y, z))
    },
    /** Its axis along z, or along `axis`. */
    pin(material: MeshStandardMaterial, colour: string, radius: number, length: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z', sides = 20) {
      const shape = new CylinderGeometry(radius, radius, length, sides)
      if (axis === 'z') shape.rotateX(Math.PI / 2)
      if (axis === 'x') shape.rotateZ(Math.PI / 2)
      add(material, colour, shape.translate(x, y, z))
    },
    /** A flat plate, its outline in x and y, `thick` through z about `z`. */
    plate(material: MeshStandardMaterial, colour: string, outline: Shape, thick: number, z: number) {
      const bevel = Math.min(0.0012, thick / 4)
      const shape = new ExtrudeGeometry(outline, { depth: thick - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 10 })
      add(material, colour, shape.translate(0, 0, z - thick / 2 + bevel))
    },
    tube(material: MeshStandardMaterial, colour: string, radius: number, points: readonly (readonly [number, number, number])[]) {
      const curve = new CatmullRomCurve3(points.map((at) => new Vector3(...at)))
      add(material, colour, new TubeGeometry(curve, points.length * 6, radius, 7))
    },
    done() {
      for (const [material, parts] of shapes) {
        const joined = mergeGeometries(parts)
        if (joined) group.add(new Mesh(joined, material))
      }
    },
  }
}

/** A plate between two round ends, `from` and `to` in radius, with slots cut down the middle. */
function spar(length: number, from: number, to: number, slots: number): Shape {
  const shape = new Shape()
  shape.absarc(0, 0, from, 0, Math.PI, false)
  shape.lineTo(-to, -length)
  shape.absarc(0, -length, to, Math.PI, 2 * Math.PI, false)
  shape.closePath()
  const start = from + 0.012
  const room = length - start - to - 0.012
  const step = room / slots
  for (let i = 0; i < slots; i += 1) {
    const top = start + i * step + 0.005
    const bottom = start + (i + 1) * step - 0.005
    const wide = (from + (to - from) * ((top + bottom) / 2 / length)) * 0.52
    const hole = new Path()
    hole.absarc(0, -top - wide, wide, 0, Math.PI, false)
    hole.lineTo(-wide, -bottom + wide)
    hole.absarc(0, -bottom + wide, wide, Math.PI, 2 * Math.PI, false)
    hole.closePath()
    shape.holes.push(hole)
  }
  return shape
}

/** What stays on the belly: the plate, the hinge with its motor, the strut's foot, and the cradle. */
function paintBase(group: Group) {
  const { box, pin, plate, tube, done } = shop(group)
  const { belly, strut } = size
  box(metal, paint.metal, 0.13, 0.008, 0.15, 0, belly - 0.004, 0.01)
  for (const x of [-0.053, 0.053]) for (const z of [-0.053, 0.073]) pin(metal, paint.dark, 0.0055, 0.006, x, belly - 0.01, z, 'y', 6)
  const lug = new Shape()
  lug.moveTo(-0.034, belly)
  lug.lineTo(-0.02, -0.008)
  lug.absarc(0, 0, 0.0215, Math.PI * 1.12, Math.PI * 1.88, false)
  lug.lineTo(0.034, belly)
  lug.closePath()
  for (const z of [-0.031, 0.031]) plate(metal, paint.metal, lug, 0.007, z)
  // The motor behind, with its gears, and the hinge pin's nut in front.
  pin(metal, paint.dark, 0.024, 0.02, 0, 0, 0.045)
  pin(metal, paint.metal, 0.0275, 0.006, 0, 0, 0.058, 'z', 24)
  pin(metal, paint.dark, 0.0205, 0.052, 0, 0, 0.087)
  pin(matte, paint.tape, 0.0212, 0.014, 0, 0, 0.084)
  pin(metal, paint.metal, 0.013, 0.008, 0, 0, 0.117)
  pin(metal, paint.dark, 0.011, 0.008, 0, 0, -0.038, 'z', 6)
  tube(matte, paint.cable, 0.0042, [[0.01, 0.005, 0.12], [0.035, 0.012, 0.125], [0.05, belly - 0.004, 0.11], [0.05, belly + 0.01, 0.09]])
  // The strut's foot.
  box(metal, paint.metal, 0.05, 0.007, 0.036, -strut.from, belly - 0.0035, strut.z)
  for (const z of [-0.0095, 0.0095]) box(metal, paint.metal, 0.018, belly + 0.008, 0.004, -strut.from, belly / 2 - 0.004, strut.z + z)
  pin(metal, paint.dark, 0.005, 0.03, -strut.from, 0, strut.z)
  // The cradle the arm slides up into, and its latch.
  box(metal, paint.metal, 0.066, 0.008, 0.1, size.cradle, belly - 0.004, 0)
  for (const x of [-0.024, 0.024]) for (const z of [-0.036, 0.036]) box(metal, paint.metal, 0.012, belly + 0.014, 0.006, size.cradle + x, belly / 2 - 0.007, z)
  box(matte, paint.latch, 0.026, 0.014, 0.012, size.cradle, belly - 0.015, 0.038)
  done()
}

/** Two plates with spacers between them, and the cable down one side. */
function paintLink(group: Group) {
  const { pin, plate, tube, box, done } = shop(group)
  const { down: length, width, strut } = size
  const side = spar(length, width.hinge, width.wrist, 4)
  for (const z of [-0.0185, 0.0185]) plate(metal, paint.metal, side, 0.005, z)
  pin(metal, paint.dark, width.hinge * 0.72, 0.044, 0, 0, 0)
  // The ears that carry the wrist, off to one side.
  const ear = new Shape()
  ear.absarc(0, -length, width.wrist * 0.92, -Math.PI / 2, Math.PI / 2, false)
  ear.lineTo(-size.wristOut, -length + 0.013)
  ear.absarc(-size.wristOut, -length, 0.013, Math.PI / 2, 1.5 * Math.PI, false)
  ear.closePath()
  for (const z of [-0.0245, 0.0245]) plate(metal, paint.metal, ear, 0.005, z)
  pin(metal, paint.dark, 0.006, 0.058, 0, -length, 0, 'z', 6)
  for (const share of [0.2, 0.41, 0.6, 0.79]) pin(metal, paint.dark, 0.0045, 0.045, 0, -length * share, 0, 'z', 10)
  pin(metal, paint.dark, 0.005, 0.05, 0, -strut.pin, strut.z / 2, 'z', 10)
  // Off the motor, down the outside, and round to the wrist.
  tube(matte, paint.cable, 0.0042, [[0.012, 0.008, 0.03], [0.036, -0.014, 0.027], [0.029, -0.06, 0.012], [0.025, -0.14, 0.01], [0.0235, -0.22, 0.011], [0.022, -0.3, 0.01], [0.03, -0.35, 0.014], [0.018, -0.392, 0.03]])
  tube(matte, paint.cable, 0.003, [[0.01, 0.012, 0.022], [0.031, -0.02, 0.018], [0.027, -0.07, 0.003], [0.0245, -0.15, 0.001], [0.0225, -0.24, 0.002], [0.021, -0.31, 0.001], [0.022, -0.36, 0.004]])
  for (const at of [0.075, 0.165, 0.255, 0.325]) box(matte, paint.tape, 0.012, 0.011, 0.046, 0.0225 - at * 0.008, -at, 0)
  done()
}

/** The wrist's motor, a short boom, and the pad that rests on her side. Points along -x, to her. */
function paintWrist(group: Group) {
  const { box, pin, plate, done } = shop(group)
  const reach = size.across - size.wristOut
  pin(metal, paint.dark, 0.017, 0.07, 0, 0, 0)
  for (const z of [-0.036, 0.036]) pin(metal, paint.metal, 0.0125, 0.005, 0, 0, z)
  pin(matte, paint.tape, 0.0176, 0.01, 0, 0, 0.012)
  const cheek = new Shape()
  cheek.moveTo(0, 0.013)
  cheek.lineTo(-reach + 0.014, 0.0085)
  cheek.lineTo(-reach + 0.014, -0.0085)
  cheek.lineTo(0, -0.013)
  cheek.closePath()
  for (const z of [-0.0135, 0.0135]) plate(metal, paint.metal, cheek, 0.004, z)
  pin(metal, paint.dark, 0.0065, reach - 0.02, -reach / 2, 0, 0, 'x', 12)
  // The pad, with a rubber face.
  box(metal, paint.metal, 0.007, 0.036, 0.066, -reach + 0.0125, 0, 0)
  box(matte, paint.cable, 0.008, 0.028, 0.03, -reach + 0.005, 0, 0)
  for (const z of [-0.0275, 0.0275]) pin(metal, paint.dark, 0.0055, 0.034, -reach + 0.013, 0, z, 'y', 12)
  done()
}

/** A finger on the `side` end of the pad, hooked in at its tip. Turns about its pin. */
function paintFinger(group: Group, side: 1 | -1) {
  const { box, done } = shop(group)
  const { length } = size.fingers
  group.position.set(-(size.across - size.wristOut) + 0.013, 0, side * 0.0275)
  box(metal, paint.metal, length, 0.02, 0.005, -length / 2, 0, side * 0.006)
  box(metal, paint.dark, 0.005, 0.022, 0.012, -length + 0.0025, 0, side * 0.0015)
  box(matte, paint.latch, 0.008, 0.0205, 0.0055, -length * 0.45, 0, side * 0.006)
  done()
}

/** A gas strut, both halves pointing down until they are laid along it. */
function paintStrut(sleeve: Group, rod: Group) {
  const { strut } = size
  const outer = shop(sleeve)
  outer.pin(metal, paint.dark, 0.0085, strut.sleeve, 0, -strut.sleeve / 2 - 0.008, 0, 'y', 14)
  outer.pin(metal, paint.metal, 0.01, 0.008, 0, -strut.sleeve - 0.006, 0, 'y', 14)
  outer.pin(metal, paint.metal, 0.007, 0.012, 0, 0, 0)
  outer.done()
  const inner = shop(rod)
  inner.pin(metal, paint.bright, 0.0045, strut.rod, 0, strut.rod / 2, 0, 'y', 12)
  inner.pin(metal, paint.metal, 0.008, 0.012, 0, 0, 0)
  inner.done()
}
