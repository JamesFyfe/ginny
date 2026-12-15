import { beforeAll } from 'vitest'
import { initRapier } from '../game/physics.ts'

beforeAll(async () => {
  await initRapier()
})
