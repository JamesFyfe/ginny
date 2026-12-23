import { rockKeepOuts } from '../config/keepOuts.ts'
import { rockArea, rockAssets } from '../config/rocks.ts'
import { siteRocks } from '../config/sites.ts'
import { stormTuning } from '../config/storm.ts'
import { terrainTuning } from '../config/tuning.ts'
import { withFixedRocks } from '../game/obstacles.ts'
import { rockField, rocksInRect } from '../game/rockChunks.ts'
import { rockHeightRatio } from '../game/rocks.ts'
import { shelterAt, type Storm, type Windbreak } from '../game/storm.ts'
import { terrainHeight } from '../game/terrain.ts'

/** Seconds between looks: she moves slowly for the size of a ridge. */
const lookEvery = 0.2
/** Boulders this far off can shelter her, m. */
const reach = 12
/** Percy keeps the wind off as a boulder would. */
const percy = { radius: 1.5, height: 1.8 }

const ground = (x: number, z: number) => terrainHeight(x, z, terrainTuning)
const field = rockField(terrainTuning, rockAssets, rockKeepOuts, rockArea)

let shelter = 0
let wait = 0

/** How sheltered Ginny is from the storm coming or overhead, 0..1, looked at a few times a second. 0 with no storm. */
export function shelterNow(
  storm: Storm | null,
  craft: { x: number; z: number; agl: number },
  rover: { x: number; z: number },
  onPad: boolean,
  dt: number,
): number {
  if (!storm) {
    wait = 0
    return (shelter = 0)
  }
  wait -= dt
  if (wait > 0) return shelter
  wait = lookEvery
  const breaks: Windbreak[] = onPad ? [] : [{ x: rover.x, z: rover.z, ...percy }]
  // Higher than any boulder's lee only the ground counts.
  if (craft.agl < 4) {
    const bounds = { minX: craft.x - reach, maxX: craft.x + reach, minZ: craft.z - reach, maxZ: craft.z + reach }
    for (const rock of withFixedRocks(rocksInRect(field, bounds), siteRocks, bounds)) {
      const asset = rockAssets[rock.asset]
      const radius = asset.radius * rock.scale
      const height = radius * rockHeightRatio[asset.role] - rock.sink
      if (height > 0.4) breaks.push({ x: rock.x, z: rock.z, radius, height })
    }
  }
  return (shelter = shelterAt(craft.x, craft.z, craft.agl, storm.fromDeg, ground, breaks, stormTuning))
}
