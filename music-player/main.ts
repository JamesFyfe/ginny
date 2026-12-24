import pianoFiles from 'virtual:piano'
import { createMusic, type MusicPlayer } from '../src/audio/music.ts'
import type { PianoNote } from '../src/audio/piano.ts'
import { midi, motionLevel } from '../src/audio/score.ts'
import type { Mood } from '../src/config/music.ts'
import { hasPluck, playFrom, writePiece, type Piece } from './pieces.ts'
import { looks, paintGinny, paintScene } from './scenery.ts'

/** Plays the game's score outside the game. The notes and the sound are the game's own code. */

const tracks: { mood: Mood; name: string; about: string }[] = [
  { mood: 'lake', name: 'Lake floor', about: 'Open, warm, a little lonely. D major' },
  { mood: 'canyon', name: 'Canyon', about: 'Slow, deep, old. B minor' },
  { mood: 'ember', name: 'Plateau and hot springs', about: 'Brighter and stranger. G lydian' },
  { mood: 'tube', name: 'Lava tube', about: 'Dark, close, mostly echo. D minor' },
  { mood: 'volcano', name: 'Volcano', about: 'The theme turned minor, and rising. E minor' },
  { mood: 'night', name: 'Night', about: 'A few high notes under the stars. D major' },
  { mood: 'carried', name: 'The light', about: 'One held chord. It leads into the city' },
  { mood: 'city', name: 'The city', about: 'The ending: the whole theme at last. D major' },
]

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const scene = $<HTMLCanvasElement>('scene')
const seek = $<HTMLInputElement>('seek')
const volume = $<HTMLInputElement>('volume')
const speed = $<HTMLInputElement>('speed')
const still = matchMedia('(prefers-reduced-motion: reduce)')

const pieces = tracks.map((track) => writePiece(track.mood))
let current = 0
let playing = false
let shuffle = false
let repeat = false
/** Seconds into the piece while nothing is loaded. */
let parked = 0

// Sound

type Deck = { music: MusicPlayer; out: GainNode; zero: number }
type Audio = { ctx: AudioContext; master: GainNode; piano: PianoNote[] }
let audio: Audio | null = null
let opening: Promise<Audio> | null = null
let deck: Deck | null = null
/** Counts track changes and pauses, so a slow start does not play over a newer choice. */
let turn = 0

/** The score is mixed to sit under the game's other sounds. On its own it can be this much louder. */
const makeup = 3.5
const loudness = () => (Number(volume.value) / 100) * makeup

async function open(): Promise<Audio> {
  const ctx = new AudioContext({ latencyHint: 'playback' })
  // Now, while the click still counts.
  void ctx.resume()
  const master = ctx.createGain()
  master.gain.value = loudness()
  master.connect(ctx.destination)
  const loaded = await Promise.allSettled(
    Object.entries(pianoFiles).map(async ([name, base64]): Promise<PianoNote> => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      return { midi: midi(name.replace('s', '#')), buffer: await ctx.decodeAudioData(bytes.buffer) }
    }),
  )
  const piano = loaded.flatMap((each) => (each.status === 'fulfilled' ? [each.value] : []))
  if (!piano.length) $('note').textContent = 'This browser could not read the piano recordings, so the melodies are missing. Chrome, Safari and Edge can play them.'
  return { ctx, master, piano }
}

function motion(): number {
  // The ending always plays it in full.
  return pieces[current].mood === 'city' ? 1 : motionLevel(Number(speed.value), true)
}

/** `city` for every piece: the game starts that one at once, and the notes come from the piece anyway. */
const setScene = (to: Deck) => to.music.setScene({ mood: 'city', motion: motion(), level: 1, muffled: false })

function position(): number {
  if (!deck || !audio) return parked
  return Math.min(pieces[current].seconds, Math.max(0, audio.ctx.currentTime - deck.zero))
}

/** `ring` lets the last chord die away under what comes next. */
function drop(ring = false) {
  if (!deck || !audio) return
  const { out } = deck
  if (!ring) out.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.07)
  setTimeout(() => out.disconnect(), ring ? 12000 : 700)
  deck = null
}

function load(from: number, ring = false) {
  if (!audio) {
    parked = from
    return
  }
  drop(ring)
  const { ctx, master, piano } = audio
  const out = ctx.createGain()
  out.connect(master)
  const music = createMusic(ctx, out, 1, playFrom(pieces[current], from))
  music.setPiano(piano)
  deck = { music, out, zero: ctx.currentTime - from }
  setScene(deck)
  pump()
}

/** Well ahead, because a page in the background only wakes about once a second. */
const pump = () => deck?.music.pump(5)

async function play() {
  const mine = ++turn
  playing = true
  show()
  if (!audio) {
    audio = await (opening ??= open())
    if (mine !== turn) return
  }
  if (!deck) load(parked)
  audio.master.gain.setTargetAtTime(loudness(), audio.ctx.currentTime, 0.03)
  await audio.ctx.resume()
}

function pause() {
  const mine = ++turn
  playing = false
  show()
  if (!audio) return
  const { ctx, master } = audio
  master.gain.setTargetAtTime(0, ctx.currentTime, 0.03)
  setTimeout(() => mine === turn && void ctx.suspend(), 150)
}

const toggle = () => (playing ? pause() : void play())

function choose(index: number, ring = false) {
  current = index
  load(0, ring)
  show()
}

function step(by: number, ring = false) {
  if (shuffle && by > 0) choose((current + 1 + Math.floor(Math.random() * (tracks.length - 1))) % tracks.length, ring)
  else choose((current + by + tracks.length) % tracks.length, ring)
}

function newTake() {
  pieces[current] = writePiece(tracks[current].mood)
  load(0)
  show()
}

setInterval(() => {
  if (!playing || !deck) return
  pump()
  if (position() < pieces[current].seconds) return
  // Next time round it is a new take, as in the game.
  pieces[current] = writePiece(tracks[current].mood)
  if (repeat) choose(current, true)
  else step(1, true)
}, 200)

// Page

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const icon = (path: string) => `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`

const rows = tracks.map((track, index) => {
  const row = document.createElement('li')
  const button = document.createElement('button')
  const picture = document.createElement('canvas')
  paintScene(picture, track.mood, 152, 100, 1)
  const words = document.createElement('span')
  const name = document.createElement('b')
  const about = document.createElement('span')
  const length = document.createElement('time')
  name.textContent = track.name
  about.textContent = track.about
  words.append(name, about)
  button.append(picture, words, length)
  button.addEventListener('click', () => {
    if (index === current && playing) return pause()
    if (index !== current) choose(index)
    void play()
  })
  row.append(button)
  $('list').append(row)
  return { button, length }
})

function show() {
  const { name, about, mood } = tracks[current]
  const piece = pieces[current]
  $('name').textContent = name
  $('about').textContent = about
  $('length').textContent = clock(piece.seconds)
  seek.max = String(piece.seconds)
  const button = $('play')
  button.innerHTML = icon(playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4.5v15L20 12z')
  button.setAttribute('aria-label', playing ? 'Pause' : 'Play')
  $('shuffle').setAttribute('aria-pressed', String(shuffle))
  $('repeat').setAttribute('aria-pressed', String(repeat))
  rows.forEach((row, index) => {
    row.button.setAttribute('aria-current', String(index === current))
    row.length.textContent = clock(pieces[index].seconds)
  })
  $('volumeOut').textContent = `${volume.value}%`
  speed.disabled = mood === 'city' || !hasPluck(piece)
  $('speedOut').textContent = `${speed.value} m/s`
  $('speedDial').title = mood === 'city' ? 'The ending always plays the plucked layer in full' : speed.disabled ? 'This piece has no plucked layer' : ''
  document.documentElement.style.setProperty('--ground', looks[mood].ground)
  document.documentElement.style.setProperty('--light', looks[mood].light)
}

const jump = (to: number) => load(Math.min(pieces[current].seconds - 0.5, Math.max(0, to)))
const flip = { shuffle: () => (shuffle = !shuffle), repeat: () => (repeat = !repeat) }
/** Back to the start first, as players do. */
const back = () => (position() > 4 ? jump(0) : step(-1))

$('play').addEventListener('click', toggle)
$('next').addEventListener('click', () => step(1))
$('prev').addEventListener('click', back)
$('take').addEventListener('click', newTake)
for (const key of ['shuffle', 'repeat'] as const) {
  $(key).addEventListener('click', () => {
    flip[key]()
    save()
    show()
  })
}

let dragging = false
seek.addEventListener('input', () => (dragging = true))
seek.addEventListener('change', () => {
  dragging = false
  jump(Number(seek.value))
})
scene.addEventListener('click', (event) => {
  const { left, width } = scene.getBoundingClientRect()
  jump(((event.clientX - left - edge) / (width - edge * 2)) * pieces[current].seconds)
})

volume.addEventListener('input', () => {
  if (audio && playing) audio.master.gain.setTargetAtTime(loudness(), audio.ctx.currentTime, 0.03)
  save()
  show()
})
speed.addEventListener('input', () => {
  if (deck) setScene(deck)
  save()
  show()
})

// A mouse click does not leave the button focused, so Space stays play and pause.
addEventListener('click', (event) => {
  if (event.detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
})

addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const on = event.target
  const slider = on instanceof HTMLInputElement
  const keys: Record<string, () => void> = {
    KeyN: () => step(1),
    KeyP: back,
    KeyT: newTake,
    KeyS: () => $('shuffle').click(),
    KeyR: () => $('repeat').click(),
    // A focused button keeps its own Space, and a slider its own arrows.
    ...(on instanceof HTMLButtonElement ? {} : { Space: toggle }),
    ...(slider ? {} : { ArrowLeft: () => jump(position() - 5), ArrowRight: () => jump(position() + 5) }),
  }
  const act = keys[event.code]
  if (!act || (event.repeat && !event.code.startsWith('Arrow'))) return
  event.preventDefault()
  act()
})

const store = 'ginny-music'
function save() {
  try {
    localStorage.setItem(store, JSON.stringify({ volume: volume.value, speed: speed.value, shuffle, repeat }))
  } catch {
    // Only a convenience.
  }
}
try {
  const saved = JSON.parse(localStorage.getItem(store) ?? '{}')
  if (saved.volume != null) volume.value = saved.volume
  if (saved.speed != null) speed.value = saved.speed
  shuffle = saved.shuffle === true
  repeat = saved.repeat === true
} catch {
  // Starts from the defaults.
}

// Picture: the sky is the score. Time runs across, pitch runs up, and Ginny is the playhead.

const edge = 28
const pitch = (hz: number) => 69 + 12 * Math.log2(hz / 440)
type View = { mood: Mood; w: number; h: number; canvas: HTMLCanvasElement; since: number }
let view: View | null = null
let before: View | null = null
let ginnyY = 0
let shownPiece: Piece | null = null

function draw(now: number) {
  requestAnimationFrame(draw)
  const w = scene.clientWidth
  const h = scene.clientHeight
  const c = scene.getContext('2d')
  if (!c || !w || !h) return
  const scale = Math.min(2, devicePixelRatio || 1)
  const piece = pieces[current]
  const { mood } = piece
  if (scene.width !== Math.round(w * scale) || scene.height !== Math.round(h * scale)) {
    scene.width = Math.round(w * scale)
    scene.height = Math.round(h * scale)
  }
  if (!view || view.mood !== mood || view.w !== w || view.h !== h) {
    before = view && view.mood !== mood && !still.matches ? view : null
    const canvas = document.createElement('canvas')
    paintScene(canvas, mood, w, h, scale)
    view = { mood, w, h, canvas, since: now }
  }
  c.setTransform(scale, 0, 0, scale, 0, 0)
  c.globalAlpha = 1
  const mix = before ? Math.min(1, (now - view.since) / 600) : 1
  if (before && mix < 1) c.drawImage(before.canvas, 0, 0, w, h)
  c.globalAlpha = mix
  c.drawImage(view.canvas, 0, 0, w, h)

  const at = dragging ? Number(seek.value) : position()
  const xOf = (t: number) => edge + (t / piece.seconds) * (w - edge * 2)
  // Pads sit low, melodies high; the title has the top to itself.
  const yOf = (hz: number) => h * (0.82 - ((pitch(hz) - 52) / 34) * 0.46)
  const { light } = looks[mood]
  c.fillStyle = light
  let aim = h * 0.6
  let nearest = Infinity
  for (const chord of piece.chords) {
    for (const note of chord.events) {
      const start = chord.at + note.at
      const x = xOf(start)
      const y = yOf(note.hz)
      const since = at - start
      if (note.voice === 'pad') {
        c.globalAlpha = since >= 0 && since < note.seconds ? 0.6 : 0.16
        c.fillRect(x + 1, y, xOf(start + note.seconds) - x - 2, 1.5)
      } else if (note.voice === 'pluck') {
        const loud = motion()
        c.globalAlpha = loud * (since >= 0 && since < 0.4 ? 0.9 : 0.22)
        if (loud > 0) c.fillRect(x - 0.75, yOf(note.hz / 2) - 0.75, 1.5, 1.5)
      } else if (note.voice === 'keys') {
        const struck = since >= 0 ? Math.exp(-since / 1.2) : 0
        const r = 3.2 + Math.min(note.seconds, 5) * 0.4
        if (struck > 0.02) {
          c.globalAlpha = struck * 0.35
          c.beginPath()
          c.arc(x, y, r + 14 * struck, 0, 7)
          c.fill()
        }
        c.globalAlpha = since >= 0 ? 1 : 0.62
        c.beginPath()
        c.arc(x, y, r, 0, 7)
        c.fill()
        if (Math.abs(since) < nearest) {
          nearest = Math.abs(since)
          aim = y
        }
      }
    }
  }
  c.globalAlpha = 1
  if (shownPiece !== piece || still.matches) ginnyY = aim
  shownPiece = piece
  const drift = (aim - ginnyY) * 0.04
  ginnyY += drift
  paintGinny(c, xOf(at), ginnyY + 10, playing ? 0.07 : 0, playing && !still.matches ? now / 45 : 0, looks[mood].line)

  if (!dragging) seek.value = String(at)
  $('at').textContent = clock(at)
}

show()
requestAnimationFrame(draw)
