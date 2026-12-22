import { create } from 'zustand'
import { defaultGraphicsQuality, graphicsQualities, type GraphicsQuality } from '../config/graphics.ts'

/** The Graphics setting, kept in the browser apart from the game save so a restart keeps it. */
type GraphicsSettings = { quality: GraphicsQuality }

const key = 'ginny-graphics'

function load(): GraphicsSettings {
  const fallback = { quality: defaultGraphicsQuality }
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<GraphicsSettings> | null
    if (raw && graphicsQualities.includes(raw.quality as GraphicsQuality)) return { quality: raw.quality as GraphicsQuality }
    return fallback
  } catch {
    return fallback
  }
}

export const useGraphics = create<GraphicsSettings>(() => load())

useGraphics.subscribe((state) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify({ quality: state.quality }))
  } catch {
    // Private browsing or a full store: the setting just lasts for this visit.
  }
})

export function setGraphicsQuality(quality: GraphicsQuality) {
  useGraphics.setState({ quality })
}
