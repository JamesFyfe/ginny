import film from '../assets/landing.mp4'
import { toggleMute, useSoundSettings } from '../audio/settings.ts'
import { landingLook, landingTuning, landingVideo } from '../config/landing.ts'
import { captureMouse } from './pointer.ts'

/**
 * The first part of the opening scene as a video (scripts/record-landing.mjs), over the loading
 * screen while the game loads behind it. Building the scene holds the page still for seconds, which
 * a video plays through and a drawn scene would not. The game takes over at the cut to Ginny under
 * Percy (Landing.tsx), or later: until it is ready the video goes round its last few seconds.
 *
 * This comes before the game's code, so it must not import any of it.
 */

/** Longest wait for enough of the video, seconds. Then the game loads without it and draws the whole scene itself. */
const patience = 20
/** The gamepad's ✕ and Options. */
const beginButtons = [0, 9]

let playing: HTMLVideoElement | null = null
let onCut: (() => void) | null = null
let stopWatching = () => {}

/** The video has the screen. */
export function openingPlaying(): boolean {
  return playing != null
}

/** How far the video has got. */
export function openingSeconds(): number {
  return playing?.currentTime ?? 0
}

/** Offers Begin once the video can run through, and plays it. Resolves when it is under way, or cannot be. */
export async function playOpening(): Promise<void> {
  const screen = document.getElementById('loading')
  const begin = screen?.querySelector<HTMLButtonElement>('.loading-begin')
  if (!screen || !begin) return
  const video = document.createElement('video')
  video.className = 'loading-film'
  video.playsInline = true
  video.preload = 'auto'
  video.src = film
  screen.prepend(video)
  const fill = screen.querySelector<HTMLElement>('.loading-fill')
  video.addEventListener('progress', () => {
    const { buffered, duration } = video
    if (fill && !playing && buffered.length > 0 && duration > 0) fill.style.transform = `scaleX(${buffered.end(buffered.length - 1) / duration})`
  })
  if (await loads(video)) {
    screen.classList.add('ready')
    begin.hidden = false
    begin.focus()
    await pressed(begin)
    captureMouse()
    begin.hidden = true
    screen.classList.remove('ready')
    if (await plays(video)) {
      screen.classList.add('filming')
      playing = video
      watch(video)
      return
    }
  }
  drop(video)
}

function loads(video: HTMLVideoElement): Promise<boolean> {
  return new Promise((resolve) => {
    video.addEventListener('canplaythrough', () => resolve(true), { once: true })
    video.addEventListener('error', () => resolve(false), { once: true })
    window.setTimeout(() => resolve(false), patience * 1000)
  })
}

function pressed(begin: HTMLButtonElement): Promise<void> {
  return new Promise((resolve) => {
    let frame = 0
    const done = () => {
      cancelAnimationFrame(frame)
      resolve()
    }
    const poll = () => {
      if (navigator.getGamepads?.().some((pad) => beginButtons.some((index) => pad?.buttons[index]?.pressed))) done()
      else frame = requestAnimationFrame(poll)
    }
    begin.addEventListener('click', done, { once: true })
    poll()
  })
}

async function plays(video: HTMLVideoElement): Promise<boolean> {
  const { volume, muted } = useSoundSettings.getState()
  video.volume = volume
  video.muted = muted
  try {
    await video.play()
    return true
  } catch {
    // A gamepad's button is not enough for some browsers to allow sound.
    video.muted = true
    return video.play().then(() => true, () => false)
  }
}

/** Follows the mute key and the cut, and goes round the end while there is no cut. */
function watch(video: HTMLVideoElement) {
  const { holdFrom, holdTo } = landingVideo
  const unsubscribe = useSoundSettings.subscribe(({ muted, volume }) => {
    video.muted = muted
    video.volume = volume
  })
  const onKey = (event: KeyboardEvent) => {
    if (event.code === 'KeyN' && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) toggleMute()
  }
  const again = () => {
    video.currentTime = holdFrom
    void video.play()
  }
  let frame = 0
  const look = () => {
    frame = requestAnimationFrame(look)
    if (onCut && video.currentTime >= landingTuning.deploy) onCut()
    else if (video.currentTime >= holdTo - 0.03) again()
  }
  look()
  window.addEventListener('keydown', onKey, true)
  // The page was held still over the end of it.
  video.addEventListener('ended', again)
  stopWatching = () => {
    unsubscribe()
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', onKey, true)
    video.removeEventListener('ended', again)
  }
}

/** The game is ready: call `cut` as soon as the video is at the place the game goes on from, or past it. */
export function cutOpening(cut: () => void) {
  onCut = cut
}

/** Skipped: sound and picture go down together, over as long as the dark takes to come (LandingScreen.tsx). */
export function fadeOpening() {
  const video = playing
  if (!video) return
  onCut = null
  video.style.transition = `opacity ${landingLook.fade}s ease`
  video.style.opacity = '0'
  const { volume } = video
  const from = performance.now()
  const quieter = () => {
    const left = 1 - (performance.now() - from) / (landingLook.fade * 1000)
    video.volume = volume * Math.max(0, left)
    if (left > 0) requestAnimationFrame(quieter)
  }
  quieter()
}

export function closeOpening() {
  if (!playing) return
  stopWatching()
  drop(playing)
  playing = null
  onCut = null
}

/** Without a source it lets go of the decoder and the download. */
function drop(video: HTMLVideoElement) {
  video.remove()
  video.removeAttribute('src')
  video.load()
}
