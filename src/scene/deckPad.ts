import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type Material,
} from 'three'
import { roverPadTuning as pad } from '../config/rover.ts'
import { padDeployPhases } from '../game/padDeploy.ts'
import { roverLive } from './roverRig.ts'

/**
 * Ginny's landing pad on Percy's rear deck (roverPadTuning). The mechanism's parts come
 * from public/models/deck_pad.glb (scripts/generate-pad.py), each with its origin at its
 * pivot: a mount on the deck, a turntable, the arm hinged in the turntable's yoke, and
 * the tube hinged at the arm's top. The cloth is built here, since it fans out with the
 * tube: twelve fixed ribs from a seam behind the arm, on both faces, the tube the leading edge.
 * Its pose follows the deploy share (roverLive.padShare, src/game/padDeploy.ts).
 * Built once into Percy's model root, which is the rover's frame.
 */
export type DeckPad = {
  turntable: Group
  hinge: Group
  joint: Group
  /** Holds the tube; slides it off the arm while the tube is not yet level. */
  slide: Group
  fan: Group
  cloth: Mesh
  ribs: Object3D[]
  lights: Mesh[]
  /** The share last drawn, and the joint angles then, for the servo sound. */
  shown: number
  /** Whether Ginny was on the ground the last time the lights were set. */
  landed: boolean
  angles: { turn: number; hinge: number; joint: number }
}

/** Turntable origin above the deck: the top of the mount's bearing (generate-pad.py). */
const turntableLift = 0.024
const hubRadius = 0.045
/** The cloth's dark rim runs a little past the tube's end. */
const clothRadius = pad.clothRadius
/** Arc steps across each panel between two ribs. */
const panelSteps = 4

const lightOn = new MeshStandardMaterial({ color: pad.lightOn, emissive: pad.lightOn, emissiveIntensity: 2.2, roughness: 0.3 })
const lightOff = new MeshStandardMaterial({ color: pad.lightOff, roughness: 0.35, metalness: 0.2 })
const clothMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: DoubleSide })

/** Builds the pad from the GLB's parts and adds it to Percy's model root. */
export function fitDeckPad(root: Object3D, parts: Object3D): DeckPad {
  root.updateMatrixWorld(true)
  const percyMaterials = materialsByName(root)
  const part = (name: string) => {
    const source = parts.getObjectByName(name)
    const copy = source ? source.clone(true) : new Group()
    copy.position.set(0, 0, 0)
    copy.rotation.set(0, 0, 0)
    copy.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const own = child.material as Material
      // Percy's own paint and metals, so the pad matches the rover under any light.
      child.material = own.name === 'pad_light' ? lightOff : (percyMaterials.get(own.name) ?? own)
    })
    return copy
  }

  const mount = part('pad_mount')
  mount.position.set(pad.x, pad.deckY, pad.z)
  const turntable = new Group()
  turntable.name = 'deck_pad_turntable'
  turntable.position.set(pad.x, pad.deckY + turntableLift, pad.z)
  turntable.add(part('pad_turntable'))
  const hinge = new Group()
  hinge.position.y = pad.hingeHeight - turntableLift
  hinge.add(part('pad_arm'))
  turntable.add(hinge)
  const joint = new Group()
  joint.position.y = pad.armLength
  const slide = new Group()
  slide.name = 'deck_pad_tube'
  slide.add(part('pad_tube'))
  joint.add(slide)
  hinge.add(joint)

  const fan = new Group()
  fan.name = 'deck_pad_fan'
  fan.position.set(pad.x, pad.y, pad.z)
  const cloth = new Mesh(clothGeometry(), clothMaterial)
  cloth.name = 'deck_pad_cloth'
  fan.add(cloth)
  const lights: Mesh[] = []
  const lightRibs: readonly number[] = pad.lightRibs
  const ribs = Array.from({ length: pad.ribs }, (_, index) => {
    const rib = part('pad_rib')
    // The same bar under the cloth, turned over so it hangs from it.
    const under = part('pad_rib')
    under.rotation.z = Math.PI
    rib.add(under)
    if (lightRibs.includes(index)) {
      const light = part('pad_light')
      light.position.z = clothRadius - 0.006
      rib.add(light)
      light.traverse((child) => {
        if (child instanceof Mesh) lights.push(child)
      })
    }
    fan.add(rib)
    return rib
  })

  const group = new Group()
  group.name = 'deck_pad'
  group.add(mount, turntable, fan)
  root.add(group)
  const deck: DeckPad = { turntable, hinge, joint, slide, fan, cloth, ribs, lights, shown: -1, landed: true, angles: { turn: 0, hinge: 0, joint: 0 } }
  poseDeckPad(deck, 1, 0)
  return deck
}

/** Each frame: follow the deploy share, and report how fast the joints turn for the servo sound. */
export function animateDeckPad(deck: DeckPad, dt: number) {
  poseDeckPad(deck, roverLive.padShare, dt)
}

function poseDeckPad(deck: DeckPad, share: number, dt: number) {
  const landed = roverLive.ginnyLanded
  if (share === deck.shown) {
    roverLive.padSpeed = 0
    if (landed !== deck.landed) {
      deck.landed = landed
      setPadLights(deck, share, landed)
    }
    return
  }
  deck.shown = share
  deck.landed = landed
  const { rise, swing, fan } = padDeployPhases(share)
  const turn = fan * Math.PI * 2
  // Folded, the arm lies forward along the deck (-z) and the tube back beside it.
  const hingeAngle = -(1 - rise) * (Math.PI / 2)
  const jointAngle = (1 - swing) * (Math.PI / 2)
  deck.turntable.rotation.y = turn
  deck.hinge.rotation.x = hingeAngle
  deck.joint.rotation.x = jointAngle
  // Open, the tube is centred on the hub. While it hangs or lies along the arm, slide
  // it off the arm so the centred tube does not pass through it.
  deck.slide.position.y = pad.tubeClearance * (1 - swing)
  if (dt > 0) {
    const moved = Math.max(
      Math.abs(turn - deck.angles.turn),
      Math.abs(hingeAngle - deck.angles.hinge),
      Math.abs(jointAngle - deck.angles.joint),
    )
    roverLive.padSpeed = moved / dt
  }
  deck.angles = { turn, hinge: hingeAngle, joint: jointAngle }

  deck.fan.visible = turn > 1e-4
  if (deck.fan.visible) {
    deck.ribs.forEach((rib, index) => {
      rib.rotation.y = (turn * index) / deck.ribs.length
    })
    writeCloth(deck.cloth.geometry, turn)
  }
  setPadLights(deck, share, landed)
}

/** Green while the pad is fully open and Ginny is still flying; dark otherwise. */
function setPadLights(deck: DeckPad, share: number, landed: boolean) {
  const on = share >= 1 && !landed
  for (const light of deck.lights) light.material = on ? lightOn : lightOff
}

function materialsByName(root: Object3D): Map<string, Material> {
  const found = new Map<string, Material>()
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const list = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of list as Material[]) if (material.name && !found.has(material.name)) found.set(material.name, material)
  })
  return found
}

/** Bands of the cloth from the hub out, as radius shares and their colours. */
const bands = (() => {
  const cloth = new Color(pad.clothColour)
  const ring = new Color(pad.ringColour)
  const rim = new Color(pad.rimColour)
  const hub = hubRadius / clothRadius
  return [
    { from: hub, to: pad.ring.from, colour: cloth },
    { from: pad.ring.from, to: pad.ring.to, colour: ring },
    { from: pad.ring.to, to: pad.rim, colour: cloth },
    { from: pad.rim, to: 1, colour: rim },
  ]
})()

const arcPoints = pad.ribs * panelSteps + 1

/** One strip per band, `arcPoints` pairs of vertices each, inner then outer. */
function clothGeometry(): BufferGeometry {
  const geometry = new BufferGeometry()
  const count = bands.length * arcPoints * 2
  const colours = new Float32Array(count * 3)
  const index: number[] = []
  bands.forEach((band, b) => {
    const base = b * arcPoints * 2
    for (let i = 0; i < arcPoints; i += 1) {
      for (let k = 0; k < 2; k += 1) {
        const at = (base + i * 2 + k) * 3
        colours[at] = band.colour.r
        colours[at + 1] = band.colour.g
        colours[at + 2] = band.colour.b
      }
      if (i > 0) {
        const a = base + (i - 1) * 2
        index.push(a, a + 1, a + 3, a, a + 3, a + 2)
      }
    }
  })
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('color', new BufferAttribute(colours, 3))
  geometry.setIndex(index)
  return geometry
}

/**
 * Lays the cloth over `turn` radians from the seam: panels shared evenly between the
 * ribs, each dipping a little along its middle (the pleats).
 */
function writeCloth(geometry: BufferGeometry, turn: number) {
  const position = geometry.getAttribute('position') as BufferAttribute
  const array = position.array as Float32Array
  bands.forEach((band, b) => {
    const base = b * arcPoints * 2
    for (let i = 0; i < arcPoints; i += 1) {
      const angle = (turn * i) / (arcPoints - 1)
      const across = (i % panelSteps) / panelSteps
      const dip = -pad.pleatDepth * Math.sin(Math.PI * across)
      const s = Math.sin(angle)
      const c = Math.cos(angle)
      const radii = [band.from * clothRadius, band.to * clothRadius]
      radii.forEach((r, k) => {
        // The dip fades toward the hub, where the panels meet.
        const depth = dip * (r / clothRadius)
        const at = (base + i * 2 + k) * 3
        array[at] = r * s
        array[at + 1] = depth
        array[at + 2] = r * c
      })
    }
  })
  position.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
}
