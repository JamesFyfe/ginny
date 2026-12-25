# Missions

Updated Dec 24, 2026. Rules and every mission, by area. Built missions are in `src/content/missions.json` (ids below), logic in `src/game/mission.ts`, site positions in `src/config/sites.ts`, urgent events in `src/config/urgent.ts`. Places: [map.md](map.md). What each finding means: [story.md](story.md). Rover schedule: [percy.md](percy.md). Materials: [resources.md](resources.md).

The board shows one chain mission at a time. Purpose replaces Required/Optional. Insight follows the tables. Finding no longer uses blue circles.

## Rules

- **One mission at a time.** The board shows the current chain mission. The next opens when that one completes, including after a sample analysis. `requires` is a single chain, so only one non-urgent mission is available. Urgent missions may sit beside it. No accept step.
- **Every remaining mission is on the path.** Each mission has a **Purpose**: story, science, resource, Percy, upgrade, or capability. A mission may list more than one. The list is a reason for the mission to exist.
- The card opens with the mission's **why** (`src/content/missionStory.json`): one or two lines in the science team's voice on why this job was picked now, shown as an italic lead-in. Then the briefing and a checklist of step titles with a live readout beside the current one only: what is left to do (distance, height, "C", "P"), nothing more. The full briefing stays on the card for the whole mission. It is how the player finds the target. No step descriptions: a rule the readout cannot show goes in the step title (height bands are added automatically). There is no "Take off" step. The send step reads "Send to Percy".
- A chain or urgent mission that completes opens the **debrief window** in the middle of the screen (`src/scene/Debrief.tsx`, logic `src/game/debrief.ts`): Insight gained, materials added to Percy's store, the battery Ginny spent while the mission was on the board (Wh and % of the pack; `missionSpend` in the campaign, saved, rewound with the battery by a crash), Percy's analysis for sample missions, the mission's **learned** line and any science-team message that came with it. Several queue up; in the air a small note waits until she lands. Its button, Enter or Escape closes it; the clock keeps running. On close its Insight flies to the counter top left, which holds it back until then. The ending mission has no debrief.
- Finished missions fold into the **Mission log** under the board; each opens to its briefing. A fleeting event that ends before its shots are in also goes to the log.
- **Updates are toasts.** The board, the HUD and the checklist show progress, so updates are few: Percy moving on or holding, new upgrades on offer, deposit first analyses, finds and science-team messages between missions. Awards, mission analyses and messages tied to a completion go to the debrief window instead. Nothing the player clearly just did themselves (an upgrade bought, a sample handed over, one step of a mission) gets an update. Toasts stack bottom left (`updateTuning.visible`, 4) and fade after their reading time (`updateTuning`, 6–40 s); a click or X clears the oldest. A find that opens a mission stays until dismissed (× or X). Every line stays in **Menu · Log** with its sol and time (`log` in the campaign, saved; `logNotice` files each new notice; awards are filed read). A key press that did nothing ("Land first", "too far") gets a short **hint** bottom centre instead: it fades after a few seconds and is not logged.
- A mission has one or more **shots**, optionally **ordered**. Photos use the drone camera (C, then P; mouse tilts it). Similar repeats of the same kind of thing drop to one or two shots. Multi-shot stays when each picture is a different subject, a different height, or a clearly located second target.
- **Saved photos.** Every picture keeps a small record of how it was taken: camera pose and zoom, height, air, ground or pad, sun, and light. The save holds the latest 200 (`savedPhotoTuning`). Matching is in `src/game/savedPhoto.ts`. When an open shot can be taken now (only the next one if `ordered`) and a saved photo passes the shutter's own judge for it, the step reads "Saved photo fits" and offers **Use saved photo**, with the gallery thumbnail. Using it counts exactly like a fresh picture, and the file queues as usual. A photo counts once per mission. Only shots of a fixed site can match. A shot that needs Percy, the dust devil, a sample, a reading, an arrival, or any condition the matcher does not know never matches.
- Each picture becomes a file for Percy. Files start sending only once every picture for that mission is in. The link runs only on the ground with the rotors stopped, in radio range. The panel does not charge while the rotors turn either.
- A mission completes when all its files reach Percy, or, for sample missions, when Percy's **analysis** returns as well. Insight is paid then, the same however long it took: there is no reward for speed. Insight follows how much science or information the mission gained. Test pictures and hops pay about 2–10. A sample whose analysis names a finding pays more.
- **Available** when the previous mission in the chain is complete, any needed find has happened, and its upgrades are owned. Percy holds near the mission area while a chain mission with `percyHold` is active, so the player can use Percy as a landmark ([percy.md](percy.md)). Missions that need Percy driving set `percyHold` false. A mission with `holdAt` (a fraction of the leg toward the next stop, or a site id) and `minutes` (expected play time) has Percy drive on to that point, timed to arrive about when the mission should be done; an area's last mission holds at the next stop ([percy.md](percy.md#driving)). Briefing distances and directions measure from where Percy waits.
- Nothing waits on Earth. In the fiction, the team plans ahead, contingencies included, and uplinks while Percy drives. The light-time delay is never shown. The only planned waits are Percy's analyses, which the player sleeps through while charging.

### Finding the target

The player reads the briefing. It says what the thing looks like, the rough direction and distance, and where it sits relative to nearby features. For a second target, the briefing says where it is relative to the first.

- **No in-world mission circles.** Internal radii still decide "close enough" for a landing, sample or reading. The player sees the hill, pad, stain, rocks, wall or vein.
- **Compass.** The current dial stays. Mission distance rounds to the nearest 100 m above 300 m, the nearest 50 m from 50–300 m, and shows `<50` inside 50 m. The mission card uses the same coarse steps. The mission pip points at the middle of the search area; its distance stays coarse. Once Ginny is inside the search area, the pip hides. A larger minimap can wait for playtest.
- **Map (M).** A shaded search area, larger than the true target. No mission circle and no centre pip. Search radius is derived from the shot radius and site size: at least 35 m, or the inner radius plus 25 m, or three times the inner radius, whichever is larger. Content may set `searchRadius`.
- `{dist}` and `{dir}` stay, coarsened to match the compass and the shaded area.
- Every target has a readable look: terrain when the landform itself is obvious (hill, wall, ledge, crater, yardangs, fracture grooves, plunge pool, skylight) or drawn stains, rocks, benches and veins (`siteStains` / `siteScatters` in `src/config/sites.ts`). The ejecta lobe and the a'a photo points carry drawn blocks, because the swell and the graded track do not read from cruise.
- Percy near the mission area is a landmark. Canyon floor missions use Percy at the mouth or on the rim: the walls hide the floor ([map.md](map.md#the-canyon)).
- Playtest: decide whether a late hint is needed if the player lingers in the search area. None is built yet.

### Urgent missions

Things that happen on Percy's drive and want Ginny now: Percy needs help, or something worth seeing will not last. Built: the rescue Stuck on the ramp and the fleeting Dust devil. Planned: the storm front (below).

- **Fixed points, not random.** Each is an event at a set place on the drive (`urgentEvents` in `src/config/urgent.ts`), like Percy's finds. Reaching it makes a find (`src/content/finds.json`), and the urgent mission lists that find in `finds`. Percy only drives inside the daytime drive window, so events always fire by day.
- **Dust devil** opens only while Ginny is landed and has not started the next chain mission (a chain mission with shots in, or files still sending, has started; one merely on the board has not). Once open, it keeps its short life, even if she lifts off.
- If the dust-devil find happens while Ginny is in the air, or after the next chain mission has started, the find is kept and the mission stays locked until she is landed between missions. The devil's life starts when the mission opens, so a delayed open still gets the full short life. There is no clock before that open, so the mission is never opened in flight to beat a timer.
- **Stuck on the ramp** may open mid-mission, including in flight. Ginny can finish the current mission, then help. Percy stays stuck until the rescue is done.
- **A sleep wakes** when an urgent mission opens (`sleepStep`), so a fleeting event is not slept through. A held dust devil does not wake her: it is not on the board yet.
- **Rescues (Percy needs help)** have no timer: Percy waits. Percy stops at the event (`RoverState.stuck`) and does not drive until the rescue is complete; then `freeRover` lets it go. Rescues pay **no Insight** (Percy moving again is the reward) and never expire.
- **Fleeting events** have a short real timer: `lifeSols` of a few game hours (0.1 sol ≈ 2.4 h, about 5 real minutes at 30×), counted from when the mission opened. Unless every shot is in by then, they go to the Mission log. The card shows "Gone in …". Insight is the same however long the event took.
- In the JSON: `"urgent": "rescue"` or `"urgent": "fleeting"`. A rescue needs a find and 0 Insight. A fleeting event needs a find and `lifeSols`.

| Event | Kind | Where | Mission | Status |
| --- | --- | --- | --- | --- |
| Stuck on the ramp | Rescue | The ramp, about half way up | `stuck-stair` | Built |
| Dust devil | Fleeting | Drive from the crater toward the lake shore | `dust-devil` | Built |
| Storm front | Fleeting | Before the long exposed flights | `storm-front` | Planned |

**Dust devil** (`src/game/dustDevil.ts`, tuning `dustDevilTuning`). A column that forms near Percy when the mission opens (which may be after the find, if Ginny was in the air or on the next chain mission) and drifts across its track behind it over the mission's life, wandering a little; it builds up and breaks up over the first and last 6%. It is a pure function of the clock and the mission's `availableAt`, so a reload or a sleep lands on the same devil. Up to `reach` (120 m) it adds a swirl with some inflow to the breeze, peaking at 24 m/s at the core's edge and pushing four times harder than the breeze. The column leans the way it travels and snakes a little (`devilLean`), and the wind and the deadly core follow it. In the air inside the core (7 m) Ginny is torn apart (crash cause `wind`; not in the sandbox). Pictures frame it with `"frame": "dust-devil"`. While it is there, and for a minute after, big gusts come every 13 s or so near it and half as often far off, harder the closer she is ([plan.md](plan.md), Big gusts). It is drawn as a volume of dust marched through for each pixel (`src/scene/dustDevilColumn.ts`, looks in `dustDevilLook`): a hollow, sunlit funnel of billows that turns faster at its foot, a low cloud dragged round its base, and a soft shadow on the ground. Steps per Graphics setting: `devilSteps`. Dust-devil tracks earlier on the flats lead into this event.

**Storm front (planned).** The first storm forecast (`src/content/storms.json`). The forecast comes in on a drive, the team asks for the front photographed from height, and then Ginny must land at Percy before it arrives. Planned open rule: the same landed, between-missions gate as the dust devil, including holding the find until Ginny is landed between missions, unless playtest wants otherwise. Do not open it in flight or after the next chain mission has started. To build: a storm with an arrival time; a frame for the front; a final arrive shot at Percy before the front; and, when it hits, panel charge dropping, plus wind and dust if Ginny is still out.

### Shot conditions

| Condition | Meaning | Status |
| --- | --- | --- |
| `site` + `radius` | Within a horizontal radius of a named site, or of the rover: landings, samples, readings and photos with no subject (`"frame": "none"`). The onboard camera's zoom multiplies the radius of photos taken in the air, and the reach of framed ones (below). Past the plain radius the camera has to point at the site, with no ground in the way. The radius stays internal; no circle is drawn | Built |
| `minAgl` / `maxAgl` | Height band above the ground | Built |
| `minAltitude` | Lowest total altitude: height above the landing site, whatever the ground below does, so high ground counts. The board reads "Altitude 32 / 50 m ↑" and a refusal names the altitude. Scout Percy's path uses it | Built |
| `landed` | Taken on the ground after a clean landing; not from Percy's deck pad | Built |
| `frame` | Subject within 21° of the middle of the view (more for a big subject close up: up to half its angular radius outside), judged as it looks on screen, so zooming in narrows it. Air photos with a site frame that site by default (`"frame": "none"` turns it off, for walls shot at set heights); `"rover"` frames Percy. The site's subject point is `subjectHeight` above its ground (default `missionTuning.subjectHeight`) | Built |
| reach, close-up or whole | A framed picture has **no zone to stand in**. It counts from anywhere the subject is in frame, in sight (the ground does not rise across the line to it) and within reach: `missionTuning.reachMetres` base + per-size × the subject's size (`siteSize` in `src/config/sites.ts`; Percy 3 m), or the shot's `maxRange`, times the zoom (`zoomReachScale` in `src/game/zoom.ts`): a 10 m picture counts from 40 m at the Telephoto element's 4× and from 80 m at Camera II's 8×. Close up (within 4 m + its size, times the zoom) or far enough back to fit it all in (1.07 × its size × the zoom) both count; `"whole": true` takes only the latter (the pedestal crater, the rock tower cap, the first skylight). A picture of Percy with a `site` and `radius` (Percy on the ramp) needs Percy within that radius of the site | Built |
| `part` | A part of the big crater's edge in the middle of the picture, anywhere round the crater: `cliff`, `talus` (the steep rubble under it) or `slope` (the gentler lower slope down to the floor). `craterPartAt` in `src/game/map.ts` tells them apart. Needs `maxRange`, measured along the line of sight and multiplied by the zoom; takes no `site` or `frame`. The viewfinder names the part it is on and how far off it is, and the map shades the whole crater | Built |
| `standOff` | With a framed site: the camera stays at least this far from the centre of every solid rock at the site (Ventifacts, 5 m) | Built |
| `overhead` | With a frame, looking down at least 50° | Built |
| `arrive` | No picture: landing inside the radius completes the shot, no file. The landing place is a visible hill, pad, ledge or shelf | Built |
| `reach` / `charge` / `install` | A step with no picture and no landing, done the moment it holds: climb to a height, the pack at a fraction, an upgrade fitted. Only a label besides | Built |
| `listen` | With `arrive` and a site: landing there is not enough. She sits there with the rotors stopped for `toneTuning.listenSeconds` (8 real seconds), which starts over if they turn. The board reads "Stop rotors", then "Listening 5 s" | Built |
| `ground` | With `arrive`: the landing must be on the ground, not Percy's pad | Built |
| `climb` | With `arrive`: the flight that ends in the landing must first reach this height (`peakAgl`, reset on the ground). With no site it lands anywhere | Built |
| `roverWorking` | Percy is at a science stop with its arm on a rock | Built |
| `roverDriving` | A picture of Percy while rolling, or after reaching the specified `arrivalStop` if the crossing was missed | Built |
| `orLanded` | An air photo that also counts taken on the ground | Built |
| `fromPad` | A landed picture that also counts sitting on Percy's deck pad (other landed shots refuse the pad: "Hop down off Percy's pad"). A mission of only these needs no flight (Check on Percy) | Built |
| `sample` | Inside the sample radius, landed (or, with the drill, hovering with her feet under `missionTuning.sampleReachAgl`, 0.6 m): **F** slides Ginny's telescoping side arm out to the ground: the Sample scoop takes only loose or soft material (grains, pebbles, sediment); rock and ice need the Drill sampler. No file. Carried until the hand-over on Percy's pad. Analysis runs `missionTuning.analysisRealSeconds` (30 s real time). The sample adds a unit of its `material` to the store. Refused with full hands or without the tool. With `anyPatch`, any deposit of the sample's material counts, wherever it is; the shot's site is the patch the briefing and the markers point at. Without it the sample is about the place: the crater floor, the inverted channel, the mesa, the canyon alcove and the narrows. F on another material takes that deposit's sample ([resources.md](resources.md)). Hand-over is automatic; pickup shows the resource picture | Built |
| `instrument` | A reading instead of a photo, taken with P (file is a "reading"). Needs the instrument. Spectrometer readings are `landed`; radar passes are flown | Built |
| `night` | Sun at or below the horizon. Ordinary photos are allowed at night too | Built |
| `light` | Landing light fitted and switched on (L) | Built |
| `side` | With `"frame": "rover"`: which side of Percy the camera stands on, relative to its heading: `front`, `front-left`, `left`, `rear-left`, `rear`, `rear-right`, `right`, `front-right`, each ±35° (`framing.sideHalfAngle`). It judges where the camera is, not where it looks; directly over Percy (within 1.5 m) is no side. The board's readout says "Go to front left". Rescues use it for their set views | Built |
| `"frame": "dust-devil"` | The dust devil in the picture while it lasts (reach, close-up or whole as usual; size 20 m, framed 25 m up). Refused once it has broken up | Built |

### Night and cold

- At night the ground is dark and photos come out black without the **landing light** (L toggles it once fitted; it lights the ground ahead and below). Below about -4° sun a picture without it keeps only faint starlight; with it, the lit middle of the frame shows. Flying at night is allowed; nothing charges until sunrise.
- Parked at night the pack stays warm with no battery drain. The panel still charges only after sunrise.
- Parked on Percy's pad, Percy's RTG tops Ginny up (`percyChargeWatts`), day or night. Night missions are waited for on the fast clock: the sleep prompt only offers the morning.

## Playtime budget

Allow about four real hours for the 52 chain missions. This is a planning estimate with long waits skipped. It includes reading, searches, flight, installation, charging and retries. The rescue is included in the canyon. A missed dust devil does not extend the chain.

| Area | Chain missions | Actions | Minutes |
| --- | ---: | ---: | ---: |
| Pad and flats | 13 | 16 | 33 |
| The hills | 2 | 4 | 12 |
| The crater | 4 | 6 | 20 |
| The lake shore and the mesa | 7 | 10 | 30 |
| The canyon | 11 | 22 | 55 |
| The hot springs | 5 | 7 | 20 |
| The lava tube | 6 | 10 | 25 |
| Foothills and the volcano | 4 | 8 | 40 |
| **Total** | **52** | **83** | **235** |

Each action is a photo, reading, sample or landing in the checklist. Short tutorials average about 2½ minutes per mission. The canyon budget allows five minutes per job including the rescue, and the final four average ten minutes for staged climbs and the ending. Headless tests skip travel and deliberately wait through photo opportunities, so their sol count is not a playtime measurement.

**Insight rule:** Insight from missions up through an area pays for the tools the next area needs. Early parts cost little and several need only Insight, so early Insight has somewhere to go. Each sample tool (scoop, then drill) stays affordable when first needed. Softlock guard: arriving anywhere with 0 Insight and an empty store, the player can still afford that area's tools from nearby deposits (first analyses pay 10 Insight each) plus missions that do not need them. Tool upgrades are scoop, drill, spectrometer, landing light, ground radar. `content.test.ts` checks the new Insight and upgrade costs.

## Landing pad (stop 0)

Percy is parked beside the landing pad, and Ginny starts on the ground next to it ([percy.md](percy.md#deck-pad)). Teaches the camera, a short hop, a landing on a nearby hill, then a landing on Percy's pad.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Check on Percy | `test-flight` | Capability | Percy in the picture from where Ginny sits (`fromPad` also allows the deck pad). **No flight.** The file sends where she sits | | 3 |
| First hop | `five-metre-hop` | Capability | Two steps: climb to 5 m (`reach`), then land on the ground (`ground`: Percy's pad does not count) | Check on Percy | 2 |
| Land on the hill | `first-hop` | Capability | Land anywhere on the nearest hill's flat top (9 m radius), using Percy as a landmark | First hop | 4 |
| Percy's Pad | `land-on-pad` | Capability | Land on Percy's deck pad, then charge to 90% (`charge`). Percy sets off for the flats after it | Land on the hill | 5 |
| Ventifacts | `ventifacts` | Science | The biggest cluster of wind-cut rocks near Percy's drive, in the picture from within 10 m and at least 5 m from the rocks | Percy's Pad | 8 |
| Dust-devil tracks | `dust-devil-tracks` | Science | Two tracks at least 50 m apart, each from at least 20 m up and within 35 m of it (so almost overhead). The briefing locates the first; the second is described relative to the first. Leads into the later dust devil | Ventifacts | 10 |
| Spare cell | `backup-cell` | Capability, upgrade | Workshop tutorial: land on Percy's pad, E, fit the Backup cell (`install`). A spare cell Percy carried from Earth. Insight only, no reward | Dust-devil tracks | 0 |
| Basalt sand | `basalt-sand` | Resource, upgrade | The first sample: buy the scoop, land on a patch of black rocks (the briefing gives the nearest; any will do) and scoop it, then let Percy's arm collect it | Spare cell, Sample scoop | 12 |

The pad pays for the Backup cell and the Sample scoop ([upgrades.md](upgrades.md)).

## The flats (stop 1)

About 370 m north-west of the pad, beside a hummock. A little further on Percy stops short of the butte for the scout. The float rock and pedestal crater lie well east of the drive on toward the hills. Teaches finding a patch from the briefing, the first sample, and the first workshop material.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Spherule patch | `spherule-patch` | Story, resource | Scoop the black beads beside the hummock, or any other patch of them. Briefing: look, place, and that the glass is also workshop stock. Analysis: impact glass from the big crater to the west | Basalt sand, Sample scoop | 20 |
| Scout Percy's path | `route-bend` | Percy, science | **Scout.** Percy stops short of the butte (find `route-split`, an event on the drive), while both ways round it are open, and stays there until this is done. Photograph the south side (the fracture pavement), then the north side (clear), each from a total altitude of at least 50 m (`minAltitude`). Percy then goes north | Spherule patch, find `route-split` | 22 |
| Float rock | `float-rock` | Story | The lone dark boulder, unlike the local rock, from within 10 m, landed or in the air. Too hard for the scoop | Scout Percy's path | 18 |
| Pedestal crater | `pedestal-crater` | Science | Whole crater from 50 m above | Float rock | 16 |
| Secondary chain | `secondary-chain` | Story, science | Two chain craters. Briefing locates the first; the second relative to the first. Far one is past stock radio range: recharge out there | Pedestal crater | 28 |

## The hills

Teaches landing on high ground. First water evidence.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Rounded pebbles | `rounded-pebbles` | Story, resource | Opened by Percy's find of rounded pebbles cemented in the rock: loose ones from the same bed collect at the foot of the hill beside Percy's track. Percy drives past them and waits 45% of the way to the crater rim. Photograph the patch from within 10 m, then scoop from any patch. Analysis: river-rounded | Secondary chain, find `pebbles` | 30 |
| Scout Percy's path | `route-bend` | Percy, science | **Scout.** Percy waits east of the butte and cannot see round it. Photograph the south side (the fracture pavement), then the north side (clear), each from at least 50 m up. Percy then goes north | Rounded pebbles | 22 |
| Boulder tracks | `boulder-tracks` | Science | One picture of the dark furrow a boulder cut down the steep north side of the south-west hill, with the boulder at the bottom | Rounded pebbles | 12 |

The boulder track (`boulderTrack` in `src/config/sites.ts`) is a dark trench in the ground colour, the stones it threw out along both sides, and a solid boulder where it stopped.

## The crater rim

Teaches descending into a bowl, climbing out, and holding a height. Percy parks on the lip. The briefings recommend staying in the crater until the job is done: charge in the sun on the floor. The wall is in stock radio range of Percy, the floor is not.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Wall strata | `wall-strata` | Science | The crater's cliff, talus slope and lower slope from within 10 m each, in any order and anywhere round the crater. Right below Percy is closest, and the photos send from there. The team holds off naming the layers until the lake shore | Boulder tracks | 28 |
| Hematite nodules | `hematite-nodules` | Resource, upgrade | Scoop the grey nodules on the floor. Its Insight alone pays for the Drill sampler | Wall strata, Sample scoop | 30 |
| Crater floor | `quarry-floor` | Story, resource | Land on the floor's east side, drill, charge in the sun, climb out. Analysis: thin mud layers that settle only in still water. Also the clay teaching sample | Hematite nodules, Drill sampler | 45 |
| Lobate ejecta | `lobate-ejecta` | Science | One overhead shot of the south-east ejecta lobes | Crater floor | 16 |
| Dust devil | `dust-devil` | Science, capability | **Urgent, fleeting.** Two pictures before it breaks up: the whole column, then close in, under 15 m up. Fierce wind; the core destroys Ginny | Find `dust-devil`; Ginny landed, next mission not started | 24 |

## The lake shore

Teaches the spectrometer and telling two benches apart.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Two benches | `two-benches` | Story, science | Spectrometer readings on the lower and upper benches. Clay below, carbonate above. A lake once filled the basin; the crater's floor was its deep bed | Lobate ejecta, Spectrometer | 45 |
| Carbonate vein | `carbonate-vein` | Science | Opened by Percy's find. Two close photos of the pale vein | Two benches, find `carbonate-vein` | 22 |
| Carbonate sample | `carbonate-sample` | Resource | Drill the upper-bench carbonate for Camera II | Carbonate vein, Drill sampler | 16 |
| Ripple wavelength | `ripples` | Science, resource | One low shot of the ripples in the dunes, then scoop the dark ripple sand. Magnetite for the charge gear | Carbonate sample, Sample scoop | 24 |
| Inverted channel | `inverted-channel` | Science | Land on the ridge, drill the cemented capping rock | Ripples, Drill sampler | 28 |

## The mesa

A set-piece photo, and a tight landing on a mesa top.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Foresets | `foresets` | Story, science | The delta beds from a set height and heading | Inverted channel | 36 |
| Mesa mudstone | `butte-mudstone` | Story | Land on the mesa top, drill. Analysis: a weak organic signal that could still have come from meteorites | Foresets, Drill sampler | 45 |

## The canyon

The set piece. At least two flights through the canyon, charging on the sand bar at midday. Percy cannot see into the canyon, so files wait. Percy holds at the mouth or on the rim while Ginny flies the floor.

### Canyon mouth

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Canyon entrance | `the-gate` | Story, science | The layered walls from inside, 15–40 m above the floor. Fly back into sight of Percy to send | Mesa mudstone | 32 |
| The ramp | `stair-scout` | Percy | **Scout.** Foot, middle and top of the talus ramp, in order. Three places on one visible ramp | Canyon entrance | 28 |
| Canyon section | `canyon-section` | Story, science | Land on the sand bar, then the north wall at four heights. On a stock pack, charge at the rock tower's foot on the way | The ramp | 55 |
| Gypsum veins | `gypsum-veins` | Resource, upgrade | Drill a white vein on the floor of the canyon entrance | Canyon section, Drill sampler | 16 |
| The rock tower | `the-temple` | Science | Cap from overhead, then the foot from 3–15 m up | Gypsum veins | 28 |
| Wind ridges | `fin-yard` | Science | One picture of the yardangs, 10–30 m up | The rock tower | 14 |
| Percy on the ramp | `percy-stair` | Percy | Percy on the ramp while it climbs | Wind ridges | 18 |
| Stuck on the ramp | `stuck-stair` | Percy | **Urgent, rescue.** A wheel sinks half way up; Percy stops until this is done. Three pictures: front-left wheel from front left, from behind, and from up the slope ahead. Ginny may finish the current mission first. No Insight | Find `stuck-stair` | 0 |

### Canyon head

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Alcove organics | `alcove-organics` | Story | Land at the alcove, photograph inside with the light on, drill. Analysis: organics buried fast, better kept than meteorite material | Percy on the ramp, Landing light, Drill sampler | 60 |
| Night frost | `night-frost` | Science, capability | After dark, frost on the shaded floor, light on, land on the sand bar | Alcove organics, Landing light | 36 |
| Through the narrows | `narrows` | Story, science, resource | Entrance and dry fall from below, then scoop the plunge pool. Climb about 205 m to Percy. Analysis: waterfall sediments | Night frost | 55 |
| Meet Percy | `meet-percy` | Percy | Photograph Percy from the clearing among brown stones on the plateau. Percy waits there for the picture | Through the narrows | 18 |

## The hot springs

Long exposed flights; storms matter here.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Sinter texture | `sinter-texture` | Story, resource | Close-up landed, then drill. Analysis: hot-spring silica; on Earth this layering is built by microbial mats. Also the opal teaching sample | Meet Percy | 50 |
| The tone | `the-tone` | Story | Percy's microphone records a repeating tone. Listen at two clearings (`listen`), one among brown stones and the other among green. Strongest to the east, over a suspected lava tube | Sinter texture | 40 |
| Olivine sand | `olivine-sand` | Resource, upgrade | Scoop the dark sand between the flows | The tone | 16 |
| Two channels | `two-channels` | Science | Lava channel and the dry river side by side, from high up | Olivine sand | 24 |
| Polygonal ground | `polygons` | Science, capability | Radar pass over the polygons: shallow ice | Two channels, Ground radar | 32 |

## The lava tube

Flying inside the tube between skylights, charging in their light. The night mission.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Warm skylights | `warm-skylights` | Story, science | After dark, light on, photograph both skylights: they stay warm and breathe vapour | Polygonal ground, Landing light | 50 |
| First skylight | `first-light` | Science | The first skylight from its rim, overhead | Warm skylights | 18 |
| Ice patch | `dim-eye` | Story, resource | Descend through the second skylight, take a radar reading and drill the ice under intact rock at the ice patch. Analysis: ice with salts and traces of organics | First skylight, Ground radar, Drill sampler | 60 |
| The cave-in | `the-choke` | Story | Photograph the collapse and the flow marks. The tone carries on beyond; the tube drained from the volcano | Ice patch | 45 |
| Foothills scout | `foothills-scout` | Percy | **Scout.** Two shots of the a'a track. Briefing locates the first; the second relative to the first | The cave-in | 28 |
| Percy in the a'a | `percy-aa` | Percy | Percy crossing the flow field | Foothills scout | 18 |

## Foothills and the volcano

Percy parks on the relay ridge. The longest, hardest flying in the game.

| Mission | id | Purpose | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Side cone | `side-cone` | Capability | Land on a side cone's rim in the foothills | Percy in the a'a | 20 |
| The climb | `the-climb` | Story, capability | Land on each ledge in order: four ledges, then the summit rim. Sleep and charge between flights. Each ledge is a visible shelf | Side cone | 80 |
| Summit panorama | `summit-panorama` | Science | A panorama landed on the summit rim, sent through Percy's relay with the mast, or after descending with the stock radio | The climb | 36 |
| The source | `the-source` | Story | Descend into the summit vent following the tone. Arrival plays the ending | Summit panorama | — |

The tables list missions by area. `requires` in `src/content/missions.json` is that list linearized, so two missions never share a predecessor. Urgent missions (`dust-devil`, `stuck-stair`) sit off the chain and open on their finds.

## Built content

The chain follows `requires` in `missions.json`. Most missions hold Percy in their area until completion. The three photo rendezvous along the route hold Percy until the picture is taken. See [Percy](percy.md).

An older save resumes at its latest started chain job or the first outstanding job in the current area. Passed jobs count as complete without retroactive Insight. Urgent events keep their own timers.
