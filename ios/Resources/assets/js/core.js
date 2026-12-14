/* YakiQuiz Android — core runtime: state, storage, router, UI helpers, TTS */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'yakiquiz.state.v1';

  var DEFAULTS = {
    settings: {
      theme: 'system',
      level: 'N5',
      minQ: 2,
      maxQ: 5,
      reviewCount: 10,
      randomCount: 10,
      autoSpeak: true,
      showPitch: true,
      // Furigana is on by default; the toggle also mirrors to its own key so
      // it can be applied before the first render.
      showFurigana: true,
      // Natural, fluent speech by default (1.0×). The instant-speed pill snaps
      // any legacy value onto RATE_STEPS on boot and on every tap.
      rate: 1.0,
      // 断句模式: false = whole sentence, natural flow; true = phrase chunks
      // with a 620ms shadowing pause between them.
      chunkSpeak: false,
      kanaType: 'hira',
      kanaGroup: 'seion',
      // 'md' is the crisp 1.0× standard. Legacy storage values
      // (compact / normal / large) are still accepted by normalizeFz().
      fontSize: 'md',
      // Visual skin (washi 拿铁 / sakura 晴空 / tactical 工业) and the
      // offline VOICEVOX speaker id. Both are mirrored to their own storage
      // keys so a legacy save can never silently drop them. v4.2 defaults to
      // VOICEVOX Nemo 女声1 (10005, n0.vvm) — a crisp neutral announcer.
      skin: 'tactical',
      voiceStyle: 10005
    },
    stats: { days: {}, streak: 0, last: '', answered: 0, correct: 0 },
    kana: { mastered: {}, wrong: {}, written: {} },
    words: { known: {}, saved: [] },
    wrong: [],
    history: [],
    lessons: {},
    lastSession: null
  };

  // Instant speed pill steps: 0.7× / 0.85× / 1.0× / 1.2×. Free-floating legacy
  // values (the old 0.92 default, the /settings slider) snap to the closest
  // step so the pill and the spoken rate never disagree for long.
  var RATE_STEPS = [0.7, 0.85, 1.0, 1.2];

  function normalizeRate(value) {
    var n = parseFloat(value);
    if (!isFinite(n) || n <= 0) return 1.0;
    var best = RATE_STEPS[2];
    var bestDiff = Math.abs(n - best);
    for (var i = 0; i < RATE_STEPS.length; i++) {
      var diff = Math.abs(n - RATE_STEPS[i]);
      if (diff < bestDiff) { bestDiff = diff; best = RATE_STEPS[i]; }
    }
    return best;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function merge(base, extra) {
    var out = clone(base);
    if (!extra || typeof extra !== 'object') return out;
    Object.keys(extra).forEach(function (k) {
      var v = extra[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
        out[k] = merge(out[k], v);
      } else if (v !== undefined) {
        out[k] = v;
      }
    });
    return out;
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULTS);
      return merge(DEFAULTS, JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULTS);
    }
  }

  var state = load();
  // Heal storage written by older builds (rate 0.92, missing chunkSpeak).
  state.settings.rate = normalizeRate(state.settings.rate);
  state.settings.chunkSpeak = !!state.settings.chunkSpeak;
  var saveTimer = null;

  function save(immediate) {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    var write = function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        return true;
      } catch (e) { return false; }
    };
    if (immediate) return write();
    saveTimer = setTimeout(write, 120);
  }

  // 原地重置，保持 state 引用不变（各模块都持有同一个对象引用）
  function reset() {
    if (global.YQ && global.YQ.Recall) global.YQ.Recall.reset();
    if (global.YQ && global.YQ.Knowledge) global.YQ.Knowledge.reset();
    if (global.YQ && global.YQ.Coach) global.YQ.Coach.reset();
    var fresh = clone(DEFAULTS);
    Object.keys(state).forEach(function (k) { delete state[k]; });
    Object.keys(fresh).forEach(function (k) { state[k] = fresh[k]; });
    state.settings.fontSize = normalizeFz(state.settings.fontSize);
    state.settings.skin = 'tactical';
    state.settings.voiceStyle = 10005;
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(fzKey);
      localStorage.removeItem(skinKey);
      localStorage.removeItem(voiceKey);
      // Reset restores the default (ON), so keep the mirror key in sync instead
      // of deleting it and relying on the absent-key default at next boot.
      localStorage.setItem(furiganaKey, '1');
    } catch (e) {}
    setTheme('system');
    applyVoiceStyle();
    applyFurigana();
  }

  // ---------- utilities ----------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function yesterdayKey() {
    var d = new Date();
    d.setDate(d.getDate() - 1);
    return todayKey(d);
  }

  var WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  function dateLabel(d) {
    d = d || new Date();
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + WEEK[d.getDay()];
  }

  function timeLabel(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function sample(arr, n) { return shuffle(arr).slice(0, n); }

  function uniq(arr) {
    var seen = {}, out = [];
    arr.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // ---------- furigana ----------
  // YQ_FURIGANA ships in data/furigana.js and is loaded before this file, so
  // the very first ruby() call already owns the full dictionary. The toggle is
  // mirrored to its own key and painted on <html> before the first render.
  var furiganaKey = 'yq_show_furigana';
  var FURI_KANJI_RE = /[\u4E00-\u9FFF\u3005]/;
  var FURI_HIRA_RE = /^[\u3041-\u3096]$/;

  function getShowFurigana() {
    return state.settings.showFurigana !== false;
  }

  function applyFurigana() {
    var on = getShowFurigana();
    try {
      var root = document.documentElement;
      if (root && root.classList) root.classList.toggle('no-furigana', !on);
    } catch (e) {}
    return on;
  }

  function normalizeFuriToggle(value) {
    if (value === false || value === 0 || value === '0' || value === 'off' || value === 'false') return false;
    if (value === true || value === 1 || value === '1' || value === 'on' || value === 'true') return true;
    return null;
  }

  function setShowFurigana(on) {
    var value = normalizeFuriToggle(on);
    if (value == null) value = true;
    state.settings.showFurigana = value;
    try { localStorage.setItem(furiganaKey, value ? '1' : '0'); } catch (e) {}
    save(true);
    applyFurigana();
    return value;
  }

  // Ruby is attached to the kanji core only: shared leading / trailing
  // hiragana (お母さん / 食べる / 大きい) stays outside the <ruby> element.
  function rubyWord(surface, reading) {
    var word = String(surface == null ? '' : surface);
    var kana = String(reading == null ? '' : reading);
    if (!word || !kana || !FURI_KANJI_RE.test(word)) return esc(word);
    var lead = 0;
    while (lead < word.length && lead < kana.length) {
      var wc = word.charAt(lead);
      if (wc !== kana.charAt(lead) || !FURI_HIRA_RE.test(wc)) break;
      lead++;
    }
    var trail = 0;
    while (trail < word.length - lead && trail < kana.length - lead) {
      var tc = word.charAt(word.length - 1 - trail);
      if (tc !== kana.charAt(kana.length - 1 - trail) || !FURI_HIRA_RE.test(tc)) break;
      trail++;
    }
    var core = word.slice(lead, word.length - trail);
    var coreReading = kana.slice(lead, kana.length - trail);
    if (!core || !coreReading || !FURI_KANJI_RE.test(core)) return esc(word);
    return esc(word.slice(0, lead)) +
      '<ruby>' + esc(core) + '<rt>' + esc(coreReading) + '</rt></ruby>' +
      esc(word.slice(word.length - trail));
  }

  // Greedy longest match from each index: 8 → 1 characters. Only entries that
  // contain at least one kanji are eligible, so kana-only grammar fragments are
  // never dressed up as furigana.
  function ruby(text) {
    var value = String(text == null ? '' : text);
    if (!value) return esc(value);
    if (value.indexOf('<ruby>') >= 0) return value;
    if (!FURI_KANJI_RE.test(value)) return esc(value);
    var dict = global.YQ_FURIGANA;
    var out = '';
    var i = 0;
    var len = value.length;
    while (i < len) {
      var matched = '';
      var matchedReading = '';
      if (dict) {
        var max = len - i;
        if (max > 8) max = 8;
        for (var n = max; n >= 1; n--) {
          var sub = value.substr(i, n);
          var reading = dict[sub];
          if (reading != null && reading !== '' && FURI_KANJI_RE.test(sub)) {
            matched = sub;
            matchedReading = String(reading);
            break;
          }
        }
      }
      if (matched) {
        out += rubyWord(matched, matchedReading);
        i += matched.length;
      } else {
        out += esc(value.charAt(i));
        i++;
      }
    }
    return out;
  }

  function stripRuby(text) {
    return String(text == null ? '' : text)
      .replace(/<rt[^>]*>[\s\S]*?<\/rt>/gi, '')
      .replace(/<[^>]+>/g, '');
  }

  // ---------- toast ----------
  var toastEl = null, toastTimer = null;
  function toast(msg, ms) {
    toastEl = toastEl || $('#toast');
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 1800);
  }

  // ---------- sheet ----------
  var sheetOpen = false;
  var onSheetDismiss = null;
  function sheet(html, opts) {
    opts = opts || {};
    var mask = $('#sheet-mask'), box = $('#sheet');
    if (!mask || !box) return;
    box.innerHTML = '<div class="sheet-grip"></div>' + html;
    box.classList.toggle('tall', !!opts.tall);
    mask.classList.add('open');
    sheetOpen = true;
    onSheetDismiss = opts.onDismiss || null;
    mask.onclick = function (e) { if (e.target === mask) closeSheet(); };
    var first = box.querySelector('[data-autofocus]');
    if (first && first.focus) { try { first.focus(); } catch (err) {} }
    if (opts.after) opts.after(box);
  }

  function closeSheet() {
    var mask = $('#sheet-mask');
    if (mask) mask.classList.remove('open');
    sheetOpen = false;
    var resume = onSheetDismiss;
    onSheetDismiss = null;
    if (resume) resume();
  }

  // ---------- confirm ----------
  function confirmBox(title, message, okText) {
    return new Promise(function (resolve) {
      var mask = $('#modal-mask'), box = $('#modal');
      if (!mask || !box) { resolve(window.confirm(message || title)); return; }
      box.innerHTML =
        '<div class="modal-title">' + esc(title) + '</div>' +
        (message ? '<div class="modal-body">' + esc(message) + '</div>' : '') +
        '<div class="modal-actions">' +
        '<button class="btn ghost" data-modal="0">取消</button>' +
        '<button class="btn primary" data-modal="1">' + esc(okText || '确定') + '</button>' +
        '</div>';
      mask.classList.add('open');
      function done(v) {
        mask.classList.remove('open');
        box.innerHTML = '';
        resolve(v);
      }
      box.querySelectorAll('[data-modal]').forEach(function (b) {
        b.onclick = function () { done(b.getAttribute('data-modal') === '1'); };
      });
      mask.onclick = function (e) { if (e.target === mask) done(false); };
    });
  }

  // ---------- theme ----------
  var bridge = global.Android || null;
  var themeKey = 'yakiquiz.theme';
  var fzKey = 'yakiquiz.fz';
  // Clear, comfortable reading sizes. compact / normal / large are the canonical
  // names; sm / md / lg stay accepted as aliases (legacy storage + settings).
  // Values live in ONE place so the drawer, /settings and the boot pass agree.
  var FONT_SIZES = { sm: 0.88, md: 1.0, lg: 1.18 };
  var FZ_PRESETS = { compact: 'sm', normal: 'md', large: 'lg' };
  var FZ_MODES = ['compact', 'normal', 'large'];
  // rem-based rules breathe with the user choice too: 16px * fz (14.08 / 16 / 18.88).
  var FZ_BASE_PX = 16;
  var mediaTheme = global.matchMedia ? global.matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  var systemDark = !!mediaTheme.matches;

  // ---------- visual skins (multi-theme) ----------
  // washi is the default warm paper-latte theme; sakura is the calm clear-sky
  // skin; tactical is the original Hypergryph look.
  var skinKey = 'yakiquiz.skin';
  var SKIN_CATALOG = [
    {
      id: 'washi',
      name: '暖纸拿铁',
      tag: '温柔护眼',
      desc: '暖白和纸 + 淡雾抹茶，低对比久学不累眼',
      swatches: ['#F6F4EF', '#6B8E78', '#C88D6B'],
      // screens.js renders preview dots from `colors`; keep both shapes so the
      // settings screen and the public catalog stay in agreement.
      colors: ['#F6F4EF', '#6B8E78', '#C88D6B'],
      short: '拿铁'
    },
    {
      id: 'sakura',
      name: '晴空薄雾',
      tag: '清爽极简',
      desc: '云雾浅白 + 淡矢车菊蓝，通透专注无压迫',
      swatches: ['#F5F7FA', '#5B82E6', '#65A894'],
      colors: ['#F5F7FA', '#5B82E6', '#65A894'],
      short: '晴空'
    },
    {
      id: 'tactical',
      name: '鹰角工业',
      tag: '经典原版',
      desc: '0px 锐利直角 + 网格底纹 + 伏特荧光黄',
      swatches: ['#F4F4F2', '#D4E100', '#141416'],
      colors: ['#F4F4F2', '#D4E100', '#141416'],
      short: '工业'
    }
  ];
  var SKIN_IDS = ['washi', 'sakura', 'tactical'];
  var SKIN_META = {
    washi: { light: '#F6F4EF', dark: '#191816' },
    sakura: { light: '#F5F7FA', dark: '#141821' },
    tactical: { light: '#F4F4F2', dark: '#111113' }
  };

  // ---------- offline VOICEVOX voices ----------
  // The APK ships the models; ids and samples must match the native engine.
  var voiceKey = 'yakiquiz.voice';
  // v4.2 dual-VVM catalog: VOICEVOX Nemo (n0.vvm) professional announcers plus
  // the classic 0.vvm anime characters. ids must match the native engine.
  var VOICE_GROUPS = [
    { id: 'nemo', groupLabel: '专业播音员 · 清晰标准（推荐）' },
    { id: 'anime', groupLabel: '经典角色 · 趣味陪伴' }
  ];
  var VOICE_CATALOG = [
    { id: 10005, name: '播音女声 1', desc: '标准清晰 · 新闻播报（默认）', group: 'nemo' },
    { id: 10007, name: '播音女声 2', desc: '明快利落 · 颗粒感强', group: 'nemo' },
    { id: 10004, name: '播音女声 3', desc: '温柔稳重 · 久听不累', group: 'nemo' },
    { id: 10001, name: '播音男声 1', desc: '标准男播 · 浑厚有力', group: 'nemo' },
    { id: 10000, name: '播音男声 2', desc: '清爽男声 · 自然通透', group: 'nemo' },
    { id: 2, name: '四国めたん', desc: '标准清晰 · 经典角色', group: 'anime' },
    { id: 8, name: '春日部つむぎ', desc: '清亮元气 · 活泼自然', group: 'anime' },
    { id: 10, name: '雨晴はう', desc: '温柔治愈 · 轻柔舒缓', group: 'anime' },
    { id: 3, name: 'ずんだもん', desc: '活力童声 · 趣味记忆', group: 'anime' }
  ];
  // All 9 curated ids plus the legacy 0 (四国めたん 甜美变体) stay valid so an
  // older save never silently drops its speaker.
  var VOICE_IDS = [10005, 10007, 10004, 10001, 10000, 2, 8, 10, 3, 0];

  function normalizeSkin(skin) {
    var id = String(skin == null ? '' : skin).toLowerCase();
    return SKIN_IDS.indexOf(id) >= 0 ? id : 'washi';
  }

  function skinEntry(skin) {
    var id = normalizeSkin(skin);
    for (var i = 0; i < SKIN_CATALOG.length; i++) {
      if (SKIN_CATALOG[i].id === id) return SKIN_CATALOG[i];
    }
    return SKIN_CATALOG[0];
  }

  function skinPillLabel() {
    return '主题·' + skinEntry(state.settings.skin).short;
  }

  function normalizeVoice(id) {
    var n = parseInt(id, 10);
    return VOICE_IDS.indexOf(n) >= 0 ? n : 10005;
  }

  function voiceEntry(id) {
    var value = normalizeVoice(id);
    for (var i = 0; i < VOICE_CATALOG.length; i++) {
      if (VOICE_CATALOG[i].id === value) return VOICE_CATALOG[i];
    }
    return VOICE_CATALOG[0];
  }

  function themeMode(mode) {
    return ['light', 'dark', 'system'].indexOf(mode) < 0 ? 'system' : mode;
  }

  function normalizeFz(mode) {
    if (mode === 'sm') return 'compact';
    if (mode === 'md') return 'normal';
    if (mode === 'lg') return 'large';
    return ['compact', 'normal', 'large'].indexOf(mode) < 0 ? 'normal' : mode;
  }

  function fzScale(mode) {
    var preset = FZ_PRESETS[normalizeFz(mode)] || 'md';
    return FONT_SIZES[preset] || 1;
  }

  function fontSizeLabel(mode) {
    var fz = normalizeFz(mode || state.settings.fontSize);
    return fz === 'large' ? '大字' : (fz === 'compact' ? '紧凑' : '标准');
  }

  // The single source of truth for scaling: the inline --fz (text-size tokens)
  // AND the root font-size (any rem-based rule) are written together, every
  // time, so no entry point can leave the two out of step.
  function syncFzVar() {
    var scale = fzScale(state.settings.fontSize);
    try {
      var root = document.documentElement;
      if (!root || !root.style) return;
      root.style.setProperty('--fz', String(scale));
      root.style.fontSize = (FZ_BASE_PX * scale).toFixed(2) + 'px';
    } catch (e) {}
  }

  // Paint every font-size control at once: the drawer's A- / A / A+ cells
  // (`.fz-visual-seg`), the /settings visual segment, and any legacy
  // `.fz-seg button`. Matched on the normalized value so sm/md/lg markup
  // highlights exactly like compact/normal/large markup.
  function syncFzButtons() {
    var fz = normalizeFz(state.settings.fontSize);
    $$('[data-act="setFontSize"]').concat($$('.fz-seg button')).forEach(function (btn) {
      if (!btn || !btn.getAttribute) return;
      var selected = normalizeFz(btn.getAttribute('data-v')) === fz;
      btn.classList.toggle('on', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
  }

  function updateDrawerQuickState() {
    var themeBtn = $('.dr-theme-quick');
    if (themeBtn) {
      var themeLabel = isDark() ? '浅色' : '深色';
      themeBtn.textContent = themeLabel;
      themeBtn.setAttribute('aria-label', '切换到' + themeLabel);
    }
    var skinBtn = $('.dr-skin-quick');
    if (skinBtn) {
      var skinName = skinEntry(state.settings.skin);
      skinBtn.textContent = skinPillLabel();
      skinBtn.setAttribute('aria-label', '切换主题风格（当前：' + skinName.name + '）');
    }
    // A- | A | A+ segmented control: the active cell is painted immediately so
    // the tap feels instant even before the drawer is re-rendered. Styling
    // lives in app.css (`.fz-vbtn`, data-fz-step glyph sizes, volt `.on`).
    syncFzButtons();
    var sfxBtn = $('.dr-sfx-quick');
    if (sfxBtn) {
      var sfxLabel = '音效·' + (sfxOn() ? '开' : '关');
      sfxBtn.textContent = sfxLabel;
      sfxBtn.classList.toggle('on', sfxOn());
      sfxBtn.setAttribute('aria-label', sfxOn() ? '关闭音效' : '开启音效');
    }
    var chunkOn = !!state.settings.chunkSpeak;
    var chunkBtn = $('.dr-chunk-quick');
    if (chunkBtn) {
      chunkBtn.textContent = '断句·' + (chunkOn ? '开' : '关');
      chunkBtn.classList.toggle('on', chunkOn);
      chunkBtn.setAttribute('aria-label', chunkOn ? '关闭断句模式' : '开启断句模式');
    }
  }

  // Anything that writes data-fz directly (legacy code, /settings, boot) keeps
  // the inline --fz + root font-size override in sync, on the same scale.
  function watchFzVar() {
    if (!global.MutationObserver || !document.documentElement) return;
    try {
      var observer = new global.MutationObserver(function () {
        var attr = document.documentElement.getAttribute('data-fz');
        if (attr) state.settings.fontSize = normalizeFz(attr);
        syncFzVar();
        updateDrawerQuickState();
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-fz'] });
    } catch (e) {}
  }

  try {
    state.settings.theme = themeMode(localStorage.getItem(themeKey) || state.settings.theme);
    var storedFz = localStorage.getItem(fzKey);
    state.settings.fontSize = normalizeFz(storedFz || state.settings.fontSize);
    // Persist legacy aliases (lg / md / sm) as the settings-screen names.
    if (storedFz && storedFz !== state.settings.fontSize) {
      try { localStorage.setItem(fzKey, state.settings.fontSize); } catch (e2) {}
    }
    var storedSkin = localStorage.getItem(skinKey);
    if (storedSkin) state.settings.skin = normalizeSkin(storedSkin);
    var storedVoice = localStorage.getItem(voiceKey);
    state.settings.voiceStyle = normalizeVoice(storedVoice != null ? storedVoice : state.settings.voiceStyle);
    // Furigana has its own key: absent means ON, so a fresh install never has
    // to round-trip through the settings JSON before the first render.
    var storedFurigana = localStorage.getItem(furiganaKey);
    if (storedFurigana == null) {
      state.settings.showFurigana = true;
      try { localStorage.setItem(furiganaKey, '1'); } catch (eFuri) {}
    } else {
      state.settings.showFurigana = storedFurigana !== '0';
    }
    if (bridge && bridge.isSystemDark) systemDark = !!bridge.isSystemDark();
  } catch (e) {}
  applyFurigana();
  // Mirror the saved choice onto <html data-fz> BEFORE anything renders, so a
  // cold boot and the drawer agree on the active A- / A / A+ cell.
  try { document.documentElement.setAttribute('data-fz', normalizeFz(state.settings.fontSize)); } catch (e3) {}
  watchFzVar();
  syncFzVar();
  // One-time v4.2 migration: move every existing install onto VOICEVOX Nemo
  // 女声1 (10005, n0.vvm), the crisp neutral announcer. The flag makes this a
  // single boot-time switch so a user's later choice is never overwritten.
  try {
    if (localStorage.getItem('yq_nemo_default_v42') !== '1') {
      state.settings.voiceStyle = 10005;
      try { localStorage.setItem(voiceKey, '10005'); } catch (eVoice) {}
      try { localStorage.setItem('yq_nemo_default_v42', '1'); } catch (eFlag) {}
      save(true);
      if (bridge && typeof bridge.setVoiceStyle === 'function') {
        try { bridge.setVoiceStyle(10005); } catch (eBridge) {}
      }
    }
  } catch (eMig) {}
  // Apply the saved skin + speaker immediately, before the first render.
  applySkin();
  applyVoiceStyle();

  function getSkin() { return normalizeSkin(state.settings.skin); }

  // Paint the active skin: <html data-skin> drives app.css, the dynamic
  // theme-color meta follows both the skin and the light/dark mode, and every
  // picker cell is synced in place so the drawer can stay open.
  function applySkin() {
    var skin = normalizeSkin(state.settings.skin);
    state.settings.skin = skin;
    var dark = isDark();
    try {
      document.documentElement.setAttribute('data-skin', skin);
      var meta = document.querySelector('meta[name="theme-color"]');
      if (!meta && document.head && document.createElement) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'theme-color');
        document.head.appendChild(meta);
      }
      if (meta) {
        var colors = SKIN_META[skin] || SKIN_META.washi;
        meta.setAttribute('content', dark ? colors.dark : colors.light);
      }
    } catch (e) {}
    $$('[data-act="setSkin"]').forEach(function (el) {
      if (!el || !el.getAttribute) return;
      var value = el.getAttribute('data-skin') || el.getAttribute('data-v');
      var selected = normalizeSkin(value) === skin;
      el.classList.toggle('on', selected);
      el.setAttribute('aria-pressed', String(selected));
    });
  }

  function setSkin(skin) {
    var next = normalizeSkin(skin);
    state.settings.skin = next;
    try { localStorage.setItem(skinKey, next); } catch (e) {}
    save(true);
    applySkin();
    updateDrawerQuickState();
    if (global.YQ_SFX && typeof global.YQ_SFX.tap === 'function') {
      try { global.YQ_SFX.tap(); } catch (e2) {}
    }
    toast('已切换风格：' + skinEntry(next).name, 1300);
    return next;
  }

  function cycleSkin() {
    var cur = normalizeSkin(state.settings.skin);
    var idx = SKIN_IDS.indexOf(cur);
    if (idx < 0) idx = 0;
    return setSkin(SKIN_IDS[(idx + 1) % SKIN_IDS.length]);
  }

  function getVoiceStyle() { return normalizeVoice(state.settings.voiceStyle); }

  // Tell the native engine which offline voice to use. Older builds without
  // the method simply keep their default speaker; the UI stays consistent.
  function applyVoiceStyle() {
    var id = normalizeVoice(state.settings.voiceStyle);
    state.settings.voiceStyle = id;
    if (bridge && typeof bridge.setVoiceStyle === 'function') {
      try { bridge.setVoiceStyle(id); } catch (e) {}
    }
    $$('[data-act="setVoiceStyle"]').forEach(function (el) {
      if (!el || !el.getAttribute) return;
      var value = el.getAttribute('data-v') || el.getAttribute('data-voice');
      var selected = normalizeVoice(value) === id;
      el.classList.toggle('on', selected);
      el.setAttribute('aria-pressed', String(selected));
    });
  }

  function setVoiceStyle(id, silent) {
    var next = normalizeVoice(id);
    state.settings.voiceStyle = next;
    try { localStorage.setItem(voiceKey, String(next)); } catch (e) {}
    save(true);
    applyVoiceStyle();
    if (!silent) {
      var entry = voiceEntry(next);
      toast('音色已切换：' + entry.name + ' · ' + entry.desc, 1400);
    }
    return next;
  }

  function previewVoiceStyle(id) {
    var next = setVoiceStyle(id, true);
    var entry = voiceEntry(next);
    // One clear natural sentence so the Nemo announcer vs anime character
    // difference is immediately audible (青い空 also exercises pitch accent).
    speak('おはようございます。青い空がとてもきれいです。', { isJa: true, force: true });
    toast('试听音色：' + entry.name, 1500);
    return next;
  }

  function isDark() {
    return state.settings.theme === 'dark' || (state.settings.theme === 'system' && systemDark);
  }

  function applyFontSize() {
    var fz = normalizeFz(state.settings.fontSize);
    state.settings.fontSize = fz;
    document.documentElement.setAttribute('data-fz', fz);
    syncFzVar();
    var fzBtn = $('.tb-fz');
    if (fzBtn) fzBtn.textContent = fontSizeLabel(fz);
    // updateDrawerQuickState() -> syncFzButtons() repaints .fz-visual-seg
    // (drawer + settings), .fz-seg and every [data-act="setFontSize"] control.
    updateDrawerQuickState();
  }

  function applyTheme() {
    var dark = isDark();
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var themeMeta = $('meta[name="theme-color"]');
    var themeColors = SKIN_META[normalizeSkin(state.settings.skin)] || SKIN_META.washi;
    if (themeMeta) themeMeta.content = dark ? themeColors.dark : themeColors.light;
    applyFontSize();
    // The skin owns the final theme-color value: dark/light changes and every
    // navigation repaint must never leave a stale bar tint behind.
    applySkin();
    if (bridge) {
      try {
        if (bridge.setThemeMode) bridge.setThemeMode(state.settings.theme);
        if (bridge.setTheme) bridge.setTheme(dark);
      } catch (e) {}
    }
    var quick = $('.theme-quick-btn');
    if (quick) {
      quick.textContent = dark ? '浅色' : '深色';
      quick.setAttribute('aria-label', dark ? '切换到浅色' : '切换到深色');
    }
    $$('.theme-seg button').forEach(function (button) {
      var selected = button.getAttribute('data-v') === state.settings.theme;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    if (global.YQ_WRITE && global.YQ_WRITE.redraw) global.YQ_WRITE.redraw();
  }

  function setTheme(mode) {
    state.settings.theme = themeMode(mode);
    try { localStorage.setItem(themeKey, state.settings.theme); } catch (e) {}
    save(true);
    applyTheme();
  }

  // Tap handler for every A- / A / A+ control. Accepts compact / normal / large
  // and the sm / md / lg aliases, persists to both stores, repaints the scale
  // (never re-renders the drawer, so it stays open for a live preview), ticks
  // and confirms with an instant toast. Returns the normalized mode.
  function setFontSize(mode) {
    var fz = normalizeFz(mode);
    state.settings.fontSize = fz;
    try { localStorage.setItem(fzKey, fz); } catch (e) {}
    save(true);
    applyFontSize();
    if (global.YQ_SFX && typeof global.YQ_SFX.tap === 'function') {
      try { global.YQ_SFX.tap(); } catch (e2) {}
    }
    toast('字号已切换：' + fontSizeLabel(fz) + ' (' + Math.round(fzScale(fz) * 100) + '%)', 1400);
    return fz;
  }

  function cycleFontSize() {
    var cur = normalizeFz(state.settings.fontSize);
    var next = cur === 'normal' ? 'large' : (cur === 'large' ? 'compact' : 'normal');
    return setFontSize(next);
  }

  function toggleDarkQuick() { setTheme(isDark() ? 'light' : 'dark'); }

  // ---------- instant speed pill (0.7× / 0.85× / 1.0× / 1.2×) ----------
  function rateLabel(r) {
    // No argument (YQ.rateLabel()) means "tell me the live speed", so fall back
    // to the saved setting instead of rendering "NaN×".
    var value = normalizeRate(r == null ? state.settings.rate : r);
    return (value === 1 ? '1.0' : String(value)) + '×';
  }

  function syncRateButtons() {
    var label = rateLabel(state.settings.rate);
    $$('[data-act="cycleRate"]').forEach(function (el) { el.textContent = label; });
    var value = normalizeRate(state.settings.rate);
    // Any explicit 0.7 / 0.85 / 1.0 / 1.2 chips rendered elsewhere (settings,
    // future audio bars) keep the same volt `.on` state as the pill.
    $$('[data-act="setRate"]').forEach(function (el) {
      var on = normalizeRate(el.getAttribute('data-v')) === value;
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', String(on));
    });
    var range = $('#rate-range');
    if (range) {
      try { range.value = String(value); } catch (e) {}
    }
    var num = $('.rate-num');
    if (num) num.textContent = value.toFixed(2);
  }

  function setRate(r) {
    var value = normalizeRate(r);
    state.settings.rate = value;
    save();
    syncRateButtons();
    if (global.YQ_SFX && global.YQ_SFX.tap) global.YQ_SFX.tap();
    toast('朗读倍速：' + rateLabel(value), 1400);
    return value;
  }

  function cycleRate() {
    var cur = normalizeRate(state.settings.rate);
    var idx = RATE_STEPS.indexOf(cur);
    if (idx < 0) idx = 2;
    var next = RATE_STEPS[(idx + 1) % RATE_STEPS.length];
    return setRate(next);
  }

  // ---------- 断句模式: bunsetsu / breath-group chunking ----------
  // Punctuation, slashes and newlines are hard boundaries; the mark itself
  // stays attached to the phrase in front of it so the pause lands naturally.
  // Spaces only break LONG chunks (>= 12 chars): short beginner kana-spaced
  // phrases like わたしは がくせいです。 must never be chopped mid-word.
  var CHUNK_BREAK = /[。！？!?、，／\n]/;
  var CHUNK_PUNCT_ONLY = /^[。！？!?、，／\s]+$/;
  var CHUNK_SPACE_BREAK = /\s/;
  var CHUNK_HAS_BREAK = /[\s。！？!?、，／]/;
  var CHUNK_TRAILING_MARKS = /[。！？!?、，／\s]+$/;
  var CHUNK_KANJI = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
  var CHUNK_KANA = /[\u3041-\u3096\u30A1-\u30FC]/;
  // Longest first: multi-char conjunctions are the gentle, preferred cuts.
  var CHUNK_CONJUNCTIONS = ['ですから', 'けれど', 'ながら', 'ので', 'から', 'まで', 'けど', 'ても'];
  // Single-char particles are a LAST resort and only when they close a word
  // (never the initial が of a word like がくせい).
  var CHUNK_SINGLE_PARTICLES = ['は', 'を', 'に', 'で', 'が'];

  // Find one gentle cut in a long, unbroken clause: conjunctions first,
  // single-char particles only as a fallback. Returns -1 when no safe cut.
  function findChunkCut(rest) {
    var cutAt = -1;
    var bestDist = 1e9;
    var i, p, token, left, right, dist;
    for (i = 0; i < rest.length; i++) {
      for (p = 0; p < CHUNK_CONJUNCTIONS.length; p++) {
        token = CHUNK_CONJUNCTIONS[p];
        if (rest.substr(i, token.length) !== token) continue;
        left = i + token.length;
        right = rest.length - left;
        // から / まで can open a word (からて); never cut them at clause start.
        if (i === 0 && (token === 'から' || token === 'まで')) break;
        // Both sides must stand alone as a phrase; keep the conjunction on
        // the left piece and cut near the middle for an even breath group.
        if (left >= 4 && right >= 4) {
          dist = Math.abs(left - rest.length / 2);
          if (dist < bestDist) { bestDist = dist; cutAt = left; }
        }
        break; // the longest matching conjunction wins at this position
      }
    }
    if (cutAt >= 0) return cutAt;
    for (i = 1; i < rest.length; i++) {
      for (p = 0; p < CHUNK_SINGLE_PARTICLES.length; p++) {
        token = CHUNK_SINGLE_PARTICLES[p];
        if (rest.charAt(i) !== token) continue;
        left = i + 1;
        right = rest.length - left;
        if (left >= 5 && right >= 5) {
          var prev = rest.charAt(i - 1);
          var next = left < rest.length ? rest.charAt(left) : '';
          // The particle must END a word: a kanji (or non-kana) character in
          // front, or a clearly new word (kanji) right after it. A kana run
          // on both sides may be one word (…のがくせい…), so never cut there.
          var closesWord = CHUNK_KANJI.test(prev) || !CHUNK_KANA.test(prev) ||
            (next && !CHUNK_KANA.test(next));
          if (closesWord) {
            dist = Math.abs(left - rest.length / 2);
            if (dist < bestDist) { bestDist = dist; cutAt = left; }
          }
        }
        break; // only one single-char particle can match at this position
      }
    }
    return cutAt;
  }

  function softSplitClause(clause) {
    var rest = clause;
    var out = [];
    var guard = 0;
    while (rest.length >= 14 && guard++ < 8) {
      var cutAt = findChunkCut(rest);
      if (cutAt < 0) break;
      out.push(rest.slice(0, cutAt));
      rest = rest.slice(cutAt);
    }
    if (rest) out.push(rest);
    return out.length ? out : [clause];
  }

  function splitPhraseChunks(text) {
    var value = String(text == null ? '' : text)
      .replace(/\r\n?/g, '\n')
      .replace(/\t+/g, ' ')
      .replace(/^\s+|\s+$/g, '');
    if (!value) return [];
    // Short utterances (single words / beginner phrases) are NEVER chopped.
    if (value.length < 10) return [value];
    var clauses = [];
    var buffer = '';
    for (var i = 0; i < value.length; i++) {
      var ch = value.charAt(i);
      if (CHUNK_BREAK.test(ch)) {
        // Punctuation / newline: hard boundary, mark stays on the left chunk.
        buffer += ch;
        var next = i + 1 < value.length ? value.charAt(i + 1) : '';
        if (!next || !CHUNK_BREAK.test(next)) {
          var clause = buffer.replace(/^\s+|\s+$/g, '');
          if (clause && !CHUNK_PUNCT_ONLY.test(clause)) clauses.push(clause);
          buffer = '';
        }
      } else if (CHUNK_SPACE_BREAK.test(ch)) {
        // A space is a clean word boundary only for long chunks (>= 12);
        // otherwise keep it so short kana-spaced phrases stay whole.
        if (buffer.replace(/\s+$/g, '').length >= 12) {
          var spaced = buffer.replace(/^\s+|\s+$/g, '');
          if (spaced && !CHUNK_PUNCT_ONLY.test(spaced)) clauses.push(spaced);
          buffer = '';
        } else {
          buffer += ch;
        }
      } else {
        buffer += ch;
      }
    }
    if (buffer) {
      var last = buffer.replace(/^\s+|\s+$/g, '');
      if (last && !CHUNK_PUNCT_ONLY.test(last)) clauses.push(last);
    }

    var chunks = [];
    clauses.forEach(function (clause) {
      // Soft cuts only for long clauses with no inner space / punctuation;
      // trailing marks are re-attached to the final piece afterwards.
      var body = clause.replace(CHUNK_TRAILING_MARKS, '');
      var tail = clause.slice(body.length);
      var pieces;
      if (body.length >= 14 && !CHUNK_HAS_BREAK.test(body)) {
        pieces = softSplitClause(body);
        pieces[pieces.length - 1] += tail;
      } else {
        pieces = [clause];
      }
      pieces.forEach(function (piece) {
        var clean = String(piece || '').replace(/^\s+|\s+$/g, '');
        if (clean && !CHUNK_PUNCT_ONLY.test(clean)) chunks.push(clean);
      });
    });
    return chunks;
  }

  function setChunkSpeak(on) {
    state.settings.chunkSpeak = !!on;
    save();
    $$('[data-act="toggleChunkSpeak"]').forEach(function (el) {
      el.classList.toggle('on', !!on);
      el.textContent = '断句·' + (on ? '开' : '关');
    });
    if (global.YQ_SFX && global.YQ_SFX.tap) global.YQ_SFX.tap();
    toast(on ? '断句模式已开启 · 每段停顿跟读' : '断句模式已关闭 · 整句自然连读', 1800);
    return !!on;
  }

  function toggleChunkSpeak() {
    return setChunkSpeak(!state.settings.chunkSpeak);
  }

  function isChunkSpeak() {
    return !!state.settings.chunkSpeak;
  }

  // ---------- sound effects entry (YQ_SFX ships in js/sfx.js) ----------
  function sfxOn() {
    var sfx = global.YQ_SFX;
    if (!sfx) return false;
    if (typeof sfx.isOn === 'function') return !!sfx.isOn();
    if (typeof sfx.isEnabled === 'function') return !!sfx.isEnabled();
    if (typeof sfx.enabled === 'function') return !!sfx.enabled();
    if (typeof sfx.on === 'boolean') return sfx.on;
    return true;
  }

  function toggleSfxQuick() {
    if (!global.YQ_SFX || typeof global.YQ_SFX.toggle !== 'function') {
      // sfx.js missing (very old asset bundle): never fake an "on" state.
      toast('音效模块未加载', 1400);
      return false;
    }
    var ret = global.YQ_SFX.toggle();
    var next = (typeof ret === 'boolean') ? ret : sfxOn();
    updateDrawerQuickState();
    toast(next ? '音效已开启' : '音效已关闭', 1400);
    return next;
  }

  function onSystemThemeChanged(dark) {
    systemDark = !!dark;
    if (state.settings.theme === 'system') applyTheme();
  }

  function themeColors() {
    var style = global.getComputedStyle(document.documentElement);
    return {
      padGridOuter: style.getPropertyValue('--pad-grid-outer').trim(),
      padGridInner: style.getPropertyValue('--pad-grid-inner').trim(),
      padRef: style.getPropertyValue('--pad-ref').trim(),
      padStroke: style.getPropertyValue('--pad-stroke').trim()
    };
  }

  if (!bridge) {
    var updateMediaTheme = function (event) { onSystemThemeChanged(event.matches); };
    if (mediaTheme.addEventListener) mediaTheme.addEventListener('change', updateMediaTheme);
    else mediaTheme.addListener(updateMediaTheme);
  }

  // ---------- Japanese speech ----------
  var kana = /[ぁ-ゖァ-ヺｦ-ﾟ]/;
  var han = /[一-龯㐀-䶿々〆〇]/;

  // Characters that exist only in simplified Chinese (or Chinese-only
  // particles). Japanese shinjitai such as 来 / 点 / 国 / 当 / 前 / 高 / 会 /
  // 社 / 体 / 机 / 将 / 与 / 没 / 写 are deliberately NOT listed here: they are
  // ordinary Japanese kanji and must never split a Japanese run.
  var CN_CHARS = '这为给让从说请们吗题词课语读汉后个还选项应现惯务动确规线释讲转听边够过对进开关实发类两办见觉帮谢难结时长爱欢义该种东电脑认经总简单么很她它您你谁哪呢吧啊呀哦嗯头岁儿车马鸟鱼龙龟鸡鸭鹅钱银铁钢钟饭饮买卖贵样问错误虽书图馆药乐气变广艺步产业举习绘录议论谈闻试权约备兴历运扫质职咖啡则别并带员团围园场厂师张强术态势观战证资济价值费邮话视译练验预';
  var CN_PHRASES = ['不是','就是','但是','而是','也是','只是','还是','可是','于是','所以','如果','可以','以及','相当于','本句','礼貌体','句子','日文','中文','例如','比如','句意','接在','今天','明天','昨天','前天','想要','知道','没有','一起','时候'];
  var chineseBoundary = new RegExp('[' + CN_CHARS + ']|' + CN_PHRASES.join('|'), 'g');
  var chineseAny = new RegExp('[' + CN_CHARS + ']|' + CN_PHRASES.join('|'));
  var quotePattern = /「[^」]*」|『[^』]*』|（[^）]*）|\([^)]*\)/g;
  var japaneseRun = /[ぁ-ゖァ-ヺｦ-ﾟ一-龯㐀-䶿々〆〇ー―〜～0-9０-９]+(?:[ \u3000・、。！？?!0-9０-９]+[ぁ-ゖァ-ヺｦ-ﾟ一-龯㐀-䶿々〆〇ー―〜～0-9０-９]+)*[。！？」』!?]?/g;

  // Pure-kanji Japanese words that are safe to read outside an isJa context.
  // This list is intentionally small: Chinese prose also contains many common
  // Han words, and reading all of them would leak Chinese into TTS.
  var JP_KANJI_SAFE = Object.create(null);
  ('中国 日本 会社員 日本語 日本人 外国 外国人 学生 学校 会社 社会 会話 電話 電車 駅 病院 銀行 郵便局 公園 ' +
   '映画館 美術館 図書館 交番 信号 交差点 横断歩道 駐車場 空港 新幹線 地下鉄 旅行 買い物 料理 掃除 ' +
   '洗濯 宿題 試験 質問 説明 約束 準備 用意 用事 予定 経験 興味 趣味 特技 習慣 文化 歴史 地理 科学 ' +
   '数学 音楽 映画 絵画 写真 運動 散歩 一人 二人 大人 子供 家族 両親 兄弟 姉妹 祖父 祖母 友達 名前 ' +
   '年齢 住所 誕生日 天気 元気 病気 薬 歯医者 眼科 外科 内科 漢字 平仮名 片仮名 文法 単語 発音 授業 ' +
   '教室 体育館 自転車 今日 明日 昨日 毎日 今朝 今年 来年 去年 時間 先生 本当 大丈夫').split(' ').forEach(function (word) {
    if (word) JP_KANJI_SAFE[word] = 1;
  });

  var vocabCache = null;
  var vocabCacheCount = -1;
  function vocabMap() {
    var list = global.YQ_VOCAB || [];
    if (vocabCache && vocabCacheCount === list.length) return vocabCache;
    var map = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item && item.w) map[item.w] = item.r || true;
    }
    vocabCache = map;
    vocabCacheCount = list.length;
    return map;
  }

  function isKnownJapaneseWord(word) {
    var value = String(word || '').trim();
    if (!value) return false;
    if (JP_KANJI_SAFE[value]) return true;
    return !!vocabMap()[value];
  }

  function allMatches(text, regex) {
    var flags = regex.flags.indexOf('g') >= 0 ? regex.flags : regex.flags + 'g';
    var re = new RegExp(regex.source, flags);
    var out = [], m;
    while ((m = re.exec(text)) !== null) {
      out.push(m);
      if (m[0].length === 0) re.lastIndex++;
    }
    return out;
  }

  function hasJapanese(text, opts) {
    var value = String(text == null ? '' : text);
    if (!value.trim()) return false;
    if (opts && opts.reading && kana.test(String(opts.reading))) return true;
    if (kana.test(value)) return true;
    if (opts && opts.isJa) return han.test(value);
    return !!JP_KANJI_SAFE[value.trim()];
  }

  // A quote that contains no kana is Japanese only when it looks like a
  // Japanese lexeme (or a short kanji compound), not Chinese prose.
  function isJapaneseQuoteText(text) {
    var value = String(text || '');
    if (kana.test(value)) return true;
    var compact = value.replace(/[\s\u3000・、。，．！？?!「」『』（）()【】〔〕〈〉《》…—―〜～\[\]]/g, '');
    if (!compact || !han.test(compact)) return false;
    if (chineseAny.test(compact)) return false;
    if (isKnownJapaneseWord(compact)) return true;
    if (compact.length === 1) return false;
    return compact.length <= 12 && /^[一-龯㐀-䶿々〆〇0-9０-９]+$/.test(compact);
  }

  // Chinese prose can touch a Japanese run without punctuation (是学生です).
  // Trim only the few copulas/particles that cannot start a Japanese word,
  // with exceptions for real Japanese words such as 是非 / 了解 / 在宅.
  function trimChineseLead(value) {
    var previous;
    do {
      previous = value;
      value = value.replace(/^(?:是(?!非|正)|的(?!確)|了(?!解|承|知|見)|在(?!宅|庫|院|学|住|日|留|籍|任|職|来|る|り)|于|也)/, '');
    } while (value !== previous);
    return value;
  }

  function scanRuns(text, base, quoted, opts) {
    var runs = [];
    var isJaContext = !!(opts && opts.isJa);
    var offset = 0;
    allMatches(text, chineseBoundary).concat([{ index: text.length, 0: '' }]).forEach(function (separator) {
      var fragment = text.slice(offset, separator.index);
      allMatches(fragment, japaneseRun).forEach(function (match) {
        var raw = match[0].replace(/[」』]$/, '');
        var value = quoted ? raw : trimChineseLead(raw);
        if (!value) return;
        var leading = raw.length - value.length;
        // A lone particle between two quotes (「学生」と「会社員」) is not
        // worth a separate utterance and makes the queue sound choppy.
        if (!quoted && value.length <= 3 && /^[はがをにでともやのへからまでより]+$/.test(value)) return;
        if (!kana.test(value) && !isJaContext && !JP_KANJI_SAFE[value]) return;
        if (!hasJapanese(value, isJaContext ? { isJa: true } : null)) return;
        var start = base + offset + match.index + leading;
        runs.push({ start: start, end: start + value.length, text: value });
      });
      offset = separator.index + separator[0].length;
    });
    return runs;
  }

  function japaneseParts(text, opts) {
    var parts = [];
    var offset = 0;
    allMatches(text, quotePattern).forEach(function (quote) {
      var start = quote.index;
      parts = parts.concat(scanRuns(text.slice(offset, start), offset, false, opts));
      var inner = quote[0].slice(1, -1);
      var end = start + quote[0].length;
      if (kana.test(inner)) {
        var spoken = scanRuns(inner, 0, true, null).map(function (part) { return part.text; });
        if (spoken.length) parts.push({ start: start, end: end, text: spoken.join('／'), runs: spoken });
      } else if (han.test(inner) && isJapaneseQuoteText(inner)) {
        var clean = inner.replace(/^\s+|\s+$/g, '');
        if (clean) parts.push({ start: start, end: end, text: clean, runs: [clean] });
      }
      offset = end;
    });
    return parts.concat(scanRuns(text.slice(offset), offset, false, opts));
  }

  function extractJapaneseRuns(rawText, opts) {
    var result = [];
    japaneseParts(String(rawText || ''), opts).forEach(function (part) {
      (part.runs || [part.text]).forEach(function (run) {
        var value = String(run == null ? '' : run).trim();
        if (value && value !== result[result.length - 1]) result.push(value);
      });
    });
    return result;
  }

  function formatInlineQuotes(rawText, opts) {
    var text = String(rawText || '');
    var html = '';
    var offset = 0;
    japaneseParts(text, opts).forEach(function (part) {
      html += esc(text.slice(offset, part.start)) +
        '<span class="jp-quote" role="button" tabindex="0" data-act="speakQuote" data-text="' +
        esc(part.text) + '">' + esc(text.slice(part.start, part.end)) + '</span>';
      offset = part.end;
    });
    return html + esc(text.slice(offset));
  }

  var stemBreak = /\n|[A-Za-z](?=[「『])|[「」『』【】〔〕〈〉《》]|（\s*）|\(\s*\)|\[\s*[_＿]+\s*\]|[_＿]{2,}|\[\s*★\s*\]|★|[。、，．！？?!…]/g;
  function formatStemSegments(rawStem) {
    var text = String(rawStem || '').replace(/\r\n?/g, '\n');
    var html = '';
    var offset = 0;
    function segment(end) {
      var value = text.slice(offset, end);
      if (!value) return '';
      if (!canSpeak(value, { isJa: true })) return esc(value);
      return '<span class="tap-seg" role="button" tabindex="0" data-act="speakSeg" data-ja="1" data-text="' +
        esc(value.trim()) + '">' + esc(value) + '</span>';
    }
    allMatches(text, stemBreak).forEach(function (separator) {
      var start = separator.index;
      var mark = separator[0];
      if ('。、，．！？?!…'.indexOf(mark) >= 0) html += segment(start + mark.length);
      else {
        html += segment(start);
        if (mark === '\n') html += '<br>';
        else if (mark.indexOf('★') >= 0) html += '<span class="star-slot">★</span>';
        else if (/^[（(\[_＿]/.test(mark)) html += '<span class="blank">（　）</span>';
        else html += esc(mark);
      }
      offset = start + mark.length;
    });
    return html + segment(text.length);
  }

  function canSpeak(text, opts) {
    return hasJapanese(text, opts);
  }

  var speechToken = 0;
  var activeElement = null;
  var activeElements = [];
  var pending = null;
  var nextUtterance = 0;

  function collectSpeakEls(opts) {
    var els = [];
    function add(el) {
      if (!el || el.nodeType !== 1 || !el.classList || els.indexOf(el) >= 0) return;
      els.push(el);
    }
    if (opts) {
      add(opts.el);
      // A speaker button often wraps the svg; add both so the pulse lands on
      // the tapped button AND its icon.
      if (opts.el && opts.el.querySelectorAll) {
        Array.prototype.slice.call(opts.el.querySelectorAll('.px-spk')).forEach(add);
      }
      if (opts.els && opts.els.nodeType === 1) add(opts.els);
      else if (opts.els) Array.prototype.slice.call(opts.els).forEach(add);
    }
    return els;
  }

  function paintSpeaking(el, on) {
    if (!el || !el.classList) return;
    if (on) el.classList.add('speaking');
    else el.classList.remove('speaking');
  }

  function markSpeaking(els, on) {
    (els || []).forEach(function (el) {
      paintSpeaking(el, on);
      if (!el || !el.querySelectorAll) return;
      var icons = el.querySelectorAll('.px-spk');
      for (var i = 0; i < icons.length; i++) paintSpeaking(icons[i], on);
    });
  }

  // ---------- hybrid native kana studio audio ----------
  // YQ_KANA_AUDIO maps every isolated hiragana / katakana / yoon syllable to a
  // studio clip stem under audio/kana/. Only an exact single-syllable match
  // takes this zero-latency path; words, sentences and custom readings keep
  // going to VOICEVOX (0.vvm) so their prosody stays natural.
  var activeKanaAudio = null;
  var kanaAudioCache = {};

  function lookupKanaAudio(text) {
    var key = String(text || '').trim();
    if (!key) return '';
    if (global.YQ_KANA_AUDIO && global.YQ_KANA_AUDIO[key]) {
      return 'audio/kana/' + global.YQ_KANA_AUDIO[key] + '.mp3';
    }
    return '';
  }

  // One Audio element per clip is created once and reused forever, so
  // replaying the same kana starts from a warm cache (0ms latency).
  function kanaAudioFor(src) {
    var cached = kanaAudioCache[src];
    if (cached) return cached;
    if (typeof global.Audio !== 'function') return null;
    var audio;
    try { audio = new global.Audio(src); } catch (e) { return null; }
    try { audio.preload = 'auto'; } catch (e) {}
    kanaAudioCache[src] = audio;
    return audio;
  }

  function releaseKanaAudio(audio) {
    if (!audio) return;
    try { audio.onended = null; audio.onerror = null; } catch (e) {}
    try { audio.pause(); audio.currentTime = 0; } catch (e) {}
    if (activeKanaAudio === audio) activeKanaAudio = null;
  }

  function onNativeTtsDone(id, ok) {
    // Native voices finish at a different moment than the final mora; always
    // tear the karaoke sweep down so no stale highlight survives playback.
    if (!id || !kara.id || String(id) === String(kara.id)) karaStop();
    if (!pending || pending.id !== id) return;
    var utterance = pending;
    pending = null;
    clearTimeout(utterance.timer);
    utterance.resolve(!!ok);
  }

  function clearSpeaking() {
    markSpeaking(activeElements, false);
    activeElement = null;
    activeElements = [];
    // Defensive sweep: a node replaced by a re-render can otherwise leave the
    // pulse stuck on while another speaker starts.
    try {
      var stray = document.querySelectorAll('.speaking');
      for (var i = 0; i < stray.length; i++) {
        if (stray[i] && stray[i].classList) stray[i].classList.remove('speaking');
      }
    } catch (e) {}
  }

  function stopSpeak() {
    speechToken++;
    // A native studio clip is not owned by the bridge, so kill it here first.
    releaseKanaAudio(activeKanaAudio);
    activeKanaAudio = null;
    clearSpeaking();
    karaStop();
    if (pending) onNativeTtsDone(pending.id, false);
    try {
      if (bridge && bridge.stopSpeak) bridge.stopSpeak();
      else if (!bridge && global.speechSynthesis) global.speechSynthesis.cancel();
    } catch (e) {}
  }

  function failUtterance(id) {
    // In a desktop browser with no Japanese voice the engine fails instantly.
    // Keep the estimated karaoke sweep alive long enough to preview, then let
    // the normal onNativeTtsDone teardown clear it.
    if (kara.el && !kara.native && kara.spans.length) {
      var token = kara.token;
      var wait = 180 + kara.spans.length * 165 + 500;
      setTimeout(function () {
        if (token !== kara.token) return;
        if (kara.el && kara.native) return;
        onNativeTtsDone(id, false);
      }, wait);
      return;
    }
    onNativeTtsDone(id, false);
  }

  // Only output is normalized. A topic marker is not the independent は tile.
  function topicReading(text) {
    return String(text||'')
      .replace(/(^|[。！？「、\s])(わたし|ワタシ|私)([ \t　]*)は(?=$|[\s。、！？」「ぁ-んァ-ヺ一-龯])/g,'$1わたし$3わ')
      .replace(/(^|[\s、。！？「『（・,!?])(こんにち|こんばん)は(?=$|[\s、。！？」「』）・,!?ー〜～ァ-ヺ])/g,'$1$2わ');
  }
  function startUtterance(text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if(!opts.isKana && !bridge){
        text=topicReading(text);
        if(text==='今日は' && opts.reading==='こんにちは')text='こんにちわ';
      }
      var id = 'ja-' + (++nextUtterance);
      if (kara.el) kara.id = id;
      var rate = opts.rate || normalizeRate(state.settings.rate);
      pending = {
        id: id, resolve: resolve,
        timer: setTimeout(function () { stopSpeak(); }, Math.max(20000, text.length * 1000))
      };

      // VOICEVOX (or the browser system voice): used for every word / sentence
      // and as the safety net whenever a studio clip cannot play.
      function startEngineSpeech() {
        try {
          if (bridge && typeof bridge.speakJaWithAccent === 'function') {
            bridge.speakJaWithAccent(text, rate, !!opts.isKana, id,
              (typeof opts.accent === 'number' ? opts.accent : -1),
              opts.isKana ? String(opts.accentReading || opts.reading || '') : topicReading(opts.accentReading || opts.reading || ''));
          } else if (bridge && bridge.speakJa) {
            bridge.speakJa(text, rate, !!opts.isKana, id);
          } else if (!bridge && global.speechSynthesis) {
            var voices = global.speechSynthesis.getVoices();
            var voice = voices.find(function (v) { return /^ja(?:-|_|\b)/i.test(v.lang); });
            if (!voice) { if(opts.user)toast('浏览器未检测到日语语音，请安装日语语音包。安卓端使用内置语音。',3500); return failUtterance(id); }
            var utterance = new SpeechSynthesisUtterance(text);
            utterance.voice = voice;
            utterance.lang = 'ja-JP';
            utterance.rate = rate;
            utterance.onend = function () { onNativeTtsDone(id, true); };
            utterance.onerror = function () { onNativeTtsDone(id, false); };
            global.speechSynthesis.speak(utterance);
          } else failUtterance(id);
        } catch (e) { failUtterance(id); }
      }

      // An isolated kana / yoon syllable hits the cached studio clip first.
      var kanaClip = opts.isKana && lookupKanaAudio(text);
      var audio = kanaClip ? kanaAudioFor(kanaClip) : null;
      if (audio) {
        var fellBack = false;
        var fallBack = function () {
          // Missing file, unsupported codec or a blocked autoplay must never
          // go silent: hand the very same utterance to the native engine.
          if (fellBack) return;
          fellBack = true;
          if (activeKanaAudio === audio) activeKanaAudio = null;
          try { audio.onended = null; audio.onerror = null; } catch (e) {}
          try { audio.pause(); } catch (e) {}
          // The session may have been stopped while the clip was loading.
          if (!pending || pending.id !== id) return;
          startEngineSpeech();
        };
        if (activeKanaAudio && activeKanaAudio !== audio) releaseKanaAudio(activeKanaAudio);
        activeKanaAudio = audio;
        try { audio.currentTime = 0; } catch (e) {}
        audio.playbackRate = Math.max(0.65, Math.min(1.25, rate || 1.0));
        audio.onended = function () {
          if (activeKanaAudio === audio) activeKanaAudio = null;
          onNativeTtsDone(id, true);
        };
        audio.onerror = function () { fallBack(); };
        var p = null;
        try { p = audio.play(); } catch (e) { fallBack(); return; }
        if (p && typeof p.catch === 'function') p.catch(function () { fallBack(); });
        return;
      }
      startEngineSpeech();
    });
  }

  function ttsCapsInfo() {
    if (!bridge || !bridge.ttsCaps) return null;
    try { return JSON.parse(bridge.ttsCaps()); } catch (e) { return null; }
  }

  var ttsNotice = '';
  function showTtsNotice(kind) {
    if (ttsNotice === kind) return;
    // A definitively failed engine must never fall back to the "preparing" hint.
    if (kind === 'loading' && ttsNotice === 'failed') return;
    ttsNotice = kind;
    if (kind === 'failed') toast('离线语音初始化失败，请到「设置 → 诊断与崩溃日志」导出日志', 3200);
    else toast('语音引擎准备中…', 1600);
  }

  function notifyTtsLoading(opts) {
    if (!opts || !opts.user || !opts.el) return;
    if (!bridge) {
      var voices = global.speechSynthesis && global.speechSynthesis.getVoices
        ? global.speechSynthesis.getVoices() : [];
      if (!voices || !voices.length) showTtsNotice('loading');
      else ttsNotice = '';
      return;
    }
    var caps = ttsCapsInfo();
    var ready = false;
    if (caps) ready = !!(caps.local || caps.sysJa);
    else {
      try { ready = !!(bridge.ttsAvailable && bridge.ttsAvailable()); } catch (e) { ready = false; }
    }
    if (ready) { ttsNotice = ''; return; }
    if (!caps || caps.loading || caps.state === 'loading' || caps.state === 'idle') {
      showTtsNotice('loading');
      return;
    }
    if (caps.state === 'failed' && !caps.local && !caps.sysJa) showTtsNotice('failed');
    else showTtsNotice('loading');
  }

  // ---------- real-time karaoke highlight ----------
  // One `.mo` span is one spoken unit. Small yoon / vowel kana merge into the
  // preceding kana so a span never splits a single mora (きょ / ふぁ / ウィ).
  var KARA_SMALL = 'ゃゅょぁぃぅぇぉャュョァィゥェォ';
  var KARA_MOJI = /[ぁ-ゖァ-ヺｦ-ﾟーｰ一-龯㐀-䶿々〆〇]/;

  function karaokeHtml(text) {
    var value = String(text == null ? '' : text);
    var html = '';
    var buffer = '';
    var mora = 0;
    function flush() {
      if (!buffer) return;
      html += '<span class="mo" data-m="' + mora + '">' + esc(buffer) + '</span>';
      mora++;
      buffer = '';
    }
    for (var i = 0; i < value.length; i++) {
      var ch = value.charAt(i);
      if (KARA_MOJI.test(ch)) {
        // ゃゅょ / ぁぃぅぇぉ and their katakana forms ride on the previous unit.
        if (buffer && KARA_SMALL.indexOf(ch) < 0) flush();
        buffer += ch;
      } else {
        flush();
        html += esc(ch);
      }
    }
    flush();
    return html;
  }

  var kara = {
    el: null, spans: [], starts: [], ends: [],
    raf: 0, fallback: 0, startMs: 0, token: 0,
    active: -1, doneUpTo: -1, finished: false, native: false, id: ''
  };

  function karaNow() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }

  function karaRequest(fn) {
    if (global.requestAnimationFrame) return global.requestAnimationFrame(fn);
    return setTimeout(function () { fn(karaNow()); }, 16);
  }

  function karaCancelFrame() {
    if (kara.raf) {
      if (global.cancelAnimationFrame) global.cancelAnimationFrame(kara.raf);
      else clearTimeout(kara.raf);
      kara.raf = 0;
    }
    if (kara.fallback) { clearTimeout(kara.fallback); kara.fallback = 0; }
  }

  function karaClearMarks(el) {
    var root = el || kara.el;
    if (!root || !root.querySelectorAll) return;
    var lit = root.querySelectorAll('.mo.kara, .mo.kara-done');
    for (var i = 0; i < lit.length; i++) {
      lit[i].classList.remove('kara');
      lit[i].classList.remove('kara-done');
    }
  }

  function karaStop() {
    kara.token++;
    karaCancelFrame();
    karaClearMarks(kara.el);
    kara.el = null;
    kara.spans = [];
    kara.starts = [];
    kara.ends = [];
    kara.active = -1;
    kara.doneUpTo = -1;
    kara.finished = false;
    kara.native = false;
    kara.id = '';
  }

  function karaIsBox(el) {
    if (!el || el.nodeType !== 1 || !el.classList) return false;
    if (el.classList.contains('kara-box')) return true;
    return !!(el.getAttribute && el.getAttribute('data-kara') != null);
  }

  function karaOwnsMo(el) {
    return !!(el && el.nodeType === 1 && el.querySelector && el.querySelector('.mo'));
  }

  // Resolve the karaoke box for THIS utterance only. Never scan the document:
  // an unrelated example sentence must not animate when a different speaker is
  // tapped. A box is eligible only when it belongs to the tapped card.
  function karaResolveEl(opts) {
    opts = opts || {};
    var explicit = opts.karaEl || opts.karaokeEl;
    if (typeof explicit === 'string') {
      try {
        if (explicit.charAt(0) === '#') explicit = document.getElementById(explicit.slice(1));
        else explicit = document.querySelector(explicit);
      } catch (e) { explicit = null; }
    }
    if (explicit && explicit.nodeType === 1 && (karaIsBox(explicit) || karaOwnsMo(explicit))) return explicit;

    var el = opts.el;
    if (!el || el.nodeType !== 1) return null;
    if (karaIsBox(el) || karaOwnsMo(el)) return el;

    var container = null;
    if (el.closest) {
      try {
        container = el.closest('.ex-row, .example, .ex-card, .word-ex, .wd-example, .kara-wrap, .lesson-ex, .q-ex');
      } catch (e2) { container = null; }
    }
    if (!container) return null;

    // Walk the ancestor chain inside that one card and accept only a karaoke
    // box that is a sibling (or the parent) of the tapped element.
    var node = el;
    while (node && node.nodeType === 1 && node !== container) {
      var parent = node.parentNode;
      if (!parent || parent.nodeType !== 1) break;
      var kids = parent.children || [];
      for (var i = 0; i < kids.length; i++) {
        var sib = kids[i];
        if (!sib || sib === node || sib.nodeType !== 1) continue;
        if (karaIsBox(sib) && karaOwnsMo(sib)) return sib;
      }
      if (karaIsBox(parent) && karaOwnsMo(parent)) return parent;
      node = parent;
    }
    return null;
  }

  function karaPrepare(el, spans) {
    karaStop();
    kara.el = el;
    kara.spans = spans;
    kara.startMs = 0;
    karaClearMarks(el);
    var token = kara.token;
    // Native VOICEVOX calls __onTtsTimings immediately. Browsers and fallback
    // system voices never do, so after 180ms we run an estimated 165ms / mora
    // sweep to keep the desktop preview alive.
    kara.fallback = setTimeout(function () {
      kara.fallback = 0;
      if (token !== kara.token || kara.native || !kara.el) return;
      karaEstimate(token);
    }, 180);
  }

  function karaStart(opts) {
    var el = karaResolveEl(opts);
    if (!el) return;
    var spans = el.querySelectorAll ? el.querySelectorAll('.mo') : [];
    if (!spans.length) return;
    karaPrepare(el, Array.prototype.slice.call(spans));
  }

  function karaTimings(list) {
    var out = [];
    if (!list || !list.length) return out;
    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var s = Number(item.s != null ? item.s : item.start);
      var e = Number(item.e != null ? item.e : item.end);
      if (!isFinite(s) || !isFinite(e)) continue;
      if (e < s) { var swap = s; s = e; e = swap; }
      out.push({ s: s, e: e });
    }
    if (!out.length) return out;
    var max = 0;
    for (var j = 0; j < out.length; j++) if (out[j].e > max) max = out[j].e;
    // Android / iOS report milliseconds; tolerate second-based payloads.
    if (max > 0 && max < 20) {
      for (var k = 0; k < out.length; k++) { out[k].s *= 1000; out[k].e *= 1000; }
    }
    out.sort(function (a, b) { return a.s - b.s; });
    return out;
  }

  // Kanji tokens can make the span count differ from the mora count. Sample
  // the timing curve proportionally so a 2-kanji / 5-mora word still sweeps
  // evenly instead of racing ahead or stalling on the last token.
  function karaBoundary(list, pos, isEnd) {
    var n = list.length;
    if (pos <= 0) return list[0].s;
    if (pos >= n) return list[n - 1].e;
    var i = Math.floor(pos);
    var frac = pos - i;
    if (frac < 0.0001) return isEnd ? list[i - 1].e : list[i].s;
    return list[i].s + (list[i].e - list[i].s) * frac;
  }

  function karaMap(list) {
    var n = kara.spans.length;
    var m = list.length;
    if (!n || !m) return false;
    var starts = new Array(n);
    var ends = new Array(n);
    for (var i = 0; i < n; i++) {
      starts[i] = karaBoundary(list, i * m / n, false);
      ends[i] = karaBoundary(list, (i + 1) * m / n, true);
      if (ends[i] < starts[i]) ends[i] = starts[i];
    }
    kara.starts = starts;
    kara.ends = ends;
    return true;
  }

  function karaPaint(elapsed, token) {
    if (token !== kara.token) return true;
    var spans = kara.spans;
    var count = spans.length;
    if (!count) return true;
    var active = -1;
    var done = -1;
    for (var i = 0; i < count; i++) {
      if (elapsed >= kara.ends[i]) done = i;
      else if (elapsed >= kara.starts[i]) { active = i; break; }
      else break;
    }
    if (done > kara.doneUpTo) {
      for (var d = Math.max(0, kara.doneUpTo + 1); d <= done; d++) {
        if (!spans[d]) continue;
        spans[d].classList.remove('kara');
        spans[d].classList.add('kara-done');
      }
      kara.doneUpTo = done;
    }
    if (active !== kara.active) {
      var prev = kara.active;
      if (prev >= 0 && spans[prev]) {
        spans[prev].classList.remove('kara');
        if (prev !== active) spans[prev].classList.add('kara-done');
      }
      if (active >= 0 && spans[active]) {
        spans[active].classList.add('kara');
        spans[active].classList.remove('kara-done');
      }
      kara.active = active;
    }
    if (elapsed > kara.ends[count - 1] + 220) {
      kara.finished = true;
      return true;
    }
    return false;
  }

  function karaLoop(token) {
    if (token !== kara.token) return;
    karaCancelFrame();
    function tick(now) {
      kara.raf = 0;
      if (token !== kara.token) return;
      var elapsed = Math.max(0, now - kara.startMs);
      var ended = karaPaint(elapsed, token);
      if (!ended && token === kara.token) kara.raf = karaRequest(tick);
    }
    kara.raf = karaRequest(tick);
  }

  function karaEstimate(token) {
    if (token !== kara.token || !kara.spans.length) return;
    var per = 165;
    var n = kara.spans.length;
    var starts = new Array(n);
    var ends = new Array(n);
    for (var i = 0; i < n; i++) {
      starts[i] = i * per;
      ends[i] = (i + 1) * per;
    }
    kara.starts = starts;
    kara.ends = ends;
    kara.native = false;
    kara.finished = false;
    kara.active = -1;
    kara.doneUpTo = -1;
    kara.startMs = karaNow();
    karaPaint(0, token);
    karaLoop(token);
  }

  function onTtsTimings(id, timings) {
    if (arguments.length === 1 && Array.isArray(id)) { timings = id; id = ''; }
    if (typeof timings === 'string') {
      try { timings = JSON.parse(timings); } catch (e) { return; }
    }
    var list = karaTimings(timings);
    if (!list.length) return;
    if (!pending && !kara.el) return;
    var targetId = id == null ? '' : String(id);
    if (targetId && pending && pending.id && targetId !== pending.id) return;
    if (targetId && kara.id && targetId !== kara.id) return;

    // Karaoke is opt-in per utterance: karaStart(opts) must have resolved a
    // box for THIS speak call. Never discover one globally here, or an
    // unrelated example sentence would animate for a word / kana speaker.
    if (!kara.el || !document.body.contains(kara.el)) return;
    // A live re-render may have replaced the spans while the container itself
    // stayed mounted; always re-query before painting.
    var live = kara.el.querySelectorAll('.mo');
    if (!live.length) return;
    kara.spans = Array.prototype.slice.call(live);
    karaCancelFrame();
    kara.native = true;
    kara.finished = false;
    kara.active = -1;
    kara.doneUpTo = -1;
    karaClearMarks(kara.el);
    if (!karaMap(list)) return;
    kara.startMs = karaNow();
    var token = kara.token;
    karaPaint(0, token);
    karaLoop(token);
  }

  global.__onTtsTimings = function () { return onTtsTimings.apply(null, arguments); };

  // 620ms of silence between phrase chunks so the learner can shadow aloud.
  // The speechToken check makes stopSpeak() cancel the wait instantly.
  function chunkPause(token) {
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(token === speechToken); }, 620);
    });
  }

  // Decide whether this run is spoken as one fluent sentence or phrase by
  // phrase. 断句模式 is opt-in and never applies to kana readings / clips.
  function speechPieces(piece, opts) {
    var value = String(piece == null ? '' : piece);
    var wanted = opts.chunk === true || (!!state.settings.chunkSpeak && !opts.isKana);
    if (!wanted || opts.isKana) return [piece];
    // speakQueue must never chunk a single word (<= 7 chars, no punctuation).
    var word = value.replace(/^\s+|\s+$/g, '');
    if (word.length <= 7 && !CHUNK_BREAK.test(word)) return [piece];
    if (value.length < 10 || lookupKanaAudio(value)) return [piece];
    var chunks = splitPhraseChunks(value).filter(function (chunk) {
      return canSpeak(chunk, opts);
    });
    return chunks.length > 1 ? chunks : [piece];
  }

  // ---------- Japanese TTS text hygiene ----------
  // 1) Furigana in parentheses: 学生(がくせい) must be read as がくせい — never
  //    as kanji + literal brackets on the web / fallback voices.
  // 2) Inline spaces: わたしは がくせいです is one fluent sentence, so sentence
  //    mode joins the spaces. 断句 mode keeps spaces as phrase boundaries, but a
  //    particle (は / へ / を) must never sit detached inside or between chunks.
  var JP_RUN_CHAR = '\\u3041-\\u3096\\u30A1-\\u30FC\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\u3005\\u3006\\u3007';
  var FURIGANA_RE = new RegExp('([' + JP_RUN_CHAR + ']+)[（(]([\\u3041-\\u3096\\u30A1-\\u30FC・ー]+)[）)]', 'g');
  var KANJI_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3005\u3006\u3007]/;
  var JP_INLINE_SPACE_RE = new RegExp('([' + JP_RUN_CHAR + '])[ \\t\\u3000]+(?=[' + JP_RUN_CHAR + '])', 'g');
  var JP_PARTICLE_AFTER_RE = /([はへを])[ \t\u3000]+/g;
  var JP_PARTICLE_BEFORE_RE = /[ \t\u3000]+([はへを])/g;

  function cleanSpeechText(text, opts) {
    opts = opts || {};
    var value = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    // Ruby markup can arrive from rendered example cards. Drop the <rt>
    // reading first, then every remaining tag, so the engine never speaks a
    // word twice (食<rt>た</rt>べる → 食べる).
    value = value.replace(/<rt[^>]*>[\s\S]*?<\/rt>/gi, '').replace(/<[^>]+>/g, '');
    if (!value) return '';
    // Two passes so chains such as 日本(にほん)語(ご) collapse completely.
    for (var pass = 0; pass < 2; pass++) {
      value = value.replace(FURIGANA_RE, function (all, word, reading) {
        if (!KANJI_RE.test(word)) return all;
        // The match may start with kana that belongs to the surrounding
        // sentence (これは学生(がくせい)). Keep that prefix unless the reading
        // itself covers it (お茶(おちゃ) → おちゃ).
        var lead = 0;
        while (lead < word.length && !KANJI_RE.test(word.charAt(lead))) lead++;
        if (lead > 0) {
          var prefix = word.slice(0, lead);
          if (reading.indexOf(prefix) !== 0) return prefix + reading;
        }
        return reading;
      });
    }
    // Kana readings are already free of kanji furigana, but they still need
    // the same inline-space hygiene: a stray space inside a reading would make
    // the native engine pronounce two separate tokens.
    var chunked = opts.chunk != null ? !!opts.chunk : isChunkSpeak();
    if (chunked) {
      value = value.replace(JP_PARTICLE_BEFORE_RE, '$1').replace(JP_PARTICLE_AFTER_RE, '$1');
    } else {
      value = value.replace(JP_INLINE_SPACE_RE, '$1');
    }
    return value;
  }

  async function speakQueue(runs, opts) {
    if(global.YQ && global.YQ.Coach && global.YQ.Coach.quiet()) {
      if (opts && opts.user) toast('安静学习中，可在学习页开启声音');
      return;
    }
    opts = opts || {};
    var spoken = (runs || []).map(function (run) {
      return String(run == null ? '' : run).trim();
    }).filter(function (run) { return run.length > 0; });
    if (!spoken.length) return;
    var els = collectSpeakEls(opts);
    notifyTtsLoading(opts);
    var toggled = opts.el && opts.el === activeElement;
    stopSpeak();
    if (toggled) return;
    karaStart(opts);
    var token = speechToken;
    activeElement = opts.el || (els[0] || null);
    activeElements = els;
    markSpeaking(activeElements, true);
    for (var i = 0; i < spoken.length && token === speechToken; i++) {
      var piece = cleanSpeechText(spoken[i], opts);
      if (!piece || !canSpeak(piece, opts)) continue;
      var pieces = speechPieces(piece, opts);
      var failed = false;
      for (var p = 0; p < pieces.length && token === speechToken; p++) {
        if (p > 0 && !(await chunkPause(token))) break;
        // Every chunk leaves with clean furigana and no floating particle.
        var utterance = cleanSpeechText(pieces[p], { isKana: opts.isKana, chunk: true });
        if (!utterance) utterance = pieces[p];
        var ok = await startUtterance(utterance, opts);
        if (!ok) {
          // An empty / non-Japanese fragment must never stop valid runs.
          if (!utterance.trim() || !canSpeak(utterance, opts)) continue;
          failed = true;
          break;
        }
      }
      if (failed) break;
    }
    if (token === speechToken) clearSpeaking();
  }

  var PURE_KANA_READING = /^[\u3041-\u3096\u30A1-\u30FC・\s]+$/;
  var SENTENCE_PUNCT = /[。！？!?、]/;

  // A reading is only a fallback for text with no Japanese characters. Native
  // OpenJTalk needs the original kanji to choose the exact Tokyo pitch accent,
  // so a short kana reading must never overwrite 学生 / 青い / 日本語.
  function usableReading(text, opts) {
    var reading = opts && opts.reading != null ? String(opts.reading).trim() : '';
    if (!reading || !PURE_KANA_READING.test(reading)) return '';
    var token = String(text || '').trim();
    if (token.length > 8 || SENTENCE_PUNCT.test(token)) return '';
    return reading.replace(/[\s・]+/g, '');
  }

  // ---------- lazy O(1) pitch-accent lookup ----------
  // Built once from the shared vocab table (w / r / ac). pairMap disambiguates
  // homophones by reading (雨|あめ vs 飴|あめ); wordMap keeps an accent only when
  // every entry for that word agrees, or the word carries kanji (first match);
  // readMap supplies the exact kana when a caller passes an accent but no reading.
  var KANJI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\u3005\u3006\u3007]/;
  // Curated fallback for the S0 pure-kana drill words (no kanji to index).
  var PITCH_FALLBACK = {
    'あお': 1, 'あおい': 2, 'あい': 1, 'あう': 1, 'いえ': 2, 'うえ': 0,
    'いけ': 2, 'かお': 0, 'あき': 1, 'あか': 1, 'あさ': 1, 'あし': 2,
    'いき': 1, 'うみ': 1, 'えき': 1, 'いぬ': 2, 'ねこ': 1, 'やま': 2,
    'かわ': 2, 'そら': 1, 'しろ': 1, 'くろ': 1, 'はる': 1, 'なつ': 2, 'ふゆ': 2
  };
  var pitchIndex = null;
  var pitchIndexCount = -1;
  function getPitchIndex() {
    var list = global.YQ_VOCAB;
    var len = (list && list.length) || 0;
    // Re-index only when the table actually changes (e.g. late load); every
    // subsequent lookup is a plain O(1) map read.
    if (pitchIndex && pitchIndexCount === len) return pitchIndex;
    var pairMap = Object.create(null), ambiguous = Object.create(null);
    var wordMap = Object.create(null);
    var readMap = Object.create(null);
    var agg = Object.create(null);
    if (list && len) {
      for (var i = 0; i < len; i++) {
        var item = list[i];
        if (!item || item.w == null) continue;
        var w = String(item.w).trim();
        if (!w) continue;
        var r = String(item.r == null ? '' : item.r).trim();
        if (r && !readMap[w]) readMap[w] = r;
        var ac = item.ac;
        if (typeof ac !== 'number' || !(ac >= 0)) continue;
        ac = Math.floor(ac);
        if (r) {
          var pair = w + '|' + r;
          if (pairMap[pair] != null && pairMap[pair] !== ac) ambiguous[pair] = true;
          pairMap[pair] = ac;
        }
        var rec = agg[w];
        if (!rec) agg[w] = { first: ac, uniform: true, kanji: KANJI_RE.test(w) };
        else if (rec.first !== ac) rec.uniform = false;
      }
      var ws = Object.keys(agg);
      for (var j = 0; j < ws.length; j++) {
        var rec2 = agg[ws[j]];
        if (rec2.uniform || rec2.kanji) wordMap[ws[j]] = rec2.first;
      }
    }
    pitchIndex = { ambiguous: ambiguous, pairMap: pairMap, wordMap: wordMap, readMap: readMap };
    pitchIndexCount = len;
    return pitchIndex;
  }

  // Integer accent >= 0 when known, else -1. Never guesses for a multi-word
  // sentence: punctuation or a long string means "let the engine decide".
  function lookupPitchAccent(text, reading) {
    var w = String(text == null ? '' : text).trim();
    if (!w || w.length > 10 || SENTENCE_PUNCT.test(w)) return -1;
    var idx = getPitchIndex();
    var r = String(reading == null ? '' : reading).trim();
    if (r && idx.pairMap[w + '|' + r] != null) return idx.pairMap[w + '|' + r];
    if (idx.wordMap[w] != null) return idx.wordMap[w];
    if (!KANJI_RE.test(w) && PITCH_FALLBACK[w] != null) return PITCH_FALLBACK[w];
    return -1;
  }

  // Exact kana reading for a word from the same index (accent needs a reading).
  function lookupReading(text) {
    var w = String(text == null ? '' : text).trim();
    if (!w) return '';
    return getPitchIndex().readMap[w] || '';
  }

  // Exactly one kana mora: one kana character, or a two-character yōon such as
  // きゃ / しゅ / ファ / ティ. Only these isolated tiles use the studio clips.
  function isSingleKanaMora(str) {
    var value = String(str == null ? '' : str).trim();
    if (!value || value.length > 2) return false;
    if (value.length === 1) return /^[\u3041-\u3096\u30A1-\u30FA]$/.test(value);
    return /^[\u3041-\u3096\u30A1-\u30FA][\u3041\u3043\u3045\u3047\u3049\u3083\u3085\u3087\u308E\u30A1\u30A3\u30A5\u30A7\u30A9\u30E3\u30E5\u30E7\u30EE]$/.test(value);
  }

  function hasJapaneseChars(str) {
    return /[\u3041-\u3096\u30A1-\u30FA\u4E00-\u9FFF]/.test(String(str == null ? '' : str));
  }

  function speakOptions(opts, reading, kana, accent, accentReading) {
    var out = {};
    Object.keys(opts).forEach(function (key) { out[key] = opts[key]; });
    out.reading = reading || '';
    out.isKana = kana === true;
    out.accent = (typeof accent === 'number' && accent >= 0) ? Math.floor(accent) : -1;
    out.accentReading = accentReading || '';
    return out;
  }

  function speak(text, opts) {
    opts = opts || {};
    var raw = String(text == null ? '' : text);
    if(/^watashi\s*(?:wa|ha)$/i.test(raw.trim()))raw='私は';
    var reading = usableReading(raw, opts);
    var value = raw;
    var kanaOnly = false;
    var usedReading = false;

    // Isolated fifty-sound tiles keep the zero-latency studio MP3 path.
    if (opts.isKana === true && isSingleKanaMora(reading || raw)) {
      value = reading || raw;
      kanaOnly = true;
      usedReading = !!reading;
    } else if (!hasJapaneseChars(raw)) {
      // Romaji-only / empty source text may use its kana reading instead.
      if (reading) {
        value = reading;
        usedReading = true;
      }
    } else {
      // Original Japanese wins: never replace kanji with its hiragana reading.
      value = raw;
    }

    // Pitch accent: an explicit opts.accent wins; otherwise resolve it from the
    // vocab index / curated fallback. accentReading must be the exact kana so
    // the native engine can pair it with the accent (look it up if missing).
    var accent = (typeof opts.accent === 'number' && opts.accent >= 0) ? Math.floor(opts.accent) : lookupPitchAccent(raw, reading);
    var accentReading = reading || (PURE_KANA_READING.test(raw.trim()) ? raw.trim() : '');
    if (accent >= 0 && !accentReading) accentReading = lookupReading(raw);
    var speechOpts = speakOptions(opts, reading, kanaOnly, accent, accentReading);
    var runs;
    if (opts.isJa || kanaOnly || usedReading || hasJapaneseChars(value)) {
      runs = [value];
    } else {
      runs = extractJapaneseRuns(value, speechOpts);
      if (!runs.length && canSpeak(value, speechOpts)) runs = [value];
    }
    return speakQueue(runs, speechOpts);
  }

  function speakJapaneseIn(text, opts) { return speakQueue(extractJapaneseRuns(text, opts), opts); }

  var SPEAKER_SVG_INNER =
    '<path class="spk-body" d="M54,1h4v3h-4zM51,4h7v3h-7zM48,7h10v3h-10zM45,10h13v3h-13zM42,13h16v3h-16zM41,16h17v1h-17zM38,17h20v3h-20zM35,20h23v3h-23zM32,23h26v3h-26zM29,26h29v3h-29zM26,29h32v3h-32zM25,32h33v1h-33zM0,33h58v44h-58zM25,77h33v1h-33zM26,78h32v3h-32zM29,81h29v3h-29zM32,84h26v3h-26zM35,87h23v3h-23zM38,90h20v3h-20zM41,93h17v1h-17zM42,94h16v3h-16zM45,97h13v3h-13zM48,100h10v3h-10zM51,103h7v3h-7zM54,106h4v3h-4z"/>' +
    '<path class="spk-w spk-w1" d="M64,26h3v3h-3zM67,29h3v10h-3zM70,39h3v26h-3zM67,65h3v9h-3zM64,74h3v3h-3z"/>' +
    '<path class="spk-w spk-w2" d="M81,20h3v3h-3zM84,23h3v13h-3zM87,36h3v29h-3zM84,65h3v12h-3zM81,77h3v4h-3z"/>' +
    '<path class="spk-w spk-w3" d="M96,10h4v3h-4zM100,13h3v10h-3zM103,23h3v10h-3zM106,33h3v32h-3zM103,65h3v9h-3zM100,74h3v10h-3zM96,84h4v3h-4z"/>' +
    '<path class="spk-w spk-w4" d="M112,7h3v3h-3zM115,10h4v6h-4zM116,16h3v1h-3zM119,17h3v6h-3zM122,23h3v13h-3zM125,36h3v25h-3zM122,61h3v13h-3zM119,74h3v7h-3zM115,81h4v6h-4zM112,87h3v3h-3z"/>';

  function speakerIcon(extraClass) {
    var cls = 'px-spk' + (extraClass ? ' ' + extraClass : '');
    return '<svg class="' + cls + '" viewBox="0 0 128 110" aria-hidden="true" focusable="false" shape-rendering="crispEdges">' +
      SPEAKER_SVG_INNER + '</svg>';
  }

  // Crisp monochrome vector "slow" clock icon — scales cleanly, no emoji.
  function slowIcon() {
    return '<svg class="ico-slow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  }

  function speechButton(cls, label, text, opts) {
    opts = opts || {};
    var actionName = opts.mixed ? 'speakJaIn' : 'speak';
    if (opts.mixed ? !extractJapaneseRuns(text).length : !canSpeak(opts.reading || text, opts)) return '';
    return '<button type="button" class="' + cls + '" data-act="' + actionName + '" data-text="' +
      esc(text) + '"' + (opts.isJa ? ' data-ja="1"' : '') + (opts.isKana ? ' data-kana="1"' : '') +
      (opts.reading ? ' data-reading="' + esc(opts.reading) + '"' : '') +
      ' aria-label="' + esc(label) + '">' + speakerIcon() + (opts.showLabel ? ' ' + esc(label) : '') + '</button>';
  }

  // Reusable inline audio control bar: play + instant speed pill + 断句 toggle.
  // Screens can drop this under any Japanese text with YQ.audioBarHtml(text).
  function audioBarHtml(text, opts) {
    opts = opts || {};
    return '<div class="yq-audiobar ' + (opts.cls || '') + '">' +
      speechButton('yq-ab-play', opts.label || '朗读', text, {
        isJa: opts.isJa !== false,
        reading: opts.reading,
        showLabel: opts.showLabel !== false
      }) +
      '<button type="button" class="yq-ab-rate" data-act="cycleRate" aria-label="切换语速">' + rateLabel(state.settings.rate) + '</button>' +
      '<button type="button" class="yq-ab-chunk' + (state.settings.chunkSpeak ? ' on' : '') + '" data-act="toggleChunkSpeak" aria-label="切换断句模式">断句·' + (state.settings.chunkSpeak ? '开' : '关') + '</button>' +
    '</div>';
  }

  function haptic(ms) {
    if (bridge && bridge.vibrate) { try { bridge.vibrate(ms || 12); } catch (e) {} }
  }

  // Forward JS runtime errors into Android AppLogger when running in native shell
  var jsErrors = [];
  function recordJsError(msg) {
    var line = new Date().toISOString().slice(11, 23) + ' [JS] ' + String(msg || '');
    jsErrors.push(line);
    if (jsErrors.length > 40) jsErrors.shift();
    if (bridge && bridge.logEvent) {
      try { bridge.logEvent('JS', String(msg || '')); } catch (e) {}
    }
  }
  global.addEventListener('error', function (ev) {
    recordJsError((ev.message || 'error') + ' @' + (ev.filename || '') + ':' + (ev.lineno || 0));
  });
  global.addEventListener('unhandledrejection', function (ev) {
    var r = ev && ev.reason;
    recordJsError('unhandledrejection: ' + (r && r.stack ? r.stack : String(r)));
  });

  // ---------- router + spatial directional transitions ("从哪来回哪去") ----------
  var routes = {};
  var current = { name: '/home', params: {} };
  var prevRouteName = null;
  var navOrigin = null; // 'drawer' | 'back' | null
  var navStack = [];
  var internalNav = false;
  // The three bottom tabs are roots, never stack entries. `/home` is the single
  // floor below everything: no route may sit underneath it.
  var ROOT_TABS = { '/home': 1, '/explore': 1, '/growth': 1, '/me': 1 };

  // Routing always matches on the path only; `?query` stays in location.hash
  // for the screen handler to consume (flick lesson, drill mode, celebrate=1).
  function baseRoutePath(p) {
    var s = String(p == null ? '' : p);
    var q = s.indexOf('?');
    return q >= 0 ? s.slice(0, q) : s;
  }

  function pushNavPath(path) {
    var base = baseRoutePath(path);
    if (base === '/home') {
      // Home is the floor. Tapping it clears every tab / sub-page.
      navStack = ['/home'];
      return;
    }
    if (ROOT_TABS[base]) {
      // Other root tabs are siblings directly above Home. No matter how
      // often the user flips tabs, the stack stays exactly two deep.
      navStack = ['/home', base];
      return;
    }
    if (!navStack.length) navStack = ['/home'];
    // Sub-pages: walking back into a page that is already in the stack must
    // truncate the cycle instead of appending another copy of it.
    var idx = -1;
    for (var i = navStack.length - 1; i >= 0; i--) {
      if (baseRoutePath(navStack[i]) === base) { idx = i; break; }
    }
    if (idx >= 0) {
      navStack.length = idx + 1;
      navStack[idx] = path;
      return;
    }
    navStack.push(path);
    if (navStack.length > 20) navStack.shift();
  }
  function setReturn() { /* superseded by unified navStack */ }
  function getReturn(routePattern, fallback) {
    return prevPath() || fallback || '/home';
  }
  function prevPath() {
    return navStack.length > 1 ? navStack[navStack.length - 2] : null;
  }
  function canBack() {
    return navStack.length > 1;
  }
  function routeLabelForPath(path) {
    if (!path) return '';
    var hit = matchRoute(path);
    if (!hit) return '';
    return CRUMB_MAP[hit.name] || '';
  }
  function prevLabel(fallbackLabel) {
    var p = prevPath();
    return routeLabelForPath(p) || fallbackLabel || '上一页';
  }
  function back(fallback) {
    var curBase = baseRoutePath(parsePath());
    var target = fallback || '/home';
    if (navStack.length > 1) {
      navStack.pop();
      // A page may appear several times (same route, different query, or a
      // cycle). Never pop onto the page the user is already looking at.
      while (navStack.length) {
        var candidate = navStack[navStack.length - 1];
        if (baseRoutePath(candidate) !== curBase) {
          target = candidate;
          break;
        }
        navStack.pop();
      }
      if (!navStack.length) {
        target = '/home';
        navStack = ['/home'];
      }
    } else {
      navStack = ['/home'];
      if (baseRoutePath(target) !== '/home') pushNavPath(target);
    }
    navOrigin = 'back';
    internalNav = true;
    var base = location.href.split('#')[0];
    if (('#' + target) === location.hash) {
      render();
    } else {
      location.replace(base + '#' + target);
    }
  }
  function goBackTo(routePattern, fallback) {
    back(fallback);
  }

  var ROUTE_DEPTH = {
    '/home': 0,
    '/roadmap': 1, '/stats': 1, '/daily': 0, '/learn': 1, '/learn/words': 1, '/kanji': 1, '/learn/lessons': 1,
    '/review': 1, '/practice': 1, '/lab': 1, '/me': 1, '/guides': 1, '/settings': 1,
    '/lookup': 1, '/flick-drill': 2,
    '/lesson/:id': 2, '/me/wrong': 2, '/me/history': 2, '/me/words': 2, '/about': 2,
    '/quiz': 3, '/result': 3, '/flash': 3, '/write': 3
  };
  var LEARN_TABS = { '/learn': 0, '/learn/words': 1, '/learn/lessons': 2 };

  function pickTransition(fromName, toName) {
    if (!fromName || fromName === toName) return '';
    if (navOrigin === 'drawer') return 'anim-from-drawer';
    if (navOrigin === 'back') return 'anim-back';
    if (LEARN_TABS[fromName] != null && LEARN_TABS[toName] != null) {
      return LEARN_TABS[toName] > LEARN_TABS[fromName] ? 'anim-forward' : 'anim-back';
    }
    var d1 = ROUTE_DEPTH[fromName] != null ? ROUTE_DEPTH[fromName] : 1;
    var d2 = ROUTE_DEPTH[toName] != null ? ROUTE_DEPTH[toName] : 1;
    if (d2 > d1) return 'anim-forward';
    if (d2 < d1) return 'anim-back';
    return 'anim-fade';
  }

  var animClearTimer = null;
  function animateView(view, cls) {
    if (animClearTimer) { clearTimeout(animClearTimer); animClearTimer = null; }
    view.classList.remove('anim-forward', 'anim-back', 'anim-from-drawer', 'anim-fade');
    if (!cls) return;
    void view.offsetWidth;
    view.classList.add(cls);
    animClearTimer = setTimeout(function () {
      view.classList.remove('anim-forward', 'anim-back', 'anim-from-drawer', 'anim-fade');
      animClearTimer = null;
    }, 280);
  }

  function parsePath() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h) h = '/home';
    return h;
  }

  function matchRoute(path) {
    var raw = String(path || '');
    var qIdx = raw.indexOf('?');
    var cleanPath = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
    var segs = cleanPath.split('/').filter(Boolean);
    var names = Object.keys(routes);
    for (var i = 0; i < names.length; i++) {
      var pat = names[i].split('/').filter(Boolean);
      if (pat.length !== segs.length) continue;
      var params = {}, ok = true;
      for (var j = 0; j < pat.length; j++) {
        if (pat[j].charAt(0) === ':') params[pat[j].slice(1)] = decodeURIComponent(segs[j]);
        else if (pat[j] !== segs[j]) { ok = false; break; }
      }
      if (ok) return { name: names[i], params: params };
    }
    return null;
  }

  function route(name, fn) { routes[name] = fn; }

  function go(path, replace) {
    if (!path) return;
    if (path.charAt(0) !== '/') path = '/' + path;
    var base = baseRoutePath(path);
    var rootTab = base === '/home' || !!ROOT_TABS[base];
    if (rootTab) {
      // Bottom tabs must never add WebView history entries; replace the current
      // one so the system back key sees a flat Home -> tab -> Home model.
      pushNavPath(path);
    } else if (replace === 'reset') {
      navStack = [path];
    } else if (replace) {
      if (!navStack.length) navStack = ['/home'];
      navStack[navStack.length - 1] = path;
    } else {
      pushNavPath(path);
    }
    internalNav = true;
    if (('#' + path) === location.hash) {
      render();
    } else if (replace || rootTab) {
      var urlBase = location.href.split('#')[0];
      location.replace(urlBase + '#' + path);
    } else {
      location.hash = path;
    }
  }

  function render() {
    stopSpeak();
    var path = parsePath();
    // Keep the full hash (including ?query) for the route handler, but feed
    // the stack a query-free base so tab / sub-page comparisons stay stable.
    if (!internalNav) {
      var curBase = baseRoutePath(path);
      var prevBase = navStack.length >= 2 ? baseRoutePath(navStack[navStack.length - 2]) : '';
      if (prevBase && prevBase === curBase) {
        // WebView history moved back to the page we came from: pop instead of
        // pushing the same route again (this must never create a cycle).
        navStack.pop();
        navStack[navStack.length - 1] = path;
        navOrigin = 'back';
      } else {
        pushNavPath(path);
      }
    }
    internalNav = false;
    var hit = matchRoute(path);
    if (!hit) { hit = { name: '/home', params: {} }; }
    document.body.setAttribute('data-route', hit.name);
    var animCls = pickTransition(prevRouteName, hit.name);
    navOrigin = null;
    prevRouteName = hit.name;
    current = hit;
    var view = $('#view');
    if (!view) return;
    var out;
    try {
      out = routes[hit.name](hit.params);
    } catch (err) {
      view.innerHTML = '<div class="pad"><div class="card error">页面出错了：' + esc(err.message) + '</div></div>';
      if (global.console) console.error(err);
      return;
    }
    var res = typeof out === 'string' ? { html: out } : (out || { html: '' });
    view.innerHTML = res.html || '';
    animateView(view, animCls);
    document.body.classList.toggle('immersive', !!res.immersive);
    document.body.classList.toggle('writing', !!res.writing);
    var scroll = $('#view');
    if (scroll) scroll.scrollTop = 0;
    if (res.after) { try { res.after(); } catch (e) { console.error(e); } }
    if (global.YQ_SCREENS && global.YQ_SCREENS.bindInputs) {
      try { global.YQ_SCREENS.bindInputs(); } catch (e2) { console.error(e2); }
    }
    updateChrome();
    applyTheme();
    window.scrollTo(0, 0);
    if (!res.immersive && global.YQ_GUIDE && global.YQ_GUIDE.maybeAutoShow) {
      global.YQ_GUIDE.maybeAutoShow(hit.name);
    }
  }

  // ---------- taps ----------
  var actions = {};
  function action(name, fn) { actions[name] = fn; }

  var playElement = function (node) {
    var text = node.getAttribute('data-text');
    if (text == null) text = node.textContent || '';
    var reading = node.getAttribute('data-reading') || '';
    speak(text, {
      el: node,
      user: true,
      isJa: node.hasAttribute('data-ja'),
      isKana: node.hasAttribute('data-kana'),
      reading: reading
    });
  };
  action('speak', playElement);
  action('speakSeg', playElement);
  action('speakQuote', function (el) {
    var text = el.getAttribute('data-text') || '';
    var parts = text.split('／').map(function (part) { return part.trim(); }).filter(Boolean);
    speakQueue(parts, { el: el, user: true, isJa: true });
  });
  action('speakJaIn', function (el) {
    speakJapaneseIn(el.getAttribute('data-text') || '', { el: el, user: true });
  });
  action('setTheme', function (el) { setTheme(el.getAttribute('data-v')); });
  // A tap may land on the child <b> / <span> inside the button; always resolve
// the owning [data-act] node (closest) and read data-v from it, then fall
// back to data-fz-step so either attribute works.
  action('setFontSize', function (el) {
    var owner = el;
    if (owner && typeof owner.closest === 'function') {
      owner = owner.closest('[data-act="setFontSize"]') || owner;
    }
    var raw = owner && owner.getAttribute
      ? (owner.getAttribute('data-v') || owner.getAttribute('data-fz-step'))
      : null;
    // Keep data-v canonical (compact / normal / large) for the highlight pass.
    if (owner && owner.setAttribute && raw && raw !== normalizeFz(raw)) {
      owner.setAttribute('data-v', normalizeFz(raw));
    }
    return setFontSize(raw);
  });
  action('cycleFontSize', cycleFontSize);
  action('toggleThemeQuick', toggleDarkQuick);
  action('cycleRate', function () { cycleRate(); });
  action('setRate', function (el) { setRate(parseFloat(el.getAttribute('data-v'))); });
  action('toggleChunkSpeak', function () { toggleChunkSpeak(); });
  action('toggleSfxQuick', function () { toggleSfxQuick(); });
  action('toggleFurigana', function () { return setShowFurigana(!getShowFurigana()); });
  action('setFurigana', function (el) {
    var owner = el;
    if (owner && typeof owner.closest === 'function') {
      owner = owner.closest('[data-act="setFurigana"]') || owner;
    }
    var raw = owner && owner.getAttribute
      ? (owner.getAttribute('data-v') || owner.getAttribute('data-on'))
      : null;
    if (raw == null) return setShowFurigana(!getShowFurigana());
    return setShowFurigana(raw);
  });

  // Skin + voice pickers can be tapped on an inner <b>/<span>, so always
  // resolve the owning control before reading its data attribute.
  action('setSkin', function (el) {
    var owner = el;
    if (owner && typeof owner.closest === 'function') {
      owner = owner.closest('[data-act="setSkin"]') || owner;
    }
    var value = owner && owner.getAttribute
      ? (owner.getAttribute('data-skin') || owner.getAttribute('data-v'))
      : null;
    if (!value) return normalizeSkin(state.settings.skin);
    return setSkin(value);
  });
  action('cycleSkin', function () { return cycleSkin(); });
  action('setVoiceStyle', function (el) {
    var owner = el;
    if (owner && typeof owner.closest === 'function') {
      owner = owner.closest('[data-act="setVoiceStyle"]') || owner;
    }
    var value = owner && owner.getAttribute
      ? (owner.getAttribute('data-v') || owner.getAttribute('data-voice'))
      : null;
    if (value == null) return normalizeVoice(state.settings.voiceStyle);
    return setVoiceStyle(value);
  });
  action('previewVoiceStyle', function (el) {
    var owner = el;
    if (owner && typeof owner.closest === 'function') {
      owner = owner.closest('[data-act="previewVoiceStyle"]') || owner;
    }
    var value = owner && owner.getAttribute
      ? (owner.getAttribute('data-v') || owner.getAttribute('data-voice'))
      : null;
    if (value == null) return normalizeVoice(state.settings.voiceStyle);
    return previewVoiceStyle(value);
  });

  document.addEventListener('keydown', function (event) {
    if ((event.key === 'Enter' || event.key === ' ') && event.target && event.target.matches && event.target.matches('[role="button"][data-act]')) {
      event.preventDefault();
      event.target.click();
    }
  });

  document.addEventListener('click', function (e) {
    var node = e.target;
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute('data-act')) break;
      node = node.parentNode;
    }
    if (!node || node === document.body) return;
    var act = node.getAttribute('data-act');
    if (!actions[act]) return;
    if (node.getAttribute('data-stop') !== null) e.preventDefault();
    // Quick settings inside the drawer (字号 / 主题 / 音效 / 断句) must update in
    // place: swallow the tap so nothing below can close the drawer or re-route.
    if (node.closest && node.closest('#drawer')) e.stopPropagation();
    try { actions[act](node, e); } catch (err) { console.error(err); }
  }, false);

  // ---------- stats helpers ----------
  function recordStudy(n, correct) {
    var key = todayKey();
    var days = state.stats.days;
    days[key] = (days[key] || 0) + (n || 1);
    state.stats.answered = (state.stats.answered || 0) + (n || 0);
    state.stats.correct = (state.stats.correct || 0) + (correct || 0);
    if (state.stats.last !== key) {
      state.stats.streak = (state.stats.last === yesterdayKey()) ? (state.stats.streak || 0) + 1 : 1;
      state.stats.last = key;
    }
    save();
  }

  function todayCount() { return state.stats.days[todayKey()] || 0; }

  function streak() { return state.stats.streak || 0; }

  function wrongCount() { return state.wrong.length; }

  // ---------- Top Bar & Tactical Left Sidebar Drawer (1st / 2nd / 3rd level IA) ----------
  var drawerOpen = false;

  var CRUMB_MAP = {
    '/home':          '学习',
    '/explore':       '探索',
    '/atlas':         '言の庭 · 图解语法',
    '/growth':        '成长',
    '/roadmap':       '路线图',
    '/stats':         '学习进度',
    '/daily':         '每日学习',
    '/learn':         '五十音',
    '/lookup':        '查表',
    '/learn/words':   '词库',
    '/kanji':         '汉字',
    '/learn/kanji':   '汉字',
    '/learn/lessons': '系统课',
    '/lesson/:id':    '课程详情',
    '/review':        '遗忘复习',
    '/practice':      '语法刷题',
    '/me/wrong':      '错题本',
    '/me/history':    '练习记录',
    '/me/words':      '单词本',
    '/lab':           '自写朗读',
    '/me':            '我的',
    '/guides':        '功能引导',
    '/settings':      '设置',
    '/about':         '关于',
    '/quiz':          '练习',
    '/result':        '测验结果',
    '/flash':         '单词闪卡',
    '/write':         '手写练习',
    '/flick-drill':   '日语9键'
  };

  function isRouteMatch(target, curName) {
    if (target === curName) return true;
    if (target === '/learn/lessons' && curName === '/lesson/:id') return true;
    if (target === '/settings' && curName === '/about') return true;
    if (target === '/me' && (curName === '/me/history' || curName === '/me/words')) return true;
    return false;
  }

  function renderDrawer() {
    var box = $('#drawer');
    if (!box) return;
    var cur = current.name || '/home';
    var due = 0;
    if (global.YQ_SRS && typeof global.YQ_SRS.getSummary === 'function') {
      try { due = global.YQ_SRS.getSummary().dueCount || 0; } catch (e) {}
    }
    var wrong = state.wrong ? state.wrong.length : 0;

    var YQ = global.YQ || {};
    var st = (YQ.Progress && YQ.Progress.getCurrentStage) ? YQ.Progress.getCurrentStage() : { stage: 'S0', label: 'S0 零基础', isZeroBase: true };
    if (!st || typeof st !== 'object') st = { stage: 'S0', label: 'S0 零基础', isZeroBase: true };
    var stage = st.stage || 'S0';
    var stageLabel = st.label || (stage === 'S0' ? 'S0 零基础' : stage);
    var isZero = stage === 'S0';
    var isN = /^N[1-5]$/.test(stage);

    var inheritedKanji = 0;
    try {
      if (YQ.Progress && typeof YQ.Progress.getInheritedKanji === 'function') {
        var inherited = YQ.Progress.getInheritedKanji();
        if (typeof inherited === 'number') inheritedKanji = inherited;
        else if (inherited && typeof inherited.length === 'number') inheritedKanji = inherited.length;
      }
    } catch (e) { inheritedKanji = 0; }

    var dots = '<span class="hg-dot-matrix" aria-hidden="true">' +
      '<span></span><span></span><span></span>' +
      '<span></span><span></span><span></span>' +
      '<span></span><span></span><span></span>' +
    '</span>';

    function itemHtml(code, label, to, opts) {
      opts = opts || {};
      var cls = 'dr-item' + (opts.on ? ' on' : '') + (opts.cls ? ' ' + opts.cls : '');
      var right = '';
      if (opts.badge != null && opts.badge !== '') {
        right += '<em class="dr-badge' + (opts.badgeOn ? ' on' : '') + '">' + esc(opts.badge) + '</em>';
      }
      if (opts.tag) right += '<em class="dr-tag dr-meta">' + esc(opts.tag) + '</em>';
      // opts.icon: crisp monochrome inline SVG (currentColor) instead of a
      // numbered code chip. The icon + label + quiet sublabel share the same
      // button so the whole row stays one clean tap target.
      var mark = opts.icon
        ? '<span class="dr-code dr-code-icon" aria-hidden="true">' + opts.icon + '</span>'
        : (code ? '<span class="dr-code">' + esc(code) + '</span>' : '');
      var sub = opts.sub ? '<em class="dr-sub-label">' + esc(opts.sub) + '</em>' : '';
      return '<button type="button" class="' + cls + '" data-act="drawerGo" data-to="' + esc(to) + '">' +
        mark +
        '<span class="dr-label">' + esc(label) + sub + '</span>' +
        right +
      '</button>';
    }

    // 16x16 route / path glyph: two stops joined by a mitered trail.
    var ROADMAP_ICON =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
      'style="display:block;flex:none;overflow:visible" ' +
      'stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">' +
        '<circle cx="6" cy="19" r="2.5"/>' +
        '<circle cx="18" cy="5" r="2.5"/>' +
        '<path d="M6 16.5V12h12V7.5"/>' +
      '</svg>';

    // 16x16 stats glyph: three ascending bars, same monochrome stroke language.
    var STATS_ICON =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
      'style="display:block;flex:none;overflow:visible" ' +
      'stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">' +
        '<path d="M4 20h16"/>' +
        '<path d="M7 17v-5"/>' +
        '<path d="M12 17V8"/>' +
        '<path d="M17 17V4"/>' +
      '</svg>';

    // 1. Primary: one clear daily main line, no duplicate 今日 / 每日学习 entries.
    //    闯关路线图 sits directly below 今日主线 as the map of that line, grouped
    //    with 今日主线 (right after the Home route) and ahead of 遗忘巩固.
    var primary =
      '<div class="dr-group dr-primary">' +
        '<div class="dr-gtitle">主线</div>' +
        itemHtml('01', '今日主线', '/home', {
          on: cur === '/home' || cur === '/daily',
          badge: stage,
          cls: 'primary'
        }) +
        itemHtml('', '闯关路线图', '/roadmap', {
          on: cur === '/roadmap',
          icon: ROADMAP_ICON,
          sub: '全部单元进度',
          cls: 'primary dr-roadmap',
          tag: 'MAP'
        }) +
        itemHtml('', '学习进度与成就', '/stats', {
          on: cur === '/stats',
          icon: STATS_ICON,
          sub: '五步闭环总览',
          cls: 'primary dr-stats'
        }) +
        itemHtml('02', '遗忘巩固', '/review', {
          on: cur === '/review',
          badge: due > 0 ? due : '',
          badgeOn: true,
          cls: 'primary'
        }) +
      '</div>';

    // 2. Curriculum: strict Zero-Base -> Advanced order with stage-aware emphasis.
    var kanaCls = '';
    var kanaTag = '';
    if (isZero) {
      kanaCls = 'stage-focus';
      kanaTag = '当前主修';
    } else if (stage === 'N4' || stage === 'N3' || stage === 'N2' || stage === 'N1') {
      kanaCls = 'stage-dim';
      kanaTag = '基础';
    }

    var wordCls = '';
    var wordTag = '';
    if (isZero) {
      wordTag = '已学假名词';
    } else if (stage === 'N5' || stage === 'N4' || stage === 'N3') {
      wordCls = 'stage-focus';
      wordTag = '当前主修';
    }

    var kanjiCls = '';
    var kanjiTag = '';
    if (isZero) {
      kanjiCls = 'stage-dim';
      kanjiTag = 'N5解锁';
    } else {
      kanjiTag = inheritedKanji > 0 ? inheritedKanji : '2,383';
    }

    var grammarCls = '';
    var grammarTag = '';
    if (isZero) {
      grammarCls = 'stage-dim';
      grammarTag = 'N5解锁';
    } else if (isN) {
      grammarCls = 'stage-focus';
      grammarTag = 'N5–N1';
    }

    var curriculum =
      '<div class="dr-group dr-curriculum">' +
        '<div class="dr-gtitle">渐进学习</div>' +
        itemHtml('03', '五十音', '/learn', {
          on: cur === '/learn' || cur === '/learn/kana' || cur === '/kana-drill',
          cls: kanaCls,
          tag: kanaTag
        }) +
        itemHtml('04', '单词', '/learn/words', {
          on: cur === '/learn/words' || cur === '/word-drill',
          cls: wordCls,
          tag: wordTag
        }) +
        itemHtml('05', '系统课程', '/learn/lessons', {
          on: cur === '/learn/lessons' || cur === '/lesson' || cur === '/lesson/:id',
          tag: '30 课'
        }) +
        itemHtml('06', '汉字精修', '/kanji', {
          on: cur === '/kanji' || cur === '/learn/kanji',
          cls: kanjiCls,
          tag: kanjiTag
        }) +
        itemHtml('07', '语法刷题', '/practice', {
          on: cur === '/practice' || cur === '/quiz',
          cls: grammarCls,
          tag: grammarTag
        }) +
        itemHtml('08', '查表词典', '/lookup', {
          on: cur === '/lookup',
          tag: '假名 · 汉字'
        }) +
        itemHtml('09', '日语 9 键教学', '/flick-drill', {
          on: cur === '/flick-drill',
          tag: '输入法'
        }) +
      '</div>';

    // 3. Secondary tools stay compact and secondary to the learning ladder.
    var tools =
      '<div class="dr-group dr-tools">' +
        '<div class="dr-gtitle">辅助工具</div>' +
        itemHtml('', '错题本', '/me/wrong', {
          on: cur === '/me/wrong',
          badge: wrong > 0 ? wrong : '',
          cls: 'secondary'
        }) +
        itemHtml('', '自写朗读', '/lab', {
          on: cur === '/lab',
          cls: 'secondary'
        }) +
        itemHtml('', '手写练习', '/write', {
          on: cur === '/write',
          cls: 'secondary'
        }) +
      '</div>';

    var foot = [
      { label: '我的', to: '/me' },
      { label: '引导', to: '/guides' },
      { label: '设置', to: '/settings' }
    ].map(function (f) {
      return '<button type="button" class="dr-foot-btn" data-act="drawerGo" data-to="' + esc(f.to) + '">' + esc(f.label) + '</button>';
    }).join('');

    // Utility controls live here instead of clogging the /home header.
    // Row 1 is the crystal-clear A- | A | A+ size control; row 2 is the four
    // quick controls (theme / skin / 音效 / 断句). Active cells are painted by
    // updateDrawerQuickState() right after the drawer HTML is mounted.
    var quickTheme = isDark() ? '浅色' : '深色';
    var fzMode = normalizeFz(state.settings.fontSize);
    var quickSkin = skinPillLabel();
    var quickSfx = '音效·' + (sfxOn() ? '开' : '关');
    var quickChunk = '断句·' + (state.settings.chunkSpeak ? '开' : '关');

    function fzCellHtml(mode, mark, name) {
      var on = mode === fzMode;
      return '<button type="button" class="fz-vbtn' + (on ? ' on' : '') + '"' +
        ' data-fz-step="' + mode + '" data-act="setFontSize" data-v="' + mode + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '">' +
          '<b>' + mark + '</b><span>' + name + '</span>' +
        '</button>';
    }

    var quick =
      '<div class="dr-quick" aria-label="快捷设置" style="display:grid;gap:6px;padding:8px 14px 9px;background:var(--surface-soft);border-bottom:1px solid var(--line);">' +
        '<div class="fz-visual-seg" role="group" aria-label="字体大小" style="margin:0;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;">' +
          fzCellHtml('compact', 'A-', '紧凑') +
          fzCellHtml('normal', 'A', '标准') +
          fzCellHtml('large', 'A+', '大字') +
        '</div>' +
        '<div class="dr-quick-row" role="group" aria-label="快捷开关" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;">' +
          '<button type="button" class="dr-foot-btn dr-theme-quick" data-act="toggleThemeQuick" aria-label="切换到' + quickTheme + '">' + quickTheme + '</button>' +
          '<button type="button" class="dr-foot-btn dr-skin-quick" data-act="cycleSkin" aria-label="切换主题风格">' + quickSkin + '</button>' +
          '<button type="button" class="dr-foot-btn dr-sfx-quick' + (sfxOn() ? ' on' : '') + '" data-act="toggleSfxQuick" aria-label="切换音效">' + quickSfx + '</button>' +
          '<button type="button" class="dr-foot-btn dr-chunk-quick' + (state.settings.chunkSpeak ? ' on' : '') + '" data-act="toggleChunkSpeak" aria-label="切换断句模式">' + quickChunk + '</button>' +
        '</div>' +
      '</div>';

    box.innerHTML =
      '<div class="dr-head">' +
        '<div class="dr-brand">' + dots + '<div class="dr-title">YAKIQUIZ</div></div>' +
        '<button type="button" class="dr-close" data-act="closeDrawer" aria-label="关闭菜单">✕</button>' +
      '</div>' +
      '<div class="dr-status dr-head-status">' +
        '<button type="button" class="dr-stage-pill" data-act="drawerStage" aria-label="切换学习起点">' + esc(stageLabel) + ' · 切换起点</button>' +
        '<span class="dr-head-stats">连续 ' + streak() + ' 天 · 今日 ' + todayCount() + ' 题</span>' +
      '</div>' +
      quick +
      '<div class="dr-scroll">' + primary + curriculum + tools + '</div>' +
      '<div class="dr-footer" aria-label="系统"><div class="dr-footer-grid">' + foot + '</div></div>';
    updateDrawerQuickState();
  }

  function openDrawer() {
    renderDrawer();
    var mask = $('#drawer-mask');
    if (!mask) return;
    mask.classList.add('open');
    drawerOpen = true;
    mask.onclick = function (e) { if (e.target === mask) closeDrawer(); };
  }

  function closeDrawer() {
    var mask = $('#drawer-mask');
    if (mask) mask.classList.remove('open');
    var panel = $('#drawer');
    if (panel) panel.classList.remove('open');
    if (document.body && document.body.classList) document.body.classList.remove('dr-open');
    drawerOpen = false;
  }

  function toggleDrawer() {
    if (drawerOpen) closeDrawer(); else openDrawer();
  }

  function updateChrome() {
    var cur = current.name || '/home';
    var bar = $('#topbar');
    if (bar) {
      var title = CRUMB_MAP[cur] || '今日';
      var guideRoute = cur === '/learn/kanji' ? '/kanji' : cur;
      var gid = (global.YQ_GUIDE && global.YQ_GUIDE.guideIdForRoute) ? global.YQ_GUIDE.guideIdForRoute(guideRoute) : null;
      var unseenGuide = !!(gid && global.YQ_GUIDE && global.YQ_GUIDE.hasUnseen && (function () {
        try { return global.YQ_GUIDE.hasUnseen(guideRoute); } catch (e) { return false; }
      })());
      var isHome = cur === '/home';
      // ≡ is the single menu entrance on every screen; the bottom bar now
      // carries the four roots (学习 / 探索 / 成长 / 我的); deep sub-pages
      // keep their own ← back button inside the page. Font size and 断句 /
      // 音效 live in the ≡ quick bar (and /settings), so the right side keeps
      // at most one quiet page-guide entry.
      var guideBtn = gid
        ? '<div class="tb-right"><button type="button" class="tb-guide' + (unseenGuide ? ' unseen has-dot' : '') +
            '" data-act="openPageGuide" aria-label="打开本页引导" title="本页引导">' +
            (isHome ? '?' : '引导') +
          '</button></div>'
        : '';
      bar.innerHTML =
        '<button type="button" id="tb-menu" class="tb-menu" data-act="toggleDrawer" aria-label="菜单">' +
          '<span class="tb-burger" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '</button>' +
        '<div class="tb-crumb"><b class="tb-c2">' + esc(title) + '</b></div>' +
        guideBtn;
    }
    var tnav = $('#thumb-nav');
    if (tnav) {
      var tab = /^\/(me|settings|guides|about)/.test(cur)?3:/^\/(growth|stats)/.test(cur)?2:
        /^\/(home|roadmap|lesson\/|daily)/.test(cur)?0:1;
      var icons=[
        'M3 5Q8 3 12 6Q16 3 21 5V20Q16 18 12 21Q8 18 3 20ZM12 6V21',
        'M12 2a10 10 0 1 0 .01 0ZM16.5 7.5L14 14 7.5 16.5 10 10Z',
        'M3 20H21M5 16V12M12 16V8M19 16V4',
        'M12 3a4 4 0 1 0 .01 0ZM4 21V19C4 12 20 12 20 19V21Z'
      ];
      tnav.innerHTML=['学习','探索','成长','我的'].map(function(label,i){
        return '<button type="button" class="tn-btn'+(tab===i?' on':'')+'" data-act="goto" data-to="'+
          ['/home','/explore','/growth','/me'][i]+'"'+(tab===i?' aria-current="page"':'')+'><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[i]+'"/></svg><b class="tn-label">'+label+'</b></button>';
      }).join('');
      tnav.style.gridTemplateColumns='repeat(4,minmax(0,1fr))';
    }
    if (drawerOpen) renderDrawer();
  }

  action('toggleDrawer', toggleDrawer);
  action('closeDrawer', closeDrawer);
  action('drawerStage', function () { closeDrawer(); if (YQ.Progress && YQ.Progress.openStageModal) YQ.Progress.openStageModal(); });
  action('drawerGuide', function () {
    closeDrawer();
    if (actions.openPageGuide) actions.openPageGuide();
    else go('/guides');
  });
  action('goto', function (el) {
    var to = el.getAttribute('data-to');
    if (to) go(to);
  });
  action('back', function (el) {
    back(el.getAttribute('data-fallback') || '/home');
  });
  action('drawerGo', function (el) {
    var to = el.getAttribute('data-to');
    if (!to) return;
    // A route that is not registered yet would silently bounce to /home; hand
    // it to the generic goto action first so the URL still changes cleanly.
    if (!routes[to]) {
      closeDrawer();
      actions.goto(el);
      return;
    }
    closeDrawer();
    navOrigin = 'drawer';
    go(to);
  });

  function iconSvg(name) {
    var paths = {
      home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"/>',
      book: '<path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M17 7.5h2a1 1 0 0 1 1 1V20"/>',
      quiz: '<path d="M4 6h16v9H9l-4 4z"/><path d="M9 10h6"/>',
      user: '<circle cx="12" cy="8.5" r="3.2"/><path d="M5.5 20c.8-3.6 3.3-5.2 6.5-5.2s5.7 1.6 6.5 5.2"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || '') + '</svg>';
  }

  // ---------- Android system back ----------
  // Overlays first, then TTS, then the native-style tab model:
  //   Home          -> return false (MainActivity finishes to the desktop)
  //   Lookup/Review -> replace with Home, return true
  //   any sub-page  -> one step up the navStack (or Home), return true
  function overlayElementVisible(el) {
    if (!el || el.nodeType !== 1 || el.hidden) return false;
    var style = null;
    try { style = global.getComputedStyle ? global.getComputedStyle(el) : null; } catch (e) {}
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    try {
      var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (rect && (rect.width > 0 || rect.height > 0)) return true;
    } catch (e2) {}
    return !!(el.classList && el.classList.contains('open'));
  }

  function clickFirstIn(node, selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var btn = node.querySelector(selectors[i]);
      if (btn && typeof btn.click === 'function') {
        try { btn.click(); return true; } catch (e) {}
      }
    }
    return false;
  }

  function closeOverlayForBack() {
    var doc = global.document;
    if (!doc || !doc.body) return false;

    // 1. Stage Clear celebration modal.
    var clearOverlay = doc.getElementById('cp-clear-overlay');
    if (clearOverlay) {
      clickFirstIn(clearOverlay, ['[data-act="cpClearDismiss"]', '.cp-cl-x']);
      var liveClear = doc.getElementById('cp-clear-overlay');
      if (liveClear && liveClear.parentNode) liveClear.parentNode.removeChild(liveClear);
      return true;
    }

    // 2. Streak evolution gallery.
    var gallery = doc.getElementById('sb-gallery-modal');
    if (gallery && gallery.classList && gallery.classList.contains('open')) {
      clickFirstIn(gallery, ['[data-sb-close]']);
      if (gallery.classList.contains('open')) {
        gallery.classList.remove('open');
        gallery.setAttribute('aria-hidden', 'true');
        doc.body.classList.remove('sb-gallery-lock');
      }
      return true;
    }

    // 3. Left navigation drawer (core or legacy markup).
    var drawerPanel = doc.getElementById('drawer');
    var drawerMask = doc.getElementById('drawer-mask');
    if (drawerOpen ||
        (drawerPanel && drawerPanel.classList && drawerPanel.classList.contains('open')) ||
        (drawerMask && drawerMask.classList && drawerMask.classList.contains('open')) ||
        (doc.body.classList && doc.body.classList.contains('dr-open'))) {
      closeDrawer();
      if (drawerPanel && drawerPanel.classList) drawerPanel.classList.remove('open');
      doc.body.classList.remove('dr-open');
      return true;
    }

    // 4. Page guide / tour overlay.
    if (global.YQ_GUIDE && typeof global.YQ_GUIDE.isOpen === 'function' && global.YQ_GUIDE.isOpen()) {
      try { global.YQ_GUIDE.close(true); } catch (e) {}
      return true;
    }

    // 5. Core bottom sheet.
    var sheetMask = doc.getElementById('sheet-mask');
    if (sheetOpen || (sheetMask && sheetMask.classList && sheetMask.classList.contains('open'))) {
      closeSheet();
      return true;
    }

    // 6. Core confirm dialog.
    var modalMask = doc.getElementById('modal-mask');
    if (modalMask && modalMask.classList && modalMask.classList.contains('open')) {
      clickFirstIn(modalMask, ['[data-modal="0"]']);
      if (modalMask.classList.contains('open')) {
        modalMask.classList.remove('open');
        var modalBox = doc.getElementById('modal');
        if (modalBox) modalBox.innerHTML = '';
      }
      return true;
    }

    // 7. Optional feature-module layers (present only when a screen opens one).
    var layerSelectors = ['.hm-sheet-bg', '.tour-wrap', '.modal-bg', '.sheet-bg'];
    for (var si = 0; si < layerSelectors.length; si++) {
      var layers = doc.querySelectorAll(layerSelectors[si]);
      for (var li = 0; li < layers.length; li++) {
        var layer = layers[li];
        if (!overlayElementVisible(layer)) continue;
        if (!clickFirstIn(layer, ['[data-close]', '[data-modal="0"]', '.modal-close', '.sheet-close', '.hm-sheet-close', '.tour-close', '.close'])) {
          if (layer.classList) layer.classList.remove('open');
          layer.setAttribute('aria-hidden', 'true');
        }
        doc.body.classList.remove('modal-open');
        doc.body.classList.remove('sheet-open');
        doc.body.classList.remove('no-scroll');
        return true;
      }
    }

    // 8. Generic [data-modal-open] hosts.
    var tagged = doc.querySelectorAll('[data-modal-open]');
    for (var ti = 0; ti < tagged.length; ti++) {
      var taggedEl = tagged[ti];
      if (taggedEl !== doc.body && !overlayElementVisible(taggedEl)) continue;
      taggedEl.removeAttribute('data-modal-open');
      if (taggedEl.classList) taggedEl.classList.remove('open');
      taggedEl.setAttribute('aria-hidden', 'true');
      doc.body.classList.remove('modal-open');
      doc.body.classList.remove('no-scroll');
      return true;
    }

    return false;
  }

  function handleBack() {
    // Priority 1: dismiss whatever floats above the page.
    if (closeOverlayForBack()) return true;

    // Priority 2: silence speech before leaving / changing the page.
    stopSpeak();

    // Priority 3: native Android tab semantics.
    var cur = (current && current.name) ? current.name : baseRoutePath(parsePath());
    if (cur === '/home') {
      navStack = ['/home'];
      return false; // MainActivity.onBackPressed() finishes to the desktop
    }
    if (ROOT_TABS[cur]) {
      go('/home', true); // one back: tab -> Home
      return true;
    }
    back('/home'); // sub-page: one step up (or Home), never tab ping-pong
    return true;
  }

  global.YQ = {
    state: state,
    DEFAULTS: DEFAULTS,
    save: save,
    reset: function () { reset(); },
    clone: clone,
    merge: merge,
    esc: esc,
    $: $,
    $$: $$,
    pad2: pad2,
    todayKey: todayKey,
    dateLabel: dateLabel,
    timeLabel: timeLabel,
    shuffle: shuffle,
    sample: sample,
    uniq: uniq,
    toast: toast,
    sheet: sheet,
    closeSheet: closeSheet,
    isSheetOpen: function () { return sheetOpen; },
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    isDrawerOpen: function () { return drawerOpen; },
    updateChrome: updateChrome,
    confirm: confirmBox,
    speak: speak,
    lookupKanaAudio: lookupKanaAudio,
    karaokeHtml: karaokeHtml,
    onTtsTimings: onTtsTimings,
    canSpeak: canSpeak,
    speakQueue: speakQueue,
    speakJapaneseIn: speakJapaneseIn,
    stopSpeak: stopSpeak,
    onNativeTtsDone: onNativeTtsDone,
    extractJapaneseRuns: extractJapaneseRuns,
    hasJapanese: hasJapanese,
    formatInlineQuotes: formatInlineQuotes,
    formatStemSegments: formatStemSegments,
    speakerIcon: speakerIcon,
    slowIcon: slowIcon,
    speechButton: speechButton,
    applyTheme: applyTheme,
    setTheme: setTheme,
    applyFontSize: applyFontSize,
    syncFzButtons: syncFzButtons,
    normalizeFz: normalizeFz,
    fzScale: fzScale,
    fontSizeLabel: fontSizeLabel,
    setFontSize: setFontSize,
    cycleFontSize: cycleFontSize,
    toggleDarkQuick: toggleDarkQuick,
    toggleSfxQuick: toggleSfxQuick,
    // Visual skins + offline VOICEVOX speaker selection.
    SKIN_CATALOG: SKIN_CATALOG,
    getSkin: getSkin,
    setSkin: setSkin,
    cycleSkin: cycleSkin,
    VOICE_CATALOG: VOICE_CATALOG,
    VOICE_GROUPS: VOICE_GROUPS,
    getVoiceStyle: getVoiceStyle,
    setVoiceStyle: setVoiceStyle,
    normalizeVoiceStyle: normalizeVoice,
    previewVoiceStyle: previewVoiceStyle,
    lookupPitchAccent: lookupPitchAccent,
    exactPitch: function (w, r) {
      var idx = getPitchIndex(), key = w + '|' + r;
      return idx.ambiguous[key] ? null : idx.pairMap[key];
    },
    cleanSpeechText: cleanSpeechText,
    topicReading: topicReading,
    ruby: ruby,
    rubyWord: rubyWord,
    stripRuby: stripRuby,
    getShowFurigana: getShowFurigana,
    setShowFurigana: setShowFurigana,
    // Instant speed pill (0.7× / 0.85× / 1.0× / 1.2×) + 断句模式.
    RATE_STEPS: RATE_STEPS,
    rateLabel: rateLabel,
    setRate: setRate,
    cycleRate: cycleRate,
    splitPhraseChunks: splitPhraseChunks,
    setChunkSpeak: setChunkSpeak,
    toggleChunkSpeak: toggleChunkSpeak,
    isChunkSpeak: isChunkSpeak,
    audioBarHtml: audioBarHtml,
    isDark: isDark,
    themeColors: themeColors,
    onSystemThemeChanged: onSystemThemeChanged,
    haptic: haptic,
    bridge: bridge,
    route: route,
    go: go,
    back: back,
    onBack: handleBack,
    canBack: canBack,
    prevPath: prevPath,
    prevLabel: prevLabel,
    navStack: function () { return navStack.slice(); },
    setReturn: setReturn,
    getReturn: getReturn,
    goBackTo: goBackTo,
    render: render,
    action: action,
    recordStudy: recordStudy,
    todayCount: todayCount,
    streak: streak,
    wrongCount: wrongCount,
    current: function () { return current; },
    icon: iconSvg
  };

  // screens.js boots after core.js and re-registers the skin / voice actions
  // with older local-only handlers (raw value, no standalone key, no native
  // speaker switch). Keep the canonical handlers live for those names while
  // letting every other module register normally.
  (function guardCanonicalActions() {
    var publicAction = global.YQ.action;
    var locked = { setSkin: 1, setVoiceStyle: 1, previewVoiceStyle: 1 };
    global.YQ.action = function (name, fn) {
      if (locked[name] && actions[name]) return publicAction(name, actions[name]);
      return publicAction(name, fn);
    };
  })();

  // core.js runs before app.js, which still assigns its legacy window.__onBack.
  // Expose the router-owned handler through an accessor so that assignment is
  // absorbed (the setter keeps app.js's strict-mode assignment legal) while
  // MainActivity always calls the navStack-aware implementation above.
  try {
    Object.defineProperty(global, '__onBack', {
      configurable: true,
      enumerable: false,
      get: function () { return handleBack; },
      set: function () { /* legacy handler superseded by YQ.onBack */ }
    });
  } catch (e) {
    try { global.__onBack = handleBack; } catch (e2) {}
    if (global.setTimeout) {
      global.setTimeout(function () {
        try { global.__onBack = handleBack; } catch (e3) {}
      }, 0);
    }
  }
})(window);
