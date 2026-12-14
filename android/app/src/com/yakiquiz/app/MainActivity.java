package com.yakiquiz.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import org.json.JSONObject;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * YakiQuiz for Android.
 *
 * The whole study UI is a single-page app that ships inside the APK under
 * assets/, so the app works completely offline. Assets are served through a
 * virtual https origin (instead of file://) so that fetch(), localStorage and
 * ES modules all behave like they do in a normal browser.
 */
public class MainActivity extends Activity {

    private static final String TAG = "YakiQuiz";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String BASE = "https://" + HOST + "/";

    private WebView webView;
    private final ExecutorService releaseExecutor = Executors.newSingleThreadExecutor();
    private final JaTtsEngine jaEngine = new JaTtsEngine(this);
    /** Maps the engine's int utterance ids back to the JavaScript string ids. */
    private final Map<Integer, String> ttsPending = new HashMap<>();
    private final AtomicInteger ttsSequence = new AtomicInteger();
    private final JaTtsEngine.Callback ttsCallback = new JaTtsEngine.Callback() {
        @Override
        public void onStart(int id) {
        }

        @Override
        public void onDone(int id) {
            finishLocalUtterance(id, true);
        }

        @Override
        public void onError(int id, String reason) {
            AppLogger.w("TTS", "Local Japanese TTS error (id=" + id + "): " + reason);
            finishLocalUtterance(id, false);
        }

        @Override
        public void onTimings(int id, String timingsJson) {
            String jsId;
            synchronized (ttsPending) {
                jsId = ttsPending.get(id);
            }
            if (jsId != null) MainActivity.this.onTimings(jsId, timingsJson);
        }
    };
    private SharedPreferences preferences;
    private TextToSpeech tts;
    private volatile boolean sysJaReady;
    private boolean resumed;
    private boolean destroyed;
    private String fallbackUtterance;
    private long fallbackSequence;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        AppLogger.init(this);

        preferences = getSharedPreferences("yakiquiz_prefs", MODE_PRIVATE);
        boolean initialDark = "system".equals(preferences.getString("theme_mode", "system"))
                ? isSystemNightMode() : preferences.getBoolean("last_dark", isSystemNightMode());
        applySystemBars(initialDark);

        try {
            webView = new WebView(this);
        } catch (Throwable t) {
            Log.e(TAG, "WebView unavailable", t);
            Toast.makeText(this, "此设备缺少 WebView 组件，无法启动。", Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        applySystemBars(initialDark);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        webView.setWebViewClient(new LocalAssetClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                if (message != null && message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    AppLogger.e("JS", message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
                } else if (message != null) {
                    Log.d(TAG, "console: " + message.message() + " @" + message.lineNumber());
                }
                return true;
            }
        });
        webView.addJavascriptInterface(new Bridge(), "Android");

        setContentView(webView);
        webView.loadUrl(BASE + "index.html");

        jaEngine.warmUp(this::notifyTtsReady, () -> {
            if (!supportsBundledAbi()) {
                Log.i(TAG, "Bundled VOICEVOX engine is arm64-v8a only; using the system Japanese voice");
            }
            runOnUiThread(this::initFallback);
        });
        notifyTtsCaps();
    }

    /**
     * VOICEVOX Core 0.17.1 ships only the 64-bit ARM ABI, so 32-bit devices (and emulators)
     * fall back to Android's offline Japanese TextToSpeech voice.
     */
    private static boolean supportsBundledAbi() {
        String[] abis = Build.SUPPORTED_ABIS;
        if (abis != null) {
            for (String abi : abis) {
                if ("arm64-v8a".equals(abi)) return true;
            }
        }
        return false;
    }

    private boolean isSystemNightMode() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applySystemBars(boolean dark) {
        int bg = Color.parseColor(dark ? "#111113" : "#F4F4F2");
        int nav = Color.parseColor(dark ? "#17171A" : "#FFFFFF");
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(Build.VERSION.SDK_INT < 26 && !dark ? Color.DKGRAY : nav);
        View decor = getWindow().getDecorView();
        int icons = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) icons |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        int flags = decor.getSystemUiVisibility();
        decor.setSystemUiVisibility(dark ? flags & ~icons : flags | icons);
        decor.setBackgroundColor(bg);
        if (webView != null) webView.setBackgroundColor(bg);
    }

    @Override
    public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        boolean dark = isSystemNightMode();
        if ("system".equals(preferences.getString("theme_mode", "system"))) applySystemBars(dark);
        evaluate("window.__onSystemThemeChanged && window.__onSystemThemeChanged(" + dark + ")");
    }

    private void evaluate(String js) {
        runOnUiThread(() -> {
            if (webView != null && !destroyed) webView.evaluateJavascript(js, null);
        });
    }

    private void checkRelease(String id) {
        runOnUiThread(() -> {
            if (destroyed) return;
            String version;
            try {
                version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (android.content.pm.PackageManager.NameNotFoundException ignored) {
                version = "";
            }
            final String installedVersion = version == null ? "" : version;
            releaseExecutor.execute(() -> fetchRelease(id, installedVersion));
        });
    }

    private void fetchRelease(String id, String installedVersion) {
        int status = 0;
        String body = "";
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL("https://api.github.com/repos/Rensama808/YakiQuiz-Mobile/releases/latest").openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "YakiQuiz-Mobile-Update-Checker");
            status = connection.getResponseCode();
            if (status == HttpURLConnection.HTTP_OK) {
                try (InputStream input = connection.getInputStream()) {
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    byte[] chunk = new byte[4096];
                    int count;
                    while ((count = input.read(chunk)) != -1) {
                        if (buffer.size() + count > 262144) break;
                        buffer.write(chunk, 0, count);
                    }
                    if (count == -1) body = new String(buffer.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
                }
            }
        } catch (Exception ignored) {
            status = 0;
        } finally {
            if (connection != null) connection.disconnect();
        }
        evaluate("window.YQ && YQ.Update && YQ.Update.receive(" + JSONObject.quote(id) + ", "
                + JSONObject.quote(installedVersion) + ", " + status + ", " + JSONObject.quote(body) + ")");
    }

    private void notifyTtsReady() {
        evaluate("window.__ttsReady && window.__ttsReady()");
        notifyTtsCaps();
    }

    /** Pushes the engine state while the model is still loading, so the UI can wait instead of muting. */
    private void notifyTtsCaps() {
        evaluate("window.__ttsCaps && window.__ttsCaps(" + ttsCapsJson() + ")");
    }

    private String ttsCapsJson() {
        jaEngine.setSystemJapaneseAvailable(sysJaReady);
        return jaEngine.getCapabilitiesJson();
    }

    private void notifyTtsDone(String id, boolean ok) {
        evaluate("window.__onNativeTtsDone && window.__onNativeTtsDone(" + JSONObject.quote(id) + "," + ok + ")");
    }

    /**
     * Karaoke timings hook: called by the engine right when AudioTrack playback starts.
     * {@code timingsJson} is already-encoded JSON, so it is inserted verbatim as an argument.
     */
    private void onTimings(String id, String timingsJson) {
        if (id == null || timingsJson == null) return;
        String json = timingsJson.trim();
        if (!json.startsWith("[") || !json.endsWith("]")) return;
        evaluate("window.__onTtsTimings && window.__onTtsTimings("
                + JSONObject.quote(id) + "," + json + ");");
    }

    /** Resolves one engine utterance back to its JavaScript id and reports completion. */
    private void finishLocalUtterance(int id, boolean ok) {
        String jsId;
        synchronized (ttsPending) {
            jsId = ttsPending.remove(id);
        }
        if (jsId != null) notifyTtsDone(jsId, ok);
    }

    private void initFallback() {
        if (destroyed) return;
        try {
            tts = new TextToSpeech(getApplicationContext(), status -> runOnUiThread(() -> {
                try {
                    if (destroyed || tts == null || status != TextToSpeech.SUCCESS) return;
                    if (tts.getVoices() == null) return;
                    for (Voice voice : tts.getVoices()) {
                        if ("ja".equals(voice.getLocale().getLanguage()) && !voice.isNetworkConnectionRequired()
                                && tts.setVoice(voice) == TextToSpeech.SUCCESS) {
                            sysJaReady = true;
                            break;
                        }
                    }
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) {}
                        @Override public void onDone(String id) { fallbackDone(id, true); }
                        @Override public void onError(String id) { fallbackDone(id, false); }
                        @Override public void onStop(String id, boolean interrupted) { fallbackDone(id, false); }
                    });
                } catch (RuntimeException error) {
                    Log.w(TAG, "Offline Japanese system voice unavailable", error);
                } finally {
                    notifyTtsReady();
                }
            }));
        } catch (RuntimeException error) {
            Log.w(TAG, "System TTS unavailable", error);
            notifyTtsReady();
        }
    }

    private void fallbackDone(String request, boolean ok) {
        runOnUiThread(() -> {
            if (!request.equals(fallbackUtterance)) return;
            fallbackUtterance = null;
            notifyTtsDone(request.substring(request.indexOf(':') + 1), ok);
        });
    }

    private void stopSpeech() {
        synchronized (ttsPending) {
            ttsPending.clear();
        }
        jaEngine.stop();
        if (tts != null) {
            String request = fallbackUtterance;
            fallbackUtterance = null;
            tts.stop();
            if (request != null) notifyTtsDone(request.substring(request.indexOf(':') + 1), false);
        }
    }

    /** Serves assets for https://appassets.androidplatform.net/ from the APK. */
    private class LocalAssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request.getUrl() == null) return null;
            return serve(request.getUrl().toString());
        }

        @SuppressWarnings("deprecation")
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
            return serve(url == null ? "" : url);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true;
        }

        @SuppressWarnings("deprecation")
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return true;
        }
    }

    private WebResourceResponse serve(String url) {
        if (url == null || !url.startsWith(BASE)) {
            return null;
        }
        String path = url.substring(BASE.length());
        int cut = path.indexOf('?');
        if (cut >= 0) path = path.substring(0, cut);
        cut = path.indexOf('#');
        if (cut >= 0) path = path.substring(0, cut);
        try {
            path = URLDecoder.decode(path, "UTF-8");
        } catch (Exception ignored) {
        }
        if (path.isEmpty() || path.endsWith("/")) {
            path = path + "index.html";
        }
        if (path.contains("..")) {
            return notFound();
        }

        String mime = mimeOf(path);
        String encoding = mime.startsWith("text/") || mime.contains("json")
                || mime.contains("javascript") || mime.contains("svg") ? "utf-8" : null;
        try {
            InputStream in = getAssets().open(path);
            Map<String, String> respHeaders = new HashMap<String, String>();
            respHeaders.put("Cache-Control", "no-cache");
            WebResourceResponse res = new WebResourceResponse(mime, encoding, in);
            res.setResponseHeaders(respHeaders);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                res.setStatusCodeAndReasonPhrase(200, "OK");
            }
            return res;
        } catch (IOException e) {
            Log.w(TAG, "asset missing: " + path);
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        try {
            return new WebResourceResponse("text/plain", "utf-8",
                    new ByteArrayInputStream("not found".getBytes("UTF-8")));
        } catch (Exception e) {
            return null;
        }
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".m4a") || p.endsWith(".aac") || p.endsWith(".mp4")) return "audio/mp4";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private static final int EXPORT_FILE = 6301, IMPORT_FILE = 6302, MAX_FILE = 12 * 1024 * 1024;
    private String pendingBackup;

    private void backupResult(String status, String data) {
        evaluate("window.YQ && YQ.Backup && YQ.Backup.receive(" + JSONObject.quote(status) + "," + JSONObject.quote(data) + ")");
    }

    private void chooseBackup(String text) {
        runOnUiThread(() -> {
            if (destroyed) return;
            boolean exporting = text != null;
            if (exporting && text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_FILE) {
                backupResult("error", ""); return;
            }
            pendingBackup = text;
            Intent pick = new Intent(exporting ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType(exporting ? "application/json" : "*/*");
            if (exporting) pick.putExtra(Intent.EXTRA_TITLE, "YakiQuiz-" + System.currentTimeMillis() + ".json");
            try { startActivityForResult(pick, exporting ? EXPORT_FILE : IMPORT_FILE); }
            catch (Exception e) { pendingBackup = null; backupResult("error", ""); }
        });
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != EXPORT_FILE && code != IMPORT_FILE) return;
        final String pending = pendingBackup;
        pendingBackup = null;
        if (result != RESULT_OK || data == null || data.getData() == null) { backupResult("cancel", ""); return; }
        final android.net.Uri uri = data.getData();
        if (!"content".equals(uri.getScheme())) { backupResult("error", ""); return; }
        releaseExecutor.execute(() -> {
            try {
                if (code == EXPORT_FILE) {
                    if (pending == null) throw new IOException();
                    try (java.io.OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException();
                        out.write(pending.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    }
                    backupResult("saved", "");
                } else {
                    try (InputStream in = getContentResolver().openInputStream(uri)) {
                        if (in == null) throw new IOException();
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        byte[] chunk = new byte[8192]; int count;
                        while ((count = in.read(chunk)) != -1) {
                            if (out.size() + count > MAX_FILE) throw new IOException();
                            out.write(chunk, 0, count);
                        }
                        backupResult("loaded", out.toString("UTF-8"));
                    }
                }
            } catch (Exception e) { backupResult("error", ""); }
        });
    }

    /** Exposed to JavaScript as window.Android */
    public class Bridge {
        @JavascriptInterface public void exportProgress(String text) { if (text != null) chooseBackup(text); }
        @JavascriptInterface public void importProgress() { chooseBackup(null); }

        @JavascriptInterface public boolean downloadRelease(String version) {
            if (version == null || !version.matches("v?[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}")) return false;
            String file = "YakiQuiz-Android-" + version.replace("v", "") + ".apk";
            String url = "https://github.com/Rensama808/YakiQuiz-Mobile/releases/download/" + version + "/" + file;
            try {
                if (android.os.Build.VERSION.SDK_INT < 29) {
                    startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)));
                    return true;
                }
                android.app.DownloadManager dm = (android.app.DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                android.app.DownloadManager.Request request = new android.app.DownloadManager.Request(android.net.Uri.parse(url));
                request.setTitle(file).setMimeType("application/vnd.android.package-archive")
                        .setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, file);
                dm.enqueue(request);
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void checkRelease(String id) {
            if (id != null && id.matches("[0-9]{1,20}")) MainActivity.this.checkRelease(id);
        }

        @JavascriptInterface
        public void openRelease(String url) {
            if (url == null || !(url.equals("https://github.com/Rensama808/YakiQuiz-Mobile/releases") || url.matches("https://github\\.com/Rensama808/YakiQuiz-Mobile/releases/download/v?[0-9]+\\.[0-9]+\\.[0-9]+/YakiQuiz-Android-[0-9]+\\.[0-9]+\\.[0-9]+\\.apk"))) return;
            try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))); } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void speak(String text) { speak(text, 0.92f); }

        @JavascriptInterface
        public void speak(String text, float rate) {
            // Legacy calls pass untyped text. Use the same Japanese extraction as annotations.
            evaluate("window.YQ && YQ.speakJapaneseIn(" + JSONObject.quote(text == null ? "" : text)
                    + ",{rate:" + JaTtsEngine.clampRate(rate) + "})");
        }

        @JavascriptInterface
        public void speakJa(String text, float rate, boolean isKana, String id) {
            speakJaInternal(text, rate, isKana, id, -1, "");
        }

        /**
         * Explicit Tokyo pitch-accent synthesis (v4.2.0). {@code accent} is the dictionary
         * accent nucleus of the word (0 = 平板, 1 = 頭高, 2..n-1 = 中高, n = 尾高) and
         * {@code reading} is its exact kana reading. The engine renders the reading through
         * VOICEVOX's AquesTalk-like kana query with the nucleus placed by
         * {@link JaG2p#toAccentedAquesTalkKana(String, int)} (青 あお 1 → ア'オ,
         * 青い あおい 2 → アオ'イ, 飴 あめ 0 → アメ', 橋 はし 2 → ハシ'). A negative
         * accent or an unusable reading falls back to the normal OpenJTalk text path.
         */
        @JavascriptInterface
        public void speakJaWithAccent(String text, float rate, boolean isKana, String id, int accent, String reading) {
            speakJaInternal(text, rate, isKana, id, accent, reading);
        }

        /** Shared body of {@link #speakJa} and {@link #speakJaWithAccent}. */
        private void speakJaInternal(String text, float rate, boolean isKana, String id, int accent, String reading) {
            if (id == null) return;
            AppLogger.i("TTS", "speakJa req id=" + id + " rate=" + rate + " isKana=" + isKana
                    + " accent=" + accent + " len=" + (text == null ? 0 : text.length())
                    + " engineState=" + jaEngine.state());
            String spoken = JaG2p.cleanJapanese(text);
            runOnUiThread(() -> {
                try {
                    if (!resumed || destroyed || !spoken.matches("(?s).*[\\u3041-\\u3096\\u30A1-\\u30FA\\u4E00-\\u9FFF\\u3400-\\u4DBF].*")) {
                        notifyTtsDone(id, false);
                        return;
                    }
                    stopSpeech();
                    if (jaEngine.isReady() || jaEngine.isLoading()) {
                        int token = ttsSequence.incrementAndGet();
                        synchronized (ttsPending) {
                            ttsPending.put(token, id);
                        }
                        if (!jaEngine.speak(spoken, rate, isKana, accent, reading, token, ttsCallback)) {
                            synchronized (ttsPending) {
                                ttsPending.remove(token);
                            }
                            notifyTtsDone(id, false);
                        }
                    } else if (sysJaReady && tts != null) {
                        AppLogger.i("TTS", "Using system TTS fallback for id=" + id);
                        fallbackUtterance = ++fallbackSequence + ":" + id;
                        tts.setSpeechRate(JaTtsEngine.clampRate(rate));
                        if (tts.speak(spoken, TextToSpeech.QUEUE_FLUSH, null, fallbackUtterance) != TextToSpeech.SUCCESS) {
                            fallbackDone(fallbackUtterance, false);
                        }
                    } else {
                        AppLogger.w("TTS", "No TTS engine available for id=" + id);
                        notifyTtsDone(id, false);
                    }
                } catch (Throwable t) {
                    AppLogger.e("TTS", "speakJa UI exception id=" + id, t);
                    notifyTtsDone(id, false);
                }
            });
        }

        @JavascriptInterface
        public void stopSpeak() { runOnUiThread(MainActivity.this::stopSpeech); }

        @JavascriptInterface
        public boolean ttsAvailable() { return jaEngine.isReady() || jaEngine.isLoading() || sysJaReady; }

        @JavascriptInterface
        public String ttsCaps() { return ttsCapsJson(); }

        /**
         * Switches the offline VOICEVOX voice to a curated style from either bundled VVM:
         * VOICEVOX Nemo n0.vvm (10005 / 10007 / 10004 / 10003 / 10008 / 10006 / 10001 /
         * 10000 / 10002) or anime 0.vvm (2 / 8 / 10 / 0 / 3). The engine validates the id,
         * hot-swaps the voice model (only one VVM stays in RAM), stops active playback and
         * persists the choice; the refreshed caps (including the new voiceStyle) are pushed
         * to the UI.
         */
        @JavascriptInterface
        public boolean setVoiceStyle(int styleId) {
            boolean ok = jaEngine.setVoiceStyle(styleId);
            if (ok) notifyTtsCaps();
            return ok;
        }

        /** The currently active offline voice style id (also reported as ttsCaps voiceStyle). */
        @JavascriptInterface
        public int getVoiceStyle() { return jaEngine.getVoiceStyle(); }

        @JavascriptInterface
        public void setTheme(boolean dark) {
            preferences.edit().putBoolean("last_dark", dark).apply();
            runOnUiThread(() -> applySystemBars(dark));
        }

        @JavascriptInterface
        public void setThemeMode(String mode) {
            if ("light".equals(mode) || "dark".equals(mode) || "system".equals(mode)) {
                preferences.edit().putString("theme_mode", mode).apply();
            }
        }

        @JavascriptInterface
        public boolean isSystemDark() { return isSystemNightMode(); }

        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                android.os.Vibrator v = (android.os.Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    v.vibrate(ms <= 0 ? 15 : ms);
                }
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, msg == null ? "" : msg, Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public String platform() {
            return "android-" + Build.VERSION.SDK_INT;
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    finish();
                }
            });
        }

        @JavascriptInterface
        public boolean hasCrashLog() {
            return AppLogger.hasCrashLog();
        }

        @JavascriptInterface
        public String getDiagnosticsLog() {
            return AppLogger.buildReport(ttsCapsJson());
        }

        @JavascriptInterface
        public boolean copyDiagnosticsLog() {
            try {
                String report = AppLogger.buildReport(ttsCapsJson());
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("YakiQuiz Diagnostics Log", report));
                    return true;
                }
            } catch (Throwable t) {
                AppLogger.e("DIAG", "copyDiagnosticsLog failed", t);
            }
            return false;
        }

        @JavascriptInterface
        public void shareDiagnosticsLog() {
            final String report = AppLogger.buildReport(ttsCapsJson());
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_SEND);
                    intent.setType("text/plain");
                    intent.putExtra(Intent.EXTRA_SUBJECT, "YakiQuiz Android 诊断日志");
                    intent.putExtra(Intent.EXTRA_TEXT, report);
                    startActivity(Intent.createChooser(intent, "导出 / 分享诊断日志"));
                } catch (Throwable t) {
                    AppLogger.e("DIAG", "shareDiagnosticsLog failed", t);
                    Toast.makeText(MainActivity.this, "分享失败，请使用「复制日志」", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void clearDiagnosticsLog() {
            AppLogger.clearLogs();
        }

        @JavascriptInterface
        public void logEvent(String tag, String msg) {
            AppLogger.w(tag == null ? "JS" : tag, msg == null ? "" : msg);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null || webView.getUrl() == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return (window.__onBack?window.__onBack():false)?'handled':'pass'}catch(e){return 'pass'}})()",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || value.contains("pass")) {
                            finish();
                        }
                    }
                });
    }

    @Override
    protected void onPause() {
        resumed = false;
        stopSpeech();
        evaluate("window.YQ && YQ.stopSpeak()");
        super.onPause();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        releaseExecutor.shutdownNow();
        jaEngine.release();
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Throwable ignored) {
            }
            tts = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
