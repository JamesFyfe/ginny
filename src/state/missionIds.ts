import type { SaveState } from './save.ts'

/** Mission ids as saves up to schema version 4 have them, and what they are now. `first-hop` is in both: each id is looked up once. */
export const renamedMissions: Readonly<Record<string, string>> = {
  'test-flight': 'check-on-percy',
  'five-metre-hop': 'first-hop',
  'first-hop': 'land-on-the-hill',
  'land-on-pad': 'percys-pad',
  ventifacts: 'lines-in-the-sand',
  'fit-scanner': 'resource-scanner',
  'basalt-sand': 'black-sand',
  'route-bend': 'scout-percys-path',
  'spherule-patch': 'black-beads',
  'float-rock': 'the-black-boulder',
  'butte-lookout': 'the-view-from-the-butte',
  'earth-photo': 'a-picture-of-home',
  'wall-strata': 'the-crater-wall',
  'hematite-nodules': 'martian-blueberries',
  'quarry-floor': 'the-oldest-mud',
  'shore-hill': 'the-lakes-edge',
  ripples: 'dark-dunes',
  'delta-front': 'the-old-delta',
  'the-gate': 'the-canyon-mouth',
  'stair-scout': 'a-way-up',
  'canyon-section': 'the-river-layer-by-layer',
  'gypsum-veins': 'white-veins',
  'the-temple': 'the-rock-tower',
  'percy-stair': 'percy-on-the-ramp',
  'stuck-stair': 'stuck-on-the-ramp',
  'alcove-organics': 'out-of-the-sun',
  'night-frost': 'a-night-in-the-canyon',
  narrows: 'the-dry-waterfall',
  'sinter-texture': 'the-hot-springs',
  'olivine-sand': 'green-sand',
  polygons: 'cracked-ground',
  'phobos-sun': 'phobos-crosses-the-sun',
  'dim-eye': 'under-the-skylights',
  'the-choke': 'the-cave-in',
  'foothills-scout': 'through-the-lava',
  'side-cone': 'practice-slope',
  meteorite: 'a-new-crater',
  'summit-panorama': 'the-way-we-came',
}

const renamed = (id: string) => (Object.hasOwn(renamedMissions, id) ? renamedMissions[id] : id)

/** Renames the mission in a key made of one and a step: "mission/step", "mission/step/slip". */
function renamedKey(key: string): string {
  const [mission, ...rest] = key.split('/')
  return [renamed(mission), ...rest].join('/')
}

const renamedKeys = <T>(record: Record<string, T>, rename: (key: string) => string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [rename(key), value]))

const withMission = <T extends { missionId: string }>(item: T): T => ({ ...item, missionId: renamed(item.missionId) })

/** A stored file's id: what it is, its mission and the step, as "photo-first-hop-0". */
const renamedFile = (id: string) => id.replace(/^([a-z]+)-(.+)-(\d+)$/, (_, kind: string, mission: string, step: string) => `${kind}-${renamed(mission)}-${step}`)

/** A save from before mission ids followed the titles, with today's ids. Run it once: some old ids are now other missions'. */
export function withCurrentMissionIds(state: SaveState): SaveState {
  return {
    ...state,
    missions: state.missions.map((item) => {
      const next = { ...item, id: renamed(item.id) }
      // The boulder has asked for a sample too since then. With its picture still on the way, that is left to do.
      return next.id === 'the-black-boulder' && next.status === 'captured' ? { ...next, status: 'active' as const, taken: [0, 1] } : next
    }),
    files: state.files.map((item) => ({ ...withMission(item), id: renamedFile(item.id) })),
    outbound: state.outbound.map((item) => ({ ...withMission(item), fileId: renamedFile(item.fileId) })),
    carried: state.carried.map(withMission),
    analyses: state.analyses.map(withMission),
    ...(state.seen && { seen: state.seen.map(renamed) }),
    ...(state.missionSpend && { missionSpend: renamedKeys(state.missionSpend, renamed) }),
    ...(state.debriefs && { debriefs: state.debriefs.map(withMission) }),
    ...(state.work && { work: renamedKeys(state.work, renamedKey) }),
    ...(state.cargo && { cargo: withMission(state.cargo) }),
    ...(state.placed && { placed: state.placed.map(withMission) }),
    ...(state.photos && {
      photos: state.photos.map((photo) => ({
        ...photo,
        ...(photo.used && { used: photo.used.map(renamed) }),
        ...(photo.credited && { credited: photo.credited.map(renamedKey) }),
      })),
    }),
  }
}
