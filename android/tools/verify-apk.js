// Verifies the signed APK's assets, native runtime, VOICEVOX model, DEX and manifest.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const APK = process.argv[2] || path.join(__dirname, '..', 'dist', 'YakiQuiz-Android-0.2.0.apk');
const AAPT = process.env.AAPT || path.join(process.env.ANDROID_TOOLS_DIR || path.join(require('os').homedir(), 'YakiBuild', 'tools'), 'buildtools_raw', 'android-14', 'aapt.exe');
const ASSETS_DIR = path.join(__dirname, '..', 'app', 'assets');
const JNI_DIR = path.join(__dirname, '..', 'app', 'jniLibs');

let failures = 0;
function ok(msg) { console.log('  ok   ' + msg); }
function bad(msg) { console.log('  FAIL ' + msg); failures++; }

const buf = fs.readFileSync(APK);

// --- parse zip central directory ---
let eocd = -1;
for (let i = buf.length - 22; i >= 0; i--) {
  if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 5 && buf[i + 3] === 6) { eocd = i; break; }
}
if (eocd < 0) throw new Error('APK ZIP directory missing');
const count = buf.readUInt16LE(eocd + 10);
let p = buf.readUInt32LE(eocd + 16);
const entries = {};
for (let k = 0; k < count; k++) {
  if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Invalid central directory entry');
  const method = buf.readUInt16LE(p + 10);
  const csize = buf.readUInt32LE(p + 20);
  const usize = buf.readUInt32LE(p + 24);
  const nl = buf.readUInt16LE(p + 28);
  const el = buf.readUInt16LE(p + 30);
  const cl = buf.readUInt16LE(p + 32);
  const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
  entries[name] = { method, csize, usize, offset: buf.readUInt32LE(p + 42) };
  p += 46 + nl + el + cl;
}

console.log('APK entries:', count);
console.log('\n[1] resources.arsc must be stored (uncompressed)');
const arsc = Object.keys(entries).find(n => n.endsWith('resources.arsc'));
if (arsc && entries[arsc].method === 0) ok('resources.arsc stored');
else bad('resources.arsc compressed or missing: ' + JSON.stringify(entries[arsc]));

console.log('\n[2] asset paths use forward slashes only');
const assetNames = Object.keys(entries).filter(n => n.startsWith('assets/'));
const withBackslash = Object.keys(entries).filter(n => n.includes('\\'));
if (!withBackslash.length) ok(assetNames.length + ' asset entries clean');
else bad('backslash in: ' + withBackslash.join(', '));

console.log('\n[3] every referenced file exists inside the APK');
const refs = new Set();
function addRef(pth) {
  if (!pth || /^(https?:|data:|#)/.test(pth)) return;
  refs.add(pth.replace(/^\.\//, ''));
}
const html = fs.readFileSync(path.join(ASSETS_DIR, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) addRef(m[1]);
const appJs = fs.readFileSync(path.join(ASSETS_DIR, 'js', 'app.js'), 'utf8');
for (const m of appJs.matchAll(/'((?:data|js|css)\/[\w.\-]+\.(?:js|css|json))'/g)) addRef(m[1]);
const css = fs.readFileSync(path.join(ASSETS_DIR, 'css', 'app.css'), 'utf8');
for (const m of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
  const raw = m[1];
  if (!raw || /^(https?:|data:|#)/.test(raw)) continue;
  addRef(path.posix.normalize(path.posix.join('css', raw)));
}
let missing = 0;
for (const r of refs) {
  if (!entries['assets/' + r]) { bad('missing asset: assets/' + r); missing++; }
}
if (!missing) ok(refs.size + ' references resolved');

console.log('\n[3b] v2.0 data and code assets');
for (const name of ['assets/data/kanji.js', 'assets/js/srs.js', 'assets/js/guide.js', 'assets/js/lab.js']) {
  const entry = entries[name];
  if (entry && entry.usize > 0) ok(name + ' (' + entry.usize + ' bytes)');
  else bad('missing or empty ' + name);
}

function unpack(name) {
  const entry = entries[name];
  if (!entry) return null;
  const p = entry.offset;
  if (buf.readUInt32LE(p) !== 0x04034b50) throw new Error('Invalid local ZIP header for ' + name);
  const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const packed = buf.subarray(start, start + entry.csize);
  const data = entry.method === 0 ? packed : zlib.inflateRawSync(packed);
  if (data.length !== entry.usize) throw new Error('ZIP size mismatch for ' + name);
  return data;
}

console.log('\n[4] VOICEVOX Core 0.17.1 + Dual-VVM (n0.vvm Nemo 女声1-6 / 男声1-3 + 0.vvm 四国めたん / ずんだもん / 春日部つむぎ / 雨晴はう)');
const bigAssets = [
  { apk: 'assets/tts/n0.vvm', src: path.join(ASSETS_DIR, 'tts', 'n0.vvm'), min: 65 * 1024 * 1024 },
  { apk: 'assets/tts/0.vvm', src: path.join(ASSETS_DIR, 'tts', '0.vvm'), min: 50 * 1024 * 1024 },
  { apk: 'assets/tts/open_jtalk_dic.zip', src: path.join(ASSETS_DIR, 'tts', 'open_jtalk_dic.zip'), min: 15 * 1024 * 1024 }
];
for (const asset of bigAssets) {
  const entry = entries[asset.apk];
  if (!entry) { bad('missing ' + asset.apk); continue; }
  const sourceSize = fs.statSync(asset.src).size;
  if (entry.usize === sourceSize && entry.usize > asset.min) {
    ok(asset.apk + ' (' + (entry.usize / 1048576).toFixed(2) + ' MB, ' +
      (entry.method === 0 ? 'stored' : 'deflated') + ')');
  } else {
    bad(asset.apk + ' size mismatch: apk=' + entry.usize + ' source=' + sourceSize +
      ' min=' + asset.min);
  }
}
const dict = entries['assets/tts/open_jtalk_dic.zip'] ? unpack('assets/tts/open_jtalk_dic.zip') : null;
if (dict && dict[0] === 0x50 && dict[1] === 0x4b) ok('open_jtalk_dic.zip is a valid ZIP archive');
else bad('open_jtalk_dic.zip is not a ZIP archive');

// A .vvm is itself a ZIP holding manifest.json + metas.json + vv-bin models. Reading
// them from inside the APK proves the bundled models really are the two VVMs the Java
// hot-swap loader asks for, in the format voicevox_core 0.17.1 understands.
function zipIndex(data) {
  let dir = -1;
  for (let i = data.length - 22; i >= 0; i--) {
    if (data[i] === 0x50 && data[i + 1] === 0x4b && data[i + 2] === 5 && data[i + 3] === 6) {
      dir = i;
      break;
    }
  }
  if (dir < 0) return null;
  const total = data.readUInt16LE(dir + 10);
  let p = data.readUInt32LE(dir + 16);
  const index = {};
  for (let k = 0; k < total; k++) {
    if (data.readUInt32LE(p) !== 0x02014b50) return null;
    const method = data.readUInt16LE(p + 10);
    const csize = data.readUInt32LE(p + 20);
    const usize = data.readUInt32LE(p + 24);
    const nl = data.readUInt16LE(p + 28);
    const el = data.readUInt16LE(p + 30);
    const cl = data.readUInt16LE(p + 32);
    const name = data.slice(p + 46, p + 46 + nl).toString('utf8');
    index[name] = { method, csize, usize, offset: data.readUInt32LE(p + 42) };
    p += 46 + nl + el + cl;
  }
  return index;
}

function zipRead(data, index, name) {
  const entry = index[name];
  if (!entry) return null;
  const start = entry.offset + 30 + data.readUInt16LE(entry.offset + 26) +
    data.readUInt16LE(entry.offset + 28);
  const packed = data.subarray(start, start + entry.csize);
  return entry.method === 0 ? Buffer.from(packed) : zlib.inflateRawSync(packed);
}

// v4.2.0 Dual-VVM: BOTH models must ship in the APK. The Java loader unpacks only the
// VVM carrying the active style (default 10005 = Nemo 女声1) and hot-swaps between them,
// so each model's manifest + metas must map every curated style it is asked to serve.
function verifyVvm(apkName, label, expectedStyles, primaryStyle) {
  const vvm = entries[apkName] ? unpack(apkName) : null;
  const vvmIndex = vvm ? zipIndex(vvm) : null;
  if (!vvmIndex) {
    bad(label + ' is not a ZIP archive');
    return;
  }
  ok(label + ' is a valid ZIP archive (' + Object.keys(vvmIndex).length + ' entries)');
  let manifest = null;
  try {
    manifest = JSON.parse(zipRead(vvm, vvmIndex, 'manifest.json').toString('utf8'));
  } catch (err) {
    bad(label + ' manifest.json unreadable: ' + err.message);
  }
  if (!manifest) return;
  if (manifest.vvm_format_version === 2) ok(label + ' vvm_format_version 2 (voicevox_core 0.17.1)');
  else bad(label + ' vvm_format_version ' + manifest.vvm_format_version + ', expected 2');
  const voiceIds = (manifest.streaming_talk &&
    manifest.streaming_talk.style_id_to_inner_voice_id) || {};
  let metas = null;
  try {
    metas = JSON.parse(zipRead(vvm, vvmIndex, manifest.metas_filename || 'metas.json').toString('utf8'));
  } catch (err) {
    bad(label + ' metas unreadable: ' + err.message);
  }
  const styles = [];
  if (metas) {
    for (const character of metas) {
      for (const style of (character.styles || [])) styles.push({ character: character.name, style });
    }
  }
  for (const id of expectedStyles) {
    if (voiceIds[String(id)] === undefined) {
      bad(label + ' manifest has no style ' + id);
      continue;
    }
    const found = styles.find(s => s.style.id === id);
    if (found) {
      ok(label + ' style ' + id + ' = ' + found.character + ' / ' + found.style.name +
        ' (' + found.style.type + ')' + (id === primaryStyle ? ' [default]' : ''));
    } else if (metas) {
      bad(label + ' metas missing style ' + id);
    } else {
      ok(label + ' manifest maps style ' + id);
    }
  }
}

verifyVvm('assets/tts/n0.vvm', 'n0.vvm',
  [10005, 10007, 10004, 10003, 10008, 10006, 10001, 10000, 10002], 10005);
verifyVvm('assets/tts/0.vvm', '0.vvm', [2, 8, 10, 0, 3], 2);

console.log('\n[4b] native studio kana audio pack');
const KANA_AUDIO_PREFIX = 'assets/audio/kana/';
const kanaAudioEntry = entries['assets/data/kana_audio.js'];
if (kanaAudioEntry && kanaAudioEntry.usize > 0) {
  ok('assets/data/kana_audio.js (' + kanaAudioEntry.usize + ' bytes)');
} else {
  bad('missing or empty assets/data/kana_audio.js');
}
const kanaMp3Entries = Object.keys(entries)
  .filter(name => name.startsWith(KANA_AUDIO_PREFIX) && /\.mp3$/i.test(name))
  .sort();
if (kanaMp3Entries.length >= 90) {
  ok(kanaMp3Entries.length + ' studio kana MP3s under ' + KANA_AUDIO_PREFIX);
} else {
  bad('only ' + kanaMp3Entries.length + ' studio kana MP3s under ' + KANA_AUDIO_PREFIX +
    ' (want >= 90)');
}
for (const kana of ['a', 'e', 'ki']) {
  const name = KANA_AUDIO_PREFIX + kana + '.mp3';
  const entry = entries[name];
  if (!entry) bad('missing ' + name);
  else if (entry.usize > 1000) ok(name + ' (' + entry.usize + ' bytes)');
  else bad(name + ' too small: ' + entry.usize + ' bytes (want > 1000)');
}

console.log('\n[5] arm64-v8a native libraries');
const nativeLibs = ['libc++_shared.so', 'libvoicevox_core.so', 'libvoicevox_core_java_api.so',
  'libvoicevox_onnxruntime.so'];
for (const lib of nativeLibs) {
  const name = 'lib/arm64-v8a/' + lib;
  const entry = entries[name];
  const source = path.join(JNI_DIR, 'arm64-v8a', lib);
  if (!entry) { bad('missing ' + name); continue; }
  const sourceSize = fs.existsSync(source) ? fs.statSync(source).size : -1;
  if (entry.usize > 0 && entry.usize === sourceSize) ok(name + ' (' + (entry.usize / 1048576).toFixed(2) + ' MB)');
  else bad(name + ' size mismatch: apk=' + entry.usize + ' source=' + sourceSize);
}
const foreignAbi = Object.keys(entries).filter(n => /^lib\/(?!arm64-v8a\/)/.test(n));
if (!foreignAbi.length) ok('no non-arm64-v8a native entries');
else bad('unexpected ABI entries: ' + foreignAbi.slice(0, 5).join(', '));

console.log('\n[5b] libvoicevox_onnxruntime.so is a VOICEVOX vv-bin build without KleidiAI/SME2');
const ortName = 'lib/arm64-v8a/libvoicevox_onnxruntime.so';
const ortEntry = entries[ortName];
let ort = null;
if (!ortEntry) bad('missing ' + ortName);
else {
  try { ort = unpack(ortName); } catch (err) { bad('cannot unpack ' + ortName + ': ' + err.message); }
  if (ort) {
    ok(ortName + ' unpacked (' + (ort.length / 1048576).toFixed(2) + ' MB, ' +
      (ortEntry.method === 0 ? 'stored' : 'deflated') + ')');
    const ortText = ort.toString('latin1');
    const buildInfo = 'VOICEVOX ORT Build Info';
    if (ortText.indexOf(buildInfo) >= 0) {
      ok('"' + buildInfo + '" present (VOICEVOX vv-bin patch applied)');
    } else {
      bad('"' + buildInfo + '" missing: generic upstream ORT, not a VOICEVOX vv-bin build');
    }
    const ortLower = ortText.toLowerCase();
    const forbidden = [ { tag: 'kai_', label: 'KleidiAI' }, { tag: 'sme2', label: 'ARM SME2' } ];
    const hits = forbidden.filter(f => ortLower.indexOf(f.tag) >= 0);
    if (!hits.length) {
      ok('no kai_/sme2 strings (KleidiAI/SME2 disabled, no Android 17 SIGILL risk)');
    } else {
      for (const hit of hits) {
        const at = ortLower.indexOf(hit.tag);
        const around = ort.slice(Math.max(0, at - 24), at + 40).toString('latin1')
          .replace(/[^\x20-\x7e]/g, '.');
        bad('"' + hit.tag + '" (' + hit.label + ') found at byte ' + at + ' near: ' + around);
      }
    }
  }
}

console.log('\n[6] no legacy Piper / Kuromoji / static audio payload (kana MP3 pack allowed)');
// v3.0.7 intentionally ships human studio recordings as assets/audio/kana/*.mp3. Every
// other payload under assets/audio/ is the legacy v1.x .m4a clip tree and stays banned.
const kanaMp3 = /^assets\/audio\/kana\/[^/]+\.mp3$/i;
const legacyEntries = Object.keys(entries).filter(name => {
  if (/\.onnx$/i.test(name) || /\.m4a$/i.test(name)) return true;
  if (/kuromoji|atilika|ipadic/i.test(name)) return true;
  if (/^assets\/data\/audio\.js$/.test(name)) return true;
  if (/^assets\/audio\//.test(name) && !kanaMp3.test(name)) return true;
  return false;
});
if (!legacyEntries.length) ok('0 legacy .onnx / .m4a / kuromoji / non-kana audio entries');
else bad('legacy entries: ' + legacyEntries.slice(0, 8).join(', '));

console.log('\n[7] classes.dex launcher, TTS bridge and VOICEVOX bindings');
const dex = unpack('classes.dex');
let dexStrings = new Set();
if (dex && dex.toString('ascii', 0, 4) === 'dex\n') {
  const countStrings = dex.readUInt32LE(56);
  const table = dex.readUInt32LE(60);
  for (let i = 0; i < countStrings; i++) {
    let q = dex.readUInt32LE(table + i * 4);
    while (dex[q++] & 0x80) { /* skip UTF-16 length */ }
    dexStrings.add(dex.toString('utf8', q, dex.indexOf(0, q)));
  }
  for (const name of [
    'Lcom/yakiquiz/app/MainActivity;', 'Lcom/yakiquiz/app/JaG2p;', 'Lcom/yakiquiz/app/JaTtsEngine;',
    'Ljp/hiroshiba/voicevoxcore/blocking/Synthesizer;',
    'Landroid/webkit/JavascriptInterface;', 'speakJa', 'speakJaWithAccent', 'stopSpeak', 'ttsCaps',
    'setTheme', 'isSystemDark', 'setVoiceStyle', 'getVoiceStyle',
    'toAccentedAquesTalkKana', 'countKatakanaMoras'
  ]) {
    if (dexStrings.has(name)) ok(name);
    else bad('DEX string missing: ' + name);
  }
  const deadDex = [...dexStrings].filter(s => /com\/atilika\/kuromoji|ai\/onnxruntime|ja-int8\.onnx/.test(s));
  if (!deadDex.length) ok('0 legacy Piper/Kuromoji DEX references');
  else bad('legacy DEX references: ' + deadDex.slice(0, 5).join(', '));
  // v4.2.0 Dual-VVM: BOTH asset paths (tts/n0.vvm + tts/0.vvm) must be present so the
  // hot-swap loader can unpack whichever VVM carries the active style. The legacy
  // directory names (tts_v15 / tts_v16 / tts_wav_cache_v1..v6) legitimately stay in the
  // DEX: cleanupLegacyStorage() deletes them. v7 is the live cache: it regenerates the
  // uncalibrated v6 clips with the PCM RMS loudness calibration, keyed per voice style
  // plus the explicit accent + reading.
  for (const name of ['tts/n0.vvm', 'tts/0.vvm', 'tts_v17', 'tts_wav_cache_v7',
    'tts_wav_cache_v6', 'tts_wav_cache_v5', 'tts_wav_cache_v4', 'tts_wav_cache_v3',
    'tts_wav_cache_v2', 'tts_wav_cache_v1', 'tts_v16', 'tts_v15']) {
    if (dexStrings.has(name)) ok('DEX string ' + name);
    else bad('DEX string missing: ' + name);
  }
} else {
  bad('classes.dex missing or invalid');
}

console.log('\n[8] manifest launchable activity and version');
const badging = execFileSync(AAPT, ['dump', 'badging', APK], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
if (/launchable-activity: name='com\.yakiquiz\.app\.MainActivity'/.test(badging)) ok('launchable-activity = com.yakiquiz.app.MainActivity');
else bad('launchable activity not found in badging');
if (/application-label:'YakiQuiz/.test(badging)) ok('app label present');
else bad('application label missing');
const versionMatch = /versionCode='(\d+)'\s+versionName='([^']+)'/.exec(badging);
const allowedVersions = [['29', '3.0.6'], ['30', '3.0.7'], ['31', '3.0.8'], ['32', '4.0.0'], ['33', '4.0.1'], ['34', '4.0.2'], ['35', '4.0.3'], ['36', '4.1.0'], ['37', '4.1.1'], ['38', '4.2.0'], ['39', '4.3.0'], ['40', '4.4.0'], ['41', '0.1.0'], ['42', '0.1.1'], ['44', '0.2.0']];
const version = versionMatch && allowedVersions.find(v =>
  v[0] === versionMatch[1] && v[1] === versionMatch[2]);
if (version) ok('versionCode ' + version[0] + ' / versionName ' + version[1]);
else bad('incorrect APK version (want versionCode 44 / 0.2.0)' +
  (versionMatch ? ': found ' + versionMatch[1] + ' / ' + versionMatch[2] : ''));
if (/sdkVersion:'26'/.test(badging) && /targetSdkVersion:'34'/.test(badging)) ok('minSdk 26 / targetSdk 34');
else bad('incorrect SDK metadata');
console.log('APK size:', buf.length, 'bytes');

console.log('\n' + (failures ? failures + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED'));
process.exit(failures ? 1 : 0);