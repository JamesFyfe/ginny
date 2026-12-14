# Ginny

A Mars helicopter game. The design and build plan is in [docs/plan.md](docs/plan.md).

Phase 1 is flight: a grey plain, a placeholder helicopter, and keyboard or gamepad controls. The flight model is plain TypeScript with Vitest.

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
