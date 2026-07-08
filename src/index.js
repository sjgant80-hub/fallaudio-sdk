// @ai-native-solutions/fallaudio-sdk
// Sovereign audio SDK · extracted from fallaudio single-file tool
// MIT · ai-nativesolutions.com
//
// Two surfaces:
//   1. Pure DSP + WAV encode/decode → node-safe, no dependencies
//   2. Recorder / Player / Filter / Speed → Web Audio API (browser only)
//
// The DSP surface uses Float32Array mono buffers with an accompanying sampleRate.
// Every op returns a new buffer where a range is transformed; the source is not
// mutated so the caller can layer undo/redo state on top.

// ── util ────────────────────────────────────────────────────────────────────

export function fmtTime(sec) {
  if (!isFinite(sec)) return '00:00.000';
  sec = Math.max(0, sec);
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec - Math.floor(sec)) * 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(ms).padStart(3, '0');
}

export function fmtDurShort(sec) {
  if (sec < 1) return Math.round(sec * 1000) + 'ms';
  if (sec < 60) return sec.toFixed(2) + 's';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}

function _range(buffer, range) {
  const s = Math.max(0, Math.floor(range?.[0] ?? 0));
  const e = Math.min(buffer.length, Math.floor(range?.[1] ?? buffer.length));
  if (e <= s) throw new Error('empty range');
  return [s, e];
}

// ── edit ops (buffer in, buffer out) ────────────────────────────────────────

export function cut(buffer, range) {
  const [s, e] = _range(buffer, range);
  const nb = new Float32Array(buffer.length - (e - s));
  nb.set(buffer.subarray(0, s), 0);
  nb.set(buffer.subarray(e), s);
  return { buffer: nb, clipboard: buffer.slice(s, e) };
}

export function copy(buffer, range) {
  const [s, e] = _range(buffer, range);
  return buffer.slice(s, e);
}

export function paste(buffer, clip, atSample) {
  const at = Math.max(0, Math.min(buffer.length, Math.floor(atSample ?? 0)));
  const nb = new Float32Array(buffer.length + clip.length);
  nb.set(buffer.subarray(0, at), 0);
  nb.set(clip, at);
  nb.set(buffer.subarray(at), at + clip.length);
  return nb;
}

export function trim(buffer, range) {
  const [s, e] = _range(buffer, range);
  return buffer.slice(s, e);
}

export function silence(buffer, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range);
  for (let i = s; i < e; i++) nb[i] = 0;
  return nb;
}

export function fadeIn(buffer, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range);
  const n = e - s;
  for (let i = 0; i < n; i++) nb[s + i] *= i / n;
  return nb;
}

export function fadeOut(buffer, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range);
  const n = e - s;
  for (let i = 0; i < n; i++) nb[s + i] *= 1 - i / n;
  return nb;
}

export function normalize(buffer, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range);
  let peak = 0;
  for (let i = s; i < e; i++) {
    const a = Math.abs(nb[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-6) return { buffer: nb, gainDb: 0, peak };
  const g = 0.99 / peak;
  for (let i = s; i < e; i++) nb[i] *= g;
  return { buffer: nb, gainDb: 20 * Math.log10(g), peak };
}

export function reverse(buffer, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range);
  const half = Math.floor((e - s) / 2);
  for (let i = 0; i < half; i++) {
    const a = nb[s + i];
    const b = nb[e - 1 - i];
    nb[s + i] = b;
    nb[e - 1 - i] = a;
  }
  return nb;
}

export function applyGainDb(buffer, db, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range);
  const g = Math.pow(10, db / 20);
  for (let i = s; i < e; i++) nb[i] *= g;
  return nb;
}

// Trim leading and trailing silence below a linear threshold.
export function trimSilence(buffer, threshold = 0.01) {
  const n = buffer.length;
  let s = 0;
  while (s < n && Math.abs(buffer[s]) < threshold) s++;
  let e = n;
  while (e > s && Math.abs(buffer[e - 1]) < threshold) e--;
  if (e <= s) return new Float32Array(0);
  return buffer.slice(s, e);
}

// ── stats ───────────────────────────────────────────────────────────────────

export function stats(buffer, range) {
  const [s, e] = _range(buffer, range ?? [0, buffer.length]);
  let peak = 0;
  let sum = 0;
  for (let i = s; i < e; i++) {
    const v = buffer[i];
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / (e - s));
  return {
    samples: e - s,
    peak,
    peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
    rms,
    rmsDb: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
  };
}

// ── mono mixdown (multi-channel → mono Float32) ─────────────────────────────

export function toMono(channels) {
  const n = channels[0].length;
  const c = channels.length;
  const mono = new Float32Array(n);
  for (let ch = 0; ch < c; ch++) {
    const src = channels[ch];
    for (let i = 0; i < n; i++) mono[i] += src[i] / c;
  }
  return mono;
}

// ── WAV encode (PCM 16-bit mono) ────────────────────────────────────────────

export function encodeWav(buffer, sampleRate) {
  const len = buffer.length * 2;
  const ab = new ArrayBuffer(44 + len);
  const view = new DataView(ab);
  let off = 0;
  const writeStr = (s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off++, s.charCodeAt(i));
  };
  writeStr('RIFF');
  view.setUint32(off, 36 + len, true); off += 4;
  writeStr('WAVEfmt ');
  view.setUint32(off, 16, true); off += 4;
  view.setUint16(off, 1, true); off += 2;       // PCM
  view.setUint16(off, 1, true); off += 2;       // mono
  view.setUint32(off, sampleRate, true); off += 4;
  view.setUint32(off, sampleRate * 2, true); off += 4;
  view.setUint16(off, 2, true); off += 2;
  view.setUint16(off, 16, true); off += 2;
  writeStr('data');
  view.setUint32(off, len, true); off += 4;
  for (let i = 0; i < buffer.length; i++) {
    const s = Math.max(-1, Math.min(1, buffer[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Uint8Array(ab);
}

// ── WAV decode (PCM 8/16/24/32-bit or float32, any channel count → mono) ────

export function decodeWav(bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const view = new DataView(buf);
  const readStr = (off, n) => {
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(view.getUint8(off + i));
    return s;
  };
  if (readStr(0, 4) !== 'RIFF' || readStr(8, 4) !== 'WAVE') throw new Error('not a WAV file');
  let off = 12;
  let fmt = null, dataOff = -1, dataLen = 0;
  while (off < view.byteLength - 8) {
    const id = readStr(off, 4);
    const size = view.getUint32(off + 4, true);
    if (id === 'fmt ') {
      fmt = {
        format: view.getUint16(off + 8, true),
        channels: view.getUint16(off + 10, true),
        sampleRate: view.getUint32(off + 12, true),
        bitsPerSample: view.getUint16(off + 22, true),
      };
    } else if (id === 'data') {
      dataOff = off + 8;
      dataLen = size;
      break;
    }
    off += 8 + size;
  }
  if (!fmt || dataOff < 0) throw new Error('missing fmt or data chunk');
  const { format, channels, sampleRate, bitsPerSample } = fmt;
  const bytesPerSample = bitsPerSample / 8;
  const frames = dataLen / (bytesPerSample * channels);
  const mono = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const p = dataOff + (f * channels + c) * bytesPerSample;
      let v;
      if (format === 3 && bitsPerSample === 32) {
        v = view.getFloat32(p, true);
      } else if (bitsPerSample === 16) {
        v = view.getInt16(p, true) / 0x8000;
      } else if (bitsPerSample === 8) {
        v = (view.getUint8(p) - 128) / 128;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(p);
        const b1 = view.getUint8(p + 1);
        const b2 = view.getUint8(p + 2);
        let s = (b2 << 16) | (b1 << 8) | b0;
        if (s & 0x800000) s |= ~0xffffff;
        v = s / 0x800000;
      } else if (bitsPerSample === 32) {
        v = view.getInt32(p, true) / 0x80000000;
      } else {
        throw new Error('unsupported bit depth ' + bitsPerSample);
      }
      sum += v;
    }
    mono[f] = sum / channels;
  }
  return { buffer: mono, sampleRate, channels, bitsPerSample };
}

// ── resample (linear interp, node-safe) ─────────────────────────────────────

export function resample(buffer, srcRate, dstRate) {
  if (srcRate === dstRate) return new Float32Array(buffer);
  const ratio = dstRate / srcRate;
  const outLen = Math.max(1, Math.round(buffer.length * ratio));
  const out = new Float32Array(outLen);
  const step = 1 / ratio;
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * step;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(buffer.length - 1, i0 + 1);
    const t = srcIdx - i0;
    out[i] = buffer[i0] * (1 - t) + buffer[i1] * t;
  }
  return out;
}

// ── change speed (also changes pitch — same as playbackRate) ────────────────

export function speed(buffer, factor, range) {
  const [s, e] = _range(buffer, range ?? [0, buffer.length]);
  const seg = buffer.subarray(s, e);
  // resample with ratio = 1/factor so that a factor of 2 halves the length
  const resampled = resample(seg, 1, 1 / factor);
  const nb = new Float32Array(buffer.length - seg.length + resampled.length);
  nb.set(buffer.subarray(0, s), 0);
  nb.set(resampled, s);
  nb.set(buffer.subarray(e), s + resampled.length);
  return { buffer: nb, newRange: [s, s + resampled.length] };
}

// ── biquad filter (node-safe RBJ-style low/high/bandpass) ───────────────────

export function biquad(buffer, sampleRate, type, freq, q = 0.7071, range) {
  const nb = new Float32Array(buffer);
  const [s, e] = _range(nb, range ?? [0, nb.length]);
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lowpass':
      b0 = (1 - cosw0) / 2; b1 = 1 - cosw0; b2 = (1 - cosw0) / 2;
      a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
      break;
    case 'highpass':
      b0 = (1 + cosw0) / 2; b1 = -(1 + cosw0); b2 = (1 + cosw0) / 2;
      a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
      break;
    case 'bandpass':
      b0 = alpha; b1 = 0; b2 = -alpha;
      a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
      break;
    default:
      throw new Error('unknown filter type: ' + type);
  }
  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
  const na1 = a1 / a0, na2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = s; i < e; i++) {
    const x0 = nb[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    nb[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
  return nb;
}

// ── convenience: apply named filter (mirrors the tool's UI) ─────────────────

export function applyFilter(buffer, sampleRate, type, freq, range) {
  return biquad(buffer, sampleRate, type, freq, 0.7071, range);
}

// ── browser-only: recorder / player wrappers ────────────────────────────────

export function isBrowser() {
  return typeof window !== 'undefined' && typeof AudioContext !== 'undefined';
}

export function createContext() {
  if (!isBrowser()) throw new Error('AudioContext is browser-only');
  const AC = window.AudioContext || window.webkitAudioContext;
  return new AC();
}

export async function decodeAudioFile(ac, arrayBuffer) {
  const decoded = await ac.decodeAudioData(arrayBuffer.slice(0));
  const channels = [];
  for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c));
  return { buffer: toMono(channels), sampleRate: decoded.sampleRate, channels: decoded.numberOfChannels };
}

export function play(ac, buffer, sampleRate, fromSec = 0) {
  const ab = ac.createBuffer(1, buffer.length, sampleRate);
  ab.copyToChannel(buffer, 0);
  const src = ac.createBufferSource();
  src.buffer = ab;
  src.connect(ac.destination);
  const dur = buffer.length / sampleRate;
  const offset = Math.max(0, Math.min(dur - 0.01, fromSec));
  src.start(0, offset);
  return src;
}

export async function record({ maxSeconds = 60 } = {}) {
  if (!isBrowser()) throw new Error('recording is browser-only');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  });
  let mime = 'audio/webm;codecs=opus';
  if (!MediaRecorder.isTypeSupported(mime)) {
    mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm'
      : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
  }
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.start(250);
  let stopTimer = null;
  const stopped = new Promise((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (stopTimer) clearTimeout(stopTimer);
      resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
    };
  });
  stopTimer = setTimeout(() => { try { rec.stop(); } catch {} }, maxSeconds * 1000);
  return {
    stop: () => { try { rec.stop(); } catch {} return stopped; },
    pause: () => rec.pause(),
    resume: () => rec.resume(),
    stopped,
  };
}

// ── default export bundle ───────────────────────────────────────────────────

export default {
  // util
  fmtTime, fmtDurShort,
  // edit
  cut, copy, paste, trim, silence, fadeIn, fadeOut, normalize, reverse,
  applyGainDb, trimSilence, stats, toMono,
  // codec
  encodeWav, decodeWav, resample, speed, biquad, applyFilter,
  // browser
  isBrowser, createContext, decodeAudioFile, play, record,
};
