# Resources

Updated Dec 30, 2026. Materials Ginny and Percy collect for the workshop. Built data is in `src/content/materials.json`, deposits in `src/config/deposits.ts`, rules in `src/game/materials.ts`, `src/game/deposits.ts` and `src/game/lab.ts`. Upgrade costs: [upgrades.md](upgrades.md). Places: [map.md](map.md). Percy's finds and the lab: [percy.md](percy.md).

Every sample earns Insight. Twelve materials also supply the workshop. River pebbles and gypsum record the history of water and occupy no store slots. All samples still need room aboard Ginny until delivery.

## Field notes

`src/content/fieldNotes.json` (rules in `src/game/fieldNotes.ts`) has a labelled drawing, an **On Earth** line and usually a **Mars history** line, what an earlier real mission found, for each of the 14 materials and 12 other observations. A material's note shows in Resources. A mission's note shows in its debrief and in the [mission log](missions.md): its own observation if it has one, else the material it taught. What a mission taught stays in its `learned` line, so nothing is written twice. Mars history must be true and is left out where there is no good match. Never use Perseverance or Ingenuity in one: they are Percy and Ginny.

## Materials

| Material | id | Tool | Where it is | Used for |
| --- | --- | --- | --- | --- |
| Basalt sand | `basalt-sand` | Scoop | Dark drifts across the plains, canyon and foothills. | Double sample box, Extra battery pack, Efficient blades, Composite blades, Smooth fairing |
| Impact glass | `spherule-glass` | Scoop | Beds of dark beads across the flats, round the hills and the crater rim, and on the canyon rim. | Telephoto lens, Wider cells, Composite blades, Bigger mast |
| Meteoric iron | `meteoric-iron` | Scoop | On the flats, in the hills and near impact sites. | Double sample box, Gust damper, Sturdy legs |
| River pebbles | `river-pebbles` | Scoop | The hills, old channels in the flats and by the delta, and the canyon floor. | Science only |
| Hematite spherules | `hematite` | Scoop | The crater floor, the plain below the lake shore, and round the delta. | Drill sampler, Stronger motors |
| Magnetite sand | `magnetite` | Scoop | The dunes, the canyon floor, the plateau and the foothills. | Winch, Charge converter, Stronger motors, Stronger transmitter |
| Clay | `clay` | Scoop | The crater floor, the lake shore, the foot of the delta and the canyon floor. | Charge converter |
| Carbonate | `carbonate` | Drill | The top of the layered hill on the lake shore and the ground round it, and below the delta. | Composite blades |
| Olivine sand | `olivine-sand` | Scoop | A little below the hills and on the crater rim; much more on the plateau and in the foothills. | Efficient blades |
| Gypsum | `gypsum` | Drill | The canyon, from its mouth to its head. | Science only |
| Opal | `opal` | Drill | The canyon floor and rim, the hot springs, and near the lava tube. | Landing light, Layered cells |
| Sulfur | `sulfur` | Drill | Near the old springs and on the volcanic uplands. | Lithium-sulfur pack |
| Water ice | `ice` | Drill | Under the roof of the lava tube. | Lithium-sulfur pack |
| Pallasite | `pallasite` | Scoop | One piece, beside the new crater in the foothills. | Boost motors |

**Only one.** Pallasite is marked `only`: there is one piece, from the mission A new crater, and no deposit. Resources leaves it out until it is found, and it cannot be discarded.

Workshop mission samples also add a unit of a named material (`sample.material` in `missions.json`). Percy's three material finds (olivine sand, hematite, opal) go straight into the store if there is room ([percy.md](percy.md#science-stops)).

## Store

Percy's store counts units: **16 slots** (`storeTuning` in `src/config/deposits.ts`). Every workshop sample adds 1 unit: a deposit's at the hand-over, a mission's when its analysis is back. Room is kept for samples still in the lab. A hand-over that would not fit is refused; the Resources window discards units. Buying an upgrade uses the listed units up.

## Deposits

169 sampleable spots, spread along and off the route as well as at the stops, thickest in the early areas and near Percy's track. Ginny samples one with F, scoop for loose material and drill for rock and ice. Each gives one sample, then it lies there for 30 s and slowly goes: the sand thins out and the stones sink into the ground (`storeTuning.fadeDelaySeconds`, `fadeSeconds`). The sample is carried, handed over like a mission's, then is identified at hand-over with no analysis, and pays Insight ([Analysis](#analysis)). After the teaching mission, these free deposits still restock the store. Each is a thin layer draped over the ground, with stones lying in it (`depositLooks`, drawn by `src/scene/depositBeds.ts`): basalt and olivine are smooth drifts of sand, clay is fine silt, magnetite lies on the crests of ripples, gypsum is two white seams, sulfur and opal are a crust with broken pieces, and glass, hematite, pebbles and iron are scattered over a little of their own dust. The layers are only centimetres deep, since Ginny lands on them. Bright ones (pebbles, olivine, gypsum, carbonate, opal, sulfur) are drawn part of the way to the colour of the ground they lie on (`storeTuning.groundBlends`), so they can be found without standing out; the dark ones keep their own colour.

**Mission patches.** Eleven of them are laid out for sample missions, within reach of where Percy waits (`site` in `src/config/deposits.ts`). They are ordinary deposits, drawn like any other of their material, and the mission takes its sample from **any** patch of the material and names none (`anyPatch` in `missions.json`; [missions.md](missions.md)). A mission's sample uses the deposit up like any other (`missionDeposits` in the save). A mission's own patch is there while the mission wants its material, even if it was sampled before the mission came up, so there is always one to find; that is the one spot that can give a second sample.

Each deposit is placed where the geology fits and is level enough to land on (`deposits.test.ts`). A deposit stays clear of the sample circles of the missions tied to one place, so F means one thing. Every material but pallasite has at least two deposits, so a miss or a later return is a short hop.

Six deposits of meteoric iron span the flats, hills, crater and foothills. Six sulfur deposits lie near the springs, on the plateau and in the foothills.

Exact positions, radius, tool, uses and area are in `src/config/deposits.ts`. Lookups: `depositById`, `depositsOf`, `depositsAtStop`, `depositsNear`, `depositAt`, `depositSize`; `depositSubject` in `src/game/deposits.ts`.

## Sampling and hand-over

F on a deposit or a mission sample, within reach of the material. The scoop works only **landed**; the drill also from a low hover, under 0.6 m. The scoop takes loose grains, pebbles and soft sediment; rock and ice need the Drill sampler. Ginny carries one sample, two or four with a sample box. A full box or a missing tool is refused with a plain line.

**Hand-over:** once Ginny is on the pad with the rotors stopped and a sample aboard, Percy reaches out and takes every carried sample the store has room for. No key press. F stays for sampling on the ground. A full store accepts science samples but refuses further workshop supplies, with a hint to discard in Resources (R).

The pickup card shows a picture and the material name if known. Otherwise it gives the mission’s field description or says **Unknown sample**.

## Analysis

Only a mission's sample is analysed after the hand-over (`missionTuning.analysisRealSeconds`): its result is the science, shown in the debrief. A deposit's sample skips this and is identified at hand-over. Every sample, a mission's too, pays Insight by how many of its material came before: **10** for the first, **5** for each one after (`storeTuning.sampleInsight`). The first also names the material. A mission's own reward comes on top. Sleep "until the result" wakes when it comes back ([percy.md](percy.md#lab)).

## Resources window and tagging

**R** anywhere, and a tab in the workshop; the clock keeps running. It lists only materials found so far: workshop supplies with their count, then science samples. The picked one's details are beside the list ([controls](upgrades.md#installing)): its drawing, what it is, how it forms, where it is found, its field note, which upgrades use it, and a discard button for supplies. What to look for before a material is found is in the workshop, under the upgrade that needs it. Older saves keep any names previously revealed by camera tags in this window.

In the drone camera, **T** sets a waypoint where the camera points (up to 2 km, at most 3 at once). Coloured diamonds mark waypoints in both chase and drone views. Aim at a patch or up to 3 m past its edge to tag the deposit. It must be in sight and close enough to tag, or have a live scan label. Zoom extends the camera's tagging range. A tag on an unfamiliar patch reads **Unknown deposit** until Percy identifies the material. The tag itself gives the scanner no new information. T on a waypoint, or a click on it on the map, removes it. Taking the last sample removes the tag too.

**G** scans in line of sight. After The black boulder, scanning within 25 m of iron or magnetite can reveal a magnetic signal. Height counts. A Long-range scanner paired with a Spectrometer also highlights other unfamiliar deposits. A clue from Percy gives matching patches a faint neutral dotted outline, a tick and **Unknown deposit**. Each has a grey compass ring while highlighted, and no map marker. See [Discovering a material](missions.md#discovering-a-material).

Once Percy identifies a sample, the outlines and ticks use the material’s scan colour. Each named patch has a matching compass ring while highlighted. The priority patch appears on the map if known. A tag replaces the ring with a waypoint, and the patch stays highlighted after the scan fades. The [Long-range scanner](upgrades.md#resource-scanner) also outlines known deposits in camera range.

On a deposit or mission sample, the HUD shows the F tip, or what is missing.

The workshop card lists each material an upgrade uses with what the store holds, and refuses a buy without them.

## Teaching the player

The hot springs give a persistent scanner lead for optional sulfur. A Long-range scanner paired with a Spectrometer also flags unfamiliar patches without a lead. Ginny can also collect a patch by sight before the mission opens.

| Material | Teaching mission | Notes |
| --- | --- | --- |
| Basalt sand | Black sand on the flats | The Extra battery pack uses it |
| Impact glass | Black beads | The analysis explains how the workshop makes lenses |
| Meteoric iron | The black boulder | A patch lies beside the boulder; Sturdy legs use it |
| River pebbles | Rounded pebbles | Already a mission sample |
| Hematite | Martian blueberries on the crater floor | Drill sampler needs it |
| Clay | The oldest mud | Drill at the foot of the crater wall |
| Magnetite | Dark dunes | Already scoops it for the workshop |
| Carbonate | The lake's edge | Drill; the Composite blades use it |
| Olivine sand | Green sand on the plateau | Percy's find stays a bonus |
| Gypsum | White veins in the canyon | Drill |
| Opal | The hot springs | Drill the wrinkled crust |
| Water ice | Under the skylights | Follow the radar band to a pale patch |

A science sample can be the teaching mission when it already brings that material home. Optional deposits can instead be introduced through scanner clues. Mission list: [missions.md](missions.md).

## Collection rules for agents

- Put a deposit where the geology fits, on ground level enough to land on, clear of mission sample circles and other deposits.
- Scoop for loose material, drill for rock and ice.
- A new material needs a `materials.json` entry, at least one deposit, a workshop use or a stated reason it has none, and a teaching mission once the player can reach it.
- Do not copy deposit coordinates into this doc. Change `deposits.ts`, then update the location notes here.
- Briefings describe the look that is actually drawn. See `depositForm` and `depositLooks` in `src/config/deposits.ts`. The small pictures in Resources, the pickup card and the debrief are in `src/scene/MaterialArt.tsx`; a new material needs one.
