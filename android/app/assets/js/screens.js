/* YakiQuiz Android — screens */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var D = global.YQ_DATA;
  var state = YQ.state;

  var draft = '';
  var vocabShown = 60;
  var lessonState = { id: null };
  var practiceTab = 'gen';
  var flash = null;
  var picked = {};

  // The app shell ships a generic sheet primitive (YQ.sheet). Expose the
  // explicit openSheet name used by the calm /home goal + progress sheets.
  if (typeof YQ.openSheet !== 'function' && typeof YQ.sheet === 'function') {
    YQ.openSheet = function (html, opts) { return YQ.sheet(html, opts); };
  }

  function esc(s) { return YQ.esc(s); }

  // ---- Furigana (振假名) -------------------------------------------------
  // Delegate HTML generation to the shared runtime (YQ.ruby / YQ.rubyWord) and
  // only fall back to plain escaped text — never <ruby> — when it is missing.
  // Callers are responsible for NOT feeding pure Chinese explanation text into
  // these helpers and for NEVER putting the result inside data-text=... (the
  // speak attributes stay strictly plain YQ.esc(...)).
  function markRuby(html) {
    // The shared runtime emits a bare <ruby>; tag it so the injected furigana
    // typography (and the off-switch unwrap) can target exactly our output.
    return String(html == null ? '' : html).replace(/<ruby>/g, '<ruby class="yq-ruby">');
  }
  function ruby(s) {
    return markRuby((global.YQ && typeof global.YQ.ruby === 'function') ? global.YQ.ruby(s) : YQ.esc(s));
  }
  function rubyW(w, r) {
    return markRuby((global.YQ && typeof global.YQ.rubyWord === 'function') ? global.YQ.rubyWord(w, r) : YQ.esc(w));
  }
  function pitch(w,r){return YQ.Pitch ? YQ.Pitch.badge(w,r) : '';}
  function showFurigana() {
    if (global.YQ && typeof global.YQ.getShowFurigana === 'function') {
      try { return !!global.YQ.getShowFurigana(); } catch (e) { /* fall through */ }
    }
    try { return localStorage.getItem('yq_show_furigana') !== '0'; } catch (e2) { return true; }
  }

  // Monochrome slow-playback icon: prefer the shared runtime helper when it
  // exists, otherwise fall back to a crisp inline clock SVG (currentColor).
  function slowIconHtml() {
    if (global.YQ && typeof global.YQ.slowIcon === 'function') {
      try { return global.YQ.slowIcon(); } catch (e) { /* fall through */ }
    }
    return '<svg class="ico-slow" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  }

  var STAGES = [
    { id: 'S0', label: 'S0 零基础' },
    { id: 'N5', label: 'N5 入门' },
    { id: 'N4', label: 'N4 进阶' },
    { id: 'N3', label: 'N3 阅读' },
    { id: 'N2', label: 'N2 实战' },
    { id: 'N1', label: 'N1 精通' }
  ];

  function fmt(n) {
    n = Number(n);
    if (!isFinite(n)) n = 0;
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function statNum(key, fallback) {
    var stats = global.YQ_STATS || D.stats || {};
    var value = Number(stats[key]);
    return isFinite(value) && value > 0 ? value : fallback;
  }

  function stageLabel(id) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return STAGES[i].label;
    return id;
  }

  // One-tap FSRS enrolment button shared by the vocab browser / lesson words.
  function srsEnroll(w, r, m, lv, ex) {
    var engine = global.YQ_SRS;
    var key = engine && engine.vocabKey ? engine.vocabKey(w, r) : ('v:' + w + '|' + r);
    var on = !!(engine && typeof engine.isEnrolled === 'function' && engine.isEnrolled(key));
    return '<button type="button" class="srs-enroll' + (on ? ' on' : '') + '" data-act="enrollWord"' +
      ' data-w="' + esc(w) + '" data-r="' + esc(r || '') + '" data-m="' + esc(m || '') + '"' +
      ' data-lv="' + esc(lv || 'N5') + '"' + (ex ? ' data-ex="' + esc(ex) + '"' : '') +
      (on ? ' disabled' : '') + '>' + (on ? '✓ 已复习' : '＋ 复习') + '</button>';
  }

  function levelChips(active, act) {
    return ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
      return '<button class="chip' + (lv === active ? ' on' : '') + '" data-act="' + act + '" data-v="' + lv + '">' + lv + '</button>';
    }).join('');
  }

  function pageHead(title, sub, right) {
    return '<header class="page-head">' +
      '<div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      (right || '') + '</header>';
  }

  function empty(title, text) {
    return '<div class="empty"><div class="empty-title">' + esc(title) + '</div><div class="empty-text">' + esc(text) + '</div></div>';
  }

  function progressRow(label, value, max, tone) {
    var pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
    return '<div class="plan-row">' +
      '<span class="pr-label">' + esc(label) + '</span>' +
      '<span class="progress ' + (tone || '') + '"><i style="width:' + pct + '%"></i></span>' +
      '<b class="pr-num">' + value + '<small>/' + max + '</small></b>' +
      '</div>';
  }

  // =====================================================================
  // 3-minute micro-learning layer (styles + shared helpers)
  // Everything below is injected from this file so the rest of the app keeps
  // its strict 0px Hypergryph geometry and existing design tokens.
  // =====================================================================
  var practiceFoldOpen = false;
  var kanaScreenTab = 'drill';
  var wordsScreenTab = 'drill';
  var wordsGuideTried = false;
  var practiceMicroLevel = '';
  var lessonMicro = { id: null, index: 0, answers: {}, view: 'micro', deck: null };
  var s0Drill = { index: 0, done: false, timer: null };
  var lessonAid = 'kana';
  var lookupTab = 'kana';
  var lookupKanjiLevel = 'ALL';
  var lookupKanjiQuery = '';
  var lookupKanjiShown = 120;
  // Campaign node lifecycle — two strictly separate states:
  //   campaignActiveCtx    = a node the user merely ENTERED (in progress).
  //                          Backing out NEVER auto-clears it.
  //   campaignCompletedKey = set ONLY by YQ.completeCampaignNode() upon a
  //                          GENUINE completion; consumed once by /home to
  //                          play the Stage Clear celebration.
  var campaignActiveCtx = null;      // { key: 'yq_unit_kana_a', kind: 'kana' }
  var campaignCompletedKey = null;
  var campaignStagePick = '';

  var MICRO_CSS = [
    '.hg-micro-hero,.hg-hero-drill{position:relative;margin:0 0 14px;padding:20px 18px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-left:3px solid var(--hg-volt-d, #9EA800);box-shadow:0 2px 10px rgba(0,0,0,0.03);}',
    '.hg-micro-kicker{position:relative;z-index:1;display:block;font-family:var(--font-display);font-size:11.5px;font-weight:600;letter-spacing:.06em;color:var(--ink2);}',
    '.hg-micro-title{position:relative;z-index:1;margin:6px 0 5px;font-size:20px;line-height:1.35;font-weight:700;letter-spacing:.01em;color:var(--ink);}',
    '.hg-micro-sub{position:relative;z-index:1;margin:0 0 12px;font-size:13.5px;line-height:1.6;color:var(--ink2);}',
    '.hg-micro-levelrow{position:relative;z-index:1;display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 12px;}',
    '.hg-lvl-pill{flex:none;padding:3px 8px;border:1px solid var(--line);background:var(--bg, #F5F6F3);color:var(--ink2);font-family:var(--font-display);font-size:10.5px;font-weight:700;letter-spacing:.06em;white-space:nowrap;}',
    '.hg-lvl-chips{display:flex;flex-wrap:wrap;gap:4px;}',
    '.hg-lvl-chips .chip{background:var(--bg, #F5F6F3);color:var(--ink2);border-color:var(--line);opacity:1;padding:3px 7px;font-size:10.5px;min-height:26px;}',
    '.hg-lvl-chips .chip.on{background:var(--card);border-color:var(--line-strong);color:var(--ink);font-weight:700;opacity:1;}',
    '.btn.hg-micro-cta{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;padding:0 12px;border:1px solid rgba(0,0,0,0.12);background:var(--hg-volt);color:#141416;font-size:15.5px;font-weight:700;line-height:1.25;letter-spacing:.01em;white-space:nowrap;box-shadow:none;}',
    '.btn.hg-micro-cta:active{background:var(--hg-volt);border-color:rgba(0,0,0,0.22);color:#141416;opacity:.88;}',
    '.hg-micro-meta{position:relative;z-index:1;display:flex;flex-wrap:wrap;gap:8px;margin-top:9px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.04em;color:var(--ink3);}',
    '.hg-micro-meta span{color:var(--ink3);}',
    '.hg-drill-progress{font-family:var(--font-mono);font-size:10px;letter-spacing:.04em;color:var(--ink3);}',
    '.hg-drill-next{position:relative;z-index:1;margin:0 0 12px;padding:8px 10px;border:1px solid var(--line);background:var(--bg, #F5F6F3);font-size:11.5px;line-height:1.5;color:var(--ink);}',
    '.hg-drill-next b{color:var(--ink);font-family:var(--font-jp);font-size:13px;font-weight:700;}',
    '.hg-tabs{margin:2px 0 14px;background:var(--bg2, #ECEEE9);padding:3px;border:1px solid var(--line);gap:4px;}',
    '.hg-tabs .seg-btn{min-height:44px;font-size:13px;font-weight:600;padding:9px 6px;background:transparent;color:var(--ink2);border:1px solid transparent;}',
    '.hg-tabs .seg-btn.on{background:var(--card);color:var(--ink);font-weight:700;border:1px solid var(--line);box-shadow:0 1px 3px rgba(0,0,0,0.05);}',
    '.hg-drill-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:10px 0 4px;}',
    '.hg-drill-grid.cols-2{grid-template-columns:repeat(2,minmax(0,1fr));}',
    '.hg-drill-card{min-height:84px;text-align:left;padding:10px 9px;border:1px solid var(--line);background:var(--card);color:var(--ink);}',
    '.hg-drill-card:active{border-color:var(--hg-volt);background:var(--signal-tint);}',
    '.hg-drill-card em{display:block;font-style:normal;font-family:var(--font-display);font-size:9px;font-weight:700;letter-spacing:.1em;color:var(--gold);}',
    '.hg-drill-card b{display:block;margin-top:3px;font-size:12.5px;line-height:1.35;color:var(--ink);}',
    '.hg-drill-card span{display:block;margin-top:4px;font-size:10px;line-height:1.45;color:var(--ink3);}',
    '.hg-words-preview{position:relative;z-index:1;display:flex;flex-wrap:wrap;gap:5px;margin:0 0 11px;}',
    '.hg-word-chip{display:inline-flex;align-items:baseline;gap:4px;padding:4px 8px;border:1px solid var(--line);background:var(--bg, #F5F6F3);color:var(--ink);font-size:11.5px;}',
    '.hg-word-chip b{font-family:var(--font-jp);font-size:12.5px;font-weight:700;color:var(--ink);}',
    '.hg-word-chip em{font-style:normal;font-family:var(--font-jp);font-size:9.5px;color:var(--ink3);}',
    '.hg-kana-link{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin:9px 0 0;padding:10px 11px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:11px;text-align:left;}',
    '.hg-kana-link b{display:block;font-size:12.5px;color:var(--ink);}',
    '.hg-kana-link span{color:var(--ink3);}',
    '.hg-fold-panel{border:1px solid var(--line);background:var(--card);margin:0 0 14px;box-shadow:var(--shadow);}',
    '.hg-fold-panel>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px;font-size:13px;font-weight:700;letter-spacing:.02em;color:var(--ink);list-style:none;cursor:pointer;}',
    '.hg-fold-panel>summary::-webkit-details-marker{display:none;}',
    '.hg-fold-panel[open]>summary{border-bottom:1px solid var(--line);background:var(--surface-soft);}',
    '.hg-fold-body{padding:12px 12px 2px;}',
    '.hg-fold-body .card{border:0;box-shadow:none;padding:0 0 10px;margin:0 0 10px;border-bottom:1px solid var(--line);}',
    '.hg-fold-body .card:last-child{border-bottom:0;margin-bottom:0;}',
    '.hg-exam-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0 12px;border-top:1px dashed var(--line);}',
    '.hg-exam-row b{display:block;font-size:13px;color:var(--ink);}',
    '.hg-exam-row span{display:block;margin-top:2px;font-size:10.5px;line-height:1.5;color:var(--ink3);}',
    '.hg-goal-strip{margin:0 0 10px;padding:10px 11px;background:var(--surface-soft);border:1px solid var(--line);border-left:3px solid var(--hg-volt);}',
    '.hg-goal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
    '.hg-goal-head b{display:block;font-size:13px;line-height:1.35;letter-spacing:.02em;color:var(--ink);}',
    '.hg-goal-head div>span{display:block;margin-top:2px;font-size:10.5px;line-height:1.5;color:var(--ink3);}',
    '.hg-freeze-badge{flex:none;display:inline-flex;align-items:center;gap:4px;padding:4px 7px;border:1px solid var(--line-strong);background:var(--card);font-size:10.5px;font-weight:700;color:var(--ink2);white-space:nowrap;}',
    '.hg-freeze-badge.on{border-color:var(--signal-border);background:var(--signal-tint);color:var(--ink);}',
    '.hg-goal-pills{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:8px;}',
    '.hg-goal-pill{min-height:36px;padding:5px 3px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:11px;font-weight:700;letter-spacing:.02em;}',
    '.hg-goal-pill.on{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;}',
    '.hg-goal-pill:active{border-color:var(--hg-volt);}',
    '.hg-goal-meta{display:flex;justify-content:space-between;gap:8px;margin-top:7px;font-family:var(--font-mono);font-size:9.5px;color:var(--ink3);}',
    '.qc-est{display:inline-flex;align-items:center;margin-right:6px;padding:1px 5px;border:1px solid var(--line);background:var(--card);font-family:var(--font-mono);font-size:9.5px;font-weight:600;color:var(--ink3);letter-spacing:.02em;white-space:nowrap;}',
    '.ls-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;}',
    '.ls-topbar .back-btn{flex:1 1 auto;min-width:0;margin:0;}',
    '.ls-mode-btn{flex:none;min-height:38px;}',
    '.ls-progress{margin:0 0 11px;}',
    '.ls-segbar{display:flex;gap:3px;width:100%;height:8px;}',
    '.ls-segbar i{display:block;flex:1;background:var(--track);}',
    '.ls-segbar i.done{background:var(--ink2);}',
    '.ls-segbar i.on{background:var(--hg-volt);}',
    '.ls-progress-meta{display:flex;justify-content:space-between;gap:10px;margin-top:5px;font-family:var(--font-mono);font-size:10px;color:var(--ink3);letter-spacing:.03em;}',
    /* One-screen micro lesson: the pad fills the viewport and the card flexes
       into the space above the fixed .ls-footer, so the audio bar always lands
       in the thumb zone without scrolling (390x844 audit). */
    '.pad.lesson-micro{display:flex;flex-direction:column;min-height:100vh;min-height:100dvh;padding-top:0;padding-bottom:calc(104px + env(safe-area-inset-bottom));}',
    '.lesson-micro .ls-topbar{flex:none;padding-top:calc(10px + env(safe-area-inset-top));}',
    '.lesson-micro .ls-progress{flex:none;}',
    '.lesson-micro-card{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;padding:16px 15px;margin:0 0 12px;background:var(--card);border:1px solid var(--line);border-top:3px solid var(--hg-volt);box-shadow:var(--shadow);}',
    '.lmc-kicker{display:block;font-family:var(--font-display);font-size:10px;font-weight:700;letter-spacing:.18em;color:var(--ink3);}',
    '.lmc-title{margin:4px 0;font-size:22px;line-height:1.35;font-weight:800;letter-spacing:.01em;color:var(--ink);}',
    '.lmc-sub{margin:0 0 8px;font-size:13px;line-height:1.6;color:var(--ink2);}',
    '.lmc-pills{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px;}',
    '.lmc-pills span{padding:2px 7px;border:1px solid var(--line);background:var(--surface-soft);font-family:var(--font-mono);font-size:9.5px;color:var(--ink3);}',
    '.lmc-goal{padding:9px 11px;margin:10px 0;background:var(--signal-tint);border-left:3px solid var(--hg-volt);}',
    '.lmc-goal b{display:block;font-size:10.5px;letter-spacing:.08em;color:var(--ink3);}',
    '.lmc-goal span{display:block;margin-top:3px;font-size:13px;line-height:1.5;color:var(--ink);}',
    '.lmc-body{margin:0 0 10px;font-size:14px;line-height:1.7;color:var(--ink-body);}',
    '.lmc-ex{padding:10px 12px;margin:10px 0;background:var(--surface-soft);border:1px solid var(--line);border-left:3px solid var(--ink);}',
    '.lmc-ex-label{margin-bottom:4px;font-family:var(--font-display);font-size:9.5px;font-weight:700;letter-spacing:.12em;color:var(--ink3);}',
    '.lmc-jp{font-family:var(--font-jp);font-size:18px;line-height:1.6;color:var(--ink);word-break:break-word;}',
    '.lmc-rd{margin-top:2px;font-family:var(--font-jp);font-size:11.5px;line-height:1.5;color:var(--ink3);}',
    '.lmc-cn{margin-top:3px;font-size:12.5px;line-height:1.55;color:var(--ink2);}',
    '.lmc-speak,.lesson-micro-card .lmc-speak{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:42px;margin-top:auto;background:var(--bg, #F5F6F3);color:var(--ink);border:1px solid var(--line);font-size:13.5px;font-weight:600;box-shadow:none;}',
    '.lmc-speak:active,.lesson-micro-card .lmc-speak:active{background:var(--surface-soft);color:var(--ink);border-color:var(--line-strong);}',
    '.lmc-actions{display:flex;flex-direction:column;gap:8px;margin-top:12px;}',
    '.lmc-actions .btn{width:100%;min-height:48px;}',
    '.lmc-words{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 2px;}',
    '.lmc-word{padding:4px 8px;border:1px solid var(--line);background:var(--card);font-size:11.5px;color:var(--ink2);}',
    '.lmc-word em{font-style:normal;margin-left:3px;font-size:10px;color:var(--ink3);}',
    '.lmc-hint{margin-top:8px;font-family:var(--font-mono);font-size:9.5px;line-height:1.5;color:var(--ink3);}',
    '.ls-check{padding:8px 0 0;margin:0 0 10px;border-top:1px dashed var(--line);}',
    '.ls-check:first-of-type{padding-top:0;border-top:0;}',
    '.ls-check-head{display:flex;align-items:flex-start;gap:7px;margin-bottom:7px;}',
    '.ls-check-no{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:var(--ink);color:var(--card);font-family:var(--font-display);font-size:11px;font-weight:700;}',
    '.ls-check-head b{font-size:14px;line-height:1.55;font-weight:700;color:var(--ink);}',
    '.ls-listen{align-self:flex-start;margin:0 0 8px;padding:5px 9px;border:1px solid var(--line);background:var(--surface-soft);font-size:11.5px;font-weight:700;color:var(--ink2);}',
    '.ls-opt-list{display:grid;grid-template-columns:1fr;gap:6px;}',
    '.ls-opt{display:flex;align-items:flex-start;gap:8px;width:100%;padding:9px 10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:13px;line-height:1.5;text-align:left;}',
    '.ls-opt .ls-opt-mark{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:1px solid var(--line-strong);font-family:var(--font-display);font-size:10px;font-weight:700;color:var(--ink3);}',
    '.ls-opt.ok{border-color:var(--ok);background:var(--green-bg);color:var(--green);}',
    '.ls-opt.ok .ls-opt-mark{border-color:var(--ok);background:var(--ok);color:#fff;}',
    '.ls-opt.bad{border-color:var(--bad);background:var(--red-bg);color:var(--red);}',
    '.ls-opt.bad .ls-opt-mark{border-color:var(--bad);background:var(--bad);color:#fff;}',
    '.ls-opt.locked{cursor:default;}',
    '.ls-check-fb{margin-top:8px;padding:9px 10px;border-left:3px solid var(--line-strong);background:var(--surface-soft);}',
    '.ls-check-fb.on-ok{border-left-color:var(--ok);background:var(--green-bg);}',
    '.ls-check-fb.on-bad{border-left-color:var(--bad);background:var(--red-bg);}',
    '.ls-check-fb b{display:block;font-size:12px;color:var(--ink);}',
    '.ls-check-fb p{margin:4px 0 0;font-size:12px;line-height:1.6;color:var(--ink2);}',
    '.ls-finish{min-height:360px;border-top-color:var(--ok);}',
    '.ls-finish h2{margin:0 0 8px;font-size:24px;line-height:1.35;color:var(--green);}',
    '.ls-finish p{margin:0 0 12px;font-size:13px;line-height:1.65;color:var(--ink2);}',
    '.ls-finish .lmc-actions{margin-top:auto;}',
    '.ls-footer{position:fixed;left:0;right:0;bottom:0;z-index:45;display:flex;gap:10px;padding:12px 16px calc(18px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--line);box-shadow:0 -4px 16px rgba(0,0,0,0.04);}',
    '.ls-footer .btn{flex:1;min-height:50px;font-size:15px;font-weight:700;}',
    '.ls-footer .btn.primary{background:var(--hg-volt);border:1px solid rgba(0,0,0,0.12);color:#141416;box-shadow:none;}',
    '.ls-footer .btn.primary:active{background:var(--hg-volt);border-color:rgba(0,0,0,0.22);color:#141416;opacity:.88;}',
    '@media(max-width:360px){.hg-micro-title{font-size:19px;}.hg-goal-pills{grid-template-columns:1fr;}.hg-goal-pill{min-height:34px;}.hg-drill-grid{grid-template-columns:1fr;}.hg-drill-grid.cols-2{grid-template-columns:repeat(2,minmax(0,1fr));}.hg-freeze-badge{font-size:9.5px;}.ls-footer .btn{font-size:13.5px;}.lmc-title{font-size:20px;}.btn.hg-micro-cta{font-size:14.5px;}}'
  ].join('');

  // Spatial-focus /home + immersive S0 sentence drill. Injected through the
  // same #yq-screens-micro-style node so the rest of the app stays untouched.
  var HOME_FOCUS_CSS = [
    '/* /home — one-screen spatial focus */',
    '.home.hm-home{display:flex;flex-direction:column;min-height:calc(100vh - 130px);min-height:calc(100dvh - 52px - 78px - env(safe-area-inset-bottom,0px));padding:14px 18px 8px;}',
    '.hm-status-bar{display:flex;flex:0 0 auto;align-items:center;justify-content:space-between;gap:8px;width:100%;max-width:420px;margin:0 auto;}',
    '.hm-status-pill{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:0 0 auto;height:34px;padding:0 10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-family:var(--font-sans);font-size:calc(11.5px * var(--fz));font-weight:700;line-height:1;letter-spacing:.01em;white-space:nowrap;}',
    '.hm-status-pill:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.hm-stage-code{color:var(--ink);font-family:var(--font-display);letter-spacing:.08em;}',
    '.hm-stage-dot{color:var(--ink3);}',
    '.hm-stage-name{color:var(--ink2);}',
    '.hm-caret{margin-left:1px;color:var(--ink3);font-size:10px;}',
    '.hm-fire{font-size:12px;line-height:1;}',
    '.hm-goal-pill{font-family:var(--font-mono);font-size:calc(10.5px * var(--fz));letter-spacing:0;}',
    '.hm-path-track{display:flex;flex:0 0 auto;align-items:flex-start;justify-content:center;width:100%;max-width:380px;margin:28px auto 24px;padding:0 2px;}',
    '.hm-path-item{display:flex;flex:0 0 54px;flex-direction:column;align-items:center;gap:8px;min-width:0;}',
    '.hm-path-node{display:inline-flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;padding:0;border:1px solid var(--line-strong);background:var(--card);color:var(--ink3);font-family:var(--font-display);font-size:calc(12px * var(--fz));font-weight:800;line-height:1;letter-spacing:.04em;}',
    'button.hm-path-node{cursor:pointer;}',
    'button.hm-path-node:active{transform:translateY(1px);}',
    '.hm-path-node.done{border-color:var(--green);background:var(--green);color:#FFFFFF;}',
    ':root[data-theme="dark"] .hm-path-node.done{color:#101012;}',
    '.hm-path-node.current{border:2px solid var(--hg-volt);background:var(--hg-volt);color:#141416;animation:hmNodePulse 2.6s ease-in-out infinite;}',
    '.hm-path-node.future{background:transparent;color:var(--ink3);opacity:.72;}',
    '.hm-path-node.locked{background:transparent;border-style:dashed;color:var(--ink3);opacity:.42;}',
    '.hm-path-item.done .hm-path-label{color:var(--green);}',
    '.hm-path-item.current .hm-path-label{color:var(--ink);font-weight:700;}',
    '.hm-path-item.locked .hm-path-label{opacity:.62;}',
    '.hm-path-label{display:block;max-width:100%;font-size:calc(10px * var(--fz));font-weight:600;line-height:1.25;letter-spacing:.01em;color:var(--ink3);white-space:nowrap;}',
    '.hm-path-line{flex:1 1 auto;min-width:10px;height:1px;margin-top:19px;background:var(--line);}',
    '.hm-path-line.done{background:var(--green-border);}',
    '.hm-focus-stage{display:flex;flex:1 1 auto;flex-direction:column;justify-content:center;align-items:stretch;min-height:0;padding:12px 0 20px;text-align:center;}',
    '.hm-focus-inner{display:flex;flex-direction:column;align-items:center;width:100%;max-width:390px;margin:0 auto;}',
    '.hm-eyebrow{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-family:var(--font-mono);font-size:calc(10px * var(--fz));font-weight:700;line-height:1.4;letter-spacing:.16em;color:var(--ink3);text-transform:uppercase;}',
    '.hm-eyebrow::before{content:"";display:block;flex:none;width:6px;height:6px;background:var(--hg-volt);}',
    '.hm-focus-title{max-width:360px;margin:10px 0 8px;font-size:calc(24px * var(--fz));font-weight:700;line-height:1.3;letter-spacing:.01em;color:var(--ink);overflow-wrap:anywhere;}',
    '.hm-focus-sub{max-width:320px;margin:0;font-size:calc(14px * var(--fz));line-height:1.65;font-weight:400;color:var(--ink2);overflow-wrap:anywhere;}',
    '.hm-action-zone{flex:0 0 auto;width:100%;max-width:420px;margin:0 auto;padding-top:4px;}',
    '.btn.hm-main-cta{width:100%;min-height:56px;padding:0 18px;border:1px solid var(--hg-volt);background:var(--hg-volt);color:#141416;font-size:calc(16.5px * var(--fz));font-weight:800;line-height:1.2;letter-spacing:.04em;box-shadow:0 2px 10px rgba(0,0,0,0.05);}',
    '.btn.hm-main-cta:active{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;opacity:.88;box-shadow:none;}',
    '.hm-progress-link{display:block;min-height:28px;margin:10px auto 0;padding:4px 6px;border:0;background:transparent;color:var(--ink3);font-family:var(--font-mono);font-size:calc(10.5px * var(--fz));line-height:1.4;letter-spacing:.04em;text-align:center;}',
    '.hm-progress-link:active{color:var(--ink);}',
    '@keyframes hmNodePulse{0%,100%{box-shadow:0 0 0 3px var(--hg-volt-bg, rgba(212, 225, 0, 0.14));}50%{box-shadow:0 0 0 7px var(--hg-volt-bg, rgba(212, 225, 0, 0.14)),0 0 14px var(--hg-volt-bg, rgba(212, 225, 0, 0.14));}}',
    '/* calm bottom sheets */',
    '.hm-sheet{padding:2px 1px 4px;text-align:left;}',
    '.hm-sheet-kicker{display:block;font-family:var(--font-mono);font-size:calc(9.5px * var(--fz));font-weight:700;line-height:1.4;letter-spacing:.16em;color:var(--ink3);}',
    '.hm-sheet-title{margin:6px 0 4px;font-size:calc(20px * var(--fz));font-weight:700;line-height:1.35;letter-spacing:.01em;color:var(--ink);}',
    '.hm-sheet-sub{margin:0 0 14px;font-size:calc(13px * var(--fz));line-height:1.6;color:var(--ink2);}',
    '.hm-sheet-steps{display:flex;flex-direction:column;gap:7px;margin:4px 0 12px;}',
    '.hm-sheet-step{display:flex;align-items:center;gap:10px;width:100%;padding:11px 12px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-align:left;}',
    '.hm-sheet-step:active{border-color:var(--hg-volt);}',
    '.hm-sheet-step.current{border-color:var(--signal-border);background:var(--signal-tint);}',
    '.hm-sheet-step.done{border-color:var(--green-border);background:var(--green-bg);}',
    '.hm-sheet-step.locked{opacity:.55;}',
    '.hm-sheet-no{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink3);font-family:var(--font-display);font-size:11px;font-weight:700;line-height:1;}',
    '.hm-sheet-step.done .hm-sheet-no{border-color:var(--green);background:var(--green);color:#FFFFFF;}',
    ':root[data-theme="dark"] .hm-sheet-step.done .hm-sheet-no{color:#101012;}',
    '.hm-sheet-step.current .hm-sheet-no{border-color:var(--hg-volt);background:var(--hg-volt);color:#141416;}',
    '.hm-sheet-main{flex:1 1 auto;min-width:0;}',
    '.hm-sheet-main b{display:block;font-size:calc(13.5px * var(--fz));font-weight:700;line-height:1.35;color:var(--ink);}',
    '.hm-sheet-main em{display:-webkit-box;overflow:hidden;margin-top:2px;font-style:normal;font-size:calc(10.5px * var(--fz));line-height:1.45;color:var(--ink3);-webkit-box-orient:vertical;-webkit-line-clamp:2;}',
    '.hm-sheet-stamp{flex:none;font-family:var(--font-mono);font-size:9.5px;line-height:1.3;color:var(--ink3);text-align:right;}',
    '.hm-sheet-step.done .hm-sheet-stamp{color:var(--green);}',
    '.hm-sheet-step.current .hm-sheet-stamp{color:var(--ink);font-weight:700;}',
    '.hm-sheet-close{margin-top:4px;}',
    '.hm-goal-options{display:flex;flex-direction:column;gap:8px;margin:0 0 12px;}',
    '.hm-goal-opt{display:flex;align-items:center;gap:12px;width:100%;padding:12px 13px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-align:left;}',
    '.hm-goal-opt:active{border-color:var(--hg-volt);}',
    '.hm-goal-opt.on{border-color:var(--signal-border);background:var(--signal-tint);}',
    '.hm-goal-label{flex:none;min-width:86px;}',
    '.hm-goal-label b{display:block;font-size:calc(14px * var(--fz));font-weight:700;line-height:1.35;color:var(--ink);}',
    '.hm-goal-label em{display:block;margin-top:2px;font-style:normal;font-family:var(--font-mono);font-size:9.5px;line-height:1.3;color:var(--ink3);}',
    '.hm-goal-opt.on .hm-goal-label em{color:var(--ink2);}',
    '.hm-goal-desc{flex:1 1 auto;min-width:0;font-size:calc(11.5px * var(--fz));line-height:1.45;color:var(--ink3);}',
    '.hm-goal-check{display:inline-flex;flex:none;align-items:center;justify-content:center;width:20px;height:20px;color:var(--ink);font-size:13px;font-weight:700;}',
    '.hm-freeze-row{display:flex;flex-direction:column;gap:3px;margin:0 0 12px;padding:10px 12px;border:1px solid var(--line);border-left:3px solid var(--hg-volt);background:var(--surface-soft);color:var(--ink2);font-size:calc(12px * var(--fz));line-height:1.5;}',
    '.hm-freeze-row b{font-size:calc(12.5px * var(--fz));font-weight:700;color:var(--ink);}',
    '.hm-freeze-row.on{border-left-color:var(--green);background:var(--green-bg);}',
    '/* immersive S0 sentence drill */',
    '.s0d-screen{display:flex;flex-direction:column;min-height:100vh;min-height:100dvh;padding:calc(12px + env(safe-area-inset-top,0px)) 20px calc(16px + env(safe-area-inset-bottom,0px));background:var(--bg);}',
    '.s0d-top{display:flex;flex:0 0 auto;align-items:center;justify-content:space-between;gap:12px;min-height:40px;}',
    '.s0d-exit{display:inline-flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;padding:0;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-size:15px;line-height:1;}',
    '.s0d-exit:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.s0d-top-label{flex:1 1 auto;min-width:0;font-family:var(--font-display);font-size:10.5px;font-weight:700;line-height:1.3;letter-spacing:.14em;color:var(--ink3);}',
    '.s0d-count{flex:none;font-family:var(--font-mono);font-size:11px;line-height:1.3;color:var(--ink3);}',
    '.s0d-progress{flex:0 0 auto;margin:18px 0 0;}',
    '.s0d-segbar{display:flex;gap:4px;width:100%;height:6px;}',
    '.s0d-segbar i{display:block;flex:1;background:var(--track);}',
    '.s0d-segbar i.done{background:var(--green);}',
    '.s0d-segbar i.on{background:var(--hg-volt);}',
    '.s0d-progress-meta{display:flex;justify-content:space-between;gap:10px;margin-top:7px;font-family:var(--font-mono);font-size:10px;line-height:1.4;letter-spacing:.04em;color:var(--ink3);}',
    '.s0d-card{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;min-height:300px;margin:18px 0 16px;padding:28px 22px;border:1px solid var(--line);border-top:3px solid var(--hg-volt);background:var(--card);text-align:center;}',
    '.s0d-kicker{display:block;font-family:var(--font-display);font-size:calc(10px * var(--fz));font-weight:700;line-height:1.4;letter-spacing:.16em;color:var(--ink3);}',
    '.s0d-card .s0d-kara.kara-box{width:100%;margin:20px 0 10px;padding:0;border:0;background:transparent;color:var(--ink);font-family:var(--font-jp);font-size:clamp(30px, 9vw, 46px);font-weight:600;line-height:1.55;letter-spacing:.05em;text-align:center;}',
    '.s0d-card .s0d-kara .mo{display:inline-block;padding:0 1px;}',
    '.s0d-reading{margin:0 0 6px;font-family:var(--font-jp);font-size:calc(12px * var(--fz));line-height:1.5;letter-spacing:.04em;color:var(--ink3);}',
    '.s0d-zh{margin:8px 0 18px;font-size:calc(14px * var(--fz));line-height:1.65;color:var(--ink2);}',
    '.s0d-audio{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;max-width:360px;}',
    '.s0d-audio .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:48px;font-size:calc(13px * var(--fz));}',
    /* Audio dock lives in the bottom CTA zone: 标准音 / 0.72× 慢速 / 下一句 all
       sit in the one-handed thumb arc on a 390x844 screen, zero scroll. */
    '.s0d-cta-zone .s0d-audio{max-width:none;margin:0 0 10px;}',
    '.s0d-cta-zone{flex:0 0 auto;width:100%;max-width:420px;margin:0 auto;}',
    '.btn.s0d-next{width:100%;min-height:56px;border:1px solid var(--hg-volt);background:var(--hg-volt);color:#141416;font-size:calc(16px * var(--fz));font-weight:800;line-height:1.2;letter-spacing:.03em;}',
    '.btn.s0d-next:active{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;opacity:.88;}',
    '.s0d-skip{display:block;min-height:28px;margin:10px auto 0;padding:4px 6px;border:0;background:transparent;color:var(--ink3);font-family:var(--font-mono);font-size:calc(10.5px * var(--fz));line-height:1.4;}',
    '.s0d-skip:active{color:var(--ink);}',
    '.s0d-complete{justify-content:center;align-items:center;text-align:center;}',
    '.s0d-complete-inner{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;width:100%;max-width:380px;margin:0 auto;}',
    '.s0d-complete-mark{display:inline-flex;align-items:center;justify-content:center;width:58px;height:58px;margin-bottom:20px;border:1px solid var(--green-border);background:var(--green-bg);color:var(--green);font-size:28px;font-weight:700;line-height:1;}',
    '.s0d-complete h1{margin:10px 0 8px;font-size:calc(26px * var(--fz));font-weight:700;line-height:1.3;color:var(--ink);}',
    '.s0d-complete p{max-width:300px;margin:0;font-size:calc(14px * var(--fz));line-height:1.65;color:var(--ink2);}',
    '.s0d-complete-meta{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin-top:18px;font-family:var(--font-mono);font-size:10px;line-height:1.4;letter-spacing:.03em;color:var(--ink3);}',
    '.s0d-complete-meta span{padding:3px 7px;border:1px solid var(--line);background:var(--surface-soft);}',
    '.s0d-auto-note{margin-top:10px;font-family:var(--font-mono);font-size:10px;line-height:1.4;letter-spacing:.03em;color:var(--ink3);text-align:center;}',
    '@media(max-height:640px){.hm-path-track{margin:18px auto 14px;}.hm-focus-stage{padding:4px 0 10px;}.hm-focus-title{font-size:calc(21px * var(--fz));}.hm-focus-sub{line-height:1.55;}.s0d-card{min-height:240px;padding:20px 18px;}.s0d-card .s0d-kara.kara-box{font-size:clamp(26px, 8vw, 38px);margin:14px 0 8px;}.s0d-zh{margin-bottom:18px;}}',
    '@media(max-width:360px){.home.hm-home{padding-left:15px;padding-right:15px;}.hm-status-pill{padding:0 8px;font-size:calc(10.5px * var(--fz));}.hm-goal-pill{font-size:calc(9.5px * var(--fz));}.hm-path-item{flex-basis:50px;}.hm-focus-title{font-size:calc(22px * var(--fz));}.hm-goal-label{min-width:78px;}.s0d-screen{padding-left:15px;padding-right:15px;}.s0d-audio{grid-template-columns:1fr;}}',
    '@media(prefers-reduced-motion:reduce){.hm-path-node.current{animation:none;box-shadow:0 0 0 4px var(--hg-volt-bg, rgba(212, 225, 0, 0.14));}}'
  ].join('');

  // =====================================================================
  // YakiQuiz 4.0 — vertical campaign map / unified lookup / lesson aid
  // =====================================================================
  var YQ40_CSS = [
    '/* /home vertical campaign map */',
    '.cp-home{padding-top:12px;}',
    '.cp-header{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--bg);padding:10px 0;margin:0 0 12px;border-bottom:1px solid var(--line);}',
    '.cp-stage-pill{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:12px;font-weight:800;letter-spacing:.02em;white-space:nowrap;}',
    '.cp-stage-pill:active{border-color:var(--hg-volt);}',
    '.cp-stage-code{font-family:var(--font-display);letter-spacing:.08em;}',
    '.cp-stage-name{color:var(--ink2);font-weight:700;}',
    '.cp-caret{color:var(--ink3);font-size:10px;}',
    '.cp-head-actions{display:flex;align-items:center;gap:5px;min-width:0;}',
    '.cp-chip{display:inline-flex;align-items:center;gap:4px;min-height:36px;padding:0 9px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-family:var(--font-mono);font-size:10.5px;font-weight:700;letter-spacing:0;white-space:nowrap;}',
    '.cp-chip:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.cp-chip b{font-family:var(--font-sans);font-size:12px;color:var(--ink);}',
    '.cp-map{display:flex;flex-direction:column;gap:14px;}',
    '.cp-unit{border:1px solid var(--line);background:var(--card);box-shadow:0 1px 3px rgba(0,0,0,0.03);}',
    '.cp-unit.is-current{border-color:var(--signal-border);box-shadow:0 0 0 1px var(--signal-border);}',
    '.cp-unit-head{display:flex;align-items:center;gap:8px;padding:10px 11px;border-bottom:1px solid var(--line);background:var(--surface-soft);}',
    '.cp-unit-code{flex:none;font-family:var(--font-display);font-size:9.5px;font-weight:800;letter-spacing:.12em;color:var(--gold);white-space:nowrap;}',
    '.cp-unit-title{flex:1 1 auto;min-width:0;font-size:13px;font-weight:800;line-height:1.4;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.cp-unit-count{flex:none;font-family:var(--font-mono);font-size:9.5px;font-weight:700;color:var(--ink3);white-space:nowrap;}',
    '.cp-unit-count.done{color:var(--green);}',
    '.cp-unit-body{position:relative;padding:12px 11px 12px 53px;}',
    '.cp-unit-body::before{content:"";position:absolute;left:72px;top:22px;bottom:22px;width:2px;background:var(--line-strong);}',
    '.cp-node-row{position:relative;display:flex;align-items:center;gap:7px;margin:0 0 8px;}',
    '.cp-node-row:last-child{margin-bottom:0;}',
    '.cp-node-row.z2{transform:translateX(24px);width:calc(100% - 24px);}',
    '.cp-node-btn{display:flex;align-items:center;gap:9px;flex:1 1 auto;min-width:0;min-height:56px;padding:7px 9px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-align:left;}',
    '.cp-node-emblem{display:inline-flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;border:1px solid var(--line-strong);background:var(--surface-soft);color:var(--ink3);font-family:var(--font-display);font-size:12px;font-weight:800;line-height:1;}',
    '.cp-node-text{flex:1 1 auto;min-width:0;}',
    '.cp-node-text b{display:block;font-size:13px;font-weight:800;line-height:1.35;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.cp-node-text em{display:block;margin-top:2px;font-style:normal;font-family:var(--font-mono);font-size:9.5px;line-height:1.35;letter-spacing:.02em;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.cp-node-row.done .cp-node-btn{border-color:var(--green-border);background:var(--green-bg);}',
    '.cp-node-row.done .cp-node-emblem{border-color:var(--green);background:var(--green);color:#FFFFFF;}',
    ':root[data-theme="dark"] .cp-node-row.done .cp-node-emblem{color:#101012;}',
    '.cp-node-row.active .cp-node-btn{border:2px solid var(--hg-volt);background:var(--card);box-shadow:0 0 0 3px var(--hg-volt-bg, rgba(212,225,0,.14));}',
    '.cp-node-row.active .cp-node-emblem{border-color:var(--hg-volt);background:var(--hg-volt);color:#141416;animation:cpNodePulse 2.4s ease-in-out infinite;}',
    '.cp-node-row.todo .cp-node-btn{border-style:dashed;background:transparent;opacity:.86;}',
    '.cp-start{flex:none;min-height:44px;padding:0 9px;border:1px solid rgba(0,0,0,0.12);background:var(--hg-volt);color:#141416;font-size:11.5px;font-weight:800;letter-spacing:.02em;box-shadow:0 3px 0 #9EA800;white-space:nowrap;}',
    '.cp-start:active{transform:translateY(2px);box-shadow:0 1px 0 #9EA800;}',
    '@keyframes cpNodePulse{0%,100%{box-shadow:0 0 0 3px var(--hg-volt-bg, rgba(212,225,0,.14));}50%{box-shadow:0 0 0 7px var(--hg-volt-bg, rgba(212,225,0,.14));}}',
    '.cp-shortcuts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:18px 0 4px;}',
    '.cp-shortcut{min-height:40px;padding:0 8px;border:1px solid var(--line);background:transparent;color:var(--ink2);font-size:11.5px;font-weight:700;letter-spacing:.01em;white-space:nowrap;}',
    '.cp-shortcut:active{border-color:var(--hg-volt);color:var(--ink);}',
    '@media(max-width:360px){.cp-chip{font-size:9.5px;padding:0 7px;}.cp-node-text b{font-size:12px;}.cp-start{font-size:10.5px;padding:0 7px;}.cp-shortcut{font-size:10.5px;}}',
    '@media(prefers-reduced-motion:reduce){.cp-node-row.active .cp-node-emblem{animation:none;}}',
    '/* /lookup unified reference hub */',
    '.lookup-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 10px;}',
    '.lookup-head h1{margin:0;font-size:19px;font-weight:800;letter-spacing:.01em;color:var(--ink);}',
    '.lookup-head span{font-family:var(--font-mono);font-size:10px;color:var(--ink3);}',
    '.lookup-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;margin:0 0 12px;padding:3px;border:1px solid var(--line);background:var(--bg2,#ECEEE9);}',
    '.lookup-seg button{min-height:42px;padding:0 4px;border:1px solid transparent;background:transparent;color:var(--ink2);font-size:12px;font-weight:700;letter-spacing:.01em;}',
    '.lookup-seg button.on{background:var(--card);color:var(--ink);font-weight:800;border-color:var(--line);box-shadow:0 1px 3px rgba(0,0,0,0.05);}',
    '.lookup-panel{border:1px solid var(--line);background:var(--card);padding:10px;}',
    '.lookup-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin:0 0 8px;}',
    '.lookup-toolbar .chip,.lookup-toolbar .tab-chip{min-height:28px;}',
    '.lookup-search{width:100%;margin:0 0 8px;}',
    '.lookup-count{margin:0 0 8px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.02em;color:var(--ink3);}',
    '.lookup-group{margin:0 0 12px;}',
    '.lookup-group-hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 5px;padding:0 1px;font-size:10.5px;font-weight:800;color:var(--ink2);}',
    '.lookup-group-hd span{font-family:var(--font-mono);font-size:9px;font-weight:600;color:var(--ink3);}',
    '.lookup-kana-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;}',
    '.lookup-kana-cell{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:54px;padding:4px 2px;border:1px solid var(--line);background:var(--card);color:var(--ink);}',
    '.lookup-kana-cell:active{border-color:var(--hg-volt);background:var(--signal-tint);}',
    '.lookup-kana-cell .k{font-family:var(--font-jp);font-size:21px;font-weight:700;line-height:1.1;}',
    '.lookup-kana-cell .kata{font-family:var(--font-jp);font-size:14px;line-height:1.2;color:var(--ink2);}',
    '.lookup-kana-cell .r{font-family:var(--font-mono);font-size:8.5px;line-height:1.3;color:var(--ink3);letter-spacing:0;}',
    '.lookup-kana-empty{min-height:54px;border:1px dashed var(--line);background:transparent;}',
    '.lookup-kanji-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:4px;}',
    '.lookup-kanji{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:78px;padding:5px 3px;border:1px solid var(--line);background:var(--card);color:var(--ink);}',
    '.lookup-kanji:active{border-color:var(--hg-volt);background:var(--signal-tint);}',
    '.lookup-kanji b{font-family:var(--font-jp);font-size:28px;line-height:1.05;font-weight:700;}',
    '.lookup-kanji span{display:block;margin-top:3px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8.5px;line-height:1.3;color:var(--ink3);}',
    '.lookup-kanji em{display:block;font-style:normal;font-family:var(--font-mono);font-size:8px;line-height:1.3;color:var(--ink3);}',
    '.lookup-more{width:100%;margin-top:8px;}',
    '/* lesson formula + script aid */',
    '.lmc-formula{position:relative;margin:10px 0;padding:8px 11px 8px 13px;border:1px solid var(--line);border-left:3px solid var(--hg-volt);background:var(--surface-soft);}',
    '.lmc-formula span{display:block;font-family:var(--font-display);font-size:9.5px;font-weight:800;letter-spacing:.12em;color:var(--ink3);}',
    '.lmc-formula b{display:block;margin-top:3px;font-family:var(--font-jp);font-size:17px;line-height:1.5;font-weight:800;color:var(--ink);word-break:break-word;}',
    /* Monochrome slow-playback clock icon (inline SVG fallback for YQ.slowIcon). */
    '.ico-slow{display:inline-block;width:15px;height:15px;vertical-align:-0.22em;flex:none;color:inherit;pointer-events:none;}',
    '.lmc-romaji{margin-top:2px;font-family:var(--font-mono);font-size:10.5px;line-height:1.5;letter-spacing:.02em;color:var(--ink3);}',
    '.lmc-audio{margin-top:auto;}',
    '.ls-top-actions{display:flex;flex:none;align-items:center;gap:5px;}',
    '.ls-aid-btn{min-height:38px;padding:0 8px;font-size:10.5px;font-weight:800;white-space:nowrap;}',
    '/* settings visual controls */',
    '.fz-visual-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:8px;}',
    '.fz-visual-seg .seg-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-height:58px;padding:5px 3px;font-size:16px;font-weight:800;line-height:1.2;}',
    '.fz-visual-seg .seg-btn small{font-size:9px;font-weight:600;color:var(--ink3);letter-spacing:.02em;}',
    '.fz-visual-seg .seg-btn.on small{color:var(--ink2);}',
    /* Crystal-clear A- / A / A+ stack: oversized glyph on top, plain label below. */
    '.fz-visual-seg .fz-vbtn b{font-family:var(--font-display);font-size:17px;font-weight:800;line-height:1.1;letter-spacing:0;}',
    '.fz-visual-seg .fz-vbtn span{display:block;font-size:9.5px;font-weight:600;color:var(--ink3);letter-spacing:.02em;}',
    '.fz-visual-seg .fz-vbtn.on{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;}',
    '.fz-visual-seg .fz-vbtn.on b,.fz-visual-seg .fz-vbtn.on span{color:#141416;}',
    '.set-rate-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin-top:6px;}',
    '.set-rate-btn{min-height:38px;padding:0 3px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-family:var(--font-mono);font-size:11px;font-weight:700;}',
    '.set-rate-btn.on{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;font-weight:800;}',
    '.set-state{display:inline-flex;align-items:center;gap:4px;font-family:var(--font-mono);font-size:10.5px;font-weight:700;color:var(--ink3);}',
    '.set-state.on{color:var(--green);}'
  ].join('');

  // =====================================================================
  // Furigana (振假名) — shared <ruby> styling + the "小练习 / 大练习" legend
  // and the settings toggle row. Injected through the same #yq-screens-micro-style
  // node as the blocks above so no other file has to change.
  // =====================================================================
  var FURIGANA_CSS = [
    /* rt: tiny hiragana above the kanji; ruby surfaces below add the room. */
    'ruby.yq-ruby{ruby-position:over;text-align:center;vertical-align:baseline;}',
    'ruby.yq-ruby rt{font-family:var(--font-jp);font-size:.5em;font-weight:500;line-height:1.05;letter-spacing:0;color:var(--ink3);text-align:center;}',
    '.lmc-jp ruby.yq-ruby rt,.ex-jp ruby.yq-ruby rt{color:var(--ink3);}',
    '.word-card .w ruby.yq-ruby rt,.word-row .w ruby.yq-ruby rt,.lmc-word ruby.yq-ruby rt,.hg-word-chip b ruby.yq-ruby rt{font-size:.46em;color:var(--ink3);}',
    '.fz-live-ja ruby.yq-ruby rt{font-size:.48em;color:var(--ink3);}',
    '/* 小练习 vs 大练习 — one micro legend row under practice heroes */',
    '.hg-practice-kind{display:flex;align-items:flex-start;gap:6px;margin:9px 0 0;padding:7px 9px;border:1px solid var(--line);background:var(--bg, #F5F6F3);font-size:calc(10.5px * var(--fz,1));line-height:1.5;color:var(--ink3);}',
    '.hg-practice-kind b{flex:none;font-weight:800;color:var(--ink2);white-space:nowrap;}',
    '.hg-practice-kind span{min-width:0;overflow-wrap:anywhere;}',
    '.set-row.set-toggle{align-items:center;gap:10px;}',
    '.set-row.set-toggle>span:first-child b{display:block;font-size:calc(13.5px * var(--fz,1));font-weight:700;color:var(--ink);}',
    '.set-row.set-toggle>span:first-child em{display:block;margin-top:2px;font-style:normal;font-size:calc(11px * var(--fz,1));line-height:1.5;color:var(--ink3);}',
    /* Give the rt band room on surfaces that gained ruby in this pass. */
    '.lmc-jp{line-height:1.9;}',
    '.ex-jp{line-height:1.9;}',
    '.ex-row b{line-height:1.8;}',
    '.lmc-formula b{line-height:1.9;}',
    '.lmc-word{line-height:1.8;}',
    '.word-main .w{line-height:1.55;}',
    '.ks-kana.word{line-height:1.75;}',
    '.hg-word-chip b{line-height:1.8;}',
    '.word-ex span{line-height:2.05;}',
    '.pr-pattern{line-height:1.9;}',
    '.flash-word{line-height:1.6;}'
  ].join('');

  // =====================================================================
  // Zen one-screen /home + /roadmap + Stage Clear celebration styles.
  // Every new font-size obeys calc(Npx * var(--fz, 1)) so A- / A / A+
  // scaling stays clean on all three surfaces. 0px radius everywhere.
  // =====================================================================
  var ZEN_CSS = [
    '/* /home — zen one-screen start (zero scroll at 390x844 and 360x780) */',
    /* Trim the shared 78px bottom reserve to the real 68px thumb-nav height
       on /home only; the selector out-specifics app.css's :not() rule. */
    'body[data-route="/home"]:not(.immersive):not(.writing) #view{padding-bottom:calc(68px + env(safe-area-inset-bottom,0px));}',
    '.cp-zen{display:flex;flex-direction:column;justify-content:space-between;gap:12px;height:calc(100vh - 56px - 68px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));height:calc(100dvh - 56px - 68px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));min-height:0;padding:10px 18px 4px;overflow:hidden;}',
    '.cp-zen-status{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px;}',
    '.cp-zen-status-left{display:flex;align-items:center;gap:8px;min-width:0;}',
    '.cp-zen-stage{display:inline-flex;align-items:center;gap:5px;flex:none;min-height:30px;padding:0 9px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:calc(11.5px * var(--fz,1));font-weight:700;white-space:nowrap;}',
    '.cp-zen-stage b{font-family:var(--font-display);letter-spacing:.08em;}',
    '.cp-zen-stage span{color:var(--ink2);}',
    '.cp-zen-caret{font-style:normal;color:var(--ink3);font-size:calc(9px * var(--fz,1));}',
    '.cp-zen-count{flex:none;font-family:var(--font-mono);font-size:calc(10.5px * var(--fz,1));color:var(--ink3);white-space:nowrap;}',
    '.cp-zen-today{flex:none;display:inline-flex;align-items:center;min-height:30px;padding:0 10px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-family:var(--font-mono);font-size:calc(10.5px * var(--fz,1));font-weight:700;white-space:nowrap;}',
    '.cp-zen-today:active,.cp-zen-stage:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.cp-zen-focus{flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;min-height:0;}',
    '.cp-zen-card{width:100%;max-width:420px;margin:0 auto;padding:22px 18px 20px;border:1px solid var(--line);border-top:3px solid var(--hg-volt);background:var(--card);box-shadow:0 2px 10px rgba(0,0,0,0.03);text-align:center;}',
    '.cp-zen-kicker{display:block;font-family:var(--font-display);font-size:calc(11px * var(--fz,1));font-weight:700;line-height:1.5;letter-spacing:.06em;color:var(--ink3);}',
    '.cp-zen-title{margin:8px 0 6px;font-size:calc(24px * var(--fz,1));font-weight:800;line-height:1.3;color:var(--ink);overflow-wrap:anywhere;}',
    '.cp-zen-sub{margin:0;font-size:calc(13px * var(--fz,1));line-height:1.6;color:var(--ink2);}',
    '.cp-zen-rail{display:flex;align-items:flex-start;justify-content:center;margin:20px auto 0;max-width:340px;}',
    '.cp-zen-step{flex:0 0 84px;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:0;}',
    '.cp-zen-node{display:inline-flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;padding:0;border:1px solid var(--line-strong);background:var(--bg2,#ECEEE9);color:var(--ink3);font-family:var(--font-display);font-size:calc(12px * var(--fz,1));font-weight:800;line-height:1;}',
    '.cp-zen-node:active{transform:translateY(1px);}',
    '.cp-zen-node.done{border-color:#10B981;background:#10B981;color:#FFFFFF;}',
    '.cp-zen-node.current{border-color:var(--hg-volt);background:var(--hg-volt);color:#141416;box-shadow:0 0 0 3px var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.cp-zen-stepname{display:block;max-width:100%;font-size:calc(10px * var(--fz,1));font-weight:600;line-height:1.3;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.cp-zen-step.done .cp-zen-stepname{color:#10B981;}',
    '.cp-zen-step.current .cp-zen-stepname{color:var(--ink);font-weight:700;}',
    '.cp-zen-line{flex:1 1 auto;min-width:12px;height:2px;margin-top:18px;background:var(--line);}',
    '.cp-zen-line.done{background:#10B981;}',
    '.cp-zen-actions{flex:0 0 auto;display:flex;flex-direction:column;gap:10px;width:100%;max-width:420px;margin:0 auto;}',
    '.cp-zen-cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:58px;padding:0 16px;border:1px solid rgba(0,0,0,0.12);background:var(--hg-volt);color:#141416;font-size:calc(17px * var(--fz,1));font-weight:800;line-height:1.2;letter-spacing:.02em;box-shadow:0 3px 0 #8F9A00;}',
    '.cp-zen-cta:active{transform:translateY(2px);box-shadow:0 1px 0 #8F9A00;}',
    '.cp-zen-roadmap{display:flex;align-items:center;gap:8px;width:100%;min-height:46px;padding:0 14px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:calc(13.5px * var(--fz,1));font-weight:700;text-align:left;}',
    '.cp-zen-roadmap:active{border-color:var(--hg-volt);}',
    '.cp-zen-rm-count{margin-left:auto;flex:none;font-family:var(--font-mono);font-size:calc(11px * var(--fz,1));font-weight:600;color:var(--ink3);white-space:nowrap;}',
    '@media(max-width:360px){.cp-zen{padding-left:15px;padding-right:15px;}.cp-zen-step{flex-basis:76px;}.cp-zen-card{padding:18px 14px 16px;}.cp-zen-count{font-size:calc(9.5px * var(--fz,1));}}',
    '@media(max-height:700px){.cp-zen-card{padding:16px 16px 14px;}.cp-zen-rail{margin-top:14px;}.cp-zen-title{margin:6px 0 4px;}}',
    '/* /roadmap — full vertical campaign map with sticky back bar */',
    '.cp-rm-top{position:sticky;top:calc(50px + env(safe-area-inset-top,0px));z-index:22;display:flex;align-items:center;gap:10px;margin:-16px -18px 12px;padding:9px 18px;background:var(--bg);border-bottom:1px solid var(--line);}',
    '.cp-rm-back{flex:none;display:inline-flex;align-items:center;min-height:34px;padding:0 10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-size:calc(12px * var(--fz,1));font-weight:700;white-space:nowrap;}',
    '.cp-rm-back:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.cp-rm-title{flex:none;font-size:calc(14px * var(--fz,1));font-weight:800;color:var(--ink);white-space:nowrap;}',
    '.cp-rm-count{flex:1 1 auto;min-width:0;text-align:right;font-family:var(--font-mono);font-size:calc(10px * var(--fz,1));color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.cp-roadmap .cp-header{position:static;}',
    '/* Stage Clear & node link-up celebration overlay */',
    '#cp-clear-overlay{position:fixed;top:0;right:0;bottom:0;left:0;inset:0;z-index:950;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(17,17,19,0.45);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);}',
    '.cp-cl-card{position:relative;width:100%;max-width:360px;padding:22px 18px 18px;border:1px solid var(--line);border-top:3px solid var(--hg-volt);background:var(--card);box-shadow:0 14px 44px rgba(0,0,0,0.22);animation:cpClCardIn .3s cubic-bezier(.22,1,.36,1);}',
    '.cp-cl-x{position:absolute;top:8px;right:8px;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:1px solid transparent;background:transparent;color:var(--ink3);font-size:calc(13px * var(--fz,1));line-height:1;}',
    '.cp-cl-x:active{border-color:var(--line);color:var(--ink);}',
    '.cp-cl-kicker{display:block;font-family:var(--font-display);font-size:calc(10.5px * var(--fz,1));font-weight:800;letter-spacing:.14em;color:var(--ink3);}',
    '.cp-cl-title{margin:8px 0 12px;font-size:calc(20px * var(--fz,1));font-weight:800;line-height:1.35;color:var(--ink);}',
    '.cp-cl-reward{display:flex;align-items:center;gap:10px;margin:0 0 18px;}',
    '.cp-cl-xp{display:inline-flex;align-items:center;flex:none;padding:4px 10px;border:1px solid rgba(0,0,0,0.12);background:var(--hg-volt);color:#141416;font-family:var(--font-display);font-size:calc(13px * var(--fz,1));font-weight:800;letter-spacing:.04em;animation:cpClXpPop .5s cubic-bezier(.34,1.56,.64,1) .15s backwards;}',
    '.cp-cl-progress{font-family:var(--font-mono);font-size:calc(11px * var(--fz,1));color:var(--ink2);}',
    '.cp-cl-path{display:flex;align-items:flex-start;margin:0 0 6px;}',
    '.cp-cl-step{flex:0 0 86px;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:0;}',
    '.cp-cl-node{display:inline-flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;border:1px solid var(--line-strong);background:var(--bg2,#ECEEE9);color:var(--ink3);font-family:var(--font-display);font-size:calc(14px * var(--fz,1));font-weight:800;line-height:1;}',
    '.cp-cl-node.is-done{border-color:#10B981;background:#10B981;color:#FFFFFF;}',
    '.cp-cl-node.is-current{border-color:var(--hg-volt);background:var(--hg-volt);color:#141416;}',
    '.cp-cl-node.is-locked{opacity:.66;}',
    '.cp-cl-node.is-cleared{border-color:#10B981;background:#10B981;color:#FFFFFF;animation:cpClPop .45s cubic-bezier(.34,1.56,.64,1);box-shadow:0 0 0 4px rgba(16,185,129,0.18),0 0 16px rgba(16,185,129,0.4);}',
    '.cp-cl-node.is-unlocked{border-color:var(--hg-volt);background:var(--hg-volt);color:#141416;opacity:1;animation:cpClPop .45s cubic-bezier(.34,1.56,.64,1),cpClHalo 1.8s ease-in-out .45s infinite;}',
    '.cp-cl-name{display:block;max-width:100%;font-size:calc(10px * var(--fz,1));font-weight:600;line-height:1.3;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.cp-cl-line{flex:1 1 auto;min-width:10px;height:2px;margin-top:21px;background:var(--line);overflow:hidden;}',
    '.cp-cl-fill{display:block;width:0;height:100%;background:#10B981;transition:width 520ms cubic-bezier(.22,1,.36,1);}',
    '.cp-cl-line.is-done .cp-cl-fill{width:100%;}',
    '.cp-cl-line.is-linking .cp-cl-fill{width:100%;background:linear-gradient(90deg,#10B981,var(--hg-volt));box-shadow:0 0 8px var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.cp-cl-nextunit{display:flex;flex-direction:column;gap:3px;margin:12px 0 0;padding:9px 12px;border:1px solid var(--line);border-left:3px solid var(--line-strong);background:var(--surface-soft);opacity:.55;transition:opacity .3s ease,border-color .3s ease;}',
    '.cp-cl-nextunit.is-unlocked{opacity:1;border-left-color:var(--hg-volt);animation:cpClPop .45s cubic-bezier(.34,1.56,.64,1);}',
    '.cp-cl-nu-kicker{font-family:var(--font-display);font-size:calc(9.5px * var(--fz,1));font-weight:700;letter-spacing:.1em;color:var(--ink3);}',
    '.cp-cl-nextunit b{font-size:calc(12.5px * var(--fz,1));font-weight:700;line-height:1.4;color:var(--ink);}',
    '.cp-cl-actions{margin-top:18px;}',
    '.cp-cl-cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:54px;padding:0 14px;border:1px solid rgba(0,0,0,0.12);background:var(--hg-volt);color:#141416;font-size:calc(15px * var(--fz,1));font-weight:800;line-height:1.25;box-shadow:0 3px 0 #8F9A00;}',
    '.cp-cl-cta:active{transform:translateY(2px);box-shadow:0 1px 0 #8F9A00;}',
    '.cp-cl-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;}',
    '.cp-cl-sub{display:flex;align-items:center;justify-content:center;min-height:44px;padding:0 8px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:calc(12.5px * var(--fz,1));font-weight:700;}',
    '.cp-cl-sub:active{border-color:var(--hg-volt);color:var(--ink);}',
    '@keyframes cpClCardIn{from{opacity:0;transform:translateY(14px) scale(.97);}to{opacity:1;transform:none;}}',
    '@keyframes cpClPop{0%{transform:scale(1);}45%{transform:scale(1.22);}100%{transform:scale(1);}}',
    '@keyframes cpClXpPop{0%{opacity:0;transform:scale(.6);}60%{opacity:1;transform:scale(1.12);}100%{transform:scale(1);}}',
    '@keyframes cpClHalo{0%,100%{box-shadow:0 0 0 3px var(--hg-volt-bg,rgba(212,225,0,.14));}50%{box-shadow:0 0 0 9px var(--hg-volt-bg,rgba(212,225,0,.14));}}',
    '@media(prefers-reduced-motion:reduce){.cp-cl-card,.cp-cl-xp,.cp-cl-node.is-cleared,.cp-cl-node.is-unlocked,.cp-cl-nextunit.is-unlocked{animation:none;}.cp-cl-fill{transition:none;}}',
    '/* settings — live font-size preview */',
    '.fz-live-preview{margin-top:10px;padding:10px 12px;border:1px dashed var(--line-strong);background:var(--surface-soft);}',
    '.fz-live-kicker{display:block;font-family:var(--font-display);font-size:calc(9.5px * var(--fz,1));font-weight:700;letter-spacing:.12em;color:var(--ink3);}',
    '.fz-live-ja{margin:6px 0 2px;font-family:var(--font-jp);font-size:calc(15px * var(--fz,1));line-height:1.6;color:var(--ink);}',
    '.fz-live-zh{margin:0;font-size:calc(15px * var(--fz,1));line-height:1.6;color:var(--ink2);}',
    '/* 5-stage learning flow + stats + settings skin/voice + shinbiao tips */',
    '.cp-stagebar{display:flex;align-items:center;gap:6px;width:100%;max-width:420px;margin:8px auto 0;padding:3px 5px;border:1px solid var(--line);border-radius:999px;background:var(--card);font-size:calc(10.5px * var(--fz,1));cursor:pointer;}',
    '.cp-stagebar-items{display:flex;flex:1 1 auto;align-items:center;gap:4px;}',
    '.cp-stagebar-item{flex:1 1 0;text-align:center;padding:3px 2px;border-radius:999px;color:var(--ink3);font-weight:700;white-space:nowrap;}',
    '.cp-stagebar-item.on{background:var(--hg-volt);color:#141416;}',
    '.cp-stagebar-item.done{color:var(--green);}',
    '.cp-stagebar-pct{flex:none;display:inline-flex;align-items:center;gap:3px;margin-left:auto;padding:2px 8px;border:1px solid var(--line);border-radius:999px;background:var(--surface-soft);color:var(--ink);font-family:var(--font-mono);font-size:calc(10px * var(--fz,1));font-weight:700;}',
    '.lmc-shinbiao{display:inline-block;margin:6px 0 0;padding:3px 8px;border-radius:999px;background:var(--surface-soft);color:var(--gold);font-family:var(--font-display);font-size:calc(10px * var(--fz,1));font-weight:800;letter-spacing:.04em;}',
    '.lmc-guide-tip{margin:10px 0 0;padding:10px 12px;border-left:3px solid var(--hg-volt);background:var(--surface-soft);color:var(--ink2);font-size:calc(13px * var(--fz,1));line-height:1.5;}',
    '.cp-unit-shinbiao{display:block;margin:0;padding:6px 11px 0;font-size:calc(10px * var(--fz,1));font-weight:700;color:var(--gold);}',
    '.cp-unit-tip{margin:0;padding:6px 11px 10px;font-size:calc(12px * var(--fz,1));line-height:1.5;color:var(--ink2);}',
    '.cp-zen-shinbiao{display:block;font-size:calc(10px * var(--fz,1));font-weight:800;color:var(--gold);margin-top:8px;}',
    '.cp-zen-guide{display:block;font-size:calc(12px * var(--fz,1));line-height:1.5;color:var(--ink2);margin-top:6px;padding:0 8px;}',
    '.stats-page{max-width:560px;margin:0 auto;}',
    '.stats-topbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 0;border-bottom:1px solid var(--line);margin-bottom:14px;}',
    '.stats-back{flex:none;display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:calc(13px * var(--fz,1));font-weight:700;border-radius:8px;}',
    '.stats-back:active{border-color:var(--hg-volt);}',
    '.stats-top-title{flex:1 1 auto;font-size:calc(16px * var(--fz,1));font-weight:800;text-align:center;}',
    '.stats-streak{flex:none;font-family:var(--font-mono);font-size:calc(12px * var(--fz,1));font-weight:700;color:var(--gold);}',
    '.stats-hero{padding:14px 0 18px;}',
    '.stats-hero-title{font-size:calc(22px * var(--fz,1));font-weight:800;line-height:1.3;}',
    '.stats-hero-msg{font-size:calc(14px * var(--fz,1));line-height:1.6;color:var(--ink2);margin-top:8px;}',
    '.stats-progress{height:10px;background:var(--line);border-radius:5px;overflow:hidden;margin-top:12px;}',
    '.stats-progress i{display:block;height:100%;background:var(--hg-volt);border-radius:5px;}',
    '.stats-section{margin-top:16px;}',
    '.stats-section-title{font-size:calc(15px * var(--fz,1));font-weight:800;margin-bottom:10px;}',
    '.stats-pillars{display:flex;flex-direction:column;gap:10px;}',
    '.stats-pillar{display:flex;align-items:center;gap:10px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card);}',
    '.stats-pillar-icon{flex:none;width:40px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:var(--surface-soft);color:var(--ink);}',
    '.stats-pillar-main{flex:1 1 auto;min-width:0;}',
    '.stats-pillar-title{font-weight:800;font-size:calc(14px * var(--fz,1));}',
    '.stats-pillar-sub{font-size:calc(11px * var(--fz,1));color:var(--ink3);margin-top:2px;}',
    '.stats-pillar-bar{height:6px;background:var(--line);border-radius:3px;overflow:hidden;margin-top:6px;}',
    '.stats-pillar-bar i{display:block;height:100%;background:var(--hg-volt);border-radius:3px;}',
    '.stats-pillar-cta{flex:none;white-space:nowrap;font-size:calc(12px * var(--fz,1));font-weight:700;color:var(--ink);padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-soft);}',
    '.stats-streak-card{margin-top:16px;}',
    '.skin-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px;}',
    '.skin-card{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border:1px solid var(--line);border-radius:12px;background:var(--card);cursor:pointer;}',
    '.skin-card.on{border-color:var(--hg-volt);box-shadow:0 0 0 1px var(--hg-volt);}',
    '.skin-swatches{display:flex;justify-content:center;gap:4px;}',
    '.skin-dot{width:16px;height:16px;border-radius:50%;border:1px solid rgba(0,0,0,0.1);}',
    '.skin-name{font-size:calc(13px * var(--fz,1));font-weight:700;}',
    '.skin-tag{font-size:calc(10px * var(--fz,1));color:var(--ink3);}',
    '.voice-list{display:flex;flex-direction:column;gap:6px;margin-top:10px;}',
    '.voice-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);cursor:pointer;}',
    '.voice-row.on{border-color:var(--hg-volt);box-shadow:0 0 0 1px var(--hg-volt);}',
    '.voice-row-main{display:flex;align-items:center;gap:8px;font-size:calc(14px * var(--fz,1));font-weight:700;color:var(--ink);}',
    '.voice-preview{display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-soft);color:var(--ink);font-size:calc(12px * var(--fz,1));font-weight:700;}',
    '.voice-preview:active{border-color:var(--hg-volt);}',
    '.voice-note{font-size:calc(12px * var(--fz,1));line-height:1.5;color:var(--ink3);margin-top:10px;}'
  ].join('');

  function ensureScreensMicroStyles() {
    if (!global.document || !global.document.head) return;
    if (global.document.getElementById('yq-screens-micro-style')) return;
    var style = global.document.createElement('style');
    style.id = 'yq-screens-micro-style';
    style.type = 'text/css';
    style.appendChild(global.document.createTextNode(MICRO_CSS + '\n' + HOME_FOCUS_CSS + '\n' + YQ40_CSS + '\n' + ZEN_CSS + '\n' + FURIGANA_CSS));
    global.document.head.appendChild(style);
  }


  var STREAK_FREEZE_KEY = 'yq_streak_freeze_week';

  function microPad2(n) { return (n < 10 ? '0' : '') + n; }

  function microDateKey(d) {
    return d.getFullYear() + '-' + microPad2(d.getMonth() + 1) + '-' + microPad2(d.getDate());
  }

  function microWeekInfo() {
    var now = new Date();
    var today = microDateKey(now);
    var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var day = monday.getDay();
    monday.setDate(monday.getDate() + (day === 0 ? -6 : 1 - day));
    var missed = 0;
    for (var i = 0; i < 7; i++) {
      var d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      var key = microDateKey(d);
      if (key === today) break;
      if (!(state.stats && state.stats.days && state.stats.days[key] > 0)) missed++;
    }
    return { week: microDateKey(monday), missed: missed, today: today };
  }

  function readDailyGoalMin() { return YQ.Coach.prefs().minutes; }
  function readStreakFreeze() {
    try {
      var raw = localStorage.getItem(STREAK_FREEZE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function writeStreakFreeze(obj) {
    try { localStorage.setItem(STREAK_FREEZE_KEY, JSON.stringify(obj)); } catch (e) { /* storage full */ }
  }

  // A single missed day in the current Mon–Sun week is automatically frozen.
  // The previous streak is snapshotted before core can reset it to 1.
  function syncStreakFreeze() {
    var info = microWeekInfo();
    var stored = readStreakFreeze();
    var changed = false;
    if (!stored || stored.week !== info.week) {
      stored = { week: info.week, protected: false, prevStreak: 0, missed: info.missed };
      changed = true;
    }
    if (!stored.protected && info.missed <= 1) {
      var current = YQ.streak();
      if (current > (Number(stored.prevStreak) || 0)) {
        stored.prevStreak = current;
        changed = true;
      }
    }
    if (!stored.protected && info.missed === 1 &&
        (YQ.streak() > 0 || (Number(stored.prevStreak) || 0) > 0)) {
      stored.protected = true;
      stored.prevStreak = Math.max(YQ.streak(), Number(stored.prevStreak) || 0);
      stored.missed = info.missed;
      changed = true;
    }
    if (stored.protected) {
      var prev = Number(stored.prevStreak) || 0;
      if (YQ.streak() > prev) { stored.prevStreak = YQ.streak(); changed = true; }
      if (stored.missed !== info.missed) { stored.missed = info.missed; changed = true; }
    }
    if (changed) writeStreakFreeze(stored);
    return stored;
  }

  function displayStreak() {
    var freeze = syncStreakFreeze();
    var value = YQ.streak();
    if (freeze && freeze.protected) {
      var prev = Number(freeze.prevStreak) || 0;
      if (prev > value) value = prev;
    }
    return value;
  }

  function countKeys(obj) {
    if (!obj || typeof obj !== 'object') return 0;
    return Object.keys(obj).length;
  }

  function fiveStageFlowHtml(stats) {
    var labels = ['五十音', '单词', '语法', '练习', '巩固'];
    var items = '';
    for (var i = 0; i < labels.length; i++) {
      var cls = '';
      if (i === stats.currentPillar) cls = 'on';
      else if (i < stats.currentPillar) cls = 'done';
      items += '<span class="cp-stagebar-item ' + cls + '">' + esc(labels[i]) + '</span>';
    }
    return '<button type="button" class="cp-stagebar" data-act="goto" data-to="/stats">' +
      '<span class="cp-stagebar-items">' + items + '</span>' +
      '<span class="cp-stagebar-pct">' + stats.overallPct + '% ›</span>' +
      '</button>';
  }

  function computeMasteryStats() {
    var kanaMastered = state.kana && state.kana.mastered ? countKeys(state.kana.mastered) : 0;
    var kanaWritten = state.kana && state.kana.written ? countKeys(state.kana.written) : 0;
    var kanaDone = Math.max(kanaMastered, kanaWritten);
    var kanaTotal = 104;

    var wordsDone = state.words && state.words.known ? countKeys(state.words.known) : 0;

    var lessonsDone = 0;
    var lessonKeys = state.lessons ? Object.keys(state.lessons) : [];
    for (var i = 0; i < lessonKeys.length; i++) if (state.lessons[lessonKeys[i]]) lessonsDone++;
    var lessonsTotal = 30;

    var answered = state.stats && state.stats.answered ? state.stats.answered : 0;
    var correct = state.stats && state.stats.correct ? state.stats.correct : 0;
    var quizTotal = answered;
    var quizAcc = answered ? Math.round((correct / answered) * 100) : 0;

    var reviewDone = 0;
    var srsMature = 0;
    var engine = global.YQ_SRS;
    if (engine && typeof engine.dueToday === 'function') {
      try { reviewDone = engine.dueToday() || 0; } catch (e) {}
    }
    if (engine && typeof engine.matureCount === 'function') {
      try { srsMature = engine.matureCount() || 0; } catch (e) {}
    } else if (state.srs && state.srs.cards) {
      var cards = state.srs.cards;
      var ckeys = Object.keys(cards);
      for (var j = 0; j < ckeys.length; j++) {
        var c = cards[ckeys[j]];
        if (c && c.level >= 4) srsMature++;
      }
    }

    var currentPillar = 0;
    var routeName = '';
    try {
      var cur = YQ.current ? YQ.current() : null;
      if (cur && cur.name) routeName = cur.name;
    } catch (e) {}

    if (kanaDone >= 46) currentPillar = 1;

    if (/review/.test(routeName)) {
      currentPillar = 4;
    } else {
      try {
        var dueNow = 0;
        if (engine && typeof engine.dueCount === 'function') {
          try { dueNow = engine.dueCount() || 0; } catch (e) {}
        }
        if (dueNow > 0) {
          currentPillar = 4;
        } else {
          var stage = currentCampaignStage();
          var units = buildCampaignUnits(stage);
          var uidx = campaignActiveUnitIndex(units);
          if (uidx >= 0) {
            var un = units[uidx];
            for (var n = 0; n < un.nodes.length; n++) {
              var node = un.nodes[n];
              if (!node.done) {
                if (node.kind === 'kana') { currentPillar = 0; break; }
                if (node.kind === 'words' || node.kind === 'flick') { currentPillar = 1; break; }
                if (node.kind === 'lesson') { currentPillar = 2; break; }
                if (node.kind === 'quiz') { currentPillar = 3; break; }
              }
            }
          }
        }
      } catch (e2) {}
    }

    var p1 = Math.min(1, kanaDone / kanaTotal);
    var p2 = Math.min(1, wordsDone / 300);
    var p3 = lessonsDone / lessonsTotal;
    var p4 = Math.min(1, quizTotal / 200);
    var p5 = Math.min(1, (srsMature + reviewDone) / 100);
    var overallPct = Math.min(100, Math.round((p1 * 0.2 + p2 * 0.2 + p3 * 0.25 + p4 * 0.2 + p5 * 0.15) * 100));

    return {
      kanaDone: kanaDone, kanaTotal: kanaTotal,
      wordsDone: wordsDone,
      lessonsDone: lessonsDone, lessonsTotal: lessonsTotal,
      quizTotal: quizTotal, quizAcc: quizAcc,
      reviewDone: reviewDone, srsMature: srsMature,
      currentPillar: currentPillar,
      overallPct: overallPct
    };
  }

  var STEP_EST_MIN = {
    'lesson': 3,
    'words': 2,
    'quiz': 3,
    'review': 2,
    's0-kana': 3,
    's0-words': 2,
    's0-sentences': 2
  };

  function stepEstMinutes(step) {
    if (!step) return 3;
    var key = String(step.id || '');
    if (STEP_EST_MIN[key] != null) return STEP_EST_MIN[key];
    var kind = String(step.kind || '');
    if (STEP_EST_MIN[kind] != null) return STEP_EST_MIN[kind];
    if (key.indexOf('kana') >= 0) return 3;
    if (key.indexOf('word') >= 0) return 2;
    if (key.indexOf('quiz') >= 0 || key.indexOf('grammar') >= 0) return 3;
    if (key.indexOf('review') >= 0) return 2;
    return 3;
  }

  function dailyGoalStrip(plan) {
    var goalMin = readDailyGoalMin();
    var freeze = syncStreakFreeze();
    var streak = freeze && freeze.protected
      ? Math.max(YQ.streak(), Number(freeze.prevStreak) || 0)
      : YQ.streak();
    var steps = (plan && plan.steps) || [];
    var remaining = 0;
    for (var i = 0; i < steps.length; i++) if (!steps[i].done) remaining += stepEstMinutes(steps[i]);
    var protectedNow = !!(freeze && freeze.protected && freeze.missed === 1);
    var badge = '🛡️ 断签保护已开启' + (protectedNow ? ' · 🛡️ 已自动保护连胜' : '');
    var note = protectedNow
      ? '本周漏签 1 天，已用保护卡兜住，连胜继续累积。'
      : (freeze && freeze.protected
        ? '本周保护已使用，继续完成今日任务稳住连胜。'
        : '本周未使用保护卡 · 漏签 1 天自动兜底。');
    var pills = '<button class="hg-goal-pill" data-act="opEdit">调整学习计划</button>';
    return '<div class="hg-goal-strip" data-guide="daily-goal-strip">' +
      '<div class="hg-goal-head">' +
        '<div><b>今日轻量目标</b><span>连续 ' + streak + ' 天 · ' + note + '</span></div>' +
        '<span class="hg-freeze-badge' + (protectedNow ? ' on' : '') + '">' + badge + '</span>' +
      '</div>' +
      '<div class="hg-goal-pills" role="group" aria-label="每日学习时长目标">' + pills + '</div>' +
      '<div class="hg-goal-meta"><span>今日剩余 ' + (remaining > 0 ? ('约 ' + remaining + ' 分钟') : '已清空') +
        '</span><span>目标 ' + goalMin + ' 分钟</span></div>' +
    '</div>';
  }

  // Pick fresh grammar questions, prioritising this week's wrong answers and
  // questions the user has never met in a recorded session.
  function microGrammarQuestions(level, count) {
    count = count || 5;
    var pool = D.questionsOfLevel(level);
    var wrongIds = {}, seenIds = {};
    (state.wrong || []).forEach(function (w) {
      if (w && w.id != null) wrongIds[String(w.id)] = 1;
    });
    (state.history || []).forEach(function (h) {
      (h.qids || []).forEach(function (id) {
        if (id != null) seenIds[String(id)] = 1;
      });
    });
    var weak = [], fresh = [], rest = [];
    pool.forEach(function (q) {
      if (!q || q.i == null) return;
      var key = String(q.i);
      if (wrongIds[key]) weak.push(q);
      else if (!seenIds[key]) fresh.push(q);
      else rest.push(q);
    });
    var out = YQ.sample(weak, count);
    if (out.length < count) out = out.concat(YQ.sample(fresh, count - out.length));
    if (out.length < count) out = out.concat(YQ.sample(rest, count - out.length));
    return out.slice(0, count);
  }

  // =====================================================================
  // 小练习 / 大练习 — strict syllabus gating for every grammar session.
  //   micro (小练习 · 随堂巩固): lesson / unit 5-question checks.
  //         levelRank(q.l) <= levelRank(lessonLevel) — at or below the lesson,
  //         never above — and no 'star' / 'order' item types.
  //   big   (大练习 · 综合实战): stage tests, mock exams, custom sets.
  //         levelRank(q.l) <= levelRank(targetLevel) — never a higher JLPT
  //         level than the target; with practiceKind 'big' and no target
  //         level the full bank is allowed (an explicitly mixed set).
  // Unknown / unlabelled questions are dropped instead of leaking through.
  // =====================================================================
  var LEVEL_RANK = { S0: 0, N5: 1, N4: 2, N3: 3, N2: 4, N1: 5 };

  function levelRank(level) {
    var key = String(level == null ? '' : level).toUpperCase();
    return LEVEL_RANK.hasOwnProperty(key) ? LEVEL_RANK[key] : -1;
  }

  function isMicroSafeQuestion(q) {
    return !!q && q.t !== 'star' && q.t !== 'order';
  }

  function gateQuizQuestions(list, practiceKind, level) {
    var targetRank = levelRank(level);
    var strictMicro = practiceKind === 'micro';
    if (strictMicro && targetRank < 0) return [];
    var seen = {};
    var out = [];
    (list || []).forEach(function (q) {
      if (!q || q.i == null || seen[String(q.i)]) return;
      if (!global.YQ_QUIZ.withinLevel(q, level) || (strictMicro && !isMicroSafeQuestion(q))) return;
      seen[String(q.i)] = 1;
      out.push(q);
    });
    return out;
  }

  function buildQuizFromGrammarsSafe(ids, min, max, practiceKind, level) {
    var built = [];
    try { built = D.buildQuizFromGrammars(ids, min, max) || []; } catch (e) { built = []; }
    return gateQuizQuestions(built, practiceKind, level);
  }


  var BIG_PRACTICE_LABEL = '大练习 · 综合实战（含单词排序）';
  var MICRO_PRACTICE_LABEL = '小练习 · 随堂巩固';

  function kanaLearnedStats(allKana) {
    var set = learnedKanaSet();
    var hira = 0, kata = 0;
    (allKana || []).forEach(function (p) {
      if (hasKana(set, p.hira)) hira++;
      if (hasKana(set, p.kata)) kata++;
    });
    return { hira: hira, kata: kata, done: hira + kata, total: (allKana || []).length * 2 };
  }

  function kanaNextGroup(allKana, limit) {
    var set = learnedKanaSet();
    var fresh = [], partial = [];
    (allKana || []).forEach(function (p) {
      var h = hasKana(set, p.hira);
      var k = hasKana(set, p.kata);
      if (!h && !k) fresh.push(p);
      else if (!h || !k) partial.push(p);
    });
    var list = fresh.concat(partial);
    if (!list.length) list = (allKana || []).slice();
    return list.slice(0, limit || 5);
  }

  function practiceMicroLevelValue() {
    if (/^N[1-5]$/.test(practiceMicroLevel)) return practiceMicroLevel;
    var info = currentStageInfo();
    var level = info && info.stage;
    if (!/^N[1-5]$/.test(level)) level = 'N5';
    return level;
  }

  function microWordLevelValue() {
    var info = activeStageInfo();
    var level = info && info.stage;
    if (level === 'S0') level = 'N5';
    if (!/^N[1-5]$/.test(level)) {
      level = state.settings.wordLevel || 'ALL';
      if (level !== 'ALL' && !/^N[1-5]$/.test(level)) level = 'ALL';
    }
    return level;
  }

  function isWordKnown(v) {
    if (!v || !v.w) return false;
    var key = v.w + '|' + (v.r || '');
    return !!(state.words.known && (state.words.known[key] || state.words.known[v.w]));
  }

  function microWordPool(level) {
    var pool = D.vocabOfLevel(level === 'ALL' ? 'ALL' : level);
    var unknown = [], known = [];
    pool.forEach(function (v) {
      if (!v || !v.w) return;
      if (isWordKnown(v)) known.push(v);
      else unknown.push(v);
    });
    return unknown.concat(known);
  }

  function pickMicroWords(level, count) {
    count = count || 5;
    var pool = microWordPool(level);
    var unknown = [], known = [];
    pool.forEach(function (v) {
      if (isWordKnown(v)) known.push(v);
      else unknown.push(v);
    });
    var out = YQ.sample(unknown, count);
    if (out.length < count) out = out.concat(YQ.sample(known, count - out.length));
    return out.slice(0, count);
  }

  // =====================================================================
  // 今日系统学习计划计算器（课程 1 节 + 今日 10 词 + 语法 5 题 + 遗忘复习）
  // =====================================================================
  var DAILY_LOG_KEY = 'yq_daily_done_v1';
  function loadDailyLog() {
    try {
      var obj = JSON.parse(localStorage.getItem(DAILY_LOG_KEY) || '{}') || {};
      if (obj.day !== YQ.todayKey()) return { day: YQ.todayKey(), words: false, quiz: false, sentences: false };
      return obj;
    } catch (e) {
      return { day: YQ.todayKey(), words: false, quiz: false, sentences: false };
    }
  }
  function markDailyFlag(field) {
    var log = loadDailyLog();
    log[field] = true;
    log.day = YQ.todayKey();
    try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(log)); } catch (e) {}
  }
  function toggleDailyFlag(field) {
    var log = loadDailyLog();
    log[field] = !log[field];
    log.day = YQ.todayKey();
    try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(log)); } catch (e) {}
    return !!log[field];
  }

  function buildDailyPlan() {
    var stage = activeStageInfo().stage;
    var level = stage === 'S0' ? 'N5' : stage;
    var nextLesson = nextStageLesson(stage);
    var allLessonsDone = !nextLesson;

    var pool = D.vocabOfLevel(level);
    var unlearned = pool.filter(function (v) { return !state.words.known[v.w]; });
    var dailyWords = (unlearned.length ? unlearned : pool).slice(0, 10);

    var due = 0, srsToday = 0;
    if (global.YQ_SRS && typeof global.YQ_SRS.getSummary === 'function') {
      try {
        var sum = global.YQ_SRS.getSummary();
        due = sum.dueCount || 0;
        srsToday = sum.todayCount || 0;
      } catch (e) {}
    }

    var log = loadDailyLog();
    var lessonDone = allLessonsDone;
    var wordsDone = !!log.words || (dailyWords.length > 0 && dailyWords.every(function (v) { return !!state.words.known[v.w]; }));
    var quizDone = !!log.quiz || YQ.todayCount() >= 5;
    var reviewDone = due === 0 && srsToday > 0;

    var doneCount = (lessonDone ? 1 : 0) + (wordsDone ? 1 : 0) + (quizDone ? 1 : 0) + (reviewDone ? 1 : 0);
    return {
      level: level,
      lesson: nextLesson,
      lessonDone: lessonDone,
      words: dailyWords,
      wordsDone: wordsDone,
      quizDone: quizDone,
      due: due,
      srsToday: srsToday,
      reviewDone: reviewDone,
      doneCount: doneCount
    };
  }

  // =====================================================================
  // Stage-Adaptive Today's Plan (S0: 3 calm steps / N5-N1: 4 steps)
  // =====================================================================
  var S0_ROWS = [
    { label: 'あ行', hira: 'あいうえお', kata: 'アイウエオ' },
    { label: 'か行', hira: 'かきくけこ', kata: 'カキクケコ' },
    { label: 'さ行', hira: 'さしすせそ', kata: 'サシスセソ' },
    { label: 'た行', hira: 'たちつてと', kata: 'タチツテト' },
    { label: 'な行', hira: 'なにぬねの', kata: 'ナニヌネノ' },
    { label: 'は行', hira: 'はひふへほ', kata: 'ハヒフヘホ' },
    { label: 'ま行', hira: 'まみむめも', kata: 'マミムメモ' },
    { label: 'や行', hira: 'やゆよ', kata: 'ヤユヨ' },
    { label: 'ら行', hira: 'らりるれろ', kata: 'ラリルレロ' },
    { label: 'わ行', hira: 'わをん', kata: 'ワヲン' }
  ];

  var S0_SENTENCES = [
    { ja: 'おはよう。', hira: 'おはよう。', zh: '早上好' },
    { ja: 'ありがとう。', hira: 'ありがとう。', zh: '谢谢' },
    { ja: 'わたしは がくせい です。', hira: 'わたしは がくせい です。', zh: '我是学生。' }
  ];

  var STAGE_PLAN_CSS = [
    '.stage-plan-card{margin-top:12px;padding:12px 12px 13px;}',
    '.stage-plan-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:9px;}',
    '.stage-plan-kicker{display:block;font-family:var(--font-display);font-size:11.5px;font-weight:700;letter-spacing:.14em;color:var(--ink3);}',
    '.stage-plan-head h2{margin:3px 0 0;font-size:18px;font-weight:700;letter-spacing:.03em;color:var(--ink);}',
    '.stage-plan-meta{flex:none;font-family:var(--font-mono);font-size:12px;line-height:1.5;color:var(--ink3);text-align:right;}',
    '.daily-stage-banner{display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:10px;padding:9px 10px;background:var(--surface-soft);border:1px solid var(--line);border-left:3px solid var(--signal);margin-bottom:10px;}',
    '.daily-stage-banner b{display:block;font-size:13.5px;font-weight:700;letter-spacing:.02em;color:var(--ink);}',
    '.daily-stage-banner div > span{display:block;margin-top:2px;font-size:12.5px;line-height:1.55;color:var(--ink3);}',
    '.daily-stage-banner .daily-stage-count{flex:none;font-family:var(--font-display);font-size:16px;font-weight:700;letter-spacing:.02em;color:var(--ink);}',
    '.stage-steps{display:flex;flex-direction:column;gap:7px;}',
    '.stage-step{display:grid;grid-template-columns:26px minmax(0,1fr);gap:8px;padding:10px 9px;border:1px solid var(--line);background:var(--card);}',
    '.stage-step.next{border-color:var(--signal-border);border-left:3px solid var(--signal);background:var(--signal-tint);}',
    '.stage-step.done{border-left:3px solid var(--green);background:var(--green-bg);}',
    '.stage-step.locked{opacity:.66;background:var(--surface-soft);}',
    '.stage-step-no{font-family:var(--font-display);font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--ink3);line-height:1.6;}',
    '.stage-step.next .stage-step-no{color:var(--gold);}',
    '.stage-step-main{min-width:0;}',
    '.stage-step-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;}',
    '.stage-step-top b{font-size:13px;font-weight:700;line-height:1.35;letter-spacing:.02em;color:var(--ink);}',
    '.stage-step-top .badge{flex:none;margin-top:1px;}',
    '.stage-step-main p{margin:3px 0 0;font-size:10.5px;line-height:1.55;color:var(--ink3);}',
    '.stage-step-main .btn{margin-top:7px;}',
    '.stage-lock-hint{margin-top:6px;padding:6px 8px;background:var(--surface-soft);border:1px dashed var(--line-strong);font-size:10.5px;line-height:1.5;color:var(--ink3);}',
    '.stage-word-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;}',
    '.stage-word-chip{padding:4px 7px;}',
    '.stage-word-chip b{font-size:13px;}',
    '.stage-word-chip span{font-size:10px;}',
    '.stage-sent-list{display:flex;flex-direction:column;gap:7px;margin-top:7px;}',
    '.stage-sent{padding:8px 9px;border:1px solid var(--line);background:var(--card);}',
    '.stage-sent-head{display:flex;align-items:baseline;gap:7px;margin-bottom:5px;}',
    '.stage-sent-no{font-family:var(--font-display);font-size:9px;font-weight:700;letter-spacing:.08em;color:var(--gold);}',
    '.stage-sent-zh{font-size:10.5px;color:var(--ink3);}',
    '.stage-sent .kara-box{margin:0;padding:6px 8px;font-size:14px;line-height:1.7;}',
    '.stage-sent-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px;}',
    '.stage-sent-actions .mini-speak{flex:none;}',
    '.stage-slow{padding:5px 7px!important;font-size:9.5px!important;white-space:nowrap;}',
    '.stage-done-toggle{margin-top:8px;width:100%;}',
    '.stage-done-toggle.on{background:var(--green-bg);border-color:var(--green-border);color:var(--green);}',
    '.quest-launch-box{position:sticky;bottom:calc(var(--nav-h) + 12px + env(safe-area-inset-bottom,0px));z-index:6;background:var(--card);}',
    '.quest-launch{display:flex;align-items:center;justify-content:center;width:100%;text-align:center;letter-spacing:.02em;}',
    '.quest-cleared{margin:0 0 7px;text-align:center;font-size:13px;line-height:1.5;color:var(--ink2);}',
    '.qc-sent-list{display:flex;flex-direction:column;gap:8px;margin-top:8px;}',
    '.qc-sent{padding:9px;border:1px solid var(--line);background:var(--card);}',
    '.qc-sent.done{border-color:var(--green-border);background:var(--green-bg);}',
    '.qc-sent-head{display:flex;align-items:baseline;gap:7px;margin-bottom:5px;}',
    '.qc-sent-no{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:var(--ink);color:var(--card);font-family:var(--font-display);font-size:12px;font-weight:700;}',
    '.qc-sent-zh{font-size:calc(13px * var(--fz));color:var(--ink3);}',
    '.qc-sent .kara-box{margin:0;padding:8px 9px;font-size:calc(18px * var(--fz));line-height:1.8;}',
    '.qc-sent-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:7px;}',
    '.qc-sent-actions .btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:1 1 auto;min-height:40px;white-space:nowrap;}',
    '.qc-act-btn{width:100%;}',
    '.qc-sent-check{font-weight:700;}',
    '.qc-sent-check.on{background:var(--green-bg)!important;border-color:var(--green-border)!important;color:var(--green)!important;}',
    '.qc-word-speak{font-size:12px!important;opacity:.7;}',
    '.qc-word-speak .px-spk{width:14px;height:12px;vertical-align:-0.15em;}',
    '.fz-seg{margin-top:8px;}',
    '@media(max-width:360px){.stage-step{grid-template-columns:22px minmax(0,1fr);padding:9px 8px;}.stage-plan-meta{display:none;}.qc-top{flex-direction:column;}.qc-stamp{align-self:flex-start;}}'
  ].join('');

  function ensureStagePlanStyles() {
    if (!global.document || !global.document.head) return;
    if (global.document.getElementById('yq-stage-plan-style')) return;
    var style = global.document.createElement('style');
    style.id = 'yq-stage-plan-style';
    style.appendChild(global.document.createTextNode(STAGE_PLAN_CSS));
    global.document.head.appendChild(style);
  }

  function hasKana(set, ch) {
    if (!set) return false;
    if (typeof set.has === 'function') return !!set.has(ch);
    return !!set[ch];
  }

  function learnedKanaSet() {
    var P = YQ.Progress;
    if (P && typeof P.getLearnedKanaSet === 'function') {
      try { return P.getLearnedKanaSet(); } catch (e) {}
    }
    var K = YQ.KanaDrills;
    if (K && typeof K.getLearnedChars === 'function') {
      try {
        var arr = K.getLearnedChars() || [];
        var map = {};
        arr.forEach(function (ch) { map[ch] = true; });
        return { has: function (ch) { return !!map[ch]; }, size: arr.length };
      } catch (e2) {}
    }
    return { has: function () { return false; }, size: 0 };
  }

  function s0RowState() {
    var set = learnedKanaSet();
    var doneRows = [];
    var seenChars = {};
    var learnedCount = 0;
    for (var i = 0; i < S0_ROWS.length; i++) {
      var row = S0_ROWS[i];
      var all = String(row.hira) + String(row.kata);
      var done = all.length > 0;
      for (var c = 0; c < all.length; c++) {
        var ch = all.charAt(c);
        if (seenChars[ch]) continue;
        seenChars[ch] = 1;
        if (hasKana(set, ch)) learnedCount++;
        else done = false;
      }
      doneRows.push(done);
    }
    var first = 0;
    while (first < doneRows.length && doneRows[first]) first++;
    if (first >= S0_ROWS.length) first = S0_ROWS.length - 1;
    return { set: set, doneRows: doneRows, firstIndex: first, learnedCount: learnedCount };
  }

  function activeStageInfo() {
    var snap = null;
    var P = YQ.Progress;
    if (P && typeof P.getSnapshot === 'function') {
      try { snap = P.getSnapshot(); } catch (e) {}
    }
    var stage = snap && snap.activeStage;
    if (!stage && P && P.getCurrentStage) {
      try { stage = P.getCurrentStage().stage; } catch (e) {}
    }
    if (!stage) {
      try {
        var profile = JSON.parse(localStorage.getItem('yq_progress_v1') || '{}');
        var stored = profile.stageConfirmed !== false || profile.lastStageUpdated > 0 ? profile.startStage : '';
        stage = /^[0-5]$/.test(stored) ? STAGES[Number(stored)].id : stored;
      } catch (e) {}
      stage = campaignStagePick || stage || state.settings.startStage;
    }
    if (!/^(S0|N[1-5])$/.test(stage)) stage = 'S0';
    return { stage: stage, label: stageLabel(stage), snap: snap };
  }

  function stagePlanMeta() {
    return '连续 ' + displayStreak() + ' 天 · 今日 ' + YQ.todayCount() + ' 题';
  }

  function finishStagePlan(stage, label, steps, note) {
    var doneCount = 0;
    var current = null;
    for (var i = 0; i < steps.length; i++) if (steps[i].done) doneCount++;
    for (var j = 0; j < steps.length; j++) {
      if (!steps[j].done && !steps[j].locked) { current = steps[j]; break; }
    }
    for (var k = 0; k < steps.length; k++) steps[k].current = steps[k] === current;
    return {
      stage: stage,
      stageLabel: label,
      summary: (note ? note + ' · ' : '') + doneCount + ' / ' + steps.length + ' 步完成',
      steps: steps,
      doneSteps: doneCount,
      totalSteps: steps.length
    };
  }

  function buildStagePlanFallback() {
    var info = activeStageInfo();

    if (info.stage === 'S0') {
      var rows = s0RowState();
      var log = loadDailyLog();
      var learned = rows.learnedCount;
      var bridgeDone = learned >= 5;
      var wordsDone = !!log.words;
      var sentencesDone = !!log.sentences;
      var words = [];
      if (bridgeDone) {
        if (YQ.Progress && typeof YQ.Progress.getUnlockedWords === 'function') {
          try { words = YQ.Progress.getUnlockedWords(5) || []; } catch (e) {}
        }
        if (!words.length) {
          // Progress unavailable: fall back to the normal daily word preview.
          if (!(YQ.Progress && typeof YQ.Progress.getUnlockedWords === 'function')) {
            var dp = buildDailyPlan();
            words = (dp.words || []).slice(0, 5);
          }
        }
      }
      var row = S0_ROWS[rows.firstIndex] || S0_ROWS[0];
      var rowSeq = [];
      for (var c = 0; c < row.hira.length; c++) {
        rowSeq.push(row.hira.charAt(c) + ' ⇄ ' + (row.kata.charAt(c) || ''));
      }
      var steps = [
        {
          id: 's0-kana', kind: 'sync', no: '01',
          title: bridgeDone ? '平片同步练 · 继续补齐片假名' : ('平片同步练 · 先认 ' + row.label + ' 假名'),
          subtitle: bridgeDone
            ? '已学 ' + learned + ' 个假名 · 下一行继续补齐片假名。'
            : rowSeq.join(' → '),
          done: bridgeDone, locked: false,
          cta: bridgeDone ? '再练一轮' : '开始 12 题同步练'
        },
        {
          id: 's0-words', kind: 'tiles', no: '02',
          title: '用刚学会的假名拼 5 个词',
          subtitle: !bridgeDone
            ? '先完成 01，解锁你的第一批真实单词。'
            : (words.length ? '点词听音，再进字块拼词。' : '词库正在准备，先去词库看看。'),
          done: wordsDone, locked: !bridgeDone && !wordsDone,
          cta: wordsDone ? '再拼一轮' : (bridgeDone ? '开始拼词' : '完成 01 解锁'),
          words: bridgeDone ? words : []
        },
        {
          id: 's0-sentences', kind: 'sentences', no: '03',
          title: '跟读 3 句超短日常语',
          subtitle: '先听一遍，再用 0.72× 慢速跟读；完成就打勾。',
          done: sentencesDone, locked: false,
          cta: sentencesDone ? '再跟读一遍' : '听第一句',
          sentences: S0_SENTENCES
        }
      ];
      return finishStagePlan('S0', info.label, steps, '已学 ' + learned + ' 个假名');
    }

    // N5-N1: four calm steps, all driven by the existing daily plan.
    var d = buildDailyPlan();
    var lessonTitle = d.lesson ? (d.lesson.lv + ' · ' + d.lesson.t) : '本阶段课程已全部完成';
    var reviewDone = !!d.reviewDone || d.due === 0;
    var steps2 = [
      {
        id: 'lesson', kind: 'lesson', no: '01',
        title: '今日课程', subtitle: lessonTitle,
        done: !!d.lessonDone, locked: false,
        cta: d.lessonDone ? '再看一遍' : '去上课'
      },
      {
        id: 'words', kind: 'words', no: '02',
        title: '今日 10 词',
        subtitle: d.words.length ? ('从 ' + d.level + ' 新词开始，点击可发音。') : '当前级别暂无新词。',
        done: !!d.wordsDone || !d.words.length, locked: false,
        cta: (d.wordsDone || !d.words.length) ? '再背一遍' : '10 词速记',
        words: d.words
      },
      {
        id: 'quiz', kind: 'quiz', no: '03',
        title: '语法 5 题', subtitle: '只做当前阶段的 5 道轻量题，不堆量。',
        done: !!d.quizDone, locked: false,
        cta: d.quizDone ? '再练 5 题' : '开始 5 题'
      },
      {
        id: 'review', kind: 'review', no: '04',
        title: '遗忘复习',
        subtitle: d.due > 0 ? ('有 ' + d.due + ' 张卡片到期，趁热清掉。') : '今天没有到期卡片，复习已清空。',
        done: reviewDone, locked: false,
        cta: d.due > 0 ? '进入复习' : '查看复习'
      }
    ];
    return finishStagePlan(info.stage, info.label, steps2, info.stage + ' 今日轻量计划');
  }

  function normalizeStagePlan(raw) {
    var src = raw && raw.steps ? raw.steps : [];
    var steps = src.map(function (s, i) {
      s = s || {};
      var status = String(s.status || '').toLowerCase();
      var done = !!(s.done || s.completed || status === 'done' || status === 'completed' || status === '已完成');
      var locked = !!(s.locked || s.lock || status === 'locked' || status === '待解锁');
      var id = s.id || s.stepId || s.key || ('step-' + i);
      return {
        id: String(id),
        kind: s.kind || s.action || '',
        no: s.no || ('0' + (i + 1)).slice(-2),
        title: s.title || s.name || s.label || '',
        subtitle: s.subtitle || s.sub || s.reason || s.desc || s.text || '',
        done: done, locked: locked,
        current: !!(s.current || s.next || status === 'next' || status === '下一步'),
        cta: s.cta || s.button || s.ctaLabel || (done ? '再练一次' : '开始'),
        cur: typeof s.cur === 'number' ? s.cur : (done ? 1 : 0),
        max: typeof s.max === 'number' && s.max > 0 ? s.max : 1,
        unit: s.unit || '',
        reward: s.reward || '',
        sentDoneMap: s.sentDoneMap || {},
        words: s.words || [],
        sentences: s.sentences || [],
        source: s
      };
    });
    var doneSteps = 0;
    for (var i = 0; i < steps.length; i++) if (steps[i].done) doneSteps++;
    var current = null;
    for (var j = 0; j < steps.length; j++) {
      if (!steps[j].done && !steps[j].locked) { current = steps[j]; break; }
    }
    for (var k = 0; k < steps.length; k++) steps[k].current = steps[k] === current;
    var label = raw.stageLabel || stageLabel(raw.stage || raw.activeStage || '');
    return {
      stage: raw.stage || raw.activeStage || '',
      stageLabel: label,
      summary: typeof raw.summary === 'string' ? raw.summary : (doneSteps + ' / ' + steps.length + ' 步完成'),
      steps: steps,
      doneSteps: doneSteps,
      totalSteps: steps.length
    };
  }

  // Prefer the dedicated Progress API; fall back to buildDailyPlan() cleanly.
  function stagePlan() {
    var P = YQ.Progress;
    if (P && typeof P.getStagePlan === 'function') {
      try {
        var raw = P.getStagePlan();
        if (raw && raw.steps && raw.steps.length) return normalizeStagePlan(raw);
      } catch (e) {}
    }
    return buildStagePlanFallback();
  }

  // =====================================================================
  // /home spatial hierarchy helpers
  // =====================================================================
  var HOME_STAGE_NAMES = {
    S0: '零基础',
    N5: '入门',
    N4: '进阶',
    N3: '中级',
    N2: '高级',
    N1: '精通'
  };

  function homeStageInfo(plan) {
    var stage = plan && plan.stage ? String(plan.stage) : '';
    if (!/^(S0|N[1-5])$/.test(stage)) {
      var info = activeStageInfo();
      stage = info && info.stage ? String(info.stage) : 'S0';
    }
    return { code: stage, name: HOME_STAGE_NAMES[stage] || stageLabel(stage) };
  }

  function homeSteps(plan) {
    return plan && plan.steps ? plan.steps : [];
  }

  function homeCurrentStep(plan) {
    var steps = homeSteps(plan);
    for (var i = 0; i < steps.length; i++) {
      var step = steps[i];
      if (step && !step.done && !step.locked) return step;
    }
    return null;
  }

  function homeDoneCount(plan) {
    var steps = homeSteps(plan);
    var counted = 0;
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].done) counted++;
    var declared = plan && typeof plan.doneSteps === 'number' ? plan.doneSteps : 0;
    return Math.max(counted, declared);
  }

  function homeTotalSteps(plan) {
    var steps = homeSteps(plan);
    var declared = plan && typeof plan.totalSteps === 'number' ? plan.totalSteps : 0;
    return Math.max(steps.length, declared);
  }

  function homeStepNo(step, index) {
    var no = step && step.no != null ? String(step.no) : '';
    if (!no) no = (index + 1 < 10 ? '0' : '') + (index + 1);
    return no;
  }

  function homeStepLabel(step, index, stage) {
    var labels = stage === 'S0'
      ? ['五十音', '拼真词', '短句跟读']
      : ['主线课', '核心词', '语法题', '遗忘复习'];
    return labels[index] || homeStepNo(step, index);
  }

  function homeStepTitle(step, plan) {
    if (!step) return '开始今天的学习';
    var id = String(step.id || '');
    var stage = homeStageInfo(plan).code;
    if (id === 's0-kana') return '认记 5 组平/片假名';
    if (id === 's0-words') return '用已学假名拼 5 个真词';
    if (id === 's0-sentences') return '开口慢速跟读 3 句短句';
    if (id === 'lesson' || /-lesson$/.test(id)) return '学完今日主线课';
    if (id === 'words' || /-words$/.test(id)) return '攻克 ' + stage + ' 核心词汇';
    if (id === 'quiz' || /-grammar$/.test(id)) return '3 分钟语法微刷';
    if (id === 'review' || /-review$/.test(id)) return '清掉到期复习卡';
    return String(step.title || '开始今天的学习');
  }

  function homeStepSubtitle(step, plan) {
    if (!step) return '';
    var id = String(step.id || '');
    var min = stepEstMinutes(step);
    var max = typeof step.max === 'number' && step.max > 0 ? step.max : 1;
    if (id === 's0-kana') {
      var row = String(step.subtitle || '').match(/当前\s*([^：:]+)[：:]\s*(.+)$/);
      if (row) return '当前 ' + row[1].trim() + ' · 5 组平/片假名，先认后写。';
      return '按行推进，先认后写，约 ' + min + ' 分钟。';
    }
    if (id === 's0-words') {
      var wordCount = step.words && step.words.length ? step.words.length : 5;
      return '已解锁 ' + wordCount + ' 个可拼真词，先听音再拼写。';
    }
    if (id === 's0-sentences') {
      return '先听标准音，再用 0.72× 慢速跟读，3 句就通关。';
    }
    if (id === 'lesson' || /-lesson$/.test(id)) {
      var lessonName = String(step.title || '').match(/《([^》]+)》/);
      if (lessonName) return '《' + lessonName[1] + '》＋ 本课例句，学完自动解锁词句。';
      return '学完这一课，本课词汇和语法会自动解锁。';
    }
    if (id === 'words' || /-words$/.test(id)) {
      var wordMax = max;
      if (step.words && step.words.length > wordMax) wordMax = step.words.length;
      if (wordMax < 5) wordMax = 5;
      return '先认后拼，' + wordMax + ' 个' + (step.unit || '词') + '一组，约 ' + min + ' 分钟。';
    }
    if (id === 'quiz' || /-grammar$/.test(id)) {
      var questionMax = max > 1 ? max : 5;
      return '只做当前阶段的轻量题，' + questionMax + ' 题一组，不堆量。';
    }
    if (id === 'review' || /-review$/.test(id)) {
      var reviewSub = String(step.subtitle || '');
      if (reviewSub) return reviewSub;
      return '按 FSRS 到期顺序，把今天的词和语法钉牢。';
    }
    var raw = String(step.subtitle || '');
    if (raw.length > 52) raw = raw.slice(0, 50) + '…';
    return raw || ('一步一个脚印，约 ' + min + ' 分钟。');
  }

  function homeStatusBar(plan) {
    var stage = homeStageInfo(plan);
    var goalMin = readDailyGoalMin();
    return '<header class="hm-status-bar">' +
      '<button type="button" class="hm-status-pill hm-stage-pill" data-act="openStagePicker" aria-label="切换学习阶段">' +
        '<span class="hm-stage-code">' + esc(stage.code) + '</span>' +
        '<span class="hm-stage-dot" aria-hidden="true">·</span>' +
        '<span class="hm-stage-name">' + esc(stage.name) + '</span>' +
        '<span class="hm-caret" aria-hidden="true">▾</span>' +
      '</button>' +
      '<button type="button" class="hm-status-pill hm-goal-pill" data-act="opEdit" aria-label="每日目标和连续天数">' +
        '<span class="hm-fire" aria-hidden="true">🔥</span>' +
        '<span>连续 ' + displayStreak() + ' 天 · 目标 ' + goalMin + 'm</span>' +
      '</button>' +
    '</header>';
  }

  function homePathTrack(plan) {
    var steps = homeSteps(plan);
    var stage = homeStageInfo(plan).code;
    var html = '';
    var previousDone = false;
    var pickedCurrent = false;
    for (var i = 0; i < steps.length; i++) {
      var step = steps[i] || {};
      var done = !!step.done;
      var current = false;
      if (!done && !step.locked && !pickedCurrent) {
        current = true;
        pickedCurrent = true;
      }
      var status = done ? 'done' : (step.locked ? 'locked' : (current ? 'current' : 'future'));
      if (i > 0) {
        html += '<span class="hm-path-line' + ((previousDone && (done || current)) ? ' done' : '') +
          '" aria-hidden="true"></span>';
      }
      var no = homeStepNo(step, i);
      var label = homeStepLabel(step, i, stage);
      var node;
      if (done) {
        node = '<button type="button" class="hm-path-node done" data-act="openStepReview" data-step-id="' +
          esc(step.id || '') + '" aria-label="第 ' + esc(no) + ' 步 ' + esc(label) + '，已完成，点击查看">✓</button>';
      } else {
        node = '<span class="hm-path-node ' + status + '"' +
          (current ? ' aria-current="step"' : '') + '>' + esc(no) + '</span>';
      }
      html += '<div class="hm-path-item ' + status + '">' + node +
        '<span class="hm-path-label">' + esc(label) + '</span></div>';
      previousDone = done;
    }
    return '<nav class="hm-path-track" aria-label="今日学习路径">' + html + '</nav>';
  }

  function homeFocusStage(plan) {
    var current = homeCurrentStep(plan);
    var total = homeTotalSteps(plan);
    var done = homeDoneCount(plan);
    if (current) {
      var min = stepEstMinutes(current);
      return '<section class="hm-focus-stage" data-guide="daily-plan">' +
        '<div class="hm-focus-inner">' +
          '<span class="hm-eyebrow">NEXT MISSION · 约 ' + min + ' 分钟</span>' +
          '<h1 class="hm-focus-title">' + esc(homeStepTitle(current, plan)) + '</h1>' +
          '<p class="hm-focus-sub">' + esc(homeStepSubtitle(current, plan)) + '</p>' +
        '</div>' +
      '</section>';
    }
    if (total > 0 && done >= total) {
      return '<section class="hm-focus-stage" data-guide="daily-plan">' +
        '<div class="hm-focus-inner">' +
          '<span class="hm-eyebrow">ALL CLEAR · 今日 ' + done + '/' + total + '</span>' +
          '<h1 class="hm-focus-title">🎉 今日通关完成！</h1>' +
          '<p class="hm-focus-sub">步子不大，但今天没有断。明天继续。</p>' +
        '</div>' +
      '</section>';
    }
    var lockedStep = null;
    var steps = homeSteps(plan);
    for (var i = 0; i < steps.length; i++) {
      if (steps[i] && steps[i].locked) { lockedStep = steps[i]; break; }
    }
    if (lockedStep) {
      return '<section class="hm-focus-stage" data-guide="daily-plan">' +
        '<div class="hm-focus-inner">' +
          '<span class="hm-eyebrow">NEXT MISSION · 等待解锁</span>' +
          '<h1 class="hm-focus-title">先完成前一步</h1>' +
          '<p class="hm-focus-sub">完成上一步后，这一项会自动解锁。</p>' +
        '</div>' +
      '</section>';
    }
    return '<section class="hm-focus-stage" data-guide="daily-plan">' +
      '<div class="hm-focus-inner">' +
        '<span class="hm-eyebrow">TODAY · READY</span>' +
        '<h1 class="hm-focus-title">今天没有待办</h1>' +
        '<p class="hm-focus-sub">可以自由加练，或先休息一下。</p>' +
      '</div>' +
    '</section>';
  }

  function homePrimaryAction(plan) {
    var steps = homeSteps(plan);
    var current = homeCurrentStep(plan);
    if (current) {
      var min = stepEstMinutes(current);
      var cur = typeof current.cur === 'number' ? current.cur : 0;
      var label = cur > 0 ? ('▶ 继续学习 · 约 ' + min + ' 分钟') : '▶ 开始学习';
      return '<button type="button" class="btn hm-main-cta" data-act="runStageStep" data-step-id="' +
        esc(current.id || '') + '" data-guide="daily-next">' + label + '</button>';
    }
    var done = homeDoneCount(plan);
    var total = homeTotalSteps(plan);
    if (steps.length && done >= total) {
      return '<button type="button" class="btn hm-main-cta" data-act="homeExtraDrill">▶ 再来一局微刷</button>';
    }
    if (steps.length) {
      return '<button type="button" class="btn hm-main-cta" disabled>等待解锁</button>';
    }
    return '<button type="button" class="btn hm-main-cta" data-act="goto" data-to="/learn">▶ 开始学习</button>';
  }

  function homeProgressLink(plan) {
    var done = homeDoneCount(plan);
    var total = homeTotalSteps(plan);
    var text = total > 0
      ? '查看今日完整进度 (' + done + '/' + total + ') ▸'
      : '查看今日完整进度 ▸';
    return '<button type="button" class="hm-progress-link" data-act="openHomeProgress">' + text + '</button>';
  }

  // =====================================================================
  // Calm /home sheets (goal · progress · completed-step review)
  // =====================================================================

  function homeProgressSheet() {
    var plan = stagePlan();
    var steps = homeSteps(plan);
    var done = homeDoneCount(plan);
    var total = homeTotalSteps(plan);
    var stage = homeStageInfo(plan);
    var pickedCurrent = false;
    var rows = steps.map(function (step, i) {
      if (!step) return '';
      var isDone = !!step.done;
      var isCurrent = false;
      if (!isDone && !step.locked && !pickedCurrent) {
        isCurrent = true;
        pickedCurrent = true;
      }
      var status = isDone ? 'done' : (step.locked ? 'locked' : (isCurrent ? 'current' : 'todo'));
      var stamp = isDone ? '已完成' : (step.locked ? '待解锁' : (isCurrent ? '当前' : '待完成'));
      var act = isDone ? 'openStepReview' : 'runStageStep';
      return '<button type="button" class="hm-sheet-step ' + status + '" data-act="' + act +
        '" data-step-id="' + esc(step.id || '') + '">' +
        '<span class="hm-sheet-no">' + (isDone ? '✓' : esc(homeStepNo(step, i))) + '</span>' +
        '<span class="hm-sheet-main"><b>' + esc(homeStepTitle(step, plan)) + '</b>' +
          '<em>' + esc(homeStepSubtitle(step, plan)) + '</em></span>' +
        '<span class="hm-sheet-stamp">' + stamp + '</span>' +
      '</button>';
    }).join('');
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">今日进度</div>' +
        '<div class="hm-sheet-title">' + (total > 0 ? (done + ' / ' + total + ' 步完成') : '今天没有待办') + '</div>' +
        '<p class="hm-sheet-sub">' + esc(stage.code + ' · ' + stage.name) + ' · ' +
          (total > 0 && done >= total ? '今天已经通关。' : '一次只做下一步，不用一次看完。') + '</p>' +
        '<div class="hm-sheet-steps">' + rows + '</div>' +
        '<button type="button" class="btn ghost wide hm-sheet-close" data-act="closeSheet">收起</button>' +
      '</div>',
      { tall: true }
    );
  }

  function openStepReviewSheet(stepId) {
    var plan = stagePlan();
    var steps = homeSteps(plan);
    var step = null;
    var index = 0;
    for (var i = 0; i < steps.length; i++) {
      if (String(steps[i].id) === String(stepId)) { step = steps[i]; index = i; break; }
    }
    if (!step || !step.done) return;
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">第 ' + esc(homeStepNo(step, index)) + ' 步 · 已完成</div>' +
        '<div class="hm-sheet-title">' + esc(homeStepTitle(step, plan)) + '</div>' +
        '<p class="hm-sheet-sub">' + esc(homeStepSubtitle(step, plan)) + '</p>' +
        '<div class="hm-sheet-steps"><div class="hm-sheet-step done">' +
          '<span class="hm-sheet-no">✓</span>' +
          '<span class="hm-sheet-main"><b>今日已记录</b><em>约 ' + stepEstMinutes(step) + ' 分钟 · 想复习可以再练一遍</em></span>' +
        '</div></div>' +
        '<button type="button" class="btn primary wide" data-act="runStageStep" data-step-id="' +
          esc(step.id || '') + '">再练一遍 →</button>' +
        '<button type="button" class="btn ghost wide mt8" data-act="closeSheet">返回</button>' +
      '</div>',
      { tall: false }
    );
  }

  // =====================================================================
  // Immersive S0 sentence drill (/s0-sentences)
  // =====================================================================
  function sentenceReading(s) {
    if (typeof s === 'string') return '';
    return (s && (s.hira || s.rd || s.reading || s.r)) || '';
  }

  function s0DrillSentences() {
    var plan = stagePlan();
    var steps = homeSteps(plan);
    var source = [];
    for (var i = 0; i < steps.length; i++) {
      if (String(steps[i].id) === 's0-sentences' && steps[i].sentences && steps[i].sentences.length) {
        source = steps[i].sentences;
        break;
      }
    }
    var out = [];
    var seen = {};
    function add(s) {
      var ja = sentenceJa(s);
      if (!ja || seen[ja] || out.length >= 3) return;
      seen[ja] = 1;
      out.push(s);
    }
    for (var j = 0; j < source.length; j++) add(source[j]);
    for (var k = 0; k < S0_SENTENCES.length; k++) add(S0_SENTENCES[k]);
    return out.slice(0, 3);
  }

  function startS0SentenceDrill() {
    s0Drill.index = 0;
    s0Drill.done = false;
    if (s0Drill.timer) {
      clearTimeout(s0Drill.timer);
      s0Drill.timer = null;
    }
    YQ.go('/s0-sentences');
  }

  function scheduleS0DrillReturn() {
    if (s0Drill.timer) return;
    s0Drill.timer = setTimeout(function () {
      s0Drill.timer = null;
      var cur = YQ.current ? YQ.current() : null;
      if (cur && cur.name === '/s0-sentences') YQ.go('/home', true);
    }, 2800);
  }

  function markAllS0SentencesDone() {
    markDailyFlag('sentences');
    var P = YQ.Progress;
    if (P && typeof P.toggleS0Sentence === 'function') {
      var plan = stagePlan();
      var steps = homeSteps(plan);
      var step = null;
      for (var i = 0; i < steps.length; i++) {
        if (String(steps[i].id) === 's0-sentences') { step = steps[i]; break; }
      }
      var map = (step && step.sentDoneMap) || {};
      for (var j = 0; j < 3; j++) {
        if (!map[String(j)]) {
          try { P.toggleS0Sentence(j); } catch (e) { /* keep local flag */ }
        }
      }
      if (typeof P.pulseGain === 'function') {
        try { P.pulseGain('lesson', { note: '跟读 3/3' }); } catch (e2) {}
      }
    }
  }

  function s0SentenceDrillScreen() {
    ensureScreensMicroStyles();
    var list = s0DrillSentences();
    var total = list.length;
    if (!total) {
      return {
        immersive: true,
        html: '<div class="s0d-screen"><div class="s0d-card">' +
          '<span class="s0d-kicker">跟读</span>' +
          '<h1 class="hm-focus-title">短句还在准备</h1>' +
          '<p class="s0d-zh">先回首页继续今天的其他任务。</p>' +
          '<button type="button" class="btn s0d-next" data-act="s0DrillExit">回到首页 →</button>' +
        '</div></div>'
      };
    }

    if (s0Drill.done) {
      return {
        immersive: true,
        html: '<div class="s0d-screen s0d-complete">' +
          '<div class="s0d-complete-inner">' +
            '<span class="s0d-kicker">跟读通关</span>' +
            '<span class="s0d-complete-mark" aria-hidden="true">✓</span>' +
            '<h1>3 句已收下</h1>' +
            '<p>今天的开口任务完成，回首页继续保持节奏。</p>' +
            '<div class="s0d-complete-meta"><span>3 句</span><span>约 2 分钟</span><span>已记录 ✓</span></div>' +
          '</div>' +
          '<div class="s0d-cta-zone">' +
            '<button type="button" class="btn s0d-next" data-act="s0DrillHome">回到首页 →</button>' +
            '<div class="s0d-auto-note">约 3 秒后自动返回首页</div>' +
          '</div>' +
        '</div>',
        after: scheduleS0DrillReturn
      };
    }

    var index = Math.max(0, Math.min(total - 1, s0Drill.index));
    var s = list[index];
    var ja = sentenceJa(s);
    var zh = sentenceZh(s);
    var reading = sentenceReading(s);
    var segments = '';
    for (var seg = 0; seg < total; seg++) {
      segments += '<i class="' + (seg < index ? 'done' : (seg === index ? 'on' : '')) + '"></i>';
    }
    var last = index >= total - 1;
    return {
      immersive: true,
      html: '<div class="s0d-screen">' +
        '<header class="s0d-top">' +
          '<button type="button" class="s0d-exit" data-act="s0DrillExit" aria-label="退出跟读">✕</button>' +
          '<span class="s0d-top-label">S0 · 开口跟读</span>' +
          '<span class="s0d-count">' + (index + 1) + ' / ' + total + '</span>' +
        '</header>' +
        '<div class="s0d-progress">' +
          '<div class="s0d-segbar" role="progressbar" aria-label="第 ' + (index + 1) + ' / ' + total +
            ' 句" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + (index + 1) + '">' +
            segments + '</div>' +
          '<div class="s0d-progress-meta"><span>1 句一屏 · 慢慢来</span><span>约 ' +
            stepEstMinutes({ id: 's0-sentences', kind: 'sentences' }) + ' 分钟</span></div>' +
        '</div>' +
        '<section class="s0d-card" aria-label="跟读句子">' +
          '<span class="s0d-kicker">第 ' + homeStepNo({ no: '' }, index) + ' 句</span>' +
          '<div class="s0d-kara kara-box" id="s0d-kara" data-kara="1" lang="ja">' + karaokeHtmlFor(ja) + '</div>' +
          (reading && reading !== ja ? '<div class="s0d-reading">' + esc(reading) + '</div>' : '') +
          (zh ? '<p class="s0d-zh">' + esc(zh) + '</p>' : '<p class="s0d-zh">先听一遍，再开口跟读。</p>') +
        '</section>' +
        '<div class="s0d-cta-zone">' +
          '<div class="s0d-audio">' +
            '<button type="button" class="btn ghost" data-act="s0Speak" data-rate="0.92" data-ja="1" data-text="' +
              esc(ja) + '" data-reading="' + esc(reading) + '">' + YQ.speakerIcon() + ' 标准音</button>' +
            '<button type="button" class="btn ghost" data-act="s0Speak" data-rate="0.72" data-ja="1" data-text="' +
              esc(ja) + '" data-reading="' + esc(reading) + '">' + slowIconHtml() + ' 0.72× 慢速</button>' +
          '</div>' +
          '<button type="button" class="btn s0d-next" data-act="s0DrillNext">' +
            (last ? '跟读完成，收下今天 ✓' : '跟读完成，下一句 →') +
          '</button>' +
          '<button type="button" class="s0d-skip" data-act="s0DrillExit">先回首页</button>' +
        '</div>' +
      '</div>'
    };
  }

  function wordChip(v) {
    var w = typeof v === 'string' ? v : ((v && (v.w || v.word)) || '');
    var r = typeof v === 'string' ? '' : ((v && (v.r || v.reading)) || '');
    if (!w) return '';
    return '<button type="button" class="dh-word stage-word-chip" data-act="speak" data-ja="1" data-text="' +
      esc(w) + '" data-reading="' + esc(r) + '"><b>' + esc(w) + '</b><span>' + esc(r) +
      '</span><span class="qc-word-speak" aria-hidden="true">' + YQ.speakerIcon() + '</span></button>';
  }

  function wordChips(words) {
    return '<div class="stage-word-chips" data-guide="preview-words">' + (words || []).slice(0, 5).map(wordChip).join('') + '</div>';
  }

  function sentenceJa(s) {
    return typeof s === 'string' ? s : ((s && (s.ja || s.jp || s.text)) || '');
  }

  function sentenceZh(s) {
    return typeof s === 'string' ? '' : ((s && (s.zh || s.cn || s.meaning)) || '');
  }

  function sentenceBlock(step) {
    var list = (step && step.sentences && step.sentences.length) ? step.sentences : S0_SENTENCES;
    var doneMap = (step && step.sentDoneMap) || {};
    var hasMap = Object.keys(doneMap).length > 0;
    var html = list.slice(0, 3).map(function (s, i) {
      var ja = sentenceJa(s);
      var zh = sentenceZh(s);
      var reading = sentenceReading(s);
      if (!ja) return '';
      var isDone = hasMap ? !!doneMap[String(i)] : !!(step && step.done);
      return '<article class="qc-sent' + (isDone ? ' done' : '') + '">' +
        '<div class="qc-sent-head"><span class="qc-sent-no">' + (i + 1) + '</span>' +
          (zh ? '<span class="qc-sent-zh">' + esc(zh) + '</span>' : '') +
        '</div>' +
        '<div class="kara-box" data-kara="1" lang="ja">' + karaokeHtmlFor(ja) + '</div>' +
        '<div class="qc-sent-actions">' +
          '<button type="button" class="btn ghost sm qc-sent-speak" data-act="s0Speak" data-rate="0.92" data-ja="1" data-text="' +
            esc(ja) + '" data-reading="' + esc(reading) + '">' + YQ.speakerIcon() + ' 标准音</button>' +
          '<button type="button" class="btn ghost sm qc-sent-slow" data-act="s0Speak" data-rate="0.72" data-ja="1" data-text="' +
            esc(ja) + '" data-reading="' + esc(reading) + '">' + slowIconHtml() + ' 0.72× 慢速</button>' +
          '<button type="button" class="btn ' + (isDone ? 'ghost on' : 'primary') +
            ' sm qc-sent-check" data-act="s0SentCheck" data-idx="' + i + '" aria-pressed="' +
            (isDone ? 'true' : 'false') + '">' + (isDone ? '✓ 已跟读' : '打卡跟读') + '</button>' +
        '</div>' +
      '</article>';
    }).join('');
    return '<div class="qc-sent-list">' + html + '</div>';
  }

  function stageStepBody(step) {
    if (!step) return '';
    if (step.id === 's0-words') {
      if (step.locked) return '<div class="stage-lock-hint">🔒 先完成 01，解锁用已学假名拼出的真实单词。</div>';
      if (step.words && step.words.length) return wordChips(step.words);
      return '<div class="stage-lock-hint">词库正在准备，可先点下方按钮进入词库。</div>';
    }
    if (step.id === 's0-sentences') {
      return '<div class="stage-lock-hint">🎧 一句一屏沉浸跟读 · 约 2 分钟，先听再开口。</div>';
    }
    if (step.sentences && step.sentences.length) return sentenceBlock(step);
    if (step.words && step.words.length) return wordChips(step.words);
    return '';
  }

  function renderStageStep(step) {
    var status = step.done ? 'done' : (step.locked ? 'locked' : (step.current ? 'active' : 'todo'));
    var stamp = step.done ? '✓ 已达成'
      : (step.locked ? '🔒 待解锁' : (step.current ? '当前任务' : '待完成'));
    var cur = typeof step.cur === 'number' ? step.cur : (step.done ? 1 : 0);
    var max = typeof step.max === 'number' && step.max > 0 ? step.max : 1;
    var pct = Math.min(100, Math.round((cur / max) * 100));
    var guideAttr = (step.id === 'words' || step.id === 's0-words') ? ' data-guide="daily-t2"' : '';
    var actionText = step.id === 's0-sentences'
      ? (step.done ? '再跟读一遍' : '进入一句一屏跟读')
      : (step.cta || '开始');
    return '<div class="quest-card ' + status + '" data-step="' + esc(step.id || '') +
        '" data-step-card="' + esc(step.id || '') + '"' + guideAttr + '>' +
      '<div class="qc-num">' + (step.done ? '✓' : esc(step.no || '01')) + '</div>' +
      '<div class="qc-body">' +
        '<div class="qc-top"><b class="qc-title">' + esc(step.title || '') + '</b>' +
          '<span class="qc-stamp ' + status + '">' + stamp + '</span></div>' +
        '<p class="qc-sub"><span class="qc-est">约 ' + stepEstMinutes(step) + ' 分钟</span>' +
          (step.subtitle ? esc(step.subtitle) : '') + '</p>' +
        '<div class="qc-prog-row">' +
          '<div class="qc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + max +
            '" aria-valuenow="' + cur + '"><i style="width:' + pct + '%"></i></div>' +
          '<span class="qc-count">' + cur + ' / ' + max + (step.unit ? ' ' + esc(step.unit) : '') + '</span>' +
          (step.reward && !step.done ? '<span class="qc-reward">✦ ' + esc(step.reward) + '</span>' : '') +
        '</div>' +
        stageStepBody(step) +
        '<button type="button" class="btn ' + (step.done ? 'ghost' : (step.current ? 'primary' : 'ghost')) +
          ' qc-act-btn" data-act="runStageStep" data-step-id="' + esc(step.id || '') + '"' +
          (step.current ? ' data-guide="daily-next"' : '') + (step.locked ? ' disabled' : '') + '>' +
          esc(actionText) + ' →</button>' +
      '</div>' +
    '</div>';
  }

  function renderStagePlanCard(plan, meta) {
    ensureStagePlanStyles();
    ensureScreensMicroStyles();
    var steps = (plan && plan.steps) || [];
    var total = (plan && plan.totalSteps) || steps.length;
    var done = plan && typeof plan.doneSteps === 'number' ? plan.doneSteps : 0;
    var current = null;
    for (var i = 0; i < steps.length; i++) {
      if (!steps[i].done && !steps[i].locked) { current = steps[i]; break; }
    }
    var allDone = total > 0 && done >= total;
    var launch = '';
    if (current) {
      var ccur = typeof current.cur === 'number' ? current.cur : 0;
      var cmax = typeof current.max === 'number' && current.max > 0 ? current.max : 1;
      launch = '<div class="quest-launch-box">' +
        '<button type="button" class="btn primary quest-launch" data-act="runStageStep" data-step-id="' +
          esc(current.id || '') + '" data-guide="daily-next">▶ 继续当前任务（' + esc(current.no || '01') +
          ' · ' + esc(current.cta || '开始') + ' ' + ccur + '/' + cmax + '）→</button>' +
      '</div>';
    } else if (allDone) {
      launch = '<div class="quest-launch-box">' +
        '<div class="quest-cleared">今日任务已全部清空，底子又厚了一层。</div>' +
        '<button type="button" class="btn primary quest-launch done-launch" data-act="goto" data-to="/learn">🎉 今日 ' +
          total + ' 项任务全部达成！去五十音/词库自由加练 →</button>' +
      '</div>';
    }
    return '<section class="card stage-plan-card" data-guide="daily-plan">' +
      '<header class="stage-plan-head">' +
        '<div><span class="stage-plan-kicker">今日任务</span><h2>今日学习任务</h2></div>' +
        (meta ? '<span class="stage-plan-meta">' + esc(meta) + '</span>' : '') +
      '</header>' +
      dailyGoalStrip(plan) +
      '<div class="daily-stage-banner">' +
        '<div><b>' + esc((plan && plan.stageLabel) || '') + '</b>' +
          '<span>' + esc((plan && plan.summary) || '') + '</span></div>' +
        '<span class="daily-stage-count">' + done + '/' + total + '</span>' +
      '</div>' +
      '<div class="stage-steps">' + steps.map(renderStageStep).join('') + '</div>' +
      launch +
    '</section>';
  }

  // =====================================================================
  // /home — 4.0 vertical tactical campaign map (S0 → N1)
  // =====================================================================
  var CP_STAGE_LABELS = {
    S0: '零基础',
    N5: '初级标准',
    N4: '进阶标准',
    N3: '中级',
    N2: '高阶',
    N1: '冲刺'
  };

  var S0_CAMPAIGN = [
    { id: 's0-01', title: 'あ行（元音与9键十字法则）', hira: 'あいうえお', flick: 'a', group: 'seion', kind: 'base' },
    { id: 's0-02', title: 'か行（清音与左/上/右/下滑）', hira: 'かきくけこ', flick: 'ka', group: 'seion', kind: 'base' },
    { id: 's0-03', title: 'さ・た行（し/ち/つ特殊音）', hira: 'さしすせそたちつてと', flick: 'sa', group: 'seion', kind: 'base' },
    { id: 's0-04', title: 'な・は行', hira: 'なにぬねのはひふへほ', flick: 'na', group: 'seion', kind: 'base' },
    { id: 's0-05', title: 'ま・や行', hira: 'まみむめもやゆよ', flick: 'ma', group: 'seion', kind: 'base' },
    { id: 's0-06', title: 'ら・わ・ん行', hira: 'らりるれろわをん', flick: 'ra', group: 'seion', kind: 'base' },
    { id: 's0-07', title: '浊音・半浊音与「゛゜」键', hira: 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ', flick: 'dakuon', group: 'dakuon', kind: 'dakuon' },
    { id: 's0-08', title: '拗音・促音：小ゃゅょ连读，小っ停一拍', hira: 'ゃゅょっ', flick: 'yoon', group: 'yoon', kind: 'yoon' }
  ];

  function currentCampaignStage() {
    return activeStageInfo().stage;
  }

  function cpReadFlag(key) {
    try { return localStorage.getItem(key) === '1'; } catch (e) { return false; }
  }
  function cpWriteFlag(key) {
    if (!key) return false;
    try {
      localStorage.setItem(key, '1');
      return true;
    } catch (e) { return false; }
  }
  YQ.campaignKanaRow = function () {
    if (!campaignActiveCtx || campaignActiveCtx.kind !== 'kana') return null;
    return S0_CAMPAIGN.find(function (row) { return 'yq_unit_kana_' + row.id === campaignActiveCtx.key; });
  };
  YQ.wordRecallContext = function () {
    var key = campaignActiveCtx && campaignActiveCtx.key;
    return key && key.indexOf('yq_unit_words_') === 0 ? key.slice('yq_unit_words_'.length) : '';
  };
  function cpMark(key, kind) {
    campaignActiveCtx = key ? { key: key, kind: kind || '' } : null;
    campaignCompletedKey = null;
  }

  // Official completion API. Drill modules call this ONLY when the learner
  // genuinely finishes the node. `kindOrKey` may be the exact flag key or a
  // node kind ('kana' / 'flick' / 'words' / 's0words' / 'quiz' / 'lesson');
  // 'words' and 's0words' are treated as the same family. A replay of an
  // already-cleared node writes the flag again but queues NO celebration, so
  // the Stage Clear modal + SFX can never spam on repeated clears.
  YQ.completeCampaignNode = function (kindOrKey) {
    if (!campaignActiveCtx || !campaignActiveCtx.key) return false;
    var req = String(kindOrKey || '');
    if (req) {
      var matchKey = (req === campaignActiveCtx.key);
      var matchKind = (req === campaignActiveCtx.kind) ||
        ((req === 'words' || req === 's0words') && (campaignActiveCtx.kind === 'words' || campaignActiveCtx.kind === 's0words'));
      if (!matchKey && !matchKind) return false;
    }
    var key = campaignActiveCtx.key;
    var alreadyDone = campaignNodeDone(key);
    if (!alreadyDone && !cpWriteFlag(key)) {
      YQ.toast('进度保存失败，请重试');
      return false;
    }
    campaignActiveCtx = null;
    // Only queue the celebration modal for a first-time clear.
    campaignCompletedKey = alreadyDone ? null : key;
    return true;
  };

  // Abort an in-progress node cleanly (no flag write, no celebration).
  YQ.cancelCampaignNode = function () {
    campaignActiveCtx = null;
    campaignCompletedKey = null;
  };

  function cpPad2(n) { return (n < 10 ? '0' : '') + n; }

  function s0UnitWords(unit) {
    var pool = [];
    var poolSeen = {};
    function push(v) {
      if (!v || !v.w || (v.lv || v.l) !== 'N5') return;
      var key = v.w + '|' + (v.r || '');
      if (poolSeen[key]) return;
      poolSeen[key] = 1;
      pool.push(v);
    }
    if (YQ.Progress && typeof YQ.Progress.getUnlockedWords === 'function') {
      try {
        var unlocked = YQ.Progress.getUnlockedWords(240) || [];
        for (var u = 0; u < unlocked.length; u++) push(unlocked[u]);
      } catch (e0) { /* fall back to the level pool */ }
    }
    var fallback = D.vocabOfLevel('N5');
    for (var f = 0; f < fallback.length; f++) push(fallback[f]);
    // A matching syllable alone does not make the rest of a word readable.
    var hira = String(unit && unit.hira || '');
    var allowed = hira;
    S0_CAMPAIGN.forEach(function (row) {
      if (row.id < unit.id && campaignNodeDone('yq_unit_kana_' + row.id)) allowed += row.hira;
    });
    var out = [], seen = {};
    function add(v) {
      if (!v || !v.w) return;
      var key = toHiraganaStr(v.r || v.w);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(v);
    }
    function matches(v) {
      var reading = toHiraganaStr((v && (v.r || v.w)) || '');
      if (reading.replace(/[ゃゅょ]/g, '').length < 2 || reading.length > 8) return false;
      var hit = false;
      for (var c = 0; c < reading.length; c++) {
        var ch = reading.charAt(c);
        if (allowed.indexOf(ch) < 0) return false;
        if (hira.indexOf(ch) >= 0) hit = true;
      }
      return hit;
    }
    for (var p = 0; p < pool.length && out.length < 8; p++) {
      if (matches(pool[p])) add(pool[p]);
    }
    return out.slice(0, 8);
  }

  function campaignNodeDone(key) { return cpReadFlag(key); }

  function lessonCampaignWords(l) {
    return lessonWordList(l).slice(0, 8);
  }

  function buildCampaignUnits(stage, progressOnly) {
    stage = String(stage || '');
    var units = [];
    if (stage === 'S0') {
      for (var i = 0; i < S0_CAMPAIGN.length; i++) {
        var src = S0_CAMPAIGN[i];
        var words = progressOnly ? [] : s0UnitWords(src);
        units.push({
          id: src.id,
          stage: 'S0',
          title: src.title,
          unitCode: '',
          hira: src.hira,
          flick: src.flick,
          group: src.group,
          kind: src.kind,
          words: words,
          nodes: [
            { no: 1, title: '认音与描红', kind: 'kana', meta: src.kind === 'yoon' ? '组合读音 · 小っ停一拍，不单独发音' : '平片 ' + src.hira.length + ' 音 · 描红', done: campaignNodeDone('yq_unit_kana_' + src.id) },
            { no: 2, title: '9键滑行输入', kind: 'flick', meta: '9 键 · 十字滑行', done: campaignNodeDone('yq_unit_flick_' + src.id) },
            { no: 3, title: '拼写本行真词', kind: 's0words', meta: words.length + ' 词 · 拼打', done: campaignNodeDone('yq_unit_words_' + src.id) }
          ]
        });
      }
      return units;
    }

    var lessons = global.YQ_LESSONS || [];
    var filtered = [];
    for (var li = 0; li < lessons.length; li++) {
      if (lessons[li] && String(lessons[li].lv) === stage) filtered.push(lessons[li]);
    }
    for (var j = 0; j < filtered.length; j++) {
      var l = filtered[j];
      var lw = progressOnly ? [] : lessonCampaignWords(l);
      units.push({
        id: l.i,
        stage: stage,
        title: l.t || ('第 ' + (j + 1) + ' 课'),
        unitCode: l.unitCode ? String(l.unitCode) : (stage + '-' + cpPad2(j + 1)),
        lesson: l,
        words: lw,
        nodes: [
          { no: 1, title: '语法与例句', kind: 'lesson', meta: (l.formula ? '公式 + 例句' : '微卡片') + ' · 3 分钟', done: lessonDone(l.i) },
          { no: 2, title: '本课生词拼打', kind: 'words', meta: lw.length + ' 词 · 拼打 · 小练习', done: campaignNodeDone('yq_unit_words_' + l.i) },
          { no: 3, title: '句型实战 · ' + MICRO_PRACTICE_LABEL, kind: 'quiz', meta: '本课语法 · ' + (l.lv === 'S0' ? 'N5' : (l.lv || 'N5')) + ' 本级', done: campaignNodeDone('yq_unit_quiz_' + l.i) }
        ]
      });
    }
    return units;
  }

  function cpNodeEmblem(node, active) {
    if (node.done) return '✓';
    if (active) return '★';
    return cpPad2(node.no);
  }

  function cpNodeHtml(unit, node, active) {
    var cls = node.done ? 'done' : (active ? 'active' : 'todo');
    var z = node.no === 2 ? ' z2' : '';
    var kind = node.kind;
    var lessonId = unit.lesson ? unit.lesson.i : '';
    var common = ' data-act="cpNode" data-kind="' + esc(kind) + '" data-unit="' + esc(unit.id) +
      '" data-lesson="' + esc(lessonId) + '" data-node="' + node.no + '"';
    var button = '<button type="button" class="cp-node-btn" ' + common + '>' +
      '<span class="cp-node-emblem">' + cpNodeEmblem(node, active) + '</span>' +
      '<span class="cp-node-text"><b>' + esc(node.title) + '</b><em>' + esc(node.meta || '') + '</em></span>' +
      '</button>';
    var start = active
      ? '<button type="button" class="cp-start" ' + common + '>▶ 开始</button>'
      : '';
    return '<div class="cp-node-row ' + cls + z + '">' + button + start + '</div>';
  }

  // Index (0-based) of the first unit that still has an unfinished node, or -1
  // when every unit is cleared. Shared by the map renderer and home()'s scroll
  // helper so the highlighted unit and the scroll target can never disagree.
  // Keep station rewards in sync with the same completion flags as the route.
  YQ.campaignClears = function () {
    return STAGES.reduce(function(n,stage){
      return n + cpStageCounts(buildCampaignUnits(stage.id,true)).done;
    },0);
  };

  function campaignActiveUnitIndex(units) {
    if (!units || !units.length) return -1;
    for (var u = 0; u < units.length; u++) {
      for (var n = 0; n < units[u].nodes.length; n++) {
        if (!units[u].nodes[n].done) return u;
      }
    }
    return -1;
  }

  function campaignMapHtml(units) {
    var activeUnitIndex = campaignActiveUnitIndex(units);
    var activeUnitId = activeUnitIndex >= 0 ? units[activeUnitIndex].id : null;
    var activeNodeNo = 0;
    if (activeUnitIndex >= 0) {
      var activeNodes = units[activeUnitIndex].nodes;
      for (var an = 0; an < activeNodes.length; an++) {
        if (!activeNodes[an].done) {
          activeNodeNo = activeNodes[an].no;
          break;
        }
      }
    }
    var html = '';
    for (var i = 0; i < units.length; i++) {
      var unit = units[i];
      var doneCount = 0;
      for (var d = 0; d < unit.nodes.length; d++) if (unit.nodes[d].done) doneCount++;
      var isCurrent = activeUnitId === unit.id;
      var countText = doneCount >= unit.nodes.length ? '✓ 已通关' : (doneCount + '/' + unit.nodes.length);
      var nodes = '';
      for (var k = 0; k < unit.nodes.length; k++) {
        nodes += cpNodeHtml(unit, unit.nodes[k], isCurrent && unit.nodes[k].no === activeNodeNo);
      }
      var unitLesson = unit.lesson || null;
      html += '<section class="cp-unit' + (isCurrent ? ' is-current' : '') + '" data-cp-unit="' + esc(unit.id) + '">' +
        '<header class="cp-unit-head">' +
          '<span class="cp-unit-code">UNIT ' + cpPad2(i + 1) + '</span>' +
          '<b class="cp-unit-title">' + (unit.unitCode ? esc(unit.unitCode) + ' · ' : '') + esc(unit.title) + '</b>' +
          '<span class="cp-unit-count' + (doneCount >= unit.nodes.length ? ' done' : '') + '">' + countText + '</span>' +
        '</header>' +
        (unitLesson && unitLesson.shinbiao ? '<span class="cp-unit-shinbiao">' + esc(unitLesson.shinbiao) + '</span>' : '') +
        (unitLesson && unitLesson.guideTip ? '<span class="cp-unit-tip">' + esc(unitLesson.guideTip) + '</span>' : '') +
        '<div class="cp-unit-body">' + nodes + '</div>' +
      '</section>';
    }
    return html || empty('这个阶段还没有闯关单元', '可以先切换其他阶段，或去自由练习。');
  }

  // Crisp inline monochrome icons (currentColor) — no raw cartoon emojis in
  // any campaign UI surface.
  function cpIconPlay(size) {
    var s = size || 16;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="currentColor" aria-hidden="true" style="flex:none"><path d="M8 5v14l11-7z"/></svg>';
  }

  function cpIconMap(size) {
    var s = size || 16;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14"/><path d="M15 6v14"/></svg>';
  }

  function cpIconFlame() {
    return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M12 3s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-5 .5 1.5 1.5 2 1.5 2S11 6 12 3z"/></svg>';
  }

  function cpIconKeyboard() {
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><rect x="2" y="6" width="20" height="12"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>';
  }

  function campaignHeaderHtml(stage) {
    var label = CP_STAGE_LABELS[stage] || stage;
    var streak = displayStreak();
    return '<header class="cp-header">' +
      '<button type="button" class="cp-stage-pill" data-act="openStagePicker" aria-label="切换学习阶段">' +
        '<span class="cp-stage-code">' + esc(stage) + '</span>' +
        '<span class="cp-stage-name">' + esc(label) + '</span>' +
        '<span class="cp-caret" aria-hidden="true">▾</span>' +
      '</button>' +
      '<div class="cp-head-actions">' +
        '<button type="button" class="cp-chip" data-act="opEdit" aria-label="每日目标与连续天数">' +
          cpIconFlame() + '<b>' + streak + '</b><span>天</span>' +
        '</button>' +
        '<button type="button" class="cp-chip" data-act="goto" data-to="/flick-drill">' + cpIconKeyboard() + '9键训练</button>' +
      '</div>' +
    '</header>';
  }

  // Only auto-scroll once the learner is past Unit 01. On Unit 01 the page
  // stays at the very top so the sticky `.cp-header` and the first unit render
  // together; scrolling here used to push the header off-screen on /home.
  function campaignScrollToActive(activeUnitIndex) {
    if (!(activeUnitIndex > 0)) return;
    if (!global.document || !global.document.querySelector) return;
    var run = function () {
      var active = global.document.querySelector('.cp-unit.is-current');
      if (!active) return;
      var doc = global.document;
      var offset = global.pageYOffset || (doc.documentElement && doc.documentElement.scrollTop) || 0;
      var top = active.getBoundingClientRect().top + offset - 58;
      if (top > 0 && typeof global.scrollTo === 'function') global.scrollTo(0, top);
    };
    if (typeof global.setTimeout === 'function') global.setTimeout(run, 30);
    else run();
  }

  function startCampaignKana(unit) {
    if (!unit) return;
    cpMark('yq_unit_kana_' + unit.id, 'kana');
    try {
      localStorage.setItem('yq_kana_lesson', unit.id);
      localStorage.setItem('yq_kana_group', unit.group || 'seion');
    } catch (e) { /* storage full */ }
    var kd = global.YQ && global.YQ.KanaDrills;
    if (kd && typeof kd.openSyncDrill === 'function') {
      try {
        kd.openSyncDrill();
        return;
      } catch (e2) { /* fall through */ }
    }
    YQ.go('/kana-drill?mode=sync');
  }

  // Map every S0 campaign flick key to a lesson id that flick.js actually
  // knows (LESSON_ALIASES: a / ka / sata / dakuon / petal / words). Rows that
  // flick.js teaches inside the mixed 'sata' drill (sa/ta/na/ha/ma/ya/ra/wa)
  // and the small-kana 'yoon' unit (covered by the dakuon drill) are aliased
  // here so a campaign launch can NEVER resolve to null and bounce to /home.
  var CP_FLICK_LESSON_MAP = {
    'a': 'a', 'ka': 'ka',
    'sa': 'sata', 'ta': 'sata', 'na': 'sata', 'ha': 'sata',
    'ma': 'sata', 'ya': 'sata', 'ra': 'sata', 'wa': 'sata',
    'sata': 'sata', 'seion': 'sata', 'clear': 'sata',
    'dakuon': 'dakuon', 'dakuten': 'dakuon', 'daku': 'dakuon', 'voiced': 'dakuon',
    'yoon': 'dakuon', 'small': 'dakuon',
    'petal': 'petal', 'blind': 'petal',
    'words': 'words', 'word': 'words', 'real': 'words',
    's0-01': 'a', 's0-02': 'ka', 's0-03': 'sata', 's0-04': 'sata',
    's0-05': 'sata', 's0-06': 'sata', 's0-07': 'dakuon', 's0-08': 'dakuon'
  };

  function cpFlickLessonKey(unit) {
    var raw = String((unit && (unit.flick || unit.id)) || '').toLowerCase();
    if (CP_FLICK_LESSON_MAP[raw]) return CP_FLICK_LESSON_MAP[raw];
    var id = String((unit && unit.id) || '').toLowerCase();
    if (CP_FLICK_LESSON_MAP[id]) return CP_FLICK_LESSON_MAP[id];
    // Unknown key: fall back to the first lesson rather than a dead route.
    return 'a';
  }

  function startCampaignFlick(unit) {
    if (!unit) return;
    cpMark('yq_unit_flick_' + unit.id, 'flick');
    var key = cpFlickLessonKey(unit);
    try { localStorage.setItem('yq_flick_lesson', key); } catch (e) { /* storage full */ }
    var flick = global.YQ_FLICK;
    if (flick && typeof flick.startLesson === 'function') {
      try { if (flick.startLesson(key)) return; } catch (e2) { /* fall through */ }
    }
    if (flick && typeof flick.openAcademy === 'function') {
      try { if (flick.openAcademy(key)) return; } catch (e3) { /* fall through */ }
    }
    // Last resort: deep-link a VALID lesson id. flick.js normalizes the
    // ?lesson= query before routing, so this lands on the drill, never /home.
    YQ.go('/flick-drill?lesson=' + encodeURIComponent(key));
  }

  function startCampaignWordsQuiz(words, title, level) {
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startDrill !== 'function') return false;
    var pool = words || [];
    var picks = (words || []).filter(function (v) { return v && v.w && v.m; }).slice(0, 5);
    if (!picks.length) return false;
    var questions = picks.map(function (v) {
      var others = YQ.sample(pool.filter(function (x) { return x.m !== v.m; }), 3);
      var options = YQ.shuffle([v.m].concat(others.map(function (o) { return o.m; })));
      return {
        drill: true,
        head: v.w,
        hint: (v.r || '') + ' · 选择正确的中文意思',
        options: options.map(function (m) { return String(m).split('；')[0]; }),
        answer: options.indexOf(v.m),
        explain: v.w + '（' + (v.r || '') + '）：' + v.m,
        speak: v.w,
        reading: v.r || '',
        autoSpeak: true,
        chineseOptions: true, promptZh: v.m, answerZh: v.m
      };
    });
    return !!global.YQ_QUIZ.startDrill({
      title: title || '本课生词拼打',
      subtitle: (level || 'N5') + ' · ' + questions.length + ' 词',
      questions: questions,
      level: level || 'N5',
      mode: 'campaignWords'
    });
  }

  function startCampaignWordDrill(unit) {
    if (!unit) return;
    var words = unit.words && unit.words.length ? unit.words : s0UnitWords(unit);
    if (!words.length) { YQ.toast('先学完前面几行假名，再来拼词'); return; }
    cpMark('yq_unit_words_' + unit.id, 's0words');
    var wd = global.YQ && global.YQ.WordDrills;
    if (wd && typeof wd.openTiles === 'function' && words.length) {
      try {
        wd.openTiles({ level: unit.stage === 'S0' ? 'N5' : (unit.stage || 'N5'), words: words, title: unit.title || '' });
        return;
      } catch (e) { /* fall through */ }
    }
    if (startCampaignWordsQuiz(words, unit.title, 'N5')) return;
    YQ.toast('本单元暂无词汇练习');
  }

  function startLessonWordsNode(unit) {
    if (!unit || !unit.lesson) return false;
    cpMark('yq_unit_words_' + unit.lesson.i, 'words');
    var words = lessonCampaignWords(unit.lesson);
    var wd = global.YQ && global.YQ.WordDrills;
    if (wd && typeof wd.openTiles === 'function' && words.length) {
      try {
        if (wd.openTiles({ level: unit.lesson.lv || 'N5', words: words, title: unit.lesson.t || '' })) return true;
      } catch (e) { /* fall through */ }
    }
    if (startCampaignWordsQuiz(words, (unit.lesson.t || '') + ' · 生词拼打', unit.lesson.lv || 'N5')) return true;
    YQ.cancelCampaignNode();
    return false;
  }

  function startLessonQuizNode(unit) {
    if (!unit || !unit.lesson) return false;
    var l = unit.lesson;
    cpMark('yq_unit_quiz_' + l.i, 'quiz');
    if (startLessonPractice(l)) return true;
    YQ.cancelCampaignNode();
    return false;
  }

  function startLessonPractice(l, builtInOnly) {
    if (!l || !global.YQ_QUIZ) return false;
    var level = l.lv === 'S0' ? 'N5' : l.lv;
    // Course drills are derived from displayed examples, not a same-level bank.
    var local = global.YQ_QUIZ.lessonDrillQuestions(l).map(function (q) {
      return { drill: true, small: true, head: q.q, options: q.o, answer: q.a,
        explain: q.e, promptZh: q.promptZh || q.zh, answerZh: q.answerZh, point:q.point,
        hint:q.hint, speak:q.ja, reading:q.rd, chineseOptions:q.cn }; 
    });
    if (!local.length) { YQ.toast('本课暂无配套练习'); return false; }
    return global.YQ_QUIZ.startDrill({ title: l.t, subtitle: '本课练习', level: level, unitId: l.i, questions: local });
  }

  function findCampaignUnit(unitId) {
    var units = buildCampaignUnits(currentCampaignStage());
    for (var i = 0; i < units.length; i++) {
      if (String(units[i].id) === String(unitId)) return units[i];
    }
    return null;
  }

  // =====================================================================
  // Zen one-screen /home + /roadmap + Stage Clear celebration
  // =====================================================================

  // Storage key backing a campaign node. Lesson nodes are primarily tracked
  // through state.lessons, but also mirror a 'yq_unit_lesson_' cp flag so the
  // Stage Clear celebration (cpFindCleared) can locate a just-finished lesson.
  function cpNodeKey(unit, node) {
    if (!unit || !node) return '';
    if (node.kind === 'lesson') return 'yq_unit_lesson_' + unit.id;
    if (node.kind === 'kana') return 'yq_unit_kana_' + unit.id;
    if (node.kind === 'flick') return 'yq_unit_flick_' + unit.id;
    if (node.kind === 's0words' || node.kind === 'words') return 'yq_unit_words_' + unit.id;
    if (node.kind === 'quiz') return 'yq_unit_quiz_' + unit.id;
    return '';
  }

  function cpStageCounts(units) {
    var done = 0;
    var total = 0;
    for (var u = 0; u < (units || []).length; u++) {
      var nodes = (units[u] && units[u].nodes) || [];
      for (var n = 0; n < nodes.length; n++) {
        total++;
        if (nodes[n].done) done++;
      }
    }
    return { done: done, total: total };
  }

  // Locate the unit/node behind a just-cleared flag key plus whatever is
  // unlocked right after it (next node in the same unit, or the first node
  // of the next unit when the whole unit is cleared).
  function cpFindCleared(units, key) {
    if (!key) return null;
    for (var u = 0; u < (units || []).length; u++) {
      var unit = units[u];
      var nodes = (unit && unit.nodes) || [];
      for (var n = 0; n < nodes.length; n++) {
        if (cpNodeKey(unit, nodes[n]) === key) {
          var nextUnit = null;
          var nextNode = null;
          if (n + 1 < nodes.length) {
            nextNode = nodes[n + 1];
          } else if (u + 1 < units.length) {
            nextUnit = units[u + 1];
            nextNode = (nextUnit.nodes && nextUnit.nodes[0]) || null;
          }
          return { unitIdx: u, nodeIdx: n, unit: unit, node: nodes[n], nextUnit: nextUnit, nextNode: nextNode };
        }
      }
    }
    return null;
  }

  // Demo key for YQ.testStageClear() / #/home?celebrate=1: the first unfinished
  // keyed node of the active unit (falls back to the last keyed node overall).
  function cpDemoClearKey() {
    var units = buildCampaignUnits(currentCampaignStage());
    var idx = campaignActiveUnitIndex(units);
    var u, n, key;
    if (idx >= 0) {
      for (n = 0; n < units[idx].nodes.length; n++) {
        if (!units[idx].nodes[n].done) {
          key = cpNodeKey(units[idx], units[idx].nodes[n]);
          if (key) return key;
        }
      }
    }
    for (u = units.length - 1; u >= 0; u--) {
      for (n = units[u].nodes.length - 1; n >= 0; n--) {
        key = cpNodeKey(units[u], units[u].nodes[n]);
        if (key) return key;
      }
    }
    return '';
  }

  // Dev/E2E hook: #/home?celebrate=1 replays a stage clear once per visit.
  var cpCelebrateConsumed = false;
  function cpCelebrateQuery() {
    try {
      var h = String(global.location.hash || '');
      if (!/[?&]celebrate=1(?:&|$)/.test(h)) { cpCelebrateConsumed = false; return false; }
      if (cpCelebrateConsumed) return false;
      cpCelebrateConsumed = true;
      if (global.history && typeof global.history.replaceState === 'function') {
        var base = String(global.location.href).split('#')[0];
        global.history.replaceState(null, '', base + '#/home');
      }
      return true;
    } catch (e) { return false; }
  }

  // Compact 3-node horizontal mini-rail inside the focal card. Every node is
  // a real cpNode button, so taps behave exactly like the full roadmap.

  function home() {
    ensureScreensMicroStyles();
    // A campaign node was GENUINELY completed elsewhere (completeCampaignNode
    // already wrote its flag): consume the queued key once so the after-render
    // hook can play the Stage Clear celebration.
    var justClearedKey = null;
    if (campaignCompletedKey) {
      justClearedKey = campaignCompletedKey;
      campaignCompletedKey = null;
    }
    // Returning to /home aborts any unfinished in-progress context cleanly.
    // Merely entering a stage and backing out NEVER auto-completes it.
    campaignActiveCtx = null;
    if (!justClearedKey && cpCelebrateQuery()) {
      justClearedKey = cpDemoClearKey();
      // Celebration preview does not count toward progress.
    }
    var stage = currentCampaignStage();
    var units = buildCampaignUnits(stage);
    var activeUnitIndex = campaignActiveUnitIndex(units);
    var counts = cpStageCounts(units);
    var clearInfo = justClearedKey ? cpFindCleared(units, justClearedKey) : null;

    var unit = units[activeUnitIndex] || null;
    var node = unit && unit.nodes.find(function(n){return !n.done;});
    return { html: YQ.Mission.home(stage,unit,node,counts,activeUnitIndex,displayStreak()),
      after: function () { if (clearInfo) cpShowClearOverlay(clearInfo); }
    };
  }

  // Full campaign roadmap (#/roadmap): the complete vertical tactical map
  // that used to live on /home, with a sticky back bar on top.
  function renderRoadmap() {
    ensureScreensMicroStyles();
    // A genuine completion may queue a key even when the learner lands on
    // /roadmap instead of /home: persist it cleanly, but never auto-complete
    // an unfinished node just because the user navigated here.
    if (campaignCompletedKey) {
      cpWriteFlag(campaignCompletedKey);
      campaignCompletedKey = null;
    }
    campaignActiveCtx = null;
    var stage = currentCampaignStage();
    var units = buildCampaignUnits(stage);
    var activeUnitIndex = campaignActiveUnitIndex(units);
    var counts = cpStageCounts(units);
    var html = '<div class="pad cp-roadmap">' +
      '<header class="cp-rm-top">' +
        '<button type="button" class="cp-rm-back" data-act="goto" data-to="/home">← 返回主页</button>' +
        '<b class="cp-rm-title">闯关路线图</b>' +
        '<span class="cp-rm-count">' + esc(stage) + ' · 已通 ' + counts.done + '/' + counts.total + ' 关</span>' +
      '</header>' +
      campaignHeaderHtml(stage) +
      '<div class="cp-map" data-guide="campaign-map">' + campaignMapHtml(units) + '</div>' +
    '</div>';
    return {
      html: html,
      after: function () {
        campaignScrollToActive(activeUnitIndex);
        cpRoadmapScrollFix(activeUnitIndex);
      }
    };
  }

  function renderStats() {
    ensureScreensMicroStyles();
    var stats = computeMasteryStats();
    var streak = displayStreak();

    var milestone = '\uD83C\uDF31 日语启程中';
    if (stats.lessonsDone >= 30) milestone = '\uD83C\uDFC6 N4+ 进阶达人';
    else if (stats.lessonsDone >= 12) milestone = '\uD83D\uDD25 N5 实战能手';
    else if (stats.lessonsDone >= 2) milestone = '\uD83C\uDF80 新标日初级上推进中';
    else if (stats.kanaDone >= 46) milestone = '\u2728 五十音入门达成';

    var heroMsg = '\u4F60\u5DF2\u7ECF\u5B66\u4F1A\u4E86 ' + stats.kanaDone + ' \u4E2A\u5047\u540D\u3001' + stats.wordsDone + ' \u4E2A\u8BCD\u548C ' + stats.lessonsDone + ' \u8282\u65B0\u6807\u65E5\u8BFE\u7A0B\uFF0C\u7EE7\u7EED\u52A0\u6CB9\uFF01';

    var pillars = [
      { n: '01', label: '五十音', sub: '打好发音根基', done: stats.kanaDone, total: stats.kanaTotal, link: '/learn', cta: '去学习 →' },
      { n: '02', label: '单词', sub: '积累核心词汇', done: stats.wordsDone, total: 300, link: '/learn/words', cta: '去学习 →' },
      { n: '03', label: '新标日语法', sub: '系统课循序渐进', done: stats.lessonsDone, total: stats.lessonsTotal, link: '/learn/lessons', cta: '去学习 →' },
      { n: '04', label: '实战练习', sub: '语法题库 & 微刷', done: Math.min(stats.quizTotal, 200), total: 200, link: '/practice', cta: '去练习 →' },
      { n: '05', label: '间隔巩固', sub: '遗忘曲线复习', done: stats.srsMature + stats.reviewDone, total: 100, link: '/review', cta: '去巩固 →' }
    ];

    var icons = [
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a9 9 0 0 1 9 9c0 4.97-4.03 9-9 9s-9-4.03-9-9a9 9 0 0 1 9-9z"/><path d="M12 6v6l4 2"/></svg>',
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>',
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.2h7.6l-6 4.8L16.4 19 12 14.8 7.6 19l1.4-4.8-6-4.8h7.6z"/></svg>'
    ];

    var pillarCards = pillars.map(function (p, idx) {
      var pct = p.total ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0;
      return '<div class="stats-pillar" data-act="goto" data-to="' + p.link + '">' +
        '<span class="stats-pillar-icon" aria-hidden="true">' + icons[idx] + '</span>' +
        '<div class="stats-pillar-main">' +
          '<div class="stats-pillar-title">' + esc(p.n + ' ' + p.label) + '</div>' +
          '<div class="stats-pillar-sub">' + esc(p.sub + ' · ' + p.done + ' / ' + p.total) + '</div>' +
          '<div class="stats-pillar-bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>' +
        '<span class="stats-pillar-cta">' + esc(p.cta) + '</span>' +
      '</div>';
    }).join('');

    var streakCard = '';
    if (global.YQ_STREAK_BADGE && typeof global.YQ_STREAK_BADGE.renderHomeStrip === 'function') {
      streakCard = '<div class="stats-streak-card">' + global.YQ_STREAK_BADGE.renderHomeStrip(streak) + '</div>';
    }

    var html = '<div class="pad stats-page">' +
      '<header class="stats-topbar">' +
        '<button type="button" class="stats-back" data-act="goto" data-to="/home">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>' +
          ' 返回主页' +
        '</button>' +
        '<span class="stats-top-title">我的学习进度</span>' +
        '<span class="stats-streak">连续 ' + streak + ' 天</span>' +
      '</header>' +
      '<section class="stats-hero">' +
        '<div class="stats-hero-title">' + milestone + '</div>' +
        '<p class="stats-hero-msg">' + heroMsg + '</p>' +
        '<div class="stats-progress"><i style="width:' + stats.overallPct + '%"></i></div>' +
      '</section>' +
      '<section class="stats-section">' +
        '<div class="stats-section-title">5 步学习闭环</div>' +
        '<div class="stats-pillars">' + pillarCards + '</div>' +
      '</section>' +
      streakCard +
      '</div>';

    return { html: html };
  }

  // The shared scroll helper reserves 58px; the roadmap adds a sticky back
  // bar above the map, so re-seat the active unit below the full stack once
  // the helper's own 30ms pass has run.
  function cpRoadmapScrollFix(activeUnitIndex) {
    if (!(activeUnitIndex > 0)) return;
    if (!global.document || !global.document.querySelector) return;
    var run = function () {
      var doc = global.document;
      var active = doc.querySelector('.cp-roadmap .cp-unit.is-current');
      if (!active) return;
      var sticky = doc.querySelector('.cp-rm-top');
      var reserve = 58;
      if (sticky && sticky.getBoundingClientRect) {
        reserve = Math.ceil(sticky.getBoundingClientRect().height) + 58;
      }
      var offset = global.pageYOffset || (doc.documentElement && doc.documentElement.scrollTop) || 0;
      var top = active.getBoundingClientRect().top + offset - reserve;
      if (top > 0 && typeof global.scrollTo === 'function') global.scrollTo(0, top);
    };
    if (typeof global.setTimeout === 'function') global.setTimeout(run, 90);
    else run();
  }

  // Shared node launcher — used by the cpNode action (home mini-rail, focal
  // CTA, roadmap rows) and by the celebration's "challenge next" button, so
  // every surface dispatches the exact same startCampaign* action.
  function cpLaunchNode(kind, unitId, lessonId) {
    var unit = findCampaignUnit(unitId);
    if (!unit) { YQ.toast('关卡数据还在准备'); return; }
    if (YQ.haptic) YQ.haptic(8);
    if (kind === 'lesson') {
      if (!unit.lesson || (lessonId && lessonId !== unit.lesson.i)) return;
      cpMark('yq_unit_lesson_' + unit.lesson.i, 'lesson');
      YQ.go('/lesson/' + encodeURIComponent(unit.lesson.i));
      return;
    }
    if (kind === 'kana') { startCampaignKana(unit); return; }
    if (kind === 'flick') { startCampaignFlick(unit); return; }
    if (kind === 's0words') { startCampaignWordDrill(unit); return; }
    if (kind === 'words') { startLessonWordsNode(unit); return; }
    if (kind === 'quiz') { startLessonQuizNode(unit); return; }
  }

  // ---------- Duolingo-style Stage Clear & node link-up celebration ----------
  var cpClearTimers = [];
  var cpClearOverlayEl = null;

  function cpClearSfxStage() {
    var sfx = global.YQ_SFX;
    if (!sfx) return;
    try {
      if (sfx.stageClear) sfx.stageClear();
      else if (sfx.fanfare) sfx.fanfare();
      else if (sfx.victory) sfx.victory();
      else if (sfx.clear) sfx.clear();
      if (sfx.confetti) sfx.confetti({ count: 44 });
      else if (sfx.burstConfetti) sfx.burstConfetti({ count: 44 });
    } catch (e) { /* audio unavailable */ }
  }

  function cpClearSfxLink() {
    var sfx = global.YQ_SFX;
    if (!sfx) return;
    try {
      if (sfx.nodeLink) sfx.nodeLink();
      else if (sfx.correct) sfx.correct(2);
      else if (sfx.tap) sfx.tap();
    } catch (e) { /* audio unavailable */ }
  }

  function cpDismissClearOverlay() {
    for (var i = 0; i < cpClearTimers.length; i++) clearTimeout(cpClearTimers[i]);
    cpClearTimers = [];
    if (cpClearOverlayEl && cpClearOverlayEl.parentNode) {
      cpClearOverlayEl.parentNode.removeChild(cpClearOverlayEl);
    }
    cpClearOverlayEl = null;
    var doc = global.document;
    var live = doc && doc.getElementById ? doc.getElementById('cp-clear-overlay') : null;
    if (live && live.parentNode) live.parentNode.removeChild(live);
  }

  function cpShowClearOverlay(info) {
    var doc = global.document;
    if (!doc || !doc.body || !info || !info.unit || !info.node) return;
    cpDismissClearOverlay();
    var unit = info.unit;
    var nodes = unit.nodes || [];
    var unitDone = 0;
    for (var d = 0; d < nodes.length; d++) if (nodes[d].done) unitDone++;
    var unitClear = info.nodeIdx >= nodes.length - 1;
    var nextNode = info.nextNode;
    var nextUnit = info.nextUnit;
    var kicker = unitClear ? 'UNIT CLEAR // 单元全通' : 'STAGE CLEAR // 节点通关';

    var path = '';
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var cls, emblem;
      if (i < info.nodeIdx) { cls = 'is-done'; emblem = '✓'; }
      else if (i === info.nodeIdx) { cls = 'is-current'; emblem = '★'; }
      else { cls = 'is-locked'; emblem = cpPad2(n.no); }
      if (i > 0) {
        path += '<div class="cp-cl-line' + (i <= info.nodeIdx ? ' is-done' : '') +
          '" data-cl-line="' + i + '"><span class="cp-cl-fill"></span></div>';
      }
      path += '<div class="cp-cl-step"><span class="cp-cl-node ' + cls + '" data-cl-node="' + i + '">' +
        emblem + '</span><span class="cp-cl-name">' + esc(n.title) + '</span></div>';
    }

    var nextUnitHtml = '';
    if (unitClear && nextUnit) {
      nextUnitHtml = '<div class="cp-cl-nextunit" data-cl-nextunit>' +
        '<span class="cp-cl-nu-kicker">下一单元已解锁</span>' +
        '<b>UNIT ' + cpPad2(info.unitIdx + 2) + ' · ' + esc(nextUnit.title) + '</b>' +
      '</div>';
    }

    var primary;
    if (nextNode && !nextUnit) {
      var nLesson = unit.lesson ? unit.lesson.i : '';
      primary = '<button type="button" class="cp-cl-cta" data-act="cpClearNext" data-kind="' + esc(nextNode.kind) +
        '" data-unit="' + esc(unit.id) + '" data-lesson="' + esc(nLesson) + '" data-node="' + nextNode.no + '">' +
        cpIconPlay(16) + '挑战下一关：' + esc(nextNode.title) + '</button>';
    } else if (nextNode && nextUnit) {
      var nuLesson = nextUnit.lesson ? nextUnit.lesson.i : '';
      primary = '<button type="button" class="cp-cl-cta" data-act="cpClearNext" data-kind="' + esc(nextNode.kind) +
        '" data-unit="' + esc(nextUnit.id) + '" data-lesson="' + esc(nuLesson) + '" data-node="' + nextNode.no + '">' +
        cpIconPlay(16) + '进入下一单元</button>';
    } else {
      primary = '<button type="button" class="cp-cl-cta" data-act="cpClearDismiss">' + cpIconPlay(16) + '返回主页</button>';
    }

    var ov = doc.createElement('div');
    ov.id = 'cp-clear-overlay';
    ov.innerHTML = '<div class="cp-cl-card" role="dialog" aria-modal="true" aria-label="节点通关庆祝">' +
      '<button type="button" class="cp-cl-x" data-act="cpClearDismiss" aria-label="关闭">✕</button>' +
      '<span class="cp-cl-kicker">' + kicker + '</span>' +
      '<h2 class="cp-cl-title">' + esc(info.node.title) + ' · 完成！</h2>' +
      '<div class="cp-cl-reward"><span class="cp-cl-xp">+20 XP</span>' +
        '<span class="cp-cl-progress">本单元 ' + unitDone + '/' + nodes.length + ' 关</span></div>' +
      '<div class="cp-cl-path">' + path + '</div>' +
      nextUnitHtml +
      '<div class="cp-cl-actions">' + primary +
        '<div class="cp-cl-row">' +
          '<button type="button" class="cp-cl-sub" data-act="cpClearRoadmap">查看完整路线</button>' +
          '<button type="button" class="cp-cl-sub" data-act="cpClearDismiss">返回主页</button>' +
        '</div>' +
      '</div>' +
    '</div>';
    ov.addEventListener('click', function (e) {
      if (e.target === ov) cpDismissClearOverlay();
    });
    doc.body.appendChild(ov);
    cpClearOverlayEl = ov;

    var clearedEl = ov.querySelector('[data-cl-node="' + info.nodeIdx + '"]');
    var linkEl = ov.querySelector('[data-cl-line="' + (info.nodeIdx + 1) + '"]');
    var nextEl = ov.querySelector('[data-cl-node="' + (info.nodeIdx + 1) + '"]');
    var nuEl = ov.querySelector('[data-cl-nextunit]');

    // Stage 1 (180ms): spring-pop the cleared node into emerald + fanfare.
    cpClearTimers.push(global.setTimeout(function () {
      if (clearedEl) { clearedEl.className = 'cp-cl-node is-cleared'; clearedEl.textContent = '✓'; }
      cpClearSfxStage();
      if (YQ.haptic) YQ.haptic(12);
      // Keep the confetti layer above the overlay backdrop.
      var layers = doc.querySelectorAll('.yq-confetti-layer');
      for (var li = 0; li < layers.length; li++) layers[li].style.zIndex = '960';
    }, 180));
    // Stage 2 (580ms): fill the connecting track over 520ms.
    cpClearTimers.push(global.setTimeout(function () {
      if (linkEl) linkEl.classList.add('is-linking');
    }, 580));
    // Stage 3 (1080ms): spring-pop the freshly unlocked next node.
    cpClearTimers.push(global.setTimeout(function () {
      if (nextEl) { nextEl.className = 'cp-cl-node is-unlocked'; nextEl.textContent = '★'; }
      if (nuEl) nuEl.classList.add('is-unlocked');
      cpClearSfxLink();
    }, 1080));
  }

  // =====================================================================
  // 每日页（与 /home 完全一致的阶段自适应计划）
  // =====================================================================
  function dailyScreen() {
    var plan = stagePlan();
    return '<div class="pad daily">' +
      pageHead('今日计划', '按当前阶段循序推进 · 不堆任务') +
      renderStagePlanCard(plan, stagePlanMeta()) +
    '</div>';
  }

  // =====================================================================
  // 入门：五十音
  // =====================================================================
  function learn() { return learnKana(); }

  // Legacy cross-section tab strip: intentionally disabled. These four tabs
  // duplicated the bottom navigation and made /learn jump straight into the
  // dictionary. Kept as a no-op so older callers/guide code cannot break.
  function learnTabs() {
    return '';
  }

  function kanaKey(type, k) { return type + ':' + k; }

  // ---------- 五十音：平片同显 / 训练模式 / 卡拉OK 接线 ----------
  function toKatakanaStr(str) {
    var s = String(str || ''), out = '';
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code >= 0x3041 && code <= 0x3096) out += String.fromCharCode(code + 0x60);
      else out += s.charAt(i);
    }
    return out;
  }

  // Pure ES5 Hepburn romaji for the lesson script-aid toggle. Katakana is
  // folded to hiragana first; yoon, sokuon (っ) and ー are handled inline.
  var KANA_ROMAJI = {
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
    'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
    'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
    'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
    'や': 'ya', 'ゆ': 'yu', 'よ': 'yo', 'ら': 'ra', 'り': 'ri',
    'る': 'ru', 'れ': 're', 'ろ': 'ro', 'わ': 'wa', 'を': 'wo', 'ん': 'n',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
    'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
    'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
    'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゎ': 'wa', 'ゔ': 'vu',
    'ゐ': 'wi', 'ゑ': 'we'
  };
  var YOON_ROMAJI = {
    'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
    'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
    'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
    'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
    'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
    'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
    'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
    'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
    'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
    'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo',
    'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
    'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
    'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
    'てぃ': 'ti', 'でぃ': 'di', 'とぅ': 'tu', 'どぅ': 'du',
    'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo'
  };
  function kanaToRomaji(str) {
    var s = String(str || '');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var code = ch.charCodeAt(0);
      if (code >= 0x30A1 && code <= 0x30F6) ch = String.fromCharCode(code - 0x60);
      var next = s.charAt(i + 1);
      var nc = next.charCodeAt(0);
      if (nc >= 0x30A1 && nc <= 0x30F6) next = String.fromCharCode(nc - 0x60);
      var pair = ch + next;
      if (YOON_ROMAJI[pair]) { out += YOON_ROMAJI[pair]; i++; continue; }
      if (ch === 'っ') {
        var rest = kanaToRomaji(s.slice(i + 1));
        var first = rest.charAt(0).toLowerCase();
        if (first && 'aiueo'.indexOf(first) < 0) out += (first === 'c' ? 't' : first);
        continue;
      }
      if (ch === 'ー') {
        var prev = out.charAt(out.length - 1).toLowerCase();
        if (prev && 'aiueo'.indexOf(prev) >= 0) out += prev;
        continue;
      }
      if (KANA_ROMAJI[ch] != null) { out += KANA_ROMAJI[ch]; continue; }
      out += ch;
    }
    return out;
  }

  // 新版本默认「平片同显」；老用户若显式选过片假名则保留其选择。
  function currentKanaType() {
    var stored = state.settings.kanaType || 'hira';
    if (state.settings.kanaTypeTouched) {
      return stored === 'kata' ? 'kata' : (stored === 'both' ? 'both' : 'hira');
    }
    return stored === 'kata' ? 'kata' : 'both';
  }

  var KANA_PAIRS_CACHE = null;
  var KANA_PAIR_BY_HIRA = {};
  var KANA_PAIR_BY_KATA = {};
  // 平假名/片假名按数据表顺序一一配对（两表的清音〜拗音结构完全对齐）。
  function allKanaPairs() {
    if (KANA_PAIRS_CACHE) return KANA_PAIRS_CACHE;
    var hiraList = D.kanaList('hira');
    var kataList = D.kanaList('kata');
    var out = [];
    for (var i = 0; i < hiraList.length; i++) {
      var h = hiraList[i] || {};
      if (!h.k) continue;
      var kt = kataList[i] || {};
      var pair = {
        hira: h.k,
        kata: kt.k || toKatakanaStr(h.k),
        romaji: h.r || '',
        r: h.r || '',
        k: h.k,
        group: h.group || '',
        groupName: h.groupName || ''
      };
      out.push(pair);
      KANA_PAIR_BY_HIRA[pair.hira] = pair;
      KANA_PAIR_BY_KATA[pair.kata] = pair;
    }
    KANA_PAIRS_CACHE = out;
    return out;
  }

  function kanaPairFor(ch, type) {
    allKanaPairs();
    if (type === 'kata' && KANA_PAIR_BY_KATA[ch]) return KANA_PAIR_BY_KATA[ch];
    if (KANA_PAIR_BY_HIRA[ch]) return KANA_PAIR_BY_HIRA[ch];
    if (KANA_PAIR_BY_KATA[ch]) return KANA_PAIR_BY_KATA[ch];
    return {
      hira: type === 'kata' ? toHiraganaStr(ch) : ch,
      kata: type === 'kata' ? ch : toKatakanaStr(ch),
      romaji: '', r: '', k: ch
    };
  }

  function kanaLevel(ch) {
    var kd = global.YQ.KanaDrills;
    if (kd && typeof kd.masteryLevel === 'function') {
      try {
        var lv = Number(kd.masteryLevel(ch));
        if (isFinite(lv)) return Math.max(0, Math.min(3, Math.round(lv)));
      } catch (e) {}
    }
    return 0;
  }

  function kanaWeak(ch) {
    var kd = global.YQ.KanaDrills;
    if (kd && typeof kd.isWeak === 'function') {
      try { return !!kd.isWeak(ch); } catch (e) {}
    }
    return false;
  }

  function kanaWeakCount() {
    var list = allKanaPairs(), n = 0;
    for (var i = 0; i < list.length; i++) {
      if (kanaWeak(list[i].hira) || kanaWeak(list[i].kata)) n++;
    }
    return n;
  }

  function openKanaMode(mode, opts) {
    mode = String(mode || '');
    var kd = global.YQ.KanaDrills;
    if (!kd) { YQ.toast('五十音训练模块正在加载，请稍后再试'); return; }
    var fn = mode === 'sync' ? kd.openSyncDrill
      : (mode === 'sprint' ? kd.openSprint
      : (mode === 'pairs' ? kd.openMinimalPairs
      : (mode === 'weak' ? kd.openWeakDrill : null)));
    if (typeof fn !== 'function') { YQ.toast('该训练模式暂未就绪'); return; }
    try { fn.call(kd, opts || {}); } catch (e) { if (global.console) console.error(e); }
  }

  function currentWordLevel() {
    return state.settings.wordScope === 'learned' ? 'LEARNED' : (state.settings.wordLevel || 'ALL');
  }

  function openWordMode(mode, level) {
    mode = String(mode || '');
    var wd = global.YQ.WordDrills;
    if (!wd) { YQ.toast('单词训练模块正在加载，请稍后再试'); return; }
    var fn = mode === 'tiles' ? wd.openTiles : (mode === 'quick' ? wd.openQuickCards : null);
    if (typeof fn !== 'function') { YQ.toast('该训练模式暂未就绪'); return; }
    try { fn.call(wd, { level: level || 'ALL' }); } catch (e) { if (global.console) console.error(e); }
  }

  function karaokeHtmlFor(text) {
    var raw = String(text || '');
    if (global.YQ && typeof global.YQ.karaokeHtml === 'function') {
      try { return global.YQ.karaokeHtml(raw); } catch (e) {}
    }
    return esc(raw);
  }

  function closestAttr(node, attr) {
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute(attr) !== null) return node;
      node = node.parentNode;
    }
    return null;
  }

  function learnKana() {
    ensureScreensMicroStyles();
    var tab = kanaScreenTab === 'table' ? 'table' : 'drill';
    var allKana = allKanaPairs();

    var tabs = '<div class="seg hg-tabs">' +
      '<button type="button" class="seg-btn' + (tab === 'drill' ? ' on' : '') + '" data-act="kanaTab" data-v="drill">继续闯关</button>' +
      '<button type="button" class="seg-btn' + (tab === 'table' ? ' on' : '') + '" data-act="kanaTab" data-v="table">五十音总表</button>' +
    '</div>';

    if (tab === 'drill') {
      var stats = kanaLearnedStats(allKana);
      var next = kanaNextGroup(allKana, 5);
      var nextLabel = next.map(function (p) { return p.hira + ' / ' + p.kata; }).join(' · ');
      var drillHero = '<section class="hg-hero-drill">' +
        '<div data-guide="kana-hero">' +
          '<h2 class="hg-micro-title">继续下一组假名 · 5 字</h2>' +
          '<p class="hg-micro-sub">每天 5 个假名，平片同步点亮。</p>' +
          '<div class="hg-micro-levelrow">' +
            '<span class="hg-lvl-pill">已掌握 ' + stats.done + ' / ' + stats.total + '</span>' +
            '<span class="hg-drill-progress">平 ' + stats.hira + ' · 片 ' + stats.kata + '</span>' +
          '</div>' +
          '<div class="hg-drill-next">下一组 <b>' + esc(nextLabel || '全部已掌握 · 随机巩固') + '</b></div>' +
        '</div>' +
        '<button type="button" class="btn primary hg-micro-cta" data-act="kanaMicro5">▶ 开始本组假名 · 5 字</button>' +
      '</section>';
      var drillModes = '<div class="hg-drill-grid" data-guide="kana-modes">' +
        '<button type="button" class="hg-drill-card" data-kana-mode="sync"><em>01</em><b>平片同步练</b><span>12 题 · 自动追平片假名</span></button>' +
        '<button type="button" class="hg-drill-card" data-kana-mode="sprint"><em>02</em><b>听音辨形</b><span>60 秒 · 听音抢答</span></button>' +
        '<button type="button" class="hg-drill-card" data-kana-mode="pairs"><em>03</em><b>混淆专练</b><span>清浊 / 长短 / 促音对比</span></button>' +
      '</div>';
      var tableLink = '<button type="button" class="hg-kana-link" data-act="kanaTab" data-v="table" data-guide="kana-grid">' +
        '<span><b>五十音总表 · ' + allKana.length + ' 组平片</b><span>查字源 / 笔顺 / 口诀 →</span></span>' +
        '<span aria-hidden="true">→</span>' +
      '</button>';
      return '<div class="pad">' + tabs + drillHero + drillModes + tableLink + '</div>';
    }

    var type = currentKanaType();
    var group = state.settings.kanaGroup || 'seion';
    var dataType = type === 'kata' ? 'kata' : 'hira';
    var groups = D.kanaGroups(dataType);
    var cur = groups.filter(function (g) { return g.id === group; })[0] || groups[0];
    var data = global.YQ_KANA[dataType];
    var mastered = state.kana.mastered;

    var hero = (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.renderHeroSummary === 'function')
      ? global.YQ.KanaDrills.renderHeroSummary(allKana) : '';
    var modeBar = (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.renderModeBar === 'function')
      ? global.YQ.KanaDrills.renderModeBar() : '';

    var groupTabs = '<div class="tabs-scroll">' + groups.map(function (g) {
      return '<button class="tab-chip' + (g.id === cur.id ? ' on' : '') + '" data-act="setKanaGroup" data-v="' + g.id + '">' + g.name + '</button>';
    }).join('') + '</div>';

    var head = '<div class="kana-colhead"><span></span>' + cur.cols.map(function (c) {
      return '<span>' + esc(c) + '</span>';
    }).join('') + '</div>';

    var rows = cur.rows.map(function (row) {
      var cells = row.cells.map(function (cell) {
        if (!cell) return '<span class="kana-cell empty"></span>';
        if (type === 'both') {
          var pair = KANA_PAIR_BY_HIRA[cell[0]] || kanaPairFor(cell[0], 'hira');
          var hira = pair.hira, kata = pair.kata, romaji = cell[1] || pair.romaji;
          var hLevel = kanaLevel(hira), kLevel = kanaLevel(kata);
          var heat = Math.min(hLevel, kLevel);
          var bothOn = !!mastered[kanaKey('hira', hira)] && !!mastered[kanaKey('kata', kata)];
          var weak = kanaWeak(hira) || kanaWeak(kata);
          var lag = kLevel < hLevel;
          return '<button class="kana-cell kana-cell-dual kana-heat-' + heat + (bothOn ? ' mastered' : '') +
            '" data-act="kanaDetail" data-k="' + esc(hira) + '" data-kata="' + esc(kata) +
            '" data-r="' + esc(romaji) + '" data-type="both">' +
            '<span class="k">' + esc(hira) + '</span>' +
            '<span class="kata">' + esc(kata) + '</span>' +
            '<span class="r">' + esc(romaji) + '</span>' +
            (weak ? '<span class="kana-dot-weak" title="易错假名"></span>'
              : (lag ? '<span class="kana-lag-dot" title="片假名落后于平假名"></span>' : '')) +
            '</button>';
        }
        var key = kanaKey(type, cell[0]);
        var on = !!mastered[key];
        var level = kanaLevel(cell[0]);
        return '<button class="kana-cell kana-heat-' + level + (on ? ' mastered' : '') +
          '" data-act="kanaDetail" data-k="' + esc(cell[0]) + '" data-r="' + esc(cell[1]) +
          '" data-type="' + type + '">' +
          '<span class="k">' + esc(cell[0]) + '</span><span class="r">' + esc(cell[1]) + '</span>' +
          (kanaWeak(cell[0]) ? '<span class="kana-dot-weak" title="易错假名"></span>' : '') +
          '</button>';
      }).join('');
      return '<div class="kana-row"><span class="kana-label">' + esc(row.label) + '</span>' + cells + '</div>';
    }).join('');

    var footText;
    if (type === 'both') {
      var allHira = 0, doneHira = 0, doneKata = 0;
      allKana.forEach(function (p) {
        allHira++;
        if (mastered[kanaKey('hira', p.hira)]) doneHira++;
        if (mastered[kanaKey('kata', p.kata)]) doneKata++;
      });
      footText = '平假名 ' + doneHira + ' / ' + allHira + ' · 片假名 ' + doneKata + ' / ' + allHira;
    } else {
      var done = 0, all = 0;
      D.kanaList(type).forEach(function (k) { all++; if (mastered[kanaKey(type, k.k)]) done++; });
      footText = '已掌握 ' + done + ' / ' + all;
    }

    var hint = type === 'both'
      ? '平假名 + 片假名同屏对照，点格子看双字源、口诀、发音要领与易混对比。'
      : ((data && data.hint) || '');

    return '<div class="pad">' +
      tabs +
      '<div data-guide="kana-hero">' + hero + '</div>' +
      '<div class="card kana-card">' +
        '<div class="seg small">' +
          '<button class="seg-btn' + (type === 'both' ? ' on' : '') + '" data-act="setKanaType" data-v="both">平片同显</button>' +
          '<button class="seg-btn' + (type === 'hira' ? ' on' : '') + '" data-act="setKanaType" data-v="hira">平假名</button>' +
          '<button class="seg-btn' + (type === 'kata' ? ' on' : '') + '" data-act="setKanaType" data-v="kata">片假名</button>' +
        '</div>' +
        '<div class="muted tiny kana-hint">' + esc(hint) + '</div>' +
        '<div data-guide="kana-modes">' + modeBar + '</div>' +
        groupTabs +
        '<div class="kana-grid cols-' + cur.cols.length + '" data-guide="kana-grid">' + head + rows + '</div>' +
        '<div class="kana-foot"><span class="muted tiny">' + esc(footText) + '</span>' +
          '<button class="btn ghost xs" data-act="kanaReset">清空标记</button></div>' +
      '</div>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="kanaPractice">假名练习</button>' +
        '<button class="btn ghost" data-act="writePickMode">手写练习</button>' +
      '</div>' +
      '</div>';
  }

  // ---------- 入门：单词（五十音分类词典 + 已学单词） ----------
  var KANA_ROWS = [
    { id: 'a',  label: 'あ', title: 'あ行 · あ〜お', chars: 'あいうえおぁぃぅぇぉゔ' },
    { id: 'ka', label: 'か', title: 'か行 · か〜ご', chars: 'かきくけこがぎぐげご' },
    { id: 'sa', label: 'さ', title: 'さ行 · さ〜ぞ', chars: 'さしすせそざじずぜぞ' },
    { id: 'ta', label: 'た', title: 'た行 · た〜ど', chars: 'たちつてとだぢづでどっ' },
    { id: 'na', label: 'な', title: 'な行 · な〜の', chars: 'なにぬねの' },
    { id: 'ha', label: 'は', title: 'は行 · は〜ぽ', chars: 'はひふへほばびぶべぼぱぴぷぺぽ' },
    { id: 'ma', label: 'ま', title: 'ま行 · ま〜も', chars: 'まみむめも' },
    { id: 'ya', label: 'や', title: 'や行 · や〜よ', chars: 'やゆよゃゅょ' },
    { id: 'ra', label: 'ら', title: 'ら行 · ら〜ろ', chars: 'らりるれろ' },
    { id: 'wa', label: 'わ', title: 'わ行 · わ〜ん', chars: 'わをんゎゐゑ' }
  ];
  var KANA_ROW_MAP = {};
  var KANA_CHAR_TO_ROW = {};
  KANA_ROWS.forEach(function (row, idx) {
    row.order = idx;
    KANA_ROW_MAP[row.id] = row;
    for (var i = 0; i < row.chars.length; i++) KANA_CHAR_TO_ROW[row.chars.charAt(i)] = row.id;
  });

  function toHiraganaStr(str) {
    var s = String(str || '');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code >= 0x30A1 && code <= 0x30F6) out += String.fromCharCode(code - 0x60);
      else out += s.charAt(i);
    }
    return out;
  }

  function kanaRowOfWord(v) {
    var h = toHiraganaStr((v && (v.r || v.w)) || '').trim();
    for (var i = 0; i < h.length; i++) {
      var rid = KANA_CHAR_TO_ROW[h.charAt(i)];
      if (rid) return rid;
    }
    return 'other';
  }

  function buildLearnedWordsList() {
    var byKey = {};
    var out = [];
    var allVocab = global.YQ_VOCAB || [];
    var vocabLookup = {};
    for (var i = 0; i < allVocab.length; i++) {
      var it = allVocab[i];
      if (!it) continue;
      vocabLookup[it.w + '|' + it.r] = it;
      if (!vocabLookup[it.w]) vocabLookup[it.w] = it;
    }

    function upsert(v, tag) {
      if (!v || !v.w) return;
      var r = v.r || '';
      var k = v.w + '|' + r;
      if (!byKey[k]) {
        byKey[k] = {
          w: v.w, r: r, m: v.m || '', lv: v.lv || v.l || 'N5', ex: v.ex || '',
          tags: tag ? [tag] : []
        };
        out.push(byKey[k]);
      } else {
        if (tag && byKey[k].tags.indexOf(tag) < 0) byKey[k].tags.push(tag);
        if (!byKey[k].m && v.m) byKey[k].m = v.m;
        if (!byKey[k].ex && v.ex) byKey[k].ex = v.ex;
      }
    }

    // 1. Marked known in flash cards / daily words
    var knownKeys = Object.keys(state.words.known || {});
    for (var ki = 0; ki < knownKeys.length; ki++) {
      var kk = knownKeys[ki];
      if (!state.words.known[kk]) continue;
      var found = vocabLookup[kk];
      if (found) upsert(found, '已认识');
      else {
        var parts = kk.split('|');
        upsert({ w: parts[0], r: parts[1] || '', m: '', lv: 'N5' }, '已认识');
      }
    }

    // 2. Tracked / reviewed in FSRS SRS engine
    if (global.YQ_SRS && typeof global.YQ_SRS.getAllCards === 'function') {
      try {
        var cards = global.YQ_SRS.getAllCards() || [];
        for (var ci = 0; ci < cards.length; ci++) {
          var c = cards[ci];
          if (!c || (c.type !== 'v' && c.type !== 'u') || !c.w) continue;
          var label = (c.reps || 0) >= 2 ? '已掌握' : ((c.reps || 0) >= 1 ? '已复习' : '复习中');
          upsert({ w: c.w, r: c.r || '', m: c.m || '', lv: c.lv || 'N5', ex: c.ex || '' }, label);
        }
      } catch (e) {}
    }

    // 3. Saved in wordbook
    var saved = state.words.saved || [];
    for (var si = 0; si < saved.length; si++) {
      var sv = saved[si];
      if (!sv || !sv.w) continue;
      var full = vocabLookup[sv.w + '|' + (sv.r || '')] || sv;
      upsert(full, '已收藏');
    }

    return out;
  }

  function sortDictWords(arr) {
    return arr.slice().sort(function (a, b) {
      var ra = kanaRowOfWord(a), rb = kanaRowOfWord(b);
      var oa = KANA_ROW_MAP[ra] ? KANA_ROW_MAP[ra].order : 99;
      var ob = KANA_ROW_MAP[rb] ? KANA_ROW_MAP[rb].order : 99;
      if (oa !== ob) return oa - ob;
      var ha = toHiraganaStr(a.r || a.w);
      var hb = toHiraganaStr(b.r || b.w);
      return ha < hb ? -1 : (ha > hb ? 1 : 0);
    });
  }

  function renderWordItem(v, isLearnedView) {
    var saved = state.words.saved.some(function (s) { return s.w === v.w && s.r === v.r; });
    var known = !!(state.words.known && (state.words.known[v.w + '|' + v.r] || state.words.known[v.w]));
    var ex = v.ex ? String(v.ex) : '';
    var meaning = String(v.m || '');
    var tagsHtml = '';
    if (isLearnedView && v.tags && v.tags.length) {
      tagsHtml = v.tags.slice(0, 2).map(function (t) {
        return '<span class="wd-tag' + (t === '已掌握' || t === '已认识' ? ' ok' : '') + '">' + esc(t) + '</span>';
      }).join('');
    } else if (known) {
      tagsHtml = '<span class="wd-tag ok">已学</span>';
    }
    return '<div class="word-card' + (ex ? ' has-ex' : '') + '">' +
      '<div class="word-row">' +
        '<button class="word-main" data-act="wordDetail" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' +
          '<span class="w">' + rubyW(v.w, v.r) + (v.lv ? ' <em class="wd-lv">' + esc(v.lv) + '</em>' : '') + tagsHtml + '</span>' +
          '<span class="r">' + esc(v.r) + '</span>' +
          '<span class="m">' + esc(meaning.split('；').slice(0, 2).join('；')) + '</span>' +
        '</button>' +
        pitch(v.w,v.r) + YQ.speechButton('mini-speak', '朗读单词', v.w, { isJa: true, reading: v.r }) +
        srsEnroll(v.w, v.r, meaning, v.lv, ex) +
        '<button class="star-btn' + (saved ? ' on' : '') + '" data-act="toggleWord" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' + (saved ? '★' : '☆') + '</button>' +
      '</div>' +
      (ex ? '<div class="word-ex"><span>例：' + ruby(ex) + '</span>' +
        YQ.speechButton('mini-speak', '朗读例句', ex, { isJa: true }) + '</div>' : '') +
      '</div>';
  }

  function learnWords() {
    ensureScreensMicroStyles();
    var tab = wordsScreenTab === 'dict' ? 'dict' : 'drill';
    var tabs = '<div class="seg hg-tabs" data-guide="words-tab-switch">' +
      '<button type="button" class="seg-btn' + (tab === 'drill' ? ' on' : '') + '" data-act="wordsTab" data-v="drill">今日微背词</button>' +
      '<button type="button" class="seg-btn' + (tab === 'dict' ? ' on' : '') + '" data-act="wordsTab" data-v="dict">词库查词</button>' +
    '</div>';
    var afterGuide = function () {
      if (wordsGuideTried) return;
      if (!global.YQ_GUIDE || typeof global.YQ_GUIDE.maybeAutoShowDrill !== 'function') return;
      wordsGuideTried = true;
      try { global.YQ_GUIDE.maybeAutoShowDrill('words-first'); } catch (e) { /* guide is optional */ }
    };

    if (tab === 'drill') {
      var microLevel = microWordLevelValue();
      var microPool = microWordPool(microLevel);
      var previewWords = [];
      for (var pi = 0; pi < microPool.length && previewWords.length < 5; pi++) {
        if (!isWordKnown(microPool[pi])) previewWords.push(microPool[pi]);
      }
      if (!previewWords.length) previewWords = microPool.slice(0, 5);
      var knownCount = 0;
      for (var ki = 0; ki < microPool.length; ki++) if (isWordKnown(microPool[ki])) knownCount++;
      var levelText = microLevel === 'ALL' ? 'N5–N1' : microLevel;
      var previewHtml = previewWords.map(function (v) {
        return '<span class="pitch-pair"><button type="button" class="hg-word-chip" data-act="speak" data-ja="1" data-text="' +
          esc(v.w) + '" data-reading="' + esc(v.r || '') + '"><b>' + rubyW(v.w, v.r) + '</b><em>' + esc(v.r || '') + '</em></button>'+pitch(v.w,v.r)+'</span>';
      }).join('');
      var microHero = '<section class="hg-hero-drill" data-guide="words-micro-hero">' +
        '<h2 class="hg-micro-title">今日微背词 · 5 词</h2>' +
        '<p class="hg-micro-sub">5 个' + esc(levelText) + '词 · 约 2 分钟。</p>' +
        '<div class="hg-micro-levelrow">' +
          '<span class="hg-lvl-pill">' + esc(levelText) + '</span>' +
          '<span class="hg-drill-progress">已认识 ' + fmt(knownCount) + ' / ' + fmt(microPool.length) + '</span>' +
        '</div>' +
        (previewHtml ? '<div class="hg-words-preview">' + previewHtml + '</div>' : '') +
        '<button type="button" class="btn primary hg-micro-cta" data-act="wordsMicro5">▶ 开始今日微背词 · 5 词</button>' +
      '</section>';
      var microModes = '<div class="hg-drill-grid cols-2" data-guide="word-modes">' +
        '<button type="button" class="hg-drill-card" data-word-mode="tiles"><em>01</em><b>字块拼词</b><span>拆假名拼真词</span></button>' +
        '<button type="button" class="hg-drill-card" data-word-mode="quick"><em>02</em><b>快刷词卡</b><span>三档自评过词</span></button>' +
      '</div>';
      return {
        html: '<div class="pad">' + tabs + microHero + microModes + '</div>',
        after: afterGuide
      };
    }

    var wordScope = state.settings.wordScope || 'dict';
    var level = state.settings.wordLevel || 'ALL';
    var kanaRow = state.settings.wordKanaRow || 'all';
    var q = (state.settings.wordQuery || '').trim();
    var qLower = q.toLowerCase();
    var qHira = toHiraganaStr(qLower);

    var learnedAll = buildLearnedWordsList();
    var basePool = wordScope === 'learned'
      ? learnedAll.filter(function (v) { return level === 'ALL' || v.lv === level; })
      : D.vocabOfLevel(level);

    // Compute per-kana-row counts for the current level + scope before filtering by kanaRow
    var rowCounts = {};
    for (var bi = 0; bi < basePool.length; bi++) {
      var rid = kanaRowOfWord(basePool[bi]);
      rowCounts[rid] = (rowCounts[rid] || 0) + 1;
    }

    var filtered = basePool.filter(function (v) {
      if (kanaRow !== 'all' && kanaRowOfWord(v) !== kanaRow) return false;
      if (!qLower) return true;
      var w = String(v.w || '').toLowerCase();
      var r = String(v.r || '').toLowerCase();
      var m = String(v.m || '').toLowerCase();
      return w.indexOf(qLower) >= 0 || r.indexOf(qLower) >= 0 ||
        toHiraganaStr(r).indexOf(qHira) >= 0 || m.indexOf(qLower) >= 0;
    });

    var sorted = sortDictWords(filtered);
    var total = sorted.length;
    var visible = sorted.slice(0, vocabShown);

    // Group visible words by kana row so dictionary entries stay neatly organized together
    var rowsHtml = '';
    var lastRow = null;
    for (var vi = 0; vi < visible.length; vi++) {
      var item = visible[vi];
      var itemRow = kanaRowOfWord(item);
      if (itemRow !== lastRow) {
        var meta = KANA_ROW_MAP[itemRow];
        var hdrTitle = meta ? meta.title : '其他 · 符号/外来';
        var hdrCount = rowCounts[itemRow] || 0;
        rowsHtml += '<div class="dict-group-hd"><b>' + esc(hdrTitle) + '</b><span>' + fmt(hdrCount) + ' 词</span></div>';
        lastRow = itemRow;
      }
      rowsHtml += renderWordItem(item, wordScope === 'learned');
    }

    var scopeSeg = '<div class="seg small" data-guide="word-tabs">' +
      '<button type="button" class="seg-btn' + (wordScope === 'dict' ? ' on' : '') + '" data-act="setWordScope" data-v="dict">五十音词典</button>' +
      '<button type="button" class="seg-btn' + (wordScope === 'learned' ? ' on' : '') + '" data-act="setWordScope" data-v="learned">已学单词 (' + fmt(learnedAll.length) + ')</button>' +
    '</div>';

    var kanaBar = '<div class="dict-kana-grid">' +
      '<button type="button" class="dk-btn' + (kanaRow === 'all' ? ' on' : '') + '" data-act="setWordKanaRow" data-v="all"><b>全</b><span>' + fmt(basePool.length) + '</span></button>' +
      KANA_ROWS.map(function (kr) {
        var cnt = rowCounts[kr.id] || 0;
        return '<button type="button" class="dk-btn' + (kanaRow === kr.id ? ' on' : '') + (cnt === 0 ? ' dim' : '') + '" data-act="setWordKanaRow" data-v="' + kr.id + '"><b>' + kr.label + '</b><span>' + cnt + '</span></button>';
      }).join('') +
    '</div>';

    var scopeText = (wordScope === 'learned' ? '已学单词' : '离线词典') + ' · ' +
      (level === 'ALL' ? 'N5–N1 全部' : level) +
      (kanaRow !== 'all' && KANA_ROW_MAP[kanaRow] ? ' · ' + KANA_ROW_MAP[kanaRow].label + '行' : '');

    var emptyBlock = wordScope === 'learned' && learnedAll.length === 0
      ? empty('还没有已学单词', '去「每日学习」背词、在复习中打卡或点 ☆ 收藏后会自动归入这里')
      : empty('没有找到匹配单词', '试试切换假名行、级别或换个关键词');

    return {
      html: '<div class="pad">' +
      tabs +
      scopeSeg +
      '<div class="card dict-panel">' +
        '<div class="tabs-scroll" style="margin-bottom:8px">' +
          '<button type="button" class="tab-chip' + (level === 'ALL' ? ' on' : '') + '" data-act="setWordLevel" data-v="ALL">全部</button>' +
          ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
            return '<button type="button" class="tab-chip' + (lv === level ? ' on' : '') + '" data-act="setWordLevel" data-v="' + lv + '">' + lv + '</button>';
          }).join('') +
        '</div>' +
        '<input class="input" id="vocab-search" placeholder="查词典：输入日文、假名或中文释义" value="' + esc(q) + '">' +
        kanaBar +
        '<div class="muted tiny" style="margin-top:8px">命中 <b>' + fmt(total) + '</b> 词 · ' + esc(scopeText) + '</div>' +
      '</div>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="startFlash">' + (wordScope === 'learned' ? '复习已学闪卡' : '记忆模式') + '</button>' +
        '<button class="btn ghost" data-act="startVocabQuiz">' + (wordScope === 'learned' ? '抽测已学单词' : '单词测试') + '</button>' +
      '</div>' +
      '<div class="word-list" data-guide="word-list">' + (rowsHtml || emptyBlock) + '</div>' +
      (visible.length < total ? '<button class="btn ghost wide" data-act="vocabMore">加载更多（已显 ' + visible.length + ' / ' + total + '）</button>' : '') +
      '</div>',
      after: afterGuide
    };
  }

  // ---------- 入门：汉字（优先呈现已学词中出现过的汉字） ----------
  var kanjiFilter = 'INHERITED';
  var kanjiShown = 120;

  function inheritedKanjiData() {
    var progress = global.YQ && global.YQ.Progress;
    if (!progress || typeof progress.getInheritedKanji !== 'function') {
      return { list: [], sources: {} };
    }
    try {
      var data = progress.getInheritedKanji() || {};
      return {
        list: Array.isArray(data.list) ? data.list : [],
        sources: data.sources && typeof data.sources === 'object' ? data.sources : {}
      };
    } catch (e) {
      return { list: [], sources: {} };
    }
  }

  function kanjiReading(k) {
    var on = Array.isArray(k.on) ? k.on.slice(0, 2).join('・') : '';
    var kun = Array.isArray(k.kun) ? k.kun.slice(0, 1).join('・') : '';
    return [on, kun].filter(Boolean).join(' · ');
  }

  function kanjiSourceBadge(k, inherited) {
    var source = inherited.sources ? inherited.sources[k.c] : '';
    var word = Array.isArray(source) ? (source.filter(Boolean)[0] || '') : (source || '');
    return word ? '<div class="kanji-from-word">出自：' + esc(word) + '</div>' : '';
  }

  function learnKanji() {
    var inherited = inheritedKanjiData();
    var all = Array.isArray(global.YQ_KANJI) ? global.YQ_KANJI : [];
    var inheritedCount = inherited.list.length;
    var levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
    var counts = {};

    all.forEach(function (k) {
      var lv = k && k.lv ? k.lv : 'N5';
      counts[lv] = (counts[lv] || 0) + 1;
    });

    var list;
    if (kanjiFilter === 'INHERITED') {
      list = inherited.list.slice();
    } else {
      list = all.filter(function (k) { return kanjiFilter === 'ALL' || (k.lv || 'N5') === kanjiFilter; });
      // Characters already seen in learned words surface first.
      list.sort(function (a, b) {
        return (inherited.sources[b.c] ? 1 : 0) - (inherited.sources[a.c] ? 1 : 0);
      });
    }

    var total = list.length;
    var visible = list.slice(0, kanjiShown);
    var tiles = visible.map(function (k) {
      if (!k || !k.c) return '';
      var reading = kanjiReading(k);
      return '<div class="v2-card v2-kanji">' +
        '<span class="v2-icon">' + esc(k.lv || 'KANJI') + (k.s ? ' · ' + k.s + '画' : '') + '</span>' +
        '<b class="v2-name" style="font-size:30px;line-height:1.15">' + esc(k.c) + '</b>' +
        (reading ? '<span class="v2-desc">' + esc(reading) + '</span>' : '') +
        kanjiSourceBadge(k, inherited) +
      '</div>';
    }).join('');

    var filterBar = '<div class="tabs-scroll" role="tablist" aria-label="汉字级别筛选">' +
      '<button type="button" class="tab-chip' + (kanjiFilter === 'INHERITED' ? ' on' : '') + '" data-act="setKanjiFilter" data-v="INHERITED">已学词中出现 (' + inheritedCount + ')</button>' +
      '<button type="button" class="tab-chip' + (kanjiFilter === 'ALL' ? ' on' : '') + '" data-act="setKanjiFilter" data-v="ALL">全部 (' + all.length + ')</button>' +
      levels.map(function (lv) {
        return '<button type="button" class="tab-chip' + (kanjiFilter === lv ? ' on' : '') + '" data-act="setKanjiFilter" data-v="' + lv + '">' + lv + ' (' + (counts[lv] || 0) + ')</button>';
      }).join('') +
    '</div>';

    var emptyBlock = kanjiFilter === 'INHERITED'
      ? empty('还没有从已学词中继承汉字', '先完成一课或背几个单词，这里会自动收拢它们出现过的汉字')
      : empty('没有找到汉字', '换一个级别看看吧');

    return '<div class="pad">' +
      learnTabs('/learn/kanji') +
      pageHead('汉字', 'N5–N1 常用汉字 · 已学词中出现 ' + inheritedCount + ' 个') +
      '<div class="card dict-panel">' + filterBar +
        '<div class="muted tiny" style="margin-top:8px">命中 <b>' + fmt(total) + '</b> 个汉字' +
          (kanjiFilter === 'ALL' ? ' · 已学词来源优先' : '') + '</div>' +
      '</div>' +
      (tiles ? '<div class="v2-grid">' + tiles + '</div>' : emptyBlock) +
      (visible.length < total ? '<button class="btn ghost wide" data-act="kanjiMore">加载更多（已显 ' + visible.length + ' / ' + total + '）</button>' : '') +
      '</div>';
  }

  // ---------- 02 查表：五十音 / 词典 / 汉字 ----------
  function lookupKanaTab() {
    var type = currentKanaType();
    var groups = D.kanaGroups('hira');
    var total = 0;
    var body = '';
    for (var gi = 0; gi < groups.length; gi++) {
      var group = groups[gi];
      var rows = group.rows || [];
      var cells = '';
      var count = 0;
      for (var ri = 0; ri < rows.length; ri++) {
        var rowCells = rows[ri].cells || [];
        for (var ci = 0; ci < rowCells.length; ci++) {
          var cell = rowCells[ci];
          if (!cell) { cells += '<span class="lookup-kana-empty"></span>'; continue; }
          var pair = KANA_PAIR_BY_HIRA[cell[0]] || kanaPairFor(cell[0], 'hira');
          var hira = pair.hira || cell[0];
          var kata = pair.kata || toKatakanaStr(hira);
          var romaji = cell[1] || pair.romaji || '';
          count++;
          total++;
          var mark = type === 'kata' ? kata : hira;
          var kind = type === 'kata' ? 'kata' : (type === 'both' ? 'both' : 'hira');
          cells += '<button type="button" class="lookup-kana-cell" data-act="kanaDetail" data-k="' +
            esc(type === 'kata' ? kata : hira) + '" data-r="' + esc(romaji) + '" data-type="' + kind + '">' +
            '<span class="k">' + esc(mark) + '</span>' +
            (type === 'both' ? '<span class="kata">' + esc(kata) + '</span>' : '') +
            '<span class="r">' + esc(romaji) + '</span>' +
          '</button>';
        }
      }
      if (!count) continue;
      body += '<section class="lookup-group">' +
        '<div class="lookup-group-hd"><b>' + esc(group.name || '') + '</b><span>' + count + ' 音</span></div>' +
        '<div class="lookup-kana-grid" style="grid-template-columns:repeat(' +
          (group.cols && group.cols.length ? group.cols.length : 5) + ',minmax(0,1fr))">' + cells + '</div>' +
      '</section>';
    }
    var toggle = '<div class="seg small lookup-toolbar" role="group" aria-label="假名显示方式">' +
      '<button type="button" class="seg-btn' + (type === 'both' ? ' on' : '') + '" data-act="setKanaType" data-v="both">平片同显</button>' +
      '<button type="button" class="seg-btn' + (type === 'hira' ? ' on' : '') + '" data-act="setKanaType" data-v="hira">平假名</button>' +
      '<button type="button" class="seg-btn' + (type === 'kata' ? ' on' : '') + '" data-act="setKanaType" data-v="kata">片假名</button>' +
    '</div>';
    return '<div class="lookup-panel">' + toggle +
      '<div class="lookup-count">' + total + ' 音 · 点格子听标准发音 / 看笔顺</div>' +
      body +
    '</div>';
  }

  function lookupWordsTab() {
    var level = state.settings.wordLevel || 'ALL';
    if (level !== 'ALL' && !/^N[1-5]$/.test(level)) level = 'ALL';
    var q = (state.settings.wordQuery || '').trim();
    var qLower = q.toLowerCase();
    var qHira = toHiraganaStr(qLower);
    var basePool = D.vocabOfLevel(level);
    var filtered = basePool.filter(function (v) {
      if (!qLower) return true;
      var w = String(v.w || '').toLowerCase();
      var r = String(v.r || '').toLowerCase();
      var m = String(v.m || '').toLowerCase();
      return w.indexOf(qLower) >= 0 || r.indexOf(qLower) >= 0 ||
        toHiraganaStr(r).indexOf(qHira) >= 0 || m.indexOf(qLower) >= 0;
    });
    var sorted = sortDictWords(filtered);
    var total = sorted.length;
    var visible = sorted.slice(0, vocabShown);
    var rows = '';
    var lastRow = null;
    var rowCounts = {};
    for (var i = 0; i < visible.length; i++) rowCounts[kanaRowOfWord(visible[i])] = (rowCounts[kanaRowOfWord(visible[i])] || 0) + 1;
    for (var vi = 0; vi < visible.length; vi++) {
      var item = visible[vi];
      var itemRow = kanaRowOfWord(item);
      if (itemRow !== lastRow) {
        var meta = KANA_ROW_MAP[itemRow];
        rows += '<div class="dict-group-hd"><b>' + esc(meta ? meta.title : '其他 · 符号/外来') +
          '</b><span>' + fmt(rowCounts[itemRow] || 0) + ' 词</span></div>';
        lastRow = itemRow;
      }
      rows += renderWordItem(item, false);
    }
    var levelBar = '<div class="lookup-toolbar" role="group" aria-label="词典级别筛选">' +
      '<button type="button" class="tab-chip' + (level === 'ALL' ? ' on' : '') + '" data-act="setWordLevel" data-v="ALL">全部</button>' +
      ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
        return '<button type="button" class="tab-chip' + (level === lv ? ' on' : '') + '" data-act="setWordLevel" data-v="' + lv + '">' + lv + '</button>';
      }).join('') +
    '</div>';
    return '<div class="lookup-panel">' +
      levelBar +
      '<input class="input lookup-search" id="vocab-search" type="search" placeholder="查词典：日文 / 假名 / 中文释义" value="' + esc(q) + '">' +
      '<div class="lookup-count">命中 ' + fmt(total) + ' 词 · ' + esc(level === 'ALL' ? 'N5–N1' : level) + '</div>' +
      (rows || empty('没有找到匹配单词', '换个关键词或级别试试')) +
      (visible.length < total ? '<button type="button" class="btn ghost lookup-more" data-act="vocabMore">加载更多（已显 ' + visible.length + ' / ' + fmt(total) + '）</button>' : '') +
    '</div>';
  }

  function lookupKanjiList() {
    var all = (Array.isArray(global.YQ_KANJI) && global.YQ_KANJI.length) ? global.YQ_KANJI : [];
    var q = String(lookupKanjiQuery || '').trim().toLowerCase();
    return all.filter(function (k) {
      if (!k || !k.c) return false;
      if (lookupKanjiLevel !== 'ALL' && String(k.lv || 'N5') !== lookupKanjiLevel) return false;
      if (!q) return true;
      var on = Array.isArray(k.on) ? k.on.join(' ') : '';
      var kun = Array.isArray(k.kun) ? k.kun.join(' ') : '';
      return String(k.c).indexOf(q) >= 0 || on.toLowerCase().indexOf(q) >= 0 ||
        kun.toLowerCase().indexOf(q) >= 0 || String(k.m || '').toLowerCase().indexOf(q) >= 0;
    });
  }

  function lookupKanjiTab() {
    var all = (Array.isArray(global.YQ_KANJI) && global.YQ_KANJI.length) ? global.YQ_KANJI : [];
    if (!all.length) {
      return '<div class="lookup-panel">' + empty('汉字词典正在加载', '也可以先进入完整汉字页浏览') +
        '<button type="button" class="btn ghost wide" data-act="goto" data-to="/kanji">打开汉字总表 →</button></div>';
    }
    var list = lookupKanjiList();
    var total = list.length;
    var visible = list.slice(0, lookupKanjiShown);
    var tiles = visible.map(function (k) {
      var reading = kanjiReading(k);
      return '<button type="button" class="lookup-kanji" data-act="kjOpen" data-c="' + esc(k.c) + '">' +
        '<b>' + esc(k.c) + '</b>' +
        '<em>' + esc(k.lv || 'N5') + (k.s ? ' · ' + k.s + '画' : '') + '</em>' +
        (reading ? '<span>' + esc(reading) + '</span>' : '') +
      '</button>';
    }).join('');
    var levelBar = '<div class="lookup-toolbar" role="group" aria-label="汉字级别筛选">' +
      '<button type="button" class="tab-chip' + (lookupKanjiLevel === 'ALL' ? ' on' : '') + '" data-act="lookupKanjiLevel" data-v="ALL">全部</button>' +
      ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
        return '<button type="button" class="tab-chip' + (lookupKanjiLevel === lv ? ' on' : '') + '" data-act="lookupKanjiLevel" data-v="' + lv + '">' + lv + '</button>';
      }).join('') +
    '</div>';
    return '<div class="lookup-panel">' +
      levelBar +
      '<input class="input lookup-search" id="lookup-kanji-search" type="search" placeholder="搜索汉字 / 音读 / 训读" value="' + esc(lookupKanjiQuery) + '">' +
      '<div class="lookup-count">命中 ' + fmt(total) + ' 字 · 共 ' + fmt(all.length) + ' 个常用汉字</div>' +
      (tiles ? '<div class="lookup-kanji-grid">' + tiles + '</div>' : empty('没有找到汉字', '换个读音或级别试试')) +
      (visible.length < total ? '<button type="button" class="btn ghost lookup-more" data-act="lookupKanjiMore">加载更多（已显 ' + visible.length + ' / ' + fmt(total) + '）</button>' : '') +
      '<button type="button" class="btn ghost wide mt8" data-act="goto" data-to="/kanji">完整汉字页 →</button>' +
    '</div>';
  }

  function lookupScreen() {
    ensureScreensMicroStyles();
    var tab = lookupTab === 'words' ? 'words' : (lookupTab === 'kanji' ? 'kanji' : 'kana');
    var body = tab === 'words' ? lookupWordsTab() : (tab === 'kanji' ? lookupKanjiTab() : lookupKanaTab());
    return '<div class="pad lookup">' +
      '<div class="lookup-head"><h1>查表</h1><span>五十音 · 词典 · 汉字</span></div>' +
      '<div class="lookup-seg" role="tablist" aria-label="查表分类">' +
        '<button type="button" role="tab" aria-selected="' + (tab === 'kana' ? 'true' : 'false') + '" class="' + (tab === 'kana' ? 'on' : '') + '" data-act="lookupTab" data-v="kana">五十音表</button>' +
        '<button type="button" role="tab" aria-selected="' + (tab === 'words' ? 'true' : 'false') + '" class="' + (tab === 'words' ? 'on' : '') + '" data-act="lookupTab" data-v="words">词典 (8,564)</button>' +
        '<button type="button" role="tab" aria-selected="' + (tab === 'kanji' ? 'true' : 'false') + '" class="' + (tab === 'kanji' ? 'on' : '') + '" data-act="lookupTab" data-v="kanji">汉字 (2,383)</button>' +
      '</div>' +
      body +
    '</div>';
  }

  // ---------- 入门：课程 ----------
  function learnLessons() {
    var lessons = global.YQ_LESSONS || [];
    var done = 0;
    lessons.forEach(function (l) { if (lessonDone(l.i)) done++; });

    var active = state.settings.lessonStage || 'all';
    var knownStage = active === 'all';
    for (var si = 0; si < STAGES.length; si++) if (STAGES[si].id === active) knownStage = true;
    if (!knownStage) active = 'all';

    var visible = lessons.filter(function (l) { return active === 'all' || l.lv === active; });
    var visibleDone = 0;
    visible.forEach(function (l) { if (lessonDone(l.i)) visibleDone++; });

    var stageRows = STAGES.map(function (st) {
      var stageLessons = lessons.filter(function (l) { return l.lv === st.id; });
      var finished = 0;
      stageLessons.forEach(function (l) { if (lessonDone(l.i)) finished++; });
      return progressRow(st.label, finished, stageLessons.length);
    }).join('');

    var chips = [{ id: 'all', label: '全部' }].concat(STAGES).map(function (st) {
      return '<button class="tab-chip' + (active === st.id ? ' on' : '') +
        '" data-act="setLessonStage" data-v="' + st.id + '">' + esc(st.label) + '</button>';
    }).join('');

    var cards = visible.map(function (l) {
      var ok = lessonDone(l.i);
      var index = lessons.indexOf(l) + 1;
      return '<button class="lesson-card' + (ok ? ' done' : '') + '" data-act="openLesson" data-id="' + l.i + '">' +
        '<span class="lc-index">' + index + '</span>' +
        '<span class="lc-body">' +
          '<span class="lc-top"><span class="lc-title">' + esc(l.t) + '</span>' +
            '<span class="badge badge-lvl">' + esc(l.lv) + '</span></span>' +
          '<span class="lc-sub">' + esc(l.s) + '</span>' +
          (l.goal ? '<span class="lc-goal">🎯 ' + esc(l.goal) + '</span>' : '') +
          '<span class="lc-meta">' + esc(l.tag) + ' · ' + l.mins + ' 分钟' + (ok ? ' · 已完成' : '') + '</span>' +
        '</span>' +
        '<span class="lc-arrow">›</span>' +
        '</button>';
    }).join('');

    return '<div class="pad">' +
      '<div class="card">' +
        '<div class="row-between"><div><div class="card-title">N5→N1 系统日语课</div>' +
          '<div class="muted tiny">6 个阶段 · 共 ' + lessons.length + ' 节 · 从零基础到 N1</div></div>' +
          '<div class="ring">' + done + '/' + lessons.length + '</div></div>' +
        '<div class="stage-summary">' + stageRows + '</div>' +
      '</div>' +
      '<div class="tabs-scroll">' + chips + '</div>' +
      '<div class="muted tiny stage-progress">' + esc(active === 'all' ? '全部阶段' : stageLabel(active)) +
        ' · 已完成 ' + visibleDone + ' / ' + visible.length + ' 课</div>' +
      (cards || empty('这个阶段还没有课', '换一个阶段看看吧')) +
      '</div>';
  }

  function findLessonById(id) {
    var lessons = global.YQ_LESSONS || [];
    for (var i = 0; i < lessons.length; i++) {
      if (String(lessons[i].i) === String(id)) return lessons[i];
    }
    return null;
  }

  function lessonDone(id) {
    return !!(state.lessons && state.lessons[id]) || campaignNodeDone('yq_unit_lesson_' + id) ||
      !!(YQ.Progress && YQ.Progress.isLessonDone && YQ.Progress.isLessonDone(id));
  }

  function nextStageLesson(stage) {
    return (global.YQ_LESSONS || []).find(function (lesson) {
      return lesson.lv === stage && !lessonDone(lesson.i);
    }) || null;
  }

  function lessonSectionList(l) {
    if (l && Array.isArray(l.sec) && l.sec.length) return l.sec;
    return (l && Array.isArray(l.secs) ? l.secs : []).map(function (s) {
      return {
        h: s.h,
        p: s.p,
        ex: (s.items || []).map(function (it) { return [it.jp, it.rd || '', it.cn || '']; })
      };
    });
  }

  function lessonExamples(l) {
    var out = [];
    lessonSectionList(l).forEach(function (sec) {
      (sec.ex || []).forEach(function (line) {
        if (!line) return;
        var ja = Array.isArray(line) ? (line[0] || '') : (line.jp || '');
        var rd = Array.isArray(line) ? (line[1] || '') : (line.rd || '');
        var cn = Array.isArray(line) ? (line[2] || '') : (line.cn || '');
        if (ja) out.push({ ja: ja, rd: rd, cn: cn });
      });
    });
    return out;
  }

  function lessonWordList(l) {
    return (l && Array.isArray(l.words) ? l.words : []).map(function (raw) {
      if (Array.isArray(raw)) return { w: raw[0] || '', r: raw[1] || '', m: raw[2] || '' };
      return { w: (raw && raw.w) || '', r: (raw && raw.r) || '', m: (raw && raw.m) || '' };
    }).filter(function (v) { return !!v.w; });
  }

  function lessonAidLabel() {
    if (lessonAid === 'romaji') return '+罗马音';
    if (lessonAid === 'raw') return '纯原文';
    return '假名注音';
  }

  function lessonRomajiFor(ja, rd) {
    var source = '';
    if (rd && /[ぁ-んァ-ヶー]/.test(rd)) source = rd;
    else if (ja && /[ぁ-んァ-ヶー]/.test(ja)) source = ja;
    if (!source) return '';
    return kanaToRomaji(YQ.topicReading ? YQ.topicReading(source) : source);
  }

  function lessonReadingHtml(ja, rd) {
    if (lessonAid === 'raw') return '';
    var out = '';
    if (rd && rd !== ja) out += '<div class="lmc-rd">' + esc(rd) + '</div>';
    if (lessonAid === 'romaji') {
      var romaji = lessonRomajiFor(ja, rd);
      if (romaji) out += '<div class="lmc-romaji">' + esc(romaji) + '</div>';
    }
    return out;
  }

  function lessonFormulaHtml(l) {
    if (!l) return '';
    var formula = l.formula;
    if (Array.isArray(formula)) formula = formula.filter(Boolean).join(' ／ ');
    formula = String(formula || '').replace(/^\s+|\s+$/g, '');
    if (!formula) return '';
    // Data may carry real "\n" escapes or a literal "\\n" pair (older lesson
    // strings); turn both into real line breaks instead of printing the marker.
    // Each line is its own Japanese formula segment → per-line ruby keeps the
    // <br> separators intact.
    var lines = formula.replace(/\\n|\r?\n/g, '\n').split('\n').map(function (line) {
      return line.replace(/^\s+|\s+$/g, '');
    }).filter(function (line) { return !!line; });
    var hasKanaRe = /[\u3041-\u3096\u30A1-\u30FA]/;
    function formatFormulaLine(line) {
      // Keep Chinese labels before "：" (e.g. "① 肯定：") and Chinese parenthetical glosses
      // (e.g. "（A 是 B）") completely plain; apply ruby ONLY to Japanese segments containing kana.
      var prefix = '';
      var body = line;
      var colonIdx = body.indexOf('：');
      if (colonIdx > 0 && colonIdx <= 10 && !hasKanaRe.test(body.slice(0, colonIdx))) {
        prefix = esc(body.slice(0, colonIdx + 1));
        body = body.slice(colonIdx + 1);
      }
      var parts = body.split(/([（(][^）)]*[）)])/);
      var out = prefix;
      for (var pi = 0; pi < parts.length; pi++) {
        var seg = parts[pi];
        if (!seg) continue;
        if (/^[（(]/.test(seg) && !hasKanaRe.test(seg)) out += esc(seg);
        else if (hasKanaRe.test(seg)) out += ruby(seg);
        else out += esc(seg);
      }
      return out;
    }
    var formulaHtml = lines.map(formatFormulaLine).join('<br>');
    return '<div class="lmc-formula"><span>句型公式</span><b>' +
      (formulaHtml || esc(formula)) + '</b></div>';
  }

  function lessonAudioBar(ja, rd) {
    if (!ja) return '';
    if (global.YQ && typeof global.YQ.audioBarHtml === 'function') {
      try {
        return '<div class="lmc-audio">' + global.YQ.audioBarHtml(ja, { reading: rd || '', isJa: true, label: '听例句' }) + '</div>';
      } catch (e) { /* fall through to the calm fallback */ }
    }
    return '<button type="button" class="btn lmc-speak" data-act="speak" data-ja="1" data-text="' +
      esc(ja) + '" data-reading="' + esc(rd || '') + '">' + YQ.speakerIcon() + ' 听例句</button>';
  }

  function microClampText(text, max) {
    var s = String(text || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!max) max = 112;
    if (s.length <= max) return s;
    return s.slice(0, max).replace(/[、。,.，；;：:]+$/, '') + '…';
  }

  function buildLessonChecks(l, examples) {
    var checks = [];
    var first = examples[0] || null;
    if (first && first.cn) {
      var opts = [first.cn];
      for (var i = 1; i < examples.length && opts.length < 4; i++) {
        if (examples[i].cn && opts.indexOf(examples[i].cn) < 0) opts.push(examples[i].cn);
      }
      var words = lessonWordList(l);
      for (var w = 0; w < words.length && opts.length < 4; w++) {
        if (words[w].m && opts.indexOf(words[w].m) < 0) opts.push(words[w].m);
      }
      if (opts.length >= 2) {
        var shuffled = YQ.shuffle(opts);
        checks.push({
          id: 'listen',
          kind: YQ.Coach && YQ.Coach.quiet() ? 'read' : 'listen',
          prompt: YQ.Coach && YQ.Coach.quiet() ? '读例句，选出正确的中文意思' : '听例句，选出正确的中文意思',
          options: shuffled,
          answer: shuffled.indexOf(first.cn),
          explain: '「' + first.ja + '」＝ ' + first.cn,
          answerZh: first.cn,
          ja: first.ja,
          rd: first.rd,
          speakText: first.ja
        });
      }
    }
    var quiz = global.YQ_QUIZ ? global.YQ_QUIZ.lessonDrillQuestions(l) : [];
    if (quiz.length) {
      var q = quiz[0];
      var answer = (q && Array.isArray(q.o) && q.o.length)
        ? (Array.isArray(q.a) ? q.a[0] : q.a)
        : -1;
      if (q && q.q && Array.isArray(q.o) && q.o.length >= 2 &&
          typeof answer === 'number' && answer >= 0 && answer < q.o.length) {
        checks.push({
          id: 'quiz', point:q.point, chinese:q.cn,
          kind: 'quiz',
          prompt: q.q,
          options: q.o.slice(),
          answer: answer,
          explain: q.e || ('正确答案：' + q.o[answer]),
          promptZh: q.promptZh || q.zh,
          answerZh: q.answerZh,
          ja: '',
          rd: '',
          speakText: (q.q.match(/[「『]([^」』]+)[」』]/g) || []).map(function (part) {
            return part.slice(1, -1);
          }).find(function (part) { return /[ぁ-んァ-ヶ]/.test(part); }) || ''
        });
      }
    }
    return checks.slice(0, 2);
  }

  function buildLessonMicroDeck(l) {
    var secs = lessonSectionList(l);
    var examples = lessonExamples(l);
    var first = examples[0] || null;
    var deck = [{
      type: 'intro',
      title: l.t || '',
      sub: l.s || l.sub || '',
      goal: l.goal || '',
      ex: first,
      words: lessonWordList(l).slice(0, 4)
    }];
    secs.forEach(function (sec, idx) {
      var sectionExamples = (sec.ex || []).map(function (line) {
        if (!line) return null;
        var ja = Array.isArray(line) ? (line[0] || '') : (line.jp || '');
        var rd = Array.isArray(line) ? (line[1] || '') : (line.rd || '');
        var cn = Array.isArray(line) ? (line[2] || '') : (line.cn || '');
        return ja ? { ja: ja, rd: rd, cn: cn } : null;
      }).filter(Boolean);
      deck.push({
        type: 'point',
        index: idx,
        title: sec.h || ('核心要点 ' + (idx + 1)),
        body: microClampText(sec.p || '', 112),
        ex: sectionExamples[0] || null
      });
    });
    var checks = buildLessonChecks(l, examples);
    if (checks.length) deck.push({ type: 'check', checks: checks });
    deck.push({ type: 'final' });
    return deck;
  }

  function ensureLessonMicro(l) {
    if (lessonMicro.id !== l.i) {
      lessonMicro = { id: l.i, index: 0, answers: {}, view: 'micro', deck: null };
    }
    if (!lessonMicro.deck) lessonMicro.deck = buildLessonMicroDeck(l);
    if (lessonMicro.index >= lessonMicro.deck.length) lessonMicro.index = lessonMicro.deck.length - 1;
    if (lessonMicro.index < 0) lessonMicro.index = 0;
    return lessonMicro;
  }

  function lessonTopBar(isMicro) {
    var backLabel = '← 返回' + (YQ.prevLabel ? YQ.prevLabel('系统课') : '系统课');
    return '<div class="ls-topbar">' +
      '<button type="button" class="back-btn" data-act="lessonBack">' + esc(backLabel) + '</button>' +
      '<div class="ls-top-actions">' +
        '<button type="button" class="btn ghost xs ls-aid-btn" data-act="cycleLessonAid" aria-label="切换注音方式">' +
          esc(lessonAidLabel()) + '</button>' +
        '<button type="button" class="btn ghost xs ls-mode-btn" data-act="toggleLessonView" data-guide="lesson-mode-toggle">' +
          (isMicro ? '全文讲义' : '微卡片') + '</button>' +
      '</div>' +
    '</div>';
  }

  function lessonSegBar(index, total) {
    var cells = '';
    for (var i = 0; i < total; i++) {
      cells += '<i class="' + (i < index ? 'done' : (i === index ? 'on' : '')) + '"></i>';
    }
    return '<div class="ls-progress">' +
      '<div class="ls-segbar" role="progressbar" aria-label="第 ' + (index + 1) + ' / ' + total +
        ' 张" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + (index + 1) + '">' +
        cells + '</div>' +
      '<div class="ls-progress-meta"><span>第 ' + (index + 1) + ' / ' + total +
        ' 张</span><span>微卡片闯关 · 约 3 分钟</span></div>' +
    '</div>';
  }

  function lessonCheckHtml(chk, idx) {
    var answered = lessonMicro.answers[chk.id];
    var done = !!answered;
    var ok = done && !!answered.ok;
    var options = chk.options.map(function (text, i) {
      var cls = 'ls-opt';
      var mark = String.fromCharCode(65 + i);
      if (done) {
        if (i === chk.answer) { cls += ' ok'; mark = '✓'; }
        else if (i === answered.pick) { cls += ' bad'; mark = '✕'; }
        cls += ' locked';
      }
      return '<button type="button" class="' + cls + '" data-act="lessonCheckPick" data-cid="' +
        esc(chk.id) + '" data-i="' + i + '" aria-pressed="' +
        (done && answered.pick === i ? 'true' : 'false') + '">' +
        '<span class="ls-opt-mark">' + mark + '</span><span>' + (chk.point && !chk.chinese ? YQ.Knowledge.ruby(text) : esc(text)) + '</span></button>'; 
    }).join('');
    var listen = chk.kind === 'listen' ? lessonAudioBar(chk.ja, chk.rd) :
      chk.kind === 'read' ? '<p lang="ja">' + YQ.Knowledge.ruby(chk.ja) + '</p>' : '';
    var title = done ? (ok ? '✓ 答对了' : '✕ 差一点 · 正确答案已标绿') : '';
    var translations = (chk.promptZh ? '<p>题目译文：' + esc(chk.promptZh) + '</p>' : '') +
      (chk.answerZh ? '<p>答案译文：' + esc(chk.answerZh) + '</p>' : '');
    return '<div class="ls-check" data-check-wrap="' + esc(chk.id) + '">' +
      '<div class="ls-check-head"><span class="ls-check-no">' + (idx + 1) + '</span><b>' +
        (chk.point && chk.chinese ? YQ.Knowledge.ruby(chk.prompt) + ' · 选择句意' : esc(chk.prompt)) + '</b></div>' +
      listen +
      '<div class="ls-opt-list">' + options + '</div>' +
      '<div class="ls-check-fb' + (done ? (ok ? ' on-ok' : ' on-bad') : '') + '" data-fb="' +
        esc(chk.id) + '"' + (done ? '' : ' hidden') + '><b data-fb-title>' + title + '</b><p>' +
        esc(chk.explain) + '</p>' + translations + '</div>' +
    '</div>';
  }

  function lessonCardHtml(card, index, total, l) {
    if (card.type === 'intro') {
      var introEx = card.ex
        ? '<div class="lmc-ex"><div class="lmc-ex-label">核心例句</div>' +
          '<div class="lmc-jp">' + ruby(l.lv==='S0' ? card.ex.ja : YQ.Knowledge.surface(card.ex.ja)) + '</div>' +
          lessonReadingHtml(card.ex.ja, card.ex.rd) +
          (card.ex.cn ? '<div class="lmc-cn">' + esc(card.ex.cn) + '</div>' : '') +
          '</div>'
        : '';
      var introWords = card.words && card.words.length
        ? '<div class="lmc-words">' + card.words.map(function (v) {
            return '<span class="pitch-pair"><button type="button" class="lmc-word" data-act="speak" data-ja="1" data-text="' +
              esc(v.w) + '" data-reading="' + esc(v.r || '') + '">' + rubyW(v.w, v.r) +
              (v.r && lessonAid !== 'raw' ? '<em>' + esc(v.r) + '</em>' : '') +
              (v.m ? '<em>' + esc(v.m.split('；')[0]) + '</em>' : '') + '</button>' + (lessonAid==='raw'?'':pitch(v.w,v.r)) + '</span>'; 
          }).join('') + '</div>'
        : '';
      return '<section class="lesson-micro-card" data-card="intro">' +
        '<span class="lmc-kicker">场景导入</span>' +
        '<button type="button" class="btn ghost xs" data-act="lessonHelp">如何学习？</button>' +
        '<h2 class="lmc-title">' + esc(card.title) + '</h2>' +
        (card.sub ? '<p class="lmc-sub">' + esc(card.sub) + '</p>' : '') +
        '<div class="lmc-pills"><span>约 3 分钟</span><span>' + esc(l.lv || '') +
          '</span><span>' + esc(l.tag || '') + '</span></div>' +
        (l.shinbiao ? '<span class="lmc-shinbiao">' + esc(l.shinbiao) + '</span>' : '') +
        (l.guideTip ? '<div class="lmc-guide-tip">' + esc(l.guideTip) + '</div>' : '') +
        (introWords ? '<div class="lmc-ex-label">先读这些词，再听下面的例句</div>' + introWords : '') +
        lessonFormulaHtml(l) +
        (card.goal ? '<div class="lmc-goal"><b>本课核心收获</b><span>' + esc(card.goal) + '</span></div>' : '') +
        introEx +
        lessonAudioBar(card.ex ? card.ex.ja : '', card.ex ? card.ex.rd : '') +
      '</section>';
    }

    if (card.type === 'point') {
      var pointEx = card.ex
        ? '<div class="lmc-ex"><div class="lmc-ex-label">核心例句</div>' +
          '<div class="lmc-jp">' + ruby(l.lv==='S0' ? card.ex.ja : YQ.Knowledge.surface(card.ex.ja)) + '</div>' +
          lessonReadingHtml(card.ex.ja, card.ex.rd) +
          (card.ex.cn ? '<div class="lmc-cn">' + esc(card.ex.cn) + '</div>' : '') +
          '</div>'
        : '';
      return '<section class="lesson-micro-card" data-card="point">' +
        '<span class="lmc-kicker">核心要点 ' + (card.index + 1) + '</span>' +
        '<h2 class="lmc-title">' + esc(card.title) + '</h2>' +
        lessonFormulaHtml(l) +
        (card.body ? '<p class="lmc-body">' + esc(card.body) + '</p>' : '') +
        pointEx +
        '<div class="lmc-hint">完整讲解可切右上「全文讲义」</div>' +
        lessonAudioBar(card.ex ? card.ex.ja : '', card.ex ? card.ex.rd : '') +
      '</section>';
    }

    if (card.type === 'check') {
      return '<section class="lesson-micro-card" data-card="check">' +
        '<span class="lmc-kicker">随堂秒测</span>' +
        '<h2 class="lmc-title">还记得刚才的句子吗？</h2>' +
        '<p class="lmc-sub">选择答案后，查看译文和解析。</p>' +
        card.checks.map(lessonCheckHtml).join('') +
      '</section>';
    }

    var primaryCta = '<button type="button" class="btn primary" data-act="lessonMicroComplete">完成本课并进入下一项 →</button>';
    var finishNote = '点击完成后保存进度，继续本课练习。';
    return '<section class="lesson-micro-card ls-finish" data-card="final">' +
      '<span class="lmc-kicker">完课结算</span>' +
      '<h2>✓ 本课微卡片通关</h2>' +
      '<p>' + finishNote + '</p>' +
      '<div class="lmc-pills"><span>' + esc(l.t) + '</span><span>约 3 分钟</span></div>' +
      '<div class="lmc-actions">' +
        primaryCta +
        '<button type="button" class="btn ghost" data-act="lessonMicroDrill" data-id="' +
          esc(l.i) + '">' + esc(MICRO_PRACTICE_LABEL) + ' · 本课练习 →</button>' +
      '</div>' +
    '</section>';
  }

  function lessonFooter(index, total) {
    var last = index >= total - 1;
    return '<div class="ls-footer">' +
      '<button type="button" class="btn ghost" data-act="lessonCardGo" data-d="-1"' +
        (index <= 0 ? ' disabled' : '') + '>← 上一张</button>' +
      (last
        ? '<button type="button" class="btn primary" data-act="lessonMicroComplete">完成通关 ✓</button>'
        : '<button type="button" class="btn primary" data-act="lessonCardGo" data-d="1">下一张 →</button>') +
    '</div>';
  }

  function markLessonComplete(l) {
    if (!l || !l.i) return false;
    var alreadyDone = lessonDone(l.i);
    var previousStats = JSON.stringify(state.stats);
    var previousFlag = (state.lessons || {})[l.i];
    state.lessons = state.lessons || {};
    state.lessons[l.i] = 1;
    try {
      if (!alreadyDone) YQ.recordStudy(1, 1);
      if (!YQ.save(true)) throw new Error('Lesson progress could not be saved');
    } catch (e) {
      if (previousFlag) state.lessons[l.i] = previousFlag;
      else delete state.lessons[l.i];
      Object.assign(state.stats, JSON.parse(previousStats));
      YQ.toast('进度保存失败，请重试');
      return false;
    }
    cpWriteFlag('yq_unit_lesson_' + l.i);
    if (campaignActiveCtx && campaignActiveCtx.key === 'yq_unit_lesson_' + l.i) YQ.cancelCampaignNode();
    if (alreadyDone) return true;
    var res = null;
    if (YQ.Progress && YQ.Progress.enrollLesson) {
      try { res = YQ.Progress.enrollLesson(l.i); } catch (e) {}
    }
    if (global.YQ_SFX && typeof global.YQ_SFX.victory === 'function') {
      try { global.YQ_SFX.victory(); } catch (e) { /* sfx optional */ }
    }
    if (res && res.wordsAdded) {
      YQ.toast('已学完 · ' + res.wordsAdded + ' 个词和课内例句会在后续学习中重现', 2200);
    } else {
      YQ.toast('✓ 本课已完成，进度已记录', 1800);
    }
    return true;
  }

  function lessonDetail(params) {
    ensureScreensMicroStyles();
    var l = findLessonById(params && params.id);
    if (!l) return '<div class="pad"><div class="card">没有找到这一课</div></div>';

    ensureLessonMicro(l);
    var micro = lessonMicro.view !== 'full';
    var done = lessonDone(l.i);
    var level = l.lv === 'S0' ? 'N5' : (l.lv || 'N5');
    var gq = l.gSearch || l.tag || '';

    // 全文讲义：保留原有完整教材 HTML，只把返回按钮与切换按钮放入顶栏。
    var secs = lessonSectionList(l).map(function (s) {
      var items = (s.ex || []).map(function (line) {
        if (!line) return '';
        var ja = Array.isArray(line) ? (line[0] || '') : (line.jp || '');
        var rd = Array.isArray(line) ? (line[1] || '') : (line.rd || '');
        var cn = Array.isArray(line) ? (line[2] || '') : (line.cn || '');
        var note = Array.isArray(line) ? '' : (line.note || '');
        if (!ja) return '';
        var reading = '';
        if (lessonAid !== 'raw' && rd && rd !== ja) {
          reading += '<div class="ex-rd">' + esc(rd) + '</div>';
        }
        if (lessonAid === 'romaji') {
          var romaji = lessonRomajiFor(ja, rd);
          if (romaji) reading += '<div class="lmc-romaji">' + esc(romaji) + '</div>';
        }
        return '<button class="example" data-act="speak" data-ja="1" data-text="' + esc(ja) + '"' +
          (rd ? ' data-reading="' + esc(rd) + '"' : '') + '>' +
          '<div class="ex-jp">' + ruby(l.lv === 'S0' ? ja : YQ.Knowledge.surface(ja)) + '</div>' +
          reading +
          '<div class="ex-cn">' + esc(cn) + (note ? '<span class="ex-note">' + esc(note) + '</span>' : '') + '</div>' +
          '</button>';
      }).join('');
      return '<section class="lesson-sec"><h3>' + esc(s.h) + '</h3>' +
         (s.p ? '<div class="lesson-prose"><p class="sec-p">' + YQ.formatInlineQuotes(s.p) + '</p>' +
          YQ.speechButton('mini-speak', '朗读讲解日语', s.p, { mixed: true }) + '</div>' : '') + items + '</section>';
    }).join('');

    var words = (Array.isArray(l.words) ? l.words : []).map(function (raw) {
      var w = Array.isArray(raw) ? raw[0] : (raw && raw.w);
      var r = Array.isArray(raw) ? (raw[1] || '') : (raw && raw.r) || '';
      var m = Array.isArray(raw) ? (raw[2] || '') : (raw && raw.m) || '';
      if (!w) return '';
      return '<div class="word-row">' +
        '<button class="word-main" data-act="speak" data-ja="1" data-text="' + esc(w) + '"' +
          (r ? ' data-reading="' + esc(r) + '"' : '') + '>' +
          '<span class="w">' + rubyW(w, r) + '</span>' +
          (lessonAid === 'raw' ? '' : '<span class="r">' + esc(r) + '</span>') +
          '<span class="m">' + esc(m) + '</span>' +
        '</button>' +
        (lessonAid==='raw'?'':pitch(w,r)) + srsEnroll(w, r, m, level, '') +
        '</div>';
    }).join('');

    var fullBody = '<header class="lesson-head"><h1>' + esc(l.t) + '</h1>' +
        '<p>' + esc(l.s) + '</p>' +
        '<div class="hh-sub"><span class="pill">' + esc(l.lv) + '</span><span class="pill">' +
          esc(l.tag) + '</span><span class="pill">约 ' + l.mins + ' 分钟</span></div>' +
        lessonFormulaHtml(l) +
        (l.goal ? '<div class="lesson-goal">🎯 ' + esc(l.goal) + '</div>' : '') +
      '</header>' +
      secs +
      (words ? '<section class="card lesson-vocab"><div class="card-title">本课核心词汇</div>' +
        '<div class="muted tiny">点单词即朗读 · 点「＋ 复习」加入遗忘曲线</div>' + words + '</section>' : '') +
      '<button class="btn ghost wide" data-act="lessonGrammar" data-q="' + esc(gq) + '" data-lv="' + esc(level) + '">' +
        esc(MICRO_PRACTICE_LABEL) + ' · 语法' + (gq ? ' · ' + esc(gq) : '') + ' →</button>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="lessonQuiz" data-id="' + l.i + '">做本课练习（' + esc(MICRO_PRACTICE_LABEL) + '）</button>' +
        '<button class="btn ghost" data-act="lessonDone" data-id="' + l.i + '">' +
          (done ? '已完成 ✓' : '标记为已学') + '</button>' +
      '</div>' +
      (YQ.Progress && YQ.Progress.renderHandoffCard ? YQ.Progress.renderHandoffCard('lesson', { lesson: l, done: done }) : '');

    if (!micro) {
      return '<div class="pad lesson-detail">' + lessonTopBar(false) + YQ.Knowledge.button(l.i) + fullBody + (YQ.Atlas ? YQ.Atlas.lesson(l.i) : '') + '</div>'; 
    }

    var deck = lessonMicro.deck || buildLessonMicroDeck(l);
    var index = lessonMicro.index;
    var card = deck[index] || deck[0];
    var html = '<div class="pad lesson-detail lesson-micro">' +
      lessonTopBar(true) +
      lessonSegBar(index, deck.length) +
      lessonCardHtml(card, index, deck.length, l) +
      (card.type === 'intro' || card.type === 'final' ? YQ.Knowledge.button(l.i) : '') + 
      ((card.type==='intro'||card.type==='final')&&YQ.Atlas ? YQ.Atlas.lesson(l.i) : '') +
      lessonFooter(index, deck.length) +
    '</div>';
    return { immersive: true, html: html };
  }

  YQ.action('lessonHelp', function () {
    if (global.YQ_GUIDE) global.YQ_GUIDE.open('lesson-card', true);
    else YQ.go('/guides');
  });

  // =====================================================================
  // 语法练习（二级页签拆分：指定出题 / 随机错题 / 记录）
  // =====================================================================
  function currentStageInfo() {
    return activeStageInfo();
  }

  function renderPracticeInheritCard() {
    var info = currentStageInfo();
    var isZero = info.stage === 'S0';
    var note = isZero
      ? '当前处于 S0 零基础阶段，建议先完成五十音与入门短句；也可随时提前体验 N5 入门语法'
      : '基于你的当前阶段与已学系统课，优先抽取匹配语法题';
    var cta = isZero
      ? '<button type="button" class="btn primary sm" data-act="practiceStageStart" data-stage="N5" data-count="5">大练习 · 体验 N5 入门 5 题</button>'
      : '<button type="button" class="btn primary sm" data-act="practiceStageStart" data-stage="' + esc(info.stage) + '" data-count="8">▶ 大练习 · 本阶段综合测试</button>';
    return '<section class="card action-card practice-inherit" data-guide="practice-inherit">' +
      '<div class="ac-text">' +
        '<div class="ac-title">' + esc(BIG_PRACTICE_LABEL) + ' · 本阶段推荐语法 <span class="hg-tag-en">' + esc(info.stage) + '</span></div>' +
        '<div class="muted tiny">' + esc(note) + '</div>' +
      '</div>' +
      cta +
      '</section>';
  }

  function stageInheritedGrammarQuestions(stage, count) {
    var P = YQ.Progress;
    var pool = [];
    if (P && typeof P.getLessonGrammarQuestions === 'function' && typeof P.getEnrolledLessons === 'function') {
      try {
        (global.YQ_LESSONS || []).filter(function (l) { return lessonDone(l.i); }).forEach(function (lesson) {
          if (!lesson || levelRank(lesson.lv) > levelRank(stage)) return;
          pool = pool.concat(P.getLessonGrammarQuestions(lesson) || []);
        });
      } catch (e) {}
    }
    var seen = {}, out = [];
    pool.forEach(function (q) {
      if (!q || q.i === undefined || seen[q.i]) return;
      seen[q.i] = 1;
      out.push(q);
    });
    if (!out.length && D && typeof D.randomQuestions === 'function') {
      try { out = D.randomQuestions(stage, count) || []; } catch (e2) { out = []; }
    }
    return out.slice(0, count);
  }

  function practice() {
    ensureScreensMicroStyles();
    var level = state.settings.level;
    var examLevel = /^N[1-5]$/.test(level) ? level : 'N5';
    var tab = practiceTab || 'gen';
    var microLevel = practiceMicroLevelValue();
    var recent = state.history.slice(0, 6).map(function (h) {
      return '<button class="hist-row" data-act="openHistory" data-id="' + h.id + '">' +
        '<span class="hr-main"><b>' + esc(h.title) + '</b><em>' + esc(YQ.timeLabel(h.at)) + '</em></span>' +
        '<span class="hr-score">' + h.correct + '/' + h.total + '</span></button>';
    }).join('');

    var hero = '<section class="hg-micro-hero" data-guide="practice-hero">' +
      '<span class="hg-micro-kicker">' + esc(MICRO_PRACTICE_LABEL) + '</span>' +
      '<h2 class="hg-micro-title">3 分钟语法小练习 · 5 题</h2>' +
      '<p class="hg-micro-sub">只抽当前级别及以下的选择 / 填空，答完即朗读整句 + 一句解析，错题本局回炉。</p>' +
      '<div class="hg-micro-levelrow">' +
        '<span class="hg-lvl-pill">当前 ' + esc(microLevel) + '</span>' +
        '<div class="hg-lvl-chips" role="group" aria-label="切换微刷级别">' +
          levelChips(microLevel, 'practiceMicroLevel') +
        '</div>' +
      '</div>' +
      '<button type="button" class="btn primary hg-micro-cta" data-act="practiceMicro5">▶ ' + esc(MICRO_PRACTICE_LABEL) + ' · 5 题</button>' +
      '<div class="hg-practice-kind"><b>小练习 = 随堂巩固</b><span>按当前级别及以下出题，做题快、约 3 分钟；大练习在下方「综合实战」里，跨题型综合检验。</span></div>' +
    '</section>';

    var tabs = '<div class="seg">' +
      '<button class="seg-btn' + (tab === 'gen' ? ' on' : '') + '" data-act="setPracticeTab" data-v="gen">指定出题</button>' +
      '<button class="seg-btn' + (tab === 'quick' ? ' on' : '') + '" data-act="setPracticeTab" data-v="quick">随机与错题</button>' +
      '<button class="seg-btn' + (tab === 'hist' ? ' on' : '') + '" data-act="setPracticeTab" data-v="hist">记录 (' + state.history.length + ')</button>' +
    '</div>';

    var body = '';
    if (tab === 'gen') {
      body = '<section class="card">' +
        '<div class="card-title">今天学了哪些语法？</div>' +
        '<div class="muted tiny">每行一个，支持假名 / 汉字 / 罗马字</div>' +
        '<textarea id="grammar-input" class="input area" placeholder="例如：&#10;〜ばかりか&#10;〜に限らず&#10;bakari ka">' + esc(draft) + '</textarea>' +
        '<div class="chip-row">' + levelChips(level, 'setLevel') + '</div>' +
        '<div class="row-between mt8">' +
          '<button class="btn ghost sm" data-act="pickGrammar">从题库挑选</button>' +
          '<button class="btn primary" data-act="genGrammar">生成练习</button>' +
        '</div>' +
        '<div class="muted tiny mt8">每个语法 ' + state.settings.minQ + '-' + state.settings.maxQ + ' 题 · 内置 904 语法点 / 2,432 题</div>' +
      '</section>';
    } else if (tab === 'quick') {
      body = '<section class="card action-card">' +
        '<div class="ac-text"><div class="ac-title">错题专练</div><div class="muted tiny">' + (state.wrong.length ? '错题本里还有 ' + state.wrong.length + ' 道题' : '错题本是空的，先做几道题吧') + '</div></div>' +
        '<button class="btn primary sm" data-act="startReview">开始</button>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">按级别随机抽题</div>' +
        '<div class="chip-row">' + levelChips(level, 'setLevel') + '</div>' +
        '<div class="action-card mt8">' +
          '<div class="muted tiny">' + esc(level) + ' 难度 · 每次抽取 ' + state.settings.randomCount + ' 题</div>' +
          '<button class="btn primary sm" data-act="startRandom">开始随机</button>' +
        '</div>' +
      '</section>';
    } else {
      body = recent
        ? '<section class="card"><div class="card-title">最近练习记录</div>' + recent + '</section>'
        : empty('还没有练习记录', '完成一次语法练习后会显示在这里');
    }

    var detailPanel = '<details class="hg-fold-panel"' + (practiceFoldOpen ? ' open' : '') + '>' +
      '<summary>⚙ 自定义题量 / 专项 / 大练习 ▾</summary>' +
      '<div class="hg-fold-body">' +
        '<div class="hg-practice-kind"><b>' + esc(BIG_PRACTICE_LABEL) + '</b><span>本阶段测试 / 模拟考 / 随机抽题：只取当前级别及以下的全部题型，不会冒出更高级别。</span></div>' +
        renderPracticeInheritCard() +
        tabs + body +
        '<div class="hg-exam-row">' +
          '<div><b>模拟考 · 大练习</b><span>' + esc(BIG_PRACTICE_LABEL) + ' · ' + esc(examLevel) + ' 及以下 · 20 题</span></div>' +
          '<button type="button" class="btn ghost sm" data-act="practiceExam">开始模拟考</button>' +
        '</div>' +
      '</div>' +
    '</details>';

    return '<div class="pad">' +
      pageHead('语法题库刷题', '904 个 N5–N1 语法点 · ' + MICRO_PRACTICE_LABEL + ' / ' + BIG_PRACTICE_LABEL) +
      hero +
      detailPanel +
      '</div>';
  }

  // =====================================================================
  // 我的
  // =====================================================================
  function me() {
    return YQ.Mission.profile() + '<details class="jp-summary"><summary>详细学习统计</summary><div class="pad">' +
      (YQ.Progress && YQ.Progress.renderAccumulationDashboard ? YQ.Progress.renderAccumulationDashboard() : '') +
      '<div class="stat-mini">累计做题 ' + (state.stats.answered || 0) + ' 道 · 答对 ' + (state.stats.correct || 0) + ' 道 · 连续 ' + displayStreak() + ' 天</div>' +
      '<div class="stat-mini">掌握假名 ' + Object.keys(state.kana.mastered || {}).length + ' 个 · 会写 ' + Object.keys(state.kana.written || {}).length + ' 个 · 认识单词 ' + Object.keys(state.words.known || {}).length + ' 个</div>' +
      '<div class="foot-note">数据仅保存在本机，换机前请先导出存档</div></div></details>';
  }
  function wrongBook() {
    var list = state.wrong;
    var qmap = {};
    D.questions.forEach(function (q) { qmap[q.i] = q; });

    var rows = list.map(function (w) {
      var q = qmap[w.id];
      var g = D.grammarById(w.g);
      var stem = q ? q.s.replace(/\n/g, ' ') : '（题目已不存在）';
      if (stem.length > 46) stem = stem.slice(0, 46) + '…';
      return '<div class="wrong-row">' +
        '<div class="wr-main">' +
          '<div class="wr-top"><b>' + esc(g ? D.grammarName(g) : w.g) + '</b><span class="badge badge-lvl">' + esc(w.l) + '</span></div>' +
          '<div class="wr-stem">' + esc(stem) + '</div>' +
        '</div>' +
        (q ? YQ.speechButton('mini-speak', '朗读错题题干', q.s, { isJa: true }) : '') +
        '<button class="icon-btn" data-act="delWrong" data-id="' + esc(w.id) + '">✕</button>' +
        '</div>';
    }).join('');

    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('错题本', list.length ? '共 ' + list.length + ' 道待复习' : '', list.length ? '<button class="btn primary sm" data-act="startReview">复习</button>' : '') +
      (list.length ? rows : empty('还没有错题', '做错的题会自动出现在这里')) +
      '</div>';
  }

  function historyScreen() {
    var rows = state.history.map(function (h) {
      return '<button class="hist-row big" data-act="openHistory" data-id="' + h.id + '">' +
        '<span class="hr-main"><b>' + esc(h.title) + '</b><em>' + esc(YQ.timeLabel(h.at)) + ' · ' + esc(h.level || '') + '</em></span>' +
        '<span class="hr-score">' + h.correct + '/' + h.total + '</span></button>';
    }).join('');
    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('练习记录', state.history.length ? '共 ' + state.history.length + ' 次练习' : '') +
      (rows || empty('还没有记录', '完成一次练习后会出现在这里')) +
      '</div>';
  }

  function wordBook() {
    ensureScreensMicroStyles();
    var rows = state.words.saved.map(function (v, i) {
      return '<div class="word-row">' +
        '<button class="word-main" data-act="speak" data-ja="1" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' +
          '<span class="w">' + rubyW(v.w, v.r) + '</span><span class="r">' + esc(v.r) + '</span>' +
          '<span class="m">' + esc(String(v.m).split('；').slice(0, 2).join('；')) + '</span>' +
        '</button>' +
        pitch(v.w,v.r) + '<button class="icon-btn" data-act="removeSaved" data-i="' + i + '">✕</button>' +
        '</div>';
    }).join('');
    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('单词本', state.words.saved.length ? '共 ' + state.words.saved.length + ' 个单词' : '') +
      (rows || empty('单词本还是空的', '在单词列表里点 ☆ 就能收藏')) +
      '</div>';
  }

  function settings() {
    ensureScreensMicroStyles();
    var s = state.settings;
    var fz = s.fontSize || 'normal';
    var stageCode = currentCampaignStage();
    var stageName = CP_STAGE_LABELS[stageCode] || stageCode;
    var sfxOn = (global.YQ_SFX && typeof global.YQ_SFX.isEnabled === 'function')
      ? !!global.YQ_SFX.isEnabled()
      : s.sfx !== false;
    var chunkOn = s.chunkSpeak !== false;
    var furiganaOn = showFurigana();
    var rate = Number(s.rate);
    if (!(rate > 0)) rate = 1;
    var stepper = function (label, key) {
      return '<div class="set-row"><span>' + label + '</span>' +
        '<span class="stepper">' +
          '<button data-act="step" data-key="' + key + '" data-d="-1">−</button>' +
          '<b>' + s[key] + '</b>' +
          '<button data-act="step" data-key="' + key + '" data-d="1">+</button>' +
        '</span></div>';
    };
    var fzOptions = [
      ['compact', 'A-', '紧凑'],
      ['normal', 'A', '标准'],
      ['large', 'A+', '大字']
    ];
    var rateOptions = [0.7, 0.85, 1.0, 1.2];

    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('设置') +
      (YQ.Update ? YQ.Update.panelHtml() : '') +
      (YQ.Backup ? YQ.Backup.panel() : '') +
      '<section class="card">' +
        '<div class="card-title">学习起点 / 阶段切换</div>' +
        '<div class="set-row"><span>当前阶段</span><b>' + esc(stageCode + ' ' + stageName) + '</b></div>' +
        '<button type="button" class="btn ghost wide" data-act="openStagePicker">切换学习起点 →</button>' +
        '<div class="muted tiny">S0 零基础 / N5 初级标准 / N4 进阶标准 / N3 中级 / N2 高阶 / N1 冲刺</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">外观模式</div>' +
        '<div class="seg theme-seg" role="group" aria-label="外观模式">' +
          [['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']].map(function (option) {
            var active = option[0] === s.theme;
            return '<button type="button" class="seg-btn' + (active ? ' on' : '') + '" data-act="setTheme" data-v="' +
              option[0] + '" aria-pressed="' + active + '">' + option[1] + '</button>';
          }).join('') + '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">学习主题风格</div>' +
        '<div class="skin-grid" role="group" aria-label="学习主题风格">' +
        (function () {
          var skinCatalog = (global.YQ && global.YQ.SKIN_CATALOG) || [
            { id: 'washi', name: '暖纸拿铁', tag: '护眼推荐', colors: ['#F6F4EF', '#6B8E78', '#3A3531'] },
            { id: 'sakura', name: '晴空薄雾', tag: '清透柔和', colors: ['#F5F7FA', '#5B82E6', '#2B3445'] },
            { id: 'tactical', name: '鹰角工业', tag: '经典机能', colors: ['#F4F4F2', '#D4E100', '#121214'] }
          ];
          var currentSkin = s.skin || 'washi';
          return skinCatalog.map(function (skin) {
            var active = skin.id === currentSkin;
            var dots = '';
            for (var ci = 0; ci < skin.colors.length; ci++) {
              dots += '<span class="skin-dot" style="background:' + esc(skin.colors[ci]) + '"></span>';
            }
            return '<button type="button" class="skin-card' + (active ? ' on' : '') + '" data-act="setSkin" data-v="' + esc(skin.id) + '">' +
              '<span class="skin-swatches">' + dots + '</span>' +
              '<span class="skin-name">' + esc(skin.name) + '</span>' +
              '<span class="skin-tag">' + esc(skin.tag) + '</span>' +
            '</button>';
          }).join('');
        })() +
        '</div>' +
        '<div class="muted tiny">选择最喜欢的一套主题配色，随时切换不伤眼。</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title mt12">字体大小（护眼阅读）</div>' +
        '<div class="fz-visual-seg" role="group" aria-label="字体大小">' +
          fzOptions.map(function (option) {
            var active = option[0] === fz;
            return '<button type="button" class="seg-btn fz-vbtn' + (active ? ' on' : '') + '" data-act="setFontSize" data-v="' +
              option[0] + '" data-fz-step="' + option[0] + '" aria-pressed="' + active + '"><b>' + option[1] +
              '</b><span>' + option[2] + '</span></button>';
          }).join('') + '</div>' +
        '<div class="set-row set-toggle"><span>' +
          '<b>汉字头顶标假名（振假名）</b>' +
          '<em>在课程、单词与练习题汉字上方标注平假名读音</em>' +
        '</span>' +
          '<button type="button" class="switch' + (furiganaOn ? ' on' : '') + '" role="switch" aria-checked="' +
            (furiganaOn ? 'true' : 'false') + '" aria-label="汉字头顶标假名（振假名）" data-act="toggleFurigana"><i></i></button>' +
        '</div>' +
        YQ.Pitch.control() +
        '<div class="fz-live-preview" aria-live="polite">' +
          '<span class="fz-live-kicker">实时预览 · LIVE PREVIEW</span>' +
          '<p class="fz-live-ja" lang="ja">' + ruby('日本語を毎日少しずつ勉強します。') + '</p>' +
          '<p class="fz-live-zh">每天三分钟，日语一点点。字号切换立即生效。</p>' +
        '</div>' +
        '<div class="muted tiny">内置「寒蝉圆黑体」阅读字体（SIL OFL 1.1），按阅读距离选 A- / A / A+。</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">声音与朗读体验</div>' +
        '<div class="set-row"><span>离线语音音色（VOICEVOX 内置 9 款 · 双声库）</span></div>' +
        '<div class="voice-list" role="group" aria-label="语音音色">' +
        (function () {
          var voiceCatalog = (global.YQ && global.YQ.VOICE_CATALOG) || [
            { id: 10005, name: '播音女声 1', desc: '标准清晰 · 新闻播报（默认）', group: 'nemo' },
            { id: 10007, name: '播音女声 2', desc: '明快利落 · 颗粒感强', group: 'nemo' },
            { id: 10004, name: '播音女声 3', desc: '温柔稳重 · 久听不累', group: 'nemo' },
            { id: 10001, name: '播音男声 1', desc: '标准男播 · 浑厚有力', group: 'nemo' },
            { id: 10000, name: '播音男声 2', desc: '清爽男声 · 自然通透', group: 'nemo' },
            { id: 2,  name: '四国めたん', desc: '标准清晰 · 经典角色', group: 'anime' },
            { id: 8,  name: '春日部つむぎ', desc: '清亮元气 · 活泼自然', group: 'anime' },
            { id: 10, name: '雨晴はう', desc: '温柔治愈 · 轻柔舒缓', group: 'anime' },
            { id: 3,  name: 'ずんだもん', desc: '活力童声 · 趣味记忆', group: 'anime' }
          ];
          var voiceGroups = (global.YQ && global.YQ.VOICE_GROUPS) || [
            { id: 'nemo', groupLabel: '专业播音员 · 清晰标准（推荐）' },
            { id: 'anime', groupLabel: '经典角色 · 趣味陪伴' }
          ];
          var currentVoice = (global.YQ && typeof global.YQ.getVoiceStyle === 'function')
            ? global.YQ.getVoiceStyle()
            : ((s.voiceStyle !== undefined && s.voiceStyle !== null) ? s.voiceStyle : 10005);
          function voiceRow(voice) {
            var active = String(voice.id) === String(currentVoice);
            return '<div class="voice-row' + (active ? ' on' : '') + '" data-act="setVoiceStyle" data-v="' + esc(String(voice.id)) + '">' +
              '<div class="voice-main">' +
                '<span class="voice-name">' + esc(voice.name) + '</span>' +
                (voice.desc ? '<span class="voice-desc">' + esc(voice.desc) + '</span>' : '') +
              '</div>' +
              '<button type="button" class="voice-try-btn" data-act="previewVoiceStyle" data-v="' + esc(String(voice.id)) + '">' +
                YQ.speakerIcon() + ' 试听' +
              '</button>' +
            '</div>';
          }
          var html = '';
          for (var g = 0; g < voiceGroups.length; g++) {
            var rows = '';
            for (var i = 0; i < voiceCatalog.length; i++) {
              if (voiceCatalog[i].group === voiceGroups[g].id) rows += voiceRow(voiceCatalog[i]);
            }
            if (!rows) continue;
            html += '<div class="muted tiny"' + (g > 0 ? ' style="margin-top:6px"' : '') + '>' + esc(voiceGroups[g].groupLabel) + '</div>' + rows;
          }
          return html;
        })() +
        '</div>' +
        '<div class="voice-note">全部 9 款音色（专业播音员 + 经典角色）均内置于离线语音包，无需联网，随时切换试听。</div>' +
        '<div class="set-row"><span>闯关与连击音效</span>' +
          '<button type="button" class="btn ghost xs" data-act="toggleSfxSetting">' + (sfxOn ? '开启' : '关闭') + '</button></div>' +
        '<div class="set-row" style="align-items:flex-start"><span>默认朗读倍速</span>' +
          '<span class="set-rate-row">' + rateOptions.map(function (r) {
            var on = Math.abs(Number(r) - rate) < 0.01;
            return '<button type="button" class="set-rate-btn' + (on ? ' on' : '') + '" data-act="setRate" data-v="' +
              r.toFixed(2) + '">' + r.toFixed(2).replace(/0$/, '') + '×</button>';
          }).join('') + '</span></div>' +
        '<div class="set-row"><span>意群断句跟读模式</span>' +
          '<button type="button" class="btn ghost xs" data-act="toggleChunkSpeak" data-setting-chunk="1">' +
            (chunkOn ? '开启（每段停顿跟读）' : '关闭（整句自然连读）') + '</button></div>' +
        '<div class="set-row"><span>单词卡自动发音</span>' +
          '<button class="switch' + (s.autoSpeak ? ' on' : '') + '" data-act="toggleAutoSpeak"><i></i></button></div>' +
        '<div class="muted tiny">日语由手机神经语音模型离线合成；例句卡可直接切换 1.0× 与断句跟读。</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">学习级别</div>' +
        '<div class="chip-row">' + ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
          return '<button class="chip' + (lv === s.level ? ' on' : '') + '" data-act="setLevel" data-v="' + lv + '">' + lv + '</button>';
        }).join('') + '</div>' +
        '<div class="muted tiny">N5 最简单，N1 最难。零基础建议从 S0 五十音开始。</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">每个语法出几道题</div>' +
        stepper('最少', 'minQ') +
        stepper('最多', 'maxQ') +
        stepper('每日复习抽题', 'reviewCount') +
        stepper('随机做题数量', 'randomCount') +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">诊断与崩溃日志' + (YQ.bridge && YQ.bridge.hasCrashLog && YQ.bridge.hasCrashLog() ? ' <span class="wd-tag bad">检测到上次异常</span>' : '') + '</div>' +
        '<div class="muted tiny">如果出现播音闪退或异常，点下方复制或导出日志发给开发者即可定位原因。</div>' +
        '<div class="diag-actions">' +
          '<button type="button" class="btn primary sm" data-act="diagView">查看日志</button>' +
          '<button type="button" class="btn ghost sm" data-act="diagCopy">复制日志</button>' +
          '<button type="button" class="btn ghost sm" data-act="diagShare">导出 / 分享</button>' +
          '<button type="button" class="btn ghost sm" data-act="diagClear">清空</button>' +
        '</div>' +
        '<pre id="diag-log-box" class="diag-log-box" style="display:none"></pre>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">数据与重置</div>' +
        '<button type="button" class="btn danger wide" data-act="resetAll">重置学习数据</button>' +
        '<div class="muted tiny mt8">会清空进度、错题本、单词本和练习记录，且无法恢复。</div>' +
      '</section>' +
      '</div>';
  }

  function about() {
    var vocabTotal = statNum('vocab', 8564);
    var kanjiTotal = statNum('kanji', 2383);
    var grammarTotal = statNum('grammars', 904);
    var questionTotal = statNum('questions', 2432);
    var lessonTotal = statNum('lessons', 30);
    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('关于', 'YAKIQUIZ // v0.1.1') +
      '<section class="card">' +
        '<div class="card-title">这是什么</div>' +
        '<p class="about-p">YakiQuiz 把主线、随课回想和针对性练习串在一起，覆盖从五十音到 N1 的内容：五十音、' +
          fmt(vocabTotal) + ' 个单词、' + fmt(kanjiTotal) + ' 个常用汉字、' + fmt(lessonTotal) +
          ' 节系统课，以及 FSRS-lite 每日遗忘曲线复习与「自写词朗读实验室」。</p>' +
        '<p class="about-p">题库包含 <b>' + fmt(questionTotal) + '</b> 道语法题（<b>' + fmt(grammarTotal) +
          '</b> 个语法点，N5–N1），支持选择、排序、星号三种题型，做完可以看到逐题解析与每个选项的含义。</p>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">数据来源与许可</div>' +
        '<div class="src-item"><b>语法题库</b><span>提取自 YakiQuiz v1.0（作者 @H8x0n）。其中 JLPT 真题由第三方整理，jpnotes.dev 模拟题采用 CC BY-NC 4.0。</span></div>' +
        '<div class="src-item"><b>词汇 · Kotoba JLPT / OpenJLPT</b><span>N5–N1 共 ' + fmt(vocabTotal) +
          ' 个单词的词表与 JLPT 分级参考 Kotoba JLPT / OpenJLPT 开放数据；例句随单词卡展示。特此致谢。</span></div>' +
        '<div class="src-item"><b>词典 · JMdict</b><span>词条与释义来自 JMdict（© EDRDG），采用 CC BY-SA 4.0 许可，随应用离线分发。</span></div>' +
        '<div class="src-item"><b>汉字 · KANJIDIC2</b><span>' + fmt(kanjiTotal) +
          ' 个 N5–N1 常用汉字的音读、训读、笔画与例词来自 KANJIDIC2（© EDRDG），采用 CC BY-SA 4.0 许可。</span></div>' +
        '<div class="src-item"><b>发音 · VOICEVOX Core 0.17.1 · 四国めたん（0.vvm 标准音）</b><span>使用 VOICEVOX Core 0.17.1 与官方声库 0.vvm（标准音）在设备上完全离线合成日语语音，OpenJTalk 提供分词与读音。音声：VOICEVOX:四国めたん，按其官方利用规约使用，特此致谢。</span></div>' +
        '<div class="src-item"><b>假名笔顺 · KanjiVG</b><span>184 个平假名与片假名标准笔顺笔画矢量数据提取自 KanjiVG（© Ulrich Apel），采用 CC BY-SA 3.0 许可。</span></div>' +
        '<div class="src-item"><b>阅读字体 · 寒蝉圆黑体 (ChillRoundGothic Medium &amp; Bold, SIL OFL 1.1)</b><span>内置开源屏幕阅读字体寒蝉圆黑体 ChillRoundGothic（Medium 与 Bold 双字重，Warren2060 制作），采用 SIL 开放字体许可 v1.1（SIL OFL 1.1）。</span></div>' +
        '<div class="src-item"><b>五十音与系统课</b><span>为本应用编写，可自由使用。</span></div>' +
        '<div class="src-item"><b>本应用</b><span>个人学习用途的移植版本，与原作者无隶属关系。若你喜欢原版，请支持原作者。</span></div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">小提示</div>' +
        '<p class="about-p">所有数据都在本地，断网也能用。答题与复习记录保存在手机本地，卸载应用会一起删除。</p>' +
      '</section>' +
      '</div>';
  }

  // =====================================================================
  // 单词卡 / 假名详情 / 挑选语法 —— sheet 与全屏
  // =====================================================================
  function flashScreen() {
    ensureScreensMicroStyles();
    if (!flash || !flash.deck.length) {
      return { html: '<div class="pad"><div class="card">没有单词卡。<button class="btn primary wide" data-act="goto" data-to="/learn/words">去选单词</button></div></div>' };
    }
    var v = flash.deck[flash.i];
    var flipped = flash.flipped;
    var pct = Math.round(((flash.i) / flash.deck.length) * 100);
    return {
      html: '<div class="quiz-top">' +
          '<div class="quiz-head"><div class="quiz-count"><b>' + (flash.i + 1) + '</b> / ' + flash.deck.length + '</div>' +
          '<div class="quiz-title">' + (flash.micro ? '3 分钟微词卡' : '单词记忆') + '</div>' +
          '<button class="quiz-exit" data-act="flashExit">退出</button></div>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>' +
        '<div class="flash-wrap">' +
          '<div class="flash-card" data-act="flashFlip">' +
            '<div class="flash-word">' + rubyW(v.w, v.r) + '</div>' +
            (flipped
              ? '<div class="flash-reading">' + esc(v.r) + pitch(v.w,v.r) + '</div><div class="flash-meaning">' + esc(v.m) + '</div>'
              : '<div class="flash-tip">点一下看读音和意思</div>') +
            '<button class="speak-btn" data-act="speak" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' + YQ.speakerIcon() + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="quiz-foot">' +
          '<button class="btn ghost" data-act="flashNo">不认识</button>' +
          '<button class="btn primary" data-act="flashYes">认识</button>' +
        '</div>',
      immersive: true,
      after: function () {
        if (!state.settings.autoSpeak) return;
        var card = document.querySelector('.flash-card');
        setTimeout(function () {
          if (card && card.isConnected && !card.querySelector('.speaking')) {
            YQ.speak(v.w, { reading: v.r, accent: (typeof v.ac === 'number' ? v.ac : -1), el: card.querySelector('.speak-btn') });
          }
        }, 220);
      }
    };
  }

  // =====================================================================
  // actions
  // =====================================================================
  function startDailyLesson() {
    var plan = buildDailyPlan();
    if (plan.lesson) YQ.go('/lesson/' + plan.lesson.i);
    else YQ.go('/learn/lessons');
  }

  function startDailyWords() {
    var plan = buildDailyPlan();
    if (!plan.words.length) { YQ.toast('当前级别暂无词条'); return; }
    if (global.YQ_SRS && typeof global.YQ_SRS.ensureEnrolled === 'function') {
      plan.words.forEach(function (v) {
        var key = global.YQ_SRS.vocabKey ? global.YQ_SRS.vocabKey(v.w, v.r) : ('v:' + v.w + '|' + v.r);
        global.YQ_SRS.ensureEnrolled(key, { type: 'v', w: v.w, r: v.r, m: v.m, lv: v.lv || v.l || plan.level, ex: v.ex || '' });
      });
      if (typeof global.YQ_SRS.flush === 'function') global.YQ_SRS.flush();
    }
    markDailyFlag('words');
    flash = { deck: plan.words.slice(), i: 0, flipped: false, known: 0 };
    YQ.go('/flash');
  }

  function startDailyQuiz() {
    var info = activeStageInfo();
    var level = info.stage === 'S0' ? 'N5' : info.stage;
    var qs = gateQuizQuestions(D.randomQuestions(level, 12), 'big', level).slice(0, 5);
    if (!qs.length) { YQ.toast('这个级别暂时没有题目'); return; }
    markDailyFlag('quiz');
    YQ_QUIZ.startGrammar({
      title: '每日语法巩固 · ' + BIG_PRACTICE_LABEL,
      subtitle: level + ' 及以下 · 今日 5 题',
      questions: qs,
      level: level,
      mode: 'random',
      practiceKind: 'big'
    });
  }

  function runLocalStageStep(step) {
    var id = step && step.id;
    if (id === 's0-kana') {
      var kd = YQ.KanaDrills;
      if (kd && typeof kd.openSyncDrill === 'function') {
        try { kd.openSyncDrill(); return; } catch (e) {}
      }
      YQ.go('/learn');
      return;
    }
    if (id === 's0-words') {
      if (!YQ.WordDrills) { YQ.toast('单词训练模块正在加载，请稍后再试'); return; }
      markDailyFlag('words');
      openWordMode('tiles', 'UNLOCKED');
      return;
    }
    if (id === 's0-sentences') {
      startS0SentenceDrill();
      return;
    }
    if (id === 'lesson' || (step && step.kind === 'lesson')) { startDailyLesson(); return; }
    if (id === 'words' || (step && step.kind === 'words')) { startDailyWords(); return; }
    if (id === 'quiz' || (step && step.kind === 'quiz')) { startDailyQuiz(); return; }
    if (id === 'review' || (step && step.kind === 'review')) { YQ.go('/review'); return; }

    if (step && step.kind && YQ.Progress && typeof YQ.Progress.runNextStep === 'function') {
      YQ.Progress.runNextStep(step);
      return;
    }
    YQ.go('/home');
  }

  YQ.action('runStageStep', function (el) {
    var id = el && el.getAttribute ? el.getAttribute('data-step-id') : '';
    var plan = stagePlan();
    var step = null;
    for (var i = 0; i < plan.steps.length; i++) {
      if (String(plan.steps[i].id) === String(id)) { step = plan.steps[i]; break; }
    }
    if (!step) return;
    if (step.locked) {
      YQ.toast('先完成前一步解锁', 1500);
      return;
    }
    if (YQ.isSheetOpen && YQ.isSheetOpen()) YQ.closeSheet();

    // S0 跟读任务走独立沉浸式一句一屏，不再在首页内联展开三张句子卡。
    if (step.id === 's0-sentences') {
      startS0SentenceDrill();
      return;
    }

    var P = YQ.Progress;
    if (step.source && P && typeof P.runPlanStep === 'function') {
      var handled = false;
      try { handled = P.runPlanStep(step.source); } catch (e) { handled = false; }
      if (handled) return;
    }
    runLocalStageStep(step);
  });

  YQ.action('s0SentenceDone', function () {
    var on = toggleDailyFlag('sentences');
    YQ.toast(on ? '已记录今日跟读 ✓' : '已取消跟读标记');
    YQ.render();
  });

  YQ.action('s0SentCheck', function (el) {
    var idx = parseInt(el && el.getAttribute ? el.getAttribute('data-idx') : '-1', 10);
    if (!(idx >= 0 && idx < 3)) return;
    var P = YQ.Progress;
    var res = null;
    if (P && typeof P.toggleS0Sentence === 'function') {
      try { res = P.toggleS0Sentence(idx); } catch (e) { res = null; }
    }
    if (!res || typeof res.done !== 'boolean') {
      var on = toggleDailyFlag('sentences');
      res = { done: on, count: on ? 1 : 0, allDone: on };
    }
    if (res.done) {
      if (P && typeof P.pulseGain === 'function') {
        try { P.pulseGain('lesson', { note: '跟读打卡 ' + res.count + '/3' }); } catch (e2) {}
      }
      YQ.toast(res.allDone ? '✓ 3 句跟读任务全部达成！' : ('已打卡第 ' + (idx + 1) + ' 句 (' + res.count + '/3)'));
    } else {
      YQ.toast('已取消第 ' + (idx + 1) + ' 句打卡 (' + res.count + '/3)');
    }
    YQ.render();
  });

  YQ.action('s0Speak', function (el) {
    var text = el.getAttribute('data-text') || '';
    if (!text || typeof YQ.speak !== 'function') return;
    var rate = parseFloat(el.getAttribute('data-rate'));
    if (!(rate > 0)) rate = 0.72;
    var reading = el.getAttribute('data-reading') || '';
    var karaEl = document.getElementById('s0d-kara');
    if (!karaEl && el.closest) {
      var wrap = el.closest('.qc-sent') || el.closest('.s0d-card') || el.closest('.quest-card');
      if (wrap) karaEl = wrap.querySelector('.kara-box, [data-kara]');
    }
    YQ.speak(text, {
      el: el,
      user: true,
      isJa: true,
      rate: rate,
      reading: reading,
      karaokeEl: karaEl
    });
  });

  // 振假名 display gate: the shared ruby helpers always emit <ruby>,
  // so when the learner turns furigana OFF we unwrap those elements into plain
  // text at render time (the DOM <ruby> may already be honoured elsewhere).
  function applyFuriganaPreference() {
    if (showFurigana()) return;
    var view = global.document && global.document.getElementById ? global.document.getElementById('view') : null;
    if (!view || !view.querySelectorAll) return;
    var rubies = view.querySelectorAll('ruby.yq-ruby, ruby');
    for (var i = rubies.length - 1; i >= 0; i--) {
      var rb = rubies[i];
      if (!rb || !rb.parentNode) continue;
      var parts = [];
      for (var c = 0; c < rb.childNodes.length; c++) {
        var child = rb.childNodes[c];
        if (child.nodeType === 1 && String(child.tagName).toLowerCase() === 'rt') continue;
        parts.push(child.textContent || '');
      }
      rb.parentNode.replaceChild(global.document.createTextNode(parts.join('')), rb);
    }
  }

  YQ.action('dailyLesson', startDailyLesson);

  YQ.action('lessonBack', function () {
    YQ.cancelCampaignNode();
    YQ.back('/learn/lessons');
  });

  YQ.action('dailyWords', startDailyWords);

  YQ.action('dailyQuiz', startDailyQuiz);

  YQ.action('dailyReview', function () {
    YQ.go('/review');
  });

  YQ.action('setPracticeTab', function (el) {
    practiceTab = el.getAttribute('data-v') || 'gen';
    YQ.render();
  });

  YQ.action('setLevel', function (el) {
    state.settings.level = el.getAttribute('data-v');
    YQ.save();
    YQ.render();
  });

  // 字号切换：统一委托给 core.js 的 YQ.setFontSize（立即更新 --fz、根字号、所有分段按钮与轻提示）。
  YQ.action('setFontSize', function (el) {
    var btn = (el && el.closest) ? el.closest('[data-act="setFontSize"]') : el;
    var v = (btn && btn.getAttribute) ? btn.getAttribute('data-v') : 'normal';
    if (typeof YQ.setFontSize === 'function') {
      YQ.setFontSize(v);
      return;
    }
    if (['compact', 'normal', 'large'].indexOf(v) < 0) v = 'normal';
    state.settings.fontSize = v;
    try { localStorage.setItem('yakiquiz.fz', v); } catch (e) {}
    document.documentElement.setAttribute('data-fz', v);
    YQ.save(true);
  });

  // 汉字头顶标假名（振假名）— delegates to the shared runtime when it owns the
  // preference (YQ.setShowFurigana / getShowFurigana), otherwise persists a
  // plain local flag and re-renders so every ruby surface updates at once.
  YQ.action('toggleFurigana', function (el) {
    var btn = (el && el.closest) ? (el.closest('[data-act="toggleFurigana"]') || el) : el;
    var next = !showFurigana();
    var applied = false;
    if (global.YQ && typeof global.YQ.setShowFurigana === 'function') {
      try { global.YQ.setShowFurigana(next); applied = true; } catch (e) { applied = false; }
      if (typeof global.YQ.getShowFurigana === 'function') {
        try { next = !!global.YQ.getShowFurigana(); } catch (e2) { /* keep local value */ }
      }
    }
    // Local flag always mirrors the choice so the render-time gate agrees even
    // if the shared runtime only stores the preference without applying it.
    try { localStorage.setItem('yq_show_furigana', next ? '1' : '0'); } catch (e3) { /* storage full */ }
    if (!applied && btn && btn.classList) {
      btn.classList.toggle('on', next);
      if (btn.setAttribute) btn.setAttribute('aria-checked', next ? 'true' : 'false');
    }
    if (YQ.haptic) YQ.haptic(6);
    YQ.toast(next ? '已开启振假名：汉字上方显示平假名' : '已关闭振假名：只显示汉字原文', 1500);
    YQ.render();
  });

  YQ.action('toggleSfxSetting', function () {
    var sfx = global.YQ_SFX;
    var on;
    if (sfx && typeof sfx.isEnabled === 'function') on = !!sfx.isEnabled();
    else on = state.settings.sfx !== false;
    if (sfx && typeof sfx.toggle === 'function') {
      try { sfx.toggle(); on = (typeof sfx.isEnabled === 'function') ? !!sfx.isEnabled() : !on; } catch (e) { on = !on; }
    } else {
      on = !on;
    }
    state.settings.sfx = on;
    try { localStorage.setItem('yq_sfx_enabled', on ? '1' : '0'); } catch (e2) { /* storage full */ }
    YQ.save(true);
    YQ.toast(on ? '闯关音效已开启' : '闯关音效已关闭', 1300);
    YQ.render();
  });

  YQ.action('setRate', function (el) {
    var value = parseFloat(el && el.getAttribute ? el.getAttribute('data-v') : '');
    if (!(value > 0)) return;
    state.settings.rate = value;
    try { localStorage.setItem('yakiquiz.rate', String(value)); } catch (e) { /* storage full */ }
    YQ.save(true);
    YQ.toast('默认朗读倍速 ' + value.toFixed(2).replace(/0$/, '') + '×', 1300);
    YQ.render();
  });

  YQ.action('setSkin', function (el) {
    var v = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (!v) return;
    state.settings.skin = v;
    YQ.save(true);
    YQ.toast('主题已切换：' + v, 1300);
    YQ.render();
  });

  YQ.action('setVoiceStyle', function (el) {
    var v = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (v === '') return;
    state.settings.voiceStyle = v;
    YQ.save(true);
    YQ.toast('语音音色已切换', 1300);
    YQ.render();
  });

  YQ.action('previewVoiceStyle', function (el) {
    var v = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (v === '') return;
    state.settings.voiceStyle = v;
    YQ.save(true);
    var text = 'おはようございます。青い空がとてもきれいです。';
    if (typeof YQ.speak === 'function') {
      // The exact 试听 button that was tapped animates in place on this row.
      var btn = (el && el.closest) ? (el.closest('[data-act="previewVoiceStyle"]') || el) : el;
      YQ.speak(text, { isJa: true, rate: 0.95, speaker: Number(v), user: true, el: btn });
    }
  });

  YQ.action('setWordLevel', function (el) {
    state.settings.wordLevel = el.getAttribute('data-v');
    vocabShown = 60;
    YQ.save();
    YQ.render();
  });

  YQ.action('setWordScope', function (el) {
    state.settings.wordScope = el.getAttribute('data-v') || 'dict';
    vocabShown = 60;
    YQ.save();
    YQ.render();
  });

  YQ.action('setWordKanaRow', function (el) {
    state.settings.wordKanaRow = el.getAttribute('data-v') || 'all';
    vocabShown = 60;
    YQ.save();
    YQ.render();
  });

  YQ.action('setKanjiFilter', function (el) {
    kanjiFilter = el.getAttribute('data-v') || 'INHERITED';
    kanjiShown = 120;
    YQ.render();
  });

  YQ.action('kanjiMore', function () {
    kanjiShown += 120;
    YQ.render();
  });

  YQ.action('setLessonStage', function (el) {
    state.settings.lessonStage = el.getAttribute('data-v') || 'all';
    YQ.save();
    YQ.render();
  });

  YQ.action('enrollWord', function (el) {
    var engine = global.YQ_SRS;
    if (!engine || typeof engine.ensureEnrolled !== 'function') {
      YQ.toast('复习引擎未加载，请重新打开应用');
      return;
    }
    var w = el.getAttribute('data-w') || '';
    if (!w) return;
    var r = el.getAttribute('data-r') || '';
    var m = el.getAttribute('data-m') || '';
    var lv = el.getAttribute('data-lv') || 'N5';
    var ex = el.getAttribute('data-ex') || '';
    var key = engine.vocabKey ? engine.vocabKey(w, r) : ('v:' + w + '|' + r);
    engine.ensureEnrolled(key, { type: 'v', w: w, r: r, m: m, lv: lv, ex: ex });
    if (typeof engine.flush === 'function') engine.flush();
    el.classList.add('on');
    el.textContent = '✓ 已复习';
    el.disabled = true;
    YQ.haptic(12);
    YQ.toast('已把「' + w + '」加入每日复习', 2000);
  });

  YQ.action('setKanaType', function (el) {
    var v = el.getAttribute('data-v') || 'both';
    state.settings.kanaType = (v === 'kata' || v === 'hira') ? v : 'both';
    state.settings.kanaTypeTouched = 1;
    YQ.save();
    YQ.render();
  });

  YQ.action('setKanaGroup', function (el) {
    state.settings.kanaGroup = el.getAttribute('data-v');
    YQ.save();
    YQ.render();
  });

  YQ.action('kanaDetail', function (el) {
    var dataType = el.getAttribute('data-type') || currentKanaType();
    if (dataType !== 'kata' && dataType !== 'hira' && dataType !== 'both') dataType = 'hira';
    var clicked = el.getAttribute('data-k') || '';
    var r = el.getAttribute('data-r') || '';
    var pair = kanaPairFor(clicked, dataType);
    var hiraChar = pair.hira, kataChar = pair.kata;
    var displayChar = dataType === 'kata' ? kataChar : (dataType === 'both' ? hiraChar : clicked);
    var displayRomaji = pair.romaji || r;
    var markType = dataType === 'kata' ? 'kata' : 'hira';
    var markChar = markType === 'kata' ? kataChar : hiraChar;
    var key = kanaKey(markType, markChar);
    var mastered = !!state.kana.mastered[key];
    var ex = D.examplesForKana(markType, markChar, 3);
    var examples = ex.map(function (v) {
      return '<button class="ex-row" data-act="speak" data-ja="1" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' +
        '<b>' + rubyW(v.w, v.r) + '</b><span>' + esc(v.r) + '</span><em>' + esc(String(v.m || '').split('；')[0]) + '</em></button>';
    }).join('');
    var kanaObj = { hira: hiraChar, kata: kataChar, romaji: displayRomaji, r: displayRomaji, k: displayChar, group: pair.group || '' };
    var detailAid = (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.renderDetailAid === 'function')
      ? global.YQ.KanaDrills.renderDetailAid(kanaObj) : '';
    YQ.sheet(
      '<div class="kana-sheet">' +
        '<div class="ks-main"><span class="ks-kana">' + esc(displayChar) + '</span>' +
          '<span class="ks-romaji">' + esc(displayRomaji) + '</span>' +
          '<button class="speak-btn big" data-act="speak" data-kana="1" data-text="' + esc(displayChar) + '">' + YQ.speakerIcon() + '</button>' +
        '</div>' +
        (dataType === 'both'
          ? '<div class="muted tiny ks-pair-line">' + esc(hiraChar) + ' ⇄ ' + esc(kataChar) + ' · ' + esc(displayRomaji) + '</div>'
          : '') +
        (detailAid ? '<div class="kana-aid-wrap" data-guide="kana-detail-aid">' + detailAid + '</div>' : '') +
        (examples ? '<div class="ks-label">包含这个假名的单词</div>' + examples : '') +
        '<button class="btn ghost wide" data-act="writeFromKana" data-k="' + esc(markChar) + '" data-r="' + esc(displayRomaji) + '">练习书写</button>' +
        '<button class="btn ' + (mastered ? 'ghost' : 'primary') + ' wide mt8" data-act="kanaMaster" data-k="' + esc(markChar) + '" data-type="' + markType + '">' +
          (mastered ? '取消「已掌握」' : '标记为已掌握') + '</button>' +
      '</div>',
      {
        after: function (box) {
          // Animate exactly the button this kana card rendered (scoped to the
          // sheet root) — never an unrelated .speak-btn from elsewhere.
          var root = (box && box.nodeType === 1 && box.querySelector) ? box : document;
          var btn = (root && root.querySelector) ? root.querySelector('.ks-main .speak-btn') : null;
          if (!btn || btn.nodeType !== 1) return;
          YQ.speak(displayChar, { isKana: true, el: btn, user: true });
        }
      }
    );
  });

  YQ.action('kanaMaster', function (el) {
    var type = el.getAttribute('data-type') || currentKanaType();
    type = type === 'kata' ? 'kata' : 'hira';
    var k = el.getAttribute('data-k');
    var key = kanaKey(type, k);
    if (state.kana.mastered[key]) delete state.kana.mastered[key];
    else state.kana.mastered[key] = 1;
    YQ.save();
    YQ.closeSheet();
    YQ.render();
  });

  YQ.action('kanaReset', function () {
    YQ.confirm('清空假名掌握标记？', '只清除「已掌握」记录，不影响其他学习数据。', '清空').then(function (ok) {
      if (!ok) return;
      state.kana.mastered = {};
      YQ.save();
      YQ.render();
    });
  });

  YQ.action('kanaPractice', function () {
    var type = currentKanaType();
    if (type !== 'kata') type = 'hira';
    YQ.sheet(
      '<div class="sheet-title">假名练习</div>' +
      '<div class="muted tiny">选择一种练习方式，每次 10 题</div>' +
      '<button class="sheet-opt" data-act="startKanaDrill" data-mode="k2r" data-type="' + type + '"><b>看假名选读音</b><span>あ → a</span></button>' +
      '<button class="sheet-opt" data-act="startKanaDrill" data-mode="r2k" data-type="' + type + '"><b>看读音选假名</b><span>ka → か</span></button>' +
      '<button class="sheet-opt" data-act="startKanaDrill" data-mode="listen" data-type="' + type + '"><b>听发音选假名</b><span>' + YQ.speakerIcon() + ' → か</span></button>',
      { tall: true }
    );
  });

  YQ.action('startKanaDrill', function (el) {
    var mode = el.getAttribute('data-mode');
    var type = el.getAttribute('data-type') || 'hira';
    YQ.closeSheet();
    var pool = D.kanaList(type, 'seion').concat(D.kanaList(type, 'dakuon')).concat(D.kanaList(type, 'yoon'));
    pool = pool.filter(function (k) { return k.k; });
    var picks = YQ.sample(pool, 10);
    var qs = picks.map(function (k) {
      var others = YQ.sample(pool.filter(function (x) { return x.r !== k.r; }), 3);
      if (mode === 'k2r') {
        var opts = YQ.shuffle([k.r].concat(others.map(function (o) { return o.r; })));
        return { drill: true, head: k.k, hint: '这个假名的读音是？', options: opts, answer: opts.indexOf(k.r), explain: k.k + ' 读作 ' + k.r, speak: k.k, isKana: true, autoSpeak: false };
      }
      if (mode === 'r2k') {
        var opts2 = YQ.shuffle([k.k].concat(others.map(function (o) { return o.k; })));
        return { drill: true, head: k.r, hint: '这个读音对应哪个假名？', options: opts2, answer: opts2.indexOf(k.k), explain: k.r + ' 写作 ' + k.k, speak: k.k, isKana: true, autoSpeak: false };
      }
      var opts3 = YQ.shuffle([k.k].concat(others.map(function (o) { return o.k; })));
      return { drill: true, head: '🎧', hint: '听发音，选出正确的假名', options: opts3, answer: opts3.indexOf(k.k), explain: '读作 ' + k.r + '，写作 ' + k.k, speak: k.k, isKana: true, autoSpeak: true, replay: true };
    });
    YQ_QUIZ.startDrill({ title: '假名练习', subtitle: type === 'hira' ? '平假名' : '片假名', questions: qs, level: type });
  });

  YQ.action('wordDetail', function (el) {
    var w = el.getAttribute('data-w'), r = el.getAttribute('data-r');
    var saved = state.words.saved.some(function (s) { return s.w === w && s.r === r; });
    var known = !!(state.words.known && (state.words.known[w + '|' + r] || state.words.known[w]));
    var v = null;
    D.vocab.forEach(function (x) { if (x.w === w && x.r === r) v = x; });
    if (!v) return;
    YQ.sheet(
      '<div class="kana-sheet">' +
        '<div class="ks-main"><span class="ks-kana word">' + rubyW(v.w, v.r) + '</span>' +
          '<span class="ks-romaji">' + esc(v.r) + '</span>' + pitch(v.w,v.r) +
          '<button class="speak-btn big" data-act="speak" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' + YQ.speakerIcon() + '</button>' +
        '</div>' +
        '<div class="ks-label">中文意思</div>' +
        '<div class="word-meaning">' + esc(v.m) + '</div>' +
        (v.ex ? '<div class="ks-label">例句</div>' +
          '<div class="word-ex"><span>' + ruby(v.ex) + '</span>' +
          YQ.speechButton('mini-speak', '朗读例句', v.ex, { isJa: true }) + '</div>' : '') +
        '<div class="ks-label">词性 / 级别</div>' +
        '<div class="muted small">' + esc(v.p) + ' · ' + esc(v.l) + '</div>' +
        (YQ.Atlas ? YQ.Atlas.dictionary(v) : '') +
        '<button class="btn ' + (known ? 'ghost' : 'primary') + ' wide mt12" data-act="toggleKnownWord" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' +
          (known ? '取消「已学」标记' : '标记为已学单词') + '</button>' +
        '<button class="btn ghost wide mt8" data-act="toggleWord" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' +
          (saved ? '从单词本移除' : '加入单词本') + '</button>' +
      '</div>',
      {
        after: function (box) {
          // In-place animation: the sheet's OWN header speak button this card
          // rendered — resolved inside this sheet's root, never a global query.
          var root = (box && box.nodeType === 1 && box.querySelector) ? box : document;
          var btn = (root && root.querySelector) ? root.querySelector('.ks-main .speak-btn') : null;
          if (!btn || btn.nodeType !== 1) return;
          YQ.speak(v.w, { reading: v.r, accent: (typeof v.ac === 'number' ? v.ac : -1), el: btn, user: true });
        }
      }
    );
  });

  YQ.action('toggleKnownWord', function (el) {
    var w = el.getAttribute('data-w'), r = el.getAttribute('data-r');
    var k = w + '|' + r;
    if (state.words.known[k] || state.words.known[w]) {
      delete state.words.known[k];
      delete state.words.known[w];
      YQ.toast('已取消已学标记');
    } else {
      state.words.known[k] = 1;
      YQ.recordStudy(1, 1);
      YQ.toast('已标记为已学单词');
    }
    YQ.save();
    if (YQ.isSheetOpen()) YQ.closeSheet();
    YQ.render();
  });

  YQ.action('toggleWord', function (el) {
    var w = el.getAttribute('data-w'), r = el.getAttribute('data-r');
    var idx = -1;
    state.words.saved.forEach(function (s, i) { if (s.w === w && s.r === r) idx = i; });
    if (idx >= 0) {
      state.words.saved.splice(idx, 1);
      YQ.toast('已从单词本移除');
    } else {
      var v = null;
      D.vocab.forEach(function (x) { if (x.w === w && x.r === r) v = x; });
      if (v) state.words.saved.unshift({ w: v.w, r: v.r, m: v.m, p: v.p, l: v.l });
      YQ.toast('已加入单词本');
    }
    YQ.save();
    if (YQ.isSheetOpen()) YQ.closeSheet();
    YQ.render();
  });

  YQ.action('removeSaved', function (el) {
    var i = parseInt(el.getAttribute('data-i'), 10);
    state.words.saved.splice(i, 1);
    YQ.save();
    YQ.render();
  });

  function activeWordPool() {
    var wordScope = state.settings.wordScope || 'dict';
    var level = state.settings.wordLevel || 'ALL';
    var kanaRow = state.settings.wordKanaRow || 'all';
    var base = wordScope === 'learned'
      ? buildLearnedWordsList().filter(function (v) { return level === 'ALL' || v.lv === level; })
      : D.vocabOfLevel(level);
    return base.filter(function (v) { return kanaRow === 'all' || kanaRowOfWord(v) === kanaRow; });
  }

  YQ.action('startFlash', function () {
    var pool = activeWordPool();
    if (!pool.length) { YQ.toast('当前分类下还没有可用单词'); return; }
    flash = { deck: YQ.sample(pool, Math.min(20, pool.length)), i: 0, flipped: false };
    YQ.go('/flash');
  });

  YQ.action('flashFlip', function () { flash.flipped = !flash.flipped; YQ.render(); });
  YQ.action('flashYes', function () {
    if (!flash) return;
    var v = flash.deck[flash.i];
    state.words.known[v.w + '|' + v.r] = 1;
    YQ.recordStudy(1, 1);
    nextFlash();
  });
  YQ.action('flashNo', function () {
    if (!flash) return;
    var v = flash.deck[flash.i];
    delete state.words.known[v.w + '|' + v.r];
    YQ.recordStudy(1, 0);
    nextFlash();
  });

  function nextFlash() {
    YQ.save();
    flash.flipped = false;
    if (flash.i >= flash.deck.length - 1) {
      YQ.toast('这一组记完了');
      flash = null;
      YQ.back('/learn/words');
      return;
    }
    flash.i += 1;
    YQ.render();
  }

  YQ.action('flashExit', function () { flash = null; YQ.back('/learn/words'); });

  YQ.action('startVocabQuiz', function () {
    var level = state.settings.wordLevel || 'ALL';
    var pool = activeWordPool();
    if (!pool.length) { YQ.toast('当前分类下还没有可用单词'); return; }
    var distractorPool = D.vocabOfLevel(level === 'ALL' ? 'N5' : level);
    var picks = YQ.sample(pool, Math.min(10, pool.length));
    var qs = picks.map(function (v) {
      var others = YQ.sample(distractorPool.filter(function (x) { return x.m !== v.m; }), 3);
      var opts = YQ.shuffle([v.m].concat(others.map(function (o) { return o.m; })));
      return {
        drill: true, head: v.w, hint: v.r + ' · ' + '选择正确的中文意思',
        options: opts.map(function (o) { return o.split('；')[0]; }),
        answer: opts.indexOf(v.m), explain: v.w + '（' + v.r + '）：' + v.m,
        speak: v.w, reading: v.r, autoSpeak: true, chineseOptions: true, promptZh: v.m, answerZh: v.m
      };
    });
    YQ_QUIZ.startDrill({ title: state.settings.wordScope === 'learned' ? '已学单词抽测' : '单词测试', subtitle: level === 'ALL' ? '全部' : level, questions: qs, level: level });
  });

  YQ.action('vocabMore', function () { vocabShown += 60; YQ.render(); });

  YQ.action('openLesson', function (el) {
    YQ.go('/lesson/' + el.getAttribute('data-id'));
  });

  YQ.action('lessonDone', function (el) {
    var id = el.getAttribute('data-id');
    if (markLessonComplete(findLessonById(id))) YQ.render();
  });

  YQ.action('lessonQuiz', function (el) {
    var id = el.getAttribute('data-id');
    startLessonPractice(findLessonById(id), true);
  });

  // ---------- 语法练习：生成 / 挑选 / 复习 / 随机 ----------
  function readDraft() {
    var ta = document.getElementById('grammar-input');
    if (ta) draft = ta.value;
    return draft;
  }

  YQ.action('genGrammar', function () {
    var text = readDraft();
    var parsed = D.parseGrammarInput(text);
    if (!parsed.length) {
      YQ.toast('先输入今天学的语法吧');
      return;
    }
    var found = [], missing = [];
    parsed.forEach(function (p) {
      if (p.grammar) found.push(p.grammar.i);
      else missing.push(p.text);
    });
    if (!found.length) {
      YQ.toast('没有匹配到题库中的语法：' + missing[0]);
      return;
    }
    if (missing.length) YQ.toast('有 ' + missing.length + ' 条没匹配到，已忽略');
    var genLevel = /^N[1-5]$/.test(state.settings.level) ? state.settings.level : '';
    var qs = buildQuizFromGrammarsSafe(found, state.settings.minQ, state.settings.maxQ, 'big', genLevel);
    if (!qs.length) {
      YQ.toast('选中的语法超出当前级别（' + (genLevel || '全部') + '），先提升级别再练');
      return;
    }
    var titles = parsed.filter(function (p) { return p.grammar; }).map(function (p) { return D.grammarName(p.grammar); });
    YQ_QUIZ.startGrammar({
      title: '今日练习 · ' + BIG_PRACTICE_LABEL,
      subtitle: titles.slice(0, 4).join(' · ') + (titles.length > 4 ? ' 等' : '') + (genLevel ? ' · ≤ ' + genLevel : ''),
      questions: qs,
      level: genLevel,
      mode: 'grammar',
      practiceKind: 'big'
    });
  });

  YQ.action('pickGrammar', function () {
    picked = {};
    var level = state.settings.level;
    var html =
      '<div class="sheet-title">从题库挑选语法</div>' +
      '<div class="chip-row">' + ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
        return '<button type="button" class="chip' + (lv === level ? ' on' : '') + '" data-act="pickToggleLevel" data-v="' + lv + '">' + lv + '</button>';
      }).join('') + '</div>' +
      '<input class="input" id="g-search" placeholder="搜索语法 / 意思" data-autofocus>' +
      '<div class="pick-list" id="pick-list"></div>' +
      '<div class="sheet-foot"><span class="muted tiny" id="pick-count">已选 0 个</span>' +
        '<button class="btn primary sm" data-act="confirmPick">生成练习</button></div>';

    YQ.sheet(html, {
      tall: true,
      after: function (box) {
        var listEl = box.querySelector('#pick-list');
        var searchEl = box.querySelector('#g-search');
        var countEl = box.querySelector('#pick-count');
        if (!listEl || !searchEl || !searchEl.addEventListener) return;

        function draw() {
          var res = D.searchGrammars(searchEl.value, state.settings.level, 40);
          listEl.innerHTML = res.map(function (g) {
            var on = !!picked[g.i];
            return '<button type="button" class="pick-row' + (on ? ' on' : '') + '" data-act="pickToggle" data-id="' + g.i + '">' +
              '<span class="pr-pattern">' + ruby(g.p) + '</span>' +
              '<span class="pr-meaning">' + esc(g.m) + '</span>' +
              '<span class="pr-check">' + (on ? '✓' : '') + '</span></button>';
          }).join('') || '<div class="empty tiny">没有找到</div>';
          if (countEl) countEl.textContent = '已选 ' + Object.keys(picked).length + ' 个';
        }
        searchEl.addEventListener('input', draw);
        box.querySelectorAll('[data-act="pickToggleLevel"]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.settings.level = b.getAttribute('data-v');
            YQ.save();
            box.querySelectorAll('[data-act="pickToggleLevel"]').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            draw();
          });
        });
        draw();
      }
    });
  });

  YQ.action('pickToggleLevel', function (el) {
    var lv = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (!/^N[1-5]$/.test(lv)) return;
    state.settings.level = lv;
    picked = {};
    YQ.save();
    YQ.toast('已在 ' + lv + ' 以下挑选语法', 1200);
  });

  YQ.action('pickToggle', function (el) {
    var id = el.getAttribute('data-id');
    if (picked[id]) delete picked[id];
    else picked[id] = 1;
    el.classList.toggle('on');
    el.querySelector('.pr-check').textContent = picked[id] ? '✓' : '';
    var c = document.getElementById('pick-count');
    if (c) c.textContent = '已选 ' + Object.keys(picked).length + ' 个';
  });

  YQ.action('confirmPick', function () {
    var ids = Object.keys(picked);
    if (!ids.length) { YQ.toast('先选几个语法点'); return; }
    var names = ids.map(function (id) { var g = D.grammarById(id); return g ? g.p : id; });
    draft = names.join('\n');
    YQ.closeSheet();
    var capLevel = /^N[1-5]$/.test(state.settings.level) ? state.settings.level : '';
    var qs = buildQuizFromGrammarsSafe(ids, state.settings.minQ, state.settings.maxQ, 'big', capLevel);
    if (!qs.length) { YQ.toast('所选语法在当前级别没有题目，试试切换级别'); return; }
    YQ_QUIZ.startGrammar({
      title: '语法练习 · ' + BIG_PRACTICE_LABEL,
      subtitle: names.slice(0, 4).join(' · ') + (names.length > 4 ? ' 等' : '') + (capLevel ? ' · ≤ ' + capLevel : ''),
      questions: qs,
      level: capLevel || '',
      mode: 'pick',
      practiceKind: 'big'
    });
  });

  YQ.action('practiceStageStart', function (el) {
    var stage = el && el.getAttribute ? (el.getAttribute('data-stage') || '') : '';
    if (!/^N[1-5]$/.test(stage)) {
      stage = currentStageInfo().stage;
      if (!/^N[1-5]$/.test(stage)) stage = 'N5';
    }
    var count = el && el.getAttribute ? parseInt(el.getAttribute('data-count'), 10) : 8;
    if (!(count > 0)) count = 8;
    // 大练习: stage test from enrolled lessons of this stage, capped at the stage.
    var qs = gateQuizQuestions(stageInheritedGrammarQuestions(stage, count * 2), 'big', stage).slice(0, count);
    if (!qs.length) {
      qs = gateQuizQuestions(D.randomQuestions(stage, count * 2), 'big', stage).slice(0, count);
    }
    if (!qs.length) { YQ.toast('本阶段题库准备中，稍后再试'); return; }
    if (global.YQ_QUIZ && typeof global.YQ_QUIZ.startGrammar === 'function') {
      global.YQ_QUIZ.startGrammar({
        title: '本阶段语法练习 · ' + BIG_PRACTICE_LABEL,
        subtitle: stage + ' 及以下 · ' + qs.length + ' 题 · 承接主线',
        questions: qs,
        level: stage,
        mode: 'stage',
        practiceKind: 'big'
      });
    }
  });

  YQ.action('startReview', function () {
    if (!state.wrong.length) { YQ.toast('错题本是空的'); return; }
    var qmap = {};
    D.questions.forEach(function (q) { qmap[q.i] = q; });
    var qs = state.wrong.map(function (w) { return qmap[w && w.id != null ? w.id : w]; }).filter(Boolean);
    if (!qs.length) { YQ.toast('错题对应的题目找不到了'); return; }
    // 错题回炉 is a big-practice surface but still capped at the learner's
    // current level: a wrong item from a higher level never leaks back in.
    var reviewLevel = /^N[1-5]$/.test(state.settings.level) ? state.settings.level : '';
    var gated = gateQuizQuestions(qs, 'big', reviewLevel).slice(0, state.settings.reviewCount);
    var higherOnly = qs.some(function (q) { return !global.YQ_QUIZ.withinLevel(q, reviewLevel); });
    if (!gated.length) { YQ.toast('错题都高于当前级别（' + reviewLevel + '），先提升级别再复习'); return; }
    YQ_QUIZ.startGrammar({
      title: '每日复习 · 错题回炉',
      subtitle: '错题回顾 · ' + BIG_PRACTICE_LABEL + (higherOnly ? ' · 已略去高于 ' + reviewLevel + ' 的题' : ''),
      questions: gated,
      level: reviewLevel,
      mode: 'review',
      practiceKind: 'big'
    });
  });

  YQ.action('startRandom', function () {
    var level = state.settings.level;
    var count = state.settings.randomCount;
    var qs = gateQuizQuestions(D.randomQuestions(level, count * 3), 'big', level).slice(0, count);
    if (!qs.length) { YQ.toast('这个级别暂时没有题目'); return; }
    YQ_QUIZ.startGrammar({
      title: '随机做题 · ' + BIG_PRACTICE_LABEL,
      subtitle: level + ' 及以下 随机 ' + qs.length + ' 题',
      questions: qs,
      level: level,
      mode: 'random',
      practiceKind: 'big'
    });
  });

  YQ.action('openHistory', function (el) {
    var id = el.getAttribute('data-id');
    var h = null;
    state.history.forEach(function (x) { if (x.id === id) h = x; });
    if (!h) return;
    var qmap = {};
    D.questions.forEach(function (q) { qmap[q.i] = q; });
    var questions = h.qids.map(function (qid) { return qmap[qid]; }).filter(Boolean);
    if (!questions.length) { YQ.toast('题目数据缺失'); return; }
    var details = questions.map(function (q, i) {
      var ans = h.answers[i];
      var ok = YQ_QUIZ.isCorrect(q, ans);
      return { q: q, ans: ans, ok: ok };
    });
    // 用只读结果视图展示
    YQ_QUIZ.showHistory({
      id: h.id, at: h.at, title: h.title, subtitle: h.subtitle, level: h.level,
      total: h.total, correct: h.correct, details: details
    });
  });

  YQ.action('delWrong', function (el) {
    var id = el.getAttribute('data-id');
    state.wrong = state.wrong.filter(function (w) { return w.id !== id; });
    YQ.save();
    YQ.render();
  });

  YQ.action('step', function (el) {
    var key = el.getAttribute('data-key');
    var d = parseInt(el.getAttribute('data-d'), 10);
    var limits = { minQ: [1, 5], maxQ: [1, 8], reviewCount: [5, 40], randomCount: [5, 40] };
    var lim = limits[key] || [1, 20];
    var v = (state.settings[key] || lim[0]) + d;
    if (v < lim[0]) v = lim[0];
    if (v > lim[1]) v = lim[1];
    state.settings[key] = v;
    if (key === 'minQ' && state.settings.maxQ < v) state.settings.maxQ = v;
    if (key === 'maxQ' && state.settings.minQ > v) state.settings.minQ = v;
    YQ.save();
    YQ.render();
  });

  YQ.action('toggleAutoSpeak', function () {
    state.settings.autoSpeak = !state.settings.autoSpeak;
    YQ.save();
    YQ.render();
  });

  YQ.action('diagView', function () {
    var box = document.getElementById('diag-log-box');
    if (!box) return;
    var text = '';
    if (YQ.bridge && YQ.bridge.getDiagnosticsLog) {
      try { text = String(YQ.bridge.getDiagnosticsLog() || ''); } catch (e) { text = '读取日志失败：' + e.message; }
    } else {
      text = '=== Browser Preview Diagnostics ===\nUA: ' + navigator.userAgent + '\n(原生崩溃与系统退出日志仅在安卓 APK 内可用)';
    }
    box.textContent = text || '(暂无日志)';
    box.style.display = 'block';
    box.scrollTop = box.scrollHeight;
  });

  YQ.action('diagCopy', function () {
    if (YQ.bridge && YQ.bridge.copyDiagnosticsLog) {
      var ok = false;
      try { ok = !!YQ.bridge.copyDiagnosticsLog(); } catch (e) {}
      YQ.toast(ok ? '已复制诊断日志，可直接粘贴发送' : '复制失败，请点「查看日志」手动复制', 2600);
      return;
    }
    var box = document.getElementById('diag-log-box');
    if (box && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(box.textContent || '').then(function () { YQ.toast('已复制诊断日志'); });
    } else {
      YQ.toast('请在安卓端使用复制或分享功能');
    }
  });

  YQ.action('diagShare', function () {
    if (YQ.bridge && YQ.bridge.shareDiagnosticsLog) {
      try { YQ.bridge.shareDiagnosticsLog(); } catch (e) { YQ.toast('分享失败，请使用「复制日志」'); }
    } else {
      YQ.toast('导出分享仅在安卓 APK 内可用');
    }
  });

  YQ.action('diagClear', function () {
    if (YQ.bridge && YQ.bridge.clearDiagnosticsLog) {
      try { YQ.bridge.clearDiagnosticsLog(); } catch (e) {}
    }
    var box = document.getElementById('diag-log-box');
    if (box) { box.textContent = '(日志已清空)'; }
    YQ.toast('诊断日志已清空');
  });

  YQ.action('resetAll', function () {
    YQ.confirm('重置学习数据？', '进度、错题本、单词本、练习记录都会被清空，且无法恢复。', '重置').then(function (ok) {
      if (!ok) return;
      YQ.reset();
      campaignStagePick = '';
      campaignActiveCtx = null;
      campaignCompletedKey = null;
      cpDismissClearOverlay();
      YQ.toast('已清除');
      YQ.go('/home', 'reset');
      setTimeout(function () { YQ.render(); }, 50);
    });
  });

  // 搜索框与语速滑杆（渲染后绑定）
  function bindInputs() {
    applyFuriganaPreference();
    var vs = document.getElementById('vocab-search');
    if (vs) {
      vs.value = state.settings.wordQuery || '';
      var timer = null;
      vs.addEventListener('input', function () {
        state.settings.wordQuery = vs.value;
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          vocabShown = 60;
          var scrollY = window.scrollY;
          YQ.render();
          window.scrollTo(0, scrollY);
          var again = document.getElementById('vocab-search');
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }, 260);
      });
    }
    var ta = document.getElementById('grammar-input');
    if (ta) {
      ta.addEventListener('input', function () { draft = ta.value; });
    }
    var kq = document.getElementById('lookup-kanji-search');
    if (kq) {
      kq.value = lookupKanjiQuery || '';
      var ktimer = null;
      kq.addEventListener('input', function () {
        lookupKanjiQuery = kq.value;
        if (ktimer) clearTimeout(ktimer);
        ktimer = setTimeout(function () {
          lookupKanjiShown = 120;
          var scrollY = window.scrollY;
          YQ.render();
          window.scrollTo(0, scrollY);
          var again = document.getElementById('lookup-kanji-search');
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }, 240);
      });
    }
    var rr = document.getElementById('rate-range');
    if (rr) {
      rr.addEventListener('input', function () {
        state.settings.rate = parseFloat(rr.value);
        var num = document.querySelector('.rate-num');
        if (num) num.textContent = state.settings.rate.toFixed(2);
        YQ.save();
      });
      // (No YQ.speak here: a slider release must not animate an unrelated
      // speaker button — the animation belongs only to buttons actually tapped.)
    }
  }

  // ---- 训练模式 / 英雄卡 CTA 事件委托（新模块按钮可能只带 data-kana-mode / data-word-mode） ----
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target) return;

    var kanaModeEl = closestAttr(target, 'data-kana-mode');
    if (kanaModeEl) {
      var kanaMode = kanaModeEl.getAttribute('data-kana-mode');
      if (kanaMode === 'sync' || kanaMode === 'sprint' || kanaMode === 'pairs' || kanaMode === 'weak') {
        e.preventDefault();
        e.stopPropagation();
        openKanaMode(kanaMode);
        return;
      }
    }

    var wordModeEl = closestAttr(target, 'data-word-mode');
    if (wordModeEl) {
      var wordMode = wordModeEl.getAttribute('data-word-mode');
      if (wordMode === 'tiles' || wordMode === 'quick') {
        e.preventDefault();
        e.stopPropagation();
        openWordMode(wordMode, currentWordLevel());
        return;
      }
    }

    // 英雄卡 CTA：优先读取 data-kana-cta，否则按薄弱数量智能推荐
    var hero = null, node = target;
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute('data-guide') === 'kana-hero') { hero = node; break; }
      node = node.parentNode;
    }
    if (!hero) return;
    var btn = target;
    while (btn && btn !== hero && btn.nodeType === 1 && btn.tagName !== 'BUTTON' && btn.getAttribute('role') !== 'button') {
      btn = btn.parentNode;
    }
    if (!btn || btn === hero || btn.nodeType !== 1) return;
    if (btn.tagName !== 'BUTTON' && btn.getAttribute('role') !== 'button') return;
    var ctaMode = btn.getAttribute('data-kana-cta') || btn.getAttribute('data-mode') || '';
    if (!ctaMode) {
      var dual = null;
      try {
        if (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.getDualProgress === 'function') {
          dual = global.YQ.KanaDrills.getDualProgress(allKanaPairs());
        }
      } catch (e2) {}
      if (dual && dual.weakCount > 0) ctaMode = 'weak';
      else if (dual && dual.kataLagCount > 0) ctaMode = 'sync';
      else ctaMode = kanaWeakCount() > 0 ? 'weak' : 'sprint';
    }
    e.preventDefault();
    e.stopPropagation();
    openKanaMode(ctaMode);
  }, true);

  // ---------- 3-minute micro-learning actions ----------

  // ---------- calm /home sheets + immersive S0 drill actions ----------
  YQ.action('closeSheet', function () {
    YQ.closeSheet();
  });

  YQ.launchStudyNode = cpLaunchNode;
  YQ.action('cpNode', function (el) {
    if (!el || !el.getAttribute) return;
    cpLaunchNode(
      el.getAttribute('data-kind') || '',
      el.getAttribute('data-unit') || '',
      el.getAttribute('data-lesson') || ''
    );
  });

  // Stage Clear celebration overlay actions.
  YQ.action('cpClearDismiss', function () {
    cpDismissClearOverlay();
  });

  YQ.action('cpClearRoadmap', function () {
    cpDismissClearOverlay();
    YQ.go('/roadmap');
  });

  YQ.action('cpClearNext', function (el) {
    if (!el || !el.getAttribute) { cpDismissClearOverlay(); return; }
    var kind = el.getAttribute('data-kind') || '';
    var unitId = el.getAttribute('data-unit') || '';
    var lessonId = el.getAttribute('data-lesson') || '';
    cpDismissClearOverlay();
    cpLaunchNode(kind, unitId, lessonId);
  });

  YQ.action('lookupTab', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : 'kana';
    lookupTab = value === 'words' ? 'words' : (value === 'kanji' ? 'kanji' : 'kana');
    if (YQ.haptic) YQ.haptic(4);
    YQ.render();
  });

  YQ.action('lookupKanjiLevel', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : 'ALL';
    lookupKanjiLevel = (value === 'ALL' || /^N[1-5]$/.test(value)) ? value : 'ALL';
    lookupKanjiShown = 120;
    YQ.render();
  });

  YQ.action('lookupKanjiMore', function () {
    lookupKanjiShown += 120;
    YQ.render();
  });

  YQ.action('openStagePicker', function () {
    var currentStage = currentCampaignStage();
    var rows = STAGES.map(function (st) {
      var on = st.id === currentStage;
      return '<button type="button" class="hm-sheet-step' + (on ? ' current' : '') +
        '" data-act="pickHomeStage" data-v="' + st.id + '">' +
        '<span class="hm-sheet-no">' + esc(st.id) + '</span>' +
        '<span class="hm-sheet-main"><b>' + esc(st.id + ' ' + (CP_STAGE_LABELS[st.id] || st.label)) + '</b>' +
          '<em>' + esc(st.id === 'S0' ? '五十音 + 9键 + 真词闭环' : '标准日语教学闯关') + '</em></span>' +
        '<span class="hm-sheet-stamp">' + (on ? '当前' : '切换') + '</span>' +
      '</button>';
    }).join('');
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">学习起点</div>' +
        '<div class="hm-sheet-title">切换学习阶段</div>' +
        '<p class="hm-sheet-sub">已学内容会按阶段继承，不会清空任何记录。</p>' +
        '<div class="hm-sheet-steps">' + rows + '</div>' +
        '<button type="button" class="btn ghost wide hm-sheet-close" data-act="closeSheet">收起</button>' +
      '</div>',
      { tall: true }
    );
  });

  YQ.action('pickHomeStage', function (el) {
    var stage = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (!/^(S0|N[1-5])$/.test(stage)) return;
    var P = YQ.Progress;
    var ok = false;
    if (P && typeof P.setStartStage === 'function') {
      try { ok = P.setStartStage(stage); } catch (e) { ok = false; }
    }
    if (!ok) {
      state.settings.startStage = stage;
      YQ.save();
    }
    campaignStagePick = stage;
    YQ.closeSheet();
    YQ.render();
    YQ.toast(stage === 'S0' ? '已按零基础从五十音排课' : '已按 ' + stage + ' 起步排课', 1600);
  });



  YQ.action('openHomeProgress', function () {
    homeProgressSheet();
  });

  YQ.action('openStepReview', function (el) {
    var id = el && el.getAttribute ? el.getAttribute('data-step-id') : '';
    openStepReviewSheet(id);
  });

  YQ.action('homeExtraDrill', function () {
    var info = activeStageInfo();
    if (info && info.stage === 'S0') {
      openKanaMode('sprint');
      return;
    }
    var level = info.stage;
    var questions = gateQuizQuestions(microGrammarQuestions(level, 12), 'micro', level).slice(0, 5);
    if (!questions.length) {
      YQ.toast('这个级别的题库暂时没有题目');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    global.YQ_QUIZ.startGrammar({
      title: level + ' 微刷 · 再来一局',
      subtitle: MICRO_PRACTICE_LABEL + ' · 5 题 · 约 2 分钟',
      questions: questions,
      level: level,
      mode: 'micro',
      practiceKind: 'micro'
    });
  });

  YQ.action('s0DrillNext', function () {
    var list = s0DrillSentences();
    if (!list.length) { YQ.go('/home', true); return; }
    if (s0Drill.done) return;
    if (s0Drill.index < list.length - 1) {
      s0Drill.index += 1;
      YQ.haptic(8);
      YQ.render();
      return;
    }
    s0Drill.done = true;
    try { markAllS0SentencesDone(); } catch (e) { markDailyFlag('sentences'); }
    YQ.haptic(16);
    YQ.render();
    YQ.toast('✓ 今日 3 句跟读完成，任务已通关！', 1800);
  });

  YQ.action('s0DrillExit', function () {
    if (s0Drill.timer) {
      clearTimeout(s0Drill.timer);
      s0Drill.timer = null;
    }
    YQ.go('/home', true);
  });

  YQ.action('s0DrillHome', function () {
    if (s0Drill.timer) {
      clearTimeout(s0Drill.timer);
      s0Drill.timer = null;
    }
    YQ.go('/home', true);
  });

  YQ.action('practiceMicroLevel', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (!/^N[1-5]$/.test(value)) return;
    practiceMicroLevel = value;
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('practiceMicro5', function () {
    var level = practiceMicroLevelValue();
    var chosen = gateQuizQuestions(microGrammarQuestions(level, 12), 'micro', level).slice(0, 5);
    if (!chosen.length) {
      YQ.toast('这个级别的题库暂时没有题目');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    YQ_QUIZ.startGrammar({
      title: level + ' 语法微刷',
      subtitle: MICRO_PRACTICE_LABEL + ' · 本级别及以下选择与填空 · 5 题',
      level: level,
      mode: 'micro',
      practiceKind: 'micro',
      questions: chosen
    });
  });

  YQ.action('practiceExam', function () {
    var level = state.settings.level;
    if (!/^N[1-5]$/.test(level)) level = 'N5';
    // 大练习: 20-item mock exam, strictly this level or below (ordering items
    // included) — zero higher-level leaks.
    var questions = gateQuizQuestions(D.randomQuestions(level, 60), 'big', level).slice(0, 20);
    if (!questions.length) {
      YQ.toast('这个级别的题库暂时没有题目');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    YQ_QUIZ.startGrammar({
      title: level + ' 模拟考 · ' + BIG_PRACTICE_LABEL,
      subtitle: '模拟考模式 · ' + level + ' 及以下 · ' + questions.length + ' 题',
      questions: questions,
      level: level,
      mode: 'exam',
      practiceKind: 'big'
    });
  });

  YQ.action('kanaTab', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : 'drill';
    kanaScreenTab = value === 'table' ? 'table' : 'drill';
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('kanaMicro5', function () {
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startDrill !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    var all = allKanaPairs();
    var picks = kanaNextGroup(all, 5);
    if (!picks.length) {
      YQ.toast('五十音数据还在准备');
      return;
    }
    var questions = picks.map(function (pair, idx) {
      var others = YQ.sample(all.filter(function (x) { return x.hira !== pair.hira; }), 3);
      if (idx % 2 === 1) {
        var listenOptions = YQ.shuffle([pair.hira].concat(others.map(function (o) { return o.hira; })));
        return {
          drill: true,
          head: '🎧',
          hint: '听发音，选出正确的平假名',
          options: listenOptions,
          answer: listenOptions.indexOf(pair.hira),
          explain: '读作 ' + pair.romaji + '，写作 ' + pair.hira + ' / ' + pair.kata,
          speak: pair.hira,
          isKana: true,
          autoSpeak: true,
          replay: true
        };
      }
      var readingOptions = YQ.shuffle([pair.romaji].concat(others.map(function (o) { return o.romaji; })));
      return {
        drill: true,
        head: pair.hira + ' / ' + pair.kata,
        hint: '这个假名的读音是？',
        options: readingOptions,
        answer: readingOptions.indexOf(pair.romaji),
        explain: pair.hira + ' / ' + pair.kata + ' 读作 ' + pair.romaji,
        speak: pair.hira,
        isKana: true,
        autoSpeak: false
      };
    });
    YQ_QUIZ.startDrill({
      title: '继续下一组假名',
      subtitle: '5 字 · 约 3 分钟 · 平片同步',
      questions: questions,
      level: 'kana'
    });
  });

  YQ.action('wordsTab', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : 'drill';
    wordsScreenTab = value === 'dict' ? 'dict' : 'drill';
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('wordsMicro5', function () {
    var level = microWordLevelValue();
    var picks = pickMicroWords(level, 5);
    if (!picks.length) {
      YQ.toast('当前级别还没有可用单词');
      return;
    }
    var engine = global.YQ_SRS;
    if (engine && typeof engine.ensureEnrolled === 'function') {
      picks.forEach(function (v) {
        var key = engine.vocabKey ? engine.vocabKey(v.w, v.r) : ('v:' + v.w + '|' + v.r);
        engine.ensureEnrolled(key, {
          type: 'v', w: v.w, r: v.r, m: v.m, lv: v.lv || v.l || level, ex: v.ex || ''
        });
      });
      if (typeof engine.flush === 'function') engine.flush();
    }
    flash = { deck: picks, i: 0, flipped: false, known: 0, micro: true };
    YQ.go('/flash');
  });

  YQ.action('cycleLessonAid', function () {
    if (lessonAid === 'kana') lessonAid = 'romaji';
    else if (lessonAid === 'romaji') lessonAid = 'raw';
    else lessonAid = 'kana';
    if (YQ.haptic) YQ.haptic(5);
    YQ.render();
    YQ.toast(lessonAid === 'kana' ? '假名注音：汉字 + 读音' : (lessonAid === 'romaji' ? '已加罗马音' : '纯原文：隐藏读音'), 1400);
  });

  YQ.action('toggleLessonView', function () {
    lessonMicro.view = lessonMicro.view === 'full' ? 'micro' : 'full';
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('lessonCardGo', function (el) {
    var l = findLessonById(lessonMicro.id);
    if (!l) return;
    ensureLessonMicro(l);
    var deck = lessonMicro.deck || buildLessonMicroDeck(l);
    var delta = parseInt(el && el.getAttribute ? el.getAttribute('data-d') : '1', 10);
    if (delta !== -1 && delta !== 1) delta = 1;
    var next = lessonMicro.index + delta;
    if (next < 0) next = 0;
    if (next > deck.length - 1) next = deck.length - 1;
    var origin = lessonMicro;
    function advance() {
      if (lessonMicro !== origin) return;
      lessonMicro.index = next;
      YQ.haptic(8);
      YQ.render();
    }
    advance();
  });

  YQ.action('lessonCheckPick', function (el) {
    var checkId = el && el.getAttribute ? el.getAttribute('data-cid') : '';
    var pick = parseInt(el && el.getAttribute ? el.getAttribute('data-i') : '-1', 10);
    var l = findLessonById(lessonMicro.id);
    if (!l || !checkId || !(pick >= 0)) return;
    ensureLessonMicro(l);
    var checks = [];
    for (var i = 0; i < lessonMicro.deck.length; i++) {
      if (lessonMicro.deck[i].type === 'check') {
        checks = lessonMicro.deck[i].checks || [];
        break;
      }
    }
    var chk = null;
    for (var c = 0; c < checks.length; c++) {
      if (checks[c].id === checkId) { chk = checks[c]; break; }
    }
    if (!chk) return;
    if (lessonMicro.answers[checkId]) return;

    var ok = pick === chk.answer;
    lessonMicro.answers[checkId] = { pick: pick, ok: ok };
    if(chk.point) YQ.Knowledge.evidence(chk.point,ok);

    var wrap = document.querySelector('[data-check-wrap="' + checkId + '"]');
    if (wrap) {
      var options = wrap.querySelectorAll('.ls-opt');
      for (var j = 0; j < options.length; j++) {
        var optionIndex = parseInt(options[j].getAttribute('data-i'), 10);
        options[j].classList.add('locked');
        var mark = options[j].querySelector('.ls-opt-mark');
        if (optionIndex === chk.answer) {
          options[j].classList.add('ok');
          if (mark) mark.textContent = '✓';
        } else if (optionIndex === pick) {
          options[j].classList.add('bad');
          if (mark) mark.textContent = '✕';
        }
        options[j].setAttribute('aria-pressed', optionIndex === pick ? 'true' : 'false');
      }
      var feedback = wrap.querySelector('.ls-check-fb');
      if (feedback) {
        feedback.hidden = false;
        feedback.className = 'ls-check-fb ' + (ok ? 'on-ok' : 'on-bad');
        var title = feedback.querySelector('[data-fb-title]');
        if (title) {
          title.textContent = ok ? '✓ 答对了' : '✕ 差一点 · 正确答案已标绿';
        }
      }
    }

    YQ.haptic(ok ? 12 : 18);
    var speakText = chk.speakText || chk.ja || '';
    if (speakText && typeof YQ.speak === 'function') {
      YQ.speak(speakText, { user: true, isJa: true, reading: chk.rd || '', el: el });
    }
    if (!ok) YQ.toast('别急，看完解析再进下一张', 1600);
  });

  YQ.action('lessonMicroComplete', function () {
    var route = YQ.current();
    var l = route && route.name === '/lesson/:id' && findLessonById(route.params.id);
    if (!l || l.i !== lessonMicro.id || !markLessonComplete(l)) return;
    var unit = { lesson: l };
    if (!campaignNodeDone('yq_unit_words_' + l.i) && lessonCampaignWords(l).length && startLessonWordsNode(unit)) return;
    if (!campaignNodeDone('yq_unit_quiz_' + l.i) && startLessonQuizNode(unit)) return;
    continueAfterLesson(l);
  });

  function continueAfterLesson(l) {
    var next = nextStageLesson(l.lv);
    YQ.go(next ? '/lesson/' + encodeURIComponent(next.i) : '/roadmap', true);
  }

  YQ.continueAfterLessonQuiz = function (id) {
    var lesson = findLessonById(id);
    if (!lesson || !lessonDone(id) || !campaignNodeDone('yq_unit_quiz_' + id)) return false;
    campaignCompletedKey = null;
    continueAfterLesson(lesson);
    return true;
  };

  YQ.action('lessonMicroDrill', function (el) {
    startLessonPractice(findLessonById(el.getAttribute('data-id')));
  });

  YQ.action('lessonGrammar', function () {
    startLessonPractice(findLessonById(lessonMicro.id));
  });

  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('toggle', function (event) {
      var target = event && event.target;
      if (target && target.classList && target.classList.contains('hg-fold-panel')) {
        practiceFoldOpen = !!target.open;
      }
    }, true);
  }

  global.YQ_SCREENS = { bindInputs: bindInputs, home: home, roadmap: renderRoadmap, flash: flashScreen, applyFurigana: applyFuriganaPreference };

  // Headless E2E helper: replay the Stage Clear celebration on demand.
  // YQ.testStageClear() picks the next unfinished node; an explicit flag key
  // (e.g. 'yq_unit_kana_s0-03') can be passed to target a specific node.
  YQ.testStageClear = function (key) {
    var k = key || cpDemoClearKey();
    if (!k) { YQ.toast('当前阶段没有可演示的关卡'); return false; }
    campaignCompletedKey = k;
    var h = String(global.location.hash || '').replace(/^#/, '');
    if (h === '/home' || h === '' || h.indexOf('/home?') === 0) YQ.render();
    else YQ.go('/home');
    return true;
  };

  // Never let the celebration linger over another route (tab bar navigation).
  if (global.addEventListener) {
    global.addEventListener('hashchange', function () { cpDismissClearOverlay(); });
  }

  YQ.route('/home', home);
  YQ.route('/stats', renderStats);
  YQ.route('/roadmap', renderRoadmap);
  YQ.route('/lookup', lookupScreen);
  YQ.route('/s0-sentences', s0SentenceDrillScreen);
  YQ.route('/daily', dailyScreen);
  YQ.route('/learn', learnKana);
  YQ.route('/learn/kana', learnKana); // alias: drill 返回 / guide 深链兼容
  YQ.route('/learn/words', learnWords);
  // 汉字页统一由 lab.js 的 kanjiScreen 提供（同时注册 /kanji 与 /learn/kanji）。
  YQ.route('/learn/lessons', learnLessons);
  YQ.route('/lesson/:id', lessonDetail);
  YQ.route('/practice', practice);
  YQ.route('/me', me);
  YQ.route('/me/wrong', wrongBook);
  YQ.route('/me/history', historyScreen);
  YQ.route('/me/words', wordBook);
  YQ.route('/settings', settings);
  YQ.route('/about', about);
  YQ.route('/flash', flashScreen);
})(window);
