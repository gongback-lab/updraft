# Tooling — the JetBrains side of UPDRAFT

> **Status:** the project is laid out and configured for a JetBrains workspace (`.idea/` is
> committed as build evidence, per the hackathon rules). Sections marked ⧗ record the
> build session in the JetBrains IDE on the entrant's machine and are completed before the
> Devpost submission — see [PRE-SUBMISSION-CHECKLIST.md](PRE-SUBMISSION-CHECKLIST.md).

## Why the project looks like this

The rules ask for the `.idea`, `.junie` or `.air` folder to be committed as evidence that a
JetBrains tool built the project. So the repository is structured as a JetBrains project
first and a static site second:

```
.idea/                  ⧗ project files (module, VCS mapping, code style)
index.html              entry point, opened by the IDE's built-in server
src/core/  src/ui/      pure simulation vs browser glue (keeps inspections meaningful)
tests/                  node:test suites the IDE can run per-file
tools/calibrate.mjs     balance harness, runnable from the IDE gutter
```

`src/core` has no DOM references at all. That is a JetBrains-friendly decision: the IDE can
resolve every import, the "unused export" and "unreachable code" inspections stay quiet, and
the Node test runner in the gutter works without a browser harness.

## JetBrains tools in the build

| Tool | Role | Evidence in the repository |
| --- | --- | --- |
| **WebStorm** (or IntelliJ IDEA Ultimate) | Primary editor for the ES modules, the Canvas renderer and the node:test suites; built-in server for `index.html` | `.idea/` project files ⧗ |
| **Rider** | The category recommends Rider for game work; the same solution opens here, with the run configuration for the static site ⧗ | `.idea/updraft.iml` |
| **Junie / JetBrains Air** | AI coding agent used for the refactor passes (extracting `src/core` from the first single-file prototype, writing the seeded-session tests) ⧗ | `.junie/` ⧗ and the [AI workflow write-up](AI-SHOWCASE.md) |

The code style the project enforces is JetBrains' own: 2-space indent, 100-column wrap,
single quotes, semicolons — declared in `.editorconfig` and `.idea/codeStyles`.

## What was verified where

- **Node 22** runs the 46 unit assertions (`npm test`) and the 26 static checks
  (`npm run smoke`). Both are wired into `.github/workflows/ci.yml` so the same commands run
  on every push.
- **The browser pass** covers the parts Node cannot: Canvas rendering, Web Audio unlocking on
  the first gesture, `localStorage` across a reload, and the second-monitor screen driven by
  `BroadcastChannel`.
- **`tools/calibrate.mjs`** is the balance regression: it plays the real simulation with five
  synthetic skill profiles, so a tuning change that breaks the rank ladder is visible in one
  command.

## Deliberate non-dependencies

No bundler, no framework, no npm runtime packages, no fonts or audio files fetched at run
time. A booth laptop with no network and a locked-down browser must still play the game from
a USB stick, which rules out anything that needs a build step or a CDN.
