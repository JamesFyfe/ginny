import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Camera,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, clamp, exp, float, instancedBufferAttribute, length, mix, mx_worley_noise_float, positionLocal, positionView, positionWorld, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, Sprite, SpriteNodeMaterial, type Node } from 'three/webgpu'
import { meteoriteLook as look } from '../config/meteorite.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { Campaign } from '../game/campaign.ts'
import { craterMesh, craterStones } from '../game/crater.ts'
import { groundColor } from '../game/groundColor.ts'
import { impactSite, pieceOut, pieceSite, sinceImpact } from '../game/meteorite.ts'
import { hash2 } from '../game/noise.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { airLight, lampOnDust } from './airLight.ts'
import { blastShown } from './blastNodes.ts'
import { wisps } from './dustNoise.ts'
import { fireballAt, fireballBurn, flashLeft, impactGround } from './meteoriteLight.ts'

/** Nothing of it is drawn from further off than this, m, but the fireball and the dust. */
const seenWithin = 900
/** The fireball is drawn no further off than this, m, so the camera's far plane never cuts it: smaller by as much. */
const farthest = 4500

/** The colour of the ground round the crater. Linear. */
function soil(): Color {
  const { x, z } = impactSite
  const out = new Float32Array(3)
  groundColor(x, z, terrainNormal(x, z, terrainTuning), terrainTuning, out, 0, terrainHeight(x, z, terrainTuning))
  // As the ground's own shader shows it (terrainMaterial.ts groundTint).
  return new Color(out[0] * 0.71, out[1] * 0.69, out[2] * 0.68)
}

/** A glow facing the camera: a hot middle and a wide, soft rim. */
function glowSprite(color: string, hotness: number) {
  const strength = uniform(0)
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending })
  const out = length(uv().sub(0.5)).mul(2)
  const core = exp(out.div(0.11).pow2().negate()).mul(hotness)
  const rim = exp(out.mul(-6.5)).mul(0.5)
  material.colorNode = mix(uniform(new Color(color)), vec3(1), core.min(1)).mul(core.add(rim)).mul(strength).mul(float(1).sub(smoothstep(0.75, 1, out)))
  const sprite = new Sprite(material)
  sprite.frustumCulled = false
  sprite.renderOrder = 2.2
  sprite.visible = false
  return { sprite, strength, material }
}

/** The fireball's tail: a strip from its head back along its way, always turned to the camera. */
function createTail() {
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(new Float32Array(12), 3)
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), 2))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  const strength = uniform(0)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending, side: 2 })
  const back = uv().x
  // Narrow at the far end, hot near the head.
  const wide = mix(0.9, 0.25, back)
  const across = exp(uv().y.div(wide).pow2().mul(-3.2))
  const hot = exp(back.mul(-7))
  material.colorNode = vec3(1, 0.32, 0.07).add(vec3(-0.2, 0.6, 0.93).mul(hot)).mul(across).mul(hot.mul(1.6).add(exp(back.mul(-2.4)).mul(0.35))).mul(strength)
    .mul(float(1).sub(smoothstep(0.8, 1, back))).mul(smoothstep(0, 0.09, back))
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2.1
  mesh.visible = false
  const [along, side, sight, point] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  return {
    mesh,
    strength,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
    /** From `head` to `end`, `wide` metres across at the head, seen from `eye`. */
    place(head: Vector3, end: Vector3, half: number, eye: Vector3) {
      along.subVectors(end, head)
      side.crossVectors(along, sight.subVectors(head, eye)).normalize()
      for (let k = 0; k < 4; k += 1) {
        point.copy(k < 2 ? head : end).addScaledVector(side, k % 2 ? half : -half)
        position.setXYZ(k, point.x, point.y, point.z)
      }
      position.needsUpdate = true
    },
  }
}

const puffCount = 130

/**
 * The dust it throws up: a dense foot that spreads and a column over it that leans away on the
 * wind. Every puff's place and size comes from the seconds since the impact, in the shader.
 */
function createCloud() {
  const cloud = look.cloud
  const since = uniform(0)
  const seeds = new InstancedBufferAttribute(new Float32Array(puffCount * 4), 4)
  const places = new InstancedBufferAttribute(new Float32Array(puffCount * 4), 4)
  for (let i = 0; i < puffCount; i += 1) {
    const share = i / (puffCount - 1)
    const angle = hash2(i, 1, 911) * Math.PI * 2
    // How far up the column it belongs, how far out, and where its noise starts.
    seeds.setXYZW(i, share ** 1.35, Math.sqrt(hash2(i, 2, 911)), hash2(i, 3, 911), hash2(i, 4, 911))
    places.setXYZW(i, Math.cos(angle), Math.sin(angle), hash2(i, 5, 911), 0)
  }
  const seed = instancedBufferAttribute<'vec4'>(seeds, 'vec4')
  const place = instancedBufferAttribute<'vec4'>(places, 'vec4')
  const up = seed.x
  // It shoots up, then hangs: the higher parts take longer to get there.
  const grown = float(1).sub(exp(since.negate().div(up.mul(5).add(1.1))))
  const age = since.div(cloud.seconds)
  const height = up.mul(cloud.height).mul(grown).mul(age.mul(0.25).add(1))
  const spread = mix(float(cloud.radius * 0.9), float(cloud.radius * 0.42), smoothstep(0, 0.35, up)).add(up.mul(cloud.radius * 0.7)).mul(grown).mul(age.mul(0.9).add(1))
  const drift = since.mul(cloud.drift).mul(up.mul(1.6).add(0.25))
  const middle = vec3(impactGround.x, impactGround.y, impactGround.z)
    .add(vec3(place.x.mul(spread).mul(seed.y).add(drift), height.add(3), place.y.mul(spread).mul(seed.y).add(drift.mul(0.35))))
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const tint = new Color(cloud.color)
  const daylight = vec3(airLight.sky.r.max(cloud.night), airLight.sky.g.max(cloud.night), airLight.sky.b.max(cloud.night))
  material.positionNode = middle
  const size = mix(30, 58, place.z).mul(mix(0.8, 1.15, up)).mul(grown.mul(0.85).add(0.15)).mul(age.mul(0.8).add(1))
  material.scaleNode = vec2(size, size)
  const at = uv().sub(0.5)
  const out = length(at)
  const own = vec2(seed.z.mul(17.3), seed.w.mul(7.9))
  const churn = since.mul(0.004)
  const coarse = texture(wisps, at.mul(0.2).add(own).add(vec2(0, churn.negate()))).rg
  const fine = texture(wisps, at.mul(0.55).add(own.yx).sub(vec2(churn, 0))).rg
  const lumps = coarse.x.mul(0.6).add(fine.x.mul(0.4))
  const ragged = smoothstep(0, 0.8, float(1).sub(smoothstep(0.08, 0.5, out)).mul(1.1).add(lumps.sub(0.5).mul(2)).sub(0.22))
    .mul(float(1).sub(smoothstep(0.3, 0.5, out)))
  // Lit from above, darker low down and in the creases.
  const shade = at.y.add(coarse.y.sub(0.5).mul(0.9)).mul(0.55).add(0.86)
  material.colorNode = vec3(tint.r, tint.g, tint.b).mul(vec3(daylight.mul(airLight.puffs).mul(shade)).add(varying(lampOnDust(middle)).mul(0.6)))
  // The first moments are thick and dark with soil, then it thins from the foot up over minutes.
  const thin = exp(age.mul(-1.7)).mul(float(1).sub(smoothstep((cloud.seconds - cloud.fade) / cloud.seconds, 1, age)))
  const ground = smoothstep(0, 5, positionWorld.y.sub(impactGround.y).add(1.5))
  const near = smoothstep(4, 24, positionView.z.negate())
  material.opacityNode = clamp(ragged.mul(thin).mul(mix(0.3, 0.17, up)).mul(ground).mul(near), 0, 1)
  const sprite = new Sprite(material)
  sprite.count = puffCount
  sprite.frustumCulled = false
  // Before the devil's column and the puffs near the camera.
  sprite.renderOrder = 1.7
  sprite.visible = false
  return { sprite, since, material }
}

/** The crater: fresh, dark soil thrown up in a rim, and the stones round it. */
function createCrater(color: Color) {
  const { positions, indices, shade } = craterMesh()
  const geometry = new BufferGeometry()
  geometry.setIndex(new BufferAttribute(indices, 1))
  // Kept near its own middle, so the numbers stay small.
  const local = positions.map((value, i) => value - [impactGround.x, impactGround.y, impactGround.z][i % 3])
  geometry.setAttribute('position', new BufferAttribute(local, 3))
  geometry.setAttribute('shade', new BufferAttribute(shade, 1))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const material = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 })
  material.polygonOffset = true
  material.polygonOffsetFactor = -1
  material.polygonOffsetUnits = -1
  const depth = attribute<'float'>('shade', 'float')
  const grain = texture(wisps, positionLocal.xz.div(3.1)).r.mul(0.6).add(texture(wisps, positionLocal.xz.div(1.07)).g.mul(0.4))
  // Swept ground at the edge (blastNodes.ts), paler soil from below on the crest, scorched on the floor.
  const tone = mix(mix(float(0.38), float(0.66), smoothstep(0, 1, depth)), float(0.2), smoothstep(1, 1.9, depth))
  material.colorNode = uniform(color).mul(tone).mul(grain.sub(0.5).mul(mix(0.25, 1, smoothstep(0, 0.5, depth))).add(1))
  const mesh = new Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.position.copy(impactGround)

  const chip = new IcosahedronGeometry(1, 0)
  const chips = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, flatShading: true })
  chips.colorNode = uniform(color).mul(0.42)
  const stones = new InstancedMesh(chip, chips, craterStones.length)
  const [matrix, turn, spot, scale, axis] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3(), new Vector3()]
  craterStones.forEach((stone, i) => {
    const [x, z] = [impactSite.x + stone.x, impactSite.z + stone.z]
    turn.setFromAxisAngle(axis.set(Math.cos(stone.turn), 0.6, Math.sin(stone.turn)).normalize(), stone.turn * 3)
    spot.set(x, terrainHeight(x, z, terrainTuning) + stone.size * 0.35, z).sub(impactGround)
    scale.set(stone.size, stone.size * 0.72, stone.size * 0.85)
    stones.setMatrixAt(i, matrix.compose(spot, turn, scale))
  })
  stones.position.copy(impactGround)
  stones.castShadow = true
  stones.receiveShadow = true
  stones.computeBoundingSphere()
  return { mesh, stones, materials: [material, chips], geometries: [geometry, chip] }
}

/** The piece: a lump of bright metal with green crystals set in it, melted smooth on one side. */
function createPiece() {
  // Joined up, so it is smooth all over.
  const ball = new IcosahedronGeometry(0.085, 6)
  ball.deleteAttribute('normal')
  ball.deleteAttribute('uv')
  const geometry = mergeVertices(ball)
  ball.dispose()
  const position = geometry.getAttribute('position') as BufferAttribute
  const point = new Vector3()
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i)
    const n = point.clone().normalize()
    // Thumbprints pressed into it, and a flat broken face.
    const dents = Math.sin(n.x * 5.1 + 1) * Math.sin(n.y * 6.3) * Math.sin(n.z * 5.7 + 2)
    const cut = Math.min(1, 0.72 / Math.max(0.01, n.dot(cutFace)))
    point.multiplyScalar((1 + 0.16 * dents) * (n.dot(cutFace) > 0 ? cut : 1))
    position.setXYZ(i, point.x * 1.25, point.y * 0.8, point.z)
  }
  geometry.computeVertexNormals()
  const material = new MeshStandardNodeMaterial()
  // Round crystals packed together, with the metal showing between them.
  const cell = mx_worley_noise_float(positionLocal.mul(62)) as unknown as Node<'float'>
  const crystal = float(1).sub(smoothstep(0.46, 0.54, cell))
  material.colorNode = mix(vec3(0.78, 0.76, 0.72), vec3(0.13, 0.115, 0.02), crystal)
  material.metalnessNode = mix(float(0.75), float(0), crystal)
  material.roughnessNode = mix(float(0.42), float(0.16), crystal)
  // Crystals let a little light through.
  material.emissiveNode = vec3(0.1, 0.13, 0.015).mul(crystal).mul(airLight.sky.r.min(1)).mul(0.4)
  const mesh = new Mesh(geometry, material)
  mesh.position.set(pieceSite.x, terrainHeight(pieceSite.x, pieceSite.z, terrainTuning) + 0.045, pieceSite.z)
  mesh.rotation.set(0.3, 0.8, -0.35)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return { mesh, material, geometry }
}
const cutFace = new Vector3(0.35, 0.85, 0.4).normalize()

/** The glint off it: a small star where the landing light or the sun catches the metal, twinkling as the view moves. */
function createGlint() {
  const strength = uniform(0)
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending })
  const at = uv().sub(0.5).mul(2)
  const star = exp(at.x.abs().mul(-5)).mul(exp(at.y.abs().mul(-42))).add(exp(at.y.abs().mul(-5)).mul(exp(at.x.abs().mul(-42))))
  const round = exp(length(at).mul(-9))
  material.colorNode = vec3(1, 0.97, 0.86).mul(star.add(round)).mul(strength).mul(float(1).sub(smoothstep(0.7, 1, length(at))))
  const sprite = new Sprite(material)
  sprite.renderOrder = 2.3
  sprite.visible = false
  return { sprite, strength, material }
}

export function createMeteorite() {
  const group = new Group()
  group.name = 'meteorite'
  const color = soil()
  const head = glowSprite('#ffc890', 2.4)
  const flash = glowSprite('#ffd9a8', 9)
  const tail = createTail()
  const cloud = createCloud()
  const crater = createCrater(color)
  const piece = createPiece()
  const glint = createGlint()
  glint.sprite.position.copy(piece.mesh.position).add(new Vector3(0.01, 0.03, 0.01))
  group.add(crater.mesh, crater.stones, piece.mesh, glint.sprite, cloud.sprite, tail.mesh, head.sprite, flash.sprite)

  const [at, back, eye, to] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  /** Draws a point in the sky no further off than `farthest`, in the same direction. The share its size shrinks by. */
  const nearer = (point: Vector3) => {
    const metres = to.subVectors(point, eye).length()
    const share = Math.min(1, farthest / Math.max(metres, 1))
    point.copy(eye).addScaledVector(to, share)
    return share
  }

  return {
    group,
    /** `still`: asleep, when only what stays is drawn. */
    update(live: Pick<Campaign, 'meteorite' | 'absSeconds' | 'missions' | 'analysed'>, camera: Camera, still = false) {
      const since = sinceImpact(live)
      const down = since != null && since >= 0
      eye.copy(camera.position)
      blastShown.value = down ? 1 : 0
      const near = down && Math.hypot(eye.x - impactSite.x, eye.z - impactSite.z) < seenWithin
      crater.mesh.visible = near
      crater.stones.visible = near
      piece.mesh.visible = near && pieceOut(live)

      const burn = since == null || still ? 0 : fireballBurn(since)
      head.sprite.visible = burn > 0
      tail.mesh.visible = burn > 0
      if (since != null && burn > 0) {
        fireballAt(since, at)
        fireballAt(since - 2.6 * burn, back)
        const share = nearer(at)
        back.sub(eye).multiplyScalar(share).add(eye)
        const wide = 700 * share * (0.45 + 0.55 * burn)
        head.sprite.position.copy(at)
        head.sprite.scale.setScalar(wide * Math.max(0.35, Math.min(1, -since / 1.5)))
        head.strength.value = 1.6 * burn
        tail.place(at, back, wide * 0.055, eye)
        tail.strength.value = 2.2 * burn
      }

      const left = since == null || still ? 0 : flashLeft(since)
      flash.sprite.visible = left > 0.004
      if (left > 0.004) {
        flash.sprite.position.copy(impactGround)
        flash.sprite.position.y += 6
        flash.sprite.scale.setScalar(260 + 160 * (1 - left))
        flash.strength.value = 3 * left
      }

      cloud.sprite.visible = down && !still && since < look.cloud.seconds
      cloud.since.value = down ? since : 0

      // The metal catches the landing light from well off, and the sun a little.
      const spot = glint.sprite.position
      const metres = eye.distanceTo(spot)
      let shine = 0
      if (piece.mesh.visible && metres < 130) {
        to.subVectors(spot, airLight.lampAt.value)
        const reach = to.length()
        const aimed = to.normalize().dot(airLight.lampAim.value)
        const edge = airLight.lampEdge.value
        const beam = Math.min(1, Math.max(0, (aimed - edge) / Math.max(airLight.lampCore.value - edge, 1e-3)))
        const lamp = airLight.lamp.value.g * beam * Math.max(0, 1 - reach / 70)
        const day = airLight.sky.value.g * 0.22
        // Each face flashes for a moment as the angle changes.
        to.subVectors(eye, spot).normalize()
        const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(to.x * 37 + to.y * 23) * Math.sin(to.z * 41 + (since ?? 0) * 1.7))
        shine = (lamp + day) * twinkle
      }
      glint.sprite.visible = shine > 0.01
      glint.strength.value = Math.min(3, shine * 1.6)
      // Grows with distance so it stays in sight, and rises with its size so the ground doesn't cut it.
      const size = 0.06 + metres * 0.06
      glint.sprite.scale.setScalar(size)
      spot.y = piece.mesh.position.y + size * 0.3
    },
    dispose() {
      for (const each of [head.material, flash.material, cloud.material, piece.material, glint.material, ...crater.materials]) each.dispose()
      for (const each of [piece.geometry, ...crater.geometries]) each.dispose()
      crater.stones.dispose()
      tail.dispose()
    },
  }
}
