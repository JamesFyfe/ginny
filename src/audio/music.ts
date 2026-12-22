import { musicTuning, type Mood } from '../config/music.ts'
import { nearestNote, type PianoNote } from './piano.ts'
import { createComposer, isCue, type NoteEvent } from './score.ts'

/**
 * Plays the score. The game sets a scene (where Ginny is, how fast she flies) and the
 * player asks the composer for one chord at a time, just before it is due.
 */

export type MusicScene = {
  /** null fades the music out; the next mood starts a new piece. */
  mood: Mood | null
  /** The moving layer, 0..1. */
  motion: number
  /** Overall level, 0..1. */
  level: number
  /** Muffled behind the pause menu. */
  muffled: boolean
}

export type MusicPlayer = {
  setScene(scene: MusicScene): void
  setVolume(volume: number): void
  /** The music waits for this, so no piece starts without its melody. */
  setPiano(notes: readonly PianoNote[]): void
  /** Schedule whatever is due within `ahead` seconds. */
  pump(ahead?: number): void
}

/** Seconds scheduled ahead: covers a stutter while terrain loads. */
const lookahead = 0.6

/** A soft room: noise that dies away, losing its top end as it goes. */
function reverbImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let low = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      low += (Math.random() * 2 - 1 - low) * (0.5 - 0.42 * t)
      data[i] = low * (1 - t) ** 3 * Math.min(1, i / (ctx.sampleRate * 0.02))
    }
  }
  return buffer
}

export function createMusic(ctx: BaseAudioContext, output: AudioNode, volume: number, random: () => number = Math.random): MusicPlayer {
  const t = musicTuning
  const gain = (value: number, to: AudioNode) => {
    const node = ctx.createGain()
    node.gain.value = value
    node.connect(to)
    return node
  }

  const volumeGain = gain(volume, output)
  const level = gain(0, volumeGain)
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = t.openHz
  tone.connect(level)

  const room = ctx.createConvolver()
  room.buffer = reverbImpulse(ctx, t.reverb.seconds)
  room.connect(tone)

  const bus = (send: number) => {
    const node = gain(1, tone)
    if (send > 0) node.connect(gain(send, room))
    return node
  }
  const pads = bus(t.reverb.pad)
  const bass = bus(0)
  const keys = bus(t.reverb.keys)
  const pluck = bus(t.reverb.pluck)
  pluck.gain.value = 0

  /** One oscillator into `to`, from `start` to `stop`. */
  const osc = (type: OscillatorType, hz: number, start: number, stop: number, to: AudioNode, cents = 0) => {
    const node = ctx.createOscillator()
    node.type = type
    node.frequency.value = hz
    node.detune.value = cents
    node.connect(to)
    node.start(start)
    node.stop(stop)
  }
  const panned = (pan: number, to: AudioNode) => {
    const node = ctx.createStereoPanner()
    node.pan.value = pan
    node.connect(to)
    return node
  }

  /** Slow swell and slow release, for the pad and the bass. */
  const swell = (peak: number, start: number, seconds: number, attack: number, to: AudioNode) => {
    const env = gain(0, to)
    const end = start + seconds
    env.gain.setValueAtTime(0, start)
    const top = start + Math.min(attack, seconds * 0.6)
    env.gain.linearRampToValueAtTime(peak, top)
    // Sinks away until the next chord, so nothing holds steady like a drone.
    env.gain.linearRampToValueAtTime(peak * t.sink, end)
    env.gain.setTargetAtTime(0, end, t.padRelease)
    return { env, stop: end + t.padRelease * 6 }
  }
  /** A struck note dying away. */
  const strike = (peak: number, start: number, decay: number, attack: number, to: AudioNode) => {
    const env = gain(0, to)
    env.gain.setValueAtTime(0, start)
    env.gain.linearRampToValueAtTime(peak, start + attack)
    env.gain.setTargetAtTime(0, start + attack, decay)
    return { env, stop: start + attack + decay * 7 }
  }

  /** null until the recordings have loaded, or failed to. */
  let piano: readonly PianoNote[] | null = null
  const playPiano = (hz: number, level: number, start: number, seconds: number) => {
    const p = t.piano
    const hit = nearestNote(piano ?? [], hz)
    if (!hit) return
    const env = gain(level, panned(Math.max(-0.35, Math.min(0.35, Math.log2(hz / 520) * 0.35)), keys))
    // Held as if on the pedal, then the damper comes down slowly.
    env.gain.setValueAtTime(level, start)
    env.gain.setTargetAtTime(0, start + Math.max(seconds, p.hold), p.release)
    const soft = ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.Q.value = 0.5
    soft.frequency.value = p.softHz
    soft.connect(env)
    const source = ctx.createBufferSource()
    source.buffer = hit.note.buffer
    source.playbackRate.value = hit.rate
    source.connect(soft)
    source.start(start)
  }

  let padSide = 1
  const playNote = (note: NoteEvent, at: number) => {
    const start = at + note.at
    if (note.voice === 'pad') {
      padSide = -padSide
      const { env, stop } = swell(note.level * t.gain.pad, start, note.seconds, t.padAttack, panned(padSide * 0.45, pads))
      const soft = ctx.createBiquadFilter()
      soft.type = 'lowpass'
      soft.Q.value = 0.4
      // Opens as it swells, then closes: the chord breathes instead of droning.
      soft.frequency.setValueAtTime(note.brightness * 0.5, start)
      soft.frequency.linearRampToValueAtTime(note.brightness, start + note.seconds * 0.45)
      soft.frequency.linearRampToValueAtTime(note.brightness * 0.55, start + note.seconds)
      soft.connect(env)
      osc('sawtooth', note.hz, start, stop, soft, -6)
      osc('sawtooth', note.hz, start, stop, soft, 6)
    } else if (note.voice === 'bass') {
      const { env, stop } = swell(note.level * t.gain.bass, start, note.seconds, 0.9, bass)
      osc('sine', note.hz, start, stop, env)
      // The octave carries the line on laptop speakers.
      osc('sine', note.hz * 2, start, stop, gain(0.35, env))
    } else if (note.voice === 'keys') {
      playPiano(note.hz, note.level * t.gain.keys, start, note.seconds)
    } else {
      const { env, stop } = strike(note.level * t.gain.pluck, start, 0.16, 0.008, panned(Math.sin(note.at * 1.7) * 0.5, pluck))
      osc('triangle', note.hz, start, stop, env)
    }
  }

  const composer = createComposer(random)
  let scene: MusicScene = { mood: null, motion: 0, level: 0, muffled: false }
  let nextAt = 0

  // Only on a change: Soundscape sets the scene every frame.
  const ease = (param: AudioParam, value: number, seconds: number) => param.setTargetAtTime(value, ctx.currentTime, seconds)

  return {
    setScene(next) {
      const before = scene
      scene = next
      const audible = next.mood ? next.level : 0
      if (audible !== (before.mood ? before.level : 0)) ease(level.gain, audible, t.fade.level)
      if (Math.abs(next.motion - before.motion) > 0.02) ease(pluck.gain, next.motion, t.fade.motion)
      else scene = { ...next, motion: before.motion }
      if (next.muffled !== before.muffled) ease(tone.frequency, next.muffled ? t.paused.hz : t.openHz, 0.25)
      if (next.mood === before.mood || !next.mood) return
      if (isCue(next.mood)) {
        composer.restart()
        nextAt = ctx.currentTime
      } else if (!before.mood) {
        composer.restart()
        nextAt = ctx.currentTime + t.startDelay
      }
    },
    setVolume(value) {
      ease(volumeGain.gain, value, 0.03)
    },
    setPiano(notes) {
      piano = notes
    },
    pump(ahead = lookahead) {
      if (!piano) return
      const now = ctx.currentTime
      while (scene.mood && nextAt < now + ahead) {
        // A late timer never crams missed notes together.
        const at = Math.max(nextAt, now + 0.03)
        const { events, seconds } = composer.next(scene.mood)
        for (const event of events) playNote(event, at)
        nextAt = at + seconds
      }
    },
  }
}
