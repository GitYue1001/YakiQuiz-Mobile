/* YakiQuiz Android — Hypergryph Spotlight Visual Guide (crisp frame, brackets, pulsing beacon, action micro-guides) */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  if (!YQ) return;

  var SEEN_KEY = 'yq_guides_seen_v5';
  var DONE_PREFIX = 'yq_guide_done_';
  var seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { seen = {}; }
  function saveSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {} }

  // Per-guide one-shot flag. "seen" is the legacy aggregate map; this exact
  // key shape is also what the native bridge / QA scripts look for, so the
  // two are kept in sync by markGuideDone().
  function doneKey(id) { return DONE_PREFIX + id; }
  function isGuideDone(id) {
    if (!id) return true;
    if (seen[id]) return true;
    try { return localStorage.getItem(doneKey(id)) === '1'; } catch (e) { return false; }
  }
  function markGuideDone(id) {
    if (!id) return;
    if (!seen[id]) { seen[id] = true; saveSeen(); }
    try { localStorage.setItem(doneKey(id), '1'); } catch (e) {}
  }
  function clearDoneFlags() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(DONE_PREFIX) === 0) keys.push(k);
      }
      for (var j = 0; j < keys.length; j++) localStorage.removeItem(keys[j]);
    } catch (e) {}
  }

  // "target" lists a primary [data-guide] hook followed by graceful
  // fallbacks. findTarget() tries each selector in order.
  var GUIDES = [
    {
      id: 'home', code: '01', name: '今日任务', steps: [
        {target:'.op-hero, .op-form', title:'当前任务',body:'先选起点和学习目标，以后直接接着上次的进度学。',link:'点阶段名称可以换级。'},
        {target:'.op-rail, .op-main',title:'学习路线',body:'高亮步骤是当前任务。复习会穿插在学习中，不补练也能继续。',link:'点完整路线查看各单元。'},
        {target:'#thumb-nav',title:'四个入口',body:'学习接主线，探索找工具，成长看表现，我的调整计划和存档。',link:'探索中点星标，可以固定常用工具。'}
      ]
    },
    {
      id: 'daily', code: '02', name: '每日学习',
      steps: [
        {
          target: '[data-guide="daily-plan"], .daily-stage-banner, .stage-plan-card, .card',
          title: '按等级定制今日任务',
          body: '从 S0 到 N1 自动排程：当天任务、完成数与推荐下一步都随等级变化。',
          link: '联动：每完成一步实时推进主线漏斗'
        },
        {
          target: '[data-guide="daily-next"], .quest-launch-box .btn, .quest-card.active',
          title: '逐步解锁不跳级',
          body: '上一步通过才会解锁下一步；S0 先学 5 个假名，随即用它们拼出第一批真实单词。',
          link: '联动：S0 学满 5 假名自动解锁第 2 步真词'
        }
      ]
    },
    {
      id: 'learn', code: '03', name: '五十音',
      steps: [
        {
          target: '[data-guide="kana-hero"], .hg-hero-drill, .kana-hero',
          title: '先刷后查的假名主卡',
          body: '顶部主卡汇总平假名与片假名掌握度，并给出下一组 5 字与一键开练按钮。',
          link: '联动：每学会一个假名，自动解锁可拼的真实单词'
        },
        {
          target: '[data-guide="kana-modes"], .hg-drill-grid, .drill-modes',
          title: '三种短时训练模式',
          body: '平片同步、听音辨形与混淆专练，短时高频按行推进。',
          link: '联动：平片同步从 あ⇄ア 按行推进，片假名落后自动 1.8× 追赶'
        },
        {
          target: '[data-guide="kana-grid"], .hg-kana-link, .kana-grid',
          title: '平片同格热力总表',
          body: '每格同屏显示平假名与片假名，点开可看双字源口诀、笔顺动画并直接描红手写。',
          link: '联动：点格子看双字源口诀 + 平片双格笔顺描红，写完计入假名积累'
        }
      ]
    },
    {
      id: 'kana-teach', code: '04A', name: '假名认写引导',
      steps: [
        {
          target: '.kdr-speak-inline, .kana-dual-pair',
          title: '① 点喇叭随时重听标准音',
          body: '发音时黄色声波会跳动；平假名和片假名读音完全相同，可随时点喇叭重听。',
          link: '联动：内置离线神经女声，断网也能点读'
        },
        {
          target: '[data-guide="kana-trace"], .kt-dual-grid',
          title: '② 按 ① 号起笔点写完两个假名',
          body: '跟着 ①②③ 标号和虚线方向，把左边平假名和右边片假名都描红写完。',
          link: '联动：双格写完自动记入假名熟练度'
        },
        {
          target: '#kdr-teach-cta, #kdr-dock',
          title: '③ 写完点底部亮色大按钮答题',
          body: '两个假名都写完后，底部大按钮会变成柔和的亮色，大拇指点一下直接进入答题！',
          link: '联动：答对后自动解锁包含它的真实单词'
        }
      ]
    },
    {
      id: 'kana-drill', code: '04', name: '假名实战',
      steps: [
        {
          target: '[data-act="kdReplay"], .kdr-audio-btn, .kdr-showbox',
          title: '① 听发音看声波提示',
          body: '点中间大喇叭或底栏「0.72× 慢速」可反复听清发音。',
          link: '联动：声波动画实时提示当前正在播音'
        },
        {
          target: '.kdr-choice-grid, .mp-grid, #kdr-dock',
          title: '② 下半屏大字选答案 → 点下一题',
          body: '大号选项就在拇指区；选完答案后直接点最下方亮色「下一题 →」继续。',
          link: '联动：答对提升假名热力色并解锁新词'
        }
      ]
    },
    {
      id: 'words', code: '05', name: '词库词典',
      steps: [
        {
          target: '[data-guide="words-micro-hero"], .hg-hero-drill, .hg-micro-hero',
          title: '先刷后查的今日微背词',
          body: '打开直接进入 5 词微背，约 2 分钟背完，再按需切右栏查词。',
          link: '联动：优先练当前级别未学词，点词即读'
        },
        {
          target: '[data-guide="word-modes"], .hg-drill-grid, .drill-modes',
          title: '字块拼词 & 卡片快刷',
          body: '字块拼词把单词拆成可点假名，快刷词卡用三档自评快速过词。',
          link: '联动：优先练已学假名/完课解锁词，零陌生词挫败感'
        },
        {
          target: '[data-guide="words-tab-switch"], .hg-tabs, [data-guide="word-tabs"], .seg',
          title: '五十音词典 & 已学单词库',
          body: '切到「词库查词」可按あ〜わ十行检索，词条里的假名会逐拍高亮跟读。',
          link: '联动：所有练过的词自动沉淀进「已学单词」与汉字库'
        }
      ]
    },
    {
      id: 'word-drill', code: '06', name: '单词拼练',
      steps: [
        {
          target: '[data-wd-scope], .seg, #view .card',
          title: '默认「当前可学」继承词池',
          body: '默认继承「当前可学」词池：只出现已学假名与系统课解锁的词，不塞陌生词。',
          link: '联动：承接五十音与系统课已解锁词汇'
        },
        {
          target: '.tile-tray, .qcard, .wd-quick-card, .wd-play, #view .card',
          title: '主动拼词与三档自评',
          body: '点字块主动拼词，答完用不会 / 吃力 / 秒认三档自评，结果直接写入 FSRS。',
          link: '联动：答完直写 FSRS 遗忘曲线并点亮词中汉字'
        }
      ]
    },
    {
      id: 'kanji', code: '07', name: '汉字',
      steps: [
        {
          target: '.kj-tabs',
          title: '置顶「已学词中出现」',
          body: '默认置顶「已学词中出现」：从你真正见过的单词里提取汉字，拒绝死背生字。',
          link: '联动：优先提取你学过的单词里的汉字，拒绝死背生字'
        },
        {
          target: '.kj-grid',
          title: '音训读、例词与田字格手写',
          body: '点字看音读、训读与可朗读例词；田字格描红手写，写完即计入积累。',
          link: '联动：手写描红或 +复习 后自动计入汉字积累账本'
        }
      ]
    },
    {
      id: 'lessons', code: '08', name: '系统课',
      steps: [
        {
          target: '.tabs-scroll, .seg',
          title: 'S0 → N1 六阶 30 课',
          body: 'S0 → N1 六阶共 30 课，按阶段循序推进语法与句型，学完自动接续下一课。',
          link: '联动：按阶段循序推进语法与句型体系'
        },
        {
          target: '.lesson-card',
          title: '完课一键全量继承',
          body: '点「标记为已学」一键全量继承：本课单词、汉字与语法分别注入词库、汉字页与题库。',
          link: '联动：点「标记为已学」自动把本课词、字、语法注入各模块'
        }
      ]
    },
    {
      id: 'lesson-detail', code: '09', name: '课文精讲',
      steps: [
        {
          target: '.card',
          title: '课文精讲与例句点读',
          body: '课文分段精讲，例句、单词与讲解中的日语均可点读，离线 VOICEVOX 发音。',
          link: '联动：每句日语均支持离线 VOICEVOX 朗读'
        },
        {
          target: '[data-act="lessonDone"], .handoff-card',
          title: '完课成果无缝接力',
          body: '完课后接力卡直达「练本课词 / 刷本课语法」，成果不落地、不重复找入口。',
          link: '联动：完课立刻弹出「练本课词 / 刷本课语法」直达卡'
        }
      ]
    },
    {
      id: 'review', code: '10', name: '遗忘复习',
      steps: [
        {
          target: '.seg',
          title: '三轮主动强化 vs 闪卡',
          body: '「三轮强化」逐词过三关，「快速闪卡」适合通勤碎片时间；所有到期项统一汇总。',
          link: '联动：汇集词库、汉字、自写朗读加入的全部到期项'
        },
        {
          target: '.srs-card, .card',
          title: '听音→假名→拼写三关',
          body: '听音选义 → 认假名 / 罗马音 → 拼写，三关全过才升入熟悉与巩固。',
          link: '联动：三关全过才升入「熟悉 / 巩固」高阶漏斗'
        }
      ]
    },
    {
      id: 'practice', code: '11', name: '语法刷题',
      steps: [
        {
          target: '[data-guide="practice-hero"], .hg-micro-hero',
          title: '3 分钟语法微刷入口',
          body: '顶部主卡直接开刷 5 题，答完即刻朗读整句并给出 1 句核心解析。',
          link: '联动：错题本局自动回炉，做对才算通关'
        },
        {
          target: '[data-guide="practice-inherit"], .hg-fold-panel, .card',
          title: '承接当前阶段语法',
          body: '按当前等级与已完课语法推荐题目，也可输入今天学过的语法点定向出题。',
          link: '联动：优先推荐你当前等级与已完课解锁的语法题'
        },
        {
          target: '.seg',
          title: '指定考点 / 随机 / 错题专练',
          body: '指定考点、随机抽题、错题专练三档切换；答错即时进入错题本与首页巩固队列。',
          link: '联动：答错自动进入错题本与首页巩固队列'
        }
      ]
    },
    {
      id: 'quiz', code: '12', name: '语法答题',
      steps: [
        {
          target: '.stem',
          title: '题干分段点读与星号槽位',
          body: '题干按句段可点读，星号槽位清晰标出待填成分，点哪里读哪里。',
          link: '联动：点击任意日语句段即时朗读'
        },
        {
          target: '.options, .opt-row, .opt',
          title: '作答与自动错题收录',
          body: '选项作答后自动判分并收录错题，交卷同步更新语法掌握度与错题本。',
          link: '联动：交卷后自动更新语法掌握度与错题本'
        }
      ]
    },
    {
      id: 'result', code: '13', name: '交卷结果',
      steps: [
        {
          target: '.result-filter, .answer-sheet',
          title: '红绿答题卡秒速定位',
          body: '红绿答题卡一览对错，支持全部 / 错题 / 正确筛选，点题号平滑跳到解析。',
          link: '联动：一键筛选错题、点击题号平滑直达解析'
        },
        {
          target: '.review-card',
          title: '逐项解析与下一步衔接',
          body: '逐项回看题干、选项与讲解；底部可一键重做或继续巩固错题。',
          link: '联动：错题已自动入库，底部可一键继续巩固'
        }
      ]
    },
    {
      id: 'lab', code: '14', name: '自写朗读',
      steps: [
        {
          target: '#lab-input, .lab-textarea, .lab-tools, .card',
          title: '任意日语离线朗读与查词',
          body: '输入或手写任意日语，离线朗读并自动识别你已学过的词与汉字。',
          link: '联动：自动识别并标出「你已学过的词与汉字」！'
        },
        {
          target: '.lab-tools, .seg, .card',
          title: '慢速、循环与影子跟读',
          body: '0.72× 慢速、循环与影子跟读；陌生词一键收入词库，直接进入复习。',
          link: '联动：陌生词可一键「+ 收入词库积累」进入复习'
        }
      ]
    },
    {
      id: 'me', code: '15', name: '我的',
      steps: [
        {
          target: '[data-guide="me-trophy"], .accum-dash, .stat-grid, .card',
          title: '学习积累总账本',
          body: '五维总账汇总假名、单词、汉字、系统课与语法积累，连续天数与正确率一目了然。',
          link: '联动：五维展示假名/词/字/课/语法全部沉淀成果'
        }
      ]
    },
    {
      id: 'wrong', code: '16', name: '错题本',
      steps: [
        {
          target: '.card, .wrong-row',
          title: '错题清零机制',
          body: '每道错题记录错误次数；重做答对一次扣减，清零即自动从错题本毕业。',
          link: '联动：重做答对一次扣减错次，清零即从错题本毕业！'
        }
      ]
    },
    {
      id: 'write', code: '17', name: '手写练习',
      steps: [
        {
          target: 'canvas, #pad, .card',
          title: '田字格描红手写',
          body: '米字格 / 田字格描红手写，支持临摹与默写；写完点「写对了」即点亮该字积累。',
          link: '联动：写完点「写对了」立即点亮该字积累进度'
        }
      ]
    },
    // -----------------------------------------------------------------------
    // 动作型微引导 (action-first micro guides)
    // These are deliberately 1–2 steps long: open → do the thing → get out of
    // the way. They are registered for maybeAutoShowDrill(id), so a drill can
    // trigger its own first-visit tip exactly once, and they all remain
    // replayable from /guides.
    // -----------------------------------------------------------------------
    {
      id: 'quiz-micro', code: '18', name: '3分钟微刷', micro: true,
      steps: [
        {
          target: '.q-segbar, .quiz-top',
          title: '3 分钟微刷 · 每局 5 题',
          body: '不用再硬啃整张长试卷！选完答案会立刻朗读整句并弹出 1 句核心点拨。'
        },
        {
          target: '.qcard .options, .hg-quiz-foot',
          title: '答错自动回炉',
          body: '本局答错的题会自动排到最后再考一遍，做对才算通关，碎片时间也能真记住。'
        }
      ]
    },
    {
      id: 'lesson-card', code: '19', name: '微卡片课', micro: true,
      steps: [
        {
          target: '.ls-segbar, .lesson-micro-card, #view',
          title: '微卡片闯关课',
          body: '把长讲义拆成了 4–5 张单屏卡片，坐两站地铁就能刷完一课并完成随堂秒测。'
        },
        {
          target: '[data-guide="lesson-mode-toggle"], .lesson-mode-btn',
          title: '随时切换全文讲义',
          body: '想当参考书通读整课？点右上角即可一键切回完整图文版。'
        }
      ]
    },
    {
      id: 'review-batch', code: '20', name: '10项复习', micro: true,
      steps: [
        {
          target: '[data-guide="review-batch-cta"], .rv-segbar, #view',
          title: '每次只清 10 项，告别积压焦虑',
          body: '不管待复习攒了多少，我们都帮你切成 2 分钟一小包，清完一包随时可停。'
        }
      ]
    },
    {
      id: 'words-first', code: '21', name: '先刷后查', micro: true,
      steps: [
        {
          target: '[data-guide="words-tab-switch"], #view',
          title: '先刷后查，打开即背',
          body: '点「词库查词」查看释义。星标只收藏；点「加入记忆计划」，再到首页切换「专注背词」，从左上角选择「我的记忆计划」。'
        }
      ]
    },
    {
      id: 'kanji-first', code: '22', name: '汉字微识', micro: true,
      steps: [
        {
          target: '[data-guide="kanji-tab-switch"], #view',
          title: '结合真词微识字',
          body: '默认每次刷 5 个高频常用汉字配真实词例；需要查 2,383 汉字总表可随时切换。'
        }
      ]
    }
  ];

  // IDs that the drill screens may fire through maybeAutoShowDrill(). Kept as
  // an explicit list so /guides and QA can tell the short, action-first guides
  // apart from the longer hub tours.
  var MICRO_GUIDES = ['quiz-micro', 'lesson-card', 'review-batch', 'words-first', 'kanji-first'];

  var GUIDE_MAP = {};
  GUIDES.forEach(function (g) { GUIDE_MAP[g.id] = g; });

  var GUIDE_ROUTES = {
    home: '/home',
    daily: '/daily',
    learn: '/learn',
    'kana-teach': '/kana-drill',
    'kana-drill': '/kana-drill',
    words: '/learn/words',
    'word-drill': '/word-drill',
    kanji: '/kanji',
    lessons: '/learn/lessons',
    'lesson-detail': '/learn/lessons',
    review: '/review',
    practice: '/practice',
    quiz: '/quiz',
    result: '/result',
    lab: '/lab',
    me: '/me',
    wrong: '/me/wrong',
    write: '/write',
    'quiz-micro': '/quiz',
    'lesson-card': '/learn/lessons',
    'review-batch': '/review',
    'words-first': '/learn/words',
    'kanji-first': '/kanji'
  };

  // Auto-spotlight only on calm hub screens. Mid-drill screens stay quiet
  // until the user explicitly taps the top-bar 引导 button.
  var AUTO_HUB = { home: 1, learn: 1, words: 1, kanji: 1, review: 1, lab: 1 };

  function guideIdForRoute(routeName) {
    var path = String(routeName || '').replace(/^#/, '').split('?')[0].split('#')[0].replace(/\/+$/, '');
    if (!path || path === '/' || path === '/home') return 'home';
    if (path === '/daily') return 'daily';
    if (path === '/learn' || path === '/learn/kana') return 'learn';
    if (path === '/kana-drill') return 'kana-drill';
    if (path === '/learn/words') return 'words';
    if (path === '/word-drill') return 'word-drill';
    if (path === '/kanji' || path === '/learn/kanji') return 'kanji';
    if (path === '/learn/lessons') return 'lessons';
    if (path.indexOf('/lesson/') === 0) return 'lesson-detail';
    if (path === '/review') return 'review';
    if (path === '/practice') return 'practice';
    if (path === '/quiz') return 'quiz';
    if (path === '/result') return 'result';
    if (path === '/lab') return 'lab';
    if (path === '/me/wrong') return 'wrong';
    if (path === '/me') return 'me';
    if (path === '/write') return 'write';
    return null;
  }

  var activeGuide = null;
  var activeStep = 0;
  var autoTimer = null;
  var posRaf = 0;
  var settleToken = 0;

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  var raf = global.requestAnimationFrame
    ? function (fn) { return global.requestAnimationFrame(fn); }
    : function (fn) { return setTimeout(function () { fn(Date.now()); }, 16); };
  var caf = global.cancelAnimationFrame
    ? function (id) { global.cancelAnimationFrame(id); }
    : function (id) { clearTimeout(id); };

  function ensureStyles() {
    if (document.getElementById('yq-guide-extra-styles')) return;
    var css = [
      '.guide-link-tag{margin-top:9px;padding:6px 9px;background:var(--signal-tint,#F4F6DC);border-left:2px solid var(--hg-volt, #D4E100);font-size:11px;line-height:1.55;color:var(--ink2,#555);letter-spacing:.01em;}',
      '.guide-map{margin:0 0 16px;padding:13px;background:var(--card,#fff);border:1px solid var(--line,#ddd);border-top:3px solid var(--hg-volt, #D4E100);box-shadow:var(--shadow,0 6px 18px rgba(0,0,0,.08));}',
      '.guide-map-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:11px;}',
      '.guide-map-head b{font-size:14.5px;letter-spacing:.02em;color:var(--ink,#222);}',
      '.guide-map-head span{font-size:10px;color:var(--ink3,#888);letter-spacing:.06em;white-space:nowrap;}',
      '.guide-map-flow{display:flex;flex-wrap:wrap;align-items:center;gap:7px;}',
      '.guide-map-stage{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;}',
      '.guide-map-code{flex:none;font-family:var(--font-display,sans-serif);font-size:10px;font-weight:700;letter-spacing:.1em;color:var(--pink-d,#9aa300);}',
      '.guide-map-node{display:inline-flex;flex-direction:column;align-items:flex-start;gap:1px;min-height:38px;padding:5px 8px;border:1px solid var(--line,#ddd);background:var(--surface-soft,#f5f5f2);color:var(--ink,#222);font-size:11.5px;font-weight:700;line-height:1.3;text-align:left;}',
      '.guide-map-node b{font-size:11.5px;font-weight:700;}',
      '.guide-map-node em{font-style:normal;font-size:9.5px;font-weight:500;color:var(--ink3,#888);letter-spacing:.02em;}',
      '.guide-map-node:active{border-color:var(--hg-volt, #D4E100);background:var(--signal-tint,#F4F6DC);}',
      '.guide-map-arrow{flex:none;font-size:11px;color:var(--pink-d,#9aa300);}',
      '.guide-map-amp{font-size:10px;color:var(--ink3,#888);}',
      '.guide-map-side{flex-direction:row;align-items:center;gap:6px;margin-top:7px;}',
      '.guide-list .guide-row{flex-wrap:wrap;}',
      '.guide-list .guide-row .gr-main{flex:1 1 120px;}',
      '.guide-open-btn{flex:none;font-size:10.5px;padding:6px 8px;white-space:nowrap;}',
      '.guides-screen .page-head{align-items:flex-start;}',
      '@media (max-width:420px){.guide-map{padding:11px;}.guide-map-flow{gap:6px;}.guide-map-node{padding:4px 7px;}.guide-map-head span{display:none;}}',
      /* ---- v6: action micro-guide visual affordances ----
         0px radius is preserved everywhere: the only round things are the
         ● ○ ○ step glyphs themselves. */
      '#spot-box{position:absolute;top:-6px;left:-6px;right:-6px;bottom:-6px;border:2px solid var(--hg-volt, #D4E100);box-shadow:0 0 0 1px rgba(212, 225, 0, 0.20),0 0 16px rgba(212, 225, 0, 0.28);pointer-events:none;animation:yqSpotPulse 1.9s cubic-bezier(.4,0,.2,1) infinite;}',
      ':root[data-theme="dark"] #spot-box{border-color:var(--hg-volt, #D4E100);}',
      '@keyframes yqSpotPulse{0%,100%{opacity:.52;}50%{opacity:1;}}',
      '#spot-frame .guide-beacon{background:var(--hg-volt, #D4E100);box-shadow:0 0 0 3px rgba(212, 225, 0, 0.18),0 0 12px rgba(212, 225, 0, 0.45);animation:yqSpotPulse 1.9s ease-in-out infinite;}',
      '#spot-frame .guide-corner{border-color:var(--hg-volt, #D4E100);}',
      '#spot-card .guide-card-head{gap:8px;align-items:center;}',
      '#spot-card .guide-dots{display:inline-flex;align-items:center;gap:3px;flex:none;margin-left:4px;font-size:10px;line-height:1;}',
      '#spot-card .guide-dots i{display:inline-block;font-style:normal;color:rgba(244,244,246,.42);}',
      '#spot-card .guide-dots i.on{color:var(--hg-volt, #D4E100);text-shadow:0 0 6px rgba(212, 225, 0, 0.45);}',
      ':root[data-theme="dark"] #spot-card .guide-dots i.on{color:var(--hg-volt, #D4E100);}',
      '#spot-card .guide-card-foot{display:flex;align-items:stretch;gap:8px;}',
      '#spot-card .guide-card-foot .guide-skip{flex:0 0 auto;min-width:44px;min-height:42px;padding:0 10px;border:0 !important;background:transparent !important;color:rgba(244,244,246,.62) !important;font-size:12px;font-weight:600;letter-spacing:.06em;text-decoration:underline;}',
      '#spot-card .guide-card-foot .guide-skip:active{color:var(--hg-volt, #D4E100) !important;background:transparent !important;}',
      '#spot-card .guide-card-foot .guide-prev{flex:0 0 auto;min-width:66px;min-height:42px !important;padding:0 10px !important;font-size:13px !important;}',
      '#spot-card .guide-card-foot .guide-next{flex:1 1 auto;min-height:42px !important;padding:8px 12px !important;font-size:13.5px !important;}',
      '#spot-card .guide-card-foot .guide-next b{font-size:13px;}',
      '#spot-card.guide-card.guide-fallback{max-height:calc(100vh - 40px);overflow-y:auto;-webkit-overflow-scrolling:touch;box-shadow:0 18px 44px rgba(0,0,0,.55) !important;}',
      '@media (prefers-reduced-motion: reduce){#spot-box,#spot-frame .guide-beacon{animation:none !important;}}'
    ].join('');
    var style = document.createElement('style');
    style.id = 'yq-guide-extra-styles';
    style.type = 'text/css';
    style.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureLayer() {
    var layer = document.getElementById('spot-layer');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.id = 'spot-layer';
    layer.className = 'spot-layer guide-layer';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', '功能引导');
    layer.innerHTML =
      '<div id="guide-dim" class="spot-scrim guide-dim"></div>' +
      '<div id="spot-frame" class="spot-ring guide-spot-frame" aria-hidden="true">' +
        '<span id="spot-box" class="guide-pulse-box" aria-hidden="true"></span>' +
        '<i class="guide-corner guide-corner-tl"></i>' +
        '<i class="guide-corner guide-corner-tr"></i>' +
        '<i class="guide-corner guide-corner-bl"></i>' +
        '<i class="guide-corner guide-corner-br"></i>' +
        '<span class="guide-beacon"></span>' +
        '<span class="guide-scan"></span>' +
      '</div>' +
      '<button type="button" id="spot-hole" class="spot-click-hole" aria-label="下一步"></button>' +
      '<div id="spot-card" class="spot-card guide-card" aria-live="polite"></div>';
    document.body.appendChild(layer);

    var dim = document.getElementById('guide-dim');
    if (dim) dim.addEventListener('click', function () { close(true); });
    var hole = document.getElementById('spot-hole');
    if (hole) hole.addEventListener('click', function () { nextStep(); });

    layer.addEventListener('click', function (event) {
      if (event.target === layer) close(true);
    });

    window.addEventListener('resize', scheduleReposition);
    window.addEventListener('orientationchange', scheduleReposition);
    window.addEventListener('scroll', scheduleReposition, true);
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', scheduleReposition);
      global.visualViewport.addEventListener('scroll', scheduleReposition);
    }
    return layer;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      var r = el.getBoundingClientRect();
      return r.width > 6 && r.height > 6;
    } catch (e) {
      return false;
    }
  }

  function findTarget(selector) {
    if (!selector) return null;
    // Try the primary [data-guide] hook first, then each fallback. Every probe
    // is individually guarded: an unsupported selector, a detached node or a
    // mid-animation layout can never take the whole guide down.
    var raw = '';
    try { raw = String(selector); } catch (e) { return null; }
    var parts = raw.split(',');
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p].replace(/^\s+|\s+$/g, '');
      if (!part) continue;
      try {
        var list = document.querySelectorAll(part);
        for (var i = 0; i < list.length; i++) {
          try {
            if (isVisible(list[i])) return list[i];
          } catch (eVisible) {}
        }
      } catch (e) { /* invalid selector: try the next fallback */ }
    }
    return null;
  }

  function scheduleReposition() {
    if (!activeGuide || posRaf) return;
    posRaf = raf(function () {
      posRaf = 0;
      reposition();
    });
  }

  // Follow layout / smooth-scroll movement for a short window after each step
  // so the frame never parks on the target's old coordinates.
  function settle(ms) {
    var token = ++settleToken;
    var end = Date.now() + (ms || 900);
    var last = 0;
    function tick() {
      if (token !== settleToken || !activeGuide) return;
      var now = Date.now();
      // 30fps is plenty for following a smooth scroll and avoids layout
      // thrash on low-end Android WebViews.
      if (now - last >= 32) {
        last = now;
        reposition();
      }
      if (now < end) raf(tick);
    }
    raf(tick);
  }

  function scrollTargetIntoView(el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    var vh = window.innerHeight || 800;
    var r = null;
    try { r = el.getBoundingClientRect(); } catch (e) { return; }
    if (r.top < 62 || r.bottom > vh - 84) {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e2) {
        try { el.scrollIntoView(); } catch (e3) {}
      }
      settle(1000);
    }
  }

  function centerCard(card, vw) {
    card.classList.add('centered', 'guide-centered');
    card.style.left = '';
    card.style.top = '';
    card.style.width = Math.min(vw - 32, 336) + 'px';
  }

  // Safe landing when the step target is gone (tab switched, list re-rendered,
  // selector unsupported). Hide the frame + click hole entirely so no empty
  // ring or ghost hit-area is left behind, then center the callout on screen.
  function showCenteredCard(card, dim, frame, hole, arrow, vw) {
    if (dim) dim.style.display = 'block';
    if (frame) frame.style.display = 'none';
    if (hole) hole.style.display = 'none';
    if (arrow) arrow.style.display = 'none';
    if (!card) return;
    card.classList.add('guide-fallback');
    centerCard(card, Math.max(240, vw || 360));
  }

  function reposition() {
    if (!activeGuide) return;
    var step = activeGuide.steps[activeStep];
    if (!step) return;
    var dim = document.getElementById('guide-dim');
    var frame = document.getElementById('spot-frame');
    var hole = document.getElementById('spot-hole');
    var card = document.getElementById('spot-card');
    var arrow = document.getElementById('spot-arrow');
    if (!frame || !hole || !card || !dim) return;

    var vw = document.documentElement.clientWidth || window.innerWidth || 412;
    var vh = window.innerHeight || document.documentElement.clientHeight || 800;
    if (global.visualViewport && global.visualViewport.height) {
      vh = Math.min(vh, Math.round(global.visualViewport.height));
    }
    var el = null;
    try { el = findTarget(step.target); } catch (eTarget) { el = null; }

    if (!el) {
      showCenteredCard(card, dim, frame, hole, arrow, vw);
      return;
    }

    try {
      var r = el.getBoundingClientRect();
      var pad = 6;
      var left = Math.max(6, r.left - pad);
      var right = Math.min(vw - 6, r.right + pad);
      var top = Math.max(6, r.top - pad);
      var bottom = Math.min(vh - 6, r.bottom + pad);
      var width = right - left;
      var height = bottom - top;

      // While a long smooth scroll is in flight the target can be fully
      // off-screen; show a clean dim + centred card until it arrives.
      if (width < 16 || height < 16) {
        showCenteredCard(card, dim, frame, hole, arrow, vw);
        return;
      }

      dim.style.display = 'none';
      frame.style.display = 'block';
      hole.style.display = 'block';
      frame.style.top = top + 'px';
      frame.style.left = left + 'px';
      frame.style.width = width + 'px';
      frame.style.height = height + 'px';
      hole.style.top = top + 'px';
      hole.style.left = left + 'px';
      hole.style.width = width + 'px';
      hole.style.height = height + 'px';

      card.classList.remove('centered', 'guide-centered', 'guide-fallback');
      var cardW = Math.min(vw - 32, 336);
      card.style.width = cardW + 'px';
      var targetCenterX = left + width / 2;
      // Keep 16px of breathing room on both sides so the callout never touches
      // the viewport edge (comfortable one-handed tapping).
      var cardLeft = Math.max(16, Math.min(vw - cardW - 16, targetCenterX - cardW / 2));
      card.style.left = cardLeft + 'px';

      // Hard viewport clamp: top stays inside [16, vh - cardHeight - 20] so
      // the 知道了 ✓ button can never clip below window.innerHeight - 20.
      var cardH = Math.min(card.offsetHeight || 150, Math.max(120, vh - 36));
      var spaceBelow = vh - bottom - 14;
      var spaceAbove = top - 14;
      var placeBelow = spaceBelow >= cardH + 8 || spaceBelow >= spaceAbove;
      var cardTop = placeBelow ? bottom + 10 : top - cardH - 10;
      var minTop = 16;
      var maxTop = Math.max(minTop, vh - cardH - 20);
      cardTop = Math.max(minTop, Math.min(maxTop, cardTop));
      card.style.top = cardTop + 'px';

      if (arrow) {
        var arrowX = Math.round(Math.max(16, Math.min(cardW - 16, targetCenterX - cardLeft)));
        arrow.style.display = 'block';
        arrow.style.left = (arrowX - 7) + 'px';
        arrow.className = 'guide-arrow ' + (placeBelow ? 'up' : 'down');
      }
    } catch (eLayout) {
      // Never leave a half-positioned frame behind.
      showCenteredCard(card, dim, frame, hole, arrow, vw);
    }
  }

  function renderStep() {
    if (!activeGuide) return;
    ensureStyles();
    var layer = ensureLayer();
    var card = document.getElementById('spot-card');
    if (!card) return;

    var steps = activeGuide.steps || [];
    if (!steps.length) { close(false); return; }
    var step = steps[activeStep] || steps[0];
    if (!step) { close(false); return; }
    var isFirst = activeStep === 0;
    var isLast = activeStep >= steps.length - 1;

    // Progress is shown twice on purpose: a slim bar for long tours and crisp
    // ● ○ ○ dots in the header for quick scanning on the 1–2 step micro-guides.
    var progress = '';
    var dots = '';
    for (var i = 0; i < steps.length; i++) {
      var cls = (i === activeStep) ? ' class="on"' : '';
      progress += '<i' + cls + '></i>';
      dots += '<i' + cls + '>' + (i === activeStep ? '●' : '○') + '</i>';
    }

    card.innerHTML =
      '<span id="spot-arrow" class="guide-arrow up" aria-hidden="true"></span>' +
      '<div class="guide-card-head">' +
        '<span class="guide-step-pill"><b>' + (activeStep + 1) + ' / ' + steps.length + '</b>' +
          '<em>STEP ' + pad2(activeStep + 1) + '</em></span>' +
        '<span class="guide-dots" aria-hidden="true">' + dots + '</span>' +
      '</div>' +
      '<div class="guide-progress" aria-hidden="true">' + progress + '</div>' +
      '<div class="spot-title guide-title">' + YQ.esc(step.title || '') + '</div>' +
      '<div class="spot-desc guide-desc">' + YQ.esc(step.body || '') + '</div>' +
      (step.link ? '<div class="guide-link-tag">⇄ ' + YQ.esc(step.link) + '</div>' : '') +
      '<div class="guide-card-foot">' +
        '<button type="button" class="guide-skip" data-act="guideSkip" aria-label="跳过引导">跳过</button>' +
        '<button type="button" class="btn ghost xs guide-prev" data-act="guidePrev"' + (isFirst ? ' disabled' : '') + '>上一步</button>' +
        '<button type="button" class="btn primary xs guide-next" data-act="guideNext">' +
          (isLast ? '知道了' : '下一步') + ' <b aria-hidden="true">' + (isLast ? '✓' : '→') + '</b>' +
        '</button>' +
      '</div>';

    layer.classList.add('open');
    card.classList.remove('step-in');
    // Restart the brief fade for each step without moving the measured box.
    void card.offsetWidth;
    card.classList.add('step-in');

    var target = null;
    try { target = findTarget(step.target); } catch (eTarget) { target = null; }
    scrollTargetIntoView(target);
    reposition();
    raf(reposition);
    settle(target ? 1000 : 220);
  }

  function nextStep() {
    if (!activeGuide) return;
    if (activeStep < activeGuide.steps.length - 1) {
      activeStep++;
      YQ.haptic(8);
      renderStep();
    } else {
      close(true);
    }
  }

  function prevStep() {
    if (activeGuide && activeStep > 0) {
      activeStep--;
      YQ.haptic(6);
      renderStep();
    }
  }

  function open(id, force) {
    if (!id && force) {
      id = guideIdForRoute(YQ.current ? YQ.current().name : '/home');
    }
    var g = GUIDE_MAP[id];
    if (!g) { YQ.go('/guides'); return false; }
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    activeGuide = g;
    activeStep = 0;
    renderStep();
    return true;
  }

  function close(markDone) {
    if (markDone && activeGuide) {
      markGuideDone(activeGuide.id);
      if (YQ.updateChrome) YQ.updateChrome();
    }
    activeGuide = null;
    settleToken++;
    if (posRaf) {
      caf(posRaf);
      posRaf = 0;
    }
    var layer = document.getElementById('spot-layer');
    if (layer) layer.classList.remove('open');
  }

  function maybeAutoShow(routeName) {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    var id = guideIdForRoute(routeName);
    if (routeName === '/home' || !id || !AUTO_HUB[id] || isGuideDone(id)) return;
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (activeGuide) return;
      if (YQ.isSheetOpen && YQ.isSheetOpen()) return;
      if (YQ.isDrawerOpen && YQ.isDrawerOpen()) return;
      var cur = YQ.current ? YQ.current().name : '';
      if (guideIdForRoute(cur) !== id) return;
      open(id);
    }, 320);
  }

  // Drills are not "calm hubs", so they never spam the scrim on every visit.
  // Screens call this once when entering a drill; it walks a first-timer
  // through the exact flow (listen → trace → answer) only once.
  //
  // Action micro-guides use the same entry point:
  //   quiz-micro · lesson-card · review-batch · words-first · kanji-first
  //
  // One-shot contract: yq_guide_done_<id> is written the moment the auto-guide
  // opens, so repeated drill mounts / re-renders are idempotent. Manual launches
  // (top-bar 引导, /guides replay) call open() directly and still work forever.
  function maybeAutoShowDrill(guideId) {
    if (!guideId || !GUIDE_MAP[guideId]) return false;
    if (isGuideDone(guideId)) return false;
    if (activeGuide || isOpen()) return false;
    // Never fire underneath a sheet / drawer: the guide would be invisible
    // yet still consume its one-shot flag.
    if (YQ.isSheetOpen && YQ.isSheetOpen()) return false;
    if (YQ.isDrawerOpen && YQ.isDrawerOpen()) return false;
    var shown = open(guideId, false);
    if (shown) markGuideDone(guideId);
    return shown;
  }

  function isOpen() {
    var layer = document.getElementById('spot-layer');
    return !!(layer && layer.classList.contains('open'));
  }

  function hasUnseen(routeName) {
    var id = guideIdForRoute(routeName);
    return !!(id && !isGuideDone(id));
  }

  function resetAll() {
    seen = {};
    saveSeen();
    clearDoneFlags();
    if (YQ.updateChrome) YQ.updateChrome();
  }

  function guideRoute(id) {
    if (id === 'lesson-detail') {
      var lessons = global.YQ_LESSONS;
      if (lessons && lessons.length && lessons[0] && lessons[0].i != null) {
        return '/lesson/' + encodeURIComponent(String(lessons[0].i));
      }
      return '/learn/lessons';
    }
    return GUIDE_ROUTES[id] || '/guides';
  }

  function mapNode(title, sub, to) {
    return '<button type="button" class="guide-map-node" data-act="guideMapJump" data-to="' + to + '">' +
      '<b>' + title + '</b><em>' + sub + '</em>' +
    '</button>';
  }

  function guideMapHtml() {
    var groups = [
      { code: '01', nodes: [mapNode('五十音', '(平片同步)', '/learn')] },
      { code: '02', nodes: [mapNode('单词', '(拼词/快刷)', '/learn/words')] },
      {
        code: '03',
        nodes: [
          mapNode('汉字', '(出自已学词)', '/kanji'),
          mapNode('系统课', '(30课)', '/learn/lessons')
        ]
      },
      {
        code: '04',
        nodes: [
          mapNode('语法刷题', '(指定/随机)', '/practice'),
          mapNode('错题清零', '(答对即毕业)', '/me/wrong')
        ]
      },
      {
        code: '05',
        nodes: [
          mapNode('遗忘巩固', '(三关全过)', '/review'),
          mapNode('积累总账本', '(五维总账)', '/me')
        ]
      }
    ];

    var flow = groups.map(function (grp) {
      var nodes = grp.nodes.map(function (node, index) {
        return (index ? '<span class="guide-map-amp" aria-hidden="true">&amp;</span>' : '') + node;
      }).join('');
      return '<div class="guide-map-stage">' +
        '<span class="guide-map-code">' + grp.code + '</span>' + nodes +
      '</div>';
    }).join('<span class="guide-map-arrow" aria-hidden="true">➔</span>');

    return '<section class="guide-map" aria-label="全站积累与联动地图">' +
      '<div class="guide-map-head"><b>全站积累与联动地图</b><span>点击节点直达</span></div>' +
      '<div class="guide-map-flow">' + flow + '</div>' +
      '<button type="button" class="guide-map-node guide-map-side" data-act="guideMapJump" data-to="/lab">' +
        '<b>+ 自写朗读</b><em>随时查词补录</em>' +
      '</button>' +
    '</section>';
  }

  function guidesScreen() {
    ensureStyles();
    var rows = GUIDES.map(function (g) {
      var done = isGuideDone(g.id);
      var firstTitle = g.steps[0] ? g.steps[0].title : '';
      return '<div class="guide-row" data-guide-id="' + YQ.esc(g.id) + '">' +
        '<div class="gr-code">' + YQ.esc(g.code) + '</div>' +
        '<div class="gr-main">' +
          '<div class="gr-top"><b>' + YQ.esc(g.name) + '</b>' +
            '<span class="badge' + (done ? ' src-jlpt' : '') + '">' + (done ? '已读' : '未读') + '</span></div>' +
          '<div class="gr-desc">' + g.steps.length + ' 步 · ' + YQ.esc(firstTitle) +
            (g.micro ? ' · 动作型微引导' : '') + '</div>' +
        '</div>' +
        '<button type="button" class="btn ghost xs guide-open-btn" data-act="replayGuide" data-id="' +
          YQ.esc(g.id) + '" data-to="' + YQ.esc(guideRoute(g.id)) + '">去看看并开启引导 →</button>' +
      '</div>';
    }).join('');

    return '<div class="pad guides-screen">' +
      '<header class="page-head">' +
        '<div><h1>功能引导</h1><p>' + GUIDES.length + ' 个功能 · 逐站点亮你的学习地图</p></div>' +
        '<button type="button" class="btn ghost xs" data-act="resetGuides">重置全部引导</button>' +
      '</header>' +
      guideMapHtml() +
      '<div class="guide-list">' + rows + '</div>' +
    '</div>';
  }

  YQ.route('/guides', guidesScreen);
  YQ.action('openPageGuide', function () {
    var cur = YQ.current ? YQ.current().name : '/home';
    var id = guideIdForRoute(cur);
    if (id) open(id, true); else YQ.go('/guides');
  });
  YQ.action('guideMapJump', function (el) {
    var to = el.getAttribute('data-to');
    if (!to) return;
    close(false);
    YQ.haptic(6);
    YQ.go(to);
  });
  YQ.action('replayGuide', function (el) {
    var id = el.getAttribute('data-id');
    var to = el.getAttribute('data-to');
    if (!id) return;
    var curId = YQ.current ? guideIdForRoute(YQ.current().name) : null;
    if (to && curId !== id) {
      close(false);
      YQ.go(to);
      setTimeout(function () { open(id, true); }, 360);
    } else {
      open(id, true);
    }
  });
  YQ.action('guideNext', nextStep);
  YQ.action('guidePrev', prevStep);
  YQ.action('guideSkip', function () { close(true); });
  YQ.action('resetGuides', function () {
    close(false);
    resetAll();
    YQ.toast('已重置全部引导');
    YQ.render();
  });

  document.addEventListener('keydown', function (event) {
    if (!activeGuide) return;
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); nextStep(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); prevStep(); }
  });

  if (typeof YQ.reset === 'function') {
    var origReset = YQ.reset;
    YQ.reset = function () { resetAll(); return origReset.apply(this, arguments); };
  }

  global.YQ_GUIDE = {
    GUIDES: GUIDES,
    MICRO_GUIDES: MICRO_GUIDES,
    open: open,
    start: open,
    close: close,
    isOpen: isOpen,
    maybeAutoShow: maybeAutoShow,
    maybeAutoShowDrill: maybeAutoShowDrill,
    hasUnseen: hasUnseen,
    isGuideDone: isGuideDone,
    markGuideDone: markGuideDone,
    guideIdForRoute: guideIdForRoute,
    resetAll: resetAll
  };
})(window);