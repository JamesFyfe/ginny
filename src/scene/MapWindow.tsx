import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { play } from '../audio/engine.ts'
import { depositById } from '../config/deposits.ts'
import { exploreTuning, mapImageTuning } from '../config/exploration.ts'
import { inputTuning } from '../config/tuning.ts'
import { mapLabels, mapLayout, plan, routeStops, type PlanPoint } from '../config/map.ts'
import { exploreGrid, exploredShare, isExplored } from '../game/explored.ts'
import { focusedSearchArea } from '../game/finding.ts'
import { focusedMission, missions } from '../game/mission.ts'
import { mapFromGamepad } from '../game/input.ts'
import { toneBearings } from '../game/toneBearings.ts'
import { roverPose } from '../game/rover.ts'
import { goalPatch, liveGoal } from '../game/goal.ts'
import { materialFound } from '../game/lab.ts'
import { materialName, materialScanColour } from '../game/materials.ts'
import { liveWaypoints, waypointColor, waypointKey, waypointLabel, waypointPoint } from '../game/waypoints.ts'
import { useCampaign } from '../state/campaign.ts'
import { workshopUpgrades } from '../state/sandbox.ts'
import { markedScanHit, scanColor, useScanner } from './scanner.ts'
import { useEscapeLayer } from './escape.ts'
import { useFlightHud } from './hud.ts'
import { buildMapImages, useMapImages, type MapCanvases } from './mapImage.ts'
import { useMapView } from './mapView.ts'
import { useControlText, windowPad } from './pad.ts'
import { captureMouse } from './pointer.ts'
import { drawSurveys } from './radarMarks.ts'
import { openTrace } from './radarScope.ts'
import { keepFlightKeys } from './ui.ts'
import { useWorkshop } from './workshop.ts'

const colors = { percy: '#5aa9ff', ginny: '#ffffff', stop: '#1a1a1a', label: 'rgba(255, 250, 240, 0.85)' }
const bounds = exploreTuning.bounds
/** Waypoints answer a click within this many pixels. */
const hitPixels = 12

type View = { cx: number; cz: number; scale: number }

/**
 * The pop-up map (M): the whole area from above, explored ground sharp and the rest
 * as blurred, muted imagery (docs/map.md, "The map"), with Ginny, Percy, the stops
 * it has reached, the board's search area and the waypoints. Drag to pan, wheel to zoom,
 * click a waypoint to remove it. Like Resources, the clock keeps running.
 */
export function MapWindow() {
  const open = useMapView((state) => state.open)
  const workshop = useWorkshop((state) => state.open)
  const close = () => useMapView.setState({ open: false })
  useEscapeLayer(open && !workshop, close)
  // Build the pictures a little after start, or at once if the map is opened first.
  useEffect(() => {
    const timer = window.setTimeout(buildMapImages, mapImageTuning.buildDelayMs)
    return () => window.clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (open) buildMapImages()
  }, [open])
  useEffect(() => {
    if (workshop) useMapView.setState({ open: false })
  }, [workshop])
  if (!open || workshop) return null
  const closeAndFly = () => {
    close()
    captureMouse()
  }
  return (
    <div className="modal-backdrop" onMouseDown={keepFlightKeys} onClick={close}>
      <section
        className="map-window modal panel"
        role="dialog"
        aria-modal="true"
        aria-label="Map"
        data-pad-steers
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>Map</h2>
          <ExploredCount />
          <button type="button" className="icon-button" aria-label="Close" onMouseDown={keepFlightKeys} onClick={closeAndFly}>
            ×
          </button>
        </header>
        <MapCanvas />
        <WaypointList />
      </section>
    </div>
  )
}

function ExploredCount() {
  const explored = useCampaign((state) => state.live.explored)
  return <span className="map-explored">{Math.round(exploredShare(explored) * 100)}% explored</span>
}

/** The waypoints in a row under the map, each with a remove button. */
function WaypointList() {
  const live = useCampaign((state) => state.live)
  const remove = useCampaign((state) => state.removeWaypoint)
  const list = liveWaypoints(live)
  const words = useControlText()
  return (
    <footer className="map-foot">
      <span className="map-key">
        <i className="map-dot map-dot-ginny" /> Ginny <i className="map-dot map-dot-percy" /> Percy <i className="map-dot map-dot-mission" /> Search
      </span>
      {list.length === 0 ? (
        <span className="map-hint">{words('In the onboard camera, press T to set a waypoint where it points.')}</span>
      ) : (
        list.map((item) => {
          const deposit = 'deposit' in item ? depositById(item.deposit) : undefined
          const label = waypointLabel(item, live)
          const name = deposit && materialFound(live, deposit.material) ? `${label} · ${deposit.label}` : label
          return (
            <span key={waypointKey(item)} className="map-waypoint" style={{ ['--waypoint' as string]: waypointColor(item.color) }}>
              {name}
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${name}`}
                onMouseDown={keepFlightKeys}
                onClick={() => {
                  remove(waypointKey(item))
                  play('waypointOff')
                }}
              >
                ×
              </button>
            </span>
          )
        })
      )}
    </footer>
  )
}

/** The explored picture: the sharp image shown only through the explored mask, drawn soft-edged. */
function maskedSharp(images: MapCanvases, mask: Uint8Array): HTMLCanvasElement {
  const { cols, rows } = exploreGrid
  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = cols
  maskCanvas.height = rows
  const maskCtx = maskCanvas.getContext('2d')
  const out = document.createElement('canvas')
  out.width = images.sharp.width
  out.height = images.sharp.height
  const ctx = out.getContext('2d')
  if (!maskCtx || !ctx) return out
  const pixels = maskCtx.createImageData(cols, rows)
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col
      if (mask[index >> 3] & (1 << (index & 7))) pixels.data[index * 4 + 3] = 255
    }
  }
  maskCtx.putImageData(pixels, 0, 0)
  // Scaled up smoothly, the 25 m cells blend into a soft edge.
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(maskCanvas, 0, 0, out.width, out.height)
  ctx.globalCompositeOperation = 'source-in'
  ctx.drawImage(images.sharp, 0, 0)
  return out
}

/** The gamepad: the left stick pans and the triggers zoom about the middle. */
function steer(v: View, dt: number) {
  const pad = windowPad()
  if (!pad) return
  const { x, y, zoom } = mapFromGamepad(pad.axes, pad.buttons, inputTuning.deadzone)
  const pan = (inputTuning.padPanSpeed * dt) / v.scale
  v.cx += x * pan
  v.cz += y * pan
  v.scale = Math.min(mapImageTuning.maxScale, Math.max(mapImageTuning.minScale, v.scale * inputTuning.padMapZoom ** (zoom * dt)))
}

function MapCanvas() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null)
  const removeWaypoint = useCampaign((state) => state.removeWaypoint)
  const images = useMapImages((state) => state.images)

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const ctx = element.getContext('2d')
    if (!ctx) return
    let frame = 0
    let last = performance.now()
    let cache: { mask: Uint8Array; images: MapCanvases; canvas: HTMLCanvasElement } | null = null

    const fit = (width: number, height: number): View => {
      const map = mapLayout.bounds
      const scale = Math.min(width / (map.maxX - map.minX), height / (map.maxZ - map.minZ)) * 0.95
      return { cx: (map.minX + map.maxX) / 2, cz: (map.minZ + map.maxZ) / 2, scale }
    }

    const draw = () => {
      frame = requestAnimationFrame(draw)
      const ratio = window.devicePixelRatio || 1
      const width = element.clientWidth
      const height = element.clientHeight
      if (width === 0 || height === 0) return
      if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
        element.width = Math.round(width * ratio)
        element.height = Math.round(height * ratio)
      }
      const v = (view.current ??= fit(width, height))
      const now = performance.now()
      steer(v, Math.min(0.1, (now - last) / 1000))
      last = now
      const toScreen = (x: number, z: number) => ({ x: width / 2 + (x - v.cx) * v.scale, y: height / 2 + (z - v.cz) * v.scale })
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.fillStyle = '#1a1310'
      ctx.fillRect(0, 0, width, height)

      const live = useCampaign.getState().live
      const pics = useMapImages.getState().images
      const topLeft = toScreen(bounds.minX, bounds.minZ)
      const across = (bounds.maxX - bounds.minX) * v.scale
      const down = (bounds.maxZ - bounds.minZ) * v.scale
      if (pics) {
        if (!cache || cache.mask !== live.explored || cache.images !== pics) {
          cache = { mask: live.explored, images: pics, canvas: maskedSharp(pics, live.explored) }
        }
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(pics.low, topLeft.x, topLeft.y, across, down)
        ctx.drawImage(cache.canvas, topLeft.x, topLeft.y, across, down)
      } else {
        ctx.fillStyle = colors.label
        ctx.font = '13px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('Building the map…', width / 2, height / 2)
      }

      // Place names, once the ground under them is explored.
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      for (const label of mapLabels) {
        const at = plan(label.at)
        if (!isExplored(live.explored, at.x, at.z)) continue
        const p = toScreen(at.x, at.z)
        ctx.font = label.minor ? '500 11px ui-sans-serif, system-ui, sans-serif' : '600 13px ui-sans-serif, system-ui, sans-serif'
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
        ctx.lineWidth = 3
        ctx.strokeText(label.name, p.x, p.y)
        ctx.fillStyle = colors.label
        ctx.fillText(label.name, p.x, p.y)
      }

      // The stops Percy has reached: 0 is the pad.
      const stops: [number, PlanPoint][] = [[0, [0, 0]], ...routeStops.map((stop, index): [number, PlanPoint] => [index + 1, stop.at])]
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif'
      for (const [number, at] of stops) {
        if (number > live.rover.stop) continue
        const point = plan(at)
        const p = toScreen(point.x, point.z)
        ctx.beginPath()
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2)
        ctx.fillStyle = colors.stop
        ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
        ctx.fillText(String(number), p.x, p.y + 0.5)
      }

      // Three microphones hear the tone: a line from each toward where it comes from.
      const bearings = toneBearings(live.placed)
      if (bearings) {
        ctx.save()
        ctx.setLineDash([6, 5])
        ctx.lineWidth = 1.5
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
        ctx.beginPath()
        for (const { from, to } of bearings) {
          const a = toScreen(from.x, from.z)
          const b = toScreen(to.x, to.z)
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
        }
        ctx.stroke()
        ctx.restore()
      }

      // The board's mission: a shaded search area, larger than the true target.
      // No circle and no centre pip: the player still has to look.
      const open = focusedMission(live.missions, missions, live.focus)
      const percy = roverPose(live.rover)
      const area = open ? focusedSearchArea(open.def, open.state) : null
      if (area) {
        const p = toScreen(area.x, area.z)
        const size = Math.max(12, area.radius * v.scale)
        // Over a soft dark patch, or the orange is lost on the orange ground.
        for (const [radius, core, color] of [[size * 1.35, 0.5, '30, 14, 6'], [size, 0.76, '255, 160, 84']] as const) {
          const shade = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius)
          shade.addColorStop(core, `rgba(${color}, 0.6)`)
          shade.addColorStop(1, `rgba(${color}, 0)`)
          ctx.fillStyle = shade
          ctx.fillRect(p.x - radius, p.y - radius, 2 * radius, 2 * radius)
        }
      }

      // What the ground radar has drawn, and Percy's track past the hollows while she looks for them.
      drawSurveys(ctx, toScreen, live, openTrace(live)?.survey ?? null)

      // Waypoints: diamonds in their colours.
      for (const item of liveWaypoints(live)) {
        const at = waypointPoint(item)
        if (!at) continue
        const p = toScreen(at.x, at.z)
        ctx.beginPath()
        ctx.moveTo(p.x, p.y - 8)
        ctx.lineTo(p.x + 7, p.y)
        ctx.lineTo(p.x, p.y + 8)
        ctx.lineTo(p.x - 7, p.y)
        ctx.closePath()
        ctx.fillStyle = waypointColor(item.color)
        ctx.fill()
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'
        ctx.lineWidth = 1.5
        ctx.stroke()
      }

      // The nearest patch the next upgrade needs, in its material's colour.
      const wanted = goalPatch(live, liveGoal(live, workshopUpgrades()), useFlightHud.getState().craftX, useFlightHud.getState().craftZ)
      if (wanted) {
        const p = toScreen(wanted.deposit.x, wanted.deposit.z)
        ctx.beginPath()
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2)
        ctx.fillStyle = materialScanColour(wanted.deposit.material)
        ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'
        ctx.strokeText(materialName(wanted.deposit.material), p.x, p.y - 14)
        ctx.fillStyle = '#ffffff'
        ctx.fillText(materialName(wanted.deposit.material), p.x, p.y - 14)
      }

      // The last Resource scanner pulse: a ring round the deposit it marked, in the material's colour.
      const hit = markedScanHit(useScanner.getState(), live)
      if (hit) {
        const p = toScreen(hit.deposit.x, hit.deposit.z)
        ctx.beginPath()
        ctx.arc(p.x, p.y, 7, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'
        ctx.lineWidth = 4
        ctx.stroke()
        ctx.strokeStyle = scanColor(hit)
        ctx.lineWidth = 2
        ctx.stroke()
      }

      // Percy, then Ginny on top with her heading.
      const rover = toScreen(percy.x, percy.z)
      ctx.beginPath()
      ctx.arc(rover.x, rover.y, 6, 0, Math.PI * 2)
      ctx.fillStyle = colors.percy
      ctx.fill()
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      const hud = useFlightHud.getState()
      const ginny = toScreen(hud.craftX, hud.craftZ)
      ctx.save()
      ctx.translate(ginny.x, ginny.y)
      ctx.rotate((hud.headingDeg * Math.PI) / 180)
      ctx.beginPath()
      ctx.moveTo(0, -10)
      ctx.lineTo(7, 7)
      ctx.lineTo(0, 3)
      ctx.lineTo(-7, 7)
      ctx.closePath()
      ctx.fillStyle = colors.ginny
      ctx.fill()
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.restore()
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])

  // Drag to pan, wheel to zoom about the cursor, click a waypoint to remove it.
  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, moved: 0 }
  }
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    const v = view.current
    if (!d || !v) return
    const dx = event.clientX - d.x
    const dy = event.clientY - d.y
    d.moved += Math.hypot(dx, dy)
    d.x = event.clientX
    d.y = event.clientY
    v.cx -= dx / v.scale
    v.cz -= dy / v.scale
  }
  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    drag.current = null
    const v = view.current
    if (!d || !v || d.moved > 4) return
    const rect = event.currentTarget.getBoundingClientRect()
    const sx = event.clientX - rect.left
    const sy = event.clientY - rect.top
    const live = useCampaign.getState().live
    for (const item of liveWaypoints(live)) {
      const at = waypointPoint(item)
      if (!at) continue
      const px = rect.width / 2 + (at.x - v.cx) * v.scale
      const py = rect.height / 2 + (at.z - v.cz) * v.scale
      if (Math.hypot(px - sx, py - sy) <= hitPixels) {
        removeWaypoint(waypointKey(item))
        play('waypointOff')
        return
      }
    }
  }
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const v = view.current
      if (!v) return
      const rect = element.getBoundingClientRect()
      const sx = event.clientX - rect.left - rect.width / 2
      const sy = event.clientY - rect.top - rect.height / 2
      const worldX = v.cx + sx / v.scale
      const worldZ = v.cz + sy / v.scale
      const lines = event.deltaMode === 1 ? event.deltaY / 3 : event.deltaY / 100
      const scale = Math.min(mapImageTuning.maxScale, Math.max(mapImageTuning.minScale, v.scale * 1.2 ** -lines))
      v.scale = scale
      v.cx = worldX - sx / scale
      v.cz = worldZ - sy / scale
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div className="map-frame">
      <canvas
        ref={canvas}
        className="map-canvas"
        aria-label={images ? 'Map of the area' : 'Building the map'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />
    </div>
  )
}
