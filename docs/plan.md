# Ginny: design and build plan

Dec 14, 2026 · @James Fyfe

## Game design

Ginny is a browser game where you fly a Mars helicopter on science missions and piece together the planet's history. It starts from Ingenuity and Perseverance, with believable physics and stretched time and distance.

### Core loop

1. Pick a mission at the rover.
2. Fly out, scan or photograph the target, and land.
3. Recharge and fly again, or return to the rover.
4. Send data to the rover and earn Insight.
5. Return to the rover for upgrades, repairs and panel cleaning.

### Flight and power

- Manual flight. You control power, yaw, pitch and roll, with a button to auto hover.
- Start with making the gravity, power, and handling realistic and we can change things if it isn't fun.
- Third-person camera by default, with a switch to the drone camera.
- Solar charging with time estimate/charge rate (based on weather and current percentage). A "sleep for X hours" button advances time, so there is no real-time waiting.
- Visiting the rover sets a save point. A crash restarts from the last one. An optional setting restarts from just before takeoff instead.

### Time, data and range

- A sol counter tracks progress. Missions never expire. Finishing in fewer sols from their target date earns bonus Insight.
- Ginny-to-rover transfers take from seconds to hours of game time, based on distance and file size. They continue in the background, and a time-advance button skips the wait.
- Insight is awarded as soon as the rover has the data.
- The rover relays to Earth through orbiters automatically. Replies arrive later with story reveals and new missions.
- Radio strength limits useful range. Antenna upgrades extend it and speed up transfers.

### Rover and storms

- Perseverance moves along a set route as sols pass, opening new regions.
- Its arm installs upgrades and cleans the solar panel. Dust will slowly build up on the panel when flying near the ground.
- Dust storms are forecast shortly before occurring. They cut visibility and charging, coat the panel and can make flying harder.

### Upgrades

| Part | Effect |
| --- | --- |
| Battery | Larger capacity |
| Solar panel | Faster charging |
| Rotors and motors | Power, efficiency |
| Antenna | Longer range, faster transfers |
| Science camera | Resolution, zoom, mineral filters, low light, 3D mapping |
| Spectrometer | Mineral identification |
| Ground radar | Buried ice and layers |
| Sampler | Material for the rover to analyze |
| Flash light | Used to see inside dark areas like lava tubes or if flying at night |

### Story

Regions run from the deep lake floor through a delta, canyon, volcanic ground, and a lava tube. Clues build from water, to habitable conditions, to organic molecules, to the tube. There is one ending: the last mission follows a signal to the end of the tube, the helicopter loses power, and the scene shows it picked up in an underground city. The ground layout is in [map.md](map.md).

## Technical plan

Use react three fiber with a custom flight model and a hand-designed map. Game rules stay in plain TypeScript, separate from rendering.

| Area | Choice |
| --- | --- |
| App | Vite, React, TypeScript |
| 3D | react three fiber, drei, three.js WebGPU renderer with WebGL fallback |
| State and saves | Zustand, saved in the browser |
| Flight | Custom fixed-timestep model |
| Collision | Terrain height sampling; Rapier for rocks and the rover |
| Content | Missions, upgrades and storms as JSON |
| Tools | Leva tuning panel, Vitest for flight and transfer maths |
| Controls | Keyboard and gamepad |

### Flight model

- Forces: gravity 3.72 m/s², rotor thrust, drag and wind.
- Air is about 1% as dense as Earth's, so drag is small and braking relies on tilting.
- Rotor speed responds with a short lag. Thrust and power draw rise with it.
- Ground effect adds lift near landing. Hard or tilted landings cause damage.

### Terrain

- Start with a 2 × 2 km map and expand by region.
- A painted 16-bit heightmap sets the large shapes. Noise adds fine detail.
- Chunks load at several levels of detail.
- Rocks are instanced. Materials blend sand, bedrock and dust by slope and height.
- Real Jezero elevation data serves as reference or as stamps.

### Map

- There is an openable map which shows the playable area in low quality (fake satellite imagery)
for areas unexplored and higher detail for areas the rover or drone have gone through with labels on features.

### Rover

- Perseverance will move along a preset path throughout the landscape, following the route in [map.md](map.md).
- It will move at 0.1 mph when in motion but often stop for science, charging, and at night.
- When within range of it's arm you can interact with it which is where you can purchase upgrades and get a cleaning. That will also act as a save point. 

### Performance targets

60 fps at 1080p on a mid-range desktop. Include quality settings for shadows, rock density and view distance.

### Assets

- Start with NASA's [Perseverance](https://nasa3d.arc.nasa.gov/detail/perseverance) and [Ingenuity](https://science.nasa.gov/resource/mars-ingenuity-helicopter-3d-model/) models.
- [NASA's media guidelines](https://nasa.gov/nasa-brand-center/images-and-media) allow commercial use with limits. Do not imply NASA endorsement, and remove NASA insignia and logos. Credit NASA/JPL-Caltech and check each file for third-party notices.
- Export GLB in metres. Keep rotors as separate objects and rig the rover arm.
- Each upgrade is its own GLB, with its origin at a named attachment point on the drone.

## Build phases

Build in order, and finish each check before starting the next phase. Flight comes first because everything else depends on it feeling good.

| Phase | Build | Done when |
| --- | --- | --- |
| 0. Setup | Project, folder structure, tuning panel, tests, deploy | An empty scene runs locally and online |
| 1. Flight | Grey terrain, placeholder drone, physics, keyboard and gamepad, both cameras | Flying and landing is fun for five minutes with no objectives |
| 2. Models | NASA drone and rover, spinning rotors, attachment points | Both load at correct scale and the rotors spin |
| 3. Terrain and look | Heightmap, chunk detail levels, rocks, materials, sky, shadows, rotor dust | A low flight over 2 × 2 km holds 60 fps |
| 4. First mission | Battery, sols, landing damage, photo scan, data transfer, Insight, saving | One mission can be completed, saved and reloaded |
| 5. Rover and upgrades | Rover movement, docking, arm animation, panel cleaning, swappable parts | Buying an upgrade changes both the model and the flight stats |
| 6. Storms and radio | Forecasts, wind, dust visuals, signal loss behind terrain | A storm creates a real stay-or-fly choice |
| 7. Story | Instruments, mission chains, regions, orbiter messages, ending | The Umbra mission can be finished |
| 8. Polish | Sound, menus, tutorial, settings, performance, credits | A new player finishes the first missions unaided |

### Starting values to tune

- First flights: about 2 minutes and 150 m from the rover.
- Late game: 10 minutes or more and over 1 km per flight.
- Early data transfers: several seconds to a minute beside the rover, hours at the range limit.

## Working with Cursor and Blender

Export this doc as Markdown, save it in the project as `docs/plan.md`, and give Cursor one phase at a time.

### Rules for Cursor

- Read `docs/plan.md` first and work only on the current phase.
- Use the latest stable libraries and check their current documentation.
- Keep flight, power and data rules in pure TypeScript.
- Put tuning numbers in config files, not in components.
- Stop at the phase check and list what needs playtesting. Commit after each working step.
