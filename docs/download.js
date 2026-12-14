'use strict';
const repo = 'Rensama808/YakiQuiz-Mobile';
const api = `https://api.github.com/repos/${repo}/releases`;
const releaseUrl = `https://github.com/${repo}/releases`;
const platforms = { Android: 'apk', iOS: 'ipa' };
const official = r => r && r.draft === false && r.prerelease === false;

function packages(release) {
  if (!official(release)) return [];
  if (!Array.isArray(release.assets)) throw new Error('Missing assets');
  return release.assets.filter(a => a.state === 'uploaded' && /\.(apk|ipa)$/i.test(a.name));
}
async function totals(read) {
  const counts = {apk: 0, ipa: 0}, seen = new Set();
  for (let page = 1; page <= 50; ++page) {
    const list = await read(`?per_page=100&page=${page}`);
    if (!Array.isArray(list)) throw new Error('Missing releases');
    for (const release of list) {
      for (const a of packages(release)) {
        if (!Number.isSafeInteger(a.id) || !Number.isSafeInteger(a.download_count) || a.download_count < 0) throw new Error('Bad count');
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        counts[a.name.slice(-3).toLowerCase()] += a.download_count;
      }
    }
    if (list.length < 100) return { ...counts, empty: !seen.size };
  }
  throw new Error('Incomplete release list');
}
function latestLinks(release) {
  const tag = release.tag_name;
  if (!official(release) || !/^v?\d+\.\d+\.\d+$/.test(tag)) return [];
  const links = [];
  for (const [os, ext] of Object.entries(platforms)) {
    const name = `YakiQuiz-${os}-${tag.replace(/^v/, '')}.${ext}`;
    const url = `${releaseUrl}/download/${tag}/${name}`;
    if (packages(release).some(a => a.name === name && a.browser_download_url === url)) links.push({os, url, ext});
  }
  return links;
}
async function read(suffix) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 12000);
  try {
    const response = await fetch(api + suffix, {signal: control.signal, credentials: 'omit'});
    if (!response.ok) throw new Error(`GitHub ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}
async function load() {
  const at = id => document.getElementById(id), retry = at('retry');
  const format = n => n.toLocaleString('zh-CN');
  retry.hidden = true;
  at('status').textContent = '正在读取 GitHub…';
  at('split').textContent = ''; at('total').textContent = '—';
  const [history, latest] = await Promise.allSettled([totals(read), read('/latest')]);
  const messages = [];
  if (history.status === 'fulfilled') {
    const {apk, ipa, empty} = history.value;
    at('total').textContent = format(apk + ipa);
    at('split').textContent = `Android ${format(apk)} · iOS ${format(ipa)}`;
    if (empty) messages.push('暂无正式版安装包');
  } else { messages.push('暂时无法读取下载次数'); retry.hidden = false; }
  const links = latest.status === 'fulfilled' ? latestLinks(latest.value) : [];
  if (links.length) {
    at('links').replaceChildren(...links.map(({os,url,ext}) => {
      const a = document.createElement('a'); a.href = url; a.textContent = `${os} · ${ext.toUpperCase()} ↓`; return a;
    }));
    at('version').textContent = `${latest.value.tag_name} ｜ Android 8+ · arm64 / iOS 14+ · IPA 需自行签名`;
  } else { messages.push('请在 GitHub 查看最新版本'); retry.hidden = false; }
  at('status').textContent = messages.join('。');
}
if (typeof document !== 'undefined') {
  document.getElementById('retry').onclick = load;
  load();
} else { module.exports = {totals, latestLinks}; }
