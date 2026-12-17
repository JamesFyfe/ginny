/**
 * Which missions hold Percy at each stop (docs/missions.md, "Departs when").
 * Index is the stop: 0 is the pad. When the last listed mission completes inside
 * the drive window, Percy sets off at once. Null holds Percy there for good
 * (the last stop). A list may name missions from an earlier stop: the canyon
 * head waits on Canyon section and Alcove organics, which open at the mouth. Owned by mission content; src/config/rover.ts reads it.
 */
export const departures: readonly (readonly string[] | null)[] = [
  ['test-flight', 'five-metre-hop', 'first-hop', 'ventifacts'],
  ['spherule-patch', 'float-rock'],
  ['rounded-pebbles', 'route-bend'],
  ['wall-strata', 'quarry-floor'],
  ['two-benches'],
  ['foresets', 'butte-mudstone'],
  ['the-gate', 'stair-scout'],
  ['canyon-section', 'alcove-organics', 'narrows'],
  ['sinter-texture', 'the-tone'],
  ['dim-eye', 'the-choke', 'foothills-scout'],
  null,
]
