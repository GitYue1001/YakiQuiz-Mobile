/* YakiQuiz — built-in Japanese 12-key keyboard (cross-flick + multi-tap)
   plus the interactive /flick-drill keyboard academy.
   Self-contained ES5 module: window.YQ_FLICK. */
(function (global) {
  'use strict';

  var doc = global.document || null;
  var YQ = global.YQ || null;

  var STYLE_ID = 'yq-flick-style';
  var CROSS_SIZE = 196;
  var DEFAULT_TAP_WINDOW = 700;
  var DEFAULT_HOLD_CLEAR = 450;
  var DEFAULT_FLICK_DIST = 18;

  // -------------------------------------------------------------------------
  // tiny helpers
  // -------------------------------------------------------------------------
  function byId(id) {
    return doc ? doc.getElementById(id) : null;
  }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function pad2(n) {
    var v = Math.floor(num(n));
    return v < 10 ? '0' + v : String(v);
  }

  function fmtTime(ms) {
    var total = Math.max(0, Math.floor(num(ms) / 1000));
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }

  function trim(s) {
    return String(s == null ? '' : s).replace(/^\s+|\s+$/g, '');
  }

  function esc(s) {
    if (global.YQ && typeof global.YQ.esc === 'function') {
      try { return global.YQ.esc(s); } catch (e) {}
    }
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function closest(el, selector) {
    while (el && el.nodeType === 3) el = el.parentNode;
    while (el && el !== doc) {
      if (el.nodeType === 1) {
        var hit = false;
        if (el.matches) hit = el.matches(selector);
        else if (el.msMatchesSelector) hit = el.msMatchesSelector(selector);
        else if (el.webkitMatchesSelector) hit = el.webkitMatchesSelector(selector);
        if (hit) return el;
      }
      el = el.parentNode;
    }
    return null;
  }

  function shuffle(arr) {
    var a = (arr || []).slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function haptic(ms) {
    var yq = global.YQ || YQ;
    if (yq && typeof yq.haptic === 'function') {
      try { yq.haptic(ms || 10); } catch (e) {}
    }
  }

  function sfx(name, arg) {
    var S = global.YQ_SFX;
    if (!S || typeof S[name] !== 'function') return;
    try { S[name](arg); } catch (e) {}
  }

  function speakerSvg() {
    var yq = global.YQ || YQ;
    if (yq && typeof yq.speakerIcon === 'function') {
      try { return yq.speakerIcon(); } catch (e) {}
    }
    return '♪';
  }

  // -------------------------------------------------------------------------
  // kana / script helpers
  // -------------------------------------------------------------------------
  function hiraToKataChar(ch) {
    if (!ch) return '';
    var c = ch.charCodeAt(0);
    if (c >= 0x3041 && c <= 0x3096) return String.fromCharCode(c + 0x60);
    return ch;
  }

  function kataToHiraChar(ch) {
    if (!ch) return '';
    var c = ch.charCodeAt(0);
    if (c >= 0x30A1 && c <= 0x30F6) return String.fromCharCode(c - 0x60);
    return ch;
  }

  function isKataChar(ch) {
    if (!ch) return false;
    var c = ch.charCodeAt(0);
    return c >= 0x30A1 && c <= 0x30F6;
  }

  function mapChars(str, fn) {
    var out = '';
    var s = String(str == null ? '' : str);
    for (var i = 0; i < s.length; i++) out += fn(s.charAt(i));
    return out;
  }

  function normCh(ch) {
    return kataToHiraChar(String(ch == null ? '' : ch).charAt(0));
  }

  function normStr(str) {
    return mapChars(String(str == null ? '' : str), kataToHiraChar);
  }

  function scriptChar(ch, script) {
    if (script === 'kata') return hiraToKataChar(ch);
    return ch;
  }

  var SPEAKABLE = /[\u3041-\u3096\u30A1-\u30FC]/;
  function speakChar(ch, opts) {
    if (!ch || !SPEAKABLE.test(ch)) return;
    if (opts && opts.speakOnKey === false) return;
    var yq = global.YQ || YQ;
    if (!yq || typeof yq.speak !== 'function') return;
    if (ch==='は' && opts && opts.value===opts.target && /^(こんにちは|こんばんは)$/.test(opts.target)) ch='わ';
    try { yq.speak(ch, { isKana: true }); } catch (e) {}
  }

  // -------------------------------------------------------------------------
  // 3x4 authentic Japanese keitai layout
  // -------------------------------------------------------------------------
  var KEYS = [
    { id: 'a', kind: 'kana', row: 0, col: 0, center: 'あ', left: 'い', up: 'う', right: 'え', down: 'お', cycle: ['あ', 'い', 'う', 'え', 'お'], sub: 'いうえお' },
    { id: 'ka', kind: 'kana', row: 0, col: 1, center: 'か', left: 'き', up: 'く', right: 'け', down: 'こ', cycle: ['か', 'き', 'く', 'け', 'こ'], sub: 'きくけこ' },
    { id: 'sa', kind: 'kana', row: 0, col: 2, center: 'さ', left: 'し', up: 'す', right: 'せ', down: 'そ', cycle: ['さ', 'し', 'す', 'せ', 'そ'], sub: 'しすせそ' },
    { id: 'ta', kind: 'kana', row: 1, col: 0, center: 'た', left: 'ち', up: 'つ', right: 'て', down: 'と', cycle: ['た', 'ち', 'つ', 'て', 'と'], sub: 'ちつてと' },
    { id: 'na', kind: 'kana', row: 1, col: 1, center: 'な', left: 'に', up: 'ぬ', right: 'ね', down: 'の', cycle: ['な', 'に', 'ぬ', 'ね', 'の'], sub: 'にぬねの' },
    { id: 'ha', kind: 'kana', row: 1, col: 2, center: 'は', left: 'ひ', up: 'ふ', right: 'へ', down: 'ほ', cycle: ['は', 'ひ', 'ふ', 'へ', 'ほ'], sub: 'ひふへほ' },
    { id: 'ma', kind: 'kana', row: 2, col: 0, center: 'ま', left: 'み', up: 'む', right: 'め', down: 'も', cycle: ['ま', 'み', 'む', 'め', 'も'], sub: 'みむめも' },
    { id: 'ya', kind: 'kana', row: 2, col: 1, center: 'や', left: '（', up: 'ゆ', right: '）', down: 'よ', cycle: ['や', 'ゆ', 'よ'], sub: '（ゆ）よ' },
    { id: 'ra', kind: 'kana', row: 2, col: 2, center: 'ら', left: 'り', up: 'る', right: 'れ', down: 'ろ', cycle: ['ら', 'り', 'る', 'れ', 'ろ'], sub: 'りるれろ' },
    { id: 'mod', kind: 'mod', row: 3, col: 0, center: '゛゜小', label: '゛゜小' },
    { id: 'wa', kind: 'kana', row: 3, col: 1, center: 'わ', left: 'を', up: 'ん', right: 'ー', down: '〜', cycle: ['わ', 'を', 'ん', 'ー'], sub: 'をんー〜' },
    { id: 'back', kind: 'back', row: 3, col: 2, center: '⌫', label: '⌫' }
  ];

  var KEY_ORDER = KEYS.slice().sort(function (a, b) {
    return a.row - b.row || a.col - b.col;
  });

  var KEY_BY_ID = {};
  for (var ki = 0; ki < KEYS.length; ki++) KEY_BY_ID[KEYS[ki].id] = KEYS[ki];

  // Modifier cycles. The first item is the unmodified base; every later item
  // is reached by pressing 「゛゜小」 on the previous one.
  var MOD_CYCLES = [
    ['か', 'が'], ['き', 'ぎ'], ['く', 'ぐ'], ['け', 'げ'], ['こ', 'ご'],
    ['さ', 'ざ'], ['し', 'じ'], ['す', 'ず'], ['せ', 'ぜ'], ['そ', 'ぞ'],
    ['た', 'だ'], ['ち', 'ぢ'], ['つ', 'っ', 'づ'], ['て', 'で'], ['と', 'ど'],
    ['は', 'ば', 'ぱ'], ['ひ', 'び', 'ぴ'], ['ふ', 'ぶ', 'ぷ'], ['へ', 'べ', 'ぺ'], ['ほ', 'ぼ', 'ぽ'],
    ['あ', 'ぁ'], ['い', 'ぃ'], ['う', 'ぅ', 'ゔ'], ['え', 'ぇ'], ['お', 'ぉ'],
    ['や', 'ゃ'], ['ゆ', 'ゅ'], ['よ', 'ょ'], ['わ', 'ゎ']
  ];

  var CHAR_INFO = {};
  (function buildCharMaps() {
    var dirs = ['center', 'left', 'up', 'right', 'down'];
    var i, j, key, dir, ch, idx, base, baseInfo, cycle;
    for (i = 0; i < KEYS.length; i++) {
      key = KEYS[i];
      if (key.kind !== 'kana') continue;
      for (j = 0; j < dirs.length; j++) {
        dir = dirs[j];
        ch = key[dir];
        if (!ch) continue;
        idx = key.cycle ? key.cycle.indexOf(ch) : -1;
        CHAR_INFO[ch] = {
          keyId: key.id,
          dir: dir,
          taps: idx >= 0 ? idx + 1 : 0,
          mods: 0,
          base: ch
        };
      }
    }
    for (i = 0; i < MOD_CYCLES.length; i++) {
      cycle = MOD_CYCLES[i];
      base = cycle[0];
      baseInfo = CHAR_INFO[base];
      if (!baseInfo) continue;
      for (j = 1; j < cycle.length; j++) {
        ch = cycle[j];
        if (CHAR_INFO[ch]) continue;
        CHAR_INFO[ch] = {
          keyId: baseInfo.keyId,
          dir: baseInfo.dir,
          taps: baseInfo.taps,
          mods: j,
          base: base
        };
      }
    }
  })();

  var ARROW = { center: '●', left: '←', up: '↑', right: '→', down: '↓' };

  function directionLabel(dir) {
    if (dir === 'left') return '左滑';
    if (dir === 'up') return '上滑';
    if (dir === 'right') return '右滑';
    if (dir === 'down') return '下滑';
    return '点按';
  }

  function modCycleOf(ch) {
    var h = normCh(ch);
    for (var i = 0; i < MOD_CYCLES.length; i++) {
      if (MOD_CYCLES[i].indexOf(h) >= 0) return MOD_CYCLES[i];
    }
    return null;
  }

  // How many forward 「゛゜小」 presses turn `typed` into `target`?
  // Returns -1 when it is not a valid in-progress form.
  function intermediateIndex(typed, target) {
    var cycle = modCycleOf(target);
    if (!cycle) return -1;
    var ti = cycle.indexOf(normCh(target));
    var yi = cycle.indexOf(normCh(typed));
    if (ti < 0 || yi < 0 || yi >= ti) return -1;
    return ti - yi;
  }

  // -------------------------------------------------------------------------
  // guide resolution
  // -------------------------------------------------------------------------
  function resolveGuide(value, target) {
    var v = String(value == null ? '' : value);
    var t = String(target == null ? '' : target);
    if (!t) return null;
    if (normStr(v) === normStr(t)) return { done: true };

    var n = v.length;
    if (n > t.length) {
      return {
        error: true,
        over: true,
        at: Math.max(0, t.length - 1),
        char: t.charAt(Math.max(0, t.length - 1))
      };
    }

    for (var i = 0; i < n - 1; i++) {
      if (normCh(v.charAt(i)) !== normCh(t.charAt(i))) {
        return { error: true, at: i, char: t.charAt(i) };
      }
    }

    if (n === 0) return { step: 'new', at: 0, char: t.charAt(0) };

    var p = n - 1;
    var typed = v.charAt(p);
    var want = t.charAt(p);
    if (normCh(typed) === normCh(want)) {
      if (n === t.length) return { done: true };
      return { step: 'new', at: n, char: t.charAt(n) };
    }

    var remaining = intermediateIndex(typed, want);
    if (remaining > 0) {
      return { step: 'mod', at: p, char: want, typed: typed, remaining: remaining };
    }
    return { error: true, at: p, char: want, typed: typed };
  }

  function nextExpectedKana(value, target) {
    var r = resolveGuide(value, target);
    if (!r || r.done || r.error) return '';
    return r.char;
  }

  function actionText(info, ch, suppressTaps, waitFirst) {
    if (!info) return '输入「' + ch + '」';
    var key = KEY_BY_ID[info.keyId];
    var keyName = key ? key.center : '';
    var out;
    if (info.dir === 'center') {
      out = (waitFirst ? '稍等 0.7 秒，再' : '') + '点「' + keyName + '」';
      if (info.taps > 1 && !suppressTaps) out += '连点 ' + info.taps + ' 下';
      return out + ' → ' + ch;
    }
    out = '按住「' + keyName + '」' + ARROW[info.dir] + ' ' + directionLabel(info.dir);
    if (info.taps > 1 && !suppressTaps) return out + '（或连点' + info.taps + '下）→ ' + ch;
    return out + ' → ' + ch;
  }

  function charMeta(ch) {
    var info = CHAR_INFO[normCh(ch)];
    if (!info) return '目标字符';
    var key = KEY_BY_ID[info.keyId];
    var parts = [key ? key.center + '行' : ''];
    parts.push(info.dir === 'center' ? '中心点按' : ARROW[info.dir] + ' ' + directionLabel(info.dir));
    if (info.taps > 1) parts.push('连点' + info.taps + '下');
    if (info.mods > 0) parts.push('゛゜小 ×' + info.mods);
    return parts.join(' · ');
  }

  // -------------------------------------------------------------------------
  // styles
  // -------------------------------------------------------------------------
  var STYLE = [
    '.fk-panel{--fk-key-h:56px;position:relative;background:var(--surface-soft,#F0F0ED);border:1px solid var(--line-strong,#CFCFC8);padding:8px;font-family:var(--font-sans,sans-serif);color:var(--ink,#18181B);}',
    '.fk-panel *{box-sizing:border-box;}',
    '.fk-panel button{font-family:inherit;color:inherit;}',
    '.fk-head{display:flex;align-items:center;gap:8px;padding:0 0 7px;border-bottom:1px solid var(--line,#E4E4DF);margin-bottom:7px;}',
    '.fk-brand{display:flex;flex-direction:column;min-width:0;flex:1;}',
    '.fk-brand b{font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(13px * var(--fz, 1));letter-spacing:.18em;line-height:1;}',
    '.fk-brand span{font-family:var(--font-mono,monospace);font-size:calc(8.5px * var(--fz, 1));letter-spacing:.07em;color:var(--ink3,#7A7C83);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.fk-tools{display:flex;gap:5px;flex:none;align-items:center;}',
    '.fk-tool{border:1px solid var(--line-strong,#CFCFC8);background:var(--card,#fff);color:var(--ink2,#55585F);font-size:calc(10.5px * var(--fz, 1));font-weight:700;padding:5px 7px;letter-spacing:.03em;line-height:1.2;white-space:nowrap;}',
    '.fk-tool:active{background:var(--hg-volt-bg,rgba(212,225,0,.14));border-color:var(--hg-volt,#D4E100);color:var(--ink,#18181B);}',
    '.fk-tool-submit{border-color:var(--hg-volt,#D4E100);background:var(--hg-volt,#D4E100);color:#141416;}',
    '.fk-tool-submit span{font-family:var(--font-mono,monospace);font-size:calc(9px * var(--fz, 1));}',
    '.fk-script{display:flex;align-items:center;gap:2px;font-family:var(--font-jp,sans-serif);}',
    '.fk-script b{font-weight:700;font-size:calc(11px * var(--fz, 1));color:var(--ink3,#7A7C83);}',
    '.fk-script b.on{color:var(--hg-volt-d,#9EA800);}',
    '.fk-script span{font-family:var(--font-mono,monospace);font-size:calc(9px * var(--fz, 1));color:var(--ink3,#7A7C83);}',
    '.fk-input-wrap{display:flex;align-items:stretch;border:1px solid var(--line-strong,#CFCFC8);background:var(--card,#fff);margin-bottom:7px;min-height:44px;}',
    '.fk-input{flex:1;min-width:0;display:flex;align-items:center;padding:5px 8px;overflow-x:auto;white-space:nowrap;font-family:var(--font-jp,sans-serif);font-size:calc(22px * var(--fz, 1));font-weight:700;line-height:1.3;scrollbar-width:none;}',
    '.fk-input::-webkit-scrollbar{display:none;}',
    '.fk-ph{font-size:calc(10.5px * var(--fz, 1));font-weight:400;color:var(--ink3,#7A7C83);letter-spacing:.02em;font-family:var(--font-mono,monospace);}',
    '.fk-ichar{display:inline-block;padding:0 1px;color:var(--ink,#18181B);}',
    '.fk-ichar.is-pending{border-bottom:2px solid var(--hg-volt,#D4E100);animation:fkPending .7s linear forwards;}',
    '.fk-caret{display:inline-block;width:7px;height:21px;background:var(--hg-volt,#D4E100);animation:fkCaret 1s steps(2,end) infinite;flex:none;margin-left:2px;}',
    '.fk-input-clear{flex:none;width:36px;border:0;border-left:1px solid var(--line,#E4E4DF);background:transparent;color:var(--ink3,#7A7C83);font-size:calc(17px * var(--fz, 1));line-height:1;}',
    '.fk-input-clear:active{background:var(--hg-volt-bg,rgba(212,225,0,.14));color:var(--ink,#18181B);}',
    '.fk-hint{display:flex;align-items:center;gap:7px;border-left:3px solid var(--hg-volt,#D4E100);background:var(--hg-volt-bg,rgba(212,225,0,.14));padding:6px 8px;margin-bottom:7px;font-size:calc(11px * var(--fz, 1));line-height:1.5;color:var(--ink-body,#2A2A2E);}',
    '.fk-hint[hidden]{display:none;}',
    '.fk-hint::before{content:"GUIDE";flex:none;align-self:flex-start;margin-top:1px;background:var(--hg-volt,#D4E100);color:#141416;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(7.5px * var(--fz, 1));font-weight:700;letter-spacing:.1em;padding:1px 4px;line-height:1.4;}',
    '.fk-hint.is-mod{border-left-color:var(--hg-volt-d,#9EA800);}',
    '.fk-hint.is-done{border-left-color:var(--green,#18794E);background:var(--green-bg,#ECF7F1);color:var(--green,#18794E);}',
    '.fk-hint.is-done::before{background:var(--green,#18794E);color:#fff;}',
    '.fk-hint.is-fix{border-left-color:var(--red,#C62828);background:var(--red-bg,#FDF0F0);color:var(--red,#C62828);}',
    '.fk-hint.is-fix::before{background:var(--red,#C62828);color:#fff;}',
    '.fk-board{position:relative;padding-top:2px;}',
    '.fk-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}',
    '.fk-key{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:var(--fk-key-h);padding:5px 2px 4px;border:1px solid var(--line-strong,#CFCFC8);background:var(--card,#fff);color:var(--ink,#18181B);text-align:center;touch-action:none;-webkit-tap-highlight-color:transparent;cursor:pointer;transition:background .12s ease,border-color .12s ease,transform .06s ease;}',
    '.fk-key:focus-visible{outline:2px solid var(--hg-volt,#D4E100);outline-offset:1px;}',
    '.fk-key:active,.fk-key.is-active{background:var(--hg-volt-bg,rgba(212,225,0,.14));border-color:var(--hg-volt,#D4E100);transform:translateY(1px);}',
    '.fk-key.is-holding{background:var(--hg-volt,#D4E100);border-color:var(--hg-volt,#D4E100);color:#141416;}',
    '.fk-key.is-holding .fk-key-sub{color:#141416;}',
    '.fk-key-ch{font-family:var(--font-jp,sans-serif);font-size:calc(24px * var(--fz, 1));font-weight:700;line-height:1;letter-spacing:.02em;}',
    '.fk-key-sub{font-family:var(--font-jp,sans-serif);font-size:calc(9.5px * var(--fz, 1));line-height:1;color:var(--ink3,#7A7C83);letter-spacing:.07em;}',
    '.fk-key.is-target{border-color:var(--hg-volt,#D4E100);box-shadow:0 0 0 2px var(--hg-volt,#D4E100),inset 0 0 0 1px var(--hg-volt,#D4E100);animation:fkTargetPulse 1.4s ease-in-out infinite;z-index:2;}',
    '.fk-key.is-target-mod{border-color:var(--hg-volt,#D4E100);border-style:dashed;box-shadow:0 0 0 1px var(--hg-volt,#D4E100);animation:fkTargetPulse 1s ease-in-out infinite;z-index:2;}',
    '.fk-key.is-target::after{content:"NEXT";position:absolute;top:-1px;right:-1px;background:var(--hg-volt,#D4E100);color:#141416;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(7px * var(--fz, 1));font-weight:700;letter-spacing:.08em;padding:1px 3px;line-height:1.3;}',
    '.fk-key.is-target-mod::after{content:"+" attr(data-mod);position:absolute;top:-1px;right:-1px;background:var(--hg-volt,#D4E100);color:#141416;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(7px * var(--fz, 1));font-weight:700;letter-spacing:.04em;padding:1px 3px;line-height:1.3;}',
    '.fk-key.is-hit{animation:fkHit .22s ease-out;border-color:var(--hg-volt,#D4E100);}',
    '.fk-key-mod .fk-key-ch{font-size:calc(19px * var(--fz, 1));letter-spacing:-.02em;}',
    '.fk-key-mod .fk-key-sub{font-size:calc(8.5px * var(--fz, 1));letter-spacing:.02em;}',
    '.fk-mod-tag{position:absolute;top:2px;left:3px;font-family:var(--font-jp,sans-serif);font-size:calc(8px * var(--fz, 1));font-style:normal;color:var(--hg-volt-d,#9EA800);line-height:1;}',
    '.fk-key-back .fk-key-ch{font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(24px * var(--fz, 1));}',
    '.fk-key-back .fk-key-sub{font-size:calc(8.5px * var(--fz, 1));}',
    '.fk-legend{display:flex;gap:9px;flex-wrap:wrap;margin-top:7px;padding-top:6px;border-top:1px solid var(--line,#E4E4DF);font-family:var(--font-mono,monospace);font-size:calc(8.5px * var(--fz, 1));color:var(--ink3,#7A7C83);letter-spacing:.02em;}',
    '.fk-legend span{display:inline-flex;gap:3px;align-items:center;}',
    '.fk-legend i{font-style:normal;color:var(--ink2,#55585F);font-weight:700;font-family:var(--font-display,"DIN Alternate",sans-serif);}',
    '.fk-cross{position:absolute;width:196px;height:196px;z-index:30;pointer-events:none;display:none;filter:drop-shadow(0 6px 14px rgba(0,0,0,.18));}',
    '.fk-cross.is-open{display:block;animation:fkCrossIn .12s ease-out both;}',
    '.fk-petal{position:absolute;width:64px;height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;background:var(--card,#fff);border:1px solid var(--line-strong,#CFCFC8);color:var(--ink,#18181B);transition:background .08s ease,color .08s ease,transform .08s ease,box-shadow .08s ease;}',
    '.fk-petal .fk-petal-ch{font-family:var(--font-jp,sans-serif);font-size:calc(23px * var(--fz, 1));font-weight:700;line-height:1;color:inherit;}',
    '.fk-petal .fk-petal-dir{font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(8px * var(--fz, 1));letter-spacing:.08em;color:var(--ink3,#7A7C83);line-height:1;}',
    '.fk-petal[data-dir="left"]{left:0;top:66px;}',
    '.fk-petal[data-dir="up"]{left:66px;top:0;}',
    '.fk-petal[data-dir="right"]{left:132px;top:66px;}',
    '.fk-petal[data-dir="down"]{left:66px;top:132px;}',
    '.fk-petal[data-dir="center"]{left:66px;top:66px;background:var(--surface-soft,#F0F0ED);}',
    '.fk-petal.on{background:var(--hg-volt,#D4E100);border-color:var(--hg-volt,#D4E100);color:#141416;box-shadow:0 0 0 2px var(--hg-volt,#D4E100);transform:scale(1.04);z-index:2;}',
    '.fk-petal.on .fk-petal-dir{color:#141416;}',
    '.fk-petal.is-hint{border-color:var(--hg-volt,#D4E100);border-style:dashed;box-shadow:0 0 0 2px var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.fk-petal.is-empty{opacity:.22;}',
    '.fk-route{min-height:100vh;background:var(--bg,#F4F4F2);color:var(--ink,#18181B);font-family:var(--font-sans,sans-serif);padding:0 10px calc(16px + env(safe-area-inset-bottom));box-sizing:border-box;}',
    '.fk-route *{box-sizing:border-box;}',
    '.fk-hud{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:9px;padding:9px 0;background:var(--surface-bar,rgba(250,250,248,.94));-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-bottom:1px solid var(--line,#E4E4DF);}',
    '.fk-hud-back{flex:none;width:34px;height:34px;border:1px solid var(--line-strong,#CFCFC8);background:var(--card,#fff);color:var(--ink,#18181B);font-size:calc(17px * var(--fz, 1));font-weight:700;line-height:1;text-align:center;}',
    '.fk-hud-back:active{border-color:var(--hg-volt,#D4E100);background:var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.fk-hud-title{flex:1;min-width:0;display:flex;flex-direction:column;}',
    '.fk-hud-title small{font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz, 1));letter-spacing:.14em;color:var(--ink3,#7A7C83);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.fk-hud-title b{font-size:calc(13px * var(--fz, 1));font-weight:700;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.fk-hud-stat{flex:none;text-align:right;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(15px * var(--fz, 1));font-weight:700;line-height:1;}',
    '.fk-hud-stat small{display:block;margin-top:2px;font-family:var(--font-mono,monospace);font-size:calc(7.5px * var(--fz, 1));font-weight:400;letter-spacing:.08em;color:var(--ink3,#7A7C83);}',
    '.fk-pills{display:flex;gap:5px;overflow-x:auto;padding:8px 0 7px;scrollbar-width:none;}',
    '.fk-pills::-webkit-scrollbar{display:none;}',
    '.fk-pill{flex:none;display:flex;align-items:center;gap:5px;border:1px solid var(--line,#E4E4DF);background:var(--card,#fff);color:var(--ink2,#55585F);font-size:calc(10.5px * var(--fz, 1));font-weight:700;padding:5px 8px;line-height:1.2;white-space:nowrap;}',
    '.fk-pill b{font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(9px * var(--fz, 1));letter-spacing:.07em;color:var(--ink3,#7A7C83);}',
    '.fk-pill.on{background:var(--hg-volt,#D4E100);border-color:var(--hg-volt,#D4E100);color:#141416;}',
    '.fk-pill.on b{color:#141416;}',
    '.fk-pill.is-done::after{content:"✓";color:var(--hg-volt-d,#9EA800);font-weight:700;}',
    '.fk-pill.on.is-done::after{color:#141416;}',
    '.fk-hero{position:relative;margin:2px 0 12px;padding:16px 14px 14px;background:var(--card,#fff);border:1px solid var(--line-strong,#CFCFC8);overflow:hidden;}',
    '.fk-hero > *{position:relative;z-index:1;}',
    '.fk-hero::before{content:"";position:absolute;right:-34px;top:-34px;width:112px;height:112px;border:10px solid var(--hg-volt-bg,rgba(212,225,0,.14));transform:rotate(45deg);}',
    '.fk-hero::after{content:"12";position:absolute;right:8px;bottom:-14px;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(76px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;line-height:1;color:var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.fk-kicker{position:relative;font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz, 1));letter-spacing:.14em;color:var(--ink3,#7A7C83);}',
    '.fk-hero h1{position:relative;margin:7px 0 6px;font-size:calc(20px * var(--fz, 1));line-height:1.25;letter-spacing:.02em;}',
    '.fk-hero p{position:relative;margin:0 0 11px;font-size:calc(11.5px * var(--fz, 1));line-height:1.65;color:var(--ink2,#55585F);max-width:32em;}',
    '.fk-rule-grid{position:relative;display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin:0 0 11px;}',
    '.fk-rule{border:1px solid var(--line,#E4E4DF);background:var(--surface-tint,#F7F7F4);padding:7px 3px;text-align:center;}',
    '.fk-rule b{display:block;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(14px * var(--fz, 1));color:var(--hg-volt-d,#9EA800);line-height:1;}',
    '.fk-rule span{display:block;margin-top:3px;font-family:var(--font-mono,monospace);font-size:calc(7.5px * var(--fz, 1));letter-spacing:.02em;color:var(--ink3,#7A7C83);white-space:nowrap;}',
    '.fk-cta{position:relative;display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--hg-volt,#D4E100);background:var(--hg-volt,#D4E100);color:#141416;padding:9px 12px;font-size:calc(12.5px * var(--fz, 1));font-weight:700;letter-spacing:.03em;text-align:left;}',
    '.fk-cta span{min-width:0;}',
    '.fk-cta b{font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(17px * var(--fz, 1));line-height:1;}',
    '.fk-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:12px 0 6px;}',
    '.fk-section-head b{font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(11px * var(--fz, 1));letter-spacing:.16em;}',
    '.fk-section-head span{font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz, 1));color:var(--ink3,#7A7C83);}',
    '.fk-lessons{display:flex;flex-direction:column;gap:6px;}',
    '.fk-lcard{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:1px solid var(--line,#E4E4DF);background:var(--card,#fff);padding:10px;color:var(--ink,#18181B);}',
    '.fk-lcard:active{border-color:var(--hg-volt,#D4E100);background:var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.fk-lnum{flex:none;width:38px;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(21px * var(--fz, 1));font-weight:700;line-height:1;color:var(--line-strong,#CFCFC8);}',
    '.fk-lcard.is-done .fk-lnum{color:var(--hg-volt-d,#9EA800);}',
    '.fk-lmain{flex:1;min-width:0;}',
    '.fk-lmain b{display:block;font-size:calc(12.5px * var(--fz, 1));line-height:1.3;}',
    '.fk-lmain span{display:block;margin-top:2px;font-size:calc(10px * var(--fz, 1));line-height:1.35;color:var(--ink3,#7A7C83);}',
    '.fk-lmeta{flex:none;text-align:right;font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz, 1));letter-spacing:.03em;color:var(--ink3,#7A7C83);}',
    '.fk-ldot{display:block;margin:4px 0 0 auto;width:6px;height:6px;background:var(--line-strong,#CFCFC8);}',
    '.fk-lcard.is-done .fk-ldot{background:var(--hg-volt,#D4E100);}',
    '.fk-cross-card{margin:12px 0 6px;padding:12px;border:1px solid var(--line,#E4E4DF);background:var(--surface-tint,#F7F7F4);}',
    '.fk-cross-card-hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px;}',
    '.fk-cross-card-hd b{font-size:calc(12px * var(--fz, 1));}',
    '.fk-cross-card-hd span{font-family:var(--font-mono,monospace);font-size:calc(7.5px * var(--fz, 1));color:var(--ink3,#7A7C83);letter-spacing:.04em;}',
    '.fk-cross-demo{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,29px);gap:2px;max-width:236px;margin:0 auto 8px;font-family:var(--font-jp,sans-serif);font-size:calc(12px * var(--fz, 1));font-weight:700;}',
    '.fk-cross-demo i{display:flex;align-items:center;justify-content:center;background:var(--card,#fff);border:1px solid var(--line,#E4E4DF);font-style:normal;}',
    '.fk-cross-demo .up{grid-column:2;grid-row:1;color:var(--hg-volt-d,#9EA800);}',
    '.fk-cross-demo .left{grid-column:1;grid-row:2;color:var(--hg-volt-d,#9EA800);}',
    '.fk-cross-demo .center{grid-column:2;grid-row:2;background:var(--hg-volt,#D4E100);border-color:var(--hg-volt,#D4E100);color:#141416;}',
    '.fk-cross-demo .right{grid-column:3;grid-row:2;color:var(--hg-volt-d,#9EA800);}',
    '.fk-cross-demo .down{grid-column:2;grid-row:3;color:var(--hg-volt-d,#9EA800);}',
    '.fk-cross-card p{margin:0;font-size:calc(10.5px * var(--fz, 1));line-height:1.6;color:var(--ink2,#55585F);}',
    '.fk-lesson-page{padding-bottom:10px;}',
    '.fk-lesson-page .fk-panel{margin-top:6px;}',
    '.fk-progress-line{height:3px;background:var(--line,#E4E4DF);margin:0 0 2px;}',
    '.fk-progress-line i{display:block;height:100%;background:var(--hg-volt,#D4E100);transition:width .25s ease;}',
    '.fk-stage{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:14px 4px 10px;min-height:152px;}',
    '.fk-stage-meta{width:100%;display:flex;justify-content:space-between;gap:8px;font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz, 1));letter-spacing:.08em;color:var(--ink3,#7A7C83);}',
    '.fk-combo.is-hot{color:var(--hg-volt-d,#9EA800);font-weight:700;}',
    '.fk-target{font-family:var(--font-jp,sans-serif);font-size:calc(64px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;line-height:1.08;letter-spacing:.02em;color:var(--ink,#18181B);}',
    '.fk-target.is-word{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 3px;font-size:calc(38px * clamp(0.92, var(--fz, 1), 1.08));line-height:1.22;}',
    '.fk-target .fk-char{display:inline-block;font-style:normal;padding:0 1px;color:var(--ink,#18181B);}',
    '.fk-target .fk-char.is-done{color:var(--hg-volt-d,#9EA800);}',
    '.fk-target .fk-char.is-next{box-shadow:inset 0 -3px 0 var(--hg-volt,#D4E100);}',
    '.fk-target .fk-char.is-wrong{color:var(--red,#C62828);box-shadow:inset 0 -3px 0 var(--red,#C62828);}',
    '.fk-target-gloss{margin-top:4px;font-size:calc(10.5px * var(--fz, 1));line-height:1.5;color:var(--ink3,#7A7C83);font-family:var(--font-mono,monospace);letter-spacing:.02em;max-width:32em;}',
    '.fk-hear{display:inline-flex;align-items:center;gap:4px;margin-top:6px;border:1px solid var(--line,#E4E4DF);background:var(--card,#fff);color:var(--ink2,#55585F);font-size:calc(10px * var(--fz, 1));font-weight:700;padding:4px 7px;}',
    '.fk-hear .px-spk{width:15px;height:13px;}',
    '.fk-hear:active{border-color:var(--hg-volt,#D4E100);background:var(--hg-volt-bg,rgba(212,225,0,.14));}',
    '.fk-pips{display:flex;gap:3px;margin-top:9px;}',
    '.fk-pips i{width:14px;height:3px;background:var(--line-strong,#CFCFC8);}',
    '.fk-pips i.on{background:var(--hg-volt,#D4E100);}',
    '.fk-pips i.cur{background:var(--hg-volt-d,#9EA800);animation:fkPip 1s steps(2,end) infinite;}',
    '.fk-feedback{min-height:18px;margin-top:7px;font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.02em;color:var(--ink3,#7A7C83);}',
    '.fk-feedback.ok{color:var(--hg-volt-d,#9EA800);}',
    '.fk-feedback.bad{color:var(--red,#C62828);}',
    '.fk-stage.is-bad{animation:fkShake .3s ease-in-out;}',
    '.fk-finish{position:fixed;top:0;right:0;bottom:0;left:0;z-index:80;background:var(--bg,#F4F4F2);display:flex;align-items:center;justify-content:center;padding:20px 14px;animation:fkCrossIn .2s ease-out both;}',
    '.fk-finish[hidden]{display:none !important;}',
    '.fk-finish-card{position:relative;width:100%;max-width:420px;border:1px solid var(--line-strong,#CFCFC8);background:var(--card,#fff);padding:20px 16px 16px;overflow:hidden;}',
    '.fk-finish-card::before{content:"";position:absolute;left:0;top:0;width:100%;height:4px;background:var(--hg-volt,#D4E100);}',
    '.fk-finish-kicker{font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz, 1));letter-spacing:.1em;color:var(--ink3,#7A7C83);}',
    '.fk-finish-title{margin-top:4px;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(40px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;letter-spacing:.02em;line-height:1;color:var(--hg-volt-d,#9EA800);}',
    '.fk-finish-sub{margin-top:5px;font-size:calc(11.5px * var(--fz, 1));line-height:1.6;color:var(--ink2,#55585F);}',
    '.fk-finish-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:var(--line,#E4E4DF);border:1px solid var(--line,#E4E4DF);margin:13px 0;}',
    '.fk-finish-stat{background:var(--surface-soft,#F0F0ED);padding:8px 5px;text-align:center;}',
    '.fk-finish-stat b{display:block;font-family:var(--font-display,"DIN Alternate",sans-serif);font-size:calc(18px * var(--fz, 1));font-weight:700;line-height:1;}',
    '.fk-finish-stat span{display:block;margin-top:3px;font-family:var(--font-mono,monospace);font-size:calc(7.5px * var(--fz, 1));letter-spacing:.06em;color:var(--ink3,#7A7C83);}',
    '.fk-finish-actions{display:flex;flex-direction:column;gap:6px;}',
    '.fk-btn[hidden]{display:none;}',
    '.fk-btn{width:100%;border:1px solid var(--line-strong,#CFCFC8);background:var(--surface-muted,#ECECE8);color:var(--ink,#18181B);font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.04em;padding:10px 12px;text-align:center;}',
    '.fk-btn.volt{background:var(--hg-volt,#D4E100);border-color:var(--hg-volt,#D4E100);color:#141416;}',
    '.fk-btn.ghost{background:var(--card,#fff);}',
    '.fk-btn:active{transform:translateY(1px);}',
    '.fk-route .fk-lcard,.fk-route .fk-pill,.fk-route .fk-hud-back,.fk-route .fk-btn,.fk-route .fk-cta{transition:background .12s ease,border-color .12s ease,transform .06s ease;}',
    '@keyframes fkTargetPulse{0%,100%{box-shadow:0 0 0 2px var(--hg-volt,#D4E100),0 0 0 5px rgba(0,0,0,0);}50%{box-shadow:0 0 0 2px var(--hg-volt,#D4E100),0 0 0 6px var(--hg-volt-bg,rgba(212,225,0,.14));}}',
    '@keyframes fkPending{0%{background:var(--hg-volt,#D4E100);color:#141416;}100%{background:rgba(0,0,0,0);color:inherit;}}',
    '@keyframes fkCaret{0%,49%{opacity:1;}50%,100%{opacity:0;}}',
    '@keyframes fkCrossIn{from{opacity:0;transform:scale(.84);}to{opacity:1;transform:scale(1);}}',
    '@keyframes fkHit{0%{background:var(--hg-volt,#D4E100);border-color:var(--hg-volt,#D4E100);}100%{background:var(--card,#fff);border-color:var(--line-strong,#CFCFC8);}}',
    '@keyframes fkShake{0%,100%{transform:translateX(0);}25%{transform:translateX(-5px);}75%{transform:translateX(5px);}}',
    '@keyframes fkPip{0%,100%{opacity:1;}50%{opacity:.35;}}',
    '@media (max-width:350px){.fk-key{--fk-key-h:54px;}.fk-key-ch{font-size:calc(21px * var(--fz, 1));}.fk-tool{font-size:calc(9.5px * var(--fz, 1));padding:4px 5px;}.fk-brand span{display:none;}}',
    '@media (max-height:760px){.fk-lesson-page .fk-stage{min-height:104px;padding:6px 4px 4px;}.fk-lesson-page .fk-target{font-size:calc(48px * clamp(0.92, var(--fz, 1), 1.08));}.fk-lesson-page .fk-target.is-word{font-size:calc(28px * var(--fz, 1));}.fk-lesson-page .fk-panel{--fk-key-h:50px;margin-top:4px;padding:6px;}.fk-lesson-page .fk-head{padding-bottom:5px;margin-bottom:5px;}.fk-lesson-page .fk-input-wrap{min-height:38px;margin-bottom:5px;}.fk-lesson-page .fk-legend{display:none;}.fk-lesson-page .fk-hint{padding:5px 7px;margin-bottom:5px;}}',
    '@media (max-height:660px){.fk-target{font-size:calc(48px * clamp(0.92, var(--fz, 1), 1.08));}.fk-stage{min-height:112px;padding:8px 4px 6px;}.fk-lesson-page .fk-panel{margin-top:3px;}}',
    '@media (max-height:600px){.fk-key{--fk-key-h:54px;}.fk-target{font-size:calc(42px * clamp(0.92, var(--fz, 1), 1.08));}.fk-target.is-word{font-size:calc(30px * var(--fz, 1));}.fk-stage{min-height:88px;padding:5px 4px 3px;}.fk-pips{margin-top:6px;}.fk-target-gloss{font-size:calc(9.5px * var(--fz, 1));}.fk-legend{display:none;}}',
    '@media (prefers-reduced-motion:reduce){.fk-key.is-target,.fk-key.is-target-mod,.fk-ichar.is-pending,.fk-caret,.fk-cross.is-open,.fk-finish,.fk-pips i.cur{animation:none !important;}}'
  ].join('');

  function ensureFlickStyles() {
    if (!doc || !doc.head) return;
    if (doc.getElementById(STYLE_ID)) return;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.appendChild(doc.createTextNode(STYLE));
    doc.head.appendChild(style);
  }

  // -------------------------------------------------------------------------
  // keyboard panel
  // -------------------------------------------------------------------------
  function keyButtonHtml(key) {
    var cls = 'fk-key fk-key-' + key.kind;
    var aria;
    var inner;
    if (key.kind === 'kana') {
      aria = key.center + '。左滑' + key.left + '，上滑' + key.up + '，右滑' + key.right + '，下滑' + key.down;
      inner = '<span class="fk-key-ch">' + esc(key.center) + '</span>' +
        '<span class="fk-key-sub">' + esc(key.sub) + '</span>';
    } else if (key.kind === 'mod') {
      aria = '浊音、半浊音、小字转换键';
      inner = '<i class="fk-mod-tag">小</i>' +
        '<span class="fk-key-ch">゛゜</span>' +
        '<span class="fk-key-sub">浊音 · 小字</span>';
    } else {
      aria = '退格键。点按删除，长按清空';
      inner = '<span class="fk-key-ch">⌫</span><span class="fk-key-sub">长按清空</span>';
    }
    return '<button type="button" class="' + cls + '" data-fk-key="' + esc(key.id) +
      '" aria-label="' + esc(aria) + '">' + inner + '</button>';
  }

  function panelHtml(opts) {
    var showHeader = opts.showHeader !== false;
    var showInput = opts.showInputBox !== false;
    var showSubmit = opts.showSubmit !== false;
    var showScript = opts.showScriptToggle !== false;
    var showLegend = opts.showLegend !== false;
    var header = '';
    var input = '';
    var grid = '';
    var i;

    if (showHeader) {
      header = '<div class="fk-head">' +
        '<div class="fk-brand"><b>FLICK</b><span>12-KEY // 十字滑动 + 多次连按</span></div>' +
        '<div class="fk-tools">' +
          (showScript
            ? '<button type="button" class="fk-tool fk-script" data-fk-tool="script" aria-label="切换平假名与片假名">' +
                '<b data-fk-script-hira class="on">あ</b><span>⇄</span><b data-fk-script-kata>ア</b>' +
              '</button>'
            : '') +
          '<button type="button" class="fk-tool" data-fk-tool="clear">清除</button>' +
          (showSubmit ? '<button type="button" class="fk-tool fk-tool-submit" data-fk-tool="submit">确定<span> ⏎</span></button>' : '') +
        '</div>' +
      '</div>';
    }

    if (showInput) {
      input = '<div class="fk-input-wrap">' +
        '<div class="fk-input" data-fk-input role="textbox" aria-readonly="true" aria-label="已输入的假名">' +
          '<span class="fk-ph">点按或滑动开始输入…</span><i class="fk-caret"></i>' +
        '</div>' +
        '<button type="button" class="fk-input-clear" data-fk-tool="clear" aria-label="清空输入">×</button>' +
      '</div>';
    }

    for (i = 0; i < KEY_ORDER.length; i++) grid += keyButtonHtml(KEY_ORDER[i]);

    return header +
      input +
      '<div class="fk-hint" data-fk-hint hidden></div>' +
      '<div class="fk-board">' +
        '<div class="fk-grid" role="group" aria-label="日语十二键键盘">' + grid + '</div>' +
        '<div class="fk-cross" data-fk-cross aria-hidden="true"></div>' +
      '</div>' +
      (showLegend
        ? '<div class="fk-legend">' +
            '<span><i>←↑→↓</i>滑动选段</span>' +
            '<span><i>连点</i>同键循环</span>' +
            '<span><i>゛゜小</i>变音</span>' +
            '<span><i>⌫</i>长按清空</span>' +
          '</div>'
        : '');
  }

  function crossPetalHtml(key) {
    var defs = [
      { dir: 'up', arrow: '↑', ch: key.up },
      { dir: 'left', arrow: '←', ch: key.left },
      { dir: 'center', arrow: '●', ch: key.center },
      { dir: 'right', arrow: '→', ch: key.right },
      { dir: 'down', arrow: '↓', ch: key.down }
    ];
    var html = '';
    for (var i = 0; i < defs.length; i++) {
      html += '<div class="fk-petal' + (defs[i].ch ? '' : ' is-empty') + '" data-dir="' + defs[i].dir + '">' +
        '<span class="fk-petal-ch">' + esc(defs[i].ch || '') + '</span>' +
        '<span class="fk-petal-dir">' + defs[i].arrow + '</span>' +
      '</div>';
    }
    return html;
  }

  function normalizeGuide(mode) {
    var m = String(mode == null ? 'auto' : mode).toLowerCase();
    if (m === 'arrow' || m === 'arrows' || m === 'guide') return 'arrow';
    if (m === 'petal' || m === 'petals') return 'petal';
    if (m === 'blind' || m === 'none' || m === 'off') return 'blind';
    return 'auto';
  }

  function mount(container, opts) {
    ensureFlickStyles();
    opts = opts || {};
    var host = container;
    if (typeof host === 'string') host = doc ? doc.querySelector(host) : null;
    if (!host || !doc) return null;

    var state = {
      value: '',
      script: opts.script === 'kata' ? 'kata' : 'hira',
      target: trim(opts.target),
      guideMode: normalizeGuide(opts.guideMode),
      speakOnKey: opts.speakOnKey !== false,
      destroyed: false,
      pending: null,
      gesture: null,
      petals: null,
      guide: null,
      actAt: {},
      tapWindow: num(opts.tapWindow) > 0 ? num(opts.tapWindow) : DEFAULT_TAP_WINDOW,
      holdClear: num(opts.holdClearMs) > 0 ? num(opts.holdClearMs) : DEFAULT_HOLD_CLEAR,
      flickDist: num(opts.flickThreshold) > 0 ? num(opts.flickThreshold) : DEFAULT_FLICK_DIST
    };

    state.value = String(opts.initialValue == null ? '' : opts.initialValue);
    if (state.script === 'kata') state.value = mapChars(state.value, hiraToKataChar);

    var root = doc.createElement('div');
    root.className = 'fk-panel' + (opts.className ? ' ' + opts.className : '');
    root.innerHTML = panelHtml(opts);
    host.appendChild(root);

    var inputEl = root.querySelector('[data-fk-input]');
    var hintEl = root.querySelector('[data-fk-hint]');
    var crossEl = root.querySelector('[data-fk-cross]');
    var scriptHira = root.querySelector('[data-fk-script-hira]');
    var scriptKata = root.querySelector('[data-fk-script-kata]');
    var keyEls = {};
    var keyNodes = root.querySelectorAll('.fk-key');
    var i;
    for (i = 0; i < keyNodes.length; i++) {
      keyEls[keyNodes[i].getAttribute('data-fk-key')] = keyNodes[i];
    }

    // ----- input rendering -----
    function renderInput() {
      if (state.destroyed || !inputEl) return;
      var v = state.value;
      if (!v) {
        inputEl.innerHTML = '<span class="fk-ph">点按或滑动开始输入…</span><i class="fk-caret"></i>';
      } else {
        var html = '';
        for (var n = 0; n < v.length; n++) {
          var cls = 'fk-ichar';
          if (state.pending && n === v.length - 1) cls += ' is-pending';
          html += '<span class="' + cls + '">' + esc(v.charAt(n)) + '</span>';
        }
        html += '<i class="fk-caret"></i>';
        inputEl.innerHTML = html;
      }
      inputEl.scrollLeft = inputEl.scrollWidth;
    }

    function updateScriptToggle() {
      if (scriptHira) scriptHira.className = state.script === 'hira' ? 'on' : '';
      if (scriptKata) scriptKata.className = state.script === 'kata' ? 'on' : '';
    }

    function emitChange(ch) {
      if (state.destroyed) return;
      renderInput();
      updateGuide();
      if (typeof opts.onChange === 'function') {
        try { opts.onChange(state.value, ch || ''); } catch (e) {
          if (global.console && global.console.error) global.console.error(e);
        }
      }
    }

    function clearPending() {
      if (state.pending && state.pending.timer) clearTimeout(state.pending.timer);
      state.pending = null;
    }

    function startPending(keyId, index) {
      clearPending();
      var p = {
        keyId: keyId,
        index: index,
        at: Date.now(),
        timer: null
      };
      state.pending = p;
      p.timer = setTimeout(function () {
        if (state.destroyed) return;
        if (state.pending === p) {
          state.pending = null;
          renderInput();
          updateGuide();
        }
      }, state.tapWindow);
    }

    function flashKey(id) {
      var el = keyEls[id];
      if (!el) return;
      el.classList.remove('is-hit');
      void el.offsetWidth;
      el.classList.add('is-hit');
      setTimeout(function () {
        if (el) el.classList.remove('is-hit');
      }, 240);
    }

    function tapKey(key) {
      if (!key || !key.cycle || !key.cycle.length) return;
      var now = Date.now();
      if (state.pending && state.pending.keyId === key.id &&
          now - state.pending.at <= state.tapWindow) {
        var nextIdx = (state.pending.index + 1) % key.cycle.length;
        var next = scriptChar(key.cycle[nextIdx], state.script);
        if (state.value.length > 0) state.value = state.value.slice(0, -1) + next;
        else state.value = next;
        startPending(key.id, nextIdx);
        flashKey(key.id);
        emitChange(next);
        speakChar(next, state);
      } else {
        var ch = scriptChar(key.center, state.script);
        state.value += ch;
        startPending(key.id, 0);
        flashKey(key.id);
        emitChange(ch);
        speakChar(ch, state);
      }
    }

    function commitFlick(key, dir) {
      var ch = key[dir];
      if (!ch) return;
      clearPending();
      var out = scriptChar(ch, state.script);
      state.value += out;
      flashKey(key.id);
      emitChange(out);
      speakChar(out, state);
    }

    function applyModifier() {
      clearPending();
      if (!state.value) {
        flashKey('mod');
        haptic(8);
        return;
      }
      var last = state.value.charAt(state.value.length - 1);
      var cycle = modCycleOf(last);
      if (!cycle) {
        flashKey('mod');
        haptic(8);
        return;
      }
      var idx = cycle.indexOf(normCh(last));
      var next = cycle[(idx + 1) % cycle.length];
      var out = isKataChar(last) ? hiraToKataChar(next) : scriptChar(next, state.script);
      state.value = state.value.slice(0, -1) + out;
      flashKey('mod');
      emitChange(out);
      speakChar(out, state);
    }

    function deleteLast() {
      clearPending();
      if (!state.value) {
        flashKey('back');
        haptic(6);
        return;
      }
      state.value = state.value.slice(0, -1);
      emitChange('');
      haptic(7);
    }

    function clearAll(fromUser) {
      var had = !!state.value;
      clearPending();
      state.value = '';
      if (fromUser && had) {
        emitChange('');
        haptic(10);
      } else {
        renderInput();
        updateGuide();
      }
    }

    function toggleScript() {
      clearPending();
      state.script = state.script === 'kata' ? 'hira' : 'kata';
      state.value = mapChars(state.value, state.script === 'kata' ? hiraToKataChar : kataToHiraChar);
      updateScriptToggle();
      emitChange('');
      haptic(7);
      if (typeof opts.onScriptChange === 'function') {
        try { opts.onScriptChange(state.script); } catch (e) {}
      }
    }

    function submit() {
      haptic(12);
      if (typeof opts.onSubmit === 'function') {
        try { opts.onSubmit(state.value); } catch (e) {
          if (global.console && global.console.error) global.console.error(e);
        }
      }
    }

    // ----- guide rendering -----
    function setHint(text, cls) {
      if (!hintEl) return;
      if (!text) {
        hintEl.hidden = true;
        hintEl.textContent = '';
        hintEl.className = 'fk-hint';
        return;
      }
      hintEl.hidden = false;
      hintEl.textContent = text;
      hintEl.className = 'fk-hint' + (cls ? ' ' + cls : '');
    }

    function clearTargetMarks() {
      for (var id in keyEls) {
        if (!keyEls.hasOwnProperty(id)) continue;
        var el = keyEls[id];
        el.classList.remove('is-target');
        el.classList.remove('is-target-mod');
        el.removeAttribute('data-mod');
      }
    }

    function markKey(id, cls, mods) {
      var el = keyEls[id];
      if (!el) return;
      el.classList.add(cls);
      if (mods) el.setAttribute('data-mod', String(mods));
    }

    function effectiveGuide() {
      if (state.guideMode === 'auto') return state.target ? 'arrow' : 'blind';
      return state.guideMode;
    }

    function updateGuide() {
      if (state.destroyed) return;
      clearTargetMarks();
      state.guide = null;
      if (!state.target || effectiveGuide() !== 'arrow') {
        setHint('');
        return;
      }
      var r = resolveGuide(state.value, state.target);
      if (!r) {
        setHint('');
        return;
      }
      if (r.done) {
        setHint('已输入完成 ✓', 'is-done');
        return;
      }
      if (r.error) {
        var ei = CHAR_INFO[normCh(r.char)];
        if (ei) {
          markKey(ei.keyId, 'is-target');
          if (ei.mods > 0) markKey('mod', 'is-target-mod', ei.mods);
          state.guide = { keyId: ei.keyId, dir: ei.dir };
        }
        setHint('目标第 ' + (r.at + 1) + ' 位应为「' + r.char + '」，按 ⌫ 修正', 'is-fix');
        return;
      }
      if (r.step === 'mod') {
        markKey('mod', 'is-target-mod', r.remaining);
        state.guide = { keyId: 'mod', dir: '' };
        setHint((r.remaining > 1 ? '再点「゛゜小」' + r.remaining + ' 下' : '点「゛゜小」') + ' → ' + r.char, 'is-mod');
        return;
      }

      var info = CHAR_INFO[normCh(r.char)];
      if (!info) {
        setHint('目标「' + r.char + '」', '');
        return;
      }
      markKey(info.keyId, 'is-target');
      if (info.mods > 0) markKey('mod', 'is-target-mod', info.mods);
      state.guide = { keyId: info.keyId, dir: info.dir, mods: info.mods };
      // If the last character is still in its multi-tap window on this same
      // key, another tap cycles that character instead of appending a new
      // one. Coach the flick instead; after the 700ms window the tap option
      // returns automatically.
      var suppressTaps = !!(state.pending && state.pending.keyId === info.keyId);
      var waitFirst = suppressTaps && info.dir === 'center';
      if (info.mods > 0) {
        setHint(
          actionText(info, info.base, suppressTaps, waitFirst) + '，' +
          (info.mods > 1 ? '再点「゛゜小」' + info.mods + ' 下' : '再点「゛゜小」') +
          ' → ' + r.char,
          'is-mod'
        );
      } else {
        setHint(actionText(info, r.char, suppressTaps, waitFirst), '');
      }
    }

    // ----- cross popup -----
    function updatePetal(dir) {
      var petals = state.petals;
      if (!petals) return;
      for (var n = 0; n < petals.length; n++) {
        var d = petals[n].getAttribute('data-dir');
        var on = dir ? d === dir : d === 'center';
        if (on) petals[n].classList.add('on');
        else petals[n].classList.remove('on');
      }
    }

    function hideCross() {
      if (!crossEl) return;
      crossEl.classList.remove('is-open');
      crossEl.innerHTML = '';
      state.petals = null;
    }

    function showCross(key, keyEl) {
      if (!crossEl || !keyEl) return;
      crossEl.innerHTML = crossPetalHtml(key);
      crossEl.classList.add('is-open');
      var board = crossEl.parentNode;
      var bRect = board.getBoundingClientRect();
      var kRect = keyEl.getBoundingClientRect();
      var left = kRect.left - bRect.left + kRect.width / 2 - CROSS_SIZE / 2;
      var top = kRect.top - bRect.top - CROSS_SIZE - 4;
      if (kRect.top - CROSS_SIZE - 4 < 8) top = kRect.bottom - bRect.top + 4;
      var maxLeft = bRect.width - CROSS_SIZE;
      if (left < 0) left = 0;
      if (left > maxLeft) left = maxLeft;
      if (maxLeft < 0) left = 0;
      crossEl.style.left = left + 'px';
      crossEl.style.top = top + 'px';
      state.petals = crossEl.querySelectorAll('.fk-petal');
      updatePetal('');
      if (state.guide && state.guide.keyId === key.id && state.guide.dir) {
        for (var n = 0; n < state.petals.length; n++) {
          if (state.petals[n].getAttribute('data-dir') === state.guide.dir) {
            state.petals[n].classList.add('is-hint');
          }
        }
      }
    }

    function dirFrom(dx, dy) {
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < state.flickDist) return '';
      if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
      return dy < 0 ? 'up' : 'down';
    }

    // ----- pointer gesture handling -----
    function finishGesture(g) {
      if (g && g.holdTimer) {
        clearTimeout(g.holdTimer);
        g.holdTimer = null;
      }
      hideCross();
      if (g && g.keyEl) {
        g.keyEl.classList.remove('is-active');
        g.keyEl.classList.remove('is-holding');
      }
      if (state.gesture === g) state.gesture = null;
    }

    function onKeyDown(e) {
      if (state.destroyed) return;
      if (e.button != null && e.button > 0) return;
      if (state.gesture) return;
      var keyEl = closest(e.target, '.fk-key');
      if (!keyEl || !root.contains(keyEl)) return;
      var key = KEY_BY_ID[keyEl.getAttribute('data-fk-key')];
      if (!key) return;
      if (e.preventDefault) e.preventDefault();

      var g = {
        pointerId: e.pointerId != null ? e.pointerId : 'p',
        key: key,
        keyEl: keyEl,
        sx: num(e.clientX),
        sy: num(e.clientY),
        dir: '',
        canceled: false,
        holdFired: false,
        holdTimer: null
      };
      state.gesture = g;
      keyEl.classList.add('is-active');
      if (keyEl.setPointerCapture && e.pointerId != null) {
        try { keyEl.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (key.kind === 'kana') showCross(key, keyEl);
      if (key.kind === 'back') {
        g.holdTimer = setTimeout(function () {
          if (state.destroyed || state.gesture !== g) return;
          g.holdFired = true;
          g.holdTimer = null;
          keyEl.classList.add('is-holding');
          clearAll(true);
          sfx('clear');
          haptic(30);
        }, state.holdClear);
      }
    }

    function onWinMove(e) {
      var g = state.gesture;
      if (!g || state.destroyed) return;
      if (g.pointerId !== 'p' && e.pointerId != null && e.pointerId !== g.pointerId) return;
      var dx = num(e.clientX) - g.sx;
      var dy = num(e.clientY) - g.sy;
      var dist = Math.sqrt(dx * dx + dy * dy);

      if (g.key.kind === 'kana') {
        var dir = dirFrom(dx, dy);
        if (dir !== g.dir) {
          g.dir = dir;
          updatePetal(dir);
          if (dir) {
            sfx('flick');
            haptic(6);
          }
        }
      } else if (dist > 24) {
        g.canceled = true;
        if (g.holdTimer) {
          clearTimeout(g.holdTimer);
          g.holdTimer = null;
        }
      }
    }

    function onWinUp(e) {
      var g = state.gesture;
      if (!g || state.destroyed) return;
      if (g.pointerId !== 'p' && e.pointerId != null && e.pointerId !== g.pointerId) return;
      var dx = num(e.clientX) - g.sx;
      var dy = num(e.clientY) - g.sy;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var key = g.key;
      var keyEl = g.keyEl;

      if (key.kind === 'kana') {
        var dir = dirFrom(dx, dy);
        hideCross();
        if (dir) commitFlick(key, dir);
        else tapKey(key);
        state.actAt[key.id] = Date.now();
      } else if (key.kind === 'mod') {
        if (g.holdTimer) {
          clearTimeout(g.holdTimer);
          g.holdTimer = null;
        }
        if (!g.canceled && dist <= 24) {
          applyModifier();
          state.actAt[key.id] = Date.now();
        }
      } else if (key.kind === 'back') {
        if (g.holdTimer) {
          clearTimeout(g.holdTimer);
          g.holdTimer = null;
        }
        if (!g.canceled && !g.holdFired && dist <= 24) {
          deleteLast();
          state.actAt[key.id] = Date.now();
        }
      }
      finishGesture(g);
    }

    function onWinCancel() {
      var g = state.gesture;
      if (!g || state.destroyed) return;
      if (g.holdTimer) {
        clearTimeout(g.holdTimer);
        g.holdTimer = null;
      }
      finishGesture(g);
    }

    function onRootClick(e) {
      if (state.destroyed) return;
      var tool = closest(e.target, '[data-fk-tool]');
      if (tool && root.contains(tool)) {
        var t = tool.getAttribute('data-fk-tool');
        if (t === 'clear') clearAll(true);
        else if (t === 'submit') submit();
        else if (t === 'script') toggleScript();
        return;
      }
      var keyEl = closest(e.target, '.fk-key');
      if (!keyEl || !root.contains(keyEl)) return;
      var key = KEY_BY_ID[keyEl.getAttribute('data-fk-key')];
      if (!key) return;
      var last = state.actAt[key.id] || 0;
      // Pointerup already handled this interaction. Ignore the synthesized
      // click even when the browser reports detail 0 for it.
      if (Date.now() - last < 700) return;
      if (key.kind === 'kana') tapKey(key);
      else if (key.kind === 'mod') applyModifier();
      else if (key.kind === 'back') deleteLast();
    }

    root.addEventListener('pointerdown', onKeyDown, false);
    root.addEventListener('click', onRootClick, false);
    global.addEventListener('pointermove', onWinMove, false);
    global.addEventListener('pointerup', onWinUp, false);
    global.addEventListener('pointercancel', onWinCancel, false);

    updateScriptToggle();
    renderInput();
    updateGuide();

    return {
      getValue: function () { return state.value; },
      setValue: function (v) {
        if (state.destroyed) return;
        clearPending();
        var nextValue = String(v == null ? '' : v);
        if (state.script === 'kata') nextValue = mapChars(nextValue, hiraToKataChar);
        state.value = nextValue;
        renderInput();
        updateGuide();
      },
      clear: function () { clearAll(false); },
      setTarget: function (t, guideMode) {
        if (state.destroyed) return;
        state.target = trim(t);
        if (guideMode != null) state.guideMode = normalizeGuide(guideMode);
        updateGuide();
      },
      getNextExpected: function () {
        return nextExpectedKana(state.value, state.target);
      },
      setScript: function (script) {
        if (script !== 'kata' && script !== 'hira') return;
        if (script !== state.script) toggleScript();
      },
      getScript: function () { return state.script; },
      submit: submit,
      element: root,
      destroy: function () {
        if (state.destroyed) return;
        state.destroyed = true;
        clearPending();
        if (state.gesture) finishGesture(state.gesture);
        global.removeEventListener('pointermove', onWinMove, false);
        global.removeEventListener('pointerup', onWinUp, false);
        global.removeEventListener('pointercancel', onWinCancel, false);
        root.removeEventListener('pointerdown', onKeyDown, false);
        root.removeEventListener('click', onRootClick, false);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  }

  // -------------------------------------------------------------------------
  // academy curriculum
  // -------------------------------------------------------------------------
  var LESSONS = [
    {
      id: 'a', no: '01', short: '十字', title: '十字法则', sub: 'あ・か行 · 中心与四向',
      kicker: 'CROSS RULE', minutes: 2, guideMode: 'arrow', kind: 'chars',
      steps: [
        { ch: 'あ', tip: '中心点按：あ 段' },
        { ch: 'い', tip: '← 左滑：い 段' },
        { ch: 'う', tip: '↑ 上滑：う 段' },
        { ch: 'え', tip: '→ 右滑：え 段' },
        { ch: 'お', tip: '↓ 下滑：お 段' },
        { ch: 'か', tip: '换到「か」键，中心点按' },
        { ch: 'き', tip: '按住「か」← 左滑' },
        { ch: 'く', tip: '按住「か」↑ 上滑' },
        { ch: 'け', tip: '按住「か」→ 右滑' },
        { ch: 'こ', tip: '按住「か」↓ 下滑' }
      ]
    },
    {
      id: 'sata', no: '02', short: '清音', title: '核心清音', sub: 'さ〜わ行 · 方向混合',
      kicker: 'CLEAR SOUNDS', minutes: 2, guideMode: 'arrow', kind: 'chars',
      steps: [
        { ch: 'し', tip: 'さ行 ← 左滑' },
        { ch: 'つ', tip: 'た行 ↑ 上滑' },
        { ch: 'な', tip: 'な行 中心点按' },
        { ch: 'ふ', tip: 'は行 ↑ 上滑' },
        { ch: 'み', tip: 'ま行 ← 左滑' },
        { ch: 'ゆ', tip: 'や行 ↑ 上滑' },
        { ch: 'り', tip: 'ら行 ← 左滑' },
        { ch: 'ん', tip: 'わ行 ↑ 上滑' },
        { ch: 'ー', tip: 'わ行 → 右滑（长音）' }
      ]
    },
    {
      id: 'dakuon', no: '03', short: '浊音', title: '浊音・半浊音・小字', sub: '゛゜小 键 · 二段变化',
      kicker: 'VOICE / SMALL', minutes: 2, guideMode: 'arrow', kind: 'chars',
      steps: [
        { ch: 'が', tip: '先输入「か」，再点「゛゜小」变浊音' },
        { ch: 'ぱ', tip: '先输入「は」，再连点「゛゜小」2 下变半浊音' },
        { ch: 'っ', tip: '先输入「つ」，再点「゛゜小」变小字' },
        { ch: 'ゃ', tip: '先输入「や」，再点「゛゜小」变小字' }
      ]
    },
    {
      id: 'petal', no: '04', short: '盲打', title: '半盲打进阶', sub: '无箭头 · 触摸后看花瓣',
      kicker: 'PETAL ONLY', minutes: 2, guideMode: 'petal', kind: 'random',
      steps: []
    },
    {
      id: 'words', no: '05', short: '真词', title: '真词实战打字', sub: '6 个入门真词',
      kicker: 'REAL WORDS', minutes: 2, guideMode: 'arrow', kind: 'words',
      words: [
        { word: 'あい', cn: '爱', romaji: 'ai', tip: '' },
        { word: 'えき', cn: '车站', romaji: 'eki', tip: '' },
        { word: 'かさ', cn: '伞', romaji: 'kasa', tip: '' },
        { word: 'きって', cn: '邮票', romaji: 'kitte', tip: 'っ 是小字促音' },
        { word: 'おはよう', cn: '早上好', romaji: 'ohayou', tip: '' },
        { word: 'ありがとう', cn: '谢谢', romaji: 'arigatou', tip: '' }
      ]
    }
  ];

  var LESSON_BY_ID = {};
  (function buildLessonMap() {
    for (var i = 0; i < LESSONS.length; i++) LESSON_BY_ID[LESSONS[i].id] = LESSONS[i];
  })();

  // Keys arrive from several places: the S0 campaign passes short row keys
  // ('a', 'ka', 'sa', …), full unit ids ('s0-03'), lesson numbers ('1'..'5')
  // or 'l1'..'l5'. Every one must land on a real lesson so entering the drill
  // can never dead-end on /home.
  var LESSON_ALIASES = {
    'a': 'a', '01': 'a', '1': 'a', 'l1': 'a', 'cross': 'a', 'あ': 'a',
    'ka': 'a', 'か': 'a', 'k-row': 'a', 'ka-row': 'a',
    's0-01': 'a', 's0-02': 'a',
    'sata': 'sata', '02': 'sata', '2': 'sata', 'l2': 'sata', 'clear': 'sata', 'seion': 'sata',
    'sa': 'sata', 'ta': 'sata', 'na': 'sata', 'ha': 'sata', 'ma': 'sata',
    'ya': 'sata', 'ra': 'sata', 'wa': 'sata', 'n': 'sata',
    's0-03': 'sata', 's0-04': 'sata', 's0-05': 'sata', 's0-06': 'sata',
    'dakuon': 'dakuon', 'dakuten': 'dakuon', 'daku': 'dakuon',
    '03': 'dakuon', '3': 'dakuon', 'l3': 'dakuon', 'voiced': 'dakuon',
    'yoon': 'dakuon', 'youon': 'dakuon', 's0-07': 'dakuon', 's0-08': 'dakuon',
    'petal': 'petal', 'blind': 'petal', '04': 'petal', '4': 'petal', 'l4': 'petal',
    'words': 'words', 'word': 'words', '05': 'words', '5': 'words', 'l5': 'words', 'real': 'words'
  };

  // Aliases that enter a lesson partway through, so each S0 campaign row
  // opens on its own representative kana (か行 starts at か, な行 at な, …).
  var LESSON_START = {
    'ka': 5, 'か': 5, 'k-row': 5, 'ka-row': 5, 's0-02': 5,
    'ta': 1, 'na': 2, 'ha': 3, 'ma': 4, 'ya': 5, 'ra': 6, 'wa': 7, 'n': 7,
    's0-04': 2, 's0-05': 4, 's0-06': 6,
    'yoon': 2, 'youon': 2, 's0-08': 2
  };

  // Normalise anything a caller may hand us (lesson id, full unit id, a
  // '#/flick-drill?lesson=sa' hash or a '/flick-drill/na' path) down to the
  // bare lesson key.
  function lessonKeyFrom(raw) {
    var k = trim(raw).toLowerCase();
    if (!k) return '';
    k = k.replace(/^[#\/]+/, '');
    var m = k.match(/[?&](?:lesson|l)=([^&#]+)/i) || k.match(/flick-drill\/+([^?&#\/]+)/i);
    if (m) {
      k = m[1];
      try { k = decodeURIComponent(k); } catch (e) {}
    } else if (/^flick-drill(?:[\/?]|$)/.test(k)) {
      // Bare drill route (no lesson suffix) means "open the hub", not a key.
      return '';
    }
    k = k.replace(/^(?:lesson|flick)[-_\/]*/, '');
    return trim(k).toLowerCase();
  }

  function resolveLessonSpec(key) {
    var k = lessonKeyFrom(key);
    if (!k) return null;
    var id = LESSON_ALIASES[k] || (LESSON_BY_ID[k] ? k : '');
    if (!id) {
      // Unknown but non-empty key: pick a real lesson anyway instead of
      // bouncing the learner back to /home.
      var fallback = nextIncompleteLesson() || LESSONS[0];
      id = fallback ? fallback.id : '';
      k = '';
    }
    if (!id || !LESSON_BY_ID[id]) return null;
    var startAt = LESSON_START[k] || 0;
    return {
      id: id,
      lesson: LESSON_BY_ID[id],
      startAt: startAt,
      alias: startAt > 0 ? k : '',
      entryKey: k
    };
  }

  function stepCount(lesson) {
    if (!lesson) return 0;
    if (lesson.kind === 'words') return lesson.words ? lesson.words.length : 0;
    if (lesson.kind === 'random') return 8;
    return lesson.steps ? lesson.steps.length : 0;
  }

  function buildSteps(lesson) {
    var out = [];
    var i;
    if (lesson.kind === 'words') {
      for (i = 0; i < lesson.words.length; i++) out.push(lesson.words[i]);
      return out;
    }
    if (lesson.kind === 'random') {
      var pool = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんー'.split('');
      var picked = shuffle(pool).slice(0, 8);
      for (i = 0; i < picked.length; i++) {
        out.push({ ch: picked[i], tip: i === 0 ? '盲打：先想方向，再看十字花瓣' : '' });
      }
      return out;
    }
    return lesson.steps.slice();
  }

  function lessonDone(id) {
    try {
      return !!global.localStorage.getItem('yq_flick_done_' + id);
    } catch (e) {
      return false;
    }
  }

  function markLessonDone(id, data) {
    try {
      global.localStorage.setItem('yq_flick_done_' + id, JSON.stringify(data));
    } catch (e) {}
  }

  function doneCount() {
    var n = 0;
    for (var i = 0; i < LESSONS.length; i++) {
      if (lessonDone(LESSONS[i].id)) n++;
    }
    return n;
  }

  function nextIncompleteLesson() {
    for (var i = 0; i < LESSONS.length; i++) {
      if (!lessonDone(LESSONS[i].id)) return LESSONS[i];
    }
    return null;
  }

  function nextLesson(id) {
    for (var i = 0; i < LESSONS.length; i++) {
      if (LESSONS[i].id === id) return LESSONS[i + 1] || null;
    }
    return null;
  }

  function stepTarget(step, lesson) {
    return lesson.kind === 'words' ? step.word : step.ch;
  }

  function wordCharsHtml(word, value) {
    var out = '';
    var v = String(value == null ? '' : value);
    for (var i = 0; i < word.length; i++) {
      var cls = 'fk-char';
      if (i < v.length) {
        cls += normCh(v.charAt(i)) === normCh(word.charAt(i)) ? ' is-done' : ' is-wrong';
      } else if (i === v.length) {
        cls += ' is-next';
      }
      out += '<i class="' + cls + '">' + esc(word.charAt(i)) + '</i>';
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // academy state / rendering
  // -------------------------------------------------------------------------
  var A = null;
  var pendingLesson = null;

  function hudHtml(kicker, title, right, backAct) {
    return '<header class="fk-hud">' +
      '<button type="button" class="fk-hud-back" data-fk-act="' + backAct + '" aria-label="返回">←</button>' +
      '<div class="fk-hud-title"><small>' + esc(kicker) + '</small><b>' + esc(title) + '</b></div>' +
      (right || '') +
    '</header>';
  }

  function pillsHtml(activeId) {
    var html = '<div class="fk-pills" role="tablist" aria-label="课程选择">';
    for (var i = 0; i < LESSONS.length; i++) {
      var l = LESSONS[i];
      var on = l.id === activeId;
      html += '<button type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '"' +
        ' class="fk-pill' + (on ? ' on' : '') + (lessonDone(l.id) ? ' is-done' : '') + '"' +
        ' data-fk-act="pill" data-id="' + l.id + '">' +
        '<b>' + l.no + '</b><span>' + esc(l.short) + '</span>' +
      '</button>';
    }
    return html + '</div>';
  }

  function selectPageHtml() {
    var done = doneCount();
    var allDone = done >= LESSONS.length;
    var next = nextIncompleteLesson() || LESSONS[0];
    var cta = allDone
      ? '全部通关 · 再练 01'
      : (done > 0 ? '继续 ' + next.no + ' · ' + next.title : '从 01 开始 · ' + next.title);
    var cards = '';
    var i;

    for (i = 0; i < LESSONS.length; i++) {
      var l = LESSONS[i];
      var isDone = lessonDone(l.id);
      cards += '<button type="button" class="fk-lcard' + (isDone ? ' is-done' : '') + '"' +
        ' data-fk-act="start" data-id="' + l.id + '">' +
        '<span class="fk-lnum">' + l.no + '</span>' +
        '<span class="fk-lmain"><b>' + esc(l.title) + '</b><span>' + esc(l.sub) + ' · ' + l.minutes + ' MIN</span></span>' +
        '<span class="fk-lmeta">' + (isDone ? '✓ CLEAR' : stepCount(l) + ' STEPS') + '<i class="fk-ldot"></i></span>' +
      '</button>';
    }

    return '<div class="fk-route" id="fk-route">' +
      hudHtml('FLICK ACADEMY', '十二键输入道场',
        '<div class="fk-hud-stat"><b>' + done + '</b><small>/ ' + LESSONS.length + ' CLEAR</small></div>', 'exit') +
      pillsHtml('') +
      '<section class="fk-hero">' +
        '<div class="fk-kicker">JAPANESE 12-KEY // 十字滑动 + 多次连按</div>' +
        '<h1>2 分钟，<br>学会日本手机键盘。</h1>' +
        '<p>同一块键盘，两种输入法：按住滑向四个方向，或对同一个键连续点按。先学十字法则，再攻浊音小字，最后用真词验收。</p>' +
        '<div class="fk-rule-grid">' +
          '<div class="fk-rule"><b>●</b><span>中心 あ段</span></div>' +
          '<div class="fk-rule"><b>←</b><span>左滑 い段</span></div>' +
          '<div class="fk-rule"><b>↑</b><span>上滑 う段</span></div>' +
          '<div class="fk-rule"><b>→</b><span>右滑 え段</span></div>' +
          '<div class="fk-rule"><b>↓</b><span>下滑 お段</span></div>' +
        '</div>' +
        '<button type="button" class="fk-cta" data-fk-act="start" data-id="' + next.id + '">' +
          '<span>' + esc(cta) + '</span><b>→</b>' +
        '</button>' +
      '</section>' +
      '<div class="fk-section-head"><b>CURRICULUM</b><span>5 课 · 每课约 2 分钟</span></div>' +
      '<div class="fk-lessons">' + cards + '</div>' +
      '<div class="fk-cross-card">' +
        '<div class="fk-cross-card-hd"><b>十字法则</b><span>所有 10 个假名键通用</span></div>' +
        '<div class="fk-cross-demo">' +
          '<i class="up">↑ う</i>' +
          '<i class="left">← い</i>' +
          '<i class="center">● あ</i>' +
          '<i class="right">→ え</i>' +
          '<i class="down">↓ お</i>' +
        '</div>' +
        '<p>中心是 あ 段，四个方向分别是 い・う・え・お 段。连点同一个键也能循环，但滑动更快。</p>' +
      '</div>' +
    '</div>';
  }

  function finishHtml() {
    return '<div class="fk-finish-card">' +
      '<div class="fk-finish-kicker">LESSON CLEAR // <span id="fk-finish-no"></span></div>' +
      '<div class="fk-finish-title">CLEAR.</div>' +
      '<div class="fk-finish-sub" id="fk-finish-sub"></div>' +
      '<div class="fk-finish-stats">' +
        '<div class="fk-finish-stat"><b id="fk-fin-time">00:00</b><span>TIME</span></div>' +
        '<div class="fk-finish-stat"><b id="fk-fin-acc">100%</b><span>ACCURACY</span></div>' +
        '<div class="fk-finish-stat"><b id="fk-fin-best">0</b><span>BEST COMBO</span></div>' +
      '</div>' +
      '<div class="fk-finish-actions">' +
        '<button type="button" class="fk-btn volt" id="fk-fin-done" data-fk-act="done">继续闯关 →</button>' +
        '<button type="button" class="fk-btn" id="fk-fin-next" data-fk-act="next">下一关 →</button>' +
        '<button type="button" class="fk-btn ghost" data-fk-act="replay">重练本关</button>' +
      '</div>' +
    '</div>';
  }

  function lessonPageHtml(lesson) {
    var total = stepCount(lesson);
    return '<div class="fk-route fk-lesson-page" id="fk-route">' +
      hudHtml('LESSON ' + lesson.no + ' // ' + lesson.kicker, lesson.title,
        '<div class="fk-hud-stat"><b id="fk-timer">00:00</b><small>TIME</small></div>', 'back') +
      pillsHtml(lesson.id) +
      '<div class="fk-progress-line"><i id="fk-progress-bar" style="width:0%"></i></div>' +
      '<section class="fk-stage" id="fk-stage">' +
        '<div class="fk-stage-meta"><span id="fk-step-label">STEP 01 / ' + pad2(total) + '</span>' +
          '<span class="fk-combo" id="fk-combo">COMBO 0</span></div>' +
        '<div class="fk-target" id="fk-target">—</div>' +
        '<div class="fk-target-gloss" id="fk-target-gloss">准备…</div>' +
        (lesson.kind === 'words'
          ? '<button type="button" class="fk-hear" data-fk-act="hear">' + speakerSvg() + '<span>听词</span></button>'
          : '') +
        '<div class="fk-pips" id="fk-pips"></div>' +
        '<div class="fk-feedback" id="fk-feedback" role="status" aria-live="polite"></div>' +
      '</section>' +
      '<div id="fk-mount"></div>' +
      '<div class="fk-finish" id="fk-finish" hidden>' + finishHtml() + '</div>' +
    '</div>';
  }

  function updateWordProgress() {
    var s = A;
    if (!s || s.dead || s.lesson.kind !== 'words') return;
    var step = s.steps[s.index];
    var el = byId('fk-target');
    if (!step || !el) return;
    el.innerHTML = wordCharsHtml(step.word, s.handle ? s.handle.getValue() : '');
  }

  function setFeedback(text, cls) {
    var el = byId('fk-feedback');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'fk-feedback' + (cls ? ' ' + cls : '');
  }

  function updateHud() {
    var s = A;
    if (!s || s.dead) return;
    var timerEl = byId('fk-timer');
    if (timerEl) timerEl.textContent = fmtTime(Date.now() - s.startedAt);
    var comboEl = byId('fk-combo');
    if (comboEl) {
      comboEl.textContent = 'COMBO ' + s.combo;
      comboEl.className = 'fk-combo' + (s.combo >= 3 ? ' is-hot' : '');
    }
  }

  function promptGloss(step, lesson) {
    if (lesson.kind === 'words') {
      return step.cn + ' · ' + step.romaji + (step.tip ? ' · ' + step.tip : '');
    }
    if (lesson.guideMode === 'petal') return '半盲打 · 触摸后看十字花瓣';
    if (lesson.guideMode === 'blind') return '无提示 · 凭记忆输入';
    return step.tip || charMeta(step.ch);
  }

  function updatePrompt() {
    var s = A;
    if (!s || s.dead) return;
    var step = s.steps[s.index];
    if (!step) return;
    var targetEl = byId('fk-target');
    var glossEl = byId('fk-target-gloss');
    var labelEl = byId('fk-step-label');
    var comboEl = byId('fk-combo');
    var pipsEl = byId('fk-pips');
    var barEl = byId('fk-progress-bar');

    if (labelEl) {
      labelEl.textContent = (s.lesson.kind === 'words' ? 'WORD ' : 'STEP ') +
        pad2(s.index + 1) + ' / ' + pad2(s.total);
    }
    if (comboEl) {
      comboEl.textContent = 'COMBO ' + s.combo;
      comboEl.className = 'fk-combo' + (s.combo >= 3 ? ' is-hot' : '');
    }
    if (targetEl) {
      if (s.lesson.kind === 'words') {
        targetEl.className = 'fk-target is-word';
        targetEl.innerHTML = wordCharsHtml(step.word, s.handle ? s.handle.getValue() : '');
      } else {
        targetEl.className = 'fk-target';
        targetEl.textContent = step.ch;
      }
    }
    if (glossEl) glossEl.textContent = promptGloss(step, s.lesson);
    if (pipsEl) {
      var p = '';
      for (var i = 0; i < s.total; i++) {
        p += '<i class="' + (i < s.index ? 'on' : (i === s.index ? 'cur' : '')) + '"></i>';
      }
      pipsEl.innerHTML = p;
    }
    if (barEl) barEl.style.width = (s.total ? Math.round((s.index / s.total) * 100) : 0) + '%';
  }

  function tickTimer() {
    if (!A || A.dead) return;
    var el = byId('fk-timer');
    if (el) el.textContent = fmtTime(Date.now() - A.startedAt);
  }

  function destroySession() {
    var s = A;
    A = null;
    if (!s) return;
    s.dead = true;
    stopAcademySpeech();
    if (s.timer) {
      clearInterval(s.timer);
      s.timer = null;
    }
    if (s.timers) {
      for (var i = 0; i < s.timers.length; i++) clearTimeout(s.timers[i]);
      s.timers = [];
    }
    if (s.handle) {
      try { s.handle.destroy(); } catch (e) {}
      s.handle = null;
    }
  }

  function scheduleAdvance(ms) {
    var s = A;
    if (!s) return;
    var t = setTimeout(function () {
      if (A !== s || s.dead || s.done) return;
      advanceStep();
    }, ms);
    s.timers.push(t);
  }

  function advanceStep() {
    var s = A;
    if (!s || s.dead || s.done) return;
    s.index++;
    if (s.index >= s.total) finishLesson();
    else loadStep();
  }

  // Best-effort campaign node reporting. The public contract is
  // completeCampaignNode('flick'); if the host has not recorded the node kind
  // (older cpMark call), fall back to the exact S0 flag key so a genuinely
  // finished lesson still clears its node.
  var CAMPAIGN_UNIT_BY_KEY = {
    'a': 's0-01', '01': 's0-01', '1': 's0-01', 'l1': 's0-01', 's0-01': 's0-01',
    'ka': 's0-02', 's0-02': 's0-02',
    'sata': 's0-03', '02': 's0-03', '2': 's0-03', 'l2': 's0-03',
    'sa': 's0-03', 'ta': 's0-03', 's0-03': 's0-03',
    'na': 's0-04', 'ha': 's0-04', 's0-04': 's0-04',
    'ma': 's0-05', 'ya': 's0-05', 's0-05': 's0-05',
    'ra': 's0-06', 'wa': 's0-06', 'n': 's0-06', 's0-06': 's0-06',
    'dakuon': 's0-07', 'dakuten': 's0-07', 'daku': 's0-07',
    '03': 's0-07', '3': 's0-07', 'l3': 's0-07', 's0-07': 's0-07',
    'yoon': 's0-08', 'youon': 's0-08', 's0-08': 's0-08'
  };

  function notifyCampaignComplete(s) {
    var yq = global.YQ;
    if (!yq || typeof yq.completeCampaignNode !== 'function') return false;
    var ok = false;
    try { ok = !!yq.completeCampaignNode('flick'); } catch (e) {}
    if (ok) return true;
    var keys = [s.entryKey, s.alias, s.lesson ? s.lesson.id : ''];
    for (var i = 0; i < keys.length; i++) {
      var k = trim(keys[i]).toLowerCase();
      var unitId = CAMPAIGN_UNIT_BY_KEY[k];
      if (!unitId) continue;
      try {
        if (yq.completeCampaignNode('yq_unit_flick_' + unitId)) return true;
      } catch (e2) {}
    }
    return false;
  }

  function finishLesson() {
    var s = A;
    if (!s || s.dead || s.done) return;
    s.done = true;
    s.lock = true;
    if (s.timer) {
      clearInterval(s.timer);
      s.timer = null;
    }
    var elapsed = Date.now() - s.startedAt;
    var attempts = s.correct + s.mistakes;
    var acc = attempts > 0 ? Math.round((s.correct / attempts) * 100) : 100;
    var payload = {
      ts: Date.now(),
      best: s.best,
      timeMs: elapsed,
      mistakes: s.mistakes,
      accuracy: acc
    };
    sfx('victory');
    markLessonDone(s.lesson.id, payload);
    if (s.alias) markLessonDone(s.alias, payload);
    // Genuine completion of every target in this session: report the campaign
    // node exactly here — never on entry, lesson switch, or back.
    notifyCampaignComplete(s);

    var fin = byId('fk-finish');
    if (fin) fin.hidden = false;
    var noEl = byId('fk-finish-no');
    if (noEl) noEl.textContent = s.lesson.no + ' // ' + s.lesson.title;
    var subEl = byId('fk-finish-sub');
    if (subEl) {
      subEl.textContent = s.lesson.kind === 'words'
        ? '6 个真词全部输入正确。'
        : '本课全部步骤完成。';
    }
    var timeEl = byId('fk-fin-time');
    if (timeEl) timeEl.textContent = fmtTime(elapsed);
    var accEl = byId('fk-fin-acc');
    if (accEl) accEl.textContent = acc + '%';
    var bestEl = byId('fk-fin-best');
    if (bestEl) bestEl.textContent = String(s.best);
    var barEl = byId('fk-progress-bar');
    if (barEl) barEl.style.width = '100%';

    var next = nextLesson(s.lesson.id);
    var nextBtn = byId('fk-fin-next');
    if (nextBtn) {
      if (next) {
        nextBtn.hidden = false;
        nextBtn.textContent = '下一关 ' + next.no + ' · ' + next.title + ' →';
        nextBtn.setAttribute('data-fk-act', 'next');
      } else {
        nextBtn.hidden = true;
        nextBtn.setAttribute('data-fk-act', 'next');
      }
    }
    var doneBtn = byId('fk-fin-done');
    if (doneBtn) {
      doneBtn.textContent = '继续闯关 →';
      doneBtn.setAttribute('data-fk-act', 'done');
    }
    var activePill = doc.querySelector('.fk-pill.on');
    if (activePill) activePill.classList.add('is-done');
    setFeedback('CLEAR', 'ok');
    if (s.handle) s.handle.setTarget('', 'blind');
  }

  function stepMistake() {
    var s = A;
    if (!s || s.dead || s.done) return;
    s.mistakes++;
    s.combo = 0;
    updateHud();
    sfx('wrong');
    haptic(24);
    setFeedback('✗ 不对，再试一次', 'bad');
    var stage = byId('fk-stage');
    if (stage) {
      stage.classList.remove('is-bad');
      void stage.offsetWidth;
      stage.classList.add('is-bad');
    }
    s.lock = true;
    var t = setTimeout(function () {
      if (A !== s || s.dead || s.done) return;
      if (s.handle) s.handle.setValue('');
      s.lock = false;
      updateWordProgress();
      updatePrompt();
      setFeedback('', '');
    }, 520);
    s.timers.push(t);
  }

  function stepSuccess() {
    var s = A;
    if (!s || s.dead || s.done || s.lock) return;
    s.lock = true;
    s.correct++;
    s.combo++;
    if (s.combo > s.best) s.best = s.combo;
    updateHud();
    sfx('correct', s.combo);
    haptic(14);
    var step = s.steps[s.index];
    var word = stepTarget(step, s.lesson);
    if (s.lesson.kind === 'words') {
      setFeedback('✓ ' + word + ' · ' + (step.cn || ''), 'ok');
      try {
        var yq = global.YQ || YQ;
        if (yq && typeof yq.speak === 'function') yq.speak(word, { isJa: true });
      } catch (e) {}
      scheduleAdvance(1350);
    } else {
      setFeedback('✓ 正确 · ' + word, 'ok');
      scheduleAdvance(430);
    }
  }

  function onAcademyInput(value) {
    var s = A;
    if (!s || s.dead || s.done || s.lock) return;
    var step = s.steps[s.index];
    if (!step) return;
    var target = stepTarget(step, s.lesson);
    updateWordProgress();
    var r = resolveGuide(value, target);
    if (r && r.done) {
      stepSuccess();
      return;
    }
    if (!r || r.error) {
      stepMistake();
      return;
    }
    if (s.lesson.kind !== 'words') {
      // Keep the lesson's teaching line visible; the keyboard hint does the
      // precise next-key coaching.
    }
  }

  function loadStep() {
    var s = A;
    if (!s || s.dead) return;
    var step = s.steps[s.index];
    if (!step) return;
    var target = stepTarget(step, s.lesson);
    s.lock = false;
    if (s.handle) {
      s.handle.setValue('');
      s.handle.setTarget(target, s.lesson.guideMode);
    }
    updatePrompt();
    updateHud();
    setFeedback('', '');
    updateWordProgress();
  }

  function mountLesson(lesson, startAt, alias, entryKey) {
    destroySession();
    var steps = buildSteps(lesson);
    var start = Math.max(0, Math.min(num(startAt), steps.length - 1));
    A = {
      lesson: lesson,
      steps: steps,
      total: steps.length,
      index: start,
      combo: 0,
      best: 0,
      correct: 0,
      mistakes: 0,
      startedAt: Date.now(),
      lock: false,
      done: false,
      dead: false,
      timers: [],
      timer: null,
      handle: null,
      alias: alias || '',
      entryKey: entryKey || alias || ''
    };

    var host = byId('fk-mount');
    if (!host) {
      A = null;
      return;
    }
    A.handle = mount(host, {
      initialValue: '',
      target: '',
      guideMode: lesson.guideMode,
      speakOnKey: true,
      showInputBox: true,
      showScriptToggle: false,
      showSubmit: false,
      showHeader: true,
      showLegend: true,
      onChange: function (value) { onAcademyInput(value); }
    });
    if (!A.handle) {
      A = null;
      return;
    }
    A.timer = setInterval(tickTimer, 500);
    loadStep();
  }

  function renderFlickDrill() {
    ensureFlickStyles();
    destroySession();
    var spec = pendingLesson;
    pendingLesson = null;
    var h = global.location ? String(global.location.hash || '').replace(/^#/, '') : '';
    if (!spec && h.indexOf('/flick-drill') === 0) spec = specFromPath(h);
    if (!spec || !spec.lesson) return { html: selectPageHtml(), immersive: true };
    var lesson = spec.lesson;
    var startAt = spec.startAt || 0;
    var alias = spec.alias || '';
    var entryKey = spec.entryKey || alias || '';
    return {
      html: lessonPageHtml(lesson),
      immersive: true,
      after: function () {
        mountLesson(lesson, startAt, alias, entryKey);
        // Defensive retry: never leave the route mounted without its 9-key
        // keyboard if the first mount raced the DOM insertion.
        if (!A && global.setTimeout) {
          global.setTimeout(function () {
            if (!A) mountLesson(lesson, startAt, alias, entryKey);
          }, 24);
        }
      }
    };
  }

  // -------------------------------------------------------------------------
  // routing / query normalization / academy actions
  // -------------------------------------------------------------------------
  function specFromPath(path) {
    var p = String(path == null ? '' : path).replace(/^#/, '');
    var key = '';
    var m = p.match(/[?&](?:lesson|l)=([^&#]*)/i);
    if (m) {
      key = m[1];
      try { key = decodeURIComponent(key); } catch (e) {}
      return trim(key) ? resolveLessonSpec(key) : null;
    }
    var pm = p.match(/flick-drill\/+([^?&#\/]+)/i);
    if (pm) {
      key = pm[1];
      try { key = decodeURIComponent(key); } catch (e2) {}
      return trim(key) ? resolveLessonSpec(key) : null;
    }
    return null;
  }

  var normalizingHash = false;

  function normalizeFlickHash() {
    if (!global.location || normalizingHash) return;
    var h = String(global.location.hash || '').replace(/^#/, '');
    // Only query / path-suffixed forms need canonicalising; the bare route is
    // already what the router matches.
    if (h.indexOf('/flick-drill?') !== 0 && h.indexOf('/flick-drill/') !== 0) return;
    var spec = specFromPath(h);
    pendingLesson = spec || null;
    normalizingHash = true;
    var base = String(global.location.href || '').split('#')[0];
    try {
      if (global.history && global.history.replaceState) {
        // replaceState deliberately does NOT fire hashchange: the current
        // render then reads the clean route and mounts the lesson once.
        global.history.replaceState(null, '', base + '#/flick-drill');
      } else {
        global.location.hash = '/flick-drill';
      }
    } catch (e) {
      try { global.location.hash = '/flick-drill'; } catch (e2) {}
    }
    normalizingHash = false;
  }

  function patchRenderOnce() {
    var yq = global.YQ;
    if (!yq || typeof yq.render !== 'function' || yq.__yqFlickPatched) return;
    var orig = yq.render;
    yq.render = function () {
      normalizeFlickHash();
      return orig.apply(yq, arguments);
    };
    yq.__yqFlickPatched = true;
  }

  // The core router compares the raw hash before rendering, so a
  // '/flick-drill?lesson=…' route that is already the current hash would
  // otherwise fall through to /home. Strip the query before handing the path
  // to the router and carry the lesson in-memory instead.
  function patchGoOnce() {
    var yq = global.YQ;
    if (!yq || typeof yq.go !== 'function' || yq.__yqFlickGoPatched) return;
    var orig = yq.go;
    yq.go = function (path, replace) {
      if (typeof path === 'string' && path.indexOf('/flick-drill?') === 0) {
        pendingLesson = specFromPath(path) || null;
        return orig.call(yq, '/flick-drill', replace);
      }
      return orig.apply(yq, arguments);
    };
    yq.__yqFlickGoPatched = true;
  }

  function installRoute() {
    var yq = global.YQ;
    if (!yq || typeof yq.route !== 'function') return false;
    ensureFlickStyles();
    patchRenderOnce();
    patchGoOnce();
    normalizeFlickHash();
    if (!yq.__yqFlickRoute) {
      yq.route('/flick-drill', renderFlickDrill);
      // Path-suffixed form (#/flick-drill/na) is accepted too; the router
      // would otherwise treat it as an unknown route and fall back to /home.
      yq.route('/flick-drill/:lesson', renderFlickDrill);
      yq.__yqFlickRoute = true;
    }
    var h = global.location ? String(global.location.hash || '').replace(/^#/, '') : '';
    // If the app has already booted and flick.js was added later, a direct
    // #/flick-drill URL needs one render. Before app boot we must not render:
    // the boot render is the one that consumes the deep-linked lesson spec.
    var booted = doc && doc.body && doc.body.classList.contains('ready');
    if (booted && h.indexOf('/flick-drill') === 0) {
      var cur = yq.current ? yq.current() : null;
      if (!cur || cur.name !== '/flick-drill') {
        setTimeout(function () {
          try { yq.render(); } catch (e) {}
        }, 0);
      }
    }
    return true;
  }

  function isOnFlick() {
    var yq = global.YQ || YQ;
    if (yq && typeof yq.current === 'function') {
      var cur = yq.current();
      if (cur && cur.name === '/flick-drill') return true;
    }
    var h = global.location ? String(global.location.hash || '') : '';
    return h.indexOf('#/flick-drill') === 0;
  }

  function stopAcademySpeech() {
    var yq = global.YQ || YQ;
    if (yq && typeof yq.stopSpeak === 'function') {
      try { yq.stopSpeak(); } catch (e) {}
    }
  }

  function leaveAcademy() {
    var s = A;
    var incomplete = !!(s && !s.done);
    var yq = global.YQ || YQ;
    stopAcademySpeech();
    destroySession();
    pendingLesson = null;
    if (incomplete && yq && typeof yq.cancelCampaignNode === 'function') {
      try { yq.cancelCampaignNode(); } catch (e) {}
    }
    if (yq && typeof yq.back === 'function') yq.back('/home');
    else if (yq && typeof yq.go === 'function') yq.go('/home', true);
    else if (global.location) global.location.hash = '#/home';
  }

  function goHub() {
    destroySession();
    pendingLesson = null;
    var yq = global.YQ || YQ;
    if (yq && typeof yq.go === 'function') yq.go('/flick-drill', 'reset');
    else if (global.location) global.location.hash = '#/flick-drill';
  }

  function backFromLesson() {
    var s = A;
    var incomplete = !!(s && !s.done);
    var yq = global.YQ || YQ;
    stopAcademySpeech();
    destroySession();
    pendingLesson = null;
    // Only an unfinished session aborts the campaign node. A completed
    // lesson already called completeCampaignNode; leaving its summary must
    // not cancel the queued Stage Clear celebration.
    if (incomplete && yq && typeof yq.cancelCampaignNode === 'function') {
      try { yq.cancelCampaignNode(); } catch (e2) {}
    }
    if (yq && typeof yq.back === 'function') yq.back('/home');
    else if (yq && typeof yq.go === 'function') yq.go('/home', true);
    else if (global.location) global.location.hash = '#/home';
  }

  // Primary completion action: hand the just-cleared node back to /home where
  // the campaign plays its Stage Clear & node link-up celebration.
  function goCampaignHome() {
    stopAcademySpeech();
    destroySession();
    pendingLesson = null;
    var yq = global.YQ || YQ;
    if (yq && typeof yq.go === 'function') yq.go('/home', true);
    else if (global.location) global.location.hash = '#/home';
  }

  function navigateLesson(id, replace) {
    var key = lessonKeyFrom(id);
    var spec = resolveLessonSpec(key);
    if (!spec) return false;
    pendingLesson = spec;
    var navKey = key || spec.entryKey || spec.alias || spec.lesson.id;
    var yq = global.YQ || YQ;
    if (yq && typeof yq.go === 'function') {
      yq.go('/flick-drill?lesson=' + encodeURIComponent(navKey), replace ? true : undefined);
    } else if (global.location) {
      global.location.hash = '#/flick-drill?lesson=' + encodeURIComponent(navKey);
    }
    return true;
  }

  function openAcademy(lessonKey) {
    if (lessonKey) return startLesson(lessonKey);
    var yq = global.YQ || YQ;
    if (yq && typeof yq.go === 'function') {
      if (isOnFlick()) yq.go('/flick-drill', 'reset');
      else yq.go('/flick-drill');
      return true;
    }
    if (global.location) {
      global.location.hash = '#/flick-drill';
      return true;
    }
    return false;
  }

  function startLesson(lessonKey) {
    var key = lessonKeyFrom(lessonKey);
    var spec = resolveLessonSpec(key);
    if (!spec) return false;
    if (isOnFlick()) return navigateLesson(key || spec.entryKey || spec.lesson.id, !!A);
    pendingLesson = spec;
    var navKey = spec.entryKey || spec.alias || spec.lesson.id;
    var yq = global.YQ || YQ;
    if (yq && typeof yq.go === 'function') {
      yq.go('/flick-drill?lesson=' + encodeURIComponent(navKey));
    } else if (global.location) {
      global.location.hash = '#/flick-drill?lesson=' + encodeURIComponent(navKey);
    }
    return true;
  }

  function hearCurrent() {
    var s = A;
    if (!s || s.dead) return;
    var step = s.steps[s.index];
    if (!step) return;
    var yq = global.YQ || YQ;
    if (!yq || typeof yq.speak !== 'function') return;
    var target = stepTarget(step, s.lesson);
    try {
      if (s.lesson.kind === 'words') yq.speak(target, { isJa: true });
      else yq.speak(target, { isKana: true });
    } catch (e) {}
  }

  function onDocClick(e) {
    if (!A && !byId('fk-route')) return;
    var el = closest(e.target, '[data-fk-act]');
    if (!el) return;
    var act = el.getAttribute('data-fk-act');
    if (act === 'exit') {
      if (e.preventDefault) e.preventDefault();
      leaveAcademy();
    } else if (act === 'back') {
      if (e.preventDefault) e.preventDefault();
      backFromLesson();
    } else if (act === 'hub') {
      if (e.preventDefault) e.preventDefault();
      goHub();
    } else if (act === 'start') {
      var sid = el.getAttribute('data-id');
      if (sid) {
        if (e.preventDefault) e.preventDefault();
        navigateLesson(sid, false);
      }
    } else if (act === 'pill') {
      var pid = el.getAttribute('data-id');
      if (pid) {
        if (e.preventDefault) e.preventDefault();
        navigateLesson(pid, !!A);
      }
    } else if (act === 'done') {
      if (e.preventDefault) e.preventDefault();
      goCampaignHome();
    } else if (act === 'next') {
      if (A) {
        var next = nextLesson(A.lesson.id);
        if (e.preventDefault) e.preventDefault();
        if (next) navigateLesson(next.id, true);
        else goCampaignHome();
      }
    } else if (act === 'replay') {
      if (A) {
        if (e.preventDefault) e.preventDefault();
        navigateLesson(A.entryKey || A.alias || A.lesson.id, true);
      }
    } else if (act === 'hear') {
      if (e.preventDefault) e.preventDefault();
      hearCurrent();
    }
  }

  var docBound = false;
  var hashBound = false;

  function bindGlobalOnce() {
    if (!doc) return;
    if (!docBound) {
      doc.addEventListener('click', onDocClick, false);
      docBound = true;
    }
    if (!hashBound) {
      global.addEventListener('hashchange', function () {
        // Canonicalise ?lesson= / path-suffixed forms before the app's own
        // hashchange listener calls YQ.render().
        normalizeFlickHash();
        var h = global.location ? String(global.location.hash || '').replace(/^#/, '') : '';
        if (h.indexOf('/flick-drill') !== 0) {
          var s = A;
          var incomplete = !!(s && !s.done);
          var yq = global.YQ || YQ;
          stopAcademySpeech();
          destroySession();
          pendingLesson = null;
          // Hardware back / tab navigation mid-lesson aborts the node too.
          if (incomplete && yq && typeof yq.cancelCampaignNode === 'function') {
            try { yq.cancelCampaignNode(); } catch (e) {}
          }
        }
      }, false);
      global.addEventListener('beforeunload', function () { destroySession(); }, false);
      hashBound = true;
    }
  }

  function boot() {
    if (!global.YQ) {
      setTimeout(boot, 60);
      return;
    }
    YQ = global.YQ;
    ensureFlickStyles();
    installRoute();
    bindGlobalOnce();
  }

  // -------------------------------------------------------------------------
  // public API
  // -------------------------------------------------------------------------
  var API = {
    version: '1.0.0',
    mount: mount,
    ensureStyles: ensureFlickStyles,
    open: openAcademy,
    openAcademy: openAcademy,
    openLesson: startLesson,
    startLesson: startLesson,
    nextExpectedKana: nextExpectedKana,
    guideFor: function (value, target) { return resolveGuide(value, target); },
    charInfo: function (ch) {
      var info = CHAR_INFO[normCh(ch)];
      if (!info) return null;
      var key = KEY_BY_ID[info.keyId];
      return {
        keyId: info.keyId,
        key: key ? key.center : '',
        dir: info.dir,
        taps: info.taps,
        mods: info.mods,
        base: info.base
      };
    },
    lessons: function () {
      var out = [];
      for (var i = 0; i < LESSONS.length; i++) {
        out.push({
          id: LESSONS[i].id,
          no: LESSONS[i].no,
          title: LESSONS[i].title,
          sub: LESSONS[i].sub,
          guideMode: LESSONS[i].guideMode,
          steps: stepCount(LESSONS[i])
        });
      }
      return out;
    },
    keys: KEYS
  };

  global.YQ_FLICK = API;
  if (global.YQ) boot();
  else setTimeout(boot, 60);

})(window);