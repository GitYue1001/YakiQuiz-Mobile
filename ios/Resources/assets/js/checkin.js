/* YakiQuiz — 七日一词打卡（7-day vocabulary check-in）
 *
 *  每天学一个新词 → 学完盖章；连续记录 7 天，中途断一天就从第 1 天重来。
 *  前 6 天学完当天单词就能盖章；第 7 天学完第 7 个词后，必须通过覆盖这 7 个
 *  词的复习测试（答对 5 / 7）才能盖第 7 个章。
 *
 *  状态落在 YQ.state.checkin（随主存档一起持久化、一起备份导出），
 *  页面自身的样式在这里注入，不额外改 app.css。
 */
(function (global) {
  'use strict';

  var Y = global.YQ;
  if (!Y || Y.Checkin) return;

  var DAYS = 7;        // 一轮 7 天
  var TEST_PASS = 5;   // 7 题答对 5 题算通过
  var STYLE_ID = 'yq-checkin-style';

  var step = 'page';   // page | check | test | result
  var check = null;    // 今日单词的记忆检查（1 题）
  var quiz = null;     // 第 7 天的 7 词复习测试
  var poolCache = {};

  var e = Y.esc;

  /* ------------------------------------------------------------------ *
   *  Storage
   * ------------------------------------------------------------------ */

  function store() {
    var s = Y.state, c = s.checkin;
    if (!c || typeof c !== 'object' || Object.prototype.toString.call(c) === '[object Array]') {
      c = s.checkin = { cycle: 1, days: [], today: null, test: null, history: [], notice: '' };
    }
    if (!Array.isArray(c.days)) c.days = [];
    if (!Array.isArray(c.history)) c.history = [];
    if (!c.cycle) c.cycle = 1;
    return c;
  }

  function persist() {
    if (!Y.save(true)) Y.toast('空间不足，打卡进度可能无法保存');
  }

  function todayKey() { return Y.todayKey(); }

  function prevDayKey() {
    var d = new Date();
    d.setDate(d.getDate() - 1);
    return Y.todayKey(d);
  }

  function wordKey(w) { return String(w.w || '') + '|' + String(w.r || ''); }

  // 释义可能一长串（「相遇；碰面；见面…」），选项里只留第一个义项。
  function trimMean(m) { return String(m == null ? '' : m).split(/[；;]/)[0].trim(); }

  /* ------------------------------------------------------------------ *
   *  Rules: heal / stamp / test
   * ------------------------------------------------------------------ */

  function archiveBroken(c) {
    if (!c.days.length) return;
    c.history.unshift({ at: Date.now(), cycle: c.cycle, broken: true, days: c.days.slice(), test: c.test || null });
    if (c.history.length > 12) c.history.length = 12;
    c.days = [];
    c.today = null;
    c.test = null;
    c.notice = '打卡中断了（隔了一天以上），已从第 1 天重新开始';
  }

  // 修掉旧存档里不完整的记录；返回是否改动过。
  function heal() {
    var c = store(), changed = false, t = todayKey(), i, d;
    var days = [];
    for (i = 0; i < c.days.length && i < DAYS; i++) {
      d = c.days[i];
      if (!d || typeof d !== 'object' || !d.date || !d.w || !d.r || !d.m) { changed = true; continue; }
      if (!d.key) { d.key = wordKey(d); changed = true; }
      if (d.d !== days.length + 1) { d.d = days.length + 1; changed = true; }
      days.push(d);
    }
    if (days.length !== c.days.length) { c.days = days; changed = true; }
    if (c.today && (!c.today.date || c.today.date !== t || !c.today.w)) { c.today = null; changed = true; }
    if (c.days.length && c.days.length < DAYS) {
      var last = c.days[c.days.length - 1].date;
      if (last !== t && last !== prevDayKey()) { archiveBroken(c); changed = true; }
    }
    if (c.test && (c.test.cycle !== c.cycle || (c.test.date !== t && c.days.length < DAYS))) {
      c.test = null;
      changed = true;
    }
    return changed;
  }

  function todayStudied() {
    var t = store().today;
    return !!(t && t.date === todayKey() && t.studiedAt);
  }

  function stampedToday() {
    var d = store().days;
    return !!(d.length && d[d.length - 1].date === todayKey());
  }

  function testPassed() {
    var c = store();
    return !!(c.test && c.test.passed && c.test.cycle === c.cycle && c.test.date === todayKey());
  }

  function canStamp() {
    var c = store();
    if (!todayStudied()) return false;
    if (c.days.length >= DAYS || stampedToday()) return false;
    if (c.days.length + 1 === DAYS) return testPassed();
    return true;
  }

  function stamp() {
    heal();
    var c = store(), t = c.today;
    if (!t || t.date !== todayKey()) { Y.toast('先学完今天的新词，再来盖章'); return false; }
    if (!t.studiedAt) { Y.toast('今天的词还没学完，学完才能盖章'); return false; }
    if (stampedToday()) { Y.toast('今天已经盖过章了，明天再来'); return false; }
    if (c.days.length >= DAYS) { Y.toast('这一轮 7 天已经完成了'); return false; }
    var no = c.days.length + 1;
    if (no === DAYS && !testPassed()) { Y.toast('第 7 天要先通过 7 个词的复习测试'); return false; }
    c.days.push({
      d: no, date: todayKey(), key: t.key, w: t.w, r: t.r, m: t.m, p: t.p, ex: t.ex, lv: t.lv,
      studiedAt: t.studiedAt, stampedAt: Date.now()
    });
    persist();
    if (no === DAYS) {
      if (global.YQ_SFX && global.YQ_SFX.stageClear) { try { global.YQ_SFX.stageClear(); } catch (e1) {} }
      Y.toast('第 7 天盖章完成 · 七日打卡达成', 2800);
    } else {
      if (global.YQ_SFX && global.YQ_SFX.correct) { try { global.YQ_SFX.correct(1); } catch (e2) {} }
      Y.toast('第 ' + no + ' 天已盖章 · 明天继续', 2400);
    }
    if (Y.haptic) Y.haptic(18);
    return true;
  }

  function restart() {
    var c = store();
    if (c.days.length < DAYS) { Y.toast('先完成这 7 天'); return; }
    c.history.unshift({ at: Date.now(), cycle: c.cycle, broken: false, days: c.days.slice(), test: c.test || null });
    if (c.history.length > 12) c.history.length = 12;
    c.cycle = (c.cycle || 1) + 1;
    c.days = [];
    c.today = null;
    c.test = null;
    c.notice = '';
    persist();
    Y.toast('新一轮七日打卡开始');
  }

  /* ------------------------------------------------------------------ *
   *  Today's word
   * ------------------------------------------------------------------ */

  function levelPool(lv) {
    var key = /^N[1-5]$/.test(lv || '') ? lv : 'N5';
    if (poolCache[key]) return poolCache[key];
    var list = (global.YQ_DATA && global.YQ_DATA.vocabOfLevel) ? (global.YQ_DATA.vocabOfLevel(key) || []) : [];
    poolCache[key] = Y.sample(list, 80);
    return poolCache[key];
  }

  function pickWord(c) {
    var used = {}, i;
    c.days.forEach(function (d) { used[d.key] = 1; });
    var stage = 'N5';
    try { stage = Y.Progress.getCurrentStage().stage || 'N5'; } catch (err) { stage = 'N5'; }
    var list = [];
    var W = Y.WordPlan;
    if (W && W.members) {
      try { list = W.members(W.selected ? W.selected(stage) : stage) || []; } catch (err2) { list = []; }
    }
    if (!list.length && global.YQ_DATA && global.YQ_DATA.vocabOfLevel) {
      list = global.YQ_DATA.vocabOfLevel(/^N[1-5]$/.test(stage) ? stage : 'N5') || [];
    }
    if (!list.length) return null;
    var fresh = [], rest = [], knowns = [], S = global.YQ_SRS;
    var knownMap = (Y.state.words && Y.state.words.known) || {};
    for (i = 0; i < list.length; i++) {
      var w = list[i];
      if (!w || !w.w || !w.r || !w.m) continue;
      if (used[w.w + '|' + w.r]) continue;
      if (knownMap[w.w + '|' + w.r] || knownMap[w.w]) { knowns.push(w); continue; }
      var card = null;
      try { card = (S && S.getCard) ? S.getCard(S.vocabKey(w.w, w.r)) : null; } catch (err3) { card = null; }
      (card ? rest : fresh).push(w);
    }
    // 优先没进过记忆卡的新词，其次在学的词，最后才用已标记认识的词。
    var pool = fresh.length ? fresh : (rest.length ? rest : knowns);
    if (!pool.length) {
      // 词书太小或一轮里都用过了：允许复用，但避开昨天那个。
      var lastKey = c.days.length ? c.days[c.days.length - 1].key : '';
      pool = list.filter(function (x) { return x && x.w && x.r && x.m && wordKey(x) !== lastKey; });
      if (!pool.length) pool = list;
    }
    var seed = (c.cycle || 1) * 7 + c.days.length;
    return pool[(seed * 37) % pool.length];
  }

  function ensureToday() {
    var c = store();
    if (c.days.length >= DAYS) return null;
    if (c.today && c.today.date === todayKey()) return c.today;
    var w = pickWord(c);
    if (!w) return null;
    c.today = {
      date: todayKey(), key: wordKey(w), w: w.w, r: w.r, m: w.m || '',
      p: w.p || '', ex: w.ex || '', lv: w.lv || w.l || '', studiedAt: 0
    };
    persist();
    return c.today;
  }

  /* ------------------------------------------------------------------ *
   *  Questions
   * ------------------------------------------------------------------ */

  function makeQuestion(word, bag) {
    var right = trimMean(word.m);
    var seen = {}, opts = [{ text: right, ok: true }], i;
    seen[right] = 1;
    var list = Y.shuffle((bag || []).slice());
    for (i = 0; i < list.length && opts.length < 4; i++) {
      var t = trimMean(list[i] && list[i].m);
      if (!t || seen[t]) continue;
      seen[t] = 1;
      opts.push({ text: t, ok: false });
    }
    opts = Y.shuffle(opts);
    var answer = 0;
    for (i = 0; i < opts.length; i++) if (opts[i].ok) answer = i;
    return {
      w: word.w, r: word.r, m: word.m, p: word.p || '', ex: word.ex || '',
      options: opts, answer: answer, picked: null
    };
  }

  function bagFor(word) {
    var out = [];
    store().days.forEach(function (d) { out.push({ m: d.m }); });
    return out.concat(levelPool(word.lv));
  }

  function startCheck() {
    heal();
    var c = store(), t = c.today;
    if (!t || t.date !== todayKey()) { Y.toast('今日单词还在准备，稍后再试'); return; }
    if (t.studiedAt) { step = 'page'; Y.render(); return; }
    check = { date: todayKey(), q: makeQuestion(t, bagFor(t)) };
    step = 'check';
    Y.render();
  }

  function finishStudy() {
    var c = store(), t = c.today;
    if (!t || t.date !== todayKey() || t.studiedAt) { step = 'page'; Y.render(); return; }
    t.studiedAt = Date.now();
    persist();
    var S = global.YQ_SRS;
    if (S && S.ensureEnrolled) {
      try {
        S.ensureEnrolled(S.vocabKey(t.w, t.r), { w: t.w, r: t.r, m: t.m, p: t.p, ex: t.ex, lv: t.lv, type: 'v' });
        if (S.flush) S.flush();
      } catch (e1) { /* 记忆卡只是加分项，失败不影响打卡 */ }
    }
    if (Y.recordStudy) Y.recordStudy(1, 1);
    if (global.YQ_SFX && global.YQ_SFX.correct) { try { global.YQ_SFX.correct(1); } catch (e2) {} }
    if (Y.haptic) Y.haptic(12);
    step = 'page';
    check = null;
    Y.render();
    Y.toast(c.days.length + 1 === DAYS
      ? '第 7 个词学完了 · 先通过复习测试才能盖章'
      : '今日单词已学完，可以盖章了', 2800);
  }

  function buildTest(c) {
    var t = c.today;
    if (!t || t.date !== todayKey()) return null;
    var words = c.days.slice(0, DAYS - 1).map(function (d) {
      return { w: d.w, r: d.r, m: d.m, p: d.p, ex: d.ex, lv: d.lv };
    });
    words.push({ w: t.w, r: t.r, m: t.m, p: t.p, ex: t.ex, lv: t.lv });
    if (words.length !== DAYS) return null;
    var qs = words.map(function (w) {
      var others = words.filter(function (x) { return x !== w; });
      return makeQuestion(w, others.concat(levelPool(w.lv)));
    });
    return { qs: Y.shuffle(qs), i: 0, right: 0, missing: [], date: todayKey() };
  }

  function startTest() {
    heal();
    var c = store();
    if (c.days.length < DAYS - 1) { Y.toast('先连续打卡到第 6 天'); return; }
    if (!todayStudied()) { Y.toast('先学完第 7 个词，再做复习测试'); return; }
    if (testPassed()) { step = 'page'; Y.render(); return; }
    quiz = buildTest(c);
    if (!quiz) { Y.toast('复习测试没准备好，稍后再试'); return; }
    step = 'test';
    Y.render();
  }

  function submitTest() {
    var c = store();
    if (!quiz) return;
    // 跨过午夜再交卷：这次测试覆盖的是前一晚的词，作废重测。
    if (quiz.date !== todayKey()) {
      step = 'page';
      quiz = null;
      Y.render();
      Y.toast('已经换到新的一天，请重新学今天的词再测', 2800);
      return;
    }
    var passed = quiz.right >= TEST_PASS;
    c.test = {
      cycle: c.cycle, date: todayKey(), at: Date.now(),
      total: quiz.qs.length, correct: quiz.right, passed: passed,
      attempts: ((c.test && c.test.attempts) || 0) + 1
    };
    persist();
    if (passed) {
      if (global.YQ_SFX && global.YQ_SFX.victory) { try { global.YQ_SFX.victory(); } catch (e1) {} }
    } else if (global.YQ_SFX && global.YQ_SFX.wrong) {
      try { global.YQ_SFX.wrong(); } catch (e2) {}
    }
    step = 'result';
    Y.render();
  }

  /* ------------------------------------------------------------------ *
   *  Markup
   * ------------------------------------------------------------------ */

  function audioHtml(word) {
    return Y.speechButton ? Y.speechButton('ck-audio', '朗读这个词', word.w, { isJa: true, reading: word.r }) : '';
  }

  function wordBlock(t) {
    return '<div class="ck-word"><b lang="ja">' + e(t.w) + '</b><span class="ck-read">' + e(t.r) + '</span>' + audioHtml(t) + '</div>' +
      (t.p ? '<div class="ck-pos">' + e(t.p) + '</div>' : '') +
      '<p class="ck-mean"><span>释义</span>' + e(t.m) + '</p>' +
      (t.ex ? '<p class="ck-ex" lang="ja"><span>例</span>' + e(t.ex) + '</p>' : '');
  }

  function stampGrid(c, no, done) {
    var cells = '';
    for (var i = 1; i <= DAYS; i++) {
      var rec = c.days[i - 1];
      var isToday = !done && i === no;
      var cls = rec ? ' is-done' : (isToday ? ' is-today' : ' is-locked');
      var mark = rec ? '✓' : (isToday ? '今' : '·');
      var word = rec ? e(rec.w) : (isToday ? '待盖' : '—');
      cells += '<button type="button" class="ck-cell' + cls + '" data-act="' + (rec ? 'ckSeal' : 'ckCellHint') +
        '" data-v="' + i + '" aria-label="第 ' + i + ' 天' +
        (rec ? '· 已盖章· ' + e(rec.date) : isToday ? '· 今天' : '· 未解锁') + '">' +
        '<span class="ck-n">' + (i < 10 ? '0' + i : i) + '</span>' +
        '<span class="ck-mark" aria-hidden="true">' + mark + '</span>' +
        '<span class="ck-w">' + word + '</span>' +
        '</button>';
    }
    return '<div class="ck-grid" role="group" aria-label="七日打卡进度">' + cells + '</div>' +
      '<p class="ck-grid-note">点已盖章的格子，回看那天学过的词。章只在当天有效，断一天就从第 1 天重来。</p>';
  }

  function actionZone(c, no, studied, stamped, isLast) {
    if (stamped) {
      var next = isLast ? '七日打卡完成，可以开始新一轮。' : '明天再来学一个新词，继续第 ' + (no + 1) + ' 天。';
      return '<div class="ck-state"><b>第 ' + no + ' 天盖章完成</b><span>' + next + '</span></div>';
    }
    if (!studied) {
      return '<div class="ck-state"><b>今天的新词还没学</b><span>先读一遍、做一道记忆检查，学完就能盖章。</span></div>' +
        '<button type="button" class="op-main ck-cta" data-act="ckStudy"><span>开始学这个词</span><b aria-hidden="true">→</b></button>';
    }
    if (!isLast) {
      return '<button type="button" class="op-main ck-cta" data-act="ckStamp"><span>盖章 · 完成第 ' + no + ' 天</span><b aria-hidden="true">→</b></button>';
    }
    if (testPassed()) {
      return '<div class="ck-state is-pass"><b>复习测试通过 · 答对 ' + c.test.correct + ' / ' + c.test.total + '</b>' +
        '<span>盖上第 7 个章，完成这一轮七日打卡。</span></div>' +
        '<button type="button" class="op-main ck-cta" data-act="ckStamp"><span>盖章 · 完成第 7 天</span><b aria-hidden="true">→</b></button>';
    }
    var lastTry = (c.test && c.test.correct != null) ? ' 上次答对 ' + c.test.correct + ' / ' + c.test.total + '。' : '';
    return '<div class="ck-state is-wait"><b>还差一步：7 词复习测试</b>' +
      '<span>测试覆盖这 7 天学过的全部单词，答对 ' + TEST_PASS + ' / ' + DAYS + ' 题才能盖第 7 个章。' + lastTry + '</span></div>' +
      '<button type="button" class="op-main ck-cta" data-act="ckStartTest"><span>' +
      (c.test ? '再测一次' : '开始 7 词复习测试') + '</span><b aria-hidden="true">→</b></button>';
  }

  function todayCard(c, no, done) {
    var t = c.today && c.today.date === todayKey() ? c.today : null;
    if (!t) return '<section class="ck-card"><p class="ck-hint">今日单词还在准备，稍后回来看看。</p></section>';
    var studied = !!t.studiedAt, stamped = stampedToday(), isLast = no === DAYS;
    var badge = stamped ? '今日已盖章'
      : !studied ? '待学习'
      : isLast ? (testPassed() ? '测试通过 · 待盖章' : '待复习测试')
      : '已学完 · 待盖章';
    return '<section class="ck-card' + (stamped ? ' is-stamped' : '') + '">' +
      '<div class="ck-card-top"><small>今日一词 · DAY ' + no + '</small><span class="ck-badge">' + e(badge) + '</span></div>' +
      wordBlock(t) + actionZone(c, no, studied, stamped, isLast) +
      '</section>';
  }

  function donePanel(c) {
    var words = c.days.map(function (d) {
      return '<li><b lang="ja">' + e(d.w) + '</b><span>' + e(d.r) + '</span><em>' + e(trimMean(d.m)) + '</em></li>';
    }).join('');
    var score = c.test ? c.test.correct + ' / ' + c.test.total : '复习测试';
    return '<section class="ck-card is-stamped ck-finish">' +
      '<div class="ck-finish-mark">7<span>/7</span></div>' +
      '<h3>七日打卡完成</h3>' +
      '<p>连续 7 天，每天一个新词，第 7 天复习测试 ' + score + ' 通过。</p>' +
      '<ol class="ck-wordlist">' + words + '</ol>' +
      '<button type="button" class="op-main ck-cta" data-act="ckRestart"><span>开始新一轮打卡</span><b aria-hidden="true">→</b></button>' +
      '</section>';
  }

  function historyBlock(c) {
    if (!c.history.length) return '';
    var rows = c.history.slice(0, 3).map(function (h) {
      var n = h.days ? h.days.length : 0;
      return '<div class="ck-hist-row"><b>' + n + ' / 7 天</b><span>' + (h.broken ? '中断' : '完成') +
        ' · ' + e(Y.timeLabel(h.at)) + '</span></div>';
    }).join('');
    return '<section class="ck-hist"><div class="op-strip"><small>打卡记录</small><b>' + c.history.length + ' 轮</b></div>' + rows + '</section>';
  }

  function pageHtml() {
    var c = store(), no = c.days.length + 1, done = c.days.length >= DAYS;
    return '<div class="ck-head">' +
      '<div class="op-strip"><small>YQ / 7-DAY CHECK-IN</small><b>' + (done ? '7 / 7 完成' : '第 ' + no + ' / 7 天') + '</b></div>' +
      '<h2>七日一词打卡</h2>' +
      '<p>每天学一个新词，学完盖章。第 7 天学完第 7 个词后，还要通过覆盖这 7 个词的复习测试，才能盖最后一个章。</p>' +
      '</div>' +
      stampGrid(c, no, done) +
      (done ? donePanel(c) : todayCard(c, no, done)) +
      historyBlock(c);
  }

  function optionsHtml(q, action) {
    var html = '';
    for (var i = 0; i < q.options.length; i++) {
      var o = q.options[i], st = '';
      if (q.picked != null) {
        if (i === q.answer) st = ' is-ok';
        else if (i === q.picked) st = ' is-bad';
      }
      html += '<button type="button" class="ck-opt' + st + '" data-act="' + action + '" data-v="' + i + '"' +
        (q.picked != null ? ' disabled' : '') + '><i>' + 'ABCD'.charAt(i) + '</i><span>' + e(o.text) + '</span></button>';
    }
    return html;
  }

  function checkHtml() {
    if (!check) return pageHtml();
    var q = check.q, picked = q.picked, foot;
    if (picked == null) {
      foot = '<p class="ck-hint">读一遍词，选对释义就算学完今天的词。</p>';
    } else if (picked === q.answer) {
      foot = '<div class="ck-state is-pass"><b>答对了</b><span>这个词已经进到你的记忆卡里。</span></div>' +
        '<button type="button" class="op-main ck-cta" data-act="ckCheckDone"><span>完成今日学习</span><b aria-hidden="true">→</b></button>';
    } else {
      foot = '<div class="ck-state is-fail"><b>再看一眼</b><span>正确释义是「' + e(trimMean(q.m)) + '」。</span></div>' +
        '<button type="button" class="op-main ck-cta" data-act="ckCheckRetry"><span>再试一次</span><b aria-hidden="true">→</b></button>';
    }
    return '<div class="ck-quiz">' +
      '<div class="ck-quiz-top"><button type="button" class="ck-quit" data-act="ckExit">← 退出</button>' +
      '<small>记忆检查</small><b>1 / 1</b></div>' +
      '<div class="ck-ask" lang="ja">' + e(q.w) + '<span>' + e(q.r) + '</span></div>' +
      '<p class="ck-q">「' + e(q.w) + '」的意思是？</p>' +
      '<div class="ck-opts">' + optionsHtml(q, 'ckCheckPick') + '</div>' + foot +
      '</div>';
  }

  function testHtml() {
    if (!quiz) return pageHtml();
    var q = quiz.qs[quiz.i], picked = q.picked, pips = '', i, foot;
    for (i = 0; i < quiz.qs.length; i++) {
      pips += '<i class="' + (i < quiz.i ? 'is-done' : (i === quiz.i ? 'is-now' : '')) + '"></i>';
    }
    var last = quiz.i >= quiz.qs.length - 1;
    var next = '<button type="button" class="op-main ck-cta" data-act="ckTestNext"><span>' +
      (last ? '查看结果' : '下一题') + '</span><b aria-hidden="true">→</b></button>';
    if (picked == null) {
      foot = '<p class="ck-hint">共 ' + quiz.qs.length + ' 题，覆盖 7 天学过的每个词。答对 ' + TEST_PASS + ' 题通过。</p>';
    } else if (picked === q.answer) {
      foot = '<div class="ck-state is-pass"><b>答对</b><span>' + e(trimMean(q.m)) + '</span></div>' + next;
    } else {
      foot = '<div class="ck-state is-fail"><b>答错了</b><span>正确答案：' + e(trimMean(q.m)) + '</span></div>' + next;
    }
    return '<div class="ck-quiz">' +
      '<div class="ck-quiz-top"><button type="button" class="ck-quit" data-act="ckBackPage">← 退出测试</button>' +
      '<small>复习测试 · 第 7 天</small><b>' + (quiz.i + 1) + ' / ' + quiz.qs.length + '</b></div>' +
      '<div class="ck-bars" aria-hidden="true">' + pips + '</div>' +
      '<div class="ck-ask" lang="ja">' + e(q.w) + '<span>' + e(q.r) + '</span></div>' +
      '<p class="ck-q">「' + e(q.w) + '」的意思是？</p>' +
      '<div class="ck-opts">' + optionsHtml(q, 'ckTestPick') + '</div>' + foot +
      '</div>';
  }

  function resultHtml() {
    if (!quiz) return pageHtml();
    var passed = quiz.right >= TEST_PASS;
    var miss = quiz.missing.map(function (m) {
      return '<li><b lang="ja">' + e(m.w) + '</b><span>' + e(m.r) + '</span><em>' + e(trimMean(m.m)) + '</em></li>';
    }).join('');
    return '<div class="ck-result' + (passed ? ' is-pass' : ' is-fail') + '">' +
      '<div class="ck-score">' + quiz.right + '<span>/' + quiz.qs.length + '</span></div>' +
      '<h3>' + (passed ? '复习测试通过' : '还没通过') + '</h3>' +
      '<p>' + (passed
        ? '答对 ' + quiz.right + ' / ' + quiz.qs.length + ' 题，现在可以盖第 7 天的章了。'
        : '答对 ' + quiz.right + ' / ' + quiz.qs.length + ' 题，需答对 ' + TEST_PASS + ' 题。第 7 天还没完成，看看错的词再来一次。') + '</p>' +
      (!passed && miss ? '<div class="ck-miss"><small>这次没答对的词</small><ol class="ck-wordlist">' + miss + '</ol></div>' : '') +
      (passed
        ? '<button type="button" class="op-main ck-cta" data-act="ckStamp"><span>盖章 · 完成第 7 天</span><b aria-hidden="true">→</b></button>'
        : '<button type="button" class="op-main ck-cta" data-act="ckStartTest"><span>再测一次</span><b aria-hidden="true">→</b></button>') +
      '<button type="button" class="ck-link" data-act="ckBackPage">返回打卡页</button>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ *
   *  Home strip
   * ------------------------------------------------------------------ */

  function liveDays() {
    var c = store(), d = c.days;
    if (!d.length) return d;
    if (d.length >= DAYS) return d;
    var last = d[d.length - 1].date;
    return (last === todayKey() || last === prevDayKey()) ? d : [];
  }

  function summary() {
    var c = store(), days = liveDays(), done = days.length >= DAYS;
    var no = done ? DAYS : Math.min(days.length + 1, DAYS);
    var t = c.today && c.today.date === todayKey() ? c.today : null;
    var s = { day: no, filled: days.length, done: done, sub: '', cue: '去打卡', ready: false };
    if (done) { s.sub = '本轮 7 天已完成'; s.cue = '查看'; return s; }
    if (stampedToday()) { s.sub = '今日已盖章 · 明天学新词'; s.cue = '查看'; return s; }
    if (t && t.studiedAt) {
      s.ready = true;
      if (no === DAYS && !testPassed()) { s.sub = '第 7 天 · 复习测试待通过'; s.cue = '去测试'; return s; }
      s.sub = '今日一词已学完 · 去盖章';
      s.cue = '去盖章';
      return s;
    }
    s.sub = '今日一词 · 学完就能盖章';
    return s;
  }

  function strip() {
    ensureStyles();
    var s = summary(), dots = '';
    for (var i = 1; i <= DAYS; i++) {
      dots += '<i class="' + (i <= s.filled ? 'is-on' : (i === s.day && !s.done ? 'is-now' : '')) + '"></i>';
    }
    return '<button type="button" class="ck-strip' + (s.ready ? ' is-ready' : '') +
      '" data-act="goto" data-to="/checkin" aria-label="七日打卡 · 第 ' + s.day + ' 天 · ' + e(s.sub) + '">' +
      '<span class="ck-strip-mark" aria-hidden="true">' + dots + '</span>' +
      '<span class="ck-strip-body">' +
      '<span class="ck-strip-top"><b>7日打卡</b><em>DAY ' + s.day + ' / 7</em></span>' +
      '<span class="ck-strip-sub">' + e(s.sub) + '</span>' +
      '</span>' +
      '<span class="ck-strip-cue">' + e(s.cue) + '<i aria-hidden="true">›</i></span>' +
      '</button>';
  }

  /* ------------------------------------------------------------------ *
   *  Actions
   * ------------------------------------------------------------------ */

  Y.action('ckStudy', startCheck);
  Y.action('ckExit', function () { step = 'page'; check = null; Y.render(); });
  Y.action('ckCheckPick', function (el) {
    if (!check || check.q.picked != null) return;
    var i = +el.getAttribute('data-v');
    if (!(i >= 0) || i >= check.q.options.length) return;
    check.q.picked = i;
    var ok = i === check.q.answer;
    if (ok) { if (global.YQ_SFX && global.YQ_SFX.correct) { try { global.YQ_SFX.correct(1); } catch (e1) {} } }
    else if (global.YQ_SFX && global.YQ_SFX.wrong) { try { global.YQ_SFX.wrong(); } catch (e2) {} }
    Y.render();
  });
  Y.action('ckCheckRetry', function () {
    if (!check) return;
    check.q.picked = null;
    Y.render();
  });
  Y.action('ckCheckDone', finishStudy);
  Y.action('ckStartTest', startTest);
  Y.action('ckTestPick', function (el) {
    if (!quiz) return;
    var q = quiz.qs[quiz.i];
    if (!q || q.picked != null) return;
    var i = +el.getAttribute('data-v');
    if (!(i >= 0) || i >= q.options.length) return;
    q.picked = i;
    if (i === q.answer) {
      quiz.right++;
      if (global.YQ_SFX && global.YQ_SFX.correct) { try { global.YQ_SFX.correct(1); } catch (e1) {} }
    } else {
      quiz.missing.push({ w: q.w, r: q.r, m: q.m });
      if (global.YQ_SFX && global.YQ_SFX.wrong) { try { global.YQ_SFX.wrong(); } catch (e2) {} }
    }
    Y.render();
  });
  Y.action('ckTestNext', function () {
    if (!quiz) return;
    if (quiz.i >= quiz.qs.length - 1) { submitTest(); return; }
    quiz.i++;
    Y.render();
  });
  Y.action('ckBackPage', function () { step = 'page'; quiz = null; Y.render(); });
  Y.action('ckStamp', function () {
    if (!stamp()) return;
    step = 'page';
    quiz = null;
    check = null;
    Y.render();
  });
  Y.action('ckRestart', function () {
    restart();
    step = 'page';
    quiz = null;
    check = null;
    Y.render();
  });
  Y.action('ckCellHint', function (el) {
    var i = +el.getAttribute('data-v'), c = store();
    if (i === c.days.length + 1 && !canStamp()) {
      Y.toast(c.today && c.today.studiedAt ? '学完了，点下面的盖章按钮' : '今天学完这个词就能盖章');
      return;
    }
    Y.toast(i > c.days.length + 1 ? '还没到第 ' + i + ' 天，先完成第 ' + (c.days.length + 1) + ' 天' : '这一格还没盖章');
  });
  Y.action('ckSeal', function (el) {
    var i = +el.getAttribute('data-v'), c = store(), rec = c.days[i - 1];
    if (!rec) return;
    Y.sheet('<div class="op yq-ck-sheet">' +
      '<div class="op-strip"><small>DAY ' + i + ' · ' + e(rec.date) + '</small><b>已盖章 ✓</b></div>' +
      wordBlock(rec) +
      '<button type="button" class="op-line" data-act="closeSheet">关闭</button></div>');
  });

  /* ------------------------------------------------------------------ *
   *  Route
   * ------------------------------------------------------------------ */

  Y.route('/checkin', function () {
    ensureStyles();
    var doc = global.document;
    // 只有从别的页面进来才重置流程；YQ.render() 原地刷新要保留当前步骤。
    if (doc && !doc.getElementById('ck-root')) { step = 'page'; check = null; quiz = null; }
    var changed = heal();
    if (changed) Y.save(true);
    var c = store(), notice = c.notice;
    if (notice) { c.notice = ''; Y.save(true); }
    // 跨天：上一晚的检查 / 测试已经对不上今天的词，直接回打卡页。
    if (step !== 'page') {
      var stale = (step === 'check' && (!check || check.date !== todayKey())) ||
        ((step === 'test' || step === 'result') && (!quiz || quiz.date !== todayKey()));
      if (stale) { step = 'page'; check = null; quiz = null; }
    }
    var body;
    if (step === 'check') body = checkHtml();
    else if (step === 'test') body = testHtml();
    else if (step === 'result') body = resultHtml();
    else { ensureToday(); body = pageHtml(); }
    return {
      html: '<div class="op yq-ck" id="ck-root">' + body + '</div>',
      after: function () { if (notice) Y.toast(notice, 3400); }
    };
  });

  /* ------------------------------------------------------------------ *
   *  Styles (injected once, square / hairline / mono-label system)
   * ------------------------------------------------------------------ */

  var CSS = [
    /* ---- home strip ---- */
    '.op .ck-strip{display:flex;align-items:center;gap:calc(10px * var(--fz));width:100%;min-height:62px;',
    'margin:12px 0 0;padding:10px 12px;border:1px solid var(--line);border-left:3px solid var(--ink);',
    'background:var(--card);color:var(--ink);font-family:inherit;text-align:left;cursor:pointer;',
    '-webkit-appearance:none;appearance:none;transition:background-color .2s ease,border-color .2s ease;}',
    '.op .ck-strip:active{background:var(--surface-2);}',
    '.op .ck-strip.is-ready{border-left-color:var(--hg-volt);background:var(--signal-tint);}',
    '.op .ck-strip-mark{display:flex;align-items:flex-end;gap:3px;flex:0 0 auto;height:24px;}',
    '.op .ck-strip-mark i{display:block;width:6px;height:13px;border:1px solid var(--line-strong);background:var(--surface-soft);}',
    '.op .ck-strip-mark i.is-on{height:20px;background:var(--ink);border-color:var(--ink);}',
    '.op .ck-strip-mark i.is-now{height:20px;background:var(--hg-volt);border-color:var(--hg-volt-d);}',
    '.op .ck-strip-body{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0;}',
    '.op .ck-strip-top{display:flex;align-items:center;gap:8px;min-width:0;}',
    '.op .ck-strip-top b{font-size:calc(13.5px * var(--fz));font-weight:800;letter-spacing:.02em;}',
    '.op .ck-strip-top em{flex:0 0 auto;font:800 calc(10px * var(--fz))/1 var(--font-mono);font-style:normal;',
    'letter-spacing:.08em;color:var(--ink3);padding:3px 5px;border:1px solid var(--line);background:var(--surface-soft);}',
    '.op .ck-strip-sub{font-size:calc(11.5px * var(--fz));line-height:1.35;color:var(--ink2);',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.op .ck-strip-cue{flex:0 0 auto;display:flex;align-items:center;gap:3px;padding-left:8px;border-left:1px solid var(--line);',
    'font:700 calc(10.5px * var(--fz))/1 var(--font-mono);letter-spacing:.05em;color:var(--ink2);white-space:nowrap;}',
    '.op .ck-strip-cue i{font-style:normal;font-family:var(--font-display);font-size:calc(15px * var(--fz));line-height:.8;color:var(--ink3);}',

    /* ---- page head ---- */
    '.op.yq-ck{padding-bottom:28px;}',
    '.op .ck-head h2{margin:8px 0 6px;}',
    '.op .ck-head p{font-size:calc(12.5px * var(--fz));line-height:1.6;color:var(--ink2);}',

    /* ---- 7 stamp cells ---- */
    '.op .ck-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin:14px 0 0;}',
    '.op .ck-cell{display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:1px;',
    'min-height:66px;padding:4px 2px;border:1px solid var(--line-strong);background:var(--card);text-align:center;position:relative;}',
    '.op .ck-cell .ck-n{font:800 9px/1 var(--font-mono);letter-spacing:.4px;color:var(--ink3);}',
    '.op .ck-cell .ck-mark{font:900 calc(16px * var(--fz))/1 var(--font-display);color:var(--ink3);}',
    '.op .ck-cell .ck-w{max-width:100%;font-size:calc(9px * var(--fz));line-height:1.1;color:var(--ink3);',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.op .ck-cell.is-locked{border-style:dashed;background:var(--surface-soft);}',
    '.op .ck-cell.is-today{border:2px solid var(--ink);background:var(--signal-tint);}',
    '.op .ck-cell.is-today .ck-mark,.op .ck-cell.is-today .ck-w{color:var(--ink);}',
    '.op .ck-cell.is-today:after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--hg-volt);}',
    '.op .ck-cell.is-done{border-color:var(--ink);}',
    '.op .ck-cell.is-done .ck-mark{color:var(--green);}',
    '.op .ck-cell.is-done .ck-w{color:var(--ink);}',
    '.op .ck-cell.is-done:after{content:"";position:absolute;left:3px;right:3px;top:3px;bottom:3px;border:1px solid var(--hg-volt);pointer-events:none;}',
    '.op .ck-grid-note{margin:7px 0 0;font-size:calc(10.5px * var(--fz));line-height:1.55;color:var(--ink3);}',

    /* ---- today card ---- */
    '.op .ck-card{margin:14px 0 0;padding:14px;border:1px solid var(--line-strong);border-top:3px solid var(--ink);background:var(--card);}',
    '.op .ck-card.is-stamped{border-top-color:var(--hg-volt);}',
    '.op .ck-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}',
    '.op .ck-card-top small{font:700 10px/1.4 var(--font-mono);letter-spacing:.12em;color:var(--ink3);}',
    '.op .ck-badge{flex:0 0 auto;font:800 10px/1 var(--font-mono);letter-spacing:.04em;padding:4px 6px;',
    'border:1px solid var(--line-strong);background:var(--surface-soft);color:var(--ink2);}',
    '.op .ck-word{display:flex;align-items:baseline;gap:9px;flex-wrap:wrap;margin:6px 0 2px;}',
    '.op .ck-word b{font-family:var(--font-jp);font-size:calc(33px * var(--fz));line-height:1.18;font-weight:800;letter-spacing:.02em;}',
    '.op .ck-read{font-size:calc(13px * var(--fz));color:var(--ink2);}',
    '.op .ck-audio{display:flex;align-items:center;justify-content:center;width:34px;height:34px;min-height:34px;',
    'margin-left:auto;padding:0;border:1px solid var(--line-strong);background:var(--surface-soft);color:var(--ink);}',
    '.op .ck-audio:active{background:var(--surface-2);}',
    '.op .ck-pos{margin-bottom:8px;font:700 10px/1.4 var(--font-mono);letter-spacing:.06em;color:var(--ink3);}',
    '.op .ck-mean,.op .ck-ex{display:flex;gap:8px;margin:0;font-size:calc(13px * var(--fz));line-height:1.6;color:var(--ink);}',
    '.op .ck-mean span,.op .ck-ex span{flex:0 0 28px;font:700 10px/2.1 var(--font-mono);letter-spacing:.05em;color:var(--ink3);}',
    '.op .ck-ex{margin-top:6px;padding-top:8px;border-top:1px dashed var(--line);color:var(--ink2);}',
    '.op .ck-cta{margin-top:14px;}',

    /* ---- inline state notes ---- */
    '.op .ck-state{margin-top:12px;padding:10px 12px;border-left:3px solid var(--ink);background:var(--surface-tint);}',
    '.op .ck-state b{display:block;font-size:calc(13.5px * var(--fz));line-height:1.4;}',
    '.op .ck-state span{display:block;margin-top:3px;font-size:calc(12px * var(--fz));line-height:1.55;color:var(--ink2);}',
    '.op .ck-state.is-pass{border-left-color:var(--green);background:var(--green-bg);}',
    '.op .ck-state.is-fail{border-left-color:var(--red);background:var(--red-bg);}',
    '.op .ck-state.is-wait{border-left-color:var(--hg-volt);background:var(--signal-tint);}',

    /* ---- study check / review test ---- */
    '.op .ck-quiz{margin-top:4px;}',
    '.op .ck-quiz-top{display:flex;align-items:center;gap:8px;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid var(--line);}',
    '.op .ck-quiz-top small{font:700 10px/1.4 var(--font-mono);letter-spacing:.12em;color:var(--ink3);}',
    '.op .ck-quiz-top b{margin-left:auto;font:800 12px/1 var(--font-mono);}',
    '.op .ck-quit{min-height:32px;padding:0;font-size:calc(12px * var(--fz));color:var(--ink2);}',
    '.op .ck-bars{display:flex;gap:3px;margin:0 0 14px;}',
    '.op .ck-bars i{flex:1 1 0;height:3px;background:var(--line);}',
    '.op .ck-bars i.is-done{background:var(--ink);}',
    '.op .ck-bars i.is-now{background:var(--hg-volt);}',
    '.op .ck-ask{font-family:var(--font-jp);font-size:calc(30px * var(--fz));font-weight:800;line-height:1.2;}',
    '.op .ck-ask span{display:block;margin-top:2px;font-family:var(--font-sans);font-size:calc(12.5px * var(--fz));',
    'font-weight:500;color:var(--ink2);}',
    '.op .ck-q{margin:6px 0 12px;font-size:calc(14px * var(--fz));color:var(--ink2);}',
    '.op .ck-opts{display:flex;flex-direction:column;gap:6px;}',
    '.op .ck-opt{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:9px 11px;',
    'border:1px solid var(--line-strong);background:var(--card);text-align:left;}',
    '.op .ck-opt i{flex:0 0 18px;padding:3px 0;border:1px solid var(--line);text-align:center;',
    'font:800 10px/1 var(--font-mono);color:var(--ink3);}',
    '.op .ck-opt span{font-size:calc(13px * var(--fz));line-height:1.5;}',
    '.op .ck-opt.is-ok{border-color:var(--green);background:var(--green-bg);}',
    '.op .ck-opt.is-ok i{color:var(--green);border-color:var(--green);}',
    '.op .ck-opt.is-bad{border-color:var(--red);background:var(--red-bg);}',
    '.op .ck-opt.is-bad i{color:var(--red);border-color:var(--red);}',
    '.op .ck-opt[disabled]{opacity:1;}',
    '.op .ck-hint{margin:12px 0 0;font-size:calc(12px * var(--fz));line-height:1.6;color:var(--ink3);}',

    /* ---- test result ---- */
    '.op .ck-result{margin-top:6px;padding:18px 14px;border:1px solid var(--line-strong);border-top:3px solid var(--hg-volt);',
    'background:var(--card);text-align:center;}',
    '.op .ck-result.is-fail{border-top-color:var(--red);}',
    '.op .ck-score{font:900 calc(44px * var(--fz))/1 var(--font-display);letter-spacing:-.02em;}',
    '.op .ck-score span{font:800 calc(17px * var(--fz))/1 var(--font-mono);color:var(--ink3);}',
    '.op .ck-result.is-pass .ck-score{color:var(--green);}',
    '.op .ck-result h3{margin:8px 0 4px;font-size:calc(18px * var(--fz));}',
    '.op .ck-result p{margin:0;font-size:calc(12.5px * var(--fz));line-height:1.6;color:var(--ink2);}',
    '.op .ck-link{display:block;margin:12px auto 0;min-height:38px;font-size:calc(12px * var(--fz));color:var(--ink2);}',
    '.op .ck-miss{margin-top:12px;text-align:left;}',
    '.op .ck-miss small{font:700 10px/1.4 var(--font-mono);letter-spacing:.1em;color:var(--ink3);}',

    /* ---- word list + history ---- */
    '.op .ck-wordlist{list-style:none;margin:12px 0 0;padding:0;border-top:1px solid var(--line);text-align:left;}',
    '.op .ck-wordlist li{display:flex;align-items:baseline;gap:8px;padding:7px 0;border-bottom:1px solid var(--line);}',
    '.op .ck-wordlist b{font-family:var(--font-jp);font-size:calc(15px * var(--fz));}',
    '.op .ck-wordlist span{font-size:calc(11px * var(--fz));color:var(--ink2);}',
    '.op .ck-wordlist em{flex:0 1 auto;margin-left:auto;max-width:52%;font-style:normal;font-size:calc(11.5px * var(--fz));',
    'color:var(--ink3);text-align:right;}',
    '.op .ck-finish-mark{font:900 calc(38px * var(--fz))/1 var(--font-display);color:var(--green);letter-spacing:-.02em;}',
    '.op .ck-finish-mark span{font:800 calc(15px * var(--fz))/1 var(--font-mono);color:var(--ink3);}',
    '.op .ck-finish h3{margin:6px 0 4px;font-size:calc(20px * var(--fz));}',
    '.op .ck-finish p{margin:0;font-size:calc(12.5px * var(--fz));line-height:1.6;color:var(--ink2);}',
    '.op .ck-hist{margin-top:18px;}',
    '.op .ck-hist .op-strip{padding-bottom:6px;border-bottom:1px solid var(--line);}',
    '.op .ck-hist small,.op .ck-hist .op-strip b{font:700 10px/1.4 var(--font-mono);letter-spacing:.1em;color:var(--ink3);}',
    '.op .ck-hist-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;',
    'border-bottom:1px solid var(--line);font-size:calc(12px * var(--fz));color:var(--ink2);}',
    '.op .ck-hist-row b{font-weight:800;color:var(--ink);}'
  ].join('');

  function ensureStyles() {
    var doc = global.document;
    if (!doc || !doc.head || !doc.createElement) return false;
    if (doc.getElementById(STYLE_ID)) return true;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.type = 'text/css';
    if (style.styleSheet) style.styleSheet.cssText = CSS;
    else style.appendChild(doc.createTextNode(CSS));
    doc.head.appendChild(style);
    return true;
  }

  Y.Checkin = {
    strip: strip,
    summary: summary,
    heal: heal,
    stamp: stamp,
    canStamp: canStamp,
    restart: restart,
    state: store
  };

  ensureStyles();
})(window);
