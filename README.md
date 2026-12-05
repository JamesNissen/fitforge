# FitForge – workout builder & log

Mobile-first web app. No backend, no build step. Data stays in your browser's localStorage.

**Live app:** https://jamesnissen.github.io/fitforge/

## Run it locally
- Double-click `index.html` (works from `file://`), or serve the folder: `python3 -m http.server 8080` and open http://localhost:8080
- Over http(s) it is an installable PWA (manifest + service worker, works offline). On your phone, open the live link and use “Add to Home Screen”.

## Getting started
You start by checking off the exact equipment you have (free weights, racks and benches, cables and machines, bodyweight stations, and other gear). Quick presets cover Bodyweight only, Home dumbbells, Home gym, and a Full commercial gym. You can save more than one setup (for example “Home” and “Gym”) and pick which one applies when you build a workout. The app opens on the Workout tab: choose muscles (or tap “Suggest muscles for me”), how many exercises you want (or Auto to fit your time), then build. You can add suggested exercises to the session you’re building or logging.

## Weighted workouts
If your setup has loaded gear (dumbbells, barbell, EZ/trap bar, kettlebells, Smith machine, cables, or any selection machine), generated workouts are built around it. Loaded exercises come first and bodyweight moves are kept for core, for muscles nothing in your setup can load, and for short top-ups. Each session is also spread across the different machines and bars you have instead of repeating one. Bodyweight-only, bands-only and bodyweight-station setups work as before. You choose the actual weight yourself; the log and the overload tips are unchanged.

## Files
- `index.html`, `styles.css` – shell + design (dark mode follows the system, or set it in Profile)
- `data.js` – built-in exercise library (muscles, required equipment, difficulty, form cue)
- `engine.js` – workout generator, rotation, progression, stats (pure logic, no DOM)
- `app.js` – UI, storage, logging, import/export
- `sw.js`, `manifest.webmanifest`, `icon*.{svg,png}` – PWA bits
- `tests/` – `cd tests && npm install && npm test`

## Backup
More → Backup & restore → Export JSON. Import supports merge or replace.

## Show me
On Workout, Log, and the Library, tap **Show me** under an exercise to drop down a start and finish photo (when we have one), a play/pause 2-frame view, the form cue, and short steps. Photos load only when you open the dropdown.

## Photo credits
Start- and finish-position photos come from the [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (yuhonas/free-exercise-db), released into the public domain under the [Unlicense](https://unlicense.org). The earlier [wrkout/exercises.json](https://github.com/wrkout/exercises.json) dataset it was based on is also Unlicense. See `img/exercises/LICENSE.md`. If an exercise has no good match, FitForge shows a “no picture yet” note plus the cue and steps instead of a photo of a different movement.

Not medical advice. Check with a doctor if you have a condition, and stop if you feel pain.
