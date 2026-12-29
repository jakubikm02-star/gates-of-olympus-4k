package sk.parkizmus.admin;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.ShortBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import sonic.Sonic;

/**
 * Streamové jadro editora zvuku. Zvuk leží na disku ako 16-bit PCM a spracúva sa po blokoch,
 * v pamäti sú len bloky a pyramída špičiek. Bez závislosti na Androide, rovnaké výpočty ako src/admin/editor.
 */
final class Engine {
    static final int BLOCK = 8192;
    static final int BASE = 256;
    static final double CEIL = Math.pow(10, -1 / 20.0);

    interface Progress { void at(double p) throws IOException; }
    static final Progress NONE = p -> {};

    static double db(double g) { return g > 0 ? 20 * Math.log10(g) : Double.NEGATIVE_INFINITY; }
    static double lin(double d) { return Math.pow(10, d / 20); }
    static short s16(float v) { int i = Math.round(v * 32768f); return (short) (i > 32767 ? 32767 : i < -32768 ? -32768 : i); }

    /* ---------- PCM súbor ---------- */
    static final class Track {
        final File file; final int rate, ch; long frames; final RandomAccessFile raf; final FileChannel fc; Pyramid pyr;
        Track(File f, int rate, int ch, long frames) throws IOException {
            this.file = f; this.rate = rate; this.ch = ch; this.frames = frames;
            raf = new RandomAccessFile(f, "r"); fc = raf.getChannel();
        }
        /** Načíta n rámcov do out (prekladané). */
        void read(long at, int n, short[] out, ByteBuffer tmp) throws IOException {
            tmp.clear(); tmp.limit(n * ch * 2);
            long pos = at * ch * 2;
            while (tmp.hasRemaining()) { int r = fc.read(tmp, pos); if (r < 0) throw new IOException("eof"); pos += r; }
            tmp.flip(); tmp.asShortBuffer().get(out, 0, n * ch);
        }
        ByteBuffer buf(int n) { return ByteBuffer.allocate(n * ch * 2).order(ByteOrder.LITTLE_ENDIAN); }
        void close(boolean del) { try { raf.close(); } catch (IOException e) { /* */ } if (del) file.delete(); }
    }

    static final class Writer {
        final File file; final int rate, ch; final OutputStream os; final ByteBuffer bb; long frames;
        final Pyramid.Builder pb; final Meter meter; float peak;
        Writer(File f, int rate, int ch, boolean peaks, Meter meter) throws IOException {
            file = f; this.rate = rate; this.ch = ch; this.meter = meter;
            os = new BufferedOutputStream(new FileOutputStream(f), 1 << 16);
            bb = ByteBuffer.allocate(BLOCK * ch * 2).order(ByteOrder.LITTLE_ENDIAN);
            pb = peaks ? new Pyramid.Builder() : null;
        }
        void write(short[] s, int n) throws IOException {
            int off = 0;
            while (off < n) {
                int k = Math.min(BLOCK, n - off);
                bb.clear();
                ShortBuffer sb = bb.asShortBuffer();
                sb.put(s, off * ch, k * ch);
                os.write(bb.array(), 0, k * ch * 2);
                if (pb != null) pb.add(s, off * ch, k, ch);
                if (meter != null) meter.add(s, off * ch, k);
                for (int i = off * ch, e = (off + k) * ch; i < e; i++) { int v = Math.abs((int) s[i]); if (v > peak) peak = v; }
                frames += k; off += k;
            }
        }
        Track done() throws IOException {
            os.close();
            Track t = new Track(file, rate, ch, frames);
            if (pb != null) t.pyr = pb.build();
            return t;
        }
        void abort() { try { os.close(); } catch (IOException e) { /* */ } file.delete(); }
    }

    /* ---------- Pyramída špičiek ---------- */
    static final class Pyramid {
        final List<byte[]> levels = new ArrayList<>();
        static byte q(double v) { return (byte) Math.min(255, Math.round(Math.sqrt(Math.min(1, v)) * 255)); }
        static double dq(byte b) { double v = (b & 255) / 255.0; return v * v; }

        static final class Builder {
            byte[] d = new byte[4096]; int len, cnt, mx, samples; double e;
            void add(short[] s, int off, int n, int ch) {
                for (int i = 0; i < n; i++) {
                    for (int c = 0; c < ch; c++) { int v = s[off++]; int a = v < 0 ? -v : v; if (a > mx) mx = a; e += (double) v * v; }
                    samples += ch;
                    if (++cnt == BASE) flush();
                }
            }
            void flush() {
                if (cnt == 0) return;
                if (len + 2 > d.length) d = Arrays.copyOf(d, d.length * 2);
                d[len++] = q(mx / 32768.0); d[len++] = q(Math.sqrt(e / samples) / 32768.0);
                cnt = mx = samples = 0; e = 0;
            }
            Pyramid build() {
                flush();
                Pyramid p = new Pyramid();
                byte[] cur = Arrays.copyOf(d, len);
                p.levels.add(cur);
                while (cur.length > 2048) {
                    int n = cur.length / 2, m = (n + 3) / 4;
                    byte[] nx = new byte[m * 2];
                    for (int i = 0; i < m; i++) {
                        int mx = 0, k = 0; double e = 0;
                        for (int j = i * 4; j < Math.min(n, i * 4 + 4); j++) { mx = Math.max(mx, cur[j * 2] & 255); double r = dq(cur[j * 2 + 1]); e += r * r; k++; }
                        nx[i * 2] = (byte) mx; nx[i * 2 + 1] = q(Math.sqrt(e / k));
                    }
                    p.levels.add(nx); cur = nx;
                }
                return p;
            }
        }

        /** n dvojíc (špička, rms) pre úsek [a,b). */
        static byte[] query(Track t, long a, long b, int n) throws IOException {
            byte[] out = new byte[n * 2];
            a = Math.max(0, Math.min(a, t.frames)); b = Math.max(a, Math.min(b, t.frames));
            if (b <= a || n <= 0) return out;
            double per = (double) (b - a) / n;
            if (per < BASE) {
                int span = (int) (b - a);
                short[] s = new short[span * t.ch];
                t.read(a, span, s, t.buf(span));
                for (int i = 0; i < n; i++) {
                    int x = (int) (i * per), y = Math.min(span, Math.max(x + 1, (int) ((i + 1) * per)));
                    int mx = 0; double e = 0;
                    for (int j = x * t.ch; j < y * t.ch; j++) { int v = Math.abs((int) s[j]); if (v > mx) mx = v; e += (double) v * v; }
                    out[i * 2] = q(mx / 32768.0); out[i * 2 + 1] = q(Math.sqrt(e / Math.max(1, (y - x) * t.ch)) / 32768.0);
                }
                return out;
            }
            int lv = 0; double blk = BASE;
            while (lv + 1 < t.pyr.levels.size() && blk * 4 <= per) { lv++; blk *= 4; }
            byte[] d = t.pyr.levels.get(lv); int cnt = d.length / 2;
            for (int i = 0; i < n; i++) {
                int x = Math.min(cnt - 1, (int) ((a + i * per) / blk)), y = Math.min(cnt, Math.max(x + 1, (int) ((a + (i + 1) * per) / blk)));
                int mx = 0; double e = 0;
                for (int j = x; j < y; j++) { mx = Math.max(mx, d[j * 2] & 255); double r = dq(d[j * 2 + 1]); e += r * r; }
                out[i * 2] = (byte) mx; out[i * 2 + 1] = q(Math.sqrt(e / Math.max(1, y - x)));
            }
            return out;
        }
    }

    /* ---------- ITU-R BS.1770 ---------- */
    static final class Meter {
        final int ch, hop; final double b0, b1, b2, a1, a2, c1, c2;
        final double[] st; double[] e = new double[1024]; int ne, cnt; double acc; long total;
        Meter(int fs, int ch) {
            this.ch = ch; hop = (int) Math.round(fs * 0.1); st = new double[ch * 6];
            double K = Math.tan(Math.PI * 1681.974450955533 / fs), Q = 0.7071752369554196;
            double Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416), a0 = 1 + K / Q + K * K;
            b0 = (Vh + Vb * K / Q + K * K) / a0; b1 = 2 * (K * K - Vh) / a0; b2 = (Vh - Vb * K / Q + K * K) / a0;
            a1 = 2 * (K * K - 1) / a0; a2 = (1 - K / Q + K * K) / a0;
            K = Math.tan(Math.PI * 38.13547087602444 / fs); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
            c1 = 2 * (K * K - 1) / a0; c2 = (1 - K / Q + K * K) / a0;
        }
        void add(short[] s, int off, int n) {
            for (int i = 0; i < n; i++) {
                for (int c = 0; c < ch; c++) {
                    int o = c * 6; double x = s[off++] / 32768.0;
                    double y = b0 * x + b1 * st[o] + b2 * st[o + 1] - a1 * st[o + 2] - a2 * st[o + 3];
                    st[o + 1] = st[o]; st[o] = x; st[o + 3] = st[o + 2]; st[o + 2] = y;
                    double z = y - c1 * st[o + 4] - c2 * st[o + 5], v = z - 2 * st[o + 4] + st[o + 5];
                    st[o + 5] = st[o + 4]; st[o + 4] = z;
                    acc += v * v;
                }
                total++;
                if (++cnt == hop) push();
            }
        }
        void push() { if (ne == e.length) e = Arrays.copyOf(e, ne * 2); e[ne++] = acc * (ch == 1 ? 2 : 1); acc = 0; cnt = 0; }
        static double l(double v) { return v > 0 ? -0.691 + 10 * Math.log10(v) : Double.NEGATIVE_INFINITY; }
        double result(boolean shortMode) {
            if (cnt > 0) push();
            if (total == 0) return Double.NEGATIVE_INFINITY;
            double win = hop * 4.0;
            if (total < win) { double s = 0; for (int i = 0; i < ne; i++) s += e[i]; return l(s / (shortMode ? win : total)); }
            int full = (int) (total / hop), nw = full - 3;
            double[] w = new double[nw]; double mx = 0;
            for (int i = 0; i < nw; i++) { w[i] = (e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / win; mx = Math.max(mx, w[i]); }
            if (shortMode) { if (total % hop != 0) { int i = ne - 4; mx = Math.max(mx, (e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / win); } return l(mx); }
            double s = 0; int k = 0;
            for (double v : w) if (l(v) > -70) { s += v; k++; }
            if (k == 0) return Double.NEGATIVE_INFINITY;
            double rel = l(s / k) - 10; s = 0; k = 0;
            for (double v : w) if (l(v) > -70 && l(v) > rel) { s += v; k++; }
            return l(s / k);
        }
    }

    /* ---------- Analýza ---------- */
    static long snap(Track t, long at) throws IOException {
        at = Math.max(0, Math.min(t.frames, at));
        if (at == 0 || at == t.frames) return at;
        int r = (int) Math.round(t.rate * 0.012);
        long lo = Math.max(0, at - r - 1), hi = Math.min(t.frames, at + r + 1);
        int n = (int) (hi - lo); short[] s = new short[n * t.ch];
        t.read(lo, n, s, t.buf(n));
        int c0 = (int) (at - lo), best = c0, bv = Integer.MAX_VALUE;
        for (int d = 0; d <= r; d++) for (int k = 0; k < (d == 0 ? 1 : 2); k++) {
            int i = k == 0 ? c0 + d : c0 - d;
            if (i <= 0 || i >= n) continue;
            int a = mono(s, i - 1, t.ch), b = mono(s, i, t.ch);
            if ((a <= 0 && b >= 0) || (a >= 0 && b <= 0)) return lo + (Math.abs(a) < Math.abs(b) ? i - 1 : i);
            if (Math.abs(b) < bv) { bv = Math.abs(b); best = i; }
        }
        return lo + best;
    }
    static int mono(short[] s, int i, int ch) { return ch > 1 ? s[i * 2] + s[i * 2 + 1] : s[i]; }

    static long[] silence(Track t, long a, long b) throws IOException {
        byte[] d = t.pyr.levels.get(0);
        int x0 = (int) (a / BASE), x1 = (int) Math.min(d.length / 2, (b + BASE - 1) / BASE);
        double mx = 0;
        for (int i = x0; i < x1; i++) mx = Math.max(mx, Pyramid.dq(d[i * 2]));
        if (mx < 1e-4) return new long[]{a, b};
        double th = Math.max(mx * lin(-45), lin(-60));
        int i = x0; while (i < x1 && Pyramid.dq(d[i * 2]) <= th) i++;
        int j = x1 - 1; while (j > i && Pyramid.dq(d[j * 2]) <= th) j--;
        if (i >= x1) return new long[]{a, b};
        int lim = (int) (th * 32768);
        short[] s = new short[BASE * t.ch]; ByteBuffer bb = t.buf(BASE);
        long s0 = (long) i * BASE; int n = (int) Math.min(BASE, t.frames - s0); t.read(s0, n, s, bb);
        long st = s0; for (int k = 0; k < n * t.ch; k++) if (Math.abs((int) s[k]) > lim) { st = s0 + k / t.ch; break; }
        long e0 = (long) j * BASE; n = (int) Math.min(BASE, t.frames - e0); t.read(e0, n, s, bb);
        long en = e0 + n; for (int k = n * t.ch - 1; k >= 0; k--) if (Math.abs((int) s[k]) > lim) { en = e0 + k / t.ch + 1; break; }
        return new long[]{Math.max(a, st - Math.round(t.rate * 0.003)), Math.min(b, en + Math.round(t.rate * 0.02))};
    }

    /* ---------- Popis úprav ---------- */
    static final class Seg { long a, b; boolean rev; Seg(long a, long b, boolean r) { this.a = a; this.b = b; rev = r; } }
    static final class Clip {
        List<Seg> segs = new ArrayList<>();
        double stretch = 1, speed = 1, semis, fadeIn, fadeOut, gainDb, norm = Double.NaN, xfade; String curve = "smooth";
        long src() { long n = 0; for (Seg s : segs) n += s.b - s.a; return n; }
        String key() {
            StringBuilder k = new StringBuilder().append(stretch).append('|').append(speed).append('|').append(semis);
            for (Seg s : segs) k.append('|').append(s.a).append('-').append(s.b).append(s.rev ? 'r' : 'f');
            return k.toString();
        }
    }
    static final class Stage { Track t; double lufs, peak; boolean own; }
    static final class Out { long start, len; double raw, lufs, gainDb, limited; }
    static final class Result { Track t; List<Out> clips = new ArrayList<>(); boolean own = true; }

    static double curve(String c, double t) {
        switch (c) {
            case "smooth": return 0.5 - 0.5 * Math.cos(Math.PI * t);
            case "soft": return t * t * t;
            case "fast": return Math.sin(t * Math.PI / 2);
            default: return t;
        }
    }

    final File dir; final Track src; final boolean shortMode; int seq;
    Map<String, Stage> cache = new HashMap<>();

    Engine(File dir, Track src, boolean shortMode) { this.dir = dir; this.src = src; this.shortMode = shortMode; }
    File tmp(String ext) { return new File(dir, "t" + (seq++) + ext); }

    void need(long frames) throws IOException {
        if (dir.getUsableSpace() < frames * src.ch * 2 + (64L << 20)) throw new IOException("space");
    }

    Stage stage(Clip c, Progress pr) throws IOException {
        String key = c.key();
        Stage hit = cache.get(key);
        if (hit != null) return hit;
        Stage st = new Stage();
        long n = c.src();
        boolean plain = c.stretch == 1 && c.speed == 1 && c.semis == 0;
        Seg f = c.segs.get(0);
        short[] buf = new short[BLOCK * src.ch], ob = new short[BLOCK * src.ch];
        ByteBuffer bb = src.buf(BLOCK);
        Meter m = new Meter(src.rate, src.ch);
        if (plain && c.segs.size() == 1 && f.a == 0 && f.b == src.frames && !f.rev) {
            int pk = 0;
            for (long p = 0; p < n; p += BLOCK) {
                int k = (int) Math.min(BLOCK, n - p); src.read(p, k, buf, bb); m.add(buf, 0, k);
                for (int i = 0; i < k * src.ch; i++) { int v = Math.abs((int) buf[i]); if (v > pk) pk = v; }
                if ((p / BLOCK) % 32 == 0) pr.at((double) p / n);
            }
            st.t = src; st.lufs = m.result(shortMode); st.peak = pk / 32768.0;
            cache.put(key, st); return st;
        }
        long target = Math.max(1, Math.round(n * (c.stretch / c.speed)));
        need(target);
        Writer w = new Writer(tmp(".pcm"), src.rate, src.ch, true, m);
        try {
            Sonic so = null;
            if (!plain) {
                so = new Sonic(src.rate, src.ch);
                so.setSpeed((float) (1 / c.stretch)); so.setRate((float) c.speed); so.setPitch((float) Math.pow(2, c.semis / 12));
            }
            int ch = src.ch; long done = 0;
            for (Seg s : c.segs) {
                long len = s.b - s.a;
                int edge = (int) Math.min(len / 4, Math.round(src.rate * 0.002));
                boolean in = s.rev ? s.b < src.frames : s.a > 0, out = s.rev ? s.a > 0 : s.b < src.frames;
                for (long p = 0; p < len; p += BLOCK) {
                    int k = (int) Math.min(BLOCK, len - p);
                    if (s.rev) {
                        src.read(s.b - p - k, k, buf, bb);
                        for (int i = 0, j = k - 1; i < j; i++, j--) for (int q = 0; q < ch; q++) { short v = buf[i * ch + q]; buf[i * ch + q] = buf[j * ch + q]; buf[j * ch + q] = v; }
                    } else src.read(s.a + p, k, buf, bb);
                    // Mikro-prechod na strihoch proti lupnutiu.
                    if ((in && p < edge) || (out && p + k > len - edge)) for (int i = 0; i < k; i++) {
                        long g = p + i; double v = 1;
                        if (in && g < edge) v = (double) g / edge;
                        if (out && len - 1 - g < edge) v = Math.min(v, (double) (len - 1 - g) / edge);
                        if (v < 1) for (int q = 0; q < ch; q++) buf[i * ch + q] = (short) (buf[i * ch + q] * v);
                    }
                    if (so == null) w.write(buf, k);
                    else { so.writeShortToStream(buf, k); drain(so, ob, w, target); }
                    done += k;
                    if ((done / BLOCK) % 16 == 0) pr.at((double) done / n);
                }
            }
            if (so != null) {
                so.flushStream(); drain(so, ob, w, target);
                Arrays.fill(ob, (short) 0);
                while (w.frames < target) w.write(ob, (int) Math.min(BLOCK, target - w.frames));
            }
            st.t = w.done(); st.own = true; st.lufs = m.result(shortMode); st.peak = w.peak / 32768.0;
        } catch (IOException | RuntimeException e) { w.abort(); throw e; }
        cache.put(key, st);
        return st;
    }
    static void drain(Sonic so, short[] ob, Writer w, long target) throws IOException {
        int k;
        while ((k = so.readShortFromStream(ob, BLOCK)) > 0) { int u = (int) Math.min(k, target - w.frames); if (u > 0) w.write(ob, u); }
    }

    /** Vykreslí celý dokument do jedného PCM súboru. */
    Result render(List<Clip> clips, Progress pr) throws IOException {
        Result r = new Result();
        long all = 0, doneAll = 0;
        for (Clip c : clips) all += Math.max(1, Math.round(c.src() * (c.stretch / c.speed)));
        Map<String, Stage> keep = new HashMap<>();
        List<Stage> stages = new ArrayList<>();
        for (Clip c : clips) {
            final long d0 = doneAll, tot = all; final long bl = Math.max(1, Math.round(c.src() * (c.stretch / c.speed)));
            Stage s = stage(c, p -> pr.at(0.6 * (d0 + p * bl) / tot));
            stages.add(s); keep.put(c.key(), s); doneAll += bl;
        }
        for (Map.Entry<String, Stage> e : cache.entrySet()) if (!keep.containsKey(e.getKey()) && e.getValue().own) e.getValue().t.close(true);
        cache = keep;

        int ch = src.ch, rate = src.rate;
        if (clips.size() == 1) {
            Clip c = clips.get(0); Stage s = stages.get(0);
            double g = gainFor(c, s);
            if (c.fadeIn <= 0 && c.fadeOut <= 0 && xf(c, s.t.frames) == 0 && Math.abs(g) < 1e-6) {
                Out o = new Out(); o.len = s.t.frames; o.raw = o.lufs = s.lufs;
                r.t = s.t; r.own = false; r.clips.add(o); return r;
            }
        }
        need(all);
        Writer w = new Writer(tmp(".pcm"), rate, ch, true, null);
        try {
            short[] buf = new short[BLOCK * ch], tail = new short[BLOCK * ch], ob = new short[BLOCK * ch];
            float[] fb = new float[BLOCK * ch];
            ByteBuffer bb = src.buf(BLOCK);
            doneAll = 0;
            for (int ci = 0; ci < clips.size(); ci++) {
                Clip c = clips.get(ci); Stage s = stages.get(ci);
                long body = s.t.frames, x = xf(c, body), n = body - x;
                long fi = Math.round(c.fadeIn * rate), fo = Math.round(c.fadeOut * rate);
                if (fi + fo > n) { double k = (double) n / (fi + fo); fi = (long) Math.floor(fi * k); fo = (long) Math.floor(fo * k); }
                Out o = new Out(); o.start = w.frames; o.len = n; o.raw = s.lufs; o.gainDb = gainFor(c, s);
                double g = lin(o.gainDb);
                // Limiter zasiahne, len keď by zosilnenie alebo prelínanie prekročilo 0 dBFS.
                boolean limit = (g > 1.0001 && s.peak * g > 1.0) || (x > 0 && s.peak * g * 1.42 > 1.0 && g > 1.0001);
                Limiter lim = limit ? new Limiter(rate, ch, Math.max(CEIL, Math.min(0.999, s.peak))) : null;
                Meter m = new Meter(rate, ch);
                for (long p = 0; p < n; p += BLOCK) {
                    int k = (int) Math.min(BLOCK, n - p);
                    s.t.read(p, k, buf, bb);
                    int kx = p < x ? (int) Math.min(k, x - p) : 0;
                    if (kx > 0) s.t.read(n + p, kx, tail, bb);
                    for (int i = 0; i < k; i++) {
                        long at = p + i; double v = g;
                        if (at < fi) v *= curve(c.curve, (double) at / fi);
                        if (n - 1 - at < fo) v *= curve(c.curve, (double) (n - 1 - at) / fo);
                        if (i < kx) {
                            double t = (double) at / x * Math.PI / 2, A = Math.sin(t), B = Math.cos(t);
                            for (int q = 0; q < ch; q++) fb[i * ch + q] = (float) ((buf[i * ch + q] * A + tail[i * ch + q] * B) / 32768.0 * v);
                        } else for (int q = 0; q < ch; q++) fb[i * ch + q] = (float) (buf[i * ch + q] / 32768.0 * v);
                    }
                    int got = k;
                    if (lim != null) got = lim.run(fb, k, ob);
                    else for (int i = 0; i < k * ch; i++) ob[i] = s16(fb[i]);
                    m.add(ob, 0, got); w.write(ob, got);
                    if ((p / BLOCK) % 16 == 0) pr.at(0.6 + 0.4 * (doneAll + p) / all);
                }
                if (lim != null) {
                    int got = lim.flush(ob); m.add(ob, 0, got); w.write(ob, got);
                    o.limited = -db(lim.min);
                }
                o.lufs = m.result(shortMode);
                r.clips.add(o); doneAll += body;
            }
            r.t = w.done();
        } catch (IOException | RuntimeException e) { w.abort(); throw e; }
        return r;
    }
    long xf(Clip c, long body) { long x = Math.min(Math.round(c.xfade * src.rate), body / 2); return x < 8 ? 0 : x; }
    static double gainFor(Clip c, Stage s) {
        double g = c.gainDb;
        if (!Double.isNaN(c.norm) && !Double.isInfinite(s.lufs)) g += Math.max(-30, Math.min(30, c.norm - s.lufs));
        return g;
    }
    void close() { for (Stage s : cache.values()) if (s.own) s.t.close(true); cache.clear(); src.close(true); }

    /** Dopredný limiter s oneskorením. */
    static final class Limiter {
        final double CEIL; final int ch, look; final float[] ring; final double[] req; final double rel, att;
        long in, out; double cur = 1, min = 1;
        // Kĺzavé minimum požiadavky v okne dopredu.
        final long[] dq; final double[] dv; int h, t;
        Limiter(int rate, int ch, double ceil) {
            this.CEIL = ceil; this.ch = ch; look = Math.max(2, Math.min(BLOCK / 2, (int) Math.round(rate * 0.003)));
            ring = new float[look * ch]; req = new double[look];
            rel = Math.exp(-1 / (rate * 0.08)); att = 1 - Math.exp(-4.0 / look);
            dq = new long[look + 2]; dv = new double[look + 2];
        }
        int run(float[] fb, int n, short[] ob) {
            int o = 0;
            for (int i = 0; i < n; i++) if (step(fb, i * ch, ob, o)) o++;
            return o;
        }
        int flush(short[] ob) {
            float[] z = new float[ch]; int o = 0; long end = in;
            while (out < end) if (step(z, 0, ob, o)) o++;
            return o;
        }
        boolean step(float[] fb, int off, short[] ob, int o) {
            double v = 0; for (int q = 0; q < ch; q++) v = Math.max(v, Math.abs(fb[off + q]));
            double r = v > CEIL ? CEIL / v : 1;
            int slot = (int) (in % look); boolean emit = in >= look;
            if (emit) {
                double target = h != t ? dv[h] : 1;
                target = Math.min(target, r);
                if (target < cur) cur += (target - cur) * att; else cur = target + (cur - target) * rel;
                double g = Math.min(cur, req[slot]);
                if (g < min) min = g;
                for (int q = 0; q < ch; q++) ob[o * ch + q] = s16((float) (ring[slot * ch + q] * g));
                out++;
                if (h != t && dq[h] < out) h = (h + 1) % dq.length;
            }
            for (int q = 0; q < ch; q++) ring[slot * ch + q] = fb[off + q];
            req[slot] = r;
            int L = dq.length;
            while (h != t && dv[(t - 1 + L) % L] >= r) t = (t - 1 + L) % L;
            dq[t] = in; dv[t] = r; t = (t + 1) % L;
            in++;
            return emit;
        }
    }

    static void wav(Track t, long a, long n, File f, Progress pr) throws IOException {
        try (OutputStream os = new BufferedOutputStream(new FileOutputStream(f), 1 << 16)) {
            long bytes = n * t.ch * 2;
            if (bytes > 0x7fff0000L) throw new IOException("size");
            ByteBuffer h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
            h.put(new byte[]{'R', 'I', 'F', 'F'}).putInt((int) bytes + 36).put(new byte[]{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '})
                .putInt(16).putShort((short) 1).putShort((short) t.ch).putInt(t.rate).putInt(t.rate * t.ch * 2).putShort((short) (t.ch * 2)).putShort((short) 16)
                .put(new byte[]{'d', 'a', 't', 'a'}).putInt((int) bytes);
            os.write(h.array());
            ByteBuffer bb = t.buf(BLOCK);
            for (long p = 0; p < n; p += BLOCK) {
                int k = (int) Math.min(BLOCK, n - p) * t.ch * 2; bb.clear(); bb.limit(k);
                long pos = (a + p) * t.ch * 2;
                while (bb.hasRemaining()) { int r = t.fc.read(bb, pos); if (r < 0) throw new IOException("eof"); pos += r; }
                os.write(bb.array(), 0, k);
                pr.at((double) p / n);
            }
        }
    }
}
