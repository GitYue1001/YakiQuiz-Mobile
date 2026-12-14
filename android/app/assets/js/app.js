/* YakiQuiz Android — bootstrap: loads data bundles, starts the router, wires the Android back button */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var DATA = [
    'data/kana.js',
    'data/kana_aid.js',
    'data/kana_strokes.js',
    'data/kana_audio.js',
    'data/lessons.js',
    'data/vocab.js',
    'data/kanji.js',
    'data/grammars.js',
    'data/questions.js',
    'data/stats.js', 'atlas/sound.js', 'atlas/library.js'
  ];
  var CODE = ['js/data.js', 'js/srs.js', 'js/progress.js', 'js/knowledge.js', 'js/coach.js', 'js/recall.js', 'js/backup.js', 'js/guide.js', 'js/lab.js', 'js/sfx.js', 'js/flick.js', 'js/quiz.js', 'js/write.js', 'js/kana_trace.js', 'js/kana_drills.js', 'js/word_drills.js', 'js/pitch.js', 'js/journey.js', 'js/atlas.js', 'js/word_plan.js', 'js/foundation_data.js', 'js/foundation.js', 'js/guided.js', 'js/personal.js', 'js/checkin.js', 'js/mission.js', 'js/screens.js'];
  var ALL = DATA.concat(CODE);

  var loaded = 0;
  var barEl = document.getElementById('splash-bar');
  var textEl = document.getElementById('splash-text');

  function progress(label) {
    var pct = Math.round((loaded / ALL.length) * 100);
    if (barEl) barEl.style.width = Math.max(6, pct) + '%';
    if (textEl && label) textEl.textContent = label;
  }

  function loadScript(src, onload, onerror) {
    var s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = onload;
    s.onerror = function () { onerror(src); };
    document.head.appendChild(s);
  }

  function loadAll(list, index, done) {
    if (index >= list.length) { done(); return; }
    var src = list[index];
    progress('正在加载 ' + Math.min(index + 1, DATA.length) + ' / ' + DATA.length + ' 个数据包');
    loadScript(src, function () {
      loaded++;
      loadAll(list, index + 1, done);
    }, function (bad) {
      if (bad.indexOf('atlas/')===0) { loaded++; loadAll(list,index+1,done); return; }
      if (textEl) {
        textEl.innerHTML = '加载失败：' + bad + '<br>请关闭应用后重新打开';
      }
      if (global.console) console.error('failed to load', bad);
    });
  }

  function boot() {
    progress('准备就绪');
    YQ.render();
    window.addEventListener('hashchange', function () {
      YQ.stopSpeak();
      YQ.closeSheet();
      if (global.YQ_GUIDE && global.YQ_GUIDE.isOpen()) global.YQ_GUIDE.close(false);
      YQ.render();
    });
    document.body.classList.add('ready');
    setTimeout(function () { document.body.classList.add('loaded'); }, 400);
    if (YQ.bridge && YQ.bridge.hasCrashLog && YQ.bridge.hasCrashLog()) {
      setTimeout(function () {
        YQ.toast('检测到上次异常退出，可在「设置 → 诊断日志」一键导出', 3800);
      }, 900);
    }
  }

  // Android back button: return true when handled, false to exit cleanly to system desktop
  global.__onBack = function () {
    // 1. Always close top-most overlays / modals / drawers first
    var clearOv = document.getElementById('cp-clear-overlay');
    if (clearOv) {
      var cBtn = clearOv.querySelector('[data-act="cpClearDismiss"], .cp-cl-x');
      if (cBtn) cBtn.click();
      else if (clearOv.parentNode) clearOv.parentNode.removeChild(clearOv);
      return true;
    }
    var sbModal = document.getElementById('sb-gallery-modal');
    if (sbModal) {
      var sbClose = sbModal.querySelector('[data-sb-close]');
      if (sbClose) sbClose.click();
      else if (sbModal.parentNode) sbModal.parentNode.removeChild(sbModal);
      return true;
    }
    var progModal = document.getElementById('yq-progress-modal');
    if (progModal) {
      var pClose = progModal.querySelector('[data-close], .yq-pm-close, button');
      if (pClose) pClose.click();
      else if (progModal.parentNode) progModal.parentNode.removeChild(progModal);
      return true;
    }
    if (global.YQ_GUIDE && global.YQ_GUIDE.isOpen()) { global.YQ_GUIDE.close(true); return true; }
    if (YQ.isDrawerOpen && YQ.isDrawerOpen()) { YQ.closeDrawer(); return true; }
    if (YQ.isSheetOpen && YQ.isSheetOpen()) { YQ.closeSheet(); return true; }
    var modal = document.getElementById('modal-mask');
    if (modal && modal.classList.contains('open')) {
      var cancel = modal.querySelector('[data-modal="0"]');
      if (cancel) cancel.click();
      return true;
    }
    if (YQ.stopSpeak) YQ.stopSpeak();
    var name = YQ.current().name;
    // 2. Root home tab -> exit cleanly to Android desktop (NEVER ping-pong!)
    if (name === '/home') {
      return false;
    }
    // 3. Other bottom root tabs -> single jump cleanly back to /home
    if (name === '/explore' || name === '/growth' || name === '/me') {
      YQ.go('/home', true);
      return true;
    }
    // 4. Active drills / quizzes -> use their clean exit hooks (which cancel unfinished campaign nodes)
    if (name === '/quiz') {
      var exit = document.querySelector('[data-act="quizExit"]');
      if (exit) exit.click();
      else { if (YQ.cancelCampaignNode) YQ.cancelCampaignNode(); YQ.back('/home'); }
      return true;
    }
    if (name === '/write') {
      var wExit = document.querySelector('[data-act="writeExit"]');
      if (wExit) wExit.click();
      else YQ.back('/home');
      return true;
    }
    if (name === '/flash') {
      var fExit = document.querySelector('[data-act="flashExit"]');
      if (fExit) fExit.click();
      else YQ.back('/lookup');
      return true;
    }
    if (name === '/result') {
      var rExit = document.querySelector('[data-act="resultHome"]');
      if (rExit) rExit.click();
      else YQ.go('/home', true);
      return true;
    }
    if (name === '/kana-drill') {
      var kdExit = document.querySelector('[data-act="kdExit"], [data-act="kanaDrillExit"], [data-drill-exit="kana"]');
      if (kdExit) kdExit.click();
      else { if (YQ.cancelCampaignNode) YQ.cancelCampaignNode(); YQ.back('/home'); }
      return true;
    }
    if (name === '/word-drill') {
      var wdDrillExit = document.querySelector('[data-act="wdBack"], [data-act="wordDrillExit"], [data-drill-exit="word"]');
      if (wdDrillExit) wdDrillExit.click();
      else { if (YQ.cancelCampaignNode) YQ.cancelCampaignNode(); YQ.back('/home'); }
      return true;
    }
    if (name === '/flick-drill') {
      var flickExit = document.querySelector('[data-act="flickExit"], [data-fk-act="back"]');
      if (flickExit) flickExit.click();
      else { if (YQ.cancelCampaignNode) YQ.cancelCampaignNode(); YQ.back('/home'); }
      return true;
    }
    if (YQ.canBack && YQ.canBack()) { YQ.back('/home'); return true; }
    YQ.go('/home', true);
    return true;
  };

  global.__ttsReady = function () {
    // 系统日语语音可用；这里只做标记，发音按钮随时可以点
    document.documentElement.setAttribute('data-tts', 'ready');
  };

  global.__onNativeTtsDone = YQ.onNativeTtsDone;
  global.__onTtsTimings = YQ.onTtsTimings;
  global.__onSystemThemeChanged = YQ.onSystemThemeChanged;
  if (YQ.bridge && YQ.bridge.ttsAvailable && YQ.bridge.ttsAvailable()) global.__ttsReady();
  loadAll(ALL, 0, boot);
})(window);
