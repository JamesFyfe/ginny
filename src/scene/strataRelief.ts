import { Break, Fn, If, Loop, abs, cameraPosition, float, floor, int, log2, max, mix, normalWorldGeometry, positionWorld, renderGroup, select, step, texture, uniformArray, vec2, vec3, vec4 } from 'three/tsl'
import { Vector3, type Node } from 'three/webgpu'
import { contacts, lavaBeds, strata, strataDepth, strataFoot, strataHeight, strataTints, strataTintSteps } from '../game/strata.ts'
import { skyUniforms } from './skyNodes.ts'
import { strataSlopeRange, strataTexels, strataTile, rockLayers, rockTiles, cliffRepeats } from './strataTexture.ts'
import { sharedUniform } from './sharedUniform.ts'

/** Looks along each line of sight, and toward the sun. The Graphics setting picks them (Terrain.tsx). */
export const strataSteps = { view: sharedUniform(12, 'int'), sun: sharedUniform(5, 'int') }

type Inputs = {
  /** Height among the beds, metres: strataLevel in game/strata.ts. */
  level: Node<'float'>
  /** The level above which the rock is lava, or far overhead where there is none. */
  lavaFrom: Node<'float'>
  /** How much of the relief there is, 0..1. */
  strength: Node<'float'>
  /** Metres of ground one pixel spans. */
  footprint: Node<'float'>
}

/**
 * Ledges and hollows in the beds on steep rock. Each line of sight is followed into the
 * wall until it meets rock, so near ledges hide the hollows behind them and slide
 * across them as Ginny moves; a second, shorter walk toward the sun finds the shadow
 * each ledge throws on the beds below. The mesh stays as it is.
 */
export function strataRelief({ level, lavaFrom, strength, footprint }: Inputs) {
  const map = rockTiles()
  const texel = strataTile.width / strataTexels
  const lavaFoot = lavaFrom.toVar()
  /** The layer of the texture that holds a level. Every layer has a level at the same row. */
  const layerAt = (level: Node<'float'>) => select(level.greaterThan(lavaFoot), int(rockLayers.lava),
    int(floor(level.sub(strataFoot).div(strataHeight)).clamp(0, rockLayers.slabs - 1))) as unknown as Node<'int'>
  const tileUv = (at: Node<'vec2'>) => at.sub(vec2(0, strataFoot)).div(vec2(strataTile.width, strataTile.height))
  /** Where the sight meets rock: metres along the wall's axis, metres up, metres in, and light from the sun. */
  const found = Fn(() => {
    const p = positionWorld
    const amount = strength.toVar()
    const normal = normalWorldGeometry.toVar()
    const lod = log2(max(footprint.div(texel), 1)).toVar()
    // Walls facing mostly east or west run along z, the others along x.
    const alongZ = step(abs(normal.z), abs(normal.x)).toVar()
    const rise = level.toVar()
    const bearing = mix(p.x, p.z, alongZ).toVar()
    const start = vec2(bearing, rise).toVar()
    const at = start.toVar()
    const depth = float(0).toVar()
    const lit = float(1).toVar()
    If(amount.greaterThan(0.02).and(footprint.lessThan(0.9)), () => {
      const room = amount.mul(strataDepth).toVar()
      const height = (at: Node<'vec2'>) => texture(map, tileUv(at)).depth(layerAt(at.y)).level(lod).r
      const onWall = (d: Node<'vec3'>) => vec2(mix(d.x, d.z, alongZ), d.y)
      const eye = cameraPosition.sub(p).normalize().toVar()
      const facing = max(eye.dot(normal), 0.14).toVar()
      const reach = onWall(eye).mul(room.div(facing).negate()).toVar()
      const stride = float(1).div(float(strataSteps.view)).toVar()
      const t = float(0).toVar()
      const before = float(0).toVar()
      const gap = float(0).toVar()
      Loop(strataSteps.view, () => {
        gap.assign(float(1).sub(height(start.add(reach.mul(t)))).sub(t))
        If(gap.lessThanEqual(0), () => {
          // Between the last look above the rock and the first inside it.
          t.subAssign(stride.mul(gap.negate().div(max(before.sub(gap), 1e-4))))
          Break()
        })
        before.assign(gap)
        t.addAssign(stride)
      })
      t.assign(t.clamp(0, 1))
      at.assign(start.add(reach.mul(t)))
      depth.assign(t.mul(room))
      const sun = skyUniforms.sunDirection
      const toward = sun.dot(normal).toVar()
      If(toward.greaterThan(0.01).and(depth.greaterThan(0.02)), () => {
        // Out of the hollow toward the sun, no farther than a tall ledge could shade.
        const way = depth.div(max(toward, 0.05)).min(4.5).toVar()
        const slide = onWall(sun).mul(way).toVar()
        const climb = way.mul(toward).toVar()
        const share = float(0).toVar()
        const hidden = float(0).toVar()
        Loop(strataSteps.sun, () => {
          share.addAssign(float(1).div(float(strataSteps.sun)))
          const above = depth.sub(climb.mul(share)).sub(room.mul(float(1).sub(height(at.add(slide.mul(share))))))
          hidden.assign(max(hidden, above.div(room.mul(0.14))))
        })
        lit.assign(float(1).sub(hidden.clamp(0, 1)))
      })
    })
    return vec4(at, depth, lit)
  })().toVar()
  const uv = tileUv(found.xy)
  const layer = layerAt(found.y).toVar()
  const lod = log2(max(footprint.div(texel), 1))
  const rock = texture(map, uv).depth(layer).level(lod)
  // Rock that stands behind its surroundings sees less of the sky.
  const around = texture(map, uv).depth(layer).level(lod.add(3.6)).r
  const open = float(1).sub(around.sub(rock.r).mul(1.15).clamp(0, 0.5).mul(strength))
  // Each kind of rock has its own colour. Halfway between two steps the colours are mixed.
  const beds = strataTints(strata), flows = strataTints(lavaBeds)
  const tints = uniformArray([...beds, ...flows].map((tint) => new Vector3(...tint)), 'vec3').setGroup(renderGroup)
  const tintAt = (n: Node<'int'>) => tints.element(n) as unknown as Node<'vec3'>
  const place = found.y.sub(strataFoot).mul(strataTintSteps).sub(0.5).clamp(0, beds.length - 1.001).toVar()
  const sediment = mix(tintAt(int(place)), tintAt(int(place).add(1)), place.fract())
  const flowPlace = found.y.sub(contacts.lava).mul(strataTintSteps).sub(0.5).add(flows.length * 8).toVar()
  const flowAt = (n: Node<'int'>) => tintAt(n.mod(int(flows.length)).add(int(beds.length)))
  const basalt = mix(flowAt(int(flowPlace)), flowAt(int(flowPlace).add(1)), flowPlace.fract())
  const slope = rock.gb.sub(128 / 255).mul(2 * 255 / 254 * strataSlopeRange * strataDepth)
  const axis = select(abs(normalWorldGeometry.x).greaterThan(abs(normalWorldGeometry.z)), vec3(0, 0, 1), vec3(1, 0, 0))
  return {
    /** The broken rock of cliffTexture.ts, which shares this texture. `smooth` is the same place without jumps, to pick the mip level by. */
    cliff: (at: Node<'vec2'>, smooth = at) => {
      const drawn = smooth.div(cliffRepeats)
      return texture(map, at.div(cliffRepeats)).depth(int(rockLayers.cliff)).grad(drawn.dFdx(), drawn.dFdy())
    },
    dispose: () => map.dispose(),
    out: rock.r,
    shade: rock.a,
    /** Level among the beds of the rock seen at this pixel. */
    level: found.y,
    /** Multiplies the colour of the cliff where it is lake or river beds. */
    sediment,
    /** Multiplies the colour of the lava where it is lava. */
    basalt,
    /** 0 in the shadow of a ledge. */
    lit: found.w,
    open,
    /** Add to the normal. Rock leans away from the way it stands farther out. */
    tilt: axis.mul(slope.x).add(vec3(0, slope.y, 0)).mul(strength).negate(),
    /** Metres from the drawn surface to the rock behind it, along the line of sight. */
    shift: cameraPosition.sub(positionWorld).normalize().mul(found.z.div(max(cameraPosition.sub(positionWorld).normalize().dot(normalWorldGeometry), 0.14)).negate()),
  }
}
