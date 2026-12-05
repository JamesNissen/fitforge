global.window = undefined;
require('../data.js');
require('../demos.js');
const fs = require('fs');
const path = require('path');
const FF = globalThis.FF;
const lib = FF.EXERCISES;
const demos = FF.DEMOS;
const root = path.join(__dirname, '..');
let bad = 0;
function fail(m){ bad++; console.log('FAIL', m); }
if (!demos || typeof demos !== 'object') { console.log('no DEMOS'); process.exit(1); }
const missing = lib.filter(e => !demos[e.id]);
if (missing.length) fail('library exercises without a demo entry: ' + missing.map(e => e.id).join(', '));
let photos = 0, fallbacks = 0, files = 0;
Object.keys(demos).forEach(id => {
  const d = demos[id];
  if (!d.steps || d.steps.length < 2) fail(id + ': needs at least 2 steps');
  if (d.frames && d.frames.length) {
    photos++;
    if (d.frames.length < 2) fail(id + ': expected 2 frames');
    d.frames.forEach(f => {
      const abs = path.join(root, f);
      if (!fs.existsSync(abs)) fail(id + ': missing file ' + f);
      else {
        files++;
        const sz = fs.statSync(abs).size;
        if (sz < 500) fail(id + ': file too small ' + f);
        if (sz > 70 * 1024) fail(id + ': file over 70KB ' + f + ' (' + sz + ')');
      }
    });
  } else {
    fallbacks++;
  }
});
const extra = Object.keys(demos).filter(id => !lib.some(e => e.id === id));
if (extra.length) fail('demos for unknown ids: ' + extra.join(', '));
console.log('demo entries', Object.keys(demos).length, 'photos', photos, 'fallbacks', fallbacks, 'files checked', files);
if (bad) process.exit(1);
console.log('demo file checks passed');
