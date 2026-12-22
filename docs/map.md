# Ginny: map

Updated Dec 21, 2026. `src/config/map.ts` holds the layout. `src/game/map.ts` builds the relief on it: craters, hummocks, wrinkle ridges, rocky patches, the scarp, Inlet Vallis and Cinder Mons. The layout is the source for exact coordinates; this doc gives the design and rounded numbers. `docs/map.svg` is a rendered picture (`node scripts/map-preview.ts`); regenerate it after layout changes.

## Frame

- Plan points are `[east, north]` metres from the pad. World space is x east, z **south** (`plan()` in `map.ts` flips north to −z). Missions and `src/config/sites.ts` use world metres.
- Heights are metres above the Silt Flats datum.
- The wind is from the north on the whole map. Dune horns and yardang fins point south.
- Map bounds: **8.55 × 3.9 km**, x from −2050 to 6500, north from −620 to 3300, plus 1 km of plain sand past every edge.
- Everything from Quarry to the canyon mouth keeps its world position: Quarry, Slipface, Stillwater, Kite Butte. In December 2026 the start was shrunk so Percy reaches each stop in a few real minutes: stop 1, the Knolls and the Quarry rim stop moved, and the pad missions sit along Percy's first drive. Silt Flats, Knolls and Quarry's rim are built at full detail.

## Layout, west to east

One dried lake, a scarp, and a plateau rising east to a volcano. Percy drives about **8 km** for the whole game, from the pad to the foothills.

1. **Lake floor** (south-west): Silt Flats, Knolls, Quarry, Slipface Hollow. Low relief.
2. **Shore** (north-west): Stillwater's two benches, Kite Butte, the Fin Yard, an inverted channel.
3. **Scarp and canyon**: a rolling slope rises from the shore to the South Rim. It widens eastward as the plateau climbs. Inlet Vallis opens west onto the lake bed.
4. **Plateau**: rises east from +95 m at the scarp (x = 100) to +290 m at x = 1250, then stays level. Inlet Wash runs on it.
5. **Ember Table**: volcanic plateau at about +300–310 m. Sinter Terrace on its west edge, Umbra Tube under it.
6. **Foothills**: about 1 km of rough lava ground climbing from +320 m to +400 m toward the volcano.
7. **Cinder Mons**: the volcano, summit about +1000 m.

## Route and stops

The route is Percy's drive. Named places below are geography. Each mission gives Percy a nearby landmark or a photo rendezvous on the drive ([percy.md](percy.md), [missions.md](missions.md)). Stop numbers identify geographic areas and workshop offers. Positions are plan `[east, north]`. The route never doubles back: every named place is further along the general direction of travel than the one before, starting with the first leg off the pad.

| # | Stop | Where | Height | Leg into it |
| --- | --- | --- | --- | --- |
| 0 | Landing pad | [0, 0] | 0 | |
| 1 | Silt Flats | [−215, 290], about 370 m north-west of the pad | 0 | Open |
| 2 | Knolls | [−410, 610] | ~10 | Open, about 375 m |
| 3 | Quarry rim | [−775, 715] | ~30 | Fork Butte [−605, 705] blocks the view. Percy waits east of it, and the scout shows the fracture pavement on the south side and clear ground on the north; Percy goes round the north |
| 4 | Stillwater shore | [−944, 1217] | 14 | Open, along Slipface's west edge |
| 5 | Kite Butte | [−523, 1458] | 18 | Open |
| 6 | Inlet Vallis mouth | [−250, 1505], below the scarp | 16 | Open |
| 7 | Canyon head | [1540, 1770], South Rim overlook 40 m from the edge | 290 | Rough: along the scarp foot, up the Stair, round the side canyon, along the South Rim (scouted) |
| 8 | Sinter Terrace | [2200, 1750] | ~305 | Open plateau, south of Inlet Wash |
| 9 | Umbra | Ember Table north of First Light, [2650, 1460] | ~305 | Open |
| 10 | Foothills camp | [3700, 1760], at the volcano's west foot, line of sight up the climb | ~352 | Rough a'a, on a graded track (scouted) |

Percy leaves the pad by swinging out west, away from the helicopter, then heads straight for stop 1; the first leg already points at the Knolls. Every turn on the route is under 100° except the Stair's switchback (`map.test.ts`). Percy parks on Ember Table north of both skylights.

**The Stair**: Percy gains much of the height on the approach from the lake. The 470 m switchback climbs west from +54 m to +80 m at about 3°. A graded road then follows the South Rim to the overlook. The rover's only way onto the plateau. The foothills leg is also a graded track (`ramps` in `map.ts`) so Percy can cross the a'a.

## Inlet Vallis

Water once ran west from Inlet Wash through a staircase of dry falls, past the Temple and out into the lake. The outlet fans across the shore toward the inverted channel. Dark gravel traces the former riverbed between sand bars.

The main flight follows about **2 km** of winding floor from the mouth at [−160, 1600] to the plunge basin near [1500, 1950]. Stacked packs and rotor parts can make the floor about one flight; the section landings are what split the trip. No mission needs those upgrades: a stock pack (about 1.15 km) flies mouth → Temple foot → Sunbar, charging at each. Percy cannot sit on the floor; floor missions use Percy at the mouth or on the rim as the landmark.

| Part | From the mouth | Width including scree | Rim to rim | Depth | Notes |
| --- | --- | --- | --- | --- | --- |
| The Gate | 0–500 m | 120–140 m | 320–380 m | 75–105 m | Opens into a 220 m wide fan at +14 m |
| The Temple | ~700 m | 220 m | 500 m | ~125 m | North-bank butte about 130 m across at [480, 1910], cap +144 m, 15 m under the rim |
| Amphitheater | 900–1100 m | 280–310 m | 600–640 m | 160–185 m | Widest bowl, stepped terraces. Side canyon from the south. The Sunbar |
| The Narrows | 1280–1750 m | 24–28 m | 188–216 m | 205–235 m | Inner gorge, stepped north wall, gusts and downdrafts. Alcove at the entrance |
| The head | 1750–2000 m | 96–150 m | 288–300 m | ~205 m | A 25 m dry fall and a plunge pool 70 m across. A tributary cuts the north wall |

The floor rises from +16 m at the mouth through +40 m in the Amphitheater to +60 m below the dry fall and +85 m in the basin. Beyond the basin, the channel narrows over another 260 m eastward and meets Inlet Wash at [1900, 1880], about +285 m.

In the wide reaches, a nearly level strip about 20–35 m across follows the channel. Floor missions and deposits use gentle stretches of the existing channel without cutting circular pads into the banks. Fallen blocks and slabs collect on both sides, building rough slopes that steepen toward the cliffs. The Temple has a tilted, fractured summit with a small level landing patch at its highest point.

Three resistant beds form cliffs separated by sloping terraces. The dusty terraces are lighter than the exposed faces and darker than the plateau. Thin beds use world elevation in `src/scene/terrainMaterial.ts` so they stay visible on steep walls. Short tributaries cut into both rims, leaving spurs between them. Dark basal rock, iron-red strata and pale sulfate seams follow the same gentle dip across the walls and the Temple. In `map.ts`, each channel's stations must advance along its east or north axis. The banks curve between stations and meet the local ground at the rim.

- **Sunbar**: pale sand bar in the Amphitheater channel at [835, 1743], about +41 m. Land, charge and sleep here between the halves. A second charging stop at the Temple’s southern foot [480, 1845] allows a three-flight run.
- **Alcove**: dark notch in the north wall at the Narrows entrance, a level shelf 3 m above the floor with a sheer wall behind (a `pads` entry in `map.ts`; a height field cannot overhang). Organics. Needs the landing light.
- **Light**: the Narrows are shaded all day; the rest of the floor gets sun only near midday.
- **Radio**: the walls block it. Percy is out of sight of almost the whole floor, so files wait until Ginny lands where Percy can see her.
- **Flights**: mouth → Sunbar about 1.1 km, or on a stock pack mouth → Temple foot (about 800 m) and Temple foot → Sunbar (about 370 m). Sunbar → plunge pool about 0.9 km, then about 205 m up the head wall to Percy at stop 7.

## Ember Table and Umbra Tube

- **Sinter Terrace**: a pale silica mound on Ember Table's west edge where the last lava met the wet inlet. Rootless cones cluster nearby.
- **Umbra Tube** winds southwest from the foothills under Ember Table. The passage pinches and widens around a roughly 18 m span. Its floor descends from +285 m at First Light to +237 m where lava once poured toward the lake.
  - **Lake outlet** [2540, 770] opens south into a flared channel on the slope.
  - **First Light** [2705, 1020] is the lower skylight and overhead photo target, about 16 m across.
  - **Middle Eye** [3000, 1155] is the upstream skylight, about 14 m across. Descend here to reach the ice.
  - **Dim Eye** [3075, 1175] is a shaded ice patch under intact rock.
  - **The choke** [3155, 1232] blocks the upstream passage beneath the foothills. The floor rises over the last 40 m. The photo site is on level ground 55 m before the collapse.
- **Construction** — The streamed plateau spans the tube except at the two broken skylights and the outlet. The banks slope into a fan of debris at the mouth, and both skylights have slumped rims. The height field follows the floor. `game/tube.ts` builds a variable arch and the skylight walls on the same metre grid as the terrain. Rapier uses the arch for ceiling strikes and the plateau surface for landings above. `scene/basalt.ts` shades the pitted rock, low flow marks and ice. Sun and sky light fall off under cover. The landing lamp still lights the rock at night.
- Skylights stay warmer than the ground at night and breathe vapour (the night mission).
- Also on Ember Table: patterned polygonal ground (shallow ice, the radar lesson), a lava channel from the foothills toward Inlet Wash beside the river channel, dark olivine sand between flows.

## Foothills

About 1 km of rough ground between Ember Table and the volcano, climbing from +320 m to +400 m (ridged noise, `rough` on the region):

- jagged a'a flow fields with few flat spots, and rocks that clip blades;
- small side cones, 30–80 m high, with landable rims;
- 16 rocky outcrops, 34–96 m high, in groups north and south of the track. Broken caps and steep shoulders give way to gentler rubble slopes. Overlapping spurs share a base.
- Percy's slowest drive. Stop 10 is a ridge with line of sight to the summit, so Percy can relay.

## Cinder Mons

The finale and the hardest flying in the game. A rough, broken volcano, not a smooth cone.

- Centre [5000, 1700]. Base radius 1.3 km; its west foot merges into the foothills, and it rises from an apron at +400 m.
- Summit rim **+1000 m**, about 700 m above Ember Table. Summit crater 320 m across and 60 m deep, with a **vent** 30 m wide and 80 m deep in its floor: the way in for the ending.
- Flanks: concave (gentle at the foot, steep near the top), roughened, cut by 14 gullies. Average slope about 30° on the climb, steeper near the top. Steep faces expose dark basalt. Gentler slopes retain more red dust. The same rock and dust cover the western foothills.
- **Ledges** for landing and sleeping, about every 150 m of height on the climb route (west and south flanks), plus a spot on the south rim. Each shelf follows the slope; only the landing point is level:

| Ledge | Height | Sun |
| --- | --- | --- |
| Lava Bench | +450, [3953, 1515] | All day |
| Spatter Cone rim | +600, [4398, 1278] | Morning (east-facing side) |
| Collapse Shelf | +750, [4752, 1270] | Afternoon (west-facing) |
| Shoulder | +880, [4944, 1383] | Midday |
| Summit rim | +1000, [5000, 1545] | Dawn to dusk |

- Gusts grow with height. Percy hears Ginny above the Lava Bench only with the longer-range radio parts and only from the relay ridge.
- The climb is several flights: land, sleep, climb again. With stacked packs it should take about 3–4 flights; on a stock pack, one flight a ledge (the longest hop, Lava Bench → Spatter Cone rim, is about 500 m and 150 m up). The climb is arrive-only, so nothing has to reach Percy from the ledges. Each ledge is a visible shelf.

## Craters

- **Scattered craters** use a realistic size spread: many small (a few metres), fewer medium, very few large, with raised rims, steeper inner walls and a little ejecta. Placed at random, avoiding the route corridor. No hand-placed patterns.
- **Quarry**: about 960 m across, rim +34 m, floor −34 m, a 30 m pit and a small dune on the floor, dunes against the south wall. Lobate ejecta to the south-east (the ground was icy or muddy when it formed). The Quarry floor mission's landing is on the floor's east side, about 420 m from stop 3, so a stock pack makes the trip with a charge on the floor.
- **Secondary chain**: five small craters in a line on the flats, from rocks thrown out by the Quarry impact. They are elongated and point back toward Quarry. Real geology that looks staged to a layperson, so the briefing says so in plain words. The mission photographs two of them: the first located from the briefing, the second relative to the first. The far one is past stock radio range.
- **Pad features**, along Percy's first drive: ventifacts and the two mission dust-devil tracks within about 200 m of the pad, the basalt drift about 290 m out just short of stop 1.
- **Silt Flats features**, around Percy's first science area: the spherule patch beside the stop-1 hummock, the float rock and the **pedestal crater** (standing about 3 m above the plain) along the drive toward the Knolls. Mission sites sit within about 130 m of where Percy waits for them (`holdAt`). The Silt Flats region reaches north-west to cover them; the Knoll Grounds start just north. All are clear of the pad missions and the chain. Neither the ventifacts nor the spherules are one-offs: smaller wind-cut clusters dot the pad area (`outcropVentifactRocks`, solid) and smaller dark spherule stains the flats (`spheruleStains`, visual only); the mission's are the biggest. The float rock stays alone: a meteorite is the odd one out.
- **Finding landmarks.** Mission targets have a readable look: the west ridge for the first accuracy landing, Percy's pad, two dust-devil tracks at least 50 m apart, stains, rocks, benches, veins, walls, ledges, yardangs, fracture grooves and the plunge pool. The ejecta lobe and the a'a photo points carry drawn blocks. Drawn looks live in `src/config/sites.ts` (`siteStains`, `siteScatters`) and `src/scene/SiteFeatures.tsx`.

## Resource deposits

Deposits sit where the geology fits and the ground is level enough to land on. Each mineral piece follows the local slope. The list, sampling rules and store are in [resources.md](resources.md). Positions are in `src/config/deposits.ts`.

## The map (M)

`src/scene/MapWindow.tsx`, rules in `src/game/explored.ts`, tuning `src/config/exploration.ts`. A pop-up window over the game (the clock keeps running, like Resources): a top-down picture of the whole meshed area with Ginny and her heading, Percy, named places Percy has reached, waypoints and place names. A shaded search area for the current mission, larger than the true target, with no centre pip. Drag pans, the wheel zooms, a click on a waypoint removes it. Waypoints on tagged deposits: [resources.md](resources.md). Finding rules: [missions.md](missions.md#finding-the-target).

- **Pictures**: built once at runtime in a worker from the terrain's heights and ground colours, with a hillshade (`src/game/mapImage.ts`, 8 m a pixel, about 2.5 s). Unexplored ground uses a copy 10× coarser, blurred up, with half its colour and 80% of its light.
- **Explored**: a bit per 25 m cell (about 12.5 kB, base64 in the save), set round Ginny as she flies: 90 m on the ground plus 2.5 m per metre of height, up to 650 m. The 450 m round the pad starts explored. A crash rewinds it with the rest of the campaign. Place names show once their ground is explored.

## Other surface features

- Slipface Hollow: barchan dunes in the lee of the knolls; storms lift dust here.
- Fracture pavement south of Fork Butte, between the Knolls and Quarry: big, grooved and strewn with blocks. Percy goes round the butte's clear north side instead (Scout Percy's path).
- Knolls have small level tops (`flat` on their mounds); the inverted channel, the side cone's rim and the alcove have level `pads`; Quarry's pit has a flat floor. Every landing site is checked level across its radius in `sites.test.ts`.
- Fin Yard: yardangs in lake silt south-west of the canyon mouth.
- Inverted channel: a ridge from the canyon mouth across Stillwater, the river's skeleton.
- Transverse aeolian ridges in the Amphitheater; a gully and a landslide on the canyon walls; boulder tracks on the knoll slopes; dust-devil tracks on the flats. The tracks mission uses two tracks at least 50 m apart; six more seeded tracks (`plainTracks`) lie on flat plains at least 400 m from them.
- The North Rim: plateau the rover never reaches, the far wall in canyon photographs.

## Heights

| Height | Place |
| --- | --- |
| 0–8 m | Silt Flats; hummocks, pedestal crater +3 m |
| 18–35 m | Knoll tops, fracture pavement |
| −34 to +34 m | Quarry floor to rim |
| +14 / +18 m | Stillwater lower and upper benches; Kite Butte about +30 m |
| +16 to +85 m | Canyon floor, mouth to head |
| +95 to +290 m | Plateau rim, scarp to canyon head |
| +305 m | Ember Table; Sinter Terrace a few metres above |
| +237–285 m | Umbra Tube floor |
| +320 to +400 m | Foothills; side cones 35–75 m high |
| +400 m | Volcano apron |
| +1000 m | Cinder Mons summit rim; crater floor +940 m, vent floor +860 m |
