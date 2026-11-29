package si.snemalnik;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

/**
 * SnemalniZapiski: celoten uporabniški vmesnik je spletna stran v assets/snemalnik.html.
 * Strani se strežejo z navideznega https naslova (varen kontekst => mikrofon in kamera delujeta).
 * Na internet sme samo klic proti Googlovemu Gemini API (s ključem uporabnika).
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String[] NET_OK = {"generativelanguage.googleapis.com", "anzeban10.github.io"}; // AI in preverjanje posodobitev (version.json)
    private static final int BG = 0xFFFAFAFA;
    private static final int REQ_PERM = 1;
    private static final int REQ_FILE = 2;

    private WebView web;
    private Bridge bridge;
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingReq;

    private boolean granted(String p) {
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    private static boolean netAllowed(String host) {
        if (host == null) return false;
        if (host.endsWith(".supabase.co")) return true; // profili (prijava in sinhronizacija)
        for (String h : NET_OK) {
            if (h.equals(host)) return true;
        }
        return false;
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        Window w = getWindow();
        // ozadje okna (zagonski zaslon iz teme) ostane vidno, dokler se stran ne naloži
        w.setStatusBarColor(BG);
        w.setNavigationBarColor(BG);
        w.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        web = new WebView(this);
        if (Build.VERSION.SDK_INT >= 26) web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);   // dolgo delo se ne upočasni, ko zaslon ugasne
        web.setBackgroundColor(0);   // prozorno: skozi se vidi zagonski zaslon, dokler stran ni narisana
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);

        bridge = new Bridge(this, web);
        web.addJavascriptInterface(bridge, "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                // stran je naložena in ima svoj zagonski zaslon: od zdaj naprej navadno ozadje
                MainActivity.this.getWindow().setBackgroundDrawable(new ColorDrawable(BG));
                web.setBackgroundColor(BG);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String host = u.getHost();
                if (HOST.equals(host)) {
                    String p = u.getPath();
                    if (p == null || p.equals("/") || p.equals("/index.html")) {
                        try {
                            InputStream in = getAssets().open("snemalnik.html");
                            return new WebResourceResponse("text/html", "UTF-8", in);
                        } catch (Exception e) {
                            // pade na 404 spodaj
                        }
                    }
                    if (p != null && p.startsWith("/picked/") && p.indexOf("..") < 0 && p.indexOf('/', 8) < 0) {
                        // datoteke, ki jih je uporabnik izbral z izvornim izbirnikom (Bridge.pickFiles)
                        try {
                            InputStream in = new java.io.FileInputStream(new java.io.File(Bridge.pickDir(MainActivity.this), p.substring(8)));
                            HashMap<String, String> h = new HashMap<String, String>();
                            h.put("Cache-Control", "no-store");
                            return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, in);
                        } catch (Exception e) {
                            // pade na 404 spodaj
                        }
                    }
                    if (p != null && p.startsWith("/video/") && p.indexOf("..") < 0) {
                        // video navodilo (Gemini ključ): datoteka iz assets/video, deluje brez interneta
                        try {
                            InputStream in = getAssets().open(p.substring(1));
                            return new WebResourceResponse("video/mp4", null, 200, "OK", new HashMap<String, String>(), in);
                        } catch (Exception e) {
                            // pade na 404 spodaj
                        }
                    }
                    if (p != null && p.startsWith("/tts/") && p.indexOf("..") < 0) {
                        // slovenski glas v aplikaciji (delavec, knjižnice, model): datoteke iz assets/tts
                        try {
                            InputStream in = getAssets().open(p.substring(1));
                            String mime = p.endsWith(".js") ? "application/javascript" : p.endsWith(".wasm") ? "application/wasm"
                                    : p.endsWith(".json") ? "application/json" : "application/octet-stream";
                            return new WebResourceResponse(mime, null, 200, "OK", new HashMap<String, String>(), in);
                        } catch (Exception e) {
                            // pade na 404 spodaj
                        }
                    }
                } else if (netAllowed(host)) {
                    return null; // navadno omrežno nalaganje (samo AI strežniki)
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost());
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        handlePermission(req);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCb = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(web);

        List<String> need = new ArrayList<String>();
        if (!granted(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
            need.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), REQ_PERM);

        web.loadUrl("https://" + HOST + "/index.html");
    }

    /** Mikrofon in kamera: dovoljenje za spletno stran damo samo, če ga ima aplikacija; sicer ga najprej vprašamo. */
    private void handlePermission(PermissionRequest req) {
        boolean ours = req.getOrigin() != null && HOST.equals(req.getOrigin().getHost());
        if (!ours) {
            req.deny();
            return;
        }
        List<String> res = new ArrayList<String>();
        List<String> need = new ArrayList<String>();
        for (String r : req.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                if (granted(Manifest.permission.RECORD_AUDIO)) res.add(r);
                else need.add(Manifest.permission.RECORD_AUDIO);
            } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                if (granted(Manifest.permission.CAMERA)) res.add(r);
                else need.add(Manifest.permission.CAMERA);
            }
        }
        if (!need.isEmpty()) {
            if (pendingReq != null) pendingReq.deny();
            pendingReq = req;
            requestPermissions(need.toArray(new String[0]), REQ_PERM);
            return;
        }
        if (res.isEmpty()) req.deny();
        else req.grant(res.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (pendingReq == null) return;
        PermissionRequest req = pendingReq;
        pendingReq = null;
        List<String> res = new ArrayList<String>();
        for (String r : req.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && granted(Manifest.permission.RECORD_AUDIO)) res.add(r);
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && granted(Manifest.permission.CAMERA)) res.add(r);
        }
        if (res.isEmpty()) req.deny();
        else req.grant(res.toArray(new String[0]));
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == Bridge.REQ_PROJ) {
            if (bridge != null) bridge.onProjection(res, data);
            return;
        }
        if (req == Bridge.REQ_PICK) {
            if (bridge != null) bridge.onPick(res, data);
            return;
        }
        if (req == REQ_FILE) {
            if (fileCb != null) {
                fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
                fileCb = null;
            }
            return;
        }
        super.onActivityResult(req, res, data);
    }

    /** Nazaj: najprej zapre okna in menije v spletni strani, nato nazaj po zgodovini, nazadnje izhod. */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("(window.onAndroidBack && window.onAndroidBack()) === true", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if ("true".equals(v)) return;
                if (web != null && web.canGoBack()) web.goBack();
                else finish();
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (bridge != null) {
            bridge.micStop();
            bridge.ttsShutdown();
        }
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
