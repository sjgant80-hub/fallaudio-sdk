// smoke test — runs under node, no browser
import {
  encodeWav, decodeWav, normalize, fadeIn, fadeOut, reverse,
  applyFilter, trimSilence, stats, speed, resample, cut, paste,
} from '../src/index.js';

function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
  console.log('ok  ·', msg);
}

// synth a 1-second sine at 440 Hz, 44.1kHz mono
const sr = 44100;
const N = sr;
const buf = new Float32Array(N);
for (let i = 0; i < N; i++) buf[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sr);

// wav round-trip
const wav = encodeWav(buf, sr);
assert(wav.length === 44 + N * 2, 'wav length matches 16-bit mono header + data');
const decoded = decodeWav(wav);
assert(decoded.sampleRate === sr, 'wav round-trip sample rate');
assert(decoded.buffer.length === N, 'wav round-trip length');
assert(Math.abs(decoded.buffer[100] - buf[100]) < 0.001, 'wav round-trip sample value');

// stats
const s = stats(buf);
assert(Math.abs(s.peak - 0.5) < 0.001, 'stats peak');
assert(s.rmsDb < 0, 'stats rms is negative dB');

// normalize
const { buffer: n, gainDb } = normalize(buf);
assert(Math.abs(stats(n).peak - 0.99) < 0.01, 'normalize peak → 0.99');
assert(gainDb > 5, 'normalize gain positive');

// fades
const fi = fadeIn(buf, [0, 1000]);
assert(fi[0] === 0, 'fadeIn starts at 0');
assert(Math.abs(fi[999] - buf[999] * (999 / 1000)) < 1e-6, 'fadeIn ramps linearly');
const fo = fadeOut(buf, [N - 1000, N]);
assert(Math.abs(fo[N - 1]) < 1e-3, 'fadeOut ends near 0');

// reverse
const r = reverse(buf);
assert(Math.abs(r[0] - buf[N - 1]) < 1e-6, 'reverse swaps first and last');

// filter
const lp = applyFilter(buf, sr, 'lowpass', 200);
assert(stats(lp).peak < stats(buf).peak, 'lowpass at 200Hz attenuates 440Hz sine');

// speed
const { buffer: sp } = speed(buf, 2);
assert(Math.abs(sp.length - N / 2) < 5, 'speed 2x halves length');

// resample
const rs = resample(buf, sr, sr / 2);
assert(Math.abs(rs.length - N / 2) < 5, 'resample halves length');

// cut / paste
const { buffer: cutBuf, clipboard } = cut(buf, [1000, 2000]);
assert(cutBuf.length === N - 1000, 'cut removes range');
assert(clipboard.length === 1000, 'cut returns clipboard');
const pasted = paste(cutBuf, clipboard, 500);
assert(pasted.length === N, 'paste restores length');

// trimSilence
const withSilence = new Float32Array(N + 2000);
withSilence.set(buf, 1000);
const trimmed = trimSilence(withSilence, 0.01);
assert(Math.abs(trimmed.length - N) < 100, 'trimSilence removes leading and trailing silence');

console.log('\nall smoke tests passed');
