global.window = undefined;
require('../data.js'); const FF = require('../engine.js'); const E = FF.E;
const levels = E.LEVELS, goals = E.GOALS, durs = E.DURATIONS;
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;}}
let n = 0, bad = 0, minEx = 99;
function fail(m){ bad++; if (bad < 30) console.log('FAIL', m); }
function check(w, prof, label){
  n++;
  const eqs = E.equipSet(prof.equipment);
  const ids = new Set();
  if (!w) return fail(label+': null');
  if (w.exercises.length < 3) fail(label+': only '+w.exercises.length+' exercises');
  minEx = Math.min(minEx, w.exercises.length);
  w.exercises.forEach(e => {
    const ex = E.BYID[e.id];
    if (!ex) return fail(label+': unknown '+e.id);
    if (!E.isAvailable(ex, eqs)) fail(label+': unavailable equipment '+e.id+' needs '+JSON.stringify(ex.need));
    if (ids.has(e.id)) fail(label+': dup '+e.id); ids.add(e.id);
    if (!(e.sets >= 2 && e.sets <= 5)) fail(label+': sets '+e.sets);
    if (prof.level==='beginner' && e.sets > 3) fail(label+': beginner sets');
    if (!(e.rest >= 15 && e.rest <= 240)) fail(label+': rest');
    if (e.timed ? !(e.secs && e.secs[0] < e.secs[1]) : !(e.reps && e.reps[0] < e.reps[1])) fail(label+': range');
    if (!e.rpe || !e.tempo) fail(label+': rpe/tempo');
    if (ex.t !== e.timed) fail(label+': timed mismatch');
  });
  if (!w.warmup.length) fail(label+': no warmup');
  if (w.estMin > w.minutes + 6) fail(label+': time '+w.estMin+' > '+w.minutes+' '+JSON.stringify(prof.equipment));
}
const today = '2026-12-04';

// Availability unit checks
const have = (items) => E.equipSet(items);
const av = (id, items) => E.isAvailable(E.BYID[id], have(items));
function expect(cond, msg){ if(!cond) fail(msg); else process.stdout.write(''); }
expect(!av('bb-bench', ['barbell']), 'bench press should need bench + rack, not just a barbell');
expect(!av('bb-bench', ['barbell','flat-bench']), 'bench press should need a rack too');
expect(av('bb-bench', ['barbell','flat-bench','squat-rack']), 'bench press with barbell + flat bench + rack');
expect(av('bb-bench', ['barbell','adjustable-bench','squat-rack']), 'adjustable bench counts as flat');
expect(!av('db-incline-press', ['dumbbells','flat-bench']), 'incline press needs an adjustable bench');
expect(av('db-incline-press', ['dumbbells','adjustable-bench']), 'incline press with adjustable bench');
expect(av('pushup', []), 'push-up is bodyweight');
expect(!av('pullup', []), 'pull-up needs a bar');
expect(av('pullup', ['pullup-bar']), 'pull-up with a bar');
expect(av('chest-dip', ['dip-station']), 'dip station');
expect(av('chest-dip', ['assisted-pullup']), 'assisted dip station counts');
expect(!av('machine-chest-press', E.PRESETS['home-gym'].items), 'chest press machine not in a home gym');
expect(av('bb-back-squat', E.PRESETS['home-gym'].items), 'back squat in a home gym');
expect(av('goblet-squat', ['kettlebells']), 'goblet squat allows kettlebells');
expect(!av('kb-swing', ['dumbbells']), 'KB swing needs kettlebells');
expect(av('trx-row', ['trx']) && !av('trx-row', ['bands']), 'TRX row needs TRX, not just bands');

// Migration
const mGym = E.migrateOldEquipment(['gym']);
expect(mGym.length === E.EQUIP_IDS.length, 'old gym -> full commercial list ('+mGym.length+' vs '+E.EQUIP_IDS.length+')');
const mBar = E.migrateOldEquipment(['barbell']);
expect(mBar.indexOf('barbell')>=0 && mBar.indexOf('squat-rack')>=0 && mBar.indexOf('flat-bench')>=0, 'old barbell -> barbell + rack + bench');
expect(JSON.stringify(E.migrateOldEquipment(['dumbbells','bands'])) === JSON.stringify(['dumbbells','bands']), 'old dumbbells+bands');
expect(E.migrateOldEquipment(['dumbbells','adjustable-bench','pullup-bar']).indexOf('adjustable-bench')>=0, 'already-new lists are left alone');
expect(E.migrateOldEquipment([]).length === 0, 'empty stays empty');
console.log('availability + migration checks done, failures so far', bad);

// Presets + random subsets
const combos = [];
Object.keys(E.PRESETS).forEach(k => combos.push({ name: 'preset:'+k, items: E.PRESETS[k].items.slice() }));
// also the legacy 16-style mapped presets
[['dumbbells'],['barbell'],['gym'],['bands'],['dumbbells','barbell'],['dumbbells','bands']].forEach((old,i) => {
  combos.push({ name: 'legacy-'+old.join('+'), items: E.migrateOldEquipment(old) });
});
for (let i = 0; i < 24; i++) {
  const rng = mulberry32(20261204 + i * 17);
  const items = E.EQUIP_IDS.filter(() => rng() < 0.28);
  combos.push({ name: 'rand-'+i, items });
}

combos.forEach(c => {
  for (const level of levels) for (const goal of goals) for (const minutes of durs) {
    const prof = { level, goal, minutes, equipment: c.items, days: 4 };
    for (const t of Object.keys(E.DAYS)) check(E.generateDay(prof, [], today, { type: t }), prof, `day ${t} ${level}/${goal}/${minutes}/${c.name}`);
    for (const m of E.MUSCLES) check(E.generatePick(prof, [m], [], today), prof, `pick ${m} ${level}/${goal}/${minutes}/${c.name}`);
    check(E.generatePick(prof, ['full'], [], today), prof, 'pick full '+c.name);
    check(E.generatePick(prof, ['chest','back','shoulders','biceps','triceps','quads','hamstrings','glutes','calves','core'], [], today), prof, 'pick all '+c.name);
    check(E.generatePick(prof, ['biceps','triceps'], [], today), prof, 'pick arms '+c.name);
  }
});
console.log('workouts checked', n, 'failures', bad, 'min exercises', minEx, 'combos', combos.length);


// ---------- weighted workouts built around the checked gear ----------
(function weightedChecks(){
  const today = '2026-12-04';
  const ws = [];
  Object.keys(E.PRESETS).forEach(k => ws.push({ name: 'preset:'+k, items: E.PRESETS[k].items.slice() }));
  [['dumbbells'],['barbell'],['gym'],['kettlebells'],['dumbbells','barbell'],['cable'],['leg-press','lat-pulldown']].forEach(o => ws.push({ name: 'legacy-'+o.join('+'), items: E.migrateOldEquipment(o) }));
  for (let i = 0; i < 40; i++) { const r = mulberry32(77 + i * 13); ws.push({ name: 'wrand-'+i, items: E.EQUIP_IDS.filter(() => r() < 0.3) }); }
  let setups = 0, sessions = 0, loadedN = 0, nonCoreN = 0, richSessions = 0, richBad = 0, worstRich = 1;
  let invariantBad = 0, noWeightedChanged = 0, spreadBad = 0, spreadN = 0;
  ws.forEach(c => {
    const eqs = E.equipSet(c.items);
    const weighted = E.hasWeightedGear(eqs);
    const nW = c.items.filter(i => E.WEIGHTED_ITEMS.indexOf(i) >= 0).length;
    if (!weighted) return;
    setups++;
    E.LEVELS.forEach(level => E.GOALS.forEach(goal => E.DURATIONS.forEach(minutes => {
      const prof = { level, goal, minutes, equipment: c.items, days: 4 };
      const cap = E.LEVELS.indexOf(level) + 1;
      Object.keys(E.DAYS).forEach(t => {
        const w = E.generateDay(prof, [], today, { type: t });
        const nc = w.exercises.filter(e => e.slotM !== 'core');
        if (!nc.length) return;
        const used = {}; w.exercises.forEach(e => { used[e.id] = 1; });
        const l = nc.filter(e => E.isWeighted(E.BYID[e.id], eqs)).length;
        sessions++; loadedN += l; nonCoreN += nc.length;
        // a bodyweight move may only appear when no unused loaded move could train that muscle
        nc.forEach(e => {
          if (E.isWeighted(E.BYID[e.id], eqs)) return;
          const alt = E.LIB.filter(x => x.pat !== 'cardio' && x.pat !== 'full' && !used[x.id] && E.isAvailable(x, eqs) && E.isWeighted(x, eqs) && x.p.indexOf(e.slotM) >= 0 && x.d <= Math.min(3, cap + 1));
          if (alt.length) { invariantBad++; if (invariantBad < 5) console.log('FAIL bodyweight', e.id, 'chosen though loaded options exist:', alt.slice(0,3).map(x => x.id), c.name, t, level); }
        });
        if (nW >= 8) { richSessions++; const f = l / nc.length; worstRich = Math.min(worstRich, f); if (f < 0.8) { richBad++; if (richBad < 5) console.log('FAIL <80% loaded', c.name, t, level, goal, minutes, l + '/' + nc.length); } }
        if (w.loaded !== w.exercises.filter(e => E.isWeighted(E.BYID[e.id], eqs)).length) { invariantBad++; console.log('FAIL w.loaded mismatch'); }
        // spread: a well-equipped 45+ min session should use several different machines/bars
        if (nW >= 15 && minutes >= 45 && ['push','pull','legs','upper','lower'].indexOf(t) >= 0) { spreadN++; if (w.gear.length < 3) { spreadBad++; if (spreadBad < 5) console.log('FAIL spread', c.name, t, level, w.gear); } }
      });
    })));
  });
  // setups without any loaded gear must behave as before (no weighted summary forced)
  [[], ['bands'], ['pullup-bar'], ['bands','pullup-bar','trx']].forEach(items => {
    const eqs = E.equipSet(items);
    const w = E.generateDay({ level: 'intermediate', goal: 'muscle', minutes: 45, equipment: items, days: 4 }, [], today, { type: 'upper' });
    if (w.weightedSetup || E.hasWeightedGear(eqs)) noWeightedChanged++;
    if (w.exercises.length < 3) noWeightedChanged++;
  });
  expect(E.hasWeightedGear(E.equipSet(['dumbbells'])) && !E.hasWeightedGear(E.equipSet(['bands','pullup-bar','flat-bench','trx'])), 'weighted gear detection');
  expect(!E.isWeighted(E.BYID['pushup'], E.equipSet(['dumbbells'])) && E.isWeighted(E.BYID['db-bench'], E.equipSet(['dumbbells','flat-bench'])), 'isWeighted for bodyweight vs dumbbell moves');
  expect(E.gearKey(E.BYID['seated-cable-row'], E.equipSet(['seated-row'])) === 'seated-row', 'gearKey picks the owned machine from an OR group');
  const overall = loadedN / nonCoreN;
  console.log('weighted setups', setups, 'sessions', sessions, 'loaded share (non-core)', overall.toFixed(3), '| rich setups (8+ loaded items):', richSessions, 'worst', worstRich.toFixed(2), '| spread sessions', spreadN);
  expect(invariantBad === 0, 'bodyweight chosen although a loaded option existed: ' + invariantBad);
  expect(richBad === 0 && richSessions > 500, 'rich setups should be at least 80% loaded (non-core), bad=' + richBad);
  expect(overall >= 0.9, 'overall loaded share should be >= 90%, got ' + overall.toFixed(3));
  expect(spreadBad === 0 && spreadN > 100, 'full-gym style sessions should spread over 3+ machines, bad=' + spreadBad);
  expect(noWeightedChanged === 0, 'bodyweight/bands-only setups still work');
  // presets with real gear are essentially all loaded
  ['home-db','home-gym','full-gym'].forEach(k => {
    const items = E.PRESETS[k].items, eqs = E.equipSet(items);
    let tt = 0, ll = 0;
    E.LEVELS.forEach(level => E.GOALS.forEach(goal => Object.keys(E.DAYS).forEach(t => {
      const w = E.generateDay({ level, goal, minutes: 45, equipment: items, days: 4 }, [], today, { type: t });
      w.exercises.filter(e => e.slotM !== 'core').forEach(e => { tt++; if (E.isWeighted(E.BYID[e.id], eqs)) ll++; });
    })));
    expect(ll / tt >= 0.95, k + ' should be >=95% loaded, got ' + (ll / tt).toFixed(3));
  });
  // pick mode: muscles with loaded options get them
  const gymItems = E.PRESETS['full-gym'].items, gymEqs = E.equipSet(gymItems);
  ['chest','back','shoulders','quads','hamstrings','glutes','biceps','triceps'].forEach(m => {
    const w = E.generatePick({ level: 'intermediate', goal: 'muscle', minutes: 45, equipment: gymItems, days: 4 }, [m], [], today);
    const l = w.exercises.filter(e => E.isWeighted(E.BYID[e.id], gymEqs)).length;
    expect(l === w.exercises.length, 'pick ' + m + ' in a full gym should be all loaded (' + l + '/' + w.exercises.length + ')');
  });
  // swap suggestions favor loaded moves first
  const wk = E.generateDay({ level: 'intermediate', goal: 'muscle', minutes: 45, equipment: gymItems, days: 4 }, [], today, { type: 'push' });
  const alts = E.alternatives(wk, 0, { level: 'intermediate', goal: 'muscle', equipment: gymItems });
  expect(alts.length && E.isWeighted(alts[0], gymEqs), 'first swap suggestion is a loaded move');
  console.log('weighted-workout checks done, failures so far', bad);
})();


// ---------- exact exercise counts + suggestions ----------
(function countAndSuggestChecks(){
  const today = '2026-12-05';
  let sessions = 0, shortOk = 0;
  const setups = [];
  Object.keys(E.PRESETS).forEach(k => setups.push({ name: 'preset:'+k, items: E.PRESETS[k].items.slice() }));
  [['dumbbells'],['barbell'],['gym'],['kettlebells'],['dumbbells','barbell']].forEach(o => setups.push({ name: 'legacy-'+o.join('+'), items: E.migrateOldEquipment(o) }));
  for (let i = 0; i < 16; i++) { const r = mulberry32(440 + i * 11); setups.push({ name: 'crand-'+i, items: E.EQUIP_IDS.filter(() => r() < 0.3) }); }
  setups.forEach(c => {
    const prof = { level: 'intermediate', goal: 'muscle', minutes: 45, equipment: c.items, days: 4 };
    const eqs = E.equipSet(c.items);
    [1, 3, 5, 8, 12].forEach(n => {
      ['chest','back','quads'].forEach(m => {
        const w = E.generatePick(prof, [m], [], today, { count: n });
        sessions++;
        if (!w) { fail(c.name+' count '+n+' '+m+': null'); return; }
        if (w.exercises.length > n) fail(c.name+' count '+n+' '+m+': too many '+w.exercises.length);
        if (w.exercises.length !== n) {
          if (!w.shortNote) fail(c.name+' count '+n+' '+m+': short '+w.exercises.length+' without a note');
          else shortOk++;
        }
        const ids = new Set();
        w.exercises.forEach(e => {
          const ex = E.BYID[e.id];
          if (!ex) return fail('unknown '+e.id);
          if (ids.has(e.id)) fail('dup '+e.id+' in exact count');
          ids.add(e.id);
          if (!E.isAvailable(ex, eqs)) fail('unavailable '+e.id+' in count workout '+c.name);
        });
      });
    });
    // suggestions: no dups, available gear only
    const built = E.generatePick(prof, ['chest','triceps'], [], today, { count: 5 });
    if (built && built.exercises.length) {
      const used = built.exercises.map(e => e.id);
      const adds = E.suggestAdds(prof, used, ['chest','triceps'], [], { n: 5, seed: 9, today });
      if (adds.length > 5) fail('too many suggestions');
      adds.forEach(ex => {
        if (used.indexOf(ex.id) >= 0) fail('suggestion duplicates workout: '+ex.id);
        if (!E.isAvailable(ex, eqs)) fail('suggestion uses missing gear: '+ex.id+' '+c.name);
      });
      if (adds.length) {
        const w2 = E.appendExercise(JSON.parse(JSON.stringify(built)), adds[0].id, prof);
        if (w2.exercises.length !== built.exercises.length + 1) fail('append did not grow the workout');
      }
    }
  });
  const sm = E.suggestMuscles({ level: 'intermediate', goal: 'muscle', minutes: 45, equipment: E.PRESETS['full-gym'].items, days: 4 }, [], today);
  expect(sm.type === 'upper' && sm.muscles.indexOf('chest') >= 0, 'suggest muscles for a fresh 4-day split starts with upper: '+JSON.stringify(sm));
  const gym = { level: 'intermediate', goal: 'muscle', minutes: 45, equipment: E.PRESETS['full-gym'].items, days: 4 };
  const w5 = E.generatePick(gym, ['chest','triceps'], [], today, { count: 5 });
  expect(w5.exercises.length === 5, 'full gym chest+triceps count 5');
  const adds = E.suggestAdds(gym, w5.exercises.map(e => e.id), ['chest','triceps'], [], { n: 5, seed: 3 });
  expect(adds.length >= 3 && adds.length <= 5, '3-5 suggestions on a full gym');
  expect(adds.every(ex => w5.exercises.every(e => e.id !== ex.id)), 'suggestions exclude workout exercises');
  expect(adds.every(ex => E.isAvailable(ex, E.equipSet(gym.equipment))), 'suggestions only use available gear');
  console.log('exact-count + suggestion checks:', sessions, 'sessions,', shortOk, 'short-with-note, failures', bad);
})();


// split choice (equipment list is unused here, but must be valid)
const prof = { level:'intermediate', goal:'muscle', minutes:45, equipment: E.PRESETS['full-gym'].items, days:6 };
const done = (date, dayType, ms) => ({ id:date, date, dayType, createdAt: 1, exercises: ms.map(m => ({ exId:'x', name:'x', p:[m], s:[], sets:[{done:true,w:1,r:1}] })) });
let c = E.chooseDay(prof, [done('2026-12-03','push',['chest','shoulders','triceps'])], today); console.log('after push ->', c.type, c.advice);
c = E.chooseDay(prof, [done('2026-12-01','legs',['quads'])], today); console.log('after legs ->', c.type);
c = E.chooseDay({...prof, days:4}, [done('2026-12-03','upper',['chest','back','shoulders'])], today); console.log('4d after upper ->', c.type);
c = E.chooseDay({...prof, days:4}, [done('2026-12-03',undefined,['quads','hamstrings','glutes'])], today); console.log('4d freeform legs yesterday ->', c.type, c.advice);
c = E.chooseDay({...prof, days:3}, [done('2026-12-03','fullA',['quads','chest','back'])], today); console.log('3d after fullA ->', c.type, c.advice);
if (bad) process.exit(1);
