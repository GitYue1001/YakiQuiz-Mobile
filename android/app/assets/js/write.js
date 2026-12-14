/* YakiQuiz — 手写练习（屏幕下半区写字，上半区看题） */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var D = global.YQ_DATA;
  var state = YQ.state;

  var s = null;          // session
  var canvas = null;
  var ctx = null;
  var cssSize = { w: 0, h: 0 };

  function keyOf(type, kana) { return type + ':' + kana; }

  function buildSession(opts) {
    var type = opts.type || 'hira';
    var group = opts.group || 'seion';
    var mode = opts.mode || 'copy';
    var count = opts.count || 10;
    var pool = D.kanaList(type, group).filter(function (k) { return k.k; });
    if (!pool.length) pool = D.kanaList(type).filter(function (k) { return k.k; });
    var items = YQ.sample(pool, Math.min(count, pool.length)).map(function (k) {
      return { kana: k.k, romaji: k.r, group: k.groupName };
    });
    return { type: type, group: group, mode: mode, items: items, i: 0, strokes: [], showRef: false, phase: 'write', results: [] };
  }

  // ---------------- drawing ----------------
  function setupCanvas() {
    canvas = document.getElementById('pad');
    if (!canvas) return false;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    var dpr = Math.min(global.devicePixelRatio || 1, 3);
    cssSize = { w: rect.width, h: rect.height };
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    redraw();
    return true;
  }

  function gridPath(w, h, colors) {
    ctx.save();
    var pad = 10;
    var size = Math.min(w, h) - pad * 2;
    var x0 = (w - size) / 2;
    var y0 = (h - size) / 2;
    // 外框
    ctx.strokeStyle = colors.padGridOuter;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);
    ctx.strokeRect(x0, y0, size, size);
    // 虚线：十字 + 对角线（米字格）
    ctx.strokeStyle = colors.padGridInner;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(x0 + size / 2, y0); ctx.lineTo(x0 + size / 2, y0 + size);
    ctx.moveTo(x0, y0 + size / 2); ctx.lineTo(x0 + size, y0 + size / 2);
    ctx.moveTo(x0, y0); ctx.lineTo(x0 + size, y0 + size);
    ctx.moveTo(x0 + size, y0); ctx.lineTo(x0, y0 + size);
    ctx.stroke();
    ctx.restore();
  }

  function drawReference(w, h, colors) {
    if (!s || !s.showRef) return;
    var kana = s.items[s.i].kana;
    var size = Math.min(w, h) * 0.62;
    if (kana.length > 1) size *= 0.78;
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = colors.padRef;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + size + 'px "Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP",sans-serif';
    ctx.fillText(kana, w / 2, h / 2 + size * 0.04);
    ctx.restore();
  }

  function redraw() {
    if (!ctx || !canvas.isConnected) return;
    var w = cssSize.w, h = cssSize.h;
    ctx.clearRect(0, 0, w, h);
    var colors = YQ.themeColors();
    gridPath(w, h, colors);
    drawReference(w, h, colors);
    ctx.strokeStyle = colors.padStroke;
    ctx.lineWidth = 7;
    ctx.setLineDash([]);
    (s ? s.strokes : []).forEach(function (stroke) {
      if (stroke.length < 1) return;
      ctx.beginPath();
      if (stroke.length === 1) {
        ctx.arc(stroke[0].x, stroke[0].y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = colors.padStroke;
        ctx.fill();
        return;
      }
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (var i = 1; i < stroke.length - 1; i++) {
        var mx = (stroke[i].x + stroke[i + 1].x) / 2;
        var my = (stroke[i].y + stroke[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, mx, my);
      }
      var lastP = stroke[stroke.length - 1];
      ctx.lineTo(lastP.x, lastP.y);
      ctx.stroke();
    });
  }

  function pointerPos(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function bindPad() {
    if (!canvas) return;
    var drawing = false;

    function down(e) {
      if (!s || s.phase !== 'write') return;
      e.preventDefault();
      drawing = true;
      s.strokes.push([pointerPos(e)]);
      redraw();
      YQ.haptic(6);
    }
    function move(e) {
      if (!drawing || !s || s.phase !== 'write') return;
      e.preventDefault();
      var stroke = s.strokes[s.strokes.length - 1];
      if (!stroke) return;
      var p = pointerPos(e);
      var prev = stroke[stroke.length - 1];
      if (Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) < 1.2) return;
      stroke.push(p);
      redraw();
    }
    function up(e) {
      if (!drawing) return;
      drawing = false;
      if (e && e.preventDefault) e.preventDefault();
    }

    canvas.addEventListener('pointerdown', down, { passive: false });
    global.addEventListener('pointermove', move, { passive: false });
    global.addEventListener('pointerup', up);
    global.addEventListener('pointercancel', up);

    var resizeTimer = null;
    global.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (document.getElementById('pad')) setupCanvas();
      }, 150);
    });

    // 触屏兜底（老 WebView 可能没有 pointer events）
    if (!global.PointerEvent) {
      canvas.addEventListener('touchstart', function (e) {
        var t = e.touches[0]; if (!t) return;
        down({ preventDefault: function () { e.preventDefault(); }, clientX: t.clientX, clientY: t.clientY });
      }, { passive: false });
      canvas.addEventListener('touchmove', function (e) {
        var t = e.touches[0]; if (!t) return;
        move({ preventDefault: function () { e.preventDefault(); }, clientX: t.clientX, clientY: t.clientY });
      }, { passive: false });
      canvas.addEventListener('touchend', function (e) { up(e); }, { passive: false });
    }
  }

  // ---------------- screen ----------------
  function render() {
    if (!s || !s.items.length) {
      return { html: '<div class="pad"><div class="card">开始一次手写练习吧。<button class="btn primary wide" data-act="goto" data-to="/learn">去五十音</button></div></div>' };
    }
    var item = s.items[s.i];
    var total = s.items.length;
    var pct = Math.round((s.i / total) * 100);
    var prompt = s.mode === 'copy' ? item.kana : '？';
    var selfCheck = s.phase === 'check';

    var html =
      '<div class="quiz-top">' +
        '<div class="quiz-head">' +
          '<div class="quiz-count"><b>' + (s.i + 1) + '</b> / ' + total + '</div>' +
          '<div class="quiz-title">手写 · ' + (s.mode === 'copy' ? '临摹' : '默写') + '</div>' +
          '<button class="quiz-exit" data-act="writeExit">退出</button>' +
        '</div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="write-lab-row"><button type="button" class="write-lab-link" data-act="goto" data-to="/lab">🎙️ 自写词朗读 →</button></div>' +
      '</div>' +

      '<div class="write-top">' +
        '<div class="wp-card">' +
          '<div class="wp-kana' + (selfCheck ? ' dim' : '') + '">' + YQ.esc(prompt) + '</div>' +
          '<div class="wp-romaji">' + YQ.esc(item.romaji) + '</div>' +
          '<button type="button" class="wp-speak" data-act="speak" data-ja="1" data-kana="1" aria-label="朗读假名" data-text="' + YQ.esc(item.kana) + '">' + YQ.speakerIcon() + '</button>' +
        '</div>' +
        '<div class="wp-tip">' + (s.mode === 'copy' ? '照着上面的假名，在下格里写一遍' : '看罗马字，凭记忆写出来') + '</div>' +
      '</div>' +

      '<div class="write-pad">' +
        '<canvas id="pad"></canvas>' +
        '<div class="pad-tools">' +
          '<button class="pad-tool' + (s.showRef ? ' on' : '') + '" data-act="writeRef">描红</button>' +
          '<button class="pad-tool" data-act="writeUndo">撤销</button>' +
          '<button class="pad-tool" data-act="writeClear">清空</button>' +
        '</div>' +
      '</div>' +

      '<div class="write-foot">' +
        (selfCheck
          ? '<div class="self-check">' +
              '<span>对照一下，写对了吗？</span>' +
              '<div class="sc-btns">' +
                '<button class="btn ghost" data-act="writeRetry">再写一遍</button>' +
                '<button class="btn primary" data-act="writeOk">写对了</button>' +
              '</div>' +
            '</div>'
          : '<button class="btn primary wide" data-act="writeDone">写好了</button>') +
      '</div>';

    return {
      html: html,
      immersive: true,
      writing: true,
      after: function () {
        if (setupCanvas()) bindPad();
        if (selfCheck) { s.showRef = true; redraw(); }
      }
    };
  }

  // ---------------- actions ----------------
  YQ.action('startWrite', function (el) {
    var type = el.getAttribute('data-type') || state.settings.kanaType || 'hira';
    var group = el.getAttribute('data-group') || state.settings.kanaGroup || 'seion';
    var mode = el.getAttribute('data-mode') || 'copy';
    YQ.closeSheet();
    s = buildSession({ type: type, group: group, mode: mode, count: 10 });
    YQ.go('/write');
  });

  YQ.action('writePickMode', function () {
    var type = state.settings.kanaType || 'hira';
    var group = state.settings.kanaGroup || 'seion';
    YQ.sheet(
      '<div class="sheet-title">手写练习</div>' +
      '<div class="muted tiny">每次 10 个字，写在下方米字格里</div>' +
      '<button class="sheet-opt" data-act="startWrite" data-mode="copy" data-type="' + type + '" data-group="' + group + '"><b>临摹</b><span>上面显示假名，照着写</span></button>' +
      '<button class="sheet-opt" data-act="startWrite" data-mode="recall" data-type="' + type + '" data-group="' + group + '"><b>默写</b><span>只给罗马字，凭记忆写，写完再对照</span></button>',
      { tall: true }
    );
  });

  /** 从假名详情页直接练一个字 */
  YQ.action('writeFromKana', function (el) {
    var type = state.settings.kanaType || 'hira';
    var kana = el.getAttribute('data-k');
    var romaji = el.getAttribute('data-r') || '';
    YQ.closeSheet();
    s = {
      type: type, group: 'seion', mode: 'copy',
      items: [{ kana: kana, romaji: romaji, group: '' }],
      i: 0, strokes: [], showRef: false, phase: 'write', results: []
    };
    YQ.go('/write');
  });

  YQ.action('writeExit', function () {
    YQ.confirm('退出练习？', '当前这次书写不会记录。', '退出').then(function (ok) {
      if (!ok) return;
      s = null;
      YQ.back('/learn');
    });
  });

  YQ.action('writeUndo', function () {
    if (!s || s.phase !== 'write') return;
    s.strokes.pop();
    redraw();
  });

  YQ.action('writeClear', function () {
    if (!s || s.phase !== 'write') return;
    s.strokes = [];
    redraw();
  });

  YQ.action('writeRef', function () {
    if (!s) return;
    s.showRef = !s.showRef;
    var btn = document.querySelector('[data-act="writeRef"]');
    if (btn) btn.classList.toggle('on', s.showRef);
    redraw();
  });

  YQ.action('writeDone', function () {
    if (!s) return;
    if (!s.strokes.length) { YQ.toast('先写一个字吧'); return; }
    s.phase = 'check';
    s.showRef = true;
    YQ.render();
  });

  YQ.action('writeRetry', function () {
    if (!s) return;
    s.phase = 'write';
    s.showRef = false;
    s.strokes = [];
    YQ.render();
  });

  YQ.action('writeOk', function () {
    if (!s) return;
    var item = s.items[s.i];
    var curChar = item && item.kana ? String(item.kana) : '';
    var key = keyOf(s.type, item.kana);
    var rec = state.kana.written[key] || { n: 0, ok: 0 };
    rec.n += 1;
    rec.ok += 1;
    rec.at = Date.now();
    state.kana.written[key] = rec;
    YQ.recordStudy(0, 0); // Self-checked handwriting is activity, not a graded answer.
    YQ.save();
    // Instant accumulation feedback: the character was handwritten correctly.
    if (YQ.Progress && typeof YQ.Progress.pulseGain === 'function') {
      try { YQ.Progress.pulseGain('kanji', { char: curChar }); } catch (e) { /* optional API */ }
    }
    advance();
  });

  function advance() {
    s.results.push(true);
    s.phase = 'write';
    s.showRef = false;
    s.strokes = [];
    if (s.i >= s.items.length - 1) {
      var total = s.items.length;
      s = null;
      YQ.toast('手写练习完成 🎉', 1600);
      setTimeout(function () { YQ.back('/learn'); }, 400);
      return;
    }
    s.i += 1;
    YQ.render();
  }

  global.YQ_WRITE = {
    session: function () { return s; },
    start: function (opts) { s = buildSession(opts || {}); YQ.go('/write'); },
    render: render,
    redraw: redraw
  };

  YQ.route('/write', render);
})(window);
