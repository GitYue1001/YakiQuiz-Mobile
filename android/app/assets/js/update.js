(function (global) {
  'use strict';

  var YQ = global.YQ;
  var releases = 'https://github.com/Rensama808/YakiQuiz-Mobile/releases';
  var message = '';
  var download = '';
  var pending = null;
  var requestId = Date.now();

  function version(value) {
    if (typeof value !== 'string') return null;
    var match = /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(value || '');
    return match ? match.slice(1).map(Number) : null;
  }

  function isNewer(next, current) {
    for (var i = 0; i < current.length; i++) {
      if (next[i] !== current[i]) return next[i] > current[i];
    }
    return false;
  }

  function render() {
    if (YQ.current().name === '/settings') YQ.render();
  }

  function report(text, url) {
    if (pending) global.clearTimeout(pending.timer);
    pending = null;
    message = text;
    download = url || '';
    render();
  }

  function iosBridge() {
    return global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.yqBridge;
  }

  function check() {
    if (pending) return;
    var bridge = iosBridge();
    var platform = bridge ? 'iOS' : 'Android';
    var id = ++requestId;
    pending = { id: String(id), platform: platform, timer: global.setTimeout(function () {
      report('检查超时，请检查网络后重试。', releases);
    }, 16000) };
    message = '正在检查更新…';
    download = '';
    try {
      if (bridge) bridge.postMessage({ act: 'checkRelease', id: String(id) });
      else if (global.Android && global.Android.checkRelease) global.Android.checkRelease(String(id));
      else {
        report('可以在 GitHub 查看最新发布。', releases);
        return;
      }
    } catch (err) {
      report('无法检查更新，请稍后重试。', releases);
      return;
    }
    render();
  }

  function receive(id, currentTag, status, payload) {
    if (!pending || pending.id !== id) return;
    if (status === 403 || status === 429) {
      report('GitHub 暂时限制了请求，请稍后重试。', releases);
      return;
    }
    if (status !== 200) {
      report(status === 404 ? 'GitHub 暂无正式发布。' : '无法读取发布信息，请检查网络后重试。', releases);
      return;
    }
    var release;
    try { release = JSON.parse(payload); } catch (err) { /* handled below */ }
    var current = version(currentTag);
    var next = release && version(release.tag_name);
    if (!current || !next || release.draft !== false || release.prerelease !== false) {
      report('无法识别正式版本，请在 GitHub 查看。', releases);
      return;
    }
    if (current[0] === 0 && next[0] !== 0) {
      report('发布页显示的是其他版本系列，请勿降级安装。', releases);
      return;
    }
    if (!isNewer(next, current)) {
      report('当前已是最新版（' + current.join('.') + '）。');
      return;
    }
    var label = next.join('.');
    var platform = pending.platform;
    var file = 'YakiQuiz-' + platform + '-' + label + (platform === 'iOS' ? '.ipa' : '.apk');
    var expected = releases + '/download/' + release.tag_name + '/' + file;
    var assets = Array.isArray(release.assets) ? release.assets : [];
    var ready = assets.some(function (asset) {
      return asset && asset.name === file && asset.state === 'uploaded' && asset.browser_download_url === expected;
    });
    if (!ready) {
      report('发现 ' + label + '，' + platform + ' 安装包尚未发布。', releases);
      return;
    }
    if (platform === 'Android' && global.Android && global.Android.downloadRelease) {
      try {
        if (global.Android.downloadRelease(release.tag_name)) {
          report('已请求下载 ' + label + '。下载完成后请在系统下载记录中打开并确认安装。', releases);
          return;
        }
      } catch (ignore) {}
    }
    report('发现 ' + label + (platform === 'iOS' ? '。下载 IPA 后需重新签名安装。' : '。下载 APK 后按系统提示安装。'), expected);
  }

  function openDownload() {
    if (!download) return;
    var bridge = iosBridge();
    if (bridge) bridge.postMessage({ act: 'openRelease', url: download });
    else if (global.Android && global.Android.openRelease) global.Android.openRelease(download);
    else global.open(download, '_blank', 'noopener,noreferrer');
  }

  YQ.action('checkAppUpdate', check);
  YQ.action('openAppUpdate', openDownload);
  YQ.Update = {
    check: check,
    receive: receive,
    panelHtml: function () {
      return '<section class="card"><div class="card-title">软件更新</div>' +
        '<button type="button" class="btn ghost wide" data-act="checkAppUpdate"' + (pending ? ' disabled' : '') + '>' + (iosBridge() ? '检查更新' : '检查并下载新版 APK') + '</button>' +
        '<div class="muted tiny" role="status">' + YQ.esc(message) + '</div>' +
        (download ? '<button type="button" class="btn primary wide" data-act="openAppUpdate">' +
          (download === releases ? '查看发布页' : '打开下载') + '</button>' : '') + '</section>';
    }
  };
})(window);
