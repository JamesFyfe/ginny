/**
 * Which missions hold Percy at each stop (docs/missions.md, "Departs when").
 * Index is the stop: 0 is the pad. When the last listed mission completes inside
 * the drive window, Percy sets off at once. Null holds Percy there for good
 * (the last stop). Owned by mission content; src/config/rover.ts reads it.
 */
export const departures: readonly (readonly string[] | null)[] = [
  ['test-flight', 'first-hop', 'ventifacts'],
  ['spherule-patch', 'float-rock'],
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
]
