# @ai-native-solutions/fallaudio-sdk

Sovereign audio SDK. Node-safe DSP + WAV codec + browser recorder/player wrappers.

Extracted verbatim from the single-file fallaudio editor: same edit ops, same WAV
encoder, same biquad filter recipes, same recording pipeline.

## Install

```bash
npm install @ai-native-solutions/fallaudio-sdk
```

## Node example

```js
import {
  decodeWav, encodeWav,
  normalize, fadeIn, fadeOut, trimSilence,
  applyFilter, stats
} from '@ai-native-solutions/fallaudio-sdk';
import { readFileSync, writeFileSync } from 'node:fs';

const { buffer, sampleRate } = decodeWav(readFileSync('in.wav'));

let out = buffer;
out = trimSilence(out, 0.005);
out = fadeIn(out, [0, 4800]);
out = fadeOut(out, [out.length - 4800, out.length]);
out = applyFilter(out, sampleRate, 'highpass', 80);
const { buffer: normed, gainDb } = normalize(out);
out = normed;

console.log('normalize gain', gainDb.toFixed(2), 'dB');
console.log('stats', stats(out));

writeFileSync('out.wav', encodeWav(out, sampleRate));
```

## Browser example

```js
import { createContext, record, decodeAudioFile, play, encodeWav } from '@ai-native-solutions/fallaudio-sdk';

const ac = createContext();
const rec = await record({ maxSeconds: 10 });
document.querySelector('#stop').onclick = async () => {
  const blob = await rec.stop();
  const { buffer, sampleRate } = await decodeAudioFile(ac, await blob.arrayBuffer());
  play(ac, buffer, sampleRate);
  const wav = encodeWav(buffer, sampleRate);
  // download, upload, or hand to a worker...
};
```

## API surface

### Edit ops
Every op takes a `Float32Array` mono buffer and an optional `[start, end]` range.
They return a new buffer (source is not mutated).

- `cut(buffer, range) → { buffer, clipboard }`
- `copy(buffer, range) → Float32Array`
- `paste(buffer, clip, atSample) → Float32Array`
- `trim(buffer, range) → Float32Array`
- `silence(buffer, range) → Float32Array`
- `fadeIn(buffer, range)` / `fadeOut(buffer, range)`
- `normalize(buffer, range) → { buffer, gainDb, peak }`
- `reverse(buffer, range) → Float32Array`
- `applyGainDb(buffer, db, range) → Float32Array`
- `trimSilence(buffer, threshold=0.01) → Float32Array`
- `stats(buffer, range?) → { samples, peak, peakDb, rms, rmsDb }`
- `toMono(channels) → Float32Array`

### DSP
- `biquad(buffer, sampleRate, type, freq, q?, range?)` — `type` is `'lowpass'`,
  `'highpass'`, or `'bandpass'`. Node-safe RBJ recipe.
- `applyFilter(buffer, sampleRate, type, freq, range?)` — same as biquad with
  `q = 0.7071`.
- `speed(buffer, factor, range?) → { buffer, newRange }` — linear-interpolation
  time stretch (pitch changes too).
- `resample(buffer, srcRate, dstRate) → Float32Array` — linear interp.

### Codec
- `encodeWav(buffer, sampleRate) → Uint8Array` — 16-bit PCM mono.
- `decodeWav(bytes) → { buffer, sampleRate, channels, bitsPerSample }` — decodes
  8/16/24/32-bit PCM and float32 WAV, mixes to mono.

### Browser wrappers
- `isBrowser() → boolean`
- `createContext() → AudioContext`
- `decodeAudioFile(ac, arrayBuffer) → { buffer, sampleRate, channels }`
- `play(ac, buffer, sampleRate, fromSec?) → AudioBufferSourceNode`
- `record({ maxSeconds }) → { stop(), pause(), resume(), stopped }`

### Util
- `fmtTime(sec)` → `mm:ss.mmm`
- `fmtDurShort(sec)` → `250ms` / `1.23s` / `1:23`

## Companion trio

- SDK — `@ai-native-solutions/fallaudio-sdk` (this repo)
- MCP — `@ai-native-solutions/fallaudio-mcp` (stdio · tools + resources)
- API — `@ai-native-solutions/fallaudio-api` (express · docker)

## License

MIT · ai-nativesolutions.com
