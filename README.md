# FitForge – workout builder & log

Mobile-first web app. No backend, no build step. Data stays in your browser's localStorage.

**Live app:** https://jamesnissen.github.io/fitforge/

## Run it locally
- Double-click `index.html` (works from `file://`), or serve the folder: `python3 -m http.server 8080` and open http://localhost:8080
- Over http(s) it is an installable PWA (manifest + service worker, works offline). On your phone, open the live link and use “Add to Home Screen”.

## Getting started
You start by checking off the exact equipment you have (free weights, racks and benches, cables and machines, bodyweight stations, and other gear). Quick presets cover Bodyweight only, Home dumbbells, Home gym, and a Full commercial gym. You can save more than one setup (for example “Home” and “Gym”) and pick which one applies when you generate a workout.

## Files
- `index.html`, `styles.css` – shell + design (dark mode follows the system, or set it in Profile)
- `data.js` – built-in exercise library (muscles, required equipment, difficulty, form cue)
- `engine.js` – workout generator, rotation, progression, stats (pure logic, no DOM)
- `app.js` – UI, storage, logging, import/export
- `sw.js`, `manifest.webmanifest`, `icon*.{svg,png}` – PWA bits
- `tests/` – `cd tests && npm install && npm test`

## Backup
More → Backup & restore → Export JSON. Import supports merge or replace.

Not medical advice. Check with a doctor if you have a condition, and stop if you feel pain.
