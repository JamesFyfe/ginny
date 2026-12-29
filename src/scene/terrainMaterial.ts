import type { Texture } from 'three'
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { abs, atan, cameraViewMatrix, float, log2, materialColor, max, mix, normalView, normalWorldGeometry, positionViewDirection, positionWorld, select, sin, smoothstep, specularColor, specularColorBlended, specularF90, texture, vec2, vec3, vec4, vertexColor } from 'three/tsl'
import { mapLayout, plan } from '../config/map.ts'
import { blastStreaks } from './blastNodes.ts'
import { sandStreamers } from './dustNodes.ts'
import { devilShadow } from './dustDevilColumn.ts'
import { dustDevilTracks } from './trackNodes.ts'
import { landingMarks } from './landingMarkNodes.ts'
import { wheelTracks } from './wheelTrackNodes.ts'
import { bedTilt, contactReach, contacts, contactWaves, gorges, lavaFadeIn, lavaFill, riverFoot, strataWaves } from '../game/strata.ts'
import { strataRelief } from './strataRelief.ts'
import { hillMap } from './hillTexture.ts'
import { lavaMap } from './lavaTexture.ts'
import { sandTexture } from './lakeTexture.ts'
import { groundTiles } from './groundTiles.ts'

/**
 * Dust and sand hardly shine. The standard material gives everything the gloss of smooth
 * stone, which seen low toward the sun turned the ground into a pale sheet.
 */
class DustyMaterial extends MeshStandardNodeMaterial {
  setupSpecular() {
    specularColor.assign(vec3(0.018))
    specularColorBlended.assign(vec3(0.018))
    specularF90.assign(0.3)
  }
}

/** Bare basalt, and the dust that lies over old lava. Linear. */
const basaltRock = vec3(0.052, 0.049, 0.047)
const lavaDust = vec3(0.235, 0.137, 0.083)

/** Fine bedding follows world elevation even on near-vertical triangles.
 * The broad beds and the map view share the vertex colours in groundColor. */
export function terrainMaterial(grain: Texture) {
  const material = new DustyMaterial()
  material.roughness = 0.98
  const p = positionWorld
  // The mesh's own normal. `normalWorld` would be the finished one, and make the shader work all of this out twice.
  const facing = normalWorldGeometry
  const gorge = gorges.map(({ east, north }) => smoothstep(east[0], east[1], p.x).mul(float(1).sub(smoothstep(east[2], east[3], p.x)))
    .mul(smoothstep(north[0], north[1], p.z.negate())).mul(float(1).sub(smoothstep(north[2], north[3], p.z.negate()))))
    .reduce((a, b) => max(a, b))
  const face = float(1).sub(smoothstep(0.32, 0.78, facing.y))
  const slope = float(1).sub(smoothstep(0.89, 0.99, facing.y))
  // The layered hills show the canyon's beds. On the delta's front the middle ones lie tilted.
  const hills = hillMap()
  const hill = texture(hills.texture, p.xz.sub(vec2(hills.minX, hills.minZ)).div(vec2(hills.sizeX, hills.sizeZ)))
  const tilted = smoothstep(hill.b.sub(1.5), hill.b.add(1.5), p.y).mul(float(1).sub(smoothstep(hill.a.sub(1.5), hill.a.add(1.5), p.y)))
  const canyon = max(gorge, hill.r)
  // strataLevel in game/strata.ts.
  const waves = (list: typeof strataWaves | typeof contactWaves) => list
    .map(({ height, east, south }) => sin(p.x.mul(east).add(p.z.mul(south))).mul(height)).reduce((a, b) => a.add(b))
  const even = p.y.sub(hill.g.mul(tilted)).add(waves(strataWaves)).toVar()
  const nearContact = [contacts.river, contacts.lava]
    .map((contact) => float(1).sub(even.sub(contact).div(contactReach).pow2()).max(0).pow2()).reduce((a, b) => a.add(b))
  const height = even.add(nearContact.mul(waves(contactWaves))).toVar()
  // The beds climb east with the land: bedClimb there.
  const eased = (d: Node<'float'>, round: number) => {
    const over = d.add(round).clamp(0, 2 * round)
    return over.mul(over).div(4 * round).add(d.sub(round).max(0))
  }
  const climb = ({ from, to, round, slope }: typeof bedTilt.river | typeof bedTilt.lake) =>
    eased(p.x.sub(from), round).sub(eased(p.x.sub(to), round)).mul(slope)
  const { north } = bedTilt
  const northward = p.z.negate().sub(north.from).clamp(0, north.to - north.from).mul(north.slope).mul(float(1).sub(smoothstep(north.fade[0], north.fade[1], p.x)))
  const level = height.add(select(height.lessThan(contacts.river), climb(bedTilt.lake).negate(), northward.sub(climb(bedTilt.river)).add(riverFoot))).toVar()

  // At grazing angles one pixel can span metres of ground. Blend repeating
  // detail towards its mean before individual repeats become a screen pattern.
  // Use the projected footprint so zooming in restores the fine texture.
  const footprint = max(p.dFdx().length(), p.dFdy().length()).toVar()
  // Hard beds stand out of steep rock and the soft ones between wear back.
  // Stretches of wall are worn smooth, or dusted over, and hardly show them.
  const tiles = groundTiles()
  const { drifts, detail, ropes } = tiles
  const worn = drifts(vec2(p.x.add(p.z.mul(0.7)), p.y.mul(2.3).add(p.z.mul(0.4))).div(211)).a
  const steep = float(1).sub(smoothstep(0.5, 0.86, facing.y)).mul(canyon).mul(mix(0.5, 1, smoothstep(0.3, 0.5, worn)))
  // The lava over the river beds thins out westward in tongues. Round the tube's mouth it fills an old valley.
  const lip = plan(mapLayout.tube.points[1])
  const capped = smoothstep(lavaFadeIn.from, lavaFadeIn.to, p.x)
  const lavaHere = capped.add(worn.sub(0.5).mul(capped).mul(float(1).sub(capped)).mul(2.4)).toVar()
  const filled = float(1).sub(smoothstep(lavaFill.from, lavaFill.to, p.xz.sub(vec2(lip.x, lip.z)).length()))
  const lavaFoot = mix(float(contacts.lava), lavaFill.base, filled).toVar()
  const ledges = strataRelief({
    level,
    lavaFrom: select(lavaHere.greaterThan(0.5), lavaFoot, 1e4),
    strength: steep,
    footprint,
  })
  // The rock seen at this pixel lies behind the drawn surface.
  const r = p.add(ledges.shift).toVar()
  // That rock jumps back at the edge of each ledge. Pick the mip level by the drawn surface, which does not.
  const behind = (map: (uv: Node<'vec2'>) => ReturnType<typeof detail>, uv: (at: typeof r) => Node<'vec2'>) =>
    map(uv(r)).grad(uv(p.toVar()).dFdx(), uv(p.toVar()).dFdy())
  const grains = (uv: Node<'vec2'>) => texture(grain, uv)
  // Grit runs along each wall, not down it at a slant.
  const alongZ = abs(facing.x).greaterThan(abs(facing.z))
  const upright = facing.y.lessThan(0.6)
  const gritUv = (at: typeof r) => select(upright, vec2(select(alongZ, at.z, at.x), at.y.negate()), vec2(p.x.add(p.z.mul(0.41)), p.z.sub(p.y)))
  const grit = behind(grains, (at) => gritUv(at).mul(0.081)).r

  const lake = smoothstep(-1100, -950, p.x).mul(float(1).sub(smoothstep(350, 500, p.x)))
    .mul(smoothstep(-1150, -1000, p.z)).mul(float(1).sub(smoothstep(300, 450, p.z)))
  const quarry = mapLayout.quarry
  const centre = plan(quarry.at)
  const radius = p.xz.sub(vec2(centre.x, centre.z)).length()
  const bowl = float(1).sub(smoothstep(quarry.radius - 60, quarry.radius + 110, radius))
  const wall = bowl.mul(smoothstep(quarry.floorRadius, quarry.floorRadius + 95, radius))
  const outcrop = max(lake, bowl)
  // The volcano is bare rubble and broken lava from its rim to the apron.
  const cinder = mapLayout.volcano
  const vent = plan(cinder.at)
  const away = p.xz.sub(vec2(vent.x, vent.z))
  const east = away.x.div(away.length().max(1))
  const south = away.y.div(away.length().max(1))
  // The same outline as volcanoFoot in game/volcano.ts.
  const foot = mix(smoothstep(-0.92, -0.15, east), smoothstep(-0.15, 0.55, east), smoothstep(-0.4, 0.4, south))
    .mul(cinder.spread).add(cinder.baseRadius)
  const mons = float(1).sub(smoothstep(0.86, 1.04, away.length().div(foot)))
  // The lava hills west of it carry a thinner cover of the same rubble.
  const rubble = max(mons, smoothstep(3080, 3420, p.x).mul(float(1).sub(smoothstep(1900, 2300, away.length()))).mul(0.6))
  const soil = sandTexture()
  const flows = lavaMap()
  material.addEventListener('dispose', () => {
    tiles.dispose()
    soil.dispose()
    ledges.dispose()
    flows.texture.dispose()
    hills.texture.dispose()
  })
  // Overlap rotated noise fields at unrelated scales. The broad fields
  // displace the shorter ones, so individual tiles never line up in rows.
  const field = (uv: typeof p.xz) => drifts(uv).a.sub(0.5)
  const rotated = vec2(p.x.mul(0.8).add(p.z.mul(0.6)), p.z.mul(0.8).sub(p.x.mul(0.6)))
  const basin = field(rotated.div(vec2(983, 1463)))
  const ridge = field(p.xz.div(613).add(basin.mul(0.13)))
  const sweep = p.xz.add(vec2(basin, ridge).mul(63))
  const sheet = field(sweep.div(vec2(247, 373)))
  const patch = field(vec2(sweep.y.negate(), sweep.x).div(103).add(sheet.mul(0.09)))
  const uv = sweep.add(vec2(sheet, patch).mul(vec2(13, 5)))
  const gravel = mix(texture(soil, uv.div(4)), vec4(128 / 255), smoothstep(0.12, 0.65, footprint))
  // A second, rotated pass keeps individual sand grains visible near the camera.
  const fineUv = vec2(p.x.add(p.z.mul(0.6)), p.z.sub(p.x.mul(0.6)))
  const fine = mix(texture(soil, fineUv).a, 0.5, smoothstep(0.03, 0.15, footprint))
  const weights = facing.mul(facing)
  const bedX = behind(detail, (at) => at.zy.div(13))
  const bedY = detail(uv.div(13))
  const bedZ = behind(detail, (at) => at.xy.div(13))
  const bed = bedX.mul(weights.x).add(bedY.mul(weights.y)).add(bedZ.mul(weights.z))
  const bedDetail = float(1).sub(smoothstep(0.5, 2.2, footprint))
  const crust = mix(vec4(0.5, 0.5, 0.52, 0.5), bed, bedDetail)
  const drift = detail(uv.div(71)).a.sub(0.5)
  // Dust pools on gentler slopes, broken up by tongues of exposed rock.
  const bare = smoothstep(0.026, 0.16, float(1).sub(facing.y).add(crust.a.sub(0.5).mul(0.19)).add(drift.mul(0.11)))
  const dust = drift.mul(0.65).add(crust.a.sub(0.5).mul(0.6))
  // Combine long wind streaks with local dust pockets. Scoured areas
  // retain the orange gravel, while smoother dark sand buries the chips.
  const loose = float(1).sub(smoothstep(0.018, 0.1, float(1).sub(facing.y)))
  const sediment = basin.mul(1.18).add(sheet.mul(0.58)).add(patch.mul(0.3)).add(dust.mul(0.36))
  // Fractured rock breaks through on the high lip.
  // Vary exposure across the slopes to leave pockets of sand in the gaps.
  const brink = wall.mul(smoothstep(quarry.rim - 36, quarry.rim - 12, p.y))
  const blocks = brink.mul(smoothstep(-0.28, 0.16, patch.add(drift).add(slope.mul(0.34))))
  // Sand blows in and stays on the crater's floor, in ripples, with low rubble between.
  const sink = float(1).sub(smoothstep(quarry.floorRadius - 40, quarry.floorRadius + 60, radius.add(sheet.mul(90)))).mul(loose)
  const flats = smoothstep(0.1, 0.34, ridge.sub(sheet.mul(0.43)).add(patch.mul(0.54))
    .add(crust.a.sub(0.5).mul(0.42))).mul(loose).mul(float(1).sub(sink.mul(0.8)))
  const pavement = max(flats, blocks)
  const dark = smoothstep(-0.12, 0.18, sediment.add(bowl.mul(0.08)).add(sink.mul(0.16))).mul(loose).mul(float(1).sub(pavement))
  const ripples = drifts(uv.div(12))
  const rippleWeight = max(dark.mul(0.74), sink.mul(0.6)).mul(bedDetail)
  const cover = float(1).sub(max(bare, pavement)).mul(mix(0.65, 1, outcrop)).mul(float(1).sub(dark.mul(mix(0.78, 0.4, sink))))
  const chips = float(0.82).sub(dust.mul(1.4)).clamp(0.24, 1.1).mul(cover)
  const sand = gravel.a.sub(128 / 255).mul(1.3).add(fine.sub(0.5).mul(1.12))
    .add(dust.mul(0.48)).mul(float(1).sub(face))
    .add(gravel.b.sub(128 / 255).mul(chips))
  const stone = crust.b.sub(0.52)
  // Only short, steep exposures retain a trace of bedding.
  const strata = p.y.add(sheet.mul(3)).add(drift.mul(0.86)).add(stone.mul(0.42))
  const layers = sin(strata.mul(0.73)).mul(0.085).mul(wall).mul(bare)
    .mul(smoothstep(-0.18, 0.14, ridge.add(patch)))
  const rock = stone.mul(1.27).add(crust.a.sub(0.5).mul(0.24)).add(drift.mul(0.17))
  // Project the wider joints across vertical faces as well as benches.
  // Use different scales along each axis to break up the finer 13 m tile.
  const joint = vec3(43, 32, 37)
  const sideX = ledges.cliff(r.div(joint).zy, p.div(joint).zy)
  const sideY = ledges.cliff(uv.div(vec2(43, 37)))
  const sideZ = ledges.cliff(r.div(joint).xy, p.div(joint).xy)
  const fault = sideX.ba.mul(weights.x).add(sideY.ba.mul(weights.y)).add(sideZ.ba.mul(weights.z))
  // Tall joints cut across the beds. Pale exposed blocks and small iron
  // stains vary across the face as well as with depth.
  const jointUv = vec2(p.x.add(p.z.mul(0.83)).add(drift.mul(2)), level)
  const joints = ledges.cliff(jointUv.div(vec2(31, 84)))
  const mineral = joints.b.sub(0.5).add(fault.x.sub(0.5).mul(0.55)).add(patch.mul(0.65))
  const pale = smoothstep(0.03, 0.36, mineral)
  const rust = float(1).sub(smoothstep(-0.36, -0.12, mineral))
  const bedded = canyon.mul(smoothstep(0.93, 0.7, facing.y))
  const tint = vec3(0.54, 0.58, 0.53).mul(pale).add(vec3(0.28, -0.04, -0.12).mul(rust))
    .mul(face).mul(canyon).mul(0.3).add(1)
    .mul(mix(vec3(1), ledges.sediment, bedded))
  // Each block weathers to its own shade. Hollows are darker shale, out of the light.
  const blocky = ledges.shade.sub(0.5).mul(0.5).add(ledges.out.sub(0.6).mul(0.16)).mul(steep)
  // A coarser pass keeps fragments visible from the opposite bank.
  // Warp it with the dust fields and thin it out on the sandy floor.
  const fragments = behind(grains, (at) => gritUv(at).add(vec2(sheet, patch).mul(9)).div(53)).r
  const scatter = slope.mul(0.65).add(0.35).mul(drift.add(0.85))
  const relief = grit.sub(0.69).mul(2.1).mul(slope).add(blocky)
    .add(fragments.sub(0.70).mul(3.6).mul(scatter))
    .sub(joints.a.mul(0.5).add(fault.y.mul(0.16)).mul(face))
  // Blocks and rubble at several sizes, so the slope stays rough from across the
  // foothills. The tiles are stretched and turned apart to hide their repeats.
  const heap = rotated.add(vec2(p.y.mul(0.6), p.y.mul(-0.8))).add(vec2(sheet, patch).mul(37))
  const blocksWide = detail(heap.div(vec2(131, 173)))
  const nearX = detail(p.zy.div(vec2(47, 41)))
  const nearY = detail(p.xz.add(vec2(patch, sheet).mul(19)).div(vec2(47, 41)))
  const nearZ = detail(p.xy.div(vec2(47, 41)))
  const near = nearX.b.mul(weights.x).add(nearY.b.mul(weights.y)).add(nearZ.b.mul(weights.z)).sub(0.53)
  // Sheets seen from above smear down a cliff, so leave those faces to the projected rock.
  const clinker = blocksWide.b.sub(0.53).mul(0.95).add(fragments.sub(0.7).mul(1.5)).add(grit.sub(0.69).mul(0.9))
    .mul(float(1).sub(face.mul(0.85))).add(near.mul(face.mul(0.5).add(0.85))).sub(fault.y.mul(0.35).mul(slope))
  // Ropes follow each flow round its bends. Two sizes keep them in sight from near and far.
  const flow = texture(flows.texture, p.xz.sub(vec2(flows.minX, flows.minZ)).div(vec2(flows.sizeX, flows.sizeZ)))
  const reach = flow.ba.length()
  const frozen = smoothstep(0.2, 0.42, reach)
  const rope = ropes(flow.rg)
  const ropeFar = ropes(flow.rg.mul(0.37))
  // Dust and sand lie over most of a lava plain, and overlap a flow's margins in tongues. Rock
  // shows on its swells and humps and on slopes, and the crests of its ropes come through first.
  const crests = rope.b.sub(0.5).mul(0.3).add(ropeFar.b.sub(0.5).mul(0.3)).add(stone.mul(0.42)).mul(bedDetail.mul(0.7).add(0.3))
  const swept = smoothstep(-0.03, 0.07, sheet.mul(0.62).add(patch.mul(0.5)).add(ridge.mul(0.35)).add(drift.mul(0.4)).add(crests)
    .add(slope.mul(0.3)).add(float(1).sub(facing.y).mul(1.4)).sub(float(1).sub(smoothstep(0.5, 1, reach)).mul(0.3)).add(mons.mul(0.09)).sub(0.03))
  const buried = frozen.mul(float(1).sub(swept)).toVar()
  const melt = frozen.sub(buried)
  const lava = rope.b.sub(0.5).mul(1.35).add(ropeFar.b.sub(0.5).mul(1.25)).sub(rope.a.mul(0.3)).add(clinker.mul(0.7)).add(stone.mul(1.1))
  // The volcano's slopes are loose cinder. It creeps downhill in faint streaks, round broken ribs of lava.
  const turn = atan(south, east.negate()).div(2 * Math.PI)
  const run = away.length()
  const streaks = (turns: number, length: number) => drifts(vec2(turn.mul(turns).add(sheet.mul(0.12)), run.div(length)))
    .level(log2(footprint.mul(512 * turns / (2 * Math.PI)).div(run.max(80)).max(1))).a.sub(0.5)
  const creep = streaks(11, 3900).mul(0.6).add(streaks(37, 1700).mul(0.6)).toVar()
  const ribs = smoothstep(0.05, 0.24, patch.mul(0.7).add(drift.mul(0.5)).sub(creep.mul(0.8)).add(face.mul(0.3))).mul(mons)
  const cinders = mons.mul(float(1).sub(ribs)).mul(slope).mul(float(1).sub(melt))
  const exposedRock = max(max(pavement, outcrop.mul(bare)), ribs.mul(slope).mul(0.75)).mul(float(1).sub(melt))
  const exposure = exposedRock.add(canyon.mul(slope)).add(mons.mul(slope.mul(0.6).add(0.3)).mul(max(mix(0.4, 1.1, ribs), face))).clamp(0, 1)
  const weathering = fault.x.sub(0.5).mul(0.69).sub(fault.y.mul(0.54))
  // Exposed blocks and deep joints continue from the lip into the darker talus.
  const scarp = brink.mul(face)
  const talus = blocks.mul(brink).mul(slope)
  const fractures = float(1).sub(canyon.mul(0.65)).mul(fault.x.sub(0.5).mul(0.75).sub(fault.y.mul(0.65)).add(stone.mul(0.5)))
  const brightness = mix(sand, rock.mul(mix(1, 0.5, canyon.mul(slope))), exposedRock).add(relief.mul(canyon)).sub(talus.mul(0.14))
    .add(fractures.mul(max(scarp, blocks.mul(wall).mul(0.45))))
    .add(mix(clinker.mul(rubble).mul(float(1).sub(cinders.mul(0.45))), lava, melt).add(creep.mul(cinders).mul(0.42)).add(stone.mul(0.7).sub(fault.y.mul(0.4)).mul(mons).mul(face)))
    .add(layers).add(ripples.b.sub(128 / 255).mul(rippleWeight))
    .add(weathering.mul(exposure).mul(mix(1, 0.4, canyon.mul(slope)))).add(stone.mul(canyon).mul(slope).mul(0.62)).add(1)
  // Match the mean colour of the shared grain map. Pale dust softens the
  // red of the underlying soil, leaving warmer patches where it blows away.
  const powder = vec3(-0.16, 0.2, 0.58).mul(dust).mul(cover).add(1)
  const sandTint = mix(mix(vec3(1), vec3(0.9, 0.96, 1.02), pavement), vec3(0.54, 0.62, 0.71), dark)
  // The mesh's colours are the ground's on the whole. Basalt in a cliff, and dust on lava, have colours of their own.
  // Clamped, since at the edge of a far triangle they can be read past its corners and come out many times too bright.
  // So they are multiplied in here, not by `vertexColors`, which would use them as read.
  const ground = vertexColor().rgb.clamp(0, 1).toVar()
  const painted = ground.max(0.01)
  const own = (color: Node<'vec3'>) => color.div(painted)
  // A film of dust dulls the black, thicker in the hollows.
  const film = mix(vec3(2.3, 1.85, 1.55), vec3(1.35, 1.3, 1.25), smoothstep(-0.2, 0.25, lava))
  const cap = bedded.mul(smoothstep(0.42, 0.58, lavaHere)).mul(smoothstep(-0.25, 0.25, ledges.level.sub(lavaFoot))).mul(0.94)
  // So has the broken lava where it stands out of the volcano's cinder.
  const crag = mons.mul(face).mul(float(1).sub(melt)).mul(0.75)
  const groundTint = materialColor.xyz.mul(mix(sandTint, vec3(1), max(canyon.mul(0.64), mons))).mul(vec3(0.71, 0.69, 0.68)).mul(mix(mix(tint, own(basaltRock.mul(ledges.basalt).mul(1.4)), cap), own(lavaDust.mul(1.35)), buried.mul(0.88)).mul(mix(vec3(1), film, melt)).mul(mix(vec3(1), own(basaltRock.mul(vec3(1.35, 1.5, 1.62))), crag))).mul(powder).mul(brightness.clamp(0.35, 1.75)).mul(mix(1, ledges.open, 0.55))
  // Percy's wheels press into sand and only scuff bare rock.
  const softness = float(1).sub(max(max(pavement, melt), slope.mul(0.6)).mul(0.55))
  const wheels = wheelTracks(dustDevilTracks(groundTint, footprint), softness, footprint)
  material.colorNode = devilShadow(sandStreamers(blastStreaks(landingMarks(wheels.color, softness, footprint)))).mul(ground)

  // Combine slopes in world space before projecting onto the terrain.
  const gx = sideX.rg.mul(2).sub(1).mul(1.35).add(bedX.rg.sub(128 / 255).mul(2).mul(bedDetail))
  const gy = sideY.rg.mul(2).sub(1).mul(1.35).add(bedY.rg.sub(128 / 255).mul(2).mul(bedDetail))
  const gz = sideZ.rg.mul(2).sub(1).mul(1.35).add(bedZ.rg.sub(128 / 255).mul(2).mul(bedDetail))
  const stoneSlope = vec3(0, gx.y, gx.x).mul(weights.x)
    .add(vec3(gy.x, 0, gy.y).mul(weights.y))
    .add(vec3(gz.x, gz.y, 0).mul(weights.z))
  const heapSlope = blocksWide.rg.add(nearY.rg).sub(256 / 255).mul(0.9).mul(weights.y)
  const sandSlope = gravel.rg.sub(128 / 255).mul(2).mul(chips)
    .add(ripples.rg.sub(128 / 255).mul(2).mul(rippleWeight))
  const perturb = stoneSlope.mul(exposure).add(ledges.tilt).add(vec3(sandSlope.x, 0, sandSlope.y))
    .add(vec3(heapSlope.x, 0, heapSlope.y)
      .add(vec3(0, nearX.g, nearX.r).sub(vec3(0, 128 / 255, 128 / 255)).mul(weights.x.mul(0.9)))
      .add(vec3(nearZ.r, nearZ.g, 0).sub(vec3(128 / 255, 128 / 255, 0)).mul(weights.z.mul(0.9))).mul(rubble))
  const outward = flow.ba.div(flow.ba.length().max(0.001))
  const ropeSlope = rope.rg.add(ropeFar.rg).sub(1).mul(2.1).mul(melt)
  const wrinkled = perturb.mul(float(1).sub(melt.mul(0.8))).add(stoneSlope.mul(melt).mul(0.8)).add(wheels.slope)
    .add(vec3(outward.x.mul(ropeSlope.x).sub(outward.y.mul(ropeSlope.y)), 0, outward.y.mul(ropeSlope.x).add(outward.x.mul(ropeSlope.y))))
  const tangent = wrinkled.sub(facing.mul(wrinkled.dot(facing)))
  const viewSlope = cameraViewMatrix.mul(vec4(tangent, 0)).xyz
  // Rock tilted past edge-on to the camera would mirror the sky in a pale line. Turn it back.
  const bent = normalView.add(viewSlope).normalize()
  material.normalNode = bent.add(positionViewDirection.mul(float(0.12).sub(bent.dot(positionViewDirection)).max(0))).normalize()
  // Ledges shade the beds under them from the sun, and the hollows from the sky.
  material.receivedShadowNode = ((shadow: Node<'vec4'>) => shadow.mul(ledges.lit)) as unknown as typeof material.receivedShadowNode
  material.aoNode = ledges.open
  return material
}
