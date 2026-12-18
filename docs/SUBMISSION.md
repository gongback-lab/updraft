# UPDRAFT — Devpost submission text

> Draft for the Devpost "Enter a Submission" form (Category 3: Event Mini-game).
> Final pass happens after the demo video and the JetBrains build session.

## Elevator pitch (tagline field)

A 75-second, three-discipline skill gauntlet that turns a booth queue into a leaderboard climb.

## Inspiration

Cloud9's booth is a queue, not a lobby. Fans wait, watch someone else play for thirty
seconds, and decide whether they want a turn. Most aim trainers fail that moment: they are
built for a player who already knows they want to train. They open with a settings panel, a
sensitivity slider, and a wall of statistics.

We wanted the opposite: a fan puts a hand on the mouse, the first target lights up, and they
are already playing. And we wanted the thing they are playing to say something about
esports — not "click fast", but the three things coaches actually talk about after a round:
**did you shoot on time, did you pick the right target, did you stay on it**.

## What it does

UPDRAFT is one run of three phases, 74.6 seconds of simulated clock:

1. **PULSE — reaction with trigger discipline.** A ring collapses onto a core; tap inside the
   lock window and it pays, tap early and it doesn't. Roughly every fourth signal is a shielded
   **HOLD** trap: tapping it costs points and burns your multiplier. Holding instead pays a
   discipline bonus. This is the "don't shoot early" muscle, scored.
2. **FLICK — flick aim with target priority.** Drones fade in and out. Blue pays; gold is
   smaller, shorter-lived and pays triple; the shielded hexagon costs you if you shoot it.
   Headshots (hitting the inner core) pay a bonus. The skill being measured is target
   selection under time pressure, not raw clicking.
3. **DRIFT — sustained tracking.** A runner weaves across the arena and accelerates in
   **surge** bursts that double the value of every tick. Smooth tracking through an
   acceleration is a different motor skill from flicking, and it is the one that decides
   long fights.

Every correct action adds to **HEAT** (0–40), which is the score multiplier (1.00× → 3.00×);
every mistake burns it. Penalties never scale with the multiplier, so a hot streak never makes
sloppiness free. The score becomes an **altitude** and a rank — GROUND CREW, CLIMBER,
RIDGELINE, JETSTREAM, STRATOSPHERE, NINTH SKY — because the board should read like a climb,
not a spreadsheet.

## The booth features nobody asks for and every booth needs

- **One run, then out.** A result screen appears, the score is already saved, and in kiosk
  mode (`?kiosk=1`) the machine returns to the attract loop 12 seconds later with no input
  from staff.
- **A second monitor.** Open `?screen=board` on the booth's spare display: a live top-10 with
  the newest entry highlighted, today's best and the all-time best side by side. It updates
  over `BroadcastChannel`, so the crowd sees a score land the instant it happens — with no
  Wi-Fi, no server, no account.
- **Daily vs all-time.** Every entry carries its local calendar day, so "today's best" resets
  at midnight without staff touching anything, which is exactly the competition a one-day
  booth wants.
- **Portable scores.** The board exports to JSON and imports into another machine with
  duplicate detection, so several laptops can be merged at the end of the day.
- **Survives the public.** Names are sanitised and length-capped (Unicode preserved, markup
  stripped), stored rows are validated on read, corrupt storage degrades to an empty board,
  and a browser that refuses `localStorage` falls back to memory instead of breaking.
- **Fair.** Target placement comes from a seeded PRNG, and the seed is stored with the run, so
  two players face the same course and a disputed score can be replayed exactly.

## How we built it

The game is deliberately dependency-free: HTML, CSS and ES modules, no bundler, no framework,
no network calls at runtime. That is a booth requirement — a venue laptop with no internet and
a locked-down browser has to run it from a USB stick.

The codebase is split so the simulation is testable without a browser:

- `src/core/` — `session.js` (phase state machine, fixed step, 16.67 ms), `scoring.js` (pure
  scoring functions), `leaderboard.js` (validating storage model), `rng.js` (mulberry32),
  `config.js` (every tunable in one table). No DOM, no globals, no timers.
- `src/ui/` — Canvas 2D renderer (letterboxed 1000×600 or 600×1000 arena, DPR-capped, pooled
  particles) and a Web Audio synthesiser, so there are no audio assets to license or load.
- `src/main.js` — the only browser-aware module: loop, input (pointer, touch, keyboard
  crosshair), screens, leaderboard wiring.

Accessibility and venue realities shaped details: keyboard-only play with a virtual crosshair,
shape-coded targets (hexagon = do not shoot) so colour is never the only signal, a mute toggle,
`prefers-reduced-motion` support, and a frame-time clamp so a slow laptop cannot fast-forward
the clock and hand someone a free score.

**JetBrains tools:** the project is developed in **WebStorm** with the `.idea/` project files
committed as evidence, opened in **Rider** as the category recommends for game work, and
extended with **Junie** for the refactor and test-writing passes. Details and per-tool
breakdown: [`docs/TOOLING.md`](TOOLING.md).

## Verification

- `npm test` — 46 assertions: scoring maths, phase order and total run length, seeded
  determinism (same seed + same inputs = identical result), reset between players, countdown
  tap swallowing, frame-time clamping, leaderboard corruption and merge.
- `npm run smoke` — 26 static checks that every id, asset and import the page needs exists.
- `node tools/calibrate.mjs` — five synthetic skill profiles; each tier's median lands on a
  different rank, which is how we know the ladder is legible rather than a wall of numbers.
- CI (`.github/workflows/ci.yml`) runs both on every push.

## Challenges

- **Making a leaderboard fair without a server.** Seeded RNG plus a stored seed was the answer;
  the first prototype used `Math.random()` and two players could not compare runs at all.
- **Keeping the multiplier honest.** Early builds multiplied penalties too, which made a hot
  streak a shield against mistakes. Penalties are now flat and heat is bounded.
- **Kiosk reliability.** The failure mode we kept hitting was state leaking between players —
  a half-finished phase, a held key, a stale tap. The fix was to make `Session` a single object
  with a `reset()` that the UI cannot bypass, and to drive it only through `update(dt, input)`.
- **Aiming at a phone in portrait.** The arena is chosen from the viewport aspect (1000×600 or
  600×1000) and every radius is a fraction of the short side, so target size on screen is
  identical in both orientations.

## What's next

- A Cloud9 skin pack: team colours on the drone rings and a booth-specific attract screen.
- Per-day seasonal boards with an exported "top 3 of the day" recap card.
- An optional GRID-sourced target pattern mode, reusing the esports data offered in Categories
  1 and 2, so the same targets echo a real match's utility placements.

## Built with

`javascript`, `html5`, `css`, `canvas`, `web-audio-api`, `node.js`, `jetbrains-webstorm`,
`jetbrains-rider`, `junie`
