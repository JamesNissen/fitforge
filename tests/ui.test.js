const { JSDOM, VirtualConsole } = require('jsdom');
const path = require('path');
const assert = require('assert');
const http = require('http'), fs = require('fs');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]); if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; errors.push('HTTP 404 ' + p); return res.end('nf'); }
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f));
});
let BASE;
const errors = [];
function boot(store, hash) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push('jsdomError: ' + (e.detail || e.message)));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  vc.on('warn', (...a) => errors.push('console.warn: ' + a.join(' ')));
  return JSDOM.fromURL(BASE + '/index.html' + (hash || ''), { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.scrollTo = () => {}; w.confirm = () => true;
      w.addEventListener('error', e => errors.push('window error: ' + e.message));
      if (store) Object.keys(store).forEach(k => w.localStorage.setItem(k, store[k]));
    }
  }).then(dom => new Promise(res => { if (dom.window.document.readyState === 'complete') res(dom); else dom.window.addEventListener('load', () => res(dom)); }));
}
const snapshot = dom => { const o = {}; const ls = dom.window.localStorage; for (let i = 0; i < ls.length; i++) o[ls.key(i)] = ls.getItem(ls.key(i)); return o; };
let dom;
const $ = (a, b) => (b ? a : dom).window.document.querySelector(b || a);
const $$ = (a, b) => Array.from((b ? a : dom).window.document.querySelectorAll(b || a));
function click(dom, el) { assert(el, 'click target missing'); el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); }
function clickAct(dom, act, attrs) { const sel = '[data-act="' + act + '"]' + Object.entries(attrs || {}).map(([k, v]) => '[data-' + k + '="' + v + '"]').join(''); click(dom, $(dom, sel)); }
function typeInto(dom, el, v) { assert(el, 'input missing'); el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); }
function change(dom, el, v) { if (v !== undefined) { if (el.type === 'checkbox') el.checked = v; else el.value = v; } el.dispatchEvent(new dom.window.Event('change', { bubbles: true })); }
const nav = (dom, h) => { dom.window.location.hash = '#/' + h; dom.window.dispatchEvent(new dom.window.HashChangeEvent('hashchange')); };
let steps = 0; const ok = m => { steps++; console.log('  ✓ ' + m); };

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); BASE = 'http://127.0.0.1:' + server.address().port;
  dom = await boot();
  const FF = () => dom.window.FF;
  assert(FF().E.LIB.length >= 80); ok('library has ' + FF().E.LIB.length + ' exercises');
  assert($('#app').textContent.includes('Welcome to FitForge')); ok('onboarding shown on first run');
  assert($('#app').textContent.includes('What equipment do you have')); ok('equipment is the first onboarding step');
  assert($('[data-act="eq-preset"][data-v="full-gym"]')); ok('presets are shown');
  assert(!$('[data-act="onboard-save"]'), 'save is not on step 1'); ok('profile questions come later');
  clickAct(dom, 'eq-preset', { v: 'home-db' });
  assert(FF().app.state() && true);
  // tick a couple of extra items on top of the preset
  clickAct(dom, 'eq-toggle', { v: 'bands' });
  clickAct(dom, 'eq-preset', { v: 'full-gym' }); // commercial gym pre-ticks everything
  const ticked = $$(dom, '.eq-item.sel').length;
  assert(ticked === dom.window.FF.E.EQUIP_IDS.length, 'full gym ticks all '+ticked); ok('full commercial gym preset ticks every item (' + ticked + ')');
  typeInto(dom, $('#eq-name'), 'My gym');
  typeInto(dom, $('#eq-other-in'), 'Sled');
  clickAct(dom, 'eq-add-other');
  assert($('#app').textContent.includes('Sled')); ok('custom equipment added');
  clickAct(dom, 'onboard-next');
  assert($('#app').textContent.includes('About you')); ok('step 2 is level/goal/time');
  assert($('#app').textContent.includes('not medical advice')); ok('safety note on onboarding');
  assert($('[data-act="onboard-save"]').disabled); ok('save disabled until safety ack');
  clickAct(dom, 'form', { k: 'level', v: 'intermediate' });
  clickAct(dom, 'form', { k: 'goal', v: 'strength' });
  clickAct(dom, 'form', { k: 'minutes', v: '45' });
  clickAct(dom, 'form', { k: 'days', v: '4' });
  change(dom, $('#ack'), true);
  clickAct(dom, 'onboard-save');
  const st0 = FF().app.state();
  assert(st0.profile.level === 'intermediate' && st0.profile.days === 4); ok('profile saved');
  assert(st0.equipmentProfiles.length === 1 && st0.equipmentProfiles[0].name === 'My gym'); ok('equipment profile saved as My gym');
  assert(st0.equipmentProfiles[0].items.length === FF().E.EQUIP_IDS.length); ok('full gym items stored');
  assert(st0.equipmentProfiles[0].other.indexOf('Sled') >= 0); ok('other equipment stored');
  assert(st0.profile.equipment.indexOf('chest-press-machine') >= 0); ok('active equipment synced to profile');
  assert($('#app h1').textContent.includes('Workout')); ok('app opens on the Workout builder');
  assert(!$('[data-tab="today"]') && !$('a[href="#/today"]')); ok('Today tab and link are gone');
  assert($('[data-act="pick-count"][data-v="auto"]') && $('[data-act="pick-count"][data-v="auto"]').classList.contains('sel')); ok('How many exercises defaults to Auto (fit my time)');
  assert($('[data-act="pick-count"][data-v="12"]')); ok('count selector goes up to 12');
  assert($('#app').textContent.includes('workout streak') && $('#app').textContent.includes('days this week')); ok('streak and days-this-week stats are on Workout');
  assert($('#app').textContent.includes('My gym') || $('#app').textContent.includes('Training with')); ok('equipment switcher is on Workout');
  nav(dom, 'today');
  assert($('#app h1').textContent.includes('Workout') && !$('#app').textContent.includes("Today's workout")); ok('#/today lands on the Workout home');
  clickAct(dom, 'suggest-muscles');
  assert($('[data-act="suggest-muscles"]').classList.contains('sel')); ok('Suggest muscles for me pre-selects a split');
  clickAct(dom, 'pick-count', { v: '6' });
  clickAct(dom, 'pick-go');
  assert($$(dom, '.ex').length === 6); ok('exact count generates 6 exercises');
  const title0 = $('#app h2').textContent; console.log('    workout:', title0);
  assert(title0 === 'Upper body'); ok('suggested muscles built an Upper body session');
  assert($('#gearline') && /Weighted session/.test($('#gearline').textContent)); ok('Workout shows the weighted-session summary for a gym setup');
  const loadedEx = $$(dom, '.ex').length; const nonBw = $$(dom, '.ex').filter(el => !/Bodyweight/.test(el.querySelector('.chips').textContent)).length;
  assert(nonBw / loadedEx >= 0.8, 'most exercises use equipment'); ok('most Workout exercises use the checked equipment (' + nonBw + '/' + loadedEx + ')');
  const smBtn = $('.showme-btn'); assert(smBtn, 'Show me button missing');
  const smPanel = smBtn.parentNode.querySelector('.showme-panel');
  assert(smPanel && smPanel.hidden); ok('Show me starts collapsed');
  const smImg = smPanel.querySelector('img');
  if (smImg) assert(!smImg.getAttribute('src'), 'image should not load until expanded');
  click(dom, smBtn);
  assert(!smPanel.hidden && smBtn.getAttribute('aria-expanded') === 'true'); ok('Show me expands');
  if (smImg) {
    assert(smImg.getAttribute('src'), 'image src set on expand');
    assert(smPanel.querySelectorAll('img[src]').length >= 2); ok('start and finish photos lazy-loaded');
  } else {
    assert(smPanel.textContent.includes('No picture yet')); ok('fallback shown when there is no photo');
  }
  assert(smPanel.querySelectorAll('.showme-steps li').length >= 2); ok('steps listed in the dropdown');
  if (smPanel.querySelector('[data-act="showme-play"]')) {
    click(dom, smPanel.querySelector('[data-act="showme-play"]'));
    assert(smPanel.querySelector('.showme-pics').classList.contains('playing')); ok('play starts the 2-frame view');
    click(dom, smPanel.querySelector('[data-act="showme-play"]'));
    assert(!smPanel.querySelector('.showme-pics').classList.contains('playing')); ok('pause stops the animation');
  }
  click(dom, smBtn);
  assert(smPanel.hidden && smBtn.getAttribute('aria-expanded') === 'false'); ok('Show me collapses on second tap');
  // swap
  const firstName = $('.ex h3').textContent;
  clickAct(dom, 'swap', { i: '0' });
  assert(!$('#sheet').hidden); const pick = $('#sheet [data-act="swap-pick"]'); const newName = pick.querySelector('b').textContent;
  click(dom, pick);
  assert($('.ex h3').textContent === newName && newName !== firstName); ok('swap exercise: ' + firstName + ' -> ' + newName);
  // shuffle keeps the chosen count
  clickAct(dom, 'shuffle', { mode: 'pick' }); assert($$(dom, '.ex').length === 6); ok('shuffle keeps the chosen exercise count');
  // suggestions on the builder
  assert($$(dom, '#suggested [data-act="add-sug"]').length >= 3); ok('Suggested to add shows 3+ ideas');
  const usedBefore = $$(dom, '.ex h3').map(h => h.textContent);
  $$(dom, '#suggested [data-sug]').forEach(el => assert(!usedBefore.includes(el.querySelector('h3').textContent), 'suggestion duplicates '+el.querySelector('h3').textContent));
  ok('suggestions exclude exercises already in the workout');
  const sugId = $('[data-act="add-sug"]').getAttribute('data-id');
  const sugName = $('[data-sug="'+sugId+'"] h3').textContent;
  const beforeAdd = $$(dom, '.ex').length;
  click(dom, $('[data-act="add-sug"][data-id="'+sugId+'"]'));
  assert($$(dom, '.ex').length === beforeAdd + 1 && $$(dom, '.ex h3').map(h => h.textContent).includes(sugName)); ok('add-from-suggestion on the builder');
  assert(!$('[data-sug="'+sugId+'"]')); ok('added exercise leaves the suggestion list');
  // custom muscle pick + auto count
  clickAct(dom, 'pick-toggle', { v: 'chest' }); clickAct(dom, 'pick-toggle', { v: 'triceps' });
  // those toggles may add or remove depending on current selection (upper = chest/back/shoulders)
  // force just chest + triceps
  ['chest','back','shoulders','biceps','triceps','quads','hamstrings','glutes','calves','core','full'].forEach(m => {
    const btn = $('[data-act="pick-toggle"][data-v="'+m+'"]');
    const on = btn && btn.classList.contains('sel');
    if (m === 'chest' || m === 'triceps') { if (!on) click(dom, btn); }
    else if (on) click(dom, btn);
  });
  clickAct(dom, 'pick-count', { v: '4' }); clickAct(dom, 'pick-min', { v: '30' }); clickAct(dom, 'pick-go');
  console.log('TITLE', $('#app h2') && $('#app h2').textContent, 'N', $$(dom, '.ex').length, 'sel', $$(dom, '[data-act=pick-toggle].sel').map(b=>b.textContent.trim()), 'count', $$(dom, '[data-act=pick-count].sel').map(b=>b.textContent.trim()), 'snippet', $('#app').textContent.includes('Chest')); ok('muscle pick with exact count 4: ' + $$(dom, '.ex').length + ' exercises');
  clickAct(dom, 'shuffle', { mode: 'pick' }); assert($$(dom, '.ex').length === 4); ok('pick shuffle works');
  clickAct(dom, 'pick-toggle', { v: 'full' }); clickAct(dom, 'pick-count', { v: 'auto' }); clickAct(dom, 'pick-go'); assert($$(dom, '.ex').length >= 3); ok('pick incl. full body');
  // log from the built workout
  clickAct(dom, 'log-from', { mode: 'pick' });
  assert($('[data-bind="title"]').value.length > 0); let nEx = $$(dom, '.card.ex[data-exi]').length; assert(nEx >= 3); ok('log prefilled from generated workout (' + nEx + ' exercises)');
  // suggestions on the Log screen
  assert($$(dom, '#suggested [data-act="add-sug"]').length >= 1); ok('Log shows suggested exercises to add');
  const logSug = $('[data-act="add-sug"]').getAttribute('data-id');
  click(dom, $('[data-act="add-sug"][data-id="'+logSug+'"]'));
  nEx = FF().app.draft().exercises.length;
  assert(nEx === $$(dom, '.card.ex[data-exi]').length && nEx >= 4); ok('add-from-suggestion on Log');
  assert(FF().app.draft().exercises.some(e => e.exId === logSug && e.sets && e.sets.length >= 2)); ok('added Log exercise is pre-filled with default sets');
  const d = FF().app.draft(); const sets0 = d.exercises[0].sets.length;
  // reload mid-draft (draft persistence)
  dom = await boot(snapshot(dom), '#/log'); assert(FF().app.draft() && FF().app.draft().exercises.length === nEx); ok('draft survives reload');
  // fill first exercise: all sets at top of range w/ weight 100
  const ex0 = FF().app.draft().exercises[0]; const hi = ex0.range[1];
  for (let j = 0; j < sets0; j++) {
    typeInto(dom, $(dom, '[data-setf="w"][data-i="0"][data-j="' + j + '"]') || $('[data-setf="w"][data-i="0"][data-j="' + j + '"]'), '100');
    typeInto(dom, $('[data-setf="r"][data-i="0"][data-j="' + j + '"]'), String(hi));
    clickAct(dom, 'done', { i: '0', j: String(j) });
  }
  assert(!$('#rest').hidden); ok('rest timer starts when a set is ticked');
  clickAct(dom, 'rest-stop');
  // tick another set w/o numbers (auto-fills target)
  clickAct(dom, 'done', { i: '1', j: '0' }); assert($('[data-setf="r"][data-i="1"][data-j="0"]').value !== ''); ok('tick auto-fills target reps');
  typeInto(dom, $('[data-exnote="0"]'), 'felt strong');
  clickAct(dom, 'add-set', { i: '0' }); assert(FF().app.draft().exercises[0].sets.length === sets0 + 1); ok('add set');
  clickAct(dom, 'rm-set', { i: '0' }); assert(FF().app.draft().exercises[0].sets.length === sets0); ok('remove set');
  // custom exercise
  clickAct(dom, 'add-ex'); typeInto(dom, $('#addq'), 'squat'); assert($$(dom, '#addlist [data-act="add-pick"]').length >= 3); ok('add-exercise search');
  typeInto(dom, $('#cname'), 'Sled push'); clickAct(dom, 'cmus', { v: 'quads' }); clickAct(dom, 'csave');
  assert(FF().app.state().custom.length === 1 && FF().app.draft().exercises.length === nEx + 1); ok('custom exercise created and added');
  typeInto(dom, $('[data-bind="duration"]'), '52');
  clickAct(dom, 'draft-save');
  const st = FF().app.state(); assert(st.logs.length === 1); const log = st.logs[0];
  assert(log.exercises[0].sets.every(s => s.done && s.w === '100') && log.duration === 52); ok('workout saved (' + log.exercises.length + ' exercises, dayType=' + log.dayType + ')');
  assert(FF().app.draft() === null); ok('draft cleared after save');
  assert($('#app').textContent.includes('felt strong')); ok('detail view shows notes');
  // reload and verify
  dom = await boot(snapshot(dom), '#/history'); assert(FF().app.state().logs.length === 1 && $('#app').textContent.includes(log.title)); ok('history persists across reload');
  assert($('#app').textContent.includes('1') && $('#app').textContent.includes('Weekly volume')); ok('stats + weekly volume render');
  const vol = FF().E.setVolumeByMuscle(FF().app.state().logs, FF().E.weekStart(FF().app.todayStr()), FF().E.addDays(FF().E.weekStart(FF().app.todayStr()), 6));
  console.log('    weekly volume:', JSON.stringify(vol)); assert(Object.values(vol).some(v => v > 0)); ok('weekly volume counts done sets');
  assert(FF().E.streak(FF().app.state().logs, FF().app.todayStr()).count === 1); ok('streak = 1');
  // progression suggestion: re-open today (same day) and log the same exercise again via freeform repeat
  nav(dom, 'log'); clickAct(dom, 'log-free'); clickAct(dom, 'add-ex');
  const exId0 = log.exercises[0].exId; click(dom, $('#addlist [data-act="add-pick"][data-id="' + exId0 + '"]') || (typeInto(dom, $('#addq'), FF().E.BYID[exId0].n), $('#addlist [data-act="add-pick"][data-id="' + exId0 + '"]')));
  const txt = $('.card.ex[data-exi="0"]').textContent;
  assert(txt.includes('Last time') && /Add weight|Stay at/.test(txt)); ok('shows last logged numbers + overload suggestion');
  console.log('    suggestion:', $('.tip').textContent);
  assert(/Add weight/.test(txt) && ['105', '110'].includes(FF().app.draft().exercises[0].sets[0].w)); ok('suggested weight prefilled (' + FF().app.draft().exercises[0].sets[0].w + ')');
  clickAct(dom, 'draft-discard'); assert(FF().app.draft() === null); ok('discard draft');
  // edit
  nav(dom, 'history/' + log.id); clickAct(dom, 'edit-log', { id: log.id });
  typeInto(dom, $('[data-bind="title"]'), 'Edited push'); clickAct(dom, 'draft-save');
  assert(FF().app.state().logs.length === 1 && FF().app.state().logs[0].title === 'Edited push' && FF().app.state().logs[0].id === log.id); ok('edit saves in place');
  // second log for variety, then delete
  nav(dom, 'log'); clickAct(dom, 'log-free'); typeInto(dom, $('[data-bind="title"]'), 'Freeform'); clickAct(dom, 'draft-save');
  assert(FF().app.state().logs.length === 1); ok('empty workout is rejected');
  clickAct(dom, 'add-ex'); click(dom, $('#addlist [data-act="add-pick"]')); typeInto(dom, $('[data-setf="r"][data-i="0"][data-j="0"]'), '10'); typeInto(dom, $('[data-setf="w"][data-i="0"][data-j="0"]'), '20'); clickAct(dom, 'draft-save');
  assert(FF().app.state().logs.length === 2 && FF().app.state().logs[1].exercises[0].sets[0].done === true); ok('freeform workout saved (numbers w/o tick counted via confirm)');
  const id2 = FF().app.state().logs[1].id; nav(dom, 'history/' + id2); clickAct(dom, 'del-log', { id: id2 });
  assert(FF().app.state().logs.length === 1); ok('delete workout');
  // export / import
  const ex = FF().app.exportData(); assert(ex.app === 'fitforge' && ex.logs.length === 1 && ex.profile);
  const json = JSON.stringify(ex);
  let dom2 = await boot(); const FF2 = () => dom2.window.FF;
  assert(FF2().app.importData(JSON.parse(json), 'replace') === null && FF2().app.state().logs.length === 1 && FF2().app.state().profile.days === 4); ok('import (replace) into a fresh app');
  assert(FF2().app.importData(JSON.parse(json), 'merge') === null && FF2().app.state().logs.length === 1); ok('import (merge) does not duplicate');
  assert(FF2().app.importData({ nope: 1 }, 'merge')); assert(FF2().app.importData({ logs: [{ date: 'bad', exercises: [] }] }, 'merge')); ok('invalid import rejected with message');
  // file import via the UI
  nav(dom, 'data');
  const input = $('#importfile');
  Object.defineProperty(input, 'files', { value: [new dom.window.File([json], 'b.json', { type: 'application/json' })] });
  change(dom, input); await new Promise(r => setTimeout(r, 200));
  assert(!$('#sheet').hidden && $('#sheet').textContent.includes('Import backup')); clickAct(dom, 'import-merge'); ok('file import flow via UI');
  // every route
  for (const r of ['workout', 'today', 'pick', 'log', 'history', 'more', 'library', 'profile', 'data', 'equipment', 'history/' + log.id, 'history/doesnotexist']) { nav(dom, r); assert($('#app').innerHTML.length > 50, r); if (r === 'today' || r === 'pick') assert($('#app h1').textContent.includes('Workout'), r+' should show Workout'); }
  ok('all routes render, and today/pick land on Workout');
  nav(dom, 'library'); const total = $$(dom, '#liblist .card').length; typeInto(dom, $('#libq'), 'curl'); const f = $$(dom, '#liblist .card').length; assert(f > 0 && f < total); change(dom, $('[data-act="lib-m"]'), 'biceps'); ok('library search/filter (' + total + ' -> ' + f + ')');
  typeInto(dom, $('#libq'), 'burpee'); change(dom, $('[data-act="lib-m"]'), 'all');
  const burpeeBtn = $('#liblist .showme-btn'); assert(burpeeBtn); click(dom, burpeeBtn);
  assert($('#liblist .showme-panel') && !$('#liblist .showme-panel').hidden);
  assert($('#liblist .showme-panel').textContent.includes('No picture yet')); ok('library Show me fallback for an unmatched exercise');
  click(dom, burpeeBtn);
  assert($('#liblist .showme-panel').hidden); ok('library Show me collapses');
  // profile edit
  nav(dom, 'profile'); clickAct(dom, 'form', { k: 'level', v: 'advanced' }); clickAct(dom, 'form', { k: 'unit', v: 'kg' }); clickAct(dom, 'form', { k: 'theme', v: 'dark' }); clickAct(dom, 'profile-save');
  assert(FF().app.state().profile.level === 'advanced' && FF().app.state().settings.unit === 'kg' && dom.window.document.documentElement.getAttribute('data-theme') === 'dark'); ok('profile/unit/theme edit');
  nav(dom, 'equipment'); clickAct(dom, 'eq-new'); typeInto(dom, $('#eq-name'), 'Home'); clickAct(dom, 'eq-preset', { v: 'home-db' }); clickAct(dom, 'eq-save');
  assert(FF().app.state().equipmentProfiles.length === 2); ok('second equipment profile created');
  const home = FF().app.state().equipmentProfiles.filter(p => p.name === 'Home')[0];
  assert(home && home.items.length === 1 && home.items[0] === 'dumbbells'); ok('Home profile is just dumbbells');
  clickAct(dom, 'eq-use', { id: home.id });
  assert(FF().app.state().profile.activeEquipmentId === home.id && FF().app.state().profile.equipment[0] === 'dumbbells'); ok('switching active setup updates generator equipment');
  nav(dom, 'workout');
  assert($('#app').textContent.includes('Home')); ok('Workout shows the active equipment setup');
  clickAct(dom, 'suggest-muscles'); clickAct(dom, 'pick-count', { v: '5' }); clickAct(dom, 'pick-go');
  const idsToday = $$(dom, '.ex h3').map(h => h.textContent).join('|');
  assert($$(dom, '.ex').length >= 1 && !/Barbell bench|Machine chest|Lat pulldown/i.test(idsToday), idsToday); ok('generator respects the Home (dumbbells) setup');
  // safety note in More
  nav(dom, 'more'); assert($('#app').textContent.includes('not medical advice')); ok('safety note on More');
  // v1 migration
  const v1 = { v: 1, profile: { level: 'beginner', goal: 'muscle', equipment: ['barbell'], minutes: 30, days: 3 }, settings: { unit: 'lb', theme: 'auto' }, logs: [], custom: [], today: null, pick: null };
  let dom3 = await boot({ 'fitforge.v1': JSON.stringify(v1) }, '#/today');
  const mig = dom3.window.FF.app.state();
  assert(mig.v === 2 && mig.equipmentProfiles.length === 1); ok('v1 profile is migrated');
  const migItems = mig.equipmentProfiles[0].items;
  assert(migItems.includes('barbell') && migItems.includes('squat-rack') && migItems.includes('flat-bench')); ok('old barbell category expands to barbell + rack + bench');
  assert(mig.profile.equipment.includes('squat-rack')); ok('migrated items are the active equipment');
  dom3.window.close();
  // reset
  nav(dom, 'data'); clickAct(dom, 'reset'); assert(FF().app.state().profile === null && $('#app').textContent.includes('Welcome') && $('#app').textContent.includes('What equipment do you have')); ok('reset erases everything');
  dom.window.close(); dom2.window.close(); server.close();
  console.log('\n' + steps + ' UI checks passed');
  if (errors.length) { console.log('CONSOLE/JS ERRORS:\n' + errors.join('\n')); process.exit(1); }
  console.log('No console errors.');
})().catch(e => { console.error('TEST FAILED:', e.stack || e); if (errors.length) console.log(errors.join('\n')); process.exit(1); });
