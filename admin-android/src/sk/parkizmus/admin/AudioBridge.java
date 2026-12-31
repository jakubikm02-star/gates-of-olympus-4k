package sk.parkizmus.admin;

import android.content.Context;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.net.Uri;
import android.os.Debug;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Most medzi editorom vo WebView a natívnym jadrom. Do JS idú len špičky a čísla. */
final class AudioBridge {
    interface Host { void reply(int id, boolean ok, String json); void pick(); }
    static final long MAX_OUT = 50L * 1024 * 1024;

    final Context ctx; final Host host; final File dir;
    final ExecutorService work = Executors.newSingleThreadExecutor();
    final ExecutorService side = Executors.newSingleThreadExecutor();
    final Map<String, File> served = new HashMap<>();
    final Map<String, Double> measured = new HashMap<>();
    volatile Engine eng; volatile Engine.Result res; volatile double progress; volatile int gen;
    File orig, extracted; boolean video; String name = "", mime = ""; int pickId = -1, seq; FileOutputStream up; File upFile;
    Player player;

    AudioBridge(Context c, Host h) { ctx = c; host = h; dir = new File(c.getCacheDir(), "editor"); wipe(dir); dir.mkdirs(); }
    static void wipe(File d) { File[] l = d.listFiles(); if (l != null) for (File f : l) f.delete(); }

    synchronized File file(String id) { return served.get(id); }
    synchronized String serve(File f) { String id = "f" + (seq++); served.put(id, f); return "/__audio/" + id; }

    @JavascriptInterface public double progress() { return progress; }
    @JavascriptInterface public void cancel() { gen++; }
    @JavascriptInterface public double pos() { Player p = player; return p == null || !p.alive ? -1 : p.pos(); }
    @JavascriptInterface public void stop() { stopPlay(); }
    @JavascriptInterface public void play(boolean original, double from, double to, boolean loop, double start) {
        stopPlay();
        Engine.Track t = track(original);
        if (t == null) return;
        long a = Math.max(0, (long) from), b = Math.min(t.frames, (long) to);
        if (b - a < 16) return;
        player = new Player(t, a, b, loop); player.s0 = Math.max(a, Math.min(b - 1, (long) start)); player.start();
    }
    @JavascriptInterface public String peaks(boolean original, double a, double b, int n) {
        Engine.Track t = track(original);
        if (t == null) return "";
        try { return Base64.encodeToString(Engine.Pyramid.query(t, (long) a, (long) b, Math.max(1, Math.min(4096, n))), Base64.NO_WRAP); }
        catch (Exception e) { return ""; }
    }
    @JavascriptInterface public double snap(double at) {
        Engine.Track t = track(false);
        try { return t == null ? at : Engine.snap(t, (long) at); } catch (Exception e) { return at; }
    }
    Engine.Track track(boolean o) { Engine e = eng; Engine.Result r = res; return e == null ? null : o || r == null ? e.src : r.t; }

    @JavascriptInterface public void call(int id, String m, String json) {
        if (m.equals("pick")) { pickId = id; host.pick(); return; }
        final int g = m.equals("render") || m.equals("open") || (m.equals("original") && video) ? ++gen : gen;
        (m.equals("measure") || m.startsWith("up") ? side : work).execute(() -> {
            try {
                Object r = run(m, new JSONObject(json), g);
                host.reply(id, true, r == null ? "null" : r.toString());
            } catch (Throwable e) {
                Log.w("ParkAudio", m, e);
                host.reply(id, false, JSONObject.quote(String.valueOf(e.getMessage())));
            }
        });
    }

    Engine.Progress prog(int g) { return p -> { if (g != gen) throw new IOException("cancel"); progress = p; }; }

    static Object num(double v) { return Double.isNaN(v) || Double.isInfinite(v) ? JSONObject.NULL : v; }

    Object run(String m, JSONObject j, int g) throws Exception {
        switch (m) {
            case "open": return open(j.optBoolean("short"), g);
            case "render": return render(j.getJSONArray("clips"), g);
            case "silence": {
                JSONArray in = j.getJSONArray("r"), out = new JSONArray(); Engine.Track t = track(false);
                for (int i = 0; i < in.length(); i++) { long[] s = Engine.silence(t, in.getJSONArray(i).getLong(0), in.getJSONArray(i).getLong(1)); out.put(new JSONArray().put(s[0]).put(s[1])); }
                return new JSONObject().put("r", out);
            }
            case "export": return export(j, g);
            case "original": return video ? originalVideoAudio(g) : new JSONObject().put("url", serve(orig)).put("name", name).put("mime", mime);
            case "close": close(); return null;
            case "upBegin": upFile = File.createTempFile("upl", ".bin", dir); up = new FileOutputStream(upFile); return null;
            case "upChunk": up.write(Base64.decode(j.getString("d"), Base64.DEFAULT)); return null;
            case "measure": return measure(j);
            case "stats": {
                Debug.MemoryInfo mi = new Debug.MemoryInfo(); Debug.getMemoryInfo(mi);
                long disk = 0; File[] l = dir.listFiles(); if (l != null) for (File f : l) disk += f.length();
                Runtime rt = Runtime.getRuntime();
                return new JSONObject().put("pssKb", mi.getTotalPss()).put("javaKb", (rt.totalMemory() - rt.freeMemory()) / 1024).put("diskKb", disk / 1024);
            }
            default: throw new IOException("method");
        }
    }

    void picked(Uri u) {
        final int id = pickId; pickId = -1;
        if (id < 0) return;
        if (u == null) { host.reply(id, true, "null"); return; }
        work.execute(() -> {
            try {
                close();
                name = "zvuk"; mime = String.valueOf(ctx.getContentResolver().getType(u));
                if (mime.equals("null")) mime = "";
                try (Cursor c = ctx.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
                }
                orig = new File(dir, "orig.bin");
                try (InputStream in = ctx.getContentResolver().openInputStream(u)) { copy(in, orig); }
                video = detectVideo(name, mime);
                extracted = null;
                if (video && (mime.equals("video/webm") || name.toLowerCase(java.util.Locale.ROOT).endsWith(".webm"))) {
                    try {
                        boolean[] t = Codec.tracks(orig);
                        if (t[0] && !t[1]) video = false;
                    } catch (Exception e) { /* chybu zobrazí otvorenie editora */ }
                }
                host.reply(id, true, new JSONObject().put("name", name).put("size", orig.length()).put("video", video).toString());
            } catch (Throwable e) { host.reply(id, false, JSONObject.quote("read")); }
        });
    }
    void copy(InputStream in, File f) throws IOException {
        try (OutputStream o = new FileOutputStream(f)) {
            byte[] b = new byte[1 << 16]; int n;
            while ((n = in.read(b)) > 0) { if (dir.getUsableSpace() < (32L << 20)) throw new IOException("space"); o.write(b, 0, n); }
        }
    }

    static boolean detectVideo(String name, String mime) {
        String m = mime == null ? "" : mime.toLowerCase(java.util.Locale.ROOT);
        if (m.startsWith("audio/")) return false;
        if (m.startsWith("video/")) return true;
        String n = name == null ? "" : name.toLowerCase(java.util.Locale.ROOT);
        for (String ext : new String[]{".mp4", ".m4v", ".mov", ".mkv", ".webm", ".3gp"}) if (n.endsWith(ext)) return true;
        return false;
    }

    JSONObject originalVideoAudio(int g) throws Exception {
        if (eng == null) throw new IOException("video-decode");
        int dot = name.lastIndexOf(".");
        String base = dot > 0 ? name.substring(0, dot) : name;
        if (base.isEmpty()) base = "Zvuk";
        if (base.length() > 70) base = base.substring(0, 70);
        if (extracted == null || !extracted.exists()) {
            Engine.Track t = eng.src;
            double est = (double) t.frames / t.rate * Codec.kbps(t.ch) * 125;
            if (est > MAX_OUT) throw new IOException("size");
            File f = new File(dir, "extracted.m4a");
            progress = 0;
            try {
                Codec.aac(t, 0, t.frames, f, prog(g));
                if (f.length() > MAX_OUT) throw new IOException("size");
            } catch (Exception e) { f.delete(); throw e; }
            extracted = f;
        }
        return new JSONObject().put("url", serve(extracted)).put("name", base + ".m4a").put("mime", "audio/mp4");
    }

    JSONObject open(boolean sh, int g) throws Exception {
        progress = 0; long t0 = System.currentTimeMillis();
        final Engine.Writer[] w = new Engine.Writer[1];
        try {
            Codec.decode(orig, new Codec.Sink() {
                public void open(int rate, int ch) throws IOException { w[0] = new Engine.Writer(new File(dir, "src.pcm"), rate, ch, true, null); }
                public void write(short[] s, int n) throws IOException {
                    if ((w[0].frames & 0xfffff) < n && dir.getUsableSpace() < (64L << 20)) throw new IOException("space");
                    w[0].write(s, n);
                }
            }, prog(g));
        } catch (Exception e) {
            if (w[0] != null) w[0].abort();
            if (!video) throw e;
            String reason = String.valueOf(e.getMessage());
            if (reason.equals("cancel") || reason.equals("space")) throw e;
            if (reason.equals("noaudio")) throw new IOException("video-noaudio");
            throw new IOException("video-decode");
        }
        if (w[0] == null) throw new IOException(video ? "video-noaudio" : "noaudio");
        Engine.Track t = w[0].done();
        if (t.frames < 64) { t.close(true); throw new IOException(video ? "video-noaudio" : "noaudio"); }
        eng = new Engine(dir, t, sh);
        // Po dekódovaní zostane iba zvuk; dočasná kópia videa sa odstráni.
        if (video && orig != null) { orig.delete(); orig = null; }
        Log.i("ParkAudio", "open " + (t.frames / t.rate) + "s in " + (System.currentTimeMillis() - t0) + "ms");
        return new JSONObject().put("rate", t.rate).put("ch", t.ch).put("frames", t.frames).put("kbps", Codec.kbps(t.ch));
    }

    JSONObject render(JSONArray arr, int g) throws Exception {
        Engine e = eng; if (e == null) throw new IOException("closed");
        progress = 0; long t0 = System.currentTimeMillis();
        List<Engine.Clip> clips = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject c = arr.getJSONObject(i), f = c.getJSONObject("fx"); JSONArray s = c.getJSONArray("segs");
            Engine.Clip k = new Engine.Clip();
            for (int q = 0; q < s.length(); q++) {
                JSONObject x = s.getJSONObject(q);
                long a = Math.max(0, x.getLong("a")), b = Math.min(e.src.frames, x.getLong("b"));
                if (b > a) k.segs.add(new Engine.Seg(a, b, x.optBoolean("rev")));
            }
            if (k.segs.isEmpty()) throw new IOException("empty");
            k.stretch = f.getDouble("stretch"); k.speed = f.getDouble("speed"); k.semis = f.getDouble("semis");
            k.fadeIn = f.getDouble("fadeIn"); k.fadeOut = f.getDouble("fadeOut"); k.curve = f.getString("curve");
            k.gainDb = f.getDouble("gainDb"); k.xfade = f.getDouble("xfade");
            if (!f.isNull("norm")) k.norm = f.getDouble("norm");
            clips.add(k);
        }
        // Prehrávanie z vyrovnávacej pamäte sa zastaví skôr, než sa staré súbory zmažú.
        Engine.Result old = res;
        if (old != null && !old.own) { Player p = player; if (p != null && p.t == old.t) stopPlay(); }
        Engine.Result r;
        try { r = e.render(clips, prog(g)); }
        catch (Exception ex) { if (old != null && !old.own) res = null; throw ex; }
        Player p = player; if (p != null && p.t != e.src) stopPlay();
        res = r;
        if (old != null && old.own) old.t.close(true);
        JSONArray out = new JSONArray();
        for (Engine.Out o : r.clips) out.put(new JSONObject().put("start", o.start).put("len", o.len).put("raw", num(o.raw)).put("lufs", num(o.lufs)).put("gainDb", o.gainDb).put("limited", o.limited));
        Log.i("ParkAudio", "render " + (r.t.frames / r.t.rate) + "s in " + (System.currentTimeMillis() - t0) + "ms");
        return new JSONObject().put("frames", r.t.frames).put("clips", out);
    }

    JSONObject export(JSONObject j, int g) throws Exception {
        Engine.Result r = res; if (r == null) throw new IOException("stale");
        Engine.Out o = r.clips.get(j.getInt("i"));
        boolean wav = j.optBoolean("wav"); progress = 0; long t0 = System.currentTimeMillis();
        double est = wav ? o.len * r.t.ch * 2.0 : (double) o.len / r.t.rate * Codec.kbps(r.t.ch) * 125;
        if (est > MAX_OUT) throw new IOException("size");
        File f = new File(dir, "out" + (seq++) + (wav ? ".wav" : ".m4a"));
        try { if (wav) Engine.wav(r.t, o.start, o.len, f, prog(g)); else Codec.aac(r.t, o.start, o.len, f, prog(g)); }
        catch (Exception e) { f.delete(); throw e; }
        Log.i("ParkAudio", "export " + f.length() + "B in " + (System.currentTimeMillis() - t0) + "ms");
        return new JSONObject().put("url", serve(f)).put("mime", wav ? "audio/wav" : "audio/mp4").put("ext", wav ? "wav" : "m4a");
    }

    JSONObject measure(JSONObject j) throws Exception {
        boolean sh = j.optBoolean("short"); String asset = j.optString("asset", "");
        String key = asset + sh;
        if (!asset.isEmpty() && measured.containsKey(key)) return new JSONObject().put("lufs", num(measured.get(key)));
        File f;
        if (!asset.isEmpty()) {
            if (asset.contains("..")) throw new IOException("path");
            f = File.createTempFile("ref", ".bin", dir);
            try (InputStream in = ctx.getAssets().open("web" + asset)) { copy(in, f); }
        } else { up.close(); up = null; f = upFile; upFile = null; }
        final Engine.Meter[] m = new Engine.Meter[1];
        try {
            Codec.decode(f, new Codec.Sink() {
                public void open(int rate, int ch) { m[0] = new Engine.Meter(rate, ch); }
                public void write(short[] s, int n) { m[0].add(s, 0, n); }
            }, Engine.NONE);
        } finally { f.delete(); }
        double v = m[0].result(sh);
        if (!asset.isEmpty()) measured.put(key, v);
        return new JSONObject().put("lufs", num(v));
    }

    void close() {
        stopPlay();
        Engine e = eng; Engine.Result r = res; eng = null; res = null;
        if (r != null && r.own) r.t.close(true);
        if (e != null) e.close();
        synchronized (this) { served.clear(); }
        File[] l = dir.listFiles();
        if (l != null) for (File f : l) if (!f.getName().startsWith("up") && !f.getName().startsWith("ref")) f.delete();
        orig = null; extracted = null;
    }
    void shutdown() { gen++; stopPlay(); work.execute(this::close); work.shutdown(); side.shutdown(); }

    synchronized void stopPlay() { Player p = player; player = null; if (p != null) p.halt(); }

    static final class Player extends Thread {
        final Engine.Track t; final long a, b; final boolean loop; volatile boolean alive = true; volatile AudioTrack at; long s0;
        Player(Engine.Track t, long a, long b, boolean loop) { this.t = t; this.a = a; this.b = b; this.loop = loop; }
        double pos() {
            AudioTrack x = at; if (x == null) return s0;
            try { long h = (x.getPlaybackHeadPosition() & 0xffffffffL) + (s0 - a); return a + (loop ? h % (b - a) : Math.min(h, b - a)); } catch (RuntimeException e) { return s0; }
        }
        void halt() {
            alive = false; AudioTrack x = at;
            if (x != null) try { x.pause(); x.flush(); } catch (RuntimeException e) { /* */ }
            try { join(300); } catch (InterruptedException e) { /* */ }
        }
        @Override public void run() {
            AudioTrack x = null;
            try {
                int mask = t.ch == 1 ? AudioFormat.CHANNEL_OUT_MONO : AudioFormat.CHANNEL_OUT_STEREO;
                int min = AudioTrack.getMinBufferSize(t.rate, mask, AudioFormat.ENCODING_PCM_16BIT);
                x = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(t.rate).setChannelMask(mask).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                    .setBufferSizeInBytes(Math.max(min, 4096 * t.ch * 2)).setTransferMode(AudioTrack.MODE_STREAM).build();
                at = x; x.play();
                short[] s = new short[2048 * t.ch]; ByteBuffer bb = t.buf(2048); long p = s0, sent = 0;
                while (alive) {
                    if (p >= b) { if (!loop) break; p = a; }
                    int k = (int) Math.min(2048, b - p);
                    t.read(p, k, s, bb);
                    if (x.write(s, 0, k * t.ch) < 0) break;
                    p += k; sent += k;
                }
                if (alive) {
                    // Dotlačí zvyšok z vyrovnávacej pamäte.
                    java.util.Arrays.fill(s, (short) 0);
                    for (int i = 0; i < 4 && alive && (x.getPlaybackHeadPosition() & 0xffffffffL) < sent; i++) x.write(s, 0, s.length);
                }
            } catch (Exception e) { Log.w("ParkAudio", "play", e); }
            finally { alive = false; at = null; if (x != null) try { x.release(); } catch (RuntimeException e) { /* */ } }
        }
    }
}
