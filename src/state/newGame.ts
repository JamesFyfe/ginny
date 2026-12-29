import { timeTuning } from '../config/time.ts'
import { saveConfig } from '../config/tuning.ts'
import { startSeconds } from '../game/time.ts'

/**
 * Whether nothing has been flown or saved yet, read straight from the browser's store. The page asks
 * before the game's code has arrived (src/boot.ts), to know whether to play the opening scene over the
 * loading, so this must not import the campaign.
 */
export function isNewGame(read: (key: string) => string | null = (key) => localStorage.getItem(key)): boolean {
  const { schemaVersion, key, resumeKey } = saveConfig
  if (parsed(read, resumeKey)?.schemaVersion === schemaVersion) return false
  const save = parsed(read, key)
  // A save from another version is not used (save.ts).
  if (save?.version !== schemaVersion) return true
  const state = save.state as { spawn?: unknown; absSeconds?: unknown } | undefined
  return state?.spawn == null && !(Number(state?.absSeconds) > startSeconds(timeTuning))
}

function parsed(read: (key: string) => string | null, key: string): Record<string, unknown> | null {
  try {
    return JSON.parse(read(key) ?? 'null') as Record<string, unknown> | null
  } catch {
    return null
  }
}
