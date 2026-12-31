package sk.parkizmus.admin;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Insets;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Natívny obal ovládača. Rozhranie, zvuky a obrázky sú pribalené v APK, sieť ide len na Supabase. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int PICK = 1, SAVE = 2, EDIT = 3, CAMERA = 4;
    private static final int BG = 0xFF080A0D;

    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> picked;
    private String pendingSave;
    private AudioBridge audio;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        root = new FrameLayout(this);
        root.setBackgroundColor(BG);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        createWeb();
    }

    private void createWeb() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(BG);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setTextZoom(100);
        if (Keys.TEST) s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.addJavascriptInterface(new Bridge(), "ParkNative");
        final WebView view = web;
        audio = new AudioBridge(this, new AudioBridge.Host() {
            public void reply(int id, boolean ok, String json) {
                runOnUiThread(() -> { if (web == view) view.evaluateJavascript("window.__parkAudio&&window.__parkAudio(" + id + "," + ok + "," + org.json.JSONObject.quote(json) + ")", null); });
            }
            public void pick() {
                runOnUiThread(() -> {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                    i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "application/ogg", "application/x-ogg", "application/octet-stream", "video/*", "application/x-matroska", "application/matroska"});
                    try { startActivityForResult(i, EDIT); } catch (ActivityNotFoundException e) { toast("Chýba správca súborov."); audio.picked(null); }
                });
            }
        });
        web.addJavascriptInterface(audio, "ParkAudio");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(START);
    }

    private static boolean local(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost());
    }

    private static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
        switch (e) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "woff2": return "font/woff2";
            case "webp": return "image/webp";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "svg": return "image/svg+xml";
            case "mp3": return "audio/mpeg";
            case "ogg": return "audio/ogg";
            case "m4a": return "audio/mp4";
            case "flac": return "audio/flac";
            case "wav": return "audio/wav";
            default: return "application/octet-stream";
        }
    }

    private WebResourceResponse asset(String path) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-cache");
        if (path != null && path.startsWith("/__audio/")) {
            File f = audio.file(path.substring(9));
            try {
                if (f == null) throw new IOException();
                h.put("Content-Length", String.valueOf(f.length()));
                return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, new FileInputStream(f));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
            }
        }
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        try {
            if (path.contains("..")) throw new IOException();
            String m = mime(path);
            if (m.equals("text/html")) {
                h.put("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://parkizmus.vercel.app; media-src 'self' data: blob: " + Keys.API + "; connect-src 'self' data: blob: " + Keys.API + " https://parkizmus.vercel.app; font-src 'self' data:; object-src 'none'; frame-src 'none'");
            }
            boolean text = m.startsWith("text/") || m.equals("application/json");
            return new WebResourceResponse(m, text ? "utf-8" : null, 200, "OK", h, getAssets().open("web" + path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
        }
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (local(u)) return asset(u.getPath());
            String url = u.toString();
            if (Keys.PREVIEW && url.contains("/rpc/park_admin_") && !url.endsWith("/rpc/park_admin_me"))
                return new WebResourceResponse("application/json", "utf-8", 400, "Preview", new HashMap<>(), new ByteArrayInputStream("{\"message\":\"preview\"}".getBytes(StandardCharsets.UTF_8)));
            if (url.startsWith(Keys.API + "/") || url.startsWith("https://parkizmus.vercel.app/") || "blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
            return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (local(u)) return false;
            if ("https".equals(u.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { toast("Chýba prehliadač."); }
            }
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            audio.shutdown();
            root.removeView(v);
            v.destroy();
            createWeb();
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picked != null) picked.onReceiveValue(null);
            picked = cb;
            String accept = String.join(",", p.getAcceptTypes());
            if (accept.contains("image")) {
                try {
                    if (p.isCaptureEnabled()) startActivityForResult(ImagePicker.camera(MainActivity.this), CAMERA);
                    else startActivityForResult(ImagePicker.gallery(), PICK);
                    return true;
                } catch (ActivityNotFoundException e) { /* bežný výber súboru */ }
            }
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            if (accept.contains("audio")) {
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "application/ogg", "application/x-ogg", "application/octet-stream", "video/*", "application/x-matroska", "application/matroska"});
            } else if (accept.contains("json")) {
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"});
            }
            try {
                startActivityForResult(i, PICK);
            } catch (ActivityNotFoundException e) {
                picked = null;
                toast("Chýba správca súborov.");
                return false;
            }
            return true;
        }
    }

    private class Bridge {
        @JavascriptInterface
        public String token() { return Keys.TOKEN; }

        @JavascriptInterface
        public void saveFile(String name, String type, String text) {
            runOnUiThread(() -> {
                pendingSave = text;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, SAVE); } catch (ActivityNotFoundException e) { pendingSave = null; toast("Súbor sa nedá uložiť."); }
            });
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        Uri u = res == RESULT_OK && data != null ? data.getData() : null;
        if (req == PICK && picked != null) {
            picked.onReceiveValue(u == null ? null : new Uri[]{u});
            picked = null;
        } else if (req == CAMERA && picked != null) {
            Uri shot = res == RESULT_OK ? ImagePicker.shot(this) : null;
            picked.onReceiveValue(shot == null ? null : new Uri[]{shot});
            picked = null;
        } else if (req == EDIT) {
            audio.picked(u);
        } else if (req == SAVE) {
            String text = pendingSave;
            pendingSave = null;
            if (u == null || text == null) return;
            try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) {
                o.write(text.getBytes(StandardCharsets.UTF_8));
                toast("Uložené.");
            } catch (IOException | RuntimeException e) {
                toast("Súbor sa nepodarilo uložiť.");
            }
        }
    }

    private void toast(String t) { Toast.makeText(this, t, Toast.LENGTH_SHORT).show(); }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.parkBack ? window.parkBack() : 'exit'", r -> {
            if ("\"handled\"".equals(r)) return;
            if ("\"dirty\"".equals(r)) {
                new AlertDialog.Builder(this).setTitle("Neuložené zmeny").setMessage("Zavrieť ovládač bez uloženia?")
                    .setNegativeButton("Zostať", null).setPositiveButton("Zavrieť", (d, w) -> finish()).show();
                return;
            }
            moveTaskToBack(true);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        // ULT-212: po návrate do aplikácie obnov dáta z hry (web si stráži najkratší interval).
        web.evaluateJavascript("window.parkResume && window.parkResume()", null);
    }

    @Override
    protected void onPause() {
        audio.stopPlay();
        web.evaluateJavascript("window.parkPause && window.parkPause()", null);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        audio.shutdown();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
