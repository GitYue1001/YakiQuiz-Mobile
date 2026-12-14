/* YakiQuiz — Unified Learning Graph & Progression Engine (window.YQ.Progress)
 *
 * One spine for every module:
 *   Kana + Words + Kanji + Grammar  ->  0..5 mastery funnel  ->  one hero CTA.
 *
 * Public API (exactly):
 *   YQ.Progress = {
 *     STAGES, FUNNEL_LABELS, getProfile, setStartStage, enrollLesson,
 *     getEnrolledLessons, getLearnedKanaSet, getUnlockedWords,
 *     getInheritedKanji, getLessonGrammarQuestions, getSnapshot,
 *     getNextStep, runNextStep, renderHomeSpine, renderHandoffCard,
 *     renderLinkBanner, renderAccumulationDashboard, pulseGain,
 *     openStageModal, confirmStage, getCurrentStage, getStagePlan,
 *     runPlanStep, s0SentencesDoneToday, toggleS0Sentence
 *   }
 *
 * Persistence key: 'yq_progress_v1'
 *   { startStage:'S0', stageConfirmed:false, enrolledLessons:{}, enrolledWords:[], lastStageUpdated:0 }
 *
 * The engine is deliberately read-tolerant: every optional global (YQ_VOCAB,
 * YQ_KANJI, YQ_QUESTIONS, YQ_SRS, YQ.KanaDrills, YQ.WordDrills, YQ_QUIZ) is
 * checked before use, so a missing module can never break the home screen.
 */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  if (!YQ) return;

  var STORAGE_KEY = 'yq_progress_v1';
  var KANA_STATS_KEY = 'yq_kana_stats_v1';
  var S0_SENT_KEY = 'yq_s0_sent_v1';
  var STAGES = ['S0', 'N5', 'N4', 'N3', 'N2', 'N1'];
  var FUNNEL_LABELS = ['不会', '新学', '练习', '不熟', '熟悉', '巩固'];
  var STAGE_NAMES = { S0: '零基础', N5: '入门', N4: '进阶', N3: '中级', N2: '高级', N1: '精通' };
  var STAGE_DESCS = {
    S0: '从五十音开始，所有假名都从零学',
    N5: '已会五十音，直接进入 N5 词汇与语法',
    N4: '继承 N5 全部基础，从 N4 继续',
    N3: '继承 N5～N4，跳过初级内容',
    N2: '继承 N5～N3，直接练中高级',
    N1: '继承 N5～N2，直接冲最高阶'
  };

  // 46 seion hiragana + 46 seion katakana = the classic 92 basic kana.
  var BASIC_KANA =
    'あいうえおかきくけこさしすせそたちつてとなにぬねの' +
    'はひふへほまみむめもやゆよらりるれろわをん' +
    'アイウエオカキクケコサシスセソタチツテトナニヌネノ' +
    'ハヒフヘホマミムメモヤユヨラリルレロワヲン';

  var BASIC_SET = {};
  BASIC_KANA.split('').forEach(function (ch) { BASIC_SET[ch] = true; });

  var KANA_CHAR_RE = /^[\u3041-\u3096\u30a1-\u30fa\u30fc]$/;
  var KANJI_CHAR_RE = /^[\u4e00-\u9faf]$/;

  // -------------------------------------------------------------------------
  // tiny helpers
  // -------------------------------------------------------------------------
  function num(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : (fallback == null ? 0 : fallback);
  }

  function str(value) { return value == null ? '' : String(value); }

  function list(value) { return Array.isArray(value) ? value : []; }

  function now() { return Date.now(); }

  function clamp(n, low, high) {
    n = num(n, low);
    if (n < low) return low;
    if (n > high) return high;
    return n;
  }

  function esc(value) {
    if (YQ && typeof YQ.esc === 'function') {
      try { return YQ.esc(value); } catch (e) { /* fall through */ }
    }
    return str(value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shortText(value, max) {
    var s = str(value);
    max = max || 18;
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  function hasFn(obj, name) {
    return !!(obj && typeof obj[name] === 'function');
  }

  function callFn(obj, name, args) {
    if (!hasFn(obj, name)) return false;
    try {
      obj[name].apply(obj, args || []);
      return true;
    } catch (e) {
      return false;
    }
  }

  function go(path) {
    if (!path) return false;
    if (YQ && typeof YQ.go === 'function') {
      try { YQ.go(path); return true; } catch (e) { /* fall through */ }
    }
    try {
      global.location.hash = '#' + (path.charAt(0) === '/' ? path : '/' + path);
      return true;
    } catch (e2) {
      return false;
    }
  }

  function toast(message) {
    if (YQ && typeof YQ.toast === 'function') {
      try { YQ.toast(message); } catch (e) { /* ignore */ }
    }
  }

  function rerender() {
    if (YQ && typeof YQ.render === 'function') {
      try { YQ.render(); } catch (e) { /* ignore */ }
    }
    try {
      if (global.dispatchEvent && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('yq:progress-changed'));
      }
    } catch (e2) { /* ignore */ }
  }

  function shuffled(items) {
    var a = list(items).slice();
    if (YQ && typeof YQ.shuffle === 'function') {
      try { return YQ.shuffle(a); } catch (e) { /* fall through */ }
    }
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function closest(node, selector) {
    while (node && node !== document) {
      if (node.nodeType === 1) {
        if (node.matches && node.matches(selector)) return node;
        if (node.msMatchesSelector && node.msMatchesSelector(selector)) return node;
        if (node.webkitMatchesSelector && node.webkitMatchesSelector(selector)) return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function appState() {
    var state = YQ && YQ.state;
    if (typeof state === 'function') {
      try { state = state(); } catch (e) { state = null; }
    }
    return state && typeof state === 'object' ? state : {};
  }

  // -------------------------------------------------------------------------
  // persistence
  // -------------------------------------------------------------------------
  function freshProfile() {
    return {
      startStage: 'S0',
      stageConfirmed: false,
      enrolledLessons: {},
      enrolledWords: [],
      lastStageUpdated: 0
    };
  }

  function normalizeStage(value) {
    var raw = str(value).trim().toUpperCase().replace(/\s+/g, '');
    if (!raw) return null;
    if (raw === '0' || raw === 'ZERO' || raw === '零基础') return 'S0';
    if (/^[1-5]$/.test(raw)) return STAGES[Number(raw)];
    if (/^N[1-5]$/.test(raw)) return raw;
    if (STAGES.indexOf(raw) >= 0) return raw;
    return null;
  }

  function loadProfile() {
    var out = freshProfile();
    var fallback = normalizeStage((appState().settings || {}).startStage);
    if (fallback) out.startStage = fallback;
    var raw = null;
    try { raw = global.localStorage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
    if (!raw) return out;
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e2) { parsed = null; }
    if (!parsed || typeof parsed !== 'object') return out;

    var stage = normalizeStage(parsed.startStage);
    if (stage && (parsed.stageConfirmed !== false || parsed.lastStageUpdated > 0)) out.startStage = stage;
    if (parsed.enrolledLessons && typeof parsed.enrolledLessons === 'object' && !Array.isArray(parsed.enrolledLessons)) {
      Object.keys(parsed.enrolledLessons).forEach(function (id) {
        if (!id) return;
        if (parsed.enrolledLessons[id]) out.enrolledLessons[id] = num(parsed.enrolledLessons[id], 0) || 1;
      });
    }
    if (Array.isArray(parsed.enrolledWords)) {
      out.enrolledWords = parsed.enrolledWords.slice();
    }
    out.lastStageUpdated = num(parsed.lastStageUpdated, 0);
    out.stageConfirmed = parsed.stageConfirmed === true;
    out.routeVersion = parsed.routeVersion;
    return out;
  }

  var profile = loadProfile();

  // Existing learners already made the starting-point decision: >=10 answered
  // kana or >=1 completed lesson means they must never see the first-run
  // onboarding banner again.
  if (!profile.stageConfirmed && isExistingLearner()) {
    profile.stageConfirmed = true;
  }

  function storedWord(raw) {
    var v = resolveWord(raw);
    if (!v) return null;
    return { w: v.w, r: v.r, m: v.m, lv: v.lv, ex: v.ex };
  }

  function saveProfile() {
    var out = {
      startStage: profile.startStage,
      routeVersion: 1,
      stageConfirmed: !!profile.stageConfirmed,
      enrolledLessons: {},
      enrolledWords: [],
      lastStageUpdated: num(profile.lastStageUpdated, 0)
    };
    Object.keys(profile.enrolledLessons || {}).forEach(function (id) {
      if (!id) return;
      out.enrolledLessons[id] = num(profile.enrolledLessons[id], 0) || now();
    });
    var seenWords = {};
    list(profile.enrolledWords).forEach(function (raw) {
      var v = storedWord(raw);
      if (!v) return;
      var key = v.w + '|' + v.r;
      if (seenWords[key]) return;
      seenWords[key] = 1;
      out.enrolledWords.push(v);
    });
    profile.enrolledWords = out.enrolledWords;
    profile.startStage = out.startStage;
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch (e) { if (YQ.toast) YQ.toast('学习阶段暂时只保存在本次会话'); }
    return out;
  }

  function copyProfile() {
    var out = freshProfile();
    out.startStage = profile.startStage;
    out.stageConfirmed = !!profile.stageConfirmed;
    out.lastStageUpdated = num(profile.lastStageUpdated, 0);
    Object.keys(profile.enrolledLessons || {}).forEach(function (id) {
      out.enrolledLessons[id] = num(profile.enrolledLessons[id], 0);
    });
    list(profile.enrolledWords).forEach(function (raw) {
      var v = storedWord(raw);
      if (v) out.enrolledWords.push(v);
    });
    return out;
  }

  function getProfile() { return copyProfile(); }

  function setStartStage(level) {
    var stage = normalizeStage(level);
    if (!stage) return false;
    profile.startStage = stage;
    profile.stageConfirmed = true;
    profile.lastStageUpdated = now();
    saveProfile();
    return true;
  }

  // First-run onboarding: pick a starting point once, then stay progressive.
  function confirmStage(level) {
    var stage = normalizeStage(level) || profile.startStage;
    if (!stage) return false;
    profile.startStage = stage;
    profile.stageConfirmed = true;
    profile.lastStageUpdated = now();
    saveProfile();
    rerender();
    return true;
  }

  // -------------------------------------------------------------------------
  // kana inheritance
  // -------------------------------------------------------------------------
  function readKanaStats() {
    var raw = null;
    try { raw = global.localStorage.getItem(KANA_STATS_KEY); } catch (e) { raw = null; }
    if (!raw) return { items: {} };
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e2) { parsed = null; }
    if (!parsed || typeof parsed !== 'object') return { items: {} };
    if (!parsed.items || typeof parsed.items !== 'object') parsed.items = {};
    return parsed;
  }

  function stripKanaKey(key) {
    var s = str(key);
    var cut = s.indexOf(':');
    return cut >= 0 ? s.slice(cut + 1) : s;
  }

  function isKanaChar(ch) {
    return !!ch && KANA_CHAR_RE.test(ch);
  }

  function kanaItem(stats, ch) {
    var items = (stats && stats.items) || {};
    return items[ch] || items['hira:' + ch] || items['kata:' + ch] || null;
  }

  function markedMastered(state, ch) {
    var mastered = state && state.kana && state.kana.mastered;
    if (!mastered) return false;
    return !!(mastered[ch] || mastered['hira:' + ch] || mastered['kata:' + ch]);
  }

  function buildLearnedMap(stats, state) {
    var map = {};
    if (profile.startStage !== 'S0') {
      for (var b = 0; b < BASIC_KANA.length; b++) map[BASIC_KANA.charAt(b)] = true;
    }

    var items = (stats && stats.items) || {};
    Object.keys(items).forEach(function (key) {
      var item = items[key];
      if (!item || num(item.ok, 0) < 1) return;
      var ch = stripKanaKey(key);
      if (isKanaChar(ch)) map[ch] = true;
    });

    var mastered = state && state.kana && state.kana.mastered;
    if (mastered && typeof mastered === 'object') {
      Object.keys(mastered).forEach(function (key) {
        if (!mastered[key]) return;
        var ch = stripKanaKey(key);
        if (isKanaChar(ch)) map[ch] = true;
      });
    }
    return map;
  }

  function countBasicLearned(map) {
    var count = 0;
    for (var i = 0; i < BASIC_KANA.length; i++) {
      if (map[BASIC_KANA.charAt(i)]) count++;
    }
    return count;
  }

  // -------------------------------------------------------------------------
  // gojuon rows (S0 learns hiragana + katakana row by row)
  // -------------------------------------------------------------------------
  var GOJUON_ROWS = [
    { id: 'a', label: 'あ行', hira: 'あいうえお', kata: 'アイウエオ' },
    { id: 'ka', label: 'か行', hira: 'かきくけこ', kata: 'カキクケコ' },
    { id: 'sa', label: 'さ行', hira: 'さしすせそ', kata: 'サシスセソ' },
    { id: 'ta', label: 'た行', hira: 'たちつてと', kata: 'タチツテト' },
    { id: 'na', label: 'な行', hira: 'なにぬねの', kata: 'ナニヌネノ' },
    { id: 'ha', label: 'は行', hira: 'はひふへほ', kata: 'ハヒフヘホ' },
    { id: 'ma', label: 'ま行', hira: 'まみむめも', kata: 'マミムメモ' },
    { id: 'ya', label: 'や行', hira: 'やゆよ', kata: 'ヤユヨ' },
    { id: 'ra', label: 'ら行', hira: 'らりるれろ', kata: 'ラリルレロ' },
    { id: 'wa', label: 'わ行', hira: 'わをん', kata: 'ワヲン' }
  ];

  function rowMastered(row, learnedMap) {
    var all = str(row && row.hira) + str(row && row.kata);
    if (!all) return false;
    for (var i = 0; i < all.length; i++) {
      if (!learnedMap[all.charAt(i)]) return false;
    }
    return true;
  }

  function currentGojuonRow(learnedMap) {
    var idx = 0;
    for (var i = 0; i < GOJUON_ROWS.length; i++) {
      idx = i;
      if (!rowMastered(GOJUON_ROWS[i], learnedMap)) break;
    }
    var row = GOJUON_ROWS[idx];
    return { idx: idx, row: row, mastered: rowMastered(row, learnedMap) };
  }

  // -------------------------------------------------------------------------
  // "already learned before" detection + today counters
  // -------------------------------------------------------------------------
  function answeredKanaCount(stats) {
    var items = (stats && stats.items) || {};
    var total = 0;
    Object.keys(items).forEach(function (key) {
      var item = items[key];
      if (!item) return;
      total += num(item.ok, 0) + num(item.wrong, 0);
    });
    return Math.max(total, num(stats && stats.totalAnswered, 0));
  }

  function isExistingLearner() {
    if (answeredKanaCount(readKanaStats()) >= 10) return true;
    var state = appState();
    var lessons = state && state.lessons;
    return !!(lessons && typeof lessons === 'object' && Object.keys(lessons).length >= 1);
  }

  function todayStart() {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function practicedKanaToday(stats) {
    var since = todayStart();
    var items = (stats && stats.items) || {};
    var count = 0;
    Object.keys(items).forEach(function (key) {
      var item = items[key];
      if (!item) return;
      var ch = stripKanaKey(key);
      if (!isKanaChar(ch)) return;
      if (num(item.ok, 0) + num(item.wrong, 0) < 1) return;
      if (num(item.lastTs, 0) < since) return;
      count++;
    });
    return count;
  }

  function practicedWordsToday(cards) {
    var since = todayStart();
    var keys = {};
    list(cards).forEach(function (card) {
      if (!card || !card.w) return;
      if (num(card.last, 0) < since) return;
      if (num(card.reps, 0) < 1 && str(card.state) === 'new') return;
      keys[str(card.w) + '|' + str(card.r)] = 1;
    });
    return Object.keys(keys).length;
  }

  function toLearnedSet(map) {
    if (typeof Set === 'function') {
      var set = new Set();
      Object.keys(map).forEach(function (ch) { set.add(ch); });
      return set;
    }
    var obj = {};
    Object.keys(map).forEach(function (ch) { obj[ch] = true; });
    try {
      Object.defineProperty(obj, 'has', {
        value: function (ch) { return !!map[str(ch)]; },
        enumerable: false
      });
      Object.defineProperty(obj, 'size', {
        get: function () { return Object.keys(map).length; },
        enumerable: false
      });
    } catch (e) {
      obj.has = function (ch) { return !!map[str(ch)]; };
      obj.size = Object.keys(map).length;
    }
    return obj;
  }

  function getLearnedKanaSet() {
    return toLearnedSet(buildLearnedMap(readKanaStats(), appState()));
  }

  function weakKanaCount(stats, state) {
    var weak = {};
    for (var i = 0; i < BASIC_KANA.length; i++) {
      var ch = BASIC_KANA.charAt(i);
      var item = kanaItem(stats, ch);
      if (!item) continue;
      var ok = num(item.ok, 0);
      var wrong = num(item.wrong, 0);
      var total = ok + wrong;
      if (!total) continue;
      if ((wrong >= 2 && wrong >= ok) || (total >= 3 && ok / total < 0.6)) weak[ch] = 1;
    }
    var wrongMap = state && state.kana && state.kana.wrong;
    if (wrongMap && typeof wrongMap === 'object') {
      Object.keys(wrongMap).forEach(function (key) {
        if (!wrongMap[key]) return;
        var ch2 = stripKanaKey(key);
        if (isKanaChar(ch2)) weak[ch2] = 1;
      });
    }
    return Object.keys(weak).length;
  }

  function kanaMasteryOf(ch, stats, state) {
    if (markedMastered(state, ch)) return 5;
    var inherited = profile.startStage !== 'S0';
    var item = kanaItem(stats, ch);
    if (!item) return inherited ? 4 : 0;
    var ok = num(item.ok, 0);
    var wrong = num(item.wrong, 0);
    var total = ok + wrong;
    if (!total) return inherited ? 4 : 1;
    var ratio = ok / total;
    if (wrong >= 2 && wrong >= ok) return 3;
    if (ratio < 0.6) return 3;
    if (ratio >= 0.8 && ok >= 4 && num(item.stability, 0) >= 2) return 5;
    if (ratio >= 0.6 && ok >= 2) return 4;
    return 2;
  }

  // -------------------------------------------------------------------------
  // vocabulary index / lesson words
  // -------------------------------------------------------------------------
  var vocabCache = null;
  var vocabCacheRef = null;

  function vocabIndexes() {
    var source = list(global.YQ_VOCAB);
    if (vocabCache && vocabCacheRef === source) return vocabCache;
    var byW = {};
    var byR = {};
    for (var i = 0; i < source.length; i++) {
      var v = source[i];
      if (!v || !v.w) continue;
      var w = str(v.w);
      var r = str(v.r);
      if (!byW[w]) byW[w] = v;
      if (r) {
        if (!byR[r]) byR[r] = [];
        byR[r].push(v);
      }
    }
    vocabCache = { byW: byW, byR: byR, source: source };
    vocabCacheRef = source;
    return vocabCache;
  }

  function findVocab(word, reading) {
    var idx = vocabIndexes();
    var w = str(word);
    var r = str(reading);
    if (w && idx.byW[w]) return idx.byW[w];
    if (r && idx.byR[r] && idx.byR[r].length) {
      if (w) {
        for (var i = 0; i < idx.byR[r].length; i++) {
          if (str(idx.byR[r][i].w) === w) return idx.byR[r][i];
        }
      }
      return idx.byR[r][0];
    }
    return null;
  }

  function shapeVocab(v) {
    if (!v) return null;
    var w = str(v.w || v.word);
    if (!w) return null;
    var out = {
      w: w,
      r: str(v.r || v.reading || v.kana),
      m: str(v.m || v.meaning),
      lv: str(v.lv || v.level || 'N5'),
      ex: str(v.ex || v.example)
    };
    if (v.p) out.p = str(v.p);
    return out;
  }

  function resolveWord(raw) {
    if (raw == null) return null;
    if (Array.isArray(raw)) {
      raw = { w: raw[0], r: raw[1], m: raw[2], ex: raw[3] };
    }
    if (typeof raw === 'string') raw = { w: raw };
    if (typeof raw !== 'object') return null;

    var w = str(raw.w || raw.word || raw.c);
    var r = str(raw.r || raw.reading || raw.kana);
    if (!w) return null;
    var hit = findVocab(w, r);
    if (hit) {
      return shapeVocab({
        w: w,
        r: r || hit.r,
        m: raw.m || raw.meaning || hit.m,
        lv: raw.lv || raw.level || hit.lv,
        ex: raw.ex || raw.example || hit.ex,
        p: hit.p
      });
    }
    return shapeVocab({
      w: w,
      r: r,
      m: raw.m || raw.meaning,
      lv: raw.lv || raw.level || 'N5',
      ex: raw.ex || raw.example
    });
  }

  function wordKey(v) {
    return str(v && v.w) + '|' + str(v && v.r);
  }

  function findLesson(lessonId) {
    var id = str(lessonId);
    if (!id) return null;
    var lessons = list(global.YQ_LESSONS);
    for (var i = 0; i < lessons.length; i++) {
      if (lessons[i] && str(lessons[i].i) === id) return lessons[i];
    }
    return null;
  }

  function lessonWords(lesson) {
    if (!lesson) return [];
    var lv = str(lesson.lv);
    var fallbackLv = !lv || lv === 'S0' ? 'N5' : lv;
    var out = [];
    var seen = {};
    list(lesson.words).forEach(function (raw) {
      var v = resolveWord(raw);
      if (!v) return;
      var rawHasLv = !Array.isArray(raw) && raw && typeof raw === 'object' && !!raw.lv;
      if (!rawHasLv && !findVocab(v.w, v.r)) v.lv = fallbackLv;
      var key = wordKey(v);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(v);
    });
    return out;
  }

  // -------------------------------------------------------------------------
  // SRS access
  // -------------------------------------------------------------------------
  function srsCards() {
    var srs = global.YQ_SRS;
    if (!srs || typeof srs.getAllCards !== 'function') return [];
    try {
      var cards = srs.getAllCards();
      return Array.isArray(cards) ? cards : [];
    } catch (e) {
      return [];
    }
  }

  function countDue(cards) {
    var at = now();
    var count = 0;
    list(cards).forEach(function (card) {
      if (card && card.due != null && num(card.due, 0) <= at) count++;
    });
    return count;
  }

  function cardMastery(card) {
    if (!card) return 1;
    var state = str(card.state || '');
    if (!state || state === 'new') return 1;
    if (state === 'learning' || state === 'relearning') return 2;
    var stability = num(card.s, 0);
    var lapses = num(card.lapses, 0);
    if (state === 'review') {
      if (lapses >= 2) return 3;
      if (stability >= 21) return 5;
      if (stability >= 7) return 4;
      if (stability >= 2) return 3;
      return 2;
    }
    return 2;
  }

  function practicedWordKeys(cards, state) {
    var keys = {};
    list(cards).forEach(function (card) {
      if (!card || !card.w) return;
      if (num(card.reps, 0) > 0 || num(card.last, 0) > 0 || str(card.state) !== 'new') {
        keys[str(card.w) + '|' + str(card.r)] = 1;
      }
    });
    var known = state && state.words && state.words.known;
    if (known && typeof known === 'object') {
      Object.keys(known).forEach(function (key) {
        if (!known[key]) return;
        var parts = str(key).split('|');
        keys[(parts[0] || '') + '|' + (parts[1] || '')] = 1;
      });
    }
    return keys;
  }

  function unpracticedEnrolledWords(cards, state) {
    var practiced = practicedWordKeys(cards, state);
    var out = [];
    var seen = {};
    list(profile.enrolledWords).forEach(function (raw) {
      var v = resolveWord(raw);
      if (!v) return;
      var key = wordKey(v);
      if (seen[key] || practiced[key]) return;
      seen[key] = 1;
      out.push(v);
    });
    return out;
  }

  // -------------------------------------------------------------------------
  // unlocked words
  // -------------------------------------------------------------------------
  function learnedCountOf(map) { return countBasicLearned(map); }

  function stageRank(lv) {
    var idx = STAGES.indexOf(str(lv));
    if (idx < 0) return 9;
    return idx;
  }

  function kanaCoverage(reading, learnedMap) {
    var s = str(reading);
    var total = 0;
    var hit = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === 'ー') { total++; hit++; continue; }
      if (!isKanaChar(ch)) continue;
      total++;
      if (learnedMap[ch]) hit++;
    }
    return { total: total, ratio: total ? hit / total : 0 };
  }

  var coverageCache = { sig: '', pool: null };

  function coveragePool(learnedMap) {
    var keys = Object.keys(learnedMap).sort();
    var source = list(global.YQ_VOCAB);
    var sig = source.length + ':' + keys.join('');
    if (coverageCache.sig === sig && coverageCache.pool) return coverageCache.pool;

    var strict = [];
    var loose = [];
    for (var i = 0; i < source.length; i++) {
      var v = source[i];
      if (!v || !v.w || !v.r || (v.lv || v.l) !== 'N5') continue;
      var cov = kanaCoverage(v.r, learnedMap);
      if (!cov.total) continue;
      var row = { v: v, ratio: cov.ratio, rank: i };
      if (cov.ratio >= 1) strict.push(row);
      else if (cov.ratio >= 0.8) loose.push(row);
    }
    // ">=80% coverage, but require 100% once there are already 8 perfect words."
    var pool = strict.length >= 8 ? strict : loose.concat(strict);
    pool.sort(function (a, b) {
      // N5/N4 first, then the cleaner kana match, then source order.
      var la = stageRank(a.v.lv);
      var lb = stageRank(b.v.lv);
      if (la !== lb) return la - lb;
      if (b.ratio !== a.ratio) return b.ratio - a.ratio;
      return a.rank - b.rank;
    });
    var out = pool.map(function (row) { return row.v; });
    coverageCache = { sig: sig, pool: out };
    return out;
  }

  var stageVocabCache = {};

  function stageVocab(level) {
    var lv = str(level || 'N5');
    var source = list(global.YQ_VOCAB);
    var cached = stageVocabCache[lv];
    if (cached && cached.source === source) return cached.out;
    var out = [];
    for (var i = 0; i < source.length; i++) {
      var v = source[i];
      if (v && str(v.lv) === lv && v.w) out.push(v);
    }
    stageVocabCache[lv] = { source: source, out: out };
    return out;
  }

  function dueOrShakyCards(cards) {
    var at = now();
    return list(cards).filter(function (card) {
      if (!card || !card.w) return false;
      if (card.due != null && num(card.due, 0) <= at) return true;
      var state = str(card.state);
      if (state === 'learning' || state === 'relearning') return true;
      return num(card.lapses, 0) >= 2;
    });
  }

  /**
   * Priority list:
   *   1. words enrolled from lessons (matched against YQ_VOCAB by w/r)
   *   2. S0 bridge: N5/N4-first words made of >=80% learned kana
   *      (100% once 8 perfect matches exist)
   *   3. otherwise: current-stage words + due/shaky SRS words
   * Deduped by `w + '|' + r`, capped at limit || 60.
   */
  function unlockedWords(limit, learnedMap, activeStage) {
    limit = limit ? Math.max(1, Math.floor(num(limit, 60))) : 60;
    if (limit > 200) limit = 200;

    var learned = learnedMap || buildLearnedMap(readKanaStats(), appState());
    var learnedCount = learnedCountOf(learned);
    var stage = activeStage || computeActiveStage(learnedCount);
    var out = [];
    var seen = {};

    function full() { return out.length >= limit; }

    function add(raw) {
      if (full()) return;
      var v = resolveWord(raw);
      if (!v || !v.w || (stage === 'S0' && v.lv !== 'N5')) return;
      var key = wordKey(v);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(v);
    }

    // 1) lesson enrollment always wins.
    list(profile.enrolledWords).forEach(function (raw) {
      if (!full()) add(raw);
    });

    var s0Bridge = profile.startStage === 'S0' && learnedCount < 40;

    if (s0Bridge) {
      // 2) real words built from the kana the learner just met.
      if (learnedCount > 0) {
        var pool = coveragePool(learned);
        for (var i = 0; i < pool.length && !full(); i++) add(pool[i]);
      }
      return out;
    }

    // 3) current stage + due/shaky review words.
    var level = stage === 'S0' ? 'N5' : stage;
    var stageList = stageVocab(level);
    for (var j = 0; j < stageList.length && !full(); j++) add(stageList[j]);

    var cards = dueOrShakyCards(srsCards());
    for (var k = 0; k < cards.length && !full(); k++) add(cards[k]);

    return out;
  }

  function getUnlockedWords(limit) {
    var stats = readKanaStats();
    var state = appState();
    var learned = buildLearnedMap(stats, state);
    return unlockedWords(limit, learned);
  }

  // -------------------------------------------------------------------------
  // inherited kanji
  // -------------------------------------------------------------------------
  var kanjiCache = null;
  var kanjiCacheRef = null;

  function kanjiIndex() {
    var source = list(global.YQ_KANJI);
    if (kanjiCache && kanjiCacheRef === source) return kanjiCache;
    var map = {};
    for (var i = 0; i < source.length; i++) {
      var k = source[i];
      if (!k) continue;
      var ch = str(k.c || k.kanji);
      if (ch && !map[ch]) map[ch] = k;
    }
    kanjiCache = map;
    kanjiCacheRef = source;
    return map;
  }

  function lessonKanji(lesson) {
    var idx = kanjiIndex();
    var out = [];
    var seen = {};
    lessonWords(lesson).forEach(function (v) {
      var chars = str(v.w).match(/[\u4e00-\u9faf]/g) || [];
      chars.forEach(function (ch) {
        if (seen[ch] || !idx[ch]) return;
        seen[ch] = 1;
        out.push(idx[ch]);
      });
    });
    return out;
  }

  function isKanjiWritten(ch, state, cards) {
    var written = state && state.kana && state.kana.written;
    if (written && (written[ch] || written['kanji:' + ch])) return true;
    for (var i = 0; i < list(cards).length; i++) {
      var card = cards[i];
      if (card && str(card.type) === 'k' && str(card.c) === ch &&
          (num(card.reps, 0) > 0 || num(card.last, 0) > 0)) return true;
    }
    return false;
  }

  function inheritedKanjiFrom(cards, state) {
    var words = [];
    var wordSeen = {};

    function addWord(value) {
      var s = str(value).trim();
      if (!s || wordSeen[s]) return;
      wordSeen[s] = 1;
      words.push(s);
    }

    list(cards).forEach(function (card) {
      if (card && card.w) addWord(card.w);
    });
    list(profile.enrolledWords).forEach(function (raw) {
      var v = resolveWord(raw);
      if (v) addWord(v.w);
    });
    list(state && state.words && state.words.saved).forEach(function (raw) {
      var v = resolveWord(raw);
      if (v) addWord(v.w);
    });
    var known = state && state.words && state.words.known;
    if (known && typeof known === 'object') {
      Object.keys(known).forEach(function (key) {
        if (!known[key]) return;
        var first = str(key).split('|')[0];
        if (first) addWord(first);
      });
    }

    var idx = kanjiIndex();
    var freq = {};
    var sources = {};
    var written = {};

    words.forEach(function (word) {
      var chars = word.match(/[\u4e00-\u9faf]/g) || [];
      var local = {};
      chars.forEach(function (ch) {
        if (local[ch] || !idx[ch]) return;
        local[ch] = 1;
        freq[ch] = num(freq[ch], 0) + 1;
        if (!sources[ch]) sources[ch] = [];
        if (sources[ch].length < 8 && sources[ch].indexOf(word) < 0) sources[ch].push(word);
        if (!written[ch] && isKanjiWritten(ch, state, cards)) written[ch] = true;
      });
    });

    var rows = Object.keys(freq).map(function (ch) {
      return { k: idx[ch], freq: freq[ch], written: !!written[ch] };
    });

    rows.sort(function (a, b) {
      if (a.written !== b.written) return a.written ? 1 : -1;
      if (b.freq !== a.freq) return b.freq - a.freq;
      var la = stageRank(a.k && a.k.lv);
      var lb = stageRank(b.k && b.k.lv);
      if (la !== lb) return la - lb;
      return str(a.k && a.k.c).localeCompare(str(b.k && b.k.c));
    });

    return {
      list: rows.map(function (row) { return row.k; }),
      sources: sources
    };
  }

  function getInheritedKanji() {
    return inheritedKanjiFrom(srsCards(), appState());
  }

  // -------------------------------------------------------------------------
  // grammar matching
  // -------------------------------------------------------------------------
  var questionCache = null;
  var questionCacheRef = null;

  function questions() {
    var source = list(global.YQ_QUESTIONS);
    if (questionCache && questionCacheRef === source) return questionCache;
    var map = {};
    source.forEach(function (q) {
      if (q && q.i && !map[str(q.i)]) map[str(q.i)] = q;
    });
    questionCache = { source: source, byId: map };
    questionCacheRef = source;
    return questionCache;
  }

  function questionList() { return questions().source; }

  function questionById(id) { return questions().byId[str(id)] || null; }

  function answerCorrect(q, ans) {
    if (!q || ans == null) return false;
    var a = q.a;
    if (Array.isArray(a)) {
      if (Array.isArray(ans)) {
        if (str(q.t) === 'order') return a.join('|') === ans.join('|');
        var left = a.slice().sort().join('|');
        var right = ans.slice().sort().join('|');
        return left === right;
      }
      return a.indexOf(ans) >= 0;
    }
    if (Array.isArray(ans)) return ans.join('|') === str(a);
    return str(a) === str(ans);
  }

  var grammarPoolCache = {};

  function stageGrammarPool(stage) {
    var lv = !stage || stage === 'S0' ? 'N5' : str(stage);
    if (grammarPoolCache[lv]) return grammarPoolCache[lv];

    var all = questionList();
    var exact = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i] && str(all[i].l) === lv) exact.push(all[i]);
    }
    if (exact.length) {
      grammarPoolCache[lv] = exact;
      return exact;
    }

    var idx = STAGES.indexOf(lv);
    if (idx < 1) idx = 1;
    for (var j = idx - 1; j >= 1; j--) {
      var lower = STAGES[j];
      var fallback = [];
      for (var k = 0; k < all.length; k++) {
        if (all[k] && str(all[k].l) === lower) fallback.push(all[k]);
      }
      if (fallback.length) {
        grammarPoolCache[lv] = fallback;
        return fallback;
      }
    }
    grammarPoolCache[lv] = [];
    return grammarPoolCache[lv];
  }

  function stageGrammarQuestions(stage, count) {
    var quiz = global.YQ_QUIZ;
    var pool = stageGrammarPool(stage).filter(function (q) {
      return q.t === 'choice' && quiz && quiz.withinLevel(q, stage);
    });
    return shuffled(pool).slice(0, count || 8);
  }

  function getLessonGrammarQuestions(lesson) {
    var quiz = global.YQ_QUIZ;
    return quiz ? quiz.lessonBankQuestions(lesson).slice(0, 10) : [];
  }

  function wrongGrammarQuestions(limit) {
    var state = appState();
    var out = [];
    list(state.wrong).forEach(function (entry) {
      var id = entry && typeof entry === 'object' ? str(entry.id) : str(entry);
      var q = questionById(id);
      if (q && out.indexOf(q) < 0) out.push(q);
    });
    return out.slice(0, limit || 12);
  }

  // -------------------------------------------------------------------------
  // mastery aggregation
  // -------------------------------------------------------------------------
  function builtLevels() {
    var levels = new Array(6);
    for (var i = 0; i < 6; i++) levels[i] = 0;
    return levels;
  }

  function wordLevels(cards, state) {
    var levels = builtLevels();
    var tracked = {};

    function put(key, level) {
      if (!key) return;
      var old = tracked[key];
      tracked[key] = old == null ? level : Math.max(old, level);
    }

    list(cards).forEach(function (card) {
      if (!card || !card.w) return;
      put(str(card.w) + '|' + str(card.r), cardMastery(card));
    });

    var known = state && state.words && state.words.known;
    if (known && typeof known === 'object') {
      Object.keys(known).forEach(function (key) {
        if (!known[key]) return;
        var parts = str(key).split('|');
        put((parts[0] || '') + '|' + (parts[1] || ''), 4);
      });
    }

    list(state && state.words && state.words.saved).forEach(function (raw) {
      var v = resolveWord(raw);
      if (!v) return;
      put(wordKey(v), 3);
    });

    list(profile.enrolledWords).forEach(function (raw) {
      var v = resolveWord(raw);
      if (!v) return;
      put(wordKey(v), 1);
    });

    Object.keys(tracked).forEach(function (key) {
      levels[tracked[key]]++;
    });
    return levels;
  }

  function kanjiLevels(cards, state) {
    var levels = builtLevels();
    var tracked = {};

    function put(ch, level) {
      ch = str(ch);
      if (!KANJI_CHAR_RE.test(ch)) return;
      var old = tracked[ch];
      tracked[ch] = old == null ? level : Math.max(old, level);
    }

    list(cards).forEach(function (card) {
      if (!card) return;
      if (str(card.type) === 'k' || (!card.w && card.c)) put(card.c, cardMastery(card));
    });

    var kanji = state && state.kanji;
    if (kanji && typeof kanji === 'object') {
      ['mastered', 'learned', 'written', 'wrong'].forEach(function (field) {
        var map = kanji[field];
        if (!map || typeof map !== 'object') return;
        Object.keys(map).forEach(function (key) {
          if (!map[key]) return;
          var ch = stripKanaKey(key);
          put(ch, field === 'mastered' ? 5 : (field === 'wrong' ? 3 : 4));
        });
      });
      Object.keys(kanji).forEach(function (key) {
        if (key === 'mastered' || key === 'learned' || key === 'written' || key === 'wrong') return;
        if (!KANJI_CHAR_RE.test(key)) return;
        var value = kanji[key];
        if (!value) return;
        if (typeof value === 'object') {
          put(key, value.mastered ? 5 : (value.wrong ? 3 : 4));
        } else {
          put(key, 4);
        }
      });
    }

    Object.keys(tracked).forEach(function (ch) { levels[tracked[ch]]++; });
    return levels;
  }

  function grammarLevels(state) {
    var levels = builtLevels();
    var records = {};
    var idx = questions().byId;

    list(state.history).forEach(function (entry) {
      if (!entry) return;
      var qids = list(entry.qids);
      var answers = list(entry.answers);
      qids.forEach(function (qid, i) {
        var q = idx[str(qid)];
        if (!q) return;
        var key = str(qid);
        var rec = records[key] || { ok: 0, attempts: 0, wrong: false };
        var ans = answers[i];
        if (ans != null) {
          rec.attempts++;
          if (answerCorrect(q, ans)) rec.ok++;
        }
        records[key] = rec;
      });
    });

    list(state.wrong).forEach(function (entry) {
      var id = entry && typeof entry === 'object' ? str(entry.id) : str(entry);
      if (!id) return;
      var rec = records[id] || { ok: 0, attempts: 0, wrong: false };
      rec.wrong = true;
      records[id] = rec;
    });

    Object.keys(records).forEach(function (id) {
      var rec = records[id];
      var level = 0;
      if (rec.wrong) level = 3;
      else if (rec.ok >= 3) level = 5;
      else if (rec.ok === 2) level = 4;
      else if (rec.ok === 1) level = 2;
      else if (rec.attempts) level = 3;
      if (level) levels[level]++;
    });
    return levels;
  }

  function collectFunnel(learnedMap, stats, state, cards) {
    var kana = builtLevels();
    for (var i = 0; i < BASIC_KANA.length; i++) {
      var ch = BASIC_KANA.charAt(i);
      var level = kanaMasteryOf(ch, stats, state);
      kana[level]++;
    }

    var words = wordLevels(cards, state);
    var kanji = kanjiLevels(cards, state);
    var grammar = grammarLevels(state);

    var totals = builtLevels();
    var total = 0;
    for (var lv = 0; lv < 6; lv++) {
      totals[lv] = kana[lv] + words[lv] + kanji[lv] + grammar[lv];
      total += totals[lv];
    }

    return {
      totals: totals,
      total: total,
      byDomain: { kana: kana, words: words, kanji: kanji, grammar: grammar }
    };
  }

  // -------------------------------------------------------------------------
  // stage graph
  // -------------------------------------------------------------------------
  function lessonsForStage(stage) {
    var target = str(stage);
    var idx = STAGES.indexOf(target);
    var out = [];
    list(global.YQ_LESSONS).forEach(function (lesson) {
      if (!lesson) return;
      var lv = str(lesson.lv);
      if (lv === target) { out.push(lesson); return; }
      if (!lv && lesson.stage != null && num(lesson.stage, -1) === idx) out.push(lesson);
    });
    return out;
  }

  function isLessonDone(lessonId) {
    var id = str(lessonId);
    if (!id) return false;
    var state = appState();
    if (state.lessons && state.lessons[id]) return true;
    if (profile.enrolledLessons[id]) return true;
    try { return global.localStorage.getItem('yq_unit_lesson_' + id) === '1'; }
    catch (e) { return false; }
  }

  function stageLessonProgress(stage) {
    var lessons = lessonsForStage(stage);
    var done = 0;
    lessons.forEach(function (lesson) {
      if (lesson && isLessonDone(lesson.i)) done++;
    });
    return { done: done, total: lessons.length, ratio: lessons.length ? done / lessons.length : 0 };
  }

  function computeActiveStage(learnedCount) {
    var idx = STAGES.indexOf(profile.startStage);
    if (idx < 0) idx = 0;
    function cleared(kind, id) {
      try { return global.localStorage.getItem('yq_unit_' + kind + '_' + id) === '1'; }
      catch (e) { return false; }
    }
    var guard = 0;

    while (idx < STAGES.length - 1 && guard++ < 10) {
      var stage = STAGES[idx];
      var progress = stageLessonProgress(stage);
      var canAdvance;
      if (stage === 'S0') {
        canAdvance = true;
        for (var row=1;row<=8;row++) {
          var id='s0-0'+row;
          if (!cleared('kana',id)||!cleared('flick',id)||!cleared('words',id)) {canAdvance=false;break;}
        }
      } else {
        canAdvance = progress.total > 0 && progress.done === progress.total && lessonsForStage(stage).every(function(l){
          return cleared('words',l.i) && cleared('quiz',l.i);
        });
      }
      if (!canAdvance) break;
      idx++;
    }
    return STAGES[idx];
  }

  function stageLabel(stage) {
    return str(stage) + (STAGE_NAMES[stage] ? ' · ' + STAGE_NAMES[stage] : '');
  }

  function nextLessonForStage(stage) {
    var lessons = lessonsForStage(stage);
    for (var i = 0; i < lessons.length; i++) {
      if (!isLessonDone(lessons[i].i)) return lessons[i];
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // context + smart next step
  // -------------------------------------------------------------------------
  function buildContext() {
    var state = appState();
    var stats = readKanaStats();
    var learned = buildLearnedMap(stats, state);
    var learnedCount = learnedCountOf(learned);
    var kanaPct = Math.round((learnedCount / 92) * 100);
    var stage = computeActiveStage(learnedCount);
    var cards = srsCards();
    var due = countDue(cards);
    var practiced = practicedWordKeys(cards, state);
    var unresolved = unpracticedEnrolledWords(cards, state);
    var unlocked = unlockedWords(120, learned, stage);
    var inherited = inheritedKanjiFrom(cards, state);
    var wrong = list(state.wrong).length;

    return {
      state: state,
      stats: stats,
      learned: learned,
      learnedCount: learnedCount,
      kanaPct: kanaPct,
      startStage: profile.startStage,
      stage: stage,
      cards: cards,
      due: due,
      weakKana: weakKanaCount(stats, state),
      practicedWords: Object.keys(practiced).length,
      enrolledUnpracticed: unresolved,
      unlockedWords: unlocked,
      inheritedKanji: inherited,
      wrongGrammar: wrong,
      nextLesson: nextLessonForStage(stage),
      stageGrammarCount: stageGrammarPool(stage).length
    };
  }

  function makeStep(ctx, kind, title, mins, reason, extra) {
    var step = {
      kind: kind,
      action: kind,
      title: str(title),
      mins: clamp(Math.round(num(mins, 3)), 2, 6),
      reason: str(reason),
      stage: ctx ? ctx.stage : profile.startStage
    };
    if (extra && typeof extra === 'object') {
      Object.keys(extra).forEach(function (key) { step[key] = extra[key]; });
    }
    return step;
  }

  function computeNextStep(ctx) {
    ctx = ctx || buildContext();
    var stage = ctx.stage;

    // 0) Brand-new S0 learners: kana first — NEVER words or grammar.
    if (stage === 'S0' && ctx.learnedCount < 5) {
      return makeStep(ctx, 'sync', '平片同步练（从 あ行 开始）', 4,
        '先认识 5 个假名（あ行 あいうえお ⇄ アイウエオ），第 2 步的拼词会自动解锁。');
    }

    // 1) Consolidate shaky / due knowledge first.
    if (ctx.due >= 5) {
      return makeStep(ctx, 'review', '巩固不熟', 5,
        '有 ' + ctx.due + ' 张卡片到期，先用 5 分钟清掉，记忆曲线才能继续上升。');
    }
    if (ctx.weakKana >= 4) {
      return makeStep(ctx, 'weakKana', '巩固不熟 · 弱项假名', 4,
        '已有 ' + ctx.weakKana + ' 个假名亮红灯，集中打一轮比继续学新内容更划算。');
    }
    if (ctx.wrongGrammar >= 4) {
      return makeStep(ctx, 'wrongGrammar', '巩固不熟 · 错题语法', 5,
        '错题本还有 ' + ctx.wrongGrammar + ' 道语法题，趁热清一轮，别让漏洞滚雪球。');
    }

    // 2) S0 kana bridge: kana row -> 5 real words -> 3 short sentences.
    if (stage === 'S0') {
      var wordCount = ctx.unlockedWords.length;
      if (ctx.learnedCount >= 5 && ctx.practicedWords < 5 && wordCount > 0) {
        return makeStep(ctx, 'tiles', '用刚学会的假名拼 5 个真词', 3,
          '你已经认识 ' + ctx.learnedCount + ' 个假名，正好能拼 ' + Math.min(wordCount, 5) +
          ' 个真实单词，拼一遍就记住了。',
          { level: 'UNLOCKED' });
      }
      if (ctx.kanaPct < 70) {
        return makeStep(ctx, 'sync', '平片同步练', 4,
          '基础假名已掌握 ' + ctx.kanaPct + '%，平片同步练能一次补齐读音和片假名。');
      }
    }

    // 3) Next lesson in the active stage.
    if (ctx.nextLesson) {
      var lesson = ctx.nextLesson;
      return makeStep(ctx, 'lesson', '下一课 · ' + shortText(lesson.t, 16), 6,
        '「' + lesson.t + '」还没完成，学完自动解锁本课词汇与语法。',
        { lessonId: lesson.i, lesson: lesson });
    }

    // 4) Practice newly inherited lesson words.
    if (ctx.enrolledUnpracticed.length) {
      return makeStep(ctx, 'tiles', '字块拼词 / 卡片快刷（已解锁词）', 3,
        '还有 ' + ctx.enrolledUnpracticed.length + ' 个已解锁单词没练过，拼一遍就能记住。',
        { level: 'UNLOCKED' });
    }

    // 5) Practice stage grammar.
    if (ctx.stageGrammarCount) {
      return makeStep(ctx, 'grammar', '语法巩固 · ' + stage, 4,
        stage + ' 还有 ' + ctx.stageGrammarCount + ' 道语法题，8 题一组刚好热身。',
        { questions: stageGrammarQuestions(stage, 8) });
    }

    // 6) Practice inherited kanji.
    if (ctx.inheritedKanji.list.length) {
      return makeStep(ctx, 'kanji', '复习已继承汉字', 4,
        '已从学过的词里继承 ' + ctx.inheritedKanji.list.length + ' 个汉字，去汉字库串一下。',
        { kanji: ctx.inheritedKanji.list.slice(0, 12) });
    }

    // Gentle fallbacks.
    if (ctx.unlockedWords.length) {
      return makeStep(ctx, 'tiles', '复习已解锁单词', 3,
        '用已解锁的 ' + ctx.unlockedWords.length + ' 个词做一轮字块拼词，保持手感。',
        { level: 'UNLOCKED' });
    }
    if (questionList().length) {
      return makeStep(ctx, 'grammar', '语法热身', 4,
        '从题库挑 8 道题，保持语法手感。',
        { questions: stageGrammarQuestions(stage, 8) });
    }
    return makeStep(ctx, 'home', '回到首页', 2,
      '当前阶段已清空，回首页看看新的每日任务。');
  }

  function getNextStep() {
    return computeNextStep(buildContext());
  }

  function startGrammarDrill(title, subtitle, qs, level, mode) {
    var quiz = global.YQ_QUIZ;
    if (!quiz || typeof quiz.startGrammar !== 'function' || !qs || !qs.length) return false;
    try {
      return quiz.startGrammar({
        title: title || '语法练习',
        subtitle: subtitle || '',
        questions: qs,
        level: level || '',
        mode: mode || 'progress', practiceKind: 'big'
      });
    } catch (e) {
      return false;
    }
  }

  function openWrongGrammarDrill(step) {
    var qs = wrongGrammarQuestions(12);
    if (qs.length && startGrammarDrill('错题语法巩固', '错题本 · ' + qs.length + ' 题', qs,
        step && step.stage ? step.stage : profile.startStage, 'wrong')) {
      return;
    }
    if (!go('/me/wrong')) go('/practice');
  }

  function openStageGrammarDrill(stage, title) {
    var qs = stageGrammarQuestions(stage, 8);
    if (qs.length && startGrammarDrill(title || ('语法巩固 · ' + stage), stage + ' · 8 题', qs, stage, 'stage')) {
      return true;
    }
    return go('/practice');
  }

  function openUnlockedWordDrill(mode) {
    var drills = global.YQ.WordDrills;
    var fn = mode === 'quick' ? 'openQuickCards' : 'openTiles';
    if (callFn(drills, fn, [{ level: 'UNLOCKED' }])) return true;
    return go('/learn/words');
  }

  function runNextStep(action) {
    var step = action && typeof action === 'object' && action.kind ? action : getNextStep();
    if (!step) return null;

    switch (step.kind) {
      case 'review':
        if (!go('/review')) toast('复习入口暂不可用');
        break;
      case 'weakKana':
        if (!callFn(global.YQ.KanaDrills, 'openWeakDrill')) {
          if (!go('/kana-drill')) go('/learn');
        }
        break;
      case 'sync':
        if (!callFn(global.YQ.KanaDrills, 'openSyncDrill')) go('/learn');
        break;
      case 'wrongGrammar':
        openWrongGrammarDrill(step);
        break;
      case 'lesson':
        if (step.lessonId) go('/lesson/' + encodeURIComponent(step.lessonId));
        break;
      case 'tiles':
        openUnlockedWordDrill('tiles');
        break;
      case 'quick':
        openUnlockedWordDrill('quick');
        break;
      case 'grammar':
        var qs = step.questions && step.questions.length
          ? step.questions
          : stageGrammarQuestions(step.stage || profile.startStage, 8);
        if (!startGrammarDrill(step.title, (step.stage || '') + ' · 8 题', qs,
            step.stage || profile.startStage, 'progress')) {
          go('/practice');
        }
        break;
      case 'kanji':
        go('/kanji');
        break;
      default:
        go('/home');
    }
    return step;
  }

  // -------------------------------------------------------------------------
  // stage-adaptive daily study plan
  // -------------------------------------------------------------------------
  function getCurrentStage() {
    var stats = readKanaStats();
    var state = appState();
    var learned = buildLearnedMap(stats, state);
    var stage = computeActiveStage(learnedCountOf(learned));
    var idx = STAGES.indexOf(stage);
    return {
      stage: stage,
      idx: idx < 0 ? 0 : idx,
      label: stageLabel(stage),
      isZeroBase: stage === 'S0',
      needsKana: stage === 'S0',
      showGrammar: stage !== 'S0'
    };
  }

  function planStep(id, order, title, sub, badge, ctaLabel, act, payload) {
    return {
      id: str(id),
      num: order,
      title: str(title),
      sub: str(sub),
      status: 'todo',
      badge: str(badge),
      ctaLabel: str(ctaLabel),
      act: str(act),
      payload: payload && typeof payload === 'object' ? payload : {}
    };
  }

  function settlePlanSteps(steps) {
    var done = 0;
    var blocked = false;
    var picked = false;
    list(steps).forEach(function (step) {
      if (step.status === 'done') { done++; return; }
      if (step.status === 'locked') { blocked = true; return; }
      if (!picked && !blocked) {
        step.status = 'next';
        picked = true;
      } else {
        step.status = 'todo';
      }
    });
    return done;
  }

  function lessonExampleLines(lesson) {
    var out = [];
    list(lesson && lesson.sec).forEach(function (sec) {
      list(sec && sec.ex).forEach(function (line) {
        if (!line || !line.length) return;
        out.push({
          ja: str(line[0]).trim(),
          hira: str(line[1] || line[0]).trim(),
          zh: str(line[2]).trim()
        });
      });
    });
    if (!out.length) {
      list(lesson && lesson.secs).forEach(function (sec) {
        list(sec && sec.items).forEach(function (item) {
          if (!item) return;
          out.push({
            ja: str(item.jp).trim(),
            hira: str(item.rd || item.jp).trim(),
            zh: str(item.cn).trim()
          });
        });
      });
    }
    return out;
  }

  function s0Sentences(count) {
    var want = count || 3;
    var ids = ['l01', 'l02', 'l03', 'l04', 'l05', 'l06'];
    var out = [];
    var seen = {};
    for (var i = 0; i < ids.length && out.length < want; i++) {
      var lesson = findLesson(ids[i]);
      if (!lesson) continue;
      var lines = lessonExampleLines(lesson);
      for (var j = 0; j < lines.length && out.length < want; j++) {
        var line = lines[j];
        var ja = str(line.ja);
        if (!ja || seen[ja]) continue;
        var bare = ja.replace(/[\s。、！？!?,.，・「」『』]/g, '');
        if (bare.length < 3 || bare.length > 16) continue;
        seen[ja] = 1;
        out.push({ ja: ja, hira: str(line.hira) || ja, zh: str(line.zh) });
      }
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // S0 sentence check-ins (persisted per day, 3 short sentences)
  // -------------------------------------------------------------------------
  function todayKeySafe() {
    if (YQ && typeof YQ.todayKey === 'function') {
      try { return str(YQ.todayKey()); } catch (e) { /* fall through */ }
    }
    var d = new Date();
    var mm = d.getMonth() + 1;
    var dd = d.getDate();
    return d.getFullYear() + '-' + (mm < 10 ? '0' + mm : mm) + '-' + (dd < 10 ? '0' + dd : dd);
  }

  function s0SentencesDoneToday() {
    var empty = { count: 0, map: {} };
    var raw = null;
    try { raw = global.localStorage.getItem(S0_SENT_KEY); } catch (e) { return empty; }
    if (!raw) return empty;
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e2) { return empty; }
    if (!parsed || typeof parsed !== 'object') return empty;
    if (str(parsed.day) !== todayKeySafe()) return empty;
    var src = parsed.done && typeof parsed.done === 'object' ? parsed.done : {};
    var map = {};
    Object.keys(src).forEach(function (key) {
      var idx = parseInt(key, 10);
      if (!(idx >= 0 && idx < 3)) return;
      if (!src[key]) return;
      map[String(idx)] = 1;
    });
    return { count: Object.keys(map).length, map: map };
  }

  function toggleS0Sentence(idx) {
    var i = parseInt(idx, 10);
    if (!(i >= 0 && i < 3)) return { done: false, count: 0, allDone: false };
    var current = s0SentencesDoneToday();
    var map = {};
    Object.keys(current.map).forEach(function (key) { map[key] = 1; });
    var key = String(i);
    var done;
    if (map[key]) {
      delete map[key];
      done = false;
    } else {
      map[key] = 1;
      done = true;
    }
    try {
      global.localStorage.setItem(S0_SENT_KEY, JSON.stringify({ day: todayKeySafe(), done: map }));
    } catch (e) { /* private mode: keep the UI responsive */ }
    var count = Object.keys(map).length;
    return { done: done, count: count, allDone: count >= 3 };
  }

  // Only words that can be spelled with the kana the learner already knows.
  function s0PreviewWords(limit) {
    var learned = buildLearnedMap(readKanaStats(), appState());
    var take = limit || 5;
    var out = [];
    var seen = {};
    function add(raw) {
      if (out.length >= take) return;
      var v = resolveWord(raw);
      if (!v || !v.w || !v.r) return;
      var cov = kanaCoverage(v.r, learned);
      if (!cov.total || cov.ratio < 1) return;
      var key = wordKey(v);
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ w: v.w, r: v.r, m: v.m, lv: v.lv });
    }
    var pool = getUnlockedWords(20);
    for (var i = 0; i < pool.length; i++) add(pool[i]);
    if (out.length < take) {
      var fallback = coveragePool(learned);
      for (var j = 0; j < fallback.length; j++) add(fallback[j]);
    }
    return out;
  }

  function previewStageWords(level, count) {
    var take = count || 5;
    var learned = buildLearnedMap(readKanaStats(), appState());
    var out = [];
    var seen = {};
    function add(raw) {
      if (out.length >= take) return;
      var v = resolveWord(raw);
      if (!v || !v.w) return;
      var key = wordKey(v);
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ w: v.w, r: v.r, m: v.m, lv: v.lv });
    }
    var unlocked = unlockedWords(120, learned, level);
    for (var i = 0; i < unlocked.length && out.length < take; i++) {
      if (str(unlocked[i].lv) === level) add(unlocked[i]);
    }
    var stageList = stageVocab(level);
    for (var j = 0; j < stageList.length && out.length < take; j++) add(stageList[j]);
    return out;
  }

  function buildS0Plan(ctx) {
    var stats = ctx.stats;
    var learnedMap = ctx.learned;
    var rowState = currentGojuonRow(learnedMap);
    var row = rowState.row;
    var todayKana = practicedKanaToday(stats);
    var words = s0PreviewWords(5);
    var sentences = s0Sentences(3);
    var wordsToday = practicedWordsToday(ctx.cards);
    var wordDone = ctx.cards.length ? wordsToday >= 5 : ctx.practicedWords >= 5;

    var kanaDone = todayKana >= 5 || rowState.mastered;
    var kanaStep = planStep('s0-kana', 1,
      '认记并手写 5 组平/片假名',
      '当前 ' + row.label + '：' + row.hira + ' ⇄ ' + row.kata,
      '假名', '去认写假名', 'kanaSync',
      { row: row.id, rowLabel: row.label, hira: row.hira, kata: row.kata });
    kanaStep.cur = kanaDone ? 5 : Math.min(4, todayKana);
    kanaStep.max = 5;
    kanaStep.unit = '组';
    kanaStep.reward = '解锁真词拼读';
    if (kanaDone) kanaStep.status = 'done';
    kanaStep.ctaLabel = kanaStep.status === 'done' ? '再练一组' : '去认写假名';

    var wordStep = planStep('s0-words', 2,
      '用刚学会的假名拼出 5 个真词', '', '拼词', '开始拼词', 'wordTilesUnlocked',
      { level: 'UNLOCKED' });
    wordStep.cur = wordDone ? 5 : Math.min(5, wordsToday);
    wordStep.max = 5;
    wordStep.unit = '词';
    wordStep.reward = '自动点亮词中汉字';
    if (ctx.learnedCount < 5) {
      wordStep.status = 'locked';
      wordStep.sub = '完成任务 01（满 5 个假名）后自动解锁';
      wordStep.ctaLabel = '待解锁';
    } else {
      if (words.length) {
        wordStep.extraWords = words;
        wordStep.words = words;
        wordStep.payload.words = words;
        wordStep.payload.count = words.length;
        wordStep.sub = '可拼真词：' +
          words.slice(0, 5).map(function (v) { return v.w; }).join(' · ');
      } else {
        wordStep.sub = '用已学假名拼出第一批单词';
      }
      wordStep.ctaLabel = wordDone ? '再拼一轮' : '开始拼词';
      if (wordDone) wordStep.status = 'done';
    }

    var s0Sent = s0SentencesDoneToday();
    var listenStep = planStep('s0-sentences', 3,
      '开口慢速跟读 3 句入门短句',
      '点喇叭先听标准音，再用 0.72× 慢速跟读打卡',
      '听读', '展开跟读', 's0Listen', { lessonId: 'l01', count: 3 });
    listenStep.cur = s0Sent.count;
    listenStep.max = 3;
    listenStep.unit = '句';
    listenStep.sentDoneMap = s0Sent.map;
    listenStep.reward = '建立日语语感';
    if (sentences.length) {
      listenStep.sentences = sentences;
      listenStep.payload.sentences = sentences;
      listenStep.payload.count = sentences.length;
    }
    if (s0Sent.count >= 3 || (isLessonDone('l01') && isLessonDone('l02'))) listenStep.status = 'done';
    listenStep.ctaLabel = listenStep.status === 'done' ? '再读一遍' : '展开跟读';

    return {
      summary: '零基础循序渐进：先按行认记平/片假名 → 再用刚学会的假名拼 5 个真词 → 听读 3 句超短入门句（不提前塞语法题）',
      steps: [kanaStep, wordStep, listenStep]
    };
  }

  function buildStagePlan(ctx) {
    var stage = ctx.stage;
    var lesson = nextLessonForStage(stage);
    var wordCount = stage === 'N5' ? 8 : (stage === 'N4' ? 10 : 12);
    var grammarCount = stage === 'N5' ? 5 : (stage === 'N4' ? 8 : 10);
    var preview = previewStageWords(stage, 5);
    var inherited = ctx.inheritedKanji.list;
    var wordsToday = practicedWordsToday(ctx.cards);
    var wordsDone = ctx.cards.length ? wordsToday >= wordCount : ctx.practicedWords >= wordCount;
    var stem = stage.toLowerCase();
    var highStage = stage === 'N3' || stage === 'N2' || stage === 'N1';

    var lessonStep = planStep(stem + '-lesson', 1,
      lesson ? ('学完主线课《' + lesson.t + '》') : (stage + ' 主线课已全部通关'),
      lesson ? '「' + lesson.t + '」＋ 本课例句，学完自动解锁本课词汇与语法'
        : '这一阶段的课已上完，把时间放在单词和语法巩固上',
      '主线', lesson ? '开始这一课' : '去看单词', 'lesson',
      { lessonId: lesson ? lesson.i : '', level: stage });
    lessonStep.status = lesson ? 'todo' : 'done';
    lessonStep.cur = lesson ? 0 : 1;
    lessonStep.max = 1;
    lessonStep.unit = '课';
    lessonStep.reward = '继承本课词句语法';

    var wordSub = preview.length
      ? '今天先过：' + preview.map(function (v) { return v.w; }).join(' · ')
      : '按阶段词库分组练，先认词再拼写';
    if (stage === 'N4') wordSub += ' · 已继承汉字 ' + inherited.length + ' 个';
    var wordStep = planStep(stem + '-words', 2,
      '攻克 ' + stage + ' 核心词汇 ' + wordCount + ' 个', wordSub, '词汇',
      stage === 'N5' ? '卡片快刷 8 词' : (stage === 'N4' ? '字块拼词 10 词' : '快刷 12 个高频词'),
      stage === 'N4' ? 'wordTiles' : 'wordQuick',
      { level: stage, count: wordCount });
    wordStep.cur = wordsDone ? wordCount : Math.min(wordCount, wordsToday);
    wordStep.max = wordCount;
    wordStep.unit = '词';
    wordStep.reward = '写入记忆曲线';
    if (preview.length) {
      wordStep.extraWords = preview;
      wordStep.words = preview;
    }
    if (stage === 'N4') wordStep.payload.kanji = inherited.slice(0, 12);
    if (wordsDone) wordStep.status = 'done';

    var grammarToday = 0;
    if (YQ && typeof YQ.todayCount === 'function') {
      try { grammarToday = Math.max(0, Math.min(grammarCount, num(YQ.todayCount(), 0))); } catch (e) { grammarToday = 0; }
    }
    var grammarStep = planStep(stem + '-grammar', 3,
      stage + (stage === 'N5' ? ' 入门语法 ' : ' JLPT 语法 ') + grammarCount + ' 题',
      stage === 'N5' ? '从 N5 基础句型里抽 5 题，先建立语法手感'
        : (stage === 'N4' ? 'N4 核心句型 8 题，配合刚练的单词一起记'
          : stage + ' 考试高频语法 10 题，按题型集中突破'),
      '语法', '做 ' + grammarCount + ' 题', 'grammar',
      { level: stage, count: grammarCount });
    if (!ctx.stageGrammarCount) grammarStep.status = 'done';
    grammarStep.cur = grammarStep.status === 'done' ? grammarCount : grammarToday;
    grammarStep.max = grammarCount;
    grammarStep.unit = '题';
    grammarStep.reward = '专项错因诊断';

    var initDue = Math.max(ctx.due, 0);
    var reviewStep = planStep(stem + '-review', 4,
      highStage ? '清空错题与到期遗忘复习' : '清空今日到期遗忘复习',
      highStage ? '先把错题本清掉，再按 FSRS 到期顺序深挖记忆曲线'
        : '按 FSRS 到期顺序复习，把今天的词和语法固定下来',
      highStage ? '冲刺' : '复习', '开始复习', 'review',
      { includeWrong: highStage });
    if (ctx.due === 0 && ctx.wrongGrammar === 0) reviewStep.status = 'done';
    reviewStep.cur = reviewStep.status === 'done' ? 1 : 0;
    reviewStep.max = 1;
    reviewStep.unit = '轮';
    reviewStep.sub = initDue > 0
      ? ('当前有 ' + initDue + ' 项待复习，趁热巩固')
      : (ctx.wrongGrammar > 0
        ? ('错题本还有 ' + ctx.wrongGrammar + ' 道待清，趁热巩固')
        : '今日零到期积压，已自动达成 ✓');
    reviewStep.reward = '升入熟悉/巩固';

    var summary = stage === 'N5'
      ? '已会五十音，进入 N5 主线：核心课与例句 → N5 单词 → 入门语法 5 题 → 巩固复习'
      : (stage === 'N4'
        ? 'N4 进阶：N4 主线课与例句 → 10 个 N4 单词 + 已继承汉字 → 8 道 N4 语法 → FSRS 巩固复习'
        : stage + ' 冲刺：主线课与例句 → 12 个高频词 → 10 道 JLPT 语法 → 错题本 + FSRS 深度巩固');

    return { summary: summary, steps: [lessonStep, wordStep, grammarStep, reviewStep] };
  }

  function getStagePlan() {
    var ctx = buildContext();
    var built = ctx.stage === 'S0' ? buildS0Plan(ctx) : buildStagePlan(ctx);
    var steps = list(built.steps);
    var doneSteps = settlePlanSteps(steps);
    return {
      stage: ctx.stage,
      stageLabel: stageLabel(ctx.stage),
      summary: str(built.summary),
      totalSteps: steps.length,
      doneSteps: doneSteps,
      steps: steps
    };
  }

  function openStageWordDrill(mode, level) {
    var lv = normalizeStage(level);
    if (!lv) return false;
    var drills = global.YQ.WordDrills;
    var fn = mode === 'tiles' ? 'openTiles' : 'openQuickCards';
    return callFn(drills, fn, [{ level: lv }]);
  }

  function runPlanStep(step) {
    var target = step;
    if (typeof step === 'string') {
      var plan = getStagePlan();
      target = null;
      list(plan.steps).forEach(function (row) {
        if (!target && row.id === step) target = row;
      });
    }
    if (!target || typeof target !== 'object') return null;

    var payload = target.payload && typeof target.payload === 'object' ? target.payload : {};
    var act = str(target.act);

    switch (act) {
      case 'kanaSync':
        if (!callFn(global.YQ.KanaDrills, 'openSyncDrill')) go('/learn');
        break;
      case 'wordTilesUnlocked':
        if (target.status === 'locked') {
          if (!callFn(global.YQ.KanaDrills, 'openSyncDrill')) go('/learn');
          break;
        }
        if (!openUnlockedWordDrill('tiles')) go('/learn/words');
        break;
      case 's0Listen':
        if (!go('/lesson/' + encodeURIComponent(str(payload.lessonId) || 'l01'))) go('/learn');
        break;
      case 'lesson':
        if (payload.lessonId) go('/lesson/' + encodeURIComponent(str(payload.lessonId)));
        else if (!go('/learn')) go('/home');
        break;
      case 'wordQuick':
        if (!openStageWordDrill('quick', payload.level)) openUnlockedWordDrill('quick');
        break;
      case 'wordTiles':
        if (!openStageWordDrill('tiles', payload.level)) openUnlockedWordDrill('tiles');
        break;
      case 'grammar':
        var level = normalizeStage(payload.level) || getCurrentStage().stage;
        var count = clamp(num(payload.count, 5), 1, 20);
        var questions = stageGrammarQuestions(level, count);
        if (!startGrammarDrill(target.title, stageLabel(level) + ' · ' + count + ' 题',
            questions, level, 'plan')) {
          go('/practice');
        }
        break;
      case 'review':
        if (payload.includeWrong) {
          var wrongQuestions = wrongGrammarQuestions(10);
          if (wrongQuestions.length && startGrammarDrill('错题 + FSRS 深度巩固',
              '错题本 · ' + wrongQuestions.length + ' 题', wrongQuestions,
              getCurrentStage().stage, 'plan')) {
            return target;
          }
        }
        if (!go('/review')) go('/home');
        break;
      default:
        return runNextStep(target);
    }
    return target;
  }

  // -------------------------------------------------------------------------
  // snapshot
  // -------------------------------------------------------------------------
  function getSnapshot() {
    var ctx = buildContext();
    // Late backfill: state modules may finish loading after this file does.
    if (!profile.stageConfirmed) {
      var lessons = ctx.state && ctx.state.lessons;
      var hasCompletedLesson = !!(lessons && typeof lessons === 'object' &&
        Object.keys(lessons).length >= 1);
      if (hasCompletedLesson || answeredKanaCount(ctx.stats) >= 10) {
        profile.stageConfirmed = true;
      }
    }
    var funnel = collectFunnel(ctx.learned, ctx.stats, ctx.state, ctx.cards);
    var activeIdx = STAGES.indexOf(ctx.stage);
    var startIdx = STAGES.indexOf(ctx.startStage);
    var next = computeNextStep(ctx);

    var stages = STAGES.map(function (id, i) {
      var progress = stageLessonProgress(id);
      var pct = id === 'S0'
        ? ctx.kanaPct
        : (progress.total ? Math.round((progress.done / progress.total) * 100) : 0);
      return {
        id: id,
        name: STAGE_NAMES[id] || '',
        done: i < activeIdx,
        cur: i === activeIdx,
        locked: i > activeIdx,
        inherited: i < startIdx,
        lessonsDone: progress.done,
        lessonsTotal: progress.total,
        pct: pct
      };
    });

    return {
      startStage: ctx.startStage,
      activeStage: ctx.stage,
      stageIndex: activeIdx,
      stageLabel: stageLabel(ctx.stage),
      nextStage: activeIdx >= 0 && activeIdx < STAGES.length - 1 ? STAGES[activeIdx + 1] : '',
      stages: stages,
      profile: copyProfile(),

      kana: {
        count: ctx.learnedCount,
        total: 92,
        pct: ctx.kanaPct,
        inherited: ctx.startStage !== 'S0',
        weak: ctx.weakKana
      },
      learnedKana: ctx.learnedCount,
      learnedKanaCount: ctx.learnedCount,
      totalKana: 92,
      kanaPct: ctx.kanaPct,

      words: {
        enrolled: list(profile.enrolledWords).length,
        unlocked: ctx.unlockedWords.length,
        practiced: ctx.practicedWords,
        unpracticed: ctx.enrolledUnpracticed.length,
        due: ctx.due
      },
      unlockedWords: ctx.unlockedWords,
      unlockedWordCount: ctx.unlockedWords.length,

      kanji: {
        inherited: ctx.inheritedKanji.list.length,
        sources: ctx.inheritedKanji.sources
      },
      inheritedKanji: ctx.inheritedKanji.list,
      inheritedKanjiCount: ctx.inheritedKanji.list.length,

      grammar: {
        wrong: ctx.wrongGrammar,
        stageQuestions: ctx.stageGrammarCount
      },
      wrongGrammar: ctx.wrongGrammar,
      dueCount: ctx.due,

      funnel: funnel.totals,
      funnelTotal: funnel.total,
      funnelByDomain: funnel.byDomain,
      funnelLabels: FUNNEL_LABELS,

      chain: {
        kana: ctx.learnedCount,
        words: ctx.unlockedWords.length,
        kanji: ctx.inheritedKanji.list.length,
        grammar: ctx.stageGrammarCount
      },
      next: next
    };
  }

  // -------------------------------------------------------------------------
  // real-time accumulation gain pulse
  // -------------------------------------------------------------------------
  var ACCUM_KEY = 'yq_accum_v1';
  var GAIN_THROTTLE_MS = 900;
  var GAIN_VISIBLE_MS = 2400;

  var gainHostEl = null;
  var gainPillEl = null;
  var gainHideTimer = null;
  var gainRemoveTimer = null;
  var gainLastAt = 0;
  var lastUnlockedCount = -1;
  var lastKanjiCount = -1;

  function dayKey() {
    var d = new Date();
    var month = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (month < 10 ? '0' + month : month) +
      '-' + (day < 10 ? '0' + day : day);
  }

  function freshAccum() {
    return { totalPulses: 0, byKind: {}, todayGains: 0, day: '' };
  }

  function readAccum() {
    var out = freshAccum();
    var raw = null;
    try { raw = global.localStorage.getItem(ACCUM_KEY); } catch (e) { raw = null; }
    if (raw) {
      var parsed = null;
      try { parsed = JSON.parse(raw); } catch (e2) { parsed = null; }
      if (parsed && typeof parsed === 'object') {
        out.totalPulses = Math.max(0, num(parsed.totalPulses, 0));
        out.todayGains = Math.max(0, num(parsed.todayGains, 0));
        out.day = str(parsed.day);
        if (parsed.byKind && typeof parsed.byKind === 'object' && !Array.isArray(parsed.byKind)) {
          Object.keys(parsed.byKind).forEach(function (kind) {
            if (!kind) return;
            out.byKind[kind] = Math.max(0, num(parsed.byKind[kind], 0));
          });
        }
      }
    }
    var today = dayKey();
    if (out.day !== today) {
      out.day = today;
      out.todayGains = 0;
    }
    return out;
  }

  function saveAccum(data) {
    try { global.localStorage.setItem(ACCUM_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
    return data;
  }

  function bumpAccum(kind) {
    var data = readAccum();
    data.totalPulses = num(data.totalPulses, 0) + 1;
    data.byKind[kind] = num(data.byKind[kind], 0) + 1;
    data.todayGains = num(data.todayGains, 0) + 1;
    data.day = dayKey();
    return saveAccum(data);
  }

  function refreshGainCounters() {
    try { lastUnlockedCount = getUnlockedWords(120).length; } catch (e) { /* ignore */ }
    try { lastKanjiCount = getInheritedKanji().list.length; } catch (e2) { /* ignore */ }
  }

  function ensureGainHost() {
    if (!global.document || !global.document.body) return null;
    var host = global.document.getElementById('yq-gain-host');
    if (!host) {
      host = global.document.createElement('div');
      host.id = 'yq-gain-host';
      host.className = 'gain-toast-host';
      host.setAttribute('aria-live', 'polite');
      host.setAttribute('aria-atomic', 'true');
      global.document.body.appendChild(host);
    }
    host.style.pointerEvents = 'none';
    gainHostEl = host;
    return host;
  }

  function gainMessage(kind, info) {
    if (info && info.note) return '✦ ' + str(info.note);
    if (kind === 'kana') {
      var unlockedNow = getUnlockedWords(120).length;
      var wordDelta = unlockedNow - lastUnlockedCount;
      var previousWords = lastUnlockedCount;
      lastUnlockedCount = unlockedNow;
      if (previousWords >= 0 && wordDelta > 0) {
        return '✦ 假名积累 +1 · 新解锁 ' + wordDelta + ' 个可拼单词！';
      }
      return '✦ 假名熟练 +1 · 已掌握 ' +
        learnedCountOf(buildLearnedMap(readKanaStats(), appState())) + ' 假名';
    }
    if (kind === 'word') {
      var kanjiNow = getInheritedKanji().list.length;
      var kanjiDelta = kanjiNow - lastKanjiCount;
      var previousKanji = lastKanjiCount;
      lastKanjiCount = kanjiNow;
      if (previousKanji >= 0 && kanjiDelta > 0) {
        return '✦ 词汇入库 +1 · 新点亮 ' + kanjiDelta + ' 个关联汉字！';
      }
      return '✦ 词汇积累 +1 · 已入库单词稳步增长';
    }
    if (kind === 'lesson') {
      return '✦ 完课勋章 +1 · 已继承 ' + num(info.wordsAdded, 0) + ' 词入主线';
    }
    if (kind === 'kanji') {
      return '✦ 汉字点亮 +1 · 书写记忆已记录';
    }
    if (kind === 'grammar') {
      return '✦ 语法实战 +' + (num(info.correct, 0) || 1) + ' · 错题已同步巩固队列';
    }
    if (kind === 'review') {
      return '✦ 记忆升阶 +1 · 遗忘曲线稳定度提升';
    }
    if (kind === 'lab') {
      return '✦ 自写词收录 +1 · 已加入词库与复习队列';
    }
    return '✦ 积累 +1 · 学习记录已同步';
  }

  function pulseGain(kind, info) {
    try {
      kind = str(kind || 'gain');
      info = info && typeof info === 'object' ? info : {};

      var message = gainMessage(kind, info);
      refreshGainCounters();
      bumpAccum(kind);

      ensureStyles();
      var host = ensureGainHost();
      if (!host || !global.document) return false;

      var at = now();
      var throttled = !!(gainPillEl && gainPillEl.parentNode === host &&
        (at - gainLastAt) < GAIN_THROTTLE_MS);
      gainLastAt = at;

      var pill = gainPillEl && gainPillEl.parentNode === host ? gainPillEl : null;
      if (!pill) {
        pill = global.document.createElement('div');
        pill.className = 'gain-pill';
        pill.setAttribute('role', 'status');
        host.appendChild(pill);
      }
      gainPillEl = pill;
      pill.textContent = message;

      if (gainHideTimer) {
        try { global.clearTimeout(gainHideTimer); } catch (e) { /* ignore */ }
        gainHideTimer = null;
      }
      if (gainRemoveTimer) {
        try { global.clearTimeout(gainRemoveTimer); } catch (e2) { /* ignore */ }
        gainRemoveTimer = null;
      }

      if (!throttled) {
        pill.classList.remove('show');
        // Reading offsetWidth restarts the enter transition when a pill is replaced.
        if (pill.offsetWidth) { /* force reflow */ }
      }
      pill.classList.add('show');

      gainHideTimer = global.setTimeout(function () {
        if (!gainPillEl) return;
        gainPillEl.classList.remove('show');
        gainRemoveTimer = global.setTimeout(function () {
          if (gainPillEl && gainPillEl.parentNode) {
            gainPillEl.parentNode.removeChild(gainPillEl);
          }
          gainPillEl = null;
          gainRemoveTimer = null;
        }, 220);
      }, GAIN_VISIBLE_MS);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Seed the cross-module baselines once all data modules have loaded.
  refreshGainCounters();

  // -------------------------------------------------------------------------
  // cross-module linkage banner
  // -------------------------------------------------------------------------
  function totalLessonsDone() {
    var done = 0;
    STAGES.forEach(function (stage) {
      done += stageLessonProgress(stage).done;
    });
    return done;
  }

  // The old yellow "⇄ 联动积累" strip sat at the top of 五十音 / 词库 / 复习 /
  // 汉字 and pushed users sideways (e.g. 五十音 → 词库) before they finished the
  // page they were on. Every hub already explains its own funnel inline, so the
  // banner now renders nothing. The function stays on YQ.Progress (same name,
  // same signature, still a string) so no caller or guide can break.
  function renderLinkBanner(screenId) {
    return '';
  }

  // -------------------------------------------------------------------------
  // accumulation trophy dashboard (/me)
  // -------------------------------------------------------------------------
  function barPct(value, total) {
    var t = num(total, 0);
    if (t <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((num(value, 0) / t) * 100)));
  }

  function grammarRightCount(state) {
    var idx = questions().byId;
    var right = 0;
    list(state.history).forEach(function (entry) {
      if (!entry) return;
      var qids = list(entry.qids);
      var answers = list(entry.answers);
      qids.forEach(function (qid, i) {
        var q = idx[str(qid)];
        if (q && answerCorrect(q, answers[i])) right++;
      });
    });
    return right;
  }

  function writtenKanjiCount(state, cards, inherited) {
    var count = 0;
    list(inherited).forEach(function (row) {
      if (!row) return;
      var ch = str(row.c || row.kanji);
      if (ch && isKanjiWritten(ch, state, cards)) count++;
    });
    return count;
  }

  function renderAccumulationDashboard() {
    ensureStyles();
    var ctx;
    try { ctx = buildContext(); } catch (e) { return ''; }

    var funnel = collectFunnel(ctx.learned, ctx.stats, ctx.state, ctx.cards).totals;
    var funnelTotal = 0;
    funnel.forEach(function (count) { funnelTotal += count; });

    var segments = funnel.map(function (count, i) {
      var pct = funnelTotal ? (count / funnelTotal) * 100 : 0;
      return '<i class="fn-seg fn-s' + i + '" style="width:' + pct.toFixed(2) + '%"></i>';
    }).join('');

    var legend = funnel.map(function (count, i) {
      return '<span class="spine-leg"><i class="dot d' + i + '"></i>' +
        esc(FUNNEL_LABELS[i]) + '<b>' + count + '</b></span>';
    }).join('');

    var accum = readAccum();
    var kanaLearned = ctx.learnedCount;
    var learnedWords = ctx.practicedWords + ctx.enrolledUnpracticed.length;
    var unlockedWordsCount = ctx.unlockedWords.length;
    var inheritedKanjiCount = ctx.inheritedKanji.list.length;
    var writtenKanji = writtenKanjiCount(ctx.state, ctx.cards, ctx.inheritedKanji.list);
    var lessonsDone = totalLessonsDone();
    var grammarRight = grammarRightCount(ctx.state);
    var wrongCount = ctx.wrongGrammar;

    var pillars = [
      {
        name: '五十音点亮', to: '/learn',
        value: kanaLearned + ' / 208',
        sub: '已学假名自动解锁真实可拼词',
        pct: barPct(kanaLearned, 208)
      },
      {
        name: '词汇金库', to: '/learn/words',
        value: '已学 ' + learnedWords + ' 词 · 可学 ' + unlockedWordsCount,
        sub: '课程词与自写词都汇入这一库',
        pct: barPct(learnedWords, learnedWords + unlockedWordsCount)
      },
      {
        name: '汉字点亮', to: '/learn/kanji',
        value: '词中已见 ' + inheritedKanjiCount + ' · 手写 ' + writtenKanji,
        sub: '从学过的词里提取，写一遍记得更牢',
        pct: barPct(writtenKanji, Math.max(inheritedKanjiCount, 1))
      },
      {
        name: '系统课勋章', to: '/learn/lessons',
        value: lessonsDone + ' / 30 课',
        sub: '完课会继承本课词、汉字与语法',
        pct: barPct(lessonsDone, 30)
      },
      {
        name: '语法攻克', to: '/practice',
        value: '累计答对 ' + grammarRight + ' 题 · 待清错题 ' + wrongCount,
        sub: '错题优先回到巩固队列，清零即毕业',
        pct: barPct(grammarRight, grammarRight + wrongCount)
      }
    ];

    var grid = pillars.map(function (pillar, i) {
      return '<button type="button" class="accum-pillar' +
          (i === pillars.length - 1 ? ' wide' : '') + '" data-act="goto" data-to="' +
          esc(pillar.to) + '">' +
        '<span class="accum-pillar-top">' +
          '<span class="accum-pillar-name">' + esc(pillar.name) + '</span>' +
          '<span class="accum-pillar-val">' + esc(pillar.value) + '</span>' +
        '</span>' +
        '<span class="accum-bar" aria-hidden="true"><i style="width:' + pillar.pct + '%"></i></span>' +
        '<span class="accum-pillar-sub">' + esc(pillar.sub) + '</span>' +
      '</button>';
    }).join('');

    return '<section class="card accum-dash" data-guide="me-trophy">' +
      '<header class="accum-head">' +
        '<div>' +
          '<h2 class="accum-title">我的日语积累总账本</h2>' +
          '<p class="accum-sub">词、字、语法与课程互相喂养，每次练习都在加厚底子</p>' +
        '</div>' +
        '<div class="accum-badges">' +
          '<span class="accum-stage">' + esc(ctx.stage) + '</span>' +
          '<span class="accum-today">今日积累 +' + num(accum.todayGains, 0) + ' 次</span>' +
        '</div>' +
      '</header>' +
      '<div class="accum-funnel" aria-label="六级掌握漏斗">' +
        '<div class="spine-fbar" role="img" aria-label="掌握度分布">' + segments + '</div>' +
        '<div class="spine-legend">' + legend + '</div>' +
      '</div>' +
      '<div class="accum-pillar-grid" aria-label="五大积累支柱">' + grid + '</div>' +
    '</section>';
  }

  // -------------------------------------------------------------------------
  // styles (self-contained; no external CSS edits required)
  // -------------------------------------------------------------------------
  function ensureStyles() {
    if (!global.document || typeof global.document.createElement !== 'function') return;
    if (global.document.getElementById('yq-progress-styles')) return;
    var css = [
      '.spine-card{position:relative;display:flex;flex-direction:column;gap:13px;padding:16px;margin:0 0 14px;border:1px solid var(--line);background:var(--card);overflow:hidden;}',
      '.spine-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--ink);}',
      '.spine-head{display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.spine-stage{display:flex;align-items:center;gap:10px;min-width:0;}',
      '.spine-badge{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:34px;padding:0 8px;background:var(--ink);color:var(--card);font-family:var(--font-display);font-weight:700;font-size:15px;letter-spacing:.02em;flex:none;}',
      '.spine-stage b{display:block;font-size:14px;color:var(--ink);line-height:1.25;}',
      '.spine-stage em{display:block;font-style:normal;font-size:12.5px;color:var(--ink3);margin-top:3px;line-height:1.45;}',
      '.spine-change{border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-size:12.5px;padding:7px 10px;white-space:nowrap;cursor:pointer;flex:none;}',
      '.qsb-main{flex:1 1 auto;min-width:0;}',
      '.quest-stage-bar .spine-badge{height:30px;min-width:40px;font-size:14px;}',
      '.spine-ladder{display:flex;align-items:stretch;gap:3px;}',
      '.spine-node{flex:1 1 0;min-width:0;padding:7px 2px 6px;border:1px solid var(--line);background:var(--surface-soft);text-align:center;}',
      '.spine-node b{display:block;font-family:var(--font-display);font-size:13px;letter-spacing:.03em;color:var(--ink3);}',
      '.spine-node em{display:block;font-style:normal;font-size:12.5px;margin-top:2px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.spine-node.done{border-color:var(--line-strong);background:var(--surface-muted);}',
      '.spine-node.done b{color:var(--ink2);}',
      '.spine-node.cur{border-color:var(--ink);background:var(--ink);}',
      '.spine-node.cur b,.spine-node.cur em{color:var(--card);}',
      '.spine-node.locked{opacity:.55;background:transparent;}',
      '.spine-arrow{flex:none;font-size:12px;color:var(--ink3);line-height:1;align-self:center;}',
      '.spine-funnel{display:flex;flex-direction:column;gap:7px;}',
      '.spine-fbar{display:flex;height:12px;border:1px solid var(--line);background:var(--surface-soft);overflow:hidden;}',
      '.fn-seg{height:100%;min-width:0;transition:width .25s ease;}',
      '.fn-s0{background:var(--line);}',
      '.fn-s1{background:var(--line-strong);}',
      '.fn-s2{background:var(--ink3);}',
      '.fn-s3{background:var(--signal);}',
      '.fn-s4{background:var(--ink2);}',
      '.fn-s5{background:var(--ink);}',
      '.spine-legend{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:3px;}',
      '.spine-leg{display:flex;align-items:center;gap:3px;min-width:0;font-size:12px;color:var(--ink3);white-space:nowrap;}',
      '.spine-leg b{font-family:var(--font-mono);font-size:12px;color:var(--ink2);font-weight:700;margin-left:auto;}',
      '.spine-leg .dot{width:6px;height:6px;flex:none;background:var(--line-strong);}',
      '.spine-leg .d0{background:var(--line);}',
      '.spine-leg .d1{background:var(--line-strong);}',
      '.spine-leg .d2{background:var(--ink3);}',
      '.spine-leg .d3{background:var(--signal);}',
      '.spine-leg .d4{background:var(--ink2);}',
      '.spine-leg .d5{background:var(--ink);}',
      '.spine-chain{display:flex;flex-wrap:wrap;align-items:center;gap:4px;}',
      '.chain-pill{border:1px solid var(--line);background:var(--surface-soft);color:var(--ink2);font-size:12.5px;padding:5px 8px;cursor:pointer;line-height:1.3;}',
      '.chain-pill b{color:var(--ink);font-family:var(--font-mono);font-size:12.5px;}',
      '.chain-pill:active{background:var(--ink);color:var(--card);}',
      '.chain-pill:active b{color:var(--card);}',
      '.chain-arrow{color:var(--ink3);font-size:12.5px;}',
      '.gain-toast-host{position:fixed;left:50%;bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:1400;display:flex;flex-direction:column;align-items:center;gap:6px;width:max-content;max-width:calc(100vw - 28px);transform:translateX(-50%);pointer-events:none!important;}',
      '.gain-pill{pointer-events:none!important;max-width:100%;padding:9px 14px;border:1px solid var(--ink);border-radius:999px;background:var(--ink);color:var(--card);font-size:12.5px;font-weight:600;line-height:1.4;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.18);opacity:0;transform:translateY(10px) scale(.97);transition:opacity .18s ease,transform .18s ease;}',
      '.gain-pill.show{opacity:1;transform:translateY(0) scale(1);}',
      '.link-banner{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0 0;padding:9px 11px;border:1px solid var(--line);border-left:3px solid var(--signal);background:var(--surface-soft);}',
      '.link-tag{flex:none;padding:3px 7px;border:1px solid var(--line);background:var(--card);color:var(--ink3);font-family:var(--font-display);font-size:12px;letter-spacing:.08em;white-space:nowrap;}',
      '.link-text{flex:1 1 200px;min-width:0;font-size:13px;line-height:1.55;color:var(--ink2);}',
      '.link-cta{flex:none;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:13px;font-weight:600;padding:7px 10px;white-space:nowrap;cursor:pointer;}',
      '.link-cta:active{background:var(--ink);color:var(--card);}',
      '.accum-dash{display:flex;flex-direction:column;gap:13px;padding:16px;margin:0 0 14px;}',
      '.accum-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.accum-title{margin:0;font-size:15px;line-height:1.35;color:var(--ink);letter-spacing:.01em;}',
      '.accum-sub{margin:4px 0 0;font-size:12.5px;line-height:1.5;color:var(--ink3);}',
      '.accum-badges{display:flex;flex:none;flex-direction:column;align-items:flex-end;gap:5px;}',
      '.accum-stage{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:30px;padding:0 8px;background:var(--ink);color:var(--card);font-family:var(--font-display);font-weight:700;font-size:13px;}',
      '.accum-today{padding:3px 6px;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink2);font-family:var(--font-mono);font-size:12px;white-space:nowrap;}',
      '.accum-funnel{display:flex;flex-direction:column;gap:7px;}',
      '.accum-pillar-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;}',
      '.accum-pillar{display:flex;flex-direction:column;gap:6px;min-width:0;padding:9px 10px;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink);text-align:left;cursor:pointer;}',
      '.accum-pillar:active{background:var(--surface-muted);}',
      '.accum-pillar.wide{grid-column:1 / -1;}',
      '.accum-pillar-top{display:flex;align-items:baseline;justify-content:space-between;gap:6px;}',
      '.accum-pillar-name{font-size:13.5px;font-weight:700;color:var(--ink);white-space:nowrap;}',
      '.accum-pillar-val{font-family:var(--font-mono);font-size:12px;line-height:1.4;color:var(--ink2);text-align:right;}',
      '.accum-bar{display:block;height:5px;border:1px solid var(--line);background:var(--card);overflow:hidden;}',
      '.accum-bar i{display:block;height:100%;background:var(--ink);transition:width .25s ease;}',
      '.accum-pillar-sub{font-size:12px;line-height:1.45;color:var(--ink3);}',
      '@media(min-width:640px){.gain-toast-host{bottom:24px;}}',
      '.stage-onboard{display:flex;flex-direction:column;gap:9px;padding:14px;margin:0 0 12px;border:1px solid var(--line-strong);border-left:3px solid var(--signal);background:var(--card);}',
      '.stage-onboard h3{margin:0;font-size:15px;line-height:1.45;color:var(--ink);}',
      '.stage-onboard p{margin:0;font-size:12.5px;line-height:1.55;color:var(--ink3);}',
      '.stage-onboard-btns{display:flex;flex-direction:column;gap:8px;margin-top:3px;}',
      '.stage-onboard-btn{min-height:48px;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink2);font-size:14px;font-weight:600;padding:11px 13px;text-align:left;cursor:pointer;}',
      '.stage-onboard-btn.primary{border-color:var(--signal)!important;background:var(--signal)!important;color:var(--signal-ink)!important;font-weight:700;}',
      '.stage-onboard-btn:active{background:var(--surface-muted);}',
      '.stage-onboard-btn.primary:active{background:var(--ink2);}',
      '.spine-cta{display:flex;flex-direction:column;gap:2px;width:100%;border:1px solid var(--ink);background:var(--ink);color:var(--card);padding:11px 13px;text-align:left;cursor:pointer;}',
      '.spine-cta:disabled{opacity:.55;cursor:default;}',
      '.spine-cta .cta-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;}',
      '.spine-cta .cta-title{font-size:15px;font-weight:700;line-height:1.35;}',
      '.spine-cta .cta-mins{font-family:var(--font-mono);font-size:12px;opacity:.75;white-space:nowrap;}',
      '.spine-cta .cta-reason{font-size:12.5px;line-height:1.5;opacity:.85;}',
      '.handoff-card{margin:12px 0 0;padding:11px 12px;border:1px solid var(--line-strong);border-left:3px solid var(--ink);background:var(--surface-soft);}',
      '.handoff-kicker{font-family:var(--font-display);font-size:12px;letter-spacing:.12em;color:var(--ink3);text-transform:uppercase;}',
      '.handoff-sub{font-size:12.5px;color:var(--ink3);margin-top:3px;line-height:1.5;}',
      '.handoff-btns{display:flex;flex-direction:column;gap:6px;margin-top:8px;}',
      '.handoff-btn{display:block;width:100%;min-height:44px;border:1px solid var(--ink);background:var(--card);color:var(--ink);padding:10px 11px;text-align:left;font-size:13.5px;font-weight:600;cursor:pointer;}',
      '.handoff-btn:active{background:var(--ink);color:var(--card);}',
      '.yq-progress-modal{position:fixed;top:0;right:0;bottom:0;left:0;z-index:1200;display:flex;align-items:flex-end;justify-content:center;}',
      '.yq-progress-mask{position:absolute;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,.44);}',
      '.yq-progress-dialog{position:relative;width:100%;max-width:520px;max-height:82vh;overflow:auto;background:var(--card);border-top:1px solid var(--ink);padding:16px 15px 18px;box-sizing:border-box;}',
      '.yq-progress-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.yq-progress-head h3{margin:0;font-size:16px;color:var(--ink);letter-spacing:.02em;}',
      '.yq-progress-head p{margin:5px 0 0;font-size:13px;line-height:1.6;color:var(--ink3);}',
      '.yq-progress-close{flex:none;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink2);width:28px;height:28px;line-height:1;font-size:13px;cursor:pointer;}',
      '.yq-stage-list{display:flex;flex-direction:column;gap:6px;margin-top:13px;}',
      '.yq-stage-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--line);background:var(--surface-soft);padding:11px 12px;cursor:pointer;text-align:left;}',
      '.yq-stage-opt.cur{border-color:var(--ink);box-shadow:inset 3px 0 0 var(--ink);}',
      '.yq-stage-name{font-size:14.5px;font-weight:700;color:var(--ink);}',
      '.yq-stage-name span{font-size:12px;font-weight:400;color:var(--ink3);margin-left:6px;}',
      '.yq-stage-desc{display:block;font-size:12.5px;color:var(--ink3);margin-top:3px;line-height:1.5;}',
      '.yq-stage-go{font-family:var(--font-mono);font-size:12px;color:var(--ink2);white-space:nowrap;}',
      '.yq-progress-note{margin:12px 0 0;font-size:12.5px;line-height:1.55;color:var(--ink3);}',
      '@media(min-width:640px){.yq-progress-modal{align-items:center;}.yq-progress-dialog{border:1px solid var(--line-strong);}}'
    ].join('\n');

    var style = global.document.createElement('style');
    style.id = 'yq-progress-styles';
    style.type = 'text/css';
    style.appendChild(global.document.createTextNode(css));
    var head = global.document.head || global.document.documentElement;
    if (head) head.appendChild(style);
  }

  // -------------------------------------------------------------------------
  // home spine renderer
  // -------------------------------------------------------------------------
  function renderHomeSpine() {
    ensureStyles();
    var snap = getSnapshot();

    // First run only: one calm, thumb-friendly starting-point choice.
    var onboard = '';
    if (!snap.profile.stageConfirmed) {
      onboard = '<section class="card stage-onboard" data-stage-onboard="1">' +
        '<h3>选择你的当前起点，系统将按阶段循序渐进排课</h3>' +
        '<p>只需要选一次，之后随时可以在「切换阶段」里改；已学记录不会清空。</p>' +
        '<div class="stage-onboard-btns">' +
          '<button type="button" class="stage-onboard-btn primary" data-prog-confirm="S0">🌱 零基础 · 从五十音开始 (S0)</button>' +
          '<button type="button" class="stage-onboard-btn" data-prog-confirm="N5">🚀 已会五十音 · 从 N5 词句起步</button>' +
          '<button type="button" class="stage-onboard-btn" data-prog-act="stageModal">🎯 已有基础 · 选 N4–N1</button>' +
        '</div>' +
      '</section>';
    }

    // /home stays ultra-clean: just the stage + inheritance strip.
    // The 6-tier funnel and 5-pillar analytics live on /me only.
    return onboard + '<section class="quest-stage-bar" data-guide="home-spine">' +
      '<span class="spine-badge">' + esc(snap.activeStage) + '</span>' +
      '<div class="qsb-main">' +
        '<b>' + esc(snap.stageLabel) + '</b>' +
        '<span>已掌握 ' + snap.chain.kana + ' 假名 · 解锁 ' + snap.chain.words + ' 词' +
          (snap.activeStage !== 'S0' ? ' · 汉字 ' + snap.chain.kanji : '') + '</span>' +
      '</div>' +
      '<button type="button" class="spine-change" data-prog-act="stageModal">切换阶段 ▾</button>' +
    '</section>';
  }

  // -------------------------------------------------------------------------
  // handoff card renderer
  // -------------------------------------------------------------------------
  function renderHandoffCard(from, ctx) {
    ensureStyles();
    from = str(from || 'kana').toLowerCase();
    if (typeof ctx === 'string') ctx = { lessonId: ctx };
    ctx = ctx || {};

    var lesson = null;
    if (ctx.lesson && typeof ctx.lesson === 'object') lesson = ctx.lesson;
    else if (ctx.i && (ctx.words || ctx.sec || ctx.t)) lesson = ctx;
    else if (ctx.lessonId || ctx.id || ctx.lid) lesson = findLesson(ctx.lessonId || ctx.id || ctx.lid);

    var buttons = [];
    function add(act, label, lessonId) {
      if (buttons.length >= 2) return;
      buttons.push({ act: act, label: label, lessonId: lessonId || '' });
    }

    if (from === 'kana') {
      var unlocked = getUnlockedWords(12);
      if (unlocked.length) {
        add('tiles', '用刚学会的假名拼 ' + Math.min(unlocked.length, 6) + ' 个词 →');
        if (hasFn(global.YQ.WordDrills, 'openQuickCards')) add('quick', '卡片快刷（已解锁词）→');
      } else {
        add('sync', '平片同步练 →');
      }
    } else if (from === 'lesson' || from === 'lessondone') {
      if (lesson) {
        var words = lessonWords(lesson);
        var qs = getLessonGrammarQuestions(lesson);
        var kanji = lessonKanji(lesson);
        if (words.length) add('lessonWords', '练本课单词（' + words.length + '）→', lesson.i);
        if (qs.length) add('lessonGrammar', '本课语法（' + qs.length + ' 题）→', lesson.i);
        if (!buttons.length && kanji.length) add('lessonKanji', '看本课汉字（' + kanji.length + '）→', lesson.i);
        if (!buttons.length) add('review', '到期复习 →');
      } else {
        add('tiles', '去练已解锁单词 →');
      }
    } else if (from === 'words' || from === 'word') {
      var inherited = getInheritedKanji();
      if (inherited.list.length) add('kanji', '复习已继承汉字（' + inherited.list.length + '）→');
      add('review', 'FSRS 到期复习 →');
    } else if (from === 'kanji') {
      add('tiles', '用已解锁词巩固读音 →');
      add('review', '到期复习 →');
    } else {
      add('tiles', '字块拼词（已解锁词）→');
      add('review', '到期复习 →');
    }

    if (!buttons.length) return '';

    var subtitle = from === 'kana'
      ? '刚练完的假名，马上变成真实单词。'
      : (from === 'lesson' || from === 'lessondone'
        ? '本课的词、语法、汉字都能接着练。'
        : '把这一轮的战果接到下一环。');

    var html = buttons.map(function (button) {
      return '<button type="button" class="handoff-btn" data-prog-handoff="' + esc(button.act) + '"' +
        (button.lessonId ? ' data-lesson="' + esc(button.lessonId) + '"' : '') + '>' +
        esc(button.label) + '</button>';
    }).join('');

    return '<div class="handoff-card" data-handoff-from="' + esc(from) + '">' +
      '<div class="handoff-kicker">下一步 · 把成果接上</div>' +
      '<div class="handoff-sub">' + esc(subtitle) + '</div>' +
      '<div class="handoff-btns">' + html + '</div>' +
    '</div>';
  }

  // -------------------------------------------------------------------------
  // stage modal
  // -------------------------------------------------------------------------
  function stageModalHtml() {
    var current = profile.startStage;
    var rows = STAGES.map(function (stage) {
      var on = stage === current;
      return '<button type="button" class="yq-stage-opt' + (on ? ' cur' : '') + '" ' +
        'data-prog-stage="' + esc(stage) + '"' + (on ? ' aria-current="true"' : '') + '>' +
        '<span><span class="yq-stage-name">' + (stage === 'S0' ? 'S0 零基础' : esc(stage)) +
          '<span>' + esc(STAGE_NAMES[stage] || '') + '</span></span>' +
          '<span class="yq-stage-desc">' + esc(STAGE_DESCS[stage] || '') + '</span></span>' +
        '<span class="yq-stage-go">' + (on ? '当前起点' : '选这个 →') + '</span>' +
      '</button>';
    }).join('');

    return '<div class="yq-progress-dialog" role="document">' +
      '<div class="yq-progress-head">' +
        '<div><h3>切换起点 / 跳级</h3>' +
          '<p>选你现在的真实水平。这个阶段之前的内容会全部算作已继承，不会强迫你从五十音重来。</p>' +
        '</div>' +
        '<button type="button" class="yq-progress-close" data-prog-close="1" aria-label="关闭">✕</button>' +
      '</div>' +
      '<div class="yq-stage-list">' + rows + '</div>' +
      '<p class="yq-progress-note">只改变学习起点，不清空任何已学记录；随时可以再切回来。</p>' +
    '</div>';
  }

  function closeProgressModal() {
    if (global.document) {
      var wrap = global.document.getElementById('yq-progress-modal');
      if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
    var modal = YQ && YQ.modal;
    if (modal && typeof modal === 'object' && typeof modal.close === 'function') {
      try { modal.close(); } catch (e) { /* ignore */ }
    }
  }

  function applyStage(level) {
    var stage = normalizeStage(level);
    if (!stage) return;
    setStartStage(stage);
    closeProgressModal();
    toast('起点已切换为 ' + (stage === 'S0' ? 'S0 零基础' : stage) + '，继承内容立即生效');
    rerender();
  }

  function openStageModal() {
    if (!global.document || !global.document.body) return;
    ensureStyles();
    closeProgressModal();
    var html = stageModalHtml();

    // Prefer a host-provided modal if one exists in the app shell.
    var modal = YQ && YQ.modal;
    if (modal) {
      try {
        if (typeof modal.open === 'function') { modal.open(html); return; }
        if (typeof modal === 'function') { modal(html); return; }
        if (typeof modal.show === 'function') { modal.show(html); return; }
      } catch (e) { /* fall back to the inline overlay */ }
    }

    var wrap = global.document.createElement('div');
    wrap.id = 'yq-progress-modal';
    wrap.className = 'yq-progress-modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', '切换学习起点');
    wrap.innerHTML = '<div class="yq-progress-mask" data-prog-close="1"></div>' + html;
    global.document.body.appendChild(wrap);

    var first = wrap.querySelector('[data-prog-stage]');
    if (first && first.focus) {
      try { first.focus(); } catch (e2) { /* ignore */ }
    }
  }

  // -------------------------------------------------------------------------
  // delegated UI actions (zero boilerplate for screens.js / drill files)
  // -------------------------------------------------------------------------
  function handleChain(kind) {
    if (kind === 'kana') {
      go('/learn');
    } else if (kind === 'words') {
      openUnlockedWordDrill('tiles');
    } else if (kind === 'sentences') {
      if (!go('/lesson/l01')) go('/learn');
    } else if (kind === 'kanji') {
      go('/kanji');
    } else if (kind === 'grammar') {
      var stage = computeActiveStage(countBasicLearned(buildLearnedMap(readKanaStats(), appState())));
      openStageGrammarDrill(stage, '语法巩固 · ' + stage);
    }
  }

  function handleHandoff(el) {
    var action = el.getAttribute('data-prog-handoff') || '';
    var lessonId = el.getAttribute('data-lesson') || '';
    var lesson = lessonId ? findLesson(lessonId) : null;

    if (action === 'tiles' || action === 'kana-words') {
      openUnlockedWordDrill('tiles');
      return;
    }
    if (action === 'quick') { openUnlockedWordDrill('quick'); return; }
    if (action === 'words-review') { go('/review'); return; }
    if (action === 'sync') {
      if (!callFn(global.YQ.KanaDrills, 'openSyncDrill')) go('/learn');
      return;
    }
    if (action === 'review') { go('/review'); return; }
    if (action === 'kanji') { go('/kanji'); return; }

    if (action === 'lessonWords') {
      var words = lesson && lessonWords(lesson);
      if (words && words.length && hasFn(YQ.WordDrills, 'openTiles')) {
        YQ.WordDrills.openTiles({ level: lesson.lv === 'S0' ? 'N5' : lesson.lv, words: words, title: lesson.t });
      } else toast('本课暂无词汇练习');
      return;
    }
    if (action === 'lessonGrammar') {
      if (!lesson) { go('/practice'); return; }
      var qs = getLessonGrammarQuestions(lesson);
      if (global.YQ_QUIZ) global.YQ_QUIZ.startGrammar({
        title: '本课语法 · ' + shortText(lesson.t, 14), questions: qs, level: lesson.lv,
        unitId: lesson.i, mode: 'lesson', practiceKind: 'micro'
      });
      return;
    }
    if (action === 'lessonKanji') { go('/kanji'); return; }
  }

  function onDocumentClick(event) {
    var target = event.target;
    if (!target) return;

    var closeBtn = closest(target, '[data-prog-close]');
    if (closeBtn) {
      event.preventDefault();
      closeProgressModal();
      return;
    }

    var confirmBtn = closest(target, '[data-prog-confirm]');
    if (confirmBtn) {
      event.preventDefault();
      var lv = confirmBtn.getAttribute('data-prog-confirm');
      if (confirmStage(lv)) {
        closeProgressModal();
        toast(lv === 'S0' ? '已按零基础从五十音循序排课' : '已按 ' + lv + ' 起步排课');
      }
      return;
    }

    var stageBtn = closest(target, '[data-prog-stage]');
    if (stageBtn) {
      event.preventDefault();
      applyStage(stageBtn.getAttribute('data-prog-stage'));
      return;
    }

    var handoff = closest(target, '[data-prog-handoff]');
    if (handoff) {
      event.preventDefault();
      handleHandoff(handoff);
      return;
    }

    var chain = closest(target, '[data-prog-chain]');
    if (chain) {
      event.preventDefault();
      handleChain(chain.getAttribute('data-prog-chain'));
      return;
    }

    var act = closest(target, '[data-prog-act]');
    if (act) {
      event.preventDefault();
      var action = act.getAttribute('data-prog-act');
      if (action === 'stageModal') { openStageModal(); return; }
      if (action === 'runNext') { runNextStep(); return; }
    }
  }

  function onDocumentKeydown(event) {
    if (!event) return;
    if (event.key === 'Escape' || event.keyCode === 27) {
      if (global.document && global.document.getElementById('yq-progress-modal')) {
        closeProgressModal();
      }
    }
  }

  if (global.document && typeof global.document.addEventListener === 'function') {
    global.document.addEventListener('click', onDocumentClick, false);
    global.document.addEventListener('keydown', onDocumentKeydown, false);
  }

  // -------------------------------------------------------------------------
  // Migrate once before the first activity. Preserve the legacy active stage,
  // never manufacture a cleared node to satisfy the stricter new gates.
  if (profile.routeVersion !== 1 && (profile.stageConfirmed || isExistingLearner())) {
    var legacyIndex = Math.max(0, STAGES.indexOf(profile.startStage));
    if (!legacyIndex && learnedCountOf(buildLearnedMap(readKanaStats(), appState())) / 92 >= 0.7) legacyIndex++;
    while (legacyIndex > 0 && legacyIndex < STAGES.length - 1) {
      var legacy = stageLessonProgress(STAGES[legacyIndex]);
      if (!legacy.total || legacy.done !== legacy.total) break;
      legacyIndex++;
    }
    profile.startStage = STAGES[legacyIndex];
    profile.routeVersion = 1;
    saveProfile();
  }
  YQ.Progress = {
    STAGES: STAGES,
    FUNNEL_LABELS: FUNNEL_LABELS,
    getProfile: getProfile,
    setStartStage: setStartStage,
    confirmStage: confirmStage,
    getCurrentStage: getCurrentStage,
    getStagePlan: getStagePlan,
    s0SentencesDoneToday: s0SentencesDoneToday,
    toggleS0Sentence: toggleS0Sentence,
    runPlanStep: runPlanStep,
    enrollLesson: enrollLesson,
    isLessonDone: isLessonDone,
    getEnrolledLessons: function () {
      var rows = [];
      Object.keys(profile.enrolledLessons || {}).forEach(function (id) {
        var lesson = findLesson(id);
        if (lesson) rows.push({ lesson: lesson, at: num(profile.enrolledLessons[id], 0) });
      });
      rows.sort(function (a, b) {
        if (a.at !== b.at) return a.at - b.at;
        return stageRank(a.lesson.lv) - stageRank(b.lesson.lv);
      });
      return rows.map(function (row) { return row.lesson; });
    },
    getLearnedKanaSet: getLearnedKanaSet,
    getUnlockedWords: getUnlockedWords,
    getInheritedKanji: getInheritedKanji,
    getLessonGrammarQuestions: getLessonGrammarQuestions,
    getSnapshot: getSnapshot,
    getNextStep: getNextStep,
    runNextStep: runNextStep,
    renderHomeSpine: renderHomeSpine,
    renderHandoffCard: renderHandoffCard,
    renderLinkBanner: renderLinkBanner,
    renderAccumulationDashboard: renderAccumulationDashboard,
    pulseGain: pulseGain,
    openStageModal: openStageModal
  };

  // enrollLesson lives below the API consumers by design; expose it early so
  // the exported reference above and the internal calls share one function.
  function enrollLesson(lessonId) {
    var lesson = findLesson(lessonId);
    if (!lesson) return null;

    var id = str(lesson.i || lessonId);
    profile.enrolledLessons[id] = now();

    var words = lessonWords(lesson);
    var seen = {};
    list(profile.enrolledWords).forEach(function (raw) {
      var v = resolveWord(raw);
      if (v) seen[wordKey(v)] = 1;
    });

    var added = 0;
    words.forEach(function (v) {
      var key = wordKey(v);
      if (!key || seen[key]) return;
      seen[key] = 1;
      profile.enrolledWords.push({ w: v.w, r: v.r, m: v.m, lv: v.lv, ex: v.ex });
      added++;
    });

    saveProfile();
    seedLessonWords(words);

    var kanji = lessonKanji(lesson);
    var grammarCount = getLessonGrammarQuestions(lesson).length;
    var result = {
      lesson: lesson,
      wordsAdded: added,
      kanjiUnlocked: kanji.length,
      grammarCount: grammarCount
    };
    pulseGain('lesson', result);
    return result;
  }

  function seedLessonWords(words) {
    var srs = global.YQ_SRS;
    if (!srs) return;
    var ensure = srs.ensureEnrolled;
    var seed = srs.seed;
    var ensureAny = srs.ensure;

    list(words).forEach(function (v) {
      try {
        var payload = { w: v.w, r: v.r, m: v.m, lv: v.lv, ex: v.ex };
        var key = 'v:' + v.w + '|' + v.r;
        if (srs.key && typeof srs.key.vocab === 'function') key = srs.key.vocab(v.w, v.r);
        else if (typeof srs.vocabKey === 'function') key = srs.vocabKey(v.w, v.r);

        if (typeof ensure === 'function') {
          ensure.call(srs, key, payload);
        } else if (typeof seed === 'function') {
          seed.call(srs, v);
        } else if (typeof ensureAny === 'function') {
          ensureAny.call(srs, key, payload);
        }
      } catch (e) { /* never let optional SRS seeding break progression */ }
    });
  }

})(typeof window !== 'undefined' ? window : this);