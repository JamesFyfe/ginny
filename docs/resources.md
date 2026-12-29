# Resources

Updated Dec 28, 2026. Materials Ginny and Percy collect for the workshop. Built data is in `src/content/materials.json`, deposits in `src/config/deposits.ts`, rules in `src/game/materials.ts`, `src/game/deposits.ts` and `src/game/lab.ts`. Upgrade costs: [upgrades.md](upgrades.md). Places: [map.md](map.md). Percy's finds and the lab: [percy.md](percy.md).

Collecting builds Ginny: an upgrade costs Insight and usually a few units from Percy's store, and every sample pays both. The game says so in the workshop, on the next-upgrade card, and whenever Percy is driving and there is nothing else to fly ([upgrades.md](upgrades.md#the-next-upgrade)). Missions teach each material; deposits restock it.

## Materials

Twelve materials. Each sits where the geology fits. Names, look, formation and hints live in `materials.json`. Resource pictures and ground deposits share each material’s colour and shape. Briefings follow the `look` description.

| Material | id | Tool | Where it is | Used for |
| --- | --- | --- | --- | --- |
| Basalt sand | `basalt-sand` | Scoop | Dark drifts almost everywhere, from the landing area to the foothills | Extra battery pack, Gust damper, Thicker legs, Sample rack |
| Spherule glass | `spherule-glass` | Scoop | Beds of black beads across the flats and round the hills; impact glass round the crater, on the canyon rim and in the foothills | Long-range scanner, Telephoto lens, Long lens, Wider cells, Smooth fairing, Bigger mast |
| River pebbles | `river-pebbles` | Scoop | On and round the hills; old channels in the flats, by the dunes and the Delta hill; the canyon floor | Double sample box, Gust damper, Sturdy legs |
| Hematite nodules | `hematite` | Scoop | Old lake floor: the crater floor and rim, the lake shore, round the Delta hill | Drill sampler, Dense cells, Layered cells, Stronger motors |
| Magnetite sand | `magnetite` | Scoop | Dune crests; dark ripples by the Delta hill and in the canyon; dark sand on the plateau and in the foothills | Long-range scanner, Winch, Charge lead, Charge converter, Stronger motors |
| Clay | `clay` | Scoop | The crater floor, the lake shore, the foot of the Delta hill, the canyon floor | Spectrometer, Charge converter, Dust-shedding coat |
| Carbonate | `carbonate` | Drill | The cap of the Shore hill and blocks round it; one below the Delta hill | Long lens, Carbon blades |
| Olivine sand | `olivine-sand` | Scoop | A little below the hills, on the crater rim and the lake shore; much more on the plateau and in the foothills | Solid-state pack, Efficient blades, Carbon blades |
| Gypsum | `gypsum` | Drill | White veins along the canyon floor, and on the rim near its head | Stronger transmitter |
| Opal | `opal` | Drill | Canyon floor and rim, the hot springs, near the lava tube | Landing light, Ground radar, Layered cells |
| Water ice | `ice` | Drill | Inside the lava tube, in the shade | Solid-state pack |
| Pallasite | `pallasite` | Scoop | One piece of a meteorite, near the volcano | Boost motors |

**Only one.** Pallasite is marked `only`: there is one piece, from the mission A new crater, and no deposit. Resources leaves it out until it is found, and it cannot be discarded.

Mission samples also add a unit of a named material (`sample.material` in `missions.json`). Percy's three material finds (olivine sand, hematite, opal) go straight into the store if there is room ([percy.md](percy.md#science-stops)).

## Store

Percy's store counts units: **8 slots**, 16 with the Sample rack (`storeTuning` in `src/config/deposits.ts`). Every sample adds 1 unit: a deposit's at the hand-over, a mission's when its analysis is back. Room is kept for samples still in the lab. A hand-over that would not fit is refused; the Resources window discards units. Buying an upgrade uses the listed units up.

## Deposits

157 sampleable spots, spread along and off the route as well as at the stops, thickest in the early areas and near Percy's track. Ginny samples one with F, scoop for loose material and drill for rock and ice. Each gives one sample, then its stones lie there for 30 s and slowly fade away (`storeTuning.fadeDelaySeconds`, `fadeSeconds`). The sample is carried, handed over like a mission's, then goes straight into the store with no analysis, and pays Insight ([Analysis](#analysis)). After the teaching mission, these free deposits still restock the store. Wind ripples, drifts, veins, beads and chunks mark the deposits. Bright ones (pebbles, olivine, gypsum, carbonate, opal) are drawn part of the way to the colour of the ground they lie on (`storeTuning.groundBlends`), so they can be found without standing out; the dark ones keep their own colour.

**Mission patches.** Ten of them are laid out for sample missions, within reach of where Percy waits (`site` in `src/config/deposits.ts`). They are ordinary deposits, drawn like any other of their material, and the mission takes its sample from **any** patch of the material and names none (`anyPatch` in `missions.json`; [missions.md](missions.md)). A mission's sample uses the deposit up like any other (`missionDeposits` in the save). A mission's own patch is there while the mission wants its material, even if it was sampled before the mission came up, so there is always one to find; that is the one spot that can give a second sample.

Each deposit is placed where the geology fits and is level enough to land on (`deposits.test.ts`). A deposit stays clear of the sample circles of the missions tied to one place, so F means one thing. Every material but pallasite has at least two deposits, so a miss or a later return is a short hop.

Without the ten mission patches:

| Area | Deposits |
| --- | --- |
| The flats | 14: spherule glass 7, basalt sand 5, river pebbles 2 |
| The hills | 15: river pebbles 5, basalt sand 4, spherule glass 4, olivine sand 2 |
| The crater | 21: hematite nodules 6, clay 4, basalt sand 4, spherule glass 4, river pebbles 2, olivine sand 1 |
| The lake shore and dunes | 24: clay 6, carbonate 6, hematite nodules 5, magnetite sand 4, basalt sand 1, river pebbles 1, olivine sand 1 |
| The delta | 13: magnetite sand 3, hematite nodules 3, clay 2, river pebbles 2, basalt sand 2, carbonate 1 |
| The canyon floor | 16: gypsum 4, river pebbles 4, opal 2, basalt sand 2, clay 2, magnetite sand 2 |
| The canyon head, its rim and the ramp | 12: basalt sand 4, opal 3, gypsum 2, river pebbles 1, spherule glass 1, olivine sand 1 |
| The hot springs and west plateau | 12: opal 3, olivine sand 3, basalt sand 2, river pebbles 2, magnetite sand 2 |
| The lava tube and the plateau above it | 11: water ice 4, olivine sand 4, opal 2, magnetite sand 1 |
| The foothills | 9: olivine sand 3, basalt sand 3, magnetite sand 2, spherule glass 1 |

Exact positions, radius, tool, uses and area are in `src/config/deposits.ts`. Lookups: `depositById`, `depositsOf`, `depositsAtStop`, `depositsNear`, `depositAt`, `depositSize`; `depositSubject` in `src/game/deposits.ts`.

## Sampling and hand-over

F on a deposit or a mission sample, within reach of the material. The scoop works only **landed**; the drill also from a low hover, under 0.6 m. The scoop takes loose grains, pebbles and soft sediment; rock and ice need the Drill sampler. Ginny carries one sample, two with the drill, and one or two more with a sample box. A full box or a missing tool is refused with a plain line.

**Hand-over:** once Ginny is on the pad with the rotors stopped and a sample aboard, Percy reaches out and takes every carried sample the store has room for. No key press. F stays for sampling on the ground. A full store still refuses, with a hint to discard in Resources (R).

The pickup card shows a picture and the material name if known. Otherwise it gives the mission’s field description or says **Unknown sample**.

## Analysis

Only a mission's sample is analysed after the hand-over (`missionTuning.analysisRealSeconds`): its result is the science, shown in the debrief. A deposit's sample skips this and goes straight into the store. Every sample, a mission's too, pays Insight by how many of its material came before: **10** for the first, **5** for each one after (`storeTuning.sampleInsight`). The first also names the material. A mission's own reward comes on top. Sleep "until the result" wakes when it comes back ([percy.md](percy.md#lab)).

## Resources window and tagging

**R** anywhere, and a tab in the workshop; the clock keeps running. A list of every material, with the picked one's details beside it ([controls](upgrades.md#installing)): a resource picture, what it is, how it forms, where it is found, which upgrades use it, the count in the store, and a discard button. A material not found yet is a silhouette with a hint. Older saves keep any names previously revealed by camera tags in this window.

In the drone camera, **T** sets a waypoint where the camera points (up to 2 km, at most 3 at once). Coloured diamonds mark waypoints in both chase and drone views. Aim at a patch or up to 3 m past its edge to tag the deposit. It must be in sight and close enough to tag, or have a live scan label. Zoom extends the camera's tagging range. A tag on an unfamiliar patch reads **Unknown deposit** until Percy identifies the material. The tag itself gives the scanner no new information. T on a waypoint, or a click on it on the map, removes it. Taking the last sample removes the tag too.

**G** scans in line of sight. Unfamiliar materials stay hidden until Percy notices them. A clue from Percy gives matching patches a faint neutral dotted outline, a tick and **Unknown deposit**. Each has a grey compass ring while highlighted, and no map marker. See [Discovering a material](missions.md#discovering-a-material).

Once Percy identifies a sample, the outlines and ticks use the material’s scan colour. Each named patch has a matching compass ring while highlighted. The priority patch appears on the map if known. A tag replaces the ring with a waypoint, and the patch stays highlighted after the scan fades. The [Long-range scanner](upgrades.md#resource-scanner) also outlines known deposits in camera range.

On a deposit or mission sample, the HUD shows the F tip, or what is missing.

The workshop card lists each material an upgrade uses with what the store holds, and refuses a buy without them.

## Teaching the player

Each teaching mission brings back one unit. Ginny can also collect a patch by sight before the mission opens.

| Material | Teaching mission | Notes |
| --- | --- | --- |
| Basalt sand | Black sand on the flats | The Extra battery pack uses it |
| Spherule glass | Black beads | The analysis explains how the workshop makes lenses |
| River pebbles | Rounded pebbles | Already a mission sample |
| Hematite | Grey nodules on the crater floor | Drill sampler needs it |
| Clay | The oldest mud | Drill at the foot of the crater wall |
| Magnetite | Dark dunes | Already scoops it for the workshop |
| Carbonate | The lake's edge | Drill; the Long lens uses it |
| Olivine sand | Green sand on the plateau | Percy's find stays a bonus |
| Gypsum | White veins in the canyon | Drill |
| Opal | The hot springs | Drill the wrinkled crust |
| Water ice | Under the skylights | Follow the radar band to a pale patch |

A science sample can be the teaching mission when it already brings that material home. A material with no science sample needs its own collection mission. Mission list: [missions.md](missions.md).

## Collection rules for agents

- Put a deposit where the geology fits, on ground level enough to land on, clear of mission sample circles and other deposits.
- Scoop for loose material, drill for rock and ice.
- A new material needs a `materials.json` entry, at least one deposit, a workshop use or a stated reason it has none, and a teaching mission once the player can reach it.
- Do not copy deposit coordinates into this doc. Change `deposits.ts`, then the area table here if the spread of an area changes.
- Briefings describe the look that is actually drawn. See `depositForm` and `depositScatter` in `src/config/deposits.ts`.
