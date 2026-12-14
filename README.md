# Ginny

A Mars helicopter game. The design and build plan is in [docs/plan.md](docs/plan.md).

Phase 2 is the aircraft: NASA's Ingenuity and Perseverance models, in metres, with the rotors spinning and named attachment points on the helicopter. The rover's arm is a joint chain from `arm_shoulder` to `arm_turret`. The flight model is plain TypeScript with Vitest.

The models are NASA/JPL-Caltech. Ginny is not a NASA product and is not endorsed by NASA. NASA insignia and the JPL logo have been removed from the textures.

```bash
npm run dev
npm test
npm run build
```

## Controls

- W/S pitch, A/D roll, Q/E yaw
- R or Space raises power, F lowers it
- H toggles auto-hover, C switches between the chase camera and the drone camera, Backspace resets to the pad
- Gamepad: left stick pitch and roll, right stick yaw, triggers power, A auto-hover, Y camera, B reset

Pushes to `main` deploy to GitHub Pages.
