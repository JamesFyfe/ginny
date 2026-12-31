import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useKeyName, usePadPress } from './pad.ts'
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Fog,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  SRGBColorSpace,
  SphereGeometry,
  type Group,
  type Mesh,
  type PointLight,
  type AmbientLight,
} from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { endingTuning } from '../config/ending.ts'
import { canSkip, endingAt, phaseStart, type EndingMoment } from '../game/ending.ts'
import { setMusicScene } from '../audio/engine.ts'
import { noSongs, type SongScene } from '../audio/songs.ts'
import { songs, songTuning } from '../config/songs.ts'
import { startEndingSound } from './endingSound.ts'

/**
 * The ending (docs/story.md "The ending"): down the summit vent after the tone,
 * the sun lost, then the power; a fall in the dark; a light that picks Ginny
 * up; the city in the cavern; the end card. Its own canvas, so it does not
 * depend on the flight scene. The clock is wall time, so the sequence reaches
 * the card even if the 3D view fails to start.
 */

type Clock = { start: number; offset: number }

function elapsed(clock: Clock): number {
  // Not started yet (before the first effect): the very beginning.
  if (clock.start === 0) return 0
  return (performance.now() - clock.start) / 1000 + clock.offset
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Small deterministic random, so the shaft and the city look the same every time. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Only the tone on the way down and nothing in the dark; the music comes in with the light. */
function musicFor(phase: EndingMoment['phase']): SongScene {
  const on = phase === 'pickup' || phase === 'city' || phase === 'card'
  return on ? { on, level: 1, muffled: false, cue: songTuning.ending } : noSongs
}

/** How black the screen is over the 3D view, 0..1, by moment. */
function blackAt(m: EndingMoment): number {
  switch (m.phase) {
    case 'descent':
      return 1 - smooth(m.local / 1.5)
    case 'power':
      return 0.55 * smooth(m.progress)
    case 'fall':
      return m.progress < endingTuning.impactAt ? lerp(0.55, 0.7, m.progress / endingTuning.impactAt) : 1
    case 'dark':
      return 1
    case 'pickup':
      return smooth((m.progress - 0.86) / 0.14)
    case 'city':
      return 1 - smooth(m.local / 3)
    default:
      return 0
  }
}

/** Battery percent on the readout. */
function batteryAt(m: EndingMoment): number {
  const start = endingTuning.startBattery
  if (m.phase === 'descent') return start - 6 * m.progress
  if (m.phase === 'power') return Math.max(0, (start - 6) * (1 - m.progress / 0.6))
  return 0
}

/** Metres down the vent. */
function depthAt(t: number): number {
  const run = phaseStart('fall')
  const d = endingTuning.shaftDepth * smooth(Math.min(t, run) / run) * 0.85 + endingTuning.shaftDepth * 0.15 * Math.min(1, t / run)
  if (t <= run) return d
  const fall = Math.min(1, (t - run) / ((phaseStart('dark') - run) * endingTuning.impactAt))
  return d + endingTuning.fallDepth * fall * fall
}

export function Ending({ forceWebGL, onDone }: { forceWebGL: boolean; onDone: () => void }) {
  const clock = useRef<Clock>({ start: 0, offset: 0 })
  const [t, setT] = useState(0)

  useEffect(() => {
    clock.current.start = performance.now()
    let frame = 0
    const sound = startEndingSound()
    const tick = () => {
      const now = elapsed(clock.current)
      const moment = endingAt(now)
      sound.update(moment.phase, moment.progress)
      setMusicScene(musicFor(moment.phase))
      setT(now)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      sound.stop()
      setMusicScene(noSongs)
    }
  }, [])

  /** On to the end card, if it can be skipped yet. */
  const skip = () => {
    const now = elapsed(clock.current)
    if (!canSkip(now)) return false
    clock.current.offset += phaseStart('card') - now
    return true
  }
  const skipKey = useEffectEvent(skip)
  usePadPress((button) => {
    if (button === 'cross') skip()
  })
  const keyName = useKeyName()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.code === 'Space' || event.code === 'Enter') && skipKey()) event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const moment = endingAt(t)
  const black = blackAt(moment)
  const onCard = moment.phase === 'card'

  return (
    <div style={styles.root}>
      <EndingCanvas clock={clock} forceWebGL={forceWebGL} />
      <div style={{ ...styles.fill, background: '#000', opacity: black, pointerEvents: 'none' }} />
      <Readout moment={moment} t={t} />
      <Caption moment={moment} />
      {canSkip(t) ? <div style={styles.skip}>{keyName('Enter') === 'Enter' ? 'Space' : keyName('Enter')} to skip</div> : null}
      {onCard ? <EndCard local={moment.local} onDone={onDone} /> : null}
    </div>
  )
}

/** The HUD-like readout on the way down, failing with the power. */
function Readout({ moment, t }: { moment: EndingMoment; t: number }) {
  if (moment.phase !== 'descent' && moment.phase !== 'power') return null
  const battery = batteryAt(moment)
  const flicker = moment.phase === 'power' && moment.progress > 0.35 ? (Math.sin(t * 37) > 0.2 ? 1 : 0.25) : 1
  const fade = moment.phase === 'power' ? 1 - smooth((moment.progress - 0.75) / 0.25) : smooth((moment.local - 1) / 1.5)
  const low = battery < 10
  return (
    <div style={{ ...styles.readout, opacity: fade * flicker }}>
      <div>
        BATTERY <span style={{ color: low ? '#ff6a4a' : '#f3e6d4' }}>{Math.round(battery)}%</span>
      </div>
      <div>DEPTH {Math.round(depthAt(t))} m</div>
      <div>SUN {moment.phase === 'descent' && moment.progress < 0.5 ? 'LOW' : 'NONE'}</div>
    </div>
  )
}

const captions: readonly { phase: EndingMoment['phase']; from: number; to: number; text: string }[] = [
  { phase: 'descent', from: 2, to: 7.5, text: 'Following the tone.' },
  { phase: 'descent', from: 11, to: 16.5, text: 'No sunlight.' },
  { phase: 'power', from: 6.5, to: 10, text: 'Signal lost.' },
]

function Caption({ moment }: { moment: EndingMoment }) {
  const line = captions.find((c) => c.phase === moment.phase && moment.local >= c.from && moment.local < c.to)
  if (!line) return null
  const fade = Math.min(smooth((moment.local - line.from) / 0.8), smooth((line.to - moment.local) / 0.8))
  return <div style={{ ...styles.caption, opacity: fade }}>{line.text}</div>
}

function EndCard({ local, onDone }: { local: number; onDone: () => void }) {
  const show = (at: number): CSSProperties => ({ opacity: smooth((local - at) / 1.5), transition: 'none' })
  return (
    <div role="dialog" aria-modal="true" aria-label="The end" style={{ ...styles.fill, ...styles.card, background: `rgba(0,0,0,${0.72 * smooth(local / 2)})` }}>
      <div style={styles.cardInner}>
        <p style={{ ...styles.cardLine, ...show(0.5) }}>The tone was never the wind.</p>
        <p style={{ ...styles.silence, ...show(2.5) }}>
          Last transmission from the science team
          <br />
          <span style={styles.mono}>· · ·</span>
        </p>
        <h1 style={{ ...styles.thanks, ...show(4.5) }}>Thanks for playing</h1>
        <div style={{ ...styles.credits, ...show(6) }}>
          <p>Ginny: a game about a small helicopter on Mars.</p>
          <p>Perseverance and Ingenuity models: NASA/JPL-Caltech.</p>
          <p>
            Music by Scott Buckley: {Object.values(songs).map((song) => song.title).join(', ')}.
            <br />
            Released under CC-BY 4.0. www.scottbuckley.com.au
          </p>
          <p>A fan-made game. Not affiliated with or endorsed by NASA or JPL.</p>
        </div>
        <button type="button" style={{ ...styles.button, ...show(6.5) }} disabled={local < 6.5} onClick={onDone}>
          Back to the menu
        </button>
      </div>
    </div>
  )
}

const EndingCanvas = memo(function EndingCanvas({ clock, forceWebGL }: { clock: RefObject<Clock>; forceWebGL: boolean }) {
  return (
    <Canvas
      style={{ position: 'absolute', inset: 0 }}
      flat
      dpr={[1, 1.5]}
      camera={{ fov: 62, near: 0.1, far: 4000, position: [0, -2, 0] }}
      gl={async (props) => {
        const renderer = new WebGPURenderer({
          canvas: props.canvas as HTMLCanvasElement,
          antialias: true,
          forceWebGL,
        })
        await renderer.init()
        return renderer
      }}
    >
      <color attach="background" args={['#000000']} />
      <fog attach="fog" args={['#000000', 10, 140]} />
      <Director clock={clock} />
    </Canvas>
  )
})

/** Moves the camera, swaps the sets and lights by phase. */
function Director({ clock }: { clock: RefObject<Clock> }) {
  const shaft = useRef<Group>(null)
  const pickup = useRef<Group>(null)
  const city = useRef<Group>(null)
  const glow = useRef<Mesh>(null)
  const lamp = useRef<PointLight>(null)
  const sky = useRef<AmbientLight>(null)
  const camera = useThree((state) => state.camera)
  const scene = useThree((state) => state.scene)
  const look = useMemo(() => new Object3D(), [])
  const cityFog = useMemo(() => new Color('#2a170c'), [])
  const black = useMemo(() => new Color('#000000'), [])

  useFrame(() => {
    const t = elapsed(clock.current)
    const m = endingAt(t)
    const inShaft = m.phase === 'descent' || m.phase === 'power' || m.phase === 'fall' || m.phase === 'dark'
    const inCity = m.phase === 'city' || m.phase === 'card'
    if (shaft.current) shaft.current.visible = inShaft
    if (pickup.current) pickup.current.visible = m.phase === 'pickup'
    if (city.current) city.current.visible = inCity
    const fog = scene.fog instanceof Fog ? scene.fog : null

    if (inShaft) {
      const depth = depthAt(t)
      // Looking down the vent at first, then up at the sky shrinking above.
      const descentEnd = phaseStart('power')
      const upward = smooth((t - descentEnd * 0.45) / (descentEnd * 0.4))
      const pitch = lerp(-1.35, 1.25, upward)
      const yaw = t * 0.08
      let roll = 0
      let shakeX = 0
      let shakeY = 0
      if (m.phase === 'fall') {
        const before = m.progress < endingTuning.impactAt
        roll = before ? m.progress * 2.2 : 0
        if (!before) {
          const k = Math.max(0, 1 - (m.progress - endingTuning.impactAt) * 8)
          shakeX = Math.sin(t * 90) * 0.3 * k
          shakeY = Math.cos(t * 70) * 0.3 * k
        }
      }
      camera.position.set(1.2 + shakeX, -depth + shakeY, 0.6)
      look.position.copy(camera.position)
      look.rotation.set(0, 0, 0)
      look.rotateY(yaw)
      look.rotateX(pitch)
      look.rotateZ(roll)
      camera.quaternion.copy(look.quaternion)
      // Daylight from the opening fades with depth; Ginny's own lamp dies with the power.
      if (sky.current) sky.current.intensity = 1.4 * Math.exp(-depth / 30)
      if (lamp.current) {
        const power = m.phase === 'descent' ? 1 : m.phase === 'power' ? (m.progress < 0.6 ? 1 - m.progress * 0.6 : (Math.sin(t * 41) > 0 ? 0.5 : 0.05) * (1 - m.progress)) : 0
        lamp.current.intensity = 14 * power
      }
      if (fog) {
        fog.color.copy(black)
        fog.near = 8
        fog.far = 150
      }
    } else if (m.phase === 'pickup') {
      // In the dark, a soft light comes close; then the view lifts as if carried.
      const p = m.progress
      const lift = smooth((p - 0.45) / 0.55)
      camera.position.set(Math.sin(t * 0.7) * 0.3 * lift, lift * 6, 0)
      look.position.copy(camera.position)
      look.rotation.set(0, 0, 0)
      look.rotateX(-0.15 - 0.25 * (1 - lift))
      look.rotateZ(Math.sin(t * 0.9) * 0.05 * lift)
      camera.quaternion.copy(look.quaternion)
      const near = smooth(p / 0.5)
      if (glow.current) {
        glow.current.position.set(Math.sin(t * 0.4) * 2 * (1 - near), camera.position.y - lerp(6, 2.2, near), -lerp(70, 6, near))
        glow.current.quaternion.copy(camera.quaternion)
        const size = lerp(1.2, 3, near) * (1 + 0.04 * Math.sin(t * 2.1))
        glow.current.scale.set(size, size, size)
      }
      if (fog) {
        fog.color.copy(black)
        fog.near = 200
        fog.far = 400
      }
    } else {
      // The city: a slow pull back and up, then a gentle drift behind the card.
      const cityStart = phaseStart('city')
      const length = phaseStart('card') - cityStart
      const p = smooth((t - cityStart) / length)
      const drift = Math.max(0, t - phaseStart('card')) * 0.01
      const angle = lerp(0.25, -0.15, p) - drift
      const distance = lerp(150, 980, p)
      const height = lerp(22, 260, p)
      camera.position.set(Math.sin(angle) * distance, height, Math.cos(angle) * distance)
      camera.up.set(0, 1, 0)
      camera.lookAt(0, lerp(55, 35, p), 0)
      if (fog) {
        fog.color.copy(cityFog)
        fog.near = 250
        fog.far = 2600
      }
    }
  })

  return (
    <>
      <ambientLight ref={sky} color="#e9c39a" intensity={1.2} />
      <group ref={shaft}>
        <Shaft />
        <pointLight ref={lamp} position={[1.2, 0, 0.6]} color="#ffe6c8" intensity={14} distance={30} decay={1.6} />
        <LampFollower lamp={lamp} />
      </group>
      <group ref={pickup} visible={false}>
        <mesh ref={glow} renderOrder={5}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={glowTexture()} color="#ffd9a6" transparent blending={AdditiveBlending} depthWrite={false} fog={false} toneMapped={false} />
        </mesh>
      </group>
      <group ref={city} visible={false}>
        <City />
      </group>
    </>
  )
}

/** Keeps Ginny's lamp on the camera down the shaft. */
function LampFollower({ lamp }: { lamp: RefObject<PointLight | null> }) {
  const camera = useThree((state) => state.camera)
  useFrame(() => {
    lamp.current?.position.copy(camera.position)
  })
  return null
}

/** The vent: a rough rock tube, open to the sky at the top. */
function Shaft() {
  const { tube, disc } = useMemo(() => {
    const radius = endingTuning.shaftRadius
    const length = endingTuning.shaftDepth + endingTuning.fallDepth + 60
    const geometry = new CylinderGeometry(radius, radius, length, 48, 160, true)
    geometry.translate(0, -length / 2, 0)
    const pos = geometry.attributes.position!
    const colors = new Float32Array(pos.count * 3)
    const random = rng(11)
    const phases = Array.from({ length: 6 }, () => random() * Math.PI * 2)
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const a = Math.atan2(z, x)
      // Bumps and ledges so the walls read as they pass.
      const bump =
        0.16 * Math.sin(a * 3 + y * 0.09 + phases[0]!) +
        0.1 * Math.sin(a * 7 - y * 0.21 + phases[1]!) +
        0.07 * Math.sin(a * 13 + y * 0.53 + phases[2]!) +
        0.12 * Math.max(0, Math.sin(y * 0.35 + phases[3]!)) ** 8
      const r = radius * (1 + bump)
      pos.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r)
      const shade = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(y * 0.7 + a * 5 + phases[4]!)) * (0.6 + 0.4 * random())
      colors[i * 3] = 0.55 * shade
      colors[i * 3 + 1] = 0.36 * shade
      colors[i * 3 + 2] = 0.26 * shade
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    const circle = new CircleGeometry(radius * 1.4, 40)
    return { tube: geometry, disc: circle }
  }, [])

  return (
    <>
      <mesh geometry={tube}>
        <meshStandardMaterial vertexColors side={BackSide} roughness={0.95} metalness={0} />
      </mesh>
      {/* The sky at the top of the vent, seen from below. */}
      <mesh geometry={disc} position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <meshBasicMaterial color="#e4b58a" side={DoubleSide} fog={false} toneMapped={false} />
      </mesh>
    </>
  )
}

/** The cavern and its city: instanced towers with lit windows, a warm glow below. */
function City() {
  const parts = useMemo(() => {
    const { towers, radius, seed } = endingTuning.city
    const random = rng(seed)
    const box = new BoxGeometry(1, 1, 1)
    box.translate(0, 0.5, 0)
    const material = new MeshBasicMaterial({ map: windowTexture(), color: '#ffffff' })
    const mesh = new InstancedMesh(box, material, towers)
    const dummy = new Object3D()
    const tint = new Color()
    const tints = ['#ffd9a8', '#ffe8c8', '#f2b47c', '#ffcf94', '#d8e2ff']
    for (let i = 0; i < towers; i += 1) {
      const r = radius * Math.sqrt(random()) + 12
      const a = random() * Math.PI * 2
      const core = Math.exp(-r / 160)
      const height = 6 + random() * 18 + core * (40 + random() * 150)
      const width = 5 + random() * 12 + core * 8
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
      dummy.rotation.set(0, Math.round(a / (Math.PI / 6)) * (Math.PI / 6), 0)
      dummy.scale.set(width, height, width * (0.7 + random() * 0.6))
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      tint.set(tints[Math.floor(random() * tints.length)]!)
      mesh.setColorAt(i, tint)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.frustumCulled = false

    const cavern = new SphereGeometry(1500, 48, 24)
    const pos = cavern.attributes.position!
    const colors = new Float32Array(pos.count * 3)
    const low = new Color('#6a3a1c')
    const high = new Color('#0c0705')
    const c = new Color()
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i)
      const k = smooth((y + 100) / 900)
      c.copy(low).lerp(high, k).multiplyScalar(0.8 + 0.4 * random())
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
    cavern.setAttribute('color', new BufferAttribute(colors, 3))
    return { mesh, cavern }
  }, [])

  return (
    <>
      <mesh geometry={parts.cavern} position={[0, 200, 0]}>
        <meshBasicMaterial vertexColors side={BackSide} fog={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.2, 0]}>
        <circleGeometry args={[1500, 64]} />
        <meshBasicMaterial color="#1c0f08" />
      </mesh>
      {/* Warm light pooled around the city. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.4, 0]} renderOrder={2}>
        <planeGeometry args={[1500, 1500]} />
        <meshBasicMaterial map={glowTexture()} color="#ff9a4a" transparent opacity={0.75} blending={AdditiveBlending} depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      <primitive object={parts.mesh} />
      {/* A spire at the centre, lit at its tip. */}
      <mesh position={[0, 120, 0]}>
        <cylinderGeometry args={[2, 9, 240, 8]} />
        <meshBasicMaterial color="#3a2414" />
      </mesh>
      <mesh position={[0, 246, 0]} renderOrder={4}>
        <sphereGeometry args={[5, 16, 12]} />
        <meshBasicMaterial color="#ffe2b0" toneMapped={false} />
      </mesh>
    </>
  )
}

let windows: CanvasTexture | null = null
let glow: CanvasTexture | null = null

/** A dark wall with a grid of warm lit windows, some dark. */
function windowTexture(): CanvasTexture | null {
  if (windows || typeof document === 'undefined') return windows
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#140c08'
  context.fillRect(0, 0, 64, 128)
  const random = rng(3)
  for (let row = 0; row < 16; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      if (random() < 0.35) continue
      const warm = 180 + Math.floor(random() * 75)
      context.fillStyle = `rgb(255, ${warm}, ${Math.floor(warm * 0.55)})`
      context.fillRect(4 + col * 10, 4 + row * 7.6, 6, 4)
    }
  }
  windows = new CanvasTexture(canvas)
  windows.colorSpace = SRGBColorSpace
  return windows
}

/** White fading to clear from the middle. */
function glowTexture(): CanvasTexture | null {
  if (glow || typeof document === 'undefined') return glow
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  glow = new CanvasTexture(canvas)
  glow.colorSpace = SRGBColorSpace
  return glow
}

const styles = {
  root: { position: 'fixed', inset: 0, zIndex: 1000, background: '#000', color: '#f3e6d4', overflow: 'hidden' },
  fill: { position: 'absolute', inset: 0 },
  readout: {
    position: 'absolute',
    top: 24,
    left: 24,
    font: '13px ui-monospace, SFMono-Regular, Menlo, monospace',
    letterSpacing: '0.08em',
    lineHeight: 1.6,
    textShadow: '0 0 6px rgba(0,0,0,0.8)',
    pointerEvents: 'none',
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '16%',
    textAlign: 'center',
    font: '18px ui-sans-serif, system-ui, sans-serif',
    letterSpacing: '0.04em',
    textShadow: '0 0 8px rgba(0,0,0,0.9)',
    pointerEvents: 'none',
  },
  skip: {
    position: 'absolute',
    right: 20,
    bottom: 16,
    font: '12px ui-sans-serif, system-ui, sans-serif',
    opacity: 0.45,
    pointerEvents: 'none',
  },
  card: { display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  cardInner: { maxWidth: 560, padding: 24, font: '15px ui-sans-serif, system-ui, sans-serif', lineHeight: 1.5 },
  cardLine: { fontSize: 20, margin: '0 0 28px' },
  silence: { margin: '0 0 36px', opacity: 0.8 },
  mono: { font: '16px ui-monospace, SFMono-Regular, Menlo, monospace', letterSpacing: '0.3em' },
  thanks: { fontSize: 34, fontWeight: 600, margin: '0 0 24px' },
  credits: { fontSize: 12, opacity: 0.75, margin: '0 0 28px' },
  button: {
    font: '14px ui-sans-serif, system-ui, sans-serif',
    padding: '10px 22px',
    borderRadius: 6,
    border: '1px solid rgba(243,230,212,0.5)',
    background: 'rgba(243,230,212,0.1)',
    color: '#f3e6d4',
    cursor: 'pointer',
  },
} satisfies Record<string, CSSProperties>
