import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { songs } from '../config/songs.ts'
import { createPlaylist } from './playlist.ts'

describe('playlist', () => {
  it('has a file for every song', () => {
    for (const { file } of Object.values(songs)) expect(existsSync(new URL(`../../public/music/${file}`, import.meta.url)), file).toBe(true)
  })

  it('plays every song each time round, never one twice running', () => {
    const playlist = createPlaylist()
    const count = Object.keys(songs).length
    const played = Array.from({ length: count * 40 }, () => playlist.next())
    for (let i = 0; i < played.length; i += count) expect(new Set(played.slice(i, i + count)).size).toBe(count)
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1])
  })

  it('is silent two thirds of the time', () => {
    // Evenly spread, so the average is exact.
    let i = 0
    const playlist = createPlaylist(() => (i++ % 100) / 99)
    let silent = 0
    for (let n = 0; n < 100; n++) silent += playlist.silenceAfter(300)
    expect((100 * 300) / (100 * 300 + silent)).toBeCloseTo(1 / 3, 5)
  })
})
