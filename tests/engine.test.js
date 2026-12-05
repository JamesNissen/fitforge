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

// split choice (equipment list is unused here, but must be valid)
const prof = { level:'intermediate', goal:'muscle', minutes:45, equipment: E.PRESETS['full-gym'].items, days:6 };
const done = (date, dayType, ms) => ({ id:date, date, dayType, createdAt: 1, exercises: ms.map(m => ({ exId:'x', name:'x', p:[m], s:[], sets:[{done:true,w:1,r:1}] })) });
let c = E.chooseDay(prof, [done('2026-12-03','push',['chest','shoulders','triceps'])], today); console.log('after push ->', c.type, c.advice);
c = E.chooseDay(prof, [done('2026-12-01','legs',['quads'])], today); console.log('after legs ->', c.type);
c = E.chooseDay({...prof, days:4}, [done('2026-12-03','upper',['chest','back','shoulders'])], today); console.log('4d after upper ->', c.type);
c = E.chooseDay({...prof, days:4}, [done('2026-12-03',undefined,['quads','hamstrings','glutes'])], today); console.log('4d freeform legs yesterday ->', c.type, c.advice);
c = E.chooseDay({...prof, days:3}, [done('2026-12-03','fullA',['quads','chest','back'])], today); console.log('3d after fullA ->', c.type, c.advice);
if (bad) process.exit(1);
