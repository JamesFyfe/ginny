# Ginny: map

Updated Dec 26, 2026. `src/config/map.ts` holds the layout. `src/game/map.ts` builds the relief on it: hills, craters, hummocks, wrinkle ridges, rocky patches, the scarp, the canyon, the old river, the lava and the volcano. The layout is the source for exact coordinates; this doc gives the design and rounded numbers. `docs/map.svg` is a rendered picture (`node scripts/map-preview.ts`); regenerate it after layout changes.

## Frame

- Plan points are `[east, north]` metres from the pad. World space is x east, z **south** (`plan()` in `map.ts` flips north to −z). Missions and `src/config/sites.ts` use world metres.
- Heights are metres above the flats datum.
- The wind is from the north on the whole map. Dune horns point south.
- Map bounds: **9.05 × 3.9 km**, x from −2050 to 7000, north from −620 to 3300. Past each edge the ground goes on at whatever height it has there: lake bed in the west, high plain behind the volcano.
- Percy's route never shapes the ground: nothing is graded, levelled or cleared along it. `scripts/plan-route.ts` finds the gentlest way over the finished terrain between the points in `routeWaypoints` and writes `src/config/route.json` (under a minute). Run it again after changing the relief or a stop. A new route moves the metres to each stop, and saves store Percy's place in metres (`onCurrentRoute` in `src/state/save.ts`).
- Everything from the crater to the canyon mouth keeps its world position: the crater, the dunes, the lake shore. In December 2026 the start was shrunk so Percy reaches each stop in a few real minutes: stop 1, the hills and the crater rim stop moved, and the pad missions sit along Percy's first drive. The flats, the hills and the crater's rim are built at full detail.

## How the ground was made

Every feature should fit this order. Mission text follows it too, and gives guesses as guesses.

1. Rain or snowmelt on high ground in the east fed a **river**. It ran west into a **lake** in the basin and built a delta.
2. The lake stood near **+58 m** and left a faint, broken bench there and another at +44 m (`shorelines`). Then it fell. Only after that could the river cut the canyon mouth down to +16 m and run on across the dry lake bed.
3. An impact made the big **crater**, late enough that no river reached it.
4. The **volcano** grew. Hot water rose along a crack beside the river valley and left the **springs** there.
5. The **last lava** covered the east of the plateau, buried the top of the valley, ran round the layered hills in its way, and drained south through the **tube**. Steam from the wet valley floor under it blew up the rootless cones.
6. Since then only wind, dust, small impacts and old **buried ice**.

## Layout, west to east

One dried lake, a scarp, and a plateau rising east to a volcano. Percy drives about **8 km** for the whole game, from the pad to the foothills.

1. **Lake floor** (south-west): the flats, the hills, the crater, the dunes. Low ground between layered hills.
2. **Lake shore** (north-west): the Shore hill, the Delta hill, more remnants toward the scarp.
3. **Scarp and canyon**: a rolling slope rises from the shore to the South Rim. It widens eastward as the plateau climbs. The canyon opens west onto the lake bed.
4. **Plateau, west part**: two broken benches (`benches` on the region), not one long ramp: about +95 m at the scarp, +184 m from x ≈ 400 and +290 m from x ≈ 1000. Their edges are ragged cliffs with bays and spurs north of the canyon, and long gentle slopes to the south, where Percy climbs. The west edge has deep bays too.
5. **Plateau, east part**: about +290–310 m. The canyon's two arms and the hot springs, then the edge of the last lava at x ≈ 2300. The lava tube runs under it.
6. **Foothills**: about 600 m of rough lava ground climbing from +320 m to +350 m at Percy's camp, then the volcano's foot.
7. **The volcano**: summit about +1000 m. The plain behind it stays high, at about +360–380 m.

## Route and stops

The route is Percy's drive. Named places below are geography. Each mission gives Percy a nearby landmark or a photo rendezvous on the drive ([percy.md](percy.md), [missions.md](missions.md)). Stop numbers identify geographic areas and workshop offers. Positions are plan `[east, north]`. The route never doubles back: every named place is further along the general direction of travel than the one before, starting with the first leg off the pad.

| # | Stop | Where | Height | Leg into it |
| --- | --- | --- | --- | --- |
| 0 | Landing pad | [0, 0] | 0 | |
| 1 | The flats | [−215, 290], about 370 m north-west of the pad | 0 | Open |
| 2 | The hills | [−397, 614] | ~3 | Open, about 375 m. Percy stops at [−254, 354], where both ways round the butte are still open, until Ginny has scouted them |
| 3 | The crater rim | [−888, 803], on the lip itself | ~38 | Open, about 760 m: north round the butte [−605, 644], then up the crater's outer slope to the lip, with the floor in view |
| 4 | The lake shore | [−944, 1217] | 17 | Open, along the dunes' west edge |
| 5 | The delta | [−523, 1458] | 13 | Open |
| 6 | The canyon mouth | [−250, 1505], below the scarp | 15 | Open |
| 7 | Canyon head | [1540, 1770], South Rim overlook 40 m from the edge | 287 | Rough: up the ramp, along the South Rim, round the side canyon (scouted) |
| 8 | The hot springs | [2200, 1750] | 293 | Open plateau, east of the canyon head |
| 9 | The lava tube | The plateau north of the first skylight, [2664, 1448] | ~307 | Open, up onto the lava by a dusty ramp near [2345, 1640] |
| 10 | Foothills camp | [3657, 1733], at the volcano's west foot, line of sight up the climb | ~351 | Rough a'a, winding between the outcrops (scouted) |

Percy leaves the pad by swinging out west, away from the helicopter, then bends west of the first hill and heads for stop 1. `map.test.ts` measures the side slope along the whole drive: under 9° everywhere, on climbs of up to about 17°. Every turn on the route is under 100°, or 110° where it leaves the crater stop. Percy parks on the plateau north of both skylights.

**The ramp**: a debris fan (`fans` in `map.ts`) where the scarp once failed and slid out over the shore, spreading from +103 m at the rim to +10 m at its toe. It buries only what is lower than itself. Its worn slope is the rover's only way onto the plateau: Percy climbs about 90 m on it, then follows natural ground along the South Rim and round the head of the side canyon to the overlook.

## The canyon

The river ran west in two arms across the plateau, over a horseshoe of dry falls where they met, past the rock tower and out into the lake. The falls wore their way back upstream, so the canyon is deepest below them. Dark gravel traces the riverbed between sand bars.

The main flight follows about **2 km** of winding floor from the mouth at [−160, 1600] to the plunge basin near [1500, 1950]. Stacked packs and rotor parts can make the floor about one flight; the section landings are what split the trip. No mission needs those upgrades: a stock pack (about 1.15 km) flies mouth → foot of the rock tower → sand bar, charging at each. Percy cannot sit on the floor; floor missions use Percy at the mouth or on the rim as the landmark.

| Part | From the mouth | Width including scree | Rim to rim | Depth | Notes |
| --- | --- | --- | --- | --- | --- |
| The canyon entrance | 0–500 m | 120–140 m | 320–380 m | 75–105 m | Opens into a 220 m wide fan at +14 m |
| The rock tower | ~700 m | 220 m | 500 m | ~125 m | North-bank butte about 130 m across at [480, 1910], cap +158 m, a few metres under the lower bench |
| The wide bend | 900–1100 m | 280–310 m | 600–640 m | 160–185 m | Widest bowl, stepped terraces. Short side canyon from the south. The sand bar |
| The narrows | 1280–1750 m | 24–28 m | 188–216 m | 205–235 m | Inner gorge, stepped north wall, gusts and downdrafts. Shaded mud at the entrance |
| The head | 1750–2000 m | 96–150 m | 288–300 m | ~205 m | A 25 m dry fall and a plunge pool 70 m across. The two arms hang over it |

The floor rises from +16 m at the mouth through +40 m in the wide bend to +60 m below the dry fall and +85 m in the basin. 
**The fork.** Two arms hang over the plunge basin, each about half as deep as the canyon. The falls below them are where the river's wearing back has got to. Each arm has rock walls at first, then rises for about a kilometre while its sides wear down (`soft` in `map.ts`), until it is only a river bed on the plain. No mission goes into either.

| Arm | Runs | Floor | Depth at the fork |
| --- | --- | --- | --- |
| **North arm**, left coming up the canyon | [1626, 2125] north to [1990, 3190] | +166 to +287 m | ~120 m |
| **East valley**, right | [1705, 1960] east to [2710, 1962], past the hot springs on its south side, to the lava that buried the rest | +152 to +294 m | ~130 m |

In the wide reaches, a nearly level strip about 20–35 m across follows the channel. Floor missions and deposits use gentle stretches of the existing channel without cutting circular pads into the banks. Fallen blocks and slabs collect on both sides, building rough slopes that steepen toward the cliffs. The rock tower has a tilted, fractured summit with a small level landing patch at its highest point.

Three resistant beds form cliffs separated by sloping terraces. The dusty terraces are lighter than the exposed faces and darker than the plateau. The thin beds between them are shaped by differential erosion ([Layered rock](#layered-rock)). Short tributaries cut into both rims, leaving spurs between them. Grey lake mud with pale sulfate seams shows low in the walls near the mouth, under buff river beds. In `map.ts`, each channel's stations must advance along its east or north axis. The banks curve between stations and meet the local ground at the rim.

- **The sand bar**: a pale bar in the channel at the wide bend, at [835, 1743], about +41 m. Land, charge and sleep here between the halves. A second charging stop at the rock tower’s southern foot [480, 1845] allows a three-flight run.
- **Shaded mud** [1055, 1851]: grey mud on the flat floor at the narrows entrance, at the foot of the sheer north wall. Nothing is levelled for it. Organics. Needs the landing light.
- **Light**: the narrows are shaded all day; the rest of the floor gets sun only near midday.
- **Radio**: the walls block it. Percy is out of sight of almost the whole floor, so files wait until Ginny lands where Percy can see her.
- **Flights**: mouth → sand bar about 1.1 km, or on a stock pack mouth → foot of the rock tower (about 800 m), then on to the sand bar (about 370 m). Sand bar → plunge pool about 0.9 km, then about 205 m up the head wall to Percy at stop 7.

## The plateau and the lava tube

- **The hot springs**: five low silica mounds in an east–west line along a crack, the largest about 100 m across at [2230, 1800]. Patchy cream-grey aprons (`sinter`) run down from them to the river valley. No lava reaches them.
- **The last lava** (`lavaSheet`): a dusty sheet about 7 m thick with a lobed edge, over everything from x ≈ 2300 to the volcano. Its edge is a bank of broken crust 3–8 m high, thinner in places. Older layered hills stand out of it as islands. It is darkest on its swells and at its margins. Percy crosses it from x ≈ 2300 on. **Rootless cones** cluster near [2900, 1950], where it ran over the river's wet valley floor.
- **The lava tube** winds southwest from the foothills under the plateau. The passage pinches and widens around a roughly 18 m span, opens into two halls and is mostly between 10 and 17 m high. Two rock pillars stand in the halls. Its floor descends from +285 m at the first skylight to +233 m where lava once poured out onto the plain.
  - **Tube mouth** [2540, 746] is an arch in the foot of a low, ragged lava cliff on the south slope. Fallen blocks lie to either side. The lava that came out ran on down the slope and stopped on the plain in two lobes (`plainFlows`).
  - **First skylight** [2705, 1020] is the lower one, about 16 m across. Ginny hangs a probe in both at night.
  - **Second skylight** [3000, 1155] is the upstream one, about 14 m across. Descend here to reach the ice.
  - **Ice patch** [3075, 1175]: shaded ice under intact rock.
  - **The cave-in** [3155, 1232] blocks the upstream passage beneath the foothills. The floor rises over the last 40 m. The photo site is on level ground 55 m before the collapse.
  - **Side passages** (`branches` in `src/config/map.ts`), none of them needed for a mission:

    | Passage | Leaves the tube at | What it is |
    | --- | --- | --- |
    | The blind arm | [2568, 844] | Short dead end just inside the mouth |
    | The slot | [2606, 879] | Tall and narrow. Cuts the bend and comes back at the first skylight |
    | The cold hall | [2742, 1055] | Dead end, opening into the largest chamber, with a pillar and frosted rock |
    | The low road | [2785, 1074] | Low and wide, passes south of the ice and rejoins at [2935, 1127] |
    | The squeeze | [3040, 1161] | The tightest, ending in a small round chamber crusted white |
- **Inside the rock** — `halls`, `pillars` and `branches` shape the passages; where several meet, the space is all of them together (`tubeWaysAt`). `game/tubeDetail.ts` adds what is only a cave's. The fallen blocks and stalagmites are solid; the rest is only drawn, and stands at most 0.4 m into the smooth rock the physics uses:
  - flow ledges cut into the lower walls, where lava once stood;
  - lava stalactites in patches under the roof, mostly under 15 cm and never over 1.1 m, and knee-high stalagmites under some of the longest (`game/tubeDrips.ts`). These are frozen melt, not limestone, so they stay small, and stalagmites are the rarer;
  - fallen blocks, which stay out of the middle of every passage and off all sites and deposits.
- **The skylights** (`game/tubeShaft.ts`) have broken, bedded shafts, heaps of blocks and gravel below, and loose rock round the rim. Red sand drifts in on the floor under them. The roof is bare dark rock: no sand sticks to it. A clear patch in the middle leaves room to land.
- **Construction** — The streamed plateau spans the tube except at the two broken skylights and the mouth. At the mouth the ground outside meets the cave floor under the arch, and both skylights have slumped rims. The height field follows the floor. `game/tube.ts` builds a variable arch and the skylight walls on the same metre grid as the terrain. Rapier uses the arch for ceiling strikes and the plateau surface for landings above. `scene/basalt.ts` shades the beaded skin of the walls, the rusty and pale stains along them, the ropy floor and the frost (textures in `scene/caveTexture.ts`). Sun and sky light fall off with the way along the passages, so side passages are dark. The landing lamp still lights the rock at night.
- Skylights stay warmer than the ground at night and breathe vapour (the night mission).
- **Cracked ground** [2800, 1300]: a gap about 180 m across that the lava flowed round, with patterned polygonal ground in it. A sheet of old ice lies about 7.5 m down (the radar lesson). It is too warm here for shallow ice, so this is left from a colder age.
- Dark olivine sand lies between the flows.

## Foothills

About 600 m of rough ground between the plateau and the volcano, climbing from +320 m to +350 m (ridged noise, `rough` on the region):

- jagged a'a flow fields with few flat spots, and rocks that clip blades;
- small side cones, 30–80 m high, with landable rims;
- 16 rocky outcrops, 34–96 m high, in groups north and south of the track. Broken caps and steep shoulders give way to gentler rubble slopes. Overlapping spurs share a base.
- Percy's slowest drive. Stop 10 is a ridge with line of sight to the summit, so Percy can relay.

## The volcano

The finale and the hardest flying in the game. A rough, broken volcano, not a smooth cone.

- Centre [5000, 1700]. The foot is 1.3 km out on the west, where it merges into the foothills, and about 1.7 km out round the north and east (`spread`). The ground it stands on is about +330 m in the west and +360–380 m behind.
- South rim landing **+1000 m**, about 700 m above the plateau. The crater is roughly 450 m across and opens west, toward the approach: two shoulders near +1080 m stand either side of a low lip at about +940 m, so its back wall shows from the foothills. The lip still turns up in a narrow rim some 45 m above the floor. Fluted cliffs drop to a cone of fallen rock and a floor at +895 m. A **vent** in the floor is the way in for the ending: a winding tunnel about 30 m wide at the mouth and 272 m deep (`src/config/vent.ts`, `src/game/vent.ts`).
- Flanks: concave (gentle at the foot, steep near the top). No water ran here, so there are no branching gullies: 17 broad ridges end in blunt, dusty toes, with straight ribs and chutes of loose cinder between them, and a few old slides with a low tongue below each scar. Broken crags stand out under the rim. Average slope about 27° on the climb, steeper near the top. The shape is in `src/game/volcano.ts`; near each ledge the relief fades out and the slope passes through the ledge's height.
- **Lava flows** (`lava` in the layout, `src/game/lava.ts`): two old flows run down the north-west flank and spread over the plain in lobes, and two short tongues lie on the west face. They have raised margins, sunken channels and bands that follow the flow and close in loops round each tip. They are solid ground, about 5–15 m thick, and stay clear of Percy's track and the ledges. The same code draws the last lava and the tube's flow. `src/scene/lavaTexture.ts` makes the ropy rock and lays it along each flow.
- Colour follows the shape (`src/game/groundColor.ts`): grey scree in the chutes, rusty dust on the ridges and toes, dark old flows round the foot, baked rock in the crater. `src/scene/terrainMaterial.ts` adds rubble at several sizes, thinner over the western foothills.
- **Ledges** for landing and sleeping, about every 125–160 m of height on the climb route (west and south flanks), plus a spot on the south rim. Each is a short, narrow shelf along the slope, about 35–45 m long and 15–20 m deep with its ragged ends, at the height the slope has there; only about 10 m in the middle is level:

| Ledge | Height | Sun |
| --- | --- | --- |
| First ledge | +434, [3906, 1507] | All day |
| Second ledge | +564, [4300, 1209] | Morning (east-facing side) |
| Third ledge | +704, [4692, 1166] | Afternoon (west-facing) |
| Fourth ledge | +837, [4931, 1308] | Midday |
| Summit rim | +1000, [5000, 1545] | Dawn to dusk |

- Gusts grow with height. Percy hears Ginny above the first ledge only with the longer-range radio parts and only from the relay ridge.
- The climb is several flights: land, sleep, climb again. With stacked packs it should take about 3–4 flights; on a stock pack, one flight a ledge (the longest hop, first ledge → second ledge, is about 500 m and 125 m up). The climb is arrive-only, so nothing has to reach Percy from the ledges. Each ledge can be seen from near by, but does not stand out from afar.

## Layered hills

Old lake and river beds the wind has cut into separate hills, as in Gale and Meridiani. `hills` in `map.ts` lists 35 big ones, thickest near the scarp they were cut from, with tops at a few shared heights. `buildField` in `src/game/map.ts` adds small ones at random, and beds on the butte and the rocky mounds. The hills on the east plateau are older than the last lava, which ran round them.

- **Shape** (`src/game/hills.ts`): each hill gets its own cliffs, leaning sides, joints, gullies and rubble skirt from its position, so no two match. Beds are world levels (`ledges`), so neighbouring hills line up.
- **Look**: the same rock colours and bedding as the canyon. `src/scene/hillTexture.ts` tells the shader where the hills are and how their beds tilt.
- **Dip**: the Delta hill's middle beds slope down between level ones, which is what a delta leaves.
- They stay clear of Percy's route, landings, deposits and stops (`map.test.ts`), and only stand inside `playArea`.

## Layered rock

The canyon walls, the layered hills and the cliff under the crater's rim share one column of beds, `src/game/strata.ts`. It never repeats in one cliff. The beds climb east with the land (`bedTilt`), about 17 m in 100 from the lake shore to the narrows, and lie level under the level plateau:

- **Lake beds**, up to the old lake's level at +58 m: grey mudstone, thin plates and pale sulfate seams. Soft, and tilted less than the rest, so the river beds meet them at an angle.
- **River beds** above: buff cross-bedded sandstone, ledges, gravel lenses and thin red mudstone.
- **Lava** on top, above +285 m and east of x ≈ 2100: dark basalt in columns with rubble between the flows. Round the tube mouth it fills an old valley down to +205 m.

Hard beds stand out as ledges broken along joints, and soft ones wear back. Few hollows are deep, and most fill in along the wall, so no dark line runs far. The beds rise and fall by about 3 m across the country (`strataWaves`), and the contacts between rocks are uneven (`contactWaves`).

- **Relief** (`src/scene/strataRelief.ts`): the ground's shader follows each line of sight into the wall, so ledges hide what is behind them, and looks toward the sun for the shadows they throw. `strataSteps` in `src/config/graphics.ts` sets how finely. `src/scene/strataTexture.ts` draws the beds, joints and fallen blocks.
- **Ledges** (`src/game/strataMesh.ts`): near cliffs are cut along the bolder beds in the terrain worker, so they step against the sky. Only the drawn mesh changes; collisions, landings and Percy's route use the smooth surface.
- A shader can read 16 textures at most, and in Quality the ground's reads 15. Past the limit the ground is not drawn at all. The beds share an array texture with the broken rock of `cliffTexture.ts`, and the ripples, bedrock and lava ropes share another (`src/scene/groundTiles.ts`).

## Ground texture

Broad sheets of dark sand, orange gravel and patches of fractured rock cover the gentler slopes. Wind ripples run roughly east–west across the darker sand. Overlapping noise fields bend the edges of the sheets and vary the spacing of the smaller details. The colours and surface detail blend in `src/scene/terrainMaterial.ts` using the procedural textures in `src/scene/lakeTexture.ts`.

## Loose rock

`src/game/rocks.ts` scatters it by position alone, so the picture and the physics agree. Shapes come from `scripts/generate-weathered-rocks.py` and `scripts/generate-geology-rocks.py` (Blender); colours and draw distances are in `src/config/rocks.ts`. `src/scene/rockMaterial.ts` gives every rock its stone grain, dust on top and sand against its foot.

- **Boulder fields and bare lake bed** (`src/game/outcrops.ts`): two patchy masks over the open ground. Fields hold rocks of every size up to blocks about 5 m across. Bare bed is where broken ledges and flat plates lie; the ground there is only a little paler than the sand, and fades in gradually (`bedrockTint` in `src/config/rocks.ts`). Both thin out near landings and the pad.
- **Rock follows the ground** (`rockGround` in `src/game/rocks.ts`, tuning `groundRocks` in `src/config/rocks.ts`): slabs and jagged blocks of basalt on lava, thickest along its edges; blocks of broken, re-cemented rock in and round the crater; small silica scraps at the springs; lake-bed plates everywhere else.
- Blocks and ledges need level ground under their whole width, so none hangs off a cliff.

## Wind landforms

`windTuning` in `src/config/map.ts`; `buildField` in `src/game/map.ts` places them at random on open ground, clear of landings, deposits, stops and Percy's drive.

- **Megaripples**: trains of sharp sand crests across the north wind, 8–13 m apart and about a metre high, with pale dust on the crests and dark grit between. No rocks lie on them.
- **Yardangs**: groups of narrow bedded ridges pointing into the wind. They are built like the layered hills and share their beds.

## Craters

- **Scattered craters** use a realistic size spread: many small (a few metres), fewer medium, very few large, with raised rims, steeper inner walls and a little ejecta. Placed at random, avoiding the route corridor. No hand-placed patterns.
- **The crater**: about 960 m across, with an uneven rim near +34 m. Broad spurs and shallow gullies rise to a steeper upper wall. Broken bedrock and loose blocks line the lip, with the canyon's beds showing in the cliff ([Layered rock](#layered-rock)). The outer approach rises gently and rounds over a rough crest. Fractured rock drops about 10 m at roughly 65° on exposed sections, with lower, softer stretches between projecting blocks. The face runs directly into darker talus that eases down to the floor. Nearby terrain and collision tiles use a half-metre grid to resolve these faces. The −34 m floor is rippled sand and low rubble. A crater this size leaves no central peak. The oldest mud is drilled at [−1072, 616], where the bedrock of the wall meets the floor. A small impact crater about 40 m across sits 135 m east of centre at [−1185, 550]. Randomly scattered ridges and craters stay clear of the bowl. Lobate ejecta to the south-east (the ground was icy or muddy when it formed). The two floor missions land on the floor's east side, a few hundred metres from Percy on the lip, so a stock pack makes the trip with a charge on the floor. The stock radio (280 m) reaches Percy from the wall below the lip, where the wall photos are taken, but not from most of the floor; the floor missions there bring samples, not files. The **crater bench** [−988, 750] is a natural easing in the lower slope, about 110 m from Percy, where Ginny can send, charge and see the floor between jobs.
- **Pad features**, along Percy's first drive: ventifacts and two winding dust-devil tracks near the pad, the basalt drift about 290 m out just short of stop 1.
- **Features on the flats**, around Percy's first science area: the spherule patch beside the stop-1 hummock, then, well east of the drive toward the hills, the float rock [−130, 400] and a pedestal crater [−95, 510]. Mission sites sit within about 160 m of where Percy waits for them (`holdAt`). The flats region reaches north-west to cover them; the hills start just north. Neither the ventifacts nor the spherules are one-offs: smaller wind-cut clusters dot the pad area (`outcropVentifactRocks`, solid) and smaller dark spherule stains the flats (`spheruleStains`, visual only); the mission's are the biggest. The float rock stays alone: a meteorite is the odd one out.
- **Finding landmarks.** Mission targets have a readable look: the first hill for the first accuracy landing, Percy's pad, two dust-devil tracks, stains, rocks, veins, walls, ledges and the plunge pool. Clusters of black blocks mark Percy's track through the a'a. Stains stay near the colour of the ground round them, with ragged edges: a pale or round one reads as paint. Drawn looks live in `src/config/sites.ts` (`siteStains`, `siteScatters`) and `src/scene/SiteFeatures.tsx`.

## Resource deposits

Deposits sit where the geology fits and the ground is level enough to land on. Each mineral piece follows the local slope. The list, sampling rules and store are in [resources.md](resources.md). Positions are in `src/config/deposits.ts`.

## The map (M)

`src/scene/MapWindow.tsx`, rules in `src/game/explored.ts`, tuning `src/config/exploration.ts`. A pop-up window over the game (the clock keeps running, like Resources): a top-down picture of the whole meshed area with Ginny and her heading, Percy, named places Percy has reached, waypoints and place names. A shaded search area for the current mission, larger than the true target, with no centre pip. Drag pans, the wheel zooms, a click on a waypoint removes it. T in the onboard camera sets a waypoint on any ground up to 2 km away or on a deposit; T on a waypoint removes it ([resources.md](resources.md)). Finding rules: [missions.md](missions.md#finding-the-target).

- **Pictures**: built once at runtime in a worker from the terrain's heights and ground colours, with a hillshade (`src/game/mapImage.ts`, 8 m a pixel, about 2.5 s). Unexplored ground uses a copy 10× coarser, blurred up, with half its colour and 80% of its light.
- **Explored**: a bit per 25 m cell (about 12.5 kB, base64 in the save), set round Ginny as she flies: 90 m on the ground plus 2.5 m per metre of height, up to 650 m. The 450 m round the pad starts explored. A crash rewinds it with the rest of the campaign. Place names show once their ground is explored.

## Other surface features

- The dunes: barchan dunes in the lee of the hills; storms lift dust here.
- The pad sits on bare lake silt. Low asymmetric ridges surround it, with a level top on the first hill [−78, 34] for the first accuracy landing, strewn with rocks like the ground round it but for 2 m in the middle. The terrain shader uses a mipmapped height texture for centimetre-scale pebble relief. Sand collects between the exposed rock beds.
- Loose rock scatter, including canyon rubble, stops above 38° (`maxRockSlopeDegrees` in `src/game/rocks.ts`). The renderer and physics share the placement list. On the butte and canyon walls, a normal map projected from three directions adds fractures over the finer chipped texture. The canyon and the hills use bedding.
- The butte rises to about +112 m. Its stepped cliffs and projecting spurs stand above a talus apron about 550 m north to south and 220 m east to west. Warm reddish rock shows through the dust in irregular patches. Percy pauses at [−254, 354], short of it, for the scout. The two scouting targets are about 565 m apart. The drive from the hills to the crater's lip is about 760 m through the north pass.
- South of the butte, two sets of intersecting joints break the low pavement into tilted shelves. These are part of the collision surface. The north pass skirts the outcrops on the far side.
- The hills have eroded shoulders with small level landing areas (`flat` on their mounds); the butte's summit, the side cone's rim and the crater bench have `pads`, because there is no level ground near them. Do not add one where there is. A pad is small, lies at the height the ground has there anyway, has a ragged edge, runs along a rim or wall (`stretch`) and keeps some of the ground's own slope and lumps (`follow`). Everywhere else the relief just calms down over about 14 m to the level the land has at the site (`shelterAt` and `restAt` in `src/game/map.ts`), with no edge. Rocks lie up to about 4.6 m from its middle (`clear` in `sites.ts`), so none shows as a levelled disc. Every landing site is checked level across its radius in `sites.test.ts`.
- **The old river on the lake bed** (`oldRiver`): a faint, broken line from the canyon mouth past the dunes and hills to the flats, with branches over the delta. In places its gravel stands up as a low ridge up to 2.6 m high, because the wind took the softer mud from round it; elsewhere it is only a stony strip.
- **The delta** is a wide, broken front: benches and separate hills cut from it, about a kilometre across, with bays between.
- Transverse aeolian ridges in the wide bend; a gully and a landslide on the canyon walls; a boulder track down the south-west hill [−727, 642]; the pebble patch at the foot of the hill [−430, 720], about 14 m from Percy's track; dust-devil tracks on the flats. Read the wind uses one; six more seeded tracks (`plainTracks`) lie on flat plains at least 400 m from it. The dust devil leaves a fresh one ([missions.md](missions.md#urgent-missions)).
- The North Rim: plateau the rover never reaches, the far wall in canyon photographs.

## Heights

| Height | Place |
| --- | --- |
| 0–8 m | The flats; hummocks, pedestal crater +3 m |
| 18–35 m | Hill tops |
| ~112 m | The butte |
| ~−34 to +39 m | The crater floor to Percy's lip |
| +18 / +60 m | Foot and cap of the Shore hill; the Delta hill a little higher |
| 40–90 m | The other layered hills |
| +16 to +85 m | Canyon floor, mouth to head |
| +44, +58 m | Old shorelines, faint and broken |
| +95 to +290 m | Plateau rim, scarp to canyon head |
| +150 to +290 m | Floors of the canyon's two arms, fork to plain |
| +290–310 m | The east plateau; the lava stands about 7 m above the old ground |
| +233–285 m | The lava tube floor |
| +320 to +350 m | Foothills; side cones 35–75 m high |
| +360–380 m | The plain behind the volcano |
| +1000 m | The volcano summit rim; shoulders about +1080 m, crater floor +895 m, vent floor +623 m |
