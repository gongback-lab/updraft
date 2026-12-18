# Demo video script — 2:45, YouTube, public

The rules cap the video at 3 minutes and judges are not required to watch past that. This
script lands the whole story in 2:45 and shows only real, live footage of the game running —
no slides, no mockups (Devpost has rejected slide-driven demos on other challenges).

**Setup before recording**

1. Browser at 1920×1080, zoom 100 %, bookmarks bar hidden, one tab per scene:
   `…/index.html` · `…/index.html?kiosk=1` · `…/index.html?screen=board`
2. Record with OBS (or Windows Game Bar), 60 fps, 1080p, capture the whole window; the game
   hides the OS cursor and draws its own crosshair, so nothing needs to be staged.
3. Have `?seed=7` open in a fourth tab if you want the same targets on a retake.
4. Do a warm-up run before recording — the point is to look competent, and the first run of
   the day never is.

| Time | Picture (live) | Voice-over |
| --- | --- | --- |
| 0:00–0:08 | Attract screen. Title, three discipline cards, "TODAY'S BEST". | "Every booth has a queue. UPDRAFT turns that queue into a leaderboard." |
| 0:08–0:18 | Click PLAY, countdown 3-2-1, PULSE starts. | "One run. Seventy-five seconds. Three disciplines, no tutorial." |
| 0:18–0:34 | PULSE: hit two perfect locks, deliberately *hold* one trap. Point floats appear. | "PULSE is reaction with trigger discipline. Tap the lock — never the shield. Holding is worth points; shooting early costs you." |
| 0:34–0:52 | FLICK: pop a blue drone, then a gold one, then a headshot; visibly avoid the hexagon. | "FLICK is aim with target priority. Gold pays triple, the shield costs you. Now the score is about decisions, not clicking." |
| 0:52–1:10 | DRIFT: crosshair glued to the runner through two surge bursts; the HUD multiplier climbing. | "DRIFT is sustained tracking. Surges double every tick — stay smooth through the acceleration." |
| 1:10–1:20 | End of DRIFT, phase ends, result screen slides in: altitude, rank, score, three bars. | "Cool and a half later, one number, one rank — and a reason to try again." |
| 1:20–1:34 | Type a name, SAVE, "New best of the day" appears. | "The score is already saved. A name takes three seconds." |
| 1:34–2:00 | Cut to the second window `?screen=board`; the new row highlights live while the first window stays open. | "This is the second monitor at the booth. It updates over BroadcastChannel — no Wi-Fi, no server, no account. Today's best resets at midnight by itself." |
| 2:00–2:14 | Attract screen in `?kiosk=1`; show the 12-second countdown on a result screen. | "In kiosk mode the machine resets itself twelve seconds after every run. Staff never touch it." |
| 2:14–2:30 | Terminal: `npm test` scrolling to "46 pass", then `node tools/calibrate.mjs` table. | "The simulation is seeded, so two players meet the same course — and it is covered by 46 tests. Calibration maps five skill levels onto five ranks." |
| 2:30–2:45 | Back to the attract screen, slow push, name/title card. | "UPDRAFT. Built with JetBrains for a Cloud9 booth — plug in a screen, and let the crowd sort itself out." |

**Do not** show: the editor with half-written code, the Devpost form, or any slide. Judges
score "does the video demonstrate the project working end-to-end" first.

**Narration language:** English is the safe default. Korean narration with burned-in English
subtitles is allowed by the rules (an English translation of the video is required if the
audio is not English), but it adds a review step for the judges — recommend English.

**YouTube upload**

- Title: `UPDRAFT — a 75-second esports skill gauntlet for event booths (Cloud9 × JetBrains)`
- Visibility: **Public** (the rules require publicly visible, not unlisted).
- Description: one paragraph, the live demo link, the repository link, and the phrase
  "Category 3: Event Mini-game".
- No background music unless it is licensed — the game's own synthesised sound is the only
  audio you need.
