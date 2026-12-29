package sk.parkizmus.admin;

import java.io.File;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.util.*;

/** Spustenie: admin-android/test/run.sh */
public class EngineTest {
    static void ok(boolean c, String m) { if (!c) throw new AssertionError(m); System.out.println("ok  " + m); }
    static final int R = 44100;
    static Engine.Track sine(File d, double sec, double hz, double amp, int ch, double pad) throws Exception {
        Engine.Writer w = new Engine.Writer(new File(d, "src" + System.nanoTime()), R, ch, true, null);
        int n = (int) (sec * R), p = (int) (pad * R); short[] b = new short[4096 * ch];
        for (int i = 0; i < n; i += 4096) {
            int k = Math.min(4096, n - i);
            for (int j = 0; j < k; j++) { int t = i + j; short v = t < p || t >= n - p ? 0 : Engine.s16((float) (amp * Math.sin(2 * Math.PI * hz * t / R))); for (int c = 0; c < ch; c++) b[j * ch + c] = v; }
            w.write(b, k);
        }
        return w.done();
    }
    static short[] all(Engine.Track t) throws Exception { short[] s = new short[(int) t.frames * t.ch]; t.read(0, (int) t.frames, s, t.buf((int) t.frames)); return s; }
    static double freq(Engine.Track t) throws Exception {
        short[] s = all(t); int a = (int) t.frames / 4, b = (int) t.frames * 3 / 4, z = 0;
        for (int i = a; i < b; i++) if (s[i * t.ch] < 0 && s[(i + 1) * t.ch] >= 0) z++;
        return z * (double) R / (b - a);
    }
    static Engine.Clip clip(long a, long b) { Engine.Clip c = new Engine.Clip(); c.segs.add(new Engine.Seg(a, b, false)); return c; }
    static Engine.Result one(Engine e, Engine.Clip c) throws Exception { return e.render(Collections.singletonList(c), Engine.NONE); }

    public static void main(String[] args) throws Exception {
        File d = Files.createTempDirectory("eng").toFile();
        Engine.Track t = sine(d, 4, 997, 0.1, 2, 0);
        Engine e = new Engine(d, t, false);
        Engine.Result r = one(e, clip(0, t.frames));
        ok(Math.abs(r.clips.get(0).lufs + 20) < 0.3, "LUFS stereo 997 Hz -20 dBFS = " + r.clips.get(0).lufs);
        ok(r.t == t, "bez úprav sa nič nekopíruje");
        Engine.Clip c = clip(0, t.frames); c.stretch = 1.5; r = one(e, c);
        ok(r.t.frames == t.frames * 3 / 2 && Math.abs(freq(r.t) - 997) < 15, "stretch 1.5 drží tón " + freq(r.t));
        c = clip(0, t.frames); c.speed = 1.5; r = one(e, c);
        ok(r.t.frames == Math.round(t.frames / 1.5) && Math.abs(freq(r.t) - 1495) < 20, "speed 1.5 " + freq(r.t));
        c = clip(0, t.frames); c.semis = -12; r = one(e, c);
        ok(r.t.frames == t.frames && Math.abs(freq(r.t) - 498) < 12, "pitch -12 " + freq(r.t));
        c = clip(0, t.frames); c.norm = -14; r = one(e, c);
        ok(Math.abs(r.clips.get(0).lufs + 14) < 0.3, "normalizácia " + r.clips.get(0).lufs);
        c = clip(0, t.frames); c.gainDb = 26; r = one(e, c);
        int mx = 0; for (short v : all(r.t)) mx = Math.max(mx, Math.abs(v));
        ok(r.t.frames == t.frames && mx <= 29300 && r.clips.get(0).limited > 5, "limiter " + mx);
        c = clip(0, t.frames); c.fadeIn = 1; c.fadeOut = 1; r = one(e, c);
        short[] s = all(r.t); ok(s[0] == 0 && s[s.length - 1] == 0, "fade");
        c = clip(0, t.frames); c.xfade = 0.5; r = one(e, c);
        ok(r.t.frames == t.frames - R / 2, "prelínanie slučky");
        Engine.Clip c2 = clip(0, R); c2.segs.get(0).rev = true;
        r = e.render(Arrays.asList(clip(0, R), c2), Engine.NONE);
        ok(r.t.frames == 2L * R && r.clips.get(1).start == R, "dva klipy");
        c = clip(1000, 3000); c.stretch = 2; r = one(e, c); ok(r.t.frames == 4000, "krátky úsek");
        long z = Engine.snap(t, 1011); s = all(t);
        ok(Math.abs(s[(int) z * 2]) < 400, "prechod nulou");
        byte[] pk = Engine.Pyramid.query(t, 0, t.frames, 300); ok(Math.abs(Engine.Pyramid.dq(pk[200]) - 0.1) < 0.01, "špičky");
        pk = Engine.Pyramid.query(t, 0, 500, 300); ok(pk.length == 600, "jemné špičky");
        File wv = new File(d, "o.wav"); Engine.wav(t, 10, 100, wv, Engine.NONE); ok(wv.length() == 444, "wav");
        e.close();
        Engine.Track q = sine(d, 3, 440, 0.5, 1, 1);
        long[] sb = Engine.silence(q, 0, q.frames);
        ok(Math.abs(sb[0] - R) < 400 && Math.abs(sb[1] - 2 * R) < 1200, "ticho " + sb[0] + " " + sb[1]);
        q.close(true);
        // 20 minút v malej halde
        Engine.Track big = sine(d, 1200, 220, 0.2, 2, 0);
        e = new Engine(d, big, false);
        c = clip(0, big.frames); c.stretch = 1.1; c.norm = -16; c.fadeOut = 3;
        long t0 = System.currentTimeMillis(); r = one(e, c);
        ok(r.t.frames == Math.round(big.frames * 1.1) && big.pyr.levels.size() > 2, "20 min render " + (System.currentTimeMillis() - t0) + " ms");
        r.t.close(true); e.close();
        for (File f : d.listFiles()) f.delete(); d.delete();
    }
}
