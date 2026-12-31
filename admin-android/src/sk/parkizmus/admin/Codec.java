package sk.parkizmus.admin;

import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.ShortBuffer;

import sonic.Sonic;

/** Streamové dekódovanie (MediaExtractor + MediaCodec) a kódovanie AAC (MediaCodec + MediaMuxer). */
final class Codec {
    interface Sink { void write(short[] s, int n) throws IOException; void open(int rate, int ch) throws IOException; }

    /** Prevod na 1–2 kanály a 44,1 alebo 48 kHz. */
    static final class Conv {
        final Sink sink; final int inCh, ch; Sonic so; short[] a = new short[0], b = new short[0];
        Conv(Sink sink, int rate, int inCh) throws IOException {
            this.sink = sink; this.inCh = inCh; ch = Math.min(2, inCh);
            int out = rate == 44100 || rate == 48000 ? rate : (rate % 11025 == 0 ? 44100 : 48000);
            if (out != rate) { so = new Sonic(rate, ch); so.setRate((float) rate / out); }
            sink.open(out, ch);
        }
        void put(ShortBuffer sb, int frames) throws IOException {
            if (a.length < frames * ch) { a = new short[frames * ch]; b = new short[Engine.BLOCK * ch]; }
            if (inCh <= 2) sb.get(a, 0, frames * ch);
            else {
                short[] f = new short[inCh];
                for (int i = 0; i < frames; i++) {
                    sb.get(f);
                    double l = f[0], r = f[1];
                    for (int c = 2; c < inCh; c++) { l += f[c] * 0.5; r += f[c] * 0.5; }
                    double k = 1 / (1 + 0.25 * (inCh - 2));
                    a[i * 2] = (short) Math.max(-32768, Math.min(32767, l * k)); a[i * 2 + 1] = (short) Math.max(-32768, Math.min(32767, r * k));
                }
            }
            if (so == null) { sink.write(a, frames); return; }
            so.writeShortToStream(a, frames); drain();
        }
        void drain() throws IOException { int k; while ((k = so.readShortFromStream(b, Engine.BLOCK)) > 0) sink.write(b, k); }
        void end() throws IOException { if (so != null) { so.flushStream(); drain(); } }
    }

    /** [0] zvuková stopa, [1] obrazová stopa. */
    static boolean[] tracks(File f) throws IOException {
        MediaExtractor ex = new MediaExtractor();
        boolean[] t = new boolean[2];
        try {
            ex.setDataSource(f.getPath());
            for (int i = 0; i < ex.getTrackCount(); i++) {
                String m = ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
                if (m == null) continue;
                if (m.startsWith("audio/")) t[0] = true;
                if (m.startsWith("video/")) t[1] = true;
            }
            return t;
        } finally { ex.release(); }
    }

    static void decode(File f, Sink sink, Engine.Progress pr) throws IOException {
        if (wav(f, sink, pr)) return;
        MediaExtractor ex = new MediaExtractor();
        MediaCodec mc = null;
        try {
            ex.setDataSource(f.getPath());
            MediaFormat fmt = null; String mime = null;
            for (int i = 0; i < ex.getTrackCount(); i++) {
                MediaFormat m = ex.getTrackFormat(i); String s = m.getString(MediaFormat.KEY_MIME);
                if (s != null && s.startsWith("audio/")) { ex.selectTrack(i); fmt = m; mime = s; break; }
            }
            if (fmt == null) throw new IOException("noaudio");
            long dur = fmt.containsKey(MediaFormat.KEY_DURATION) ? fmt.getLong(MediaFormat.KEY_DURATION) : 0;
            int rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE), ch = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            mc = MediaCodec.createDecoderByType(mime);
            mc.configure(fmt, null, null, 0);
            mc.start();
            MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo();
            Conv cv = null; boolean inEnd = false, isFloat = false; long last = System.nanoTime(); int tick = 0;
            while (true) {
                boolean busy = false;
                while (!inEnd) {
                    int i = mc.dequeueInputBuffer(0);
                    if (i < 0) break;
                    ByteBuffer ib = mc.getInputBuffer(i);
                    int n = ex.readSampleData(ib, 0);
                    if (n < 0) { mc.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inEnd = true; }
                    else {
                        long ts = ex.getSampleTime();
                        mc.queueInputBuffer(i, 0, n, Math.max(0, ts), 0); ex.advance();
                        if ((++tick & 63) == 0) pr.at(dur > 0 ? Math.min(1, (double) ts / dur) : 0);
                    }
                    busy = true;
                }
                while (true) {
                    int o = mc.dequeueOutputBuffer(bi, busy ? 0 : 2000);
                    if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        MediaFormat of = mc.getOutputFormat();
                        rate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE); ch = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                        isFloat = of.containsKey(MediaFormat.KEY_PCM_ENCODING) && of.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT;
                        continue;
                    }
                    if (o < 0) break;
                    busy = true; last = System.nanoTime();
                    if (bi.size > 0) {
                        if (cv == null) cv = new Conv(sink, rate, ch);
                        ByteBuffer ob = mc.getOutputBuffer(o);
                        ob.position(bi.offset); ob.limit(bi.offset + bi.size); ob.order(ByteOrder.nativeOrder());
                        if (isFloat) {
                            int cnt = bi.size / 4; short[] s = new short[cnt];
                            for (int k = 0; k < cnt; k++) s[k] = Engine.s16(ob.getFloat());
                            cv.put(ShortBuffer.wrap(s), cnt / cv.inCh);
                        } else cv.put(ob.slice().order(ByteOrder.nativeOrder()).asShortBuffer(), bi.size / 2 / cv.inCh);
                    }
                    mc.releaseOutputBuffer(o, false);
                    if ((bi.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        if (cv == null) throw new IOException("noaudio");
                        cv.end(); return;
                    }
                }
                if (System.nanoTime() - last > 15_000_000_000L) throw new IOException("timeout");
            }
        } finally {
            if (mc != null) { try { mc.stop(); } catch (RuntimeException e) { /* */ } mc.release(); }
            ex.release();
        }
    }

    /** Priame čítanie PCM WAV (16/24/32 bit a float). */
    static boolean wav(File f, Sink sink, Engine.Progress pr) throws IOException {
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            byte[] h = new byte[12];
            if (r.length() < 44) return false;
            r.readFully(h);
            if (h[0] != 'R' || h[1] != 'I' || h[8] != 'W' || h[9] != 'A') return false;
            int tag = 0, ch = 0, rate = 0, bits = 0; long pos = 12;
            ByteBuffer c = ByteBuffer.allocate(40).order(ByteOrder.LITTLE_ENDIAN);
            while (pos + 8 <= r.length()) {
                r.seek(pos); r.readFully(c.array(), 0, 8);
                String id = new String(c.array(), 0, 4, "US-ASCII"); long size = c.getInt(4) & 0xffffffffL;
                if (id.equals("fmt ")) {
                    r.readFully(c.array(), 0, (int) Math.min(40, size));
                    tag = c.getShort(0) & 0xffff; ch = c.getShort(2); rate = c.getInt(4); bits = c.getShort(14);
                    if (tag == 0xfffe && size >= 26) tag = c.getShort(24) & 0xffff;
                } else if (id.equals("data")) {
                    boolean pcm = tag == 1 && (bits == 16 || bits == 24 || bits == 32), fl = tag == 3 && bits == 32;
                    if (!(pcm || fl) || ch < 1 || rate < 4000) return false;
                    size = Math.min(size, r.length() - pos - 8);
                    int bps = bits / 8, fs = bps * ch;
                    Conv cv = new Conv(sink, rate, ch);
                    ByteBuffer bb = ByteBuffer.allocate(Engine.BLOCK * fs).order(ByteOrder.LITTLE_ENDIAN);
                    short[] s = new short[Engine.BLOCK * ch];
                    for (long p = 0; p + fs <= size; ) {
                        int n = (int) Math.min(Engine.BLOCK, (size - p) / fs);
                        r.readFully(bb.array(), 0, n * fs);
                        for (int i = 0; i < n * ch; i++) {
                            int o = i * bps;
                            s[i] = fl ? Engine.s16(bb.getFloat(o)) : bb.getShort(o + bps - 2);
                        }
                        cv.put(ShortBuffer.wrap(s), n);
                        p += (long) n * fs; pr.at((double) p / size);
                    }
                    cv.end(); return true;
                }
                pos += 8 + size + (size & 1);
            }
            return false;
        }
    }

    static int kbps(int ch) { return ch == 1 ? 96 : 160; }

    static void aac(Engine.Track t, long a, long n, File out, Engine.Progress pr) throws IOException {
        MediaFormat fmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, t.rate, t.ch);
        fmt.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        fmt.setInteger(MediaFormat.KEY_BIT_RATE, kbps(t.ch) * 1000);
        fmt.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
        MediaCodec mc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
        MediaMuxer mx = null; boolean started = false;
        try {
            mc.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            mc.start();
            mx = new MediaMuxer(out.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo();
            long p = 0, last = System.nanoTime(); boolean inEnd = false; int track = -1, fs = t.ch * 2, tick = 0;
            while (true) {
                boolean busy = false;
                while (!inEnd) {
                    int i = mc.dequeueInputBuffer(0);
                    if (i < 0) break;
                    ByteBuffer ib = mc.getInputBuffer(i); ib.clear();
                    long ts = p * 1_000_000L / t.rate;
                    int k = (int) Math.min(n - p, Math.min(ib.capacity(), 16384) / fs);
                    if (k <= 0) { mc.queueInputBuffer(i, 0, 0, ts, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inEnd = true; }
                    else {
                        ib.limit(k * fs); long pos = (a + p) * fs;
                        while (ib.hasRemaining()) { int r = t.fc.read(ib, pos); if (r < 0) throw new IOException("eof"); pos += r; }
                        mc.queueInputBuffer(i, 0, k * fs, ts, 0); p += k;
                        if ((++tick & 63) == 0) pr.at((double) p / n);
                    }
                    busy = true;
                }
                while (true) {
                    int o = mc.dequeueOutputBuffer(bi, busy ? 0 : 2000);
                    if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { track = mx.addTrack(mc.getOutputFormat()); mx.start(); started = true; continue; }
                    if (o < 0) break;
                    busy = true; last = System.nanoTime();
                    if ((bi.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && bi.size > 0 && started) {
                        ByteBuffer ob = mc.getOutputBuffer(o); ob.position(bi.offset); ob.limit(bi.offset + bi.size);
                        mx.writeSampleData(track, ob, bi);
                    }
                    mc.releaseOutputBuffer(o, false);
                    if ((bi.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) { mx.stop(); started = false; return; }
                }
                if (System.nanoTime() - last > 15_000_000_000L) throw new IOException("timeout");
            }
        } finally {
            try { mc.stop(); } catch (RuntimeException e) { /* */ }
            mc.release();
            if (mx != null) { try { if (started) mx.stop(); } catch (RuntimeException e) { /* */ } try { mx.release(); } catch (RuntimeException e) { /* */ } }
        }
    }
}
