/* YakiQuiz — interactive kana drills: dual-script sync, 60s sprint, minimal pairs, weak focus.
   One self-contained module: stats, hero summary, mode bar, detail aid, route + drill UIs. */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  if (!YQ) return;

  var STATS_KEY = 'yq_kana_stats_v1';
  var SPRINT_MS = 60 * 1000;
  var SESSION_LEN = 12;
  var DOCK_HTML =
    '<div class="hg-thumb-dock" id="kdr-dock" role="region" aria-label="单手操作区">' +
      '<div class="htd-inner" id="kdr-dock-inner">' +
        '<div class="htd-tools" id="kdr-dock-tools">' +
          '<button type="button" class="htd-tool" data-act="kdReplay">' + speakerIcon() + '<span>重听</span></button>' +
          '<button type="button" class="htd-tool" data-act="kdSlow">' + slowIcon() + '<span>0.72× 慢速</span></button>' +
        '</div>' +
        '<button type="button" class="htd-primary" id="kdr-dock-next" data-act="kdNext" hidden>下一题 →</button>' +
      '</div>' +
    '</div>';

  var SCRIPT_HIRA = 'hira';
  var SCRIPT_KATA = 'kata';
  var KATA_RANGE = /^[\u30A0-\u30FF]/;
  var KANA_ONLY = /[ぁ-ゖァ-ヺー]/;

  var TYPE_LABEL = {
    'listen-hira': '听音选平假名',
    'listen-kata': '听音选片假名',
    'hira-to-kata': '平假名 → 片假名',
    'kata-to-hira': '片假名 → 平假名'
  };

  var CATS = [
    { id: 'all', label: '全部' },
    { id: 'voiced', label: '清浊' },
    { id: 'long', label: '长短音' },
    { id: 'sokuon', label: '促音' },
    { id: 'yoon', label: '拗音' },
    { id: 'nasal', label: '拨音' }
  ];

  var CAT_LABEL = {
    voiced: '清浊',
    long: '长短音',
    sokuon: '促音',
    yoon: '拗音',
    nasal: '拨音'
  };

  var SPRINT_PREF_KEY = 'yq_kana_sprint_script_v1';

  // -------------------------------------------------------------------------
  // tiny helpers
  // -------------------------------------------------------------------------
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function sfxCorrect(combo) {
    if (global.YQ_SFX && global.YQ_SFX.correct) {
      try { global.YQ_SFX.correct(combo); } catch (e) { /* audio never blocks */ }
    }
  }

  function sfxWrong() {
    if (global.YQ_SFX && global.YQ_SFX.wrong) {
      try { global.YQ_SFX.wrong(); } catch (e) { /* audio never blocks */ }
    }
  }

  function sfxVictory() {
    if (global.YQ_SFX && global.YQ_SFX.victory) {
      try { global.YQ_SFX.victory(); } catch (e) { /* audio never blocks */ }
    }
  }

  function esc(s) {
    if (YQ && typeof YQ.esc === 'function') return YQ.esc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shuffle(arr) {
    if (YQ && typeof YQ.shuffle === 'function') return YQ.shuffle(arr);
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function sample(arr, n) {
    if (YQ && typeof YQ.sample === 'function') return YQ.sample(arr, n);
    return shuffle(arr).slice(0, n);
  }

  function byId(id) {
    return global.document ? global.document.getElementById(id) : null;
  }

  function closestEl(el, selector) {
    while (el && el !== global.document) {
      var hit = false;
      if (el.matches) hit = el.matches(selector);
      else if (el.msMatchesSelector) hit = el.msMatchesSelector(selector);
      else if (el.webkitMatchesSelector) hit = el.webkitMatchesSelector(selector);
      if (hit) return el;
      el = el.parentNode;
    }
    return null;
  }

  function setText(id, value) {
    var el = byId(id);
    if (el) el.textContent = String(value);
  }

  function setHtml(id, html) {
    var el = byId(id);
    if (el) el.innerHTML = html;
  }

  function toast(msg) {
    if (YQ && typeof YQ.toast === 'function') YQ.toast(msg);
  }

  function haptic(ms) {
    if (YQ && typeof YQ.haptic === 'function') {
      try { YQ.haptic(ms || 10); } catch (e) {}
    }
  }

  function speakerIcon() {
    if (YQ && typeof YQ.speakerIcon === 'function') {
      try { return YQ.speakerIcon(); } catch (e) {}
    }
    // Crisp monochrome fallback (no cartoon emoji): a pixel speaker whose
    // waves reuse the shared .spk-w speaking animation.
    return '<svg class="px-spk" viewBox="0 0 128 110" aria-hidden="true" focusable="false" shape-rendering="crispEdges">' +
      '<path class="spk-body" d="M10,40h22l28,-24v78l-28,-24h-22z"/>' +
      '<path class="spk-w spk-w1" d="M70,42h6v26h-6z"/>' +
      '<path class="spk-w spk-w2" d="M84,32h6v46h-6z"/>' +
      '<path class="spk-w spk-w3" d="M98,22h6v66h-6z"/>' +
      '</svg>';
  }

  // Crisp monochrome "slow" icon (a clock) replacing the cartoon 🐢. Uses
  // YQ.slowIcon() when the host provides one, otherwise an inline SVG that
  // inherits currentColor so it stays monochrome in every theme.
  function slowIcon() {
    if (YQ && typeof YQ.slowIcon === 'function') {
      try { return YQ.slowIcon(); } catch (e) {}
    }
    return '<svg class="px-slow" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5l3.2 2"/></svg>';
  }

  var SINGLE_MORA_SMALL = 'ゃゅょぁぃぅぇぉャュョァィゥェォ';

  // A single kana (or one yoon mora such as きゃ) is the only thing that may
  // travel through AquesTalk's crisp isKana path. Anything longer is a word.
  function singleMora(text) {
    var value = String(text == null ? '' : text).trim();
    if (!value) return '';
    if (value.length === 1) return KANA_ONLY.test(value) ? value : '';
    if (value.length === 2 &&
        SINGLE_MORA_SMALL.indexOf(value.charAt(1)) >= 0 &&
        KANA_ONLY.test(value.charAt(0))) {
      return value;
    }
    return '';
  }

  function say(text, opts) {
    var value = String(text == null ? '' : text);
    if (!value || !YQ || typeof YQ.speak !== 'function') return;
    opts = opts || {};
    if (opts.isKana) {
      // Never concatenate two kana (あお) or mix scripts (あア) into one
      // utterance: drop anything that is not a single teachable mora.
      var mora = singleMora(value);
      if (!mora) return;
      value = mora;
      opts.reading = '';
    }
    try { YQ.speak(value, opts); } catch (e) {}
  }

  function sayKana(text, opts) {
    var mora = singleMora(text);
    if (!mora) return;
    opts = opts || {};
    opts.isKana = true;
    opts.reading = '';
    say(mora, opts);
  }

  function sayWord(text, opts) {
    var value = String(text == null ? '' : text).trim();
    if (!value) return;
    opts = opts || {};
    opts.isJa = true;
    opts.isKana = false;
    if (!opts.reading) opts.reading = value;
    say(value, opts);
  }

  function sayQueue(list, opts) {
    if (!list || !list.length) return;
    if (YQ && typeof YQ.speakQueue === 'function') {
      try { YQ.speakQueue(list, opts || {}); return; } catch (e) {}
    }
    say(list[0], opts);
    for (var i = 1; i < list.length; i++) {
      (function (text, delay) {
        setTimeout(function () { say(text, opts); }, delay);
      })(list[i], i * 900);
    }
  }

  function recordStudy(ok) {
    if (YQ && typeof YQ.recordStudy === 'function') {
      try { YQ.recordStudy(1, ok ? 1 : 0); } catch (e) {}
    }
  }

  function scrollToFeedback() {
    var el = byId('kdr-feedback');
    if (!el || !el.scrollIntoView) return;
    setTimeout(function () {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      catch (e) { try { el.scrollIntoView(false); } catch (e2) {} }
    }, 40);
  }

  function storage() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }

  function scriptOf(ch) {
    var s = String(ch == null ? '' : ch);
    if (!s) return SCRIPT_HIRA;
    return KATA_RANGE.test(s) ? SCRIPT_KATA : SCRIPT_HIRA;
  }

  function isKata(ch) { return scriptOf(ch) === SCRIPT_KATA; }

  function scriptLabel(script) {
    return script === SCRIPT_KATA ? '片假名' : '平假名';
  }

  // -------------------------------------------------------------------------
  // kana pair index (hiragana <-> katakana by the same sound)
  // -------------------------------------------------------------------------
  var CORE_HIRA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  var CORE_ROMAJI = ('a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ' +
    'ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa wo n').split(' ');

  var pairCache = null;
  var pairIndex = null;

  function kanaPairs() {
    if (pairCache) return pairCache;
    var out = [];
    var flat = global.YQ_KANA_FLAT;
    if (flat && flat.hira && flat.kata) {
      var hira = flat.hira, kata = flat.kata;
      var used = {};
      for (var i = 0; i < hira.length; i++) {
        var h = hira[i];
        if (!h || !h.k) continue;
        var k = kata[i];
        if (!k || k.r !== h.r || used[i]) {
          k = null;
          for (var j = 0; j < kata.length; j++) {
            if (!used[j] && kata[j] && kata[j].r === h.r) { k = kata[j]; used[j] = 1; break; }
          }
        } else {
          used[i] = 1;
        }
        if (k) {
          out.push({
            hira: h.k, kata: k.k, romaji: h.r,
            group: h.group, groupName: h.groupName, index: out.length
          });
        }
      }
    }
    if (!out.length) {
      for (var n = 0; n < CORE_HIRA.length; n++) {
        var ch = CORE_HIRA.charAt(n);
        out.push({
          hira: ch,
          kata: String.fromCharCode(ch.charCodeAt(0) + 0x60),
          romaji: CORE_ROMAJI[n] || '',
          group: 'seion',
          groupName: '清音',
          index: n
        });
      }
    }
    pairCache = out;
    return out;
  }

  function pairMaps() {
    if (pairIndex) return pairIndex;
    pairIndex = { hira: {}, kata: {} };
    kanaPairs().forEach(function (p) {
      pairIndex.hira[p.hira] = p;
      pairIndex.kata[p.kata] = p;
    });
    return pairIndex;
  }

  function pairForChar(ch) {
    var maps = pairMaps();
    return maps.hira[ch] || maps.kata[ch] || null;
  }

  function canonicalPair(pair) {
    if (!pair) return null;
    return {
      hira: pair.hira || pair.h || '',
      kata: pair.kata || pair.k || '',
      romaji: pair.romaji || pair.r || '',
      group: pair.group || '',
      groupName: pair.groupName || ''
    };
  }

  function scopePairs(allKana) {
    var out = [];
    var seen = {};
    function add(p) {
      if (!p || !p.hira || !p.kata) return;
      if (typeof p.hira !== 'string' || typeof p.kata !== 'string') return;
      var key = p.hira + '|' + p.kata;
      if (seen[key]) return;
      seen[key] = 1;
      out.push(p);
    }

    if (!allKana) return kanaPairs().slice();

    var list = allKana;
    if (!Array.isArray(list)) {
      if (list && Array.isArray(list.hira) && Array.isArray(list.kata)) {
        list = list.hira.concat(list.kata);
      } else if (list && (list.hira || list.kata || list.k || list.char)) {
        list = [list];
      } else {
        return kanaPairs().slice();
      }
    }

    list.forEach(function (item) {
      if (!item) return;
      if (typeof item === 'string') {
        add(pairForChar(item));
        return;
      }
      if (Array.isArray(item)) {
        var direct = item[0] && item[1]
          ? { hira: scriptOf(item[0]) === SCRIPT_KATA ? item[1] : item[0],
              kata: scriptOf(item[0]) === SCRIPT_KATA ? item[0] : item[1],
              romaji: item[2] || '' }
          : null;
        if (direct) add(direct); else add(pairForChar(item[0]));
        return;
      }
      if (item.hira || item.kata) {
        var h = item.hira || '';
        var k = item.kata || '';
        if (!h && k) { var pk = pairForChar(k); if (pk) h = pk.hira; }
        if (h && !k) { var ph = pairForChar(h); if (ph) k = ph.kata; }
        if (h && k) {
          add({ hira: h, kata: k, romaji: item.romaji || item.r || '',
                group: item.group || '', groupName: item.groupName || '' });
        }
        return;
      }
      var ch = item.k || item.char || item.kana || item.c;
      if (ch) add(pairForChar(ch));
    });

    return out.length ? out : kanaPairs().slice();
  }

  // -------------------------------------------------------------------------
  // kana aid fallback content (used when window.YQ_KANA_AID is absent/incomplete)
  // -------------------------------------------------------------------------
  var HIRA_ORIGIN = {
    'あ': '安（草书演变）', 'い': '以（草书演变）', 'う': '宇（草书演变）', 'え': '衣（草书演变）', 'お': '於（草书演变）',
    'か': '加（草书演变）', 'き': '幾（草书演变）', 'く': '久（草书演变）', 'け': '計（草书演变）', 'こ': '己（草书演变）',
    'さ': '左（草书演变）', 'し': '之（草书演变）', 'す': '寸（草书演变）', 'せ': '世（草书演变）', 'そ': '曾（草书演变）',
    'た': '太（草书演变）', 'ち': '知（草书演变）', 'つ': '川（草书演变）', 'て': '天（草书演变）', 'と': '止（草书演变）',
    'な': '奈（草书演变）', 'に': '仁（草书演变）', 'ぬ': '奴（草书演变）', 'ね': '祢（草书演变）', 'の': '乃（草书演变）',
    'は': '波（草书演变）', 'ひ': '比（草书演变）', 'ふ': '不（草书演变）', 'へ': '部（草书演变）', 'ほ': '保（草书演变）',
    'ま': '末（草书演变）', 'み': '美（草书演变）', 'む': '武（草书演变）', 'め': '女（草书演变）', 'も': '毛（草书演变）',
    'や': '也（草书演变）', 'ゆ': '由（草书演变）', 'よ': '与（草书演变）',
    'ら': '良（草书演变）', 'り': '利（草书演变）', 'る': '留（草书演变）', 'れ': '礼（草书演变）', 'ろ': '呂（草书演变）',
    'わ': '和（草书演变）', 'を': '遠（草书演变）', 'ん': '无（草书演变）'
  };

  var KATA_ORIGIN = {
    'ア': '阿（左偏旁演变）', 'イ': '伊（左偏旁演变）', 'ウ': '宇（宝盖头演变）', 'エ': '江（右偏旁演变）', 'オ': '於（方框演变）',
    'カ': '加（左偏旁演变）', 'キ': '幾（上部演变）', 'ク': '久（左上部演变）', 'ケ': '介（简化演变）', 'コ': '己（方框演变）',
    'サ': '散（左上演变）', 'シ': '之（草书演变）', 'ス': '須（右上演变）', 'セ': '世（简化演变）', 'ソ': '曾（上部演变）',
    'タ': '多（上半演变）', 'チ': '千（简化演变）', 'ツ': '川（三笔演变）', 'テ': '天（简化演变）', 'ト': '止（右上演变）',
    'ナ': '奈（上部演变）', 'ニ': '二（直接借用）', 'ヌ': '奴（右部演变）', 'ネ': '祢（示补旁演变）', 'ノ': '乃（一撇演变）',
    'ハ': '八（直接借用）', 'ヒ': '比（左部演变）', 'フ': '不（上部演变）', 'ヘ': '部（右部演变）', 'ホ': '保（木部演变）',
    'マ': '万（简化演变）', 'ミ': '三（三笔演变）', 'ム': '牟（上部演变）', 'メ': '女（交叉演变）', 'モ': '毛（简化演变）',
    'ヤ': '也（简化演变）', 'ユ': '由（方框演变）', 'ヨ': '与（三横演变）',
    'ラ': '良（上部演变）', 'リ': '利（右刀旁演变）', 'ル': '流（右下演变）', 'レ': '礼（右部演变）', 'ロ': '呂（方框演变）',
    'ワ': '和（右部演变）', 'ヲ': '乎（简化演变）', 'ン': '尓（简化演变）'
  };

  var HIRA_MNEMONIC = {
    'あ': '像「安」的草书，一个人戴斗笠张大口「啊」；口型最大。',
    'い': '像「以」的连笔，两笔并排站立，嘴角向两边拉开发 i。',
    'う': '像「宇」的草书，顶部一点像小屋顶，嘴唇微圆说 u。',
    'え': '像「衣」的草书，衣摆一折一捺，舌位靠前发 e。',
    'お': '像「於」的草书，一个大圈带一点，圆唇说 o。',
    'か': '像「加」的草书，左边用力一撇，右边一点是加号。',
    'き': '像「幾」的草书，两横一竖再弯钩，像钥匙开锁 ki。',
    'く': '像「久」的草书，一撇一捺张开嘴，像小于号。',
    'け': '像「計」的草书，左边言字旁简化成一竖。',
    'こ': '像「己」的草书，两道横弯，像滚动的轮子。',
    'さ': '像「左」的草书，一横一竖再一弯，像一把小伞。',
    'し': '像「之」的草书，一笔钩到底，像一根弯吸管。',
    'す': '像「寸」的草书，一横一竖带圈，像挂着的丝线。',
    'せ': '像「世」的草书，三笔交错，像世界的十字路口。',
    'そ': '像「曾」的草书，一撇一折像拉开的拉链。',
    'た': '像「太」的草书，左边一撇一竖，右边两点是太字的腿。',
    'ち': '像「知」的草书，一横一撇带弯钩，像小旗子。',
    'つ': '像「川」的草书，一笔圆弧像月牙，读 ci 不读 cu。',
    'て': '像「天」的草书，一横一弯，像伸出的手臂。',
    'と': '像「止」的草书，一撇一点，像停在枝头的小鸟。',
    'な': '像「奈」的草书，左上一点，右下打圈，像打结的绳。',
    'に': '像「仁」的草书，左边一竖，右边两横，像台阶。',
    'ぬ': '像「奴」的草书，一个大圈套小圈，像拧麻花。',
    'ね': '像「祢」的草书，一竖打圈再甩尾，像小猫卷尾巴。',
    'の': '像「乃」的草书，一笔螺旋，像蜗牛壳。',
    'は': '像「波」的草书，左边一竖，右边打圈，像水波。',
    'ひ': '像「比」的草书，一个大弯钩，像笑弯的嘴。',
    'ふ': '像「不」的草书，一点一撇再打圈，像喷泉。',
    'へ': '像「部」的右耳旁，一撇一捺像小山丘。',
    'ほ': '像「保」的草书，左边人旁，右边打圈，像保龄球。',
    'ま': '像「末」的草书，两横一竖再打圈，像缠绕的线。',
    'み': '像「美」的草书，一横一撇一弯，像水波荡漾。',
    'む': '像「武」的草书，一横一竖打圈，像牛的鼻子。',
    'め': '像「女」的草书，交叉一笔打圈，像眼睛 me。',
    'も': '像「毛」的草书，一竖两横再弯，像羽毛。',
    'や': '像「也」的草书，一横一撇一捺，像张开的树枝。',
    'ゆ': '像「由」的草书，方框里一竖，像温泉标志。',
    'よ': '像「与」的草书，一横一弯再一竖，像小椅子。',
    'ら': '像「良」的草书，一点一横再弯，像蹲着的人。',
    'り': '像「利」的右刀旁，两竖一撇，像并排的筷子。',
    'る': '像「留」的草书，一横一弯再打圈，像转圈的路。',
    'れ': '像「礼」的草书，一竖一弯再甩尾，像人伸手。',
    'ろ': '像「呂」的草书，一横一弯，像没有圈的路。',
    'わ': '像「和」的草书，一竖一弯再收尾，像圆滚滚的和服。',
    'を': '像「遠」的草书，一横一弯再一点，像走路的人。',
    'ん': '像「无」的草书，一笔波浪，像鼻音拖长的尾巴。'
  };

  var KATA_TRICK = {
    'ア': '像「阿」的左耳旁，横折一撇，开口像字母 A。',
    'イ': '像「伊」的单人旁，一撇一竖，站得笔直。',
    'ウ': '像「宇」的宝盖头，一点一横一撇，像小屋顶。',
    'エ': '像「江」的右半，三横一竖，像工字。',
    'オ': '像「於」的方框，一横一竖再一撇，像才字。',
    'カ': '像「加」的左半，一撇一横折，像一把刀。',
    'キ': '像「幾」的上部，两横一竖再一撇，像钥匙。',
    'ク': '像「久」的上半，一撇一横折；别和「ケ」搞混。',
    'ケ': '像「介」的简化，一撇一横一竖；比「ク」多一竖。',
    'コ': '像「己」的方框，两横一竖，像字母 C 的直角版。',
    'サ': '像「散」的左上，一横两竖再一撇，像草字头。',
    'シ': '三点水偏上，撇向下方；和「ツ」比，三点更横。',
    'ス': '像「須」的右上，一横撇一捺，像人伸腿。',
    'セ': '像「世」的简化，一横一竖一弯，像十字架。',
    'ソ': '一点一撇，开口朝下；和「ン」比，撇更竖直。',
    'タ': '像「多」的上半，一撇一横折再一点，像夕字。',
    'チ': '像「千」的简化，一撇一横一竖，像小旗杆。',
    'ツ': '三点偏上，撇向上方；和「シ」比，三点更竖。',
    'テ': '像「天」的简化，一横一横一竖钩，像天线。',
    'ト': '像「止」的右上，一竖一点，像树杈。',
    'ナ': '像「奈」的上部，一横一撇一竖，像十字。',
    'ニ': '就是「二」的两横，最短最好记。',
    'ヌ': '像「奴」的右部，一横折一撇，像又字。',
    'ネ': '像「祢」的示补旁，一点一横一竖，像衣架。',
    'ノ': '像「乃」的一撇，简单一斜，像撇出去的刀。',
    'ハ': '就是「八」的两撇，像张开的双腿。',
    'ヒ': '像「比」的左部，一竖一弯，像小钩子。',
    'フ': '像「不」的上部，一横一撇，像弯折的尺。',
    'ヘ': '像「部」的右耳旁，一撇一捺，像小山丘。',
    'ホ': '像「保」的木部，一横一竖一撇一捺，像小树。',
    'マ': '像「万」的简化，一横折一撇，像张开的剪刀。',
    'ミ': '三笔斜线，像三根并排的雨丝。',
    'ム': '像「牟」的上部，一撇一折再一点，像嘴巴。',
    'メ': '像「女」的交叉，一撇一捺，像字母 X。',
    'モ': '像「毛」的简化，两横一竖再一弯，像羽毛。',
    'ヤ': '像「也」的简化，一横一撇一竖，像树杈。',
    'ユ': '像「由」的方框，一横折一横，像字母 U。',
    'ヨ': '像「与」的三横，一竖串起三横，像 E。',
    'ラ': '像「良」的上部，一横一撇再一横，像小帽子。',
    'リ': '像「利」的右刀旁，两竖一撇，像并排的筷子。',
    'ル': '像「流」的右下，一撇一竖弯，像小路。',
    'レ': '像「礼」的右部，一竖一弯，像人伸腿。',
    'ロ': '像「呂」的方框，一个正方形，像开口的盒子。',
    'ワ': '像「和」的右部，一横折一弯，像张开的嘴。',
    'ヲ': '像「乎」的简化，一横一横折一撇，像小勺子。',
    'ン': '一点一撇，开口朝上；和「ソ」比，撇更平。'
  };

  var HIRA_CONF = {
    'あ': ['お', 'ぬ', 'め'], 'い': ['り', 'こ'], 'う': ['ら', 'つ'], 'え': ['ん', 'そ'], 'お': ['あ', 'む'],
    'か': ['が', 'こ'], 'き': ['さ', 'ち'], 'く': ['へ', 'し'], 'け': ['は', 'ほ'], 'こ': ['に', 'い'],
    'さ': ['き', 'ち'], 'し': ['つ', 'も'], 'す': ['む', 'ぬ'], 'せ': ['さ', 'な'], 'そ': ['ん', 'て'],
    'た': ['な', 'に'], 'ち': ['さ', 'て'], 'つ': ['し', 'う'], 'て': ['と', 'そ'], 'と': ['て', 'な'],
    'な': ['た', 'ね'], 'に': ['こ', 'み'], 'ぬ': ['め', 'あ'], 'ね': ['れ', 'わ'], 'の': ['め', 'ぬ'],
    'は': ['ほ', 'け'], 'ひ': ['り', 'い'], 'ふ': ['む', 'う'], 'へ': ['く', 'は'], 'ほ': ['は', 'ま'],
    'ま': ['も', 'あ'], 'み': ['こ', 'に'], 'む': ['す', 'ふ'], 'め': ['ぬ', 'あ'], 'も': ['ま', 'し'],
    'や': ['ゆ', 'よ'], 'ゆ': ['や', 'よ'], 'よ': ['や', 'ゆ'],
    'ら': ['う', 'ろ'], 'り': ['い', 'こ'], 'る': ['ろ', 'そ'], 'れ': ['ね', 'わ'], 'ろ': ['る', 'そ'],
    'わ': ['れ', 'ね'], 'を': ['あ', 'お'], 'ん': ['そ', 'え']
  };

  var KATA_CONF = {
    'ア': ['マ', 'オ', 'ヤ'], 'イ': ['リ', 'コ'], 'ウ': ['ワ', 'フ', 'ラ'], 'エ': ['ン', 'ヱ'], 'オ': ['ア', 'ム'],
    'カ': ['ガ', 'コ'], 'キ': ['サ', 'チ'], 'ク': ['ケ', 'タ', 'ヌ'], 'ケ': ['ク', 'ハ'], 'コ': ['ユ', 'ヨ', 'ニ'],
    'サ': ['キ', 'チ'], 'シ': ['ツ', 'ソ', 'ン'], 'ス': ['ヌ', 'ム'], 'セ': ['サ', 'ナ'], 'ソ': ['ン', 'シ', 'ツ'],
    'タ': ['ク', 'ナ', 'ニ'], 'チ': ['サ', 'テ'], 'ツ': ['シ', 'ソ', 'ン'], 'テ': ['ト', 'ソ'], 'ト': ['テ', 'ナ'],
    'ナ': ['メ', 'ノ', 'タ'], 'ニ': ['コ', 'イ'], 'ヌ': ['ス', 'ク'], 'ネ': ['レ', 'ワ'], 'ノ': ['メ', 'ナ'],
    'ハ': ['ホ', 'ケ'], 'ヒ': ['リ', 'イ'], 'フ': ['ウ', 'ラ'], 'ヘ': ['ク', 'ハ'], 'ホ': ['ハ', 'マ'],
    'マ': ['ア', 'ム'], 'ミ': ['コ', 'ニ'], 'ム': ['ス', 'マ'], 'メ': ['ヌ', 'ナ'], 'モ': ['マ', 'シ'],
    'ヤ': ['ア', 'マ'], 'ユ': ['コ', 'ヨ'], 'ヨ': ['ユ', 'コ'],
    'ラ': ['ウ', 'ロ'], 'リ': ['イ', 'ヒ'], 'ル': ['ロ', 'ソ'], 'レ': ['ネ', 'ワ'], 'ロ': ['ル', 'ラ'],
    'ワ': ['ウ', 'レ', 'ネ'], 'ヲ': ['オ', 'ア'], 'ン': ['ソ', 'シ', 'ツ']
  };

  var VOICED_BASE = {
    'が': 'か', 'ぎ': 'き', 'ぐ': 'く', 'げ': 'け', 'ご': 'こ',
    'ざ': 'さ', 'じ': 'し', 'ず': 'す', 'ぜ': 'せ', 'ぞ': 'そ',
    'だ': 'た', 'ぢ': 'ち', 'づ': 'つ', 'で': 'て', 'ど': 'と',
    'ば': 'は', 'び': 'ひ', 'ぶ': 'ふ', 'べ': 'へ', 'ぼ': 'ほ',
    'ぱ': 'は', 'ぴ': 'ひ', 'ぷ': 'ふ', 'ぺ': 'へ', 'ぽ': 'ほ',
    'ガ': 'カ', 'ギ': 'キ', 'グ': 'ク', 'ゲ': 'ケ', 'ゴ': 'コ',
    'ザ': 'サ', 'ジ': 'シ', 'ズ': 'ス', 'ゼ': 'セ', 'ゾ': 'ソ',
    'ダ': 'タ', 'ヂ': 'チ', 'ヅ': 'ツ', 'デ': 'テ', 'ド': 'ト',
    'バ': 'ハ', 'ビ': 'ヒ', 'ブ': 'フ', 'ベ': 'ヘ', 'ボ': 'ホ',
    'パ': 'ハ', 'ピ': 'ヒ', 'プ': 'フ', 'ペ': 'ヘ', 'ポ': 'ホ',
    'ゔ': 'う', 'ヴ': 'ウ'
  };

  var HANDAKU = {
    'ぱ': 1, 'ぴ': 1, 'ぷ': 1, 'ぺ': 1, 'ぽ': 1,
    'パ': 1, 'ピ': 1, 'プ': 1, 'ペ': 1, 'ポ': 1
  };

  var SMALL_ORIGIN = {
    'っ': '促音符号（「つ」缩小）', 'ゃ': '「や」缩小', 'ゅ': '「ゆ」缩小', 'ょ': '「よ」缩小',
    'ぁ': '「あ」缩小', 'ぃ': '「い」缩小', 'ぅ': '「う」缩小', 'ぇ': '「え」缩小', 'ぉ': '「お」缩小',
    'ッ': '促音符号（「ツ」缩小）', 'ャ': '「ヤ」缩小', 'ュ': '「ユ」缩小', 'ョ': '「ヨ」缩小',
    'ァ': '「ア」缩小', 'ィ': '「イ」缩小', 'ゥ': '「ウ」缩小', 'ェ': '「エ」缩小', 'ォ': '「オ」缩小'
  };

  var SPECIAL_ROMAJI = {
    'っ': 'tsu', 'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
    'ッ': 'tsu', 'ャ': 'ya', 'ュ': 'yu', 'ョ': 'yo',
    'ァ': 'a', 'ィ': 'i', 'ゥ': 'u', 'ェ': 'e', 'ォ': 'o',
    'ゔ': 'vu', 'ヴ': 'vu', 'を': 'o', 'ヲ': 'o'
  };

  var TIP_BY_VOWEL = {
    a: '口型自然张大，舌位低平，短促清晰，不要拖腔。',
    i: '嘴角向两边展开，舌面前部抬高，声音短而亮。',
    u: '嘴唇微圆但不向前突出，舌位靠后，声音轻短。',
    e: '舌位靠前，嘴角稍向两边，像轻轻说「诶」。',
    o: '嘴唇收圆，舌位靠后，声音饱满但不拖长。'
  };

  function pickOrigin(ch, script) {
    if (SMALL_ORIGIN[ch]) return SMALL_ORIGIN[ch];
    var map = script === SCRIPT_KATA ? KATA_ORIGIN : HIRA_ORIGIN;
    return map[ch] || '字形由汉字草书或偏旁简化而来';
  }

  function fallbackOrigin(ch, script) {
    if (SMALL_ORIGIN[ch]) return SMALL_ORIGIN[ch];
    if (ch.length > 1) {
      var first = ch.charAt(0);
      var rest = ch.slice(1);
      return fallbackOrigin(first, script) + ' ＋ ' + fallbackOrigin(rest, script);
    }
    var base = VOICED_BASE[ch];
    if (base) {
      var mark = HANDAKU[ch] ? '＋半浊点（゜）' : '＋浊点（゛）';
      return pickOrigin(base, script) + mark;
    }
    return pickOrigin(ch, script);
  }

  function fallbackRomaji(ch) {
    var p = pairForChar(ch);
    if (p && p.romaji) return p.romaji;
    if (SPECIAL_ROMAJI[ch]) return SPECIAL_ROMAJI[ch];
    var base = VOICED_BASE[ch];
    if (base) {
      var br = fallbackRomaji(base);
      if (br) {
        if (HANDAKU[ch]) return br.replace(/^[hk]/, 'p');
        return br.charAt(0) === 's' || br.charAt(0) === 't' || br.charAt(0) === 'h' || br.charAt(0) === 'k'
          ? br.charAt(0) + '゛' + br.slice(1)
          : br;
      }
    }
    var map = (global.YQ_ROMAJI && global.YQ_ROMAJI.map) || {};
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      if (map[keys[i]] === ch) return keys[i];
    }
    return '';
  }

  function fallbackMnemonic(ch, script, romaji) {
    var origin = fallbackOrigin(ch, script);
    if (script === SCRIPT_KATA && KATA_TRICK[ch]) return KATA_TRICK[ch];
    if (script === SCRIPT_HIRA && HIRA_MNEMONIC[ch]) {
      return HIRA_MNEMONIC[ch] + (romaji ? ' 读音 ' + romaji + '。' : '');
    }
    if (ch.length > 1) {
      return '「' + ch + '」由「' + ch.charAt(0) + '」加上小写「' + ch.slice(1) +
        '」组成，两个音要黏成一拍读 ' + (romaji || '') + '。';
    }
    if (VOICED_BASE[ch]) {
      return '在「' + VOICED_BASE[ch] + '」旁加' + (HANDAKU[ch] ? '半浊点' : '浊点') +
        '，读 ' + (romaji || '') + '；发声时声带要振动。';
    }
    return '「' + ch + '」的字形来自「' + origin.replace(/（.*?）/g, '') +
      '」，先记形状再连读 ' + (romaji || '') + '。';
  }

  function fallbackTip(ch, script, romaji) {
    if (ch === 'ん' || ch === 'ン') return '拨音「ん」占一拍，用鼻音收住，舌根不要抵住上颚。';
    if (ch === 'っ' || ch === 'ッ') return '促音不单独发音：在前一个音后憋住一拍，再干脆放出下一个音。';
    if (ch === 'を' || ch === 'ヲ') return '读音与お相同，现代日语里只作宾格助词使用。';
    if (ch.length > 1) return '拗音只占一拍：小写的 ゃ/ゅ/ょ 要黏在前一个假名上，不能拆成两个音节。';
    if (HANDAKU[ch]) return '半浊音 p：双唇先闭合再放气，声带不振动，比ば行更轻。';
    if (VOICED_BASE[ch]) return '浊音要让声带先振动；和清音「' + VOICED_BASE[ch] + '」对比着听最清楚。';
    if (ch === 'し' || ch === 'シ') return '读作「xi」而不是中文「是」；嘴角略展，舌尖靠近上齿龈。';
    if (ch === 'ち' || ch === 'チ') return '读作「qi」而不是「吃」；舌尖先抵住上齿龈再放开。';
    if (ch === 'つ' || ch === 'ツ') return '读作「ci」而不是「粗」；舌尖抵住上齿龈，短促破擦。';
    if (ch === 'ふ' || ch === 'フ') return '双唇轻送气，不像中文「夫」那样咬唇；声音很轻。';
    if (/^r/.test(romaji || '')) return 'ら行不是卷舌音：舌尖轻弹上齿龈，像一下很轻的「啦」。';
    if (script === SCRIPT_KATA && /^(シ|ツ|ソ|ン)$/.test(ch)) {
      return '片假名方向要看清：シ/ツ 的三点偏上，ソ/ン 的一点一撇从右上落下。';
    }
    var vowel = (romaji || '').slice(-1);
    return TIP_BY_VOWEL[vowel] || '口型放松，短促清晰地发出这个音，不要拖长。';
  }

  function confusablesOf(ch, script) {
    var map = script === SCRIPT_KATA ? KATA_CONF : HIRA_CONF;
    var out = [];
    var seen = {};
    function add(c) {
      if (!c || c === ch || seen[c]) return;
      if (!KANA_ONLY.test(String(c))) return;
      seen[c] = 1;
      out.push(c);
    }
    (map[ch] || []).forEach(add);
    if (!out.length && VOICED_BASE[ch]) {
      add(VOICED_BASE[ch]);
      var p = pairForChar(ch);
      if (p) {
        kanaPairs().forEach(function (q) {
          if (out.length >= 3 || q === p) return;
          if (q.group && p.group && q.group === p.group && q.romaji.slice(-1) === p.romaji.slice(-1)) {
            add(q[script]);
          }
        });
      }
    }
    if (!out.length && ch.length > 1) {
      var first = ch.charAt(0);
      kanaPairs().forEach(function (q) {
        var v = q[script];
        if (out.length >= 4 || v === ch) return;
        if (v.charAt(0) === first) add(v);
      });
    }
    if (!out.length && SMALL_ORIGIN[ch]) {
      add(script === SCRIPT_KATA ? 'ツ' : 'つ');
    }
    return out.slice(0, 4);
  }

  function confChar(item) {
    if (!item) return '';
    if (typeof item === 'string') return item;
    return item.char || item.k || item.kana || item.c || '';
  }

  function externalAid(ch) {
    var aid = global.YQ_KANA_AID;
    var map = aid && aid.aids;
    if (!map) return null;
    if (map[ch]) return map[ch];
    if (map.hira && map.hira[ch]) return map.hira[ch];
    if (map.kata && map.kata[ch]) return map.kata[ch];
    return null;
  }

  function aidFor(ch) {
    var char = String(ch == null ? '' : ch);
    var script = scriptOf(char);
    var pair = pairForChar(char);
    var ext = externalAid(char) || {};
    var romaji = ext.romaji || (pair && pair.romaji) || fallbackRomaji(char);
    var origin = ext.origin || ext.etymology || ext.source || ext.src || fallbackOrigin(char, script);
    var mnemonic = ext.mnemonic || ext.memory || ext.story || ext.hint ||
      fallbackMnemonic(char, script, romaji);
    var tip = ext.tip || ext.pron || ext.pronunciation || ext.sound ||
      fallbackTip(char, script, romaji);
    var conf = [];
    var seen = {};
    function addConf(c) {
      var cc = confChar(c);
      if (!cc || cc === char || seen[cc]) return;
      seen[cc] = 1;
      conf.push(cc);
    }
    var rawConf = ext.confusables || ext.confuse || ext.similar || [];
    if (!Array.isArray(rawConf)) rawConf = [rawConf];
    rawConf.forEach(addConf);
    confusablesOf(char, script).forEach(addConf);
    return {
      char: char,
      script: script,
      romaji: romaji,
      origin: origin,
      mnemonic: mnemonic,
      tip: tip,
      confusables: conf.slice(0, 6)
    };
  }

  // -------------------------------------------------------------------------
  // stats
  // -------------------------------------------------------------------------
  var memoryStats = null;
  var memoryOnly = false;

  function blankStats() {
    return { bestSprint: 0, totalAnswered: 0, items: {} };
  }

  function sanitizeStats(raw) {
    var s = blankStats();
    if (!raw || typeof raw !== 'object') return s;
    s.bestSprint = Math.max(0, num(raw.bestSprint));
    var items = raw.items && typeof raw.items === 'object' ? raw.items : {};
    var sum = 0;
    Object.keys(items).forEach(function (ch) {
      var it = items[ch];
      if (!it || typeof it !== 'object') return;
      var ok = Math.max(0, num(it.ok));
      var wrong = Math.max(0, num(it.wrong));
      var stability = Math.max(0, num(it.stability));
      var dueTs = Math.max(0, num(it.dueTs));
      var lastTs = Math.max(0, num(it.lastTs));
      s.items[ch] = { ok: ok, wrong: wrong, stability: stability, dueTs: dueTs, lastTs: lastTs };
      sum += ok + wrong;
    });
    s.totalAnswered = Math.max(0, num(raw.totalAnswered));
    if (!s.totalAnswered && sum) s.totalAnswered = sum;
    return s;
  }

  function getStats() {
    var raw = null;
    var store = storage();
    if (store) {
      try {
        raw = store.getItem(STATS_KEY);
      } catch (e) {
        memoryOnly = true;
      }
    } else {
      memoryOnly = true;
    }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return sanitizeStats(parsed);
      } catch (e) {
        // Corrupt payload: fall through to the in-memory mirror.
      }
    }
    if (memoryOnly && memoryStats) return memoryStats;
    memoryStats = blankStats();
    return memoryStats;
  }

  function saveStats(stats) {
    memoryStats = stats;
    var store = storage();
    if (!store) {
      memoryOnly = true;
      return;
    }
    try {
      store.setItem(STATS_KEY, JSON.stringify(stats));
      memoryOnly = false;
    } catch (e) {
      memoryOnly = true;
    }
  }

  function itemOf(stats, ch) {
    return stats && stats.items ? stats.items[ch] || null : null;
  }

  function markedMastered(ch) {
    var script = scriptOf(ch);
    var sources = [];
    if (YQ && YQ.store && typeof YQ.store === 'object') sources.push(YQ.store);
    if (YQ && YQ.state && typeof YQ.state === 'object') sources.push(YQ.state);
    for (var i = 0; i < sources.length; i++) {
      var src = sources[i];
      if (!src.kana || !src.kana.mastered) continue;
      var m = src.kana.mastered;
      if (m[script + ':' + ch] || m[ch]) return true;
    }
    return false;
  }

  function masteryFromStats(stats, ch) {
    if (!ch) return 0;
    if (markedMastered(ch)) return 3;
    var it = itemOf(stats, ch);
    if (!it) return 0;
    var ok = num(it.ok), wrong = num(it.wrong), total = ok + wrong;
    if (!total) return 0;
    if (ok < 2) return 1;
    if (ok >= 4 && ok / total >= 0.8) return 3;
    if (ok >= 2 && ok / total >= 0.6) return 2;
    return 1;
  }

  function masteryLevel(ch) {
    return masteryFromStats(getStats(), ch);
  }

  // Every unique hiragana/katakana the learner has actually started (level >= 1).
  // YQ.Progress consumes this to unlock real words built from known kana.
  function getLearnedChars() {
    var stats = getStats();
    var seen = {};
    var out = [];
    function add(ch) {
      if (!ch || typeof ch !== 'string') return;
      if (seen[ch]) return;
      if (!KANA_ONLY.test(ch)) return;
      if (masteryFromStats(stats, ch) < 1) return;
      seen[ch] = 1;
      out.push(ch);
    }
    kanaPairs().forEach(function (p) {
      if (!p) return;
      add(p.hira);
      add(p.kata);
    });
    Object.keys(stats.items || {}).forEach(add);
    return out;
  }

  function weakFromStats(stats, ch) {
    var it = itemOf(stats, ch);
    if (!it) return false;
    var ok = num(it.ok), wrong = num(it.wrong), total = ok + wrong;
    if (!total) return false;
    if (wrong >= 2 && wrong >= ok) return true;
    return total >= 3 && ok / total < 0.6;
  }

  function isWeak(ch) {
    return weakFromStats(getStats(), ch);
  }

  function dueFromStats(stats, ch) {
    var it = itemOf(stats, ch);
    return !!(it && it.dueTs && it.dueTs <= Date.now());
  }

  function dueAt(stability, ok) {
    var now = Date.now();
    if (!ok) return now + 5 * 60 * 1000;
    var steps = [0, 10 * 60 * 1000, 8 * 60 * 60 * 1000, 24 * 60 * 60 * 1000,
      3 * 24 * 60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000, 14 * 24 * 60 * 60 * 1000];
    var idx = Math.max(0, Math.min(steps.length - 1, stability));
    return now + steps[idx];
  }

  function recordResult(ch, isOk) {
    var char = String(ch == null ? '' : ch);
    if (!char) return null;
    var stats = getStats();
    var it = stats.items[char];
    if (!it) it = { ok: 0, wrong: 0, stability: 0, dueTs: 0, lastTs: 0 };
    var prevOk = num(it.ok) || 0;
    var prevLv = masteryFromStats(stats, char);
    var ok = !!isOk;
    it.ok = num(it.ok) + (ok ? 1 : 0);
    it.wrong = num(it.wrong) + (ok ? 0 : 1);
    it.stability = ok ? Math.min(6, num(it.stability) + 1) : 0;
    it.lastTs = Date.now();
    it.dueTs = dueAt(it.stability, ok);
    stats.items[char] = it;
    stats.totalAnswered = num(stats.totalAnswered) + 1;
    saveStats(stats);

    var newLv = masteryFromStats(stats, char);
    if (ok && (prevOk === 0 || newLv > prevLv)) {
      if (YQ && YQ.Progress && typeof YQ.Progress.pulseGain === 'function') {
        try { YQ.Progress.pulseGain('kana', { char: char, level: newLv }); } catch (e) {}
      }
    }
    return it;
  }

  function dualDetail(allKana) {
    var stats = getStats();
    var pairs = scopePairs(allKana);
    var hCounts = [0, 0, 0, 0];
    var kCounts = [0, 0, 0, 0];
    var counts = [0, 0, 0, 0];
    var weakChars = {};
    var lag = 0;
    var hTotal = 0, kTotal = 0;

    pairs.forEach(function (p) {
      var h = masteryFromStats(stats, p.hira);
      var k = masteryFromStats(stats, p.kata);
      hCounts[h]++;
      kCounts[k]++;
      counts[h]++;
      counts[k]++;
      hTotal++;
      kTotal++;
      if (h > k) lag++;
      if (weakFromStats(stats, p.hira)) weakChars[p.hira] = 1;
      if (weakFromStats(stats, p.kata)) weakChars[p.kata] = 1;
    });

    var weakCount = Object.keys(weakChars).length;
    var progress = {
      hiraMastered: hCounts[3],
      kataMastered: kCounts[3],
      total: hTotal + kTotal,
      kataLagCount: lag,
      weakCount: weakCount
    };
    return {
      progress: progress,
      pairs: pairs,
      hCounts: hCounts,
      kCounts: kCounts,
      counts: counts,
      hiraTotal: hTotal,
      kataTotal: kTotal
    };
  }

  function getDualProgress(allKana) {
    return dualDetail(allKana).progress;
  }

  // -------------------------------------------------------------------------
  // minimal pairs (30 original fallback pairs, replaced by YQ_KANA_AID when present)
  // -------------------------------------------------------------------------
  var FALLBACK_MINIMAL_PAIRS = [
    { id: 'mp-01', cat: 'voiced',
      a: { ja: 'かき', hira: 'かき', romaji: 'kaki', zh: '柿子' },
      b: { ja: 'かぎ', hira: 'かぎ', romaji: 'kagi', zh: '钥匙' },
      tip: 'か 行清音声带不振动，が 行浊音要先让喉咙振动；把手放在喉头能感到差别。' },
    { id: 'mp-02', cat: 'voiced',
      a: { ja: 'さる', hira: 'さる', romaji: 'saru', zh: '猴子' },
      b: { ja: 'ざる', hira: 'ざる', romaji: 'zaru', zh: '竹篓' },
      tip: 'さ 像轻轻吹气，ざ 要先把声带打开；不要只把音量放大。' },
    { id: 'mp-03', cat: 'voiced',
      a: { ja: 'たい', hira: 'たい', romaji: 'tai', zh: '鲷鱼' },
      b: { ja: 'だい', hira: 'だい', romaji: 'dai', zh: '台、台座' },
      tip: 'た 的舌尖先抵住上齿龈再放气，だ 在同一位置先振动声带。' },
    { id: 'mp-04', cat: 'voiced',
      a: { ja: 'ふた', hira: 'ふた', romaji: 'futa', zh: '盖子' },
      b: { ja: 'ぶた', hira: 'ぶた', romaji: 'buta', zh: '猪' },
      tip: 'ふ 是轻送气的双唇音，ぶ 是双唇闭合后带振动的浊音。' },
    { id: 'mp-05', cat: 'voiced',
      a: { ja: 'はん', hira: 'はん', romaji: 'han', zh: '半' },
      b: { ja: 'ぱん', hira: 'ぱん', romaji: 'pan', zh: '面包' },
      tip: 'は 送气柔和，ぱ 是半浊音：双唇先闭紧再「啪」地放气。' },
    { id: 'mp-06', cat: 'voiced',
      a: { ja: 'しん', hira: 'しん', romaji: 'shin', zh: '心' },
      b: { ja: 'じん', hira: 'じん', romaji: 'jin', zh: '仁、人' },
      tip: 'し 不振动声带，じ 要振动；注意 じ 不是中文的「鸡」。' },

    { id: 'mp-07', cat: 'long',
      a: { ja: 'おばさん', hira: 'おばさん', romaji: 'obasan', zh: '阿姨、中年女性' },
      b: { ja: 'おばあさん', hira: 'おばあさん', romaji: 'obaasan', zh: '奶奶、老奶奶' },
      tip: '中间「あ」拉长一拍：おばさん 4 拍，おばあさん 5 拍，意思完全不同。' },
    { id: 'mp-08', cat: 'long',
      a: { ja: 'おじさん', hira: 'おじさん', romaji: 'ojisan', zh: '叔叔、中年男性' },
      b: { ja: 'おじいさん', hira: 'おじいさん', romaji: 'ojiisan', zh: '爷爷、老爷爷' },
      tip: '「じ」后有没有长音「い」是关键；长音要把前一拍拖满。' },
    { id: 'mp-09', cat: 'long',
      a: { ja: 'ゆき', hira: 'ゆき', romaji: 'yuki', zh: '雪' },
      b: { ja: 'ゆうき', hira: 'ゆうき', romaji: 'yuuki', zh: '勇气' },
      tip: 'ゆ 后接う形成长音，要拖长一拍；不要读成两个独立的音。' },
    { id: 'mp-10', cat: 'long',
      a: { ja: 'ここ', hira: 'ここ', romaji: 'koko', zh: '这里' },
      b: { ja: 'こうこう', hira: 'こうこう', romaji: 'koukou', zh: '高中' },
      tip: 'ここ 是两拍短音，こうこう 每段都有长音，共四拍。' },
    { id: 'mp-11', cat: 'long',
      a: { ja: 'とる', hira: 'とる', romaji: 'toru', zh: '拿、取' },
      b: { ja: 'とおる', hira: 'とおる', romaji: 'tooru', zh: '通过' },
      tip: 'とお 的长音把「お」拖一拍，听起来比 とる 多一拍。' },
    { id: 'mp-12', cat: 'long',
      a: { ja: 'へや', hira: 'へや', romaji: 'heya', zh: '房间' },
      b: { ja: 'へいや', hira: 'へいや', romaji: 'heiya', zh: '平野、平原' },
      tip: 'へ 后接い形成长音；へや 只有两拍。' },
    { id: 'mp-13', cat: 'long',
      a: { ja: 'ビル', hira: 'びる', romaji: 'biru', zh: '大楼' },
      b: { ja: 'ビール', hira: 'びーる', romaji: 'biiru', zh: '啤酒' },
      tip: '片假名长音用「ー」表示；ビル 2 拍，ビール 3 拍。' },

    { id: 'mp-14', cat: 'sokuon',
      a: { ja: 'きて', hira: 'きて', romaji: 'kite', zh: '来（て形）' },
      b: { ja: 'きって', hira: 'きって', romaji: 'kitte', zh: '邮票' },
      tip: '促音「っ」不发音，只在中间憋住一拍：き-て 对 き-っ-て。' },
    { id: 'mp-15', cat: 'sokuon',
      a: { ja: 'おと', hira: 'おと', romaji: 'oto', zh: '声音' },
      b: { ja: 'おっと', hira: 'おっと', romaji: 'otto', zh: '丈夫' },
      tip: '「っ」让声音停一拍再放出来，おっと 的停顿要干脆。' },
    { id: 'mp-16', cat: 'sokuon',
      a: { ja: 'さか', hira: 'さか', romaji: 'saka', zh: '坡' },
      b: { ja: 'さっか', hira: 'さっか', romaji: 'sakka', zh: '作家' },
      tip: 'さっか 中间有一拍促音停顿，别和 さか 的两拍混在一起。' },
    { id: 'mp-17', cat: 'sokuon',
      a: { ja: 'まち', hira: 'まち', romaji: 'machi', zh: '城镇' },
      b: { ja: 'まっち', hira: 'まっち', romaji: 'matchi', zh: '火柴' },
      tip: 'まっち 在「ま」后憋一拍；促音本身不读成「tsu」。' },
    { id: 'mp-18', cat: 'sokuon',
      a: { ja: 'ねこ', hira: 'ねこ', romaji: 'neko', zh: '猫' },
      b: { ja: 'ねっこ', hira: 'ねっこ', romaji: 'nekko', zh: '根、根子' },
      tip: 'ねっこ 的促音把两个音节隔开，听起来更短促。' },
    { id: 'mp-19', cat: 'sokuon',
      a: { ja: 'いき', hira: 'いき', romaji: 'iki', zh: '呼吸' },
      b: { ja: 'いっき', hira: 'いっき', romaji: 'ikki', zh: '一口气' },
      tip: 'いっき 中间停顿一拍，いき 则是平滑的两拍。' },
    { id: 'mp-20', cat: 'sokuon',
      a: { ja: 'かこ', hira: 'かこ', romaji: 'kako', zh: '过去' },
      b: { ja: 'かっこ', hira: 'かっこ', romaji: 'kakko', zh: '括号' },
      tip: 'かっこ 的促音让「か」和「こ」之间出现明显停顿。' },

    { id: 'mp-21', cat: 'yoon',
      a: { ja: 'びよういん', hira: 'びよういん', romaji: 'biyouin', zh: '美容院' },
      b: { ja: 'びょういん', hira: 'びょういん', romaji: 'byouin', zh: '医院' },
      tip: '「びよう」是三个音，小写「ょ」把「びょ」压成一拍，意思就变成医院。' },
    { id: 'mp-22', cat: 'yoon',
      a: { ja: 'じゆう', hira: 'じゆう', romaji: 'jiyuu', zh: '自由' },
      b: { ja: 'じゅう', hira: 'じゅう', romaji: 'juu', zh: '枪' },
      tip: 'じゆう 有三拍，じゅう 只有两拍；小写ゅ不能单独成拍。' },
    { id: 'mp-23', cat: 'yoon',
      a: { ja: 'きやく', hira: 'きやく', romaji: 'kiyaku', zh: '规约' },
      b: { ja: 'きゃく', hira: 'きゃく', romaji: 'kyaku', zh: '客人' },
      tip: 'きやく 的「き」和「や」分开，きゃく 的「きゃ」黏成一拍。' },
    { id: 'mp-24', cat: 'yoon',
      a: { ja: 'りよう', hira: 'りよう', romaji: 'riyou', zh: '利用' },
      b: { ja: 'りょう', hira: 'りょう', romaji: 'ryou', zh: '宿舍、寮' },
      tip: '小写「ょ」把「りょ」压成一拍；りよう 则保留三个音。' },
    { id: 'mp-25', cat: 'yoon',
      a: { ja: 'きよう', hira: 'きよう', romaji: 'kiyou', zh: '灵巧、机灵' },
      b: { ja: 'きょう', hira: 'きょう', romaji: 'kyou', zh: '今天' },
      tip: 'きよう 和 きょう 只差一个小写「ょ」，拍数却不同。' },

    { id: 'mp-26', cat: 'nasal',
      a: { ja: 'かん', hira: 'かん', romaji: 'kan', zh: '罐、感' },
      b: { ja: 'か', hira: 'か', romaji: 'ka', zh: '蚊子' },
      tip: '拨音「ん」占一拍，用鼻音收住；少了它就成了「か」。' },
    { id: 'mp-27', cat: 'nasal',
      a: { ja: 'ほん', hira: 'ほん', romaji: 'hon', zh: '书' },
      b: { ja: 'ほ', hira: 'ほ', romaji: 'ho', zh: '穗' },
      tip: 'ほん 的结尾要闭住鼻腔，ほ 则是干净的单音节。' },
    { id: 'mp-28', cat: 'nasal',
      a: { ja: 'せん', hira: 'せん', romaji: 'sen', zh: '千' },
      b: { ja: 'せ', hira: 'せ', romaji: 'se', zh: '背、脊' },
      tip: '「ん」不能吞掉：せん 有两拍，せ 只有一拍。' },
    { id: 'mp-29', cat: 'nasal',
      a: { ja: 'まん', hira: 'まん', romaji: 'man', zh: '万' },
      b: { ja: 'ま', hira: 'ま', romaji: 'ma', zh: '间' },
      tip: 'まん 末尾用鼻音收住，ま 则是张口就结束。' },
    { id: 'mp-30', cat: 'nasal',
      a: { ja: 'きん', hira: 'きん', romaji: 'kin', zh: '金' },
      b: { ja: 'き', hira: 'き', romaji: 'ki', zh: '树' },
      tip: 'きん 的拨音要占满一拍；き 不要拖出鼻音。' }
  ];

  function normalizeCat(cat) {
    var c = String(cat || '').toLowerCase();
    if (c === 'voiced' || c === 'daku' || c === 'dakuon' || c === 'seidaku' ||
      cat === '清浊' || cat === '清浊音') return 'voiced';
    if (c === 'long' || c === 'chouon' || c === 'choon' ||
      cat === '长短音' || cat === '長短音') return 'long';
    if (c === 'sokuon' || c === 'soku' || cat === '促音') return 'sokuon';
    if (c === 'yoon' || c === 'youon' || cat === '拗音') return 'yoon';
    if (c === 'nasal' || c === 'hatsuon' || cat === '拨音' || cat === '鼻音') return 'nasal';
    return c || 'voiced';
  }

  function diffTarget(a, b, side) {
    a = String(a || '');
    b = String(b || '');
    var n = Math.min(a.length, b.length);
    var p = 0;
    while (p < n && a.charAt(p) === b.charAt(p)) p++;
    var s = 0;
    while (s < (a.length - p) && s < (b.length - p) &&
      a.charAt(a.length - 1 - s) === b.charAt(b.length - 1 - s)) s++;
    var left = a.slice(p, a.length - s);
    var right = b.slice(p, b.length - s);
    var part = side === 'a' ? left : right;
    if (part) return part;
    return side === 'a' ? (a.charAt(p) || a) : (b.charAt(p) || b);
  }

  function normSide(side) {
    if (side == null) side = {};
    if (typeof side === 'string') side = { ja: side, hira: side, romaji: '', zh: '' };
    var ja = side.ja || side.word || side.w || side.hira || side.kana || side.k || '';
    var hira = side.hira || side.reading || side.kana || side.k || ja;
    var romaji = side.romaji || side.roman || side.r || '';
    var zh = side.zh || side.meaning || side.m || side.cn || '';
    var char = side.char || side.kana || side.k || '';
    return { ja: ja, hira: hira, romaji: romaji, zh: zh, char: char, raw: side };
  }

  function normalizePair(p) {
    if (!p) return null;
    var a = normSide(p.a);
    var b = normSide(p.b);
    if (!a.ja || !b.ja) return null;
    if (!a.char) a.char = diffTarget(a.hira, b.hira, 'a') || a.hira;
    if (!b.char) b.char = diffTarget(a.hira, b.hira, 'b') || b.hira;
    return {
      id: p.id || ('mp-' + Math.random().toString(36).slice(2, 8)),
      cat: normalizeCat(p.cat || p.category || p.type),
      a: a,
      b: b,
      tip: p.tip || p.note || '',
      ja: p.ja || '',
      raw: p
    };
  }

  var fallbackPairCache = null;

  function minimalPairs() {
    var ext = global.YQ_KANA_AID && global.YQ_KANA_AID.minimalPairs;
    var out = [];
    if (ext && ext.length) {
      ext.forEach(function (p) {
        var np = normalizePair(p);
        if (np) out.push(np);
      });
    }
    if (out.length) {
      var have = {};
      out.forEach(function (p) { have[p.cat] = 1; });
      if (!fallbackPairCache) {
        fallbackPairCache = [];
        FALLBACK_MINIMAL_PAIRS.forEach(function (p) {
          var np = normalizePair(p);
          if (np) fallbackPairCache.push(np);
        });
      }
      fallbackPairCache.forEach(function (p) {
        if (!have[p.cat]) out.push(p);
      });
      return out;
    }
    if (!fallbackPairCache) {
      fallbackPairCache = [];
      FALLBACK_MINIMAL_PAIRS.forEach(function (p) {
        var np = normalizePair(p);
        if (np) fallbackPairCache.push(np);
      });
    }
    return fallbackPairCache.slice();
  }

  // -------------------------------------------------------------------------
  // supplemental CSS (app.css already owns the shared .kana-hero / .sprint-*
  // / .mp-* / .hg-thumb-dock components; these only lay out the drill screens)
  // -------------------------------------------------------------------------
  var STYLE = [
    /* `clip` keeps .kdr-route from becoming a scroll container (the hidden
       fallback would), which is what lets the sticky .kdr-top pin itself to
       the viewport while the page itself scrolls. */
    '.kdr-route{min-height:100vh;min-height:100dvh;background:var(--bg);padding-bottom:108px;padding-bottom:calc(108px + env(safe-area-inset-bottom));overflow-x:hidden;overflow-x:clip;}',
    '.kdr-route.kdr-dock-tall{padding-bottom:172px;padding-bottom:calc(172px + env(safe-area-inset-bottom));}',
    '.kdr-route [hidden]{display:none!important;}',
    '.kdr-route.kdr-result-mode{padding-bottom:calc(20px + env(safe-area-inset-bottom));}',
    '.kdr-wrap{width:100%;max-width:640px;margin:0 auto;padding:12px 13px 26px;}',
    '.kdr-route .kdr-top{position: sticky; top: 0; z-index: 30; background: var(--bg); padding-top: calc(8px + env(safe-area-inset-top));}',
    '.kdr-back{flex:none;width:34px;height:34px;display:grid;place-items:center;padding:0;background:var(--card);border:1px solid var(--line-strong);color:var(--ink);font-size:calc(17px * var(--fz, 1));line-height:1;}',
    '.kdr-hud-title{min-width:0;line-height:1.15;}',
    '.kdr-hud-title b{display:block;font-size:calc(15px * var(--fz, 1));font-weight:700;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.kdr-hud-title small{display:block;margin-bottom:1px;font-family:var(--font-display);font-size:calc(9px * var(--fz, 1));font-weight:700;letter-spacing:.14em;color:var(--ink3);text-transform:uppercase;}',
    '.kdr-guide-btn{flex:none;padding:5px 10px;background:var(--card);border:1px solid var(--line-strong);color:var(--ink);font-size:calc(12.5px * var(--fz, 1));font-weight:700;letter-spacing:.04em;line-height:1.4;white-space:nowrap;}',
    '.kdr-guide-btn:active{background:var(--signal-tint);border-color:var(--signal-border);}',
    '.kdr-hud-stat{flex:none;text-align:right;line-height:1.05;}',
    '.kdr-hud-stat b{display:block;font-family:var(--font-display);font-size:calc(18px * var(--fz, 1));font-weight:700;letter-spacing:.02em;}',
    '.kdr-hud-stat span{display:block;margin-top:1px;font-size:calc(9px * var(--fz, 1));letter-spacing:.08em;color:var(--ink3);}',
    '.kdr-toolbar{width:100%;max-width:640px;margin:8px auto 0;padding:0 13px;}',
    '.kdr-toolbar .seg{margin:0;}',
    '.kdr-toolbar .seg-btn{padding:6px 3px;font-size:calc(10.5px * var(--fz, 1));}',
    '.kdr-timebar{height:3px;margin-top:7px;background:var(--track);overflow:hidden;}',
    '.kdr-timebar i{display:block;height:100%;width:100%;background:var(--signal);transition:width .1s linear;}',
    '.kdr-loading{padding:42px 12px;text-align:center;color:var(--ink3);font-size:calc(12px * var(--fz, 1));letter-spacing:.06em;}',
    '.kdr-loading b{display:block;margin-bottom:6px;font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.18em;color:var(--ink2);}',

    '.hg-thumb-dock{position:fixed;left:0;right:0;bottom:0;z-index:70;padding:8px 12px calc(18px + env(safe-area-inset-bottom));background:var(--bg);border-top:1px solid var(--line-strong);box-shadow:0 -10px 28px rgba(0,0,0,.16);}',
    '.htd-inner{display:flex;flex-direction:column;gap:8px;width:100%;max-width:640px;margin:0 auto;}',
    '.htd-tools{display:flex;gap:8px;width:100%;}',
    '.htd-tool{flex:1 1 0;display:flex;align-items:center;justify-content:center;gap:7px;min-height:46px;padding:7px 10px;background:var(--card);border:1px solid var(--line-strong);color:var(--ink);font-size:calc(13.5px * var(--fz, 1));font-weight:700;line-height:1.25;letter-spacing:.02em;}',
    '.htd-tool:active{background:var(--signal-tint);border-color:var(--signal-border);}',
    '.htd-tool .px-spk{flex:none;width:22px;height:19px;}',
    '.htd-primary{width:100%;min-height:52px;padding:12px 14px;background:#DCE846;border:1px solid #C4D000;color:#202500;font-size:calc(17px * var(--fz, 1));font-weight:800;line-height:1.25;letter-spacing:.02em;box-shadow:0 4px 0 #A7B400;}',
    '.htd-primary.ready{background:#DCE846;border-color:#C4D000;color:#202500;}',
    '.htd-primary.pending{background:var(--surface-soft);border:1px dashed var(--line-strong);color:var(--ink2);font-size:calc(14px * var(--fz, 1));font-weight:600;box-shadow:none;}',
    '.htd-primary.pending.half{border-color:var(--signal-border);color:var(--ink);}',
    '.htd-primary:active{transform:translateY(1px);box-shadow:0 2px 0 #A7B400;}',
    '.kdr-dock-next[hidden]{display:none!important;}',
    '.kdr-teach-cta.ready{background:#DCE846;border-color:#C4D000;color:#202500;}',
    '.kdr-teach-cta.pending{background:var(--surface-soft);border:1px dashed var(--line-strong);color:var(--ink2);font-weight:600;box-shadow:none;}',
    '.kdr-teach-cta.pending.half{border-color:var(--signal-border);color:var(--ink);}',

    '.kdr-hero-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;margin-top:8px;font-size:calc(10.5px * var(--fz, 1));color:var(--ink3);}',
    '.kdr-hero-foot b{color:var(--ink);font-family:var(--font-display);font-size:calc(13px * var(--fz, 1));}',
    '.kdr-legend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px;margin:6px 0 2px;font-size:calc(10px * var(--fz, 1));color:var(--ink2);}',
    '.kdr-legend span{display:flex;align-items:center;gap:5px;min-width:0;}',
    '.kdr-dot{display:inline-block;flex:none;width:7px;height:7px;background:var(--track);border:1px solid var(--line-strong);}',
    '.kdr-dot.kana-heat-0{background:var(--surface-2);}',
    '.kdr-dot.kana-heat-1{background:var(--signal-tint);}',
    '.kdr-dot.kana-heat-2{background:var(--signal-border);}',
    '.kdr-dot.kana-heat-3{background:var(--signal);}',
    '.kdr-lag-suggest{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin-top:9px;padding:8px 10px;text-align:left;background:var(--signal-tint);border:1px solid var(--signal-border);border-left:3px solid var(--signal);color:var(--ink);font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.02em;}',
    '.kdr-lag-suggest em{font-style:normal;font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.08em;color:var(--gold);white-space:nowrap;}',
    '.kdr-hero-cta{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin-top:10px;padding:11px 12px;background:var(--pink);border:1px solid var(--pink);color:var(--accent-ink);text-align:left;box-shadow:var(--pink-shadow);}',
    '.kdr-hero-cta b{display:block;font-size:calc(13.5px * var(--fz, 1));font-weight:700;letter-spacing:.03em;}',
    '.kdr-hero-cta small{display:block;margin-top:2px;font-family:var(--font-display);font-size:calc(9px * var(--fz, 1));letter-spacing:.14em;opacity:.72;}',
    '.kdr-hero-cta span{font-family:var(--font-display);font-size:calc(16px * var(--fz, 1));font-weight:700;}',
    '.kdr-bar-pct{margin-top:4px;font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));letter-spacing:.04em;color:var(--ink3);text-align:right;}',
    '.drill-mode-card .drill-mode-badge{position:static;top:auto;right:auto;display:inline-flex;align-items:center;align-self:flex-start;margin-bottom:6px;color:var(--card);font-size:calc(9.5px * var(--fz, 1));font-weight:700;letter-spacing:.1em;line-height:1.4;}',
    '.drill-mode-card b{padding-right:0;}',
    '.drill-mode-card.kdr-mode-sync{background:var(--signal-tint);border-top-color:var(--signal);}',
    '.drill-mode-card.kdr-mode-sync .drill-mode-badge{background:var(--signal);color:var(--signal-ink);}',

    '.kdr-aid-head{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;margin-bottom:9px;}',
    '.kdr-aid-title{font-size:calc(15px * var(--fz, 1));font-weight:700;letter-spacing:.03em;color:var(--ink);}',
    '.kdr-aid-romaji{font-family:var(--font-display);font-size:calc(19px * var(--fz, 1));font-weight:700;letter-spacing:.04em;color:var(--pink-d);}',
    '.kdr-detail-pair{margin-top:0;}',
    '.kdr-detail-pair .kdp-side{text-align:left;padding:10px 9px;}',
    '.kdr-detail-pair .kdp-side small{font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));letter-spacing:.08em;color:var(--ink3);}',
    '.kdr-detail-pair .kdp-side .kdr-side-line{margin:6px 0 0;font-size:calc(10px * var(--fz, 1));line-height:1.55;text-align:left;color:var(--ink2);}',
    '.kdr-side-label{display:inline-block;margin-right:4px;padding:0 3px;background:var(--surface-2);border:1px solid var(--line);font-family:var(--font-display);font-size:calc(8px * var(--fz, 1));font-weight:700;line-height:1.5;letter-spacing:.06em;color:var(--ink3);}',
    '.kdr-slow-row{margin-top:6px;}',
    '.kdr-slow-btn{padding:5px 7px!important;font-size:calc(9.5px * var(--fz, 1))!important;line-height:1.3;white-space:nowrap;}',
    '.kdr-conf-title{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:13px 0 0;font-size:calc(13.5px * var(--fz, 1));font-weight:700;letter-spacing:.03em;color:var(--ink);}',
    '.kdr-conf-title small{font-weight:400;font-size:calc(10px * var(--fz, 1));color:var(--ink3);}',
    '.kdr-compare-box{margin-top:10px;}',
    '.kdr-compare-box .kana-conf-compare{margin-top:0;}',
    '.kdr-cmp-side{padding:10px 8px!important;text-align:left!important;}',
    '.kdr-cmp-side .kdr-cmp-tag{display:inline-block;margin-bottom:3px;padding:1px 5px;background:var(--surface-2);border:1px solid var(--line);font-family:var(--font-display);font-size:calc(8px * var(--fz, 1));font-weight:700;line-height:1.5;letter-spacing:.08em;color:var(--ink3);}',
    '.kdr-cmp-side b{display:block;font-family:var(--font-jp);font-size:calc(30px * var(--fz, 1));font-weight:700;line-height:1.1;}',
    '.kdr-cmp-side small{display:block;margin-top:2px;font-family:var(--font-mono);font-size:calc(10px * var(--fz, 1));letter-spacing:.06em;color:var(--ink3);}',
    '.kdr-cmp-side .kdr-speak-inline{margin-top:5px;}',
    '.kdr-speak-inline{display:inline-flex;align-items:center;justify-content:center;min-width:32px;min-height:28px;padding:3px 7px;background:var(--card);border:1px solid var(--line-strong);color:var(--ink);font-size:calc(10px * var(--fz, 1));line-height:1;}',
    '.kdr-speak-inline .px-spk{width:17px;height:15px;}',
    '.kdr-script-mini{margin-left:3px;font-size:calc(8px * var(--fz, 1));font-weight:400;color:var(--ink3);}',

    '.kdr-retry-pill{display:flex;align-items:center;justify-content:space-between;gap:8px;height:24px;line-height:22px;margin:2px 0 7px;padding:0 9px;border:1px solid var(--line-strong);border-left:3px solid var(--signal);background:var(--signal-tint);color:var(--ink);font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.02em;white-space:nowrap;overflow:hidden;}',
    '.kdr-retry-pill span{font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.14em;color:var(--ink2);}',
    '.kdr-retry-pill b{font-weight:700;color:var(--ink);}',
    '.kdr-result-gate{margin-top:12px;padding:10px 11px;border:1px solid var(--signal-border);border-left:3px solid var(--signal);background:var(--signal-tint);color:var(--ink);font-size:calc(13.5px * var(--fz, 1));font-weight:700;line-height:1.45;}',
    '.kdr-result-gate small{display:block;margin-top:2px;font-size:calc(12px * var(--fz, 1));font-weight:500;color:var(--ink2);}',
    '.kdr-qmeta{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:1px 0 9px;}',
    '.kdr-qcount{flex:none;font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));font-weight:700;letter-spacing:.1em;color:var(--ink3);}',
    '.kdr-play{display:flex;flex-direction:column;padding-top:2px;}',
    '.kdr-play:not(.is-answered){min-height:calc(100vh - 168px);min-height:calc(100vh - 168px - env(safe-area-inset-top) - env(safe-area-inset-bottom));min-height:calc(100dvh - 168px - env(safe-area-inset-top) - env(safe-area-inset-bottom));}',
    '.kdr-prompt-zone{flex:1;display:flex;flex-direction:column;justify-content:center;padding: 22px 18px;}',
    '.kdr-play .kdr-choice-grid{margin-top:auto;padding-bottom:6px;scroll-margin-bottom:calc(160px + env(safe-area-inset-bottom));}',
    '.kdr-play.is-answered .kdr-choice-grid{min-height:58px;}',
    /* One flat prompt surface: a signal rule carries the hierarchy instead of
       another full border sitting inside the drill stage. */
    '.kdr-audio-box{padding:20px 14px 16px;margin-bottom:14px;text-align:center;background:transparent;border:0;border-top:2px solid var(--signal);}',
    '.kdr-audio-btn{width:76px;height:76px;display:inline-grid;place-items:center;padding:0;background:var(--signal-tint);border:1px solid var(--signal-border);color:var(--ink);}',
    '.kdr-audio-btn:active{background:var(--signal);color:var(--signal-ink);}',
    '.kdr-audio-btn .px-spk{width:40px;height:34px;}',
    '.kdr-audio-hint{margin-top:9px;font-size:calc(14px * var(--fz, 1));line-height:1.5;letter-spacing:.02em;color:var(--ink2);}',
    '.kdr-showbox{padding:18px 14px 14px;margin-bottom:14px;text-align:center;background:transparent;border:0;border-top:2px solid var(--signal);}',
    '.kdr-show-char{font-family:var(--font-jp);font-size:calc(56px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;line-height:1;letter-spacing:.02em;color:var(--ink);}',
    '.kdr-show-sub{margin-top:8px;font-size:calc(14px * var(--fz, 1));line-height:1.5;color:var(--ink2);letter-spacing:.02em;}',
    '.kdr-showbox .kdr-audio-btn{width:52px;height:52px;margin-top:8px;}',
    '.kdr-showbox .kdr-audio-btn .px-spk{width:28px;height:24px;}',
    '.kdr-choice{min-height:84px!important;font-size:calc(36px * clamp(0.92, var(--fz, 1), 1.08))!important;font-weight:700;}',
    '.kdr-route .kdr-choice,.kdr-route .mp-card{min-height: 54px;}',
    '.kdr-flash-msg{margin-top:10px;padding:9px 10px;background:var(--surface-soft);border:1px solid var(--line);font-size:calc(13.5px * var(--fz, 1));color:var(--ink2);text-align:center;}',
    '.kdr-flash-msg.good{border-color:var(--green-border);background:var(--green-bg);color:var(--green);font-weight:700;}',
    '.kdr-flash-msg.bad{border-color:var(--red-border);background:var(--red-bg);color:var(--red);font-weight:700;}',
    '.kdr-feedback{margin-top:14px;padding:11px 0 2px 12px;background:transparent;border:0;border-left:3px solid var(--ink);scroll-margin-bottom:calc(150px + env(safe-area-inset-bottom));}',
    '.kdr-feedback.good{border-left-color:var(--green);background:transparent;}',
    '.kdr-feedback.bad{border-left-color:var(--red);background:transparent;}',
    '.kdr-feedback .kana-dual-pair{border:0;background:transparent;}',
    '.kdr-feedback .kana-dual-pair .kdp-side{padding:8px 8px 8px 0;}',
    '.kdr-feedback .kana-dual-pair .kdp-arrow{padding:0 6px;background:transparent;border:0;}',
    '.kdr-feedback.sync,.kdr-feedback .kana-dual-pair.sync{box-shadow:none;}',
    '.kdr-feedback-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:calc(13.5px * var(--fz, 1));font-weight:700;letter-spacing:.03em;color:var(--ink);}',
    '.kdr-feedback-head span{font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.08em;color:var(--ink3);}',
    '.kdr-dual-badge{display:inline-flex;align-items:baseline;gap:6px;margin:7px 0 4px;padding:4px 8px;background:var(--card);border:1px solid var(--line-strong);font-family:var(--font-jp);font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.04em;color:var(--ink);}',
    '.kdr-dual-badge b{font-size:calc(16px * var(--fz, 1));line-height:1;}',
    '.kdr-dual-badge i{font-style:normal;color:var(--gold);}',
    '.kdr-dual-badge span{font-family:var(--font-mono);font-size:calc(10px * var(--fz, 1));font-weight:400;color:var(--ink3);}',
    '.kdr-feedback .kana-aid-row{padding:6px 0;font-size:calc(14px * var(--fz, 1));line-height:1.6;}',
    '.kdr-route .mp-tip{font-size:calc(13.5px * var(--fz, 1));line-height:1.65;}',
    '.kdr-route .kana-aid-row{font-size:calc(14px * var(--fz, 1));line-height:1.6;}',
    '.kdr-wrong-pair{margin-top:8px;}',
    '.kdr-wrong-pair .kdp-side b{font-size:calc(30px * var(--fz, 1));}',
    '.kdr-mp-pair .kdp-side b{font-size:calc(20px * var(--fz, 1));line-height:1.25;}',
    '.kdr-mp-pair .kdp-side p{font-size:calc(11px * var(--fz, 1));}',
    '.kdr-mp-pair .kdr-speak-inline{margin-top:6px;}',
    '.kdr-teach{padding:2px 0 4px;}',
    '.kdr-teach .kana-dual-pair.sync{margin-top:0;margin-bottom:6px;}',
    '.kdr-trace-host{margin:6px 0 7px;}',
    '.kdr-teach-actions{margin-top:6px;}',
    '.kdr-teach .mp-tip{margin-top:6px;line-height:1.6;}',
    '.kdr-teach-cta{width:100%;margin:0;}',
    '.kdr-skip-trace{display:block;width:100%;margin:5px 0 0;padding:5px;background:none;border:0;color:var(--ink3);font-size:calc(12px * var(--fz, 1));line-height:1.45;text-decoration:underline;text-underline-offset:2px;}',
    '.kdr-skip-trace[hidden]{display:none;}',

    '.kdr-result{padding:6px 0 10px;}',
    '.kdr-result-kicker{font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));font-weight:700;letter-spacing:.18em;color:var(--ink3);text-transform:uppercase;}',
    '.kdr-result-title{margin-top:3px;font-size:calc(21px * var(--fz, 1));font-weight:700;letter-spacing:.03em;color:var(--ink);}',
    '.kdr-result-score{margin:14px 0 4px;font-family:var(--font-display);font-size:clamp(64px,19vw,92px);font-weight:700;line-height:.9;letter-spacing:.01em;color:var(--ink);}',
    '.kdr-result-score small{font-size:calc(15px * var(--fz, 1));font-weight:600;color:var(--ink3);letter-spacing:.04em;}',
    '.kdr-result-sub{font-size:calc(11.5px * var(--fz, 1));color:var(--ink2);}',
    '.kdr-result-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:13px;}',
    '.kdr-result-stats > div{padding:9px 8px;background:var(--surface-soft);border:1px solid var(--line);text-align:center;}',
    '.kdr-result-stats b{display:block;font-family:var(--font-display);font-size:calc(19px * var(--fz, 1));font-weight:700;line-height:1.1;color:var(--ink);}',
    '.kdr-result-stats span{display:block;margin-top:3px;font-size:calc(9.5px * var(--fz, 1));letter-spacing:.06em;color:var(--ink3);}',
    '.kdr-pb{display:inline-block;margin-top:10px;padding:4px 9px;background:var(--signal);border:1px solid var(--signal-border);color:var(--signal-ink);font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.04em;}',
    '.kdr-missed{margin-top:15px;}',
    '.kdr-missed-list{margin-top:7px;border-top:1px solid var(--line);}',
    '.kdr-missed-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);}',
    '.kdr-missed-row .kdr-missed-char{flex:none;width:42px;font-family:var(--font-jp);font-size:calc(24px * var(--fz, 1));font-weight:700;line-height:1;color:var(--ink);}',
    '.kdr-missed-row .kdr-missed-meta{flex:1;min-width:0;font-size:calc(10.5px * var(--fz, 1));color:var(--ink3);letter-spacing:.04em;}',
    '.kdr-result-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;}',
    '.kdr-result-actions .btn{flex:1;min-width:120px;margin:0;}',

    '.kdr-pair-stage{padding-top:2px;}',
    '.kdr-pair-intro{margin:2px 0 11px;font-size:calc(13.5px * var(--fz, 1));color:var(--ink2);line-height:1.65;}',
    '.kdr-pair-intro b{color:var(--ink);}',
    '.kdr-pair-listen{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:10px;}',
    '.kdr-pair-listen .kdr-audio-btn{width:58px;height:58px;}',
    '.kdr-pair-listen .kdr-audio-btn .px-spk{width:30px;height:26px;}',
    '.kdr-pair-listen span{font-size:calc(13.5px * var(--fz, 1));color:var(--ink2);letter-spacing:.02em;}',
    '.kdr-pair-mora{font-family:var(--font-mono);font-size:calc(12px * var(--fz, 1));letter-spacing:.18em;color:var(--ink2);}',
    '.kdr-route .mp-card{min-height:54px;padding:16px 12px 14px;}',
    '.kdr-route .mp-card b{font-weight:700;}',
    '.kdr-route .mp-card small,.kdr-route .mp-card > span{color:var(--ink2);}',
    '.kdr-card-letter{display:inline-block;margin-right:5px;padding:1px 4px;background:var(--surface-2);border:1px solid var(--line);font-family:var(--font-display);font-size:calc(9px * var(--fz, 1));font-weight:700;line-height:1.5;letter-spacing:.06em;color:var(--ink3);vertical-align:middle;}',
    '.mp-card b .kdr-card-letter{font-size:calc(9px * var(--fz, 1));}',
    '.kdr-mp-pair + .mp-tip{margin-top:10px;margin-bottom:0;}',
    '.kdr-karaoke-wrap{margin-top:10px;}',
    '.kdr-karaoke-wrap .kara-box{font-size:clamp(16px,4.8vw,21px);line-height:1.9;}',
    '.kdr-pair-toggle{display:flex;align-items:center;gap:8px;margin-top:10px;}',

    '.kdr-mode-line{display:flex;align-items:center;justify-content:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--line);background:var(--surface-soft);font-size:calc(10px * var(--fz, 1));color:var(--ink3);letter-spacing:.04em;}',
    '.kdr-mode-line b{color:var(--ink);font-weight:700;}',
    '.kdr-empty{margin-top:12px;padding:16px 12px;border:1px dashed var(--line-strong);color:var(--ink3);font-size:calc(11.5px * var(--fz, 1));text-align:center;}',
    '.kdr-tip-line{margin-top:9px;padding:8px 10px;background:var(--signal-tint);border-left:2px solid var(--signal);color:var(--ink2);font-size:calc(11px * var(--fz, 1));line-height:1.6;}',

    /* Compact horizontal pair strip (teach screen): ~50px tall, two halves. */
    '.kdr-pair-strip{display:flex;align-items:stretch;margin:0 0 4px;background:var(--card);border:1px solid var(--line-strong);}',
    '.kps-side{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:7px;padding:8px;}',
    '.kps-char{flex:none;font-family:var(--font-jp);font-size:calc(32px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;line-height:1;color:var(--ink);}',
    '.kps-meta{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;}',
    '.kps-meta em{font-style:normal;font-family:var(--font-display);font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.04em;line-height:1.1;color:var(--pink-d);}',
    '.kps-meta small{display:block;font-size:calc(10px * var(--fz, 1));line-height:1.25;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.kps-speak{flex:none;min-width:30px;min-height:30px;padding:4px 6px;}',
    '.kps-speak .px-spk{width:16px;height:14px;}',
    '.kps-link{flex:none;display:flex;align-items:center;justify-content:center;width:22px;background:var(--surface-soft);border-left:1px solid var(--line);border-right:1px solid var(--line);color:var(--gold);font-size:calc(12px * var(--fz, 1));}',

    /* Collapsed-by-default mnemonic fold: one quiet 30px toggle row. */
    '.kdr-mnem-fold{margin:0 0 6px;border:1px solid var(--line);background:var(--surface-soft);}',
    '.kdr-mnem-fold>summary{list-style:none;display:flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 10px;cursor:pointer;font-size:calc(11px * var(--fz, 1));font-weight:700;letter-spacing:.04em;color:var(--ink2);-webkit-tap-highlight-color:transparent;}',
    '.kdr-mnem-fold>summary::-webkit-details-marker{display:none;}',
    '.kdr-mnem-fold>summary::marker{content:"";}',
    '.kdr-mnem-fold[open]>summary{color:var(--ink);border-bottom:1px solid var(--line);}',
    '.kdr-fold-caret{font-size:calc(10px * var(--fz, 1));transition:transform .15s ease;}',
    '.kdr-mnem-fold[open] .kdr-fold-caret{transform:rotate(180deg);}',
    '.kdr-mnem-body{max-height:150px;overflow-y:auto;padding:8px 10px;font-size:calc(11.5px * var(--fz, 1));line-height:1.55;color:var(--ink2);}',
    '.kdr-mnem-body p{margin:0 0 6px;}',
    '.kdr-mnem-body p:last-child{margin-bottom:0;}',
    '.kdr-mnem-tag{display:inline-block;margin-right:5px;padding:0 4px;background:var(--surface-2);border:1px solid var(--line);font-size:calc(9px * var(--fz, 1));font-weight:700;color:var(--ink3);}',
    '.kdr-mnem-tip{color:var(--ink3);font-size:calc(10.5px * var(--fz, 1));}',

    /* Crisp monochrome inline icons (speaker + slow clock), no cartoon emoji. */
    '.px-slow{display:inline-block;width:1.15em;height:1.15em;vertical-align:-0.22em;flex:none;color:inherit;pointer-events:none;}',
    '.kdr-slow-btn{display:inline-flex;align-items:center;gap:5px;}',
    '.kdr-slow-btn .px-slow{width:14px;height:14px;}',
    '.mp-replay-row .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;}',
    '.mp-replay-row .px-spk{width:16px;height:14px;}',
    '.mp-replay-row .px-slow{width:15px;height:15px;}',
    '.kdr-conf-title .px-spk{width:14px;height:12px;vertical-align:-2px;}',
    '#kdr-dock .htd-tool .px-slow{width:18px;height:18px;}',

    /* Tightened palm-safe dock: secondary row 40px, primary CTA 48px. */
    '#kdr-dock.hg-thumb-dock{padding:8px 14px calc(12px + env(safe-area-inset-bottom));}',
    '#kdr-dock .htd-inner{gap:6px;}',
    '#kdr-dock .htd-tool{min-height:40px;}',
    '#kdr-dock .htd-primary{min-height:48px;padding:10px 14px;}',

    /* Zero-scroll route padding matched to the dock height. */
    '#kdr-root.kdr-route{padding-bottom:calc(72px + env(safe-area-inset-bottom));}',
    '#kdr-root.kdr-route.kdr-dock-tall{padding-bottom:calc(124px + env(safe-area-inset-bottom));}',
    '#kdr-root.kdr-route.kdr-result-mode{padding-bottom:calc(20px + env(safe-area-inset-bottom));}'
  ].join('');

  function ensureStyles() {
    if (!global.document || !global.document.head) return;
    if (global.document.getElementById('kdr-style')) return;
    var style = global.document.createElement('style');
    style.id = 'kdr-style';
    style.appendChild(global.document.createTextNode(STYLE));
    global.document.head.appendChild(style);
  }

  // -------------------------------------------------------------------------
  // hero summary + mode bar
  // -------------------------------------------------------------------------
  function percent(part, total) {
    return total ? Math.round((part / total) * 100) : 0;
  }

  function segColumns(counts) {
    return [counts[3], counts[2], counts[1], counts[0]].map(function (n) { return Math.max(0, n) + 'fr'; }).join(' ');
  }

  function renderHeroSummary(allKana) {
    var detail = dualDetail(allKana);
    var p = detail.progress;
    var counts = detail.counts;
    var mastered = p.hiraMastered + p.kataMastered;
    var total = p.total;
    var weak = p.weakCount;
    var hPct = percent(p.hiraMastered, detail.hiraTotal);
    var kPct = percent(p.kataMastered, detail.kataTotal);
    var pct = percent(mastered, total);

    var legend = [
      { lv: 3, label: '已掌握' },
      { lv: 2, label: '熟悉' },
      { lv: 1, label: '学习中' },
      { lv: 0, label: '未学' }
    ].map(function (item) {
      return '<span><i class="kdr-dot kana-heat-' + item.lv + '"></i>' +
        esc(item.label) + ' <b>' + counts[item.lv] + '</b></span>';
    }).join('');

    var lag = p.kataLagCount > 0
      ? '<button type="button" class="kdr-lag-suggest" data-act="kdOpenMode" data-mode="sync" data-kana-mode="sync">' +
          '<span>片假名落后 ' + p.kataLagCount + ' 个 · 点此同步追平</span><em>SYNC →</em></button>'
      : '';

    var recommended = weak > 0
      ? { mode: 'weak', title: '攻克 ' + weak + ' 个薄弱假名', sub: 'WEAK FOCUS · 易混字定向攻坚' }
      : { mode: 'sprint', title: '开始 60 秒听音冲刺', sub: 'SPRINT · 60 SEC AUDIO DASH' };

    return '<section class="kana-hero" aria-label="假名掌握度总览">' +
      '<div class="kh-kicker">KANA MASTERY // 平片同步</div>' +
      '<div class="row-between">' +
        '<div>' +
          '<div class="kh-title">五十音掌握度</div>' +
          '<div class="kh-sub">平假名与片假名分开记录，自动追平短板。</div>' +
        '</div>' +
        '<div class="kh-score">' + mastered + '<small> / ' + total + '</small></div>' +
      '</div>' +
      '<div class="kana-seg-bar" style="grid-template-columns:' + segColumns(counts) + '" aria-hidden="true">' +
        '<i class="kana-heat-3"></i><i class="kana-heat-2"></i><i class="kana-heat-1"></i><i class="kana-heat-0"></i>' +
      '</div>' +
      '<div class="kdr-legend">' + legend + '</div>' +
      '<div class="kana-dual-bars">' +
        '<div class="kana-dual-bar">' +
          '<div class="kd-bar-head"><span>平假名</span><b>' + p.hiraMastered + ' / ' + detail.hiraTotal + '</b></div>' +
          '<div class="kd-track"><i style="width:' + hPct + '%"></i></div>' +
          '<div class="kdr-bar-pct">HIRAGANA · ' + hPct + '%</div>' +
        '</div>' +
        '<div class="kana-dual-bar kata">' +
          '<div class="kd-bar-head"><span>片假名</span><b>' + p.kataMastered + ' / ' + detail.kataTotal + '</b></div>' +
          '<div class="kd-track"><i style="width:' + kPct + '%"></i></div>' +
          '<div class="kdr-bar-pct">KATAKANA · ' + kPct + '%</div>' +
        '</div>' +
      '</div>' +
      '<div class="kdr-hero-foot">' +
        '<span>总体 <b>' + pct + '%</b> · 已掌握 <b>' + mastered + '</b> / ' + total + '</span>' +
        '<span><i class="kana-dot-weak"></i> 薄弱 <b>' + weak + '</b> 个</span>' +
      '</div>' +
      lag +
      '<button type="button" class="kdr-hero-cta" data-act="kdOpenMode" data-mode="' + recommended.mode + '">' +
        '<span><b>' + esc(recommended.title) + '</b><small>' + esc(recommended.sub) + '</small></span>' +
        '<span>→</span>' +
      '</button>' +
    '</section>';
  }

  function renderModeBar() {
    var best = num(getStats().bestSprint);
    var sprintBadge = best > 0 ? '最高 ' + best + ' 题' : '听音极速选字';
    var modes = [
      {
        id: 'sync', label: '⚡ 平片同步练', badge: '12 题 · 自动追平',
        desc: '同一发音，平假名 ⇄ 片假名；弱项优先，片假名 1.8× 追赶。', em: 'SYNC · DUAL SCRIPT'
      },
      {
        id: 'sprint', label: '⏱ 60 秒冲刺', badge: sprintBadge,
        desc: '限时听音抢答，连击加分；平片混合，错字自动进专练。', em: 'SPRINT · 60 SEC'
      },
      {
        id: 'pairs', label: '👂 近音听辨', badge: '30 组最小对立对',
        desc: '清浊、长短音、促音、拗音、拨音；A/B 即时对比。', em: 'MINIMAL PAIRS'
      },
      {
        id: 'weak', label: '🎯 薄弱专练', badge: '易混字定向攻坚',
        desc: '按错误率挑 12 题，答错立刻展开易混对比。', em: 'WEAK FOCUS'
      }
    ];

    return '<div class="drill-modes" role="group" aria-label="假名练习模式">' +
      modes.map(function (m) {
        return '<button type="button" class="drill-mode-card' + (m.id === 'sync' ? ' kdr-mode-sync' : '') + '"' +
          ' data-kana-mode="' + m.id + '" data-act="kdOpenMode" data-mode="' + m.id + '">' +
          '<span class="drill-mode-badge">' + esc(m.badge) + '</span>' +
          '<b>' + esc(m.label) + '</b>' +
          '<span>' + esc(m.desc) + '</span>' +
          '<em>' + esc(m.em) + '</em>' +
        '</button>';
      }).join('') +
    '</div>';
  }

  // -------------------------------------------------------------------------
  // dual-script detail aid
  // -------------------------------------------------------------------------
  function detailPair(kanaObj) {
    var hira = '', kata = '', romaji = '';
    if (typeof kanaObj === 'string') {
      var ch = kanaObj;
      if (isKata(ch)) kata = ch; else hira = ch;
    } else if (kanaObj && typeof kanaObj === 'object') {
      hira = kanaObj.hira || kanaObj.h || '';
      kata = kanaObj.kata || '';
      romaji = kanaObj.romaji || kanaObj.r || '';
      if (!hira && !kata) {
        var c = kanaObj.k || kanaObj.char || kanaObj.kana || kanaObj.c || '';
        if (c) {
          if (isKata(c)) kata = c; else hira = c;
        }
      }
    }
    if (hira && isKata(hira)) {
      var swap = hira; hira = kata; kata = swap;
    }
    if (kata && !isKata(kata)) {
      if (!hira) hira = kata;
      kata = '';
    }
    var p = hira ? pairForChar(hira) : (kata ? pairForChar(kata) : null);
    if (p) {
      if (!hira) hira = p.hira;
      if (!kata) kata = p.kata;
      if (!romaji) romaji = p.romaji;
    }
    if (!romaji) {
      var a = aidFor(hira || kata);
      romaji = a.romaji || '';
    }
    return { hira: hira, kata: kata, romaji: romaji };
  }

  function slowButton(char) {
    return '<button type="button" class="btn ghost xs kdr-slow-btn" data-act="kdSpeakSlow" data-text="' +
      esc(char) + '">' + slowIcon() + '<span>0.72× 慢速听音</span></button>';
  }

  function comparisonHtml(currentChar, otherChar) {
    var a = aidFor(currentChar);
    var b = aidFor(otherChar);
    var diff = '「' + a.char + '」读 ' + (a.romaji || '—') + '，「' + b.char + '」读 ' +
      (b.romaji || '—') + '；先听声带振动与口型，再看字形差异。';
    return '<div class="kana-conf-compare">' +
        '<div class="kdr-cmp-side">' +
          '<span class="kdr-cmp-tag">当前字</span>' +
          '<b>' + esc(a.char) + '</b><small>' + esc(a.romaji || '—') + '</small>' +
          speakerButton(a.char) +
        '</div>' +
        '<em>VS</em>' +
        '<div class="kdr-cmp-side">' +
          '<span class="kdr-cmp-tag">易混字</span>' +
          '<b>' + esc(b.char) + '</b><small>' + esc(b.romaji || '—') + '</small>' +
          speakerButton(b.char) +
        '</div>' +
      '</div>' +
      '<div class="kana-aid-row"><b>记忆口诀</b><span>' +
        esc(a.mnemonic) + '<br><br>' + esc(b.mnemonic) +
      '</span></div>' +
      '<div class="kana-aid-row"><b>发音区别</b><span>' +
        esc(a.tip) + '<br><br>' + esc(b.tip) +
      '</span></div>' +
      '<div class="kdr-tip-line">' + esc(diff) + '</div>';
  }

  function renderDetailAid(kanaObj) {
    var pair = detailPair(kanaObj);
    var hira = pair.hira;
    var kata = pair.kata;
    if (!hira && !kata) return '';
    var h = hira ? aidFor(hira) : null;
    var k = kata ? aidFor(kata) : null;
    var romaji = pair.romaji || (h && h.romaji) || (k && k.romaji) || '';

    var sides = '';
    if (h) {
      sides += '<div class="kdp-side hira">' +
        '<span class="kdp-tag">平假名 · HIRAGANA</span>' +
        '<b>' + esc(h.char) + '</b>' +
        '<small>' + esc(h.romaji || romaji || '—') + '</small>' +
        '<p class="kdr-side-line"><span class="kdr-side-label">字源</span>' + esc(h.origin) + '</p>' +
        '<p class="kdr-side-line"><span class="kdr-side-label">口诀</span>' + esc(h.mnemonic) + '</p>' +
        '<div class="kdr-slow-row">' + slowButton(h.char) + '</div>' +
      '</div>';
    }
    sides += '<div class="kdp-arrow">⇄</div>';
    if (k) {
      sides += '<div class="kdp-side kata">' +
        '<span class="kdp-tag">片假名 · KATAKANA</span>' +
        '<b>' + esc(k.char) + '</b>' +
        '<small>' + esc(k.romaji || romaji || '—') + '</small>' +
        '<p class="kdr-side-line"><span class="kdr-side-label">字源</span>' + esc(k.origin) + '</p>' +
        '<p class="kdr-side-line"><span class="kdr-side-label">口诀</span>' + esc(k.mnemonic) + '</p>' +
        '<div class="kdr-slow-row">' + slowButton(k.char) + '</div>' +
      '</div>';
    }

    var originText = [];
    var mnemonicText = [];
    var tipText = [];
    if (h) {
      originText.push('平：' + h.origin);
      mnemonicText.push('平：' + h.mnemonic);
      tipText.push('平：' + h.tip);
    }
    if (k) {
      originText.push('片：' + k.origin);
      mnemonicText.push('片：' + k.mnemonic);
      tipText.push('片：' + k.tip);
    }

    var confs = [];
    var seen = {};
    function addConf(c) {
      var cc = confChar(c);
      if (!cc || cc === hira || cc === kata || seen[cc]) return;
      seen[cc] = 1;
      confs.push(cc);
    }
    if (h) h.confusables.forEach(addConf);
    if (k) k.confusables.forEach(addConf);

    var chips = confs.slice(0, 10).map(function (ch) {
      return '<button type="button" class="kana-conf-chip" data-act="kdCompare" data-char="' +
        esc(ch) + '">' + esc(ch) + '<span class="kdr-script-mini">' +
        (isKata(ch) ? '片' : '平') + '</span></button>';
    }).join('');

    var canTrace = !!(YQ.KanaTrace && typeof YQ.KanaTrace.hasStrokes === 'function' &&
      (YQ.KanaTrace.hasStrokes(hira) || YQ.KanaTrace.hasStrokes(kata)));

    var html = '<section class="kana-aid" data-hira="' + esc(hira) + '" data-kata="' + esc(kata) + '">' +
      '<div class="kdr-aid-head">' +
        '<div><div class="kh-kicker">DUAL-SCRIPT MEMORY</div><div class="kdr-aid-title">平片同步记忆</div></div>' +
        '<div class="kdr-aid-romaji">' + esc(romaji || '—') + '</div>' +
      '</div>' +
      '<div class="kana-dual-pair kdr-detail-pair">' +
        sides +
        '<div class="kana-dual-pair-badge"><b>' + esc(hira || '—') + ' ⇄ ' + esc(kata || '—') +
          '</b> · ' + esc(romaji || '—') + '</div>' +
      '</div>' +
      (canTrace ? '<div class="kt-sheet-host" data-kt-auto="1" data-kt-compact="1" data-kt-hira="' +
        esc(hira) + '" data-kt-kata="' + esc(kata) + '"></div>' : '') +
      '<div class="kana-aid-row"><b>字源演变</b><span>' +
        esc(originText.join('　／　')) + '</span></div>' +
      '<div class="kana-aid-row"><b>记忆口诀</b><span>' +
        esc(mnemonicText.join('　／　')) + '</span></div>' +
      '<div class="kana-aid-row"><b>发音要领</b><span>' +
        esc(tipText.join('　／　')) + '</span></div>' +
      '<div class="kdr-conf-title"><span>别和它们搞混</span><small>点一下立即并排对比</small></div>' +
      '<div class="kana-conf-list">' +
        (chips || '<span class="muted tiny">暂无明显近形字，先记字源与口型。</span>') +
      '</div>' +
      '<div class="kdr-compare-box" hidden></div>' +
    '</section>';

    if (canTrace && global.setTimeout && YQ.KanaTrace &&
        typeof YQ.KanaTrace.hydratePending === 'function') {
      global.setTimeout(function () {
        try {
          YQ.KanaTrace.hydratePending(global.document && global.document.getElementById('sheet'));
        } catch (e) {}
      }, 24);
    }
    return html;
  }

  // -------------------------------------------------------------------------
  // route + core patching (core has YQ.route; alias YQ.register for the spec)
  // -------------------------------------------------------------------------
  var S = null;
  var requestedMode = null;
  var openGuard = { mode: '', ts: 0 };

  function normalizeMode(mode) {
    var m = String(mode || '').toLowerCase();
    if (m === 'sprint' || m === 'pairs' || m === 'weak' || m === 'sync') return m;
    return 'sync';
  }

  function modeFromPath(path) {
    var m = String(path || '').match(/[?&]mode=([^&#]+)/);
    if (!m) return null;
    try { return normalizeMode(global.decodeURIComponent(m[1])); }
    catch (e) { return normalizeMode(m[1]); }
  }

  function modeFromHash() {
    if (!global.location) return null;
    return modeFromPath(String(global.location.hash || '').replace(/^#/, ''));
  }

  function clearSessionTimers() {
    if (!S) return;
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    if (S.nextTimer) { clearTimeout(S.nextTimer); S.nextTimer = null; }
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
  }

  function teardown() {
    if (!S) return;
    S.dead = true;
    clearSessionTimers();
    if (YQ && YQ.KanaTrace && typeof YQ.KanaTrace.unmount === 'function') {
      try { YQ.KanaTrace.unmount(); } catch (e) {}
    }
    S = null;
    if (YQ && typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) {}
    }
  }

  function ensureRoot() {
    var root = byId('kdr-root');
    if (root) return root;
    if (!global.document) return null;
    var view = byId('view');
    if (!view) return null;
    view.innerHTML = '<div class="kdr-route" id="kdr-root"></div>';
    return byId('kdr-root');
  }

  function setRoot(html, extraClass) {
    var root = ensureRoot();
    if (!root) return null;
    root.className = 'kdr-route' + (extraClass ? ' ' + extraClass : '');
    root.innerHTML = html;
    return root;
  }

  // -------------------------------------------------------------------------
  // 错音回炉 (wrong-kana re-drill) helpers
  // -------------------------------------------------------------------------
  /** Fresh copy of a quiz question with an untouched answered/teach state. */
  function freshQuizQuestion(q) {
    return {
      pair: q.pair,
      type: q.type,
      focus: q.focus,
      answerChar: q.answerChar,
      answerScript: q.answerScript,
      autoChar: q.autoChar,
      promptChar: q.promptChar,
      choices: (q.choices || []).slice(),
      answerIndex: q.answerIndex,
      teach: false,
      taught: true
    };
  }

  /** Deduplicated by target kana; main pass -> missedQs, retry -> stillMissedQs. */
  function addMissedQ(q) {
    if (!S || !q) return;
    var char = q.answerChar || q.char || '';
    if (!char) return;
    var target = S.inRetry ? S.stillMissedQs : S.missedQs;
    if (!target) return;
    var base = S.inRetry ? S.retrySource : S.missedQs;
    var existing = null;
    for (var i = 0; i < base.length; i++) {
      if (base[i].answerChar === char) { existing = base[i]; break; }
    }
    if (!existing) existing = q;
    for (var j = 0; j < target.length; j++) {
      if (target[j].answerChar === char) return;
    }
    target.push(freshQuizQuestion(existing));
  }

  function retryRemainingQs() {
    if (!S) return [];
    if (S.inRetry) return S.stillMissedQs || [];
    return (S.missedQs || []).length ? S.missedQs : (S.retrySource || []);
  }

  function quizPassed() {
    if (!S) return false;
    return (S.stillMissedQs || []).length === 0 &&
      (!S.inRetry ? (S.missedQs || []).length === 0 : true);
  }

  function sprintPassed() {
    if (!S) return false;
    return S.score >= Math.max(3, Math.ceil((S.total || 5) * 0.6));
  }

  /** Compact one-line badge shown while the 错音回炉 pass is active. */
  function retryPillHtml() {
    var list = retryRemainingQs();
    var left = list.length || (S && S.queue ? S.queue.length : 0);
    return '<div class="kdr-retry-pill" role="status"><span>错音回炉</span><b>剩余 ' + left + ' 题</b></div>';
  }

  /** Result-screen gate: no unlock, one-click re-drill of the stragglers. */
  function retryGateHtml() {
    var n = retryRemainingQs().length;
    return '<div class="kdr-result-gate">还差一点就通关！' +
        (n ? '<small>还有 ' + n + ' 个易混假名没攻克</small>' : '') +
      '</div>' +
      '<div class="kdr-result-actions">' +
        '<button type="button" class="btn primary" data-act="kdRetryMissed"' +
          (n ? '' : ' disabled') + '>↻ 重练错音</button>' +
        '<button type="button" class="btn ghost" data-act="kdLeaveNode">先回主页</button>' +
      '</div>';
  }

  function hudTop(kicker, title, right) {
    return '<header class="sprint-hud kdr-top">' +
      '<button type="button" class="kdr-back" data-act="kdExit" aria-label="返回五十音">←</button>' +
      '<div class="kdr-hud-title"><small>' + esc(kicker) + '</small><b>' + esc(title) + '</b></div>' +
      '<div class="spacer"></div>' +
      '<button type="button" class="kdr-guide-btn" data-act="kdGuide" aria-label="练习引导">引导</button>' +
      (right || '') +
    '</header>';
  }

  function renderKanaDrillRoute(params) {
    teardown();
    var mode = normalizeMode(
      requestedMode ||
      (params && params.mode) ||
      modeFromHash() ||
      'sync'
    );
    requestedMode = null;
    var html = '<div class="kdr-route" id="kdr-root">' +
      '<div class="kdr-wrap"><div class="kdr-loading"><b>KANA DRILL</b>正在准备练习…</div></div>' +
    '</div>';
    if (!global.document) return { html: html };
    return {
      html: html,
      immersive: true,
      after: function () { startMode(mode); }
    };
  }

  function openMode(mode) {
    mode = normalizeMode(mode);
    var now = Date.now();
    if (openGuard.mode === mode && now - openGuard.ts < 320) return;
    openGuard = { mode: mode, ts: now };
    requestedMode = mode;
    if (YQ && typeof YQ.go === 'function') {
      YQ.go('/kana-drill?mode=' + mode);
    } else if (global.location) {
      global.location.hash = '#/kana-drill?mode=' + mode;
    }
  }

  function openSprint() { openMode('sprint'); }
  function openMinimalPairs() { openMode('pairs'); }
  function openWeakDrill() { openMode('weak'); }
  function openSyncDrill() { openMode('sync'); }

  function patchCore() {
    if (!YQ || YQ.__kanaDrillsPatched) return;

    if (typeof YQ.go === 'function') {
      var origGo = YQ.go;
      YQ.go = function (path, replace) {
        var p = String(path || '');
        if (p.indexOf('/kana-drill') === 0) {
          var m = modeFromPath(p);
          requestedMode = m ? normalizeMode(m) : null;
        } else {
          requestedMode = null;
        }
        return origGo.call(YQ, p, replace);
      };
    }

    if (typeof YQ.render === 'function') {
      var origRender = YQ.render;
      YQ.render = function () {
        if (global.location) {
          var hash = String(global.location.hash || '');
          if (hash.indexOf('/kana-drill?') >= 0) {
            var m = modeFromHash();
            if (m) requestedMode = m;
            var base = global.location.href.split('#')[0] + '#/kana-drill';
            try {
              if (global.history && global.history.replaceState) {
                global.history.replaceState(null, '', base);
              } else {
                global.location.hash = '/kana-drill';
              }
            } catch (e) {
              try { global.location.hash = '/kana-drill'; } catch (e2) {}
            }
          }
        }
        teardown();
        return origRender.apply(YQ, arguments);
      };
    }

    YQ.__kanaDrillsPatched = true;
  }

  // -------------------------------------------------------------------------
  // shared render helpers for drills
  // -------------------------------------------------------------------------
  function dualBadge(pair) {
    if (!pair) return '';
    var label = pair.hira + ' ⇄ ' + pair.kata + ' · ' + pair.romaji;
    return '<div class="kdr-dual-badge" aria-label="' + esc(label) + '"><b>' + esc(pair.hira) +
      '</b> <i>⇄</i> <b>' + esc(pair.kata) + '</b> <span>· ' + esc(pair.romaji) + '</span></div>';
  }

  function speakerButton(char, cls) {
    var text = String(char == null ? '' : char);
    var mora = singleMora(text);
    var speech = mora
      ? ' data-act="speak" data-kana="1" data-text="' + esc(mora) + '"'
      : ' data-act="speak" data-ja="1" data-text="' + esc(text) + '"';
    return '<button type="button" class="' + (cls || 'kdr-speak-inline') +
      '"' + speech +
      ' aria-label="朗读 ' + esc(text) + '">' + speakerIcon() + '</button>';
  }

  function guideIdExists(id) {
    var list = global.YQ_GUIDE && global.YQ_GUIDE.GUIDES;
    if (!id || !list || !list.length) return false;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return true;
    }
    return false;
  }

  function hasTraceForPair(pair) {
    if (!pair || !YQ.KanaTrace || typeof YQ.KanaTrace.hasStrokes !== 'function') return false;
    try {
      return !!(YQ.KanaTrace.hasStrokes(pair.hira) || YQ.KanaTrace.hasStrokes(pair.kata));
    } catch (e) {
      return false;
    }
  }

  // One-handed palm-safe dock: audio tools stay within thumb reach and the
  // primary action only appears when it is genuinely the next step.
  function syncThumbDock() {
    if (!global.document) return;
    var dock = byId('kdr-dock');
    if (!dock) return;
    var inner = byId('kdr-dock-inner');
    var tools = byId('kdr-dock-tools');
    var next = byId('kdr-dock-next');
    if (!inner || !tools || !next) return;

    var root = byId('kdr-root');
    var tall = false;
    var teach = !!(S && !S.dead && S.mode === 'sync' && S.phase === 'quiz' &&
      S.current && S.current.teach && !S.current.taught);
    var cta = byId('kdr-teach-cta');
    if (!teach) {
      if (cta && cta.parentNode) cta.parentNode.removeChild(cta);
      cta = null;
    }

    tools.hidden = false;

    if (teach) {
      tall = true;
      next.hidden = true;
      var q = S.current;
      var hasTrace = hasTraceForPair(q.pair);
      if (!cta) {
        cta = global.document.createElement('button');
        cta.type = 'button';
        cta.id = 'kdr-teach-cta';
        cta.setAttribute('data-act', 'kdSyncTeachDone');
        inner.appendChild(cta);
      }
      var bothDone = !!q.traceBothDone;
      var doneCount = num(q.traceDoneCount);
      if (!hasTrace) {
        cta.className = 'htd-primary ready';
        cta.textContent = '记住了，开始答题 →';
      } else if (bothDone) {
        cta.className = 'htd-primary kdr-teach-cta ready';
        cta.textContent = '✓ 平片都写完了，开始答题 →';
      } else if (doneCount === 1) {
        var leftChar = !q.traceHiraDone ? q.pair.hira : q.pair.kata;
        var leftLabel = !q.traceHiraDone ? '平假名' : '片假名';
        cta.className = 'htd-primary kdr-teach-cta pending half';
        cta.textContent = '还差' + leftLabel + '「' + leftChar + '」· 写完解锁 (1/2)';
      } else {
        cta.className = 'htd-primary kdr-teach-cta pending';
        cta.textContent = '请先描红写完平/片两个假名 (0/2)';
      }
      var skip = byId('kdr-teach-skip');
      if (skip) skip.hidden = bothDone;
    } else if (S && !S.dead && S.mode === 'sprint' && S.phase === 'sprint' && S.current) {
      tall = true;
      next.hidden = false;
      next.className = 'htd-primary ready';
      next.textContent = '跳过此题 →';
    } else if (S && !S.dead && S.mode === 'pairs' && S.current) {
      if (S.current.answered) {
        tall = true;
        next.hidden = false;
        next.className = 'htd-primary ready';
        next.textContent = '下一组 →';
      } else {
        next.hidden = true;
      }
    } else if (S && !S.dead && (S.mode === 'sync' || S.mode === 'weak') &&
        S.phase === 'quiz' && S.current) {
      if (S.answered) {
        tall = true;
        next.hidden = false;
        next.className = 'htd-primary ready';
        next.textContent = (S.idx + 1 >= S.queue.length) ? '查看本轮结算 →' : '下一题 →';
      } else {
        next.hidden = true;
      }
    } else {
      next.hidden = true;
    }

    if (root && root.classList) {
      if (tall) root.classList.add('kdr-dock-tall');
      else root.classList.remove('kdr-dock-tall');
    }
  }

  var drillGuideReq = { id: '', ts: 0 };
  function maybeTriggerDrillGuide(guideId) {
    if (!guideId || !global.YQ_GUIDE) return;
    if (!guideIdExists(guideId)) guideId = 'kana-drill';
    var g = global.YQ_GUIDE;
    var canDrill = typeof g.maybeAutoShowDrill === 'function';
    var canRoute = guideId === 'kana-drill' && typeof g.maybeAutoShow === 'function';
    if (!canDrill && !canRoute) return;
    var now = Date.now();
    if (drillGuideReq.id === guideId && now - drillGuideReq.ts < 1200) return;
    drillGuideReq = { id: guideId, ts: now };
    var session = S;
    setTimeout(function () {
      if (!S || S.dead || S !== session) return;
      try {
        if (canDrill) g.maybeAutoShowDrill(guideId);
        else if (canRoute) g.maybeAutoShow('kana-drill');
      } catch (e) {}
    }, 700);
  }

  function quizShell(mode) {
    var isSync = mode === 'sync';
    var title = isSync ? '⚡ 平片同步练' : '🎯 薄弱专练';
    var kicker = isSync ? 'DUAL-SCRIPT SYNC · 12 Q' : 'WEAK FOCUS · 12 Q';
    var total = (S && S.queue && S.queue.length) ? S.queue.length : SESSION_LEN;
    return hudTop(kicker, title,
      '<div class="kdr-hud-stat"><b id="kdr-progress">1 / ' + total + '</b><span>进度</span></div>') +
      '<div class="kdr-wrap" id="kdr-stage"></div>' +
      DOCK_HTML;
  }

  function pairsShell() {
    var pills = CATS.map(function (c) {
      return '<button type="button" class="' + (c.id === S.category ? 'on' : '') +
        '" data-act="kdPairCategory" data-v="' + c.id + '">' + esc(c.label) + '</button>';
    }).join('');
    return hudTop('MINIMAL PAIRS · LISTEN', '👂 近音听辨',
      '<div class="kdr-hud-stat"><b id="kdr-pair-correct">0</b><span>听对</span></div>') +
      '<div class="kdr-wrap">' +
        '<div class="mp-cats" role="group" aria-label="最小对立对分类">' + pills + '</div>' +
        '<div id="kdr-stage" class="kdr-pair-stage"></div>' +
      '</div>' +
      DOCK_HTML;
  }

  function sprintShell() {
    var script = S.scriptMode;
    var seg = [
      { id: 'mixed', label: '平片混合' },
      { id: 'hira', label: '仅平' },
      { id: 'kata', label: '仅片' }
    ].map(function (m) {
      return '<button type="button" class="seg-btn' + (script === m.id ? ' on' : '') +
        '" data-act="kdSprintScript" data-v="' + m.id + '">' + esc(m.label) + '</button>';
    }).join('');

    return hudTop('SPRINT · 60 SEC', '⏱ 60 秒听音冲刺',
      '<div class="sprint-timer" id="kdr-timer">60.0<small>s</small></div>' +
      '<div class="kdr-hud-stat"><b id="kdr-score">0</b><span>得分</span></div>' +
      '<div class="sprint-combo" id="kdr-combo" hidden><b>0</b> 连击!</div>') +
      '<div class="kdr-toolbar">' +
        '<div class="seg small" role="group" aria-label="平假名 / 片假名 / 混合">' + seg + '</div>' +
        '<div class="kdr-timebar"><i id="kdr-timebar"></i></div>' +
      '</div>' +
      '<div class="kdr-wrap" id="kdr-stage"></div>' +
      DOCK_HTML;
  }

  function startMode(mode) {
    mode = normalizeMode(mode);
    ensureStyles();
    teardown();
    if (mode === 'sprint') startSprint();
    else if (mode === 'pairs') startPairs();
    else if (mode === 'weak') startWeak();
    else startSync();
  }

  // -------------------------------------------------------------------------
  // sprint (60 seconds)
  // -------------------------------------------------------------------------
  function sprintPreference() {
    var v = 'mixed';
    var store = storage();
    if (store) {
      try {
        var saved = store.getItem(SPRINT_PREF_KEY);
        if (saved === 'hira' || saved === 'kata' || saved === 'mixed') v = saved;
      } catch (e) {}
    }
    return v;
  }

  function saveSprintPreference(v) {
    var store = storage();
    if (!store) return;
    try { store.setItem(SPRINT_PREF_KEY, v); } catch (e) {}
  }

  function pickSprintQuestion() {
    var pairs = kanaPairs();
    var script = S.scriptMode === 'mixed'
      ? (S.qIndex % 2 === 0 ? SCRIPT_HIRA : SCRIPT_KATA)
      : (S.scriptMode === SCRIPT_KATA ? SCRIPT_KATA : SCRIPT_HIRA);
    var p = null, ch = '', tries = 0;
    do {
      p = pairs[Math.floor(Math.random() * pairs.length)];
      if (!p) break;
      ch = p[script];
      tries++;
    } while (tries < 24 && (ch === S.lastChar || p === S.lastPair));
    if (!p) {
      var fallback = pairForChar('あ');
      p = fallback || { hira: 'あ', kata: 'ア', romaji: 'a' };
      ch = p[script] || p.hira;
    }
    S.lastChar = ch;
    S.lastPair = p;
    S.qIndex++;
    var options = buildChoices(ch, script, 4);
    return {
      pair: p,
      char: ch,
      script: script,
      romaji: p.romaji,
      options: options,
      answerIndex: Math.max(0, options.indexOf(ch))
    };
  }

  function loadSprintQuestion() {
    if (!S || S.dead || S.phase !== 'sprint') return;
    S.flash = null;
    S.locked = false;
    S.current = pickSprintQuestion();
    renderSprintStage();
    autoSpeakText(S.current.char);
  }

  function startSprint() {
    if (YQ.Coach && YQ.Coach.quiet()) {
      YQ.toast('安静学习中，改为平片假名配对');
      return startPairs();
    }
    teardown();
    ensureStyles();
    S = {
      mode: 'sprint',
      dead: false,
      phase: 'sprint',
      deadline: Date.now() + SPRINT_MS,
      score: 0,
      answeredCount: 0,
      combo: 0,
      bestCombo: 0,
      missed: [],
      total: 5,
      missedQs: [],
      inRetry: false,
      retryPass: 0,
      stillMissedQs: [],
      retrySource: [],
      scriptMode: sprintPreference(),
      qIndex: 0,
      current: null,
      flash: null,
      locked: false,
      lastChar: '',
      lastPair: null,
      timer: null,
      nextTimer: null,
      autoTimer: null
    };
    if (!setRoot(sprintShell(), 'kdr-mode-sprint')) return;
    updateSprintHud();
    loadSprintQuestion();
    startSprintTimer();
  }

  function startSprintTimer() {
    if (!S) return;
    if (S.timer) clearInterval(S.timer);
    S.timer = setInterval(tickSprint, 100);
    tickSprint();
  }

  function tickSprint() {
    if (!S || S.dead || S.phase !== 'sprint') return;
    var left = Math.max(0, S.deadline - Date.now());
    var timer = byId('kdr-timer');
    if (timer) {
      timer.innerHTML = (left / 1000).toFixed(1) + '<small>s</small>';
      if (left <= 10000) timer.classList.add('low');
      else timer.classList.remove('low');
    }
    var bar = byId('kdr-timebar');
    if (bar) bar.style.width = ((left / SPRINT_MS) * 100) + '%';
    if (left <= 0) finishSprint();
  }

  function updateSprintHud() {
    if (!S) return;
    setText('kdr-score', S.score);
    var combo = byId('kdr-combo');
    if (!combo) return;
    if (S.combo >= 2) {
      combo.hidden = false;
      combo.innerHTML = '<b>' + S.combo + '</b> 连击!';
      combo.classList.remove('pulse');
      void combo.offsetWidth;
      combo.classList.add('pulse');
    } else {
      combo.hidden = true;
      combo.classList.remove('pulse');
      combo.innerHTML = '<b>0</b> 连击!';
    }
  }

  function renderSprintStage() {
    if (!S || S.dead || S.phase !== 'sprint' || !S.current) return;
    var q = S.current;
    var flash = S.flash;
    var buttons = q.options.map(function (ch, i) {
      var cls = 'sprint-opt kdr-choice';
      if (flash) {
        if (i === q.answerIndex) cls += ' right';
        if (i === flash.index && !flash.ok) cls += ' wrong';
      }
      return '<button type="button" class="' + cls + '" data-act="kdSprintPick" data-i="' + i + '"' +
        (flash ? ' disabled' : '') + '>' + esc(ch) + '</button>';
    }).join('');

    var message = '';
    if (flash) {
      message = flash.ok
        ? '<div class="kdr-flash-msg good">✓ +1 · ' + S.combo + ' 连击</div>'
        : '<div class="kdr-flash-msg bad">正解：' + esc(q.char) + ' · ' + esc(q.romaji) + '</div>';
    }

    setHtml('kdr-stage',
      (S.inRetry ? retryPillHtml() : '') +
      '<div class="kdr-play' + (flash ? ' is-answered' : '') + '">' +
        '<div class="kdr-prompt-zone">' +
          '<div class="kdr-qmeta"><span class="kh-kicker">听音 · 极速选字</span>' +
            '<span class="kdr-qcount">' + (S.scriptMode === 'mixed' ? 'MIXED' : S.scriptMode.toUpperCase()) + '</span></div>' +
          '<div class="kdr-audio-box">' +
            '<button type="button" class="kdr-audio-btn" data-act="kdReplay" aria-label="重听发音">' +
              speakerIcon() +
            '</button>' +
            '<div class="kdr-audio-hint">听发音，抢答正确的假名</div>' +
          '</div>' +
        '</div>' +
        '<div class="sprint-grid kdr-choice-grid" role="group" aria-label="假名选项">' + buttons + '</div>' +
        message +
      '</div>'
    );
    syncThumbDock();
    if (!flash) maybeTriggerDrillGuide('kana-drill');
  }

  function addMissed(q) {
    if (!S || !q) return;
    var char = q.char || q.answerChar || '';
    if (!char) return;
    var script = q.script || q.answerScript || scriptOf(char);
    var romaji = q.romaji || (q.pair && q.pair.romaji) || '';
    var exists = S.missed.some(function (m) { return m.char === char; });
    if (!exists) S.missed.push({ char: char, script: script, romaji: romaji });
  }

  function answerSprint(index) {
    if (!S || S.dead || S.mode !== 'sprint' || S.phase !== 'sprint' || S.locked) return;
    var q = S.current;
    if (!q || !isFinite(index) || index < 0 || index >= q.options.length) return;
    var ok = q.options[index] === q.char;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    S.locked = true;
    S.answeredCount++;
    S.flash = { ok: ok, index: index };
    if (ok) {
      S.score++;
      S.combo++;
      if (S.combo > S.bestCombo) S.bestCombo = S.combo;
      sfxCorrect(S.combo);
    } else {
      S.combo = 0;
      sfxWrong();
      addMissed(q);
    }
    recordResult(q.char, ok);
    recordStudy(ok);
    haptic(ok ? 12 : 18);
    updateSprintHud();
    renderSprintStage();
    if (S.nextTimer) clearTimeout(S.nextTimer);
    S.nextTimer = setTimeout(function () {
      if (!S || S.dead || S.phase !== 'sprint') return;
      if (Date.now() >= S.deadline) finishSprint();
      else loadSprintQuestion();
    }, 220);
  }

  function finishSprint() {
    if (!S || S.dead || S.phase !== 'sprint') return;
    S.phase = 'result';
    clearSessionTimers();
    S.locked = true;
    if (YQ && typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) {}
    }
    var stats = getStats();
    var oldBest = num(stats.bestSprint);
    var pb = S.score > oldBest;
    if (pb) {
      stats.bestSprint = S.score;
      saveStats(stats);
    }
    setRoot(sprintResultHtml(pb, oldBest), 'kdr-result-mode');
    sfxVictory();
    // Unlock the next stage ONLY on a passing sprint (>= 60%, at least 3).
    if (!S._cpCompleted && sprintPassed()) {
      S._cpCompleted = true;
      if (global.YQ && typeof global.YQ.completeCampaignNode === 'function') {
        global.YQ.completeCampaignNode('kana');
      }
    }
  }

  // Cross-feature handoff: invite the learner to use freshly learned kana
  // to build real Japanese words (字块拼词). Safe when Progress is absent.
  function handoffCard(mode) {
    if (!YQ || !YQ.Progress || typeof YQ.Progress.renderHandoffCard !== 'function') return '';
    try {
      return YQ.Progress.renderHandoffCard('kana', { mode: mode }) || '';
    } catch (e) {
      return '';
    }
  }

  function sprintResultHtml(pb, oldBest) {
    var accuracy = S.answeredCount ? Math.round((S.score / S.answeredCount) * 100) : 0;
    var missed = S.missed.map(function (m) {
      return '<div class="kdr-missed-row">' +
        '<span class="kdr-missed-char">' + esc(m.char) + '</span>' +
        '<span class="kdr-missed-meta">' + esc(scriptLabel(m.script)) + ' · ' + esc(m.romaji || '') + '</span>' +
        speakerButton(m.char) +
      '</div>';
    }).join('');
    var bestNow = Math.max(oldBest, S.score);
    return hudTop('SPRINT COMPLETE', '⏱ 冲刺结算',
        '<div class="kdr-hud-stat"><b>' + S.score + '</b><span>得分</span></div>') +
      '<div class="kdr-wrap">' +
        '<div class="kdr-result">' +
          '<div class="kdr-result-kicker">60 SECONDS // AUDIO DASH</div>' +
          '<div class="kdr-result-title">听音冲刺完成</div>' +
          '<div class="kdr-result-score">' + S.score + '<small> 题</small></div>' +
          '<div class="kdr-result-sub">答对 ' + S.score + ' 题 · 作答 ' + S.answeredCount + ' 题 · 最佳连击 ' + S.bestCombo + '</div>' +
          (pb ? '<div class="kdr-pb">🎉 新纪录！</div>' : '') +
          '<div class="kdr-result-stats">' +
            '<div><b>' + accuracy + '%</b><span>正确率</span></div>' +
            '<div><b>' + bestNow + '</b><span>最高纪录</span></div>' +
            '<div><b>' + S.answeredCount + '</b><span>总作答</span></div>' +
          '</div>' +
          '<div class="kdr-missed">' +
            '<div class="kdr-conf-title"><span>错过的假名</span><small>点 ' + speakerIcon() + ' 再听一遍</small></div>' +
            (missed || '<div class="kdr-empty">零失误，全部答对！</div>') +
          '</div>' +
          (sprintPassed()
            ? '<div class="kdr-result-actions">' +
                '<button type="button" class="btn primary" data-act="kdSprintAgain">再来一局</button>' +
                '<button type="button" class="btn ghost" data-act="kdMissedDrill"' +
                  (S.missed.length ? '' : ' disabled') + '>专练错字</button>' +
                '<button type="button" class="btn ghost" data-act="kdHome">返回首页</button>' +
              '</div>'
            : retryGateHtml()) +
          handoffCard('sprint') +
        '</div>' +
      '</div>';
  }

  // -------------------------------------------------------------------------
  // minimal pairs
  // -------------------------------------------------------------------------
  function pairsForCategory(cat) {
    var all = minimalPairs();
    if (!cat || cat === 'all') return all;
    var filtered = all.filter(function (p) { return p.cat === cat; });
    return filtered.length ? filtered : all;
  }

  function pickMinimalPair() {
    var list = pairsForCategory(S.category);
    if (!list.length) return null;
    var pair = null, tries = 0;
    do {
      pair = list[Math.floor(Math.random() * list.length)];
      tries++;
    } while (tries < 20 && pair && S.lastPairId === pair.id && list.length > 1);
    if (!pair) return null;
    S.lastPairId = pair.id;
    return {
      pair: pair,
      target: Math.random() < 0.5 ? 'a' : 'b',
      answered: false,
      picked: '',
      correct: false
    };
  }

  function startPairQuestion() {
    if (!S || S.dead) return;
    S.pairNo++;
    S.current = pickMinimalPair();
    if (!S.current) {
      setHtml('kdr-stage', '<div class="kdr-empty">暂无最小对立对数据。</div>');
      return;
    }
    renderPairStage();
    autoSpeakPairWord();
  }

  function startPairs() {
    teardown();
    ensureStyles();
    S = {
      mode: 'pairs',
      dead: false,
      category: 'all',
      pairNo: 0,
      pairsCorrect: 0,
      pairsAnswered: 0,
      combo: 0,
      bestCombo: 0,
      current: null,
      lastPairId: '',
      autoTimer: null
    };
    if (!setRoot(pairsShell(), 'kdr-mode-pairs')) return;
    updatePairHud();
    startPairQuestion();
  }

  function updatePairHud() {
    if (!S) return;
    setText('kdr-pair-correct', S.pairsCorrect);
  }

  function moraCount(text) {
    var s = String(text || '').replace(/[^ぁ-ゖァ-ヺー]/g, '');
    var n = 0;
    var smalls = 'ゃゅょぁぃぅぇぉャュョァィゥェォ';
    for (var i = 0; i < s.length; i++) {
      if (smalls.indexOf(s.charAt(i)) >= 0 && n > 0) continue;
      n++;
    }
    return n;
  }

  function moraDots(n) {
    var out = '';
    for (var i = 0; i < n; i++) out += (i ? '·' : '') + '●';
    return out || '●';
  }

  function pairSide(target) {
    if (!S || !S.current) return { ja: '', hira: '', romaji: '', zh: '', char: '' };
    return S.current.pair[target] || { ja: '', hira: '', romaji: '', zh: '', char: '' };
  }

  function pairCard(side) {
    var s = pairSide(side);
    var answered = S.current.answered;
    var right = answered && S.current.target === side;
    var wrong = answered && S.current.picked === side && !S.current.correct;
    var cls = 'mp-card ' + side + (right ? ' right' : '') + (wrong ? ' wrong' : '');
    var inner;
    var n = moraCount(s.hira || s.ja);
    if (answered) {
      inner = '<b><span class="kdr-card-letter">' + side.toUpperCase() + '</span>' + esc(s.ja) + '</b>' +
        '<span>' + esc(s.romaji || '—') + '</span>' +
        '<small>' + esc(s.zh || '') + '</small>';
    } else {
      inner = '<b><span class="kdr-card-letter">' + side.toUpperCase() + '</span>' + esc(s.ja) + '</b>' +
        '<span class="kdr-pair-mora">' + moraDots(n) + '</span>' +
        '<small>约 ' + n + ' 拍 · 点击选择（罗马字与中文暂时隐藏）</small>';
    }
    return '<button type="button" class="' + cls + '" data-act="kdPairPick" data-side="' + side + '"' +
      (answered ? ' disabled' : '') + '>' + inner + '</button>';
  }

  function karaokeHtml(text) {
    try {
      if (YQ && YQ.karaokeHtml) return YQ.karaokeHtml(text);
    } catch (e) {}
    return esc(text);
  }

  function pairFeedbackHtml() {
    var pair = S.current.pair;
    var a = pair.a, b = pair.b;
    var target = S.current.target;
    var correct = S.current.correct;
    var ja = pair.ja || (a.ja + ' ／ ' + b.ja);
    return '<div id="kdr-feedback" class="kdr-feedback drill-feedback ' + (correct ? 'good' : 'bad') + '">' +
      '<div class="kdr-feedback-head">' +
        '<b>' + (correct ? '✓ 听对了' : '✗ 再听一次') + '</b>' +
        '<span>目标 ' + target.toUpperCase() + ' · ' + esc(CAT_LABEL[pair.cat] || '近音') + '</span>' +
      '</div>' +
      '<div class="kana-dual-pair sync kdr-mp-pair">' +
        '<div class="kdp-side hira">' +
          '<span class="kdp-tag">A' + (target === 'a' ? ' · 目标' : '') + '</span>' +
          '<b>' + esc(a.ja) + '</b><small>' + esc(a.romaji || '—') + '</small>' +
          '<p>' + esc(a.zh || '') + '</p>' +
          '<button type="button" class="kdr-speak-inline" data-act="kdPairReplay" data-side="a" aria-label="听 A">' +
            speakerIcon() + '</button>' +
        '</div>' +
        '<div class="kdp-arrow">VS</div>' +
        '<div class="kdp-side kata">' +
          '<span class="kdp-tag">B' + (target === 'b' ? ' · 目标' : '') + '</span>' +
          '<b>' + esc(b.ja) + '</b><small>' + esc(b.romaji || '—') + '</small>' +
          '<p>' + esc(b.zh || '') + '</p>' +
          '<button type="button" class="kdr-speak-inline" data-act="kdPairReplay" data-side="b" aria-label="听 B">' +
            speakerIcon() + '</button>' +
        '</div>' +
        '<div class="kana-dual-pair-badge"><b>A / B</b> · ' + esc(pair.tip ? '听辨最小对立' : '近音对比') + '</div>' +
      '</div>' +
      '<div class="mp-tip"><b>听辨要领</b> · ' + esc(pair.tip || '先分辨清浊与长短，再对照假名形状。') + '</div>' +
      '<div class="kdr-karaoke-wrap"><div class="kara-box" data-kara="1">' + karaokeHtml(ja) + '</div></div>' +
      '<div class="mp-replay-row">' +
        '<button type="button" class="btn ghost" data-act="kdPairReplay" data-side="a">' + speakerIcon() + '<span>听 A</span></button>' +
        '<button type="button" class="btn ghost" data-act="kdPairReplay" data-side="b">' + speakerIcon() + '<span>听 B</span></button>' +
        '<button type="button" class="btn primary" data-act="kdPairCompareSlow">' + slowIcon() + '<span>慢速对比</span></button>' +
      '</div>' +
    '</div>';
  }

  function renderPairStage() {
    if (!S || S.dead || !S.current) return;
    var pair = S.current.pair;
    var answered = !!S.current.answered;
    var feedback = answered ? pairFeedbackHtml() : '';
    setHtml('kdr-stage',
      '<div class="kdr-play kdr-pair-play' + (answered ? ' is-answered' : '') + '">' +
        '<div class="kdr-prompt-zone">' +
          '<div class="kdr-pair-intro">' +
            '<b>第 ' + S.pairNo + ' 组 · ' + esc(CAT_LABEL[pair.cat] || '近音') + '</b><br>' +
            '先听发音，再点选 A 或 B。答案揭晓前只给假名和拍数，罗马字与中文会在答完后显示。' +
          '</div>' +
          '<div class="kdr-pair-listen">' +
            '<button type="button" class="kdr-audio-btn" data-act="kdReplay" aria-label="重听目标发音">' +
              speakerIcon() +
            '</button><span>点击重听目标</span>' +
          '</div>' +
        '</div>' +
        '<div class="mp-grid kdr-choice-grid">' + pairCard('a') + pairCard('b') + '</div>' +
        feedback +
      '</div>'
    );
    syncThumbDock();
    if (!answered) maybeTriggerDrillGuide('kana-drill');
  }

  function answerPair(side) {
    if (!S || S.dead || S.mode !== 'pairs' || !S.current || S.current.answered) return;
    if (side !== 'a' && side !== 'b') return;
    var correct = side === S.current.target;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    S.current.answered = true;
    S.current.picked = side;
    S.current.correct = correct;
    S.pairsAnswered++;
    if (correct) S.pairsCorrect++;
    if (correct) {
      S.combo++;
      if (S.combo > S.bestCombo) S.bestCombo = S.combo;
      sfxCorrect(S.combo);
    } else {
      S.combo = 0;
      sfxWrong();
    }
    var target = pairSide(S.current.target);
    recordResult(target.char, correct);
    recordStudy(correct);
    haptic(correct ? 12 : 18);
    renderPairStage();
    updatePairHud();
    scrollToFeedback();
  }

  function nextPair() {
    if (!S || S.dead || S.mode !== 'pairs') return;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    startPairQuestion();
  }

  function setPairCategory(cat) {
    if (!S || S.dead || S.mode !== 'pairs') return;
    S.category = cat || 'all';
    S.pairNo = 0;
    S.pairsCorrect = 0;
    S.pairsAnswered = 0;
    S.combo = 0;
    S.bestCombo = 0;
    S.lastPairId = '';
    var pills = global.document ? global.document.querySelectorAll('.mp-cats [data-act="kdPairCategory"]') : [];
    for (var i = 0; i < pills.length; i++) {
      pills[i].className = pills[i].getAttribute('data-v') === S.category ? 'on' : '';
    }
    updatePairHud();
    startPairQuestion();
  }

  function replayPair(side, slow, el) {
    if (!S || !S.current) return;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    var s = S.current.pair[side];
    if (!s) return;
    var text = String(s.hira || s.ja || '').trim();
    if (!text) return;
    var opts = { user: true, rate: slow ? 0.72 : 0.88 };
    if (el) opts.el = el;
    // Whole minimal-pair word, not a single kana: use the exact kana reading.
    sayWord(text, opts);
  }

  function comparePairSlow() {
    if (!S || !S.current) return;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    var a = S.current.pair.a;
    var b = S.current.pair.b;
    var items = [];
    var aText = String(a.hira || a.ja || '').trim();
    var bText = String(b.hira || b.ja || '').trim();
    if (aText) items.push(aText);
    if (bText && bText !== aText) items.push(bText);
    // Two separate words: the queue speaks each run on its own so A and B are
    // never glued into one synthetic string.
    sayQueue(items, { rate: 0.72, isJa: true, isKana: false, user: true });
    haptic(10);
  }

  function autoSpeakPairWord() {
    if (!S || !S.current) return;
    if (S.autoTimer) clearTimeout(S.autoTimer);
    S.autoTimer = setTimeout(function () {
      if (!S || S.dead || !S.current || S.current.answered) return;
      var s = S.current.pair[S.current.target];
      var word = s ? String(s.hira || s.ja || '').trim() : '';
      if (!word) return;
      var doc = global.document;
      var btn = doc ? doc.querySelector('#kdr-stage [data-act="kdReplay"], #kdr-stage .kdr-audio-btn') : null;
      // Minimal-pair items are whole words: speak the exact kana reading as a
      // word (isJa), never as one crisp single-mora isKana burst.
      sayWord(word, { user: true, rate: 0.88, el: btn, els: btn ? [btn] : [] });
    }, 90);
  }

  // -------------------------------------------------------------------------
  // shared quiz engine for sync + weak
  // -------------------------------------------------------------------------
  function autoSpeakText(text) {
    if (!S) return;
    if (S.autoTimer) clearTimeout(S.autoTimer);
    S.autoTimer = setTimeout(function () {
      if (!S || S.dead || !text) return;
      var doc = global.document;
      var btn = doc ? doc.querySelector('#kdr-stage [data-act="kdReplay"], #kdr-stage .kdr-audio-btn') : null;
      // Quiz prompts are exactly one kana: keep the single-mora AquesTalk path.
      sayKana(text, { user: true, el: btn, els: btn ? [btn] : [] });
    }, 90);
  }

  function autoSpeakPair(pair) {
    if (!S || !pair) return;
    if (S.autoTimer) clearTimeout(S.autoTimer);
    S.autoTimer = setTimeout(function () {
      if (!S || S.dead) return;
      var mora = singleMora(pair.hira) || singleMora(pair.kata);
      if (!mora) return;
      var doc = global.document;
      var els = doc ? doc.querySelectorAll('#kdr-stage .kdr-speak-inline, #kdr-stage .kdp-side') : [];
      // Teach one mora only. Never join the hiragana and katakana forms
      // ("あア") or two separate kana ("あお") into a single utterance.
      sayKana(mora, {
        user: true,
        el: els && els[0] ? els[0] : null,
        els: els
      });
    }, 120);
  }

  function scriptPool(script) {
    return kanaPairs().map(function (p) { return p[script]; }).filter(Boolean);
  }

  function buildChoices(answer, script, count, scope) {
    count = count || 4;
    var out = [answer];
    var used = {};
    used[answer] = 1;
    var aid = aidFor(answer);
    (aid.confusables || []).forEach(function (c) {
      if (out.length >= count) return;
      var cc = confChar(c);
      if (!cc || used[cc] || (scope && scope.indexOf(cc) < 0)) return;
      if (scriptOf(cc) !== script) return;
      if (!KANA_ONLY.test(cc)) return;
      used[cc] = 1;
      out.push(cc);
    });
    var pool = shuffle(scope || scriptPool(script));
    for (var i = 0; i < pool.length && out.length < count; i++) {
      var ch = pool[i];
      if (!ch || used[ch]) continue;
      used[ch] = 1;
      out.push(ch);
    }
    return shuffle(out);
  }

  function makeQuestion(pair, type, teach, scope) {
    if (YQ.Coach && YQ.Coach.quiet()) {
      if(type==='listen-hira')type='kata-to-hira';
      if(type==='listen-kata')type='hira-to-kata';
    }
    var answerChar, answerScript, autoChar, promptChar = '';
    if (type === 'listen-hira') {
      answerChar = pair.hira;
      answerScript = SCRIPT_HIRA;
      autoChar = pair.hira;
    } else if (type === 'listen-kata') {
      answerChar = pair.kata;
      answerScript = SCRIPT_KATA;
      autoChar = pair.kata;
    } else if (type === 'hira-to-kata') {
      answerChar = pair.kata;
      answerScript = SCRIPT_KATA;
      autoChar = pair.hira;
      promptChar = pair.hira;
    } else {
      answerChar = pair.hira;
      answerScript = SCRIPT_HIRA;
      autoChar = pair.kata;
      promptChar = pair.kata;
    }
    var choices = buildChoices(answerChar, answerScript, 4,
      scope && scope.map(function (p) { return p[answerScript]; }));
    return {
      pair: pair,
      type: type,
      focus: answerScript,
      answerChar: answerChar,
      answerScript: answerScript,
      autoChar: autoChar,
      promptChar: promptChar,
      choices: choices,
      answerIndex: Math.max(0, choices.indexOf(answerChar)),
      teach: !!teach,
      taught: false
    };
  }

  function masteredOf(stats, ch) {
    return masteryFromStats(stats, ch);
  }

  function syncWeight(stats, pair, focus) {
    var hM = masteredOf(stats, pair.hira);
    var kM = masteredOf(stats, pair.kata);
    var weak = weakFromStats(stats, pair.hira) || weakFromStats(stats, pair.kata);
    var due = dueFromStats(stats, pair.hira) || dueFromStats(stats, pair.kata);
    var w = (weak || due) ? 3.0 : 1.0;
    if (focus === SCRIPT_KATA && kM < hM) w *= 1.8;
    if (hM === 0 && kM === 0) w *= 1.25;
    return Math.max(0.05, w);
  }

  function weightedPair(list, stats, focus) {
    if (!list.length) return null;
    var weights = [];
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      var w = syncWeight(stats, list[i], focus);
      weights.push(w);
      total += w;
    }
    var r = Math.random() * total;
    var acc = 0;
    for (var j = 0; j < list.length; j++) {
      acc += weights[j];
      if (r <= acc) return list[j];
    }
    return list[list.length - 1];
  }

  // Canonical Gojuon rows: あ行 -> か行 -> ... -> わ行/ん, then 浊音/拗音.
  function syncRows() {
    var rows = [];
    var groups = global.YQ_KANA && global.YQ_KANA.hira && global.YQ_KANA.hira.groups;
    var maps = pairMaps();
    if (groups && groups.length) {
      for (var g = 0; g < groups.length; g++) {
        var group = groups[g] || {};
        var defs = group.rows || [];
        for (var r = 0; r < defs.length; r++) {
          var cells = (defs[r] && defs[r].cells) || [];
          var pairs = [];
          for (var c = 0; c < cells.length; c++) {
            var cell = cells[c];
            if (!cell) continue;
            var pair = maps.hira[cell[0]];
            if (pair) pairs.push(pair);
          }
          if (pairs.length) {
            rows.push({ label: defs[r].label || '', group: group.id || '', pairs: pairs });
          }
        }
      }
    }
    if (rows.length > 1) {
      for (var m = 0; m < rows.length - 1; m++) {
        if (rows[m].label === 'わ行' && rows[m + 1].label === '拨音') {
          rows[m].pairs = rows[m].pairs.concat(rows[m + 1].pairs);
          rows.splice(m + 1, 1);
          break;
        }
      }
    }
    if (!rows.length) {
      var coreRows = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの',
        'はひふへほ', 'まみむめも', 'やゆよ', 'らりるれろ', 'わをん'];
      for (var cr = 0; cr < coreRows.length; cr++) {
        var corePairs = [];
        for (var cc = 0; cc < coreRows[cr].length; cc++) {
          var corePair = maps.hira[coreRows[cr].charAt(cc)];
          if (corePair) corePairs.push(corePair);
        }
        if (corePairs.length) rows.push({ label: '', group: 'seion', pairs: corePairs });
      }
    }
    if (!rows.length) {
      var flat = kanaPairs();
      for (var i = 0; i < flat.length; i += 5) {
        var chunk = flat.slice(i, i + 5);
        if (chunk.length) rows.push({ label: '', group: chunk[0].group || '', pairs: chunk });
      }
    }
    return rows;
  }

  function buildSyncQueue() {
    var stats = getStats();
    var rows = syncRows();
    var allPairs = kanaPairs();
    var queue = [];
    if (!allPairs.length) return queue;

    function hiraM(pair) { return masteredOf(stats, pair.hira); }
    function kataM(pair) { return masteredOf(stats, pair.kata); }

    // The course owns its row. Only free practice may fill a fixed-length deck
    // from adjacent rows. Small っ is a pause, never an isolated audio prompt.
    var row = YQ.campaignKanaRow && YQ.campaignKanaRow();
    if (row) {
      var scope = allPairs.filter(function (pair) {
        return row.kind === 'yoon' ? /^[きしちにひみりぎじびぴ][ゃゅょ]$/.test(pair.hira)
          : pair.hira.length === 1 && row.hira.indexOf(pair.hira) >= 0;
      });
      if (row.kind === 'yoon') {
        // Teach the combinations used in this unit's word deck first.
        scope = scope.filter(function (p) { return /^(しゃ|しゅ|しょ|ちゃ|ちゅ|ちょ|きゃ|きゅ|きょ)$/.test(p.hira); });
      }
      if (scope.length) {
        scope.forEach(function (p) {
          queue.push(makeQuestion(p, 'listen-hira', !hiraM(p) && !kataM(p), scope));
        });
        scope.forEach(function (p) { queue.push(makeQuestion(p, 'hira-to-kata', false, scope)); });
        return queue;
      }
    }

    // First row that is not fully started in both scripts.
    var focusIdx = -1;
    for (var i = 0; i < rows.length; i++) {
      var rowDone = rows[i].pairs.length > 0;
      for (var j = 0; j < rows[i].pairs.length; j++) {
        var rp = rows[i].pairs[j];
        if (hiraM(rp) < 1 || kataM(rp) < 1) { rowDone = false; break; }
      }
      if (!rowDone) { focusIdx = i; break; }
    }
    if (focusIdx < 0) {
      var bestIdx = 0, bestScore = Infinity;
      for (var bi = 0; bi < rows.length; bi++) {
        var score = 0;
        for (var bj = 0; bj < rows[bi].pairs.length; bj++) {
          score += hiraM(rows[bi].pairs[bj]) + kataM(rows[bi].pairs[bj]);
        }
        if (score < bestScore) { bestScore = score; bestIdx = bi; }
      }
      focusIdx = bestIdx;
    }

    var focusPairs = rows[focusIdx] ? rows[focusIdx].pairs.slice() : allPairs.slice();
    var focusStarted = false;
    for (var fs = 0; fs < focusPairs.length; fs++) {
      if (hiraM(focusPairs[fs]) > 0 || kataM(focusPairs[fs]) > 0) { focusStarted = true; break; }
    }
    // Brand-new row keeps exact あ -> い -> う -> え -> お order; a partially
    // started row boosts lagging katakana by the usual 1.8x weight.
    if (focusStarted) {
      focusPairs.sort(function (a, b) {
        var aFocus = kataM(a) < hiraM(a) ? SCRIPT_KATA : SCRIPT_HIRA;
        var bFocus = kataM(b) < hiraM(b) ? SCRIPT_KATA : SCRIPT_HIRA;
        var diff = syncWeight(stats, b, bFocus) - syncWeight(stats, a, aFocus);
        return diff || (a.index - b.index);
      });
    }

    var seq = [];
    var used = {};
    function addPair(pair) {
      if (!pair || seq.length >= SESSION_LEN) return;
      seq.push(pair);
      var key = pair.hira + '|' + pair.kata;
      used[key] = (used[key] || 0) + 1;
    }

    // 1) First pass over the current Gojuon row, in canonical order.
    for (var fp = 0; fp < focusPairs.length; fp++) addPair(focusPairs[fp]);

    // 2) Due / weak / katakana-lagging pairs from already-started rows.
    var reviewBudget = Math.max(0, SESSION_LEN - focusPairs.length * 2);
    var reviews = [];
    for (var rr = 0; rr < focusIdx; rr++) {
      for (var rp2 = 0; rp2 < rows[rr].pairs.length; rp2++) {
        var rw = rows[rr].pairs[rp2];
        var hM = hiraM(rw), kM = kataM(rw);
        var weak = weakFromStats(stats, rw.hira) || weakFromStats(stats, rw.kata);
        var due = dueFromStats(stats, rw.hira) || dueFromStats(stats, rw.kata);
        var lag = kM < hM;
        if (!weak && !due && !lag) continue;
        reviews.push({
          pair: rw,
          score: (weak ? 3 : 0) + (due ? 2 : 0) + (lag ? 1.8 : 0),
          weight: syncWeight(stats, rw, lag ? SCRIPT_KATA : SCRIPT_HIRA),
          index: rw.index
        });
      }
    }
    reviews.sort(function (a, b) {
      return (b.score - a.score) || (b.weight - a.weight) || (a.index - b.index);
    });
    for (var rv = 0; rv < reviews.length && rv < reviewBudget; rv++) addPair(reviews[rv].pair);

    // 3) Second pass over the focus row so both scripts are reinforced.
    for (var fp2 = 0; fp2 < focusPairs.length; fp2++) addPair(focusPairs[fp2]);

    // 4) Only then move into unseen pairs from the next rows, in row order.
    for (var nr = focusIdx + 1; nr < rows.length && seq.length < SESSION_LEN; nr++) {
      for (var np = 0; np < rows[nr].pairs.length && seq.length < SESSION_LEN; np++) {
        var next = rows[nr].pairs[np];
        if (hiraM(next) > 0 || kataM(next) > 0) continue;
        addPair(next);
      }
    }

    // 5) Safety fill, still honouring the 1.8x katakana catch-up weight.
    var guard = 0;
    while (seq.length < SESSION_LEN && guard++ < 240) {
      var minUse = Infinity;
      for (var au = 0; au < allPairs.length; au++) {
        var uk = allPairs[au].hira + '|' + allPairs[au].kata;
        if ((used[uk] || 0) < minUse) minUse = used[uk] || 0;
      }
      var pool = [];
      for (var ap = 0; ap < allPairs.length; ap++) {
        var pk = allPairs[ap].hira + '|' + allPairs[ap].kata;
        if ((used[pk] || 0) === minUse) pool.push(allPairs[ap]);
      }
      var pick = weightedPair(pool, stats, SCRIPT_KATA);
      if (!pick) break;
      addPair(pick);
    }

    var taught = {};
    var seenType = {};
    var firstType = {};
    var cycle = ['listen-hira', 'listen-kata', 'hira-to-kata', 'kata-to-hira'];

    function mirrorType(type) {
      if (type === 'listen-hira') return 'listen-kata';
      if (type === 'listen-kata') return 'listen-hira';
      if (type === 'hira-to-kata') return 'kata-to-hira';
      return 'hira-to-kata';
    }

    function typeFocus(type) {
      return (type === 'listen-hira' || type === 'kata-to-hira') ? SCRIPT_HIRA : SCRIPT_KATA;
    }

    for (var qi = 0; qi < seq.length; qi++) {
      var qp = seq[qi];
      var qh = hiraM(qp), qk = kataM(qp);
      var qkey = qp.hira + '|' + qp.kata;
      var occurrence = seenType[qkey] || 0;
      var type;
      if (occurrence === 0) {
        type = cycle[qi % cycle.length];
        // First exposure leans toward the script that is lagging.
        if (qk < qh && typeFocus(type) !== SCRIPT_KATA) type = mirrorType(type);
        else if (qh < qk && typeFocus(type) !== SCRIPT_HIRA) type = mirrorType(type);
        firstType[qkey] = type;
      } else {
        // Second exposure always checks the complementary script.
        type = mirrorType(firstType[qkey] || cycle[qi % cycle.length]);
      }
      seenType[qkey] = occurrence + 1;
      var teach = qh === 0 && qk === 0 && !taught[qkey];
      if (teach) taught[qkey] = 1;
      queue.push(makeQuestion(qp, type, teach));
    }
    return queue;
  }

  function buildWeakQueue() {
    var stats = getStats();
    var entries = [];
    kanaPairs().forEach(function (p) {
      entries.push({ pair: p, script: SCRIPT_HIRA, char: p.hira });
      entries.push({ pair: p, script: SCRIPT_KATA, char: p.kata });
    });
    var weak = [], unseen = [], rest = [];
    entries.forEach(function (e) {
      if (weakFromStats(stats, e.char)) weak.push(e);
      else if (masteredOf(stats, e.char) === 0) unseen.push(e);
      else rest.push(e);
    });
    weak.sort(function (a, b) {
      var ai = itemOf(stats, a.char) || {};
      var bi = itemOf(stats, b.char) || {};
      return num(bi.wrong) - num(ai.wrong);
    });
    var ordered = weak.concat(unseen, shuffle(rest));
    var queue = [];
    var seen = {};
    ordered.forEach(function (e) {
      if (queue.length >= SESSION_LEN || seen[e.char]) return;
      seen[e.char] = 1;
      var listen = queue.length % 2 === 0;
      var type;
      if (e.script === SCRIPT_HIRA) type = listen ? 'listen-hira' : 'kata-to-hira';
      else type = listen ? 'listen-kata' : 'hira-to-kata';
      queue.push(makeQuestion(e.pair, type, false));
    });

    var guard = 0;
    while (queue.length < SESSION_LEN && guard < 60) {
      guard++;
      var p = kanaPairs()[Math.floor(Math.random() * kanaPairs().length)];
      if (!p) break;
      var script = Math.random() < 0.5 ? SCRIPT_HIRA : SCRIPT_KATA;
      var type2 = script === SCRIPT_HIRA
        ? (queue.length % 2 === 0 ? 'listen-hira' : 'kata-to-hira')
        : (queue.length % 2 === 0 ? 'listen-kata' : 'hira-to-kata');
      queue.push(makeQuestion(p, type2, false));
    }
    return queue;
  }

  function startSync() {
    teardown();
    ensureStyles();
    S = {
      mode: 'sync',
      dead: false,
      phase: 'quiz',
      queue: buildSyncQueue(),
      idx: 0,
      current: null,
      answered: false,
      pickedIndex: -1,
      correct: 0,
      answeredCount: 0,
      combo: 0,
      bestCombo: 0,
      missed: [],
      // 错音回炉: wrong answers re-queue (max 2 passes) before the stage clears.
      missedQs: [],
      inRetry: false,
      retryPass: 0,
      stillMissedQs: [],
      retrySource: [],
      autoTimer: null,
      nextTimer: null,
      timer: null
    };
    if (YQ.Recall && S.queue.length>1) {
      var review=YQ.Recall.plan({stage:'S0',excludeIds:S.queue.map(function(q){return 'k:'+q.answerChar;})});
      if (review) S.queue.push({review:review,choices:review.options,answerIndex:review.answer,
        answerChar:review.options[review.answer],autoChar:review.speak});
    }
    if (!setRoot(quizShell('sync'), 'kdr-mode-sync')) return;
    if (!S.queue.length) {
      setHtml('kdr-stage', '<div class="kdr-empty">暂无假名数据，请先加载五十音表。</div>');
      return;
    }
    loadQuizQuestion(0);
  }

  function startWeak() {
    teardown();
    ensureStyles();
    S = {
      mode: 'weak',
      dead: false,
      phase: 'quiz',
      queue: buildWeakQueue(),
      idx: 0,
      current: null,
      answered: false,
      pickedIndex: -1,
      correct: 0,
      answeredCount: 0,
      combo: 0,
      bestCombo: 0,
      missed: [],
      // 错音回炉: wrong answers re-queue (max 2 passes) before the stage clears.
      missedQs: [],
      inRetry: false,
      retryPass: 0,
      stillMissedQs: [],
      retrySource: [],
      autoTimer: null,
      nextTimer: null,
      timer: null
    };
    if (!setRoot(quizShell('weak'), 'kdr-mode-weak')) return;
    if (!S.queue.length) {
      setHtml('kdr-stage', '<div class="kdr-empty">暂无假名数据，请先加载五十音表。</div>');
      return;
    }
    loadQuizQuestion(0);
  }

  function updateQuizHud() {
    if (!S) return;
    setText('kdr-progress', (S.idx + 1) + ' / ' + S.queue.length);
  }

  function loadQuizQuestion(index) {
    if (!S || S.dead) return;
    S.idx = index;
    S.answered = false;
    S.pickedIndex = -1;
    var q = S.queue[index];
    if (!q) { finishQuiz(); return; }
    if(YQ.stopSpeak)YQ.stopSpeak();
    S.current = q;
    if (S.mode === 'sync' && q.teach && !q.taught) {
      renderSyncTeach(q);
      updateQuizHud();
      autoSpeakPair(q.pair);
      return;
    }
    renderQuizStage();
    updateQuizHud();
    if(!q.review)autoSpeakText(q.autoChar);
  }

  // One-line compact origin: drop the parenthetical evolution note and show
  // "source→kana" (衣→え / 江→エ) so each half of the strip stays single-line.
  function compactOrigin(ch, origin) {
    var base = String(origin || '')
      .replace(/（[^）]*）/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\s+/g, '');
    if (!base) return String(ch || '');
    if (base.length > 8) base = base.slice(0, 8) + '…';
    return base + '→' + ch;
  }

  // Ultra-compact horizontal pair strip: each half shows the big 32px kana,
  // its romaji, a one-line origin and a crisp monochrome speaker button.
  function pairStripHtml(h, k) {
    return '<div class="kdr-pair-strip" role="group" aria-label="平片假名配对">' +
      '<div class="kps-side hira">' +
        '<b class="kps-char">' + esc(h.char) + '</b>' +
        '<span class="kps-meta"><em>' + esc(h.romaji || '—') + '</em>' +
          '<small>' + esc(compactOrigin(h.char, h.origin)) + '</small></span>' +
        speakerButton(h.char, 'kdr-speak-inline kps-speak') +
      '</div>' +
      '<span class="kps-link" aria-hidden="true">⇄</span>' +
      '<div class="kps-side kata">' +
        '<b class="kps-char">' + esc(k.char) + '</b>' +
        '<span class="kps-meta"><em>' + esc(k.romaji || '—') + '</em>' +
          '<small>' + esc(compactOrigin(k.char, k.origin)) + '</small></span>' +
        speakerButton(k.char, 'kdr-speak-inline kps-speak') +
      '</div>' +
    '</div>';
  }

  // Collapsed-by-default mnemonic fold: one quiet 30px toggle row. Tapping
  // expands the full story inside a capped, scrollable body so the writing
  // canvas is never pushed off-screen by default.
  function mnemFoldHtml(h, k) {
    return '<details class="kdr-mnem-fold">' +
      '<summary>字源口诀 <span class="kdr-fold-caret" aria-hidden="true">▾</span></summary>' +
      '<div class="kdr-mnem-body">' +
        '<p><span class="kdr-mnem-tag">平</span>' + esc(h.mnemonic) + '</p>' +
        '<p><span class="kdr-mnem-tag">片</span>' + esc(k.mnemonic) + '</p>' +
        '<p class="kdr-mnem-tip"><b>发音</b> ' + esc(h.tip) + '</p>' +
      '</div>' +
    '</details>';
  }

  function teachHtml(q) {
    var h = aidFor(q.pair.hira);
    var k = aidFor(q.pair.kata);
    var hasTrace = hasTraceForPair(q.pair);
    // No "NEW PAIR" heading and no bottom instruction paragraph when tracing
    // is mounted: the compact strip + fold + canvas must own the whole screen.
    return '<div class="kdr-teach">' +
      pairStripHtml(h, k) +
      mnemFoldHtml(h, k) +
      (hasTrace ? '<div id="kdr-trace-mount" class="kdr-trace-host"></div>' : '') +
      (hasTrace
        ? ''
        : '<div class="mp-tip">先听一遍这一对同音假名：平假名更圆润，片假名更方折。记住字形后，用这一题检验。</div>') +
      (hasTrace
        ? '<div class="kdr-teach-actions">' +
            '<button type="button" id="kdr-teach-skip" class="kdr-skip-trace" data-act="kdSyncTeachSkip">暂时不方便手写，直接答题 →</button>' +
          '</div>'
        : '') +
    '</div>';
  }

  function renderSyncTeach(q) {
    if (YQ.KanaTrace && YQ.KanaTrace.unmount) YQ.KanaTrace.unmount('kdr-trace-mount');
    q.traceBothDone = false;
    q.traceDoneCount = 0;
    q.traceHiraDone = false;
    q.traceKataDone = false;
    q.traceCtrl = null;
    setHtml('kdr-stage', teachHtml(q));
    if (S) S.traceCtrl = null;
    syncThumbDock();
    if (!byId('kdr-trace-mount') || !YQ.KanaTrace ||
        typeof YQ.KanaTrace.mountDualWidget !== 'function') {
      maybeTriggerDrillGuide('kana-teach');
      return;
    }

    var ctrl = YQ.KanaTrace.mountDualWidget('kdr-trace-mount', {
      hira: q.pair.hira,
      kata: q.pair.kata,
      compact: true,
      autoDemo: true,
      autoDemoDelay: 520,
      onStateChange: function (st) {
        if (!S || S.dead || S.current !== q) return;
        st = st || {};
        q.traceBothDone = !!st.bothDone;
        q.traceDoneCount = num(st.doneCount);
        q.traceHiraDone = !!st.hiraDone;
        q.traceKataDone = !!st.kataDone;
        syncThumbDock();
      }
    });
    if (S) S.traceCtrl = ctrl || null;
    syncThumbDock();
    maybeTriggerDrillGuide('kana-teach');
  }

  function questionHtml(q) {
    var conversion = q.type === 'hira-to-kata' || q.type === 'kata-to-hira';
    var kind = TYPE_LABEL[q.type] || '听音选假名';
    var prompt;
    if (q.review) {
      kind='随课复习 · '+q.review.recall.type+' · 不影响通关';
      prompt='<div class="kdr-showbox"><div class="kdr-show-char">'+esc(q.review.head)+'</div><div class="kdr-show-sub">'+esc(q.review.hint)+'</div><button class="kdr-audio-btn" data-act="kdReplay" aria-label="重听题目">'+speakerIcon()+'</button></div>';
    } else if (conversion) {
      prompt = '<div class="kdr-showbox">' +
        '<div class="kdr-show-char">' + esc(q.promptChar) + '</div>' +
        '<div class="kdr-show-sub">' + esc(kind) + ' · 听发音再选择</div>' +
        '<button type="button" class="kdr-audio-btn" data-act="kdReplay" aria-label="重听发音">' +
          speakerIcon() + '</button>' +
      '</div>';
    } else {
      prompt = '<div class="kdr-audio-box">' +
        '<button type="button" class="kdr-audio-btn" data-act="kdReplay" aria-label="重听发音">' +
          speakerIcon() + '</button>' +
        '<div class="kdr-audio-hint">听发音，选出正确的' + esc(scriptLabel(q.answerScript)) + '</div>' +
      '</div>';
    }

    var buttons = q.choices.map(function (ch, i) {
      var cls = 'sprint-opt kdr-choice';
      if (S.answered) {
        if (i === q.answerIndex) cls += ' right';
        else if (i === S.pickedIndex) cls += ' wrong';
      }
      return '<button type="button" class="' + cls + '" data-act="kdAnswer" data-i="' + i + '"' +
        (S.answered ? ' disabled' : '') + '>' + esc(ch) + '</button>';
    }).join('');

    var feedback = '';
    if (S.answered && q.review) {
      var right=S.pickedIndex===q.answerIndex;
      feedback='<div id="kdr-feedback" class="kdr-feedback drill-feedback '+(right?'good':'bad')+'">'+(right?'✓ 回答正确':'再看一次')+' · '+esc(q.review.head)+' — '+esc(q.answerChar)+'</div>';
    } else if (S.answered) {
      var picked = S.pickedIndex >= 0 ? q.choices[S.pickedIndex] : '';
      var ok = picked === q.answerChar;
      var aid = aidFor(q.answerChar);
      feedback = '<div id="kdr-feedback" class="kdr-feedback drill-feedback ' +
        (ok ? 'good' : 'bad') + (S.mode === 'sync' ? ' sync' : '') + '">' +
        '<div class="kdr-feedback-head">' +
          '<b>' + (ok ? '✓ 回答正确' : '✗ 差一点') + '</b>' +
          '<span>' + esc(TYPE_LABEL[q.type] || '') + '</span>' +
        '</div>' +
        dualBadge(q.pair) +
        '<div class="kana-aid-row"><b>读音</b><span>' + esc(q.answerChar) + ' · ' +
          esc(q.pair.romaji) + ' · ' + esc(scriptLabel(q.answerScript)) + '</span></div>' +
        '<div class="kana-aid-row"><b>记忆</b><span>' + esc(aid.mnemonic) + '</span></div>' +
        (ok ? '' : wrongCompareHtml(q.answerChar, picked, q)) +
      '</div>';
    }

    return (S.inRetry ? retryPillHtml() : '') +
    '<div class="kdr-play' + (S.answered ? ' is-answered' : '') + '">' +
      '<div class="kdr-prompt-zone">' +
        '<div class="kdr-qmeta"><span class="kh-kicker">' + esc(kind) + '</span>' +
          '<span class="kdr-qcount">' + (S.idx + 1) + ' / ' + S.queue.length + '</span></div>' +
        prompt +
      '</div>' +
      '<div class="sprint-grid kdr-choice-grid" role="group" aria-label="假名选项">' + buttons + '</div>' +
      feedback +
    '</div>';
  }

  function wrongCompareHtml(targetChar, chosenChar, q) {
    if (!chosenChar || chosenChar === targetChar) return '';
    var target = aidFor(targetChar);
    var chosen = aidFor(chosenChar);
    return '<div class="kdr-conf-title"><span>易混对比 · 为什么不是它？</span><small>目标 vs 你选的</small></div>' +
      '<div class="kana-dual-pair kdr-wrong-pair">' +
        '<div class="kdp-side hira">' +
          '<span class="kdp-tag">目标</span>' +
          '<b>' + esc(target.char) + '</b><small>' + esc(target.romaji || '—') + '</small>' +
          '<p>' + esc(target.mnemonic) + '</p>' +
          speakerButton(target.char) +
        '</div>' +
        '<div class="kdp-arrow">VS</div>' +
        '<div class="kdp-side kata">' +
          '<span class="kdp-tag">你选的</span>' +
          '<b>' + esc(chosen.char) + '</b><small>' + esc(chosen.romaji || '—') + '</small>' +
          '<p>' + esc(chosen.mnemonic) + '</p>' +
          speakerButton(chosen.char) +
        '</div>' +
      '</div>' +
      '<div class="mp-tip"><b>区别</b> · ' + esc(target.tip) + '<br>' + esc(chosen.tip) + '</div>' +
      (q && q.pair ? '<div class="kdr-tip-line">配对记忆：' + esc(q.pair.hira) + ' ⇄ ' +
        esc(q.pair.kata) + ' · ' + esc(q.pair.romaji) + '</div>' : '');
  }

  function renderQuizStage() {
    if (!S || S.dead || !S.current) return;
    var q = S.current;
    if (S.mode === 'sync' && q.teach && !q.taught) {
      renderSyncTeach(q);
      return;
    }
    setHtml('kdr-stage', questionHtml(q));
    syncThumbDock();
    if (!S.answered) maybeTriggerDrillGuide('kana-drill');
  }

  function answerQuiz(index) {
    if (!S || S.dead || S.phase !== 'quiz' || S.answered) return;
    if (S.mode !== 'sync' && S.mode !== 'weak') return;
    var q = S.current;
    if (!q || !q.choices || !isFinite(index) || index < 0 || index >= q.choices.length) return;
    var picked = q.choices[index];
    var ok = picked === q.answerChar;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    S.answered = true;
    S.pickedIndex = index;
    if (q.review) {
      YQ.Recall.answer(q.review,ok);
      renderQuizStage();updateQuizHud();scrollToFeedback();return;
    }
    S.answeredCount++;
    if (ok) {
      S.correct++;
      S.combo++;
      if (S.combo > S.bestCombo) S.bestCombo = S.combo;
      sfxCorrect(S.combo);
    } else {
      S.combo = 0;
      sfxWrong();
      addMissed(q);
      addMissedQ(q);
    }
    recordResult(q.answerChar, ok);
    if (YQ.Coach) YQ.Coach.record('k:'+q.answerChar,'kana',ok);
    recordStudy(ok);
    haptic(ok ? 12 : 18);
    renderQuizStage();
    updateQuizHud();
    scrollToFeedback();
  }

  function nextQuiz() {
    if (!S || S.dead || S.phase !== 'quiz') return;
    if (S.mode === 'sync' && S.current && S.current.teach && !S.current.taught) {
      if (S.traceCtrl && !S.current.traceBothDone) {
        if (S.traceCtrl.pulsePending) S.traceCtrl.pulsePending();
        toast('请先描红写完平假名和片假名两个假名');
        return;
      }
      if (YQ.KanaTrace && YQ.KanaTrace.unmount) YQ.KanaTrace.unmount();
      S.traceCtrl = null;
      S.current.taught = true;
      renderQuizStage();
      autoSpeakText(S.current.autoChar);
      return;
    }
    if (!S.answered) {
      toast('先选一个答案');
      return;
    }
    S.idx++;
    if (S.idx >= S.queue.length) finishQuiz();
    else loadQuizQuestion(S.idx);
  }

  /** Swap the active queue for a 错音回炉 pass and restart from question 0. */
  function enterRetryQuiz(questions, pass) {
    S.inRetry = true;
    S.retryPass = pass;
    S.queue = questions;
    S.idx = 0;
    S.phase = 'quiz';
    S.current = null;
    S.answered = false;
    S.pickedIndex = -1;
    S.stillMissedQs = [];
    S.retrySource = questions;
    loadQuizQuestion(0);
  }

  function finishQuiz() {
    if (!S || S.dead || S.phase === 'result') return;
    // 错音回炉: never end while missed kana remain unmastered (max 2 passes).
    if (!S.inRetry && S.missedQs.length > 0) {
      toast('还有 ' + S.missedQs.length + ' 个易混假名，做对就通关！');
      enterRetryQuiz(S.missedQs.slice(), 1);
      return;
    }
    if (S.inRetry && S.stillMissedQs.length > 0 && S.retryPass < 2) {
      var again = S.stillMissedQs.slice();
      toast('再巩固最后 ' + again.length + ' 个易混假名！');
      enterRetryQuiz(again, S.retryPass + 1);
      return;
    }
    S.phase = 'result';
    clearSessionTimers();
    if (YQ && typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) {}
    }
    setRoot(quizResultHtml(S.mode), 'kdr-result-mode');
    sfxVictory();
    // Unlock the next stage ONLY when the re-drill loop is fully conquered.
    if (!S._cpCompleted && quizPassed()) {
      S._cpCompleted = true;
      if (global.YQ && typeof global.YQ.completeCampaignNode === 'function') {
        global.YQ.completeCampaignNode('kana');
      }
    }
  }

  /** Result CTA: fresh drill of only the kana still unmastered. */
  function retryMissedKana() {
    if (!S || S.dead) return;
    var list = retryRemainingQs().slice();
    if (!list.length) {
      toast('没有需要重练的假名');
      return;
    }
    var mode = S.mode;
    if (YQ.KanaTrace && YQ.KanaTrace.unmount) YQ.KanaTrace.unmount();
    startMode(mode);
    if (!S || S.dead || S.phase !== 'quiz') return;
    setRoot(quizShell(mode), 'kdr-mode-' + mode);
    enterRetryQuiz(list, 1);
    toast('重练 ' + list.length + ' 个易混假名，做对就通关！');
  }

  /** Leave the unfinished node (no unlock) and head home. */
  function leaveKanaNode() {
    if (YQ && typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) {}
    }
    if (global.YQ && typeof global.YQ.cancelCampaignNode === 'function') {
      try { global.YQ.cancelCampaignNode(); } catch (e2) {}
    }
    teardown();
    if (YQ && typeof YQ.go === 'function') YQ.go('/home', true);
    else if (global.location) global.location.hash = '#/home';
  }

  function quizResultHtml(mode) {
    var total = S.answeredCount || SESSION_LEN;
    var accuracy = S.answeredCount ? Math.round((S.correct / S.answeredCount) * 100) : 0;
    var title = mode === 'sync' ? '⚡ 平片同步完成' : '🎯 薄弱专练完成';
    var missed = S.missed.map(function (m) {
      return '<div class="kdr-missed-row">' +
        '<span class="kdr-missed-char">' + esc(m.char) + '</span>' +
        '<span class="kdr-missed-meta">' + esc(scriptLabel(m.script)) + ' · ' + esc(m.romaji || '') + '</span>' +
        speakerButton(m.char) +
      '</div>';
    }).join('');
    return hudTop('SESSION COMPLETE', title,
        '<div class="kdr-hud-stat"><b>' + S.correct + '</b><span>答对</span></div>') +
      '<div class="kdr-wrap">' +
        '<div class="kdr-result">' +
          '<div class="kdr-result-kicker">' + (mode === 'sync' ? 'DUAL-SCRIPT SYNC' : 'WEAK FOCUS') + ' // '+total+' Q' +
            (S.inRetry ? ' · 错音回炉' : '') + '</div>' +
          '<div class="kdr-result-title">' + (mode === 'sync' ? '平片双线推进' : '薄弱点攻坚完成') + '</div>' +
          '<div class="kdr-result-score">' + S.correct + '<small> / ' + total + '</small></div>' +
          '<div class="kdr-result-sub">正确率 ' + accuracy + '% · 最佳连击 ' + S.bestCombo +
            ' · 作答 ' + S.answeredCount + ' 题</div>' +
          '<div class="kdr-result-stats">' +
            '<div><b>' + accuracy + '%</b><span>正确率</span></div>' +
            '<div><b>' + S.bestCombo + '</b><span>最佳连击</span></div>' +
            '<div><b>' + S.missed.length + '</b><span>待复习</span></div>' +
          '</div>' +
          '<div class="kdr-missed">' +
            '<div class="kdr-conf-title"><span>需要再听一遍</span><small>配对记忆会自动进入薄弱池</small></div>' +
            (missed || '<div class="kdr-empty">本轮没有错字，保持这个节奏！</div>') +
          '</div>' +
          (quizPassed()
            ? '<div class="kdr-result-actions">' +
                '<button type="button" class="btn primary" data-act="kdRestartMode" data-mode="' + mode + '">再来一局</button>' +
                '<button type="button" class="btn ghost" data-act="kdMissedDrill"' +
                  (S.missed.length ? '' : ' disabled') + '>专练错字</button>' +
                '<button type="button" class="btn ghost" data-act="kdHome">返回首页</button>' +
              '</div>'
            : retryGateHtml()) +
          handoffCard(mode) +
        '</div>' +
      '</div>';
  }

  // -------------------------------------------------------------------------
  // detail aid interactions + shared speech actions
  // -------------------------------------------------------------------------
  function speakSlowEl(el) {
    var text = el && el.getAttribute ? el.getAttribute('data-text') : '';
    var mora = singleMora(text);
    if (!mora) return;
    sayKana(mora, { rate: 0.72, user: true, el: el });
    haptic(8);
  }

  function compareChip(el) {
    var char = el.getAttribute('data-char') || '';
    var wrap = closestEl(el, '.kana-aid');
    if (!wrap || !char) return;
    var hira = wrap.getAttribute('data-hira') || '';
    var kata = wrap.getAttribute('data-kata') || '';
    var current = isKata(char) ? kata : hira;
    if (!current || current === char) current = isKata(char) ? hira : kata;
    if (!current || current === char) return;
    var box = wrap.querySelector('.kdr-compare-box');
    if (!box) return;
    box.hidden = false;
    box.innerHTML = comparisonHtml(current, char);
    var chips = wrap.querySelectorAll('.kana-conf-chip');
    for (var i = 0; i < chips.length; i++) chips[i].classList.remove('on');
    el.classList.add('on');
    if (box.scrollIntoView) {
      setTimeout(function () {
        try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
        catch (e) { try { box.scrollIntoView(false); } catch (e2) {} }
      }, 30);
    }
    haptic(8);
  }

  function speakCurrent(slow, el) {
    if (!S || S.dead) return;
    if (S.autoTimer) { clearTimeout(S.autoTimer); S.autoTimer = null; }
    var text = '';
    if (S.mode === 'pairs') {
      if (S.current) {
        var side = S.current.target;
        var s = S.current.pair[side];
        text = s ? (s.hira || s.ja) : '';
      }
      if (!text) return;
      var pairOpts = { user: true, rate: slow ? 0.72 : 0.88 };
      if (el) pairOpts.el = el;
      sayWord(text, pairOpts);
      return;
    }
    if (S.current) {
      text = S.current.autoChar || S.current.char || S.current.answerChar || '';
    }
    if (!text) return;
    var opts = { user: true };
    if (slow) opts.rate = 0.72;
    if (el) opts.el = el;
    if(S.current && S.current.review && !S.current.review.isKana){
      opts.isJa=true;opts.reading=S.current.review.reading;YQ.speak(text,opts);
    } else sayKana(text, opts);
  }

  function nextFromDock() {
    if (!S || S.dead) return;
    if (S.phase === 'result') return;
    if (S.mode === 'sprint') {
      if (S.nextTimer) { clearTimeout(S.nextTimer); S.nextTimer = null; }
      S.locked = false;
      S.flash = null;
      loadSprintQuestion();
    } else if (S.mode === 'pairs') {
      nextPair();
    } else if (S.mode === 'sync' || S.mode === 'weak') {
      nextQuiz();
    }
  }

  // -------------------------------------------------------------------------
  // actions
  // -------------------------------------------------------------------------
  function bindActions() {
    if (!YQ || typeof YQ.action !== 'function') return;

    YQ.action('kdOpenMode', function (el) {
      var mode = normalizeMode(el.getAttribute('data-mode') || el.getAttribute('data-kana-mode') || 'sync');
      if (mode === 'sprint') openSprint();
      else if (mode === 'pairs') openMinimalPairs();
      else if (mode === 'weak') openWeakDrill();
      else openSyncDrill();
    });

    YQ.action('kdExit', function () {
      var completed = !!(S && S._cpCompleted);
      if (YQ && typeof YQ.stopSpeak === 'function') {
        try { YQ.stopSpeak(); } catch (e) {}
      }
      if (!completed && global.YQ && typeof global.YQ.cancelCampaignNode === 'function') {
        try { global.YQ.cancelCampaignNode(); } catch (e2) {}
      }
      teardown();
      if (YQ && typeof YQ.back === 'function') YQ.back('/learn/kana');
      else if (YQ && typeof YQ.go === 'function') YQ.go('/learn/kana');
    });

    YQ.action('kdHome', function () {
      if (YQ && typeof YQ.stopSpeak === 'function') {
        try { YQ.stopSpeak(); } catch (e) {}
      }
      teardown();
      if (YQ && typeof YQ.go === 'function') YQ.go('/home', true);
      else if (global.location) global.location.hash = '#/home';
    });

    YQ.action('kdGuide', function () {
      var g = global.YQ_GUIDE;
      if (!g || typeof g.open !== 'function') {
        toast('练习引导暂时不可用');
        return;
      }
      var guideId = 'kana-drill';
      if (S && !S.dead && S.mode === 'sync' && S.current &&
          S.current.teach && !S.current.taught && guideIdExists('kana-teach')) {
        guideId = 'kana-teach';
      }
      try {
        if (g.open(guideId, true) === false && guideId !== 'kana-drill') {
          g.open('kana-drill', true);
        }
      } catch (e) {
        toast('练习引导暂时不可用');
      }
    });

    YQ.action('kdReplay', function (el) { speakCurrent(false, el); });
    YQ.action('kdSlow', function (el) { speakCurrent(true, el); });
    YQ.action('kdNext', function () { nextFromDock(); });

    YQ.action('kdSpeakSlow', function (el) { speakSlowEl(el); });
    YQ.action('kdCompare', function (el) { compareChip(el); });

    YQ.action('kdSprintPick', function (el) {
      answerSprint(Number(el.getAttribute('data-i')));
    });

    YQ.action('kdSprintScript', function (el) {
      if (!S || S.dead || S.mode !== 'sprint') return;
      var v = el.getAttribute('data-v');
      if (v !== 'mixed' && v !== 'hira' && v !== 'kata') return;
      S.scriptMode = v;
      saveSprintPreference(v);
      var buttons = global.document ? global.document.querySelectorAll('.kdr-toolbar [data-act="kdSprintScript"]') : [];
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].className = 'seg-btn' + (buttons[i].getAttribute('data-v') === v ? ' on' : '');
      }
      haptic(8);
    });

    YQ.action('kdSprintAgain', function () { startSprint(); });

    YQ.action('kdPairPick', function (el) {
      answerPair(el.getAttribute('data-side'));
    });

    YQ.action('kdPairCategory', function (el) {
      setPairCategory(el.getAttribute('data-v'));
    });

    YQ.action('kdPairReplay', function (el) {
      replayPair(el.getAttribute('data-side'), false, el);
    });

    YQ.action('kdPairCompareSlow', function () {
      comparePairSlow();
    });

    YQ.action('kdAnswer', function (el) {
      answerQuiz(Number(el.getAttribute('data-i')));
    });

    YQ.action('kdSyncTeachDone', function () {
      if (!S || S.dead || S.mode !== 'sync' || !S.current) return;
      if (S.traceCtrl && !S.current.traceBothDone) {
        var st = S.traceCtrl.getState ? S.traceCtrl.getState() : null;
        if (st && !st.bothDone) {
          if (S.traceCtrl.pulsePending) S.traceCtrl.pulsePending();
          if (st.doneCount === 1) {
            var miss = !st.hiraDone ? ('平假名「' + S.current.pair.hira + '」') : ('片假名「' + S.current.pair.kata + '」');
            toast('两个假名都要书写哦！请把' + miss + '也描红写完');
          } else {
            toast('请先在手写格里描红写完「' + S.current.pair.hira + '」和「' + S.current.pair.kata + '」两个假名');
          }
          haptic(14);
          return;
        }
      }
      if (YQ.KanaTrace && YQ.KanaTrace.unmount) YQ.KanaTrace.unmount();
      S.traceCtrl = null;
      S.current.taught = true;
      renderQuizStage();
      autoSpeakText(S.current.autoChar);
      haptic(8);
    });

    YQ.action('kdSyncTeachSkip', function () {
      if (!S || S.dead || S.mode !== 'sync' || !S.current) return;
      if (YQ.KanaTrace && YQ.KanaTrace.unmount) YQ.KanaTrace.unmount();
      S.traceCtrl = null;
      S.current.taught = true;
      renderQuizStage();
      autoSpeakText(S.current.autoChar);
      haptic(6);
    });

    YQ.action('kdRestartMode', function (el) {
      var mode = el.getAttribute('data-mode') || (S && S.mode) || 'sync';
      startMode(mode);
    });

    YQ.action('kdMissedDrill', function () {
      openWeakDrill();
    });

    YQ.action('kdRetryMissed', function () { retryMissedKana(); });
    YQ.action('kdLeaveNode', function () { leaveKanaNode(); });
  }

  // -------------------------------------------------------------------------
  // boot
  // -------------------------------------------------------------------------
  function cleanupSheetTrace() {
    if (!global.document || !YQ.KanaTrace || typeof YQ.KanaTrace.unmount !== 'function') return;
    var host = global.document.querySelector('#sheet .kt-sheet-host');
    if (!host) return;
    try { YQ.KanaTrace.unmount(host); } catch (e) {}
  }

  function bindCleanup() {
    if (!global.addEventListener) return;
    global.addEventListener('hashchange', function () {
      cleanupSheetTrace();
      // Tear down when leaving the drill. If we are entering (or switching
      // drill modes), keep the new session alive: the route handler owns the
      // old-session teardown and this listener may run before or after it.
      var hash = String((global.location && global.location.hash) || '').replace(/^#/, '');
      if (hash.indexOf('/kana-drill') !== 0) teardown();
    }, false);
    global.addEventListener('beforeunload', function () { teardown(); }, false);

    var mask = global.document && global.document.getElementById('sheet-mask');
    if (mask && global.MutationObserver) {
      var wasOpen = mask.classList.contains('open');
      try {
        new global.MutationObserver(function () {
          var open = mask.classList.contains('open');
          if (wasOpen && !open) cleanupSheetTrace();
          wasOpen = open;
        }).observe(mask, { attributes: true, attributeFilter: ['class'] });
      } catch (e) {}
    }
  }

  function installRoute() {
    if (typeof YQ.register !== 'function' && typeof YQ.route === 'function') {
      YQ.register = function (path, fn) { YQ.route(path, fn); };
    }
    if (typeof YQ.register === 'function') {
      YQ.register('/kana-drill', renderKanaDrillRoute);
    } else if (typeof YQ.route === 'function') {
      YQ.route('/kana-drill', renderKanaDrillRoute);
    }
  }

  ensureStyles();
  patchCore();
  bindActions();
  bindCleanup();
  installRoute();

  YQ.KanaDrills = {
    getStats: getStats,
    recordResult: recordResult,
    masteryLevel: masteryLevel,
    getLearnedChars: getLearnedChars,
    isWeak: isWeak,
    getDualProgress: getDualProgress,
    renderHeroSummary: renderHeroSummary,
    renderModeBar: renderModeBar,
    renderDetailAid: renderDetailAid,
    openSprint: openSprint,
    openMinimalPairs: openMinimalPairs,
    openWeakDrill: openWeakDrill,
    openSyncDrill: openSyncDrill
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));