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
- R or Space raises power, F or Ctrl lowers it
- H switches between assisted and manual flight. Assisted is the default: releasing the sticks levels the helicopter, power holds a hover, power-down targets a descent, and horizontal speed bleeds off. Manual keeps pitch, roll, and power where you leave them.
- C switches between the chase camera and the drone camera. Move the mouse to orbit the chase camera, and click the scene to capture it. Backspace resets to the pad.
- Gamepad: left stick pitch and roll, right stick yaw, triggers power, A flight mode, Y camera, B reset

Pushes to `main` deploy to GitHub Pages.
