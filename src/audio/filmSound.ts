import { filmJobs, filmTiming } from '../config/ending.ts'
import { filmSoundTuning as tuning } from '../config/sound.ts'
import { filmAt, filmLength, sceneStart, type FilmMoment } from '../game/ending.ts'
import { tonePulse } from '../game/tone.ts'
import { useSoundSettings } from './settings.ts'

/**
 * What Ginny's microphone hears in the ending's film: the crash, a cave, a machine that hums, and
 * whoever is at work, who is heard and never seen. It dulls as the picture goes and clears as it
 * comes back. It has an AudioContext of its own, closed when the film is over.
 */
export type FilmSound = {
  /** Every frame, with the film's clock in seconds. */
  update: (time: number) => void
  stop: () => void
}

const silent: FilmSound = { update() {}, stop() {} }

type Cue = { at: number; play: (when: number) => void }

export function startFilmSound(): FilmSound {
  if (typeof window === 'undefined' || !window.AudioContext) return silent
  let ctx: AudioContext
  try {
    ctx = new AudioContext()
  } catch {
    return silent
  }
  void ctx.resume().catch(() => {})

  const volume = () => {
    const { muted, volume } = useSoundSettings.getState()
    return muted ? 0 : volume * tuning.level
  }
  const gain = (value = 0) => {
    const node = ctx.createGain()
    node.gain.value = value
    return node
  }
  const filter = (type: BiquadFilterType, hz: number, q = 0.7) => {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = hz
    node.Q.value = q
    return node
  }
  const master = gain(volume())
  const limit = ctx.createDynamicsCompressor()
  // How awake Ginny is.
  const senses = filter('lowpass', tuning.asleepHz)
  const dry = gain(1)
  const room = ctx.createConvolver()
  const wet = gain(0.5)
  dry.connect(senses)
  dry.connect(room).connect(wet).connect(senses)
  senses.connect(master).connect(limit).connect(ctx.destination)

  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const grains = noise.getChannelData(0)
  for (let i = 0; i < grains.length; i += 1) grains[i] = Math.random() * 2 - 1
  const echo = ctx.createBuffer(2, Math.floor(ctx.sampleRate * tuning.echo), ctx.sampleRate)
  for (let side = 0; side < 2; side += 1) {
    const data = echo.getChannelData(side)
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2
  }
  room.buffer = echo

  const ease = (param: AudioParam, value: number, seconds = 0.12) => param.setTargetAtTime(value, ctx.currentTime, seconds)

  /** A held voice at no level, its notes slightly off one another. */
  const hum = (notes: readonly number[], type: OscillatorType, hz: number) => {
    const out = gain()
    const tone = filter('lowpass', hz)
    tone.connect(out).connect(dry)
    for (const note of notes) {
      for (const off of [-3, 4]) {
        const osc = ctx.createOscillator()
        osc.type = type
        osc.frequency.value = note
        osc.detune.value = off
        osc.connect(tone)
        osc.start()
      }
    }
    return { level: out.gain, hz: tone.frequency }
  }
  const air = (type: BiquadFilterType, hz: number, q: number) => {
    const out = gain()
    const shape = filter(type, hz, q)
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.connect(shape).connect(out).connect(dry)
    source.start(0, Math.random() * 2)
    return { level: out.gain, hz: shape.frequency }
  }
  const { beds } = tuning
  const cave = air('bandpass', 190, 0.8)
  const ship = hum([41.2, 61.7, 82.4], 'sawtooth', 210)
  const still = hum([196, 293.7], 'sine', 900)
  const machine = air('bandpass', 1400, 6)
  const change = hum([98, 196, 293.7, 392, 587.3], 'triangle', 700)
  const fault = hum([49.5], 'square', 420)

  const tone = (when: number, from: number, to: number, seconds: number, level: number, type: OscillatorType = 'sine', attack = 0.01) => {
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(from, when)
    osc.frequency.exponentialRampToValueAtTime(to, when + seconds)
    const out = gain()
    out.gain.setValueAtTime(0, when)
    out.gain.linearRampToValueAtTime(level, when + attack)
    out.gain.exponentialRampToValueAtTime(0.0001, when + seconds)
    osc.connect(out).connect(dry)
    osc.start(when)
    osc.stop(when + seconds + 0.05)
  }
  const hiss = (when: number, type: BiquadFilterType, from: number, to: number, seconds: number, level: number, attack = 0.005, q = 1) => {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    const shape = filter(type, from, q)
    shape.frequency.setValueAtTime(from, when)
    shape.frequency.exponentialRampToValueAtTime(to, when + seconds)
    const out = gain()
    out.gain.setValueAtTime(0, when)
    out.gain.linearRampToValueAtTime(level, when + attack)
    out.gain.exponentialRampToValueAtTime(0.0001, when + seconds)
    source.connect(shape).connect(out).connect(dry)
    source.start(when, Math.random() * 2)
    source.stop(when + seconds + 0.05)
  }

  const crash = (when: number) => {
    tone(when, 95, 24, 0.9, 0.9)
    hiss(when, 'lowpass', 2600, 120, 1.3, 0.8)
    // What came off, ringing down the rock.
    for (let i = 0; i < 9; i += 1) {
      const later = when + 0.18 + i * 0.17 + Math.random() * 0.12
      tone(later, 900 + Math.random() * 1500, 700, 0.22, 0.09 * (1 - i / 10), 'triangle')
      hiss(later, 'bandpass', 2600, 1500, 0.09, 0.16 * (1 - i / 10), 0.003, 4)
    }
    hiss(when + 0.5, 'lowpass', 500, 90, 2.4, 0.22, 0.3)
  }
  const arc = (when: number) => {
    for (let i = 0; i < 5; i += 1) hiss(when + i * 0.06 + Math.random() * 0.05, 'bandpass', 2400 + Math.random() * 3600, 2400, 0.05, 0.22, 0.002, 1.5)
  }
  const thud = (when: number, level = 1) => {
    tone(when, 82, 34, 0.32, 0.5 * level)
    hiss(when, 'lowpass', 700, 140, 0.25, 0.3 * level)
  }
  // Soft and heavy, with a scuff after it. Long gaps, and never the same twice.
  const step = (when: number) => {
    tone(when, 58 + Math.random() * 10, 30, 0.3, 0.34)
    hiss(when + 0.1, 'bandpass', 520 + Math.random() * 200, 260, 0.34, 0.1, 0.1, 1.2)
  }
  const servo = (when: number, seconds: number, from: number, to: number, level = 0.07) => {
    tone(when, from, to, seconds, level, 'sawtooth', Math.min(0.2, seconds / 3))
    tone(when, from * 1.503, to * 1.497, seconds, level * 0.6, 'triangle', Math.min(0.2, seconds / 3))
    hiss(when, 'bandpass', from * 5, to * 5, seconds, level * 0.8, seconds / 3, 5)
  }
  const clunk = (when: number) => {
    tone(when, 240, 120, 0.12, 0.22, 'triangle')
    hiss(when, 'bandpass', 1900, 900, 0.07, 0.35, 0.002, 3)
    thud(when, 0.35)
  }
  const chime = (when: number, note: number) => {
    tone(when, note, note, 2.6, 0.13, 'sine', 0.02)
    tone(when, note * 2.01, note * 2.01, 1.5, 0.05, 'sine', 0.02)
  }

  const from = (scene: FilmMoment['scene'], at: number) => sceneStart(scene) + at
  const unsorted: Cue[] = [
    { at: 0.02, play: crash },
    { at: from('crash', 2.2), play: arc },
    { at: from('ground', 1), play: arc },
    { at: from('ground', 3.3), play: arc },
    // Someone comes, and then the floor is gone.
    ...[4.4, 5.4, 6.3].map((at) => ({ at: from('ground', at), play: step })),
    { at: from('ground', filmTiming.lifted), play: (when) => {
      thud(when, 1.1)
      hiss(when, 'bandpass', 300, 1100, 0.7, 0.35, 0.15)
      tone(when + 0.1, 150, 95, 1.2, 0.1, 'sawtooth', 0.3)
    } },
    ...Array.from({ length: 6 }, (_, i) => ({ at: from('cave', 0.5 + i / filmTiming.steps), play: step })),
    ...Array.from({ length: 6 }, (_, i) => ({ at: from('hallway', 0.8 + i * 1.7), play: (when: number) => hiss(when, 'bandpass', 420, 240, 0.9, 0.12, 0.4, 2) })),
    { at: from('hallway', filmTiming.doorOpens), play: (when) => {
      servo(when, 2.1, 70, 46, 0.12)
      hiss(when, 'highpass', 2600, 1200, 1.6, 0.09, 0.2)
    } },
    { at: from('bed', filmTiming.laid), play: (when) => thud(when, 0.9) },
    { at: from('bed', filmTiming.lampsOn), play: (when) => {
      arc(when)
      tone(when + 0.4, 98, 98.5, 2.5, 0.09, 'sawtooth', 0.5)
    } },
    { at: from('probe', 0.3), play: (when) => servo(when, 2.7, 130, 88, 0.12) },
    { at: from('probe', 3.4), play: (when) => {
      for (let i = 0; i < 9; i += 1) hiss(when + i * 0.2, 'bandpass', 3000, 2300, 0.05, 0.14, 0.002, 6)
      tone(when, 220, 660, 2.2, 0.05, 'sine', 0.9)
    } },
    { at: from('probe', 4.4), play: (when) => servo(when, 1.7, 88, 120, 0.12) },
    { at: from('probe', 6.9), play: (when) => {
      servo(when, 2.4, 100, 260, 0.17)
      tone(when, 330, 1320, 2.5, 0.12, 'sine', 2)
      hiss(when, 'bandpass', 500, 3200, 2.5, 0.3, 2.1)
    } },
    ...filmJobs.taking.flatMap((job, i): Cue[] => [
      { at: from('apart', job.reach), play: (when) => servo(when, Math.max(0.5, job.hold - job.reach - 0.3), 150 + (i % 3) * 38, 230 + (i % 3) * 30) },
      { at: from('apart', job.hold), play: (when) => {
        clunk(when)
        arc(when)
      } },
      { at: from('apart', job.hold + 0.2), play: (when) => servo(when, job.away - job.hold - 0.4, 210, 120 + (i % 3) * 20, 0.05) },
    ]),
    ...filmJobs.giving.flatMap((job, i): Cue[] => [
      { at: from('together', job.reach), play: (when) => servo(when, Math.max(0.5, job.hold - job.reach), 120 + (i % 3) * 25, 200, 0.05) },
      { at: from('together', job.hold), play: (when) => {
        clunk(when)
        // Each part adds a note to the chord.
        chime(when, tuning.chord[i % tuning.chord.length])
      } },
    ]),
    { at: from('gone', 0.1), play: (when) => tone(when, 98, 49, 5, 0.22, 'sine', 0.4) },
  ]
  const cues = unsorted.sort((one, other) => one.at - other.at)

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') void ctx.suspend()
    else void ctx.resume()
  }
  document.addEventListener('visibilitychange', onVisibility)
  const unsubscribe = useSoundSettings.subscribe(() => ease(master.gain, volume(), 0.03))

  let next = 0
  let stopped = false
  return {
    update(time) {
      if (stopped) return
      const { scene, at, share, sight } = filmAt(time)
      ease(senses.frequency, tuning.asleepHz * (tuning.awakeHz / tuning.asleepHz) ** Math.max(sight, scene === 'crash' ? 1 - share : 0), 0.18)
      const inCave = scene === 'ground' || scene === 'cave'
      const inRoom = scene === 'bed' || scene === 'probe' || scene === 'apart' || scene === 'together'
      ease(cave.level, inCave ? beds.cave * (0.7 + 0.3 * Math.sin(time * 0.7)) : 0, 0.8)
      ease(ship.level, scene === 'hallway' ? beds.ship : inRoom ? beds.ship * 0.6 : scene === 'cave' ? beds.ship * share * 0.6 : 0, 0.9)
      ease(ship.hz, scene === 'hallway' ? 210 + 70 * Math.sin(at * 3.7) : 160, 0.2)
      // The tone that led Ginny here, on the same beat.
      ease(still.level, (inRoom || scene === 'hallway' ? beds.tone : inCave ? beds.tone * 0.35 : 0) * tonePulse(time), 0.08)
      ease(machine.level, scene === 'probe' ? beds.machine * Math.min(1, at / 3) : inRoom ? beds.machine * 0.35 : 0, 0.4)
      ease(machine.hz, scene === 'probe' ? 900 + 160 * at : 1100, 0.3)
      const grown = scene === 'together' ? share ** 1.6 : scene === 'gone' ? Math.max(0, 0.5 - share) : 0
      ease(change.level, beds.change * grown, 0.4)
      ease(change.hz, 400 + 2600 * grown, 0.4)
      ease(fault.level, scene === 'ground' && at < 6 && Math.sin(at * 9) + Math.sin(at * 23) > 0.9 ? beds.fault : 0, 0.02)
      while (next < cues.length && cues[next].at <= time) {
        // One that is long past was jumped over.
        if (time - cues[next].at < 0.5) cues[next].play(ctx.currentTime + 0.01)
        next += 1
      }
      if (time >= filmLength - 0.3) ease(master.gain, 0, 0.1)
    },
    stop() {
      if (stopped) return
      stopped = true
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisibility)
      void ctx.close().catch(() => {})
    },
  }
}
