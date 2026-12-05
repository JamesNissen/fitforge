/* FitForge engine: workout generation, history helpers, progression. Pure logic, no DOM. */
(function (root) {
  var FF = root.FF = root.FF || {};
  var LIB = FF.EXERCISES;
  var BYID = {};
  LIB.forEach(function (e) { BYID[e.id] = e; });

  var MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core'];
  var MUSCLE_LABEL = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes', calves: 'Calves', core: 'Core', full: 'Full body' };
  var MUSCLE_ORDER = ['quads', 'hamstrings', 'glutes', 'chest', 'back', 'shoulders', 'triceps', 'biceps', 'calves', 'core'];
  var LEVELS = ['beginner', 'intermediate', 'advanced'];
  var GOALS = ['strength', 'muscle', 'endurance'];
  var EQUIP_FAMILIES = ['bodyweight', 'dumbbells', 'barbell', 'gym', 'bands'];
  var EQUIP = EQUIP_FAMILIES; // kept for older tests / family filters
  var DURATIONS = [20, 30, 45, 60];
  var EQUIP_CATALOG = [
    { group: 'Free weights', items: [
      ['dumbbells', 'Dumbbells'],
      ['barbell', 'Barbell + plates'],
      ['ez-bar', 'EZ bar'],
      ['kettlebells', 'Kettlebells'],
      ['trap-bar', 'Trap bar']
    ]},
    { group: 'Racks & benches', items: [
      ['squat-rack', 'Squat rack / power rack'],
      ['flat-bench', 'Flat bench'],
      ['adjustable-bench', 'Adjustable bench'],
      ['smith', 'Smith machine']
    ]},
    { group: 'Cables & machines', items: [
      ['cable', 'Cable station / crossover'],
      ['lat-pulldown', 'Lat pulldown'],
      ['seated-row', 'Seated row'],
      ['leg-press', 'Leg press'],
      ['leg-extension', 'Leg extension'],
      ['leg-curl', 'Leg curl'],
      ['chest-press-machine', 'Chest press machine'],
      ['pec-deck', 'Pec deck'],
      ['shoulder-press-machine', 'Shoulder press machine'],
      ['hack-squat', 'Hack squat'],
      ['calf-raise-machine', 'Calf raise machine'],
      ['hip-thrust-machine', 'Hip thrust / glute machine'],
      ['assisted-pullup', 'Assisted pull-up / dip']
    ]},
    { group: 'Bodyweight stations', items: [
      ['pullup-bar', 'Pull-up bar'],
      ['dip-station', 'Dip station'],
      ['captains-chair', "Captain's chair / roman chair"],
      ['ghd', 'GHD']
    ]},
    { group: 'Other', items: [
      ['bands', 'Resistance bands'],
      ['trx', 'TRX / suspension'],
      ['med-ball', 'Medicine ball'],
      ['plyo-box', 'Plyo box'],
      ['ab-wheel', 'Ab wheel'],
      ['treadmill', 'Treadmill'],
      ['bike', 'Exercise bike'],
      ['rower', 'Rower']
    ]}
  ];
  var EQUIP_IDS = [];
  var EQUIP_LABEL = {};
  EQUIP_CATALOG.forEach(function (g) {
    g.items.forEach(function (it) { EQUIP_IDS.push(it[0]); EQUIP_LABEL[it[0]] = it[1]; });
  });
  var PRESETS = {
    bodyweight: { id: 'bodyweight', name: 'Bodyweight only', items: [] },
    'home-db': { id: 'home-db', name: 'Home dumbbells', items: ['dumbbells'] },
    'home-gym': { id: 'home-gym', name: 'Home gym', items: ['dumbbells', 'barbell', 'ez-bar', 'squat-rack', 'flat-bench', 'adjustable-bench', 'pullup-bar', 'bands'] },
    'full-gym': { id: 'full-gym', name: 'Full commercial gym', items: EQUIP_IDS.slice() }
  };
  function unique(arr) {
    var s = {}, out = [];
    (arr || []).forEach(function (x) { if (x && !s[x]) { s[x] = 1; out.push(x); } });
    return out;
  }
  function migrateOldEquipment(list) {
    list = list || [];
    var known = {}; EQUIP_IDS.forEach(function (id) { known[id] = 1; });
    var looksNew = list.some(function (e) { return known[e] && e !== 'dumbbells' && e !== 'barbell' && e !== 'bands'; });
    if (looksNew) return unique(list.filter(function (e) { return known[e]; }));
    if (list.indexOf('gym') >= 0) return PRESETS['full-gym'].items.slice();
    var out = [];
    if (list.indexOf('dumbbells') >= 0) out.push('dumbbells');
    if (list.indexOf('barbell') >= 0) out.push('barbell', 'squat-rack', 'flat-bench');
    if (list.indexOf('bands') >= 0) out.push('bands');
    return unique(out);
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // ---------- dates ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0); }
  function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
  function addDays(s, n) { var d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); }
  function weekStart(s) { var d = parseDate(s); var dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return dateStr(d); } // Monday

  // ---------- equipment ----------
  function equipSet(list) {
    var s = { bodyweight: true };
    (list || []).forEach(function (e) { s[e] = true; });
    // An adjustable bench can be set flat.
    if (s['adjustable-bench']) s['flat-bench'] = true;
    // Legacy category still accepted from very old data.
    if (s.gym) PRESETS['full-gym'].items.forEach(function (id) { s[id] = true; });
    return s;
  }
  function hasNeed(need, eqs) {
    need = need || [];
    for (var i = 0; i < need.length; i++) {
      var n = need[i];
      if (Array.isArray(n)) {
        var ok = false;
        for (var j = 0; j < n.length; j++) if (eqs[n[j]]) { ok = true; break; }
        if (!ok) return false;
      } else if (!eqs[n]) return false;
    }
    return true;
  }
  function isAvailable(ex, eqs) {
    var need = ex.need;
    if (!need) {
      if (!ex.eq || ex.eq === 'bodyweight') need = [];
      else if (ex.eq === 'gym') return !!eqs.gym;
      else need = [ex.eq];
    }
    return hasNeed(need, eqs);
  }
  function needText(ex) {
    var need = (ex && ex.need) || [];
    if (!need.length) return 'Bodyweight';
    return need.map(function (n) {
      if (Array.isArray(n)) return n.map(function (id) { return EQUIP_LABEL[id] || id; }).join(' or ');
      return EQUIP_LABEL[n] || n;
    }).join(' + ');
  }
  function needTouches(ex, itemId) {
    if (itemId === 'bodyweight') return !ex.need || !ex.need.length;
    var need = ex.need || [];
    for (var i = 0; i < need.length; i++) {
      var n = need[i];
      if (Array.isArray(n) ? n.indexOf(itemId) >= 0 : n === itemId) return true;
    }
    return false;
  }

  // ---------- weighted gear ----------
  // Equipment that adds real load: free weights, Smith, cables and the selection machines.
  // Bands, TRX, pull-up bars, dip stations, benches and cardio kit do not count as loaded gear.
  var WEIGHTED_ITEMS = ['dumbbells', 'barbell', 'ez-bar', 'kettlebells', 'trap-bar', 'smith', 'cable', 'lat-pulldown', 'seated-row', 'leg-press', 'leg-extension', 'leg-curl', 'chest-press-machine', 'pec-deck', 'shoulder-press-machine', 'hack-squat', 'calf-raise-machine', 'hip-thrust-machine', 'assisted-pullup'];
  var WEIGHTED_SET = {}; WEIGHTED_ITEMS.forEach(function (id) { WEIGHTED_SET[id] = 1; });
  function hasWeightedGear(eqs) {
    for (var i = 0; i < WEIGHTED_ITEMS.length; i++) if (eqs[WEIGHTED_ITEMS[i]]) return true;
    return false;
  }
  // The piece of loaded gear an exercise is mainly done on, or null for bodyweight-style moves.
  function gearKey(ex, eqs) {
    var need = (ex && ex.need) || [];
    for (var i = 0; i < need.length; i++) {
      var n = need[i];
      if (Array.isArray(n)) {
        for (var j = 0; j < n.length; j++) if (WEIGHTED_SET[n[j]] && (!eqs || eqs[n[j]])) return n[j];
      } else if (WEIGHTED_SET[n]) return n;
    }
    return null;
  }
  function isWeighted(ex, eqs) { return !!gearKey(ex, eqs); }

  // ---------- day templates ----------
  function S(m, k, pat) { return { m: m, k: k, pat: pat || '' }; }
  var DAYS = {
    push: { title: 'Push day', sub: 'Chest, shoulders, triceps', slots: [S('chest', 'c', 'hpush'), S('shoulders', 'c', 'vpush'), S('triceps', 'i'), S('shoulders', 'i'), S('chest', 'i'), S('chest', 'c', 'hpush'), S('triceps', 'i')] },
    pull: { title: 'Pull day', sub: 'Back, rear delts, biceps', slots: [S('back', 'c', 'vpull'), S('back', 'c', 'hpull'), S('biceps', 'i'), S('back', 'i'), S('shoulders', 'i'), S('biceps', 'i'), S('core', 'i')] },
    legs: { title: 'Leg day', sub: 'Quads, hamstrings, glutes, calves', slots: [S('quads', 'c', 'squat'), S('hamstrings', 'c', 'hinge'), S('glutes', 'c', 'bridge'), S('quads', 'c', 'lunge'), S('calves', 'i'), S('hamstrings', 'i'), S('quads', 'i'), S('core', 'i')] },
    upper: { title: 'Upper body', sub: 'Chest, back, shoulders, arms', slots: [S('chest', 'c', 'hpush'), S('back', 'c', 'hpull'), S('shoulders', 'c', 'vpush'), S('back', 'c', 'vpull'), S('biceps', 'i'), S('triceps', 'i'), S('shoulders', 'i'), S('chest', 'i')] },
    lower: { title: 'Lower body', sub: 'Quads, hamstrings, glutes, calves, core', slots: [S('quads', 'c', 'squat'), S('hamstrings', 'c', 'hinge'), S('glutes', 'c', 'bridge'), S('quads', 'c', 'lunge'), S('calves', 'i'), S('hamstrings', 'i'), S('core', 'i')] },
    fullA: { title: 'Full body A', sub: 'Squat, push, pull, hinge', slots: [S('quads', 'c', 'squat'), S('chest', 'c', 'hpush'), S('back', 'c', 'hpull'), S('hamstrings', 'c', 'hinge'), S('core', 'i'), S('shoulders', 'i'), S('biceps', 'i'), S('quads', 'c', 'full')] },
    fullB: { title: 'Full body B', sub: 'Lunge, overhead press, pull-down, bridge', slots: [S('quads', 'c', 'lunge'), S('shoulders', 'c', 'vpush'), S('back', 'c', 'vpull'), S('glutes', 'c', 'bridge'), S('core', 'i'), S('triceps', 'i'), S('biceps', 'i'), S('quads', 'c', 'full')] },
    fullC: { title: 'Full body C', sub: 'Squat, press, row, hinge, glutes', slots: [S('glutes', 'c', 'bridge'), S('chest', 'c', 'hpush'), S('back', 'c', 'vpull'), S('quads', 'c', 'lunge'), S('hamstrings', 'i'), S('shoulders', 'i'), S('core', 'i'), S('quads', 'c', 'full')] }
  };
  var DAY_CHOICES = [['fullA', 'Full body A'], ['fullB', 'Full body B'], ['fullC', 'Full body C'], ['upper', 'Upper body'], ['lower', 'Lower body'], ['push', 'Push'], ['pull', 'Pull'], ['legs', 'Legs']];
  function splitFor(days) {
    days = +days || 3;
    if (days <= 3) return ['fullA', 'fullB', 'fullC'];
    if (days === 4) return ['upper', 'lower'];
    if (days === 5) return ['push', 'pull', 'legs', 'upper', 'lower'];
    return ['push', 'pull', 'legs'];
  }
  function splitName(days) {
    days = +days || 3;
    return days <= 3 ? 'Full body' : days === 4 ? 'Upper / Lower' : days === 5 ? 'Push / Pull / Legs + Upper / Lower' : 'Push / Pull / Legs';
  }
  function keyMuscles(type) {
    var seen = {};
    DAYS[type].slots.forEach(function (s) { if (s.k === 'c' && s.pat !== 'full') seen[s.m] = 1; });
    return Object.keys(seen);
  }

  // ---------- prescription ----------
  var TIMED_SECS = { beginner: [20, 30], intermediate: [30, 45], advanced: [45, 60] };
  var RPE = { beginner: '6–7', intermediate: '7–8', advanced: '8–9' };
  var REST_SCALE = { 20: 0.55, 30: 0.7, 45: 0.9, 60: 1 };
  function round15(x) { return Math.max(15, Math.round(x / 15) * 15); }
  function nearestDur(d) { var best = 45, bd = 1e9; DURATIONS.forEach(function (x) { if (Math.abs(x - d) < bd) { bd = Math.abs(x - d); best = x; } }); return best; }

  function rx(ex, kind, profile, isMain) {
    var level = profile.level, goal = profile.goal, dur = nearestDur(profile.minutes);
    var lv = LEVELS.indexOf(level);
    var timed = !!ex.t;
    var sets;
    if (goal === 'endurance') sets = lv === 0 ? 2 : 3;
    else if (lv === 0) sets = (isMain && goal === 'strength') ? 3 : 2;
    else if (lv === 1) sets = kind === 'c' ? (isMain && goal === 'strength' ? 4 : 3) : 3;
    else sets = kind === 'c' ? (isMain && goal === 'strength' ? 5 : 4) : 3;
    var reps = null, secs = null, rest;
    if (timed) {
      secs = TIMED_SECS[level].slice();
      rest = goal === 'endurance' ? 30 : 45;
    } else {
      var lo, hi;
      if (goal === 'strength') {
        if (kind === 'c') { var r = [[5, 8], [4, 6], [3, 5]][lv]; lo = r[0]; hi = r[1]; } else { lo = 8; hi = 12; }
        rest = kind === 'c' ? [120, 150, 180][lv] * (isMain ? 1 : 0.75) : [60, 75, 90][lv];
      } else if (goal === 'muscle') {
        if (kind === 'c') { lo = lv === 0 ? 8 : 6; hi = lv === 0 ? 12 : 10; } else { lo = lv === 2 ? 8 : 10; hi = lv === 2 ? 12 : 15; }
        rest = kind === 'c' ? [90, 105, 120][lv] : [60, 60, 75][lv];
      } else {
        if (kind === 'c') { lo = 12; hi = lv === 0 ? 15 : 20; } else { lo = lv === 0 ? 12 : 15; hi = lv === 0 ? 15 : 25; }
        rest = kind === 'c' ? 45 : 30;
      }
      if (ex.eq === 'bodyweight' || ex.eq === 'bands') { lo = Math.max(lo, 8); hi = Math.max(hi, lo + 4); }
      reps = [lo, hi];
    }
    rest = round15(rest * REST_SCALE[dur]);
    var tempo = goal === 'endurance' ? 'Steady: 1s down · 1s up' : lv === 0 ? '2s down · 2s up, controlled' : goal === 'strength' ? (kind === 'c' ? '2s down · up fast and strong' : '2s down · 1s up') : '3s down · 1s up';
    var note;
    if (timed) note = 'Hold or move with good form for the full time; stop a set when form slips.';
    else if (isMain && goal === 'strength') note = 'Main lift. Warm up with lighter sets first, then keep every working set crisp.';
    else if (isMain) note = 'Main lift. Do a couple of lighter warm-up sets first.';
    else if (goal === 'endurance') note = 'Keep moving at a steady pace and stick to the short rest.';
    else if (kind === 'i') note = 'Focus on feeling the target muscle work. Smooth reps, full range.';
    else note = 'Choose a weight that makes the last 2 reps challenging but clean.';
    return { sets: sets, reps: reps, secs: secs, timed: timed, rest: rest, rpe: RPE[level], tempo: tempo, note: note };
  }
  function estSec(e) {
    var work = e.timed ? (e.secs[0] + e.secs[1]) / 2 : Math.min(60, ((e.reps[0] + e.reps[1]) / 2) * 3 + 15);
    return e.sets * work + (e.sets - 1) * e.rest + 30; // 30s to set up
  }
  function estMinutes(w) {
    var s = 0; w.exercises.forEach(function (e) { s += estSec(e); });
    return Math.round(s / 60 + w.warmMin);
  }

  // ---------- exercise selection ----------
  function eqBonus(ex, kind, profile) {
    var lv = LEVELS.indexOf(profile.level), g = profile.goal, e = ex.eq;
    if (lv === 0) return { gym: 0.4, dumbbells: 0.3, bodyweight: 0.2, bands: 0.1, barbell: -0.5 }[e] || 0;
    if (g === 'strength') return kind === 'c' ? { barbell: 1.0, gym: 0.2, dumbbells: 0.3, bodyweight: 0, bands: -0.2 }[e] : { gym: 0.3, dumbbells: 0.3, barbell: 0.1, bodyweight: 0, bands: 0 }[e];
    if (g === 'muscle') return kind === 'c' ? { barbell: 0.5, gym: 0.4, dumbbells: 0.3, bodyweight: 0, bands: -0.1 }[e] : { gym: 0.4, dumbbells: 0.3, barbell: 0, bodyweight: 0, bands: 0 }[e];
    return { bodyweight: 0.5, bands: 0.3, dumbbells: 0.2, gym: 0.1, barbell: -0.1 }[e] || 0;
  }
  var PLYO = { 'jump-squat': 1, 'pogo-hop': 1 };
  function pickExercise(slot, ctx) {
    var cap = LEVELS.indexOf(ctx.profile.level) + 1;
    var targetD = [1, 2, 2.6][cap - 1];
    // With loaded gear, first try weighted moves only (not for core); fall back to anything.
    var passes = (ctx.weighted && slot.m !== 'core') ? (ctx.strict ? [true] : [true, false]) : [false];
    for (var pi = 0; pi < passes.length; pi++) {
      var needWeighted = passes[pi];
      var caps = needWeighted ? [cap, Math.min(3, cap + 1)] : [cap, Math.min(3, cap + 1), 3];
      for (var ci = 0; ci < caps.length; ci++) {
        var combos = [[true, true], [false, true], [true, false], [false, false]]; // [useKind, usePat]
        if (!slot.pat) combos = [[true, false], [false, false]];
        for (var j = 0; j < combos.length; j++) {
          var useKind = combos[j][0], usePat = combos[j][1];
          var pool = LIB.filter(function (e) {
            if (e.pat === 'cardio') return false;
            if (e.pat === 'full' && slot.pat !== 'full') return false;
            if (!isAvailable(e, ctx.eqs) || ctx.used[e.id]) return false;
            if (e.p.indexOf(slot.m) < 0) return false;
            if (e.d > caps[ci]) return false;
            if (useKind && e.k !== slot.k) return false;
            if (usePat && slot.pat && e.pat !== slot.pat) return false;
            if (needWeighted && !isWeighted(e, ctx.eqs)) return false;
            return true;
          });
          if (pool.length) {
            var best = null, bs = -1e9;
            pool.forEach(function (e) {
              var s = -Math.abs(e.d - targetD) * (slot.k === 'c' ? 0.8 : 0.25) + eqBonus(e, slot.k, ctx.profile) + ctx.rng() * 0.9 - (ctx.recent[e.id] ? 0.7 : 0) - (PLYO[e.id] && ctx.profile.goal !== 'endurance' ? 1.2 : 0);
              // spread the session across the different machines and bars they own
              var gk = ctx.weighted ? gearKey(e, ctx.eqs) : null;
              if (gk) s += ctx.gearUsed[gk] ? -0.8 * ctx.gearUsed[gk] : 0.6;
              if (s > bs) { bs = s; best = e; }
            });
            return best;
          }
        }
      }
    }
    return null;
  }

  function warmupFor(muscles, profile, first, warmMin) {
    var has = function (arr) { return muscles.some(function (m) { return arr.indexOf(m) >= 0; }); };
    var items = [];
    var eqs = equipSet(profile.equipment);
    var cardio = [];
    if (eqs.treadmill) cardio.push('treadmill');
    if (eqs.bike) cardio.push('exercise bike');
    if (eqs.rower) cardio.push('rower');
    var cardioLine = cardio.length
      ? cardio.join(', ') + ', or march in place'
      : 'brisk walk, march in place, jumping jacks, or a light bike';
    items.push({ t: 'Easy cardio', d: Math.max(1, Math.round(warmMin * 0.4)) + ' min: ' + cardioLine + '. Aim to break a light sweat.' });
    var mob = [];
    if (has(['quads', 'hamstrings', 'glutes', 'calves'])) mob.push('Leg swings ×10 per leg', 'Bodyweight squats ×10', 'Hip circles ×8 each way');
    if (has(['chest', 'shoulders', 'triceps'])) mob.push('Arm circles ×10 each way', 'Scapular push-ups ×8', 'Shoulder rolls ×10');
    if (has(['back', 'biceps'])) mob.push('Cat-cow ×8', 'Band or towel pull-aparts ×15', 'Arm swings (hug and open) ×10');
    if (has(['core'])) mob.push('Bird-dog ×6 per side');
    items.push({ t: 'Dynamic mobility', d: mob.join(' · ') + '.' });
    if (first) {
      var fx = BYID[first.id];
      var bw = fx.eq === 'bodyweight';
      var lv = LEVELS.indexOf(profile.level);
      var ramp = bw ? 'Do 1 easy set of 5 reps of ' + fx.n + ' to groove the movement.' : (lv === 2 && profile.goal === 'strength' ? 'Ramp up ' + fx.n + ': 3 sets (about 40%, 60%, 80% of your working weight for 5, 3, 2 reps).' : 'Ramp up ' + fx.n + ': 2 lighter sets (about 50% and 75% of your working weight for 5 and 3 reps).');
      items.push({ t: 'Ramp-up', d: ramp });
    }
    return items;
  }

  // ---------- workout assembly ----------
  var MAXCOUNT = { 20: 4, 30: 6, 45: 8, 60: 9 };
  var WARM = { 20: 3, 30: 4, 45: 5, 60: 6 };

  function buildFromSlots(slots, profile, opts) {
    var dur = nearestDur(opts.minutes || profile.minutes);
    var p = { level: profile.level, goal: profile.goal, minutes: dur, equipment: profile.equipment || [] };
    var eqs0 = equipSet(profile.equipment);
    var ctx = { profile: p, eqs: eqs0, used: {}, rng: mulberry32(opts.seed >>> 0), recent: opts.recent || {}, weighted: hasWeightedGear(eqs0), gearUsed: {} };
    var warm = WARM[dur];
    var budget = (dur - warm) * 60;
    var chosen = [], total = 0, maxCount = MAXCOUNT[dur];
    var minCount = Math.min(opts.minCount || 3, maxCount + 2);
    var exact = opts.count > 0;
    if (exact) {
      minCount = maxCount = Math.max(1, Math.min(12, opts.count | 0));
      budget = 1e9;
    }
    var skipped = [];
    function tryAdd(slot, final) {
      var ex = pickExercise(slot, ctx);
      if (!ex) return false;
      var isMain = slot.k === 'c' && !chosen.some(function (c) { return c.k === 'c' && c.main; });
      var r = rx(ex, slot.k, p, isMain);
      var entry = { id: ex.id, k: slot.k, main: isMain, sets: r.sets, reps: r.reps, secs: r.secs, timed: r.timed, rest: r.rest, rpe: r.rpe, tempo: r.tempo, note: r.note, slotM: slot.m };
      var t = estSec(entry);
      var mandatory = chosen.length < minCount;
      if (!mandatory && (total + t > budget || chosen.length >= maxCount)) return false;
      chosen.push(entry); total += t; ctx.used[ex.id] = 1;
      var gk = gearKey(ex, ctx.eqs); if (gk) ctx.gearUsed[gk] = (ctx.gearUsed[gk] || 0) + 1;
      return true;
    }
    // Pass 1: loaded exercises only (bodyweight is kept for core and for muscles nothing weighted fits).
    ctx.strict = true;
    for (var i = 0; i < slots.length; i++) {
      if (chosen.length >= Math.max(maxCount, minCount)) break;
      if (!tryAdd(slots[i]) && ctx.weighted && slots[i].m !== 'core') skipped.push(slots[i]);
    }
    // Pass 2: top up with the best remaining move if the session is short.
    // When the user asked for an exact count on a weighted setup, do not pad with bodyweight.
    ctx.strict = false;
    if (!exact || !ctx.weighted) {
      for (var k = 0; k < skipped.length && chosen.length < minCount; k++) tryAdd(skipped[k]);
    }
    // trim sets if over budget
    var guard = 100;
    while (total > budget * 1.05 && guard-- > 0) {
      var cand = null;
      chosen.forEach(function (e) { if (e.sets > 2 && (!cand || e.sets > cand.sets || (e.sets === cand.sets && cand.main && !e.main))) cand = e; });
      if (!cand) break;
      cand.sets--;
      total = 0; chosen.forEach(function (e) { total += estSec(e); });
    }
    // order: compounds first, then by muscle size order; keep main first
    var withIdx = chosen.map(function (e, i) { return { e: e, i: i }; });
    withIdx.sort(function (a, b) {
      if (a.e.main !== b.e.main) return a.e.main ? -1 : 1;
      if (a.e.k !== b.e.k) return a.e.k === 'c' ? -1 : 1;
      var ac = a.e.slotM === 'core' ? 1 : 0, bc = b.e.slotM === 'core' ? 1 : 0;
      if (ac !== bc) return ac - bc;
      return a.i - b.i;
    });
    chosen = withIdx.map(function (x) { return x.e; });
    var muscles = [];
    chosen.forEach(function (e) { BYID[e.id].p.forEach(function (m) { if (muscles.indexOf(m) < 0) muscles.push(m); }); });
    muscles.sort(function (a, b) { return MUSCLE_ORDER.indexOf(a) - MUSCLE_ORDER.indexOf(b); });
    var w = { exercises: chosen, muscles: muscles, warmMin: warm, minutes: dur, level: profile.level, goal: profile.goal };
    var gearList = [], loadedN = 0;
    chosen.forEach(function (e) {
      var gk = gearKey(BYID[e.id], ctx.eqs);
      if (gk) { loadedN++; if (gearList.indexOf(gk) < 0) gearList.push(gk); }
    });
    w.gear = gearList; w.loaded = loadedN; w.weightedSetup = ctx.weighted;
    w.warmup = warmupFor(muscles, p, chosen[0], warm);
    w.estMin = estMinutes(w);
    return w;
  }

  function recentMap(logs, n) {
    var sorted = (logs || []).slice().sort(function (a, b) { return (b.date + (b.createdAt || 0)) < (a.date + (a.createdAt || 0)) ? -1 : 1; }).slice(0, n || 2);
    var m = {};
    sorted.forEach(function (l) { (l.exercises || []).forEach(function (e) { if (e.exId) m[e.exId] = 1; }); });
    return m;
  }

  function lastTrainedDays(logs, today) {
    var out = {};
    (logs || []).forEach(function (l) {
      var diff = daysBetween(l.date, today);
      if (diff < 0 || diff > 14) return;
      (l.exercises || []).forEach(function (e) {
        var done = (e.sets || []).some(function (s) { return s.done; });
        if (!done) return;
        (e.p || []).forEach(function (m) { if (out[m] === undefined || diff < out[m]) out[m] = diff; });
      });
    });
    return out;
  }
  function restedDays(type, last) {
    var ms = keyMuscles(type), min = 99;
    ms.forEach(function (m) { var d = last[m] === undefined ? 99 : last[m]; if (d < min) min = d; });
    return min;
  }

  function chooseDay(profile, logs, today) {
    var seq = splitFor(profile.days);
    var last = lastTrainedDays(logs, today);
    var typed = (logs || []).filter(function (l) { return seq.indexOf(l.dayType) >= 0; }).sort(function (a, b) { return (a.date + (a.createdAt || 0)) < (b.date + (b.createdAt || 0)) ? 1 : -1; });
    var next;
    if (typed.length) next = seq[(seq.indexOf(typed[0].dayType) + 1) % seq.length];
    else next = seq[0];
    var advice = '';
    var r = restedDays(next, last);
    if (seq.length > 1 && r < 2) {
      var alt = null, ar = r;
      seq.forEach(function (t) { var x = restedDays(t, last); if (x > ar) { ar = x; alt = t; } });
      if (alt) {
        advice = 'Switched to ' + DAYS[alt].title.toLowerCase() + ' because you trained the ' + keyMuscles(next).slice(0, 3).map(function (m) { return MUSCLE_LABEL[m].toLowerCase(); }).join('/') + ' ' + (r === 0 ? 'today' : 'yesterday') + '. Those muscles are still recovering.';
        next = alt;
      } else if (r < 2) {
        advice = 'You trained these muscles ' + (r === 0 ? 'today' : 'yesterday') + '. A rest day (or an easy walk) may serve you better, but go ahead if you feel good.';
      }
    } else if (seq.length === 1 && r < 2) {
      advice = 'You trained ' + (r === 0 ? 'today' : 'yesterday') + '. Consider resting.';
    }
    var wk = weekStart(today), inWeek = {};
    (logs || []).forEach(function (l) { if (l.date >= wk && l.date <= addDays(wk, 6)) inWeek[l.date] = 1; });
    var n = Object.keys(inWeek).length;
    if (!advice && n >= (+profile.days || 3)) advice = 'You\'ve already trained ' + n + ' day' + (n === 1 ? '' : 's') + ' this week (your goal is ' + profile.days + '). Extra sessions are fine if you recover well; otherwise rest.';
    return { type: next, advice: advice, last: last };
  }

  function generateDay(profile, logs, today, opts) {
    opts = opts || {};
    var choice = opts.type ? { type: opts.type, advice: '' } : chooseDay(profile, logs, today);
    var type = choice.type;
    var seed = hashStr(today + ':' + (opts.variant || 0) + ':' + type + ':' + profile.level + profile.goal);
    var w = buildFromSlots(DAYS[type].slots, profile, { seed: seed, recent: recentMap(logs, 2), minCount: 3 });
    // endurance goal: no finisher for sessions < 30 min
    w.id = 'gen-' + today + '-' + type + '-' + (opts.variant || 0);
    w.mode = 'day'; w.type = type; w.title = DAYS[type].title; w.sub = DAYS[type].sub;
    w.advice = choice.advice; w.date = today; w.variant = opts.variant || 0;
    return w;
  }

  // ---------- muscle pick ----------
  var PICK_SLOTS = {
    chest: [S('chest', 'c', 'hpush'), S('chest', 'i'), S('chest', 'c', 'hpush'), S('chest', 'i')],
    back: [S('back', 'c', 'vpull'), S('back', 'c', 'hpull'), S('back', 'i'), S('back', 'i')],
    shoulders: [S('shoulders', 'c', 'vpush'), S('shoulders', 'i'), S('shoulders', 'i'), S('shoulders', 'i')],
    biceps: [S('biceps', 'i'), S('biceps', 'i'), S('biceps', 'i')],
    triceps: [S('triceps', 'i'), S('triceps', 'i'), S('triceps', 'i')],
    quads: [S('quads', 'c', 'squat'), S('quads', 'c', 'lunge'), S('quads', 'i'), S('quads', 'i')],
    hamstrings: [S('hamstrings', 'c', 'hinge'), S('hamstrings', 'i'), S('hamstrings', 'i'), S('hamstrings', 'c', 'hinge')],
    glutes: [S('glutes', 'c', 'bridge'), S('glutes', 'c', 'lunge'), S('glutes', 'i'), S('glutes', 'i')],
    calves: [S('calves', 'i'), S('calves', 'i'), S('calves', 'i'), S('calves', 'i')],
    core: [S('core', 'i'), S('core', 'i'), S('core', 'i'), S('core', 'i')]
  };
  function generatePick(profile, muscles, logs, today, opts) {
    opts = opts || {};
    var sel = (muscles || []).filter(function (m) { return PICK_SLOTS[m] || m === 'full'; });
    if (!sel.length) return null;
    var slots = [];
    var wantFull = sel.indexOf('full') >= 0;
    var ms = sel.filter(function (m) { return m !== 'full'; }).sort(function (a, b) { return MUSCLE_ORDER.indexOf(a) - MUSCLE_ORDER.indexOf(b); });
    var fullType = ['fullA', 'fullB', 'fullC'][((opts.variant || 0) + (hashStr(today) % 3)) % 3];
    var fullSlots = wantFull ? DAYS[fullType].slots.filter(function (s) { return s.pat !== 'full' && s.k === 'c'; }) : [];
    // pass 1: one slot per muscle (mandatory), pass 2.. : the rest
    var mandatory = [];
    ms.forEach(function (m) { mandatory.push(PICK_SLOTS[m][0]); });
    if (wantFull) fullSlots.forEach(function (s) { mandatory.push(s); });
    slots = mandatory.slice();
    var depth = 4;
    for (var d = 1; d < depth; d++) ms.forEach(function (m) { if (PICK_SLOTS[m][d]) slots.push(PICK_SLOTS[m][d]); });
    if (wantFull) DAYS[fullType].slots.forEach(function (s) { if (s.k === 'i') slots.push(s); });
    var count = opts.count > 0 ? Math.max(1, Math.min(12, opts.count | 0)) : 0;
    var wantSlots = count ? Math.max(count * 3, 16) : 16;
    var cycle = 0, isoOnly = { biceps: 1, triceps: 1, calves: 1, core: 1 };
    var extraPat = { chest: 'hpush', back: 'hpull', shoulders: 'vpush', quads: 'squat', hamstrings: 'hinge', glutes: 'bridge' };
    var poolMs = ms.slice();
    if (wantFull) ['quads', 'chest', 'back', 'hamstrings', 'shoulders', 'glutes'].forEach(function (m) { if (poolMs.indexOf(m) < 0) poolMs.push(m); });
    while (slots.length < wantSlots && poolMs.length && cycle < 40) {
      poolMs.forEach(function (m) {
        var kind = isoOnly[m] ? 'i' : (cycle % 3 === 0 ? 'c' : 'i');
        var pat = (!isoOnly[m] && cycle % 2 === 0) ? (extraPat[m] || '') : '';
        slots.push(S(m, kind, pat));
      });
      cycle++;
    }
    var seed = hashStr(today + ':pick:' + sel.join(',') + ':' + (opts.variant || 0) + profile.level + profile.goal + ':c' + count);
    var minutes = opts.minutes || profile.minutes;
    var w = buildFromSlots(slots, profile, { seed: seed, recent: recentMap(logs, 2), minCount: count ? count : Math.min(Math.max(3, mandatory.length), 9), minutes: minutes, count: count || undefined });
    w.id = 'pick-' + today + '-' + sel.join('-') + '-' + (opts.variant || 0) + (count ? '-n' + count : '');
    w.mode = 'pick'; w.pick = sel.slice();
    if (opts.type && DAYS[opts.type]) {
      w.type = opts.type; w.title = DAYS[opts.type].title; w.sub = DAYS[opts.type].sub;
    } else {
      w.type = 'pick';
      w.title = sel.slice().sort(function (a, b) {
        if (a === 'full') return 1; if (b === 'full') return -1;
        return MUSCLE_ORDER.indexOf(a) - MUSCLE_ORDER.indexOf(b);
      }).map(function (m) { return MUSCLE_LABEL[m]; }).join(' + ');
      w.sub = 'Custom muscle focus';
    }
    w.advice = ''; w.date = today; w.variant = opts.variant || 0; w.wanted = count || null;
    if (count && w.exercises.length < count) {
      w.shortNote = 'Could only find ' + w.exercises.length + ' exercise' + (w.exercises.length === 1 ? '' : 's') + ' for this gear and these muscles.';
    }
    var last = lastTrainedDays(logs, today), tired = [];
    ms.forEach(function (m) { if (last[m] !== undefined && last[m] < 2) tired.push(MUSCLE_LABEL[m].toLowerCase()); });
    if (tired.length) w.advice = 'Heads up: you trained ' + tired.join(', ') + ' in the last 2 days. Go a bit lighter if they still feel sore.';
    return w;
  }

  // ---------- swap ----------
  function alternatives(workout, idx, profile) {
    var cur = workout.exercises[idx], ex = BYID[cur.id];
    var eqs = equipSet(profile.equipment);
    var used = {}; workout.exercises.forEach(function (e) { used[e.id] = 1; });
    var cap = LEVELS.indexOf(profile.level) + 1;
    var m = cur.slotM && ex.p.indexOf(cur.slotM) >= 0 ? cur.slotM : ex.p[0];
    function pool(c) {
      return LIB.filter(function (e) { return e.pat !== 'cardio' && (e.pat !== 'full' || ex.pat === 'full') && !used[e.id] && isAvailable(e, eqs) && e.p.indexOf(m) >= 0 && e.d <= c; });
    }
    var list = pool(cap);
    if (list.length < 3) list = pool(Math.min(3, cap + 1));
    var wtd = hasWeightedGear(eqs);
    list.sort(function (a, b) {
      var sa = (wtd && isWeighted(a, eqs) ? 1.5 : 0) + (a.pat === ex.pat ? 2 : 0) + (a.k === ex.k ? 1 : 0) + (a.eq === ex.eq ? 0.5 : 0) - Math.abs(a.d - ex.d) * 0.3;
      var sb = (wtd && isWeighted(b, eqs) ? 1.5 : 0) + (b.pat === ex.pat ? 2 : 0) + (b.k === ex.k ? 1 : 0) + (b.eq === ex.eq ? 0.5 : 0) - Math.abs(b.d - ex.d) * 0.3;
      return sb - sa;
    });
    return list;
  }
  function swapExercise(workout, idx, newId, profile) {
    var old = workout.exercises[idx], ex = BYID[newId];
    var p = { level: profile.level, goal: profile.goal, minutes: workout.minutes };
    var r = rx(ex, old.k, p, old.main);
    workout.exercises[idx] = { id: ex.id, k: old.k, main: old.main, sets: Math.min(old.sets, r.sets) || r.sets, reps: r.reps, secs: r.secs, timed: r.timed, rest: r.rest, rpe: r.rpe, tempo: r.tempo, note: r.note, slotM: old.slotM };
    workout.estMin = estMinutes(workout);
    return workout;
  }

  function suggestMuscles(profile, logs, today) {
    var choice = chooseDay(profile, logs, today);
    return { type: choice.type, title: DAYS[choice.type].title, sub: DAYS[choice.type].sub, muscles: keyMuscles(choice.type).slice(), advice: choice.advice };
  }

  function suggestAdds(profile, usedIds, muscles, logs, opts) {
    opts = opts || {};
    var want = Math.max(1, Math.min(8, opts.n || 5));
    var eqs = equipSet(profile.equipment);
    var used = {};
    (usedIds || []).forEach(function (id) { if (id) used[id] = 1; });
    (opts.exclude || []).forEach(function (id) { if (id) used[id] = 1; });
    var focus = (muscles || []).filter(function (m) { return m && m !== 'full' && MUSCLES.indexOf(m) >= 0; });
    if (!focus.length) focus = MUSCLES.slice();
    var inW = {}; MUSCLES.forEach(function (m) { inW[m] = 0; });
    (usedIds || []).forEach(function (id) {
      var ex = BYID[id]; if (!ex) return;
      (ex.p || []).forEach(function (m) { if (inW[m] !== undefined) inW[m]++; });
    });
    var today = opts.today || dateStr();
    var vol = setVolumeByMuscle(logs || [], weekStart(today), addDays(weekStart(today), 6));
    var cap = LEVELS.indexOf(profile.level) + 1;
    var targetD = [1, 2, 2.6][Math.max(0, cap - 1)];
    var rng = mulberry32((opts.seed || 1) >>> 0);
    var wtd = hasWeightedGear(eqs);
    var p = { level: profile.level, goal: profile.goal, minutes: profile.minutes };
    function score(e) {
      var s = 0, hits = 0, under = 0;
      (e.p || []).forEach(function (m) {
        if (focus.indexOf(m) >= 0) { hits++; under += 3 - Math.min(3, inW[m] || 0); }
        if (vol[m] !== undefined) s += (8 - Math.min(8, vol[m])) * 0.12;
      });
      if (hits) s += hits * 1.4 + under * 0.9;
      else s -= 2.5;
      if (wtd && isWeighted(e, eqs)) s += 2.8;
      else if (wtd && e.p[0] !== 'core') s -= 2.2;
      s += eqBonus(e, e.k, p);
      s -= Math.abs(e.d - targetD) * 0.35;
      if (e.d > cap + 1) s -= 1.2;
      s += rng() * 0.7;
      return s;
    }
    var pool = LIB.filter(function (e) {
      return e.pat !== 'cardio' && e.pat !== 'full' && !used[e.id] && isAvailable(e, eqs);
    });
    pool.sort(function (a, b) { return score(b) - score(a); });
    var out = [], seenM = {}, seenG = {};
    function take(list, needHits) {
      list.forEach(function (e) {
        if (out.length >= want) return;
        var hits = (e.p || []).filter(function (m) { return focus.indexOf(m) >= 0; }).length;
        if (needHits && !hits) return;
        if (wtd && !isWeighted(e, eqs) && e.p[0] !== 'core' && out.length < want - 1) return;
        var gk = gearKey(e, eqs) || e.eq;
        var primary = e.p[0];
        if (seenM[primary] >= 2) return;
        if (gk && seenG[gk] >= 2 && out.length < want - 1) return;
        out.push(e);
        seenM[primary] = (seenM[primary] || 0) + 1;
        if (gk) seenG[gk] = (seenG[gk] || 0) + 1;
      });
    }
    take(pool, true);
    if (out.length < want) { seenM = {}; seenG = {}; take(pool, true); }
    if (out.length < want) take(pool, false);
    return out;
  }

  function refreshWorkout(w, profile) {
    if (!w) return w;
    var eqs = equipSet((profile && profile.equipment) || []);
    var muscles = [], gearList = [], loadedN = 0;
    (w.exercises || []).forEach(function (e) {
      var ex = BYID[e.id]; if (!ex) return;
      (ex.p || []).forEach(function (m) { if (muscles.indexOf(m) < 0) muscles.push(m); });
      var gk = gearKey(ex, eqs);
      if (gk) { loadedN++; if (gearList.indexOf(gk) < 0) gearList.push(gk); }
    });
    muscles.sort(function (a, b) { return MUSCLE_ORDER.indexOf(a) - MUSCLE_ORDER.indexOf(b); });
    w.muscles = muscles; w.gear = gearList; w.loaded = loadedN;
    w.weightedSetup = hasWeightedGear(eqs);
    w.estMin = estMinutes(w);
    return w;
  }
  function appendExercise(w, exId, profile) {
    var ex = BYID[exId]; if (!ex || !w) return w;
    var already = (w.exercises || []).some(function (e) { return e.id === exId; });
    if (already) return w;
    var r = rx(ex, ex.k || 'i', { level: profile.level, goal: profile.goal, minutes: w.minutes || profile.minutes }, false);
    w.exercises.push({ id: ex.id, k: ex.k, main: false, sets: r.sets, reps: r.reps, secs: r.secs, timed: r.timed, rest: r.rest, rpe: r.rpe, tempo: r.tempo, note: r.note, slotM: ex.p[0] });
    return refreshWorkout(w, profile);
  }

  // ---------- history helpers ----------
  function exKey(e) { return e.exId ? e.exId : 'n:' + String(e.name || '').trim().toLowerCase(); }
  function sortedLogs(logs) {
    return (logs || []).slice().sort(function (a, b) { var x = a.date + '|' + (1e13 + (a.createdAt || 0)), y = b.date + '|' + (1e13 + (b.createdAt || 0)); return x < y ? 1 : x > y ? -1 : 0; });
  }
  function lastFor(logs, key, skipId) {
    var arr = sortedLogs(logs);
    for (var i = 0; i < arr.length; i++) {
      if (skipId && arr[i].id === skipId) continue;
      var exs = arr[i].exercises || [];
      for (var j = 0; j < exs.length; j++) {
        if (exKey(exs[j]) !== key) continue;
        var sets = (exs[j].sets || []).filter(function (s) { return s.done && (s.w !== '' && s.w != null || s.r !== '' && s.r != null); });
        if (sets.length) return { date: arr[i].date, sets: sets, ex: exs[j] };
      }
    }
    return null;
  }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }
  function fmtNum(n) { return (Math.round(n * 100) / 100).toString(); }
  function setText(s, timed, unit) {
    if (timed) return (num(s.r) || 0) + 's' + (num(s.w) ? ' @ ' + fmtNum(num(s.w)) + unit : '');
    var w = num(s.w);
    return (w ? fmtNum(w) + unit + ' × ' : '') + (num(s.r) || 0);
  }
  var DEFAULT_RANGE = [8, 12];
  function suggest(last, range, ex, unit) {
    // returns {text, weight, reps} or null
    if (!last) return null;
    unit = unit || 'lb';
    var timed = !!(ex && ex.t) || !!(last.ex && last.ex.timed);
    var sets = last.sets;
    var reps = sets.map(function (s) { return num(s.r) || 0; });
    var ws = sets.map(function (s) { return num(s.w) || 0; });
    var maxW = Math.max.apply(null, ws), minR = Math.min.apply(null, reps), maxR = Math.max.apply(null, reps);
    if (timed) {
      var tgt = range || [30, 60];
      if (minR >= tgt[1]) return { text: 'You held ' + tgt[1] + 's+ on every set. Try ' + (minR + 5) + 's, or a harder variation.', weight: maxW || '', reps: minR + 5 };
      return { text: 'Aim for ' + (maxR + 5) + 's on your best set today.', weight: maxW || '', reps: maxR + 5 };
    }
    var r = range || DEFAULT_RANGE;
    var lo = r[0], hi = r[1];
    var lower = ex && (ex.pat === 'squat' || ex.pat === 'hinge' || ex.pat === 'bridge' || ex.pat === 'lunge');
    var inc = unit === 'kg' ? (lower && ex.eq !== 'dumbbells' ? 5 : 2.5) : (lower && ex.eq !== 'dumbbells' ? 10 : 5);
    if (sets.length >= 2 && minR >= hi) {
      if (maxW > 0) return { text: 'You hit ' + hi + ' reps on every set last time. Add weight: try ' + fmtNum(maxW + inc) + unit + ' and aim for ' + lo + '+ reps.', weight: maxW + inc, reps: lo, up: true };
      return { text: 'You hit ' + hi + ' reps on every set. Make it harder: slower tempo, a tougher variation, or add weight.', weight: '', reps: hi, up: true };
    }
    if (minR < lo) return { text: 'Last time some sets fell below ' + lo + ' reps. Stay at ' + (maxW ? fmtNum(maxW) + unit : 'this level') + ' and build back to ' + lo + '+ per set (lighten slightly if form slips).', weight: maxW || '', reps: lo };
    return { text: 'Stay at ' + (maxW ? fmtNum(maxW) + unit : 'this level') + ' and add a rep per set until every set reaches ' + hi + '. Then add weight.', weight: maxW || '', reps: Math.min(hi, minR + 1) };
  }

  function setVolumeByMuscle(logs, from, to) {
    var out = {}; MUSCLES.forEach(function (m) { out[m] = 0; });
    (logs || []).forEach(function (l) {
      if (l.date < from || l.date > to) return;
      (l.exercises || []).forEach(function (e) {
        var n = (e.sets || []).filter(function (s) { return s.done; }).length;
        if (!n) return;
        (e.p || []).forEach(function (m) { if (out[m] !== undefined) out[m] += n; });
        (e.s || []).forEach(function (m) { if (out[m] !== undefined) out[m] += n * 0.5; });
      });
    });
    return out;
  }
  function streak(logs, today) {
    var dates = {};
    (logs || []).forEach(function (l) { dates[l.date] = 1; });
    var list = Object.keys(dates).sort().reverse();
    if (!list.length) return { count: 0, alive: false };
    if (daysBetween(list[0], today) > 3) return { count: 0, alive: false, last: list[0] };
    var c = 1;
    for (var i = 1; i < list.length; i++) { if (daysBetween(list[i], list[i - 1]) <= 3) c++; else break; }
    return { count: c, alive: true, last: list[0] };
  }
  function volumeTarget(level) { return level === 'beginner' ? [6, 10] : level === 'advanced' ? [12, 20] : [10, 15]; }

  FF.E = {
    MUSCLES: MUSCLES, MUSCLE_LABEL: MUSCLE_LABEL, LEVELS: LEVELS, GOALS: GOALS, EQUIP: EQUIP, EQUIP_FAMILIES: EQUIP_FAMILIES, DURATIONS: DURATIONS, DAYS: DAYS, DAY_CHOICES: DAY_CHOICES,
    EQUIP_CATALOG: EQUIP_CATALOG, EQUIP_IDS: EQUIP_IDS, EQUIP_LABEL: EQUIP_LABEL, PRESETS: PRESETS,
    migrateOldEquipment: migrateOldEquipment, needText: needText, needTouches: needTouches, hasNeed: hasNeed,
    BYID: BYID, LIB: LIB, splitFor: splitFor, splitName: splitName, equipSet: equipSet, isAvailable: isAvailable,
    generateDay: generateDay, generatePick: generatePick, chooseDay: chooseDay, alternatives: alternatives, swapExercise: swapExercise,
    keyMuscles: keyMuscles, suggestMuscles: suggestMuscles, suggestAdds: suggestAdds, refreshWorkout: refreshWorkout, appendExercise: appendExercise,
    estMinutes: estMinutes, estSec: estSec, rx: rx,
    WEIGHTED_ITEMS: WEIGHTED_ITEMS, hasWeightedGear: hasWeightedGear, gearKey: gearKey, isWeighted: isWeighted,
    dateStr: dateStr, parseDate: parseDate, daysBetween: daysBetween, addDays: addDays, weekStart: weekStart,
    exKey: exKey, sortedLogs: sortedLogs, lastFor: lastFor, suggest: suggest, setText: setText, num: num, fmtNum: fmtNum,
    setVolumeByMuscle: setVolumeByMuscle, streak: streak, volumeTarget: volumeTarget, DEFAULT_RANGE: DEFAULT_RANGE, lastTrainedDays: lastTrainedDays
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = FF;
})(typeof window !== 'undefined' ? window : globalThis);
