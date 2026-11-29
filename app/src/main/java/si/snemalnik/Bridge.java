package si.snemalnik;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Callable;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/** Most med spletno stranjo in Androidom: izvoz datotek v mapo Prenosi, zaslon, storitev snemanja, deljenje. */
public class Bridge {
    private final Activity act;
    private final WebView web;
    private OutputStream out;
    private Uri uri;

    static final int REQ_PROJ = 3;
    static final int REQ_PICK = 4;
    private volatile String pickId;
    private static volatile Bridge inst;

    Bridge(Activity a, WebView w) {
        act = a;
        web = w;
        inst = this;
    }

    /* ================= Izvorno snemanje mikrofona (AudioRecord) =================
     * Brskalnik (WebView) na nekaterih telefonih ne more odpreti mikrofona (»uporablja ga druga aplikacija«).
     * Izvorno snemanje preizkusi več virov zvoka in zvok pošilja strani v kosih po 100 ms. */

    private static final int[] SRC_AUTO = {
            MediaRecorder.AudioSource.MIC,
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.UNPROCESSED,
            MediaRecorder.AudioSource.CAMCORDER,
            MediaRecorder.AudioSource.VOICE_COMMUNICATION};

    private final Object recLock = new Object();
    private AudioRecord rec;
    private AudioRecord rec2;
    private Thread recThread;
    private NoiseSuppressor recNs;
    private AutomaticGainControl recAgc;
    private volatile boolean recRun;
    private volatile boolean recPaused;

    private boolean hasMicPerm() {
        return act.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private static int[] ratesFor(int want) {
        int[] all = {want, 48000, 44100, 16000};
        int[] out = new int[4];
        int n = 0;
        for (int r : all) {
            if (r < 8000) continue;
            boolean dup = false;
            for (int i = 0; i < n; i++) if (out[i] == r) dup = true;
            if (!dup) out[n++] = r;
        }
        int[] res = new int[n];
        System.arraycopy(out, 0, res, 0, n);
        return res;
    }

    private static String srcName(int s) {
        switch (s) {
            case 1: return "MIC";
            case 5: return "CAMCORDER";
            case 6: return "VOICE_RECOGNITION";
            case 7: return "VOICE_COMMUNICATION";
            case 9: return "UNPROCESSED";
            default: return "src" + s;
        }
    }

    /** Odpre AudioRecord, ga zažene in preveri, da res prihaja zvok. Vrne null, če ne uspe (razlog v err[0]). */
    private AudioRecord openRecord(int src, int rate, int devId, String[] err) {
        AudioRecord ar = null;
        try {
            int min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (min <= 0) {
                err[0] = "hitrost ni podprta";
                return null;
            }
            int buf = Math.max(min * 2, rate / 5 * 2);
            ar = new AudioRecord(src, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buf);
            if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
                err[0] = "ni se odprl";
                ar.release();
                return null;
            }
            if (devId > 0) setPreferred(ar, devId);
            ar.startRecording();
            if (ar.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                err[0] = "se ni zagnal";
                ar.release();
                return null;
            }
            return ar;
        } catch (Throwable e) {
            err[0] = String.valueOf(e.getMessage());
            try {
                if (ar != null) ar.release();
            } catch (Throwable x) {
                // ignoriraj
            }
            return null;
        }
    }

    private void setPreferred(AudioRecord ar, int devId) {
        try {
            AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                if (d.getId() == devId) {
                    ar.setPreferredDevice(d);
                    return;
                }
            }
        } catch (Throwable e) {
            // ignoriraj
        }
    }

    /** Prebere do maxMs zvoka; vrne največjo amplitudo (0 = sama tišina) ali -1 ob napaki branja. */
    private static int peakOf(AudioRecord ar, int rate, int maxMs, boolean stopOnSound) {
        short[] b = new short[Math.max(160, rate / 50)];
        long end = System.currentTimeMillis() + maxMs;
        int peak = 0;
        while (System.currentTimeMillis() < end) {
            int n = ar.read(b, 0, b.length);
            if (n < 0) return -1;
            for (int i = 0; i < n; i++) {
                int a = b[i] < 0 ? -b[i] : b[i];
                if (a > peak) peak = a;
            }
            if (stopOnSound && peak > 0) break;
        }
        return peak;
    }

    @JavascriptInterface
    public String micStart(int rate, int src, int devId, int flags) {
        synchronized (recLock) {
            micStopInner();
            if (!hasMicPerm()) return "err:Aplikacija nima dovoljenja za mikrofon.";
            int[] srcs = src > 0 ? new int[]{src} : SRC_AUTO;
            StringBuilder log = new StringBuilder();
            String[] err = new String[1];
            for (int s : srcs) {
                for (int r : ratesFor(rate)) {
                    err[0] = "";
                    AudioRecord ar = openRecord(s, r, devId, err);
                    if (ar == null) {
                        log.append(srcName(s)).append('/').append(r).append(": ").append(err[0]).append("; ");
                        continue;
                    }
                    int pk = peakOf(ar, r, 900, true);
                    if (pk <= 0) {
                        log.append(srcName(s)).append('/').append(r).append(pk < 0 ? ": napaka branja; " : ": tišina; ");
                        try {
                            ar.stop();
                        } catch (Throwable e) {
                            // ignoriraj
                        }
                        ar.release();
                        continue;
                    }
                    rec = ar;
                    attachFx(ar, flags);
                    startReader(ar, r);
                    return "ok:" + r + ":" + s;
                }
            }
            return "err:" + log;
        }
    }

    private void attachFx(AudioRecord ar, int flags) {
        try {
            if ((flags & 1) != 0 && NoiseSuppressor.isAvailable()) {
                recNs = NoiseSuppressor.create(ar.getAudioSessionId());
                if (recNs != null) recNs.setEnabled(true);
            }
        } catch (Throwable e) {
            recNs = null;
        }
        try {
            if ((flags & 2) != 0 && AutomaticGainControl.isAvailable()) {
                recAgc = AutomaticGainControl.create(ar.getAudioSessionId());
                if (recAgc != null) recAgc.setEnabled(true);
            }
        } catch (Throwable e) {
            recAgc = null;
        }
    }

    private void startReader(final AudioRecord ar, final int rate) {
        final AudioRecord ar2 = rec2;
        recRun = true;
        recPaused = false;
        recThread = new Thread(new Runnable() {
            @Override
            public void run() {
                short[] buf = new short[rate / 10];
                short[] buf2 = new short[rate / 10];
                byte[] bytes = new byte[buf.length * 2];
                while (recRun) {
                    int n;
                    try {
                        n = ar.read(buf, 0, buf.length);
                    } catch (Throwable e) {
                        n = -1;
                    }
                    if (!recRun) break;
                    if (n < 0) {
                        post("window.onNativeMicLost&&window.onNativeMicLost()");
                        break;
                    }
                    if (n == 0) continue;
                    if (ar2 != null) {
                        int m;
                        try {
                            m = ar2.read(buf2, 0, n);
                        } catch (Throwable e) {
                            m = 0;
                        }
                        for (int i = 0; i < m && i < n; i++) {
                            int v = buf[i] + buf2[i];
                            buf[i] = (short) (v > 32767 ? 32767 : (v < -32768 ? -32768 : v));
                        }
                    }
                    if (recPaused) continue;
                    for (int i = 0; i < n; i++) {
                        bytes[2 * i] = (byte) buf[i];
                        bytes[2 * i + 1] = (byte) (buf[i] >> 8);
                    }
                    post("window.onNativePcm&&window.onNativePcm('" + Base64.encodeToString(bytes, 0, n * 2, Base64.NO_WRAP) + "')");
                }
            }
        }, "snem-mic");
        recThread.start();
    }

    /* ================= Izbira datotek (fotografije iz galerije, zvok, PDF) =================
     * Namesto izbirnika, vgrajenega v WebView (na nekaterih telefonih ne vrne datotek), izbiro opravi Android sam.
     * Izbrane datoteke skopiramo v predpomnilnik; stran jih prebere prek naslova /picked/<ime>. */

    static File pickDir(Context c) {
        File d = new File(c.getCacheDir(), "picked");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** mimes: seznam vrst, ločen z vejicami (lahko prazen = vse). */
    @JavascriptInterface
    public void pickFiles(String id, String mimes, boolean multiple) {
        pickId = id;
        final String[] m = (mimes == null || mimes.trim().length() == 0) ? new String[0] : mimes.trim().split(",");
        final boolean multi = multiple;
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(m.length == 1 ? m[0] : "*/*");
                    if (m.length > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, m);
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi);
                    act.startActivityForResult(Intent.createChooser(i, "Izberi datoteko"), REQ_PICK);
                } catch (Throwable e) {
                    pickDone("{\"error\":" + JSONObject.quote("Izbirnika datotek ni mogoče odpreti: " + e) + "}");
                }
            }
        });
    }

    private void pickDone(String json) {
        final String id = pickId;
        pickId = null;
        if (id == null) return;
        post("window.onNativePick&&window.onNativePick('" + id + "'," + json + ")");
    }

    void onPick(final int res, final Intent data) {
        if (pickId == null) return;
        if (res != Activity.RESULT_OK || data == null) {
            pickDone("[]");
            return;
        }
        final List<Uri> uris = new ArrayList<Uri>();
        ClipData cd = data.getClipData();
        if (cd != null) {
            for (int k = 0; k < cd.getItemCount(); k++) {
                Uri u = cd.getItemAt(k).getUri();
                if (u != null) uris.add(u);
            }
        }
        if (uris.isEmpty() && data.getData() != null) uris.add(data.getData());
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    File dir = pickDir(act);
                    File[] old = dir.listFiles();
                    if (old != null) {
                        for (File f : old) f.delete();
                    }
                    JSONArray arr = new JSONArray();
                    long stamp = System.currentTimeMillis();
                    for (int k = 0; k < uris.size(); k++) {
                        Uri u = uris.get(k);
                        String name = "datoteka";
                        long size = -1;
                        Cursor c = null;
                        try {
                            c = act.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null);
                            if (c != null && c.moveToFirst()) {
                                if (!c.isNull(0)) name = c.getString(0);
                                if (!c.isNull(1)) size = c.getLong(1);
                            }
                        } catch (Throwable e) {
                            // ime ni obvezno
                        } finally {
                            if (c != null) c.close();
                        }
                        String type = act.getContentResolver().getType(u);
                        String fn = "p" + stamp + "_" + k;
                        File outF = new File(dir, fn);
                        InputStream in = act.getContentResolver().openInputStream(u);
                        if (in == null) throw new java.io.IOException("Datoteke »" + name + "« ni mogoče odpreti.");
                        long total = 0;
                        try {
                            FileOutputStream fo = new FileOutputStream(outF);
                            try {
                                byte[] buf = new byte[65536];
                                int n;
                                while ((n = in.read(buf)) > 0) {
                                    fo.write(buf, 0, n);
                                    total += n;
                                }
                            } finally {
                                fo.close();
                            }
                        } finally {
                            in.close();
                        }
                        JSONObject o = new JSONObject();
                        o.put("n", name);
                        o.put("t", type == null ? "" : type);
                        o.put("s", total);
                        o.put("u", "/picked/" + fn);
                        arr.put(o);
                    }
                    pickDone(arr.toString());
                } catch (Throwable e) {
                    pickDone("{\"error\":" + JSONObject.quote("Datoteke ni mogoče prebrati: " + e) + "}");
                }
            }
        }, "snem-pick").start();
    }

    /* ================= Dolgo delo (priprava zvočne verzije): storitev v ospredju + zaslon ostane prižgan ================= */
    @JavascriptInterface
    public void workOn(final String txt) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent i = new Intent(act, WorkService.class);
                    i.putExtra("txt", txt);
                    act.startForegroundService(i);
                } catch (Throwable e) {
                    // brez storitve delo še vedno poteka, dokler je aplikacija odprta
                }
                try {
                    act.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } catch (Throwable e) {
                    // nič
                }
            }
        });
    }

    @JavascriptInterface
    public void workOff() {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    act.stopService(new Intent(act, WorkService.class));
                } catch (Throwable e) {
                    // nič
                }
                try {
                    act.getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } catch (Throwable e) {
                    // nič
                }
            }
        });
    }

    private void post(final String js) {
        try {
            web.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        web.evaluateJavascript(js, null);
                    } catch (Throwable e) {
                        // stran je že zaprta
                    }
                }
            });
        } catch (Throwable e) {
            // ignoriraj
        }
    }

    private void micStopInner() {
        recRun = false;
        Thread t = recThread;
        recThread = null;
        if (t != null) {
            try {
                t.join(600);
            } catch (InterruptedException e) {
                // ignoriraj
            }
        }
        try {
            if (recNs != null) recNs.release();
        } catch (Throwable e) {
            // ignoriraj
        }
        try {
            if (recAgc != null) recAgc.release();
        } catch (Throwable e) {
            // ignoriraj
        }
        recNs = null;
        recAgc = null;
        AudioRecord ar2 = rec2;
        rec2 = null;
        if (ar2 != null) {
            try {
                ar2.stop();
            } catch (Throwable e) {
                // ignoriraj
            }
            try {
                ar2.release();
            } catch (Throwable e) {
                // ignoriraj
            }
        }
        AudioRecord ar = rec;
        rec = null;
        if (ar != null) {
            try {
                ar.stop();
            } catch (Throwable e) {
                // ignoriraj
            }
            try {
                ar.release();
            } catch (Throwable e) {
                // ignoriraj
            }
        }
    }

    @JavascriptInterface
    public void micStop() {
        synchronized (recLock) {
            micStopInner();
        }
        ScreenService.stop(act);
    }

    @JavascriptInterface
    public void micPause() {
        recPaused = true;
    }

    @JavascriptInterface
    public String micResume() {
        if (rec == null || !recRun) return "err:ni odprt";
        recPaused = false;
        return "ok";
    }

    /** Seznam vhodnih naprav (vgrajeni mikrofon, slušalke, USB ...) kot JSON. */
    @JavascriptInterface
    public String micDevices() {
        JSONArray a = new JSONArray();
        try {
            AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                JSONObject o = new JSONObject();
                o.put("id", d.getId());
                o.put("type", d.getType());
                o.put("name", String.valueOf(d.getProductName()));
                a.put(o);
            }
        } catch (Throwable e) {
            // prazen seznam
        }
        return a.toString();
    }

    /** Diagnostika: preizkusi vse vire zvoka in rezultat pošlje strani (window.onMicProbe). */
    @JavascriptInterface
    public void micProbe() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                String res;
                try {
                    res = probe().toString();
                } catch (Throwable e) {
                    res = "{\"fatal\":" + JSONObject.quote(String.valueOf(e)) + "}";
                }
                post("window.onMicProbe&&window.onMicProbe(" + JSONObject.quote(res) + ")");
            }
        }, "snem-probe").start();
    }

    private JSONObject probe() throws Exception {
        JSONObject o = new JSONObject();
        o.put("model", Build.MANUFACTURER + " " + Build.MODEL);
        o.put("sdk", Build.VERSION.SDK_INT);
        o.put("perm", hasMicPerm());
        AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
        o.put("mode", am.getMode());
        o.put("muted", am.isMicrophoneMute());
        synchronized (recLock) {
            micStopInner();
            JSONArray others = new JSONArray();
            try {
                List<AudioRecordingConfiguration> cfg = am.getActiveRecordingConfigurations();
                for (AudioRecordingConfiguration c : cfg) {
                    others.put(srcName(c.getClientAudioSource()) + (c.isClientSilenced() ? " (utišano)" : ""));
                }
            } catch (Throwable e) {
                // ni na voljo
            }
            o.put("others", others);
            o.put("devices", new JSONArray(micDevices()));
            JSONArray tests = new JSONArray();
            if (hasMicPerm()) {
                int[] srcs = {1, 6, 9, 5, 7};
                for (int s : srcs) {
                    JSONObject t = new JSONObject();
                    t.put("src", srcName(s));
                    String[] err = new String[1];
                    err[0] = "";
                    AudioRecord ar = openRecord(s, 48000, 0, err);
                    if (ar == null) {
                        t.put("ok", false);
                        t.put("msg", err[0]);
                    } else {
                        int pk = peakOf(ar, 48000, 500, false);
                        t.put("ok", pk > 0);
                        t.put("peak", pk);
                        t.put("msg", pk < 0 ? "napaka branja" : (pk == 0 ? "samo tišina (mikrofon je morda zaseden)" : "deluje"));
                        try {
                            ar.stop();
                        } catch (Throwable e) {
                            // ignoriraj
                        }
                        ar.release();
                    }
                    tests.put(t);
                }
            }
            o.put("tests", tests);
        }
        return o;
    }

    /* ================= Odložišče ================= */

    @JavascriptInterface
    public void clipboardSet(final String text) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("SnemalniZapiski", text));
                } catch (Throwable e) {
                    // ignoriraj
                }
            }
        });
    }

    @JavascriptInterface
    public String clipboardGet() {
        try {
            FutureTask<String> f = new FutureTask<String>(new Callable<String>() {
                @Override
                public String call() {
                    ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm == null || !cm.hasPrimaryClip()) return "";
                    ClipData d = cm.getPrimaryClip();
                    if (d == null || d.getItemCount() == 0) return "";
                    CharSequence t = d.getItemAt(0).coerceToText(act);
                    return t == null ? "" : t.toString();
                }
            });
            act.runOnUiThread(f);
            return f.get(1500, TimeUnit.MILLISECONDS);
        } catch (Throwable e) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean saveBegin(String name, String mime) {
        try {
            saveAbort();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            uri = act.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) return false;
            out = act.getContentResolver().openOutputStream(uri);
            return out != null;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean saveChunk(String base64) {
        try {
            out.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean saveEnd() {
        try {
            out.close();
            out = null;
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            act.getContentResolver().update(uri, v, null, null);
            uri = null;
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void saveAbort() {
        try {
            if (out != null) out.close();
        } catch (Exception e) {
            // ignoriraj
        }
        out = null;
        try {
            if (uri != null) act.getContentResolver().delete(uri, null, null);
        } catch (Exception e) {
            // ignoriraj
        }
        uri = null;
    }

    @JavascriptInterface
    public void keepAwake(final boolean on) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (on) {
                    act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
        });
    }

    /** Storitev v ospredju: snemanje teče naprej tudi, ko je zaslon ugasnjen ali je odprta druga aplikacija. */
    @JavascriptInterface
    public void recService(final boolean on) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent i = new Intent(act, RecService.class);
                    if (on) {
                        if (Build.VERSION.SDK_INT >= 26) act.startForegroundService(i);
                        else act.startService(i);
                    } else {
                        act.stopService(i);
                    }
                } catch (Exception e) {
                    // ignoriraj: snemanje deluje tudi brez storitve, dokler je aplikacija odprta
                }
            }
        });
    }

    @JavascriptInterface
    public void openUrl(final String url) {
        if (url == null || !url.startsWith("https://")) return;
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    act.startActivity(i);
                } catch (Exception e) {
                    // ni brskalnika
                }
            }
        });
    }

    @JavascriptInterface
    public void shareText(final String title, final String text) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent s = new Intent(Intent.ACTION_SEND);
                    s.setType("text/plain");
                    s.putExtra(Intent.EXTRA_SUBJECT, title);
                    s.putExtra(Intent.EXTRA_TEXT, text);
                    act.startActivity(Intent.createChooser(s, null));
                } catch (Exception e) {
                    // ignoriraj
                }
            }
        });
    }

    /* ================= Zvok zaslona (Android 10+: AudioPlaybackCapture) =================
     * Posname zvok, ki ga predvajajo druge aplikacije (video, spletno predavanje). Zvoka klicev (Zoom, WhatsApp)
     * Android ne dovoli. Potrebno je dovoljenje za zajem zaslona, ki teče v storitvi v ospredju (obvestilo). */

    private int pendingMic = 0;

    /** Zahteva dovoljenje za zajem; rezultat pride v window.onScreenPrep('ok' | 'err:...'). */
    @JavascriptInterface
    public void screenStart(final int withMic) {
        pendingMic = withMic;
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    MediaProjectionManager mpm = (MediaProjectionManager) act.getSystemService(Context.MEDIA_PROJECTION_SERVICE);
                    act.startActivityForResult(mpm.createScreenCaptureIntent(), REQ_PROJ);
                } catch (Throwable e) {
                    post("window.onScreenPrep&&window.onScreenPrep(" + JSONObject.quote("err:" + e.getMessage()) + ")");
                }
            }
        });
    }

    void onProjection(int res, Intent data) {
        if (res != Activity.RESULT_OK || data == null) {
            post("window.onScreenPrep&&window.onScreenPrep(" + JSONObject.quote("err:Zajem zvoka je bil preklican.") + ")");
            return;
        }
        try {
            Intent i = new Intent(act, ScreenService.class);
            i.putExtra("code", res);
            i.putExtra("data", data);
            i.putExtra("mic", pendingMic);
            act.startForegroundService(i);
        } catch (Throwable e) {
            post("window.onScreenPrep&&window.onScreenPrep(" + JSONObject.quote("err:" + e.getMessage()) + ")");
        }
    }

    /** Kliče ScreenService, ko je zajem pripravljen ali ni uspel. */
    static void screenPrep(String st) {
        Bridge b = inst;
        if (b != null) b.post("window.onScreenPrep&&window.onScreenPrep(" + JSONObject.quote(st) + ")");
    }

    /** Kliče ScreenService, ko Android prekine zajem (npr. uporabnik ga ustavi v obvestilu). */
    static void screenLost() {
        Bridge b = inst;
        if (b != null) b.post("window.onNativeMicLost&&window.onNativeMicLost()");
    }

    @JavascriptInterface
    public String screenOpen(int rate, int withMic, int flags) {
        synchronized (recLock) {
            micStopInner();
            MediaProjection mp = ScreenService.projection;
            if (mp == null) return "err:Dovoljenje za zajem zvoka ni dodeljeno.";
            if (!hasMicPerm()) return "err:Aplikacija nima dovoljenja za mikrofon (potrebno je tudi za zajem zvoka).";
            String[] err = new String[1];
            StringBuilder log = new StringBuilder();
            for (int r : ratesFor(rate)) {
                err[0] = "";
                AudioRecord pb = openPlayback(mp, r, err);
                if (pb == null) {
                    log.append(r).append(": ").append(err[0]).append("; ");
                    continue;
                }
                AudioRecord mic = null;
                if (withMic == 1) {
                    mic = openRecord(MediaRecorder.AudioSource.MIC, r, 0, err);
                    if (mic == null) {
                        try {
                            pb.stop();
                        } catch (Throwable e) {
                            // ignoriraj
                        }
                        pb.release();
                        log.append("mikrofon/").append(r).append(": ").append(err[0]).append("; ");
                        continue;
                    }
                }
                rec = pb;
                rec2 = mic;
                startReader(pb, r);
                return "ok:" + r + ":100";
            }
            return "err:" + log;
        }
    }

    private AudioRecord openPlayback(MediaProjection mp, int rate, String[] err) {
        AudioRecord ar = null;
        try {
            AudioPlaybackCaptureConfiguration cfg = new AudioPlaybackCaptureConfiguration.Builder(mp)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                    .addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .build();
            AudioFormat fmt = new AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(rate)
                    .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                    .build();
            int min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (min <= 0) {
                err[0] = "hitrost ni podprta";
                return null;
            }
            ar = new AudioRecord.Builder()
                    .setAudioFormat(fmt)
                    .setBufferSizeInBytes(Math.max(min * 2, rate / 5 * 2))
                    .setAudioPlaybackCaptureConfig(cfg)
                    .build();
            if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
                err[0] = "ni se odprl";
                ar.release();
                return null;
            }
            ar.startRecording();
            if (ar.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                err[0] = "se ni zagnal";
                ar.release();
                return null;
            }
            return ar;
        } catch (Throwable e) {
            err[0] = String.valueOf(e.getMessage());
            try {
                if (ar != null) ar.release();
            } catch (Throwable x) {
                // ignoriraj
            }
            return null;
        }
    }

    /* ================= Branje na glas (Android TextToSpeech) =================
     * WebView na večini telefonov nima govorne sinteze, zato besedilo beremo izvorno.
     * Rezultat vsakega stavka se strani sporoči prek window.onNativeTts(id, stanje). */

    private TextToSpeech tts;
    private int ttsState = 0; // 0 = ni zagnan, 1 = zagon, 2 = pripravljen
    private String ttsLang = null;
    private final ArrayList<String[]> ttsPending = new ArrayList<String[]>();

    @JavascriptInterface
    public void ttsSpeak(final String text, final String lang, final String id, final boolean flush) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                ttsDo(text, lang, id, flush);
            }
        });
    }

    private void ttsDo(String text, String lang, String id, boolean flush) {
        if (ttsState == 2) {
            ttsPlay(text, lang, id, flush);
            return;
        }
        ttsPending.add(new String[]{text, lang, id, flush ? "1" : "0"});
        if (ttsState == 1) return;
        ttsState = 1;
        try {
            tts = new TextToSpeech(act.getApplicationContext(), new TextToSpeech.OnInitListener() {
                @Override
                public void onInit(int status) {
                    ttsInitStatus = status;
                    act.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            ttsInitDone();
                        }
                    });
                }
            });
        } catch (Exception e) {
            ttsFailAll("noinit");
        }
    }

    private volatile int ttsInitStatus = -1;

    private void ttsInitDone() {
        if (tts == null || ttsInitStatus != TextToSpeech.SUCCESS) {
            ttsFailAll("noinit");
            return;
        }
        try {
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    ttsEmit(utteranceId, "start");
                }

                @Override
                public void onRangeStart(String utteranceId, int start, int end, int frame) {
                    // položaj besede v stavku (za rumeno označevanje); vsi mehanizmi tega ne javljajo
                    ttsEmit(utteranceId, "r" + start + ":" + end);
                }

                @Override
                public void onDone(String utteranceId) {
                    ttsEmit(utteranceId, "done");
                }

                @Override
                public void onError(String utteranceId) {
                    ttsEmit(utteranceId, "err");
                }

                @Override
                public void onStop(String utteranceId, boolean interrupted) {
                    ttsEmit(utteranceId, "stop");
                }
            });
        } catch (Exception e) {
            // brez poslušalca ne vemo, kdaj je konec, zato raje javimo napako
            ttsFailAll("err");
            return;
        }
        ttsState = 2;
        ArrayList<String[]> p = new ArrayList<String[]>(ttsPending);
        ttsPending.clear();
        for (String[] a : p) ttsPlay(a[0], a[1], a[2], "1".equals(a[3]));
    }

    private void ttsFailAll(String st) {
        ArrayList<String[]> p = new ArrayList<String[]>(ttsPending);
        ttsPending.clear();
        try {
            if (tts != null) tts.shutdown();
        } catch (Exception e) {
            // ignoriraj
        }
        tts = null;
        ttsState = 0;
        ttsLang = null;
        for (String[] a : p) ttsEmit(a[2], st);
    }

    private void ttsPlay(String text, String lang, String id, boolean flush) {
        try {
            if (ttsLang == null || !ttsLang.equals(lang)) {
                String[] parts = lang.split("-");
                Locale loc = parts.length > 1 ? new Locale(parts[0], parts[1]) : new Locale(parts[0]);
                int r = tts.setLanguage(loc);
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
                    ttsLang = null;
                    ttsEmit(id, "nolang");
                    return;
                }
                ttsLang = lang;
            }
            int r = tts.speak(text, flush ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, id);
            if (r != TextToSpeech.SUCCESS) ttsEmit(id, "err");
        } catch (Exception e) {
            ttsEmit(id, "err");
        }
    }

    private void ttsEmit(String id, String st) {
        final String js = "window.onNativeTts&&window.onNativeTts(" + JSONObject.quote(id == null ? "" : id) + "," + JSONObject.quote(st) + ")";
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    web.evaluateJavascript(js, null);
                } catch (Exception e) {
                    // stran je že zaprta
                }
            }
        });
    }

    @JavascriptInterface
    public void ttsStop() {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                ttsPending.clear();
                try {
                    if (tts != null && ttsState == 2) tts.stop();
                } catch (Exception e) {
                    // ignoriraj
                }
            }
        });
    }

    @JavascriptInterface
    public void ttsSettings() {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent i = new Intent("com.android.settings.TTS_SETTINGS");
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    act.startActivity(i);
                } catch (Exception e) {
                    try {
                        Intent i2 = new Intent(Settings.ACTION_SETTINGS);
                        i2.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        act.startActivity(i2);
                    } catch (Exception e2) {
                        // ignoriraj
                    }
                }
            }
        });
    }

    void ttsShutdown() {
        try {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
            }
        } catch (Exception e) {
            // ignoriraj
        }
        tts = null;
        ttsState = 0;
    }
}
