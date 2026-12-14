/* =========================================================================
   YakiQuiz — YQ_SFX
   Zero-MB procedural Web Audio SFX + geometric confetti reward engine.

   Design language:
   - Arknights: Endfield — crisp, short, mechanical UI ticks with a soft
     filtered attack; no square-wave buzz, no clipping.
   - Duolingo — combo-pitch escalation, a bright stage-clear fanfare and a
     tactile, non-blocking combo badge.

   Contract: window.YQ_SFX (ES5 only — Android WebView / iOS WKWebView safe)
   ========================================================================= */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'yq_sfx_on';
  var AudioCtor = global.AudioContext || global.webkitAudioContext;

  var ctx = null;
  var master = null;
  var noiseBuffer = null;
  var memoryEnabled = null;

  var styleInjected = false;
  var badgeEl = null;
  var badgeFadeTimer = null;
  var badgeRemoveTimer = null;

  // Tactical palette: Volt Yellow, Emerald, Amber, plus Ink / White contrast
  // bits so the burst stays legible on both light and dark surfaces.
  var CONFETTI_COLORS = [
    '#D4E100', '#D4E100', '#DCE846', '#DCE846',
    '#10B981', '#10B981', '#F59E0B',
    '#18181B', '#18181B', '#FFFFFF'
  ];
  // 0px-radius ribbons (tall bars / short strips) + crisp squares. No diamonds,
  // no rounded corners: pure rectilinear geometry.
  var CONFETTI_SHAPES = ['yq-shape-bar', 'yq-shape-square', 'yq-shape-bar', 'yq-shape-strip', 'yq-shape-square'];
  var CONFETTI_LIFETIME = 1800;
  var CONFETTI_MAX_LAYERS = 3;

  /* ------------------------------------------------------------------ */
  /* small helpers                                                      */
  /* ------------------------------------------------------------------ */

  function safe(fn) {
    try { return fn(); } catch (e) { return undefined; }
  }

  function clamp(n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) n = lo;
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function rand(a, b) { return a + Math.random() * (b - a); }

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function reducedMotion() {
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function haptic(ms) {
    safe(function () {
      var YQ = global.YQ;
      if (YQ && typeof YQ.haptic === 'function') YQ.haptic(ms || 10);
    });
  }

  /* ------------------------------------------------------------------ */
  /* settings persistence                                               */
  /* ------------------------------------------------------------------ */

  function isEnabled() {
    if (global.YQ && global.YQ.Coach && global.YQ.Coach.quiet()) return false;
    if (memoryEnabled !== null) return memoryEnabled;
    try {
      var raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
      if (raw === null || raw === undefined) return true;
      return String(raw) !== '0';
    } catch (e) {
      return true;
    }
  }

  function setEnabled(on) {
    on = !!on;
    memoryEnabled = on;
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
    } catch (e) {}
    if (on) {
      safe(function () {
        if (ensureAudio()) confirmChime();
      });
    }
    return on;
  }

  function toggle() {
    var next = !isEnabled();
    setEnabled(next);
    return next;
  }

  /* ------------------------------------------------------------------ */
  /* Web Audio core                                                     */
  /* ------------------------------------------------------------------ */

  function audioNow() {
    return ctx ? ctx.currentTime + 0.006 : 0;
  }

  function resumeCtx() {
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        var p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (e) {}
  }

  function primeCtx() {
    try {
      var buf = ctx.createBuffer(1, 1, 22050);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) {}
  }

  function ensureAudio() {
    if (!isEnabled()) return null;

    try {
      if (ctx && ctx.state === 'closed') {
        ctx = null;
        master = null;
        noiseBuffer = null;
      }
    } catch (eClosed) {}

    if (ctx) {
      resumeCtx();
      return master ? ctx : null;
    }
    if (!AudioCtor) return null;
    try {
      ctx = new AudioCtor();
      master = ctx.createGain();
      master.gain.value = 0.85;

      var routed = false;
      try {
        if (typeof ctx.createDynamicsCompressor === 'function') {
          var comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -16;
          comp.knee.value = 18;
          comp.ratio.value = 6;
          comp.attack.value = 0.003;
          comp.release.value = 0.22;
          master.connect(comp);
          comp.connect(ctx.destination);
          routed = true;
        }
      } catch (eComp) {}

      if (!routed) master.connect(ctx.destination);

      noiseBuffer = null;
      primeCtx();
      resumeCtx();
      return ctx;
    } catch (e) {
      ctx = null;
      master = null;
      return null;
    }
  }

  function installUnlock() {
    var doc = global.document;
    if (!doc || !doc.addEventListener) return;

    function onFirstGesture() {
      safe(function () {
        ensureAudio();
        resumeCtx();
      });
    }

    safe(function () {
      doc.addEventListener('pointerdown', onFirstGesture, true);
      doc.addEventListener('touchstart', onFirstGesture, true);
      doc.addEventListener('click', onFirstGesture, true);
    });
  }

  function getNoiseSource() {
    if (!noiseBuffer) {
      var len = Math.max(256, Math.floor(ctx.sampleRate * 0.4));
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    return src;
  }

  /* A tiny band-passed noise transient. It reads as a mechanical "tick",
     never as a hiss or a buzz. */
  function noiseHit(t, dur, peak, freq, q) {
    if (!ctx || !master) return;
    try {
      var src = getNoiseSource();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq || 2400;
      bp.Q.value = q || 1.2;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(t, Math.random() * 0.2);
      src.stop(t + dur + 0.02);
      src.onended = function () {
        safe(function () { bp.disconnect(); g.disconnect(); src.disconnect(); });
      };
    } catch (e) {}
  }

  var PRESETS = {
    marimba: { bright: 0.24, bdec: 0.46, shimmer: 0, sub: 0.18, cutoff: 6800 },
    bell: { bright: 0.30, bdec: 0.55, shimmer: 0.10, sub: 0.06, cutoff: 10500 },
    soft: { bright: 0.10, bdec: 0.45, shimmer: 0, sub: 0.30, cutoff: 1150 }
  };

  /* Mallet / bell voice: sine fundamental + a triangle octave that dies
     quickly + an optional bell shimmer + a warm sub octave. Each partial
     has its own exponential envelope, so the attack is crisp but the body
     is round — the opposite of a square-wave blip. */
  function pluck(freq, t, dur, peak, kind, pan) {
    if (!ctx || !master) return;
    var P = PRESETS[kind] || PRESETS.marimba;
    try {
      var atk = clamp(dur * 0.05, 0.002, 0.012);
      var bus = ctx.createGain();
      bus.gain.value = 1;

      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = P.cutoff;
      lp.Q.value = 0.4;

      var nodes = [bus, lp];

      bus.connect(lp);
      if (pan && typeof ctx.createStereoPanner === 'function') {
        var pn = ctx.createStereoPanner();
        pn.pan.value = clamp(pan, -1, 1);
        lp.connect(pn);
        pn.connect(master);
        nodes.push(pn);
      } else {
        lp.connect(master);
      }

      var tailOsc = null;
      var tailEnd = 0;

      function partial(type, f, amp, life) {
        var o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f, t);

        var g = ctx.createGain();
        var d = Math.max(0.02, dur * life);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * amp), t + atk);
        g.gain.exponentialRampToValueAtTime(0.0001, t + atk + d);

        o.connect(g);
        g.connect(bus);
        o.start(t);
        o.stop(t + atk + d + 0.02);
        nodes.push(o, g);

        if (atk + d >= tailEnd) {
          tailEnd = atk + d;
          tailOsc = o;
        }
      }

      partial('sine', freq, 1, 1);
      partial('triangle', freq * 2, P.bright, P.bdec);
      if (P.shimmer) partial('sine', freq * 3, P.shimmer, 0.26);
      if (P.sub) partial('sine', freq * 0.5, P.sub, 0.9);

      if (tailOsc) {
        tailOsc.onended = function () {
          for (var i = 0; i < nodes.length; i++) {
            try { nodes[i].disconnect(); } catch (e) {}
          }
        };
      }
    } catch (e) {}
  }

  function warmTone(f0, f1, t, dur, peak) {
    if (!ctx || !master) return;
    try {
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = 'sine';
      o2.type = 'triangle';

      o1.frequency.setValueAtTime(f0, t);
      o2.frequency.setValueAtTime(f0, t);
      o1.frequency.exponentialRampToValueAtTime(f1, t + dur);
      o2.frequency.exponentialRampToValueAtTime(f1, t + dur);

      var g2 = ctx.createGain();
      g2.gain.value = 0.45;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.018);
      g.gain.exponentialRampToValueAtTime(peak * 0.5, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      lp.Q.value = 0.5;

      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(lp);
      lp.connect(master);

      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + 0.02);
      o2.stop(t + dur + 0.02);
      o1.onended = function () {
        safe(function () { g.disconnect(); g2.disconnect(); lp.disconnect(); });
      };
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /* sound effects                                                      */
  /* ------------------------------------------------------------------ */

  function tap() {
    if (!ensureAudio() || !master) return;
    try {
      var t = audioNow();

      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1400, t);
      o.frequency.exponentialRampToValueAtTime(700, t + 0.014);

      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3600;
      lp.Q.value = 0.6;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);

      o.connect(lp);
      lp.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 0.02);
      o.onended = function () {
        safe(function () { lp.disconnect(); g.disconnect(); });
      };

      noiseHit(t, 0.006, 0.014, 2900, 1.4);
    } catch (e) {}
  }

  function flick() {
    if (!ensureAudio() || !master) return;
    try {
      var t = audioNow();

      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(1800, t);
      o.frequency.exponentialRampToValueAtTime(1180, t + 0.018);

      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      lp.Q.value = 0.7;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.0012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);

      o.connect(lp);
      lp.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 0.025);
      o.onended = function () {
        safe(function () { lp.disconnect(); g.disconnect(); });
      };

      noiseHit(t, 0.008, 0.02, 3400, 1.6);
    } catch (e) {}
  }

  function stroke() {
    if (ensureAudio() && master) {
      try {
        var t = audioNow();
        pluck(783.991, t, 0.075, 0.11, 'marimba', -0.05);
        pluck(1567.982, t + 0.004, 0.055, 0.03, 'marimba', 0.15);
      } catch (e) {}
    }
    haptic(8);
  }

  function correct(combo) {
    var n = parseInt(combo, 10);
    if (!isFinite(n) || n < 1) n = 1;
    if (n > 99) n = 99;

    var semis = Math.min(8, Math.max(0, n - 1));
    var mult = Math.pow(2, semis / 12);

    if (ensureAudio() && master) {
      try {
        var t = audioNow();
        pluck(659.255 * mult, t, 0.09, 0.12, 'marimba', -0.12);
        pluck(987.767 * mult, t + 0.075, 0.165, 0.105, 'bell', 0.12);
        if (semis >= 4) pluck(1975.533 * mult, t + 0.14, 0.12, 0.022, 'bell', 0.28);
      } catch (e) {}
    }

    if (n >= 2) showComboBadge(n);
    haptic(12);
  }

  /* Combo cue = the pitched correct chime + badge (pitch rises with the streak). */
  function combo(n) {
    return correct(n);
  }

  function wrong() {
    if (ensureAudio() && master) {
      try {
        var t = audioNow();
        warmTone(310, 292, t, 0.13, 0.062);
        warmTone(235, 222, t + 0.09, 0.13, 0.058);
      } catch (e) {}
    }
    haptic(20);
    safe(function () {
      setTimeout(function () { haptic(20); }, 110);
    });
  }

  function victory() {
    if (ensureAudio() && master) {
      try {
        var t = audioNow();

        // Warm bass root C4
        pluck(261.626, t, 0.92, 0.095, 'marimba', -0.12);

        // C5 — E5 — G5 — B5 — C6 arpeggio
        var notes = [523.251, 659.255, 783.991, 987.767, 1046.502];
        var times = [0, 0.09, 0.18, 0.27, 0.38];
        var pans = [-0.22, -0.10, 0.08, 0.20, 0];
        for (var i = 0; i < notes.length; i++) {
          var finalNote = i === notes.length - 1;
          pluck(
            notes[i],
            t + times[i],
            finalNote ? 0.62 : 0.36,
            finalNote ? 0.115 : 0.10,
            finalNote ? 'bell' : 'marimba',
            pans[i]
          );
        }

        // add9 colour + shimmering bell overtones on the final C6
        pluck(1174.659, t + 0.325, 0.34, 0.045, 'bell', 0.12);
        pluck(2093.005, t + 0.38, 0.50, 0.030, 'bell', 0.28);
        pluck(3135.963, t + 0.41, 0.40, 0.016, 'bell', -0.28);
      } catch (e) {}
    }
    burstConfetti();
  }

  function confirmChime() {
    if (!master) return;
    try {
      var t = audioNow();
      pluck(1046.502, t, 0.09, 0.075, 'bell', 0.15);
      pluck(1567.982, t + 0.07, 0.13, 0.07, 'bell', -0.10);
    } catch (e) {}
  }

  /* Direct musical voice for the celebration cues: a triangle body with a
     soft sine harmonic shimmer (octave + perfect fifth, low level) sharing
     one envelope. Crisp 4ms attack, warm exponential decay. */
  function musicVoice(freq, t, dur, peak, pan, shimmer) {
    if (!ctx || !master) return;
    try {
      var nodes = [];
      var bus = ctx.createGain();
      bus.gain.value = 1;
      nodes.push(bus);

      var out = bus;
      if (pan && typeof ctx.createStereoPanner === 'function') {
        var pn = ctx.createStereoPanner();
        pn.pan.value = clamp(pan, -1, 1);
        bus.connect(pn);
        pn.connect(master);
        nodes.push(pn);
      } else {
        bus.connect(master);
      }

      var body = ctx.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.value = Math.min(12000, freq * 6);
      body.Q.value = 0.5;
      body.connect(out);

      var tail = null;
      var tailEnd = 0;

      function voice(type, f, amp, life, atk) {
        var o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f, t);

        var g = ctx.createGain();
        var d = Math.max(0.04, dur * life);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * amp), t + atk);
        g.gain.exponentialRampToValueAtTime(0.0001, t + atk + d);

        o.connect(g);
        g.connect(body);
        o.start(t);
        o.stop(t + atk + d + 0.03);
        nodes.push(o, g);

        if (atk + d >= tailEnd) {
          tailEnd = atk + d;
          tail = o;
        }
      }

      voice('triangle', freq, 1, 1, 0.004);
      voice('sine', freq, 0.55, 0.85, 0.004);
      if (shimmer) {
        voice('sine', freq * 2, shimmer * 0.55, 0.34, 0.003);
        voice('sine', freq * 3, shimmer * 0.18, 0.18, 0.003);
      }

      if (tail) {
        tail.onended = function () {
          for (var i = 0; i < nodes.length; i++) {
            safe(function () { nodes[i].disconnect(); });
          }
        };
      }
    } catch (e) {}
  }

  /* Stage clear: bright, joyful C-major-9 arpeggio C5 - E5 - G5 - B5 - C6.
     Triangle body + sine shimmer, landing on a ringing C6 with an add9
     shimmer, ~680ms end to end. Muted users hear nothing (ensureAudio). */
  function stageClear() {
    var a = ensureAudio();
    if (!a || !master) return;
    try {
      var t = audioNow();
      var notes = [523.251, 659.255, 783.991, 987.767, 1046.502]; // C5 E5 G5 B5 C6
      var when = [0, 0.075, 0.15, 0.225, 0.31];
      var pans = [-0.24, -0.12, 0.02, 0.14, 0.06];
      var i;
      for (i = 0; i < notes.length; i++) {
        var finalNote = i === notes.length - 1;
        musicVoice(
          notes[i],
          t + when[i],
          finalNote ? 0.37 : 0.2,
          finalNote ? 0.12 : 0.085,
          pans[i],
          finalNote ? 0.09 : 0.045
        );
      }
      // Add9 colour (D6) plus a glassy C6 octave bloom on the landing.
      musicVoice(1174.659, t + 0.31, 0.3, 0.032, 0.24, 0.03);
      musicVoice(2093.005, t + 0.33, 0.34, 0.018, -0.2, 0);
      // A whisper of air under the very first note reads as a "sparkle" start.
      noiseHit(t, 0.05, 0.012, 6200, 2.2);
    } catch (e) {}
    haptic(14);
  }

  /* Node link-up: the exact instant the next roadmap node lights up.
     G5 -> D6 rising fifth, ~260ms, with a glass/bell overtone on the second
     note; a tiny pop transient gives the tactile "click" of the unlock. */
  function nodeLink() {
    var a = ensureAudio();
    if (!a || !master) return;
    try {
      var t = audioNow();
      musicVoice(783.991, t, 0.08, 0.075, -0.1, 0.05);          // G5 pop
      musicVoice(1174.659, t + 0.07, 0.19, 0.1, 0.1, 0.07);     // D6 bell
      pluck(2349.318, t + 0.075, 0.16, 0.022, 'bell', 0.22);    // glass overtone
      noiseHit(t, 0.014, 0.02, 3600, 1.8);                      // tactile pop
    } catch (e) {}
    haptic(12);
  }

  /* ------------------------------------------------------------------ */
  /* injected stylesheet                                                */
  /* ------------------------------------------------------------------ */

  var CSS =
    '.yq-confetti-layer{position:fixed;top:0;right:0;bottom:0;left:0;inset:0;z-index:9999;overflow:hidden;pointer-events:none;contain:strict}' +
    '.yq-confetti-bit{display:block;position:absolute;top:0;left:0;border-radius:0;background:#D4E100;opacity:0;transform:translate3d(var(--x,0px),var(--y,0px),0);animation:yqConfettiFly var(--dur,1200ms) cubic-bezier(.18,.7,.32,1) var(--delay,0ms) forwards;will-change:transform,opacity;backface-visibility:hidden;pointer-events:none}' +
    '.yq-shape-bar{border-radius:0}' +
    '.yq-shape-square{border-radius:0}' +
    '.yq-shape-strip{border-radius:0}' +
    '@keyframes yqConfettiFly{0%{opacity:0;transform:translate3d(var(--x,0px),var(--y,0px),0) rotate(0deg) scale(.55)}6%{opacity:1;transform:translate3d(var(--x,0px),var(--y,0px),0) rotate(calc(var(--rmid,0deg) * .18)) scale(1)}34%{opacity:1;transform:translate3d(var(--mx,0px),var(--my,0px),0) rotate(var(--rmid,0deg)) scale(1)}72%{opacity:.96;transform:translate3d(calc(var(--mx,0px) + var(--sway,0px)),calc(var(--my,0px) + (var(--dy,80vh) * .45)),0) rotate(calc(var(--rot,180deg) * .8)) scale(.96)}92%{opacity:.7}100%{opacity:0;transform:translate3d(var(--dx,0px),var(--dy,80vh),0) rotate(var(--rot,180deg)) scale(.9)}}' +
    '@keyframes yqConfettiFade{0%{opacity:0}20%{opacity:1}70%{opacity:1}100%{opacity:0}}' +
    '.yq-bit-still{animation-name:yqConfettiFade}' +
    '.yq-combo-badge{position:fixed;top:58px;top:calc(58px + env(safe-area-inset-top,0px));right:10px;z-index:121;display:flex;align-items:stretch;background:#D4E100;color:#141416;border:1px solid #141416;border-radius:0;box-shadow:0 10px 24px rgba(20,20,24,.22);opacity:0;pointer-events:none;transform:translate3d(12px,-4px,0);transition:opacity .22s ease,transform .22s ease;font-family:var(--font-display,"Bahnschrift","DIN Alternate","Roboto Condensed","Arial Narrow",sans-serif);line-height:1;text-align:left;letter-spacing:0}' +
    '.yq-combo-badge.show{opacity:1;transform:translate3d(0,0,0);animation:yqComboPop .3s cubic-bezier(.2,.9,.25,1)}' +
    '.yq-combo-badge.out{opacity:0;transform:translate3d(9px,-3px,0)}' +
    '.yq-cb-bar{flex:0 0 4px;width:4px;background:#141416}' +
    '.yq-cb-body{display:block;padding:5px 9px 6px 8px;min-width:0}' +
    '.yq-cb-l1{display:block;font-size:13px;font-weight:800;letter-spacing:.09em;white-space:nowrap;color:#141416}' +
    '.yq-cb-x{font-size:14px;font-weight:800;letter-spacing:0}' +
    '.yq-cb-emoji{position:relative;top:-1px;font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;font-size:11px;font-weight:400;letter-spacing:0;-webkit-font-smoothing:auto}' +
    '.yq-cb-l2{display:block;margin-top:3px;font-size:9px;font-weight:700;letter-spacing:.14em;opacity:.62;white-space:nowrap;color:#141416}' +
    '@keyframes yqComboPop{0%{opacity:0;transform:translate3d(14px,-4px,0) scale(.9)}60%{opacity:1;transform:translate3d(0,0,0) scale(1.035)}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}' +
    '@media (prefers-reduced-motion:reduce){.yq-combo-badge.show{animation:none}.yq-confetti-bit{animation-name:yqConfettiFade;transform:translate3d(var(--x,0px),var(--y,0px),0)}}';

  function injectStyle() {
    if (styleInjected) return;
    try {
      var doc = global.document;
      if (!doc) return;
      if (doc.getElementById('yq-sfx-style')) { styleInjected = true; return; }
      var head = doc.head || doc.documentElement;
      if (!head) return;
      var st = doc.createElement('style');
      st.id = 'yq-sfx-style';
      try { st.type = 'text/css'; } catch (e) {}
      if (st.styleSheet) {
        st.styleSheet.cssText = CSS;
      } else {
        st.appendChild(doc.createTextNode(CSS));
      }
      head.appendChild(st);
      styleInjected = true;
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /* combo badge                                                        */
  /* ------------------------------------------------------------------ */

  function showComboBadge(combo) {
    var n = parseInt(combo, 10);
    if (!isFinite(n) || n < 1) n = 1;
    if (n > 99) n = 99;

    try {
      var doc = global.document;
      if (!doc || !doc.createElement) return;
      var host = doc.body || doc.documentElement;
      if (!host) return;
      injectStyle();

      if (!badgeEl) {
        badgeEl = doc.createElement('div');
        badgeEl.className = 'yq-combo-badge';
        badgeEl.setAttribute('role', 'status');
        badgeEl.setAttribute('aria-live', 'polite');
      }

      var emoji = n >= 5 ? '⚡' : '🔥';
      badgeEl.innerHTML =
        '<span class="yq-cb-bar"></span>' +
        '<span class="yq-cb-body">' +
          '<span class="yq-cb-l1">COMBO <span class="yq-cb-x">×' + n + '</span> ' +
            '<span class="yq-cb-emoji">' + emoji + '</span></span>' +
          '<span class="yq-cb-l2">连对 ×' + n + '</span>' +
        '</span>';
      badgeEl.setAttribute('aria-label', '连对 ×' + n);

      if (badgeFadeTimer) { clearTimeout(badgeFadeTimer); badgeFadeTimer = null; }
      if (badgeRemoveTimer) { clearTimeout(badgeRemoveTimer); badgeRemoveTimer = null; }

      if (badgeEl.parentNode !== host) host.appendChild(badgeEl);

      badgeEl.classList.remove('show');
      badgeEl.classList.remove('out');
      // force a reflow so the pop animation restarts on very fast combos
      void badgeEl.offsetWidth;
      badgeEl.classList.add('show');

      badgeFadeTimer = setTimeout(function () {
        if (!badgeEl) return;
        badgeEl.classList.remove('show');
        badgeEl.classList.add('out');
        badgeRemoveTimer = setTimeout(function () {
          if (badgeEl && badgeEl.parentNode) badgeEl.parentNode.removeChild(badgeEl);
        }, 240);
      }, 1100);
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /* confetti                                                           */
  /* ------------------------------------------------------------------ */

  /* Confetti burst.
     opts: { count, colors, x (0-100 vw launch origin, default 50) }.
     Pure CSS keyframes on transform / opacity only (GPU compositor, zero
     layout work), pointer-events:none layer at z-index 9999, and the layer is
     removed after CONFETTI_LIFETIME so nothing leaks in the DOM. */
  function burstConfetti(opts) {
    try {
      var doc = global.document;
      if (!doc || !doc.createElement) return null;
      var host = doc.body || doc.documentElement;
      if (!host) return null;
      injectStyle();

      opts = opts || {};
      var reduced = reducedMotion();
      var count = opts.count ? clamp(Math.round(opts.count), 4, 96) : 44;
      var colors = (Array.isArray(opts.colors) && opts.colors.length) ? opts.colors : CONFETTI_COLORS;
      var origin = opts.x != null ? clamp(opts.x, 10, 90) : 50;

      // Keep at most three live layers so rapid clears cannot pile up.
      var live = doc.getElementsByClassName('yq-confetti-layer');
      while (live && live.length >= CONFETTI_MAX_LAYERS) {
        var oldest = live[0];
        if (oldest && oldest.parentNode) oldest.parentNode.removeChild(oldest);
        else break;
      }

      // One fragment: a single DOM insertion for the whole burst.
      var layer = doc.createElement('div');
      layer.className = 'yq-confetti-layer';
      layer.setAttribute('aria-hidden', 'true');
      var frag = doc.createDocumentFragment();

      for (var i = 0; i < count; i++) {
        var bit = doc.createElement('span');
        var shape = CONFETTI_SHAPES[i % CONFETTI_SHAPES.length];
        var w = rand(6, 9), h = w;
        if (shape === 'yq-shape-bar') { w = rand(3, 4.5); h = rand(12, 20); }
        else if (shape === 'yq-shape-strip') { w = rand(10, 16); h = rand(3, 4.5); }

        bit.className = 'yq-confetti-bit ' + shape + (reduced ? ' yq-bit-still' : '');

        // Launch from upper-centre, fan out with a little upward kick, then
        // fall with side drift (gravity is baked into the keyframe relief).
        var dir = Math.random() < 0.5 ? -1 : 1;
        var x = origin + rand(-6, 6);
        var y = rand(2, 9);
        var spread = rand(10, 46) * dir;
        var mx = x + spread * 0.5;
        var my = y - rand(4, 16);
        var dx = x + spread * 1.35 + rand(-6, 6);
        var dy = y + rand(62, 104);
        if (dx < 2) dx = 2;
        if (dx > 98) dx = 98;

        var dur = reduced ? rand(700, 1000) : rand(1050, 1500);
        var delay = reduced ? 0 : rand(0, 90);
        var rot = dir * rand(300, 900);
        var sway = rand(-9, 9);

        var s = bit.style;
        s.width = w.toFixed(1) + 'px';
        s.height = h.toFixed(1) + 'px';
        s.backgroundColor = pick(colors);
        s.setProperty('--x', x.toFixed(2) + 'vw');
        s.setProperty('--y', y.toFixed(2) + 'vh');
        s.setProperty('--mx', mx.toFixed(2) + 'vw');
        s.setProperty('--my', my.toFixed(2) + 'vh');
        s.setProperty('--dx', dx.toFixed(2) + 'vw');
        s.setProperty('--dy', dy.toFixed(2) + 'vh');
        s.setProperty('--sway', sway.toFixed(1) + 'px');
        s.setProperty('--rot', rot.toFixed(0) + 'deg');
        s.setProperty('--rmid', (rot * 0.45).toFixed(0) + 'deg');
        s.setProperty('--dur', Math.round(dur + delay) + 'ms');
        s.setProperty('--delay', Math.round(delay) + 'ms');

        frag.appendChild(bit);
      }
      layer.appendChild(frag);
      host.appendChild(layer);

      setTimeout(function () {
        safe(function () {
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        });
      }, CONFETTI_LIFETIME);

      return layer;
    } catch (e) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* export                                                             */
  /* ------------------------------------------------------------------ */

  global.YQ_SFX = {
    isEnabled: isEnabled,
    isOn: isEnabled,
    setEnabled: setEnabled,
    toggle: toggle,
    tap: tap,
    flick: flick,
    stroke: stroke,
    correct: correct,
    wrong: wrong,
    combo: combo,
    victory: victory,
    // Duolingo-style stage clear: C5-E5-G5-B5-C6 arpeggio + celebration burst.
    stageClear: stageClear,
    // Roadmap node unlock: G5 -> D6 pop + luminous fifth.
    nodeLink: nodeLink,
    clear: victory,
    fanfare: victory,
    confetti: burstConfetti,
    burstConfetti: burstConfetti,
    showComboBadge: showComboBadge,
    unlock: function () { safe(function () { ensureAudio(); resumeCtx(); }); }
  };

  installUnlock();
})(window);