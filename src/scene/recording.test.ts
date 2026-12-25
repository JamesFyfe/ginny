import { afterEach, describe, expect, it } from 'vitest'
import { videoTuning } from '../config/video.ts'
import { useGallery, type PhotoMeta } from '../state/gallery.ts'
import { clipSize, clipType } from './recording.ts'

describe('what a clip is recorded as', () => {
  it('takes the first type the browser can make, or none', () => {
    expect(clipType((type) => type.startsWith('video/webm'))).toMatch(/^video\/webm/)
    expect(clipType((type) => type === 'video/mp4')).toBe('video/mp4')
    expect(clipType(() => false)).toBeNull()
    // Here there is no recorder at all.
    expect(clipType()).toBeNull()
  })

  it('keeps the shape of the view, small and with even sides', () => {
    expect(clipSize(2560, 1440)).toEqual({ width: 640, height: 360 })
    for (const [width, height] of [[1511, 853], [900, 1600], [300, 201]]) {
      const size = clipSize(width, height)
      expect(size.width % 2 + (size.height % 2)).toBe(0)
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(videoTuning.width)
      expect(size.width / size.height).toBeCloseTo(width / height, 1)
    }
  })
})

describe('a clip the browser has no room for', () => {
  afterEach(() => useGallery.setState({ photos: null }))

  it('stays in the gallery as its still', async () => {
    useGallery.setState({ photos: [] })
    const meta: PhotoMeta = { id: 'a', takenAt: 1, sol: 1, localTime: '12:00', agl: null, headingDeg: 0, clip: { type: 'video/webm', seconds: 7 } }
    const blob = new Blob(['x'], { type: 'image/jpeg' })
    // No IndexedDB here: nothing can be stored.
    expect(await useGallery.getState().add(meta, blob, blob, blob)).toBe(false)
    const [photo] = useGallery.getState().photos!
    expect(photo.id).toBe('a')
    expect(photo.clip).toBeUndefined()
  })
})
