/* YakiQuiz Android — quiz engine: grammar sessions (choice / order / star) and light drills */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var D = global.YQ_DATA;
  var session = null;
  var resultFilter = 'all';
  var lastFbScrollKey = '';

  function ensureQuizStyles() {
    if (!global.document || typeof global.document.createElement !== 'function') return;
    try {
      if (global.document.getElementById('yq-quiz-thumb-style')) return;
      var style = global.document.createElement('style');
      style.id = 'yq-quiz-thumb-style';
      style.type = 'text/css';
      style.textContent = [
        '.quiz-guide{border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));font-weight:700;flex:none;padding:7px 10px;min-height:34px;}',
        '.quiz-guide:active{border-color:var(--pink);color:var(--pink-d);}',
        '.quiz-exit{font-size:calc(13px * var(--fz, 1));font-weight:700;min-height:34px;padding:7px 10px;}',
        '.quiz-title{font-size:calc(13.5px * var(--fz, 1));}',
        '.quiz-foot.hg-quiz-foot{padding:14px 15px 20px !important;padding-bottom:calc(20px + env(safe-area-inset-bottom)) !important;gap:12px;}',
        '.quiz-foot.hg-quiz-foot .btn{flex:1;min-height:52px;font-size:calc(16px * var(--fz, 1));font-weight:800;letter-spacing:.02em;}',
        '.quiz-foot.hg-quiz-foot .btn.primary.is-ready{background:var(--hg-volt)!important;color:#141416!important;border-color:rgba(0,0,0,0.16)!important;box-shadow:none;transition:background .18s ease,color .18s ease,border-color .18s ease;}',
        '@media (prefers-reduced-motion:reduce){.q-deep-chev{transition:none;}}',
        '.q-segbar{display:flex;align-items:stretch;gap:3px;height:7px;margin-top:10px;}',
        '.q-seg{flex:1 1 0;min-width:3px;height:7px;background:var(--track);border:1px solid transparent;box-sizing:border-box;transition:background .18s ease,border-color .18s ease;}',
        '.q-seg.is-done{background:var(--line-strong);}',
        '.q-seg.is-ok{background:var(--ok,var(--green));}',
        '.q-seg.is-bad{background:var(--bad,var(--red));}',
        '.q-seg.is-retry{background:var(--signal-tint,#F4F6DC);border:1px dashed var(--gold,#8A7600);}',
        '.q-seg.is-retry.is-ok{background:var(--ok,var(--green));border-color:var(--gold,#8A7600);}',
        '.q-seg.is-retry.is-bad{background:var(--bad,var(--red));border-color:var(--gold,#8A7600);}',
        '.q-seg.is-cur{background:var(--hg-volt);border:1px solid var(--ink);box-shadow:0 0 0 2px var(--hg-volt-bg, rgba(212, 225, 0, 0.16));}',
        '.q-seg.is-cur.is-ok{background:var(--ok,var(--green));}',
        '.q-seg.is-cur.is-bad{background:var(--bad,var(--red));}',
        '.q-seg.is-cur.is-retry{border-style:solid;}',
        '.q-requeue-badge{flex:none;padding:2px 6px;border:1px dashed var(--gold,#8A7600);background:var(--signal-tint,#F4F6DC);color:var(--gold,#8A7600);font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));font-weight:800;letter-spacing:.08em;line-height:1.5;}',
        '.opt.is-correct{border-color:var(--green-border);background:var(--green-bg);box-shadow:inset 3px 0 0 0 var(--ok,var(--green));}',
        '.opt.is-correct .opt-text{color:var(--green);font-weight:700;}',
        '.opt.is-correct .opt-mark{background:var(--ok,var(--green));border-color:var(--ok,var(--green));color:var(--card);}',
        '.opt.is-wrong{border-color:var(--red-border);background:var(--red-bg);box-shadow:inset 3px 0 0 0 var(--bad,var(--red));}',
        '.opt.is-wrong .opt-text{color:var(--red);font-weight:700;}',
        '.opt.is-wrong .opt-mark{background:var(--bad,var(--red));border-color:var(--bad,var(--red));color:var(--card);}',
        /* One-screen grammar micro-session (390x844 audit): sticky top bar,
           stem card flexes so the 4 options land in the thumb arc above the
           fixed .hg-quiz-foot, and the feedback block stays compact so
           下一题 → is always one thumb-reach away. */
        '.quiz-top{position:sticky;top:0;z-index:30;}',
        '.quiz-body{display:flex;flex-direction:column;min-height:calc(100vh - 158px);min-height:calc(100dvh - 158px);padding-top:10px;padding-bottom:calc(104px + env(safe-area-inset-bottom));}',
        '.quiz-body .qcard{display:flex;flex-direction:column;flex:1 1 auto;padding:14px;}',
        '.quiz-body .qmeta{margin-bottom:10px;}',
        '.quiz-body .stem{line-height:1.75;}',
        '.quiz-body .options{margin-top:auto;padding-top:14px;}',
        '.quiz-body .order-pool{margin-top:auto;padding-top:14px;}',
        '.quiz-body .q-speak-row{flex:none;margin-top:8px;}',
        '.q-micro-fb{margin-top:10px;border:1px solid var(--line);background:var(--surface-2);padding:10px 12px;box-shadow:none;}',
        '.q-micro-fb.ok{border-color:rgba(46, 125, 91, 0.28);border-left:3px solid var(--ok,var(--green));background:rgba(46, 125, 91, 0.08);}',
        '.q-micro-fb.bad{border-color:rgba(198, 70, 70, 0.28);border-left:3px solid var(--bad,var(--red));background:rgba(198, 70, 70, 0.08);}',
        '.q-micro-head{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;}',
        '.q-micro-status{flex:1 1 150px;min-width:0;font-size:calc(13px * var(--fz, 1));font-weight:800;line-height:1.55;letter-spacing:.02em;}',
        '.q-micro-status.ok{color:var(--ok,var(--green));}',
        '.q-micro-status.bad{color:var(--bad,var(--red));}',
        '.q-micro-listen{flex:none;display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:7px 9px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.02em;}',
        '.q-micro-listen:active{background:var(--hg-volt);border-color:#141416;color:#141416;}',
        '.q-micro-one{margin-top:6px;padding:6px 8px;border-left:2px solid var(--hg-volt);background:var(--card);color:var(--ink2);font-size:calc(12px * var(--fz, 1));line-height:1.6;}',
        '.q-micro-one b{margin-right:6px;color:var(--ink);font-family:var(--font-display);font-size:calc(10.5px * var(--fz, 1));letter-spacing:.1em;}',
        '.q-audio-pills{display:inline-flex;align-items:center;gap:5px;flex:none;}',
        '.qmeta .q-audio-pills{margin-left:auto;}',
        '.drill-head .q-audio-pills{margin-left:6px;vertical-align:middle;}',
        '.q-audio-pill{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:5px 8px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-family:var(--font-mono,monospace);font-size:calc(10.5px * var(--fz, 1));font-weight:700;line-height:1;letter-spacing:.02em;white-space:nowrap;}',
        '.q-audio-pill:active{background:var(--hg-volt);border-color:#141416;color:#141416;}',
        '.q-audio-pill.on{border-color:var(--hg-volt);background:var(--hg-volt-bg, rgba(212, 225, 0, 0.16));color:var(--ink);}',
        '.q-micro-audio{display:flex;justify-content:flex-end;margin-top:6px;}',
        /* Rich 3-part feedback card: 题目译文 / 答案与错项辨析 / 考点解析.
           Shown expanded on wrong answers, inside <details> on correct ones. */
        '.q-fb-block{margin-top:8px;padding:8px 10px;border:1px solid var(--line);background:var(--card);}',
        '.q-fb-block>b{display:block;margin-bottom:4px;color:var(--ink3);font-family:var(--font-display);font-size:calc(10.5px * var(--fz, 1));letter-spacing:.1em;}',
        '.q-fb-text{color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));line-height:1.7;}',
        '.q-fb-zh .q-fb-text{color:var(--ink-explain,var(--ink2));}',
        '.q-fb-right-pick{color:var(--ink);font-size:calc(13px * var(--fz, 1));line-height:1.65;}',
        '.q-fb-right-pick>b{color:var(--ok,var(--green));margin-right:2px;}',
        '.q-fb-pick-text{font-family:var(--font-jp);font-weight:800;}',
        '.q-fb-pick-zh{color:var(--ink2);font-size:calc(12px * var(--fz, 1));}',
        '.q-fb-wrong-pick{margin-top:6px;padding-top:6px;border-top:1px dashed var(--line);color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));line-height:1.65;}',
        '.q-fb-wrong-pick>b{color:var(--bad,var(--red));}',
        '.q-fb-sentence{display:flex;align-items:flex-start;gap:8px;margin-top:7px;padding:7px 9px;border:1px solid var(--line);background:var(--surface-2);}',
        '.q-fb-sentence-text{flex:1;min-width:0;font-family:var(--font-jp);font-size:calc(13.5px * var(--fz, 1));line-height:1.7;}',
        '.q-fb-sentence .mini-speak{flex:none;margin-top:2px;}',
        '.q-fb-rule .q-fb-text{white-space:pre-wrap;color:var(--ink-explain,var(--ink2));line-height:1.75;}',
        '.q-fb-zh-line{margin-top:6px;padding:6px 8px;border-left:2px solid var(--hg-volt);background:var(--card);color:var(--ink2);font-size:calc(12px * var(--fz, 1));line-height:1.6;}',
        '.q-fb-zh-line b{margin-right:6px;color:var(--ink);font-family:var(--font-display);font-size:calc(10.5px * var(--fz, 1));letter-spacing:.1em;}',
        '.review-card .q-fb-block{margin-top:9px;}',
        '.q-speak-row{display:flex;align-items:stretch;gap:6px;margin-top:10px;flex-wrap:wrap;}',
        '.q-speak-row .speak-line{flex:1;min-width:0;margin-top:0;}',
        '.q-speak-row .q-audio-pills{align-self:center;}',
        '.q-deep-exp{margin-top:9px;border-top:1px solid var(--line);}',
        '.q-deep-exp>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 2px 2px;cursor:pointer;font-size:calc(12px * var(--fz, 1));font-weight:700;color:var(--ink2);}',
        '.q-deep-exp>summary::-webkit-details-marker{display:none;}',
        '.q-deep-chev{display:inline-block;color:var(--ink3);transition:transform .18s ease;}',
        '.q-deep-exp[open] .q-deep-chev{transform:rotate(180deg);}',
        '.q-deep-body{padding:8px 2px 2px;color:var(--ink-explain,var(--ink2));font-size:calc(12.5px * var(--fz, 1));line-height:1.75;white-space:pre-wrap;}',
        '.q-grammar-btn{display:block;width:100%;margin-top:9px;padding:10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.03em;text-align:center;}',
        '.q-grammar-btn:active{border-color:var(--hg-volt);background:var(--signal-tint,#F4F6DC);}',
        '.q-requeue-cleared{margin-top:10px;padding:10px 12px;border:1px solid var(--green-border);border-left:3px solid var(--ok,var(--green));background:var(--green-bg);color:var(--green);font-size:calc(12.5px * var(--fz, 1));font-weight:800;letter-spacing:.02em;}',
        '.q-requeue-cleared span{display:block;margin-top:3px;color:var(--ink2);font-size:calc(11px * var(--fz, 1));font-weight:600;letter-spacing:0;}',
        '.q-requeue-note{margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-left:3px solid var(--gold,#8A7600);background:var(--surface-2);color:var(--ink2);font-size:calc(12px * var(--fz, 1));line-height:1.6;}',
        /* 错题回炉 mastery gate: calm in-card banner + encouraging result retry CTA. */
        '.q-retry-banner{flex:none;margin:0 0 10px;padding:8px 10px;border:1px solid var(--accent-2,#9EA800);border-left:3px solid var(--hg-volt);background:var(--signal-tint,#F5F8D4);color:var(--ink);font-size:calc(12.5px * var(--fz, 1));font-weight:800;letter-spacing:.02em;line-height:1.55;}',
        '.q-result-retry{margin-top:10px;padding:10px 12px;border:1px solid var(--accent-2,#9EA800);border-left:3px solid var(--hg-volt);background:var(--signal-tint,#F5F8D4);}',
        '.q-result-retry>b{display:block;color:var(--ink);font-family:var(--font-display);font-size:calc(12px * var(--fz, 1));letter-spacing:.08em;line-height:1.5;}',
        '.q-result-retry>span{display:block;margin-top:3px;color:var(--ink2);font-size:calc(12px * var(--fz, 1));line-height:1.6;}',
        '.q-retry-cta{display:block;width:100%;min-height:54px;margin-bottom:8px;background:var(--hg-volt);border:1px solid var(--hg-volt-d,#9EA800);color:var(--volt-ink,#141416);font-size:calc(15px * var(--fz, 1));font-weight:800;letter-spacing:.03em;box-shadow:0 3px 0 var(--hg-volt-d,#9EA800);}',
        '.q-retry-cta:active{transform:translateY(2px);box-shadow:0 1px 0 var(--hg-volt-d,#9EA800);}',
        '.result-again5{width:100%;min-height:52px;margin-bottom:8px;background:var(--hg-volt);border:1px solid #141416;color:#141416;font-size:calc(14.5px * var(--fz, 1));font-weight:800;letter-spacing:.03em;box-shadow:none;}',
        '.result-again5:active{background:#141416;border-color:#141416;color:var(--hg-volt);}',
        '.result-again-space{height:72px;}',
        '.result-foot.with-again5{padding-top:9px;}',
        '.q-gs{padding:2px 0 8px;}',
        '.q-gs-kicker{font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.14em;color:var(--ink3);}',
        '.q-gs-pattern{margin-top:5px;padding-left:9px;border-left:3px solid var(--hg-volt);font-family:var(--font-jp);font-size:calc(22px * var(--fz, 1));font-weight:700;line-height:1.5;}',
        '.q-gs-reading{margin-top:2px;padding-left:12px;color:var(--ink3);font-size:calc(11.5px * var(--fz, 1));}',
        '.q-gs-meaning{margin-top:9px;color:var(--ink);font-size:calc(14px * var(--fz, 1));font-weight:700;line-height:1.6;}',
        '.q-gs-label{margin:12px 0 4px;color:var(--ink3);font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.12em;}',
        '.q-gs-text{color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));line-height:1.75;white-space:pre-wrap;}',
        '.q-gs-ex{display:flex;align-items:flex-start;gap:8px;margin-top:10px;padding:9px;border:1px solid var(--line);background:var(--surface-2);font-family:var(--font-jp);font-size:calc(14px * var(--fz, 1));line-height:1.7;}',
        '.q-gs-ex>span:first-child{flex:1;}',
        '.q-gs-close{width:100%;margin-top:12px;}',
        /* v4.3.0 — 小练习 / 大练习徽章：分段进度条上方的一行细分隔线。 */
        '.quiz-pkind-row{display:flex;align-items:center;gap:6px;margin-top:8px;}',
        '.quiz-pkind{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink2);font-feature-settings:"tnum";font-size:calc(10.5px * var(--fz, 1));font-weight:700;letter-spacing:.06em;line-height:1.6;white-space:nowrap;}',
        '.quiz-pkind::before{content:"";display:block;width:5px;height:5px;background:var(--line-strong);}',
        '.quiz-pkind.micro::before{background:var(--ink3,var(--ink2));}',
        '.quiz-pkind.big{border-color:var(--hg-volt-d,#9EA800);background:var(--hg-volt-bg, rgba(212, 225, 0, 0.14));color:var(--ink);}',
        '.quiz-pkind.big::before{background:var(--hg-volt);}',
        '.quiz-quote{font-family:var(--font-jp);}',
        /* v4.3.0 — 单词排序 · Word-Ordering Board */
        '.qcard-ord .ord-board{margin-top:12px;display:flex;flex-direction:column;flex:1 1 auto;}',
        '.ord-guide{padding:9px 11px;border:1px solid var(--line);border-left:3px solid var(--hg-volt);background:var(--surface-2);color:var(--ink);font-size:calc(12.5px * var(--fz, 1));font-weight:800;line-height:1.6;letter-spacing:.02em;}',
        '.ord-zh{margin-top:8px;padding:8px 11px;border:1px dashed var(--line-strong);background:var(--card);color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));line-height:1.65;}',
        '.ord-sentence{margin-top:12px;padding:12px 10px;border:1px solid var(--line);background:var(--surface-2);font-family:var(--font-jp);font-size:calc(16px * var(--fz, 1));line-height:2.6;}',
        /* 无空位可切分时槽位行会嵌进 .ord-sentence：去掉内层边框，避免双框。 */
        '.ord-sentence>.ord-slots{margin-top:0;border:0;background:transparent;padding:0;}',
        '.ord-slots{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:12px;padding:10px;border:1px solid var(--line);background:var(--card);}',
        '.ord-slot{position:relative;display:inline-flex;align-items:center;justify-content:center;min-width:64px;min-height:44px;margin:0 2px;padding:4px 10px 4px 14px;border:1px dashed var(--line-strong);background:var(--surface-muted);color:var(--ink);font-family:var(--font-jp);font-size:calc(15px * var(--fz, 1));font-weight:700;line-height:1.5;vertical-align:middle;box-sizing:border-box;}',
        '.ord-slot.filled{border-style:solid;border-color:var(--ink);background:var(--card);}',
        '.ord-slot.filled:active{border-color:var(--hg-volt);background:var(--signal-tint,#F4F6DC);}',
        '.ord-slot-num{position:absolute;top:1px;left:3px;color:var(--ink3);font-family:var(--font-mono,monospace);font-size:calc(9.5px * var(--fz, 1));font-weight:700;line-height:1;pointer-events:none;}',
        '.ord-slot-text{display:inline-block;min-width:18px;}',
        '.ord-slot.ok{border-color:var(--ok,var(--green));background:var(--green-bg);box-shadow:inset 0 -3px 0 0 var(--ok,var(--green));}',
        '.ord-slot.bad{border-color:var(--bad,var(--red));background:var(--red-bg);box-shadow:inset 0 -3px 0 0 var(--bad,var(--red));}',
        '.ord-join{color:var(--ink3);font-family:var(--font-display);font-size:calc(12px * var(--fz, 1));}',
        '.ord-meta{margin-top:8px;color:var(--ink3);font-size:calc(11px * var(--fz, 1));line-height:1.6;}',
        '.ord-bank{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:14px;}',
        '.ord-tile{flex:0 1 auto;min-height:46px;padding:9px 14px;border:1px solid var(--line-strong);background:var(--surface-tint);color:var(--ink);font-family:var(--font-jp);font-size:calc(15.5px * var(--fz, 1));font-weight:700;line-height:1.4;box-shadow:0 2px 0 var(--line);}',
        '.ord-tile:active{transform:translateY(1px);box-shadow:0 1px 0 var(--line);background:var(--card);}',
        '.ord-tile.used{opacity:.38;border-style:dashed;box-shadow:none;background:var(--surface-muted);color:var(--ink3);}',
        '.ord-actions{display:flex;align-items:stretch;gap:8px;margin-top:12px;}',
        '.ord-btn{flex:1;min-height:48px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:calc(14px * var(--fz, 1));font-weight:800;letter-spacing:.03em;}',
        '.ord-btn:disabled{opacity:.45;}',
        '.ord-clear{flex:0 0 34%;color:var(--ink2);}',
        '.ord-submit{border-color:var(--line-strong);background:var(--surface-muted);color:var(--ink3);}',
        '.ord-submit.is-ready{border-color:#141416;background:var(--hg-volt);color:#141416;box-shadow:none;}',
        '.ord-done{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:48px;border:1px solid var(--green-border);background:var(--green-bg);color:var(--green);font-size:calc(13px * var(--fz, 1));font-weight:800;}',
        '.ord-exam-note{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:48px;border:1px dashed var(--line-strong);background:var(--surface-muted);color:var(--ink3);font-size:calc(12px * var(--fz, 1));font-weight:700;}',
        '.ord-review-correct{margin-top:8px;padding:8px 10px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));line-height:1.9;}',
        '.ord-review-correct>b{margin-right:6px;color:var(--ink);font-family:var(--font-display);font-size:calc(10.5px * var(--fz, 1));letter-spacing:.1em;}',
        '.ord-chip{display:inline-block;margin:2px 1px;padding:1px 7px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-family:var(--font-jp);font-weight:700;}',
        'ruby{ruby-position:over;}',
        'rt{font-size:.52em;font-weight:600;color:var(--ink3);letter-spacing:0;}'
      ].join('\n');
      var head = global.document.head || global.document.documentElement;
      if (head) head.appendChild(style);
    } catch (e) { /* ignore */ }
  }

  function nowId() { return 's' + Date.now().toString(36) + Math.floor(Math.random() * 1000); }

  // v4.3.0 — 小练习 / 大练习严格分家：
  //   小练习（micro）：只留干净的选择题，star / order 一律过滤；不够 2 题时用
  //     同级别（绝不升到更高 JLPT 级别）的选择题补足。
  //   大练习（big）：选择题 + 真正的单词排序（order，或带 4 块 oa 的 star）；
  //     没有 oa 的残缺 star（会退化成令人困惑的 ★ 四选一）全部过滤。
  function startGrammar(spec) {
    spec = spec || {};
    if (!spec.questions || !spec.questions.length) {
      YQ.toast('没有找到可以练习的题目');
      return false;
    }
    var practiceKind = spec.practiceKind || ((spec.mode === 'exam' || spec.mode === 'big') ? 'big' : 'micro');
    var originUnitId = spec.unitId || (spec.originSpec && spec.originSpec.unitId) || '';
    var lesson = originUnitId && (global.YQ_LESSONS || []).find(function (l) { return l.i === originUnitId; });
    var allowed = originUnitId ? lessonBankQuestions(lesson) : null;
    var questions = enrichQuestions(spec.questions.filter(function (q) {
      return withinLevel(q, spec.level) && (!allowed || allowed.some(function (item) { return item.i === q.i && item.g === q.g; })) &&
        (isCleanChoiceQuestion(q) || (practiceKind === 'big' && isWordOrderQuestion(q)));
    }));
    if (!questions.length) {
      YQ.toast('没有找到可以练习的题目');
      return false;
    }
    session = {
      id: nowId(),
      kind: 'grammar',
      title: spec.title || '练习',
      subtitle: spec.subtitle || '',
      level: spec.level || '',
      questions: questions,
      index: 0,
      answers: questions.map(function () { return null; }),
      locked: questions.map(function () { return false; }),
      requeued: {},
      requeueCount: 0,
      startedAt: Date.now(),
      mode: spec.mode || 'micro',
      practiceKind: practiceKind,
      combo: 0,
      originSpec: null,
      result: null
    };
    session.originSpec = {
      level: session.level,
      title: session.title,
      subtitle: session.subtitle,
      mode: session.mode,
      practiceKind: practiceKind,
      unitId: originUnitId
    };
    YQ.go('/quiz', !!spec.replace);
    return true;
  }

  function startDrill(spec) {
    spec = spec || {};
    if (!spec.questions || !spec.questions.length) {
      YQ.toast('没有可以练习的题目');
      return false;
    }
    var source = spec.questions;
    if (spec.unitId) {
      var lesson = (global.YQ_LESSONS || []).find(function (l) { return l.i === spec.unitId; });
      var allowed = lessonDrillQuestions(lesson);
      source = source.filter(function (q) {
        return allowed.some(function (item) {
          return q.head === item.q && q.answer === item.a && Array.isArray(q.options) && Array.isArray(item.o) &&
            q.options.length === item.o.length && q.options.every(function (opt, i) { return optText(opt) === optText(item.o[i]); });
        });
      });
      if (!source.length) { YQ.toast('本课暂无配套练习'); return false; }
    }
    var questions = enrichQuestions(source);
    // Only full course practice gets a review slot. The count is fixed before question 1.
    if (YQ.Recall && spec.unitId && source.length >= 2 && (!spec.mode || spec.mode==='drill')) {
      var review = YQ.Recall.plan({lessonId:spec.unitId,excludeIds:source.map(function(q){return q.point;})});
      if (review) questions.push(enrichQuestion(review));
    }
    session = {
      id: nowId(),
      kind: 'drill',
      title: spec.title || '练习',
      subtitle: spec.subtitle || '',
      level: spec.level || '',
      questions: questions,
      index: 0,
      answers: questions.map(function () { return null; }),
      locked: questions.map(function () { return false; }),
      requeued: {},
      requeueCount: 0,
      startedAt: Date.now(),
      mode: spec.mode || 'drill',
      combo: 0,
      originSpec: null,
      result: null
    };
    session.adaptive=spec.adaptive;
    session.resume=spec.resume;
    session.originSpec = {
      level: session.level,
      title: session.title,
      subtitle: session.subtitle,
      unitId: spec.unitId || '', mode: session.mode
    };
    YQ.go('/quiz', !!spec.replace);
    return true;
  }

  // ---------------- correctness ----------------
  function sameArray(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // v4.3.0 — 单词排序题：order 题，以及带 4 块 oa 的 star 题，都走同一套
  // 「点词块 → 填槽位 → 确认排序」交互；answers 存的是词块下标数组。
  function isWordOrderQuestion(q) {
    if (!q) return false;
    if (q.t === 'order') {
      // order 题必须同时有词块与正确语序，否则会渲染出一块点不动的空面板。
      return Array.isArray(q.o) && q.o.length >= 2 &&
        Array.isArray(q.a) && q.a.length >= 2;
    }
    return q.t === 'star' && Array.isArray(q.oa) && q.oa.length === 4 &&
      Array.isArray(q.o) && q.o.length >= 4;
  }

  // 干净的选择题：有 2 个以上选项的 choice 题（drill 另走自己的渲染）。
  function isCleanChoiceQuestion(q) {
    if (!q || q.drill || q.t !== 'choice') return false;
    return Array.isArray(q.o) && q.o.length >= 2;
  }

  function levelNumber(level) {
    return level === 'S0' ? 5 : (/^N[1-5]$/.test(level) ? Number(level.charAt(1)) : 0);
  }

  var syllabusKanji;
  var syllabusWords;

  function withinLevel(q, level) {
    if (!q) return false;
    if (!level || level === 'ALL') return true;
    var cap = levelNumber(level);
    if (!cap) return false;
    var grammar = D.grammarById(q.g);
    var tag = /^(?:jpnotes-|real-)?(n[1-5])(?:-|$)/i.exec(q.g || '');
    var source = /^(?:jpnotes-|real-)?(n[1-5])-/i.exec(q.i || '');
    var levels = [q.l, grammar && grammar.l, tag && tag[1].toUpperCase(), source && source[1].toUpperCase()]
      .map(levelNumber).filter(Boolean);
    if (!levels.length || levels.some(function (n) { return n < cap; })) return false;
    return withinSyllabusText(q.s || '', q.o || [], cap);
  }

  function withinSyllabusText(stem, options, cap) {
    if (!syllabusKanji) {
      syllabusKanji = Object.create(null);
      (global.YQ_KANJI || []).forEach(function (k) { syllabusKanji[k.c] = levelNumber(k.lv); });
      syllabusWords = Object.create(null);
      (D.vocab || []).forEach(function (v) {
        var n = levelNumber(v.lv || v.l);
        if (n) syllabusWords[v.w] = Math.max(syllabusWords[v.w] || 0, n);
      });
    }
    var texts = [stem].concat(options.map(optText));
    return options.every(function (opt) {
      var rank = Array.isArray(opt) && levelNumber(opt[3]);
      return !rank || rank >= cap;
    }) && texts.every(function (text) {
      var words = String(text).trim().match(/[\u3400-\u9fff々]{2,}/g) || [];
      words.push(String(text).trim());
      return !words.some(function (word) { return syllabusWords[word] && syllabusWords[word] < cap; }) &&
        !String(text).split('').some(function (c) { return syllabusKanji[c] && syllabusKanji[c] < cap; });
    });
  }

  function lessonDrillQuestions(lesson) {
    var cap = lesson && levelNumber(lesson.lv);
    if (!cap) return [];
    if (YQ.Knowledge && lesson.lv !== 'S0') return YQ.Knowledge.practice(lesson);
    return (lesson.quiz || []).filter(function (q) {
      if (!q.q || !Array.isArray(q.o) || q.o.length < 2 || !Number.isInteger(q.a) || q.a < 0 || q.a >= q.o.length) return false;
      var japanese = String(q.q).match(/[「『][^」』]*[」』]/g) || [];
      japanese = japanese.filter(function (part) { return ZH_KANA_RE.test(part); });
      var options = q.o.filter(function (opt) { return ZH_KANA_RE.test(optText(opt)); });
      return withinSyllabusText(japanese.join(' '), options, cap);
    });
  }

  function lessonBankQuestions(lesson) {
    if (!lesson || !levelNumber(lesson.lv)) return [];
    function form(text) { return String(text || '').replace(/[〜～~\s]/g, ''); }
    var forms = [];
    [lesson.gSearch].concat(lesson.grammarPoints || []).forEach(function (point) {
      String(point || '').split('・').forEach(function (part) {
        var key = form(part.split(/[：:]/)[0]);
        if (key) forms.push(key);
      });
    });
    var ids = Object.create(null);
    (global.YQ_GRAMMARS || []).forEach(function (g) {
      if (forms.indexOf(form(g.p)) >= 0 || forms.indexOf(form(g.r)) >= 0) ids[g.i] = true;
    });
    return (D.questions || []).filter(function (q) {
      return ids[q.g] && isCleanChoiceQuestion(q) && withinLevel(q, lesson.lv);
    });
  }

  // 排序题的正确语序（词块下标）：star 题用 oa，order 题用 a，二者都是
  // q.o 的下标数组，answers 里存的也是同一套下标，逐位严格比对。
  function orderAnswer(q) {
    if (!q) return [];
    if (q.t === 'star' && Array.isArray(q.oa)) return q.oa;
    if (Array.isArray(q.a)) return q.a;
    return [];
  }

  // 词库固定按 q.o 的原始顺序展示，绝不因为 oa 而重排：一旦重排，正确
  // 语序就退化成 [0,1,2,3]，题库里的 oa 下标会全部错位。
  function orderTiles(q) {
    if (!q || !Array.isArray(q.o)) return [];
    return q.o.map(function (opt) { return optText(opt); });
  }

  // 下标 → 词块文本。star 的 oa 与 order 的 a 都只是 q.o 的下标，
  // 所以取文本永远走 q.o，不能拿 oa[i] 当下标二次索引。
  function orderIndexToText(q, i) {
    if (!q || !Array.isArray(q.o)) return '';
    if (i === null || i === undefined || !q.o[i]) return '';
    return optText(q.o[i]);
  }

  function orderTexts(q) {
    return orderAnswer(q).map(function (x) { return orderIndexToText(q, x); });
  }

  var ZH_KANA_RE = /[\u3040-\u30ff]/;
  var ZH_HAN_RE = /[\u4e00-\u9fff]/;

  // 句意只接受「含汉字且不含假名」的文本，避免把引用的日文原句塞进 .ord-zh。
  // 题库里部分译文自带「句意：/译文：」前缀，这里统一剥掉，避免与模板前缀重复。
  function chineseHintText(s) {
    var text = String(s == null ? '' : s).replace(/^\s+|\s+$/g, '');
    text = text.replace(/^(?:句意|译文)\s*[：:]\s*/, '').replace(/^\s+|\s+$/g, '');
    if (!text || ZH_KANA_RE.test(text) || !ZH_HAN_RE.test(text)) return '';
    return text;
  }

  function reviewedZh() {
    for (var i = 0; i < arguments.length; i++) {
      var text = chineseHintText(arguments[i]);
      if (text && !isPlaceholderNote(text)) return text;
    }
    return '';
  }

  function isCorrect(q, ans) {
    if (ans === null || ans === undefined) return false;
    // 单词排序优先于 drill 判定：只要题形是排序题，就按词块下标数组严格
    // 逐位比对，绝不再走 drill 的单选下标逻辑。
    if (isWordOrderQuestion(q)) return sameArray(ans, orderAnswer(q));
    // 假名/单词/课程练习用的是简化结构：{ drill: true, options, answer }
    if (q.drill) {
      var target = Array.isArray(q.answer) ? q.answer : [q.answer];
      return target.indexOf(ans) >= 0;
    }
    if (Array.isArray(q.a)) return q.a.indexOf(ans) >= 0;
    return q.a === ans;
  }

  // v4.3.0 — 练习题型：小练习只出干净的选择题，大练习才出单词排序。
  function practiceKindLabel(kind) {
    return kind === 'big' ? '大练习 · 综合实战' : '小练习 · 随堂巩固';
  }

  function isMicroMode() {
    return !!session && session.mode !== 'exam';
  }

  function isCurrentLocked() {
    return !!(session && session.locked && session.locked[session.index]);
  }

  function questionKey(q, index) {
    if (q) {
      if (q.i !== null && q.i !== undefined) return String(q.i);
      if (q.id !== null && q.id !== undefined) return String(q.id);
    }
    return 'idx-' + index;
  }

  function cloneQuestion(q) {
    var copy = {};
    for (var key in q) {
      if (Object.prototype.hasOwnProperty.call(q, key)) copy[key] = q[key];
    }
    copy._requeue = true;
    return copy;
  }

  function optionIsCorrect(q, i) {
    if (!q) return false;
    if (q.drill) {
      var target = Array.isArray(q.answer) ? q.answer : [q.answer];
      return target.indexOf(i) >= 0;
    }
    if (isWordOrderQuestion(q)) return false;
    if (Array.isArray(q.a)) return q.a.indexOf(i) >= 0;
    return q.a === i;
  }

  function grammarFor(q) {
    if (!q || !q.g) return null;
    var list = D && (D.GRAMMARS && D.GRAMMARS.length ? D.GRAMMARS : D.grammars);
    if (!list || !list.length) list = global.YQ_GRAMMARS;
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].i) === String(q.g)) return list[i];
      }
    }
    if (D && typeof D.grammarById === 'function') {
      try { return D.grammarById(q.g); } catch (e) { /* ignore */ }
    }
    return null;
  }

  function clipText(text, max) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!s) return '';
    if (s.length > max) s = s.slice(0, max - 1).replace(/[，、,；;\s]+$/g, '') + '…';
    return s;
  }

  function firstSentence(text) {
    var raw = String(text || '').replace(/\r/g, '');
    if (!raw) return '';
    var lines = raw.split('\n');
    var pick = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/^\s+|\s+$/g, '');
      if (!line) continue;
      if (!pick) pick = line;
      if (/^(规则|用法)[：:]/.test(line)) { pick = line; break; }
    }
    var m = pick.match(/^[\s\S]*?[。！？!?]/);
    if (m) pick = m[0];
    return pick.replace(/^(线索|规则|句意|解析)[：:]\s*/, '');
  }

  function microTakeaway(q) {
    var g = grammarFor(q);
    if (g && (g.p || g.m)) {
      return clipText((g.p || '') + (g.m ? '｜' + g.m : ''), 70);
    }
    return clipText(firstSentence(q.e || q.explain || q.note || q.n || q.hint || ''), 70);
  }

  function microExplain(q) {
    return String(q.e || q.explain || '').replace(/\s+$/g, '');
  }

  // 语法题的完整日语句：把题干空位替换成正确选项；排序/星号题直接朗读原句。
  function microSentence(q) {
    if (!q) return '';
    // 排序题优先拼出完整正确句；即使题目同时带 drill 标记，也不能只读
    // q.speak，否则排序复习与整句朗读会退回残缺题干。
    if (isWordOrderQuestion(q)) return completedSentence(q) || q.s || '';
    // drill 的 head 可能是中文提问（课程练习），只有 speak/s 才是可朗读的日语。
    if (q.drill) return q.speak || q.s || '';
    // 星号 / 排序题：按正确语序拼出的完整日语句（朗读与反馈卡都用它）。
    if (q.t === 'star') return q.s || '';
    if (!q.s) return '';
    return completedSentence(q) || q.s || '';
  }

  // ---------------- structured feedback (题目翻译 / 答案翻译 / 错项辨析 / 考点解析) ----------------
  function firstNonEmpty() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v !== null && v !== undefined && String(v).replace(/^\s+|\s+$/g, '')) {
        return String(v).replace(/^\s+|\s+$/g, '');
      }
    }
    return '';
  }

  // 题库选项注释里的占位文案，不是真正的含义/错因。
  function isPlaceholderNote(s) {
    var t = String(s == null ? '' : s).replace(/^\s+|\s+$/g, '');
    return !t || t === '正确项' || t === '正确答案' || t === '略' ||
      t.indexOf('完整句意与解析见下方') >= 0 || t.indexOf('见下方') >= 0;
  }

  // 词库索引：按词头 / 词头+读音 / 中文意思（首个义项）查找，惰性构建并缓存。
  var vocabIdxCache = null;
  function vocabIndex() {
    var list = (D && D.vocab && D.vocab.length ? D.vocab : (global.YQ_VOCAB || []));
    if (vocabIdxCache && vocabIdxCache.len === list.length) return vocabIdxCache;
    var byWord = {};
    var byMeaning = {};
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v || !v.w) continue;
      var w = String(v.w);
      if (!byWord[w]) byWord[w] = v;
      var rk = w + '|' + String(v.r || '');
      if (!byWord[rk]) byWord[rk] = v;
      var m = String(v.m || '').replace(/^\s+|\s+$/g, '');
      if (!m) continue;
      if (!byMeaning[m]) byMeaning[m] = v;
      var first = m.split('；')[0].split(';')[0].replace(/^\s+|\s+$/g, '');
      if (first && !byMeaning[first]) byMeaning[first] = v;
    }
    vocabIdxCache = { len: list.length, byWord: byWord, byMeaning: byMeaning };
    return vocabIdxCache;
  }

  function lookupWord(text) {
    var t = String(text == null ? '' : text).replace(/^\s+|\s+$/g, '');
    if (!t) return null;
    return vocabIndex().byWord[t] || null;
  }

  // 五十音索引：假名→罗马字、罗马字→平/片假名。
  var kanaIdxCache = null;
  function kanaIndex() {
    if (kanaIdxCache) return kanaIdxCache;
    var flat = global.YQ_KANA_FLAT || {};
    var byKana = {};
    var byRomaji = {};
    var types = ['hira', 'kata'];
    for (var t = 0; t < types.length; t++) {
      var list = flat[types[t]] || [];
      for (var i = 0; i < list.length; i++) {
        var k = list[i];
        if (!k || !k.k) continue;
        if (!byKana[k.k]) byKana[k.k] = String(k.r || '');
        var r = String(k.r || '').toLowerCase();
        if (!r) continue;
        if (!byRomaji[r]) byRomaji[r] = { hira: '', kata: '' };
        byRomaji[r][types[t]] = k.k;
      }
    }
    kanaIdxCache = { byKana: byKana, byRomaji: byRomaji };
    return kanaIdxCache;
  }

  // 把 q.e 拆成「句意」（题目中文翻译）与其余解析行（线索/规则/…）。
  function splitExplanation(raw) {
    var text = String(raw || '');
    var parts = { prompt: '', answer: '', sentence: '', analysis: '' };
    var labels = /(?:题干译文|题目译文|题干翻译|答案译文|答案翻译|正确答案译文|整句译文|句意|译文)[：:]\s*/g;
    var analysis = [];
    text.split(/\r?\n/).forEach(function (line) {
      var matches = Array.from(line.matchAll(labels));
      if (!matches.length) { analysis.push(line); return; }
      analysis.push(line.slice(0, matches[0].index));
      matches.forEach(function (m, i) {
        var value = line.slice(m.index + m[0].length, i + 1 < matches.length ? matches[i + 1].index : line.length);
        var tail = value.search(/(?:线索|规则|解析|错项|考点)[：:]|[。！？](?=[「『])/);
        if (tail >= 0) {
          if (/[。！？]/.test(value.charAt(tail))) tail++;
          analysis.push(value.slice(tail));
          value = value.slice(0, tail);
        }
        var key = /^题/.test(m[0]) ? 'prompt' : (/答案/.test(m[0]) ? 'answer' : 'sentence');
        var zh = reviewedZh(value);
        if (zh) parts[key] = parts[key] || zh;
        else analysis.push(m[0] + value);
      });
    });
    var quoted = text.match(/(?:整句意为|全句意为|正确(?:顺序|语序)[：:][^。\n]+。\s*意为)\s*[「“]([^」”\n]+)[」”]/);
    if (!parts.sentence && quoted) parts.sentence = reviewedZh(quoted[1]);
    parts.analysis = analysis.map(function (s) { return s.trim(); }).filter(Boolean).join('\n');
    return parts;
  }

  // 语法卡的一行公式：句型｜含义｜接续。
  function grammarFormulaLine(g) {
    if (!g) return '';
    var parts = [];
    if (g.p) parts.push('句型：' + g.p);
    if (g.m) parts.push('含义：' + g.m);
    var u = firstSentence(g.u || '');
    if (u) parts.push('接续：' + u);
    return parts.join('｜');
  }

  function kanaChosenWhy(q, chosen, correct) {
    var ki = kanaIndex();
    var head = String(q.head || '');
    if (ki.byRomaji[String(chosen).toLowerCase()]) {
      var pair = ki.byRomaji[String(chosen).toLowerCase()];
      var label = (pair.hira || '') + (pair.kata ? '／' + pair.kata : '');
      var tail = head && ki.byKana[head] ? '，而「' + head + '」读作 ' + ki.byKana[head] : '';
      return '「' + chosen + '」是「' + label + '」的读音' + tail + '。';
    }
    if (ki.byKana[chosen]) {
      var want = ki.byKana[correct] || '';
      return '「' + chosen + '」读作 ' + ki.byKana[chosen] +
        (want ? '，题目要求的是 ' + want + '（' + correct + '）' : '') + '。';
    }
    return '「' + chosen + '」与题目要求的假名/读音不符。';
  }

  function lessonChosenWhy(q, chosen, correct) {
    var exp = String(q.explain || '');
    if (exp && chosen && exp.indexOf(chosen) >= 0) {
      var segs = exp.split(/[。；;！!？?]/);
      for (var i = 0; i < segs.length; i++) {
        if (segs[i].indexOf(chosen) >= 0 && segs[i].replace(/^\s+|\s+$/g, '')) {
          return segs[i].replace(/^\s+|\s+$/g, '') + '。';
        }
      }
    }
    var w = lookupWord(chosen);
    if (w) return '「' + chosen + '」的意思是「' + clipText(w.m, 40) + '」，不符合题意。';
    return '「' + chosen + '」不符合题意，正确答案是「' + correct + '」。';
  }

  // 动态 drill 题每个选项的中文提示（写入 o[i][1] 等价位置）。
  function drillOptionHint(q, i) {
    var opt = q.options && q.options[i];
    var text = optText(opt);
    if (!text) return '';
    if (Array.isArray(opt) && opt[1]) return String(opt[1]);
    var answerIdx = Array.isArray(q.answer) ? q.answer[0] : q.answer;
    var head = String(q.head || '');
    if (q.point) return i === answerIdx ? '与本课例句对应' : '这是本课的另一条例句，请对照句意。';
    if (q.chineseOptions) {
      var v = lookupWord(head);
      var reading = String(q.reading || (v && v.r) || '');
      if (i === answerIdx) {
        return '「' + head + '」（' + reading + '）的正确意思';
      }
      var owner = vocabIndex().byMeaning[text];
      if (owner && owner.w !== head) return '「' + owner.w + '」（' + (owner.r || '') + '）的意思';
      return '与「' + head + '」词义不符';
    }
    if (q.isKana) {
      var ki = kanaIndex();
      var pair = ki.byRomaji[String(text).toLowerCase()];
      if (pair) return '「' + (pair.hira || '') + (pair.kata ? '／' + pair.kata : '') + '」的读音';
      if (ki.byKana[text]) return '读音 ' + ki.byKana[text];
      return '';
    }
    var w = lookupWord(text);
    return w ? clipText(w.m, 30) : '';
  }

  /**
   * 统一解析任意题目（静态题库 / 动态 drill / 历史回看）的三段式反馈：
   *   promptZh   题目中文翻译
   *   answerZh   有明确来源的答案译文
   *   chosenText + chosenWhy  答错时所选错项及错因
   *   analysis   考点解析（线索 + 规则 + 语法公式补充）
   */
  function parseFeedbackParts(q, ans) {
    var out = {
      ok: false, promptZh: '', correctText: '', answerZh: '', fullSentence: '',
      chosenText: '', chosenWhy: '', analysis: '', gid: '', grammar: null
    };
    if (!q) return out;
    out.ok = isCorrect(q, ans);
    out.correctText = correctText(q) || '';
    out.fullSentence = microSentence(q) || '';
    out.gid = q.g ? String(q.g) : '';
    out.grammar = grammarFor(q);

    var split = splitExplanation(q.e || q.explain || q.note || q.n || '');
    var filled = completedSentence(q);
    var promptZh = reviewedZh(q.promptZh, split.prompt, q.translation, !filled && q.zh);
    var answerZh = reviewedZh(q.answerZh, q.correctZh, split.answer);
    var sentenceZh = reviewedZh(split.sentence, filled && q.zh);
    if (isWordOrderQuestion(q) && !answerZh && filled) answerZh = sentenceZh;
    if (!promptZh && !filled) promptZh = sentenceZh;
    out.sentenceZh = sentenceZh;
    var analysis = split.analysis;
    var answered = ans !== null && ans !== undefined;

    if (q.drill && !isWordOrderQuestion(q)) {
      var head = String(q.head || '');
      var reading = String(q.reading || '');
      if (q.recall) {
        analysis = q.explain;
        if (!out.ok && answered) out.chosenWhy='再听一次，对照题干和正确选项。';
      } else if (q.point) {
        analysis = q.explain;
        if (!out.ok && answered) out.chosenWhy = '对照本课例句，注意句型和语境。';
      } else if (q.chineseOptions) {
        if (!answerZh) answerZh = reviewedZh(out.correctText);
        if (!promptZh && q._word && q._word.w === head) promptZh = reviewedZh(q._word.m);
        if (!analysis) analysis = String(q.explain || '');
        if (!out.ok && answered && q.options && q.options[ans] != null) {
          out.chosenText = optText(q.options[ans]);
          var owner = vocabIndex().byMeaning[out.chosenText];
          out.chosenWhy = (owner && owner.w !== head)
            ? '「' + out.chosenText + '」其实是「' + owner.w + '」（' + (owner.r || '') + '）的意思，不是「' + head + '」的意思。'
            : '「' + out.chosenText + '」与「' + head + '」（' + reading + '）的词义不符。';
        }
      } else if (q.isKana) {
        if (!analysis) analysis = String(q.explain || '');
        if (!out.ok && answered && q.options && q.options[ans] != null) {
          out.chosenText = optText(q.options[ans]);
          out.chosenWhy = kanaChosenWhy(q, out.chosenText, out.correctText);
        }
      } else {
        // Authored lesson questions explicitly asking for the Chinese meaning.
        if (!answerZh && /的(?:中文)?(?:意思|含义)是[？?]?$/.test(head)) answerZh = reviewedZh(out.correctText);
        if (!answerZh && /的正确说法是[？?]?$/.test(head)) {
          var phrase = /^「([^」]+)」的正确说法是[？?]?$/.exec(head);
          if (phrase) answerZh = reviewedZh(phrase[1]);
        }
        if (!analysis) analysis = String(q.explain || '');
        if (!out.ok && answered && q.options && q.options[ans] != null) {
          out.chosenText = optText(q.options[ans]);
          out.chosenWhy = lessonChosenWhy(q, out.chosenText, out.correctText);
        }
      }
    } else {
      if (!out.ok && !isWordOrderQuestion(q) && answered && q.o && q.o[ans]) {
        out.chosenText = optText(q.o[ans]);
        var reason = (Array.isArray(q.o[ans]) && q.o[ans][1]) ? String(q.o[ans][1]).replace(/^\s+|\s+$/g, '') : '';
        if (isPlaceholderNote(reason)) reason = '';
        if (!reason) {
          var w = lookupWord(out.chosenText);
          reason = w
            ? '「' + out.chosenText + '」的意思是「' + clipText(w.m, 40) + '」，在此语境下词义/接续与句意不符。'
            : '「' + out.chosenText + '」在此语境下词义/接续与句意不符。';
        }
        out.chosenWhy = reason;
      }
      if (!out.ok && isWordOrderQuestion(q) && Array.isArray(ans) && ans.length) {
        // 排序错误：指出第一处错位，比只给「答错了」更有信息量。
        out.chosenText = ans.map(function (i) { return orderIndexToText(q, i); }).join('　');
        var want = orderAnswer(q);
        var badPos = -1;
        for (var bi = 0; bi < want.length; bi++) {
          if (ans[bi] !== want[bi]) { badPos = bi; break; }
        }
        if (badPos >= 0) {
          out.chosenWhy = '第 ' + (badPos + 1) + ' 块应为「' +
            orderIndexToText(q, want[badPos]) + '」，你的顺序在该位置是「' +
            (orderIndexToText(q, ans[badPos]) || '空') + '」。';
        } else if (ans.length < want.length) {
          // 模拟考允许带着未排完的排序题交卷；这时不能误说「词块都用上了」。
          out.chosenWhy = '还有 ' + (want.length - ans.length) + ' 个词块没放，正确语序见下方解析。';
        } else {
          out.chosenWhy = '词块都用上了，但整体语序仍不正确。';
        }
      }
    }

    // 解析太短时补充关联语法卡的一行公式（含义/接续）。
    if (out.grammar && analysis.replace(/\s/g, '').length < 12) {
      var gl = grammarFormulaLine(out.grammar);
      if (gl) analysis = analysis ? analysis + '\n' + gl : gl;
    }
    if (!analysis) {
      if (isWordOrderQuestion(q)) {
        analysis = '正确语序：' + orderTexts(q).join(' → ') +
          '。排序时先找句尾活用，再按助词（は・が・を・に・で）把词块接回句子。';
      } else {
        analysis = promptZh
          ? '结合题目译文与选项辨析，记住「' + out.correctText + '」在此语境下的用法。'
          : '正确答案是「' + out.correctText + '」。对照完整句子与选项辨析记忆。';
      }
    }
    out.promptZh = promptZh;
    out.answerZh = answerZh;
    out.analysis = analysis;
    return out;
  }

  // 进入练习引擎时统一补全动态题的 promptZh / answerZh / 选项中文提示，
  // 浅拷贝避免污染全局题库；历史回看走 parseFeedbackParts 即时合成。
  function enrichQuestion(q) {
    if (!q || typeof q !== 'object') return q;
    var copy = {};
    for (var key in q) {
      if (Object.prototype.hasOwnProperty.call(q, key)) copy[key] = q[key];
    }
    var parts = parseFeedbackParts(copy, null);
    copy.promptZh = parts.promptZh;
    copy.answerZh = parts.answerZh;
    if (copy.drill && Array.isArray(copy.options)) {
      copy.options = copy.options.map(function (opt, i) {
        if (Array.isArray(opt)) return opt;
        return [String(opt == null ? '' : opt), drillOptionHint(copy, i)];
      });
    }
    return copy;
  }

  function enrichQuestions(list) {
    var out = [];
    for (var i = 0; i < (list || []).length; i++) out.push(enrichQuestion(list[i]));
    return out;
  }

  // ---------------- rendering ----------------
  var TYPE_LABEL = { choice: '选择', order: '排序', star: '排序' };

  function sourceMeta(q) {
    if (q.st === 'jlpt') {
      var m = String(q.sn || '').match(/(\d{4})[.\-年](\d{1,2})/);
      var qm = String(q.sn || '').match(/Q(\d+)/);
      var label = '真题';
      if (m) label += '·' + m[1] + '.' + ('0' + m[2]).slice(-2);
      if (qm) label += ' Q' + qm[1];
      return { cls: 'src-jlpt', label: label };
    }
    if (q.st === 'jpnotes') return { cls: 'src-sim', label: 'jpnotes 模拟' };
    return { cls: 'src-self', label: '自编' };
  }

  var SLOT = /（\s*）|\(\s*\)|\[\s*[_＿]+\s*\]|[_＿]{2,}/g;
  var STAR_TOKEN = /\[\s*★\s*\]|★|\[\s*[_＿]+\s*\]|[_＿]{2,}|（\s*）|\(\s*\)/g;

  // v4.3.0 — 振假名（furigana）。运行时没有 YQ.ruby 时按词块节奏对汉字词加 <ruby>：
  // 读音只取词库（YQ_VOCAB / D.vocab）里的真实读音，查不到就不注音，绝不瞎拼。
  var rubyKanaMap = null;
  function rubyKana(word) {
    if (!word || !/[\u4e00-\u9fff]/.test(word)) return '';
    if (!rubyKanaMap) {
      var map = { '私': 'わたし', '僕': 'ぼく', '俺': 'おれ' };
      var vv = (D && D.vocab && D.vocab.length) ? D.vocab : (global.YQ_VOCAB || []);
      if (!vv.length && D && D.VOCAB && D.VOCAB.length) vv = D.VOCAB;
      for (var i = 0; i < vv.length; i++) {
        var v = vv[i];
        if (!v || !v.w || !v.r) continue;
        if (!map[v.w]) map[v.w] = String(v.r);
      }
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k)) {
          map[k] = String(map[k]).replace(/[\s・]/g, '');
        }
      }
      rubyKanaMap = map;
    }
    return rubyKanaMap[word] || '';
  }

  var RUBY_HAN_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g;

  // 局部振假名渲染：只给词库里有读音的汉字词加注音，其余字符原样转义。
  // 结果可直接插进 innerHTML；data-text 仍然用 YQ.esc(纯文本)，TTS 不受 <rt> 干扰。
  function rubyHtml(s) {
    if (s === null || s === undefined) return '';
    var text = String(s);
    if (global.YQ && typeof global.YQ.ruby === 'function') {
      try { return global.YQ.ruby(text); } catch (e) { /* 回退到本地实现 */ }
    }
    if (!text || !/[\u4e00-\u9fff]/.test(text)) return YQ.esc(text);
    var html = '';
    var last = 0;
    var m;
    RUBY_HAN_RE.lastIndex = 0;
    while ((m = RUBY_HAN_RE.exec(text)) !== null) {
      if (m.index > last) html += YQ.esc(text.slice(last, m.index));
      var kana = rubyKana(m[0]);
      html += kana
        ? '<ruby>' + YQ.esc(m[0]) + '<rt>' + YQ.esc(kana) + '</rt></ruby>'
        : YQ.esc(m[0]);
      last = m.index + m[0].length;
    }
    return html + YQ.esc(text.slice(last));
  }

  // 题干结构化渲染：换行、空位、★、标点继续按 YQ.formatStemSegments 的规则
  // 处理；每个可朗读片段的正文单独走 YQ.ruby，既能注音又不丢逐段朗读。
  var RUBY_STEM_BREAK = /\n|[A-Za-z](?=[「『])|[「」『』【】〔〕〈〉《》]|（\s*）|\(\s*\)|\[\s*[_＿]+\s*\]|[_＿]{2,}|\[\s*★\s*\]|★|[。、，．！？?!…]/g;

  function rubyStemSegments(text) {
    var html = '';
    var offset = 0;
    function segment(end) {
      var value = text.slice(offset, end);
      if (!value) return '';
      if (!YQ.canSpeak(value, { isJa: true })) return rubyHtml(value);
      return '<span class="tap-seg" role="button" tabindex="0" data-act="speakSeg" data-ja="1" data-text="' +
        YQ.esc(value.replace(/^\s+|\s+$/g, '')) + '">' + rubyHtml(value) + '</span>';
    }
    var re = new RegExp(RUBY_STEM_BREAK.source, 'g');
    var m;
    while ((m = re.exec(text)) !== null) {
      var mark = m[0];
      if ('。、，．！？?!…'.indexOf(mark) >= 0) {
        html += segment(m.index + mark.length);
      } else {
        html += segment(m.index);
        if (mark === '\n') html += '<br>';
        else if (mark.indexOf('★') >= 0) html += '<span class="star-slot">★</span>';
        else if (/^[（(\[_＿]/.test(mark)) html += '<span class="blank">（　）</span>';
        else html += YQ.esc(mark);
      }
      offset = m.index + mark.length;
    }
    return html + segment(text.length);
  }

  function rubyStemHtml(raw) {
    var text = String(raw == null ? '' : raw);
    if (!text) return '';
    return rubyStemSegments(text);
  }

  // JLPT 「星号」题：三个空位 + 一个 ★，统一渲染成同一基线上的下划线槽位。
  // 文本片段仍然交给 rubyStemSegments / rubyStemHtml，保留逐段朗读
  // （data-act="speakSeg"）与振假名。
  function starStemHtml(raw) {
    var text = String(raw || '');
    var html = '';
    var last = 0;
    var re = new RegExp(STAR_TOKEN.source, 'g');
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) html += rubyStemHtml(text.slice(last, m.index));
      html += m[0].indexOf('★') >= 0
        ? '<span class="star-mark">★</span>'
        : '<span class="star-slot" aria-label="空位"></span>';
      last = m.index + m[0].length;
    }
    if (last < text.length) html += rubyStemHtml(text.slice(last));
    return html;
  }

  function stemHtml(q) {
    if (!q) return '';
    // 单词排序题由 Word-Ordering Board 画带槽位的句子，这里不再重复渲染题干；
    // 其余题目统一走振假名渲染。
    if (isWordOrderQuestion(q)) return '';
    var s = YQ.Knowledge && !/読み方|読みますか|よみかた/.test(q.p||'') ? YQ.Knowledge.surface(q.s) : q.s;
    return q.t === 'star' ? starStemHtml(s) : rubyStemHtml(s);
  }

  function mixedRow(text, cls, buttonClass, label, elementClass) {
    if (!text) return '';
    return '<div class="' + cls + '"><div class="' + elementClass + '">' + YQ.formatInlineQuotes(text) + '</div>' +
      YQ.speechButton(buttonClass, label, text, { mixed: true }) + '</div>';
  }

  function promptHtml(text) {
    if (!text) return '';
    var hasKana = /[\u3041-\u3096\u30A1-\u30FA]/.test(String(text));
    var body = hasKana ? rubyHtml(text) : YQ.formatInlineQuotes(text, { isJa: true });
    return '<div class="prompt-row"><div class="prompt">' + body + '</div>' +
      YQ.speechButton('mini-speak', '朗读题目指示', text, { isJa: true }) + '</div>';
  }

  function explanation(text) {
    if (!text) return '';
    return '<div class="explain"><div class="explain-head"><b>解析与注释</b>' +
      YQ.speechButton('explain-speak', '朗读解析日语', text, { mixed: true, showLabel: true }) +
      '</div><div>' + YQ.formatInlineQuotes(text) + '</div></div>';
  }

  function drillHead(q, review) {
    var sound = q.speak || q.head;
    var audio = YQ.speechButton('q-speak inline', '朗读题目', sound, {
      isKana: q.isKana, reading: q.reading, isJa: !!q.speak, mixed: !q.speak
    });
    return '<div class="drill-head' + (q.small || review ? ' small' : '') + '">' +
      (q.speak ? rubyHtml(q.head) : YQ.formatInlineQuotes(q.head)) + ((q.head !== '🎧' || review) ? audio : '') +
      (review ? '' : audioPillsHtml()) + '</div>';
  }

  function completedSentence(q) {
    if (isWordOrderQuestion(q)) {
      var ordered = orderTexts(q);
      var src = String(q.s || '');
      if (!ordered.length) return src;
      var re = new RegExp(STAR_TOKEN.source, 'g');
      if ((src.match(re) || []).length === ordered.length) {
        var fill = ordered.slice();
        return src.replace(re, function () { return fill.shift(); });
      }
      var slots = (src.match(SLOT) || []).length;
      if (slots === ordered.length) {
        var fill2 = ordered.slice();
        return src.replace(SLOT, function () { return fill2.shift(); });
      }
      if (slots === 1) return src.replace(SLOT, function () { return ordered.join(''); });
      return ordered.join('');
    }
    if (q.t === 'choice' && q.s && (q.s.match(SLOT) || []).length) {
      return q.s.replace(SLOT, function () { return correctText(q); });
    }
    return '';
  }

  // 选项在题库里是 [文本, 含义, 用法, 级别, 高频度] 的数组
  function optText(opt) {
    if (opt === null || opt === undefined) return '';
    return Array.isArray(opt) ? String(opt[0]) : String(opt);
  }

  function optNote(opt) {
    if (!Array.isArray(opt)) return null;
    var parts = [];
    if (!isPlaceholderNote(opt[1])) parts.push(opt[1]);
    if (!isPlaceholderNote(opt[2])) parts.push(opt[2]);
    if (opt[3]) parts.push(opt[3]);
    if (opt[4]) parts.push(opt[4] + '频');
    return parts.length ? parts.join(' · ') : null;
  }

  function optionRow(q, i, opt, checked, locked) {
    var text = optText(opt);
    var correct = !!(locked && optionIsCorrect(q, i));
    var wrong = !!(locked && checked && !correct);
    var cls = 'opt';
    if (locked) {
      if (correct) cls += ' is-correct';
      else if (wrong) cls += ' is-wrong';
    } else if (checked) {
      cls += ' checked';
    }
    var mark = locked ? (correct ? '✓' : (wrong ? '✕' : String(i + 1))) : (checked ? '✓' : String(i + 1));
    return '<div class="opt-row"><button type="button" class="' + cls +
      '" data-act="quizSelect" data-i="' + i + '" aria-pressed="' + (checked ? 'true' : 'false') + '">' +
      '<span class="opt-mark">' + mark + '</span>' +
      '<span class="opt-text">' + (q.chineseOptions ? YQ.esc(text) : rubyHtml(q.point ? YQ.Knowledge.surface(text) : text)) + '</span></button>' +
      (q.chineseOptions ? '' : YQ.speechButton('opt-speak', '朗读选项', text, { isJa: !q.drill, isKana: q.isKana })) + '</div>';
  }

  // Compact inline speed / phrase-chunk pills. The shared runtime owns the
  // data-act handlers, so these stay in sync wherever they are painted.
  function audioPillsHtml() {
    var rate = (YQ && typeof YQ.rateLabel === 'function') ? YQ.rateLabel() : '1.0×';
    var chunkOn = !!(YQ && typeof YQ.isChunkSpeak === 'function' && YQ.isChunkSpeak());
    return '<span class="q-audio-pills">' +
      '<button type="button" class="q-audio-pill" data-act="cycleRate" aria-label="切换朗读速度，当前 ' +
        YQ.esc(rate) + '">' + YQ.esc(rate) + '</button>' +
      '<button type="button" class="q-audio-pill' + (chunkOn ? ' on' : '') +
        '" data-act="toggleChunkSpeak" aria-pressed="' + (chunkOn ? 'true' : 'false') +
        '" aria-label="切换断句朗读，当前' + (chunkOn ? '开' : '关') + '">断句·' + (chunkOn ? '开' : '关') + '</button>' +
      '</span>';
  }

  // Block 1 — 题目译文（中文翻译，始终在可用时展示）。
  function fbZhBlockHtml(parts) {
    function row(label, text) {
      return text ? '<div class="q-fb-block q-fb-zh"><b>' + label + '</b><div class="q-fb-text">' +
        YQ.formatInlineQuotes(text) + '</div></div>' : '';
    }
    return row('题目译文', parts.promptZh) + row('答案译文', parts.answerZh) +
      (parts.sentenceZh !== parts.promptZh && parts.sentenceZh !== parts.answerZh ? row('完整句译文', parts.sentenceZh) : '');
  }

  // Block 2 — 答案与错项辨析：正确答案（含中文意思）+ 完整正确句 + 错项错因。
  function fbDiffBlockHtml(parts, q) {
    var right = '<div class="q-fb-right-pick"><b>正确答案</b>：<span class="q-fb-pick-text">' +
      (q && q.chineseOptions ? YQ.esc(parts.correctText) : rubyHtml(parts.correctText)) + '</span>' +
      '</div>';
    var sentence = '';
    var fs = parts.fullSentence;
    // drill 的完整句就是词头本身时不再重复展示（drillHead 已呈现）。
    if (fs && !(q && q.drill && fs === String(q.head || ''))) {
      sentence = '<div class="q-fb-sentence"><div class="q-fb-sentence-text">' +
        rubyStemHtml(fs) + '</div>' +
        YQ.speechButton('mini-speak', '朗读正确整句', fs, {
          isJa: true, reading: q && q.reading, isKana: !!(q && q.isKana)
        }) + '</div>';
    }
    var wrong = '';
    if (parts.chosenText) {
      // 与正确答案一侧保持一致：日语选项/排序词块带振假名，中文选项保持纯文本。
      var chosenHtml = (q && q.chineseOptions) ? YQ.esc(parts.chosenText) : rubyHtml(parts.chosenText);
      wrong = '<div class="q-fb-wrong-pick"><b>你选了「' + chosenHtml + '」</b>：' +
        YQ.formatInlineQuotes(parts.chosenWhy || '与题目要求不符。') + '</div>';
    }
    return '<div class="q-fb-block q-fb-diff"><b>答案与错项辨析</b>' + right + sentence + wrong + '</div>';
  }

  // Block 3 — 考点解析（线索 + 规则 + 语法公式）+ 语法卡入口。
  function fbRuleBlockHtml(parts) {
    if (!parts.analysis && !parts.gid) return '';
    var html = '<div class="q-fb-block q-fb-rule"><b>考点解析</b>';
    if (parts.analysis) html += '<div class="q-fb-text">' + YQ.formatInlineQuotes(parts.analysis) + '</div>';
    if (parts.gid) {
      html += '<button type="button" class="q-grammar-btn" data-act="microGrammar" data-g="' +
        YQ.esc(parts.gid) + '">查看语法卡 →</button>';
    }
    return html + '</div>';
  }

  function microListenHtml(q, parts, label) {
    var fs = parts.fullSentence;
    if (!fs || !YQ.canSpeak || !YQ.canSpeak(fs, { isJa: true })) return '';
    return '<button type="button" class="q-micro-listen" data-act="microSpeak" data-text="' +
      YQ.esc(fs) + '"' +
      (q && q.reading ? ' data-reading="' + YQ.esc(q.reading) + '"' : '') +
      (q && q.isKana ? ' data-kana="1"' : '') +
      '>' + YQ.speakerIcon() + ' ' + label + '</button>';
  }

  function microFeedbackHtml(q, ans) {
    if (!session || session.mode === 'exam' || !isCurrentLocked()) return '';
    if (ans === null || ans === undefined) return '';
    var parts = parseFeedbackParts(q, ans);
    var ok = parts.ok;
    var status = ok
      ? '<b class="q-micro-status ok">✓ 回答正确</b>'
      : '<b class="q-micro-status bad">✗ 答错了 · 正确答案：' +
        (q && q.chineseOptions ? YQ.esc(parts.correctText) : rubyHtml(parts.correctText)) + '</b>';
    var head = '<div class="q-micro-head">' + status +
      microListenHtml(q, parts, q.recall ? '重听题目' : ok ? '朗读整句' : '朗读正确整句') + '</div>' +
      '<div class="q-micro-audio">' + audioPillsHtml() + '</div>';
    if (!ok) {
      // 答错：三段式学习卡立即完整展开，绝不折叠。
      return '<div class="q-micro-fb bad">' + head +
        fbZhBlockHtml(parts) + fbDiffBlockHtml(parts, q) + fbRuleBlockHtml(parts) + '</div>';
    }
    // 答对：保持轻快 —— 一行题目译文 + 可折叠的完整解析与译文。
    var zhLine = fbZhBlockHtml(parts);
    var deepBody = fbDiffBlockHtml(parts, q) + fbRuleBlockHtml(parts);
    var details = deepBody
      ? '<details class="q-deep-exp"' + (isWordOrderQuestion(q) ? ' open' : '') + '>' +
        '<summary><span>查看完整解析与译文</span><span class="q-deep-chev">▾</span></summary>' +
        '<div class="q-deep-body">' + deepBody + '</div></details>'
      : '';
    return '<div class="q-micro-fb ok">' + head + zhLine + details + '</div>';
  }

  // ---------------- v4.3.0 单词排序 · Word-Ordering Board ----------------
  // q.t === 'order' 与带 oa 的 star 题共用同一块交互面板：
  //   题句（空位换成编号槽位）→ 词库（可点词块）→ 清空重排 / 确认排序。
  // answers 存的是「词块下标数组」，长度等于 orderSlotCount(q) 才算排完。
  var ORD_SLOT_COUNT = 4;

  function orderSlotCount(q) {
    if (q && q.t === 'star' && Array.isArray(q.oa)) return q.oa.length;
    // order 题以正确语序的下标数（q.a）为准；词库可能多一块干扰词。
    if (q && q.t === 'order' && Array.isArray(q.a) && q.a.length) return q.a.length;
    if (q && Array.isArray(q.o) && q.o.length) return q.o.length;
    return ORD_SLOT_COUNT;
  }

  // 题句按槽位数切成 N+1 段；空位数不匹配时返回 null，改用纯槽位行。
  function orderSentenceParts(q) {
    var src = String((q && q.s) || '');
    if (!src) return null;
    var count = (src.match(new RegExp(STAR_TOKEN.source, 'g')) || []).length;
    if (count !== orderSlotCount(q)) return null;
    var parts = [];
    var last = 0;
    var re = new RegExp(STAR_TOKEN.source, 'g');
    var m;
    while ((m = re.exec(src)) !== null) {
      parts.push(src.slice(last, m.index));
      last = m.index + m[0].length;
    }
    parts.push(src.slice(last));
    return parts;
  }

  function orderText(q, pos) {
    var ans = session ? session.answers[session.index] : null;
    if (!Array.isArray(ans) || ans[pos] === null || ans[pos] === undefined) return '';
    return orderIndexToText(q, ans[pos]);
  }

  function orderSlotHtml(q, pos, locked) {
    if (pos >= orderSlotCount(q)) return '';
    var text = orderText(q, pos);
    var num = String(pos + 1);
    var cls = 'ord-slot';
    if (text) {
      cls += ' filled';
      // 提交后逐位比对：位置对 → .ok，位置错 → .bad。
      // 比对的是词块下标而不是文本，重复词块（如两个「の」）也不会误判。
      var picked = session ? session.answers[session.index] : null;
      var pickedIdx = Array.isArray(picked) ? picked[pos] : null;
      if (locked) cls += pickedIdx === orderAnswer(q)[pos] ? ' ok' : ' bad';
    } else if (locked) {
      cls += ' bad';
    }
    return '<button type="button" class="' + cls + '"' +
      (text && !locked ? ' data-act="orderRemoveSlot" data-pos="' + pos + '"' : '') +
      ' aria-label="第 ' + num + ' 个位置">' +
      '<span class="ord-slot-num">' + num + '</span>' +
      '<span class="ord-slot-text">' + (text ? rubyHtml(text) : '') + '</span>' +
      '</button>';
  }

  function orderSlotRowHtml(q, locked) {
    var slots = orderSlotCount(q);
    var html = '';
    for (var i = 0; i < slots; i++) {
      if (i > 0) html += '<span class="ord-join">·</span>';
      html += orderSlotHtml(q, i, locked);
    }
    return '<div class="ord-slots" role="group" aria-label="句子槽位，依次点选词块填入">' + html + '</div>';
  }

  function orderSentenceHtml(q, locked) {
    var parts = orderSentenceParts(q);
    // 题句里没有可替换的空位时，仍把槽位行放进 .ord-sentence，
    // 保证排序面板始终有稳定的「句子区 + 编号槽位」结构。
    if (!parts) return '<div class="ord-sentence">' + orderSlotRowHtml(q, locked) + '</div>';
    var html = '';
    for (var i = 0; i < parts.length; i++) {
      if (parts[i]) html += rubyStemHtml(parts[i]);
      if (i < parts.length - 1) html += orderSlotHtml(q, i, locked);
    }
    return '<div class="ord-sentence" aria-label="待排序的日语句子">' + html + '</div>';
  }

  function orderBankHtml(q) {
    var ans = session ? session.answers[session.index] : null;
    var picked = Array.isArray(ans) ? ans : [];
    var tiles = orderTiles(q);
    if (!tiles.length) return '<div class="ord-bank" id="ord-bank"></div>';
    var html = '';
    for (var i = 0; i < tiles.length; i++) {
      var used = picked.indexOf(i) >= 0;
      html += '<button type="button" class="ord-tile' + (used ? ' used' : '') + '"' +
        ' data-act="orderPickTile" data-i="' + i + '"' +
        (used ? ' disabled aria-disabled="true"' : '') +
        '>' + rubyHtml(tiles[i]) + '</button>';
    }
    return '<div class="ord-bank" id="ord-bank" role="group" aria-label="词块，按正确语序依次点击">' + html + '</div>';
  }

  function orderActionsHtml(q, locked) {
    var ans = session ? session.answers[session.index] : null;
    var full = Array.isArray(ans) && ans.length === orderSlotCount(q);
    var clear = '<button type="button" class="ord-btn ord-clear" data-act="orderClear"' +
      ((!ans || !ans.length || locked) ? ' disabled' : '') + '>清空重排</button>';
    if (locked) {
      return '<div class="ord-actions">' + clear +
        '<span class="ord-done">已提交 ✓</span></div>';
    }
    // 模拟考不即时判分：不显示「确认排序」，交卷时统一计分。
    if (session && session.mode === 'exam') {
      return '<div class="ord-actions">' + clear +
        '<span class="ord-exam-note">交卷时统一计分</span></div>';
    }
    return '<div class="ord-actions">' + clear +
      '<button type="button" class="ord-btn ord-submit' + (full ? ' is-ready' : '') +
      '" data-act="orderSubmit"' + (full ? '' : ' disabled') + '>确认排序</button></div>';
  }

  function renderOrder(q, ans) {
    var locked = isMicroMode() && isCurrentLocked();
    return '<div class="ord-board" id="ord-board">' +
      '<div class="ord-guide">单词排序 · 按正确语序依次点击下方词块，拼出完整日语句子</div>' +
      orderSentenceHtml(q, locked) +
      (!orderSentenceParts(q) ? '<div class="ord-meta">点下有编号的槽位可撤回词块 · 词块全部放好后再确认</div>' : '') +
      orderBankHtml(q) +
      orderActionsHtml(q, locked) +
      '</div>';
  }

  // 回炉题卡顶部的冷静提示条：做对剩余错题即可通关。
  function retryBannerHtml(q) {
    if (q && q.adapt) return '<div class="q-retry-banner">'+YQ.esc(q.adapt.label)+'</div>';
    if (q && q.recall) return '<div class="q-retry-banner">随课复习 · '+YQ.esc(q.recall.type)+' · '+YQ.esc(q.recall.source)+'　不影响通关</div>';
    if (!q || !q._requeue) return '';
    return '<div class="q-retry-banner">错题回炉 · 做对剩余错题即可通关！</div>';
  }

  function questionHtml(q, ans, index, total) {
    var locked = isMicroMode() && isCurrentLocked();
    if (q.drill && !isWordOrderQuestion(q)) {
      return '<div class="qcard drill">' +
        retryBannerHtml(q) +
        drillHead(q, false) +
        mixedRow(q.hint, 'prompt-row', 'mini-speak', '朗读提示', 'drill-hint') +
        '<div class="options simple">' + q.options.map(function (opt, i) {
          return optionRow(q, i, opt, ans === i, locked);
        }).join('') + '</div>' +
        microFeedbackHtml(q, ans) +
        (q.replay ? '<button class="speak-line" data-act="quizReplay">' + YQ.speakerIcon() + ' 再听一次</button>' : '') +
        '</div>';
    }
    var meta = sourceMeta(q);
    var badges =
      '<span class="badge badge-q">Q' + (index + 1) + '</span>' +
      '<span class="badge">' + (TYPE_LABEL[q.t] || '选择') + '</span>' +
      '<span class="badge badge-lvl">' + YQ.esc(q.l) + '</span>' +
      '<span class="src-tag ' + meta.cls + '">' + YQ.esc(meta.label) + '</span>';

    var body;
    if (isWordOrderQuestion(q)) {
      body = renderOrder(q, ans);
    } else {
      body = '<div class="options">' + q.o.map(function (opt, i) {
        return optionRow(q, i, opt, ans === i, locked);
      }).join('') + '</div>';
    }

    // 排序题：词块在 Board 里拼句，不再重复整句题干与「朗读完整题干」。
    var wordOrder = isWordOrderQuestion(q);
    return '<div class="qcard' + (wordOrder ? ' qcard-ord' : '') + '">' +
      retryBannerHtml(q) +
      '<div class="qmeta">' + badges + (wordOrder ? '' : YQ.speechButton('q-speak', '朗读完整题干', q.s, { isJa: true })) + '</div>' +
      (wordOrder ? '' : '<div class="stem' + (q.t === 'star' ? ' star' : '') + '">' + stemHtml(q) + '</div>') +
      (wordOrder ? '' : promptHtml(q.p)) +
      body +
      microFeedbackHtml(q, ans) +
      '</div>';
  }

  function isAnswered(q, ans) {
    if (!q) return false;
    if (isWordOrderQuestion(q)) {
      return Array.isArray(ans) && ans.length > 0 && ans.length === orderSlotCount(q);
    }
    return ans !== null && ans !== undefined;
  }

  function segBlocksHtml() {
    var html = '';
    for (var i = 0; i < session.questions.length; i++) {
      var q = session.questions[i];
      var ans = session.answers[i];
      var locked = !!(session.locked && session.locked[i]);
      var cls = 'q-seg';
      if (q && q._requeue) cls += ' is-retry';
      if (i === session.index) cls += ' is-cur';
      if (session.mode === 'exam') {
        if (isAnswered(q, ans)) cls += ' is-done';
      } else if (locked) {
        cls += isCorrect(q, ans) ? ' is-ok' : ' is-bad';
      }
      html += '<span class="' + cls + '" title="第 ' + (i + 1) + ' 题' +
        (q && q._requeue ? ' · 错题回炉' : '') + '"></span>';
    }
    return html;
  }

  function segBarHtml() {
    return '<div class="q-segbar" role="progressbar" aria-label="答题进度" aria-valuemin="1" aria-valuemax="' +
      session.questions.length + '" aria-valuenow="' + (session.index + 1) + '">' + segBlocksHtml() + '</div>';
  }

  function footButtonsHtml(q, ans) {
    var last = session.index === session.questions.length - 1;
    var micro = session.mode !== 'exam';
    var locked = micro && isCurrentLocked();
    var wordOrder = isWordOrderQuestion(q);
    var orderFull = !!(wordOrder && Array.isArray(ans) && ans.length === orderSlotCount(q));
    var ready;
    if (micro) {
      ready = wordOrder ? (locked || orderFull) : (locked && ans !== null);
    } else {
      // 模拟考的排序题要等整句排满才算「可交卷」；只放了几块时
      // 不能让底栏提前显示 is-ready（quizSubmit 会按 isAnswered 拦下）。
      ready = wordOrder ? orderFull : (ans !== null && !!(q.drill || q.t === 'choice'));
    }
    // 排序题的「确认排序」在 Board 的动作栏里，底栏给「下一题 / 完成本局」。
    var primary;
    if (micro && wordOrder && !locked) {
      // 排序板内已有「清空重排 / 确认排序」，底栏统一显示置灰的「完成本局 / 下一题」避免按钮重复。
      primary = last
        ? '<button class="btn primary" data-act="quizSubmit" disabled>完成本局 ✓</button>'
        : '<button class="btn primary" data-act="quizNext" disabled>下一题 →</button>';
    } else if (last) {
      primary = '<button class="btn primary' + (ready ? ' is-ready' : '') + '" data-act="quizSubmit">' +
        (micro ? '完成本局 ✓' : '提交交卷 ✓') + '</button>';
    } else {
      primary = '<button class="btn primary' + (ready ? ' is-ready' : '') + '" data-act="quizNext">下一题 →</button>';
    }
    if (session.adaptive && last) primary='<button class="btn primary'+(ready?' is-ready':'')+'" data-act="quizSubmit"'+(ready?'':' disabled')+'>'+(ready?'继续学习 →':'下一题 →')+'</button>';
    return '<button class="btn ghost" data-act="quizPrev"' + (session.index === 0 ? ' disabled' : '') + '>上一题</button>' + primary;
  }

  // 顶部一行细分隔线下面的题型徽章：小练习 · 随堂巩固 / 大练习 · 综合实战。
  // 语法练习以外的 drill 不显示。
  function practiceBadgeHtml() {
    if (!session || session.kind !== 'grammar') return '';
    var kind = session.practiceKind === 'big' ? 'big' : 'micro';
    return '<div class="quiz-pkind-row"><span class="quiz-pkind ' + kind + '">' +
      YQ.esc(practiceKindLabel(kind)) + '</span></div>';
  }

  function renderQuiz() {
    ensureQuizStyles();
    if (!session) {
      return { html: '<div class="pad"><div class="card">没有正在进行的练习。<button class="btn primary wide" data-act="goto" data-to="/home">回到首页</button></div></div>' };
    }
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    var total = session.questions.length;

    var html =
      '<div class="quiz-top">' +
        '<div class="quiz-head">' +
          '<div class="quiz-count"><b>' + (session.index + 1) + '</b> / <span class="q-total">' + total + '</span></div>' +
          (q._requeue ? '<span class="q-requeue-badge">错题回炉</span>' : '') +
          '<div class="quiz-title">' + YQ.esc(session.title) + '</div>' +
          '<button type="button" class="quiz-guide" data-act="openPageGuide">引导</button>' +
          '<button class="quiz-exit" data-act="quizExit">退出</button>' +
        '</div>' +
        practiceBadgeHtml() +
        segBarHtml() +
      '</div>' +
      '<div class="quiz-body" id="quiz-body">' +
        questionHtml(q, ans, session.index, total) +
        (!q.drill && !isWordOrderQuestion(q) ? '<div class="q-speak-row">' + YQ.speechButton('speak-line', '朗读完整题干', q.s, { isJa: true, showLabel: true }) + audioPillsHtml() + '</div>' : '') +
      '</div>' +
      '<div class="quiz-foot hg-quiz-foot">' + footButtonsHtml(q, ans) + '</div>';

    return {
      html: html,
      immersive: true,
      after: function () {
        var body = document.getElementById('quiz-body');
        // 单词排序题不能自动朗读 q.speak：那通常就是完整正确句，会直接泄题；
        // 其余题型把自动朗读绑定到页面上的扬声器按钮，保证原位动画。
        if (!isWordOrderQuestion(q) && q.autoSpeak && q.speak) {
          setTimeout(function () {
            var speakEl = body && body.querySelector('.q-speak, .speak-line');
            if (body && body.isConnected && speakEl && !body.querySelector('.speaking')) {
              YQ.speak(q.speak, { isKana: q.isKana, reading: q.reading, isJa: !!q.speak, el: speakEl });
            }
          }, 260);
        }
        if (session && session.kind === 'grammar' && session.mode !== 'exam') {
          if (global.YQ_GUIDE && typeof global.YQ_GUIDE.maybeAutoShowDrill === 'function') {
            setTimeout(function () { global.YQ_GUIDE.maybeAutoShowDrill('quiz-micro'); }, 450);
          }
        }
      }
    };
  }

  // ---------------- interactions ----------------
  function refreshProgress() {
    var count = document.querySelector('.quiz-top .quiz-count');
    if (count) {
      count.innerHTML = '<b>' + (session.index + 1) + '</b> / <span class="q-total">' +
        session.questions.length + '</span>';
    }
    var seg = document.querySelector('.quiz-top .q-segbar');
    if (seg) {
      seg.innerHTML = segBlocksHtml();
      seg.setAttribute('aria-valuemax', String(session.questions.length));
      seg.setAttribute('aria-valuenow', String(session.index + 1));
    }
  }

  function refreshFoot() {
    var foot = document.querySelector('.quiz-foot.hg-quiz-foot');
    if (!foot) return;
    foot.innerHTML = footButtonsHtml(session.questions[session.index], session.answers[session.index]);
  }

  function paintMicroFeedback(q, ans) {
    var body = document.getElementById('quiz-body');
    if (!body) return;
    var existing = body.querySelector('.q-micro-fb');
    var html = microFeedbackHtml(q, ans);
    if (!html) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var node = tmp.firstChild;
    if (!node) return;
    if (existing) {
      if (existing.parentNode) existing.parentNode.replaceChild(node, existing);
    } else {
      var anchor = q && isWordOrderQuestion(q) ? body.querySelector('.ord-board') : body.querySelector('.options');
      if (anchor && anchor.parentNode) {
        anchor.parentNode.insertBefore(node, anchor.nextSibling);
      } else {
        var card = body.querySelector('.qcard');
        if (card) card.appendChild(node);
        else body.appendChild(node);
      }
    }
    // 答错时把富解析卡平滑滚入视野，长解释绝不会被裁掉（同一答案只滚一次）。
    if (q && !isCorrect(q, ans)) {
      var key = (session ? session.id + ':' + session.index : '') + ':' +
        (Array.isArray(ans) ? ans.join(',') : String(ans));
      if (key !== lastFbScrollKey) {
        lastFbScrollKey = key;
        try {
          node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (e) {
          try { node.scrollIntoView(); } catch (e2) { /* ignore */ }
        }
      }
    }
  }

  function repaint() {
    if (!session) return;
    // 只更新选项与反馈状态，避免整页重绘导致的滚动跳动
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    var body = document.getElementById('quiz-body');
    if (!body) return;
    var locked = isMicroMode() && isCurrentLocked();
    if (isWordOrderQuestion(q)) {
      // 排序板只重画整块 Board（槽位 / 词块 used 状态 / 确认按钮可用性）。
      var card = body.querySelector('.qcard');
      var oldBoard = body.querySelector('.ord-board');
      if (card && oldBoard) {
        var tmp = document.createElement('div');
        tmp.innerHTML = renderOrder(q, ans);
        var newBoard = tmp.firstChild;
        if (newBoard) card.replaceChild(newBoard, oldBoard);
      }
    } else {
      var opts = body.querySelectorAll('.opt');
      for (var i = 0; i < opts.length; i++) {
        var on = ans === i;
        var correct = !!(locked && optionIsCorrect(q, i));
        var wrong = !!(locked && on && !correct);
        opts[i].classList.toggle('checked', !locked && on);
        opts[i].classList.toggle('is-correct', correct);
        opts[i].classList.toggle('is-wrong', wrong);
        opts[i].setAttribute('aria-pressed', on ? 'true' : 'false');
        var mark = opts[i].querySelector('.opt-mark');
        if (mark) mark.textContent = locked ? (correct ? '✓' : (wrong ? '✕' : String(i + 1))) : (on ? '✓' : String(i + 1));
      }
    }
    paintMicroFeedback(q, ans);
    refreshProgress();
    refreshFoot();
  }

  function requeueWrong(q, index) {
    if (!session || session.mode === 'exam' || !q) return;
    if (q._requeue) {
      // 回炉题又做错了：再给一次巩固机会（每题最多回炉 2 次），真正做对才放行。
      var attempt = q._retryCount || 1;
      if (attempt >= 2) return;
      var again = cloneQuestion(q);
      again._retryCount = attempt + 1;
      session.questions.push(again);
      session.answers.push(null);
      session.locked.push(false);
      session.requeueCount = (session.requeueCount || 0) + 1;
      try { YQ.toast('这题还没稳，再巩固一次就过关！', 2200); } catch (e) { /* ignore */ }
      return;
    }
    if (!session.requeued) session.requeued = {};
    var key = questionKey(q, index);
    if (session.requeued[key]) return;
    session.requeued[key] = true;
    var clone = cloneQuestion(q);
    clone._retryCount = 1;
    // 记录原始题 key：finish() 用它找到每道错题「最新一次」回炉判定掌握。
    clone._originKey = key;
    session.questions.push(clone);
    session.answers.push(null);
    session.locked.push(false);
    session.requeueCount = (session.requeueCount || 0) + 1;
    try { YQ.toast('错题已加入本局末尾回炉，做对才算通关', 2200); } catch (e) { /* ignore */ }
  }

  function speakCurrentSentence() {
    if (!session || session.mode === 'exam') return;
    var sid = session.id;
    var idx = session.index;
    var fullSentence = microSentence(session.questions[idx]);
    if (!fullSentence) return;
    setTimeout(function () {
      if (!session || session.id !== sid || session.index !== idx) return;
      try {
        // 用页面上的整句朗读按钮做原位动效；排序题没有题干按钮，
        // 就落在反馈卡里的「朗读整句」上，避免声音与界面脱节。
        var body = document.getElementById('quiz-body');
        var btn = body ? body.querySelector('.q-micro-listen') : null;
        if (!btn && body) btn = body.querySelector('.q-speak, .speak-line');
        // 整句朗读必须绑定到页面上的扬声器按钮，保证动画原位播放；
        // 找不到可见按钮就放弃这一次朗读，绝不让 TTS 脱离界面。
        if (!btn) return;
        var current=session.questions[idx];
        if (body.querySelector('.speaking') || !btn.isConnected) return;
        var p = YQ.speak(fullSentence, { isJa: true, el: btn, isKana:!!current.isKana, reading:current.reading||'' });
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) { /* TTS must never block answering */ }
    }, 140);
  }

  function commitCurrentAnswer() {
    if (!session || session.mode === 'exam' || !session.locked) return false;
    var index = session.index;
    var q = session.questions[index];
    var ans = session.answers[index];
    if (!q || ans === null || ans === undefined || session.locked[index]) return false;
    if (isWordOrderQuestion(q) && (!Array.isArray(ans) || ans.length !== orderSlotCount(q))) return false;
    session.locked[index] = true;
    var ok = isCorrect(q, ans);
    if(session.adaptive && q.adapt){
      session.adaptive.answer(q,ok);
      if(!q.adapt.retry)YQ.recordStudy(1,ok?1:0);
      if(index===session.questions.length-1){
        try{
          var next=session.adaptive.next();
          if(next){session.questions.push(enrichQuestion(next));session.answers.push(null);session.locked.push(false);}
        }catch(err){console.warn('Continuing to lesson',err);}
      }
    }
    if (q.recall && !session.preview) YQ.Recall.answer(q,ok);
    if (q.point && !q._requeue && !session.preview) YQ.Knowledge.evidence(q.point,ok);
    if (ok) {
      session.combo = (session.combo || 0) + 1;
      if (global.YQ_SFX && global.YQ_SFX.correct) {
        try { global.YQ_SFX.correct(session.combo); } catch (e) { /* audio never blocks */ }
      }
    } else {
      session.combo = 0;
      if (global.YQ_SFX && global.YQ_SFX.wrong) {
        try { global.YQ_SFX.wrong(); } catch (e) { /* audio never blocks */ }
      }
      if (!q.recall && !session.preview && !session.adaptive) requeueWrong(q, index);
    }
    YQ.haptic(12);
    repaint();
    speakCurrentSentence();
    return true;
  }

  YQ.action('quizSelect', function (el) {
    if (!session) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var q = session.questions[session.index];
    if (!q || isWordOrderQuestion(q)) return;
    if (session.mode !== 'exam' && isCurrentLocked()) return;
    session.answers[session.index] = i;
    if (session.mode === 'exam') {
      YQ.haptic(8);
      repaint();
    } else {
      commitCurrentAnswer();
    }
  });

  YQ.action('quizReplay', function (el) {
    if (!session || !el) return;
    var q = session.questions[session.index];
    if (q && q.speak) YQ.speak(q.speak, { el: el, isKana: q.isKana, reading: q.reading, isJa: !!q.speak });
  });

  // ---------------- 单词排序板交互 ----------------
  function currentOrderBoard() {
    if (!session) return null;
    var q = session.questions[session.index];
    return q && isWordOrderQuestion(q) ? q : null;
  }

  function orderIsDone() {
    return isMicroMode() && isCurrentLocked();
  }

  // 动作按钮在点击时可能已被重画（节点脱离文档）：整块 Board 重绘后不再响应。
  function isLiveNode(el) {
    if (!el) return false;
    if (!global.document || !global.document.body) return true;
    return global.document.body.contains(el);
  }

  // 点词块：放进第一个空槽位（同一块只能放一次）。
  YQ.action('orderPickTile', function (el) {
    var q = currentOrderBoard();
    if (!q || orderIsDone() || !isLiveNode(el)) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    if (isNaN(i)) return;
    var ans = session.answers[session.index];
    ans = Array.isArray(ans) ? ans.slice() : [];
    if (ans.indexOf(i) >= 0) return;
    if (ans.length >= orderSlotCount(q)) return;
    ans.push(i);
    session.answers[session.index] = ans;
    YQ.haptic(8);
    repaint();
    if (ans.length === orderSlotCount(q)) YQ.toast('排好了，点「确认排序」', 1200);
  });

  // 点已填充的槽位：把词块撤回词库（提交前才可撤回）。
  YQ.action('orderRemoveSlot', function (el) {
    var q = currentOrderBoard();
    if (!q || orderIsDone() || !isLiveNode(el)) return;
    var pos = parseInt(el.getAttribute('data-pos'), 10);
    var ans = session.answers[session.index];
    if (!Array.isArray(ans) || isNaN(pos) || pos < 0 || pos >= ans.length) return;
    var next = ans.slice();
    next.splice(pos, 1);
    session.answers[session.index] = next;
    YQ.haptic(8);
    repaint();
  });

  YQ.action('orderClear', function (el) {
    var q = currentOrderBoard();
    if (!q || orderIsDone() || !isLiveNode(el)) return;
    session.answers[session.index] = [];
    YQ.haptic(8);
    repaint();
  });

  YQ.action('orderSubmit', function (el) {
    var q = currentOrderBoard();
    if (!q || session.mode === 'exam' || isCurrentLocked() || !isLiveNode(el)) return;
    var ans = session.answers[session.index];
    if (!Array.isArray(ans) || ans.length !== orderSlotCount(q)) {
      YQ.toast('还没排完，把 ' + orderSlotCount(q) + ' 个词块全部放好');
      return;
    }
    commitCurrentAnswer();
  });

  YQ.action('quizPrev', function () {
    if (!session || session.index === 0) return;
    session.index -= 1;
    YQ.render();
  });

  YQ.action('quizNext', function () {
    if (!session) return;
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    if (session.mode !== 'exam') {
      if (isWordOrderQuestion(q)) {
        if (!Array.isArray(ans) || ans.length !== orderSlotCount(q)) {
          YQ.toast('还没排完，把全部词块放好');
          return;
        }
        if (!isCurrentLocked()) {
          YQ.toast('点「确认排序」锁定答案');
          return;
        }
      } else if (ans === null || ans === undefined) {
        YQ.toast('先选一个答案吧');
        return;
      }
      if (!isCurrentLocked()) {
        YQ.toast('先完成当前题');
        return;
      }
      if (session.index >= session.questions.length - 1) return;
      session.index += 1;
      YQ.render();
      return;
    }
    if (ans === null) {
      YQ.toast('先选一个答案吧');
      return;
    }
    if (ans instanceof Array && ans.length !== orderSlotCount(q)) {
      YQ.toast('还没排完，把全部词块放好');
      return;
    }
    if (session.index >= session.questions.length - 1) return;
    session.index += 1;
    YQ.render();
  });

  YQ.action('quizExit', function () {
    YQ.confirm('退出练习？', session&&session.adaptive?'已完成的练习会保留。':'本次作答不会记录。', '退出').then(function (ok) {
      if (!ok) return;
      var completed = !!(session && session._cpCompleted);
      if (YQ && typeof YQ.stopSpeak === 'function') {
        try { YQ.stopSpeak(); } catch (e) { /* ignore */ }
      }
      if (!completed && global.YQ && typeof global.YQ.cancelCampaignNode === 'function') {
        try { global.YQ.cancelCampaignNode(); } catch (e2) { /* ignore */ }
      }
      session = null;
      YQ.back('/home');
    });
  });

  YQ.action('quizSubmit', function () {
    if (!session) return;
    if (session.mode !== 'exam') {
      var q = session.questions[session.index];
      var ans = session.answers[session.index];
      if (q && isWordOrderQuestion(q) && (!Array.isArray(ans) || ans.length !== orderSlotCount(q))) {
        YQ.toast('还没排完，把全部词块放好');
        return;
      }
      if (!isCurrentLocked()) {
        YQ.toast('先完成当前题');
        return;
      }
    }
    var unanswered = session.answers.filter(function (a, i) {
      return !isAnswered(session.questions[i], a);
    }).length;
    var doSubmit = function () { finish(); };
    if (unanswered > 0) {
      YQ.confirm('还有 ' + unanswered + ' 题没答', '未作答的题目会算错，确定提交吗？', '提交').then(function (ok) {
        if (ok) doSubmit();
      });
    } else {
      doSubmit();
    }
  });

  YQ.action('microSpeak', function (el) {
    var text = el.getAttribute('data-text') || '';
    if (!text) return;
    try {
      var p = YQ.speak(text, {
        isJa: true,
        isKana: el.hasAttribute('data-kana'),
        reading: el.getAttribute('data-reading') || '',
        el: el,
        user: true
      });
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) { /* ignore */ }
  });

  function finish() {
    if (!session || session.result) return;
    if (session.adaptive) {
      var resume=session.resume;session=null;
      if(YQ.stopSpeak)YQ.stopSpeak();
      resume();return;
    }
    if (session.preview) { session=null; YQ.go('/home',true); return; }
    var originals = [];
    var retries = [];
    session.questions.forEach(function (q, i) {
      if (q.recall) return;
      var item = { q: q, ans: session.answers[i], index: i };
      if (q && q._requeue) retries.push(item);
      else originals.push(item);
    });

    var total = originals.length;
    var correct = 0;
    var clearedCount = 0;
    var details = [];
    var state = YQ.state;

    // 只对原始题计分 / 记错题本，回炉克隆题不再重复统计。
    originals.forEach(function (item) {
      var q = item.q;
      var ans = item.ans;
      var ok = isCorrect(q, ans);
      if (ok) correct++;
      details.push({ q: q, ans: ans, ok: ok });
      if (session.kind === 'grammar') {
        if (!ok) {
          var rec = null;
          for (var k = 0; k < state.wrong.length; k++) if (state.wrong[k].id === q.i) { rec = state.wrong[k]; break; }
          if (rec) { rec.n = (rec.n || 1) + 1; rec.at = Date.now(); }
          else state.wrong.unshift({ id: q.i, g: q.g, l: q.l, at: Date.now(), n: 1 });
        } else {
          for (var j = state.wrong.length - 1; j >= 0; j--) {
            if (state.wrong[j].id === q.i) {
              state.wrong[j].n = (state.wrong[j].n || 1) - 1;
              clearedCount++;
              if (state.wrong[j].n <= 0) state.wrong.splice(j, 1);
            }
          }
        }
      }
    });

    var requeueTotal = retries.length;
    var requeueCorrect = 0;
    retries.forEach(function (item) {
      if (isCorrect(item.q, item.ans)) requeueCorrect++;
    });

    // 通关门槛（错题必须真正掌握）：每道答错的原始题，其「最新一次」回炉
    // 必须做对；没有回炉（模拟考 / 跳过）或最新一次回炉仍错，都算未掌握。
    var missedOriginals = [];
    originals.forEach(function (item) {
      if (!isCorrect(item.q, item.ans)) missedOriginals.push(item);
    });
    var stillUnmastered = [];
    missedOriginals.forEach(function (item) {
      var key = questionKey(item.q, item.index);
      var latest = null;
      for (var r = 0; r < retries.length; r++) {
        var rq = retries[r].q;
        if (!rq) continue;
        var rk = rq._originKey || questionKey(rq, retries[r].index);
        if (rk === key) latest = retries[r];
      }
      if (!latest || !isCorrect(latest.q, latest.ans)) stillUnmastered.push(item.q);
    });
    // 回炉全部巩固 = 所有错题的最新一次回炉都做对了。
    var requeueCleared = missedOriginals.length > 0 && stillUnmastered.length === 0;
    var passed = (total > 0) && (stillUnmastered.length === 0) && ((correct / total) >= 0.6 || requeueCleared);

    session.result = {
      id: session.id,
      at: Date.now(),
      title: session.title,
      subtitle: session.subtitle,
      kind: session.kind,
      level: session.level,
      mode: session.mode,
      practiceKind: session.practiceKind || '',
      total: total,
      correct: correct,
      requeueTotal: requeueTotal,
      requeueCorrect: requeueCorrect,
      requeueCleared: requeueCleared,
      passed: passed,
      unmastered: stillUnmastered,
      details: details
    };

    // 只有真正掌握（passed）才解锁战役节点；未通关时保留战役上下文，
    // 等「立即重练错题」全部做对后再解锁，绝不提前 complete。
    if (passed && !session._cpCompleted && typeof YQ.completeCampaignNode === 'function') {
      var unitId = session.originSpec && session.originSpec.unitId;
      if (unitId) session._cpCompleted = YQ.completeCampaignNode('yq_unit_quiz_' + unitId);
      else if (session.mode === 'campaignWords') session._cpCompleted = YQ.completeCampaignNode('words');
    }

    if (session.kind === 'grammar') {
      var entry = {
        id: session.id,
        unitId: session.originSpec && session.originSpec.unitId,
        at: session.result.at,
        title: session.title,
        subtitle: session.subtitle,
        level: session.level,
        practiceKind: session.practiceKind || '',
        total: total,
        correct: correct,
        qids: originals.map(function (item) { return item.q.i; }),
        answers: originals.map(function (item) { return item.ans; })
      };
      state.history.unshift(entry);
      if (state.history.length > 60) state.history.length = 60;
      state.lastSession = entry;
    }

    YQ.recordStudy(total, correct);
    YQ.save(true);
    if (global.YQ && global.YQ.Progress && global.YQ.Progress.pulseGain) {
      global.YQ.Progress.pulseGain('grammar', { correct: correct, total: total, cleared: clearedCount });
    }
    if (passed && global.YQ_SFX && global.YQ_SFX.victory) {
      try { global.YQ_SFX.victory(); } catch (e2) { /* audio never blocks */ }
    }
    resultFilter = 'all';
    YQ.go('/result', true);
  }

  // ---------------- result ----------------
  function answerText(q, ans) {
    if (ans === null || ans === undefined) return '未作答';
    if (isWordOrderQuestion(q)) {
      if (!Array.isArray(ans) || !ans.length) return '未作答';
      return ans.map(function (i) { return orderIndexToText(q, i); }).join('　');
    }
    if (q.drill) return optText(q.options && q.options[ans]);
    return optText(q.o[ans]);
  }

  function correctText(q) {
    // 排序题的正确文本是词块序列，优先于 drill 的单选正确答案。
    if (isWordOrderQuestion(q)) return orderTexts(q).join('　');
    if (q.drill) {
      var target = Array.isArray(q.answer) ? q.answer[0] : q.answer;
      return optText(q.options && q.options[target]);
    }
    return optText(q.o[Array.isArray(q.a) ? q.a[0] : q.a]);
  }

  // 回顾卡的选项列表：排序题按「你的顺序」标注每块对/错，并列出正确语序。
  function orderReviewHtml(q, ans) {
    var expected = orderTexts(q);
    var picked = (Array.isArray(ans) && ans.length) ? ans : [];
    var html = '<div class="review-opts ord-review">';
    // 有作答：按用户顺序逐位对比，错的标出正确词块。
    for (var i = 0; i < expected.length; i++) {
      var pickedIdx = i < picked.length ? picked[i] : null;
      var got = orderIndexToText(q, pickedIdx);
      var want = expected[i];
      // 与判分一致：比下标，重复词块也不会把错位顺序误标成正确。
      var good = pickedIdx === orderAnswer(q)[i];
      html += '<div class="review-opt ' + (good ? 'right' : 'wrong') + '">' +
        '<span class="ro-mark">' + (i + 1) + '</span>' +
        '<div class="ro-body"><span class="ro-text">' + (got ? rubyHtml(got) : YQ.esc('（未填）')) + '</span>' +
        (good ? '' : '<span class="ro-note">正确：' + rubyHtml(want) + '</span>') + '</div></div>';
    }
    html += '</div>' +
      '<div class="ord-review-correct"><b>正确语序</b> ' +
      expected.map(function (t) { return '<span class="ord-chip">' + rubyHtml(t) + '</span>'; }).join('<span class="ord-join">·</span>') +
      '</div>';
    return html;
  }

  function reviewOptions(q, ans) {
    if (isWordOrderQuestion(q)) return orderReviewHtml(q, ans);
    var options = q.drill ? q.options : q.o;
    var correct = q.drill ? q.answer : q.a;
    return '<div class="review-opts">' + options.map(function (opt, i) {
      var text = optText(opt);
      var isAns = Array.isArray(correct) ? correct.indexOf(i) >= 0 : correct === i;
      var isPick = ans === i;
      var cls = isAns ? 'right' : (isPick ? 'wrong' : '');
      var tag = isAns ? (isPick ? '你的选择 · 正确' : '正确答案') : (isPick ? '你的选择' : '');
      var optionJa = !q.drill || !!q.isKana;
      var speech = !q.chineseOptions && YQ.canSpeak(text, { isJa: optionJa }) ? ' data-act="speak" role="button" tabindex="0" data-text="' +
        YQ.esc(text) + '"' + (optionJa ? ' data-ja="1"' : '') + (q.isKana ? ' data-kana="1"' : '') : '';
      return '<div class="review-opt ' + cls + '"' + speech + '>' +
        '<span class="ro-mark">' + (isAns ? '✓' : (isPick ? '✕' : '')) + '</span>' +
        '<div class="ro-body"><span class="ro-text">' + (q.chineseOptions ? YQ.esc(text) : rubyHtml(text)) + '</span>' +
        mixedRow(optNote(opt), 'ro-note-row', 'mini-speak', '朗读选项注释', 'ro-note') + '</div>' +
        (tag ? '<span class="ro-tag">' + tag + '</span>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function reviewLine(label, text, cls, opts) {
    var shown = (opts && opts.ruby) ? rubyHtml(text) : YQ.esc(text);
    return '<div class="review-line">' + label + '<b class="' + cls + '">' + shown + '</b>' +
      YQ.speechButton('mini-speak', '朗读' + label.slice(0, -1), text, opts) + '</div>';
  }

  function reviewCard(item, index) {
    var q = item.q, ans = item.ans, ok = item.ok;
    var badge = '<span class="badge badge-q">Q' + (index + 1) + '</span>';
    var tag = '<span class="' + (ok ? 'tag-ok' : 'tag-bad') + '">' + (ok ? '正确' : '错误') + '</span>';
    var start = '<div class="review-card ' + (ok ? 'ok' : 'bad') + '" id="review-q-' + index + '">';
    if (q.drill && !isWordOrderQuestion(q)) {
      if (!ok) {
        // 错题回顾：题目译文 + 正确答案（含译文）vs 你的选择（含错因）+ 考点解析 + 朗读。
        var dp = parseFeedbackParts(q, ans);
        return start + '<div class="review-head">' + badge + tag + '</div>' +
          drillHead(q, true) + mixedRow(q.hint, 'prompt-row', 'mini-speak', '朗读提示', 'drill-hint') +
          fbZhBlockHtml(dp) + fbDiffBlockHtml(dp, q) +
          reviewOptions(q, ans) + fbRuleBlockHtml(dp) + '</div>';
      }
      return start + '<div class="review-head">' + badge + tag + '</div>' +
        drillHead(q, true) + mixedRow(q.hint, 'prompt-row', 'mini-speak', '朗读提示', 'drill-hint') +
        fbZhBlockHtml(parseFeedbackParts(q, ans)) +
        reviewOptions(q, ans) + explanation(q.explain) + '</div>';
    }

    // 排序题回顾 = 你的排序 vs 正确语序 + 完整正确句（带振假名与朗读按钮）。
    var wordOrder = isWordOrderQuestion(q);
    var headMeta = '<div class="qmeta">' + badge +
      '<span class="badge">' + (TYPE_LABEL[q.t] || '选择') + '</span>' +
      '<span class="badge badge-lvl">' + YQ.esc(q.l) + '</span>' + tag +
      (wordOrder ? '' : YQ.speechButton('q-speak', '朗读完整题干', q.s, { isJa: true })) + '</div>';
    var stemBlock = wordOrder
      // 有 4 个空位时保留「带槽位的题干」作为提示；否则 sentBlock 已经给出完整
      // 句子，再画一遍 starStemHtml(q.s) 会重复整句。
      ? (orderSentenceParts(q) ? '<div class="stem star">' + starStemHtml(q.s) + '</div>' : '')
      : '<div class="stem' + (q.t === 'star' ? ' star' : '') + '">' + stemHtml(q) + '</div>' + promptHtml(q.p);
    var sentence = completedSentence(q);
    var orderExplain = parseFeedbackParts(q, ans).analysis;
    var sentBlock = (wordOrder && sentence)
      ? '<div class="complete-sent"><div><b>完整句子</b><div>' +
        rubyStemHtml(sentence) + '</div></div>' +
        YQ.speechButton('mini-speak', '朗读完整句子', sentence, { isJa: true }) + '</div>'
      : '';

    if (!ok) {
      var parts = parseFeedbackParts(q, ans);
      return start + headMeta + stemBlock +
        fbZhBlockHtml(parts) +
        (wordOrder ? '' : fbDiffBlockHtml(parts, q)) +
        reviewOptions(q, ans) + (wordOrder ? sentBlock : '') + fbRuleBlockHtml(parts) + '</div>';
    }

    return start + headMeta + stemBlock +
      fbZhBlockHtml(parseFeedbackParts(q, ans)) + (wordOrder ? sentBlock : (sentence ? '<div class="complete-sent"><div><b>完整句子</b><div>' +
        rubyStemHtml(sentence) + '</div></div>' +
        YQ.speechButton('mini-speak', '朗读完整句子', sentence, { isJa: true }) + '</div>' : '')) +
      reviewOptions(q, ans) + explanation(orderExplain) + '</div>';
  }

  function grammarQuestionPool(level) {
    var raw = (global.YQ_QUESTIONS && global.YQ_QUESTIONS.length) ? global.YQ_QUESTIONS : [];
    var pool = raw.length ? raw.slice() :
      (D && D.QUESTIONS && D.QUESTIONS.length ? D.QUESTIONS.slice() : (D && D.questions ? D.questions.slice() : []));
    if (!pool.length && global.YQ_DATA && global.YQ_DATA.questions) pool = global.YQ_DATA.questions.slice();
    pool = pool.filter(function (q) {
      return q && (q.t === 'choice' || q.t === 'order' || q.t === 'star');
    });
    if (level && level !== 'ALL') {
      return pool.filter(function (q) { return withinLevel(q, level); });
    }
    return pool;
  }

  function shuffleList(list) {
    var arr = list.slice();
    try {
      if (YQ.shuffle) return YQ.shuffle(arr);
    } catch (e) { /* ignore */ }
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickFreshQuestions(level, count, exclude) {
    var pool = grammarQuestionPool(level);
    var fresh = [];
    var seen = [];
    for (var i = 0; i < pool.length; i++) {
      var q = pool[i];
      if (exclude && exclude[String(q.i)]) seen.push(q);
      else fresh.push(q);
    }
    var picked = shuffleList(fresh).slice(0, count);
    if (picked.length < count) {
      picked = picked.concat(shuffleList(seen).slice(0, count - picked.length));
    }
    return picked;
  }

  function grammarSheetHtml(g) {
    var example = g.e
      ? '<div class="q-gs-ex"><span>' + YQ.formatInlineQuotes(g.e, { isJa: true }) + '</span>' +
        YQ.speechButton('mini-speak', '朗读例句', g.e, { isJa: true }) + '</div>'
      : '';
    return '<div class="q-gs">' +
      '<div class="sheet-title">语法卡</div>' +
      '<div class="q-gs-kicker">GRAMMAR CARD · ' + YQ.esc(g.l || '') + '</div>' +
      '<div class="q-gs-pattern">' + YQ.esc(g.p || g.r || '') + '</div>' +
      (g.r && g.r !== g.p ? '<div class="q-gs-reading">' + YQ.esc(g.r) + '</div>' : '') +
      (g.m ? '<div class="q-gs-meaning">' + YQ.esc(g.m) + '</div>' : '') +
      (g.u ? '<div class="q-gs-label">用法</div><div class="q-gs-text">' + YQ.esc(g.u) + '</div>' : '') +
      example +
      (g.n ? '<div class="q-gs-label">注意</div><div class="q-gs-text">' + YQ.esc(g.n) + '</div>' : '') +
      (YQ.Atlas ? YQ.Atlas.grammar(g) : '') +
      '<button type="button" class="btn ghost q-gs-close" data-act="microCloseSheet">收起</button>' +
      '</div>';
  }

  function renderResult() {
    ensureQuizStyles();
    var res = session && session.result;
    if (!res) {
      return { html: '<div class="pad"><div class="card">没有可以显示的结果。<button class="btn primary wide" data-act="goto" data-to="/home">回到首页</button></div></div>' };
    }
    var rate = res.total ? Math.round((res.correct / res.total) * 100) : 0;
    var wrongN = Math.max(0, res.total - res.correct);
    // 未通关（错题未全部掌握）：鼓励式重练界面，而不是通用胜利页。
    var failed = res.passed === false && !!res.unmastered && res.unmastered.length > 0;
    var unmasteredN = failed ? res.unmastered.length : 0;
    var handoffCorrect = typeof res.correct === 'number' ? res.correct : (res.details || []).filter(function (d) { return d.ok; }).length;
    var handoffTotal = typeof res.total === 'number' && res.total ? res.total : (res.details || []).length;
    var handoffWrong = Math.max(0, handoffTotal - handoffCorrect);
    var backTxt = YQ.prevLabel ? YQ.prevLabel('首页') : '首页';
    var canAgain = !!(session && session.kind === 'grammar' && session.mode !== 'history') && !failed;
    var modeTag = session && session.kind === 'grammar' && session.mode && session.mode !== 'history'
      ? (session.mode === 'exam' ? '模拟考'
        : (session.practiceKind === 'big' ? '大练习 · 综合实战' : '小练习 · 随堂巩固'))
      : '';
    var requeueBadge = '';
    if (res.requeueTotal) {
      if (res.requeueCleared) {
        requeueBadge = '<div class="q-requeue-cleared">本局错题已全部回炉巩固 ✓!' +
          '<span>原错题仍已留在错题本，隔天再刷一次更稳。</span></div>';
      } else {
        requeueBadge = '<div class="q-requeue-note">错题回炉 ' + (res.requeueCorrect || 0) + ' / ' +
          res.requeueTotal + ' 已巩固 · 未巩固的错题已留在错题本</div>';
      }
    }
    var retryBanner = '';
    if (failed) {
      retryBanner = '<div class="q-result-retry" role="status"><b>错题回炉 · 通关挑战</b>' +
        '<span>还有 ' + unmasteredN + ' 道错题没做对。先看懂下面的题目译文与考点解析，再练一遍全部做对，立刻解锁下一关！</span></div>';
    }
    if (resultFilter !== 'all' && resultFilter !== 'wrong' && resultFilter !== 'ok') resultFilter = 'all';

    function filterBtn(value, label, count) {
      var on = resultFilter === value;
      return '<button type="button" class="seg-btn' + (on ? ' on' : '') + '" data-act="resultFilter" data-v="' +
        value + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + ' (' + count + ')</button>';
    }

    var tiles = res.details.map(function (d, i) {
      return '<button type="button" class="as-tile ' + (d.ok ? 'ok' : 'bad') +
        '" data-act="resultJump" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' 题，' +
        (d.ok ? '正确' : '错误') + '">' + (i + 1) + '</button>';
    }).join('');

    var cards = '';
    res.details.forEach(function (d, i) {
      if (resultFilter === 'ok' && !d.ok) return;
      if (resultFilter === 'wrong' && d.ok) return;
      cards += reviewCard(d, i);
    });
    if (!cards) {
      cards = '<div class="review-empty">' +
        (resultFilter === 'wrong' ? '这次没有错题，全部正确。' :
          resultFilter === 'ok' ? '这次还没有答对的题。' : '没有符合筛选的题目。') +
        '</div>';
    }

    var html =
      '<div class="result-top">' +
        '<button class="back-btn" data-act="resultHome">' + (failed ? '← 先回主页' : '← 返回' + YQ.esc(backTxt)) + '</button>' +
        '<div class="result-summary">' +
          '<div class="rs-main">' +
            '<div class="rs-title">' + (failed ? '还差一点就通关！' : (wrongN === 0 ? '全部正确，太棒了！' : '完成，错题已收录')) + '</div>' +
            '<div class="rs-sub">' + (failed
              ? '还有 ' + unmasteredN + ' 道错题需要再练一遍，全部做对立刻解锁下一关'
              : '正确率 ' + rate + '%' + (modeTag ? ' · ' + modeTag : '') +
                (wrongN ? ' · ' + wrongN + ' 道错题已加入错题本' : '')) + '</div>' +
          '</div>' +
          '<div class="rs-score"><b>' + res.correct + '</b><span>/ ' + res.total + '</span></div>' +
        '</div>' +
        requeueBadge +
        retryBanner +
        '<div class="seg small result-filter" role="group" aria-label="筛选答题结果">' +
          filterBtn('all', '全部', res.total) +
          filterBtn('wrong', '错题', wrongN) +
          filterBtn('ok', '正确', res.correct) +
        '</div>' +
        '<div class="answer-sheet" aria-label="答题卡">' +
          '<div class="as-head"><b>答题卡</b><span>点击题号直达</span></div>' +
          '<div class="as-grid">' + tiles + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="review-list">' + cards + '</div>' +
      (YQ.Progress && YQ.Progress.renderHandoffCard
        ? YQ.Progress.renderHandoffCard('grammar', { correct: handoffCorrect, wrong: handoffWrong })
        : '') +
      ((canAgain || failed) ? '<div class="result-again-space" aria-hidden="true"></div>' : '') +
      '<div class="result-foot' + ((canAgain || failed) ? ' with-again5' : '') + '">' +
        (failed
          ? '<button type="button" class="btn primary result-again5 q-retry-cta" data-act="quizRetryMissed">↻ 立即重练这 ' + unmasteredN + ' 道错题</button>'
          : (canAgain ? '<button type="button" class="btn primary result-again5" data-act="resultAgain5">▶ 再来 5 题（约 2 分钟）</button>' : '')) +
        '<div class="rf-score">得分 <b>' + res.correct + '</b> / ' + res.total + ' · 正确率 ' + rate + '%</div>' +
        '<div class="rf-actions">' +
          '<button class="btn ghost" data-act="resultRetry">再看一遍</button>' +
          '<button class="btn ghost" data-act="goto" data-to="/me/wrong">错题本</button>' +
          (failed
            ? '<button class="btn ghost" data-act="resultHome">先回主页</button>'
            : (session && session._cpCompleted && session.originSpec.unitId
              ? '<button class="btn primary" data-act="resultNextLesson">进入下一项 →</button>'
              : '<button class="btn primary" data-act="resultHome">返回' + YQ.esc(backTxt) + '</button>')) +
        '</div>' +
      '</div>';

    return { html: html, immersive: true };
  }

  YQ.action('resultFilter', function (el) {
    var v = el.getAttribute('data-v');
    if (v !== 'all' && v !== 'wrong' && v !== 'ok') return;
    if (v === resultFilter) return;
    resultFilter = v;
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('resultJump', function (el) {
    if (!session || !session.result) return;
    var index = parseInt(el.getAttribute('data-i'), 10);
    var item = session.result.details[index];
    if (!item) return;
    var hidden = (resultFilter === 'ok' && !item.ok) || (resultFilter === 'wrong' && item.ok);
    if (hidden) {
      resultFilter = 'all';
      YQ.render();
    }
    YQ.haptic(6);
    setTimeout(function () {
      var target = document.getElementById('review-q-' + index);
      if (!target) return;
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        target.scrollIntoView();
      }
      target.classList.add('jump-hit');
      setTimeout(function () { target.classList.remove('jump-hit'); }, 1200);
    }, hidden ? 90 : 30);
  });

  YQ.action('resultHome', function () {
    if (YQ && typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) { /* ignore */ }
    }
    // 未通关就回主页 = 放弃本次挑战：取消战役节点，避免假解锁下一关。
    // （点「立即重练错题」不会走这里，战役上下文得以保留。）
    var gaveUp = !!(session && session.result && session.result.passed === false && !session._cpCompleted);
    if (gaveUp && global.YQ && typeof global.YQ.cancelCampaignNode === 'function') {
      try { global.YQ.cancelCampaignNode(); } catch (e2) { /* ignore */ }
    }
    session = null;
    if (!gaveUp && typeof YQ.back === 'function') YQ.back('/home');
    else YQ.go('/home', true);
  });

  YQ.action('resultNextLesson', function () {
    if (!session || !session._cpCompleted || !session.result || !session.result.passed) return;
    if (YQ.stopSpeak) YQ.stopSpeak();
    if (YQ.continueAfterLessonQuiz(session.originSpec.unitId)) session = null;
  });

  YQ.action('microGrammar', function (el) {
    var gid = el.getAttribute('data-g') || '';
    var g = null;
    if (gid) {
      if (D && typeof D.grammarById === 'function') {
        try { g = D.grammarById(gid); } catch (e) { /* ignore */ }
      }
      if (!g) g = grammarFor({ g: gid });
    }
    if (!g && session) {
      var cur = session.questions[session.index];
      if (cur && cur.g) {
        g = {
          i: cur.g,
          p: cur.g,
          m: microTakeaway(cur),
          u: '',
          e: '',
          n: microExplain(cur)
        };
      }
    }
    if (!g) {
      YQ.toast('语法卡暂时不可用');
      return;
    }
    if (typeof YQ.sheet === 'function') {
      YQ.sheet(grammarSheetHtml(g), { tall: true });
    } else {
      YQ.toast((g.p || '') + (g.m ? '｜' + g.m : ''));
    }
  });

  YQ.action('microCloseSheet', function () {
    if (typeof YQ.closeSheet === 'function') YQ.closeSheet();
  });

  YQ.action('resultAgain5', function () {
    if (!session || session.kind !== 'grammar') return;
    var spec = session.originSpec || {};
    var level = spec.level || session.level ||
      (YQ.state && YQ.state.settings ? YQ.state.settings.level : '');
    // 「再来 5 题」永远是小练习：只出选择题，不出单词排序。
    var exclude = {};
    var source = (session.result && session.result.details) || [];
    source.forEach(function (item) {
      if (item && item.q && item.q.i !== null && item.q.i !== undefined) exclude[String(item.q.i)] = true;
    });
    var qs = spec.unitId ? [] : pickFreshQuestions(level, 5, exclude);
    if (spec.unitId) {
      var lesson = (global.YQ_LESSONS || []).find(function (l) { return l.i === spec.unitId; });
      qs = shuffleList(lessonBankQuestions(lesson).filter(function (q) { return !exclude[q.i]; })).slice(0, 5);
    }
    if (!qs.length) {
      YQ.toast('题库里暂时没有更多题目');
      return;
    }
    YQ.haptic(10);
    startGrammar({
      title: '3 分钟微刷',
      subtitle: (level || '全部') + ' · ' + qs.length + ' 题 · 约 2 分钟',
      questions: qs,
      level: level,
      mode: 'micro',
      practiceKind: 'micro',
      unitId: spec.unitId, replace: true
    });
  });

  // 立即重练未掌握的错题：只带 stillUnmastered 开一局新练习。
  // 关键：不 cancelCampaignNode —— 保留战役上下文，全部做对后 finish()
  // 会 completeCampaignNode('quiz')，回到主页即触发 Stage Clear 庆祝。
  YQ.action('quizRetryMissed', function () {
    if (!session || !session.result || session.result.passed !== false) return;
    var list = session.result.unmastered || [];
    var qs = [];
    for (var i = 0; i < list.length; i++) {
      var src = list[i];
      if (!src) continue;
      // 浅拷贝并剥掉回炉内部标记，让它们以「原始题」身份进入新练习。
      var copy = {};
      for (var key in src) {
        if (Object.prototype.hasOwnProperty.call(src, key) &&
            key !== '_requeue' && key !== '_retryCount' && key !== '_originKey') {
          copy[key] = src[key];
        }
      }
      qs.push(copy);
    }
    if (!qs.length) {
      YQ.toast('没有需要重练的错题');
      return;
    }
    var spec = session.originSpec || {};
    var level = spec.level || session.level || '';
    var unitId = spec.unitId || '';
    var subtitle = '做对全部 ' + qs.length + ' 道错题，立刻解锁下一关';
    // 重练沿用原局的小练习 / 大练习身份（大练习的错题可以继续练单词排序）。
    var kind = session.practiceKind === 'big' ? 'big' : 'micro';
    YQ.haptic(10);
    if (session.kind === 'drill') {
      startDrill({
        title: '错题回炉',
        subtitle: subtitle,
        questions: qs,
        level: level,
        mode: session.mode === 'exam' ? 'drill' : (session.mode || 'drill'),
        unitId: unitId, replace: true
      });
    } else {
      startGrammar({
        title: '错题回炉',
        subtitle: subtitle,
        questions: qs,
        level: level,
        mode: 'micro',
        practiceKind: kind,
        exactQuestions: true,
        unitId: unitId,
        replace: true
      });
    }
  });

  YQ.action('resultRetry', function () {
    if (!session || !session.result) return;
    if (!session.questions || !session.questions.length) {
      YQ.toast('这次记录没有可重做的题目');
      return;
    }
    var qs = session.questions.filter(function (q) { return q && !q._requeue; });
    if (!qs.length) {
      YQ.toast('这次记录没有可重做的题目');
      return;
    }
    var kind = session.kind;
    var title = session.title, subtitle = session.subtitle, level = session.level;
    var mode = session.mode === 'exam' ? 'exam' : 'micro';
    if (kind === 'grammar') {
      // 重做整局：严格沿用原题，不再从同级别题库补题（否则题量与副标题会对不上）。
      var practiceKind = session.practiceKind;
      if (practiceKind !== 'big' && practiceKind !== 'micro') {
        practiceKind = session.mode === 'exam' ? 'big' : 'micro';
        // 历史记录没有 practiceKind 时，按题里是否存在单词排序推断，避免重做时把排序题过滤掉。
        for (var qi = 0; qi < qs.length; qi++) {
          if (isWordOrderQuestion(qs[qi])) { practiceKind = 'big'; break; }
        }
      }
      var unitId = (session.originSpec && session.originSpec.unitId) || '';
      startGrammar({ title: title, subtitle: subtitle, questions: qs, level: level, mode: mode, practiceKind: practiceKind, exactQuestions: true, unitId: unitId, replace: true });
    } else {
      startDrill({ title: title, subtitle: subtitle, questions: qs, level: level, mode: session.mode, unitId: (session.originSpec || {}).unitId, replace: true });
    }
  });

  YQ.route('/quiz', renderQuiz);
  // Local, non-persistent listening preview; the actual drill renderer and controls are reused.
  if (global.location && global.location.hostname==='127.0.0.1') {
    YQ.route('/listen-preview',function(){
      if (!session || !session.preview) {
        var samples=[['私は学生です。','わたしはがくせいです。','我是学生。'],['こんにちは','こんにちは','你好。'],['こんばんは','こんばんは','晚上好。']];
        var pool=samples.map(function(s){return {speech:s[0],reading:s[1],question:s[2],type:'句型',source:'试听',hint:s[0]==='私は学生です。'?'「私は」的助词は读作 wa。':'末尾写「は」，读作 wa。'};});
        var questions=pool.map(function(item){return enrichQuestion(YQ.Recall.question(item,pool));});
        session={preview:true,kind:'drill',mode:'drill',title:'试听 · 不记分',id:nowId(),index:0,questions:questions,
          answers:questions.map(function(){return null;}),locked:questions.map(function(){return false;})};
      }
      return renderQuiz();
    });
  }
  YQ.route('/result', renderResult);

  /** 用历史记录打开只读结果页 */
  function showHistory(res) {
    session = {
      id: res.id,
      kind: 'grammar',
      title: res.title,
      subtitle: res.subtitle,
      level: res.level,
      originSpec: { unitId: res.unitId || '', level: res.level },
      practiceKind: res.practiceKind || '',
      questions: res.details.map(function (d) { return d.q; }),
      answers: res.details.map(function (d) { return d.ans; }),
      index: 0,
      startedAt: res.at,
      mode: 'history',
      result: res
    };
    resultFilter = 'all';
    YQ.go('/result');
  }

  global.YQ_QUIZ = {
    withinLevel: withinLevel,
    lessonBankQuestions: lessonBankQuestions,
    lessonDrillQuestions: lessonDrillQuestions,
    startGrammar: startGrammar,
    startDrill: startDrill,
    session: function () { return session; },
    clear: function () { session = null; },
    isCorrect: isCorrect,
    renderQuiz: renderQuiz,
    renderResult: renderResult,
    reviewCard: reviewCard,
    showHistory: showHistory
  };
})(window);
