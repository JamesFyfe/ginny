import { CanvasTexture, SRGBColorSpace } from 'three'
import { scannerTuning } from '../config/exploration.ts'

/** A small material-coloured pointer, with the name above it for a scan. */
export type ScanLabel = { texture: CanvasTexture; aspect: number }

const font = '500 42px ui-sans-serif, system-ui, sans-serif'
// Draw at 4× so raising the name lengthens the arrow without scaling the text.
const height = 68
const pad = 20
const pointer = 28
const made = new Map<string, ScanLabel>()

/** Drawn once for each name and kept: there are only as many as there are materials. */
export function scanLabel(name: string, colour: string): ScanLabel {
  const key = `${name} ${colour}`
  const kept = made.get(key)
  if (kept) return kept
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  ctx.font = font
  canvas.width = name ? Math.ceil(ctx.measureText(name).width) + pad * 2 : pointer * 2
  canvas.height = name ? scannerTuning.labelPixels * 4 : pointer
  if (name) {
    // Sizing the canvas resets its context.
    ctx.font = font
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(18, 12, 9, 0.64)'
    ctx.beginPath()
    ctx.roundRect(0, 0, canvas.width, height, 14)
    ctx.fill()
    ctx.fillStyle = '#fffaf4'
    ctx.fillText(name, pad, height / 2 + 2)
  }
  const x = canvas.width / 2
  const y = canvas.height - (name ? 36 : pointer)
  const half = name ? 24 : 18
  ctx.beginPath()
  ctx.moveTo(x - half, y + 3)
  if (name) {
    ctx.lineTo(x - 4, y + 3)
    ctx.lineTo(x - 4, height + 3)
    ctx.lineTo(x + 4, height + 3)
    ctx.lineTo(x + 4, y + 3)
  }
  ctx.lineTo(x + half, y + 3)
  ctx.lineTo(x, canvas.height - 3)
  ctx.closePath()
  ctx.lineJoin = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(18, 12, 9, 0.65)'
  ctx.stroke()
  ctx.fillStyle = colour
  ctx.fill()
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  const label = { texture, aspect: canvas.width / canvas.height }
  made.set(key, label)
  return label
}
