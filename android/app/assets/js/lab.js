/* YakiQuiz — Speak Anything Lab, FSRS review screen, kanji browser
 *
 * Registers:
 *   /lab     自写朗读 · 词句实验室
 *   /review  每日科学复习 · 遗忘曲线
 *   /kanji   N5–N1 常用汉字
 *
 * UI strings are escaped and all custom styles are scoped with lab-/srs-/kj-/
 * rv- prefixes, so the module can be dropped into the existing app.css theme
 * without touching it.  Every colour is a CSS custom property with a literal
 * fallback, which keeps dark mode correct on the existing palette.
 */
(function (global) {
  'use strict';

  var YQ = global.YQ || {};
  var state = YQ.state || { settings: {}, words: { saved: [] } };
  var esc = typeof YQ.esc === 'function' ? YQ.esc : function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  // Monochrome slow-playback icon: prefer the shared runtime helper when it
  // exists, otherwise fall back to a crisp inline clock SVG (currentColor).
  function slowIconHtml() {
    if (global.YQ && typeof global.YQ.slowIcon === 'function') {
      try { return global.YQ.slowIcon(); } catch (e) { /* fall through */ }
    }
    return '<svg class="ico-slow" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  }

  var LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
  var HIST_KEY = 'yq_lab_hist';
  var MAX_HIST = 20;
  var DEMO = ['おはようございます', '日本語を勉強しています', '食べられませんでした', 'よろしくお願いします'];

  function num(value, fallback) {
    value = Number(value);
    return isFinite(value) ? value : fallback;
  }

  function clamp(value, low, high) {
    value = num(value, low);
    return Math.max(low, Math.min(high, value));
  }

  function toast(message, ms) {
    if (typeof YQ.toast === 'function') YQ.toast(message, ms);
  }

  function byId(id) {
    if (!global.document || typeof global.document.getElementById !== 'function') return null;
    try { return global.document.getElementById(id); } catch (e) { return null; }
  }

  function stopSpeak() {
    if (typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) { /* ignore */ }
    }
  }

  function haptic(ms) {
    if (typeof YQ.haptic === 'function') {
      try { YQ.haptic(ms || 10); } catch (e) { /* ignore */ }
    }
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

  function splitReadings(list) {
    var out = [];
    asArray(list).forEach(function (item) {
      String(item).split(/[、,，\/]/).forEach(function (part) {
        part = part.trim();
        if (part) out.push(part);
      });
    });
    return out;
  }

  function toHiragana(value) {
    return String(value == null ? '' : value).replace(/[\u30a1-\u30f6]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0x60);
    });
  }

  function cleanReading(value) {
    return String(value == null ? '' : value)
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/[.\s\u3000・、，,]/g, '')
      .replace(/^-+|-+$/g, '')
      .trim();
  }

  function normalizeKana(value) {
    return toHiragana(value)
      .replace(/[\s\u3000・、。，,．\.・…「」『』（）()]/g, '')
      .trim();
  }

  function isShortKana(text) {
    var compact = String(text == null ? '' : text)
      .replace(/[\s\u3000。、，．,.！？!?…「」『』（）()・]/g, '');
    if (!compact || compact.length > 2) return false;
    return /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u309d\u309e]+$/.test(compact);
  }

  function speakValue(value, opts) {
    opts = opts || {};
    var text = String(value == null ? '' : value).trim();
    if (!text) return Promise.resolve(false);
    if (typeof YQ.speak !== 'function') return Promise.resolve(false);
    try {
      return Promise.resolve(YQ.speak(text, {
        isJa: true,
        isKana: isShortKana(text),
        rate: num(opts.rate, 1) || 1,
        el: opts.el || null,
        user: true
      })).catch(function () { return false; });
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  // =====================================================================
  // Scoped styles (all values use existing YQ custom properties)
  // =====================================================================
  function injectStyles() {
    if (!global.document || typeof global.document.createElement !== 'function') return;
    try {
      if (typeof document.getElementById === 'function' && document.getElementById('yq-ext-style')) return;
    } catch (e) { return; }
    var style = document.createElement('style');
    style.id = 'yq-ext-style';
    style.textContent = `
.lab-label{font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.06em;color:var(--ink2);margin:0 0 6px;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.lab-textarea{min-height:132px;font-size:calc(20px * var(--fz, 1));line-height:1.75;letter-spacing:.01em;font-family:var(--font-jp)}
.lab-tools{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.lab-btn{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);padding:8px 11px;font-size:calc(12.5px * var(--fz, 1));font-weight:700;letter-spacing:.04em;line-height:1.25}
.lab-btn:active{border-color:var(--pink);color:var(--pink-d);background:var(--surface-hover)}
.lab-btn.pri{background:var(--pink);border-color:var(--pink);color:var(--accent-ink);box-shadow:var(--pink-shadow)}
.lab-btn.pri:active{background:var(--ink);border-color:var(--ink);color:var(--card)}
.lab-btn.warn{background:var(--green-bg);border-color:var(--green-border);color:var(--green)}
.lab-btn.danger{background:var(--red-bg);border-color:var(--red-border);color:var(--red)}
.lab-status{min-height:20px;margin-top:9px;font-family:var(--font-mono);font-size:calc(11.5px * var(--fz, 1));color:var(--ink2);line-height:1.5}
.lab-note{margin:8px 0 0;font-size:calc(11.5px * var(--fz, 1));line-height:1.6;color:var(--ink3)}
.lab-demo{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}
.lab-demo button{border:1px solid var(--pink-border);background:var(--pink-xl);color:var(--pink-d);padding:5px 10px;font-size:calc(12px * var(--fz, 1));font-weight:700;line-height:1.3}
.lab-demo button:active{background:var(--pink);color:var(--accent-ink)}
.lab-res-head{font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.08em;color:var(--ink);margin:10px 0 4px;padding-left:8px;border-left:2px solid var(--pink);display:flex;justify-content:space-between;align-items:baseline}
.lab-res-head span{font-family:var(--font-mono);font-size:calc(10.5px * var(--fz, 1));color:var(--ink3);font-weight:400}
.lab-item{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line)}
.lab-item:last-child{border-bottom:none;padding-bottom:2px}
.lab-item-main{flex:1;min-width:0}
.lab-item-top{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}
.lab-w{font-size:calc(17px * var(--fz, 1));font-weight:700;color:var(--ink);font-family:var(--font-jp);word-break:break-word}
.lab-r{font-size:calc(12px * var(--fz, 1));color:var(--pink-d);font-family:var(--font-jp)}
.lab-m{font-size:calc(12px * var(--fz, 1));color:var(--ink2);line-height:1.55;margin-top:1px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.lab-mini{flex:none;width:34px;height:34px;border:1px solid var(--line-strong);background:var(--surface-2);font-size:calc(15px * var(--fz, 1));display:grid;place-items:center;color:var(--ink);padding:0}
.lab-mini:active{border-color:var(--pink);background:var(--pink-l);color:var(--pink-d)}
.lab-save-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:11px}
.lab-save-row{min-width:0}
.lab-save-row label{display:block;font-size:calc(11px * var(--fz, 1));font-weight:600;letter-spacing:.04em;color:var(--ink2);margin:0 0 4px}
.lab-save-input{width:100%;border:1px solid var(--line);background:var(--surface-2);padding:9px 10px;font-size:calc(14px * var(--fz, 1));outline:none;color:var(--ink)}
.lab-save-input:focus{border-color:var(--outline);background:var(--card)}
.lab-hist-item{display:flex;gap:8px;align-items:center;width:100%;background:none;border:none;border-bottom:1px solid var(--line);padding:9px 0;text-align:left;color:var(--ink);font-size:calc(13px * var(--fz, 1))}
.lab-hist-item:last-of-type{border-bottom:none}
.lab-hist-item:active{background:var(--surface-hover);color:var(--pink-d)}
.lab-hist-item b{font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--font-jp)}
.lab-hist-item span{margin-left:auto;font-family:var(--font-mono);font-size:calc(10px * var(--fz, 1));color:var(--ink3);flex:none}
.srs-statline{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:calc(13px * var(--fz, 1));color:var(--ink2);margin:4px 0 7px}
.srs-statline b{font-family:var(--font-display);color:var(--pink-d);font-size:calc(14px * var(--fz, 1));letter-spacing:.04em}
.srs-card{position:relative;text-align:center;padding:24px 16px 18px;min-height:270px;border-top:3px solid var(--pink);display:flex;flex-direction:column;align-items:center;justify-content:center}
.srs-kind{font-family:var(--font-display);font-size:calc(11px * var(--fz, 1));font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ink3);margin-bottom:12px}
.srs-front{font-size:calc(42px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;line-height:1.35;letter-spacing:.03em;word-break:break-word;font-family:var(--font-jp);max-width:100%}
.srs-front.long{font-size:calc(28px * var(--fz, 1));line-height:1.5}
.srs-front.xlong{font-size:calc(21px * var(--fz, 1));line-height:1.6;text-align:left}
.srs-speak-row{display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap}
.srs-speak-row .btn{display:inline-flex;align-items:center;justify-content:center;gap:5px}
.ico-slow{display:inline-block;width:15px;height:15px;vertical-align:-0.22em;flex:none;color:inherit;pointer-events:none}
.srs-reveal{margin-top:12px;padding-top:12px;border-top:1px solid var(--line);width:100%;text-align:left}
.srs-label{font-family:var(--font-display);font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--ink3);margin:11px 0 3px}
.srs-label:first-child{margin-top:0}
.srs-reading{font-size:calc(16px * var(--fz, 1));font-weight:700;color:var(--pink-d);font-family:var(--font-jp);word-break:break-word}
.srs-meaning{font-size:calc(15px * var(--fz, 1));line-height:1.7;color:var(--ink);word-break:break-word}
.srs-usage{font-size:calc(13px * var(--fz, 1));line-height:1.7;color:var(--ink2)}
.srs-ex{font-size:calc(14px * var(--fz, 1));line-height:1.7;background:var(--surface-soft);border-left:2px solid var(--pink);padding:9px 11px;margin-top:5px;display:flex;gap:8px;align-items:flex-start;text-align:left;font-family:var(--font-jp)}
.srs-ex span{flex:1;min-width:0;word-break:break-word}
.srs-grades{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px;width:100%}
.srs-grade{border:1px solid var(--line-strong);padding:9px 2px;background:var(--card);color:var(--ink);display:flex;flex-direction:column;gap:2px;align-items:center;justify-content:center;font-size:calc(12px * var(--fz, 1));font-weight:700;min-height:60px;line-height:1.25}
.srs-grade b{font-size:calc(12px * var(--fz, 1));font-weight:700;white-space:nowrap}
.srs-grade small{font-family:var(--font-mono);font-size:calc(11px * var(--fz, 1));font-weight:500;color:var(--ink2);white-space:nowrap}
.srs-grade:active{border-color:var(--pink)}
.srs-grade.g1{background:var(--red-bg);border-color:var(--red-border);color:var(--red)}
.srs-grade.g2{background:var(--surface-2)}
.srs-grade.g3{background:var(--pink);border-color:var(--pink);color:var(--accent-ink)}
.srs-grade.g3 small{color:var(--accent-ink);opacity:.82}
.srs-grade.g4{background:var(--green-bg);border-color:var(--green-border);color:var(--green)}
.srs-blind-btn{width:100%;min-height:158px;border:1px dashed var(--outline);background:var(--surface-2);color:var(--ink);font-size:calc(20px * var(--fz, 1));font-weight:700;letter-spacing:.04em;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:16px}
.srs-blind-btn span{font-size:calc(13.5px * var(--fz, 1));color:var(--ink2);font-weight:400}
.srs-blind-btn:active{background:var(--pink-xl);border-color:var(--pink)}
.srs-done{text-align:center;padding:32px 16px 24px;border-top:3px solid var(--pink)}
.srs-done-icon{font-size:calc(46px * clamp(0.92, var(--fz, 1), 1.08));line-height:1.1}
.srs-done h2{font-size:calc(19px * var(--fz, 1));font-weight:700;letter-spacing:.06em;margin:10px 0 6px}
.srs-done p{font-size:calc(13px * var(--fz, 1));color:var(--ink2);margin:0 0 16px;line-height:1.6}
.srs-done-actions{display:grid;gap:9px;max-width:320px;margin:0 auto}
.kj-tabs{display:flex;gap:6px;overflow-x:auto;padding:2px 0 8px;-webkit-overflow-scrolling:touch}
.kj-tabs::-webkit-scrollbar{display:none}
.kj-tab{flex:none;border:1px solid var(--line);background:var(--card);padding:7px 13px;font-family:var(--font-display);font-size:calc(13px * var(--fz, 1));font-weight:700;letter-spacing:.06em;color:var(--ink2);white-space:nowrap}
.kj-tab b{font-size:calc(10.5px * var(--fz, 1));opacity:.72;margin-left:4px;font-weight:600}
.kj-tab.on{background:var(--pink);border-color:var(--pink);color:var(--accent-ink)}
.kj-search{margin-top:2px}
.kj-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:9px}
.kj-cell{aspect-ratio:1/1;min-height:58px;border:1px solid var(--line);background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:var(--ink);box-shadow:var(--shadow);padding:2px;overflow:hidden}
.kj-cell:active{border-color:var(--pink);background:var(--pink-xl)}
.kj-cell b{font-size:calc(24px * var(--fz, 1));font-weight:700;line-height:1;font-family:var(--font-jp)}
.kj-cell span{font-size:calc(8.5px * var(--fz, 1));color:var(--ink3);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 2px;font-family:var(--font-jp)}
.kj-count{font-family:var(--font-mono);font-size:calc(11px * var(--fz, 1));color:var(--ink3);margin:9px 0 2px;line-height:1.5}
.kj-detail-head{display:flex;align-items:center;gap:14px;margin-bottom:6px}
.kj-detail-char{width:82px;height:82px;background:var(--surface-2,#F8F8F6);border:1px solid var(--line,#E4E4DF);border-left:3px solid var(--hg-volt-d,#9EA800);color:var(--ink,#18181B);display:grid;place-items:center;font-size:calc(48px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;flex:none;font-family:var(--font-jp)}
.kj-detail-meta{flex:1;min-width:0}
.kj-detail-meta h3{font-size:calc(18px * var(--fz, 1));font-weight:700;letter-spacing:.06em;margin:0 0 4px}
.kj-detail-meta p{margin:0;font-size:calc(12px * var(--fz, 1));color:var(--ink2);line-height:1.6}
.kj-label{font-family:var(--font-display);font-size:calc(10.5px * var(--fz, 1));font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--ink3);margin:14px 0 6px}
.kj-reads{display:flex;flex-wrap:wrap;gap:6px}
.kj-read{border:1px solid var(--line-strong);background:var(--surface-2);padding:6px 10px;font-size:calc(14px * var(--fz, 1));color:var(--ink);font-weight:700;font-family:var(--font-jp);line-height:1.35}
.kj-read:active{border-color:var(--pink);background:var(--pink-l);color:var(--pink-d)}
.kj-read span{font-size:calc(11px * var(--fz, 1));font-weight:400;opacity:.7}
.kj-actions{display:flex;gap:8px;margin-top:17px}
.kj-actions .btn{flex:1;min-width:0}
.kj-cell{position:relative}
.kj-cell .kanji-from-word{display:block;width:100%;margin:1px 0 0;padding:0 1px;border-left:none;background:none;text-align:center;font-size:calc(7px * var(--fz, 1));line-height:1.25;letter-spacing:0}
.kj-cell.is-written{border-color:var(--pink);background:var(--pink-xl)}
.kj-cell.is-written::before{content:"✓";position:absolute;top:1px;right:2px;font-size:calc(8px * var(--fz, 1));font-weight:700;line-height:1;color:var(--pink-d)}
.kj-inherit-chips{display:flex;flex-wrap:wrap;gap:6px}
.kj-inherit-chip{border-color:var(--pink-border);background:var(--pink-xl);color:var(--pink-d);padding:6px 10px;font-size:calc(13px * var(--fz, 1));display:inline-flex;align-items:center;gap:5px}
.kj-inherit-chip:active{background:var(--pink);border-color:var(--pink);color:var(--accent-ink)}
.lab-accum-badge{display:inline-flex;align-items:center;margin-top:5px;padding:2px 7px;border:1px solid var(--green-border);background:var(--green-bg);color:var(--green);font-size:calc(10.5px * var(--fz, 1));font-weight:700;letter-spacing:.03em;line-height:1.5}
.lab-accum-btn{margin-top:5px;min-height:0;padding:2px 9px;font-size:calc(10.5px * var(--fz, 1));line-height:1.5}
.seg.mb12>button{flex:1;min-width:0;border:1px solid transparent;background:transparent;padding:9px 5px;font-size:calc(13px * var(--fz, 1));color:var(--ink2);font-weight:700;letter-spacing:.04em}
.seg.mb12>button.on{background:var(--pink);border-color:var(--pink);color:var(--accent-ink)}
@media(min-width:520px){.kj-grid{grid-template-columns:repeat(7,1fr)}}
@media(max-width:359px){.lab-save-grid{grid-template-columns:1fr}.srs-front{font-size:calc(36px * clamp(0.92, var(--fz, 1), 1.08))}.srs-grades{gap:5px}.srs-grade b{font-size:calc(11px * var(--fz, 1))}.srs-grade small{font-size:calc(9.5px * var(--fz, 1))}}
`;
    try {
      var host = document.head || document.documentElement;
      if (host && typeof host.appendChild === 'function') host.appendChild(style);
    } catch (e) { /* non-DOM test sandbox */ }
  }
  injectStyles();

  // ---------------------------------------------------------------------
  // Micro-batch / micro-drill styles (v2.4)
  // Kept in a separate <style> so the legacy sheet can be cached untouched.
  // Strict Hypergryph geometry: every component is 0px radius and every
  // colour resolves through an existing token with a literal fallback.
  // ---------------------------------------------------------------------
  function ensureLabMicroStyles() {
    if (!global.document || typeof global.document.createElement !== 'function') return;
    try {
      if (typeof document.getElementById === 'function' && document.getElementById('yq-lab-micro-style')) return;
    } catch (e) { return; }
    var css = [
      '.rv-batch,.rv-batch-lobby{margin:0 0 4px;padding:20px 18px;background:var(--card,#FFFFFF);color:var(--ink,#18181B);border:1px solid var(--line,#E4E4DF);border-left:3px solid var(--hg-volt-d,#9EA800);border-radius:0;text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.03)}',
      '.rv-batch-kicker{font-family:var(--font-mono,monospace);font-size:calc(10px * var(--fz, 1));line-height:1.4;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--ink2,#52525B)}',
      '.rv-batch-big{display:flex;align-items:baseline;gap:8px;margin:8px 0 2px;font-family:var(--font-display,sans-serif);font-size:calc(52px * clamp(0.92, var(--fz, 1), 1.08));font-weight:800;line-height:1;letter-spacing:-.02em;color:var(--ink,#18181B)}',
      '.rv-batch-big span{font-family:var(--font-sans,sans-serif);font-size:calc(12.5px * var(--fz, 1));font-weight:700;letter-spacing:.08em;color:var(--ink2,#52525B)}',
      '.rv-batch-calm{margin:8px 0 2px;font-size:calc(13px * var(--fz, 1));line-height:1.7;color:var(--ink2,#52525B)}',
      '.rv-thumb-dock{position:sticky;bottom:78px;bottom:calc(78px + env(safe-area-inset-bottom));z-index:8;margin-top:12px;padding:8px 0 4px;background:var(--bg,#F4F4F2);border-radius:0}',
      '.rv-cta-volt{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;padding:13px 14px;border:1px solid var(--hg-volt);border-radius:0;background:var(--hg-volt);color:var(--accent-ink,#14211A);font-family:var(--font-sans,sans-serif);font-size:calc(14.5px * var(--fz, 1));font-weight:800;letter-spacing:.01em;line-height:1.3;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:none}',
      '.rv-cta-volt:active{background:var(--hg-volt-d,#9EA800);border-color:var(--hg-volt-d,#9EA800);color:var(--card,#FFFFFF);box-shadow:none}',
      '.rv-batch-hint{margin-top:9px;text-align:center;font-size:calc(11.5px * var(--fz, 1));line-height:1.6;color:var(--ink3,#86868E)}',
      '.rv-batch-hint b{color:var(--ink,#18181B);font-weight:700}',
      '.rv-thumb-dock .btn{width:100%;min-height:46px;margin-top:8px;border-radius:0}',
      '.rv-batch-done,.rv-batch-clear{margin:0 0 4px;padding:20px 18px;text-align:center;background:var(--card,#FFFFFF);color:var(--ink,#18181B);border:1px solid var(--line,#E4E4DF);border-left:3px solid var(--hg-volt-d,#9EA800);border-radius:0;box-shadow:0 2px 10px rgba(0,0,0,.03)}',
      '.rv-batch-done h2{margin:2px 0 7px;font-size:calc(21px * var(--fz, 1));font-weight:800;line-height:1.35;letter-spacing:.02em;color:var(--ink,#18181B)}',
      '.rv-batch-done-sub{margin:0 0 15px;font-size:calc(13px * var(--fz, 1));line-height:1.65;color:var(--ink2,#52525B)}',
      '.rv-batch-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:0 0 4px}',
      '.rv-batch-stat{border:1px solid var(--line,#E4E4DF);border-radius:0;background:var(--surface-2,#F8F8F6);padding:10px 4px}',
      '.rv-batch-stat b{display:block;font-family:var(--font-display,sans-serif);font-size:calc(21px * var(--fz, 1));font-weight:800;line-height:1.1;color:var(--ink,#18181B)}',
      '.rv-batch-stat span{display:block;margin-top:3px;font-size:calc(10.5px * var(--fz, 1));line-height:1.3;letter-spacing:.05em;color:var(--ink3,#86868E)}',
      '.rv-batch-zero{margin:2px 0 4px;padding:17px 10px;border:1px dashed var(--hg-volt-d,#9EA800);border-radius:0;background:var(--hg-volt-bg,rgba(212, 225, 0, 0.14));font-size:calc(15.5px * var(--fz, 1));font-weight:800;line-height:1.5;letter-spacing:.02em;color:var(--ink,#18181B)}',
      '.rv-segwrap{margin:2px 0 12px}',
      '.rv-segbar{display:flex;gap:4px;width:100%;height:9px;border-radius:0}',
      '.rv-segbar i{display:block;flex:1 1 0;min-width:0;height:9px;border-radius:0;background:var(--line,#E4E4DF);transition:background .16s ease}',
      '.rv-segbar i.done{background:var(--hg-volt-d,#9EA800)}',
      '.rv-segbar i.cur{background:var(--ink,#18181B)}',
      '.rv-segline{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-top:6px}',
      '.rv-segline b{font-family:var(--font-display,sans-serif);font-size:calc(12.5px * var(--fz, 1));font-weight:800;letter-spacing:.05em;color:var(--ink,#18181B)}',
      '.rv-segline span{font-family:var(--font-mono,monospace);font-size:calc(10.5px * var(--fz, 1));color:var(--ink3,#86868E)}',
      /* One-screen review (390x844 audit): the active card fills the space
         between the stat line and the thumb nav, options/actions sink to the
         bottom of the card, and the rating row stays in the thumb arc. */
      '.review .srs-thumb-stage{justify-content:flex-start;min-height:calc(100vh - 352px - env(safe-area-inset-bottom,0px));min-height:calc(100dvh - 352px - env(safe-area-inset-bottom,0px));padding:16px 16px 12px}',
      '.review .srs-thumb-stage .srs-opts{margin-top:auto;padding-top:12px}',
      '.review .srs-thumb-stage .srs-opt{min-height:48px;padding:10px 13px}',
      '.review .srs-thumb-stage > .btn.wide{margin-top:auto}',
      '.review .srs-thumb-stage .srs-verdict{margin-bottom:12px}',
      '.review .srs-thumb-stage .srs-reveal + .btn.wide{margin-top:14px}',
      '.review .srs-thumb-stage .srs-reveal-cta{width:100%;margin-top:auto;padding-top:18px}',
      '.review .srs-thumb-stage .srs-grades{position:sticky;bottom:78px;bottom:calc(78px + env(safe-area-inset-bottom));z-index:6;margin-top:auto;padding:7px 0 3px;background:var(--card,#FFFFFF);border-top:1px solid var(--line,#E4E4DF)}',
      '.review .srs-thumb-stage .srs-grade{min-height:56px}',
      '.review .srs-thumb-stage .srs-grade small{font-size:calc(10.5px * var(--fz, 1))}',
      '.kj-switch{display:flex;gap:3px;margin:0 0 12px;padding:3px;border:1px solid var(--line,#E4E4DF);border-radius:0;background:var(--bg2,#ECEEE9)}',
      '.kj-switch-btn{flex:1 1 0;min-width:0;min-height:44px;padding:9px 6px;border:1px solid transparent;border-radius:0;background:transparent;color:var(--ink2,#52525B);font-family:var(--font-sans,sans-serif);font-size:calc(12.5px * var(--fz, 1));font-weight:700;line-height:1.35;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.kj-switch-btn.on{background:var(--card,#FFFFFF);color:var(--ink,#18181B);font-weight:700;border:1px solid var(--line,#E4E4DF);box-shadow:0 1px 2px rgba(0,0,0,.03)}',
      '.kj-switch-btn:active{background:var(--card,#FFFFFF);color:var(--ink,#18181B)}',
      '.kj-micro-hero{margin:0;padding:20px 18px;border:1px solid var(--line,#E4E4DF);border-left:3px solid var(--hg-volt-d,#9EA800);border-radius:0;background:var(--card,#FFFFFF);color:var(--ink,#18181B);text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.03)}',
      '.kj-micro-kicker{font-family:var(--font-mono,monospace);font-size:calc(10px * var(--fz, 1));font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--ink3,#86868E)}',
      '.kj-micro-preview{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;max-width:230px;margin:14px auto 12px}',
      '.kj-micro-preview i{display:grid;place-items:center;aspect-ratio:1/1;min-height:42px;border:1px solid var(--line,#E4E4DF);border-radius:0;background:var(--surface-2,#F8F8F6);color:var(--ink3,#86868E);font-family:var(--font-jp,sans-serif);font-size:calc(20px * var(--fz, 1));font-style:normal;font-weight:700}',
      '.kj-micro-preview i:first-child{border-color:var(--hg-volt-d,#9EA800);background:var(--hg-volt-bg,rgba(212, 225, 0, 0.14));color:var(--hg-volt-d,#9EA800)}',
      '.kj-micro-hero h2{margin:0 0 6px;font-size:calc(22px * var(--fz, 1));font-weight:800;line-height:1.3;letter-spacing:.04em;color:var(--ink,#18181B)}',
      '.kj-micro-hero p{margin:0 auto 15px;max-width:340px;font-size:calc(12.5px * var(--fz, 1));line-height:1.7;color:var(--ink2,#52525B)}',
      '.kj-micro-hero-note{margin-top:9px;font-family:var(--font-mono,monospace);font-size:calc(10.5px * var(--fz, 1));line-height:1.5;letter-spacing:.04em;color:var(--ink3,#86868E)}',
      '.kj-micro-progress{display:flex;gap:4px;margin:0 0 9px;border-radius:0}',
      '.kj-micro-progress i{display:block;flex:1 1 0;height:7px;border-radius:0;background:var(--line,#E4E4DF)}',
      '.kj-micro-progress i.done{background:var(--hg-volt-d,#9EA800)}',
      '.kj-micro-progress i.cur{background:var(--ink,#18181B)}',
      '.kj-micro-progressline{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:0 0 4px}',
      '.kj-micro-progressline b{font-family:var(--font-display,sans-serif);font-size:calc(12px * var(--fz, 1));font-weight:800;letter-spacing:.06em;color:var(--ink,#18181B)}',
      '.kj-micro-progressline span{font-family:var(--font-mono,monospace);font-size:calc(10px * var(--fz, 1));color:var(--ink3,#86868E)}',
      /* One-screen kanji micro-drill (390x844 audit): the card fills the space
         above the thumb nav and the 记住了 / 稍后再见 row anchors to its bottom. */
      '.kj-micro-card{position:relative;display:flex;flex-direction:column;margin:0;min-height:calc(100vh - 392px - env(safe-area-inset-bottom,0px));min-height:calc(100dvh - 392px - env(safe-area-inset-bottom,0px));padding:16px 16px;border:1px solid var(--line,#E4E4DF);border-left:3px solid var(--hg-volt-d,#9EA800);border-radius:0;background:var(--card,#FFFFFF);color:var(--ink,#18181B);text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.03)}',
      '.kj-micro-level{margin:2px 0 0;font-family:var(--font-mono,monospace);font-size:calc(10.5px * var(--fz, 1));font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--ink3,#86868E)}',
      '.kj-micro-glyph{margin:2px 0 4px;font-family:var(--font-jp,sans-serif);font-size:calc(88px * clamp(0.92, var(--fz, 1), 1.08));font-weight:700;line-height:1.08;letter-spacing:0;color:var(--ink,#18181B)}',
      '.kj-micro-wordlabel{margin:8px 0 5px;font-family:var(--font-display,sans-serif);font-size:calc(10.5px * var(--fz, 1));font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--ink3,#86868E)}',
      '.kj-micro-word{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;margin:0;padding:11px 12px;border:1px solid var(--line,#E4E4DF);border-radius:0;background:var(--surface-2,#F8F8F6)}',
      '.kj-micro-word b{font-family:var(--font-jp,sans-serif);font-size:calc(23px * var(--fz, 1));font-weight:700;line-height:1.25;letter-spacing:.05em;color:var(--ink,#18181B);word-break:break-word}',
      '.kj-micro-word b .kj-micro-hit{border-bottom:2px solid var(--hg-volt-d,#9EA800);padding-bottom:1px}',
      '.kj-micro-speak{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:9px 12px;border:1px solid var(--line-strong,#C8C8C2);border-radius:0;background:var(--card,#FFFFFF);color:var(--ink,#18181B);font-family:var(--font-sans,sans-serif);font-size:calc(12.5px * var(--fz, 1));font-weight:700;line-height:1.3}',
      '.kj-micro-speak:active{background:var(--hg-volt-bg,rgba(212, 225, 0, 0.14));border-color:var(--hg-volt-d,#9EA800);color:var(--hg-volt-d,#9EA800)}',
      '.kj-micro-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:44px;margin:10px 0 0;padding:10px 12px;border:1px dashed var(--line-strong,#C8C8C2);border-radius:0;background:transparent;color:var(--ink2,#52525B);font-family:var(--font-sans,sans-serif);font-size:calc(12px * var(--fz, 1));font-weight:700;line-height:1.4;text-align:left}',
      '.kj-micro-toggle:active{border-color:var(--hg-volt-d,#9EA800);color:var(--ink,#18181B)}',
      '.kj-micro-toggle em{flex:none;font-family:var(--font-mono,monospace);font-size:calc(9.5px * var(--fz, 1));font-style:normal;font-weight:500;letter-spacing:.02em;color:var(--ink3,#86868E)}',
      '.kj-micro-source{margin:10px 0 0;padding:12px;border:0;border-left:2px solid var(--hg-volt-d,#9EA800);border-radius:0;background:var(--surface-soft,#F5F5F2);text-align:left}',
      '.kj-micro-source-wrap[hidden]{display:none !important}',
      '.kj-micro-source .kj-label{margin-top:10px}',
      '.kj-micro-origin{margin-top:3px;font-size:calc(12.5px * var(--fz, 1));line-height:1.75;color:var(--ink2,#52525B)}',
      '.kj-micro-facts{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-top:10px}',
      '.kj-micro-facts span{display:block;padding:7px 5px;border:1px solid var(--line,#E4E4DF);border-radius:0;background:var(--card,#FFFFFF);font-size:calc(11px * var(--fz, 1));line-height:1.35;color:var(--ink2,#52525B);text-align:center}',
      '.kj-micro-facts b{display:block;margin-bottom:2px;font-family:var(--font-display,sans-serif);font-size:calc(9.5px * var(--fz, 1));letter-spacing:.1em;color:var(--ink3,#86868E)}',
      '.kj-micro-actions{position:sticky;bottom:78px;bottom:calc(78px + env(safe-area-inset-bottom));z-index:7;display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:auto 0 0;padding:8px 0 4px;background:var(--bg,#F4F4F2);border-radius:0}',
      '.kj-micro-card .kj-micro-actions{background:var(--card,#FFFFFF);padding:8px 0 0}',
      '.kj-micro-btn{min-height:52px;padding:10px 7px;border:1px solid var(--line-strong,#C8C8C2);border-radius:0;background:var(--card,#FFFFFF);color:var(--ink,#18181B);font-family:var(--font-sans,sans-serif);font-size:calc(12px * var(--fz, 1));font-weight:700;line-height:1.4;letter-spacing:.01em}',
      '.kj-micro-btn.volt{background:var(--hg-volt);border-color:var(--hg-volt);color:var(--accent-ink,#14211A)}',
      '.kj-micro-btn:active{border-color:var(--hg-volt-d,#9EA800);background:var(--surface-2,#F8F8F6);color:var(--ink,#18181B)}',
      '.kj-micro-btn.volt:active{border-color:var(--hg-volt-d,#9EA800);background:var(--hg-volt-d,#9EA800);color:var(--card,#FFFFFF)}',
      '.kj-micro-done{margin:0;padding:20px 18px;border:1px solid var(--line,#E4E4DF);border-left:3px solid var(--hg-volt-d,#9EA800);border-radius:0;background:var(--card,#FFFFFF);color:var(--ink,#18181B);text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.03)}',
      '.kj-micro-done h2{margin:0 0 7px;font-size:calc(20px * var(--fz, 1));font-weight:800;line-height:1.4;letter-spacing:.02em;color:var(--ink,#18181B)}',
      '.kj-micro-done p{margin:0 auto 15px;max-width:340px;font-size:calc(12.5px * var(--fz, 1));line-height:1.7;color:var(--ink2,#52525B)}',
      '.kj-micro-done-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:0 0 15px}',
      '.kj-micro-done-stats span{display:block;padding:9px 4px;border:1px solid var(--line,#E4E4DF);border-radius:0;background:var(--surface-2,#F8F8F6);font-size:calc(10.5px * var(--fz, 1));line-height:1.35;color:var(--ink3,#86868E)}',
      '.kj-micro-done-stats b{display:block;margin-bottom:2px;font-family:var(--font-display,sans-serif);font-size:calc(18px * var(--fz, 1));line-height:1.1;color:var(--ink,#18181B)}',
      '.lab-link-banner{margin:0;line-height:1.2}',
      '.lab-link-banner:empty{display:none}',
      '@media(max-width:359px){.kj-micro-glyph{font-size:calc(72px * clamp(0.92, var(--fz, 1), 1.08))}.kj-micro-btn{font-size:calc(11px * var(--fz, 1));padding:9px 5px}.kj-switch-btn{font-size:calc(11.5px * var(--fz, 1));padding:8px 4px}.rv-cta-volt{font-size:calc(13px * var(--fz, 1));padding:12px 8px;letter-spacing:0}.rv-batch-big{font-size:calc(44px * clamp(0.92, var(--fz, 1), 1.08))}.review .srs-thumb-stage .srs-grade{min-height:48px}}'
    ].join('');
    var style = document.createElement('style');
    style.id = 'yq-lab-micro-style';
    style.textContent = css;
    try {
      var host = document.head || document.documentElement;
      if (host && typeof host.appendChild === 'function') host.appendChild(style);
    } catch (e) { /* non-DOM test sandbox */ }
  }
  ensureLabMicroStyles();

  function pageHead(title, sub, right) {
    return '<header class="page-head"><div><h1>' + esc(title) + '</h1>' +
      (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' + (right || '') + '</header>';
  }

  // =====================================================================
  // Personal accumulation bridge (YQ.Progress — optional, guarded)
  // =====================================================================
  function progressRef() {
    return global.YQ && global.YQ.Progress ? global.YQ.Progress : null;
  }

  // Optional YQ.Progress banner.  Emits no markup at all when the bridge is
  // missing or returns an empty banner, so /review, /kanji and /lab never
  // open with a blank strip above the first card.
  function linkBanner(where) {
    var p = progressRef();
    var html = '';
    if (p && typeof p.renderLinkBanner === 'function') {
      try { html = p.renderLinkBanner(where) || ''; } catch (e) { html = ''; }
    }
    html = String(html);
    if (!html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '').replace(/\s+/g, '')) return '';
    return '<div class="lab-link-banner">' + html + '</div>';
  }

  function pulseGain(where, payload) {
    var p = progressRef();
    if (p && typeof p.pulseGain === 'function') {
      try { p.pulseGain(where, payload || {}); } catch (e) { /* optional API */ }
    }
  }

  function savedWordList() {
    var out = [];
    if (state && Array.isArray(state.savedWords)) out = out.concat(state.savedWords);
    if (state && state.words && Array.isArray(state.words.saved)) out = out.concat(state.words.saved);
    return out;
  }

  // One pass over saved words + SRS cards, reused for a whole result list.
  function collectedWordMap() {
    var map = Object.create(null);
    savedWordList().forEach(function (item) {
      var w = item && item.w != null ? item.w : item;
      if (w) map[String(w)] = 1;
    });
    var engine = global.YQ_SRS;
    try {
      if (engine && typeof engine.getAllCards === 'function') {
        var all = engine.getAllCards() || [];
        for (var i = 0; i < all.length; i++) {
          var card = all[i];
          if (card && card.w && (card.type === 'v' || card.type === 'u')) map[String(card.w)] = 1;
        }
      }
    } catch (e) { /* ignore */ }
    return map;
  }

  function isCollectedWord(map, w, r) {
    if (map && map[String(w)]) return true;
    var engine = global.YQ_SRS;
    if (engine && typeof engine.getCard === 'function') {
      try {
        if (engine.getCard('v:' + w + '|' + (r || ''))) return true;
        if (engine.getCard('u:' + w)) return true;
      } catch (e) { /* ignore */ }
    }
    return false;
  }

  // =====================================================================
  // Offline deinflector
  // =====================================================================
  var DEINFLECT_RULES = (function () {
    var rules = [];
    var seen = Object.create(null);

    function add(from, to) {
      from = String(from || '');
      to = String(to == null ? '' : to);
      if (!from || from === to) return;
      var id = from + '\u0000' + to;
      if (seen[id]) return;
      seen[id] = 1;
      rules.push({ from: from, to: to });
    }

    var polite = ['ます', 'ません', 'ました', 'ませんでした', 'ましょう', 'ませんか'];
    var godanRows = [['い', 'う'], ['き', 'く'], ['ぎ', 'ぐ'], ['し', 'す'], ['ち', 'つ'], ['に', 'ぬ'], ['び', 'ぶ'], ['み', 'む'], ['り', 'る']];
    godanRows.forEach(function (row) {
      polite.forEach(function (ending) { add(row[0] + ending, row[1]); });
    });
    polite.forEach(function (ending) { add(ending, 'る'); });

    var negativeRows = [['わ', 'う'], ['か', 'く'], ['が', 'ぐ'], ['さ', 'す'], ['た', 'つ'], ['な', 'ぬ'], ['ば', 'ぶ'], ['ま', 'む'], ['ら', 'る']];
    var negativeEnds = ['ない', 'なかった', 'なくて', 'なければ', 'ないで'];
    negativeRows.forEach(function (row) {
      negativeEnds.forEach(function (ending) { add(row[0] + ending, row[1]); });
    });
    negativeEnds.forEach(function (ending) { add(ending, 'る'); });

    // te / ta
    add('って', 'う'); add('って', 'つ'); add('って', 'る');
    add('った', 'う'); add('った', 'つ'); add('った', 'る');
    add('んで', 'ぬ'); add('んで', 'ぶ'); add('んで', 'む');
    add('んだ', 'ぬ'); add('んだ', 'ぶ'); add('んだ', 'む');
    add('いて', 'く'); add('いた', 'く');
    add('いで', 'ぐ'); add('いだ', 'ぐ');
    add('して', 'す'); add('した', 'す');
    add('て', 'る'); add('た', 'る'); add('まして', 'る');

    // progressive / resultative: 〜ている, 〜ています, 〜てる
    var teRows = [
      ['って', ['う', 'つ', 'る']],
      ['んで', ['ぬ', 'ぶ', 'む']],
      ['いて', ['く']],
      ['いで', ['ぐ']],
      ['して', ['す']]
    ];
    var teTails = ['いる', 'いた', 'います', 'いました', 'いない', 'いなかった', 'いたら', 'いるから', 'る', 'た'];
    teRows.forEach(function (row) {
      row[1].forEach(function (base) {
        teTails.forEach(function (tail) { add(row[0] + tail, base); });
      });
    });
    add('している', 'する'); add('しています', 'する'); add('していました', 'する');
    add('していた', 'する'); add('していない', 'する'); add('してる', 'する');
    ['ている', 'ています', 'ていました', 'ていた', 'ていません', 'ていない', 'てる', 'てた'].forEach(function (from) {
      add(from, 'る');
    });

    // conditional / desire / helper verbs / while / listing
    add('ったら', 'う'); add('ったら', 'つ'); add('ったら', 'る');
    add('んだら', 'ぬ'); add('んだら', 'ぶ'); add('んだら', 'む');
    add('いたら', 'く'); add('いだら', 'ぐ'); add('したら', 'す');
    add('たら', 'る');
    add('だったら', ''); add('じゃなかったら', ''); add('ではなかったら', '');
    add('行ったら', '行く'); add('行ったり', '行く');

    godanRows.forEach(function (row) {
      ['たい', 'たくない', 'たかった', 'たくなかった', 'たくて'].forEach(function (tail) {
        add(row[0] + tail, row[1]);
      });
    });
    ['たい', 'たくない', 'たかった', 'たくなかった', 'たくて'].forEach(function (tail) {
      add(tail, 'る');
    });
    add('したい', 'する'); add('したくない', 'する');
    add('したかった', 'する'); add('したくて', 'する'); add('しろ', 'する');

    var teHelperRows = [
      ['って', ['う', 'つ', 'る']],
      ['んで', ['ぬ', 'ぶ', 'む']],
      ['いて', ['く']],
      ['いで', ['ぐ']],
      ['して', ['す']]
    ];
    var teHelpers = ['ください', 'しまう', 'おく', 'みる', 'ある', 'ほしい'];
    teHelperRows.forEach(function (row) {
      row[1].forEach(function (base) {
        teHelpers.forEach(function (helper) { add(row[0] + helper, base); });
      });
    });
    teHelpers.forEach(function (helper) {
      add('て' + helper, 'る');
      add('して' + helper, 'する');
      add('行って' + helper, '行く');
    });

    godanRows.forEach(function (row) { add(row[0] + 'ながら', row[1]); });
    add('ながら', 'る');

    add('ったり', 'う'); add('ったり', 'つ'); add('ったり', 'る');
    add('んだり', 'ぬ'); add('んだり', 'ぶ'); add('んだり', 'む');
    add('いたり', 'く'); add('いだり', 'ぐ'); add('したり', 'す');
    add('たり', 'る');

    negativeRows.forEach(function (row) {
      add(row[0] + 'ず', row[1]);
      add(row[0] + 'ずに', row[1]);
    });
    add('ず', 'る'); add('ずに', 'る'); add('ろ', 'る'); add('んです', '');
    add('よかったです', 'いい'); add('よくなかった', 'いい');
    add('よくなかったです', 'いい'); add('よくありません', 'いい');

    // godan potential (書ける / 書けます / 書けない)
    var potentialRows = [['け', 'く'], ['げ', 'ぐ'], ['せ', 'す'], ['て', 'つ'], ['ね', 'ぬ'], ['べ', 'ぶ'], ['め', 'む'], ['れ', 'る'], ['え', 'う']];
    potentialRows.forEach(function (row) {
      ['る', 'ます', 'ました', 'ない', 'なかった', 'た', 'て', 'れば'].forEach(function (tail) {
        add(row[0] + tail, row[1]);
      });
    });

    // passive / potential
    var passiveRows = [['か', 'く'], ['が', 'ぐ'], ['さ', 'す'], ['た', 'つ'], ['な', 'ぬ'], ['ば', 'ぶ'], ['ま', 'む'], ['ら', 'る'], ['わ', 'う']];
    passiveRows.forEach(function (row) {
      add(row[0] + 'れる', row[1]);
      add(row[0] + 'れない', row[1]);
      add(row[0] + 'れた', row[1]);
      add(row[0] + 'れて', row[1]);
    });
    add('れる', 'る'); add('れない', 'る'); add('れた', 'る'); add('れて', 'る');

    // causative / causative-passive
    var causativeRows = [['か', 'く'], ['が', 'ぐ'], ['さ', 'す'], ['た', 'つ'], ['な', 'ぬ'], ['ば', 'ぶ'], ['ま', 'む'], ['ら', 'る'], ['わ', 'う']];
    causativeRows.forEach(function (row) {
      add(row[0] + 'せる', row[1]);
      add(row[0] + 'せない', row[1]);
      add(row[0] + 'せた', row[1]);
      add(row[0] + 'せて', row[1]);
      add(row[0] + 'せられる', row[1]);
      add(row[0] + 'される', row[1]);
    });
    add('させる', 'る'); add('させない', 'る'); add('させた', 'る');
    add('させて', 'る'); add('させられる', 'る');

    // conditional
    var conditionalRows = [['け', 'く'], ['げ', 'ぐ'], ['せ', 'す'], ['て', 'つ'], ['ね', 'ぬ'], ['べ', 'ぶ'], ['め', 'む'], ['れ', 'る'], ['え', 'う']];
    conditionalRows.forEach(function (row) { add(row[0] + 'ば', row[1]); });
    add('れば', 'る');

    // volitional
    var volitionalRows = [['こ', 'く'], ['ご', 'ぐ'], ['そ', 'す'], ['と', 'つ'], ['の', 'ぬ'], ['ぼ', 'ぶ'], ['も', 'む'], ['ろ', 'る'], ['お', 'う']];
    volitionalRows.forEach(function (row) { add(row[0] + 'う', row[1]); });
    add('よう', 'る');

    // i-adjective
    add('くなかった', 'い');
    add('くなかったです', 'い');
    add('かったら', 'い');
    add('かった', 'い');
    add('くない', 'い');
    add('くなさそう', 'い');
    add('くありませんでした', 'い');
    add('くありません', 'い');
    add('くないです', 'い');
    add('かったです', 'い');
    add('ければ', 'い');
    add('くて', 'い');
    add('すぎる', 'い');

    // polite copula / noun + な-adjective
    add('ではありませんでした', '');
    add('じゃありませんでした', '');
    add('ではありません', '');
    add('じゃありません', '');
    add('じゃなかった', '');
    add('ではなかった', '');
    add('じゃない', '');
    add('ではない', '');
    add('だった', '');
    add('でした', '');
    add('です', '');

    // important irregulars
    add('来ます', '来る'); add('来ました', '来る'); add('来ない', '来る');
    add('来なかった', '来る'); add('来て', '来る'); add('来た', '来る');
    add('来られる', '来る'); add('来させる', '来る'); add('来よう', '来る');
    add('来ません', '来る'); add('来ませんでした', '来る');

    add('します', 'する'); add('しました', 'する'); add('しない', 'する');
    add('しません', 'する'); add('しませんでした', 'する');
    add('しなかった', 'する'); add('して', 'する'); add('した', 'する');
    add('される', 'する'); add('させる', 'する'); add('しよう', 'する');
    add('できます', 'できる'); add('できません', 'できる');
    add('できた', 'できる'); add('できない', 'できる');

    add('行きます', '行く'); add('行きました', '行く'); add('行かない', '行く');
    add('行った', '行く'); add('行って', '行く'); add('行けば', '行く'); add('行こう', '行く');
    add('行っている', '行く'); add('行っていた', '行く'); add('行っています', '行く');
    add('行っていました', '行く'); add('行ってる', '行く'); add('行ってた', '行く');

    add('あります', 'ある'); add('ありません', 'ある');
    add('あった', 'ある'); add('あって', 'ある'); add('あれば', 'ある');

    add('よかった', 'いい'); add('よくない', 'いい');
    add('よくて', 'いい'); add('よければ', 'いい'); add('よく', 'いい');

    rules.sort(function (a, b) {
      if (b.from.length !== a.from.length) return b.from.length - a.from.length;
      return b.to.length - a.to.length;
    });
    return rules;
  })();

  function deinflectDetailed(text) {
    var input = String(text == null ? '' : text).trim();
    var results = [{ text: input, path: [] }];
    if (!input) return results;

    var seen = Object.create(null);
    seen[input] = 1;
    var frontier = [input];

    for (var depth = 0; depth < 3; depth++) {
      var next = [];
      for (var f = 0; f < frontier.length; f++) {
        var word = frontier[f];
        for (var r = 0; r < DEINFLECT_RULES.length; r++) {
          var rule = DEINFLECT_RULES[r];
          var len = rule.from.length;
          if (word.length < len) continue;
          if (word.slice(word.length - len) !== rule.from) continue;
          var base = word.slice(0, word.length - len) + rule.to;
          if (!base || seen[base]) continue;
          seen[base] = 1;
          results.push({ text: base, path: [rule.from + ' → ' + (rule.to || '∅')] });
          next.push(base);
          if (results.length >= 60) return results;
        }
      }
      if (!next.length) break;
      frontier = next;
    }
    return results;
  }

  function deinflect(text) {
    return deinflectDetailed(text).map(function (item) { return item.text; });
  }

  // =====================================================================
  // Lab screen
  // =====================================================================
  var labState = {
    text: '',
    reading: '',
    meaning: '',
    readTouched: false,
    meanTouched: false,
    lookup: null,
    composing: false,
    timer: null,
    run: 0,
    status: ''
  };

  function loadHistory() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(HIST_KEY) : null;
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (item) {
        return item && typeof item.t === 'string' && item.t;
      }).map(function (item) {
        return { t: item.t, at: typeof item.at === 'number' ? item.at : Date.now() };
      }).slice(0, MAX_HIST);
    } catch (e) {
      return [];
    }
  }

  var labHistory = loadHistory();

  function persistHistory() {
    try {
      if (global.localStorage) global.localStorage.setItem(HIST_KEY, JSON.stringify(labHistory));
    } catch (e) { /* quota */ }
  }

  function addHistory(text) {
    text = String(text == null ? '' : text).trim();
    if (!text) return;
    labHistory = [{ t: text, at: Date.now() }].concat(labHistory.filter(function (item) {
      return item.t !== text;
    })).slice(0, MAX_HIST);
    persistHistory();
    renderHistory();
  }

  function historyHTML() {
    if (!labHistory.length) return '<div class="empty tiny">还没有朗读记录</div>';
    return labHistory.map(function (item, index) {
      var when = '';
      if (typeof YQ.timeLabel === 'function') {
        try { when = YQ.timeLabel(item.at); } catch (e) { when = ''; }
      }
      return '<button type="button" class="lab-hist-item" data-act="labHistUse" data-i="' + index + '">' +
        '<b>' + esc(item.t) + '</b><span>' + esc(when) + '</span></button>';
    }).join('');
  }

  function renderHistory() {
    var box = byId('lab-hist');
    if (box) box.innerHTML = historyHTML();
  }

  function setLabStatus(message) {
    labState.status = String(message || '');
    var box = byId('lab-status');
    if (box) box.textContent = labState.status;
  }

  var vocabIndexCache = { len: -1, byW: null, byR: null };

  function ensureVocabIndex() {
    var list = Array.isArray(global.YQ_VOCAB) ? global.YQ_VOCAB : [];
    if (vocabIndexCache.byW && vocabIndexCache.len === list.length) return;
    var byW = Object.create(null);
    var byR = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.w) continue;
      var w = String(item.w);
      if (!byW[w]) byW[w] = [];
      byW[w].push(item);
      var r = String(item.r || '');
      if (r) {
        if (!byR[r]) byR[r] = [];
        byR[r].push(item);
      }
    }
    vocabIndexCache = { len: list.length, byW: byW, byR: byR };
  }

  var kanjiLookupCache = { src: null, len: -1, map: null, list: null };

  function ensureKanjiLookup() {
    var src = Array.isArray(global.YQ_KANJI) && global.YQ_KANJI.length ? global.YQ_KANJI :
      (typeof FALLBACK_KANJI !== 'undefined' ? FALLBACK_KANJI : []);
    if (kanjiLookupCache.map && kanjiLookupCache.src === src) return;
    var map = Object.create(null);
    var list = [];
    for (var i = 0; i < src.length; i++) {
      var raw = src[i];
      if (!raw) continue;
      var ch = String(raw.c || raw.kanji || '');
      if (!ch) continue;
      var item = {
        c: ch,
        lv: String(raw.lv || raw.l || 'N5'),
        s: Math.max(0, Math.round(num(raw.s || raw.strokes, 0))),
        on: splitReadings(raw.on || raw.onyomi),
        kun: splitReadings(raw.kun || raw.kunyomi),
        ws: asArray(raw.ws || raw.words || raw.compounds),
        m: String(raw.m || raw.meaning || '')
      };
      if (!map[ch]) {
        map[ch] = item;
        list.push(item);
      }
    }
    kanjiLookupCache = { src: src, len: src.length, map: map, list: list };
  }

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

  function normalizeGrammarPattern(value) {
    return String(value == null ? '' : value)
      .replace(/[〜～~]/g, '')
      .replace(/[\s\u3000「」『』（）()【】\[\]、。，．,.!?！？…・]/g, '');
  }

  function firstReading(kanji) {
    if (!kanji) return '';
    if (kanji.kun && kanji.kun.length) return cleanReading(kanji.kun[0]);
    if (kanji.on && kanji.on.length) return cleanReading(kanji.on[0]);
    return '';
  }

  /**
   * Offline lookup across vocab + kanji + grammar.  The returned `top` is only
   * populated for an exact / deinflected match, so sentence input never
   * auto-fills the save form with a random component word.
   */
  function lookup(text) {
    var q = String(text == null ? '' : text).trim();
    var result = { q: q, vocab: [], kanji: [], grammar: [], top: null, forms: [], matchedForms: [] };
    if (!q) return result;

    ensureVocabIndex();
    var vocabList = Array.isArray(global.YQ_VOCAB) ? global.YQ_VOCAB : [];
    var compact = q.replace(/[\s\u3000]+/g, '');
    var detailed = deinflectDetailed(compact);
    var formSeen = Object.create(null);
    result.forms = [];
    detailed.forEach(function (item) {
      if (!item.text || formSeen[item.text]) return;
      formSeen[item.text] = 1;
      result.forms.push(item.text);
    });

    var candidates = [];
    var candidateSeen = Object.create(null);
    [q, compact].concat(result.forms).forEach(function (value) {
      if (!value || candidateSeen[value]) return;
      candidateSeen[value] = 1;
      candidates.push(value);
    });

    var exactScores = Object.create(null);
    var exactTop = null;
    var surfaceHit = false;
    candidates.forEach(function (candidate) {
      var surface = candidate === compact || candidate === q;
      var hits = vocabIndexCache.byW[candidate];
      if (hits && hits.length) {
        if (surface) surfaceHit = true;
        hits.forEach(function (hit) {
          var key = hit.w + '\u0000' + (hit.r || '');
          var score = surface ? 205 : 200;
          if (!exactScores[key] || exactScores[key] < score) {
            exactScores[key] = score;
            if (!exactTop) exactTop = hit;
          }
        });
      }
      var readingHits = vocabIndexCache.byR[candidate];
      if (readingHits && readingHits.length) {
        if (surface) surfaceHit = true;
        readingHits.forEach(function (hit) {
          var key = hit.w + '\u0000' + (hit.r || '');
          var score = surface ? 195 : 190;
          if (!exactScores[key] || exactScores[key] < score) {
            exactScores[key] = score;
            if (!exactTop) exactTop = hit;
          }
        });
      }
    });

    var scored = [];
    for (var i = 0; i < vocabList.length; i++) {
      var vocab = vocabList[i];
      if (!vocab || !vocab.w) continue;
      var word = String(vocab.w);
      var reading = String(vocab.r || '');
      var id = word + '\u0000' + reading;
      var score = exactScores[id] || 0;

      if (!score && compact.length >= 2) {
        if (compact.indexOf(word) >= 0 && word.length >= 2) {
          score = 60 + word.length * 2;
        } else if (word.indexOf(compact) === 0 && compact.length >= 2) {
          score = 48 + compact.length * 2;
        } else if (reading.indexOf(compact) === 0 && compact.length >= 2) {
          score = 44 + compact.length * 2;
        }
      }
      if (!score && compact.length >= 2 && vocab.m && String(vocab.m).indexOf(q) >= 0) {
        score = 24;
      }
      if (!score) continue;
      scored.push({ v: vocab, score: score });
    }

    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.v.w).length - String(b.v.w).length;
    });

    var vocabSeen = Object.create(null);
    scored.forEach(function (entry) {
      if (result.vocab.length >= 8) return;
      var item = entry.v;
      var itemId = item.w + '\u0000' + (item.r || '');
      if (vocabSeen[itemId]) return;
      vocabSeen[itemId] = 1;
      result.vocab.push({
        w: String(item.w),
        r: String(item.r || ''),
        m: String(item.m || ''),
        lv: vocabLevel(item),
        p: item.p ? String(item.p) : ''
      });
    });

    if (exactTop && result.vocab.length) {
      var topWord = String(exactTop.w || '');
      var topRead = String(exactTop.r || '');
      // Only auto-fill for a direct hit; a deinflected base such as 食べる
      // must not lend its reading to the full conjugated phrase.
      if (topWord === compact || topRead === compact || topWord === q || topRead === q) {
        result.top = {
          w: topWord,
          r: topRead,
          m: String(exactTop.m || '')
        };
      }
    }

    // Kanji inside the input
    ensureKanjiLookup();
    var charSeen = Object.create(null);
    var chars = compact.split('');
    for (var c = 0; c < chars.length && result.kanji.length < 6; c++) {
      var ch = chars[c];
      if (!ch || charSeen[ch]) continue;
      charSeen[ch] = 1;
      var kanji = kanjiLookupCache.map[ch];
      if (kanji) result.kanji.push(kanji);
    }

    // Grammar patterns
    var grammarList = Array.isArray(global.YQ_GRAMMARS) ? global.YQ_GRAMMARS : [];
    var nq = normalizeGrammarPattern(q);
    var grammarScored = [];
    var grammarExact = null;
    if (nq) {
      for (var g = 0; g < grammarList.length; g++) {
        var grammar = grammarList[g];
        if (!grammar) continue;
        var pattern = normalizeGrammarPattern(grammar.g || grammar.p || grammar.r);
        var readingPattern = normalizeGrammarPattern(grammar.r);
        var aliases = asArray(grammar.a).map(normalizeGrammarPattern);
        var gScore = 0;
        if (pattern && pattern === nq) { gScore = 100; if (!grammarExact) grammarExact = grammar; }
        else if (readingPattern && readingPattern === nq) { gScore = 95; if (!grammarExact) grammarExact = grammar; }
        else if (aliases.indexOf(nq) >= 0) { gScore = 90; if (!grammarExact) grammarExact = grammar; }
        else if (pattern && pattern.length >= 2 && nq.length >= 2 && nq.indexOf(pattern) >= 0) gScore = 72 + pattern.length;
        else if (pattern && pattern.length >= 2 && nq.length >= 2 && pattern.indexOf(nq) >= 0) gScore = 64 + nq.length;
        else if (readingPattern && readingPattern.length >= 2 && nq.length >= 2 && nq.indexOf(readingPattern) >= 0) gScore = 58 + readingPattern.length;
        if (!gScore) continue;
        grammarScored.push({ g: grammar, score: gScore });
      }
    }
    grammarScored.sort(function (a, b) { return b.score - a.score; });
    grammarScored.forEach(function (entry) {
      if (result.grammar.length >= 4) return;
      var item = entry.g;
      result.grammar.push({
        id: grammarId(item),
        g: grammarTitle(item),
        m: String(item.m || ''),
        lv: String(item.lv || item.l || ''),
        e: String(item.e || ''),
        u: String(item.u || ''),
        n: String(item.n || '')
      });
    });

    if (!result.top && grammarExact) {
      result.top = { w: grammarTitle(grammarExact), r: '', m: String(grammarExact.m || '') };
    }
    if (!result.top && compact.length === 1 && result.kanji.length) {
      result.top = { w: result.kanji[0].c, r: firstReading(result.kanji[0]), m: String(result.kanji[0].m || '') };
    }

    // Only advertise inflected forms that actually landed on a dictionary
    // entry; otherwise greetings produce noisy pseudo-base-forms.
    if (!surfaceHit) {
      for (var mf = 1; mf < result.forms.length; mf++) {
        var form = result.forms[mf];
        if (!form) continue;
        if (vocabIndexCache.byW[form] || vocabIndexCache.byR[form]) {
          result.matchedForms.push(form);
          if (result.matchedForms.length >= 4) break;
        }
      }
    }

    return result;
  }

  function lookupHTML(result) {
    if (!result || !result.q) {
      return '<div class="empty tiny">输入或粘贴日文，下方会立刻显示离线词典结果</div>';
    }
    var total = result.vocab.length + result.kanji.length + result.grammar.length;
    var html = '';

    var inflections = result.matchedForms || [];
    if (inflections.length) {
      html += '<div class="lab-note">变形还原：' + inflections.slice(0, 3).map(esc).join(' · ') + '</div>';
    }

    if (!total) {
      html += '<div class="empty tiny">离线词典暂未收录「' + esc(result.q) + '」<br>仍可朗读，或存为自建生词</div>';
      return html;
    }

    if (result.vocab.length) {
      html += '<div class="lab-res-head">单词<span>' + result.vocab.length + ' 条</span></div>';
      var collected = collectedWordMap();
      html += result.vocab.map(function (item) {
        var inBank = isCollectedWord(collected, item.w, item.r);
        return '<div class="lab-item"><div class="lab-item-main">' +
          '<div class="lab-item-top"><span class="lab-w">' + esc(item.w) + '</span>' +
          (item.r ? '<span class="lab-r">' + esc(item.r) + '</span>' : '') +
          (item.lv ? '<span class="pill">' + esc(item.lv) + '</span>' : '') +
          '</div>' +
          '<div class="lab-m">' + esc(item.m || '暂无释义') + '</div>' +
          (inBank
            ? '<span class="lab-accum-badge on">✓ 已在你的积累库</span>'
            : '<button type="button" class="btn xs ghost lab-accum-btn" data-act="labCollectWord" data-w="' + esc(item.w) +
              '" data-r="' + esc(item.r || '') + '">＋ 收入积累</button>') +
          '</div>' +
          '<button type="button" class="lab-mini" data-act="labSpeakText" data-text="' + esc(item.w) + '"' +
          (item.r ? ' data-reading="' + esc(item.r) + '"' : '') +
          ' aria-label="朗读 ' + esc(item.w) + '">' + YQ.speakerIcon() + '</button></div>';
      }).join('');
    }

    if (result.kanji.length) {
      html += '<div class="lab-res-head">汉字<span>' + result.kanji.length + ' 个</span></div>';
      html += result.kanji.map(function (item) {
        var read = item.kun.concat(item.on).slice(0, 3).join('、');
        var speech = firstReading(item) || item.c;
        return '<div class="lab-item"><div class="lab-item-main">' +
          '<div class="lab-item-top"><span class="lab-w">' + esc(item.c) + '</span>' +
          '<span class="lab-r">' + esc(read || '—') + '</span>' +
          '<span class="pill">' + esc(item.lv) + '</span></div>' +
          (item.m ? '<div class="lab-m">' + esc(item.m) + '</div>' : '') +
          '</div>' +
          '<button type="button" class="lab-mini" data-act="labSpeakText" data-text="' + esc(item.c) + '" data-reading="' + esc(speech) + '" aria-label="朗读 ' + esc(item.c) + '">' + YQ.speakerIcon() + '</button></div>';
      }).join('');
    }

    if (result.grammar.length) {
      html += '<div class="lab-res-head">语法<span>' + result.grammar.length + ' 条</span></div>';
      html += result.grammar.map(function (item) {
        return '<div class="lab-item"><div class="lab-item-main">' +
          '<div class="lab-item-top"><span class="lab-w">' + esc(item.g) + '</span>' +
          (item.lv ? '<span class="pill">' + esc(item.lv) + '</span>' : '') + '</div>' +
          '<div class="lab-m">' + esc(item.m || '暂无释义') + '</div>' +
          '</div>' +
          '<button type="button" class="lab-mini" data-act="labSpeakText" data-text="' + esc(item.e || item.g) + '" aria-label="朗读例句">' + YQ.speakerIcon() + '</button></div>';
      }).join('');
    }

    return html;
  }

  function scheduleLookup(delay) {
    if (labState.timer) clearTimeout(labState.timer);
    labState.timer = setTimeout(function () {
      labState.timer = null;
      updateLookup();
    }, delay == null ? 160 : delay);
  }

  function updateLookup() {
    // Never touch the lookup fields while an IME composition is in flight.
    if (labState.composing) return;
    var result = lookup(labState.text);
    labState.lookup = result;

    var box = byId('lab-lookup-res');
    if (box) box.innerHTML = lookupHTML(result);

    var cntEl = byId('lab-tab-lookup-cnt');
    if (cntEl) {
      var hits = (result.vocab ? result.vocab.length : 0) +
        (result.kanji ? result.kanji.length : 0) +
        (result.grammar ? result.grammar.length : 0);
      cntEl.textContent = hits > 0 ? ' (' + hits + ')' : '';
    }

    var top = result.top;
    if (!labState.readTouched) {
      labState.reading = top ? top.r || '' : '';
      var readEl = byId('lab-reading');
      if (readEl && document.activeElement !== readEl) readEl.value = labState.reading;
    }
    if (!labState.meanTouched) {
      labState.meaning = top ? top.m || '' : '';
      var meanEl = byId('lab-meaning');
      if (meanEl && document.activeElement !== meanEl) meanEl.value = labState.meaning;
    }
  }

  function labTextValue() {
    var ta = byId('lab-input');
    if (ta) labState.text = ta.value;
    return String(labState.text || '').trim();
  }

  function fillLab(text, shouldSpeak) {
    labState.text = String(text == null ? '' : text);
    labState.readTouched = false;
    labState.meanTouched = false;
    var hint = byId('lab-save-hint');
    if (hint) hint.textContent = '';
    var ta = byId('lab-input');
    if (ta) {
      ta.value = labState.text;
      try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) { /* ignore */ }
    }
    updateLookup();
    if (shouldSpeak) runSpeak(labState.text, 1, { history: true });
  }

  function runSpeak(text, rate, opts) {
    opts = opts || {};
    var value = String(text == null ? '' : text).trim();
    if (!value) {
      toast('先输入要朗读的日文');
      return Promise.resolve(false);
    }
    labState.run += 1;
    var token = labState.run;
    stopSpeak();
    if (opts.history) addHistory(value);
    if (opts.status !== false) {
      var shownRate = num(rate, 1) || 1;
      var rateLabel = shownRate === 0.72 ? '0.72' : shownRate.toFixed(1);
      setLabStatus('朗读中 · ' + rateLabel + 'x' +
        (isShortKana(value) ? ' · 单字かな' : ' · OpenJTalk'));
    }
    return speakValue(value, { rate: rate, el: opts.el || null }).then(function (ok) {
      if (token === labState.run && opts.status !== false) {
        setLabStatus(ok === false ? '朗读结束' : '朗读完成 ✓');
      }
      return ok;
    });
  }

  function runLoop(text) {
    var value = String(text == null ? '' : text).trim();
    if (!value) { toast('先输入要朗读的日文'); return; }
    labState.run += 1;
    var token = labState.run;
    stopSpeak();
    addHistory(value);
    var count = 0;

    function step() {
      if (token !== labState.run) return;
      if (count >= 3) {
        setLabStatus('🔁 循环朗读完成 ✓');
        return;
      }
      count += 1;
      setLabStatus('🔁 循环朗读 ' + count + ' / 3');
      speakValue(value, { rate: 1 }).then(function () {
        if (token !== labState.run) return;
        if (count >= 3) {
          setLabStatus('🔁 循环朗读完成 ✓');
          return;
        }
        setTimeout(function () {
          if (token !== labState.run) return;
          step();
        }, 700);
      });
    }
    step();
  }

  function runShadow(text) {
    var value = String(text == null ? '' : text).trim();
    if (!value) { toast('先输入要朗读的日文'); return; }
    labState.run += 1;
    var token = labState.run;
    stopSpeak();
    addHistory(value);
    setLabStatus('🎧 第一遍：请听整句…');
    speakValue(value, { rate: 1 }).then(function () {
      if (token !== labState.run) return;
      var waitMs = Math.max(2200, Math.min(10000, value.length * 260));
      var start = Date.now();
      function tick() {
        if (token !== labState.run) return;
        var remainMs = waitMs - (Date.now() - start);
        if (remainMs > 0) {
          setLabStatus('🗣 请跟读… 还剩 ' + Math.ceil(remainMs / 1000) + ' 秒');
          setTimeout(tick, 250);
          return;
        }
        setLabStatus('🎧 自检回放…');
        speakValue(value, { rate: 1 }).then(function () {
          if (token === labState.run) setLabStatus('🎧 影子跟读完成 ✓');
        });
      }
      setLabStatus('🗣 请跟读…');
      tick();
    });
  }

  function setLabTab(tab) {
    labState.tab = tab || 'speak';
    var btns = document.querySelectorAll('[data-act="labTab"]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-v') === labState.tab);
    }
    var panes = document.querySelectorAll('.lab-pane');
    for (var j = 0; j < panes.length; j++) {
      panes[j].classList.toggle('hidden', panes[j].getAttribute('data-pane') !== labState.tab);
    }
  }

  function labScreen() {
    if (!labState.tab) labState.tab = 'speak';
    if (!labState.lookup || labState.lookup.q !== String(labState.text || '').trim()) {
      labState.lookup = lookup(labState.text);
    }
    var hitCount = (labState.lookup.vocab ? labState.lookup.vocab.length : 0) +
      (labState.lookup.kanji ? labState.lookup.kanji.length : 0) +
      (labState.lookup.grammar ? labState.lookup.grammar.length : 0);

    var toolbar = [
      ['labSpeakMain', '1', 'pri', YQ.speakerIcon() + ' 朗读'],
      ['labSpeakMain', '0.72', '', slowIconHtml() + ' 慢速'],
      ['labSpeakMain', '1.2', '', '1.2× 加速'],
      ['labLoop', '', '', '循环 3 次'],
      ['labShadow', '', 'warn', '影子跟读'],
      ['labStop', '', 'danger', '停止']
    ].map(function (item) {
      return '<button type="button" class="lab-btn ' + item[2] + '" data-act="' + item[0] + '"' +
        (item[1] ? ' data-rate="' + item[1] + '"' : '') + '>' + item[3] + '</button>';
    }).join('');

    var chips = DEMO.map(function (text) {
      return '<button type="button" data-act="labChip" data-text="' + esc(text) + '">' + esc(text) + '</button>';
    }).join('');

    var t = labState.tab;
    var html = '<div class="pad lab">' +
      pageHead('自写朗读', '输入任意日语 · 朗读 / 查词 / 收入积累') +
      linkBanner('lab') +
      '<div class="seg">' +
        '<button type="button" class="seg-btn' + (t === 'speak' ? ' on' : '') + '" data-act="labTab" data-v="speak">朗读</button>' +
        '<button type="button" class="seg-btn' + (t === 'lookup' ? ' on' : '') + '" data-act="labTab" data-v="lookup">查词<span id="lab-tab-lookup-cnt">' + (hitCount ? ' ' + hitCount : '') + '</span></button>' +
        '<button type="button" class="seg-btn' + (t === 'save' ? ' on' : '') + '" data-act="labTab" data-v="save">生词</button>' +
      '</div>' +

      '<div class="lab-pane' + (t !== 'speak' ? ' hidden' : '') + '" data-pane="speak">' +
        '<section class="card">' +
          '<textarea id="lab-input" class="input lab-textarea" style="margin-top:0" rows="4" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="输入或手写任意日语…">' +
            esc(labState.text) + '</textarea>' +
          '<div class="lab-tools">' + toolbar + '</div>' +
          '<div id="lab-status" class="lab-status">' + esc(labState.status || '') + '</div>' +
          '<div class="lab-demo">' + chips + '</div>' +
        '</section>' +
      '</div>' +

      '<div class="lab-pane' + (t !== 'lookup' ? ' hidden' : '') + '" data-pane="lookup">' +
        '<section class="card">' +
          '<div id="lab-lookup-res">' + lookupHTML(labState.lookup) + '</div>' +
        '</section>' +
      '</div>' +

      '<div class="lab-pane' + (t !== 'save' ? ' hidden' : '') + '" data-pane="save">' +
        '<section class="card">' +
          '<div class="card-title">存入生词本</div>' +
          '<div class="lab-save-grid">' +
            '<div class="lab-save-row"><label for="lab-reading">读音</label>' +
              '<input id="lab-reading" class="lab-save-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="自动" value="' + esc(labState.reading) + '"></div>' +
            '<div class="lab-save-row"><label for="lab-meaning">释义</label>' +
              '<input id="lab-meaning" class="lab-save-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="自动" value="' + esc(labState.meaning) + '"></div>' +
          '</div>' +
          '<button type="button" class="btn primary wide" data-act="labSaveWord">＋ 存入生词并加入复习</button>' +
          '<div id="lab-save-hint" class="lab-status"></div>' +
        '</section>' +

        '<section class="card">' +
          '<div class="row-between"><div class="card-title">最近朗读</div>' +
            '<button type="button" class="btn xs ghost" data-act="labHistClear">清空</button></div>' +
          '<div id="lab-hist">' + historyHTML() + '</div>' +
        '</section>' +
      '</div>' +
    '</div>';

    return { html: html, after: bindLab };
  }

  function bindLab() {
    var ta = byId('lab-input');
    if (!ta) return;
    labState.composing = false;
    ta.value = labState.text || '';

    var readEl = byId('lab-reading');
    var meanEl = byId('lab-meaning');
    if (readEl) readEl.value = labState.reading || '';
    if (meanEl) meanEl.value = labState.meaning || '';

    var composing = false;

    function resetTouchedForNewText() {
      if (readEl && document.activeElement !== readEl) labState.readTouched = false;
      if (meanEl && document.activeElement !== meanEl) labState.meanTouched = false;
    }

    ta.addEventListener('compositionstart', function () {
      composing = true;
      labState.composing = true;
      if (labState.timer) {
        clearTimeout(labState.timer);
        labState.timer = null;
      }
    });
    ta.addEventListener('compositionend', function () {
      composing = false;
      labState.composing = false;
      if (labState.text !== ta.value) resetTouchedForNewText();
      labState.text = ta.value;
      var hint = byId('lab-save-hint');
      if (hint) hint.textContent = '';
      scheduleLookup(40);
    });
    ta.addEventListener('input', function () {
      if (composing || labState.composing) return;
      if (labState.text !== ta.value) resetTouchedForNewText();
      labState.text = ta.value;
      var hint = byId('lab-save-hint');
      if (hint) hint.textContent = '';
      scheduleLookup(180);
    });

    if (readEl) {
      readEl.addEventListener('input', function () {
        labState.readTouched = true;
        labState.reading = readEl.value;
      });
    }
    if (meanEl) {
      meanEl.addEventListener('input', function () {
        labState.meanTouched = true;
        labState.meaning = meanEl.value;
      });
    }

    updateLookup();
  }

  // ---------------------------------------------------------------- actions
  YQ.action('labSpeakMain', function (el) {
    var rate = parseFloat(el.getAttribute('data-rate')) || 1;
    runSpeak(labTextValue(), rate, { history: true, el: el });
  });

  YQ.action('labSpeakText', function (el) {
    var text = el.getAttribute('data-text') || '';
    var reading = el.getAttribute('data-reading') || '';
    var rate = parseFloat(el.getAttribute('data-rate')) || 1;
    var value = reading || text;
    if (!value) return;
    runSpeak(value, rate, { el: el, status: false });
  });

  YQ.action('labStop', function () {
    labState.run += 1;
    stopSpeak();
    setLabStatus('⏹ 已停止');
  });

  YQ.action('labLoop', function () { runLoop(labTextValue()); });
  YQ.action('labShadow', function () { runShadow(labTextValue()); });

  YQ.action('labTab', function (el) {
    setLabTab(el.getAttribute('data-v') || 'speak');
  });

  YQ.action('labChip', function (el) {
    fillLab(el.getAttribute('data-text') || '', true);
  });

  YQ.action('labHistUse', function (el) {
    var index = parseInt(el.getAttribute('data-i'), 10);
    var item = labHistory[index];
    if (!item) return;
    setLabTab('speak');
    fillLab(item.t, true);
  });

  YQ.action('labHistClear', function () {
    labHistory = [];
    persistHistory();
    renderHistory();
    toast('已清空朗读记录');
  });

  YQ.action('labSaveWord', function () {
    var word = labTextValue();
    if (!word) {
      toast('先输入要保存的日文');
      return;
    }
    updateLookup();
    var readEl = byId('lab-reading');
    var meanEl = byId('lab-meaning');
    if (readEl) labState.reading = readEl.value;
    if (meanEl) labState.meaning = meanEl.value;

    var top = labState.lookup && labState.lookup.top ? labState.lookup.top : null;
    var fallbackReading = top ? top.r : '';
    var fallbackMeaning = top ? top.m : '';
    var reading = String(labState.readTouched ? labState.reading : (fallbackReading || '') || '').trim();
    var meaning = String(labState.meanTouched ? labState.meaning : (fallbackMeaning || '') || '').trim();

    if (!state.words) state.words = { known: {}, saved: [] };
    if (!Array.isArray(state.words.saved)) state.words.saved = [];

    var existing = null;
    state.words.saved.forEach(function (item) {
      if (item && String(item.w) === word) existing = item;
    });

    if (existing) {
      if (reading) existing.r = reading;
      if (meaning) existing.m = meaning;
    } else {
      state.words.saved.unshift({
        w: word,
        r: reading,
        m: meaning || '（自建生词，待补充释义）',
        p: '自建',
        l: '自建'
      });
    }

    if (typeof YQ.save === 'function') YQ.save(true);

    var engine = global.YQ_SRS || null;
    var enrolledOk = false;
    if (engine && typeof engine.ensureEnrolled === 'function') {
      // If this surface already exists as a vocab card, update that card
      // instead of creating a second custom card for the same word.
      var existingKey = null;
      var existingLevel = 'N5';
      var existingMeaning = '';
      if (typeof engine.getAllCards === 'function') {
        var allCards = engine.getAllCards();
        for (var ci = 0; ci < allCards.length; ci++) {
          var candidate = allCards[ci];
          if (!candidate || candidate.type !== 'v') continue;
          if (String(candidate.w || '') !== word) continue;
          if (reading && candidate.r && String(candidate.r) !== reading) continue;
          existingKey = candidate.key;
          existingLevel = candidate.lv || 'N5';
          existingMeaning = String(candidate.m || '');
          break;
        }
      }
      if (!existingKey && typeof engine.getCard === 'function') {
        var probeKey = 'v:' + word + '|' + reading;
        var probeCard = engine.getCard(probeKey);
        if (probeCard) {
          existingKey = probeKey;
          existingLevel = probeCard.lv || 'N5';
          existingMeaning = String(probeCard.m || '');
        }
      }
      if (existingKey) {
        engine.ensureEnrolled(existingKey, {
          type: 'v', w: word, r: reading, m: meaning || existingMeaning || '', lv: existingLevel, ex: ''
        });
      } else {
        engine.ensureEnrolled('u:' + word, {
          type: 'u', w: word, r: reading, m: meaning || '（自建生词，待补充释义）', lv: '自建', ex: ''
        });
      }
      if (typeof engine.flush === 'function') engine.flush();
      enrolledOk = true;
    }

    var hint = byId('lab-save-hint');
    if (hint) {
      hint.innerHTML = '✓ 已加入「' + esc(word) + '」' +
        (enrolledOk ? ' · 将按遗忘曲线复习 ' : '') +
        (enrolledOk ? '<button type="button" class="btn xs primary" data-act="goto" data-to="/review">去复习</button>' : '');
    }
    haptic(14);
    pulseGain('lab', { word: word });
    toast(enrolledOk ? (existing ? '已更新生词本并加入复习' : '已存入生词本并加入复习') : '已存入生词本（复习引擎未加载）', 2200);
  });

  // One-tap “收入积累” from lookup results: saved words + SRS enrolment.
  YQ.action('labCollectWord', function (el) {
    var w = el.getAttribute('data-w') || '';
    var r = el.getAttribute('data-r') || '';
    if (!w) return;

    var meaning = '';
    var vocab = labState.lookup && labState.lookup.vocab ? labState.lookup.vocab : [];
    for (var vi = 0; vi < vocab.length; vi++) {
      var row = vocab[vi];
      if (row && String(row.w) === w) {
        meaning = String(row.m || '');
        if (!r) r = String(row.r || '');
        break;
      }
    }

    if (!state.words) state.words = { known: {}, saved: [] };
    if (!Array.isArray(state.words.saved)) state.words.saved = [];
    var old = null;
    for (var si = 0; si < state.words.saved.length; si++) {
      var item = state.words.saved[si];
      if (item && String(item.w) === w) { old = item; break; }
    }
    if (old) {
      if (r) old.r = r;
      if (meaning && !old.m) old.m = meaning;
    } else {
      state.words.saved.unshift({
        w: w, r: r, m: meaning || '（自写朗读收藏，待补充释义）', p: '自写朗读', l: '自写朗读'
      });
    }
    if (typeof YQ.save === 'function') YQ.save(true);

    var engine = global.YQ_SRS;
    if (engine && typeof engine.ensureEnrolled === 'function') {
      var key = null;
      var meta = null;
      if (typeof engine.getAllCards === 'function') {
        var all = engine.getAllCards() || [];
        for (var ci = 0; ci < all.length; ci++) {
          var card = all[ci];
          if (!card || String(card.w || '') !== w) continue;
          if (card.type !== 'v' && card.type !== 'u') continue;
          if (r && card.r && String(card.r) !== r) continue;
          key = card.key;
          meta = card;
          break;
        }
      }
      if (!key && typeof engine.getCard === 'function') {
        var probe = 'v:' + w + '|' + r;
        var probeCard = engine.getCard(probe);
        if (probeCard) { key = probe; meta = probeCard; }
      }
      if (key) {
        engine.ensureEnrolled(key, {
          type: (meta && meta.type) || 'v', w: w, r: r || (meta && meta.r) || '',
          m: meaning || (meta && meta.m) || '', lv: (meta && meta.lv) || 'N5', ex: (meta && meta.ex) || ''
        });
      } else {
        engine.ensureEnrolled('u:' + w, {
          type: 'u', w: w, r: r, m: meaning || '（自写朗读收藏，待补充释义）', lv: '自建', ex: ''
        });
      }
      if (typeof engine.flush === 'function') engine.flush();
    }

    pulseGain('lab', { word: w });
    haptic(12);
    toast('已收入积累库：' + w, 1800);
    YQ.render();
  });

  // =====================================================================
  // Review screen (/review) — 3-Round Active Mastery Drill + Fast Flash
  //   Round 1 (1/3): 听音 / 识字选翻译 (4 选 1)
  //   Round 2 (2/3): 看汉字选假名 / 看假名选罗马音 (4 选 1)
  //   Round 3 (3/3): 看中文 + 听音拼写输入 (假名 / 汉字 / 罗马音)
  // =====================================================================
  var KANA_ROMAJI = {
    'きゃ':'kya','きゅ':'kyu','きょ':'kyo','しゃ':'sha','しゅ':'shu','しょ':'sho',
    'ちゃ':'cha','ちゅ':'chu','ちょ':'cho','にゃ':'nya','にゅ':'nyu','にょ':'nyo',
    'ひゃ':'hya','ひゅ':'hyu','ひょ':'hyo','みゃ':'mya','みゅ':'myu','みょ':'myo',
    'りゃ':'rya','りゅ':'ryu','りょ':'ryo','ぎゃ':'gya','ぎゅ':'gyu','ぎょ':'gyo',
    'じゃ':'ja','じゅ':'ju','じょ':'jo','ぢゃ':'ja','ぢゅ':'ju','ぢょ':'jo',
    'びゃ':'bya','びゅ':'byu','びょ':'byo','ぴゃ':'pya','ぴゅ':'pyu','ぴょ':'pyo',
    'ふぁ':'fa','ふぃ':'fi','ふぇ':'fe','ふぉ':'fo','てぃ':'ti','でぃ':'di',
    'うぃ':'wi','うぇ':'we','うぉ':'wo','ゔぁ':'va','ゔぃ':'vi','ゔぇ':'ve','ゔぉ':'vo',
    'あ':'a','い':'i','う':'u','え':'e','お':'o',
    'か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko',
    'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so',
    'た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
    'な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no',
    'は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
    'ま':'ma','み':'mi','む':'mu','め':'me','も':'mo',
    'や':'ya','ゆ':'yu','よ':'yo',
    'ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro',
    'わ':'wa','ゐ':'i','ゑ':'e','を':'o','ん':'n',
    'が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go',
    'ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo',
    'だ':'da','ぢ':'ji','づ':'zu','で':'de','ど':'do',
    'ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo',
    'ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po',
    'ゔ':'vu','ぁ':'a','ぃ':'i','ぅ':'u','ぇ':'e','ぉ':'o','ゃ':'ya','ゅ':'yu','ょ':'yo'
  };

  function kanaToRomaji(raw) {
    var s = toHiragana(cleanReading(raw));
    if (!s) return '';
    var out = '';
    var i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (ch === 'っ') {
        var next2 = s.slice(i + 1, i + 3);
        var next1 = s.charAt(i + 1);
        var nr = KANA_ROMAJI[next2] || KANA_ROMAJI[next1] || '';
        if (nr && /^[bcdfghjklmnpqrstvwxyz]/.test(nr)) out += nr.charAt(0);
        i += 1;
        continue;
      }
      if (ch === 'ー') {
        var last = out.charAt(out.length - 1);
        if (/[aeiou]/.test(last)) out += last;
        i += 1;
        continue;
      }
      var pair = s.slice(i, i + 2);
      if (pair.length === 2 && KANA_ROMAJI[pair]) {
        out += KANA_ROMAJI[pair];
        i += 2;
        continue;
      }
      if (KANA_ROMAJI[ch]) out += KANA_ROMAJI[ch];
      else if (/[a-zA-Z0-9]/.test(ch)) out += ch.toLowerCase();
      i += 1;
    }
    return out;
  }

  function normRomaji(s) {
    return String(s || '').toLowerCase()
      .replace(/[\s\-_.'’]/g, '')
      .replace(/si/g, 'shi').replace(/ti/g, 'chi').replace(/tu/g, 'tsu')
      .replace(/hu/g, 'fu').replace(/zi/g, 'ji').replace(/di/g, 'ji').replace(/du/g, 'zu')
      .replace(/sya/g, 'sha').replace(/syu/g, 'shu').replace(/syo/g, 'sho')
      .replace(/tya/g, 'cha').replace(/tyu/g, 'chu').replace(/tyo/g, 'cho')
      .replace(/zya/g, 'ja').replace(/zyu/g, 'ju').replace(/zyo/g, 'jo')
      .replace(/nn/g, 'n').replace(/ou/g, 'oo').replace(/ō/g, 'oo').replace(/ū/g, 'uu');
  }

  function shortMeaning(m) {
    var parts = String(m || '').split(/[；;]/).map(function (x) { return x.trim(); }).filter(Boolean);
    return parts.slice(0, 2).join('；') || '—';
  }

  function hasKanjiChar(s) {
    return /[\u4e00-\u9fff\u3400-\u4dbf々]/.test(String(s || ''));
  }

  function distractorPool(level) {
    var all = Array.isArray(global.YQ_VOCAB) ? global.YQ_VOCAB : [];
    var same = all.filter(function (v) { return (v.lv || v.l) === level; });
    return same.length >= 20 ? same : all;
  }

  function pickDistractors(pool, count, extractFn, excludeVal) {
    var out = [];
    var seen = Object.create(null);
    seen[String(excludeVal)] = 1;
    var tries = 0;
    var maxTries = Math.min(pool.length * 2, 260);
    while (out.length < count && tries < maxTries && pool.length) {
      tries++;
      var cand = pool[Math.floor(Math.random() * pool.length)];
      var val = extractFn(cand);
      if (!val || seen[val]) continue;
      seen[val] = 1;
      out.push(val);
    }
    return out;
  }

  function shuffleArr(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function buildDrillQuestion(card, round) {
    var word = card.type === 'k' ? String(card.c || '') : card.type === 'g' ? String(card.g || '') : String(card.w || '');
    var reading = card.type === 'k' ? firstReading(card) : String(card.r || word);
    var hira = toHiragana(cleanReading(reading || word));
    var romaji = kanaToRomaji(reading || word);
    var meaning = shortMeaning(card.m || (card.type === 'k' ? ((card.ws || []).slice(0, 2).join(' · ') || '常用汉字') : ''));
    var pool = distractorPool(card.lv || 'N5');

    if (round === 1) {
      var wrongM = pickDistractors(pool, 3, function (v) { return shortMeaning(v.m); }, meaning);
      return {
        kind: 'meaning',
        label: '第 1/3 关 · 选择词义',
        prompt: word,
        answer: meaning,
        options: shuffleArr([meaning].concat(wrongM)),
        romaji: romaji,
        reading: reading
      };
    }

    if (round === 2) {
      var useRomaji = (!hasKanjiChar(word) || !hira || hira === toHiragana(word)) && !!romaji;
      if (useRomaji) {
        var wrongRom = pickDistractors(pool, 3, function (v) { return kanaToRomaji(v.r || v.w); }, romaji);
        return {
          kind: 'romaji',
          label: '第 2/3 关 · 假名选罗马音',
          prompt: word,
          subHint: meaning,
          answer: romaji,
          options: shuffleArr([romaji].concat(wrongRom)),
          romaji: romaji,
          reading: reading
        };
      }
      var wrongKana = pickDistractors(pool, 3, function (v) { return toHiragana(cleanReading(v.r || v.w)); }, hira);
      return {
        kind: 'reading',
        label: '第 2/3 关 · 汉字选假名',
        prompt: word,
        subHint: meaning,
        answer: hira,
        options: shuffleArr([hira].concat(wrongKana)),
        romaji: romaji,
        reading: reading
      };
    }

    return {
      kind: 'spell',
      label: '第 3/3 关 · 拼写输入',
      prompt: meaning,
      answerWord: word,
      answerKana: hira,
      answerRomaji: romaji,
      romaji: romaji,
      reading: reading
    };
  }

  function checkSpelling(input, q) {
    var raw = String(input || '').trim();
    if (!raw) return false;
    var normKana = normalizeKana(raw);
    var targetWord = normalizeKana(q.answerWord);
    var targetKana = normalizeKana(q.answerKana);
    if (normKana && (normKana === targetWord || normKana === targetKana)) return true;
    var inRom = normRomaji(raw);
    var tgtRom = normRomaji(q.answerRomaji);
    if (inRom && tgtRom && inRom === tgtRom) return true;
    return false;
  }

  function makeDrillItem(key) {
    return { key: key, round: 1, mistakes: 0, q: null, picked: null, typed: '', hintShown: false, verdict: null };
  }

  var BATCH_SIZE = 10;
  var reviewSession = null;
  var reviewScreenRoute = null;
  var reviewHash = null;
  var reviewAutoTimer = null;

  function engineRef() {
    return global.YQ_SRS && typeof global.YQ_SRS.getDueCards === 'function' ? global.YQ_SRS : null;
  }

  function copyCard(card) {
    var out = {};
    if (!card) return out;
    Object.keys(card).forEach(function (key) { out[key] = card[key]; });
    return out;
  }

  function createReviewSession(engine, level, mode, includeNew) {
    var keys = [];
    var seen = Object.create(null);

    // Due cards are always pooled across levels (the level tabs refine new
    // vocabulary), so one batch never punishes the learner for a level tag.
    // A custom-card tab with no custom due items falls back to the shared
    // due pool instead of dead-ending on a false completion screen.
    var dueFilter = level === '自建' ? 'u' : 'all';
    var due = engine.getDueCards(dueFilter, 30);
    if (!due.length && level === '自建') due = engine.getDueCards('all', 30);
    due.forEach(function (card) {
      if (!card || !card.key || seen[card.key]) return;
      seen[card.key] = 1;
      keys.push(card.key);
    });

    // A micro-batch is strictly due work.  New vocabulary is only introduced
    // when there is no due backlog, which keeps the 10-item promise honest.
    var batchKeys = keys.slice(0, BATCH_SIZE);
    keys = batchKeys.slice();

    if (!keys.length && includeNew !== false && level !== '自建') {
      engine.getNewCards(level, 8).forEach(function (item) {
        if (!item || !item.key || seen[item.key]) return;
        engine.ensureEnrolled(item.key, item);
        seen[item.key] = 1;
        keys.push(item.key);
      });
    }

    var safeMode = mode === 'flash' ? 'flash' : 'drill';
    return {
      queue: keys.map(makeDrillItem),
      mode: safeMode,
      blind: false,
      revealed: false,
      level: LEVELS.indexOf(level) >= 0 ? level : (level === '自建' ? '自建' : 'N5'),
      completedCards: 0,
      initialCount: keys.length,
      total: 0,
      correct: 0,
      // Micro-batch state.  batchKeys is the current 10-item promise; the
      // queue can re-order drill items but membership stays stable.
      batchKeys: batchKeys.slice(),
      batchTotal: batchKeys.length,
      batchStarted: false,
      batchCleared: false
    };
  }

  function reviewBatchLeft(engine, session) {
    if (!session || !session.batchKeys || !session.batchKeys.length) return 0;
    var left = 0;
    for (var i = 0; i < session.batchKeys.length; i++) {
      var key = session.batchKeys[i];
      var queued = false;
      for (var j = 0; j < session.queue.length; j++) {
        if (session.queue[j].key === key) { queued = true; break; }
      }
      if (!queued) continue;
      if (engine && typeof engine.getCard === 'function' && !engine.getCard(key)) continue;
      left += 1;
    }
    return left;
  }

  function currentItem(engine, session) {
    if (!engine || !session) return null;
    while (session.queue.length > 0) {
      var item = session.queue[0];
      var card = engine.getCard(item.key);
      if (!card) {
        session.queue.shift();
        continue;
      }
      var copy = copyCard(card);
      copy.key = item.key;
      return { item: item, card: copy };
    }
    return null;
  }

  function cardSpeech(card) {
    if (!card) return null;
    if (card.type === 'k') return { text: String(card.c || ''), reading: firstReading(card) };
    if (card.type === 'g') return { text: String(card.e || card.g || ''), reading: '' };
    return { text: String(card.w || ''), reading: String(card.r || '') };
  }

  function speakReviewCard(card, rate, el) {
    var speech = cardSpeech(card);
    if (!speech || (!speech.text && !speech.reading)) {
      toast('这张卡片没有可朗读的内容');
      return Promise.resolve(false);
    }
    var cur=reviewSession&&reviewSession.blind&&currentItem(engineRef(),reviewSession);
    return speakValue(speech.reading || speech.text, { rate: rate, el: el }).then(function(ok){
      if(ok===true&&cur&&cur.card.key===card.key)cur.item.heard=true;
      return ok;
    });
  }

  function exHTML(text) {
    if (!text) return '';
    return '<div class="srs-ex"><span>' + esc(text) + '</span>' +
      '<button type="button" class="lab-mini" data-act="labSpeakText" data-text="' + esc(text) + '" aria-label="朗读例句">' + YQ.speakerIcon() + '</button></div>';
  }

  function readingChip(value) {
    var clean = cleanReading(value);
    if (!clean) return '';
    return '<button type="button" class="kj-read" data-act="labSpeakText" data-text="' + esc(clean) +
      '" data-reading="' + esc(clean) + '" aria-label="朗读 ' + esc(value) + '">' +
      esc(value) + ' <span>' + YQ.speakerIcon() + '</span></button>';
  }

  function revealHTML(card) {
    var html = '<div class="srs-reveal">';
    if (card.type === 'v' || card.type === 'u') {
      var rom = kanaToRomaji(card.r || card.w);
      html += '<div class="srs-label">读音 · 罗马音</div><div class="srs-reading">' + esc(card.r || card.w || '—') +
        (rom ? ' <span class="srs-rom">' + esc(rom) + '</span>' : '') + '</div>';
      html += '<div class="srs-label">中文释义</div><div class="srs-meaning">' + esc(card.m || '暂无释义') + '</div>';
      if (card.ex) html += '<div class="srs-label">例句</div>' + exHTML(card.ex);
    } else if (card.type === 'g') {
      html += '<div class="srs-label">句型</div><div class="srs-reading">' + esc(card.g || '') + '</div>';
      html += '<div class="srs-label">释义</div><div class="srs-meaning">' + esc(card.m || '—') + '</div>';
      if (card.e) html += '<div class="srs-label">例句</div>' + exHTML(card.e);
    } else {
      var on = (card.on || []).map(readingChip).join('');
      var kun = (card.kun || []).map(readingChip).join('');
      html += '<div class="srs-label">音读</div><div class="kj-reads">' + (on || '<span class="muted small">—</span>') + '</div>';
      html += '<div class="srs-label">训读</div><div class="kj-reads">' + (kun || '<span class="muted small">—</span>') + '</div>';
      if (card.m) html += '<div class="srs-label">释义</div><div class="srs-usage">' + esc(card.m) + '</div>';
    }
    html += '</div>';
    return html;
  }

  function gradesHTML(card, engine) {
    var labels = ['10分', '12小时', '1天', '4天'];
    try {
      var preview = engine.previewIntervals(card.key);
      if (preview && preview.length === 4) labels = preview;
    } catch (e) {}
    var defs = [['1', '重来', 'g1'], ['2', '困难', 'g2'], ['3', '良好', 'g3'], ['4', '轻松', 'g4']];
    return '<div class="srs-grades">' + defs.map(function (def, i) {
      return '<button type="button" class="srs-grade ' + def[2] + '" data-act="srsGrade" data-g="' + def[0] +
        '" data-key="' + esc(card.key) + '"><b>' + def[1] + '</b><small>' + esc(labels[i] || '') + '</small></button>';
    }).join('') + '</div>';
  }

  function roundPipsHTML(round) {
    return '<div class="srs-pips">' + [1, 2, 3].map(function (r) {
      return '<span class="srs-pip' + (r < round ? ' done' : (r === round ? ' cur' : '')) + '"></span>';
    }).join('') + '</div>';
  }

  function drillCardHTML(cur, session, engine) {
    var item = cur.item;
    var card = cur.card;
    if (!item.q) item.q = buildDrillQuestion(card, item.round);
    var q = item.q;
    var answered = item.verdict !== null;

    var head = '<div class="srs-drill-top">' +
      roundPipsHTML(item.round) +
      '<span class="srs-kind" style="margin:0">' + esc(q.label) + '</span>' +
      (item.round === 1 && !(YQ.Coach && YQ.Coach.quiet())
        ? '<button type="button" class="btn xs ghost" data-act="reviewBlindToggle">' + (session.blind ? '显示字' : '盲听') + '</button>'
        : '<span class="badge">' + esc(card.lv || 'N5') + '</span>') +
    '</div>';

    var body = '';
    if (q.kind === 'meaning' || q.kind === 'reading' || q.kind === 'romaji') {
      var hideText = (q.kind === 'meaning' && session.blind && !(YQ.Coach && YQ.Coach.quiet()) && !answered);
      if(!hideText&&!answered&&q.kind==='meaning')item.sawWord=true;
      var frontClass = String(q.prompt).length > 14 ? ' long' : '';
      body += hideText
        ? '<button type="button" class="srs-blind-btn" style="min-height:110px;margin:8px 0" data-act="srsSpeakCard" data-key="' + esc(card.key) + '">' + YQ.speakerIcon('lg') + ' 听读音选翻译<span>点击重播</span></button>'
        : '<div class="srs-front' + frontClass + '" style="margin-top:8px">' + esc(q.prompt) + '</div>' +
          (q.subHint ? '<div class="muted small" style="margin-top:4px">' + esc(q.subHint) + '</div>' : '') +
          '<div class="srs-speak-row" style="margin-top:10px">' +
            '<button type="button" class="btn xs ghost" data-act="srsSpeak" data-key="' + esc(card.key) + '" data-rate="1">' + YQ.speakerIcon() + ' 朗读</button>' +
            '<button type="button" class="btn xs ghost" data-act="srsSpeak" data-key="' + esc(card.key) + '" data-rate="0.72">' + slowIconHtml() + ' 慢速</button>' +
          '</div>';

      body += '<div class="srs-opts">' + q.options.map(function (opt, idx) {
        var cls = 'srs-opt';
        if (answered) {
          if (opt === q.answer) cls += ' ok';
          else if (idx === item.picked) cls += ' bad';
        }
        return '<button type="button" class="' + cls + '" data-act="srsPick" data-i="' + idx + '"' +
          (answered ? ' disabled' : '') + '>' + esc(opt) + '</button>';
      }).join('') + '</div>';
    } else {
      body += '<div class="srs-spell-meaning">' + esc(q.prompt) + '</div>' +
        '<div class="srs-speak-row" style="margin:8px 0 12px">' +
          '<button type="button" class="btn xs ghost" data-act="srsSpeak" data-key="' + esc(card.key) + '" data-rate="1">' + YQ.speakerIcon() + ' 听读音</button>' +
          '<button type="button" class="btn xs ghost" data-act="srsSpeak" data-key="' + esc(card.key) + '" data-rate="0.72">' + slowIconHtml() + ' 慢速</button>' +
          (!answered ? '<button type="button" class="btn xs ghost" data-act="srsSpellHint">提示</button>' : '') +
        '</div>';

      if (item.hintShown && !answered) {
        var firstCh = (q.answerKana || q.answerWord || '').charAt(0);
        body += '<div class="srs-hint-bar">首字：<b>' + esc(firstCh) + '</b> · 共 ' + (q.answerKana || q.answerWord).length + ' 字（支持假名 / 汉字 / 罗马音）</div>';
      }

      if (!answered) {
        body += '<div class="srs-spell-row">' +
          '<input id="srs-spell-input" class="input" style="margin:0" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入假名、汉字或罗马音…" value="' + esc(item.typed || '') + '">' +
          '<button type="button" class="btn primary sm" data-act="srsSpellSubmit">提交</button>' +
        '</div>' +
        '<button type="button" class="btn ghost xs" style="margin-top:8px" data-act="srsSpellGiveUp">不会，看答案</button>';
      } else {
        body += '<div class="srs-verdict ' + (item.verdict === 'ok' ? 'ok' : 'bad') + '">' +
          (item.verdict === 'ok'
            ? '✓ 拼写正确：' + esc(q.answerWord) + '（' + esc(q.answerKana) + ' / ' + esc(q.answerRomaji) + '）'
            : '✕ 正确答案：' + esc(q.answerWord) + '（' + esc(q.answerKana) + ' / ' + esc(q.answerRomaji) + '）') +
        '</div>';
      }
    }

    if (answered) {
      if (item.verdict === 'ok' && item.round === 3) {
        var autoGrade = item.mistakes === 0 ? 3 : (item.mistakes === 1 ? 2 : 1);
        var autoText = autoGrade === 3 ? '良好' : (autoGrade === 2 ? '困难' : '重来');
        body += revealHTML(card);
        body += '<button type="button" class="btn primary wide" data-act="srsDrillCommit" data-g="' + autoGrade + '">3 关通过 · 下一题（记为 ' + autoText + '）→</button>';
        body += gradesHTML(card, engine);
      } else {
        var feedback = item.verdict === 'ok'
          ? ('✓ 第 ' + item.round + '/3 关通过，稍后进入第 ' + (item.round + 1) + ' 关')
          : ('✕ 本关记错，稍后再考一次');
        body += '<div class="srs-verdict ' + (item.verdict === 'ok' ? 'ok' : 'bad') + '" style="margin-top:10px">' + esc(feedback) + '</div>';
        if (item.verdict === 'bad') body += revealHTML(card);
        body += '<button type="button" class="btn primary wide" data-act="srsDrillNext">下一题 →</button>';
      }
    }

    return head + body;
  }

  function flashCardHTML(cur, session, engine) {
    var card = cur.card;
    var front = card.type === 'k' ? String(card.c || '') : card.type === 'g' ? String(card.g || '') : String(card.w || '');
    var longClass = front.length > 34 ? ' xlong' : front.length > 15 ? ' long' : '';
    var body = '<div class="srs-front' + longClass + '">' + esc(front) + '</div>' +
      '<div class="srs-speak-row">' +
      '<button type="button" class="btn sm ghost" data-act="srsSpeak" data-key="' + esc(card.key) + '" data-rate="1">' + YQ.speakerIcon() + ' 朗读</button>' +
      '<button type="button" class="btn sm ghost" data-act="srsSpeak" data-key="' + esc(card.key) + '" data-rate="0.72">' + slowIconHtml() + ' 慢速</button>' +
      '</div>';
    var action = session.revealed ? revealHTML(card) + gradesHTML(card, engine)
      : '<div class="srs-reveal-cta"><button type="button" class="btn primary wide" data-act="reviewReveal">显示答案</button></div>';
    return '<div class="srs-kind">' + esc((card.lv || 'N5') + ' · 剩余 ' + session.queue.length + ' 词') + '</div>' + body + action;
  }

  function completionHTML(summary) {
    var moreDue = summary.dueCount > 0;
    return '<section class="card srs-done">' +
      '<div class="srs-done-icon">✓</div>' +
      '<h2>' + (moreDue ? '本组复习完成' : '今日复习完成') + '</h2>' +
      '<p>待复习 <b>' + summary.dueCount + '</b> · 今日已学 <b>' + summary.todayCount + '</b> · 保持率 <b>' + summary.retention7d + '%</b></p>' +
      '<div class="srs-done-actions">' +
        (moreDue ? '<button type="button" class="btn primary" data-act="reviewResume">继续复习剩余 ' + summary.dueCount + ' 张</button>' : '') +
        '<button type="button" class="btn ' + (moreDue ? 'ghost' : 'primary') + '" data-act="reviewMore">再学 8 个新词</button>' +
        '<button type="button" class="btn ghost" data-act="back" data-fallback="/daily">返回' + esc(YQ.prevLabel ? YQ.prevLabel('每日学习') : '每日学习') + '</button>' +
      '</div></section>';
  }

  function reviewBatchLobbyHTML(summary, batchCount) {
    var dueCount = Math.max(0, Math.round(num(summary.dueCount, 0)));
    var mins = Math.max(1, Math.round(batchCount * 0.25));
    var calm = dueCount > BATCH_SIZE
      ? '当前共待复习 ' + dueCount + ' 项 · 每次只清 10 项，碎片时间轻松搞定'
      : '只剩 ' + dueCount + ' 项，几分钟就能清空，不用一次学完';
    return '<section class="card rv-batch rv-batch-lobby">' +
        '<div class="rv-batch-kicker">MICRO BATCH · 小步清空</div>' +
        '<div class="rv-batch-big">' + batchCount + '<span>项 · 本批</span></div>' +
        '<p class="rv-batch-calm">' + esc(calm) + '</p>' +
        '<div class="rv-batch-hint">清完自动结算 · 随时可以休息，不用一次学完</div>' +
      '</section>' +
      '<div class="rv-thumb-dock">' +
        '<button type="button" class="rv-cta-volt" data-act="reviewBatchStart" data-guide="review-batch-cta">' +
          '▶ 先清 ' + batchCount + ' 项 · 约 ' + mins + ' 分钟' +
        '</button>' +
      '</div>';
  }

  function reviewBatchSegHTML(session, batchDone, batchCount) {
    var total = session.batchTotal || batchCount || BATCH_SIZE;
    var done = Math.max(0, Math.min(total, batchDone));
    var pos = Math.min(total, done + 1);
    var segs = '';
    for (var i = 0; i < total; i++) {
      segs += '<i class="' + (i < done ? 'done' : (i === done ? 'cur' : '')) + '"></i>';
    }
    return '<div class="rv-segwrap">' +
        '<div class="rv-segbar" role="progressbar" aria-label="本批进度" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '">' + segs + '</div>' +
        '<div class="rv-segline"><b>本批第 ' + pos + ' / ' + total + ' 项</b><span>清完这 ' + total + ' 项就休息</span></div>' +
      '</div>';
  }

  function reviewBatchClearHTML(summary, session) {
    var cleared = Math.max(0, session.batchTotal);
    var remaining = Math.max(0, Math.round(num(summary.dueCount, 0)));
    var accuracy = session.total > 0 ? Math.round((session.correct / session.total) * 100) : 100;
    var mins = Math.max(1, Math.round(cleared * 0.25));
    var nextCount = Math.min(BATCH_SIZE, remaining);
    var nextMins = Math.max(1, Math.round(nextCount * 0.25));

    var html = '<section class="card rv-batch-done rv-batch-clear">' +
        '<h2>✓ 本批 ' + cleared + ' 项已清空！</h2>' +
        '<p class="rv-batch-done-sub">约 ' + mins + ' 分钟 · 今日已学 ' + Math.max(0, Math.round(num(summary.todayCount, 0))) + ' 项 · 保持率 ' + Math.max(0, Math.round(num(summary.retention7d, 0))) + '%</p>' +
        '<div class="rv-batch-stats">' +
          '<div class="rv-batch-stat"><b>' + cleared + '</b><span>本批清空</span></div>' +
          '<div class="rv-batch-stat"><b>' + accuracy + '%</b><span>本批正确率</span></div>' +
          '<div class="rv-batch-stat"><b>' + remaining + '</b><span>剩余待复习</span></div>' +
        '</div>' +
        (remaining > 0 ? '' : '<div class="rv-batch-zero">🎉 今日待复习已全部清零！</div>') +
      '</section>';

    html += '<div class="rv-thumb-dock">';
    if (remaining > 0) {
      html += '<button type="button" class="rv-cta-volt" data-act="reviewBatchNext" data-guide="review-batch-cta">' +
          '▶ 再清 ' + nextCount + ' 项 · 约 ' + nextMins + ' 分钟' +
        '</button>' +
        '<button type="button" class="btn ghost wide rv-rest-btn" data-act="goto" data-to="/home">先休息一下（回首页）</button>';
    } else {
      html += '<button type="button" class="btn primary wide" data-act="reviewMore">再学 8 个新词</button>' +
        '<button type="button" class="btn ghost wide rv-rest-btn" data-act="goto" data-to="/home">先休息一下（回首页）</button>';
    }
    html += '</div>';
    return html;
  }

  function afterReview() {
    try {
      if (global.YQ_GUIDE && typeof global.YQ_GUIDE.maybeAutoShowDrill === 'function') {
        global.YQ_GUIDE.maybeAutoShowDrill('review-batch');
      }
    } catch (e) { /* guide is optional */ }

    var session = reviewSession;
    if (!global.document || !session) return;
    if (session.batchTotal > 0 && !session.batchStarted) return;
    var engine = engineRef();
    var cur = currentItem(engine, session);
    if (!cur) return;

    var sp = byId('srs-spell-input');
    if (sp) {
      sp.addEventListener('input', function () { cur.item.typed = sp.value; });
      sp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var btn = document.querySelector('[data-act="srsSpellSubmit"]');
          if (btn) btn.click();
        }
      });
    }

    if (session.mode === 'drill' && cur.item.verdict === null && (cur.item.round === 1 || cur.item.round === 3)) {
      var key = cur.card.key;
      var rnd = cur.item.round;
      if (reviewAutoTimer) clearTimeout(reviewAutoTimer);
      reviewAutoTimer = setTimeout(function () {
        reviewAutoTimer = null;
        if (!reviewSession || reviewSession !== session || !byId('srs-card')) return;
        var live = currentItem(engine, reviewSession);
        if (!live || live.card.key !== key || live.item.round !== rnd || live.item.verdict !== null) return;
        var spkEl = document.querySelector('#srs-card .srs-blind-btn, #srs-card .speak-btn, #srs-card .mini-speak, #srs-card [data-act="srsSpeak"], #srs-card [data-act="srsSpeakCard"]');
        speakReviewCard(live.card, 1, spkEl);
      }, 280);
    }

    if (session.mode === 'flash') {
      var flashKey = cur.card.key + ':' + (session.revealed ? 'r' : 'f');
      if (session.spokenCard !== flashKey) {
        session.spokenCard = flashKey;
        if (reviewAutoTimer) clearTimeout(reviewAutoTimer);
        reviewAutoTimer = setTimeout(function () {
          reviewAutoTimer = null;
          if (!reviewSession || reviewSession !== session || !byId('srs-card')) return;
          var live = currentItem(engine, reviewSession);
          if (!live || live.card.key !== cur.card.key) return;
          var flashEl = document.querySelector('#srs-card .srs-speak-row [data-act="srsSpeak"], #srs-card [data-act="srsSpeak"]');
          speakReviewCard(live.card, 1, flashEl);
        }, 300);
      }
    }
  }

  function reviewScreen() {
    ensureLabMicroStyles();
    var engine = engineRef();
    if (!engine) return '<div class="pad"><div class="card error">复习引擎未加载</div></div>';

    var hashNow = global.location ? String(global.location.hash || '') : '';
    if (reviewScreenRoute !== '/review' || !reviewSession || reviewHash !== hashNow) {
      var startLevel = state.settings && state.settings.srsLevel ? state.settings.srsLevel : 'N5';
      reviewSession = createReviewSession(engine, startLevel, 'drill');
      reviewScreenRoute = '/review';
      reviewHash = hashNow;
    }

    var session = reviewSession;
    var cur = currentItem(engine, session);
    var summary = engine.getSummary();

    // The micro-batch contract: never more than 10 items per active batch.
    var dueCount = Math.max(0, Math.round(num(summary.dueCount, 0)));
    var batchCount = Math.min(BATCH_SIZE, dueCount);
    var batchLeft = reviewBatchLeft(engine, session);
    var isBatch = session.batchTotal > 0;
    var batchStarted = !!session.batchStarted;
    var batchCleared = isBatch && batchStarted && batchLeft === 0;
    var batchDone = isBatch ? Math.max(0, session.batchTotal - batchLeft) : 0;
    var batchActive = isBatch && batchStarted && !batchCleared && !!cur;
    var lobby = isBatch && !batchStarted && dueCount > 0;

    var modeButtons = [['drill', '三轮强化'], ['flash', '快速闪卡']].map(function (item) {
      return '<button type="button" class="seg-btn' + (session.mode === item[0] ? ' on' : '') +
        '" data-act="reviewMode" data-v="' + item[0] + '">' + item[1] + '</button>';
    }).join('');

    var levelChips = ['N5', 'N4', 'N3', 'N2', 'N1', '自建'].map(function (lv) {
      return '<button type="button" class="tab-chip' + (session.level === lv ? ' on' : '') +
        '" data-act="reviewLevel" data-v="' + lv + '">' + lv + '</button>';
    }).join('');

    var html = '<div class="pad review' + (batchActive ? ' rv-batch-active' : '') + '">' +
      linkBanner('review') +
      '<div class="seg small">' + modeButtons + '</div>' +
      '<div class="tabs-scroll" style="margin-bottom:6px">' + levelChips + '</div>' +
      '<div class="srs-statline">' +
        '<span>待复习 <b>' + dueCount + '</b></span>' +
        (isBatch
          ? '<span>本批 <b>' + batchDone + '/' + session.batchTotal + '</b></span>'
          : '<span>本组 <b>' + session.completedCards + '/' + session.initialCount + '</b></span>') +
        '<span>保持率 <b>' + summary.retention7d + '%</b></span>' +
      '</div>';

    if (lobby) {
      html += reviewBatchLobbyHTML(summary, Math.min(batchCount, session.batchTotal || batchCount));
    } else if (batchCleared) {
      html += reviewBatchClearHTML(summary, session);
    } else if (!cur) {
      html += completionHTML(summary);
    } else {
      if (isBatch) {
        html += reviewBatchSegHTML(session, batchDone, batchCount);
      } else {
        var totalSteps = Math.max(1, session.initialCount);
        var pct = clamp(Math.round((session.completedCards / totalSteps) * 100), 0, 100);
        html += '<div class="progress" style="margin-bottom:12px"><i style="width:' + pct + '%"></i></div>';
      }
      html += '<section class="card srs-card srs-thumb-stage" id="srs-card">' +
        (session.mode === 'drill' ? drillCardHTML(cur, session, engine) : flashCardHTML(cur, session, engine)) +
      '</section>';
    }
    html += '</div>';

    return { html: html, after: afterReview };
  }

  YQ.action('reviewBatchStart', function () {
    var session = reviewSession;
    if (!session) return;
    session.batchStarted = true;
    session.batchCleared = false;
    haptic(8);
    YQ.render();
  });

  YQ.action('reviewBatchNext', function () {
    var engine = engineRef();
    var session = reviewSession;
    if (!engine || !session) return;
    var next = createReviewSession(engine, session.level, session.mode, false);
    next.batchStarted = true;
    reviewSession = next;
    reviewScreenRoute = '/review';
    haptic(10);
    YQ.render();
  });

  YQ.action('reviewMode', function (el) {
    if (!reviewSession) return;
    reviewSession.mode = el.getAttribute('data-v') === 'flash' ? 'flash' : 'drill';
    reviewSession.revealed = false;
    YQ.render();
  });

  YQ.action('reviewBlindToggle', function () {
    if (!reviewSession) return;
    reviewSession.blind = !reviewSession.blind;
    YQ.render();
  });

  YQ.action('reviewLevel', function (el) {
    var engine = engineRef();
    if (!engine) return;
    var level = el.getAttribute('data-v') || 'N5';
    var mode = reviewSession ? reviewSession.mode : 'drill';
    if (state.settings) state.settings.srsLevel = level;
    if (typeof YQ.save === 'function') YQ.save();
    reviewSession = createReviewSession(engine, level, mode);
    reviewScreenRoute = '/review';
    YQ.render();
  });

  YQ.action('srsPick', function (el) {
    var engine = engineRef();
    var session = reviewSession;
    var cur = currentItem(engine, session);
    if (!cur || !cur.item.q || cur.item.verdict !== null) return;
    var idx = parseInt(el.getAttribute('data-i'), 10);
    cur.item.picked = idx;
    var chosen = cur.item.q.options[idx];
    if (YQ.Coach && cur.item.q.kind === 'meaning') {
      var blind=session.blind&&!YQ.Coach.quiet();
      if(!blind||cur.item.heard&&!cur.item.sawWord)YQ.Coach.word(cur.card,blind?'listen':'meaning',chosen===cur.item.q.answer,{verified:blind});
    }
    if (chosen === cur.item.q.answer) {
      cur.item.verdict = 'ok';
      haptic(8);
    } else {
      cur.item.verdict = 'bad';
      cur.item.mistakes += 1;
      haptic(18);
    }
    speakReviewCard(cur.card, 1, null);
    YQ.render();
  });

  YQ.action('srsSpellHint', function () {
    var cur = currentItem(engineRef(), reviewSession);
    if (!cur || cur.item.verdict !== null) return;
    cur.item.hintShown = true;
    YQ.render();
  });

  YQ.action('srsSpellSubmit', function () {
    var engine = engineRef();
    var cur = currentItem(engine, reviewSession);
    if (!cur || !cur.item.q || cur.item.verdict !== null) return;
    var sp = byId('srs-spell-input');
    var val = sp ? sp.value : cur.item.typed;
    cur.item.typed = val;
    if (!String(val || '').trim()) {
      toast('请输入假名、汉字或罗马音');
      return;
    }
    var correct = checkSpelling(val, cur.item.q);
    if (YQ.Coach && !cur.item.hintShown) YQ.Coach.word(cur.card, 'spell', correct);
    if (correct) {
      cur.item.verdict = 'ok';
      haptic(10);
    } else {
      cur.item.verdict = 'bad';
      cur.item.mistakes += 1;
      haptic(18);
    }
    speakReviewCard(cur.card, 1, null);
    YQ.render();
  });

  YQ.action('srsSpellGiveUp', function () {
    var cur = currentItem(engineRef(), reviewSession);
    if (!cur || cur.item.verdict !== null) return;
    cur.item.verdict = 'bad';
    cur.item.mistakes += 1;
    speakReviewCard(cur.card, 1, null);
    YQ.render();
  });

  YQ.action('srsDrillNext', function () {
    var session = reviewSession;
    if (!session || !session.queue.length) return;
    var item = session.queue.shift();
    var ok = item.verdict === 'ok';
    if (ok && item.round < 3) item.round += 1;
    item.q = null;
    item.picked = null;
    item.typed = '';
    item.hintShown = false;
    item.verdict = null;
    var insertAt = Math.min(session.queue.length, ok ? 3 : 2);
    session.queue.splice(insertAt, 0, item);
    YQ.render();
  });

  function commitReviewGrade(grade) {
    var engine = engineRef();
    var session = reviewSession;
    var cur = currentItem(engine, session);
    if (!engine || !session || !cur) return;
    engine.rate(cur.card.key, grade, cur.card);
    session.queue.shift();
    session.completedCards += 1;
    session.revealed = false;
    session.total += 1;
    if (grade >= 3) session.correct += 1;
    haptic(8);
    YQ.render();
  }

  YQ.action('srsDrillCommit', function (el) {
    var g = parseInt(el.getAttribute('data-g'), 10) || 3;
    var cur = currentItem(engineRef(), reviewSession);
    // Round 3 passed = the card cleared the full 3-round drill.
    var mastered = !!(cur && cur.item && cur.item.round >= 3 && g >= 3);
    commitReviewGrade(g);
    if (mastered) pulseGain('review', {});
  });

  YQ.action('reviewReveal', function () {
    if (!reviewSession) return;
    reviewSession.revealed = true;
    YQ.render();
  });

  YQ.action('srsSpeak', function (el) {
    var engine = engineRef();
    if (!engine) return;
    if (reviewAutoTimer) { clearTimeout(reviewAutoTimer); reviewAutoTimer = null; }
    var card = engine.getCard(el.getAttribute('data-key') || '');
    if (card) speakReviewCard(card, parseFloat(el.getAttribute('data-rate')) || 1, el);
  });

  YQ.action('srsSpeakCard', function (el) {
    var engine = engineRef();
    if (!engine) return;
    if (reviewAutoTimer) { clearTimeout(reviewAutoTimer); reviewAutoTimer = null; }
    var card = engine.getCard(el.getAttribute('data-key') || '');
    if (card) speakReviewCard(card, 1, el);
  });

  YQ.action('srsGrade', function (el) {
    var grade = parseInt(el.getAttribute('data-g'), 10);
    if (grade >= 1 && grade <= 4) {
      commitReviewGrade(grade);
      if (grade >= 3) pulseGain('review', {});
    }
  });

  YQ.action('reviewResume', function () {
    var engine = engineRef();
    if (!engine || !reviewSession) return;
    var next = createReviewSession(engine, reviewSession.level, reviewSession.mode, false);
    next.batchStarted = true;
    reviewSession = next;
    reviewScreenRoute = '/review';
    YQ.render();
  });

  YQ.action('reviewMore', function () {
    var engine = engineRef();
    var session = reviewSession;
    if (!engine || !session) return;
    var level = session.level === '自建' ? 'N5' : session.level;
    var pool = engine.getNewCards(level, 8);
    if (!pool.length) { toast('这个级别的新词已学完'); return; }
    pool.forEach(function (item) { engine.ensureEnrolled(item.key, item); });
    var next = createReviewSession(engine, level, session.mode, true);
    next.batchStarted = true;
    reviewSession = next;
    toast('已载入 ' + pool.length + ' 个新词');
    YQ.render();
  });

  // =====================================================================
  // Kanji screen
  // =====================================================================
  var FALLBACK_KANJI = [
    { c: '日', lv: 'N5', s: 4, on: ['ニチ', 'ジツ'], kun: ['ひ', 'か'], ws: ['日本', '日曜日', '毎日'] },
    { c: '一', lv: 'N5', s: 1, on: ['イチ', 'イツ'], kun: ['ひと'], ws: ['一つ', '一月', '一人'] },
    { c: '国', lv: 'N5', s: 8, on: ['コク'], kun: ['くに'], ws: ['外国', '中国', '国王'] },
    { c: '人', lv: 'N5', s: 2, on: ['ジン', 'ニン'], kun: ['ひと'], ws: ['日本人', '一人', '人口'] },
    { c: '年', lv: 'N5', s: 6, on: ['ネン'], kun: ['とし'], ws: ['今年', '学年', '年上'] },
    { c: '大', lv: 'N5', s: 3, on: ['ダイ', 'タイ'], kun: ['おお'], ws: ['大きい', '大学', '大切'] },
    { c: '十', lv: 'N5', s: 2, on: ['ジュウ', 'ジッ'], kun: ['とお'], ws: ['十月', '十日', '十分'] },
    { c: '二', lv: 'N5', s: 2, on: ['ニ', 'ジ'], kun: ['ふた'], ws: ['二人', '二月', '二つ'] },
    { c: '本', lv: 'N5', s: 5, on: ['ホン'], kun: ['もと'], ws: ['日本', '本屋', '本当'] },
    { c: '中', lv: 'N5', s: 4, on: ['チュウ'], kun: ['なか'], ws: ['中国', '中心', '一日中'] },
    { c: '長', lv: 'N5', s: 8, on: ['チョウ'], kun: ['ながい'], ws: ['長い', '社長', '長さ'] },
    { c: '出', lv: 'N5', s: 5, on: ['シュツ'], kun: ['でる', 'だす'], ws: ['出発', '出口', '出席'] },
    { c: '三', lv: 'N5', s: 3, on: ['サン'], kun: ['み'], ws: ['三月', '三つ', '三人'] },
    { c: '時', lv: 'N5', s: 10, on: ['ジ'], kun: ['とき'], ws: ['時間', '時計', '時々'] },
    { c: '行', lv: 'N5', s: 6, on: ['コウ', 'ギョウ'], kun: ['いく', 'おこなう'], ws: ['銀行', '旅行', '行事'] },
    { c: '見', lv: 'N5', s: 7, on: ['ケン'], kun: ['みる', 'みえる'], ws: ['見学', '花見', '見せる'] },
    { c: '月', lv: 'N5', s: 4, on: ['ゲツ', 'ガツ'], kun: ['つき'], ws: ['月曜日', '一月', '月光'] },
    { c: '後', lv: 'N5', s: 9, on: ['ゴ', 'コウ'], kun: ['あと', 'うしろ'], ws: ['午後', '後ろ', '最後'] },
    { c: '前', lv: 'N5', s: 9, on: ['ゼン'], kun: ['まえ'], ws: ['午前', '名前', '以前'] },
    { c: '生', lv: 'N5', s: 5, on: ['セイ', 'ショウ'], kun: ['いきる', 'うまれる'], ws: ['学生', '先生', '生活'] },
    { c: '五', lv: 'N5', s: 4, on: ['ゴ'], kun: ['いつ'], ws: ['五月', '五つ', '五人'] },
    { c: '間', lv: 'N5', s: 12, on: ['カン', 'ケン'], kun: ['あいだ', 'ま'], ws: ['時間', '人間', '週間'] },
    { c: '上', lv: 'N5', s: 3, on: ['ジョウ'], kun: ['うえ', 'あがる'], ws: ['上手', '以上', '上着'] },
    { c: '東', lv: 'N5', s: 8, on: ['トウ'], kun: ['ひがし'], ws: ['東京', '東口', '関東'] }
  ];

  var kjLevel = 'N5';
  var kjShown = 60;
  var kjQuery = '';
  var kjCurrent = null;
  var kjCache = { src: null, list: null, map: null };
  var kjTimer = null;
  // False until the learner explicitly taps a level tab; while false the
  // INHERITED tab wins whenever there is at least one inherited kanji.
  var kjLevelPicked = false;

  // "Drill first, lookup second": the micro drill is the default view; the
  // searchable 2,383-character table stays one tap away and is untouched.
  var KJ_MICRO_SIZE = 5;
  var kjView = 'micro';
  var kjViewRoute = null;
  var kjMicro = null;
  var kjMicroExpanded = false;
  var kjMicroCursor = 0;
  var kjMicroRounds = 0;

  function inheritedKanjiData() {
    var p = progressRef();
    if (!p || typeof p.getInheritedKanji !== 'function') return { list: [], sources: {} };
    try {
      var data = p.getInheritedKanji() || {};
      return {
        list: Array.isArray(data.list) ? data.list : [],
        sources: data.sources && typeof data.sources === 'object' ? data.sources : {}
      };
    } catch (e) {
      return { list: [], sources: {} };
    }
  }

  function isKanjiWrittenState(ch) {
    if (!ch) return false;
    if (state.kanji && state.kanji[ch]) return true;
    var written = state.kana && state.kana.written;
    if (!written) return false;
    if (written[ch] || written['kanji:' + ch]) return true;
    // write.js records keys as "<hira|kata>:<char>".
    var keys = Object.keys(written);
    for (var i = 0; i < keys.length; i++) {
      var key = String(keys[i]);
      var at = key.indexOf(':');
      if (at >= 0 && key.slice(at + 1) === ch) return true;
    }
    return false;
  }

  function kanjiSource() {
    var packed = global.YQ_DATA && global.YQ_DATA.KANJI;
    if (Array.isArray(global.YQ_KANJI) && global.YQ_KANJI.length) return global.YQ_KANJI;
    if (Array.isArray(packed) && packed.length) return packed;
    return FALLBACK_KANJI;
  }

  function usingFallbackKanji() {
    var packed = global.YQ_DATA && global.YQ_DATA.KANJI;
    return !((Array.isArray(global.YQ_KANJI) && global.YQ_KANJI.length) ||
      (Array.isArray(packed) && packed.length));
  }

  function kanjiData() {
    var src = kanjiSource();
    if (kjCache.src === src && kjCache.list) return kjCache;
    var map = Object.create(null);
    var list = [];
    for (var i = 0; i < src.length; i++) {
      var raw = src[i];
      if (!raw) continue;
      var ch = String(raw.c || raw.kanji || '');
      if (!ch) continue;
      var item = {
        c: ch,
        lv: String(raw.lv || raw.l || 'N5'),
        s: Math.max(0, Math.round(num(raw.s || raw.strokes, 0))),
        on: splitReadings(raw.on || raw.onyomi),
        kun: splitReadings(raw.kun || raw.kunyomi),
        ws: asArray(raw.ws || raw.words || raw.compounds),
        m: String(raw.m || raw.meaning || ''),
        rad: String(raw.rad || raw.radical || raw.bu || '')
      };
      if (map[ch]) continue;
      map[ch] = item;
      list.push(item);
    }
    kjCache = { src: src, list: list, map: map };
    return kjCache;
  }

  function kanjiCounts() {
    var counts = { N5: 0, N4: 0, N3: 0, N2: 0, N1: 0 };
    kanjiData().list.forEach(function (item) {
      if (counts[item.lv] != null) counts[item.lv] += 1;
    });
    return counts;
  }

  function kanjiFiltered() {
    var data = kanjiData();
    var query = String(kjQuery || '').trim();
    var q = normalizeKana(query);
    var rawQuery = query.replace(/\s+/g, '');
    // With a query, search the whole N5–N1 bank; the level tab is only for
    // browsing so a common kanji is never "missing" from another level.
    var list;
    if (query) {
      list = data.list;
    } else if (kjLevel === 'INHERITED') {
      // Kanji inherited from learned words, in the progress module's order.
      list = inheritedKanjiData().list.map(function (item) {
        return item && item.c && data.map[item.c] ? data.map[item.c] : item;
      }).filter(function (item) { return !!(item && item.c); });
    } else {
      list = data.list.filter(function (item) { return item.lv === kjLevel; });
    }
    if (!query) return list;

    return list.filter(function (item) {
      if (rawQuery && item.c.indexOf(rawQuery) >= 0) return true;
      if (!q) return false;
      var readings = item.on.concat(item.kun).join('');
      if (normalizeKana(readings).indexOf(q) >= 0) return true;
      if (normalizeKana(item.ws.join('')).indexOf(q) >= 0) return true;
      if (item.m && normalizeKana(item.m).indexOf(q) >= 0) return true;
      return false;
    });
  }

  function kanjiCell(item, inherited) {
    var reading = cleanReading(item.kun[0] || item.on[0] || '');
    var sources = inherited && inherited.sources ? inherited.sources[item.c] : null;
    var from = sources && sources.length ? sources[0] : '';
    var written = isKanjiWrittenState(item.c);
    return '<button type="button" class="kj-cell' + (written ? ' is-written' : '') +
      '" data-act="kjOpen" data-c="' + esc(item.c) + '">' +
      '<b>' + esc(item.c) + '</b><span>' + esc(String(reading).slice(0, 7)) + '</span>' +
      (from ? '<span class="kanji-from-word">出自：' + esc(from) + '</span>' : '') +
      '</button>';
  }

  function kanjiGridHTML() {
    var list = kanjiFiltered();
    var shown = list.slice(0, kjShown);
    var inherited = inheritedKanjiData();

    var head = '<div class="kj-count">' +
      (usingFallbackKanji() ? '内置示例 · ' : '') +
      (kjQuery ? '全级别搜索 · ' : '') +
      '共 ' + list.length + ' 字 · 已显示 ' + shown.length + ' 字' +
      (list.length && shown.length < list.length ? ' · 还有 ' + (list.length - shown.length) + ' 字' : '') +
      '</div>';

    if (!list.length) {
      if (kjLevel === 'INHERITED' && !kjQuery) {
        return head + '<div class="empty"><div class="empty-title">还没有从已学词中继承汉字</div>' +
          '<div class="empty-text">先背几个单词或完成一课，它们出现过的汉字会自动收拢到这里</div></div>';
      }
      return head + '<div class="empty"><div class="empty-title">没有找到这个字</div>' +
        '<div class="empty-text">试试输入汉字，或输入「にち」「ひ」这样的假名读音</div></div>';
    }

    var grid = '<div class="kj-grid">' + shown.map(function (item) {
      return kanjiCell(item, inherited);
    }).join('') + '</div>';
    var more = shown.length < list.length ?
      '<button type="button" class="btn ghost wide" data-act="kjMore">加载更多（剩余 ' + (list.length - shown.length) + ' 字）</button>' : '';
    return head + grid + more;
  }

  function updateKanjiGrid() {
    var wrap = byId('kj-grid-wrap');
    if (wrap) wrap.innerHTML = kanjiGridHTML();
  }

  // ---------------------------------------------------------------------
  // "先刷后查" kanji micro-drill helpers
  // ---------------------------------------------------------------------
  function groupThousands(value) {
    var s = String(Math.max(0, Math.round(num(value, 0))));
    var out = '';
    var count = 0;
    for (var i = s.length - 1; i >= 0; i--) {
      out = s.charAt(i) + out;
      count += 1;
      if (count % 3 === 0 && i > 0) out = ',' + out;
    }
    return out;
  }

  function kjMicroLevel() {
    var settings = state.settings || {};
    var lv = settings.level;
    if (LEVELS.indexOf(lv) < 0) lv = settings.srsLevel;
    if (LEVELS.indexOf(lv) < 0) lv = 'N5';
    return lv;
  }

  function kjMicroPool() {
    var all = kanjiData().list;
    var level = kjMicroLevel();
    var preferred = all.filter(function (item) {
      return !!(item && item.c && item.lv === level);
    });
    return preferred.length >= KJ_MICRO_SIZE ? preferred : all;
  }

  function kjMicroPick() {
    var pool = kjMicroPool();
    var max = pool.length;
    var picked = [];
    var seen = Object.create(null);
    var guard = 0;
    while (picked.length < KJ_MICRO_SIZE && max > 0 && guard < max * 2 + 10) {
      var idx = kjMicroCursor % max;
      kjMicroCursor = (kjMicroCursor + 1) % max;
      guard += 1;
      var item = pool[idx];
      if (!item || !item.c || seen[item.c]) continue;
      seen[item.c] = 1;
      picked.push(item);
    }
    // A very small custom bank may not hold 5 unique glyphs.
    for (var i = 0; i < max && picked.length < KJ_MICRO_SIZE; i++) {
      var extra = pool[i];
      if (extra && extra.c) picked.push(extra);
    }
    return picked;
  }

  function kjMicroWord(item) {
    var c = item && item.c ? String(item.c) : '';
    var words = item && item.ws ? item.ws : [];
    var fallback = '';
    for (var i = 0; i < words.length; i++) {
      var word = String(words[i] == null ? '' : words[i]);
      if (!word) continue;
      if (!fallback) fallback = word;
      if (word.length >= 2 && (!c || word.indexOf(c) >= 0)) return word;
    }
    return fallback || c;
  }

  function kjMicroWordHTML(word, c) {
    var text = String(word == null ? '' : word);
    var ch = String(c == null ? '' : c);
    var at = ch ? text.indexOf(ch) : -1;
    if (at < 0) return esc(text);
    return esc(text.slice(0, at)) +
      '<span class="kj-micro-hit">' + esc(ch) + '</span>' +
      esc(text.slice(at + ch.length));
  }

  function kjMicroSegmentsHTML() {
    var total = (kjMicro && kjMicro.total) || KJ_MICRO_SIZE;
    var done = kjMicro ? Math.min(total, kjMicro.firstDone) : 0;
    var repeating = !!(kjMicro && kjMicro.queue.length && kjMicro.queue[0].repeat);
    var segs = '';
    for (var i = 0; i < total; i++) {
      segs += '<i class="' + (i < done ? 'done' : (i === done && !repeating ? 'cur' : '')) + '"></i>';
    }
    var pos = Math.min(total, done + 1);
    return '<div class="kj-micro-progress" role="progressbar" aria-label="本组汉字进度" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '">' + segs + '</div>' +
      '<div class="kj-micro-progressline">' +
        '<b>' + (repeating ? '补练 · 还剩 ' + kjMicro.queue.length + ' 字' : '第 ' + pos + ' / ' + total + ' 字') + '</b>' +
        '<span>本组 ' + total + ' 字</span>' +
      '</div>';
  }

  function kjMicroSourceHTML(item, word) {
    var on = (item.on || []).map(readingChip).join('');
    var kun = (item.kun || []).map(readingChip).join('');
    var radical = item.rad || item.radical || item.bu || '';
    var meaning = item.m || item.meaning || '';
    return '<div class="kj-micro-source">' +
        '<div class="kj-label">音读 ON</div><div class="kj-reads">' + (on || '<span class="muted small">—</span>') + '</div>' +
        '<div class="kj-label">训读 KUN</div><div class="kj-reads">' + (kun || '<span class="muted small">—</span>') + '</div>' +
        '<div class="kj-micro-facts">' +
          '<span><b>笔画</b>' + (item.s ? esc(item.s + ' 画') : '—') + '</span>' +
          '<span><b>部首</b>' + esc(radical || '—') + '</span>' +
          '<span><b>级别</b>' + esc(item.lv || '—') + '</span>' +
        '</div>' +
        '<div class="kj-label">释义 / 字源</div>' +
        '<div class="kj-micro-origin">' +
          esc(meaning || ('先记常用词「' + word + '」，在真实语境里认字，比孤立背字更牢。')) +
        '</div>' +
      '</div>';
  }

  function kjMicroHeroHTML() {
    var cells = '';
    for (var i = 0; i < KJ_MICRO_SIZE; i++) {
      cells += '<i>' + (i === 0 ? '?' : '·') + '</i>';
    }
    return '<section class="kj-micro-hero" data-guide="kanji-micro-hero">' +
        '<div class="kj-micro-kicker">3-MINUTE KANJI MICRO DRILL</div>' +
        '<div class="kj-micro-preview">' + cells + '</div>' +
        '<h2>今日微识字</h2>' +
        '<p>结合真实常用词记忆，不孤立死背单个字 · 约 2 分钟</p>' +
        '<button type="button" class="rv-cta-volt" data-act="kjMicroStart" data-guide="kanji-micro-start">▶ 开始微识字 · ' + KJ_MICRO_SIZE + ' 字</button>' +
        '<div class="kj-micro-hero-note">当前级别 ' + esc(kjMicroLevel()) + ' · 5 字一组 · 先刷后查</div>' +
      '</section>';
  }

  function kjMicroCardHTML() {
    var entry = kjMicro.queue[0];
    var item = entry.item;
    var word = kjMicroWord(item);
    var expanded = !!kjMicroExpanded;
    return '<section class="kj-micro-card" data-guide="kanji-micro-card">' +
        kjMicroSegmentsHTML() +
        '<div class="kj-micro-level">' + esc(item.lv || 'N5') + ' · 常用字</div>' +
        '<div class="kj-micro-glyph" aria-label="汉字 ' + esc(item.c) + '">' + esc(item.c) + '</div>' +
        '<div class="kj-micro-wordlabel">常用词</div>' +
        '<div class="kj-micro-word">' +
          '<b>' + kjMicroWordHTML(word, item.c) + '</b>' +
          '<button type="button" class="kj-micro-speak" data-act="kjMicroSpeak" data-text="' + esc(word) + '" aria-label="朗读 ' + esc(word) + '">' + YQ.speakerIcon() + ' 听词读音</button>' +
        '</div>' +
        '<button type="button" class="kj-micro-toggle" id="kj-micro-toggle" data-act="kjMicroExpand" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
          '<span>' + (expanded ? '收起字源与读音 ▴' : '展开字源与全部读音 ▾') + '</span>' +
          '<em>' + (expanded ? 'ON / KUN' : '先猜再展开') + '</em>' +
        '</button>' +
        '<div class="kj-micro-source-wrap" id="kj-micro-source"' + (expanded ? '' : ' hidden') + '>' +
          kjMicroSourceHTML(item, word) +
        '</div>' +
        '<div class="kj-micro-actions">' +
          '<button type="button" class="kj-micro-btn" data-act="kjMicroLater">有点生疏（稍后再见）</button>' +
          '<button type="button" class="kj-micro-btn volt" data-act="kjMicroNext">记住了，下一个 →</button>' +
        '</div>' +
      '</section>';
  }

  function kjMicroDoneHTML() {
    var total = (kjMicro && kjMicro.total) || KJ_MICRO_SIZE;
    var again = kjMicro ? kjMicro.againCount : 0;
    return '<section class="kj-micro-done" data-guide="kanji-micro-done">' +
        '<h2>✓ 本组 ' + total + ' 个汉字已过关</h2>' +
        '<p>' + (again > 0
          ? '其中 ' + again + ' 字多认了一遍，记得更牢 · 约 2 分钟'
          : '一次认全，节奏很稳 · 约 2 分钟') + '</p>' +
        '<div class="kj-micro-done-stats">' +
          '<span><b>' + total + '</b>本组汉字</span>' +
          '<span><b>' + again + '</b>生疏重练</span>' +
          '<span><b>≈2</b>分钟</span>' +
        '</div>' +
        '<button type="button" class="rv-cta-volt" data-act="kjMicroRestart" data-guide="kanji-micro-restart">▶ 再刷 ' + KJ_MICRO_SIZE + ' 个汉字</button>' +
      '</section>';
  }

  function kjMicroHTML() {
    if (!kjMicro) return kjMicroHeroHTML();
    if (!kjMicro.queue.length) return kjMicroDoneHTML();
    return kjMicroCardHTML();
  }

  function kjMicroStartDrill() {
    var cards = kjMicroPick();
    if (!cards.length) {
      toast('字库还没准备好');
      return;
    }
    kjMicro = {
      queue: cards.map(function (item) { return { item: item, repeat: false }; }),
      total: KJ_MICRO_SIZE,
      firstDone: 0,
      againCount: 0,
      round: (kjMicroRounds += 1)
    };
    kjMicroExpanded = false;
    haptic(8);
    YQ.render();
  }

  function kjMicroAdvance(again) {
    if (!kjMicro || !kjMicro.queue.length) return;
    var entry = kjMicro.queue.shift();
    if (!entry.repeat) {
      kjMicro.firstDone = Math.min(kjMicro.total, kjMicro.firstDone + 1);
      if (again) {
        // Re-queue exactly once, at the tail of the current 5-card batch.
        entry.repeat = true;
        kjMicro.againCount += 1;
        kjMicro.queue.push(entry);
      }
    }
    kjMicroExpanded = false;
    haptic(again ? 6 : 10);
    YQ.render();
  }

  function kanjiScreen() {
    ensureLabMicroStyles();
    if (kjTimer) {
      clearTimeout(kjTimer);
      kjTimer = null;
    }
    // /kanji is drill-first.  The older /learn/kanji entry keeps its familiar
    // full-table landing view; both expose the same two-tab switcher.
    var routeName = '';
    try {
      routeName = global.YQ && typeof global.YQ.current === 'function'
        ? String((global.YQ.current() || {}).name || '') : '';
    } catch (e) { routeName = ''; }
    if (kjViewRoute !== routeName) {
      kjViewRoute = routeName;
      kjView = routeName === '/learn/kanji' ? 'all' : 'micro';
    }
    var data = kanjiData();
    var inherited = inheritedKanjiData();
    if (!kjLevelPicked) {
      kjLevel = inherited.list.length > 0 ? 'INHERITED' : 'N5';
    }
    var counts = kanjiCounts();
    var tabs = '<button type="button" class="kj-tab' + (kjLevel === 'INHERITED' ? ' on' : '') +
      '" data-act="kjLevel" data-v="INHERITED">已学词中出现<b>' + inherited.list.length + '</b></button>' +
      LEVELS.map(function (lv) {
        return '<button type="button" class="kj-tab' + (lv === kjLevel ? ' on' : '') +
          '" data-act="kjLevel" data-v="' + lv + '">' + lv + '<b>' + (counts[lv] || 0) + '</b></button>';
      }).join('');

    var learnNav = '<div class="seg mb12">' +
      '<button type="button" data-act="goto" data-to="/learn">五十音</button>' +
      '<button type="button" data-act="goto" data-to="/learn/words">单词</button>' +
      '<button type="button" class="on" data-act="goto" data-to="/learn/kanji">汉字</button>' +
      '<button type="button" data-act="goto" data-to="/learn/lessons">入门课</button>' +
      '</div>';

    // Tab stays stable at the full 2,383-character catalogue even while the
    // lightweight fallback set is on screen.
    var totalLabel = groupThousands(Math.max(2383, data.list.length || 0));
    var switchHTML = '<div class="kj-switch" role="tablist" aria-label="汉字学习模式" data-guide="kanji-tab-switch">' +
        '<button type="button" class="kj-switch-btn' + (kjView === 'micro' ? ' on' : '') + '" role="tab" aria-selected="' + (kjView === 'micro' ? 'true' : 'false') + '" data-act="kanjiTab" data-v="micro">今日微识字</button>' +
        '<button type="button" class="kj-switch-btn' + (kjView === 'all' ? ' on' : '') + '" role="tab" aria-selected="' + (kjView === 'all' ? 'true' : 'false') + '" data-act="kanjiTab" data-v="all">汉字总表 (' + totalLabel + ')</button>' +
      '</div>';

    var sub = kjView === 'micro'
      ? '先刷后查 · 3 分钟 5 字 · 结合常用词记忆'
      : '笔画 · 音读 / 训读 · 例词，全部可朗读' +
        (inherited.list.length ? ' · 已学词中出现 ' + inherited.list.length + ' 个' : '');

    var body;
    if (kjView === 'micro') {
      body = kjMicroHTML();
    } else {
      body = '<div class="kj-tabs">' + tabs + '</div>' +
        (usingFallbackKanji() ? '<div class="lab-note">当前展示内置示例字库；完整 2,383 字数据加载后会自动切换。</div>' : '') +
        '<input id="kanji-search" class="input kj-search" type="search" inputmode="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="搜索汉字 / 假名读音（例：日、にち、ひ）" value="' + esc(kjQuery) + '">' +
        '<div id="kj-grid-wrap">' + kanjiGridHTML() + '</div>' +
        '<div class="foot-note">共 ' + data.list.length + ' 字已载入 · 点击汉字查看详情</div>';
    }

    var html = '<div class="pad kanji">' +
      learnNav +
      linkBanner('kanji') +
      pageHead('N5–N1 常用汉字', sub,
        '<button type="button" class="btn sm ghost" data-act="goto" data-to="/review">去复习</button>') +
      switchHTML +
      body +
      '</div>';

    return { html: html, after: bindKanji };
  }

  function bindKanji() {
    var routeName = '';
    try {
      routeName = global.YQ && typeof global.YQ.current === 'function'
        ? String((global.YQ.current() || {}).name || '') : '';
    } catch (e) { routeName = ''; }
    if (!routeName || routeName === '/kanji') {
      try {
        if (global.YQ_GUIDE && typeof global.YQ_GUIDE.maybeAutoShowDrill === 'function') {
          global.YQ_GUIDE.maybeAutoShowDrill('kanji-first');
        }
      } catch (e2) { /* guide is optional */ }
    }

    var input = byId('kanji-search');
    if (!input) return;
    input.value = kjQuery || '';

    var composing = false;

    input.addEventListener('compositionstart', function () { composing = true; });
    input.addEventListener('compositionend', function () {
      composing = false;
      if (kjTimer) {
        clearTimeout(kjTimer);
        kjTimer = null;
      }
      kjQuery = input.value;
      kjShown = 60;
      updateKanjiGrid();
    });
    input.addEventListener('input', function () {
      if (composing) return;
      if (kjTimer) {
        clearTimeout(kjTimer);
        kjTimer = null;
      }
      kjQuery = input.value;
      kjShown = 60;
      updateKanjiGrid();
    });
  }

  YQ.action('kanjiTab', function (el) {
    kjView = el.getAttribute('data-v') === 'all' ? 'all' : 'micro';
    YQ.render();
  });

  YQ.action('kjMicroStart', function () {
    kjMicroStartDrill();
  });

  YQ.action('kjMicroNext', function () {
    kjMicroAdvance(false);
  });

  YQ.action('kjMicroLater', function () {
    kjMicroAdvance(true);
  });

  YQ.action('kjMicroExpand', function (el) {
    if (!kjMicro || !kjMicro.queue.length) return;
    kjMicroExpanded = !kjMicroExpanded;
    var box = byId('kj-micro-source');
    if (box) {
      if (kjMicroExpanded) box.removeAttribute('hidden');
      else box.setAttribute('hidden', 'hidden');
    }
    var label = el && el.querySelector ? el.querySelector('span') : null;
    var meta = el && el.querySelector ? el.querySelector('em') : null;
    if (label) label.textContent = kjMicroExpanded ? '收起字源与读音 ▴' : '展开字源与全部读音 ▾';
    if (meta) meta.textContent = kjMicroExpanded ? 'ON / KUN' : '先猜再展开';
    if (el && el.setAttribute) el.setAttribute('aria-expanded', kjMicroExpanded ? 'true' : 'false');
  });

  YQ.action('kjMicroRestart', function () {
    kjMicroStartDrill();
  });

  YQ.action('kjMicroSpeak', function (el) {
    var text = el.getAttribute('data-text') || '';
    if (!text || typeof YQ.speak !== 'function') return;
    stopSpeak();
    try {
      YQ.speak(text, { isJa: true, el: el, user: true });
    } catch (e) { /* speech is optional */ }
  });

  function openKanjiSheet(kanji) {
    if (!kanji) return;
    kjCurrent = kanji;
    var engine = engineRef();
    var enrolled = !!(engine && typeof engine.isEnrolled === 'function' && engine.isEnrolled('k:' + kanji.c));
    var on = kanji.on.map(readingChip).join('');
    var kun = kanji.kun.map(readingChip).join('');
    var words = kanji.ws.map(function (word) {
      return '<div class="lab-item"><div class="lab-item-main"><div class="lab-item-top">' +
        '<span class="lab-w">' + esc(word) + '</span></div></div>' +
        '<button type="button" class="lab-mini" data-act="labSpeakText" data-text="' + esc(word) +
        '" aria-label="朗读 ' + esc(word) + '">' + YQ.speakerIcon() + '</button></div>';
    }).join('');
    if (!words) words = '<div class="muted small">暂无例词</div>';

    var reading = firstReading(kanji);
    var meta = kanji.lv + (kanji.s ? ' · ' + kanji.s + ' 画' : ' · 笔画未知') + (kanji.m ? ' · ' + kanji.m : '');

    // Words the learner already studied that contain this character.
    var sources = inheritedKanjiData().sources[kanji.c] || [];
    var fromWords = sources.length
      ? '<div class="kj-label">你在这些已学词里见过它</div>' +
        '<div class="kj-inherit-chips">' + sources.slice(0, 8).map(function (word) {
          return '<button type="button" class="kj-read kj-inherit-chip" data-act="labSpeakText" data-text="' + esc(word) +
            '" aria-label="朗读 ' + esc(word) + '">' + esc(word) + YQ.speakerIcon() + '</button>';
        }).join('') + '</div>'
      : '';

    var html = '<div class="kj-detail">' +
      '<div class="kj-detail-head">' +
        '<div class="kj-detail-char">' + esc(kanji.c) + '</div>' +
        '<div class="kj-detail-meta"><h3>' + esc(kanji.c) + '</h3><p>' + esc(meta) + '</p>' +
          '<button type="button" class="lab-mini" data-act="labSpeakText" data-text="' + esc(kanji.c) +
          '" data-reading="' + esc(reading || kanji.c) + '" aria-label="朗读 ' + esc(kanji.c) + '">' + YQ.speakerIcon() + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="kj-label">音读 ON</div><div class="kj-reads">' + (on || '<span class="muted small">—</span>') + '</div>' +
      '<div class="kj-label">训读 KUN</div><div class="kj-reads">' + (kun || '<span class="muted small">—</span>') + '</div>' +
      '<div class="kj-label">例词</div><div>' + words + '</div>' +
      fromWords +
      '<div class="kj-actions">' +
        '<button type="button" class="btn ghost" data-act="writeFromKana" data-k="' + esc(kanji.c) +
        '" data-r="' + esc(reading || kanji.c) + '">✍️ 去手写练习</button>' +
        '<button type="button" class="btn primary" data-act="kjEnroll" data-c="' + esc(kanji.c) + '"' +
        (enrolled ? ' disabled' : '') + '>' + (enrolled ? '✓ 已在复习中' : '＋ 加入复习') + '</button>' +
      '</div></div>';

    if (typeof YQ.sheet === 'function') YQ.sheet(html, { tall: true });
  }

  YQ.action('kjOpen', function (el) {
    var ch = el.getAttribute('data-c') || '';
    var kanji = kanjiData().map[ch] || null;
    if (!kanji) {
      toast('这个字暂时没有资料');
      return;
    }
    openKanjiSheet(kanji);
  });

  YQ.action('kjLevel', function (el) {
    var level = el.getAttribute('data-v') || 'N5';
    if (level !== 'INHERITED' && LEVELS.indexOf(level) < 0) return;
    kjLevel = level;
    kjLevelPicked = true;
    kjShown = 60;
    kjQuery = '';
    YQ.render();
  });

  YQ.action('kjMore', function () {
    kjShown += 60;
    updateKanjiGrid();
  });

  YQ.action('kjEnroll', function (el) {
    var ch = el.getAttribute('data-c') || '';
    var kanji = kanjiData().map[ch] || kjCurrent;
    if (!kanji) return;
    var engine = engineRef();
    if (!engine) {
      toast('复习引擎未加载');
      return;
    }
    engine.ensureEnrolled('k:' + ch, {
      type: 'k', c: ch, lv: kanji.lv,
      on: kanji.on, kun: kanji.kun, ws: kanji.ws,
      m: kanji.m || '', strokes: kanji.s || 0
    });
    if (typeof engine.flush === 'function') engine.flush();
    el.textContent = '✓ 已在复习中';
    el.disabled = true;
    haptic(12);
    pulseGain('kanji', { char: ch });
    toast('已把「' + ch + '」加入遗忘曲线复习', 2000);
  });

  // =====================================================================
  // Navigation + exports
  // =====================================================================
  // The app's “clear data” flow calls YQ.reset(), which only knows about the
  // main YQ.state key.  Extend it so the SRS database and lab history are
  // cleared too (without editing core.js / screens.js).
  if (typeof YQ.reset === 'function' && !YQ.__labResetHooked) {
    YQ.__labResetHooked = true;
    var coreReset = YQ.reset;
    YQ.reset = function () {
      var result = coreReset.apply(YQ, arguments);
      try {
        if (global.YQ_SRS && typeof global.YQ_SRS.reset === 'function') global.YQ_SRS.reset();
      } catch (e) { /* ignore */ }
      labState.run += 1;
      stopSpeak();
      if (labState.timer) {
        clearTimeout(labState.timer);
        labState.timer = null;
      }
      labHistory = [];
      try {
        if (global.localStorage) global.localStorage.removeItem(HIST_KEY);
      } catch (e) { /* ignore */ }
      labState.text = '';
      labState.reading = '';
      labState.meaning = '';
      labState.readTouched = false;
      labState.meanTouched = false;
      labState.lookup = null;
      labState.status = '';
      labState.composing = false;
      if (reviewAutoTimer) {
        clearTimeout(reviewAutoTimer);
        reviewAutoTimer = null;
      }
      if (kjTimer) {
        clearTimeout(kjTimer);
        kjTimer = null;
      }
      reviewSession = null;
      reviewHash = null;
      reviewScreenRoute = null;
      kjLevel = 'N5';
      kjLevelPicked = false;
      kjShown = 60;
      kjQuery = '';
      kjCurrent = null;
      kjView = 'micro';
      kjViewRoute = null;
      kjMicro = null;
      kjMicroExpanded = false;
      kjMicroCursor = 0;
      kjMicroRounds = 0;
      return result;
    };
  }

  if (global.addEventListener) {
    global.addEventListener('hashchange', function () {
      // Stop loops/countdowns which would otherwise speak on top of a new page.
      labState.run += 1;
      labState.composing = false;
      if (labState.timer) {
        clearTimeout(labState.timer);
        labState.timer = null;
      }
      if (kjTimer) {
        clearTimeout(kjTimer);
        kjTimer = null;
      }
      if (reviewAutoTimer) {
        clearTimeout(reviewAutoTimer);
        reviewAutoTimer = null;
      }
      reviewScreenRoute = null;
      kjViewRoute = null;
    });
  }

  YQ.route('/lab', labScreen);
  YQ.route('/review', reviewScreen);

  // /kanji and /learn/kanji share this rich screen.  screens.js loads after
  // this module and also registers '/learn/kanji' (the old light screen), so
  // re-assert both routes before every render: the richer screen always wins
  // regardless of script load order.
  function registerKanjiRoutes() {
    YQ.route('/kanji', kanjiScreen);
    YQ.route('/learn/kanji', kanjiScreen);
  }
  registerKanjiRoutes();
  if (typeof YQ.render === 'function' && !YQ.__labKanjiRouteGuard) {
    YQ.__labKanjiRouteGuard = true;
    var coreRender = YQ.render;
    YQ.render = function () {
      registerKanjiRoutes();
      return coreRender.apply(YQ, arguments);
    };
  }

  global.YQ_LAB = {
    deinflect: deinflect,
    deinflectDetailed: deinflectDetailed,
    lookup: lookup,
    isShortKana: isShortKana,
    cleanReading: cleanReading,
    speakValue: speakValue,
    refreshLookup: updateLookup
  };
})(window);