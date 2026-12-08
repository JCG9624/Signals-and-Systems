export const nextPow2 = n => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

export function fft(input) {
  const N = input.length;
  if (N < 2 || (N & (N - 1))) throw new Error('FFT length must be a power of two.');
  const re = Float64Array.from(input), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len *= 2) {
    const wr = Math.cos(-2 * Math.PI / len), wi = Math.sin(-2 * Math.PI / len);
    for (let i = 0; i < N; i += len) {
      let ur = 1, ui = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const vr = re[b] * ur - im[b] * ui, vi = re[b] * ui + im[b] * ur;
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
        const tmp = ur * wr - ui * wi;
        ui = ur * wi + ui * wr; ur = tmp;
      }
    }
  }
  return { re, im };
}

export function windowValues(M, type = 'hann') {
  return Float64Array.from({ length: M }, (_, n) => type === 'rect' ? 1 : type === 'hamming'
    ? 0.54 - 0.46 * Math.cos(2 * Math.PI * n / (M - 1))
    : 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (M - 1)));
}

export function magnitude(input, denominator = input.length) {
  const { re, im } = fft(input), N = input.length;
  return Float64Array.from({ length: N / 2 + 1 }, (_, k) =>
    Math.hypot(re[k], im[k]) * (k === 0 || k === N / 2 ? 1 : 2) / denominator);
}
export const toDb = x => 20 * Math.log10(Math.max(1e-10, x));

export function fullSpectrum(signal) {
  const N = nextPow2(signal.data.length), padded = new Float64Array(N);
  padded.set(signal.data);
  const amp = magnitude(padded, signal.data.length);
  return { amp, db: Float32Array.from(amp, toDb), nfft: N, fs: signal.fs };
}

export function stft(signal, options) {
  const M = Math.max(4, Math.round(signal.fs * options.ms / 1000));
  const hop = Math.max(1, Math.round(signal.fs * options.hop / 1000));
  const nfft = nextPow2(M) * (options.pad || 1), bins = nfft / 2 + 1;
  const w = windowValues(M, options.window), sum = w.reduce((a, b) => a + b, 0);
  const frames = Math.floor((signal.data.length - 1) / hop) + 1;
  const db = new Float32Array(frames * bins), buf = new Float64Array(nfft);
  const left = Math.floor(M / 2);
  for (let m = 0; m < frames; m++) {
    buf.fill(0);
    for (let n = 0; n < M; n++) buf[n] = (signal.data[m * hop + n - left] || 0) * w[n];
    const amp = magnitude(buf, sum);
    for (let k = 0; k < bins; k++) db[m * bins + k] = toDb(amp[k]);
  }
  return { db, frames, bins, M, hop, nfft, w, left, fs: signal.fs, duration: signal.data.length / signal.fs };
}

export function frameSamples(signal, spec, m) {
  const raw = Float32Array.from({ length: spec.M }, (_, n) => signal.data[m * spec.hop + n - spec.left] || 0);
  return { raw, weighted: raw.map((x, n) => x * spec.w[n]) };
}

export function readPCM(buffer) {
  const d = new DataView(buffer), str = (a, n) => String.fromCharCode(...new Uint8Array(buffer, a, n));
  if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') throw new Error('Not a WAV file.');
  let fs, channels, bits, format, start, bytes;
  for (let p = 12; p + 8 <= d.byteLength;) {
    const id = str(p, 4), size = d.getUint32(p + 4, true);
    if (id === 'fmt ') { format = d.getUint16(p + 8, true); channels = d.getUint16(p + 10, true); fs = d.getUint32(p + 12, true); bits = d.getUint16(p + 22, true); }
    if (id === 'data') { start = p + 8; bytes = Math.min(size, d.byteLength - start); }
    p += 8 + size + size % 2;
  }
  if (format !== 1 || bits !== 16 || !start || !fs || !channels) throw new Error('Expected PCM 16-bit WAV.');
  const data = new Float32Array(Math.floor(bytes / (channels * 2)));
  for (let i = 0; i < data.length; i++) {
    for (let c = 0; c < channels; c++) data[i] += d.getInt16(start + (i * channels + c) * 2, true) / (32768 * channels);
  }
  return { data, fs };
}

export function assemble(parts, labels, gapSeconds = 0.12, padSeconds = 0.08) {
  const fs = parts[0].fs;
  if (parts.some(p => p.fs !== fs)) throw new Error('Sample rates must match.');
  const gap = Math.round(gapSeconds * fs), pad = Math.round(padSeconds * fs);
  const size = 2 * pad + parts.reduce((a, p) => a + p.data.length, 0) + gap * (parts.length - 1);
  const data = new Float32Array(size), segments = [];
  let at = pad;
  parts.forEach((p, i) => { data.set(p.data, at); segments.push({ start: at / fs, end: (at + p.data.length) / fs, label: labels[i] }); at += p.data.length + gap; });
  return { data, fs, segments };
}

export function reverseSignal(signal) {
  const duration = signal.data.length / signal.fs;
  return { ...signal, id: signal.id + '-reverse', title: 'Reversed waveform', data: Float32Array.from(signal.data).reverse(),
    segments: (signal.segments || []).map(s => ({ start: duration - s.end, end: duration - s.start, label: s.label + ' (reversed)' })).reverse() };
}
