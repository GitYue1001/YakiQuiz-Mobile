package com.yakiquiz.app;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.SystemClock;
import android.system.Os;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import jp.hiroshiba.voicevoxcore.AccelerationMode;
import jp.hiroshiba.voicevoxcore.AccentPhrase;
import jp.hiroshiba.voicevoxcore.AudioQuery;
import jp.hiroshiba.voicevoxcore.CharacterMeta;
import jp.hiroshiba.voicevoxcore.Mora;
import jp.hiroshiba.voicevoxcore.OnExistingVoiceModelId;
import jp.hiroshiba.voicevoxcore.StyleMeta;
import jp.hiroshiba.voicevoxcore.StyleType;
import jp.hiroshiba.voicevoxcore.blocking.Onnxruntime;
import jp.hiroshiba.voicevoxcore.blocking.OpenJtalk;
import jp.hiroshiba.voicevoxcore.blocking.Synthesizer;
import jp.hiroshiba.voicevoxcore.blocking.VoiceModelFile;

/**
 * Offline Japanese speech synthesis through VOICEVOX Core 0.17.1 + Dual-VVM (v4.2.0).
 *
 * <p>Two voice models are bundled in the APK: VOICEVOX Nemo {@code n0.vvm} (71.69 MB,
 * styles 10005=女声1 / 10007=女声2 / 10004=女声3 / 10003=女声4 / 10008=女声5 /
 * 10006=女声6 / 10001=男声1 / 10000=男声2 / 10002=男声3) and the anime {@code 0.vvm}
 * (56.56 MB, styles 2 / 8 / 10 / 0 / 3: 四国めたん / ずんだもん / 春日部つむぎ / 雨晴はう).
 * Together with the OpenJTalk dictionary they are unpacked lazily into
 * {@code filesDir/tts_v17}: only the VVM carrying the ACTIVE style is copied and loaded,
 * and switching between the two hot-swaps the model (unload old, load new), so roughly
 * 60 MB of voice weights stay resident instead of ~130 MB. All inference happens on the
 * device; nothing is sent over the network.
 *
 * <p>The default voice is VOICEVOX Nemo 女声1 (style 10005). The learner can switch
 * between all fourteen curated offline voices via {@link #setVoiceStyle(int)}; the choice
 * is persisted and restored on init, and the WAV cache key includes the style id (plus
 * the explicit accent and reading), so each voice's clips stay cleanly separated.
 *
 * <p>v4.2.0 adds explicit Tokyo pitch-accent synthesis: {@link #speak(String, float,
 * boolean, int, String, int, Callback)} accepts an accent nucleus and an exact kana
 * reading, rendered through {@link JaG2p#toAccentedAquesTalkKana(String, int)} (青 あお 1
 * → ア'オ, 青い あおい 2 → アオ'イ, 飴 あめ 0 → アメ', 橋 はし 2 → ハシ'). Every accent
 * phrase carries exactly one apostrophe, as VOICEVOX Core 0.17.1 requires. Words and
 * sentences without an explicit accent keep the untouched OpenJTalk AudioQuery and its
 * authentic native prosody; the user's chosen speed is never overridden.
 *
 * <p>Anti-breathy guard: kana-derived queries re-voice devoiced high vowels and lift any
 * mora whose pitch collapsed into the breath-only ("息だけ") register, so a lone え or an
 * explicitly accented drill word never reaches the speaker as a whisper. PCM RMS loudness
 * calibration then normalises every rendered clip to a common loudness target (with a
 * peak ceiling), so Nemo and the anime voices sound equally loud on a phone speaker.
 *
 * <p>Requests are serialised on a single worker thread, an {@link AtomicInteger}
 * generation cancels a running request instantly, and finished clips are kept in a small
 * LRU PCM cache so tapping the same kana twice replays from memory.
 */
public final class JaTtsEngine {

    /** Completion callbacks, delivered from the synthesis worker thread. */
    public interface Callback {
        void onStart(int id);

        void onDone(int id);

        void onError(int id, String reason);

        /**
         * Optional karaoke hook, invoked from the playback thread right after AudioTrack
         * starts. {@code timingsJson} is a JSON array of {@code {"t","s","e"}} objects
         * (milliseconds). Never throw from this method; audio playback must not depend on it.
         */
        default void onTimings(int id, String timingsJson) {
        }
    }

    /**
     * How long a request waits for the model and dictionary to finish loading. The first
     * launch has to unpack the active VVM (up to 72 MB for Nemo) plus the OpenJTalk
     * dictionary, which takes a few seconds on real hardware; a shorter deadline silently
     * dropped the first taps.
     */
    public static final long INIT_WAIT_MS = 25000L;

    private static final String TAG = "YakiQuizTts";
    private static final String TTS_DIR = "tts_v17";
    private static final String ASSET_DICT = "tts/open_jtalk_dic.zip";
    private static final String DICT_NAME = "open_jtalk_dic";
    /** Written once every extracted file is in place; bump the suffix with TTS_DIR. */
    private static final String MARKER_NAME = ".v17.ok";

    /** The two bundled VVMs; only the one carrying the active style is copied & loaded. */
    private static final String ASSET_NEMO_VVM = "tts/n0.vvm";
    private static final String ASSET_ANIME_VVM = "tts/0.vvm";
    private static final String NEMO_VVM_NAME = "n0.vvm";
    private static final String ANIME_VVM_NAME = "0.vvm";

    /** VOICEVOX Nemo 女声1 (style 10005 in n0.vvm): the default narrator voice. */
    private static final int PRIMARY_STYLE_ID = 10005;

    /**
     * The curated offline voices bundled in the two VVMs (verified against their
     * metas.json), in UI order. Nemo (n0.vvm) first, then the anime voices (0.vvm).
     * The union is the validation whitelist: any of these ids is accepted at any time,
     * and the engine hot-swaps to the VVM that carries the chosen style.
     */
    private static final int[] NEMO_STYLE_IDS = {10005, 10007, 10004, 10003, 10008, 10006, 10001, 10000, 10002};
    private static final int[] ANIME_STYLE_IDS = {2, 8, 10, 0, 3};
    private static final int[] CURATED_STYLE_IDS = {
            10005, 10007, 10004, 10003, 10008, 10006, 10001, 10000, 10002,
            2, 8, 10, 0, 3};
    /** {id, name, style, desc} rows for {@link #getVoicesJson()}; id is the style id. */
    private static final String[][] CURATED_VOICES = {
            {"10005", "VOICEVOX Nemo", "女声1", "默认声音：清晰自然的旁白女声"},
            {"10007", "VOICEVOX Nemo", "女声2", "沉稳柔和的旁白女声"},
            {"10004", "VOICEVOX Nemo", "女声3", "明亮清晰的教学女声"},
            {"10003", "VOICEVOX Nemo", "女声4", "温柔平稳的女声"},
            {"10008", "VOICEVOX Nemo", "女声5", "轻快活泼的女声"},
            {"10006", "VOICEVOX Nemo", "女声6", "低沉稳重的女声"},
            {"10001", "VOICEVOX Nemo", "男声1", "清晰标准的男声"},
            {"10000", "VOICEVOX Nemo", "男声2", "温和自然的男声"},
            {"10002", "VOICEVOX Nemo", "男声3", "低沉有力的男声"},
            {"2", "四国めたん", "ノーマル", "清晰标准的动漫声线，最适合初学者"},
            {"8", "春日部つむぎ", "ノーマル", "温柔平稳的自然声线"},
            {"10", "雨晴はう", "ノーマル", "明亮轻快的声线"},
            {"0", "四国めたん", "あまあま", "四国めたん的甜美语气"},
            {"3", "ずんだもん", "ノーマル", "ずんだもん的元气声线"},
    };
    /** Persisted voice choice, kept separate from the UI prefs file. */
    private static final String TTS_PREFS_NAME = "yakiquiz_tts";
    private static final String PREF_VOICE_STYLE_ID = "voice_style_id";
    private static final int OUTPUT_SAMPLE_RATE = 24000;
    private static final int CACHE_LIMIT = 64;
    /**
     * Persistent WAV + timings cache; survives process restarts. Bumped to v7 with the
     * v4.2.0 Dual-VVM upgrade: the default voice moved back to VOICEVOX Nemo 女声1
     * (10005), every clip now passes the PCM RMS loudness calibration, and explicit
     * accent / reading pairs join the cache key. v6 clips were rendered by a different
     * voice at uncalibrated loudness, so they must never be replayed; v7 regenerates
     * them, keyed per voice style + accent + reading.
     */
    private static final String DISK_CACHE_DIR = "tts_wav_cache_v7";
    private static final long DISK_CACHE_MAX_BYTES = 24L * 1024L * 1024L;
    private static final int DISK_EVICT_EVERY_WRITES = 20;
    private static final int DISK_WAV_MAX_BYTES = 8 * 1024 * 1024;
    private static final int DISK_JSON_MAX_BYTES = 512 * 1024;
    private static final int TAIL_SILENCE_MS = 100;
    /**
     * Silence prepended to every clip before {@code AudioTrack.play()}. A freshly created
     * track plus the phone's power-saving class-D amp (and Bluetooth codecs) needs
     * 80-140 ms to unmute and reach full gain; speech that starts inside that window
     * loses its first consonant, which is exactly why an isolated き sounded like a bare
     * い. 120 ms of silent head absorbs the ramp-up.
     */
    private static final int LEAD_WAKE_MS = 120;
    /** The first 90 ms of the lead-in carry the wake dither; the last 30 ms are clean zero. */
    private static final int LEAD_WAKE_DITHER_MS = 90;
    /**
     * ±2 LSB = -84 dBFS. Smart amps unmute as soon as they see a non-zero sample, so this
     * wakes the hardware during the lead-in while staying far below the audible threshold.
     */
    private static final short LEAD_WAKE_LSB = 2;
    private static final int WRITE_CHUNK_SHORTS = 2048;
    private static final int TEXT_CHUNK_CHARS = 90;

    /**
     * Isolated one-mora kana (き, か, ふ, きゃ, ...) get a dedicated articulation: the
     * onset burst is stretched so the phone speaker cannot swallow it and the vowel
     * gets a full beat. Measured on VOICEVOX Core 0.17.1 + 0.vvm (style 2):
     * consonantLength for き is 0.113 s, for ふ 0.061 s, for か 0.083 s, so a plain
     * max(length * 1.45, 0.115) capped at 0.150 lifts every burst into the 115-150 ms
     * range where /k/, /f/ and /p/ stay clearly audible on a phone speaker. The user's
     * chosen speed is never overridden, even for a lone kana. Words of two or more
     * morae are never tuned at all: they keep the untouched native VOICEVOX query.
     */
    private static final double ISOLATED_CONSONANT_FACTOR = 1.45;
    private static final double ISOLATED_CONSONANT_MIN_SECONDS = 0.115;
    private static final double ISOLATED_CONSONANT_MAX_SECONDS = 0.150;
    private static final double ISOLATED_NASAL_FACTOR = 1.25;
    private static final double ISOLATED_NASAL_MIN_SECONDS = 0.090;
    private static final double ISOLATED_VOWEL_SECONDS = 0.240;
    private static final double ISOLATED_VOLUME_SCALE = 1.12;
    /** VOICEVOX treats pitch <= 0 as unvoiced; 5.90 is 四国めたん's neutral contour. */
    private static final double ISOLATED_PITCH = 5.90;
    /**
     * Hard F0 floor for an isolated one-mora kana. 5.90 is the neutral contour, but the
     * vocoder can still land a lone え below it and fall into the breathy "息だけ"
     * (breath-only) register; 5.95 plus a small pitch-scale lift keeps the vowel voiced.
     * Studio kana MP3s normally play instead of TTS; this only guards the fallback.
     */
    private static final double ISOLATED_PITCH_FLOOR = 5.95f;
    private static final double ISOLATED_PITCH_SCALE_FLOOR = 1.02f;
    /**
     * Legacy word-initial onset floor for {@link #tuneOnset(Mora, boolean)}'s
     * non-isolated compatibility branch. No longer invoked: words of two or more morae
     * keep the untouched native query and are never tuned.
     */
    private static final double WORD_ONSET_MIN_SECONDS = 0.085;

    /**
     * PCM RMS loudness calibration (v4.2.0). Nemo and the anime VVMs render at different
     * native levels, so every clip is normalised to a common RMS target of 3277 on the
     * int16 scale (≈ -20 dBFS) before it is cached and played. The gain is clamped to
     * [0.25, 4.0] so near-silent / breathy renders are never boosted into audible noise,
     * and a peak ceiling of 32000 (≈ -0.2 dBFS) guarantees no clipping. Calibration is a
     * fixed point: an already-calibrated clip comes back with gain ≈ 1, so disk-cache
     * replays can safely run through it again.
     */
    private static final double TARGET_RMS = 4800.0;
    private static final double RMS_GAIN_MIN = 1.0;
    private static final double RMS_GAIN_MAX = 2.35;
    private static final int RMS_PEAK_CEILING = 30000;
    /** Kana / kanji: chunks without any of these cannot be spoken and are skipped. */
    private static final Pattern JAPANESE =
            Pattern.compile("[\\u3041-\\u3096\\u30A1-\\u30FA\\u4E00-\\u9FFF\\u3400-\\u4DBF]");

    private final Context context;
    /** Resolved lazily: the engine is created in an Activity field initializer, before attach(). */
    private volatile Context appContext;
    private final ExecutorService initExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(null, r, "yq-tts-init", 4L * 1024L * 1024L);
        t.setDaemon(true);
        return t;
    });
    private final ExecutorService synthExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(null, r, "yq-tts-synth", 4L * 1024L * 1024L);
        t.setDaemon(true);
        return t;
    });
    private final CountDownLatch initialized = new CountDownLatch(1);
    private final AtomicInteger generation = new AtomicInteger();
    private final Object lifecycleLock = new Object();
    private final Object audioLock = new Object();
    private final Map<String, PcmAudio> cache = new LinkedHashMap<String, PcmAudio>(CACHE_LIMIT, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, PcmAudio> eldest) {
            return size() > CACHE_LIMIT;
        }
    };
    private final Object diskLock = new Object();
    private int diskWrites;

    private volatile boolean ready;
    private volatile boolean loading = true;
    private volatile boolean failed;
    private volatile boolean closed;
    /** Root cause of the last VOICEVOX init failure; empty until init actually fails. */
    private volatile String lastInitError = "";
    private volatile Runnable readyListener;
    private volatile Runnable failListener;
    /** Whether an offline system Japanese voice is usable; reported as {@code sysJa}. */
    private volatile boolean sysJaAvailable;

    private boolean initStarted;
    private Synthesizer synthesizer;
    private int styleId = PRIMARY_STYLE_ID;
    /**
     * The VVM currently resident in the synthesizer (Dual-VVM hot-swap state). Guarded by
     * {@link #lifecycleLock}; only the init/synth worker loads or unloads models. Exactly
     * one VVM is loaded at a time, keeping ~60 MB of weights in RAM instead of ~130 MB.
     */
    private UUID loadedModelId;
    private String loadedVvmAsset;
    /** Talk style ids reported by the loaded VVM's metas; null until a model has loaded. */
    private volatile int[] availableStyleIds;
    private int sampleRate = OUTPUT_SAMPLE_RATE;
    private AudioTrack activeTrack;

    private static final Callback NOOP = new Callback() {
        @Override
        public void onStart(int id) {
        }

        @Override
        public void onDone(int id) {
        }

        @Override
        public void onError(int id, String reason) {
        }
    };

    public JaTtsEngine(Context context) {
        this.context = context;
    }

    private Context appContext() {
        Context resolved = appContext;
        if (resolved == null) {
            Context base = context;
            Context application = base == null ? null : base.getApplicationContext();
            resolved = application != null ? application : base;
            appContext = resolved;
        }
        return resolved;
    }

    public boolean isReady() {
        return ready;
    }

    /** True while the model/dictionary are still being prepared. */
    public boolean isLoading() {
        return loading;
    }

    /** Coarse state for the JS bridge: loading, ready, failed or closed. */
    public String state() {
        if (closed) return "closed";
        if (ready) return "ready";
        if (failed) return "failed";
        return loading ? "loading" : "failed";
    }

    /** Records whether an offline system Japanese voice is available (the {@code sysJa} flag). */
    public void setSystemJapaneseAvailable(boolean available) {
        sysJaAvailable = available;
    }

    // ------------------------------------------------------------------
    // Fourteen-voice offline selector (Dual-VVM: Nemo n0.vvm + anime 0.vvm)
    // ------------------------------------------------------------------

    /** The currently active VOICEVOX style id (10005 = Nemo 女声1 by default). */
    public int getVoiceStyle() {
        synchronized (lifecycleLock) {
            return styleId;
        }
    }

    /**
     * Switches the offline voice to one of the fourteen curated styles: Nemo n0.vvm
     * (10005 / 10007 / 10004 / 10003 / 10008 / 10006 / 10001 / 10000 / 10002) or anime
     * 0.vvm (2 / 8 / 10 / 0 / 3). The id is validated against the union whitelist, so a
     * style from the OTHER VVM is accepted too: the next utterance hot-swaps the voice
     * model (unload the resident VVM, lazily unpack and load the needed one). A
     * successful change stops any active playback, persists the choice to
     * {@code SharedPreferences("yakiquiz_tts")} and takes effect on the next utterance.
     * The disk cache key already includes the style id, so each voice keeps its own
     * cleanly separated WAV cache.
     *
     * @return true when the style was accepted, false for an unknown style or a closed engine.
     */
    public boolean setVoiceStyle(int newStyleId) {
        if (closed) return false;
        if (!isStyleAllowed(newStyleId)) return false;
        boolean changed;
        synchronized (lifecycleLock) {
            changed = styleId != newStyleId;
            styleId = newStyleId;
        }
        if (changed) {
            stop();
            persistVoiceStyle(newStyleId);
            AppLogger.i("TTS", "voice style changed to " + newStyleId);
        }
        return true;
    }

    /**
     * The fourteen curated offline voices (nine Nemo + five anime) as a clean JSON array
     * of {@code {"id","name","style","desc"}} objects, where {@code id} is the style id
     * accepted by {@link #setVoiceStyle(int)}.
     */
    public String getVoicesJson() {
        StringBuilder json = new StringBuilder(640);
        json.append('[');
        for (int i = 0; i < CURATED_VOICES.length; i++) {
            String[] voice = CURATED_VOICES[i];
            if (i > 0) json.append(',');
            json.append("{\"id\":").append(voice[0])
                    .append(",\"name\":").append(jsonQuote(voice[1]))
                    .append(",\"style\":").append(jsonQuote(voice[2]))
                    .append(",\"desc\":").append(jsonQuote(voice[3]))
                    .append('}');
        }
        return json.append(']').toString();
    }

    /**
     * Validated against the union of both bundled VVMs' curated styles. A style from the
     * VVM that is not currently resident is still allowed: the synth worker hot-swaps the
     * model before rendering (see {@link #ensureModelForStyle(Synthesizer, int)}).
     */
    private boolean isStyleAllowed(int styleId) {
        return containsStyle(CURATED_STYLE_IDS, styleId);
    }

    /** True when the style lives in VOICEVOX Nemo n0.vvm; false for the anime 0.vvm set. */
    private static boolean isNemoStyle(int styleId) {
        return containsStyle(NEMO_STYLE_IDS, styleId);
    }

    /** The bundled asset path of the VVM that carries the given style. */
    private static String assetForStyle(int styleId) {
        return isNemoStyle(styleId) ? ASSET_NEMO_VVM : ASSET_ANIME_VVM;
    }

    private static boolean containsStyle(int[] styles, int styleId) {
        if (styles == null) return false;
        for (int id : styles) {
            if (id == styleId) return true;
        }
        return false;
    }

    /** Every talk style id the loaded VVM reports, in metas order. */
    private static int[] collectTalkStyleIds(CharacterMeta[] metas) {
        if (metas == null) return new int[0];
        ArrayList<Integer> ids = new ArrayList<>();
        for (CharacterMeta character : metas) {
            if (character == null || character.styles == null) continue;
            for (StyleMeta style : character.styles) {
                if (style != null && isTalkStyle(style.type)) ids.add(style.id);
            }
        }
        int[] result = new int[ids.size()];
        for (int i = 0; i < result.length; i++) result[i] = ids.get(i);
        return result;
    }

    /** Saved voice choice, or -1 when absent/unreadable. */
    private int loadSavedVoiceStyle() {
        try {
            Context base = appContext();
            if (base == null) return -1;
            return base.getSharedPreferences(TTS_PREFS_NAME, Context.MODE_PRIVATE)
                    .getInt(PREF_VOICE_STYLE_ID, -1);
        } catch (Throwable unreadable) {
            return -1;
        }
    }

    private void persistVoiceStyle(int styleId) {
        try {
            Context base = appContext();
            if (base == null) return;
            base.getSharedPreferences(TTS_PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putInt(PREF_VOICE_STYLE_ID, styleId).apply();
        } catch (Throwable ignored) {
            // Persistence is best-effort; the in-memory choice still applies this session.
        }
    }

    /**
     * Snapshot for the JS bridge. Keeps the keys the UI already relies on and appends
     * {@code err} once initialization has failed, so a silent "failed" state can explain
     * itself (e.g. a missing native runtime) without a logcat round trip.
     */
    public String getCapabilitiesJson() {
        StringBuilder json = new StringBuilder(192);
        json.append("{\"local\":").append(ready)
                .append(",\"loading\":").append(loading)
                .append(",\"sysJa\":").append(sysJaAvailable)
                .append(",\"state\":").append(jsonQuote(state()))
                .append(",\"waitMs\":").append(INIT_WAIT_MS)
                .append(",\"voiceStyle\":").append(getVoiceStyle());
        String error = lastInitError;
        if (error != null && !error.isEmpty()) {
            json.append(",\"err\":").append(jsonQuote(error));
        }
        return json.append('}').toString();
    }

    /** Flattens the root cause into one line, capped at 160 chars, for diagnostics. */
    private static String describeInitError(Throwable error) {
        Throwable cause = error;
        for (int depth = 0; depth < 16; depth++) {
            Throwable next = cause.getCause();
            if (next == null || next == cause) break;
            cause = next;
        }
        String message = cause.getMessage();
        if (message == null || message.trim().isEmpty()) {
            message = cause.getClass().getSimpleName();
        } else if (cause != error) {
            message = cause.getClass().getSimpleName() + ": " + message;
        }
        String line = message.replaceAll("\\s+", " ").trim();
        if (line.length() > 160) {
            int cut = 160;
            if (Character.isHighSurrogate(line.charAt(cut - 1))) cut--;
            line = line.substring(0, cut);
        }
        return line;
    }

    /** Minimal JSON string escaping for the single-line diagnostic strings above. */
    private static String jsonQuote(String value) {
        StringBuilder quoted = new StringBuilder(value.length() + 8);
        quoted.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"':
                    quoted.append("\\\"");
                    break;
                case '\\':
                    quoted.append("\\\\");
                    break;
                case '\n':
                    quoted.append("\\n");
                    break;
                case '\r':
                    quoted.append("\\r");
                    break;
                case '\t':
                    quoted.append("\\t");
                    break;
                default:
                    if (c < 0x20) quoted.append(String.format("\\u%04x", (int) c));
                    else quoted.append(c);
            }
        }
        return quoted.append('"').toString();
    }

    /** Starts loading the engine in the background. Safe to call repeatedly. */
    public void warmUp() {
        ensureInit(null, null);
    }

    /** Same as {@link #warmUp()} but reports completion (or failure) on the init thread. */
    public void warmUp(Runnable onReady, Runnable onFail) {
        ensureInit(onReady, onFail);
    }

    private void ensureInit(Runnable onReady, Runnable onFail) {
        boolean launch = false;
        synchronized (lifecycleLock) {
            if (closed) return;
            if (onReady != null) readyListener = onReady;
            if (onFail != null) failListener = onFail;
            if (!initStarted) {
                initStarted = true;
                launch = true;
            }
        }
        if (!launch) return;
        try {
            initExecutor.execute(this::initialize);
        } catch (RejectedExecutionException error) {
            Log.w(TAG, "TTS init executor rejected work", error);
            failed = true;
            loading = false;
            initialized.countDown();
            Runnable listener = failListener;
            if (!closed && listener != null) listener.run();
        } finally {
            initExecutor.shutdown();
        }
    }

    private void initialize() {
        Synthesizer built = null;
        try {
            AppLogger.i("TTS", "init: start");
            cleanupLegacyStorage();
            // Load the native runtime first: on a 32-bit device this fails immediately and
            // saves extracting ~93 MB of model/dictionary that could never be used.
            AppLogger.i("TTS", "init: loading Onnxruntime");
            Onnxruntime onnxruntime = loadOnnxruntime();
            AppLogger.i("TTS", "init: Onnxruntime loaded OK; preparing active VVM & OpenJTalk dic");
            File dicDir = ensureDictionary();

            AppLogger.i("TTS", "init: opening OpenJTalk at " + dicDir.getAbsolutePath());
            OpenJtalk openJtalk = new OpenJtalk(dicDir.getAbsolutePath());

            int threads = 2;
            AppLogger.i("TTS", "init: building Synthesizer (CPU, threads=" + threads + ")");
            built = Synthesizer.builder(onnxruntime, openJtalk)
                    .accelerationMode(AccelerationMode.CPU)
                    .cpuNumThreads(threads)
                    .build();

            // Restore the voice the learner picked last time (either VVM); otherwise the
            // default is VOICEVOX Nemo 女声1 (10005). Only the chosen style's VVM is
            // unpacked and loaded — the other one stays untouched on disk / in the APK.
            int chosenStyle = loadSavedVoiceStyle();
            if (chosenStyle >= 0 && isStyleAllowed(chosenStyle)) {
                Log.i(TAG, "Restored saved VOICEVOX voice style " + chosenStyle);
            } else {
                chosenStyle = PRIMARY_STYLE_ID;
            }
            ensureModelForStyle(built, chosenStyle);
            CharacterMeta[] metas = built.metas();
            int[] talkStyles = collectTalkStyleIds(metas);
            if (!containsStyle(talkStyles, chosenStyle)) {
                // Defensive: the bundled VVM lacks the requested style. Fall back within
                // the loaded model (chooseStyleId prefers Nemo 女声1, then any talk style).
                chosenStyle = chooseStyleId(metas);
                ensureModelForStyle(built, chosenStyle);
                talkStyles = collectTalkStyleIds(built.metas());
            }
            synchronized (lifecycleLock) {
                if (!closed) {
                    synthesizer = built;
                    built = null;
                    styleId = chosenStyle;
                    availableStyleIds = talkStyles;
                    sampleRate = OUTPUT_SAMPLE_RATE;
                    ready = true;
                }
            }
            if (ready) AppLogger.i("TTS", "init: VOICEVOX ready (style=" + chosenStyle + ", threads=" + threads + ")");
        } catch (Throwable error) {
            failed = true;
            lastInitError = describeInitError(error);
            AppLogger.e("TTS", "init: VOICEVOX initialization failed", error);
        } finally {
            loading = false;
            initialized.countDown();
            Runnable listener = ready ? readyListener : failListener;
            if (!closed && listener != null) listener.run();
        }
    }

    private Onnxruntime loadOnnxruntime() {
        Optional<Onnxruntime> existing = Onnxruntime.get();
        if (existing != null && existing.isPresent()) return existing.get();

        String fileName = "libvoicevox_onnxruntime.so";
        try {
            String nativeDir = appContext().getApplicationInfo().nativeLibraryDir;
            if (nativeDir != null) {
                File candidate = new File(nativeDir, "libvoicevox_onnxruntime.so");
                if (candidate.isFile()) fileName = candidate.getAbsolutePath();
            }
        } catch (RuntimeException ignored) {
            // Fall back to the linker search path below.
        }
        return Onnxruntime.loadOnce().filename(fileName).perform();
    }

    /**
     * Picks a talk style from the loaded model's metas, preferring VOICEVOX Nemo 女声1
     * (10005), then any other curated Nemo style, then any curated anime style, then the
     * first talk style at all. Only used as a defensive fallback when the requested style
     * is missing from the bundled VVM.
     *
     * <p>A vv-bin VVM reports every style as {@link StyleType#STREAMING_TALK}; no style
     * ever reports {@link StyleType#TALK}, so testing {@code TALK} alone silently fell
     * through to "first style in the model". Both talk types are accepted here.
     */
    private int chooseStyleId(CharacterMeta[] metas) {
        int primary = -1;
        int nemo = -1;
        int anime = -1;
        int firstTalk = -1;
        int firstAny = -1;
        if (metas != null) {
            int characterIndex = 0;
            for (CharacterMeta character : metas) {
                int index = characterIndex++;
                if (character == null || character.styles == null) continue;
                for (StyleMeta style : character.styles) {
                    if (style == null) continue;
                    if (firstAny < 0) firstAny = style.id;
                    if (!isTalkStyle(style.type)) continue;
                    if (firstTalk < 0) firstTalk = style.id;
                    if (style.id == PRIMARY_STYLE_ID) {
                        primary = style.id;
                        Log.i(TAG, "Preferred VOICEVOX style: character[" + index + "] "
                                + character.name + " / " + style.name + " styleId=" + style.id);
                    } else if (nemo < 0 && isNemoStyle(style.id)) {
                        nemo = style.id;
                    } else if (anime < 0 && containsStyle(ANIME_STYLE_IDS, style.id)) {
                        anime = style.id;
                    }
                }
            }
        }
        if (primary >= 0) return primary;
        if (nemo >= 0) {
            Log.i(TAG, "Style " + PRIMARY_STYLE_ID + " not in model, using Nemo style " + nemo);
            return nemo;
        }
        if (anime >= 0) {
            Log.i(TAG, "No Nemo style in model, using anime style " + anime);
            return anime;
        }
        if (firstTalk >= 0) {
            Log.i(TAG, "No curated style found, using first talk style " + firstTalk);
            return firstTalk;
        }
        if (firstAny >= 0) {
            Log.w(TAG, "No talk style found, falling back to style " + firstAny);
            return firstAny;
        }
        Log.w(TAG, "Voice model reported no styles, falling back to " + PRIMARY_STYLE_ID);
        return PRIMARY_STYLE_ID;
    }

    /** vv-bin VVMs report {@code STREAMING_TALK}; frame-decode VVMs report {@code TALK}. */
    private static boolean isTalkStyle(StyleType type) {
        return type == StyleType.TALK || type == StyleType.STREAMING_TALK;
    }

    // ------------------------------------------------------------------
    // One-time asset extraction
    // ------------------------------------------------------------------

    private void cleanupLegacyStorage() {
        Context base = appContext();
        // v1.4 kept its old voice model and dictionaries under files/tts; drop them so an
        // in-place upgrade does not leave ~30 MB of unused files behind.
        deleteLegacy(new File(base.getFilesDir(), "tts"), "v1.4 TTS files");
        // The old single-VVM builds unpacked into tts_v15 (n0.vvm) and tts_v16 (0.vvm).
        // v4.2.0 unpacks lazily into tts_v17 instead, so both legacy directories are dead
        // weight (~60 MB each) and their cached WAVs must never be replayed.
        deleteLegacy(new File(base.getFilesDir(), "tts_v15"), "legacy n0.vvm model dir");
        deleteLegacy(new File(base.getFilesDir(), "tts_v16"), "legacy 0.vvm model dir");
        File cacheRoot = base.getCacheDir();
        if (cacheRoot != null) {
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v1"), "old slurred WAV cache");
            // v3 added the amp wake-up lead-in and the isolated-kana onset stretch, so every
            // v2 clip was rendered without them: replaying one would bring the clipped き back.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v2"), "pre-wake-lead WAV cache");
            // v4 stopped splitting Japanese long vowels (せい → "se - i", おう → "o - u"),
            // so every v3 clip of がくせい / ありがとう carries the choppy hiatus stretch
            // and must be regenerated instead of replayed.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v3"), "choppy long-vowel WAV cache");
            // v5 fixed the comma-chopped learner spacing (は→wa / へ→e), softened the
            // short-word prosody and stopped forcing slow playback at the user's chosen
            // 1.0x / 1.2x speed, so every v4 clip must regenerate immediately too.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v4"), "old v4 WAV cache");
            // v6 restored 100% native Tokyo prosody: no mutated consonant/vowel lengths,
            // no forced intonationScale, no wrong mora-1 accent on bare-vowel words and
            // no hiragana rewrite of unambiguous kanji, so every distorted v5 clip must
            // wipe and regenerate immediately as well.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v5"), "old v5 WAV cache");
            // v7 (v4.2.0 Dual-VVM) changed the default voice to Nemo 女声1 and added the
            // PCM RMS loudness calibration plus explicit accent/reading cache keys, so
            // every uncalibrated v6 clip must wipe and regenerate immediately too.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v6"), "old v6 WAV cache");
        }
    }

    private static void deleteLegacy(File dir, String what) {
        if (dir == null || !dir.exists()) return;
        deleteRecursively(dir);
        Log.i(TAG, "Removed obsolete " + what + " (" + dir.getName() + ")");
    }

    /**
     * Lazily unpacks ONE bundled VVM ({@code tts/n0.vvm} or {@code tts/0.vvm}) into
     * {@code filesDir/tts_v17}. Only the VVM carrying the active style is ever copied;
     * the other stays in the APK until a hot-swap needs it. Each VVM gets its own
     * completion marker so a partial copy of one never invalidates the other.
     */
    private File ensureVoiceModel(String asset, String name) throws IOException {
        File dir = ensureTtsDir();
        File target = new File(dir, name);
        File marker = new File(dir, "." + name + ".ok");
        long assetSize = assetLength(asset);

        boolean complete = target.isFile() && target.length() > 0 && marker.isFile()
                && (assetSize <= 0 || target.length() == assetSize);
        if (complete) return target;

        if (marker.exists() && !marker.delete()) throw new IOException("Cannot invalidate TTS marker");
        File temporary = new File(dir, name + ".tmp");
        if (temporary.exists() && !temporary.delete()) throw new IOException("Cannot remove stale voice model");
        try {
            try (InputStream input = appContext().getAssets().open(asset);
                 FileOutputStream output = new FileOutputStream(temporary)) {
                copy(input, output);
                output.getFD().sync();
            }
            if (assetSize > 0 && temporary.length() != assetSize) {
                throw new IOException("Incomplete voice model copy");
            }
            if (target.exists() && !target.delete()) throw new IOException("Cannot replace voice model");
            try {
                Os.rename(temporary.getAbsolutePath(), target.getAbsolutePath());
            } catch (Exception renameFailed) {
                Log.w(TAG, "Atomic voice model rename failed, retrying", renameFailed);
                if (!temporary.renameTo(target)) throw new IOException("Cannot move voice model into place");
            }
            if (!marker.createNewFile() && !marker.isFile()) {
                throw new IOException("Cannot mark voice model as complete");
            }
            Log.i(TAG, "Unpacked VOICEVOX " + name + " (" + target.length() + " bytes)");
        } finally {
            if (temporary.exists()) temporary.delete();
        }
        return target;
    }

    /**
     * Dual-VVM hot-swap (RAM-safe). Makes sure the synthesizer has exactly the VVM that
     * carries {@code style} loaded: if the resident model already matches, this is a
     * no-op; otherwise the old model is UNLOADED FIRST (so ~60 MB of weights stay
     * resident instead of ~130 MB), the needed VVM is lazily unpacked, and the new model
     * is loaded. Runs only on the init/synth worker thread, after initialization has
     * completed, so native model access is never concurrent.
     *
     * <p>If the new model fails to load, the previous VVM is reloaded best-effort so the
     * app keeps speaking with the old voice, and the failure is rethrown to the caller.
     */
    private void ensureModelForStyle(Synthesizer engine, int style) throws Exception {
        String asset = assetForStyle(style);
        String name = ASSET_NEMO_VVM.equals(asset) ? NEMO_VVM_NAME : ANIME_VVM_NAME;
        UUID currentId;
        String currentAsset;
        synchronized (lifecycleLock) {
            currentId = loadedModelId;
            currentAsset = loadedVvmAsset;
        }
        if (currentId != null && asset.equals(currentAsset) && engine.isLoadedVoiceModel(currentId)) {
            return;
        }

        File vvm = ensureVoiceModel(asset, name);
        AppLogger.i("TTS", "model: hot-swap to " + name + " for style " + style
                + " (" + vvm.length() + " bytes)");
        if (currentId != null && engine.isLoadedVoiceModel(currentId)) {
            engine.unloadVoiceModel(currentId);
            synchronized (lifecycleLock) {
                loadedModelId = null;
                loadedVvmAsset = null;
            }
        }
        try (VoiceModelFile model = new VoiceModelFile(vvm.getAbsolutePath())) {
            engine.loadVoiceModel(model).onExisting(OnExistingVoiceModelId.SKIP).perform();
            int[] talkStyles = collectTalkStyleIds(engine.metas());
            synchronized (lifecycleLock) {
                loadedModelId = model.id;
                loadedVvmAsset = asset;
                availableStyleIds = talkStyles;
            }
            AppLogger.i("TTS", "model: loaded " + name + " (id=" + model.id
                    + ", talkStyles=" + talkStyles.length + ")");
        } catch (Throwable loadFailed) {
            // Best effort: put the previous voice back so the app keeps speaking.
            if (currentAsset != null) {
                String oldName = ASSET_NEMO_VVM.equals(currentAsset) ? NEMO_VVM_NAME : ANIME_VVM_NAME;
                try {
                    File old = ensureVoiceModel(currentAsset, oldName);
                    try (VoiceModelFile restore = new VoiceModelFile(old.getAbsolutePath())) {
                        engine.loadVoiceModel(restore).onExisting(OnExistingVoiceModelId.SKIP).perform();
                        synchronized (lifecycleLock) {
                            loadedModelId = restore.id;
                            loadedVvmAsset = currentAsset;
                            availableStyleIds = collectTalkStyleIds(engine.metas());
                        }
                    }
                    AppLogger.w("TTS", "model: hot-swap failed, restored " + oldName, loadFailed);
                } catch (Throwable restoreFailed) {
                    AppLogger.e("TTS", "model: hot-swap failed and restore failed", restoreFailed);
                }
            }
            if (loadFailed instanceof Exception) throw (Exception) loadFailed;
            throw new IOException("Voice model hot-swap failed", loadFailed);
        }
    }

    private File ensureDictionary() throws IOException {
        File dir = ensureTtsDir();
        File root = new File(dir, DICT_NAME);
        File marker = new File(root, MARKER_NAME);
        if (marker.isFile()) {
            File existing = findDictionaryDir(root);
            if (existing != null) return existing;
        }

        File temporary = new File(dir, DICT_NAME + ".tmp");
        deleteRecursively(temporary);
        if (!temporary.isDirectory() && !temporary.mkdirs() && !temporary.isDirectory()) {
            throw new IOException("Cannot create " + temporary);
        }

        int files = 0;
        try {
            try (ZipInputStream zip = new ZipInputStream(
                    new BufferedInputStream(appContext().getAssets().open(ASSET_DICT)))) {
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    String name = entry.getName();
                    if (name != null) {
                        name = name.replace('\\', '/');
                        while (name.startsWith("./")) name = name.substring(2);
                        if (!name.isEmpty()) {
                            if (name.startsWith("/") || name.contains("../") || name.equals("..") || name.equals(".")) {
                                throw new IOException("Unsafe dictionary entry: " + name);
                            }
                            File output = new File(temporary, name);
                            String canonicalRoot = temporary.getCanonicalPath();
                            String canonicalOutput = output.getCanonicalPath();
                            if (!canonicalOutput.equals(canonicalRoot)
                                    && !canonicalOutput.startsWith(canonicalRoot + File.separator)) {
                                throw new IOException("Dictionary entry escapes target: " + name);
                            }
                            if (entry.isDirectory()) {
                                if (!output.isDirectory() && !output.mkdirs() && !output.isDirectory()) {
                                    throw new IOException("Cannot create " + output);
                                }
                            } else {
                                File parent = output.getParentFile();
                                if (parent != null && !parent.isDirectory() && !parent.mkdirs()
                                        && !parent.isDirectory()) {
                                    throw new IOException("Cannot create " + parent);
                                }
                                try (OutputStream stream = new FileOutputStream(output)) {
                                    copy(zip, stream);
                                }
                                files++;
                            }
                        }
                    }
                    zip.closeEntry();
                }
            }
            if (files == 0) throw new IOException("OpenJTalk dictionary archive is empty");
            if (findDictionaryDir(temporary) == null) {
                throw new IOException("sys.dic missing from the OpenJTalk dictionary archive");
            }
        } catch (IOException | RuntimeException error) {
            deleteRecursively(temporary);
            throw error;
        }

        deleteRecursively(root);
        try {
            Os.rename(temporary.getAbsolutePath(), root.getAbsolutePath());
        } catch (Exception renameFailed) {
            Log.w(TAG, "Atomic dictionary rename failed, retrying", renameFailed);
            if (!temporary.renameTo(root)) {
                deleteRecursively(temporary);
                throw new IOException("Cannot move OpenJTalk dictionary into place");
            }
        }

        File dicDir = findDictionaryDir(root);
        if (dicDir == null) throw new IOException("sys.dic missing after dictionary extraction");
        if (!marker.createNewFile() && !marker.isFile()) {
            throw new IOException("Cannot mark OpenJTalk dictionary as complete");
        }
        Log.i(TAG, "Unpacked OpenJTalk dictionary (" + files + " files)");
        return dicDir;
    }

    private File ensureTtsDir() throws IOException {
        File dir = new File(appContext().getFilesDir(), TTS_DIR);
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("Cannot create TTS directory " + dir);
        }
        return dir;
    }

    private long assetLength(String asset) {
        try (AssetFileDescriptor descriptor = appContext().getAssets().openFd(asset)) {
            return descriptor.getLength();
        } catch (IOException error) {
            return -1L;
        }
    }

    /** The directory that directly contains sys.dic (the zip may wrap one folder). */
    private static File findDictionaryDir(File root) {
        if (root == null || !root.isDirectory()) return null;
        if (new File(root, "sys.dic").isFile()) return root;
        File[] children = root.listFiles();
        if (children != null) {
            for (File child : children) {
                if (child.isDirectory() && new File(child, "sys.dic").isFile()) return child;
            }
        }
        return null;
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        if (!file.delete() && file.exists()) Log.w(TAG, "Could not delete " + file);
    }

    private static void copy(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        int size;
        while ((size = input.read(buffer)) != -1) output.write(buffer, 0, size);
    }

    // ------------------------------------------------------------------
    // Synthesis and playback
    // ------------------------------------------------------------------

    /**
     * Queues one utterance without an explicit accent (accent = -1, no reading). Kept for
     * source compatibility; delegates to
     * {@link #speak(String, float, boolean, int, String, int, Callback)}.
     */
    public boolean speak(String text, float rate, boolean isKana, int id, Callback callback) {
        return speak(text, rate, isKana, -1, "", id, callback);
    }

    /**
     * Queues one utterance. The engine waits (briefly) for initialization, hot-swaps to
     * the VVM carrying the active style if needed, then synthesizes and plays it. Older
     * requests are cancelled the moment this is called.
     *
     * @param accent  explicit Tokyo accent nucleus (0 = 平板, 1 = 頭高, ...); a negative
     *                value disables the explicit-accent path.
     * @param reading exact kana reading of {@code text}; used together with {@code accent}
     *                through {@link JaG2p#toAccentedAquesTalkKana(String, int)}. Null/empty
     *                or non-katakana readings fall back to the OpenJTalk text query.
     * @return true when the request was accepted, false when the engine is closed.
     */
    public boolean speak(String text, float rate, boolean isKana, int accent, String reading,
                         int id, Callback callback) {
        if (closed) return false;
        warmUp();

        final int myGeneration = interrupt();
        final String value = text == null ? "" : text;
        final String readingValue = reading == null ? "" : reading;
        final Callback cb = callback == null ? NOOP : callback;
        try {
            synthExecutor.execute(() -> synthesize(value, rate, isKana, accent, readingValue, id, cb, myGeneration));
            return true;
        } catch (RejectedExecutionException error) {
            Log.w(TAG, "TTS worker is closed", error);
            return false;
        }
    }

    private void synthesize(String text, float rate, boolean isKana, int accent, String reading,
                            int id, Callback callback, int myGeneration) {
        try {
            long deadline = SystemClock.elapsedRealtime() + INIT_WAIT_MS;
            while (loading && isCurrent(myGeneration) && SystemClock.elapsedRealtime() < deadline) {
                initialized.await(50, TimeUnit.MILLISECONDS);
            }
            if (!isCurrent(myGeneration)) return;

            Synthesizer engine;
            int style;
            synchronized (lifecycleLock) {
                engine = synthesizer;
                style = styleId;
            }
            if (!ready || engine == null) {
                callback.onError(id, failed ? "speech engine failed to load" : "speech engine not ready");
                return;
            }

            // Dual-VVM hot-swap: if the learner picked a style from the other VVM, unload
            // the resident model and lazily unpack + load the needed one before rendering.
            ensureModelForStyle(engine, style);

            // An explicit accent + reading applies to the WHOLE word, so it is never split.
            boolean explicitAccent = accent >= 0 && reading != null && !reading.trim().isEmpty();
            String cleaned = JaG2p.cleanJapanese(text);
            List<String> chunks = (isKana || explicitAccent)
                    ? Collections.singletonList(cleaned)
                    : JaG2p.splitChunks(cleaned, TEXT_CHUNK_CHARS);
            if (chunks.isEmpty()) {
                callback.onError(id, "nothing to speak");
                return;
            }

            int rateBucket = Math.round(clampRate(rate) * 20f);
            boolean started = false;
            for (String chunk : chunks) {
                if (!isCurrent(myGeneration)) return;
                String phrase = chunk.trim();
                if (phrase.isEmpty() || !JAPANESE.matcher(phrase).find()) continue;

                String persistentKey = diskKey(phrase, rateBucket, isKana, style, accent, reading);
                String key = persistentKey;
                // The style id, accent and reading keep per-voice / per-accent clips apart
                // even in the SHA-256-unavailable fallback, mirroring diskKey(...).
                if (key == null) {
                    key = (isKana ? "K:" : "T:") + rateBucket + ":s" + style
                            + ":a" + accent + ":" + reading + ":" + phrase;
                }
                PcmAudio audio = cacheGet(key);
                if (audio == null && persistentKey != null) {
                    // RAM miss: a WAV from a previous app run may already be on disk.
                    audio = diskGet(persistentKey);
                    if (audio != null) cachePut(key, audio);
                }
                if (audio == null) {
                    try {
                        AppLogger.i("TTS", "synth: chunk start style=" + style + " isKana=" + isKana + " len=" + phrase.length());
                        audio = synthesizeChunk(engine, style, phrase, rate, isKana, accent, reading);
                        AppLogger.i("TTS", "synth: chunk done samples=" + (audio == null ? 0 : audio.samples.length));
                    } catch (Throwable chunkFailed) {
                        // A single odd sentence must not silence the rest of the utterance.
                        AppLogger.w("TTS", "synth: chunk failed phrase=" + phrase, chunkFailed);
                        continue;
                    }
                    if (audio == null || audio.samples.length == 0) continue;
                    cachePut(key, audio);
                    if (persistentKey != null) diskPut(persistentKey, audio);
                    // The WAV bytes are no longer needed once they are safely on disk.
                    audio.wav = null;
                }
                if (!isCurrent(myGeneration)) return;
                if (!started) {
                    started = true;
                    callback.onStart(id);
                }
                AppLogger.i("TTS", "play: AudioTrack start sr=" + audio.sampleRate + " samples=" + audio.samples.length);
                if (!play(audio, myGeneration, callback, id)) {
                    AppLogger.w("TTS", "play: AudioTrack returned false id=" + id);
                    if (isCurrent(myGeneration)) callback.onError(id, "audio playback failed");
                    return;
                }
            }

            if (!started) {
                callback.onError(id, "no audio produced");
                return;
            }
            if (isCurrent(myGeneration)) callback.onDone(id);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (Throwable error) {
            AppLogger.e("TTS", "synth: VOICEVOX synthesis failed id=" + id, error);
            if (isCurrent(myGeneration)) {
                callback.onError(id, error.getClass().getSimpleName() + ": " + error.getMessage());
            }
        }
    }

    private PcmAudio synthesizeChunk(Synthesizer engine, int style, String text, float rate,
                                     boolean isKana, int accent, String reading) throws Exception {
        AudioQuery query;
        // v4.2.0 explicit Tokyo pitch accent: when the caller supplies an accent nucleus
        // and an exact kana reading, render the reading through the AquesTalk-like kana
        // query with exactly one apostrophe at the nucleus (JaG2p.toAccentedAquesTalkKana).
        // 青 あお 1 → ア'オ, 青い あおい 2 → アオ'イ, 飴 あめ 0 → アメ', 橋 はし 2 → ハシ'.
        boolean kanaAccentApplied = false;
        boolean connected = !isKana && JaProsody.naturalQuery(text);
        String accentedKana = (!connected && accent >= 0 && reading != null && !reading.trim().isEmpty())
                ? JaG2p.toAccentedAquesTalkKana(reading, accent) : null;
        String aquesTalk = JaG2p.toAquesTalkKana(text);
        if (accentedKana != null) {
            try {
                query = engine.createAudioQueryFromKana(accentedKana, style);
                kanaAccentApplied = true;
            } catch (Exception kanaFailed) {
                Log.d(TAG, "Accented kana rejected (\"" + accentedKana + "\"), using text query", kanaFailed);
                query = engine.createAudioQuery(text, style);
            }
        } else if (isKana && aquesTalk != null) {
            // ONLY a single isolated 1-mora kana uses the plain kana query. Every 2+ mora
            // word (あお / あおい / いえ / うえ / がくせい, ...) and every sentence goes
            // directly through OpenJTalk createAudioQuery(text, style) for authentic Tokyo
            // pitch accent (青い L-H-L, 家 L-H, 上 L-H) — never a forced mora-1 nucleus.
            try {
                query = engine.createAudioQueryFromKana(aquesTalk, style);
            } catch (Exception kanaFailed) {
                Log.d(TAG, "AquesTalk kana rejected (\"" + aquesTalk + "\"), using text query", kanaFailed);
                query = engine.createAudioQuery(text, style);
            }
        } else {
            query = engine.createAudioQuery(text, style);
        }
        // Ask VOICEVOX to infer timing and F0 for the corrected phrase as one unit.
        if (connected && JaProsody.repair(text, query.accentPhrases)) {
            query.accentPhrases = engine.replaceMoraData(query.accentPhrases, style);
        }
        // The user's exact chosen rate — never overridden by any tuning below.
        query.speedScale = clampRate(rate);
        // Clean gentle padding: a lone kana starts right after a fresh AudioTrack and
        // the phone amp's unmute ramp, so it gets a slightly longer silent head (plus
        // the ±2 LSB wake dither prepended at playback). Words and sentences keep a
        // short, natural pad.
        if (isKana || countMoras(query) <= 1) {
            query.prePhonemeLength = 0.16;
            query.postPhonemeLength = 0.18;
        } else {
            query.prePhonemeLength = 0.08;
            query.postPhonemeLength = 0.12;
        }
        query.outputSamplingRate = OUTPUT_SAMPLE_RATE;
        query.outputStereo = false;
        tuneQueryForLearnerClarity(query, isKana, kanaAccentApplied ? accent : -1, style);
        // Derived from the tuned query, so it always matches the audio being synthesized.
        String timingsJson = extractTimingsJson(query);
        AppLogger.i("TTS", "synth: AudioQuery OK, calling synthesis (style=" + style
                + ", accentKana=" + kanaAccentApplied + ")");

        // A word drill (isolated kana or explicit accent) is never a question: no upspeak.
        byte[] wav = engine.synthesis(query, style)
                .interrogativeUpspeak(!isKana && !kanaAccentApplied).perform();
        AppLogger.i("TTS", "synth: synthesis OK wavBytes=" + (wav == null ? 0 : wav.length));
        PcmAudio parsed = parseWav(wav);
        // PCM RMS loudness calibration: every voice (Nemo / anime) reaches the speaker at
        // the same calibrated loudness, with a peak ceiling that prevents clipping.
        short[] calibrated = calibrateRms(parsed.samples);
        return new PcmAudio(calibrated, parsed.sampleRate, wav, timingsJson);
    }

    /**
     * Normalises one clip to {@link #TARGET_RMS} (≈ -20 dBFS) with a clamped gain and a
     * hard peak ceiling ({@link #RMS_PEAK_CEILING}). Near-silent clips (RMS <= 1 LSB) are
     * left untouched so breath / dither is never amplified. The operation is a fixed
     * point (an already-calibrated clip gets gain ≈ 1), so cached replays can safely run
     * through it again in {@link #diskGet(String)}.
     */
    private static short[] calibrateRms(short[] samples) {
        if (samples == null || samples.length == 0) return samples;
        double sumSquares = 0.0;
        int activeCount = 0;
        int peak = 0;
        for (short sample : samples) {
            int value = sample;
            int abs = value < 0 ? -value : value;
            if (abs > peak) peak = abs;
            if (abs > 350) {
                sumSquares += (double) value * value;
                activeCount++;
            }
        }
        if (activeCount < 320 || peak <= 0) return samples;
        double rms = Math.sqrt(sumSquares / activeCount);
        if (!(rms > 120.0)) return samples;
        double gain = TARGET_RMS / rms;
        gain = Math.max(RMS_GAIN_MIN, Math.min(RMS_GAIN_MAX, gain));
        if (peak * gain > RMS_PEAK_CEILING) gain = (double) RMS_PEAK_CEILING / peak;
        if (Math.abs(gain - 1.0) < 0.02) return samples;
        short[] out = new short[samples.length];
        for (int i = 0; i < samples.length; i++) {
            int value = (int) Math.round(samples[i] * gain);
            out[i] = (short) Math.max(-32000, Math.min(32000, value));
        }
        return out;
    }

    /**
     * Converts the VOICEVOX mora lengths into a compact karaoke timeline for one chunk.
     * Deliberately best-effort: any malformed query simply yields {@code null} and the
     * audio still plays exactly as before.
     */
    private static String extractTimingsJson(AudioQuery query) {
        try {
            if (query == null || query.accentPhrases == null) return null;
            double scale = query.speedScale;
            if (!(scale > 0.0) || Double.isNaN(scale) || Double.isInfinite(scale)) scale = 1.0;
            // play() prepends LEAD_WAKE_MS of (dither-then-zero) silence to every clip, so
            // the karaoke timeline starts that much later than the VOICEVOX query does.
            double cursorMs = LEAD_WAKE_MS + (saneSeconds(query.prePhonemeLength) / scale) * 1000.0;
            StringBuilder json = new StringBuilder(256);
            json.append('[');
            boolean any = false;
            for (AccentPhrase phrase : query.accentPhrases) {
                if (phrase == null || phrase.moras == null) continue;
                for (Mora mora : phrase.moras) {
                    if (mora == null) continue;
                    double consonant = 0.0;
                    if (mora.consonantLength != null) {
                        double value = mora.consonantLength.doubleValue();
                        if (value > 0.0 && !Double.isNaN(value) && !Double.isInfinite(value)) {
                            consonant = value;
                        }
                    }
                    double vowel = mora.vowelLength;
                    if (!(vowel > 0.0) || Double.isNaN(vowel) || Double.isInfinite(vowel)) vowel = 0.0;
                    double durationMs = ((consonant + vowel) / scale) * 1000.0;
                    if (!(durationMs >= 0.0) || Double.isInfinite(durationMs)) durationMs = 0.0;

                    if (any) json.append(',');
                    any = true;
                    json.append("{\"t\":").append(jsonQuote(mora.text == null ? "" : mora.text))
                            .append(",\"s\":").append(Math.round(cursorMs))
                            .append(",\"e\":").append(Math.round(cursorMs + durationMs))
                            .append('}');
                    cursorMs += durationMs;
                }
                if (phrase.pauseMora != null) {
                    double pause = phrase.pauseMora.vowelLength;
                    if (pause > 0.0 && !Double.isNaN(pause) && !Double.isInfinite(pause)) {
                        cursorMs += (pause / scale) * 1000.0;
                    }
                }
            }
            if (!any) return null;
            return json.append(']').toString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    /**
     * Guards a single isolated 1-mora kana (き, か, ふ, きゃ, え, ...) and, since v4.2.0,
     * explicit-accent kana words (anti-breathy voicing guard only).
     *
     * <p>Every word of two or more morae WITHOUT an explicit accent and every sentence
     * returns immediately with the query completely untouched: VOICEVOX Core 0.17.1
     * already delivers 100% pure, studio-trained native voice actor prosody with
     * authentic Tokyo pitch accent (青い L-H-L, 家 L-H, 上 L-H, accurate kanji accent
     * from OpenJTalk's MeCab dictionary). Mutating consonantLength, vowelLength, pitch,
     * intonationScale or speedScale on those queries distorted the native reading, so
     * none of them is ever changed here for totalMoras >= 2.
     *
     * <p>An explicit-accent word of two or more morae keeps its native lengths and its
     * accent contour; only devoiced high vowels are re-voiced and zero-pitch (breathy)
     * morae are lifted, so the drill never renders as a whisper.
     *
     * <p>An isolated kana has no neighbouring mora to carry it: the onset burst itself is
     * stretched ({@link #tuneOnset(Mora, boolean)} with {@code isolated = true}) and the
     * vowel gets a full beat, so a phone speaker's amp ramp cannot eat the /k/ of き and
     * leave a bare い. A hard pitch floor plus a slight pitch-scale lift keep a lone え
     * voiced instead of collapsing into a breathy, whisper-only ("息だけ") rendering, and
     * a small volume lift keeps it audible. The user's chosen speed stays exactly
     * {@code clampRate(rate)} as set by {@link #synthesizeChunk}.
     *
     * <p>Only the query is changed; {@link #extractTimingsJson(AudioQuery)} runs on the
     * tuned values, so the karaoke timeline still matches the rendered audio.
     */
    private static void tuneQueryForLearnerClarity(AudioQuery query, boolean isKana, int explicitAccent, int style) {
        if (query == null || query.accentPhrases == null) return;

        int totalMoras = countMoras(query);
        if (totalMoras <= 0) return;

        // Universal anti-breathy F0 floor for 2+ mora words & sentences: prevents
        // low-pitch vowels (such as the trailing お of あお) from collapsing into
        // whispery "息だけ" air on either 0.vvm or Nemo voices.
        if (totalMoras >= 2) {
            double breathyFloor = (style < 10000) ? 5.65 : ((style >= 10000 && style <= 10002) ? 4.55 : 5.25);
            for (AccentPhrase phrase : query.accentPhrases) {
                if (phrase == null || phrase.moras == null) continue;
                for (Mora mora : phrase.moras) {
                    if (mora == null) continue;
                    if (explicitAccent >= 0) {
                        if ("I".equals(mora.vowel)) mora.vowel = "i";
                        else if ("U".equals(mora.vowel)) mora.vowel = "u";
                        if (!(mora.pitch > 0.0)) mora.pitch = breathyFloor;
                    }
                    if (mora.pitch > 0.0 && mora.pitch < breathyFloor) {
                        mora.pitch = breathyFloor;
                    }
                }
            }

            if (explicitAccent >= 0 && !isKana) {
                // Vivid yet natural Tokyo pitch-accent contrast for single vocabulary drills.
                query.intonationScale = 1.15;
                if (query.accentPhrases.size() == 1) {
                    AccentPhrase phrase = query.accentPhrases.get(0);
                    List<Mora> moras = phrase != null ? phrase.moras : null;
                    if (moras != null && moras.size() >= 2) {
                        Mora first = moras.get(0);
                        Mora last = moras.get(moras.size() - 1);
                        // 2-mora H-L words (青 あお ①, 雨 あめ ①, 箸 はし ①): ensure the
                        // anti-breathy floor on mora 2 never flattens the high-to-low drop.
                        if (explicitAccent == 1 && first != null && moras.get(1) != null
                                && first.pitch > 0.0 && moras.get(1).pitch > 0.0
                                && first.pitch < moras.get(1).pitch + 0.34) {
                            first.pitch = moras.get(1).pitch + 0.34;
                        }
                        // Odaka (橋 ②, 花 ②, 家 ②) vs Heiban (端 ⓪, 鼻 ⓪, 飴 ⓪):
                        // Odaka peaks crisply on the final mora ready to drop on a particle,
                        // whereas Heiban stays smooth and level.
                        if (explicitAccent == moras.size() && last != null && last.pitch > 0.0) {
                            last.pitch += 0.16;
                            if (last.vowelLength > 0.0) last.vowelLength *= 0.92;
                        }
                        // Adjacent bare-vowel 2-mora words (あお / あい / あう / いえ / うえ):
                        // give both vowels a clear beat so あ・お stay two crisp morae instead
                        // of smearing into a single merged diphthong.
                        if (moras.size() == 2 && first != null && last != null
                                && (first.consonant == null || first.consonant.isEmpty())
                                && (last.consonant == null || last.consonant.isEmpty())) {
                            first.vowelLength = Math.max(first.vowelLength, 0.135);
                            last.vowelLength = Math.max(last.vowelLength, 0.135);
                        }
                    }
                }
            }
            Log.d(TAG, "tune: moras=" + totalMoras + " accent=" + explicitAccent + " style=" + style);
            return;
        }

        // Isolated one-mora kana only: full onset treatment so a lone え / き never
        // whispers or clips on a phone speaker.
        for (AccentPhrase phrase : query.accentPhrases) {
            if (phrase == null || phrase.moras == null) continue;
            for (Mora curr : phrase.moras) {
                if (curr == null) continue;
                tuneOnset(curr, true);
            }
        }
        // One kana has no neighbouring mora to lean on: slightly louder, with a hard
        // pitch floor so VOICEVOX keeps the lone vowel voiced instead of whispering え.
        // speedScale is deliberately left at the user's exact clampRate(rate).
        query.volumeScale = ISOLATED_VOLUME_SCALE;
        query.pitchScale = Math.max(query.pitchScale, ISOLATED_PITCH_SCALE_FLOOR);
        Log.d(TAG, "tune: moras=1 kana=" + isKana
                + " speed=" + query.speedScale + " intonation=" + query.intonationScale);
    }

    /**
     * Fixes the onset of one mora so a phone speaker cannot swallow it.
     *
     * <p>A devoiced high vowel ({@code "I"}/{@code "U"}) is re-voiced: an isolated kana is
     * read as a deliberate utterance, never as the whispered vowel a sentence may use.
     * Its pitch is also floored at {@link #ISOLATED_PITCH_FLOOR}, so VOICEVOX cannot drop
     * a lone え into the breathy "息だけ" register.
     *
     * <p>The consonant burst is what actually disappears: measured on VOICEVOX Core 0.17.1
     * + 0.vvm, {@code createAudioQueryFromKana("キ'")} sets consonantLength to 0.113 s, for
     * か 0.083 s and for ふ 0.061 s. Stops, affricates and fricatives are stretched to
     * 115-150 ms (the window where /k/, /f/ and /p/ survive a class-D amp ramp), nasals and
     * glides to at least 90 ms. The {@code isolated = false} branch (the safe 85 ms
     * word-initial floor) is a legacy compatibility path and is no longer invoked: words
     * of two or more morae keep the untouched native query.
     */
    private static void tuneOnset(Mora mora, boolean isolated) {
        if (isolated) {
            if ("I".equals(mora.vowel)) {
                mora.vowel = "i";
            } else if ("U".equals(mora.vowel)) {
                mora.vowel = "u";
            }
            if (mora.pitch <= 0.0) mora.pitch = ISOLATED_PITCH;
            // 5.95 is the breathy-voice floor: anything lower and the vocoder may render
            // え as a whisper with no audible F0 at all.
            if (mora.pitch < ISOLATED_PITCH_FLOOR) mora.pitch = ISOLATED_PITCH_FLOOR;
            mora.vowelLength = Math.max(mora.vowelLength, ISOLATED_VOWEL_SECONDS);
        }

        String consonant = mora.consonant;
        if (consonant == null || consonant.isEmpty()) return;
        Double boxed = mora.consonantLength;
        double length = boxed == null ? 0.0 : boxed.doubleValue();
        if (!(length > 0.0) || Double.isNaN(length) || Double.isInfinite(length)) length = 0.0;
        if (isolated) {
            if (isNasalOnset(consonant)) {
                length = Math.max(length * ISOLATED_NASAL_FACTOR, ISOLATED_NASAL_MIN_SECONDS);
            } else {
                length = Math.min(Math.max(length * ISOLATED_CONSONANT_FACTOR,
                        ISOLATED_CONSONANT_MIN_SECONDS), ISOLATED_CONSONANT_MAX_SECONDS);
            }
        } else {
            length = Math.max(length, WORD_ONSET_MIN_SECONDS);
        }
        mora.consonantLength = length;
    }

    /**
     * Stops, affricates and fricatives: noise bursts that a phone amp ramp can erase.
     * Everything that is not a nasal or a glide is treated as one, so an unexpected
     * consonant still gets the strong stretch instead of the gentle one.
     */
    private static boolean isNasalOnset(String consonant) {
        return "n".equals(consonant) || "ny".equals(consonant) || "m".equals(consonant)
                || "my".equals(consonant) || "w".equals(consonant) || "y".equals(consonant);
    }

    /** Total spoken morae across all accent phrases, pauses excluded. */
    private static int countMoras(AudioQuery query) {
        if (query == null || query.accentPhrases == null) return 0;
        int total = 0;
        for (AccentPhrase phrase : query.accentPhrases) {
            if (phrase == null || phrase.moras == null) continue;
            total += phrase.moras.size();
        }
        return total;
    }

    private static double saneSeconds(double value) {
        if (!(value > 0.0) || Double.isNaN(value) || Double.isInfinite(value) || value > 60.0) return 0.0;
        return value;
    }

    /** Clamps the UI speech rate to the range VOICEVOX can render naturally. */
    public static float clampRate(float rate) {
        if (Float.isNaN(rate) || rate <= 0f) return 0.92f;
        return Math.max(0.5f, Math.min(2.0f, rate));
    }

    private PcmAudio cacheGet(String key) {
        synchronized (cache) {
            return cache.get(key);
        }
    }

    private void cachePut(String key, PcmAudio audio) {
        synchronized (cache) {
            cache.put(key, audio);
        }
    }

    private void cacheClear() {
        synchronized (cache) {
            cache.clear();
        }
    }

    // ------------------------------------------------------------------
    // Persistent disk cache (WAV + karaoke timings)
    // ------------------------------------------------------------------

    /**
     * SHA-256 of the exact synthesis inputs. Including the kana/text flag, style id and
     * the explicit accent + reading keeps kana, word and per-accent clips (and both
     * VVMs' voices) from ever colliding.
     */
    private static String diskKey(String text, int rateBucket, boolean isKana, int style,
                                  int accent, String reading) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            String raw = (JaProsody.naturalQuery(text) ? "connected1|" : "") + text + "|" + rateBucket + "|" + (isKana ? "k" : "t")
                    + "|s" + style + "|a" + accent + "|" + (reading == null ? "" : reading);
            byte[] hash = digest.digest(raw.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte value : hash) {
                int nibble = value & 0xFF;
                if (nibble < 16) hex.append('0');
                hex.append(Integer.toHexString(nibble));
            }
            return hex.toString();
        } catch (Throwable unavailable) {
            Log.w(TAG, "SHA-256 unavailable; persistent WAV cache disabled", unavailable);
            return null;
        }
    }

    private File diskCacheDir() {
        try {
            Context base = appContext();
            if (base == null) return null;
            File cacheRoot = base.getCacheDir();
            if (cacheRoot == null) return null;
            File dir = new File(cacheRoot, DISK_CACHE_DIR);
            if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) return null;
            return dir;
        } catch (Throwable unavailable) {
            return null;
        }
    }

    /** Returns a clip from {@code <hash>.wav}/{@code <hash>.json}, or null on any problem. */
    private PcmAudio diskGet(String key) {
        if (key == null) return null;
        synchronized (diskLock) {
            File dir = null;
            try {
                dir = diskCacheDir();
                if (dir == null) return null;
                File wavFile = new File(dir, key + ".wav");
                if (!wavFile.isFile()) return null;
                File jsonFile = new File(dir, key + ".json");

                byte[] wav = readFile(wavFile, DISK_WAV_MAX_BYTES);
                if (wav == null) return null;
                PcmAudio parsed = parseWav(wav);
                if (parsed.samples.length == 0) return null;
                // The cached WAV bytes are the raw VOICEVOX render; re-apply the RMS
                // calibration (a fixed point for already-calibrated clips) so replays
                // match freshly synthesized audio exactly.
                parsed = new PcmAudio(calibrateRms(parsed.samples), parsed.sampleRate);

                String timings = null;
                if (jsonFile.isFile()) {
                    byte[] jsonBytes = readFile(jsonFile, DISK_JSON_MAX_BYTES);
                    if (jsonBytes != null) {
                        String candidate = new String(jsonBytes, StandardCharsets.UTF_8).trim();
                        if (candidate.startsWith("[") && candidate.endsWith("]")) timings = candidate;
                    }
                }
                // LRU: refresh the timestamp used by eviction. Metadata failures are
                // irrelevant to playback and must not discard a good clip.
                try {
                    long now = System.currentTimeMillis();
                    wavFile.setLastModified(now);
                    if (timings != null) jsonFile.setLastModified(now);
                } catch (Throwable ignored) {
                }
                return new PcmAudio(parsed.samples, parsed.sampleRate, null, timings);
            } catch (Throwable corrupt) {
                // A partially written entry must be ignored, never allowed to break playback.
                try {
                    if (dir != null) {
                        new File(dir, key + ".wav").delete();
                        new File(dir, key + ".json").delete();
                    }
                } catch (Throwable ignored) {
                }
                Log.w(TAG, "Discarding unreadable WAV cache entry", corrupt);
                return null;
            }
        }
    }

    /** Writes one clip atomically (temp file + rename), then occasionally evicts old files. */
    private void diskPut(String key, PcmAudio audio) {
        if (key == null || audio == null || audio.wav == null || audio.wav.length == 0) return;
        synchronized (diskLock) {
            File dir = diskCacheDir();
            if (dir == null) return;
            try {
                writeAtomic(new File(dir, key + ".wav"), audio.wav);
                File jsonFile = new File(dir, key + ".json");
                String timings = audio.timingsJson;
                if (timings != null && !timings.isEmpty() && timings.length() <= DISK_JSON_MAX_BYTES) {
                    writeAtomic(jsonFile, timings.getBytes(StandardCharsets.UTF_8));
                } else if (jsonFile.exists()) {
                    jsonFile.delete();
                }
                diskWrites++;
                if (diskWrites % DISK_EVICT_EVERY_WRITES == 0) evictDiskCache(dir);
            } catch (Throwable ioFailure) {
                // The disk cache is an optimisation only; synthesis remains authoritative.
                Log.w(TAG, "WAV cache write failed", ioFailure);
            }
        }
    }

    /** Keeps the persistent cache under 24 MB, deleting least-recently-modified files first. */
    private void evictDiskCache(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length == 0) return;
        long total = 0L;
        List<File> entries = new ArrayList<File>(files.length);
        long now = System.currentTimeMillis();
        for (File file : files) {
            if (file == null || !file.isFile()) continue;
            String name = file.getName();
            if (name.endsWith(".tmp")) {
                if (now - file.lastModified() > 60000L) file.delete();
                continue;
            }
            if (name.endsWith(".wav") || name.endsWith(".json")) {
                total += file.length();
                entries.add(file);
            }
        }
        if (total <= DISK_CACHE_MAX_BYTES) return;

        Collections.sort(entries, new Comparator<File>() {
            @Override
            public int compare(File left, File right) {
                long a = left.lastModified();
                long b = right.lastModified();
                if (a < b) return -1;
                if (a > b) return 1;
                return left.getName().compareTo(right.getName());
            }
        });
        for (File file : entries) {
            if (total <= DISK_CACHE_MAX_BYTES) break;
            long length = file.length();
            if (file.delete()) total -= length;
        }
    }

    private static void writeAtomic(File target, byte[] data) throws IOException {
        File directory = target.getParentFile();
        if (directory == null) throw new IOException("Cache file has no parent directory");
        File temporary = new File(directory, target.getName() + ".tmp");
        FileOutputStream output = null;
        try {
            output = new FileOutputStream(temporary);
            output.write(data);
            output.getFD().sync();
            output.close();
            output = null;
            if (!temporary.renameTo(target)) {
                if (target.exists() && !target.delete()) {
                    throw new IOException("Cannot replace " + target);
                }
                if (!temporary.renameTo(target)) {
                    throw new IOException("Cannot rename " + temporary);
                }
            }
        } finally {
            if (output != null) {
                try {
                    output.close();
                } catch (IOException ignored) {
                }
            }
            if (temporary.exists()) temporary.delete();
        }
    }

    private static byte[] readFile(File file, int maxBytes) throws IOException {
        long length = file.length();
        if (length <= 0L || length > maxBytes) return null;
        ByteArrayOutputStream output = new ByteArrayOutputStream((int) length);
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[16 * 1024];
            int total = 0;
            int read;
            while ((read = input.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) return null;
                output.write(buffer, 0, read);
            }
        }
        return output.toByteArray();
    }

    private boolean play(PcmAudio audio, int myGeneration, Callback callback, int id)
            throws InterruptedException {
        if (audio == null || audio.samples.length == 0 || !isCurrent(myGeneration)) return false;
        int rate = audio.sampleRate > 0 ? audio.sampleRate : sampleRate;
        int minBuffer = AudioTrack.getMinBufferSize(
                rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        if (minBuffer <= 0) minBuffer = Math.max(2048, rate / 2);

        // A streaming AudioTrack discards whatever is still queued when stopped, so a short
        // clip lost its tail. Pad with silence and drain it before releasing the track.
        // The wake lead-in goes in front of the cached buffer (not into it), so RAM and disk
        // copies stay the raw VOICEVOX waveform and every replay gets a fresh amp wake-up.
        short[] speech = prependWakeLeadIn(audio.samples, rate);
        int tail = Math.max(1, TAIL_SILENCE_MS * rate / 1000);
        short[] pcm = new short[speech.length + tail];
        System.arraycopy(speech, 0, pcm, 0, speech.length);

        int bufferBytes = Math.max(minBuffer, Math.min(pcm.length * 2, minBuffer * 4));
        AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build())
                .setAudioFormat(new AudioFormat.Builder()
                        .setSampleRate(rate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .build())
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(bufferBytes)
                .build();
        try {
            if (track.getState() != AudioTrack.STATE_INITIALIZED) return false;
            synchronized (audioLock) {
                if (!isCurrent(myGeneration)) return false;
                activeTrack = track;
                track.play();
            }
            // Playback has just started; hand the karaoke timeline to the WebView. A broken
            // callback must never stop the audio that is already playing.
            if (audio.timingsJson != null && !audio.timingsJson.isEmpty()) {
                try {
                    callback.onTimings(id, audio.timingsJson);
                } catch (Throwable timingFailed) {
                    AppLogger.w("TTS", "timings callback failed id=" + id, timingFailed);
                }
            }

            long limit = SystemClock.elapsedRealtime() + (long) pcm.length * 1000L / rate + 5000L;
            int written = 0;
            while (isCurrent(myGeneration) && written < pcm.length
                    && SystemClock.elapsedRealtime() < limit) {
                int count = track.write(pcm, written,
                        Math.min(WRITE_CHUNK_SHORTS, pcm.length - written),
                        AudioTrack.WRITE_NON_BLOCKING);
                if (count < 0) return false;
                if (count == 0) Thread.sleep(4);
                else written += count;
            }
            if (written < pcm.length) return false;

            long drainLimit = SystemClock.elapsedRealtime() + 3000L;
            while (isCurrent(myGeneration) && SystemClock.elapsedRealtime() < drainLimit) {
                if (track.getPlaybackHeadPosition() >= written) return true;
                Thread.sleep(5);
            }
            return isCurrent(myGeneration) && track.getPlaybackHeadPosition() >= written;
        } catch (RuntimeException error) {
            return false;
        } finally {
            synchronized (audioLock) {
                if (activeTrack == track) activeTrack = null;
            }
            try {
                track.pause();
            } catch (RuntimeException ignored) {
            }
            try {
                track.flush();
            } catch (RuntimeException ignored) {
            }
            try {
                track.stop();
            } catch (RuntimeException ignored) {
            }
            try {
                track.release();
            } catch (RuntimeException ignored) {
            }
        }
    }

    /**
     * Prepends {@link #LEAD_WAKE_MS} of near-silence to one clip: a ±{@link #LEAD_WAKE_LSB}
     * LSB square dither for the first {@link #LEAD_WAKE_DITHER_MS} ms, then clean zero.
     *
     * <p>Android's power-saving class-D speaker amp (and most Bluetooth sinks) stay muted
     * until they see a non-zero sample and then need 80-140 ms to ramp to full gain. Pure
     * digital silence is ignored, so the old 80 ms silent head did not wake anything and
     * the first consonant of an isolated き was clipped away. A ±2 LSB pattern is -84 dBFS
     * — inaudible, yet non-zero — so the hardware is already at full gain when the speech
     * starts 120 ms later, and the trailing 30 ms of zero let it settle before the onset.
     */
    private static short[] prependWakeLeadIn(short[] samples, int sampleRate) {
        int rate = sampleRate > 0 ? sampleRate : OUTPUT_SAMPLE_RATE;
        int lead = Math.max(1, rate * LEAD_WAKE_MS / 1000);
        int dither = Math.min(lead, rate * LEAD_WAKE_DITHER_MS / 1000);
        short[] padded = new short[lead + samples.length];
        for (int i = 0; i < dither; i++) {
            padded[i] = (i & 1) == 0 ? LEAD_WAKE_LSB : (short) -LEAD_WAKE_LSB;
        }
        System.arraycopy(samples, 0, padded, lead, samples.length);
        return padded;
    }

    private boolean isCurrent(int requestGeneration) {
        return !closed && generation.get() == requestGeneration;
    }

    /** Cancels playback immediately and invalidates every in-flight request. */
    private int interrupt() {
        int requestGeneration = generation.incrementAndGet();
        synchronized (audioLock) {
            AudioTrack track = activeTrack;
            if (track != null) {
                try {
                    track.pause();
                } catch (RuntimeException ignored) {
                }
                try {
                    track.flush();
                } catch (RuntimeException ignored) {
                }
            }
        }
        return requestGeneration;
    }

    public void stop() {
        interrupt();
    }

    /** Releases the worker threads and cancels playback. Idempotent. */
    public void release() {
        synchronized (lifecycleLock) {
            if (closed) return;
            closed = true;
            ready = false;
            loading = false;
        }
        interrupt();
        initialized.countDown();
        cacheClear();
        synthExecutor.shutdownNow();
        initExecutor.shutdownNow();
    }

    /** Backwards-compatible alias for {@link #release()}. */
    public void shutdown() {
        release();
    }

    // ------------------------------------------------------------------
    // WAV helpers
    // ------------------------------------------------------------------

    private static int readU16(byte[] data, int offset) {
        return (data[offset] & 0xFF) | ((data[offset + 1] & 0xFF) << 8);
    }

    private static long readU32(byte[] data, int offset) {
        return (readU16(data, offset) | ((long) readU16(data, offset + 2) << 16)) & 0xFFFFFFFFL;
    }

    private static String chunkId(byte[] data, int offset) {
        return new String(new char[]{
                (char) (data[offset] & 0xFF),
                (char) (data[offset + 1] & 0xFF),
                (char) (data[offset + 2] & 0xFF),
                (char) (data[offset + 3] & 0xFF)
        });
    }

    /** Scans RIFF chunks instead of assuming the canonical 44-byte header. */
    private PcmAudio parseWav(byte[] wav) throws IOException {
        if (wav == null || wav.length < 44) throw new IOException("Empty or truncated WAV");
        if (!"RIFF".equals(chunkId(wav, 0)) || !"WAVE".equals(chunkId(wav, 8))) {
            throw new IOException("Response is not a RIFF/WAVE payload");
        }

        int channels = 1;
        int bitsPerSample = 16;
        int rate = OUTPUT_SAMPLE_RATE;
        boolean fmtFound = false;
        int dataOffset = -1;
        int dataLength = 0;

        int position = 12;
        while (position + 8 <= wav.length) {
            String id = chunkId(wav, position);
            long size = readU32(wav, position + 4);
            int body = position + 8;
            if ("fmt ".equals(id)) {
                if (size < 16 || body + 16 > wav.length) throw new IOException("Truncated fmt chunk");
                int format = readU16(wav, body);
                channels = readU16(wav, body + 2);
                rate = (int) readU32(wav, body + 4);
                bitsPerSample = readU16(wav, body + 14);
                if (format != 1 && format != 0xFFFE) {
                    throw new IOException("Unsupported WAV format tag " + format);
                }
                fmtFound = true;
            } else if ("data".equals(id)) {
                dataOffset = body;
                long available = Math.max(0, wav.length - body);
                dataLength = (int) Math.min(size, available);
                break;
            }
            long next = (long) body + size + (size & 1L);
            if (next <= position || next > wav.length) break;
            position = (int) next;
        }

        if (!fmtFound || dataOffset < 0 || dataLength < 2) {
            throw new IOException("WAV is missing the fmt/data chunk");
        }
        if (bitsPerSample != 16) throw new IOException("Unsupported WAV bit depth " + bitsPerSample);
        if (channels < 1) throw new IOException("Invalid WAV channel count " + channels);
        if (rate <= 0) rate = OUTPUT_SAMPLE_RATE;

        int frames = dataLength / (2 * channels);
        short[] samples = new short[frames];
        for (int frame = 0; frame < frames; frame++) {
            int base = dataOffset + frame * 2 * channels;
            int mixed = 0;
            for (int channel = 0; channel < channels; channel++) {
                int low = wav[base + channel * 2] & 0xFF;
                int high = wav[base + channel * 2 + 1] & 0xFF;
                int value = (high << 8) | low;
                if (value >= 0x8000) value -= 0x10000;
                mixed += value;
            }
            samples[frame] = (short) (mixed / channels);
        }
        return new PcmAudio(samples, rate);
    }

    private static final class PcmAudio {
        final short[] samples;
        final int sampleRate;
        /** Karaoke timeline for this chunk, or null when extraction was not possible. */
        final String timingsJson;
        /** Kept only until the clip has been written to the persistent cache. */
        byte[] wav;

        PcmAudio(short[] samples, int sampleRate) {
            this(samples, sampleRate, null, null);
        }

        PcmAudio(short[] samples, int sampleRate, byte[] wav, String timingsJson) {
            this.samples = samples;
            this.sampleRate = sampleRate;
            this.wav = wav;
            this.timingsJson = timingsJson;
        }
    }
}