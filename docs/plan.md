# Ginny: plan

Updated Dec 26, 2026. Start at [README.md](README.md) for which doc covers what. This doc marks targets the code does not meet yet with **(target)**.

Ginny is a browser game. You fly a stretched Mars helicopter beside the rover Percy (Perseverance) on science missions across a dried lake, a canyon and volcanic ground, and piece together the planet's history. Physics are believable; time and distance are stretched.

## Pillars

- **Believable until the last minute.** Every finding fits current Mars science and imagery, and the clues lead the player to expect microbial life. Only the ending breaks this, on purpose. See [story.md](story.md).
- **Distance is limited by charge, not by caps.** Going fast is fun and allowed; it costs power.
- **Percy is a partner.** It drives where you can see it, finds things itself, and analyses what you bring back. It holds near the active mission so the player can use it as a landmark. See [percy.md](percy.md).
- **Collecting builds Ginny.** Upgrades use up materials as well as Insight: samples she brings back from missions and deposits across the map, and things Percy finds on its drive. Percy's store has limited slots. Upgrades help; only tools gate missions. See [upgrades.md](upgrades.md) and [resources.md](resources.md).
- **Get to the good places fast.** The start area is short. The canyon and the volcano get the time.

## Core loop

1. Read the current mission. One chain mission is on the board, with urgent events alongside it. The briefing says how to find the target.
2. Fly out, using the briefing, the rough compass, the map's search area, and Percy as a landmark. Photograph, sample or scan, land.
3. Land in radio range of Percy with the rotors stopped: files send. Samples are taken by Percy's arm on their own once Ginny is parked on the pad.
4. Insight is paid when the last file arrives, or when Percy's analysis comes back for sample missions. Insight follows how much science or information the mission gained.
5. Charge: a little over a minute on Percy's deck pad (its pad charger plugs in on its own), about three minutes on the panel. Ginny uses Percy only from that pad, and rides on it while Percy drives. The clock runs 30× awake, so charging, sending and Percy's drives pass in real minutes; sleep skips nights and long waits. Return to Percy for upgrades, panel cleaning and a save. Upgrades cost Insight and use up materials from Percy's store: samples Ginny brings back from missions and resource deposits, or what Percy finds on the drive (R shows the store anywhere). There is no reward for speed. A crash goes back to just before the last flight.

Files never send in flight, and the panel never charges while the rotors turn. This is deliberate: landing somewhere Percy can see you is the end of every mission, and the canyon's radio shadow depends on it.

Finding is part of the loop. No in-world mission circles. Details: [missions.md](missions.md#finding-the-target).

## Playtime target

| | Target |
| --- | --- |
| Whole path | About 4 h; one chain with six urgent events |
| Start area (pad and the flats) | About 30 min |
| Canyon | About 55 min, the largest share |
| Volcano climb and ending | About 30–45 min |

Per-area budgets are in [missions.md](missions.md#playtime-budget).

## Flight and power targets

These are what the next flight retune aims at. Numbers are starting values to tune, checked by tests in `src/game/flight.test.ts` and `power.test.ts`.

| | Now (code) | Target |
| --- | --- | --- |
| Top speed, early | About 19 m/s at full stick (37°), holding altitude. With power held too, as fast or faster, up to about 30 m/s with better rotors and Boost. Game drag on ground speed (`speedDrag`), no hard cap | **15–20 m/s** at full tilt, from added speed-dependent drag (a game term, not physical). No hard cap |
| Power with speed | Rotor draw × (1 + 0.2 × (speed / 19 m/s)³): about 1.1× hover at 11–12 m/s, 1.2× at 14 m/s, 1.7× flat out | Rises steeply: about 1.1× hover draw at 10–12 m/s cruise, about 1.7× flat out |
| Max assisted tilt | About 16° from a hover on the keyboard and 20° on a gamepad, growing to about 37° by 8 m/s in the direction she is moving (`hoverTiltShare`, `fullTiltSpeed`). With power held and speed built up she leans further, up to 60° (`dashTilt`), until what lift is left just holds her weight, so spare thrust turns into speed, not height (`dashLimit`). Holding power down always loses height. 37° is acos(1 / climbing thrust to weight), where that thrust holds altitude | About 32° |
| Thrust to weight | 1.25 climbing, 1.375 at 100% rotor to catch a fall | About 1.25 climbing |
| Starting pack | 10 Wh | 10 Wh |
| Hover on a full starting pack | About 107 s at 336 W | About 107 s |
| Range per charge, early | About 1.15 km at cruise; flat out about 1.2 km in about 64 s | About 1.15 km at cruise; flat out about the same distance in about 64 s |
| Range per charge, stacked packs and rotor parts | About 2.0 km with Extra battery pack and Efficient blades | About 2.0 km |
| Battery | Stock 10 Wh; Extra battery pack and Lithium-sulfur pack stack | Stock 10 Wh; Extra battery pack and Lithium-sulfur pack stack |

Other flight rules: gravity 3.72 m/s², air about 1% of Earth's, rotor speed lags the collective, ground effect near landing, hard or tilted landings crash. Assisted mode (default) levels and holds hover. Rotor limits: holding power down never passes 80%, no power input never passes 90% while level (leaning, it may work as hard as power up does, which holds her level at full tilt), and power up stops at 95% (`climbRotorMax`) until she is falling, when it opens to 100% to catch her. Letting go of power up in a climb lowers the rotor by how fast she is rising (`climbCutGain`), to about 58% at most (`climbCut`), so she floats on up and levels off over 2–3 s. How far full stick leans her depends on her speed that way, never on the power: pitch opens up with speed along her nose and roll with speed sideways, so flying fast forward does not make her roll further. Full stick alone holds height within a few metres (`tiltLiftAssist`, `tiltSinkGain`); power held as well gains a little while she speeds up. Let go of the stick, she levels in about 1 s from full, without swinging past level. Releasing Shift eases the descent target back toward hover at 1.5 m/s² (`assistedRecoverSlew`). Short taps keep Ginny descending between presses. Holding power down fully for `descentCutSeconds` (1.5 s) cuts the rotor until power down is released. The **auto-flare** starts below 10 m of clearance (`flareHeight`). It limits the descent target to about 5.6 m/s just below 10 m and 4 m/s at 5 m. Extra lift and faster rotor recovery build up to full strength by 6 m. The flare cannot restart a rotor held off with Shift, and a long drop needs an earlier release. Loads too heavy to hover at 90% raise that limit just enough to hold them up. The HUD shows, under the speed, energy per distance in Wh/km: what level flight at the current horizontal speed takes, so climbing and descending do not count (green from about 9 m/s, orange below about 6 m/s, judged against the best cruise for the fitted upgrades, `src/game/efficiency.ts`). Manual keeps inputs. Third-person camera by default, drone camera for photos.

**On a gamepad** assisted flight is more direct (`direct` in `src/game/flight.ts`). Levelling, holding height and ground effect are the same as on the keyboard, and so is tilt, apart from starting at 20°. A stick held halfway leans her about a fifth as far as full stick. R2 part of the way holds the rotor part of the way between 90% and 95%. Only L2 held all the way down cuts the rotor (after 1.5 s); on less it never turns slower than 60%. L2 part of the way holds a steady descent, up to 14 m/s times the square of how far it is pressed: under about 60% is a safe landing on stock legs. The auto-flare is weaker and starts at 10 m (`directFlare`, `directFlareLift`, `directFlareHeight`), so letting go of L2 low and fast saves her only with some room; R2 catches her sooner.

## Dust storms

Rare weather, one to three in a playthrough. Rules in `src/game/storm.ts`, numbers and looks in `src/config/storm.ts`.

- **When.** Only once Percy has reached stop 2 (the hills), so never at the pad or the flats. The first comes 25–45 min of waking play after that, the next 100–130 min after the last, at most three. They come up between 07:30 and 15:00, never during an urgent event or the last mission; one that is due waits. Sleep does not count toward the wait, and none start while Ginny sleeps. The first to pass from the hills on opens the rescue Dusty cameras, once a game.
- **Course.** A bank of dust shows on the horizon 120 s out, with only word of higher wind activity, the same line a gusty spell gets. Ginny counts as in the storm 7 s before the foot of the front reaches her (`arriveSeconds`), when its dust is already all round. The storm warning (a card saying which way it comes from, a klaxon) goes up a minute before that, and wakes Ginny from any sleep. It rolls in with gusts that come closer together and harder, the air thickening for the last 40 s or so, and the wind builds over about half a minute as the front passes. It blows for 90 s, the clearing included, then moves off downwind in sight for 100 s, with gusts further and further apart for the first 80 s; by then the air is clear, Ginny can fly and Percy drives. It is a function of the game clock: a reload lands in the same storm, and a crash rewinds it with everything else.
- **Flying.** The wind pushes harder than Ginny can lean against, throws the stick about, and lifts and drops her. Low down it is weaker, and behind a ridge, a wall, a boulder or Percy it is much weaker, so shelter is where a late landing is possible. The tail fin and gust damper help only a little.
- **Parked.** She is safe anywhere. In the open the storm lays about 35% dust on the panel; behind shelter very little. The panel gets a tenth of the sun, Percy stops from the warning until it is over, and no sleep is offered in that time.
- **Look.** The cloud (`src/scene/stormCloud.ts`) is a volume of dust marched through for every direction into one small picture of the sky, half of it each frame in a chessboard of squares, smoothed from frame to frame, so turning the camera costs nothing and photos see it too. Its size is per Graphics setting (`stormWidth`, `stormHeight`). Near the camera, ragged clouds and sand stream past (`src/scene/blownDust.ts`), always overtaking Ginny (`dustSpeed`), and sand snakes over the ground (`src/scene/dustNodes.ts`). Inside it is dark, and the sun cannot be seen (`src/scene/stormSky.ts`). Ginny and Percy get covered in dust while it blows; it stays on for 2 min after the air clears, then wears off in patches over 8 min (`stormCoat`, `src/scene/dustCoat.ts`). That coat is only for the eye: the panel's own dust stays until Percy cleans it. The rotors throw theirs off as they turn.
- **Landing marks.** A storm overhead wipes out Ginny's footprints.
- Sandbox: Menu → Call a dust storm.

**Breeze** (`windTuning`): it moves dust and is heard, and does not push Ginny. Only big gusts, storms, the dust devil and the tube's rising air do.

**Big gusts** (`src/game/gusts.ts`, tuning `gustTuning` in `src/config/wind.ts`): they come in gusty spells of 5–10 real minutes, one gust every 70 s or so (about 35–110 s apart), with 23–34 quiet minutes between spells. A notice says so as a spell begins. Each gust lasts 5–16 s, shoves Ginny, less than she can hold against, lifts dust into the air and sweeps a little over the ground, less on steep sides and only near the camera (`stormLook.groundReach`). None blow while the player sleeps (`src/scene/air.ts`). Round a storm its own gusts take over: about 35 s apart far off, 16 s apart next to it. The dust devil brings its own too (`gustTuning.devil`): 4–9 s long, shifting up to 45° either way of the breeze, about 13 s apart within a few hundred metres of it and 26 s apart further off, dying away over the minute after it breaks up. They are a function of the game clock too.

## Tech

| Area | Choice |
| --- | --- |
| App | Vite, React, TypeScript |
| 3D | react three fiber, drei, three.js WebGPU with WebGL fallback |
| Lighting | Per-pixel Mars sky (dust glow, blue sunset halo, long twilight, stars, and the Milky Way: a NASA survey picture in `src/scene/milkyWay.ts` under about 100,000 faint stars in `src/scene/starDust.ts`; a zoom adds finer dust lanes and more stars, `src/scene/deepStars.ts`) shared by the dome, the haze and the environment light; sunlight dimmed and reddened by air mass; highlight roll-off. At night the onboard camera names the stars, star clusters and planets and draws the constellations (`src/scene/starChart.ts`). Palette in `src/config/skyPalette.ts`, the rest in `src/config/graphics.ts` |
| Moons and planets | Phobos, Deimos, Earth (with its Moon), Venus, Jupiter and Saturn, placed by the game clock (`src/config/skyBodies.ts`, `src/game/skyBodies.ts`, drawn in `src/scene/skyBodies.ts`). The moons keep their real heights and speeds: Phobos rises in the west, crosses in about 8 real minutes and goes dark in Mars' shadow around midnight. Its orbit is tilted 13.2°, which is not real, so that it crosses the sun every few sols; it then shows as a dark shape on the disc. Earth and Venus are evening stars throughout. Moons are lit rocks drawn larger than life, like the sun; the onboard camera names what it points at. The stars are the real ones as Jezero sees them, on the same latitude and axis as the sun: north is near Deneb, not Polaris. They are turned to another season than the sun's (`sunAmongStars`), which is not real, so that one night shows the middle of the Milky Way, then the Pleiades and Orion; the planets stand up to 35° off their constellations |
| Meteors | At night, one every 7 s or so across the sky, about every 40 s in view for someone looking up. Most are quick and faint. Larger ones burn longer and brighter, leaving a faint glow. Some flash and shed pieces that fall behind along the same line. A function of the game clock, and none while Ginny sleeps (`src/config/meteors.ts`, `src/game/meteors.ts`, drawn in `src/scene/meteors.ts`) |
| Loading screen | Markup in `index.html`, up before the code arrives. It opens the game once every step in `src/state/loading.ts` has reported in: models, collision, ground and rocks out to the haze, then a look all the way round, so nothing is compiled or uploaded on the player's first turn, and a few smooth frames. Shaders are built in the background until it opens (`src/scene/backgroundCompile.ts`), or they would hold up the opening scene's video. The ground and rock workers start before React does (`startGround` in `src/scene/spawn.ts`), with extra rock workers until the game opens (`rockWorkers`). The bar goes by time, not by steps, since building the scene holds the page still for most of the wait: it runs evenly over what the last load here took, or a guess from a quick speed test, and corrects itself once the scene is built (`src/scene/loadingBar.ts`). No game time passes behind it. A new game waits there for a click on Begin, since browsers allow no sound before one |
| Opening scene | A new game opens on the skycrane lowering Percy, cutting the bridles and flying off. Percy then swings Ginny down from its belly, drops Ginny on the pad and backs away to its parked spot, while the camera pulls back to the chase view, so play starts with no cut; about 24 s in all. The picture is 16 by 9 with black bars, which slide away as the camera pulls back. The first 16 s, up to the cut to Ginny under Percy, are a video (`src/assets/landing.mp4`) that plays while the game loads: Begin shows once it can run through, and building the scene waits for it to start (`src/boot.ts`, `src/scene/openingVideo.ts`). Not loaded by the cut, it goes round its last view until it is. The scene behind it is drawn only as fast as the graphics card keeps up, and not at all once ready until a second before the cut, or the cut would freeze while the card caught up (`src/scene/behindVideo.ts`). If the video cannot play, the game loads first and draws the whole scene itself. After changing anything the video shows, run `node scripts/record-landing.mjs` with the dev server up. Enter, Space or Esc skips it once the game is loaded (✕ or Options on a gamepad), through a short dark. The clock and the HUD wait for it; the wind and the music come in at the cut. A saved game never shows it or fetches its model. Motion in `src/game/landing.ts`, timing and camera shots in `src/config/landing.ts`, drawn by `src/scene/Landing.tsx` and `src/scene/skycrane.ts`. The arm that sets Ginny down is part of Percy, and stays folded under its belly for the rest of the game (`src/scene/deployArm.ts`) |
| Landing marks | Where Ginny has stood on open ground, four footprints and a patch swept by the rotors stay behind: the last 40, the nearest 8 drawn, in the ground's own shader (`src/scene/landingMarkNodes.ts`). They are part of the flight record (`src/game/flightRecord.ts`), which adds up flights, time, distance and bests for Menu · Flight record. Saved; a crash rewinds it |
| Settings | Menu · Settings: sound, graphics, fullscreen, frame rate, camera speed, inverted look and gamepad vibration (`src/state/preferences.ts`, `src/config/rumble.ts`), kept in the browser apart from the save. The frame rate shows from the start only in development |
| Pausing | Only the menu pauses. It opens on its own if the tab is left or the gamepad is lost in mid-flight (`src/scene/autoPause.ts`) |
| State and saves | Zustand, saved in the browser |
| Flight | Custom fixed-timestep model, pure TypeScript in `src/game` |
| Collision | Terrain height sampling, plus obstacle shapes for rocks and the rover |
| Content | Missions and upgrades as JSON in `src/content` |
| Tuning | Config files in `src/config`; Leva panel; Vitest |
| Sound and music | Sound is synthesized with Web Audio, levels in `src/config/sound.ts`. The music is five songs by Scott Buckley (CC-BY 4.0, so the credit in the menu and on the end card has to stay), streamed from `public/music`: the list and levels in `src/config/songs.ts`, the order and silences in `src/audio/playlist.ts`, played by `src/audio/songs.ts`. Pausing during a song shows its title and artist in the corner (`src/scene/NowPlaying.tsx`); nothing pops up in flight. When it plays is in [story.md](story.md#music). |
| Controls | Keyboard and gamepad (see the root README) |
| Deploy | Pushes to `main` go to GitHub Pages |

Terrain: a painted heightmap for the large shapes, noise for detail, chunks at several levels of detail, instanced rocks, materials by slope and height. Performance: 60 fps at 1080p on a mid-range desktop. The Graphics menu defaults to Performance. Quality adds long terrain shadows, bloom and ambient occlusion, and supports higher pixel densities. Both modes keep 4× anti-aliasing, rock shadows and the same nearby rocks, and give Ginny and Percy each a fine sun shadow map of their own (`src/scene/sunShadowNode.ts`). The many small meshes of Ginny and Percy are drawn together in a few calls (`src/scene/drawTogether.ts`). Performance shortens distant rock visibility and extends it again as the onboard camera zooms in.

## Assets

NASA's Perseverance and Ingenuity models, exported as GLB in metres, rotors separate, rover arm rigged, upgrades modelled in place and fitted by name (`scripts/generate-upgrades.py`). The skycrane is ours (`scripts/generate-skycrane.py`), since NASA publishes no model of it. NASA media rules: do not imply endorsement, remove insignia and logos, credit NASA/JPL-Caltech, check each file for third-party notices.

## Rules for agents

- Read this file, then only the doc for your task.
- Game rules (flight, power, radio, time, missions, rover schedule) stay in pure TypeScript in `src/game`, separate from rendering.
- Tuning numbers go in `src/config`, content in `src/content`, never in components.
- Use the latest stable libraries and check current documentation.
- When a change makes a doc wrong, fix the doc in the same change. Keep docs short; link, do not repeat.
- Stop when the piece works and list what needs playtesting. Commit after each working step.

## Status

**Built:** the opening landing and Ginny's deployment; flight model with both cameras and assisted/manual modes; NASA models with spinning rotors and attachment points; streamed terrain chunks and rocks for the south of the map at full detail; the whole layout ([map.md](map.md)) with cratered, ridged relief, a stepped canyon and a rough volcano, every mission site landable, and the lava tube as a roofed trench; sky and sun, with Ginny and Percy casting sun shadows onto the ground, rocks and each other; Mars lighting through the day (blue sunset halo, warm low sun, twilight, stars) with the Graphics setting; battery, solar, panel dust and cleaning, sols and a 30× clock that eases to 5× while Phobos crosses the sun, the sleep prompt; radio transfer; save points; 40 chain missions and six urgent events, one chain mission on the board at a time, Purpose instead of Required/Optional, with briefings resolved from the map; Percy's daily drive, scouted rough legs, finds (some of them materials) and science stops; the landing pad on its deck that Ginny rides on, which folds away while she is far off and fans out as she comes back (a Blender model, `scripts/generate-pad.py`); its pad charger, which rises from the hub, leans if she is off centre, and plugs into Ginny's belly; samples, automatic pad hand-over, and the lab; materials used up by upgrades, Percy's store with 16 slots, 156 resource deposits and illustrated pickup cards, and the Resources window (R); the spectrometer; the ground radar, which draws a live cross-section on low, slow flights and is read to follow buried ice and hollow ground ([missions.md](missions.md#ground-radar-surveys)); rotor wash, which blows dust off a boulder, the crater floor and Percy's cameras ([missions.md](missions.md#rotor-wash)); clips, recorded with V through the onboard camera ([missions.md](missions.md#clips)); the winch and its swinging cargo ([missions.md](missions.md#winch-and-cargo)); night and landing-light shots; a photo of Earth at dusk; the workshop with unique stacking upgrades; the pop-up map (M) with explored ground; drone camera zoom; tagging deposits (T) for waypoints on the compass and map, and the Multispectral filter; the Resource scanner (G), which sees only what is in line of sight; the Wh/km readout; the tone on Ginny's radio with its meter and listening stops; Percy's wheel tracks; Ginny's footprints; the flight record; the settings page; U to hide the readouts; the moons and planets; meteors at night; science team messages; the ending; wind; dust storms (below); audio; music, a third of the time; sandbox mode. A headless test plays every remaining mission to the ending (`src/game/playthrough.test.ts`).

**Next, in order:**
1. Tune the flight targets above, charge times, landing light and deck pad timing on stock and fully equipped flights.
2. Playtest the new mechanics: following the ice edge under 8 m/s on a keyboard, and the battery on Through the lava; the swing of the load, hooking the weather station again, and the climb out of the canyon with it; the probe in the skylights' warm air; filming the dust devil and Phobos; being thrown by the dust devil, and what she hits on the way; whether hovering low over the boulder explains itself.
3. Refine the tube interior, foothills rocks and resource art.
4. Playtest dust storms: how often they come, the one minute warning, the dark inside, the gusts, landing in one, and the dust on an open panel.
5. Playtest the tone: how loud it is against the music, on headphones and laptop speakers, and whether players turn to find it.
6. Playtest the December map rework: Percy's climb up the plateau's benches and onto the lava, the hops between the moved volcano ledges, the heights asked for in The river, layer by layer, tracing the deeper ice on the radar, and the frame rate and start-up time with the new rock layers and lava.
7. Playtest the opening scene: its length, the engines' loudness, whether flying starts straight after it with the mouse captured, and whether the video runs smoothly over the loading on weaker computers and in Safari and Firefox.
8. Playtest gamepad vibration on a DualSense and an Xbox controller, and how strong the footprints look at noon and at dusk.
9. Tutorial and credit polish.
