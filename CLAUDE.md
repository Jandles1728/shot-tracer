# Shot tracer: notes for Claude

Andrew (GitHub: Jandles1728) is a golf content creator building his own shot-tracer app for his Instagram/TikTok
videos. It is just for him for now. The long-term goal is a real app other creators can buy, a one-stop shop that also
builds Reels/TikToks from traced clips. He is not a developer: explain changes in plain words, test them yourself, and
tell him what changed and how to see it.

## Where things live
- **This repo** (`Jandles1728/shot-tracer`, public): the app. GitHub Pages serves `main` at
  https://jandles1728.github.io/shot-tracer/, so every push to `main` updates his phone within a minute or two.
- **`Jandles1728/shot-tracer-data`** (private): training clips, answer keys, ball cut-outs, test scripts, the course
  builder (`scripts/build_pnw.py`), the training-file importer, and the open-items list in its README. Never put
  clips or personal footage in this public repo.
- **Claude chat version:** the same `index.html` also runs as a claude.ai artifact ("Shot tracer"), updated from the
  chat in his "Growing my Instagram/tiktok page" project. That version uses claude.ai's database, assets and
  downloads; this repo's version uses `platform.js` instead. Keep both working (see "Platforms").

## Files
- `index.html`: the whole app (HTML, CSS, one big script, about 230 KB). There's no build step.
- `platform.js`: stands in for claude.ai services when hosted on GitHub Pages: share-sheet saving, optional
  Supabase sync (`config.js` keys blank means everything stays on the device). Skipped when `window.claude` exists.
- `ff/`: ffmpeg.wasm, used for trimming, converting iPhone HEVC, backup copies and Reels.
- `courses/index.json` plus `courses/s00.json` to `s23.json`: built-in course search with 437 WA and OR courses,
  built from OpenStreetMap (© OpenStreetMap contributors, ODbL; keep the credit on the map).
  - Index rows: `[id, name, place, lat, lon, holesMapped, shard]`.
  - Shards: `{id: {holes: [[ref, par, [x, y, ...]]], f: [[kind, [x, y, ...]]]}}`.
  - Coordinates are local metres around the course centre (x east, y south); kinds are w/f/t/g/b.
  - Multi-course clubs are split into separate ids: Willows Run `…e/c/h`, Gold Mountain `…o/c`, Avalon `…n/w/s`.

## How the app works (main pieces in index.html)
- **Seven-step wizard:** Trim → Impact → Landing → Ball flight → Fine-tune → Extras → Finish (`buildWizard`, `wGo`).
  - Trim has the course, tee and hole pickers.
  - Landing has the hole map and the "Approach shot" switch.
- **The line comes from a real ball flight** (`flySim`, `flyFit`, `fly`, `lineAt`): launch, drag, backspin lift, sidespin and
  a phone camera behind the ball, fitted to the seen or tapped points and the landing. Shape and pace come from the same
  physics.
  - Shape and timing are separate. The path is the flight plus one gentle bend (finer bends only with 8+ points), so it is
    always a clean curve that ends exactly on Lands. Jitter in the points only shifts *when* the tip arrives. Never bend
    the line through every dot: that gave visible corners and flat pieces (Andrew spotted it).
  - After the last seen point the tip keeps a minimum pace (`PACE`, eased in over `PACE_IN` seconds), because a real ball
    seen from behind all but stops on screen at the top.
  - Sliders and line drags are added on top as the difference between the edited curve and `S.fit`.
  - The Bézier and timing spline below are the fallback: no tracked points, Follow off, or the fit fails.
- **The fallback line** is a cubic Bézier `K={P,C1,C2,E}` from the ball at impact to the landing spot.
  - `applyFit` fits it to the tracked or tapped ball points (Nelder–Mead), and handles a ball that left through the top
    (`exitTop`) or was still climbing (`rising`).
- **Fallback timing:** `timeFit` maps each tracked or tapped point to how far along the line it is, then `monoSpline`, then
  `keepMoving`, which gives the tip a minimum pace after the last seen point.
  - `progress` and `flight` draw the line and the moving tip.
- **Ball tracking:** `detect` scans frame by frame, with a slow 0.12x replay pass when frames were skipped. It accepts
  faint dots on the sky and bridges short gaps.
- **Hand taps** (`m:1` in `S.trail`) replace the AI track.
  - While tapping (`S.mode==='trace'`) the line is hidden on screen so it can't cover the ball; Done or changing step
    (`doneTrace`) brings it back. Exports always draw it.
  - Done never leaves an empty picture: `tapsFixTime` moves the landing *time* later when taps show the ball still flying after it
    (never Lands itself), and the video goes back to the landing if the line had already faded. Lands is carried on past the
    frame only when the ball was really seen beyond it (`flewPast`). Test: `donetap.py`.
- **Frame buttons** step real frames (`readFrames` reads the frame times from the MP4/MOV; `framesOn`, `ahead`). `STEP`
  (1/60 s) is only the fallback. Test: `frames.py`.
- **Impact finder:** `autoImpact` and `soundPeaks` find the strike sound (ffmpeg pulls the audio for iPhone .mov), then
  `findBallAt` checks for a still ball that disappears.
- **Courses:**
  - Real scorecard tees live in `REALTEES`, keyed by course id. There are 16 courses so far, including Chambers Bay,
    Walter Hall, Lake Spanaway and the clubs on his list.
  - Other map courses get Back/Middle/Forward tees worked out from the tee boxes on the map (`osmTeeSets`).
  - The Home Course is built in (`BUILT`, `OSM_HOME`) with Dynamite, Black, Gold, Blue and White tees.
- **Map → video landing** (Landing step, `mLink`): `projectToVideo` needs one spot seen in both map and video to know where the
  camera faced (`map.cal`). Either the green, or, when the green is out of the picture (doglegs), the fairway (`cal.fw`, `fwSpot`).
  Marking the fairway as the green threw Lands far left. Unticking restores Lands (`map.was`). Test: `fairway.py`.
- **Pin:** Extras → Hole map has a close-up of the green (`pinEd`, `pinDraw`). A placed pin is kept per hole (`map.pinM` in map
  metres, `map.pinD` for drawn or picture holes), carries to the next shot on that hole, and never moves Lands. Test: `pin.py`.
- **Export** goes frame by frame (`exportFrames`: plays the clip muted, checks off every picture, seeks for any it skipped,
  encodes with WebCodecs, `mp4Of` wraps it, `addSound` puts the clip's sound under it). A stall can only slow it down. The old
  real-time recorder (`exportLive`) is the backup for browsers without `VideoEncoder`; it froze the picture when the phone
  stalled. App details logs each export. Test: `export.py` (forces a stall).
- **Storage:**
  - Projects save locally (localStorage and IndexedDB) and to the cloud database.
  - Edits are kept twice on the device (`lsPut`: localStorage plus the `shot-tracer-edits` IndexedDB), newest wins, and are
    saved the moment he leaves the app (`leaving`). `openDB` reconnects when iOS cuts the storage link in the background.
  - If iOS shuts the page down, the app reopens the same project, step and moment (`tracerOpen`, `openSet`); going Home
    clears it, and it gives up after three failed opens. `checkClip`/`revive` reload a clip iOS let go of. Test: `resume.py`.
  - Clips on the device go through `keepClip`/`getClip`: each is read back to check it, with a fallback in plain chunks
    (`shot-tracer-clips`); clips under 80 MB are kept both ways. `#clipSt` says when a clip is still saving or wasn't stored.
    The un-applied trim marks (`cutA`/`cutB`) are saved too.
  - Home → App details (top of the screen) shows `VER` and a short activity log (`tlog`); the "pick the video" screen shows the last lines. Ask
    for a screenshot of it when he reports lost work. Bump `VER` on every push: Home uses it to offer "Update the app".
  - Clips are backed up as an H.264 copy (`cloudCopy`). If a clip won't play on a device, the app loads that backup
    (`useCloudCopy`) before offering to convert.
- **Training data:** each export saves a training record (`saveTraining`). Home → "Export training data" downloads
  them all; `shot-tracer-data/scripts/import_training.py` adds them to the data repo.

## Product rules (from Andrew; don't break these)
- **The tracer must look natural for every user.** It needs a believable arc, and the tip's speed should change only
  gradually over the flight: fast off the club, easing over the peak, a steady descent.
  - Never pause, hover, jump or take a sharp turn.
  - After the last seen point, carry on in the ball's direction; don't bend straight to the landing spot.
  - Taps all the way to landing must be used (that was a bug).
- **Lands never moves by itself.** Reopening a project, updated course data or a new landing time must not move it; with
  the map placing it, it follows only a change he makes to the hole or map (`mapSig`). Test: `landkeep.py`.
- Hand taps beat the AI. Keep his taps when he re-marks the impact.
- The trim start/end is the export range. Any clip length is fine.
- Scorecard overlay: shot 1 fades in, later shots stay solid, the last shot of the hole fades out. Course, hole,
  player and shot count carry to the next clip until the hole is finished.
- No auto captions. Exports save like his other videos.
- Don't use Google or Apple satellite imagery. Map data is OpenStreetMap only, with credit.

## Working rules
- Never commit secrets: keys, passwords, `.env`. `config.js` keys stay blank in the repo.
- **Don't add GitHub Actions workflows** (`.github/workflows`) unless Andrew asks for one himself. A workflow push
  was blocked once; ask him first.
- Make small, tested changes. Commit with a plain message and push to `main` only when it works.
- When reporting back, say what changed and how to see it ("close and reopen the app"). Keep it short and in plain
  words.

## Testing
There is no test suite in this repo. The Playwright scripts and test clips are in `shot-tracer-data`:
`scripts/app-tests/` and `clips/`.
- Serve a copy of the app locally with test hooks added just before the last `}` before `</script>`, e.g.
  `window.T={S,ui,wGo,curveK,b3,flight,applyFit,setApex,detect,tapAt,vid,autosave,progress};`.
  The scripts expect port 8772. Their file paths point at the old chat workspace (`/tmp/tapp`, `/home/claude/...`),
  so adjust them first.
- `node scripts/app-tests/pace.mjs path/to/index.html` scores the line on every clip in seconds, no browser needed: tip
  distance from the seen ball, corners, wiggles, stutters, stalls, and going backwards off the ball. Run it before and after any line change.
- `python3 scripts/app-tests/run.py WORKDIR wiz taps hover ...` sets up the hooks, clips and paths and runs the browser
  tests three at a time. `look` saves pictures of the finished line.
- Key checks:
  - `wiz.py`: full walkthrough and export.
  - `taps.py`: hand taps follow the ball (IMG_7915).
  - `hover.py` (IMG_8075_31), `p8078.py` (IMG_8078_44) and `r8081.py` (IMG_8081_38): line shape, pace, and
    timing against taps. On 8081 with all 47 taps, the tip averages about 4 px off and about 24 px at worst.
  - `tee.py`, `tees3.py`, `pnw.py`: courses, tees and offline search.
  - `negimp.py`: a broken impact time is cleared and found again.
  - `appr.py`: Trim course pickers and Approach shot.
  - `conv2.py`: falls back to the saved copy instead of Convert.
- Run `node --check` on the extracted script after every edit.

## Open items
- **Pointed peak:** on very narrow flights seen from behind (IMG_8081_38) the top of the line can still look pointed.
- **Courses:** add real scorecards for more courses as he plays them; send him a scorecard photo to confirm when
  unsure. Some map holes are drawn short, e.g. Trophy Lake #10.
- **Training data:** add more clips (Home Course, Walter Hall), label ball flight frame by frame, then train a small
  in-browser ball detector. The current impact-finder misses are listed in the data repo README.
- **Slow-motion clips:** these need the 90-frame tracking cap lifted.
- **Sync:** Supabase sync between phone and computer is ready but not switched on (needs his keys in `config.js`).
- **Product:** real phone app, accounts and payments later, plus a privacy policy before users' clips are used for
  training.
