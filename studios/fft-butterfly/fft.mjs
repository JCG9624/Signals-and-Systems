export const TAU = 2 * Math.PI;
export const add = (a, b) => ({ re: a.re + b.re, im: a.im + b.im });
export const sub = (a, b) => ({ re: a.re - b.re, im: a.im - b.im });
export const mul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export const twiddle = (N, r) => ({ re: Math.cos(TAU * r / N), im: -Math.sin(TAU * r / N) });

export function bitReverseOrder(N) {
  if (N < 2 || !Number.isInteger(Math.log2(N))) throw new Error('A radix-2 FFT needs a power-of-two length of at least 2.');
  const bits = Math.log2(N);
  return Array.from({ length: N }, (_, n) => {
    let reversed = 0;
    for (let i = 0; i < bits; i++) reversed = 2 * reversed + ((n >> i) & 1);
    return reversed;
  });
}

export function fftTrace(input) {
  const N = input.length, levels = Math.log2(N), order = bitReverseOrder(N);
  const stages = [order.map(n => ({ ...input[n] }))], butterflies = [];
  for (let s = 1; s <= levels; s++) {
    const m = 2 ** s, half = m / 2, previous = stages[s - 1];
    const next = previous.map(a => ({ ...a }));
    for (let base = 0; base < N; base += m) for (let j = 0; j < half; j++) {
      const p = base + j, q = p + half, r = j * N / m;
      const a = { ...previous[p] }, b = { ...previous[q] }, W = twiddle(N, r), t = mul(W, b);
      const upper = add(a, t), lower = sub(a, t);
      next[p] = upper; next[q] = lower;
      butterflies.push({ index: butterflies.length, stage: s, local: butterflies.length % (N / 2), m, j, base, p, q, r, a, b, W, t, upper, lower });
    }
    stages.push(next);
  }
  return { N, levels, order, stages, butterflies, output: stages[levels] };
}

export function directDFT(input) {
  const N = input.length;
  return Array.from({ length: N }, (_, k) => input.reduce((sum, value, n) => {
    const angle = TAU * k * n / N;
    return add(sum, mul(value, { re: Math.cos(angle), im: -Math.sin(angle) }));
  }, { re: 0, im: 0 }));
}

export function presetInput(N, preset, q = 1, seed = 2026) {
  if (preset === 'notes') {
    if (N !== 4) throw new Error('The lecture-notes example uses exactly four samples.');
    return [2, 1, 3, -4].map(re => ({ re, im: 0 }));
  }
  let r = seed >>> 0;
  const random = () => { r = (Math.imul(1664525, r) + 1013904223) >>> 0; return r / 4294967296; };
  return Array.from({ length: N }, (_, n) => {
    const angle = TAU * q * n / N;
    switch (preset) {
      case 'impulse': return { re: n === 0 ? 1 : 0, im: 0 };
      case 'constant': return { re: 1, im: 0 };
      case 'cosine': return { re: Math.cos(angle), im: 0 };
      case 'sine': return { re: Math.sin(angle), im: 0 };
      case 'exponential': return { re: Math.cos(angle), im: Math.sin(angle) };
      case 'mixture': return { re: Math.cos(TAU * n / N) + 0.5 * Math.sin(2 * TAU * n / N), im: 0 };
      case 'random': return { re: Math.floor(random() * 9) - 4, im: 0 };
      default: return { re: n, im: 0 };
    }
  });
}
