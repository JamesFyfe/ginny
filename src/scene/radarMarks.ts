/** What the surveys leave behind, for the ground and the map: the stretches read, and Percy's track past the hollows. */
import type { Campaign } from '../game/campaign.ts'
import { foundParts, readStations } from '../game/radar.ts'
import { surveys, type P, type Survey } from '../game/survey.ts'

export const markColors = { ice: '#a5ddfb', hollow: '#ffb45e', track: '#f0a46a' } as const

export function surveyColor(survey: Survey): string {
  return survey.def.kind === 'hollows' ? markColors.hollow : markColors.ice
}

/** A short piece of the line round each station read, so the parts covered show as a dashed line. */
export function readDashes(survey: Survey, read: ReadonlySet<number>): [P, P][] {
  const { stations } = survey
  const ring = survey.def.kind === 'edge'
  return [...read].map((index) => {
    const here = stations[index]
    const neighbour = (step: number): P => {
      const other = stations[ring ? (index + step + stations.length) % stations.length : index + step]
      return other && other.part === here.part ? other : here
    }
    const a = neighbour(-1)
    const b = neighbour(1)
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const half = survey.def.spacing * 0.33
    const ux = ((b.x - a.x) / length) * half
    const uz = ((b.z - a.z) / length) * half
    return [
      { x: here.x - ux, z: here.z - uz },
      { x: here.x + ux, z: here.z + uz },
    ]
  })
}

/** Percy's planned track as dashes, `dash` metres long with the same gap. */
export function trackDashes(survey: Survey, dash = 4): [P, P][] {
  const out: [P, P][] = []
  let travelled = 0
  for (let i = 1; i < survey.track.length; i += 1) {
    const a = survey.track[i - 1]
    const b = survey.track[i]
    if (travelled % (dash * 2) < dash) out.push([a, b])
    travelled += Math.hypot(b.x - a.x, b.z - a.z)
  }
  return out
}

/** Draws every survey on the pop-up map: what is read, the hollows found, and the track while `open` is being flown. */
export function drawSurveys(ctx: CanvasRenderingContext2D, toScreen: (x: number, z: number) => { x: number; y: number }, live: Campaign, open: Survey | null): void {
  const line = (points: readonly P[], color: string, width: number) => {
    ctx.beginPath()
    points.forEach((point, i) => {
      const p = toScreen(point.x, point.z)
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    })
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  ctx.lineCap = 'round'
  if (open && open.track.length > 1) {
    ctx.setLineDash([4, 4])
    line(open.track, markColors.track, 1.5)
    ctx.setLineDash([])
  }
  for (const survey of surveys) {
    const read = readStations(survey, live.surveys?.[survey.def.id])
    if (read.size === 0) continue
    const color = surveyColor(survey)
    for (const dash of readDashes(survey, read)) line(dash, color, 2)
    if (survey.def.kind !== 'hollows') continue
    for (const part of foundParts(survey, read)) line(survey.parts[part], color, 4)
  }
  ctx.lineCap = 'butt'
}
