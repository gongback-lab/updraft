# Methodology — how UPDRAFT solves the Category 3 problem

**Category 3 asks for a mini-game that entertains fans at a Cloud9 booth.** That constraint,
not "make a fun game", is the design brief. A booth has a queue, a stranger holding the
mouse for the first time, staff who cannot babysit the machine, and Wi-Fi that fails.
Every decision below traces back to one of those four facts.

## 1. The problem, stated as requirements

| Booth reality | Requirement it creates | How UPDRAFT answers |
| --- | --- | --- |
| People wait in line; a bored queue leaves | One run ≤ 3 minutes, ideally ~75 s | 74.6 s simulated clock, verified by test |
| The player has never seen the game | Zero-tutorial control scheme | One verb: tap the lit thing. Pointer or `Space` |
| A queue must keep moving | Instant, clean reset between players | `Session.reset()`; kiosk auto-return after 12 s |
| Staff can't troubleshoot | Runs offline, survives bad storage | No network, no API keys, `localStorage` with a memory fallback |
| A crowd wants a scoreboard | Local leaderboard on a second monitor | `localStorage` + `BroadcastChannel`, `?screen=board` |
| "Best today" drives competition | Daily and all-time boards | Entries carry a local `day` key; both are displayed |
| The venue laptop is unknown | Runs on integrated graphics | Canvas 2D, DPR-capped, ≤260 live particles |

## 2. The idea: a three-discipline gauntlet

Aim trainers are common; a booth game has to be *legibly different* in a 20-second glance
from the queue. UPDRAFT splits competitive skill into three disciplines that read as three
different games and add up to one score:

1. **PULSE — reaction with trigger discipline.** A ring collapses onto a core; tap in the
   lock window. Every fourth-ish signal is a **HOLD** trap: tapping it costs points and
   burns heat. This measures the thing every esports coach talks about after a lost round —
   not raw speed, but *not shooting early*.
2. **FLICK — flick aim with target priority.** Drones appear and fade. Blue pays, gold pays
   triple but is smaller and shorter-lived, the **shielded** hexagon costs you if you shoot
   it. The decision "which target first" is the actual skill, not the click.
3. **DRIFT — sustained tracking.** A runner weaves across the arena; hold the crosshair on
   it. **Surge** bursts double the tick value, so the player must stay smooth through an
   acceleration rather than just camping a path.

The three are ordered by tempo: instant → burst → sustained. That pacing keeps a queue
watching, and each phase ends with a scores/accuracy readout the player can compare with the
person behind them.

## 3. Scoring model

Everything is a pure function in `src/core/scoring.js`, so the model is auditable and testable.

- **HEAT** is an integer 0–40. Each correct action adds heat; each mistake burns it.
- **Multiplier = 1 + heat × 0.05** → 1.00× to 3.00×.
- **Positive awards scale with the multiplier; penalties are flat.** A mistake must always
  cost the same, or a hot streak would make sloppy play free.
- **Score floors at zero** for display: a bad run reads "0 m / GROUND CREW", never a debt.
- **Phase-end bonuses** reward consistency (FLICK accuracy ≥ 80 %, DRIFT on-target ≥ 60 %),
  so a player cannot farm one lucky hit and coast.

The score is then mapped to **altitude** (1 point = 0.5 m) and a rank ladder:
GROUND CREW → CLIMBER → RIDGELINE → JETSTREAM → STRATOSPHERE → NINTH SKY. The metaphor is
the pitch: the board is not a list of numbers, it is a climb.

## 4. Difficulty and balance

`tools/calibrate.mjs` runs synthetic players through the real simulation at five skill
levels (40–100 runs each). Current output:

```
TIER              MIN     P25  MEDIAN     P75     MAX  MEDIAN RANK
first-timer      2913    6131    7351    8837   12198  CLIMBER
casual           9729   13001   14557   16427   18989  RIDGELINE
regular         16617   19157   21291   22677   27818  JETSTREAM
sharp           18112   23653   26131   28402   31199  STRATOSPHERE
pro             23046   27638   29782   31628   34733  NINTH SKY
```

Each skill tier's median lands on a different rank, which is what keeps the board legible:
a first-timer is not embarrassed at the bottom of a 30,000-point table, and a strong player
still has somewhere to climb. The phase medians are printed too, so re-tuning one phase
cannot silently swallow the other two — a regular player currently splits 4,575 / 6,945 /
9,463 across PULSE / FLICK / DRIFT (22 % / 33 % / 45 %), so no single discipline can carry a
run.

## 5. Fairness: one seed for everyone

Targets are placed by a seeded PRNG (`mulberry32`), never `Math.random()`. Two players on
two machines with the same seed meet the same drones in the same places — the leaderboard
compares skill, not luck. The session records the seed it ran with, so a disputed score can
be replayed. `?seed=1234` forces a seed; used at a booth when staff want an identical
"daily course" for everyone.

## 6. Booth operation

- **Attract loop:** `?kiosk=1` starts on the attract screen, plays an idle animation, and
  returns to it 12 seconds after a result. Nothing to click between players.
- **Second monitor:** open `?screen=board` in a second window. It refreshes on a
  `BroadcastChannel` message (instant) and on a 5-second poll (fallback). No network.
- **Sharing a day of scores:** `Leaderboard.export()` produces JSON; `import()` merges it
  into another machine's board without duplicates. A staff member can collect the day's
  scores to a central laptop at closing.
- **Surviving the public:** names are sanitised (12 chars, markup stripped, Unicode letters
  kept for Korean/Japanese names), rows are coerced on read, corrupt storage degrades to an
  empty board, and a throwing `localStorage` falls back to memory.

## 7. Verification

- `npm test` — 46 assertions over scoring maths, the phase state machine, seeded determinism,
  reset behaviour, countdown tap-swallowing, frame-time clamping, and leaderboard storage
  corruption.
- `npm run smoke` — 26 static checks that every asset, element id and module import the page
  needs actually exists (this is what breaks on a venue laptop).
- `node tools/calibrate.mjs` — difficulty regression, so balance changes are visible.
- Manual browser pass with screenshots in `docs/screenshots/` (attract, three phases,
  result, leaderboard).
