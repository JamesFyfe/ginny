/**
 * Runs the loading bar at an even speed. Building the scene holds the page still for most of the wait,
 * and then nearly every step is done at once, so a bar that showed the steps stood still and jumped.
 * It goes by the time loading should take instead, as an animation the browser moves by itself
 * while the page is held up.
 *
 * This comes before the game's code (src/boot.ts), so it must not import any of it.
 */

const storageKey = 'ginny-loading'
/** Seconds a load takes on the computer this was timed on, and the speed test there, milliseconds. */
const usual = 7.6
const usualTest = 5.7
/** Share of a load that is over once the scene is built. */
const builtShare = 0.7
/** The bar is this far along when the load should be done. If it is not, it creeps on over as long again. */
const dueShare = 0.94
const mostShare = 0.995
const finishSeconds = 0.3
/** A change of speed may not show for this long, while the page is held up again. Until then the bar keeps its old one. */
const heldUp = 0.7

let began = 0
let seen = true
let moving: Animation | null = null
/** Where the bar should be at each moment of the animation, and when that was set off. */
type Path = { seconds: number; share: number }[]
let path: Path = []
let setOff = 0

/** Sets the bar off, from nothing. */
export function startBar() {
  began = performance.now()
  const expected = lastTime() ?? usual * Math.min(4, Math.max(0.7, speedTest() / usualTest))
  seen = document.visibilityState === 'visible'
  document.addEventListener('visibilitychange', wasHidden)
  run([{ seconds: 0, share: 0 }], expected)
}

/** The scene is built, which tells how fast this load is going: the bar speeds up or slows down to suit. */
export function barBuilt() {
  if (!began) return
  const elapsed = (performance.now() - began) / 1000
  run([{ seconds: 0, share: shareNow() }, { seconds: heldUp, share: shareIn(heldUp) }], Math.max(heldUp + 0.5, elapsed / builtShare - elapsed))
}

/** Ready: the bar runs out to its end, and how long it took is kept for next time. */
export function finishBar() {
  if (!began) return
  const took = (performance.now() - began) / 1000
  began = 0
  document.removeEventListener('visibilitychange', wasHidden)
  follow([{ seconds: 0, share: shareNow() }, { seconds: finishSeconds, share: 1 }])
  // In a hidden tab the browser holds the game back, so that time says nothing.
  if (!seen || took > 60) return
  try {
    // Halfway to the new time, so one odd load does not throw the next one off.
    localStorage.setItem(storageKey, (((lastTime() ?? took) + took) / 2).toFixed(1))
  } catch {
    // Storage is off: it is guessed again next time.
  }
}

/** How far along the bar is, 0..1. By the clock: just after a hold-up the page still has the bar where it was before. */
export function shareNow(): number {
  return shareIn(0)
}

/** How far along it is `ahead` seconds from now, as it is going. */
function shareIn(ahead: number): number {
  if (!moving) return 0
  const seconds = (performance.now() - setOff) / 1000 + ahead
  const next = path.findIndex((at) => at.seconds > seconds)
  if (next < 0) return path.at(-1)?.share ?? 0
  if (next === 0) return path[0].share
  const [a, b] = [path[next - 1], path[next]]
  return a.share + ((b.share - a.share) * (seconds - a.seconds)) / (b.seconds - a.seconds)
}

function wasHidden() {
  seen = false
}

/** Goes on from `start`, to be nearly there in `seconds`. */
function run(start: Path, seconds: number) {
  const due = Math.max(dueShare, start[start.length - 1].share)
  const left = mostShare - due
  // Even until it is due, then slower and slower.
  follow([
    ...start,
    { seconds, share: due },
    { seconds: seconds * 1.3, share: due + left * 0.5 },
    { seconds: seconds * 1.7, share: due + left * 0.8 },
    { seconds: seconds * 2.5, share: mostShare },
  ])
}

function follow(next: Path) {
  const last = moving
  const seconds = next[next.length - 1].seconds
  path = next
  setOff = performance.now()
  moving =
    document.querySelector<HTMLElement>('#loading .loading-fill')?.animate(
      next.map((at) => ({ transform: `scaleX(${at.share.toFixed(4)})`, offset: at.seconds / seconds })),
      { duration: seconds * 1000, fill: 'forwards' },
    ) ?? null
  // From now, not from the next picture, which the page may be held up before.
  if (moving) moving.startTime = setOff
  last?.cancel()
}

function lastTime(): number | null {
  try {
    const seconds = Number(localStorage.getItem(storageKey))
    return seconds > 1 && seconds <= 60 ? seconds : null
  } catch {
    return null
  }
}

/** Milliseconds a fixed bit of work takes: the best of a few goes, since the first are slow while the browser warms to it. */
function speedTest(): number {
  let best = Infinity
  const heights = new Float32Array(4096)
  for (let go = 0; go < 4; go += 1) {
    const from = performance.now()
    for (let i = 0; i < 300_000; i += 1) heights[i & 4095] = Math.sin(i * 0.37) * Math.cos(heights[(i * 7) & 4095] + i)
    best = Math.min(best, performance.now() - from)
  }
  return best
}
