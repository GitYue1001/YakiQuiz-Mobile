/* YakiQuiz — FSRS-lite spaced repetition engine (window.YQ_SRS)
 *
 * Keeps its own storage key ('yq_srs_v1') so the main YQ.state document stays
 * small and fast.  Cards are self-describing: the payload (word / grammar /
 * kanji) lives beside the scheduling fields, so review screens never need a
 * second lookup for the common cases.
 *
 * Card keys
 *   vocab    v:<w>|<r>
 *   custom   u:<w>
 *   grammar  g:<id>
 *   kanji    k:<c>
 *
 * Card record
 *   { s, d, reps, lapses, due, last, state } + payload fields
 *   s     stability in days
 *   d     difficulty 1..10
 *   due   epoch ms
 *   last  epoch ms of the last rating (0 for a fresh card)
 */
(function (global) {
  'use strict';

  var YQ = global.YQ || {};
  var STORAGE_KEY = 'yq_srs_v1';
  var MINUTE = 60000;
  var DAY = 86400000;
  var LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
  var STATES = ['new', 'learning', 'review', 'relearning'];
  var GRADE_LABELS = ['', '重来', '困难', '良好', '轻松'];

  // ---------------------------------------------------------------- helpers
  function now() { return Date.now(); }

  function clone(value) {
    if (value == null) return value;
    try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
  }

  function num(value, fallback) {
    value = Number(value);
    return isFinite(value) ? value : fallback;
  }

  function clamp(value, low, high) {
    value = num(value, low);
    if (value < low) return low;
    if (value > high) return high;
    return value;
  }

  function round4(value) {
    value = num(value, 0);
    return Math.round(value * 10000) / 10000;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function dayKey(ts) {
    if (YQ && typeof YQ.todayKey === 'function') {
      try { return YQ.todayKey(ts ? new Date(ts) : new Date()); } catch (e) { /* fall through */ }
    }
    var d = ts ? new Date(ts) : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function dayKeyOffset(offset) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (offset || 0));
    return dayKey(d.getTime());
  }

  function keyType(key) {
    var match = /^([vugk]):/.exec(String(key || ''));
    return match ? match[1] : 'v';
  }

  function asArray(value) {
    if (Array.isArray(value)) {
      return value.map(function (item) {
        if (item && typeof item === 'object') {
          return String(item.w || item.word || item.c || item.text || '');
        }
        return String(item == null ? '' : item);
      }).filter(function (item) { return !!item; });
    }
    if (value == null || value === '') return [];
    return [String(value)];
  }

  // -------------------------------------------------------------- data pools
  function vocabAll() { return Array.isArray(global.YQ_VOCAB) ? global.YQ_VOCAB : []; }
  function grammarAll() { return Array.isArray(global.YQ_GRAMMARS) ? global.YQ_GRAMMARS : []; }
  function kanjiAll() { return Array.isArray(global.YQ_KANJI) ? global.YQ_KANJI : []; }

  function vocabLevel(item) {
    if (!item) return 'N5';
    return String(item.lv || item.l || item.level || 'N5');
  }

  function grammarId(item) {
    if (!item) return '';
    return String(item.id || item.i || '');
  }

  function grammarTitle(item) {
    if (!item) return '';
    return String(item.g || item.p || item.r || item.i || '');
  }

  var vocabCache = null;
  var vocabCacheLen = -1;

  function vocabIndex() {
    var list = vocabAll();
    if (vocabCache && vocabCacheLen === list.length) return vocabCache;
    var byW = Object.create(null);
    var byR = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.w) continue;
      var w = String(item.w);
      if (!byW[w]) byW[w] = item;
      var r = String(item.r || '');
      if (r) {
        if (!byR[r]) byR[r] = [];
        byR[r].push(item);
      }
    }
    vocabCache = { byW: byW, byR: byR };
    vocabCacheLen = list.length;
    return vocabCache;
  }

  // -------------------------------------------------------------- persistence
  function emptyStats() {
    return { days: {}, streak: 0, lastDay: '', total: 0 };
  }

  function emptyDb() {
    return { v: 1, cards: {}, stats: emptyStats(), createdAt: now() };
  }

  function normalizeStats(raw) {
    var out = emptyStats();
    if (!raw || typeof raw !== 'object') return out;
    out.streak = Math.max(0, Math.round(num(raw.streak, 0)));
    out.lastDay = typeof raw.lastDay === 'string' ? raw.lastDay : '';
    out.total = Math.max(0, Math.round(num(raw.total, 0)));
    var days = raw.days && typeof raw.days === 'object' ? raw.days : {};
    Object.keys(days).forEach(function (key) {
      var entry = days[key];
      if (!entry || typeof entry !== 'object') return;
      var n = Math.max(0, Math.round(num(entry.n, 0)));
      var g = Math.max(0, Math.round(num(entry.g, 0)));
      if (g > n) g = n;
      if (n > 0) out.days[key] = { n: n, g: g };
    });
    return out;
  }

  function loadDb() {
    var out = emptyDb();
    var raw = null;
    try { raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null; } catch (e) { raw = null; }
    if (!raw) return out;
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return out; }
    if (!parsed || typeof parsed !== 'object') return out;

    out.v = 1;
    out.createdAt = num(parsed.createdAt, now());
    out.stats = normalizeStats(parsed.stats);

    var cards = parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : {};
    Object.keys(cards).forEach(function (key) {
      var card = cards[key];
      if (!card || typeof card !== 'object') return;
      if (!card.type) card.type = keyType(key);
      card.s = clamp(num(card.s, 0), 0, 36500);
      card.d = clamp(num(card.d, 5), 1, 10);
      card.reps = Math.max(0, Math.round(num(card.reps, 0)));
      card.lapses = Math.max(0, Math.round(num(card.lapses, 0)));
      card.due = num(card.due, now());
      card.last = Math.max(0, num(card.last, 0));
      card.state = STATES.indexOf(card.state) >= 0 ? card.state : 'new';
      card.on = asArray(card.on);
      card.kun = asArray(card.kun);
      card.ws = asArray(card.ws);
      out.cards[key] = card;
    });
    return out;
  }

  // Former favorites used a surface-only key. Preserve a practiced card when
  // there is an exact dictionary reading, never collapse different readings.
  var db = loadDb();
  var saveTimer = null;
  var dirty = false;
  Object.keys(db.cards).forEach(function(old){
    var c=db.cards[old];
    if(c.type!=='u'||!c.r||old!==userKey(c.w))return;
    var match=(vocabIndex().byR[c.r]||[]).find(function(w){return w.w===c.w;});
    if(!match)return;
    var key=vocabKey(c.w,c.r), existing=db.cards[key];
    if(!existing || !existing.reps){
      c.type='v';c.lv=vocabLevel(match);db.cards[key]=c;
    } else if(c.reps)return; // do not throw away distinct historical reviews
    delete db.cards[old];dirty=true;
  });

  function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!dirty) return true;
    dirty = false;
    try {
      if (!global.localStorage) { dirty = true; return false; }
      db.updatedAt = now();
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      // Quota / private mode: keep working in memory and retry later.
      dirty = true;
    }
    return !dirty;
  }

  function scheduleSave() {
    dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 220);
  }

  if (global.addEventListener) {
    global.addEventListener('pagehide', flush);
    global.addEventListener('beforeunload', flush);
  }
  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('visibilitychange', function () {
      if (global.document.visibilityState === 'hidden') flush();
    });
  }

  // ------------------------------------------------------------------- keys
  function vocabKey(w, r) { return 'v:' + String(w == null ? '' : w) + '|' + String(r == null ? '' : r); }
  function userKey(w) { return 'u:' + String(w == null ? '' : w); }
  function grammarKey(id) { return 'g:' + String(id == null ? '' : id); }
  function kanjiKey(c) { return 'k:' + String(c == null ? '' : c); }

  // --------------------------------------------------------------- payloads
  function normalizeMeta(meta, key) {
    var type = keyType(key);
    var src = meta && typeof meta === 'object' ? meta : {};
    var srcType = src.type && ['v', 'u', 'g', 'k'].indexOf(src.type) >= 0 ? src.type : type;
    var out = { type: srcType };
    var body = String(key || '').slice(2);
    var bar = body.indexOf('|');

    if (out.type === 'u') {
      out.w = String(src.w || body || '');
      out.r = String(src.r || '');
      out.m = String(src.m || '');
      out.lv = '自建';
      out.ex = String(src.ex || '');
      if (src.p) out.p = String(src.p);
      return out;
    }

    if (out.type === 'v') {
      out.w = String(src.w || (bar >= 0 ? body.slice(0, bar) : body) || '');
      out.r = String(src.r || (bar >= 0 ? body.slice(bar + 1) : '') || '');
      out.m = String(src.m || '');
      out.lv = String(src.lv || src.l || src.level || 'N5');
      out.ex = String(src.ex || '');
      if (src.p) out.p = String(src.p);
      return out;
    }

    if (out.type === 'g') {
      out.id = String(src.id || src.i || body || '');
      out.g = String(src.g || src.p || src.r || src.id || src.i || body || '');
      out.m = String(src.m || '');
      out.lv = String(src.lv || src.l || src.level || '');
      out.e = String(src.e || '');
      if (src.u) out.u = String(src.u);
      if (src.n) out.n = String(src.n);
      return out;
    }

    out.c = String(src.c || src.kanji || body || '');
    out.lv = String(src.lv || src.l || src.level || 'N5');
    out.on = asArray(src.on || src.onyomi);
    out.kun = asArray(src.kun || src.kunyomi);
    out.ws = asArray(src.ws || src.words || src.compounds);
    out.m = String(src.m || src.meaning || '');
    var strokes = Math.max(0, Math.round(num(src.strokes, 0)));
    // Raw kanji data uses `s` for stroke count; stored cards use `s` for
    // stability and carry `strokes` separately.
    if (!strokes && src.state == null && src.due == null) {
      strokes = Math.max(0, Math.round(num(src.s, 0)));
    }
    out.strokes = strokes;
    return out;
  }

  function deriveMeta(key) {
    var type = keyType(key);
    var body = String(key || '').slice(2);

    if (type === 'v') {
      var cut = body.indexOf('|');
      var w = cut >= 0 ? body.slice(0, cut) : body;
      var r = cut >= 0 ? body.slice(cut + 1) : '';
      var index = vocabIndex();
      var hit = index.byW[w] || null;
      if (!hit && r && index.byR[r] && index.byR[r].length) hit = index.byR[r][0];
      if (hit) {
        return {
          type: 'v', w: String(hit.w || w), r: String(hit.r || r),
          m: String(hit.m || ''), lv: vocabLevel(hit), ex: String(hit.ex || ''),
          p: hit.p ? String(hit.p) : ''
        };
      }
      return { type: 'v', w: w, r: r, m: '', lv: 'N5', ex: '' };
    }

    if (type === 'u') {
      var saved = savedWords();
      for (var i = 0; i < saved.length; i++) {
        var item = saved[i];
        if (item && String(item.w) === body) {
          return {
            type: 'u', w: body, r: String(item.r || ''), m: String(item.m || ''),
            lv: '自建', ex: String(item.ex || ''), p: item.p ? String(item.p) : ''
          };
        }
      }
      return { type: 'u', w: body, r: '', m: '', lv: '自建', ex: '' };
    }

    if (type === 'g') {
      var list = grammarAll();
      for (var j = 0; j < list.length; j++) {
        var grammar = list[j];
        if (!grammar) continue;
        if (String(grammar.id || grammar.i) === body) {
          return {
            type: 'g', id: body, g: grammarTitle(grammar),
            m: String(grammar.m || ''), lv: String(grammar.lv || grammar.l || grammar.level || ''),
            e: String(grammar.e || ''), u: String(grammar.u || ''), n: String(grammar.n || '')
          };
        }
      }
      return { type: 'g', id: body, g: body, m: '', lv: '', e: '' };
    }

    var kanji = kanjiAll();
    for (var k = 0; k < kanji.length; k++) {
      var entry = kanji[k];
      if (!entry) continue;
      var ch = String(entry.c || entry.kanji || '');
      if (ch === body) {
        return {
          type: 'k', c: body, lv: String(entry.lv || entry.l || entry.level || 'N5'),
          on: asArray(entry.on || entry.onyomi),
          kun: asArray(entry.kun || entry.kunyomi),
          ws: asArray(entry.ws || entry.words || entry.compounds),
          m: String(entry.m || entry.meaning || ''),
          strokes: Math.max(0, Math.round(num(entry.s || entry.strokes, 0)))
        };
      }
    }
    return { type: 'k', c: body, lv: 'N5', on: [], kun: [], ws: [], m: '', strokes: 0 };
  }

  function savedWords() {
    var saved = YQ.state && YQ.state.words && YQ.state.words.saved;
    return Array.isArray(saved) ? saved : [];
  }

  function mergePayload(card, payload) {
    var changed = false;
    ['w', 'r', 'm', 'ex', 'g', 'id', 'e', 'c', 'u', 'n'].forEach(function (field) {
      if (typeof payload[field] === 'string' && payload[field] && payload[field] !== card[field]) {
        card[field] = payload[field];
        changed = true;
      }
    });
    if (payload.lv && card.type !== 'u' && payload.lv !== card.lv) {
      card.lv = payload.lv;
      changed = true;
    }
    ['on', 'kun', 'ws'].forEach(function (field) {
      if (Array.isArray(payload[field]) && payload[field].length) {
        card[field] = payload[field].slice();
        changed = true;
      }
    });
    if (payload.strokes && !card.strokes) {
      card.strokes = payload.strokes;
      changed = true;
    }
    if (changed) scheduleSave();
    return changed;
  }

  // ------------------------------------------------------------- enrollment
  function ensureEnrolled(key, meta) {
    key = String(key || '');
    if (!key) return null;
    var existing = db.cards[key];
    if (existing) {
      if (meta) mergePayload(existing, normalizeMeta(meta, key));
      return existing;
    }

    var payload = meta ? normalizeMeta(meta, key) : deriveMeta(key);
    if (!payload.w && (payload.type === 'v' || payload.type === 'u')) payload = deriveMeta(key);
    if (!payload.c && payload.type === 'k') payload = deriveMeta(key);
    if (!payload.id && payload.type === 'g') payload = deriveMeta(key);

    var card = {};
    Object.keys(payload).forEach(function (field) { card[field] = payload[field]; });
    var at = now();
    card.s = 0;
    card.d = 5;
    card.reps = 0;
    card.lapses = 0;
    card.due = at;
    card.last = 0;
    card.state = 'new';
    card.created = at;
    db.cards[key] = card;
    scheduleSave();
    return card;
  }

  /**
   * Every word saved in the main word book automatically enters the SRS as a
   * custom ('u:') card.  This is intentionally cheap and idempotent.
   */
  // ------------------------------------------------------------- scheduling
  function retrievability(stability, elapsedDays) {
    stability = clamp(stability, 0.05, 36500);
    var t = Math.max(0, num(elapsedDays, 0));
    return clamp(Math.pow(1 + t / (9 * stability), -1), 0.01, 1);
  }

  function initDifficulty(grade) {
    // A better-than-Good first answer means an easier card.
    return clamp(4.8 - 0.75 * (grade - 3), 1, 10);
  }

  function nextDifficulty(difficulty, grade) {
    difficulty = clamp(difficulty, 1, 10);
    var delta = grade === 1 ? 1.1 : grade === 2 ? 0.45 : grade === 3 ? 0 : -0.55;
    return clamp(difficulty + delta, 1, 10);
  }

  function recallStability(difficulty, stability, forgotten, grade) {
    stability = Math.max(0.1, num(stability, 0.1));
    var growth = Math.exp(1.1) * (11 - clamp(difficulty, 1, 10)) *
      Math.pow(stability, -0.14) * (Math.exp(0.9 * (1 - forgotten)) - 1);
    var factor = 1 + growth;
    if (grade === 2) factor = 1 + growth * 0.45;
    else if (grade === 4) factor = (1 + growth) * 1.28;
    factor = clamp(factor, 1.02, 8);
    return clamp(stability * factor, stability + 0.01, 36500);
  }

  function forgetStability(difficulty, stability, forgotten) {
    stability = Math.max(0.1, num(stability, 0.1));
    var value = stability * (0.18 + 0.22 * (1 - forgotten));
    return clamp(value, 0.1, Math.max(0.2, stability * 0.8));
  }

  function nextFor(card, grade, at) {
    at = num(at, now());
    grade = Math.round(clamp(grade, 1, 4));
    var state = STATES.indexOf(card && card.state) >= 0 ? card.state : 'new';
    var stability = clamp(num(card && card.s, 0), 0, 36500);
    var difficulty = clamp(num(card && card.d, 5), 1, 10);
    var last = Math.max(0, num(card && card.last, 0));
    var elapsed = last > 0 ? Math.max(0, (at - last) / DAY) : 0;
    var forgotten = state === 'review' ? retrievability(stability, elapsed) : 0.9;
    var nd = state === 'new' ? initDifficulty(grade) : nextDifficulty(difficulty, grade);
    var ns;
    var due;
    var nextState;

    if (state === 'new') {
      // First exposure.  Again/Hard stay in a short learning step so an
      // accidental first tap is recoverable in a few minutes.
      if (grade === 1) { ns = 0.15; due = at + 10 * MINUTE; nextState = 'learning'; }
      else if (grade === 2) { ns = 0.5; due = at + 12 * 3600000; nextState = 'learning'; }
      else if (grade === 3) { ns = 1; due = at + 1 * DAY; nextState = 'review'; }
      else { ns = 4; due = at + 4 * DAY; nextState = 'review'; }
    } else if (state === 'learning' || state === 'relearning') {
      if (grade === 1) { ns = Math.max(0.1, stability * 0.5); due = at + 10 * MINUTE; nextState = 'relearning'; }
      else if (grade === 2) { ns = Math.max(0.5, stability); due = at + 12 * 3600000; nextState = 'learning'; }
      else if (grade === 3) { ns = Math.max(1, stability); due = at + 1 * DAY; nextState = 'review'; }
      else { ns = Math.max(4, stability * 1.6); due = at + 4 * DAY; nextState = 'review'; }
    } else if (grade === 1) {
      ns = forgetStability(difficulty, stability, forgotten);
      due = at + 10 * MINUTE;
      nextState = 'relearning';
    } else {
      ns = recallStability(difficulty, stability, forgotten, grade);
      due = at + ns * DAY;
      nextState = 'review';
    }

    ns = clamp(ns, 0.05, 36500);
    return {
      s: round4(ns),
      d: round4(nd),
      due: Math.round(due),
      state: nextState
    };
  }

  function formatInterval(ms) {
    ms = Math.max(0, num(ms, 0));
    var minutes = ms / MINUTE;
    if (minutes < 60) return Math.max(1, Math.round(minutes)) + '分';
    var hours = ms / 3600000;
    if (hours < 24) return Math.max(1, Math.round(hours)) + '小时';
    var days = ms / DAY;
    if (days < 30) return Math.max(1, Math.round(days)) + '天';
    if (days < 365) return Math.max(1, Math.round(days / 30)) + '个月';
    var years = days / 365;
    var label = years >= 10 ? String(Math.round(years)) : String(Math.round(years * 10) / 10);
    return label + '年';
  }

  function previewIntervals(key) {
    key = String(key || '');
    var card = db.cards[key];
    if (!card) {
      card = { state: 'new', s: 0, d: 5, reps: 0, lapses: 0, last: 0, due: now() };
      var derived = normalizeMeta(deriveMeta(key), key);
      Object.keys(derived).forEach(function (field) { card[field] = derived[field]; });
    }
    var at = now();
    var out = [];
    for (var grade = 1; grade <= 4; grade++) {
      var next = nextFor(card, grade, at);
      out.push(formatInterval(next.due - at));
    }
    return out;
  }

  // ------------------------------------------------------------------ stats
  function updateStats(grade, at) {
    var today = dayKey(at);
    var stats = db.stats;
    var entry = stats.days[today] || { n: 0, g: 0 };
    entry.n = Math.max(0, Math.round(num(entry.n, 0))) + 1;
    if (grade >= 3) entry.g = Math.max(0, Math.round(num(entry.g, 0))) + 1;
    stats.days[today] = entry;
    stats.total = Math.max(0, Math.round(num(stats.total, 0))) + 1;

    if (stats.lastDay !== today) {
      var yesterday = dayKeyOffset(1);
      stats.streak = stats.lastDay === yesterday ? Math.max(0, num(stats.streak, 0)) + 1 : 1;
      stats.lastDay = today;
    }
  }

  function retention7d() {
    var total = 0;
    var good = 0;
    for (var i = 0; i < 7; i++) {
      var entry = db.stats.days[dayKeyOffset(i)];
      if (!entry) continue;
      total += Math.max(0, num(entry.n, 0));
      good += Math.max(0, num(entry.g, 0));
    }
    if (!total) return 0;
    return clamp(Math.round((good / total) * 100), 0, 100);
  }

  // ------------------------------------------------------------------ rating
  var undoState = null;

  function rate(key, grade, meta) {
    key = String(key || '');
    if (!key) return null;
    grade = Math.round(clamp(grade, 1, 4));
    var at = now();

    var existed = !!db.cards[key];
    var card = db.cards[key];
    if (!card) card = ensureEnrolled(key, meta);
    else if (meta) mergePayload(card, normalizeMeta(meta, key));
    if (!card) return null;

    var previousState = card.state;
    undoState = {
      key: key,
      card: existed ? clone(card) : null,
      stats: clone(db.stats),
      at: at
    };

    var next = nextFor(card, grade, at);
    card.s = next.s;
    card.d = next.d;
    card.state = next.state;
    card.due = next.due;
    card.last = at;
    card.reps = Math.max(0, Math.round(num(card.reps, 0))) + 1;
    if (grade === 1 && previousState !== 'new') {
      card.lapses = Math.max(0, Math.round(num(card.lapses, 0))) + 1;
    }

    updateStats(grade, at);
    scheduleSave();

    return {
      key: key,
      card: clone(card),
      grade: grade,
      state: next.state,
      due: next.due,
      interval: Math.max(0, next.due - at),
      intervalLabel: formatInterval(next.due - at)
    };
  }

  function canUndo() { return !!undoState; }

  function undo() {
    if (!undoState) return false;
    var snapshot = undoState;
    undoState = null;
    if (snapshot.card == null) delete db.cards[snapshot.key];
    else db.cards[snapshot.key] = snapshot.card;
    db.stats = snapshot.stats;
    scheduleSave();
    return true;
  }

  // ----------------------------------------------------------------- queries
  function matchesFilter(card, filter) {
    if (!filter || filter === 'all' || filter === '*') return true;
    filter = String(filter);
    if (filter === 'saved' || filter === '自建' || filter === 'u' || filter === 'user' || filter === 'custom') return card.type === 'u';
    if (filter === 'vocab' || filter === 'word' || filter === 'words') return card.type === 'v' || card.type === 'u';
    if (filter === 'grammar' || filter === 'g') return card.type === 'g';
    if (filter === 'kanji' || filter === 'k') return card.type === 'k';
    if (filter === 'v') return card.type === 'v';
    if (LEVELS.indexOf(filter) >= 0) return String(card.lv || '') === filter;
    return true;
  }

  function getDueCards(filterType, limit) {
    var filter = filterType || 'all';
    var at = now();
    var out = [];
    Object.keys(db.cards).forEach(function (key) {
      var card = db.cards[key];
      if (!card || num(card.due, at + 1) > at) return;
      if (!matchesFilter(card, filter)) return;
      var copy = clone(card);
      copy.key = key;
      out.push(copy);
    });
    out.sort(function (a, b) {
      if (a.due !== b.due) return a.due - b.due;
      return (a.last || 0) - (b.last || 0);
    });

    if (limit != null) {
      var max = Math.floor(num(limit, 50));
      if (max < 0) max = 0;
      if (isFinite(max)) out = out.slice(0, max);
    } else {
      out = out.slice(0, 50);
    }
    return out;
  }

  function getNewCards(level, limit) {
    var chosen = LEVELS.indexOf(String(level)) >= 0 ? String(level) : 'N5';
    var max = limit == null ? 10 : Math.floor(num(limit, 10));
    if (max < 0) max = 0;
    if (!max) return [];

    var order = [chosen];
    LEVELS.forEach(function (item) { if (item !== chosen) order.push(item); });

    var trackedKeys = Object.create(null);
    var trackedWords = Object.create(null);
    Object.keys(db.cards).forEach(function (key) {
      trackedKeys[key] = true;
      var card = db.cards[key];
      if (card && card.w) trackedWords[String(card.w)] = true;
    });

    var list = vocabAll();
    var out = [];
    for (var li = 0; li < order.length && out.length < max; li++) {
      var lv = order[li];
      for (var i = 0; i < list.length && out.length < max; i++) {
        var item = list[i];
        if (!item || !item.w) continue;
        if (vocabLevel(item) !== lv) continue;
        var word = String(item.w);
        var key = vocabKey(word, item.r || '');
        if (trackedKeys[key] || trackedWords[word]) continue;
        out.push({
          key: key,
          type: 'v',
          w: word,
          r: String(item.r || ''),
          m: String(item.m || ''),
          lv: lv,
          ex: String(item.ex || ''),
          p: item.p ? String(item.p) : ''
        });
      }
    }
    return out;
  }

  function getCard(key) {
    return db.cards[String(key || '')] || null;
  }

  function getAllCards() {
    return Object.keys(db.cards).map(function (key) {
      var copy = clone(db.cards[key]);
      copy.key = key;
      return copy;
    });
  }

  function isEnrolled(key) {
    return !!db.cards[String(key || '')];
  }

  function removeCard(key) {
    key = String(key || '');
    if (!db.cards[key]) return false;
    delete db.cards[key];
    if (undoState && undoState.key === key) undoState = null;
    scheduleSave();
    return true;
  }

  function reset() {
    db = emptyDb();
    undoState = null;
    dirty = true;
    flush();
  }

  function getStats() {
    var stats = clone(db.stats);
    var today = db.stats.days[dayKey(now())] || { n: 0, g: 0 };
    stats.todayCount = Math.max(0, num(today.n, 0));
    stats.todayGood = Math.max(0, num(today.g, 0));
    stats.retention7d = retention7d();
    return stats;
  }

  function getSummary() {
    var at = now();
    var dueCount = 0;
    var totalTracked = 0;
    var masteredCount = 0;
    var newCount = 0;

    Object.keys(db.cards).forEach(function (key) {
      var card = db.cards[key];
      if (!card) return;
      totalTracked++;
      if (num(card.due, at + 1) <= at) dueCount++;
      if (card.state === 'new') newCount++;
      if (card.state === 'review' && num(card.s, 0) >= 21) masteredCount++;
    });

    var today = db.stats.days[dayKey(at)] || { n: 0, g: 0 };
    return {
      dueCount: dueCount,
      totalTracked: totalTracked,
      masteredCount: masteredCount,
      todayCount: Math.max(0, num(today.n, 0)),
      todayGood: Math.max(0, num(today.g, 0)),
      retention7d: retention7d(),
      streak: Math.max(0, num(db.stats.streak, 0)),
      lastDay: db.stats.lastDay || '',
      newCount: newCount
    };
  }

  // ------------------------------------------------------------------ export
  global.YQ_SRS = {
    STORAGE_KEY: STORAGE_KEY,
    GRADE_LABELS: GRADE_LABELS,
    key: {
      vocab: vocabKey,
      user: userKey,
      grammar: grammarKey,
      kanji: kanjiKey
    },
    keys: {
      vocab: vocabKey,
      user: userKey,
      grammar: grammarKey,
      kanji: kanjiKey
    },
    vocabKey: vocabKey,
    userKey: userKey,
    grammarKey: grammarKey,
    kanjiKey: kanjiKey,
    ensureEnrolled: ensureEnrolled,
    rate: rate,
    previewIntervals: previewIntervals,
    getDueCards: getDueCards,
    getNewCards: getNewCards,
    getSummary: getSummary,
    getStats: getStats,
    getCard: getCard,
    getAllCards: getAllCards,
    isEnrolled: isEnrolled,
    removeCard: removeCard,
    reset: reset,
    undo: undo,
    canUndo: canUndo,
    flush: flush,
    save: scheduleSave,
    formatInterval: formatInterval,
    nextFor: nextFor,
    retention7d: retention7d,
    // Read-only access for settings / debugging screens.
    data: function () { return clone(db); }
  };
})(window);