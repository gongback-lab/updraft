# AI-powered workflow story (draft)

> **Status: draft — complete this after the JetBrains build session.**
> This file is the entry for the optional **Best AI-Powered Workflow Story** bonus. The rules
> require it to show how JetBrains IDEs, Junie or JetBrains Air were used to build the
> project. Only keep the sections that actually happened on this machine; delete the rest.
> When finished, rename this file to `AI_SHOWCASE.md` at the repository root so the bonus link
> is a file in the public repo, exactly as the rules allow.

## The short version

UPDRAFT was built in a single AI-paired session with a strict rule: **the AI proposes, the
human fixes, the tests decide.** Everything that a judge can check — the scoring maths, the
seeded simulation, the leaderboard's behaviour under corrupt storage — came out of that loop
as an executable test, not as a claim in a README.

## What the AI actually did

| Area | AI contribution | Human correction |
| --- | --- | --- |
| Simulation design | Split the game into a DOM-free `src/core` and a browser shell so the run could be driven headlessly | Rejected a first version that read `window.innerWidth` inside the session |
| Scoring | Drafted the HEAT multiplier and per-phase award table | Caught that penalties were being multiplied — made them flat |
| Balance | Wrote `tools/calibrate.mjs` (five synthetic skill profiles) | Re-tuned three phases until each tier's median landed on a different rank |
| Tests | 46 assertions across scoring, session, rng and leaderboard | Added the "double-tap must not duplicate a row" case after seeing it on a real kiosk run |
| Rendering | Canvas 2D renderer with a letterboxed arena and pooled particles | Simplified the drift trail after profiling |
| Booth features | `?kiosk=1`, `?screen=board`, `BroadcastChannel` sync, JSON export/import | Required the board screen to survive an empty board and a second tab |

## Where a JetBrains tool earned its place

- **Junie / JetBrains Air** — used for the refactor passes described above: extracting
  `src/core` out of a single-file prototype, and generating the parameterised session tests
  that drive the phases with a synthetic player. ⧗
- **WebStorm** — the run configurations for `npm test`, `node tools/calibrate.mjs` and the
  built-in server for `index.html` all live in `.idea/`, so the whole loop (edit → test →
  play) happens in one window. ⧗
- **Rider** — the category recommends Rider for game work; the same solution opens there and
  the Node run configurations carry over. ⧗

## What the loop taught us (the honest part)

The AI was fastest at the *shape* of things: module boundaries, the scoring table, the test
skeletons. It was wrong about the *feel*: its first difficulty curve made FLICK worth twice
the other two phases combined, so a player who was good at one skill could ignore the other
two. The calibration harness is what caught it — a table of five medians is very hard to
argue with.

Two concrete numbers from that harness, the first calibration run against the current one:

```
first run:  regular player median 27,207 → PULSE 2,800 / FLICK 11,953 / DRIFT 11,974
now:        regular player median 21,015 → PULSE 4,521 /  FLICK 6,945 / DRIFT  9,290
```

FLICK was paying almost twice what the other two phases did, which meant the "three
disciplines" pitch was false on the scoreboard. The fix was not a single base value — it was
slower spawns, lower target concurrency, a lower base, and a higher PULSE base so a precise
player is not automatically behind. After that the three phases sit within roughly 2:3:4 and
no single skill can carry a run.

Replace this section with the real numbers and screenshots from the JetBrains session before
publishing.
