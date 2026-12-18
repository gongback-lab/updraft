# Pre-submission checklist

Status at build time: **the project is built, tested, deployed and playable. Four items
remain, and three of them need the entrant's own machine or account.**

## What is already done

- [x] Category 3 requirements re-read from the official Rules and Submission Specifics.
- [x] Game built: three phases, 74.6 s run, kiosk mode, local leaderboard, second-monitor board.
- [x] 46 unit assertions + 26 static checks, all green (`npm test`, `npm run smoke`).
- [x] Balance calibrated: five skill tiers → five ranks (`node tools/calibrate.mjs`).
- [x] MIT `LICENSE`, public repository, GitHub Pages demo, CI workflow.
- [x] README, methodology, tooling notes, submission text, demo script.

## 1. Wait for the JetBrains licence e-mail (automated reminder)

Registration on 2026-12-18 entitles the entrant to **1 All Products Pack code + 1 AI Ultimate
code**, delivered by e-mail **within 5 business days** (so by ~2026-12-24, holidays permitting).
The e-mail has *not* arrived yet — checked against `gongback.xxx@gmail.com` on 2026-12-18.

Nothing else can claim the JetBrains requirement until this lands, because the rules say the
project must be built with at least one JetBrains tool and student licences are not valid.

## 2. Open the project in the JetBrains IDE once (entrant's machine)

The requirement is "built with at least one JetBrains tool", and the rules encourage committing
`.idea/`, `.junie/` or `.air/`. The repository already contains a `.idea/` project, so:

1. `git clone https://github.com/gongback-lab/updraft` and open the folder in **WebStorm**
   (or IntelliJ IDEA Ultimate / Rider — the same project loads in all three).
2. Activate the licence from step 1 (Help ▸ Register).
3. Run the tests from the gutter once: `tests/session.test.js` ▸ Run.
4. Start the built-in server on `index.html` (hover the file ▸ browser icon) and play one
   run inside the IDE's browser.
5. Make one commit from the IDE so the project files and any `.idea/` changes appear in the
   history, e.g. `chore: JetBrains project run + licence activation`.
6. If Junie / JetBrains Air is used for anything (even a single refactor pass), commit the
   resulting `.junie/` folder as well and complete [`docs/AI-SHOWCASE.md`](AI-SHOWCASE.md) —
   that file is the entry for the optional **Best AI-Powered Workflow Story** bonus ($1,000).

Then update `docs/TOOLING.md` (remove the ⧗ markers) and drop the "Draft" note from
`docs/SUBMISSION.md`.

## 3. Record the 3-minute video (entrant)

Follow [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md). Upload to YouTube as **Public**, not unlisted.
The video is the single highest-weighted item for the "Presentation" criterion and the only
thing that shows the game working end-to-end.

## 4. Submit on Devpost

Fill these fields on `https://cloud9.devpost.com/` (the entry is not created yet — only the
registration exists):

| Field | Value |
| --- | --- |
| Project name | `UPDRAFT` |
| Category | **Category 3: Event Mini-game** |
| Tagline | A 75-second, three-discipline skill gauntlet that turns a booth queue into a leaderboard climb. |
| "Try it out" link | `https://gongback-lab.github.io/updraft/` |
| Repository | `https://github.com/gongback-lab/updraft` (public, MIT) |
| Video demo link | the YouTube URL from step 3 |
| Description | paste [`SUBMISSION.md`](SUBMISSION.md) |
| Built with | `javascript`, `html5`, `css`, `canvas`, `web-audio-api`, `node.js`, `jetbrains-webstorm`, `jetbrains-rider`, `junie` |
| Bonus: Best AI-Powered Workflow Story | link to `docs/AI-SHOWCASE.md` on GitHub (only if the AI workflow section is filled in) |
| Screenshots | `docs/screenshots/` — attract, PULSE, FLICK, DRIFT, result, leaderboard |

Deadline: **2027-01-13 04:00 KST** (Jan 12, 11:00 am PT). Judging 1/27–2/3, winners ~2/8.

## 5. After submitting

- Keep `https://gongback-lab.github.io/updraft/` live until at least **2027-02-04**
  (the rules require availability through the judging period, free of charge).
- Do not force-push or rewrite history on the repository during judging.
