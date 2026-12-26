import { CanvasTexture, SRGBColorSpace } from 'three'

/** A resource's name for the scanner's marks: white on a dark plate, with a dot in its scan colour. */
export type ScanLabel = { texture: CanvasTexture; aspect: number }

const font = '600 44px ui-sans-serif, system-ui, sans-serif'
const height = 72
const pad = 24
const dot = 14

const made = new Map<string, ScanLabel>()

/** Drawn once for each name and kept: there are only as many as there are materials. */
export function scanLabel(name: string, colour: string): ScanLabel {
  const key = `${name} ${colour}`
  const kept = made.get(key)
  if (kept) return kept
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(name).width) + pad * 2 + dot * 2 + 14
  canvas.height = height
  // Sizing the canvas resets its context.
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(18, 12, 9, 0.78)'
  ctx.beginPath()
  ctx.roundRect(0, 0, canvas.width, height, height / 2)
  ctx.fill()
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.arc(pad + dot, height / 2, dot, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(name, pad + dot * 2 + 14, height / 2 + 2)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  const label = { texture, aspect: canvas.width / height }
  made.set(key, label)
  return label
}
