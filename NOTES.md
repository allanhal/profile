# NOTES

## Workflow (user-mandated)
- After every change: run tests, commit, push, and `pnpm ship` (deploy to homelab).

## Project
- Portfolio site, served from homelab (Docker: nginx web + node checker + cloudflared tunnel) behind Cloudflare.
- Deploy target: `DEPLOY_HOST` in untracked `.env` (never hardcode in repo).
- Tests: `pnpm test` (node --test). Build: `pnpm build`.

## 3D hero logo (shipped — fa47fb7)
- Goal: floating/animated 3D version of the option-04 logo (from github.com/allanhal/logo-lab,
  `option-04-3d-elements.html`) on the right side of the hero.
- Done:
  - `vendor/three.module.min.js` — Three.js r0.160.0 vendored (same version as logo-lab page).
  - `logo3d.js` — ES module ported from the logo-lab page: traces `>`/`AP` glyphs from the
    system monospace font (Moore boundary tracing), extrudes them, glowing blinking cursor bar.
    Adaptations: ambient float/sway animation (no orbit controls), transparent background,
    `prefers-reduced-motion` support, flat 2D blinking-cursor fallback if WebGL/tracing fails.
  - `index.html` — hero split into `#profile-main` (photo + info, rendered by index.js) and
    `.hero-logo-wrap` with `<canvas id="logo3d">`; loads `logo3d.js` as a module.
  - `index.css` — `.profile-main` flex wrapper; logo 90x90 on the right; hidden on mobile (<=600px).
  - `build.mjs` — includes `logo3d.js` + collects `vendor/` (missing dirs tolerated).
  - `build.test.mjs` — fixture now copies `logo3d.js`.
  - `logo-preview.html` + `images/logo.svg`, `images/logo-detailed.svg` — static SVG variants
    page for reference (not part of the build/deploy).
- Local test: `python3 -m http.server 8000` in this dir -> http://localhost:8000/
- BUG FOUND & FIXED: ported `smooth()` had `q[0]` instead of `q[1]` in the Y component
  (corrupted all glyph Y coords -> malformed "AP"). Verified the fix by running the original
  page's `traceGlyphShapes` and the port side-by-side in headless Chrome and diffing the
  serialized shape data: byte-identical (3 letters, 2 holes, 2000/2776/2356 pts).
- TEST SUITE (2026-02-14): `node --test` -> 20 tests, all pass (~2.5s):
  * `logo3d.test.mjs` — unit: smooth() regression for the q[0]/q[1] bug class (component
    ranges, exact values, mean preservation, bounds), signedArea, toWorld, static wiring
    (index.html canvas/script, index.css 90px + mobile hide, vendor import path, three r160).
    Requires logo3d.js exports + Node guards (done: exports smooth/signedArea/toWorld/
    traceGlyphShapes/mountLogo3D; window.__logo3d status hook; typeof-document guards).
  * `browser.test.mjs` — screen tests via spawned headless Chrome (playwright cache or
    /Applications; skipped if none) + local static server:
    1. geometry-harness.html: port vs verbatim logo-lab original (harness/
       logo-lab-trace-reference.js, DO NOT EDIT) must be byte-identical; real-three path
       must give 3 letters/2 holes; point counts [2000,2776,2356] pinned.
    2. site-harness.html: real index.html in iframe must boot, render hero, mount logo.
       Headless needs `--enable-unsafe-swiftshader` for WebGL (verified: status=webgl).
  * `build.test.mjs` — added: dist ships logo3d.js + vendor/three, dynamic import stays
    relative (resolves inside hashed dir), script tag rewritten.
  * Harnesses live in `harness/` (NOT test/ — node --test would treat them as test files).
- SECURITY AUDIT (security-audit skill, diff-review mode vs origin/main): 16 changed files,
  complete coverage; verdict 0 findings (gate exit 0). Reports in /tmp/profile-security-review/.
- DEPLOY FIX: first `pnpm ship` failed (ENOENT /app/logo3d.js) — three explicit file lists
  predated the new module: deploy.sh tar list, Dockerfile COPY line, .dockerignore allowlist.
  All now include `logo3d.js` + `vendor/` (commit fa47fb7).
- SHIPPED: commit d9abf6d (logo + tests) + fa47fb7 (deploy fix) pushed to origin/main;
  `pnpm ship` OK. Live verified on homelab (192.168.0.118:3082): version.txt=fa47fb7,
  assets/c5992b4b7b1a6c9e35e3/{logo3d.js (18KB), vendor/three.module.min.js (670KB)} served,
  index.html has `<script type="module" src=".../logo3d.js">`.
## Meeting Helper entry refresh (2027-01-01)
- data.json: synced "Meeting Helper" project with helper v1.1.2 (see helper/README + CHANGELOG).
  * description: mic + system audio capture, live local Whisper transcription, real-time
    Ollama Q&A, speaker-labelled transcript, session history, no cloud/API keys.
  * tech: dropped "Windows" (project is macOS-only now; Windows build is pre-alpha per
    helper git log) and "Gemma" (app is model-agnostic via Ollama); added SQLite, TypeScript.
  * preview image unchanged (landing/public/screenshot.jpg is identical to existing preview).
- tests 20 pass, build OK. Shipped via `pnpm ship`.
- LIVE URL FIX (717c108): Meeting Helper `live` pointed at meetinghelper.vercel.app (402,
  grayed out in UI). helper's GitHub homepage + homelab tunnel now serve
  https://helper.allanpinheiro.com/ (200, verified via /api/live-status). URL updated.
- LIVE LABEL (index.js): up sites now show plain "live" instead of "live [200]" (title
  tooltip says "Live site up"); failures keep grayed "live [<status>|unavailable]".
  Pinned in checker.test.mjs.

## OSINT BR entry refresh (2027-01-01)
- data.json: OSINT BR `live` -> https://osint.allanpinheiro.com/ (homelab tunnel; the old
  osint-br.vercel.app is 402/dead, same Vercel situation as Meeting Helper). Description
  refreshed to match the current project: Fortaleza neighborhood search + boundary navigation,
  server-side Google Places proxy, Postgres-backed cache.
- `repo` stays null: github.com/allanhal/osint is private (GitHub API 404), so linking it in
  the public portfolio would 404 for visitors.
- tests 20 pass, build OK. Shipped via `pnpm ship`.
- DNS caveat: osint.allanpinheiro.com is a new Cloudflare record. Public DNS resolves it
  (8.8.8.8 -> 104.21.78.223 / 172.67.137.221) and it serves 200, but this machine's resolver
  had a cached NXDOMAIN (node lookup ENOTFOUND). The homelab checker does fresh lookups so it
  should resolve there; if the link briefly shows "live [unavailable]" it self-heals within
  the checker refresh TTL (15 min).
- OPEN: user said "put it below the latest 'live' site". Left OSINT at the bottom of the list
  (it was already last). "The latest 'live' site" is ambiguous — most likely the `live`
  screen-sharing site (live.allanpinheiro.com), which is NOT in the portfolio. Confirm with the
  user whether to add `live` and place OSINT below it, or move OSINT below a specific entry.
