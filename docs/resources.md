# Resources

Updated Dec 21, 2026. Materials Ginny and Percy collect for the workshop. Built data is in `src/content/materials.json`, deposits in `src/config/deposits.ts`, rules in `src/game/materials.ts`, `src/game/deposits.ts` and `src/game/lab.ts`. Upgrade costs: [upgrades.md](upgrades.md). Places: [map.md](map.md). Percy's finds and the lab: [percy.md](percy.md).

Collecting builds Ginny. An upgrade costs Insight and, from the Quarry on, one or two units from Percy's store; some early parts cost Insight only. The player has to be able to see that, find the material, and bring it back. Missions teach each material; deposits restock it.

## Materials

Eleven materials. Each sits where the geology fits. Names, look, formation and hints live in `materials.json`. Resource pictures and ground deposits share each material’s colour and shape. Briefings follow the `look` description.

| Material | id | Tool | Where it is | Used for |
| --- | --- | --- | --- | --- |
| Basalt sand | `basalt-sand` | Scoop | Dark drifts almost everywhere, pad to foothills | Thicker legs, Extra battery pack, Sample rack |
| Spherule glass | `spherule-glass` | Scoop | Dark stains on the Silt Flats; impact glass on Quarry's rim and ejecta, one plateau crater | Bigger mast, Telephoto element, Wider cells, Camera II |
| River pebbles | `river-pebbles` | Scoop | Knoll tops; inverted channel, outlet fan, canyon floor, plunge pool, Inlet Wash | Sturdy legs |
| Hematite nodules | `hematite` | Scoop | Old lake floor: Quarry floor, plain below Stillwater, east of Kite Butte | Dense cells, Drill sampler, Gust damper |
| Magnetite sand | `magnetite` | Scoop | Ripple crests in Slipface Hollow and the Amphitheater; dark sand on Ember Table and in the foothills | Charge lead, Charge converter, Stronger motors, Resource scanner II |
| Clay | `clay` | Scoop | Lower Stillwater bench, Quarry floor, Kite Butte foot, Fin Yard silt | Dust-shedding coat, Spectrometer |
| Carbonate | `carbonate` | Drill | Upper Stillwater bench | Camera II |
| Olivine sand | `olivine-sand` | Scoop | Between lava flows on Ember Table and in the foothills | Efficient blades, Long blades, Deep-cycle pack |
| Gypsum | `gypsum` | Drill | White veins in Inlet Vallis walls | Multispectral filter, Stronger transmitter, Resource scanner III |
| Opal | `opal` | Drill | Canyon floor and South Rim, Sinter Terrace, First Light | Landing light, Better cells, Deep-cycle pack, Ground radar |
| Water ice | `ice` | Drill | Inside Umbra Tube, in the shade | Battery heater |


Mission samples also add a unit of a named material (`sample.material` in `missions.json`). Percy's three material finds (olivine sand, hematite, opal) go straight into the store if there is room ([percy.md](percy.md#science-stops)).

## Store

Percy's store counts units: **8 slots**, 10 with the Sample rack (`storeTuning` in `src/config/deposits.ts`). Every analysed sample adds 1 unit. Room is kept for samples still in the lab. A hand-over that would not fit is refused; the Resources window discards units. Buying an upgrade uses the listed units up. Eight holds a few materials at once while gathering is in the loop; the rack still adds two.

## Deposits

72 sampleable spots, with no mission attached, spread along and off the route as well as at the stops. Ginny samples one with F, scoop for loose material and drill for rock and ice. Each gives 2 samples (sand drifts 3), then the stones vanish. The sample is carried, handed over and analysed like a mission's. The **first analysis of each deposit pays 10 Insight**; later ones only fill the store. After the teaching mission, these free deposits still restock the store. Wind ripples, drifts, veins, beads and chunks mark the deposits.

Each deposit is placed where the geology fits and is level enough to land on (`deposits.test.ts`). A deposit stays clear of a mission's sample circle, so F means one thing. Every material has at least two deposits, so a miss or a later return is a short hop.

| Area | Deposits now |
| --- | --- |
| Silt Flats | Spherule glass on three dark stains; a basalt sand drift |
| Knolls | River pebbles on the east, north and south-west knoll tops; a sand drift |
| Quarry | Hematite nodules (two), clay (two) and sand on the floor; spherule glass on the rim and ejecta (three); a north rim drift |
| Stillwater, Slipface | Clay on the lower bench and shore (four), carbonate on the upper (three), hematite on the lake floor and bench foot (four), magnetite on Slipface's ripples (two), a drift |
| Kite Butte | Clay at the butte's foot, nodules west and east of it, more Slipface magnetite (two), inverted channel gravel, a drift |
| Inlet Vallis | Opal and gypsum at the Gate, a Fin Yard drift and silt clay, outlet fan gravel, gravel by the Temple, magnetite and gypsum in the Amphitheater, gypsum at the Narrows foot, opal and river pebbles on the head floor, opal and a drift on the South Rim |
| Stair and plateau | Drifts by the Stair and on the plateau, impact glass by a plateau crater, gravel in Inlet Wash |
| Ember Table | Opal on Sinter Terrace, olivine sand between the flows and by Middle Eye (five), magnetite sand, two drifts, silica by First Light |
| Umbra Tube | Water ice under the roof east of Middle Eye, and a second patch east of Dim Eye |
| Foothills | Olivine sand (two), magnetite sand and drifts near the relay ridge and the side cone |

Exact positions, radius, tool, uses and area are in `src/config/deposits.ts`. Lookups: `depositById`, `depositsOf`, `depositsAtStop`, `depositsNear`, `depositAt`, `depositSize`; `depositSubject` in `src/game/deposits.ts`.

## Sampling and hand-over

F on a deposit or a mission sample, within reach of the material, landed or hovering under 0.6 m. The scoop takes loose grains, pebbles and soft sediment; rock and ice need the Drill sampler. Ginny carries one sample, two with the drill. A full box or a missing tool is refused with a plain line.

**Hand-over:** once Ginny is on the pad with the rotors stopped and a sample aboard, Percy reaches out and takes every carried sample the store has room for. No key press. F stays for sampling on the ground. A full store still refuses, with a hint to discard in Resources (R).

Taking a sample plays a short UI card with the resource picture and its name.

## Analysis

A deposit or mission sample is analysed after the hand-over (`missionTuning.analysisRealSeconds`). A mission sample's result is the science. A deposit's first analysis pays 10 Insight and names the material. Sleep "until the result" wakes when it comes back ([percy.md](percy.md#lab)).

## Resources window and tagging

**R** anywhere, and a tab in the workshop; the clock keeps running. Every material shows a resource picture, what it is, how it forms, where it is found, which upgrades use it, the count in the store, and a discard button. A material not found yet is a silhouette with a hint. A tagged one shows named, "Identified, not sampled yet".

In the drone camera, **T** on a deposit near the middle of the picture, in sight and in identify range, names its material and sets a waypoint. At most 3, on the compass and the map. A click on the map removes one. A deposit sampled out loses its own. The Multispectral filter outlines deposits in identify range, coloured by material. The Resource scanner (G) circles every deposit of a found or tagged material within its range, in the world, on the compass and on the map, for a while ([upgrades.md](upgrades.md)).

The workshop card lists each material an upgrade uses with what the store holds, and refuses a buy without them.

## Teaching the player

For every material, a mission collects 1 unit: the briefing says what it looks like and roughly where it is, relative to Percy or a nearby feature. After that, free deposits restock the store.

| Material | Teaching mission | Notes |
| --- | --- | --- |
| Basalt sand | `basalt-sand` at Silt Flats | Extra battery pack uses it |
| Spherule glass | Spherule patch | Briefing also says the glass is workshop stock |
| River pebbles | Rounded pebbles | Already a mission sample |
| Hematite | `hematite-nodules` on Quarry floor | Drill sampler needs it |
| Clay | Quarry floor | Science sample; briefing names clay as workshop stock |
| Magnetite | Ripple wavelength | Already scoops it for the workshop |
| Carbonate | `carbonate-sample` on the upper bench | Drill for the Camera II lens |
| Olivine sand | `olivine-sand` on Ember Table | Percy's find stays a bonus |
| Gypsum | `gypsum-veins` at the Gate | Drill |
| Opal | Sinter texture | Science sample; briefing names opal as workshop stock |
| Water ice | Dim Eye | Science sample; briefing locates the ice in the dark |

A science sample can be the teaching mission when it already brings that material home. A material with no science sample needs its own collection mission. Mission list: [missions.md](missions.md).

## Collection rules for agents

- Put a deposit where the geology fits, on ground level enough to land on, clear of mission sample circles and other deposits.
- Scoop for loose material, drill for rock and ice.
- A new material needs a `materials.json` entry, at least one deposit, a workshop use or a stated reason it has none, and a teaching mission once the player can reach it.
- Do not copy deposit coordinates into this doc. Change `deposits.ts`, then the area table here if the spread of an area changes.
- Briefings describe the look that is actually drawn. See `depositForm` and `depositScatter` in `src/config/deposits.ts`.
