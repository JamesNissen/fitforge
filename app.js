/* FitForge UI + storage. Vanilla JS, no dependencies. Data lives in localStorage on this device. */
(function () {
  'use strict';
  var FF = window.FF, E = FF.E, BYID = E.BYID, LIB = E.LIB;
  var KEY = 'fitforge.v1', DKEY = 'fitforge.draft.v1';
  var uidn = 0;

  // ---------- storage ----------
  function fresh() { return { v: 2, profile: null, settings: { unit: 'lb', theme: 'auto', exCount: 'auto' }, logs: [], custom: [], today: null, pick: null, equipmentProfiles: [] }; }
  var S;
  function migrateState(o) {
    if (!Array.isArray(o.equipmentProfiles)) o.equipmentProfiles = [];
    if (!Array.isArray(o.custom)) o.custom = [];
    o.custom.forEach(function (c) { if (!c.need) c.need = []; });
    var ver = o.v || o.version || 1;
    var needsMigrate = ver < 2 && o.profile && !o.equipmentProfiles.length;
    if (needsMigrate) {
      var items = E.migrateOldEquipment(o.profile.equipment || []);
      var hadGym = (o.profile.equipment || []).indexOf('gym') >= 0;
      var name = hadGym ? 'Gym' : (items.length ? 'My equipment' : 'Bodyweight');
      var id = 'eqp-migrated';
      o.equipmentProfiles = [{ id: id, name: name, items: items, other: [] }];
      o.profile.activeEquipmentId = id;
      o.profile.equipment = items.slice();
    }
    if (o.profile && o.equipmentProfiles.length) {
      var aid = o.profile.activeEquipmentId;
      var ep = o.equipmentProfiles.filter(function (x) { return x.id === aid; })[0] || o.equipmentProfiles[0];
      o.profile.activeEquipmentId = ep.id;
      o.profile.equipment = (ep.items || []).slice();
    }
    o.v = 2;
    return o;
  }
  function load() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { o = null; }
    var f = fresh();
    if (!o || typeof o !== 'object') return f;
    Object.keys(f).forEach(function (k) { if (o[k] === undefined) o[k] = f[k]; });
    o.settings = Object.assign({ unit: 'lb', theme: 'auto', exCount: 'auto' }, o.settings || {});
    if (!Array.isArray(o.logs)) o.logs = [];
    if (!Array.isArray(o.custom)) o.custom = [];
    return migrateState(o);
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: browser storage is full or blocked.'); } }
  var draft = null;
  function loadDraft() { try { draft = JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) { draft = null; } if (draft && !Array.isArray(draft.exercises)) draft = null; }
  function saveDraft() { try { if (draft) localStorage.setItem(DKEY, JSON.stringify(draft)); else localStorage.removeItem(DKEY); } catch (e) { /* ignore */ } }
  S = load(); loadDraft();

  // ---------- utils ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { uidn++; return 'w' + Date.now().toString(36) + uidn + Math.random().toString(36).slice(2, 6); }
  function todayStr() { return E.dateStr(FF.now ? FF.now() : new Date()); }
  function fmtDate(s) { try { return E.parseDate(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); } catch (e) { return s; } }
  function fmtDateLong(s) { try { return E.parseDate(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); } catch (e) { return s; } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function unit() { return S.settings.unit || 'lb'; }
  function getEx(id) { return BYID[id] || S.custom.filter(function (c) { return c.id === id; })[0] || null; }
  function ML(m) { return E.MUSCLE_LABEL[m] || m; }
  function eqLabel(id) { return id === 'bodyweight' ? 'Bodyweight' : (E.EQUIP_LABEL[id] || id); }
  var LV_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
  var GOAL_LABEL = { strength: 'Strength', muscle: 'Muscle growth', endurance: 'Endurance / general fitness' };
  var DIFF_LABEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
  function repText(e) { return e.timed ? e.secs[0] + '–' + e.secs[1] + ' sec' : e.reps[0] + '–' + e.reps[1] + ' reps'; }
  function restText(sec) { return sec >= 60 ? (sec % 60 ? Math.floor(sec / 60) + 'm ' + (sec % 60) + 's' : (sec / 60) + ' min') : sec + 's'; }
  function chip(t, cls) { return '<span class="chip ' + (cls || '') + '">' + esc(t) + '</span>'; }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function ask(msg) { try { return window.confirm(msg); } catch (e) { return true; } }

  // ---------- theme ----------
  function applyTheme() {
    var t = S.settings.theme, el = document.documentElement;
    if (t === 'light' || t === 'dark') el.setAttribute('data-theme', t); else el.removeAttribute('data-theme');
  }

  // ---------- routing ----------
  var ui = { weekOffset: 0, form: null, eqForm: null, pickSel: [], pickMin: null, pickCount: null, suggestedType: null, addVariant: 0, addExclude: [], libQ: '', libM: 'all', libEq: 'all', libD: 'all', addQ: '', onboardAck: false, onboardStep: 1, editingEqId: null };
  function parts() { return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean); }
  function go(path) { closeSheet(); if (location.hash !== '#/' + path) location.hash = '#/' + path; render(); }
  var lastRouteKey = '';
  function render() {
    var p = parts(), key = p.join('/');
    var y = window.scrollY || 0;
    stopShowMe();
    var html, tab;
    if (!S.profile) { html = viewOnboard(); tab = null; }
    else {
      var r = p[0] || 'workout';
      if (r === 'today' || r === 'pick') r = 'workout';
      switch (r) {
        case 'workout': html = viewWorkout(); tab = 'workout'; break;
        case 'log': html = viewLog(); tab = 'log'; break;
        case 'history': html = p[1] ? viewLogDetail(p[1]) : viewHistory(); tab = 'history'; break;
        case 'more': html = viewMore(); tab = 'more'; break;
        case 'library': html = viewLibrary(); tab = 'more'; break;
        case 'profile': html = viewProfile(); tab = 'more'; break;
        case 'data': html = viewData(); tab = 'more'; break;
        case 'equipment': html = viewEquipment(); tab = 'more'; break;
        default: html = viewWorkout(); tab = 'workout';
      }
    }
    document.getElementById('app').innerHTML = html;
    if (S.profile && (p[0] === 'today' || p[0] === 'pick' || !p[0]) && location.hash !== '#/workout') {
      try { history.replaceState(null, '', location.pathname + location.search + '#/workout'); } catch (err) { location.hash = '#/workout'; }
    }
    var nav = document.getElementById('nav');
    nav.classList.toggle('hidden', !S.profile);
    Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) { a.classList.toggle('active', a.getAttribute('data-tab') === tab); });
    if (key !== lastRouteKey) window.scrollTo(0, 0); else window.scrollTo(0, y);
    lastRouteKey = key;
  }
  window.addEventListener('hashchange', function () { closeSheet(); render(); });

  // ---------- sheet ----------
  function openSheet(html) { var s = document.getElementById('sheet'); s.innerHTML = '<div class="panel">' + html + '</div>'; s.hidden = false; }
  function closeSheet() { var s = document.getElementById('sheet'); s.hidden = true; s.innerHTML = ''; }

  // ---------- profile helpers ----------
  function defaultForm() { return { level: 'beginner', goal: 'muscle', minutes: 45, days: 3 }; }
  function profileForm() { return ui.form || (ui.form = S.profile ? clone(S.profile) : defaultForm()); }
  function defaultEqForm() { return { id: null, name: 'Home', items: [], other: [] }; }
  function eqForm() { return ui.eqForm || (ui.eqForm = defaultEqForm()); }
  function activeEquip() {
    var list = S.equipmentProfiles || [];
    if (!list.length) return { id: null, name: 'Bodyweight', items: [], other: [] };
    var id = S.profile && S.profile.activeEquipmentId;
    return list.filter(function (x) { return x.id === id; })[0] || list[0];
  }
  function syncEquipment() {
    if (!S.profile) return;
    var ep = activeEquip();
    S.profile.activeEquipmentId = ep.id;
    S.profile.equipment = (ep.items || []).slice();
  }
  function eqCount(ep) {
    return (ep.items || []).length + (ep.other || []).length;
  }
  function eqSummary(ep) {
    var n = eqCount(ep);
    return n ? n + ' item' + (n === 1 ? '' : 's') : 'Bodyweight only';
  }

  function equipmentFields(f, opts) {
    opts = opts || {};
    var h = '';
    if (opts.showName !== false) {
      h += '<label class="field">Name this setup</label><input type="text" id="eq-name" value="' + esc(f.name || 'Home') + '" placeholder="e.g. Home, Gym, Hotel" autocomplete="off">';
    }
    h += '<label class="field">Quick presets</label><div class="chips">';
    Object.keys(E.PRESETS).forEach(function (k) {
      var pr = E.PRESETS[k];
      var on = JSON.stringify(pr.items.slice().sort()) === JSON.stringify((f.items || []).slice().sort());
      h += '<button type="button" class="opt ' + (on ? 'sel' : '') + '" style="flex-direction:row;min-height:48px" data-act="eq-preset" data-v="' + k + '">' + esc(pr.name) + '</button>';
    });
    h += '</div><p class="small muted" style="margin-top:8px">Bodyweight moves (push-ups, squats, planks) are always included. Tick everything you can actually use today.</p>';
    E.EQUIP_CATALOG.forEach(function (g) {
      h += '<div class="eq-group"><h3>' + esc(g.group) + '</h3>';
      g.items.forEach(function (it) {
        var on = (f.items || []).indexOf(it[0]) >= 0;
        h += '<button type="button" class="opt eq-item ' + (on ? 'sel' : '') + '" data-act="eq-toggle" data-v="' + it[0] + '"><span class="eq-check" aria-hidden="true">' + (on ? '✓' : '') + '</span><span>' + esc(it[1]) + '</span></button>';
      });
      h += '</div>';
    });
    h += '<div class="eq-group"><h3>Add other equipment</h3><p class="small muted">Anything else you have (sled, landmine, battle ropes…). This is saved with your setup.</p>';
    h += '<div class="row"><input type="text" id="eq-other-in" class="grow" placeholder="e.g. sled, landmine" autocomplete="off"><button type="button" data-act="eq-add-other" style="flex:0 0 auto">Add</button></div>';
    (f.other || []).forEach(function (t, i) {
      h += '<div class="row" style="margin-top:8px"><div class="chip p grow" style="justify-content:space-between">' + esc(t) + ' <button type="button" class="small ghost danger" style="min-height:36px;padding:0 8px" data-act="eq-rm-other" data-i="' + i + '" aria-label="Remove">✕</button></div></div>';
    });
    h += '</div>';
    return h;
  }

  function profileFields(f) {
    var h = '';
    h += '<label class="field">Experience level</label><div class="opts">';
    [['beginner', 'New to lifting or coming back after a long break'], ['intermediate', 'Training consistently for 6+ months'], ['advanced', '2+ years of structured training']].forEach(function (o) {
      h += '<button type="button" class="opt ' + (f.level === o[0] ? 'sel' : '') + '" data-act="form" data-k="level" data-v="' + o[0] + '">' + LV_LABEL[o[0]] + '<small>' + o[1] + '</small></button>';
    });
    h += '</div><label class="field">Main goal</label><div class="opts">';
    [['strength', 'Get stronger on the big lifts'], ['muscle', 'Build size (hypertrophy)'], ['endurance', 'Stamina, conditioning, all-round fitness']].forEach(function (o) {
      h += '<button type="button" class="opt ' + (f.goal === o[0] ? 'sel' : '') + '" data-act="form" data-k="goal" data-v="' + o[0] + '">' + GOAL_LABEL[o[0]] + '<small>' + o[1] + '</small></button>';
    });
    h += '</div><label class="field">Session length</label><div class="opts four">';
    E.DURATIONS.forEach(function (d) { h += '<button type="button" class="opt ' + (+f.minutes === d ? 'sel' : '') + '" data-act="form" data-k="minutes" data-v="' + d + '">' + d + ' min</button>'; });
    h += '</div><label class="field">Days per week: <span style="color:var(--text)">' + E.splitName(f.days) + ' split</span></label><div class="opts seven">';
    for (var d = 1; d <= 7; d++) h += '<button type="button" class="opt ' + (+f.days === d ? 'sel' : '') + '" data-act="form" data-k="days" data-v="' + d + '">' + d + '</button>';
    h += '</div>';
    return h;
  }

  function equipSwitcher() {
    var list = S.equipmentProfiles || [];
    var cur = activeEquip();
    var h = '<div class="card flat" style="margin:12px 0 0"><label class="field" style="margin-top:0">Training with</label>';
    if (list.length <= 1) {
      h += '<div class="row spread"><div><b>' + esc(cur.name) + '</b><div class="small muted">' + esc(eqSummary(cur)) + '</div></div><a class="btn small" href="#/equipment">Edit</a></div>';
    } else {
      h += '<select data-act="use-eq">' + list.map(function (ep) {
        return '<option value="' + esc(ep.id) + '"' + (ep.id === cur.id ? ' selected' : '') + '>' + esc(ep.name) + ' — ' + eqSummary(ep) + '</option>';
      }).join('') + '</select><div class="row" style="margin-top:8px"><a class="btn small" href="#/equipment">Manage setups</a></div>';
    }
    h += '</div>';
    return h;
  }

  function safetyHTML() {
    return '<div class="banner safety"><b>Safety first.</b> FitForge is not medical advice. Check with a doctor before starting or changing an exercise program, especially if you have a medical condition, are pregnant, or are recovering from an injury. Stop immediately if you feel pain, dizziness, or anything unusual.</div>';
  }

  // ---------- views: onboarding / profile ----------
  function viewOnboard() {
    if (ui.onboardStep !== 2) return viewOnboardEquipment();
    var f = profileForm();
    return '<button class="back" data-act="onboard-back">‹ Equipment</button><div class="hero"><h1>About you</h1><p class="muted">This helps me set volume, rest, and difficulty.</p></div>' +
      '<div class="card">' + profileFields(f) + '</div>' +
      safetyHTML() +
      '<label class="card row" style="cursor:pointer"><input type="checkbox" id="ack" ' + (ui.onboardAck ? 'checked' : '') + ' data-act="ack" style="width:24px;height:24px"> <span class="grow small">I understand FitForge is not medical advice and I\'ll stop if I feel pain.</span></label>' +
      '<button class="primary block" data-act="onboard-save" ' + (ui.onboardAck ? '' : 'disabled') + '>Build my first workout →</button>';
  }
  function viewOnboardEquipment() {
    var f = eqForm();
    return '<div class="hero"><h1>Welcome to FitForge 💪</h1><p class="muted">Start by telling me what equipment you have. I\'ll build weighted workouts around your barbells, dumbbells, cables and machines, and only suggest exercises you can actually do. You can save more than one setup later (home vs. the gym).</p></div>' +
      '<h2>What equipment do you have?</h2><div class="card">' + equipmentFields(f) + '</div>' +
      '<div class="sticky"><button class="primary" data-act="onboard-next">Continue →</button></div>';
  }
  function viewProfile() {
    var f = profileForm();
    var ep = activeEquip();
    return '<button class="back" data-act="nav" data-v="more">‹ More</button><h1>Profile & settings</h1>' +
      '<a class="card list-item row" href="#/equipment" style="min-height:64px"><span style="font-size:28px">🏋️</span><div class="grow"><b>Equipment setups</b><div class="muted small">' + esc(ep.name) + ' · ' + esc(eqSummary(ep)) + '</div></div><span class="muted">›</span></a>' +
      '<div class="card">' + profileFields(f) +
      '<label class="field">Weight unit (changing it only changes labels, it does not convert past numbers)</label><div class="opts two">' +
      ['lb', 'kg'].map(function (u) { return '<button type="button" class="opt ' + (f.unit === u || (!f.unit && unit() === u) ? 'sel' : '') + '" data-act="form" data-k="unit" data-v="' + u + '" style="align-items:center">' + u + '</button>'; }).join('') +
      '</div><label class="field">Appearance</label><div class="opts three">' +
      [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(function (t) { return '<button type="button" class="opt ' + ((f.theme || S.settings.theme) === t[0] ? 'sel' : '') + '" data-act="form" data-k="theme" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      '</div></div><button class="primary block" data-act="profile-save">Save changes</button><p class="small muted">Saving rebuilds today\'s suggested workout. Logged workouts are never changed.</p>';
  }
  function viewEquipment() {
    var list = S.equipmentProfiles || [];
    if (ui.eqForm) {
      var f = eqForm();
      var title = f.id ? 'Edit ' + (f.name || 'setup') : 'New equipment setup';
      return '<button class="back" data-act="eq-cancel">‹ Setups</button><h1>' + esc(title) + '</h1><div class="card">' + equipmentFields(f) + '</div>' +
        '<div class="sticky"><button class="danger" data-act="eq-cancel" style="flex:0 0 auto">Cancel</button><button class="primary" data-act="eq-save">Save setup</button></div>';
    }
    var cur = activeEquip();
    var h = '<button class="back" data-act="nav" data-v="more">‹ More</button><h1>Equipment setups</h1><p class="muted">Save every place you train (home, commercial gym, hotel). Pick which one applies when you build a workout.</p>';
    list.forEach(function (ep) {
      var on = ep.id === cur.id;
      h += '<div class="card"><div class="row spread"><div class="grow"><h3>' + esc(ep.name) + (on ? ' <span class="badge">Active</span>' : '') + '</h3><div class="muted small" style="margin-top:4px">' + esc(eqSummary(ep)) + '</div></div></div>' +
        '<div class="row wrap" style="margin-top:10px">' +
        (on ? '' : '<button class="small primary" data-act="eq-use" data-id="' + esc(ep.id) + '">Use this</button>') +
        '<button class="small" data-act="eq-edit" data-id="' + esc(ep.id) + '">Edit</button>' +
        '<button class="small" data-act="eq-dup" data-id="' + esc(ep.id) + '">Duplicate</button>' +
        (list.length > 1 ? '<button class="small danger" data-act="eq-del" data-id="' + esc(ep.id) + '">Delete</button>' : '') +
        '</div></div>';
    });
    h += '<button class="block" data-act="eq-new">＋ Add another setup</button>';
    return h;
  }


  function lastLine(exId) {
    var last = E.lastFor(S.logs, exId, draft && draft.id);
    if (!last) return '';
    var ex = getEx(exId) || {};
    return '<div class="last">Last time (' + esc(fmtDate(last.date)) + '): <b>' + esc(last.sets.map(function (s) { return E.setText(s, !!ex.t, unit()); }).join(', ')) + '</b></div>';
  }
  function tipLine(exId, range) {
    var last = E.lastFor(S.logs, exId, draft && draft.id);
    var ex = getEx(exId);
    var sug = E.suggest(last, range, ex, unit());
    return sug ? '<div class="tip">💡 ' + esc(sug.text) + '</div>' : '';
  }
  var smTimer = null, smPlaying = null;
  function stopShowMe() {
    if (smTimer) { clearInterval(smTimer); smTimer = null; }
    if (smPlaying) {
      smPlaying.classList.remove('playing');
      Array.prototype.forEach.call(smPlaying.querySelectorAll('figure'), function (f, i) { f.classList.toggle('on', i === 0); });
      var play = smPlaying.parentNode && smPlaying.parentNode.querySelector('[data-act="showme-play"]');
      if (play) { play.textContent = '▶ Play'; play.setAttribute('aria-pressed', 'false'); }
      var phase = smPlaying.parentNode && smPlaying.parentNode.querySelector('.showme-phase');
      if (phase) phase.textContent = 'Start and finish';
    }
    smPlaying = null;
  }
  function demoFor(exId) {
    var d = (FF.DEMOS || {})[exId];
    if (d) return d;
    var ex = getEx(exId);
    return { frames: null, steps: ex && ex.cue ? [ex.cue] : [], cue: ex && ex.cue, name: ex && ex.n };
  }
  function showMeHTML(exId) {
    var d = demoFor(exId);
    var has = !!(d && d.frames && d.frames.length);
    var h = '<div class="showme"><button type="button" class="small showme-btn" data-act="showme" data-id="' + esc(exId || '') + '" aria-expanded="false">Show me ▾</button>';
    h += '<div class="showme-panel" hidden>';
    if (has) {
      h += '<div class="showme-toolbar"><button type="button" class="small" data-act="showme-play" aria-pressed="false">▶ Play</button><span class="muted small showme-phase">Start and finish</span></div>';
      h += '<div class="showme-pics">';
      h += '<figure class="on"><img alt="Start position for ' + esc(d.name || 'this exercise') + '" data-src="' + esc(d.frames[0]) + '" width="600" height="400"><figcaption>Start</figcaption></figure>';
      h += '<figure><img alt="Finish position for ' + esc(d.name || 'this exercise') + '" data-src="' + esc(d.frames[1] || d.frames[0]) + '" width="600" height="400"><figcaption>Finish</figcaption></figure>';
      h += '</div>';
    } else {
      h += '<div class="showme-fallback">No picture yet for this exercise. Use the form cue and the steps below to check your setup.</div>';
    }
    if (d && d.cue) h += '<p class="cue">🎯 ' + esc(d.cue) + '</p>';
    if (d && d.steps && d.steps.length) {
      h += '<ol class="showme-steps">' + d.steps.map(function (st) { return '<li>' + esc(st) + '</li>'; }).join('') + '</ol>';
    }
    h += '</div></div>';
    return h;
  }
  function lazyLoadShowMe(panel) {
    Array.prototype.forEach.call(panel.querySelectorAll('img[data-src]'), function (img) {
      if (!img.getAttribute('src')) img.setAttribute('src', img.getAttribute('data-src'));
    });
  }
  function exCard(e, i, swappable, mode) {
    var ex = getEx(e.id);
    return '<div class="card ex"><div class="row"><div class="num">' + (i + 1) + '</div><div class="grow"><h3>' + esc(ex.n) + '</h3>' +
      '<div class="chips" style="margin-top:6px">' + ex.p.map(function (m) { return chip(ML(m), 'p'); }).join('') + chip(E.needText(ex)) + chip(DIFF_LABEL[ex.d]) + (e.main ? chip('Main lift') : '') + '</div></div></div>' +
      '<div class="rx"><div><b>' + e.sets + ' × ' + (e.timed ? e.secs[0] + '–' + e.secs[1] + 's' : e.reps[0] + '–' + e.reps[1]) + '</b><span>' + (e.timed ? 'sets × time' : 'sets × reps') + '</span></div><div><b>' + restText(e.rest) + '</b><span>rest</span></div><div><b>RPE ' + e.rpe + '</b><span>effort</span></div></div>' +
      '<div class="small"><b>Tempo:</b> ' + esc(e.tempo) + '</div>' +
      '<p class="cue">🎯 ' + esc(ex.cue) + '</p><p class="small muted">' + esc(e.note) + '</p>' +
      lastLine(e.id) + tipLine(e.id, e.timed ? e.secs : e.reps) +
      showMeHTML(e.id) +
      (swappable ? '<div class="row" style="margin-top:10px"><button class="small" data-act="swap" data-mode="' + mode + '" data-i="' + i + '">⇄ Swap exercise</button></div>' : '') + '</div>';
  }
  function workoutBody(w, mode) {
    var h = '<div class="card"><div class="row spread"><div><h2 style="margin:0">' + esc(w.title) + '</h2><div class="muted small">' + esc(w.sub) + '</div></div><div style="text-align:right"><b>~' + w.estMin + ' min</b><div class="muted small">' + w.exercises.length + ' exercises</div></div></div>' +
      '<div class="chips" style="margin-top:10px">' + w.muscles.map(function (m) { return chip(ML(m), 'p'); }).join('') + '</div></div>';
    if (w.weightedSetup && w.loaded) {
      h += '<div class="banner gearline" id="gearline"><b>🏋️ Weighted session.</b> ' + w.loaded + ' of ' + w.exercises.length + ' exercises are loaded on your gear: ' + esc(w.gear.map(function (g) { return E.EQUIP_LABEL[g] || g; }).join(', ')) + '. Pick a weight that makes the last 2 reps hard but clean.</div>';
    }
    h += '<details class="card"><summary>🔥 Warm-up (~' + w.warmMin + ' min)</summary><ul>' + w.warmup.map(function (x) { return '<li><b>' + esc(x.t) + ':</b> ' + esc(x.d) + '</li>'; }).join('') + '</ul></details>';
    w.exercises.forEach(function (e, i) { h += exCard(e, i, true, mode); });
    h += '<div class="banner small"><b>How hard?</b> RPE is effort on a 1–10 scale. RPE 7 means about 3 reps left in the tank, RPE 8 about 2, RPE 9 about 1. Rest times are minimums. Cool down with 3–5 minutes of easy walking and gentle stretching.</div>';
    return h;
  }
  function pickCount() {
    var c = ui.pickCount != null ? ui.pickCount : S.settings.exCount;
    if (c === 'auto' || c == null || c === '') return 'auto';
    c = +c;
    return (c >= 1 && c <= 12) ? c : 'auto';
  }
  function setPickCount(v) {
    ui.pickCount = v;
    S.settings.exCount = v;
    save();
  }
  function musclesMatchSuggest(sm) {
    if (!sm || ui.suggestedType !== sm.type) return false;
    if (ui.pickSel.length !== sm.muscles.length) return false;
    return sm.muscles.every(function (m) { return ui.pickSel.indexOf(m) >= 0; });
  }
  function viewWorkout() {
    var p = S.profile, mins = ui.pickMin || p.minutes, count = pickCount();
    var st = E.streak(S.logs, todayStr());
    var wk = E.weekStart(todayStr()), days = {};
    S.logs.forEach(function (l) { if (l.date >= wk && l.date <= E.addDays(wk, 6)) days[l.date] = 1; });
    var h = '<div class="hero"><div class="muted small">' + esc(fmtDateLong(todayStr())) + '</div><h1>Workout</h1><div class="muted small">' + LV_LABEL[p.level] + ' · ' + GOAL_LABEL[p.goal] + ' · ' + p.minutes + ' min · ' + p.days + ' days/week (' + E.splitName(p.days) + ')</div></div>';
    h += '<div class="stats" style="margin-top:10px"><div class="stat"><b>' + (st.alive ? st.count : 0) + '</b><span>🔥 workout streak</span></div><div class="stat"><b>' + Object.keys(days).length + '/' + p.days + '</b><span>days this week</span></div><div class="stat"><b>' + S.logs.length + '</b><span>total workouts</span></div></div>';
    h += equipSwitcher();
    h += '<div class="card" id="builder"><label class="field" style="margin-top:0">Which muscles?</label><div class="chips">';
    var sug = E.suggestMuscles(p, S.logs, todayStr());
    var sugOn = musclesMatchSuggest(sug);
    h += '<button type="button" class="opt ' + (sugOn ? 'sel' : '') + '" style="flex-direction:row;align-items:center;min-height:48px" data-act="suggest-muscles">✨ Suggest muscles for me<small> (' + esc(sug.title) + ')</small></button>';
    E.MUSCLES.concat(['full']).forEach(function (m) {
      var on = ui.pickSel.indexOf(m) >= 0;
      h += '<button type="button" class="opt ' + (on ? 'sel' : '') + '" style="flex-direction:row;align-items:center;min-height:48px" data-act="pick-toggle" data-v="' + m + '">' + (on ? '✓ ' : '') + ML(m) + '</button>';
    });
    h += '</div>';
    if (sugOn && sug.advice) h += '<div class="banner warn" style="margin-top:10px">' + esc(sug.advice) + '</div>';
    h += '<label class="field">Time available</label><div class="opts four">';
    E.DURATIONS.forEach(function (d) { h += '<button type="button" class="opt ' + (+mins === d ? 'sel' : '') + '" data-act="pick-min" data-v="' + d + '">' + d + ' min</button>'; });
    h += '</div><label class="field" id="ex-count-label">How many exercises</label><div class="opts count" role="group" aria-labelledby="ex-count-label">';
    h += '<button type="button" class="opt auto ' + (count === 'auto' ? 'sel' : '') + '" data-act="pick-count" data-v="auto">Auto (fit my time)</button>';
    for (var n = 1; n <= 12; n++) h += '<button type="button" class="opt ' + (count === n ? 'sel' : '') + '" data-act="pick-count" data-v="' + n + '">' + n + '</button>';
    h += '</div><button type="button" class="primary block" style="margin-top:14px" data-act="pick-go" ' + (ui.pickSel.length ? '' : 'disabled') + '>Build my workout</button></div>';
    var pk = S.pick && S.pick.date === todayStr() ? S.pick.w : null;
    if (pk) {
      h += '<div class="row" style="margin-top:6px"><button type="button" class="small" data-act="shuffle" data-mode="pick">↻ New mix</button></div>';
      if (pk.shortNote) h += '<div class="banner warn">' + esc(pk.shortNote) + '</div>';
      h += workoutBody(pk, 'pick');
      h += suggestAddsHTML(pk.exercises.map(function (e) { return e.id; }), pk.pick || pk.muscles, 'pick');
      h += '<div class="sticky"><button type="button" class="primary" data-act="log-from" data-mode="pick">✏️ Log this workout</button></div>';
    }
    h += '<p class="small muted" style="text-align:center">Not medical advice. Stop if you feel pain.</p>';
    return h;
  }
  function suggestAddsHTML(usedIds, muscles, mode) {
    var list = E.suggestAdds(S.profile, usedIds, muscles, S.logs, { n: 5, seed: (ui.addVariant || 0) + 17, today: todayStr(), exclude: ui.addExclude || [] });
    var h = '<div class="card adds" id="suggested"><div class="row spread"><h2 style="margin:0">Suggested to add</h2>';
    if (list.length) h += '<button type="button" class="small" data-act="more-adds" data-mode="' + mode + '">More suggestions</button>';
    h += '</div><p class="muted small">These fit your gear and fill in muscles that still have room.</p>';
    if (!list.length) h += '<p class="muted small">No more unused exercises fit this setup. Search the library below.</p>';
    list.forEach(function (ex) {
      h += '<div class="add-card" data-sug="' + esc(ex.id) + '"><div class="row spread"><div class="grow"><h3>' + esc(ex.n) + '</h3><div class="chips" style="margin-top:6px">' + (ex.p || []).map(function (m) { return chip(ML(m), 'p'); }).join('') + chip(E.needText(ex)) + '</div></div>';
      h += '<button type="button" class="small primary" data-act="add-sug" data-mode="' + mode + '" data-id="' + esc(ex.id) + '">＋ Add</button></div>';
      h += showMeHTML(ex.id) + '</div>';
    });
    h += '<button type="button" class="block" data-act="add-ex" data-mode="' + mode + '" style="margin-top:10px">Search the library to add any exercise</button></div>';
    return h;
  }
  function addToWorkout(id, mode) {
    var ex = getEx(id);
    if (!ex) { toast('Could not find that exercise.'); return false; }
    if (mode === 'log') {
      if (!draft) { toast('Start a workout first.'); return false; }
      if (draft.exercises.some(function (e) { return e.exId === id; })) { toast('Already in this workout.'); return false; }
      var plan = null;
      if (S.pick && S.pick.w) {
        var dummy = { exercises: [], minutes: S.pick.w.minutes || S.profile.minutes };
        E.appendExercise(dummy, id, S.profile);
        plan = dummy.exercises[0];
      }
      draft.exercises.push(exerciseToDraft(ex, plan));
      saveDraft();
      return true;
    }
    if (!S.pick || !S.pick.w) { toast('Build a workout first.'); return false; }
    if (S.pick.w.exercises.some(function (e) { return e.id === id; })) { toast('Already in this workout.'); return false; }
    if (E.BYID[id]) E.appendExercise(S.pick.w, id, S.profile);
    else {
      var r = E.rx(ex, ex.k || 'i', S.profile, false);
      S.pick.w.exercises.push({ id: ex.id, k: ex.k || 'i', main: false, sets: r.sets, reps: r.reps, secs: r.secs, timed: r.timed, rest: r.rest, rpe: r.rpe, tempo: r.tempo, note: r.note, slotM: (ex.p && ex.p[0]) || 'core' });
      E.refreshWorkout(S.pick.w, S.profile);
    }
    save();
    return true;
  }

  // ---------- logger ----------
  function newDraft(o) {
    return Object.assign({ id: null, editing: false, date: todayStr(), title: '', dayType: null, sourceId: null, duration: '', notes: '', exercises: [], startedAt: Date.now() }, o || {});
  }
  function exerciseToDraft(ex, plan) {
    var last = E.lastFor(S.logs, ex.id, draft && draft.id);
    var range = plan ? (plan.timed ? plan.secs : plan.reps) : ((last && last.ex && last.ex.range) || (ex.t ? [30, 60] : E.DEFAULT_RANGE));
    var sug = E.suggest(last, range, ex, unit());
    var n = plan ? plan.sets : 3, sets = [];
    var w = sug && sug.weight !== '' && sug.weight != null ? String(sug.weight) : '';
    for (var i = 0; i < n; i++) sets.push({ w: w, r: '', done: false });
    return { exId: ex.id, name: ex.n, p: ex.p.slice(), s: ex.s.slice(), timed: !!ex.t, eq: ex.eq, pat: ex.pat, sets: sets, notes: '', range: range.slice(), rest: plan ? plan.rest : 90 };
  }
  function draftFromWorkout(w) {
    var d = newDraft({ title: w.title, dayType: w.mode === 'day' ? w.type : 'pick', sourceId: w.id });
    w.exercises.forEach(function (e) { d.exercises.push(exerciseToDraft(getEx(e.id), e)); });
    return d;
  }
  function startDraft(d) { draft = d; saveDraft(); go('log'); }

  function viewLog() {
    if (!draft) {
      var h = '<div class="hero"><h1>Log a workout</h1><p class="muted">Record what you actually did. Start from a generated workout, repeat a past one, or log freeform.</p></div>';
      var pk = S.pick && S.pick.date === todayStr() ? S.pick.w : null;
      h += '<div class="card">';
      if (pk) h += '<button class="primary block" data-act="log-from" data-mode="pick">Use this workout (' + esc(pk.title) + ')</button>';
      h += '<button class="block"' + (pk ? ' style="margin-top:10px"' : '') + ' data-act="log-free">Start a blank / freeform workout</button></div>';
      var recent = E.sortedLogs(S.logs).slice(0, 3);
      if (recent.length) {
        h += '<h2>Repeat a recent workout</h2>';
        recent.forEach(function (l) { h += '<button class="card list-item" data-act="repeat" data-id="' + esc(l.id) + '"><div class="row spread"><b>' + esc(l.title || 'Workout') + '</b><span class="muted small">' + esc(fmtDate(l.date)) + '</span></div><div class="muted small">' + l.exercises.length + ' exercises</div></button>'; });
      }
      return h + '<p class="small muted" style="text-align:center;margin-top:18px">Not medical advice. Stop if you feel pain.</p>';
    }
    var d = draft;
    var h2 = '<div class="row spread"><h1>' + (d.editing ? 'Edit workout' : 'Logging workout') + '</h1></div>';
    h2 += '<div class="card"><label class="field" style="margin-top:0">Title</label><input type="text" data-bind="title" value="' + esc(d.title) + '" placeholder="e.g. Push day, Morning run, Legs">' +
      '<div class="row"><div class="grow"><label class="field">Date</label><input type="date" data-bind="date" value="' + esc(d.date) + '"></div><div class="grow"><label class="field">Duration (min)</label><input type="number" inputmode="numeric" data-bind="duration" value="' + esc(d.duration) + '" placeholder="optional"></div></div></div>';
    d.exercises.forEach(function (e, i) { h2 += loggerExercise(e, i); });
    if (!d.editing) {
      var used = d.exercises.map(function (e) { return e.exId; }).filter(Boolean);
      var ms = [];
      d.exercises.forEach(function (e) { (e.p || []).forEach(function (m) { if (ms.indexOf(m) < 0) ms.push(m); }); });
      if (!ms.length && S.pick && S.pick.muscles) ms = S.pick.muscles.slice();
      h2 += suggestAddsHTML(used, ms, 'log');
    }
    h2 += '<button class="block" data-act="add-ex" data-mode="log">＋ Add exercise</button>';
    h2 += '<label class="field">Workout notes</label><textarea data-bind="notes" placeholder="How did it feel? Anything to remember?">' + esc(d.notes) + '</textarea>';
    h2 += '<div class="sticky"><button class="danger" data-act="draft-discard" style="flex:0 0 auto">' + (d.editing ? 'Cancel' : 'Discard') + '</button><button class="primary" data-act="draft-save">' + (d.editing ? 'Save changes' : 'Save workout') + '</button></div>';
    h2 += '<p class="small muted" style="text-align:center">Your draft is saved automatically on this device. Not medical advice. Stop if you feel pain.</p>';
    return h2;
  }
  function loggerExercise(e, i) {
    var last = E.lastFor(S.logs, e.exId || E.exKey(e), draft.id);
    var ex = getEx(e.exId) || { t: e.timed, pat: e.pat, eq: e.eq };
    var sug = E.suggest(last, e.range, ex, unit());
    var h = '<div class="card ex" data-exi="' + i + '"><div class="row spread"><div class="grow"><h3>' + esc(e.name) + '</h3><div class="chips" style="margin-top:6px">' + (e.p || []).map(function (m) { return chip(ML(m), 'p'); }).join('') + (e.range ? chip('Target ' + e.range[0] + '–' + e.range[1] + (e.timed ? 's' : ' reps')) : '') + '</div></div>' +
      '<button class="small ghost danger" data-act="rm-ex" data-i="' + i + '" aria-label="Remove exercise">✕</button></div>';
    h += showMeHTML(e.exId);
    if (last) h += '<div class="last">Last time (' + esc(fmtDate(last.date)) + '): <b>' + esc(last.sets.map(function (s) { return E.setText(s, !!e.timed, unit()); }).join(', ')) + '</b></div>';
    if (sug) h += '<div class="tip">💡 ' + esc(sug.text) + '</div>';
    h += '<div class="setrow head"><span>Set</span><span>' + (e.eq === 'bodyweight' ? 'Added ' : '') + unit() + '</span><span>' + (e.timed ? 'Seconds' : 'Reps') + '</span><span>Done</span></div>';
    e.sets.forEach(function (s, j) {
      h += '<div class="setrow ' + (s.done ? 'done' : '') + '" data-set="' + j + '"><div class="n">' + (j + 1) + '</div>' +
        '<input type="number" inputmode="decimal" step="any" min="0" data-setf="w" data-i="' + i + '" data-j="' + j + '" value="' + esc(s.w) + '" placeholder="' + (e.eq === 'bodyweight' ? 'BW' : unit()) + '" aria-label="Weight set ' + (j + 1) + '">' +
        '<input type="number" inputmode="numeric" step="any" min="0" data-setf="r" data-i="' + i + '" data-j="' + j + '" value="' + esc(s.r) + '" placeholder="' + (e.range ? (e.timed ? e.range[1] : e.range[0] + '-' + e.range[1]) : (e.timed ? 'sec' : 'reps')) + '" aria-label="Reps set ' + (j + 1) + '">' +
        '<button class="check ' + (s.done ? 'on' : '') + '" data-act="done" data-i="' + i + '" data-j="' + j + '" aria-label="Mark set ' + (j + 1) + ' done" aria-pressed="' + (s.done ? 'true' : 'false') + '">' + (s.done ? '✓' : '○') + '</button></div>';
    });
    h += '<div class="row" style="margin-top:6px"><button class="small" data-act="add-set" data-i="' + i + '">＋ Set</button><button class="small" data-act="rm-set" data-i="' + i + '" ' + (e.sets.length <= 1 ? 'disabled' : '') + '>− Set</button></div>';
    h += '<label class="field">Notes</label><input type="text" data-exnote="' + i + '" value="' + esc(e.notes) + '" placeholder="Form, how it felt, machine settings…">';
    return h + '</div>';
  }

  function openAddExercise(mode) {
    ui.addQ = '';
    ui.addMode = mode || (draft ? 'log' : 'pick');
    openSheet('<div class="row spread"><h2 style="margin:0">Add exercise</h2><button class="small" data-act="close-sheet">Close</button></div>' +
      '<input type="search" id="addq" placeholder="Search library (e.g. squat, curl, chest)" style="margin:12px 0" autocomplete="off"><div id="addlist"></div>' +
      '<div class="divider"></div><h3>Custom exercise</h3><p class="small muted">Can\'t find it? Create your own (it is saved for next time).</p>' +
      '<label class="field">Name</label><input type="text" id="cname" placeholder="e.g. Sled push">' +
      '<label class="field">Main muscles</label><div class="chips" id="cmus">' + E.MUSCLES.map(function (m) { return '<button class="opt" style="flex-direction:row;min-height:44px" data-act="cmus" data-v="' + m + '">' + ML(m) + '</button>'; }).join('') + '</div>' +
      '<label class="field">Tracked as</label><div class="opts two"><button class="opt sel" data-act="ctimed" data-v="0" style="align-items:center">Reps</button><button class="opt" data-act="ctimed" data-v="1" style="align-items:center">Time (seconds)</button></div>' +
      '<button class="primary block" style="margin-top:14px" data-act="csave">Create & add</button>');
    fillAddList('');
  }
  function fillAddList(q) {
    q = (q || '').toLowerCase().trim();
    var all = S.custom.map(function (c) { return Object.assign({ custom: true }, c); }).concat(LIB.filter(function (e) { return e.pat !== 'cardio'; }));
    var list = all.filter(function (e) { return !q || e.n.toLowerCase().indexOf(q) >= 0 || e.p.join(' ').indexOf(q) >= 0 || e.eq.indexOf(q) >= 0; }).slice(0, 40);
    var el = document.getElementById('addlist');
    if (!el) return;
    el.innerHTML = list.length ? list.map(function (e) {
      return '<button class="card list-item flat" style="min-height:56px;margin:6px 0;padding:10px 14px" data-act="add-pick" data-mode="' + esc(ui.addMode || 'log') + '" data-id="' + esc(e.id) + '"><b>' + esc(e.n) + '</b><div class="muted small">' + e.p.map(ML).join(', ') + ' · ' + E.needText(e) + (e.custom ? ' · custom' : '') + '</div></button>';
    }).join('') : '<div class="empty">No matches. Create a custom exercise below.</div>';
  }

  // rest timer
  var restTimer = null;
  function startRest(sec) {
    var el = document.getElementById('rest'), end = Date.now() + sec * 1000;
    clearInterval(restTimer);
    function tick() {
      var left = Math.max(0, Math.round((end - Date.now()) / 1000));
      el.hidden = false;
      el.innerHTML = '<span>⏱ Rest ' + Math.floor(left / 60) + ':' + (left % 60 < 10 ? '0' : '') + (left % 60) + '</span><button data-act="rest-stop">Skip</button>';
      if (left <= 0) { clearInterval(restTimer); el.innerHTML = '<span>✅ Rest is over. Next set!</span><button data-act="rest-stop">OK</button>'; try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) { /* ignore */ } }
    }
    tick(); restTimer = setInterval(tick, 500);
  }
  function stopRest() { clearInterval(restTimer); var el = document.getElementById('rest'); el.hidden = true; el.innerHTML = ''; }

  function cleanDraftToLog() {
    var d = draft, exs = [];
    d.exercises.forEach(function (e) {
      var sets = e.sets.filter(function (s) { return s.done || String(s.w).trim() !== '' || String(s.r).trim() !== ''; }).map(function (s) { return { w: String(s.w).trim(), r: String(s.r).trim(), done: !!s.done }; });
      if (!sets.length) return;
      exs.push({ exId: e.exId || null, name: e.name, p: e.p || [], s: e.s || [], timed: !!e.timed, eq: e.eq, pat: e.pat, sets: sets, notes: e.notes || '', range: e.range || null });
    });
    return { id: d.id || uid(), date: d.date || todayStr(), title: (d.title || '').trim() || 'Workout', dayType: d.dayType || null, sourceId: d.sourceId || null, duration: d.duration === '' ? null : E.num(d.duration), notes: d.notes || '', exercises: exs, createdAt: d.createdAt || Date.now() };
  }
  function saveDraftAsLog() {
    if (!draft) return;
    var pending = 0;
    draft.exercises.forEach(function (e) { e.sets.forEach(function (s) { if (!s.done && (String(s.w).trim() !== '' && String(s.r).trim() !== '')) pending++; }); });
    if (pending && ask(pending + ' set' + (pending === 1 ? ' has' : 's have') + ' numbers but aren\'t ticked as done. Count them as done?\n\nOK = count them, Cancel = leave them as not done')) {
      draft.exercises.forEach(function (e) { e.sets.forEach(function (s) { if (String(s.w).trim() !== '' && String(s.r).trim() !== '') s.done = true; }); });
    }
    var log = cleanDraftToLog();
    if (!log.exercises.length) { toast('Add at least one set with weight, reps, or a tick first.'); return null; }
    var idx = -1;
    S.logs.forEach(function (l, i) { if (l.id === log.id) idx = i; });
    if (idx >= 0) { log.createdAt = S.logs[idx].createdAt || log.createdAt; S.logs[idx] = log; } else S.logs.push(log);
    save(); draft = null; saveDraft(); stopRest();
    toast('Workout saved ✓');
    go('history/' + log.id);
    return log;
  }

  // ---------- view: History ----------
  function viewHistory() {
    var today = todayStr(), p = S.profile;
    var st = E.streak(S.logs, today);
    var wk = E.addDays(E.weekStart(today), ui.weekOffset * 7), wkEnd = E.addDays(wk, 6);
    var vol = E.setVolumeByMuscle(S.logs, wk, wkEnd), tgt = E.volumeTarget(p.level);
    var days = {}; S.logs.forEach(function (l) { if (l.date >= E.weekStart(today) && l.date <= E.addDays(E.weekStart(today), 6)) days[l.date] = 1; });
    var h = '<h1>History</h1><div class="stats"><div class="stat"><b>' + (st.alive ? st.count : 0) + '</b><span>🔥 streak</span></div><div class="stat"><b>' + Object.keys(days).length + '/' + p.days + '</b><span>days this week</span></div><div class="stat"><b>' + S.logs.length + '</b><span>total workouts</span></div></div>';
    h += '<p class="small muted">Streak = workouts in a row with no more than 2 rest days between them' + (st.last && !st.alive ? '. Your last workout was ' + esc(fmtDate(st.last)) + ', so start a new one today!' : '.') + '</p>';
    h += '<div class="card"><div class="row spread"><button class="small" data-act="week" data-v="-1" aria-label="Previous week">‹</button><div style="text-align:center"><b>Weekly volume</b><div class="small muted">' + esc(fmtDate(wk)) + ' – ' + esc(fmtDate(wkEnd)) + (ui.weekOffset === 0 ? ' (this week)' : '') + '</div></div><button class="small" data-act="week" data-v="1" ' + (ui.weekOffset >= 0 ? 'disabled' : '') + ' aria-label="Next week">›</button></div><p class="small muted">Hard sets per muscle (direct work counts 1, assisting work counts ½). A good target for your level is ' + tgt[0] + '–' + tgt[1] + ' per week.</p>';
    E.MUSCLES.forEach(function (m) {
      var v = vol[m], cls = v < tgt[0] ? 'low' : v <= tgt[1] ? 'ok' : 'high';
      h += '<div class="vol"><span>' + ML(m) + '</span><div class="bar"><i class="' + (v ? cls : '') + '" style="width:' + Math.min(100, v / (tgt[1] + 4) * 100) + '%"></i></div><b>' + E.fmtNum(v) + '</b></div>';
    });
    h += '</div><div class="row spread"><h2 style="margin:12px 0 8px">Workouts</h2><button class="small" data-act="log-past">＋ Log past workout</button></div>';
    var logs = E.sortedLogs(S.logs);
    if (!logs.length) h += '<div class="card empty">No workouts logged yet.<br>Build one on the Workout tab, then log it here.</div>';
    logs.forEach(function (l) {
      var sets = 0; l.exercises.forEach(function (e) { sets += e.sets.filter(function (s) { return s.done; }).length; });
      var ms = []; l.exercises.forEach(function (e) { (e.p || []).forEach(function (m) { if (ms.indexOf(m) < 0) ms.push(m); }); });
      h += '<a class="card list-item" href="#/history/' + esc(l.id) + '"><div class="row spread"><b>' + esc(l.title) + '</b><span class="muted small">' + esc(fmtDate(l.date)) + '</span></div><div class="muted small">' + l.exercises.length + ' exercises · ' + sets + ' sets done' + (l.duration ? ' · ' + l.duration + ' min' : '') + '</div><div class="chips" style="margin-top:8px">' + ms.slice(0, 6).map(function (m) { return chip(ML(m)); }).join('') + '</div></a>';
    });
    return h;
  }
  function viewLogDetail(id) {
    var l = S.logs.filter(function (x) { return x.id === id; })[0];
    if (!l) return '<button class="back" data-act="nav" data-v="history">‹ History</button><div class="card empty">That workout was not found.</div>';
    var h = '<button class="back" data-act="nav" data-v="history">‹ History</button><h1>' + esc(l.title) + '</h1><div class="muted">' + esc(fmtDateLong(l.date)) + (l.duration ? ' · ' + l.duration + ' min' : '') + '</div>';
    l.exercises.forEach(function (e) {
      h += '<div class="card"><h3>' + esc(e.name) + '</h3><div class="chips" style="margin:6px 0">' + (e.p || []).map(function (m) { return chip(ML(m), 'p'); }).join('') + '</div>';
      e.sets.forEach(function (s, j) { h += '<div class="row spread" style="padding:6px 0;border-top:1px solid var(--line)"><span class="muted">Set ' + (j + 1) + '</span><b>' + esc(E.setText(s, !!e.timed, unit())) + '</b><span>' + (s.done ? '✅' : '⬜') + '</span></div>'; });
      if (e.notes) h += '<p class="small muted">📝 ' + esc(e.notes) + '</p>';
      h += '</div>';
    });
    if (l.notes) h += '<div class="card"><b>Notes</b><p>' + esc(l.notes) + '</p></div>';
    h += '<div class="row wrap"><button class="primary grow" data-act="edit-log" data-id="' + esc(l.id) + '">Edit</button><button class="grow" data-act="repeat" data-id="' + esc(l.id) + '">Repeat</button><button class="danger grow" data-act="del-log" data-id="' + esc(l.id) + '">Delete</button></div>';
    return h;
  }

  // ---------- view: More / Library / Data ----------
  function viewMore() {
    var h = '<h1>More</h1>';
    var ep = activeEquip();
    [['equipment', '🏋️', 'Equipment setups', (S.equipmentProfiles || []).length + ' saved · Active: ' + ep.name + ' (' + eqSummary(ep) + ')'], ['library', '📚', 'Exercise library', LIB.filter(function (e) { return e.pat !== 'cardio'; }).length + S.custom.length + ' exercises with form cues'], ['profile', '👤', 'Profile & settings', 'Level, goal, time, units, theme'], ['data', '💾', 'Backup & restore', 'Export or import your data as JSON']].forEach(function (r) {
      h += '<a class="card list-item row" href="#/' + r[0] + '" style="min-height:64px"><span style="font-size:28px">' + r[1] + '</span><div class="grow"><b>' + r[2] + '</b><div class="muted small">' + r[3] + '</div></div><span class="muted">›</span></a>';
    });
    h += '<h2>Safety</h2>' + safetyHTML();
    h += '<h2>How FitForge decides</h2><div class="card small"><p><b>Split:</b> 1–3 days/week = full body, 4 = upper/lower, 5 = push/pull/legs + upper/lower, 6–7 = push/pull/legs.</p><p><b>Rotation:</b> on the Workout tab, tap “Suggest muscles for me” to pre-select the next session in your split, switching if those muscles were trained in the last 2 days.</p><p><b>Progression:</b> when you hit the top of the rep range on every set, it suggests adding weight next time.</p><p class="muted">All data stays on this device. Use Backup to keep a copy.</p></div>';
    h += '<h2>Photo credits</h2><div class="card small"><p>Start- and finish-position photos come from the <a href="https://github.com/yuhonas/free-exercise-db">Free Exercise DB</a> (yuhonas/free-exercise-db), released into the public domain under the <a href="https://unlicense.org">Unlicense</a>. The earlier <a href="https://github.com/wrkout/exercises.json">wrkout/exercises.json</a> dataset it was based on is also Unlicense.</p><p class="muted">Not every exercise has a photo yet. If you tap Show me and see “no picture yet,” follow the cue and steps — we won’t show a photo of a different exercise.</p></div>';
    return h;
  }
  function viewLibrary() {
    var h = '<button class="back" data-act="nav" data-v="more">‹ More</button><h1>Exercise library</h1>';
    h += '<input type="search" id="libq" placeholder="Search exercises" value="' + esc(ui.libQ) + '" autocomplete="off">';
    h += '<div class="row wrap" style="margin-top:8px"><select data-act="lib-m" class="grow"><option value="all">All muscles</option>' + E.MUSCLES.map(function (m) { return '<option value="' + m + '" ' + (ui.libM === m ? 'selected' : '') + '>' + ML(m) + '</option>'; }).join('') + '</select>' +
      '<select data-act="lib-eq" class="grow"><option value="all">All equipment</option><option value="bodyweight"' + (ui.libEq === 'bodyweight' ? ' selected' : '') + '>Bodyweight</option>' + E.EQUIP_IDS.map(function (m) { return '<option value="' + m + '" ' + (ui.libEq === m ? 'selected' : '') + '>' + esc(eqLabel(m)) + '</option>'; }).join('') + '</select>' +
      '<select data-act="lib-d" class="grow"><option value="all">Any difficulty</option>' + [1, 2, 3].map(function (m) { return '<option value="' + m + '" ' + (ui.libD === String(m) ? 'selected' : '') + '>' + DIFF_LABEL[m] + '</option>'; }).join('') + '</select></div>';
    h += '<div id="liblist">' + libList() + '</div>';
    return h;
  }
  function libList() {
    var q = ui.libQ.toLowerCase().trim();
    var all = S.custom.map(function (c) { return Object.assign({ custom: true }, c); }).concat(LIB.filter(function (e) { return e.pat !== 'cardio'; }));
    var list = all.filter(function (e) {
      if (ui.libM !== 'all' && e.p.indexOf(ui.libM) < 0 && e.s.indexOf(ui.libM) < 0) return false;
      if (ui.libEq !== 'all' && !E.needTouches(e, ui.libEq)) return false;
      if (ui.libD !== 'all' && String(e.d) !== ui.libD) return false;
      return !q || e.n.toLowerCase().indexOf(q) >= 0 || e.p.join(' ').indexOf(q) >= 0 || e.cue.toLowerCase().indexOf(q) >= 0;
    });
    var h = '<p class="small muted">' + list.length + ' exercise' + (list.length === 1 ? '' : 's') + '</p>';
    list.forEach(function (e) {
      h += '<div class="card"><div class="row spread"><h3>' + esc(e.n) + (e.custom ? ' <span class="badge">custom</span>' : '') + '</h3></div><div class="chips" style="margin:8px 0">' + e.p.map(function (m) { return chip(ML(m), 'p'); }).join('') + e.s.map(function (m) { return chip(ML(m)); }).join('') + chip(E.needText(e)) + chip(DIFF_LABEL[e.d]) + (e.t ? chip('Timed') : '') + '</div><p class="cue">🎯 ' + esc(e.cue) + '</p>' +
        showMeHTML(e.custom ? '' : e.id) +
        '<div class="row"><button class="small" data-act="lib-log" data-id="' + esc(e.id) + '">＋ Add to log</button>' + (e.custom ? '<button class="small danger" data-act="lib-del" data-id="' + esc(e.id) + '">Delete</button>' : '') + '</div></div>';
    });
    return h;
  }
  function exportData() {
    return { app: 'fitforge', v: 2, version: 2, exportedAt: new Date().toISOString(), profile: S.profile, settings: S.settings, logs: S.logs, custom: S.custom, equipmentProfiles: S.equipmentProfiles };
  }
  function viewData() {
    return '<button class="back" data-act="nav" data-v="more">‹ More</button><h1>Backup & restore</h1><p class="muted">Your data lives only on this device. Export a copy now and then (or before clearing your browser data).</p>' +
      '<div class="card"><b>' + S.logs.length + '</b> workouts · <b>' + S.custom.length + '</b> custom exercises<button class="primary block" style="margin-top:12px" data-act="export">⬇ Export backup (JSON)</button></div>' +
      '<div class="card"><b>Import a backup</b><p class="small muted">Choose a FitForge JSON file. You can merge it with what\'s here or replace everything.</p><input type="file" id="importfile" accept="application/json,.json"></div>' +
      '<div class="card"><b>Danger zone</b><button class="danger block" style="margin-top:10px" data-act="reset">Erase all data on this device</button></div>';
  }
  function validateImport(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.logs)) return 'This does not look like a FitForge backup (no workouts list).';
    for (var i = 0; i < o.logs.length; i++) {
      var l = o.logs[i];
      if (!l || typeof l.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(l.date) || !Array.isArray(l.exercises)) return 'Workout #' + (i + 1) + ' is missing a valid date or exercises.';
      for (var j = 0; j < l.exercises.length; j++) { if (!l.exercises[j] || !Array.isArray(l.exercises[j].sets)) return 'Workout #' + (i + 1) + ' has an exercise without sets.'; }
    }
    if (o.custom && !Array.isArray(o.custom)) return 'Custom exercises are malformed.';
    return null;
  }
  function importData(o, mode) {
    var err = validateImport(o);
    if (err) return err;
    o = clone(o);
    o.logs.forEach(function (l) { if (!l.id) l.id = uid(); l.exercises.forEach(function (e) { e.p = e.p || []; e.s = e.s || []; }); });
    o = migrateState(o);
    if (mode === 'replace') {
      S.logs = o.logs; S.custom = o.custom || []; S.equipmentProfiles = o.equipmentProfiles || []; if (o.profile) S.profile = o.profile; if (o.settings) S.settings = Object.assign({ unit: 'lb', theme: 'auto' }, o.settings); S.today = null; S.pick = null; syncEquipment();
    } else {
      var have = {}; S.logs.forEach(function (l) { have[l.id] = 1; });
      o.logs.forEach(function (l) { if (!have[l.id]) S.logs.push(l); });
      var hc = {}; S.custom.forEach(function (c) { hc[c.id] = 1; });
      (o.custom || []).forEach(function (c) { if (!hc[c.id]) S.custom.push(c); });
      var he = {}; (S.equipmentProfiles || []).forEach(function (p) { he[p.id] = 1; });
      (o.equipmentProfiles || []).forEach(function (p) { if (!he[p.id]) S.equipmentProfiles.push(p); });
      if (!S.profile && o.profile) S.profile = o.profile;
      syncEquipment();
    }
    save(); applyTheme();
    return null;
  }

  // ---------- actions ----------
  function startFromMode(mode) {
    var w = S.pick && S.pick.date === todayStr() ? S.pick.w : null;
    if (!w) { toast('Build a workout first.'); return; }
    if (draft && draft.exercises.length && !ask('You have an unsaved workout draft. Replace it?')) { go('log'); return; }
    startDraft(draftFromWorkout(w));
  }
  function swapSheet(mode, i) {
    var w = S.pick && S.pick.w;
    if (!w) { toast('Build a workout first.'); return; }
    var cur = getEx(w.exercises[i].id), alts = E.alternatives(w, i, S.profile);
    openSheet('<div class="row spread"><h2 style="margin:0">Swap ' + esc(cur.n) + '</h2><button class="small" data-act="close-sheet">Close</button></div><p class="muted small">Same muscle (' + cur.p.map(ML).join(', ') + '), using your equipment.</p>' +
      (alts.length ? alts.slice(0, 12).map(function (a) { return '<button class="card list-item flat" style="margin:8px 0" data-act="swap-pick" data-mode="' + mode + '" data-i="' + i + '" data-id="' + esc(a.id) + '"><b>' + esc(a.n) + '</b><div class="muted small">' + E.needText(a) + ' · ' + DIFF_LABEL[a.d] + '</div><div class="cue">' + esc(a.cue) + '</div></button>'; }).join('') : '<div class="empty">No other exercises match your equipment. Add equipment in Profile to unlock more.</div>'));
  }
  function readyToggleSetRow(btn, i, j) {
    var s = draft.exercises[i].sets[j];
    s.done = !s.done;
    var e = draft.exercises[i];
    var row = btn.closest('.setrow');
    if (s.done && String(s.r).trim() === '' && e.range) {
      s.r = String(e.timed ? e.range[0] : e.range[0]);
      row.querySelector('[data-setf="r"]').value = s.r;
    }
    row.classList.toggle('done', s.done);
    btn.classList.toggle('on', s.done); btn.textContent = s.done ? '✓' : '○'; btn.setAttribute('aria-pressed', s.done ? 'true' : 'false');
    saveDraft();
    if (s.done) startRest(e.rest || 90); else stopRest();
  }

  var cmus = [], ctimed = 0;
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act'), v = t.getAttribute('data-v'), i = +t.getAttribute('data-i'), j = +t.getAttribute('data-j'), id = t.getAttribute('data-id'), mode = t.getAttribute('data-mode');
    if (t.tagName === 'SELECT' || t.tagName === 'INPUT' && t.type === 'checkbox') return; // handled by change
    switch (act) {
      case 'nav': go(v); break;
      case 'form': { var f = profileForm(); f[t.getAttribute('data-k')] = /^\d+$/.test(v) ? +v : v; render(); break; }
      case 'eq-preset': {
        var fEq = eqForm(), pr = E.PRESETS[v];
        if (pr) { fEq.items = pr.items.slice(); if (!fEq.name || fEq.name === 'Home' || Object.keys(E.PRESETS).some(function (k) { return E.PRESETS[k].name === fEq.name; })) fEq.name = pr.name === 'Bodyweight only' ? 'Bodyweight' : (pr.name === 'Home dumbbells' ? 'Home' : (pr.name === 'Full commercial gym' ? 'Gym' : pr.name)); }
        var nameEl = document.getElementById('eq-name'); if (nameEl && fEq.name) nameEl.value = fEq.name;
        render(); break;
      }
      case 'eq-toggle': {
        var fT = eqForm(), ixT = fT.items.indexOf(v);
        if (ixT >= 0) fT.items.splice(ixT, 1); else fT.items.push(v);
        render(); break;
      }
      case 'eq-add-other': {
        var inp = document.getElementById('eq-other-in'), txt = inp && inp.value ? inp.value.trim() : '';
        if (!txt) { toast('Type a name first.'); break; }
        var fO = eqForm(); if (fO.other.indexOf(txt) < 0) fO.other.push(txt);
        render(); break;
      }
      case 'eq-rm-other': { eqForm().other.splice(i, 1); render(); break; }
      case 'onboard-next': {
        var nm = document.getElementById('eq-name'); if (nm) eqForm().name = (nm.value || '').trim() || 'Home';
        ui.onboardStep = 2; render(); break;
      }
      case 'onboard-back': ui.onboardStep = 1; render(); break;
      case 'onboard-save': {
        if (!ui.onboardAck) return;
        var f3 = profileForm(), ef = eqForm();
        var nm2 = document.getElementById('eq-name'); if (nm2) ef.name = (nm2.value || '').trim() || ef.name || 'Home';
        var epid = 'eqp-' + uid();
        S.equipmentProfiles = [{ id: epid, name: ef.name || 'Home', items: (ef.items || []).slice(), other: (ef.other || []).slice() }];
        S.profile = { level: f3.level, goal: f3.goal, minutes: +f3.minutes, days: +f3.days, activeEquipmentId: epid, equipment: (ef.items || []).slice() };
        S.today = null; ui.form = null; ui.eqForm = null; ui.onboardStep = 1; save(); go('workout'); break;
      }
      case 'profile-save': {
        var f4 = profileForm();
        S.profile.level = f4.level; S.profile.goal = f4.goal; S.profile.minutes = +f4.minutes; S.profile.days = +f4.days;
        if (f4.unit) S.settings.unit = f4.unit; if (f4.theme) S.settings.theme = f4.theme;
        syncEquipment(); S.today = null; S.pick = null; ui.form = null; applyTheme(); save(); toast('Profile saved'); go('workout'); break;
      }
      case 'use-eq': {
        S.profile.activeEquipmentId = t.value || v; syncEquipment(); S.today = null; S.pick = null; save(); toast('Using ' + activeEquip().name); render(); break;
      }
      case 'eq-use': {
        S.profile.activeEquipmentId = id; syncEquipment(); S.today = null; S.pick = null; save(); toast('Using ' + activeEquip().name); render(); break;
      }
      case 'eq-new': ui.eqForm = defaultEqForm(); ui.eqForm.name = 'Gym'; render(); break;
      case 'eq-edit': {
        var ed = (S.equipmentProfiles || []).filter(function (x) { return x.id === id; })[0];
        if (!ed) break;
        ui.eqForm = { id: ed.id, name: ed.name, items: (ed.items || []).slice(), other: (ed.other || []).slice() };
        render(); break;
      }
      case 'eq-dup': {
        var src = (S.equipmentProfiles || []).filter(function (x) { return x.id === id; })[0];
        if (!src) break;
        S.equipmentProfiles.push({ id: 'eqp-' + uid(), name: src.name + ' copy', items: (src.items || []).slice(), other: (src.other || []).slice() });
        save(); toast('Duplicated'); render(); break;
      }
      case 'eq-del': {
        if ((S.equipmentProfiles || []).length <= 1) { toast('Keep at least one setup.'); break; }
        if (!ask('Delete this equipment setup?')) break;
        S.equipmentProfiles = S.equipmentProfiles.filter(function (x) { return x.id !== id; });
        if (S.profile.activeEquipmentId === id) { S.profile.activeEquipmentId = S.equipmentProfiles[0].id; S.today = null; S.pick = null; }
        syncEquipment(); save(); toast('Deleted'); render(); break;
      }
      case 'eq-cancel': ui.eqForm = null; render(); break;
      case 'eq-save': {
        var fs = eqForm();
        var nameIn = document.getElementById('eq-name'); if (nameIn) fs.name = (nameIn.value || '').trim() || fs.name || 'Setup';
        if (fs.id) {
          var tgt = S.equipmentProfiles.filter(function (x) { return x.id === fs.id; })[0];
          if (tgt) { tgt.name = fs.name; tgt.items = (fs.items || []).slice(); tgt.other = (fs.other || []).slice(); }
        } else {
          var nid = 'eqp-' + uid();
          S.equipmentProfiles.push({ id: nid, name: fs.name, items: (fs.items || []).slice(), other: (fs.other || []).slice() });
        }
        syncEquipment(); S.today = null; S.pick = null; ui.eqForm = null; save(); toast('Setup saved'); render(); break;
      }
      case 'shuffle': {
        if (!S.pick) break;
        var shOpts = { variant: (S.pick.variant || 0) + 1, minutes: S.pick.minutes };
        if (S.pick.count && S.pick.count !== 'auto') shOpts.count = S.pick.count;
        if (S.pick.type) shOpts.type = S.pick.type;
        S.pick = { date: todayStr(), muscles: S.pick.muscles, variant: shOpts.variant, minutes: S.pick.minutes, count: S.pick.count, type: S.pick.type, w: E.generatePick(S.profile, S.pick.muscles, S.logs, todayStr(), shOpts) };
        ui.addVariant = 0; ui.addExclude = [];
        save(); render();
        break;
      }
      case 'swap': swapSheet(mode, i); break;
      case 'swap-pick': {
        var w = S.pick && S.pick.w; if (!w) break;
        E.swapExercise(w, i, id, S.profile); save(); closeSheet(); render(); toast('Swapped'); break;
      }
      case 'close-sheet': closeSheet(); break;
      case 'showme': {
        var wrap = t.closest('.showme'); if (!wrap) break;
        var panel = wrap.querySelector('.showme-panel');
        var open = panel && panel.hidden;
        if (open) { lazyLoadShowMe(panel); panel.hidden = false; t.setAttribute('aria-expanded', 'true'); t.textContent = 'Hide ▲'; }
        else { if (panel) panel.hidden = true; t.setAttribute('aria-expanded', 'false'); t.textContent = 'Show me ▾'; stopShowMe(); }
        break;
      }
      case 'showme-play': {
        var wrapP = t.closest('.showme'); if (!wrapP) break;
        var pics = wrapP.querySelector('.showme-pics'); if (!pics) break;
        var panelP = wrapP.querySelector('.showme-panel');
        if (panelP && panelP.hidden) break;
        lazyLoadShowMe(wrapP);
        var phase = wrapP.querySelector('.showme-phase');
        var figs = pics.querySelectorAll('figure');
        if (smPlaying === pics) { stopShowMe(); break; }
        stopShowMe();
        smPlaying = pics;
        pics.classList.add('playing');
        var idx = 0;
        function tick() {
          idx = 1 - idx;
          Array.prototype.forEach.call(figs, function (f, i) { f.classList.toggle('on', i === idx); });
          if (phase) phase.textContent = idx ? 'Finish' : 'Start';
        }
        tick();
        smTimer = setInterval(tick, 900);
        t.textContent = '⏸ Pause'; t.setAttribute('aria-pressed', 'true');
        break;
      }
      case 'pick-toggle': {
        var k = ui.pickSel.indexOf(v); if (k >= 0) ui.pickSel.splice(k, 1); else ui.pickSel.push(v);
        ui.suggestedType = null;
        render(); break;
      }
      case 'pick-min': ui.pickMin = +v; render(); break;
      case 'pick-count': {
        setPickCount(v === 'auto' ? 'auto' : +v);
        render(); break;
      }
      case 'suggest-muscles': {
        var sm = E.suggestMuscles(S.profile, S.logs, todayStr());
        ui.pickSel = sm.muscles.slice();
        ui.suggestedType = sm.type;
        render(); break;
      }
      case 'pick-go': {
        if (!ui.pickSel.length) { toast('Pick at least one muscle.'); break; }
        var mins = ui.pickMin || S.profile.minutes;
        var count = pickCount();
        var goOpts = { variant: 0, minutes: mins };
        if (count !== 'auto') goOpts.count = count;
        if (ui.suggestedType) goOpts.type = ui.suggestedType;
        var pw2 = E.generatePick(S.profile, ui.pickSel, S.logs, todayStr(), goOpts);
        if (!pw2) { toast('Pick at least one muscle.'); break; }
        S.pick = { date: todayStr(), muscles: ui.pickSel.slice(), variant: 0, minutes: mins, count: count, type: goOpts.type || null, w: pw2 };
        ui.addVariant = 0; ui.addExclude = [];
        save(); render(); break;
      }
      case 'add-sug': {
        if (addToWorkout(id, mode || 'pick')) { toast('Added'); render(); }
        break;
      }
      case 'more-adds': {
        var shown = [];
        Array.prototype.forEach.call(document.querySelectorAll('#suggested [data-sug]'), function (el) { shown.push(el.getAttribute('data-sug')); });
        ui.addExclude = (ui.addExclude || []).concat(shown);
        ui.addVariant = (ui.addVariant || 0) + 1;
        render();
        break;
      }
      case 'log-from': startFromMode(mode); break;
      case 'log-free': startDraft(newDraft()); break;
      case 'log-past': { var dd = newDraft({ date: E.addDays(todayStr(), -1) }); startDraft(dd); break; }
      case 'repeat': {
        var l = S.logs.filter(function (x) { return x.id === id; })[0]; if (!l) break;
        if (draft && draft.exercises.length && !ask('You have an unsaved workout draft. Replace it?')) { go('log'); break; }
        var d = newDraft({ title: l.title, dayType: l.dayType });
        l.exercises.forEach(function (e) { var c = clone(e); c.sets = c.sets.map(function (s) { return { w: s.w, r: '', done: false }; }); c.rest = c.rest || 90; d.exercises.push(c); });
        startDraft(d); break;
      }
      case 'edit-log': {
        var l2 = S.logs.filter(function (x) { return x.id === id; })[0]; if (!l2) break;
        var d2 = clone(l2); d2.editing = true; d2.duration = d2.duration == null ? '' : d2.duration; d2.exercises.forEach(function (e) { e.rest = e.rest || 90; });
        startDraft(d2); break;
      }
      case 'del-log': if (ask('Delete this workout? This cannot be undone.')) { S.logs = S.logs.filter(function (x) { return x.id !== id; }); save(); toast('Deleted'); go('history'); } break;
      case 'add-ex': openAddExercise(mode); break;
      case 'add-pick': {
        var ex = getEx(id); if (!ex) break;
        var addMode = mode || (draft ? 'log' : 'pick');
        if (addToWorkout(id, addMode)) { closeSheet(); toast('Added ' + ex.n); render(); }
        break;
      }
      case 'cmus': { var q = cmus.indexOf(v); if (q >= 0) cmus.splice(q, 1); else cmus.push(v); t.classList.toggle('sel'); break; }
      case 'ctimed': ctimed = +v; Array.prototype.forEach.call(t.parentNode.children, function (c) { c.classList.toggle('sel', c === t); }); break;
      case 'csave': {
        var name = (document.getElementById('cname').value || '').trim();
        if (!name) { toast('Give it a name.'); break; }
        if (!cmus.length) { toast('Pick at least one muscle.'); break; }
        var c = { id: 'c_' + uid(), n: name, p: cmus.slice(), s: [], eq: 'bodyweight', d: 2, k: 'i', pat: '', cue: 'Custom exercise.', t: !!ctimed, custom: true, need: [] };
        S.custom.push(c); save(); cmus = []; ctimed = 0;
        if (addToWorkout(c.id, ui.addMode || (draft ? 'log' : 'pick'))) { closeSheet(); render(); toast('Created ' + name); }
        break;
      }
      case 'rm-ex': draft.exercises.splice(i, 1); saveDraft(); render(); break;
      case 'add-set': { var es = draft.exercises[i].sets; var lastS = es[es.length - 1] || { w: '' }; es.push({ w: lastS.w, r: '', done: false }); saveDraft(); render(); break; }
      case 'rm-set': if (draft.exercises[i].sets.length > 1) { draft.exercises[i].sets.pop(); saveDraft(); render(); } break;
      case 'done': readyToggleSetRow(t, i, j); break;
      case 'rest-stop': stopRest(); break;
      case 'draft-save': saveDraftAsLog(); break;
      case 'draft-discard': if (ask(draft && draft.editing ? 'Discard your changes?' : 'Discard this workout draft?')) { draft = null; saveDraft(); stopRest(); render(); } break;
      case 'week': ui.weekOffset = Math.min(0, ui.weekOffset + (+v)); render(); break;
      case 'lib-log': {
        var lx = getEx(id); if (!lx) break;
        if (!draft) draft = newDraft();
        draft.exercises.push(exerciseToDraft(lx, null)); saveDraft(); toast('Added to your log'); go('log'); break;
      }
      case 'lib-del': if (ask('Delete this custom exercise? Past logs keep their data.')) { S.custom = S.custom.filter(function (x) { return x.id !== id; }); save(); document.getElementById('liblist').innerHTML = libList(); } break;
      case 'export': {
        var data = JSON.stringify(exportData(), null, 2);
        try {
          var blob = new Blob([data], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
          a.href = url; a.download = 'fitforge-backup-' + todayStr() + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
          toast('Backup downloaded');
        } catch (e) { toast('Could not create the download in this browser.'); }
        break;
      }
      case 'import-merge': case 'import-replace': {
        var res = importData(FF._pendingImport, act === 'import-merge' ? 'merge' : 'replace');
        FF._pendingImport = null; closeSheet();
        if (res) toast(res); else { toast('Backup imported ✓'); go(S.profile ? 'history' : 'workout'); }
        break;
      }
      case 'reset': if (ask('Erase ALL workouts, settings and your profile from this device?') && ask('Really erase everything? Export a backup first if unsure.')) { S = fresh(); draft = null; save(); saveDraft(); ui.form = null; ui.eqForm = null; ui.onboardAck = false; ui.onboardStep = 1; location.hash = '#/'; applyTheme(); render(); } break;
    }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target, act = t.getAttribute && t.getAttribute('data-act');
    if (t.id === 'importfile') {
      var file = t.files && t.files[0]; if (!file) return;
      var fr = new FileReader();
      fr.onload = function () {
        var o; try { o = JSON.parse(fr.result); } catch (e) { toast('That file is not valid JSON.'); return; }
        var err = validateImport(o); if (err) { toast(err); return; }
        FF._pendingImport = o;
        openSheet('<h2 style="margin-top:0">Import backup</h2><p>This file has <b>' + o.logs.length + '</b> workouts and <b>' + (o.custom || []).length + '</b> custom exercises.</p><button class="primary block" data-act="import-merge">Merge (keep what I have, add new)</button><button class="danger block" style="margin-top:10px" data-act="import-replace">Replace everything</button><button class="block ghost" style="margin-top:10px" data-act="close-sheet">Cancel</button>');
      };
      fr.readAsText(file); return;
    }
    if (act === 'ack') { ui.onboardAck = t.checked; render(); return; }
    if (act === 'use-eq') {
      S.profile.activeEquipmentId = t.value; syncEquipment(); S.today = null; S.pick = null; save(); toast('Using ' + activeEquip().name); render(); return;
    }
    if (act === 'lib-m') { ui.libM = t.value; document.getElementById('liblist').innerHTML = libList(); }
    if (act === 'lib-eq') { ui.libEq = t.value; document.getElementById('liblist').innerHTML = libList(); }
    if (act === 'lib-d') { ui.libD = t.value; document.getElementById('liblist').innerHTML = libList(); }
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.id === 'libq') { ui.libQ = t.value; document.getElementById('liblist').innerHTML = libList(); return; }
    if (t.id === 'addq') { fillAddList(t.value); return; }
    if (t.id === 'eq-name' && ui.eqForm) { ui.eqForm.name = t.value; return; }
    if (!draft) return;
    var b = t.getAttribute('data-bind');
    if (b) { draft[b] = t.value; saveDraft(); return; }
    var sf = t.getAttribute('data-setf');
    if (sf) { draft.exercises[+t.getAttribute('data-i')].sets[+t.getAttribute('data-j')][sf] = t.value; saveDraft(); return; }
    var en = t.getAttribute('data-exnote');
    if (en !== null) { draft.exercises[+en].notes = t.value; saveDraft(); }
  });
  document.getElementById('sheet').addEventListener('click', function (ev) { if (ev.target.id === 'sheet') closeSheet(); });

  // ---------- boot ----------
  applyTheme();
  if (!location.hash) { try { history.replaceState(null, '', location.pathname + location.search + '#/workout'); } catch (e) { location.hash = '#/workout'; } }
  render();
  if (/^https?:$/.test(location.protocol)) {
    var ml = document.createElement('link'); ml.rel = 'manifest'; ml.href = 'manifest.webmanifest'; document.head.appendChild(ml);
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache is optional */ }); });
  }
  // test hooks / debugging
  FF.app = { state: function () { return S; }, draft: function () { return draft; }, render: render, exportData: exportData, importData: importData, validateImport: validateImport, saveDraftAsLog: saveDraftAsLog, todayStr: todayStr, migrateState: migrateState, activeEquip: activeEquip };
})();
