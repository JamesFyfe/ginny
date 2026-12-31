# Ginny

A Mars helicopter game. Design docs start at [docs/README.md](docs/README.md); the plan and build status are in [docs/plan.md](docs/plan.md).

The aircraft are NASA's Ingenuity and Perseverance models, in metres, with the rotors spinning and named attachment points on the helicopter. The rover's arm is a joint chain from `arm_shoulder` to `arm_turret`. The flight model is plain TypeScript with Vitest.

The models are NASA/JPL-Caltech. Ginny is not a NASA product and is not endorsed by NASA. NASA insignia and the JPL logo have been removed from the textures.

The music is by [Scott Buckley](https://www.scottbuckley.com.au), released under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/): [Filaments](https://www.scottbuckley.com.au/library/filaments/), [Aurora](https://www.scottbuckley.com.au/library/aurora/), [Meanwhile](https://www.scottbuckley.com.au/library/meanwhile/), [Undertow](https://www.scottbuckley.com.au/library/undertow/) and [The Long Dark](https://www.scottbuckley.com.au/library/the-long-dark/). The files in `public/music` are the MP3s from that site re-encoded as 128 kbps AAC.

```bash
npm run dev
npm test
npm run build
```

## Controls

- W/S pitch, Q/E yaw, A/D roll
- Space raises power, Left Shift lowers it
- H switches between assisted and manual flight. Assisted is the default: the helicopter leans gently from a hover and further in the direction it is moving as it speeds up, whatever the power, releasing the sticks levels it, letting go of power levels off and holds a hover, power-down descends (held for 1.5 s it cuts the rotor until you let go), an auto-flare slows a descent below 10 m unless the rotor is cut, and horizontal speed bleeds off. Manual keeps pitch, roll, and power where you leave them. On a gamepad, assisted flight has a weaker auto-flare and a finer stick, and power follows how far a trigger is pressed.
- C switches between the chase camera and the onboard camera. Each opens looking the way the other did. At night the onboard camera names the brightest stars, star clusters and planets and draws the constellations; photos and clips leave the names and lines out. Move the mouse to orbit the chase camera (pull it down to the ground to look up past Ginny), or to tilt and pan the onboard camera, which pans all the way round. It keeps its aim for the rest of the flight and starts level, straight ahead and unzoomed at each takeoff. The stock camera does not zoom. With the Telephoto lens (up to 4×) or the Long lens (up to 8×), the mouse wheel or = / - zoom the onboard camera, and mission photos count from that many times as far. Click the scene to capture the mouse. Backspace resets to the last save.
- T in the onboard camera sets a waypoint where the camera points, up to 2 km away and up to 3 at once, each in its own colour. Aim near a deposit in camera range or a scan label to tag the deposit on the compass. The tag reads Unknown deposit until Percy identifies a sample. T on a waypoint removes it.
- F collects a sample: landed with the scoop, landed or hovering low with the drill. A tip shows when Ginny is on one, or says what is missing: the tool, or room in the sample box.
- F close to Percy's pad in the air lands Ginny on the middle of it automatically (a button at the top of the screen does the same). Any flight control takes over.
- G pulses the Resource scanner from any view within 100 m, or 200 m with the Long-range scanner. After The black boulder, fly low and scan within 25 m of iron or magnetite for magnetic signals. Pair the Long-range scanner with a Spectrometer to spot unfamiliar patches without a clue. Percy's clues appear as faint dotted circles labelled Unknown deposit. Bring back a sample to see the material's name, colour and compass ring on future scans. Labels last 30 s. The nearest mission match or nearest hit lasts 2 minutes and appears on the map if known. The scanner recharges for 8 s.
- M opens the map: the whole area from above, sharp where Ginny has been and blurred elsewhere, with Ginny, Percy, the stops Percy has reached, a shaded mission search area and waypoints. Drag to pan, wheel to zoom, click a waypoint to remove it. The clock keeps running.
- P takes a photo, only in the onboard camera view, so what is on screen is what is shot. Parked on the pad on the rover's deck with the rotors stopped, E opens the rover workshop; Esc or its × closes it. Opening the workshop does not stop Percy. F takes samples (a mission's, or a resource deposit's). When Ginny lands on the pad and the rotors stop, Percy collects samples automatically. Percy (Perseverance) can carry Ginny on the deck while driving. The rover arm can blow dust off Ginny's panel in a few seconds. Arrow Up / Down (or the d-pad) switch between the current job and urgent events.
- V in the onboard camera view starts and stops recording a clip, up to 30 s. Clips are kept in the gallery with the photos, and some missions ask for one.
- B held lowers the winch, once Percy has fitted one; let go and it winds in. Percy hangs a mission's cargo on it while Ginny stands on the pad with the rotors stopped.
- Hover low to blow dust off rocks, the ground and Percy's cameras. The ground radar has no key: fly low and slow near a survey, and it draws what is underground.
- L switches the landing light on and off, once Percy has fitted one. At night the ground comes out black in photos without it; the stars and planets still show.
- J or the right mouse button held boosts the motors for up to 5 s, once Percy has fitted the Boost motors: a hard climb or a dash, at a cost in battery. They cool for 15 s after a full burst.
- R opens Resources anywhere. Press C or △ (Y) to switch between Percy's store and the illustrated Field journal. The store shows where to find supplies and which upgrades use them. River pebbles and gypsum earn Insight and journal pages without using store slots. The clock keeps running, so read it while charging. In the workshop it is a tab.
- Z takes the sleep prompt's offer when one shows top middle (at night, before a mission that needs the dark, during a long charge or send, while waiting on Percy, or before Phobos crosses the sun), and wakes. The game clock runs 30× while you are awake, and 5× while Phobos crosses the sun if you are there to film it.
- N mutes and unmutes the sound and music. Menu → Settings has a volume slider for each.
- U hides the readouts for a clear view, and brings them back. Warnings still show.
- Menu → Settings: sound, graphics, fullscreen, the frame rate, camera speed, inverted look and gamepad vibration. Menu → Flight record adds up every flight.
- Leaving the tab in mid-flight, or losing the gamepad, opens the menu.
- Esc frees the mouse without pausing; only the menu pauses. Esc again opens the menu.
- Menu → Sandbox mode: unlimited battery, no crashes or damage, free upgrades (no Insight, no materials), a Skip button on each mission, Go to a mission, which jumps forwards or back to any mission with Percy in place, a button that calls a dust storm, Drop the meteorite, and Try the winch, which hangs a load on Ginny anywhere. V from the chase camera flies a free camera, which lights the lava tube up inside.
- Gamepad (PS5 DualSense names, Xbox in brackets): left stick pitch and roll, right stick turns the camera, L1 / R1 (LB / RB) yaw, L2 / R2 (LT / RT) power down and up, △ (Y) camera, ✕ (A) photo or instrument reading, □ (X) sample, or the workshop on the pad, ○ (B) held lowers the winch and pressed takes the sleep prompt's offer, Create (View) records in the onboard view, R3 sets a waypoint, L3 held boosts, d-pad up / down steps the mission board, or zooms in the onboard view, d-pad left is the landing light and d-pad right the Resource scanner. Options (Menu) opens the menu, which also has the map, Resources and the flight mode while a gamepad is in use; the touchpad opens the map directly.
- In a window the d-pad or left stick moves the highlight, ✕ chooses, ○ goes back, the right stick scrolls and L1 / R1 change tab. On the map the left stick pans and L2 / R2 zoom. Hints name the buttons of whatever was used last (`src/scene/pad.ts`, `src/game/controlText.ts`).

Pushes to `main` deploy to GitHub Pages.

## HUD

Top left: sol, time and Insight; battery and panel dust; altitude, speed and rotor speed with the power it draws. Under the speed, Wh/km is what level flight at the current horizontal speed takes, so climbing and descending do not change it: green near the best cruise, orange when far too slow. Charging and the radio link pause whenever the rotors turn at all. The compass is heading-up: the blue pip points at Percy, the orange one at the mission's search area until Ginny enters it, a dot in each waypoint's colour points at it, and the line under it gives the wind, a light breeze that drifts Ginny in the air.
