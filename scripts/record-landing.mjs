/**
 * Records the first part of the opening scene, up to the cut to Ginny under Percy, as the video a
 * new game plays while it loads (src/scene/landingVideo.ts). Run it again after changing the
 * landing, the skycrane, Percy, the sky or the ground there. It takes a few minutes:
 *
 *   npm install --no-save mediabunny
 *   npm run dev
 *   node scripts/record-landing.mjs [http://localhost:5173/] [out.mp4] [frames a second]
 *
 * It drives a hidden Chrome. The picture is stepped a frame at a time, so none is dropped however
 * slow the machine is; the sound is made in real time in a second run. After the cut comes a few
 * seconds of the last view standing still, joined end to start, to hold on while the game is not ready.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { landingShots, landingTuning, landingVideo } from '../src/config/landing.ts'

const url = process.argv[2] ?? 'http://localhost:5173/'
const out = process.argv[3] ?? new URL('../src/assets/landing.mp4', import.meta.url).pathname
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const fps = Number(process.argv[4] ?? landingVideo.fps)
const { width, height, quantizer, grain, holdFrom, holdTo, join: joinSeconds } = landingVideo
/** Drawn this many times larger each way and scaled down, for smooth edges. */
const oversample = 1.5
/** What closes each Chrome still open. */
const open = []
const pieceBytes = 3 << 18
/** The sound may be this far out of step with the scene, seconds. */
const outOfStep = 0.08

/** A Chrome of its own with the game waiting on Begin and nothing saved, and a way to run code in it. */
async function openGame(before) {
  const profile = mkdtempSync(join(tmpdir(), 'record-landing-'))
  const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--enable-unsafe-webgpu', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const close = async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve))
    browser.kill()
    await gone
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  open.push(close)
  const port = await new Promise((resolve) => browser.stderr.on('data', (data) => {
    const found = /127\.0\.0\.1:(\d+)/.exec(String(data))
    if (found) resolve(found[1])
  }))
  const page = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => (socket.onopen = resolve))
  socket.onclose = ({ code }) => { if (code !== 1006) console.error(`Chrome's connection closed: ${code}`) }
  let id = 0
  const waiting = new Map()
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    waiting.get(message.id)?.(message)
    waiting.delete(message.id)
  }
  const send = (method, params = {}) => new Promise((resolve) => {
    id += 1
    waiting.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })
  const run = async (code) => {
    const { result } = await send('Runtime.evaluate', { expression: `(async () => {${code}})()`, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
    return result.result.value
  }
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: oversample, mobile: false })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    performance.setResourceTimingBufferSize(5000)
    localStorage.setItem('ginny-graphics', '{"quality":"quality"}')
    localStorage.setItem('ginny-sound', '{"volume":1,"music":0,"muted":false}')
    // Its last video fails here, so the game loads at once and draws the scene itself.
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { set() { setTimeout(() => this.dispatchEvent(new Event('error'))) } })
    ${before}` })
  await send('Page.navigate', { url })
  for (let i = 0; !(await run(`
    // The same copy of each module the page has, whatever the dev server calls it.
    const at = (path) => performance.getEntriesByType('resource').map((entry) => entry.name).findLast((name) => new URL(name).pathname === path)
    if (!at('/src/scene/landing.ts') || !at('/src/state/loading.ts')) return false
    window.landing = await import(at('/src/scene/landing.ts'))
    window.loading = await import(at('/src/state/loading.ts'))
    return window.loading.useLoading.getState().open`)); i += 1) {
    if (i > 240) throw new Error('The game did not load')
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  /** `window.file` out of the page, in pieces small enough for the connection. */
  const take = async () => {
    const parts = []
    const size = await run('return window.file.length')
    for (let from = 0; from < size; from += pieceBytes) {
      parts.push(Buffer.from(await run(`
        let text = ''
        const part = window.file.subarray(${from}, ${from + pieceBytes})
        for (let i = 0; i < part.length; i += 32768) text += String.fromCharCode(...part.subarray(i, i + 32768))
        return btoa(text)`), 'base64'))
    }
    return Buffer.concat(parts)
  }
  /** Bytes into the page, as `window.given`. */
  const give = async (bytes) => {
    await run(`window.given = new Uint8Array(${bytes.length})`)
    for (let from = 0; from < bytes.length; from += pieceBytes) {
      await run(`window.given.set(Uint8Array.from(atob('${bytes.subarray(from, from + pieceBytes).toString('base64')}'), (one) => one.charCodeAt(0)), ${from})`)
    }
  }
  return { run, send, take, give }
}

/** The page's clock and frame loop, handed over to the recorder once `step` is first called. */
const stepped = `{
  const real = { now: performance.now.bind(performance), frame: requestAnimationFrame.bind(window) }
  let at = null
  let queue = []
  let next = 1
  performance.now = () => at ?? real.now()
  window.requestAnimationFrame = (call) => {
    if (at === null) return real.frame((time) => (at === null ? call(time) : queue.push([0, call])))
    queue.push([next, call])
    return next++
  }
  const cancel = cancelAnimationFrame.bind(window)
  window.cancelAnimationFrame = (id) => { at === null ? cancel(id) : (queue = queue.filter(([one]) => one !== id)) }
  window.step = (seconds) => {
    at = (at ?? real.now()) + seconds * 1000
    const calls = queue
    queue = []
    for (const [, call] of calls) call(at)
  }
  window.realFrame = () => new Promise((resolve) => real.frame(resolve))
}`

/** All the sound the game makes goes past a tap on its way out. */
const tapped = `{
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to === this.context.destination) window.sound = { node: this, connect }
    return connect.call(this, to, ...rest)
  }
}`

async function recordSound() {
  const game = await openGame(tapped)
  // Any click lets the sound start. This one is on nothing.
  for (const type of ['mousePressed', 'mouseReleased']) await game.send('Input.dispatchMouseEvent', { type, x: 5, y: 5, button: 'left', clickCount: 1 })
  const sound = await game.run(`
    const { node, connect } = window.sound
    const { context } = node
    const code = 'registerProcessor("tap", class extends AudioWorkletProcessor { process([input]) { if (input.length) this.port.postMessage([currentTime, input.map((one) => one.slice())]); return true } })'
    await context.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
    const tap = new AudioWorkletNode(context, 'tap', { channelCount: 2, channelCountMode: 'explicit' })
    const blocks = []
    tap.port.onmessage = ({ data }) => blocks.push(data)
    connect.call(node, tap)
    const { landingLive, beginLanding } = window.landing
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    // The sound says it is running up to seconds before its clock moves, and the scene would get ahead of it.
    const asked = performance.now()
    for (let moved = 0, last = context.currentTime; moved < 10; last = context.currentTime) {
      await frame()
      if (context.currentTime > last) moved += 1
      if (performance.now() - asked > 20000) throw new Error('The sound did not start')
    }
    beginLanding()
    // How far the sound's clock is ahead of the scene's, frame by frame.
    const ahead = []
    while (landingLive.time < ${landingTuning.deploy}) {
      await frame()
      if (landingLive.time > 0) ahead.push(context.currentTime - landingLive.time)
    }
    ahead.sort((a, b) => a - b)
    const start = ahead[ahead.length >> 1]
    const drift = ahead.at(-1) - ahead[0]
    const rate = context.sampleRate
    const length = Math.round(${landingTuning.deploy} * rate)
    const samples = [new Float32Array(length), new Float32Array(length)]
    for (const [time, channels] of blocks) {
      const from = Math.round((time - start) * rate)
      samples.forEach((all, side) => (channels[side] ?? channels[0]).forEach((value, i) => { if (from + i >= 0 && from + i < length) all[from + i] = value }))
    }
    // Gone by the cut, where the game's own sound takes over.
    const fade = 0.6 * rate
    for (const all of samples) for (let i = 0; i < fade; i += 1) all[length - 1 - i] *= i / fade
    const bytes = new Uint8Array(samples[0].length * 8)
    samples.forEach((all, side) => bytes.set(new Uint8Array(all.buffer), side * all.byteLength))
    window.file = bytes
    return { rate, length, drift }`)
  sound.bytes = await game.take()
  await open.pop()()
  return sound
}

async function recordPicture(sound) {
  const game = await openGame(stepped)
  await game.give(sound.bytes)
  const bunny = new URL('/node_modules/mediabunny/dist/bundles/mediabunny.mjs', url).href
  await game.run(`
    const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, Quality } = await import(${JSON.stringify(bunny)})
    const canvas = document.querySelector('.app canvas')
    const paper = new OffscreenCanvas(${width}, ${height})
    const pen = paper.getContext('2d', { alpha: false })
    pen.imageSmoothingQuality = 'high'
    const speck = new OffscreenCanvas(256, 256)
    const specks = speck.getContext('2d')
    const dots = specks.createImageData(speck.width, speck.height)
    // Black or white, and next to nothing of either.
    for (let i = 0; i < dots.data.length; i += 4) {
      dots.data.fill(Math.random() < 0.5 ? 0 : 255, i, i + 3)
      dots.data[i + 3] = Math.round(Math.random() * ${2 * grain})
    }
    specks.putImageData(dots, 0, 0)
    const grain = pen.createPattern(speck, 'repeat')
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
    const video = new CanvasSource(paper, { codec: 'avc', quality: new Quality({ quantizer: ${quantizer.rest} }), keyFrameInterval: 2, latencyMode: 'quality' })
    const audio = new AudioBufferSource({ codec: 'aac', bitrate: 128000 })
    output.addVideoTrack(video, { frameRate: ${fps} })
    output.addAudioTrack(audio)
    await output.start()
    const { rate, length } = ${JSON.stringify({ rate: sound.rate, length: sound.length })}
    const bytes = window.given
    const buffer = new AudioBuffer({ length, sampleRate: rate, numberOfChannels: 2 })
    for (const side of [0, 1]) buffer.copyToChannel(new Float32Array(bytes.buffer, side * length * 4, length), side)
    await audio.add(buffer)

    window.recorded = { frame: 0, done: false }
    const { landingLive, beginLanding } = window.landing
    const { fps, cut, holdFrom, holdTo, join } = ${JSON.stringify({ fps, cut: landingTuning.deploy, holdFrom, holdTo, join: joinSeconds })}
    const first = []
    window.film = async (count) => {
      for (let n = 0; n < count && !window.recorded.done; n += 1) {
        const time = window.recorded.frame / fps
        if (time === 0) { window.step(0); beginLanding() }
        // From the cut on, the scene stands still at the end of its last shot while the dust blows on.
        landingLive.time = Math.min(time, cut - 0.001) - 1 / fps
        window.step(1 / fps)
        pen.globalAlpha = 1
        pen.drawImage(canvas, 0, 0, paper.width, paper.height)
        // Its end melts into the moments before the place it goes back to.
        const intoJoin = time - (holdTo - join)
        if (time >= holdFrom - join && time < holdFrom - 0.5 / fps) first.push(await createImageBitmap(paper))
        if (intoJoin >= 0 && first.length) {
          pen.globalAlpha = Math.min(1, intoJoin / join)
          pen.drawImage(first.shift(), 0, 0)
        }
        pen.globalAlpha = 1
        pen.fillStyle = grain
        pen.fillRect(0, 0, paper.width, paper.height)
        await video.add(time, 1 / fps, time < ${landingShots[0].until} ? { avc: { quantizer: ${quantizer.firstShot} } } : undefined)
        await window.realFrame()
        window.recorded.frame += 1
        window.recorded.done = window.recorded.frame >= holdTo * fps
      }
      return window.recorded
    }
    window.finish = async () => {
      await output.finalize()
      window.file = new Uint8Array(output.target.buffer)
      return window.file.length
    }`)
  for (let state = { done: false }; !state.done;) {
    state = await game.run('return window.film(120)')
    console.log(`${(state.frame / fps).toFixed(1)} of ${holdTo} s`)
  }
  await game.run('return window.finish()')
  const film = await game.take()
  await open.pop()()
  return film
}

try {
  let sound = await recordSound()
  // Something held the computer up, so either the scene or the sound fell behind.
  for (let tries = 1; sound.drift > outOfStep; tries += 1) {
    console.log(`The sound was ${sound.drift.toFixed(2)} s out of step.`)
    if (tries === 4) throw new Error('The sound would not keep step. Close other programs and try again.')
    sound = await recordSound()
  }
  console.log('The sound is made. Now the picture.')
  const film = await recordPicture(sound)
  writeFileSync(out, film)
  console.log(`${out}: ${(film.length / 1e6).toFixed(1)} MB`)
} finally {
  for (const close of open) await close()
}
