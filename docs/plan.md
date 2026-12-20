# Ginny: plan

Updated Dec 18, 2026. Start at [README.md](README.md) for which doc covers what.

Ginny is a browser game. You fly a stretched Mars helicopter beside the rover Percy (Perseverance) on science missions across a dried lake, a canyon and volcanic ground, and piece together the planet's history. Physics are believable; time and distance are stretched.

## Pillars

- **Believable until the last minute.** Every finding fits current Mars science and imagery, and the clues lead the player to expect microbial life. Only the ending breaks this, on purpose. See [story.md](story.md).
- **Distance is limited by charge, not by caps.** Going fast is fun and allowed; it costs power.
- **Percy is a partner.** It drives where you can see it, finds things itself, and analyses what you bring back. See [percy.md](percy.md).
- **Collecting builds Ginny.** Upgrades use up materials as well as Insight: samples she brings back from missions and deposits across the map, and things Percy finds on its drive. Percy's store has limited slots. Upgrades help; only tools gate missions. See [upgrades.md](upgrades.md).
- **Get to the good places fast.** The start area is short. The canyon and the volcano get the time.

## Core loop

1. Pick a mission on the board (no accept step).
2. Fly out, photograph, sample or scan the target, land.
3. Land in radio range of Percy with the rotors stopped: files send. Samples are handed over at Percy's arm.
4. Insight is paid when the last file arrives, or when Percy's analysis comes back for sample missions.
5. Charge: a minute or two on Percy's deck pad (its pad charger plugs in on its own), about five minutes on the panel. Ginny uses Percy only from that pad, and rides on it while Percy drives. The clock runs 20× awake, so charging, sending and Percy's drives pass in real minutes; sleep skips nights and long waits. Return to Percy for upgrades, panel cleaning and a save. Upgrades cost Insight and use up materials from Percy's store: samples Ginny brings back from missions and resource deposits, or what Percy finds on the drive (R shows the store anywhere). Extra Insight comes from optional missions; there is no reward for speed. A crash goes back to just before the last flight.

Files never send in flight, and the panel never charges while the rotors turn. This is deliberate: landing somewhere Percy can see you is the end of every mission, and the canyon's radio shadow depends on it.

## Playtime target

| | Target |
| --- | --- |
| Required path | About 3 h |
| Everything | About 4 h; missions can be added later |
| Start area (Silt Flats, stops 0–1) | About 15 min required |
| Canyon (stops 6–7) | About 40 min required, the largest share |
| Volcano climb and ending | About 30 min |

Per-area budgets are in [missions.md](missions.md#playtime-budget).

## Flight and power targets

These are what the next flight retune aims at. Numbers are starting values to tune, checked by tests in `src/game/flight.test.ts` and `power.test.ts`.

| | Now (code) | Target |
| --- | --- | --- |
| Top speed, early | About 19 m/s at full tilt with power held (37°), holding altitude; about 14 m/s at full stick without power (22°). Game drag on ground speed (`speedDrag`), no hard cap | **15–20 m/s** at full tilt, from added speed-dependent drag (a game term, not physical). No hard cap |
| Power with speed | Rotor draw × (1 + 0.2 × (speed / 19 m/s)³): about 1.1× hover at 11–12 m/s, 1.2× at 14 m/s, 1.7× flat out | Rises steeply: about 1.1× hover draw at 10–12 m/s cruise, about 1.7× flat out |
| Max assisted tilt | About 37° holding power up, acos(1 / thrust to weight), where full thrust holds altitude; 22° with no power input, 16° holding power down | About 32° |
| Thrust to weight | 1.25 | About 1.25 |
| Starting pack | 10 Wh | 10 Wh |
| Hover on a full starting pack | About 107 s at 336 W | About 107 s |
| Range per charge, early | About 1.15 km at cruise; flat out about 1.2 km in about 64 s | About 1.15 km at cruise; flat out about the same distance in about 64 s |
| Range per charge, Battery II + Rotors II | About 2.0 km | About 2.0 km |
| Battery ladder | 10 → 13 → 17 → 23 Wh | 10 → 13 → 17 → 23 Wh (see [upgrades.md](upgrades.md)) |

Other flight rules: gravity 3.72 m/s², air about 1% of Earth's, rotor speed lags the collective, ground effect near landing, hard or tilted landings damage or crash. Assisted mode (default) levels and holds hover and never descends faster than `assistedDescent` (4 m/s). There is no auto-flare: a soft landing is the player's job. **Leg damage** (`src/game/legs.ts`, `src/config/legs.ts`): a touchdown at or under `legTuning.safeTouchdown` (0.8 m/s vertical; the solver reads about 0.72 m/s for even the gentlest touchdown, so it stays above that) is free; above it, damage (0–100%, saved) grows with the excess vertical speed, sideways speed and tilt, on the ground and Percy's pad alike ("Hard landing: legs 20%"). Damage lowers the crash threshold from `hardLandingSpeed` (3 m/s) down to the safe touchdown at 100%, so the next hard landing then breaks a leg, and landings bounce and catch more. Power down held into the ground without easing off is a crash on stock legs; a landing needs the power eased off before the feet arrive. A crash rewinds the damage of its flight with everything else. Percy's workshop repairs it ([percy.md](percy.md#workshop)); careful landings work at any damage. The HUD shows Legs % and, under the speed, energy per distance in Wh/km (green near the best cruise for the fitted upgrades, orange well off it, `src/game/efficiency.ts`). Manual keeps inputs. Third-person camera by default, drone camera for photos.

## Tech

| Area | Choice |
| --- | --- |
| App | Vite, React, TypeScript |
| 3D | react three fiber, drei, three.js WebGPU with WebGL fallback |
| State and saves | Zustand, saved in the browser |
| Flight | Custom fixed-timestep model, pure TypeScript in `src/game` |
| Collision | Terrain height sampling, plus obstacle shapes for rocks and the rover |
| Content | Missions, upgrades, storms as JSON in `src/content` |
| Tuning | Config files in `src/config`; Leva panel; Vitest |
| Controls | Keyboard and gamepad (see the root README) |
| Deploy | Pushes to `main` go to GitHub Pages |

Terrain: a painted heightmap for the large shapes, noise for detail, chunks at several levels of detail, instanced rocks, materials by slope and height. Performance: 60 fps at 1080p on a mid-range desktop, with quality settings for shadows, rock density and view distance.

## Assets

NASA's Perseverance and Ingenuity models, exported as GLB in metres, rotors separate, rover arm rigged, upgrades as GLBs on named attachment points. NASA media rules: do not imply endorsement, remove insignia and logos, credit NASA/JPL-Caltech, check each file for third-party notices.

## Rules for agents

- Read this file, then only the doc for your task.
- Game rules (flight, power, radio, time, missions, rover schedule) stay in pure TypeScript in `src/game`, separate from rendering.
- Tuning numbers go in `src/config`, content in `src/content`, never in components.
- Use the latest stable libraries and check current documentation.
- When a change makes a doc wrong, fix the doc in the same change. Keep docs short; link, do not repeat.
- Stop when the piece works and list what needs playtesting. Commit after each working step.

## Status

**Built:** flight model with both cameras and assisted/manual modes; NASA models with spinning rotors and attachment points; streamed terrain chunks and rocks for the south of the map at full detail; the whole layout ([map.md](map.md)) with cratered, ridged relief, a stepped canyon and a rough volcano, every mission site landable, and Umbra Tube as a roofed trench; sky and sun; battery, solar, panel dust and cleaning, night battery heating; sols and a 20× clock, the sleep prompt and the sleep time-lapse; radio transfer; save points; all 50 missions on the board, required and optional, with briefings resolved from the map; Percy's daily drive, scouted rough legs, finds (some of them materials) and science stops; the landing pad on its deck that Ginny rides on, which folds away while she is far off and fans out as she comes back (a Blender model, `scripts/generate-pad.py`); its pad charger, which rises from the hub, leans if she is off centre, and plugs into Ginny's belly; samples, hand-over and the lab; materials used up by upgrades, Percy's store with slots and the Sample rack, 33 resource deposits with placeholder stones, and the Resources window (R); instruments (spectrometer, radar), night and landing-light shots; the workshop with all 24 upgrades; the pop-up map (M) with explored ground; drone camera zoom; tagging deposits (T) for waypoints on the compass and map, and the Multispectral filter; leg damage and its repair; the Wh/km readout; science team messages; the ending; wind; audio; sandbox mode. A headless test plays the required path to the ending (`src/game/playthrough.test.ts`).

**Next, in order:**
1. Flight retune to the remaining targets above (drag, power with speed, tilt, thrust).
2. Playtest the full path and tune: playtime and the clock rate, Percy's pace and waits, charge times, heating, landing light, the ending, the deck pad's deploy distances and timing; the material economy (store slots, deposit uses, first-analysis Insight) and the stock-hardware flights now that batteries, rotors and antennas are optional.
3. Night missions under the fast clock: Night frost and Warm skylights need a way to wait for dark (the sleep prompt only offers the morning).
4. Remaining terrain art: the tube's interior, deposit models (still placeholder stones), and a closer pass on foothills rock.
5. Storms.
6. Polish: menus, tutorial, settings, credits.
