# Missions

Updated Dec 28, 2026. Rules and every mission, by area. Built missions are in `src/content/missions.json` (ids below), logic in `src/game/mission.ts`, site positions in `src/config/sites.ts`, urgent events in `src/config/urgent.ts`. Places: [map.md](map.md). What each finding means: [story.md](story.md). Rover schedule: [percy.md](percy.md). Materials: [resources.md](resources.md).

The board shows one chain mission at a time.

## Rules

- **One mission at a time.** The board shows the current chain mission. The next opens when that one completes, including when a sample is handed over. `requires` is a single chain, so only one non-urgent mission is available. Urgent missions may sit beside it. No accept step.
- **Every mission has a purpose.** Each mission advances the area's science question, gets Percy further or teaches the next tool.
- **Nothing is staged.** No feature is on the map only because a mission wants it, and nothing is photographed twice for the sake of two shots.
- The mission card shows the title (left out while the switch list above it is up, which already names the mission), **why**, optional **briefing** and **checklist**. The briefing stays visible during the mission. Height bands are added automatically. The current step shows a live reading, or every step left when they can be done in any order. That reading is the only place on the card that names a key or button, drawn as a key cap. The send step reads "Send to Percy". See [Writing for Ginny](copy.md#mission-copy) for what goes in each field.
- A chain or urgent mission that completes opens the **debrief window** in the middle of the screen (`src/scene/Debrief.tsx`, logic `src/game/debrief.ts`): Insight gained, materials added to Percy's store, the battery Ginny spent while the mission was on the board (Wh and % of the pack; `missionSpend` in the campaign, saved, rewound with the battery by a crash), one result combining what Percy found in any sample with the mission's **learned** line, its [field note](resources.md#field-notes) if it has one, any science-team message, and the upgrades it opened in the workshop. Debriefs queue until Ginny is on the ground with the rotors stopped; until then a small note says the mission is complete. The landing itself still counts at touchdown. Its button, Enter or Escape closes it; the clock keeps running. On close its Insight flies to the counter top left, which holds it back until then. The ending mission has no debrief.
- Finished missions go to the **mission log** (`src/scene/MissionLog.tsx`), a window opened with **K** or the button under the board; the clock keeps running. The latest is first. Each shows its why, what we learned (any analysis, then `learned`), its [field note](resources.md#field-notes) and the player's photos that counted for it. A fleeting event that ends before its shots are in also goes to the log, with its why only.
- **Updates are toasts.** The board, the HUD and the checklist show progress, so updates are few: Percy moving on or holding, new upgrades on offer, the first samples of a material, finds that open an urgent mission, saved photos used for a step and science-team messages between missions. Percy's other finds are not shown. Awards, mission analyses and messages tied to a completion go to the debrief window instead. Nothing the player clearly just did themselves (an upgrade bought, a sample handed over, one step of a mission) gets an update. Toasts stack bottom left (`updateTuning.visible`, 4) and fade after their reading time (`updateTuning`, 6–40 s); a click or X clears the oldest. A find that opens a mission stays until dismissed (× or X). There is no page of past updates. `log` in the campaign (saved) holds them for the toasts; `logNotice` files each new notice, and awards are filed read. A key press that did nothing ("Land first", "too far") gets a short **hint** bottom centre instead: it fades after a few seconds and is not logged.
- A mission has one or more **shots**, optionally **ordered**. Photos use the drone camera (C, then P; mouse tilts it). Similar repeats of the same kind of thing drop to one or two shots. Multi-shot stays when each picture is a different subject, a different height, or a clearly located second target.
- **Saved photos.** Every picture keeps a small record of how it was taken: camera pose and zoom, height, air, ground or pad, sun, and light. The save holds the latest 200 (`savedPhotoTuning`). Matching is in `src/game/savedPhoto.ts`. When an open shot can be taken now (only the next one if `ordered`) and a saved photo passes the shutter's own judge for it, it counts for the step on its own (`creditSavedPhotos`), exactly like a fresh picture, and the file queues as usual. An update names the mission and the step, and the ticked step reads "Used your photo from sol 3", with the gallery thumbnail. A sandbox jump forgets saved photos, so the missions it opens can be played again. A photo counts once per mission. Only shots of a fixed site can match, so a picture of any patch (`anyPatch`) cannot. A shot that needs Percy, the dust devil, a sample, a reading, an arrival, or any condition the matcher does not know never matches.
- Each picture becomes a file for Percy. Files start sending only once every picture for that mission is in. The link runs only on the ground with the rotors stopped, in radio range. The panel does not charge while the rotors turn either.
- A mission completes when all its files reach Percy, and, for sample missions, when Percy's **analysis** returns as well. Insight is paid then, the same however long it took: there is no reward for speed. Insight follows how much science or information the mission gained. Test pictures and hops pay about 2–10. A sample whose analysis names a finding pays more.
- **Available** when the previous mission in the chain is complete, any needed find has happened, and its upgrades are owned. Percy holds near the mission area while a chain mission with `percyHold` is active, so the player can use Percy as a landmark ([percy.md](percy.md)). Missions that need Percy driving set `percyHold` false. A mission with `holdAt` (a fraction of the leg toward the next stop, or a site id) and `minutes` (expected play time) has Percy drive on to that point, timed to arrive about when the mission should be done; an area's last mission holds at the next stop ([percy.md](percy.md#driving)). Briefing distances and directions measure from where Percy waits.
- **Sandbox: Menu · Go to a mission** jumps forwards or back to any mission, urgent ones included (`src/game/missionJump.ts`). The missions before it count as done, it and the ones after it start again, and Percy stands where it waits for that mission, or stuck where a rescue stops it. Ginny starts on Percy's pad, with every tool the mission needs fitted. Insight is paid for the missions passed and taken back for those opened again; the store is left alone. The jump is saved at once.
- Nothing waits on Earth. In the fiction, the team plans ahead, contingencies included, and uplinks while Percy drives. The light-time delay is never shown. The only planned waits are Percy's analyses of mission samples, which the player can sleep through while charging. Samples from outside missions are never analysed.

### Finding the target

When a target needs directions, the briefing says what the thing looks like, the rough direction and distance, and where it sits relative to nearby features. For a second target, the briefing says where it is relative to the first.

- **Lines in the sand**: the map covers the full length of each line. The board measures horizontal distance to the nearest point on the drawn curve. The camera checks distance in 3D to any visible part, including the ends.
- **No in-world mission circles.** Internal radii still decide "close enough" for a landing, sample or reading. The player sees the hill, pad, stain, rocks, wall or vein.
- **Compass.** The current dial stays. Mission distance rounds to the nearest 100 m above 300 m, the nearest 50 m from 50–300 m and the nearest 5 m from 25–50 m, and shows `<25 m` inside 25 m. The mission card uses the same steps. A mission pip points at the middle of the search area. Once Ginny is inside the search area, the pip hides. When the steps can be done in any order (`ordered` false), every step left has its own pip, distance and direction, to the nearest point of a line or stretch of the crater's edge. Those pips stay until she is within 25 m (`missionMarks`). The map shades every place left. A larger minimap can wait for playtest.
- **Map (M).** A shaded search area, larger than the true target. No mission circle and no centre pip. Search radius is derived from the shot radius and site size: at least 35 m, or the inner radius plus 25 m, or three times the inner radius, whichever is larger. Content may set `searchRadius`. A step that takes any patch of a material has no area, and no mark on the compass: finding one is the job, and the Resource scanner helps ([upgrades.md](upgrades.md#resource-scanner)).
- `{dist}` and `{dir}` stay, coarse as the shaded area: `<50 metres` inside 50 m.
- Every target has a readable look: terrain when the landform itself is obvious (hill, wall, ledge, crater, plunge pool, skylight) or drawn stains, rocks and veins (`siteStains` / `siteScatters` in `src/config/sites.ts`). The clusters of black blocks along Percy's track through the a'a are drawn, because the track does not read from cruise.
- Percy near the mission area is a landmark. Canyon floor missions use Percy at the mouth or on the rim: the walls hide the floor ([map.md](map.md#the-canyon)).
- Playtest: decide whether a late hint is needed if the player lingers in the search area. None is built yet.

### Discovering a material

For a step marked `anyPatch`, describe the texture, colour and landscape in the briefing. Give the player a way to spot the patch without a scanner. Keep mineral names for the findings report when the identity is still a mystery. In **Black sand**, Percy spots dark drifts on the flats. Ginny can scoop any of them. The lab identifies the grains as basalt.

| What Percy knows | What **G** shows |
| --- | --- |
| No observation or sample | The Long-range scanner paired with the Spectrometer flags unknown patches. Otherwise Ginny can still collect a visible patch with **F**. |
| A clue from the drive or an open patch mission | A faint neutral dotted circle, a tick, **Unknown deposit** and a grey compass ring while the scan lasts. The player can press **T** in the onboard camera to keep a waypoint. |
| A sample has been identified | The material name, a coloured circle and tick, and a compass ring while the scan lasts. The priority patch also appears on the map if known. |

A briefing gives the scanner a clue as soon as the mission opens, even if a photo or reading comes first. The clue lasts through delivery and analysis. A find with `noticed` in `src/content/finds.json` can give the same clue earlier. A find with `material` means Percy already collected a sample. Extra samples Ginny finds independently are identified on handover. Recognition survives spending or discarding the last unit.

A fixed-site step still has its usual directions. **The oldest mud** requires a core from the crater wall, so opening it does not highlight unrelated clay deposits. The lab result teaches the scanner to find clay.

### Urgent missions

Things that happen on Percy's drive and want Ginny now: Percy needs help, or something worth seeing will not last. Built: the rescues Stuck on the ramp and Dusty cameras, the fleeting Dust devil, A picture of home and Phobos crosses the sun, and the lasting A new crater. Planned: the storm front (below).

- **Fixed points, not random.** Each is an event at a set place on the drive (`urgentEvents` in `src/config/urgent.ts`), like Percy's finds. The exception is an event the weather or the sky brings (`conditionEvents` there), which opens wherever Percy is. Reaching it makes a find (`src/content/finds.json`), and the urgent mission lists that find in `finds`. Percy only drives inside the daytime drive window, so those events always fire by day.
- **Dust devil** opens only while Ginny is landed and has not started the next chain mission (a chain mission with shots in, or files still sending, has started; one merely on the board has not). Once open, it keeps its short life, even if she lifts off.
- If the dust-devil find happens while Ginny is in the air, or after the next chain mission has started, the find is kept and the mission stays locked until she is landed between missions. The devil's life starts when the mission opens, so a delayed open still gets the full short life. There is no clock before that open, so the mission is never opened in flight to beat a timer.
- **Stuck on the ramp** may open mid-mission, including in flight. Ginny can finish the current mission, then help. Percy stays stuck until the rescue is done.
- **Dusty cameras** opens when the first dust storm from the hills on has passed, once a game (`dustCameras` in `src/game/campaign.ts`). It may open mid-mission and in flight. Percy stops where it is, and stays until the rescue is done. If Percy is already stuck on the ramp or has its arm on a rock when the storm passes, that is finished first and the rescue opens after it (`StormState.dusted`, saved). No new storm starts while it is open.
- **A sleep wakes** when an urgent mission opens (`sleepStep`), so a fleeting event is not slept through. A held dust devil does not wake her: it is not on the board yet.
- **Rescues (Percy needs help)** have no timer: Percy waits. Percy stops at the event (`RoverState.stuck`) and does not drive until the rescue is complete; then `freeRover` lets it go. Rescues pay **no Insight** (Percy moving again is the reward) and never expire.
- **Fleeting events** have a short real timer: `lifeSols` of a few game hours (0.1 sol ≈ 2.4 h, about 5 real minutes at 30×), counted from when the mission opened. Unless every shot is in by then, they go to the Mission log. The card shows "Gone in …" only when the team could know the end (`endIsForeseen`: the crossing, Earth setting). The dust devil's card gives no time, because nobody could. Insight is the same however long the event took. Phobos crosses the sun and A picture of home end with the crossing and with Earth setting instead (`lifeEnds`), and a missed one comes back.
- **Lasting events** have no timer and pay Insight like a fleeting one. Percy is not stuck. The card says "No time limit."
- **A new crater** opens after a small meteorite lands near the volcano, once a game (`src/game/meteorite.ts`, `src/config/meteorite.ts`). It comes down at night while Percy is parked at stop 10 and Ginny is parked clear of the spot, and wakes her if she sleeps. The fireball burns for 8 real seconds and lights the ground, then comes a flash, a thump as late as sound on Mars makes it, and a dust cloud that drifts off over minutes. The mission opens a few seconds later. The climb needs its find, so it waits for the impact, not for the mission. Storms hold off while it falls. The crater and its dark streaks stay for the rest of the game.
- In the JSON: `"urgent": "rescue"`, `"fleeting"` or `"lasting"`. Each needs a find. A rescue pays 0 Insight, and a fleeting event needs `lifeSols`.

| Event | Kind | Where | Mission | Status |
| --- | --- | --- | --- | --- |
| Stuck on the ramp | Rescue | The ramp, about half way up | `stuck-on-the-ramp` | Built |
| Dusty cameras | Rescue | Wherever Percy is when the first storm has passed, from the hills on | `dusty-cameras` | Built |
| Dust devil | Fleeting | Drive from the crater toward the lake shore | `dust-devil` | Built |
| A picture of home | Fleeting | Anywhere, at dusk, once The view from the butte is done | `a-picture-of-home` | Built |
| Phobos crosses the sun | Fleeting | Anywhere, from the hot springs on (stop 8) | `phobos-crosses-the-sun` | Built |
| A new crater | Lasting | South-west of Percy at the foot of the volcano, at night | `a-new-crater` | Built |
| Storm front | Fleeting | Before the long exposed flights | `storm-front` | Planned |

**Dust devil** (`src/game/dustDevil.ts`, tuning `dustDevilTuning`). A column that forms near Percy when the mission opens (which may be after the find, if Ginny was in the air or on the next chain mission) and drifts across its track behind it over the mission's life, on an irregular, wandering path (`dustDevilTuning.wander`); it builds up and breaks up over the first and last 6%. It is a pure function of the clock and the mission's `availableAt`, so a reload or a sleep lands on the same devil. The job is one clip, from anywhere within 200 m with any part of the column in the middle of the picture.

- **Wind.** Up to `reach` (120 m) it adds a swirl with some inflow, peaking at 24 m/s at the core's edge, which pushes Ginny. While it is there, and for a minute after, big gusts come every 13 s or so near it and half as often far off, harder the closer she is ([plan.md](plan.md), Big gusts).
- **Shape.** The column leans far over the way it travels, upright at its foot and steepest half way up, and snakes a little (`devilLean`). The wind and the throw follow it.
- **The throw.** Flying into the column throws Ginny out (`throwFromDevil`, `dustDevilTuning.throw`): 75 m/s over the ground, four times her top speed, and upward, with a spin. It breaks nothing by itself. Hands off in assisted flight she slows down about 200 m away; hills and rocks on the way still crash her. Parked, she is left alone.
- **Finding it.** A pink mark on the compass points at its foot while it lasts, with a coarse distance (`devilMark`). The briefing says how far off and which way it is from Percy, worked out as the card is shown because both move (`{devil}`, `devilBriefing`).
- **Sound.** A gusty roar, from its side of the view, faint from about 150 m, level with the rotors at about 100 m and as loud as a dust storm beside the column (`soundTuning.devil`, `devilMix`). Being thrown is one great gust (`thrown`).
- **Its track.** It leaves a dark track like the ones in Lines in the sand, for good. Its line is fixed by the map (`src/game/devilPath.ts`), so the terrain's vertices carry it from the start, and the shader uncovers it as the devil goes (`freshTrack`, `src/scene/trackNodes.ts`). The map does not show it.
- **Look.** A volume of dust marched through for each pixel (`src/scene/dustDevilColumn.ts`, looks in `dustDevilLook`): a hollow, sunlit funnel of billows that turns faster at its foot, a low cloud dragged round its base, and a soft shadow on the ground. For speed it is drawn into a picture of its own at half the screen's size and laid over the scene, hidden by whatever is nearer. Per Graphics setting: `devilScale`, `devilSteps`.

**A picture of home** (`src/game/earthSky.ts` finds Earth's evenings, `src/game/earthMission.ts` runs the mission, tuning `src/config/earthPhoto.ts`). A photo of Earth as an evening star, and the player's first reason to point the camera at the night sky.

- **Opens** as Earth comes out, at about 18:35 with the sun 5° down, on the first evening after The view from the butte with Ginny landed. Landing later in the evening will do, with a real minute of Earth left. It may open in the middle of a chain mission, unlike the other fleeting events: the picture is taken from where Ginny stands. Not with a storm, a rescue or another fleeting event about.
- **Earth sets** into the dust at about 19:55, 5° up: nearly 3 real minutes in all.
- **Wakes Ginny.** Any sleep ends as it opens, and its card comes to the front of the board. No sleep is offered while Earth is up and the picture is not in.
- **Not urgent to look at.** The card, the list and the toast say "Tonight" in pale blue (`tag` in the JSON), and the card says "Until 19:55" in place of "Gone in …".
- **Missed**, it is locked again and opens the next evening, as often as it takes. Taken, it is done for good.

**Phobos crosses the sun** (`src/game/phobosSun.ts` finds the crossings, `src/game/phobosMission.ts` runs the mission, tuning `src/config/phobosSun.ts`). Phobos passes in front of the sun every few sols, round midday, and a clip of it is the job.

- **The orbit is tilted for this.** The game stays in one season, late northern summer with the sun 10° north, and there the real Phobos misses the sun by 17° or more. Its drawn orbit is tilted 13.2° (`tiltDeg`), which gives a good crossing about every two sols and never more than about four apart.
- **Which crossings.** The next one is worked out from the clock alone: the sun at least 15° up and Phobos passing within 0.75 of the sun's radius of its middle.
- **Opens** up to 8 real minutes before a crossing and at least 75 s before it, from stop 8 on, with Ginny landed between missions and no storm in the sky or coming. No storm comes up while it is on the board. The announcement gives the local time.
- **Missed**, it is locked again and opens for a later crossing, as often as it takes. Filmed, it is done for good.
- **The clock slows** from 30× to 5× over two seconds just before Phobos touches the sun, and speeds up again after (`wakingClockRate`), so the crossing lasts about 20 real seconds, some 13 of them well on the disc. Only while the mission is on the board and Ginny is awake.
- **Sleep.** The prompt offers "Sleep until just before the crossing". Every other sleep ends there too, about 20 real seconds before it (25 with the clock slowing).
- **On screen** Phobos is a dark, lumpy shape on the disc. The disc is dimmed under it so the glare does not hide it.

**Storm front (planned).** The first storm forecast (`src/content/storms.json`). The forecast comes in on a drive, the team asks for the front photographed from height, and then Ginny must land at Percy before it arrives. Planned open rule: the same landed, between-missions gate as the dust devil, including holding the find until Ginny is landed between missions, unless playtest wants otherwise. Do not open it in flight or after the next chain mission has started. To build: a storm with an arrival time; a frame for the front; a final arrive shot at Percy before the front; and, when it hits, panel charge dropping, plus wind and dust if Ginny is still out.

### Shot conditions

| Condition | Meaning | Status |
| --- | --- | --- |
| `site` + `radius` | Within a horizontal radius of a named site, or of the rover: landings, samples, readings and photos with no subject (`"frame": "none"`). The onboard camera's zoom multiplies the radius of photos taken in the air, and the reach of framed ones (below). Past the plain radius the camera has to point at the site, with no ground in the way. The radius stays internal; no circle is drawn | Built |
| `minAgl` / `maxAgl` | Height band above the ground | Built |
| `minAltitude` | Lowest total altitude: height above the landing site, whatever the ground below does, so high ground counts. The board reads "Altitude 32 / 50 m ↑" and a refusal names the altitude. Scout Percy's path uses it | Built |
| `landed` | Taken on the ground after a clean landing; not from Percy's deck pad | Built |
| `frame` | Subject within 21° of the middle of the view (more for a big subject close up: up to half its angular radius outside), judged as it looks on screen, so zooming in narrows it. Air photos with a site frame that site by default (`"frame": "none"` turns it off, for walls shot at set heights); `"rover"` frames Percy. The site's subject point is `subjectHeight` above its ground (default `missionTuning.subjectHeight`) | Built |
| reach, close-up or whole | A framed picture has **no zone to stand in**. It counts from anywhere the subject is in frame, in sight (the ground does not rise across the line to it) and within reach: `missionTuning.reachMetres` base + per-size × the subject's size (`siteSize` in `src/config/sites.ts`; Percy 3 m), or the shot's `maxRange`, times the zoom (`zoomReachScale` in `src/game/zoom.ts`): a 10 m picture counts from 40 m at the Telephoto lens's 4×. Close up (within 4 m + its size, times the zoom) or far enough back to fit it all in (1.07 × its size × the zoom) both count; `"whole": true` takes only the latter (the pedestal crater, the rock tower cap, the first skylight). A picture of Percy with a `site` and `radius` (Percy on the ramp) needs Percy within that radius of the site | Built |
| `part` | A part of the big crater's edge in the middle of the picture, anywhere round the crater: `cliff`, `talus` (the steep rubble under it) or `slope` (the gentler lower slope down to the floor). `craterPartAt` in `src/game/map.ts` tells them apart. Needs `maxRange`, measured along the line of sight and multiplied by the zoom; takes no `site` or `frame`. The viewfinder names the part it is on and how far off it is, and the map shades the whole crater | Built |
| `standOff` | With a framed site: the camera stays at least this far from the centre of every solid rock at the site | Built |
| `overhead` | With a frame, looking down at least 50° | Built |
| `arrive` | No picture: landing inside the radius completes the shot, no file. The landing place is a visible hill, pad, ledge or shelf | Built |
| `reach` / `charge` / `install` | A step with no picture and no landing, done the moment it holds: climb to a height, the pack at a fraction, an upgrade fitted. Only a label besides | Built |
| `listen` | With `arrive` and a site: landing there is not enough. She sits there with the rotors stopped for `toneTuning.listenSeconds` (8 real seconds), which starts over if they turn. The board reads "Stop rotors", then "Listening 5 s" | Built |
| `clear` | Dust blown away by hovering low inside `radius` and the height band (1.5–4.5 m unless the step sets its own), for `seconds` at full pace. At a site, or at `rover`. No file ([Rotor wash](#rotor-wash)) | Built |
| `top` | With `arrive` and a radius: takes a whole hilltop, whatever its shape. Only ground at least this many metres above the landing site counts, so the slopes do not | Built |
| `ground` | With `arrive`: the landing must be on the ground, not Percy's pad | Built |
| `climb` | With `arrive`: the flight that ends in the landing must first reach this height (`peakAgl`, reset on the ground). With no site it lands anywhere | Built |
| `roverWorking` | Percy is at a science stop with its arm on a rock | Built |
| `roverDriving` | A picture of Percy while rolling, or after reaching the specified `arrivalStop` if the crossing was missed | Built |
| `orLanded` | An air photo that also counts taken on the ground | Built |
| `fromPad` | A landed picture that also counts sitting on Percy's deck pad (other landed shots refuse the pad: "Hop down off Percy's pad"). A mission of only these needs no flight (Check on Percy) | Built |
| `sample` | Inside the sample radius, landed (or, with the drill, hovering with her feet under `missionTuning.sampleReachAgl`, 0.6 m): **F** slides Ginny's telescoping side arm out to the ground: the Sample scoop takes only loose or soft material (grains, pebbles, sediment); rock and ice need the Drill sampler. No file. Carried until the hand-over on Percy's pad. The analysis runs `missionTuning.analysisRealSeconds` (12.5 s real time), then workshop samples add a unit to the store. River pebbles and gypsum take no slot. Refused with full hands or without the tool. With `anyPatch`, any deposit of the sample's material counts, wherever it is, and the step has no `site`: the briefing says what to look for, never where. Until Ginny is on one the board reads "G" (scan), or "Find a patch" with no scanner. An air photo can be `anyPatch` too (pebbles, hematite, gypsum): it frames the nearest patch with samples left. Without it the sample is about the place: the crater floor, the inverted channel, the mesa, the canyon's shaded mud and the narrows. F on another material takes that deposit's sample ([resources.md](resources.md)). Hand-over is automatic; pickup shows the resource picture | Built |
| `instrument` | A reading instead of a photo, taken with P (file is a "reading"). Needs the instrument. Spectrometer readings are `landed`. The ground radar takes no key: its steps are surveys (`trace`) | Built |
| `trace` | With `"instrument": "radar"`: fly the ground radar along a buried line until `share` of its stations are read (below). Takes `minAgl` / `maxAgl`. Makes one file. P does nothing for it | Built |
| `night` | Sun at or below the horizon. Ordinary photos are allowed at night too | Built |
| `light` | Landing light fitted and switched on (L) | Built |
| `side` | With `"frame": "rover"`: which side of Percy the camera stands on, relative to its heading: `front`, `front-left`, `left`, `rear-left`, `rear`, `rear-right`, `right`, `front-right`, each ±35° (`framing.sideHalfAngle`). It judges where the camera is, not where it looks; directly over Percy (within 1.5 m) is no side. The board's readout says "Go to front left". Rescues use it for their set views | Built |
| `film` | A **clip** instead of a photo: the shot's picture, judged as usual but all the while the camera records (V), held for `seconds` without a break in one take. See Clips below. Needs a `frame` or a `part`, and `bytes` | Built |
| `"frame": "earth"` | Only with `landed`: Earth in the picture (21° as for `frame`), out, and no terrain in the way. It has no place or range | Built |
| `"frame": "phobos"` | Only with `film`: the camera on the sun (21° as for `frame`), no terrain or lava tube roof in the way, and Phobos on the disc. It has no place or range | Built |
| `"frame": "dust-devil"` | The dust devil in the picture while it lasts (reach, close-up or whole as usual; size 20 m; the part of the column between 25 and 150 m up that is nearest the middle of the picture). Refused once it has broken up | Built |

### Rotor wash

A "clear" step: Ginny hovers low and her downwash blows loose dust off something (`src/game/rotorWash.ts`, tuning `src/config/rotorWash.ts`).

- It gains while she is in the air inside the step's radius and height band, at full pace at the bottom of the band and 0.4 of it at the top. It never falls, and what is cleared stays cleared, through a save as well.
- There is no speed limit. The radius is a few metres, so she has to hover to stay in it, and moving round a boulder is the natural way to clear its foot.
- The board reads the distance, then "Hover lower", "Too low" or how much has gone, in percent.
- The cost is her own panel: below 3 m the same wash settles dust on it, as it always has.
- No file, nothing to send. The mission goes on with its next step: a picture of what was under the dust, or a drill core. A picture taken before the dust was gone does not count for it.
- The scene shows it: sand lies against the boulder's foot and over the crater floor until it is blown away (`src/scene/SiteDust.tsx`), and Percy's mast head is coated until it is clean (`src/scene/dustyMast.ts`).

| Where | Radius | Height band | Seconds at full pace |
| --- | --- | --- | --- |
| The black boulder | 6 m | 1.5–4.5 m | 10 |
| The oldest mud | 6 m | 1.5–4.5 m | 14 |
| Dusty cameras | 3.5 m from Percy's middle | 3–5.5 m, clear of the 2.2 m mast | 8 |

### Ground radar surveys

Rules in `src/game/radar.ts`, what is underground in `src/game/survey.ts`, surveys and tuning in `src/config/radar.ts`, the panel in `src/scene/RadarScope.tsx`.

- **It runs by itself** while it is fitted, Ginny is in the air within 45 m of a survey on the board, and not far above it. No key.
- **Two pictures share one depth scale.** The long one is the ground she has just flown over, running off to the left. The small one is the ground under her now, from 14 m to her left to 14 m to her right. Ice is a bright band, a hollow a black arch with bright edges. She steers by the small one: an edge drifts to the side it is on.
- **Too high, too low or too fast** and both turn to static, with the reason under them. The picture starts to break up at 8 m/s and is gone at 9 m/s (`radarTuning`).
- **Lost it?** Once some of a line is read, the panel says which way it went (left, right, ahead, behind) until it is back in the picture.
- **Stations** lie every 8–9 m along the line. Passing within a few metres of one, low and slow enough, reads it for good: `campaign.surveys` is saved, and a crash gives back only what that flight read. The board and the panel show the share, 100% when the step is done.
- **Marks.** Read stretches show as faint dashes on the ground while the step is open, and on the map (M) from then on. A hollow found is drawn whole on the map. The search area covers the whole survey.
- What is underground is one pure function of the place, so it never changes. From above, the lava tube shows where the map has it.

| Survey | Mission | What she follows |
| --- | --- | --- |
| `polygon-ice` | Cracked ground | The edge of a sheet of ice about 7.5 m down, all the way round (about 300 m), so it can be joined anywhere and flown either way. It wanders off the shape of the cracked ground |
| `tube-ice` | Under the skylights | About 60 m of the tube's floor. The ice is thickest at the patch she drills |
| `foothills-hollows` | Through the lava | Four hollow tubes of about 50 m, weaving across Percy's planned track, which is dashed on the ground meanwhile. Solid rock between them |

### Clips

- **V** (Create on a gamepad) starts and stops recording through the onboard camera (`src/scene/recording.ts`; rules `src/game/video.ts`, tuning `src/config/video.ts`). In the sandbox V is still the free fly camera from the chase view. A take ends by itself after 30 s, and when the onboard view goes: the chase view, the menu, a sleep, the workshop, a crash.
- A `film` step counts the seconds its subject is properly in the picture. A slip of up to half a second is forgiven; a longer one starts the count again, and so does stopping. The step files itself the moment it is met, and the camera may run on.
- The viewfinder shows a red REC light with the time, and "Held 3.2 / 6 s" or what is wrong. The board's readout does the same.
- P takes stills as always, also while recording. A still never counts for a `film` step, and no saved photo does.
- Clips go to the gallery with the photos, 640 pixels across at 15 pictures a second, with no sound. Where the browser cannot record, or has no room, the gallery keeps a still. The mission counts either way.

### Winch and cargo

The Winch (`winch-1`) lowers a load on a line of up to 12 m. The rules are in `src/game/winch.ts`, the swinging load in `src/game/winchLoad.ts`, the tuning in `src/config/winch.ts`.

- **Flying it.** **B** held pays the line out, let go winds it in; on a gamepad, ○ (B). No other key. The chase camera moves back and up to keep the load in the picture. Near the ground it pays out slowly by itself. The line only pulls; it is drawn as a rope held at both ends (`src/game/rope.ts`), slack when there is spare. The load lags behind Ginny, swings through and settles in about two to three seconds once she hovers still. Knocks make it swing or bounce and never drop it.
- **Loading.** Landed on Percy's pad with the rotors stopped for `winchRules.loadSeconds` (4 real seconds), Percy hangs on what the mission needs, all of a set at once. No key. Percy always has another.
- **Setting down.** The load has to stand inside the ring, nearly still, for the step's `seconds`. Then it unhooks by itself. Set markers and microphones stay where they are for good.
- **What she feels.** The load adds its weight and a little sideways pull. It never takes her thrust to weight below `minThrustToWeight` (1.1), so stock motors lift every load.
- **Warm air** (`src/game/updraft.ts`) rises from the skylights, strongest at night. It pushes Ginny and the probe about, and never more than full stick can hold.
- **A crash** puts the cargo back as it was at liftoff, hanging or standing.

| `winch` job | Meaning |
| --- | --- |
| `set` | Set the cargo down inside `radius` of the site |
| `probe` | Hold the probe below the rim, clear of the sides, for `seconds`. A slip under 2 s only pauses the count |
| `overnight` | The station has stood out through a night: it was set at least 3 hours before sunrise. She can sleep meanwhile |
| `collect` | Bring the bare hook to the station's hoop and it catches; the last step lands it on Percy's pad |

### Night and cold

- At night the ground is dark and it comes out black in photos without the **landing light** (L toggles it once fitted; it points straight down). Below about -4° sun the ground in a picture without it keeps only faint starlight; with it, the lit middle of the frame shows. The sky, with its stars, planets and moons, comes out as seen (`src/scene/photoShade.ts`); clips darken all of it. Flying at night is allowed; nothing charges until sunrise.
- Parked at night the pack stays warm with no battery drain. The panel still charges only after sunrise.
- Parked on Percy's pad, Percy's RTG tops Ginny up (`percyChargeWatts`), day or night. When the next step needs the night, the sleep prompt offers "until dark"; otherwise only the morning.

## Playtime budget

Allow about three and a half real hours for the 40 chain missions, with long waits skipped, plus whatever the player spends collecting. This is an estimate, not a measurement: headless tests skip travel.

**Insight rule:** Insight from missions up through an area pays for the tools the next area needs. Early parts cost little and several need only Insight, so early Insight has somewhere to go. Each sample tool (scoop, then drill) stays affordable when first needed. Softlock guard: arriving anywhere with 0 Insight and an empty store, the player can still afford that area's tools from nearby deposits (the first sample of each material pays 10 Insight) plus missions that do not need them. Tool upgrades are scoop, drill, spectrometer, winch, landing light, ground radar. `content.test.ts` checks the new Insight and upgrade costs.

## 0 · Landing site: get Ginny flying

Percy is parked beside the landing pad, and Ginny starts on the ground next to it ([percy.md](percy.md#deck-pad)). Camera, a hop, a landing on a hill, then a landing on Percy's pad. The first science mission investigates two dark lines in the sand. The pad pays for the Resource scanner and the Sample scoop.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| Check on Percy | `check-on-percy` | Photograph Percy |  | 3 |
| First hop | `first-hop` | Climb to 5 m; Land on the ground |  | 2 |
| Land on the hill | `land-on-the-hill` | Land anywhere on top of the hill |  | 4 |
| Percy's pad | `percys-pad` | Land on Percy's pad with at least 80% charge or charge to 80% after landing |  | 5 |
| Lines in the sand | `lines-in-the-sand` | Photograph both dark lines in any order, at least 20 m up and within 70 m of each line |  | 18 |
| Resource scanner | `resource-scanner` | Fit the Resource scanner |  | 0 |
| Black sand | `black-sand` | Scoop black grains from the flats. Percy identifies basalt sand | Sample scoop | 12 |

## 1 · The flats: What happened to this ground?

About 370 m north-west of the pad. Percy stops short of the butte until Ginny has scouted both ways round it, then finds rounded pebbles in a rock further on (find `pebbles`).

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| Scout Percy's path | `scout-percys-path` | South route and north route, in any order |  | 22 |
| Black beads | `black-beads` | Scoop black beads. Percy identifies impact glass | Sample scoop | 20 |
| The black boulder | `the-black-boulder` | Hover low to clear its foot; Photograph the boulder from within 10 m; Scoop up a dark scrap from any patch. Percy identifies meteoric iron | Sample scoop | 24 |
| Rounded pebbles | `rounded-pebbles` | Photograph any patch of tan stones from within 10 m and scoop some. Percy identifies river pebbles | Sample scoop, find `pebbles` | 30 |

## 2 · The hills: Did water ever flow here?

One climb: the butte is the highest ground for a kilometre, and from its top the canyon mouth shows. It sets up everything after it.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| The view from the butte | `the-view-from-the-butte` | Land on the summit; Photograph the canyon mouth |  | 30 |
| A picture of home | `a-picture-of-home` | **Tonight.** From the ground, Earth in the evening sky | find `earth-photo`, in the evening | 16 |
| Dusty cameras | `dusty-cameras` | **Urgent.** Hover over Percy's cameras; Photograph Percy from the front | find `dusty-cameras` | 0 |

## 3 · The crater: What is buried under the plain?

A descent into a bowl and a climb out. Percy parks on the lip; the wall is in stock radio range, most of the floor is not. The wall's briefing sends Ginny to the **crater bench** (`crater-bench`), a gentle spot on the lower slope about 110 m from Percy with the floor in view: the pictures send from there while she charges, and the nodules are the next job below. So she stays in the crater from the first picture until the nodules are aboard. She climbs out with them because the Drill sampler needs hematite, which is why the core comes last. The Drill sampler and then the Spectrometer are bought here.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| The crater wall | `the-crater-wall` | Cliff under the rim, talus slope and lower slope, from within 30 m each, in any order; then land on the crater bench (advice, not a step) |  | 30 |
| Martian blueberries | `martian-blueberries` | Photograph and scoop grey beads on the crater floor. Percy identifies hematite | Sample scoop | 30 |
| The oldest mud | `the-oldest-mud` | Hover low to clear the dust; Drill the bed at the foot of the wall; analysis: crater wall mudstone | Drill sampler | 45 |
| Dust devil | `dust-devil` | **Urgent.** A 6 s clip from within 200 m | find `dust-devil` | 24 |

## 4 · The lake shore: How deep was the lake?

The Shore hill, a tall layered remnant: clay at its foot, carbonate on its cap. Then the dunes.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| The lake's edge | `the-lakes-edge` | Take a reading at the foot and drill pale rock. Percy identifies carbonate | Spectrometer, Drill sampler, find `shore-carbonate` | 60 |
| Dark dunes | `dark-dunes` | Scoop sand from a dark ripple. Percy identifies magnetite | Sample scoop | 24 |

## 5 · The delta: Did the mud keep anything?

The Delta hill: tilted beds between level ones, then a core of the mudstone at its foot.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| The old delta | `the-old-delta` | Photograph the slanting beds; Drill the mudstone; analysis: delta mudstone | Drill sampler | 75 |

## 6 · The canyon: How long did the river run?

The set piece. At least two flights up the canyon, charging on the sand bar. Percy cannot see into it, so files wait until she flies out.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| The canyon mouth | `the-canyon-mouth` | Entrance walls |  | 32 |
| A way up | `a-way-up` | Marker on the ramp middle; Marker at the ramp top | Winch | 26 |
| The river, layer by layer | `the-river-layer-by-layer` | Land on the sand bar; Lowest beds (5–30 m); Middle beds (35–60 m); Top beds (70–110 m) |  | 55 |
| White veins | `white-veins` | Photograph and drill a white vein. Percy identifies gypsum | Drill sampler | 16 |
| The rock tower | `the-rock-tower` | Reading on the cap | Spectrometer | 30 |
| Percy on the ramp | `percy-on-the-ramp` | Percy on the ramp (8 s clip) |  | 18 |
| Stuck on the ramp | `stuck-on-the-ramp` | **Urgent.** Front-left wheel (6 s clip, up to 6 m); Rear view; Front view (10 m or higher) | find `stuck-stair` | 0 |

## 7 · Canyon head: What survived out of the sun?

From the shade at the narrows to the plunge pool, then 205 m up to Percy on the rim.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| Out of the sun | `out-of-the-sun` | Mud at the foot of the north wall, light on; Drill it; analysis: shaded mudstone | Landing light, Drill sampler | 60 |
| A night in the canyon | `a-night-in-the-canyon` | Set the weather station; Leave it out for the night; Hook the station again; Bring it to Percy | Winch | 36 |
| The dry waterfall | `the-dry-waterfall` | Narrows entrance; The dry fall from below; Scoop in the plunge pool; analysis: plunge pool sediment | Sample scoop | 55 |

## 8 · Hot springs: Where did the heat come from?

Long exposed flights; storms matter here.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| The hot springs | `the-hot-springs` | Photograph the largest mound and drill pale crust. Percy identifies opal | Drill sampler | 50 |
| The tone | `the-tone` | Listen among the brown stones; Listen among the green stones | find `the-tone` | 40 |
| Green sand | `green-sand` | Compare a spectrometer reading of the rock with green sand between lava flows | Spectrometer, Sample scoop | 20 |
| Cracked ground | `cracked-ground` | Follow the edge of the ice (radar, 3–20 m) | Ground radar | 32 |
| Phobos crosses the sun | `phobos-crosses-the-sun` | **Urgent.** From the ground, Phobos on the sun (6 s clip) | find `phobos-sun`, from stop 8 on | 30 |

## 9 · Lava tube: Could anything live down there now?

Flying inside the tube between skylights, charging in their light.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| Warm skylights | `warm-skylights` | Probe in the first skylight; Probe in the second skylight; Land by Percy (at night) | Winch, Landing light | 50 |
| Under the skylights | `under-the-skylights` | Map the bright band with radar from 1–9 m up and drill a pale patch. Percy identifies water ice | Ground radar, Drill sampler | 60 |
| The cave-in | `the-cave-in` | The cave-in |  | 45 |
| Three ears | `three-ears` | Microphone to the north; Microphone to the south; Microphone to the east | Winch | 40 |
| Through the lava | `through-the-lava` | Trace the hollows (radar, 3–15 m) | Ground radar | 28 |

## 10 · The volcano: Where is the sound coming from?

Percy parks on the relay ridge. The longest, hardest flying in the game.

| Mission | id | Steps | Needs | Insight |
| --- | --- | --- | --- | --- |
| Practice slope | `practice-slope` | Side cone rim |  | 20 |
| A new crater | `a-new-crater` | **Urgent.** Photograph the whole crater from above; Scoop up the piece of meteorite; analysis: pallasite | find `meteorite`, Sample scoop | 30 |
| The climb | `the-climb` | First ledge; Second ledge; Third ledge; Fourth ledge; Summit rim | find `meteorite` | 80 |
| The way we came | `the-way-we-came` | Panorama from the rim |  | 36 |
| The source | `the-source` | Into the vent |  | 0 |

Urgent missions (`dust-devil`, `stuck-on-the-ramp`, `dusty-cameras`, `a-picture-of-home`, `phobos-crosses-the-sun`, `a-new-crater`) sit off the chain and open on their finds.

## Built content

The chain follows `requires` in `missions.json`. Most missions hold Percy in their area until completion. The three photo rendezvous along the route hold Percy until the picture is taken. See [Percy](percy.md).

An older save resumes at its latest started chain job or the first outstanding job in the current area. Passed jobs count as complete without retroactive Insight. Urgent events keep their own timers. A mission that has gained a step since the save counts that step as done if everything it wanted then was already in.
