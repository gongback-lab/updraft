# UPDRAFT

**A 75-second esports skill gauntlet built for an event booth.**

Three disciplines, one run, one local leaderboard: reaction with trigger discipline
(PULSE), flick aim with target priority (FLICK), and sustained tracking (DRIFT).
No install, no account, no network — open the page, tap PLAY, and a fan is playing
in under two seconds.

- **Play:** https://gongback-lab.github.io/updraft/ — keyboard, mouse or touch.
- **Kiosk:** `?kiosk=1` — attract loop, auto-reset between players.
- **Second screen:** `?screen=board` — a live leaderboard for the booth monitor.
- **Tests:** `npm test` (simulation, scoring, leaderboard) and `npm run smoke` (static assets).

Full documentation lives in [`docs/`](docs/): the [methodology](docs/METHODOLOGY.md),
the [tooling notes](docs/TOOLING.md), the [submission text](docs/SUBMISSION.md) and the
[demo script](docs/DEMO-SCRIPT.md).

## Screens

| | |
| --- | --- |
| ![Attract](docs/screenshots/01-attract.png) | ![PULSE](docs/screenshots/02-pulse-hold-trap.png) |
| Attract loop — one button, today's best | PULSE — a HOLD trap; tapping it costs you |
| ![FLICK](docs/screenshots/04-flick-target.png) | ![DRIFT](docs/screenshots/05-drift-surge.png) |
| FLICK — blue pays, gold pays triple, shield costs | DRIFT — a surge burst doubles every tick |
| ![Result](docs/screenshots/06-result.png) | ![Leaderboard](docs/screenshots/07-leaderboard.png) |
| Result — altitude, rank, per-phase split | Second screen — live board, offline |

## Run it locally

```bash
python3 -m http.server 8080     # no build step, no dependencies
# then open http://localhost:8080/
```

Any static file server works; the game is plain HTML, CSS and ES modules.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Fire | click / tap | `Space` |
| Aim | move pointer | arrow keys or `WASD` |
| Start / restart | PLAY button | `Enter` / `R` |
| Mute | — | `M` |
| Back to attract | — | `Esc` |

## Why it fits a booth

- **A run is ~75 seconds** (75.0 s of simulated clock, measured by a test), so a queue keeps moving.
- **Zero tutorial**: one verb — tap the thing that is lit.
- **Resets cleanly**: `Session.reset()` returns every counter to zero; the result screen
  auto-returns to the attract loop after 12 s in kiosk mode.
- **Works offline**: audio is synthesised with Web Audio, the leaderboard lives in
  `localStorage`, and the second screen syncs over `BroadcastChannel` — no Wi-Fi needed.
- **Fair**: the whole simulation is seeded, so two players on two devices meet the same
  targets and the leaderboard compares skill, not luck.

## Project layout

```
index.html            entry screen, HUD and overlays
styles.css            booth shell
src/core/             simulation (no DOM): session, scoring, leaderboard, rng, config
src/ui/               renderer (Canvas 2D) and synthesised audio
src/main.js           loop, input, screens, leaderboard wiring
tests/                node:test suites plus a static smoke test
docs/                 methodology, tooling, submission text, demo script
.idea/                JetBrains project files (committed as build evidence)
```

## License

MIT — see [LICENSE](LICENSE).
