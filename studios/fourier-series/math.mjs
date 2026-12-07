export const TAU = 2 * Math.PI;

export function alternateSampleSigns(samples) {
  return samples.map((value, n) => n % 2 === 0 ? value : -value);
}

const lectureBlock = [2, 1, 3, -4];
const lectureRecord = signs => Object.freeze(signs.flatMap(sign => lectureBlock.map(value => sign * value)));
export const lectureSignals = Object.freeze({
  notes: lectureRecord([1]),
  'notes-repeat2': lectureRecord([1, 1]),
  'notes-repeat4': lectureRecord([1, 1, 1, 1]),
  'notes-alternating': Object.freeze(alternateSampleSigns(lectureRecord([1, 1])))
});

export function prbsSequence(order) {
  if (![4, 5].includes(order)) throw new Error('This studio supports PRBS orders 4 and 5.');
  // Primitive recurrences b[n+4] = b[n+1] XOR b[n],
  // and b[n+5] = b[n+2] XOR b[n], starting from the all-ones state.
  const register = Array(order).fill(1), sequence = [];
  const tap = order === 4 ? 1 : 2;
  for (let n = 0; n < 2 ** order - 1; n++) {
    sequence.push(register[0] ? 1 : -1);
    const feedback = register[0] ^ register[tap];
    register.shift(); register.push(feedback);
  }
  return sequence;
}

export function gaussianRecord(N, seed = 1) {
  let state = seed >>> 0;
  function uniform() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296;
  }
  const record = [];
  while (record.length < N) {
    const radius = Math.sqrt(-2 * Math.log(uniform())), angle = TAU * uniform();
    record.push(radius * Math.cos(angle));
    if (record.length < N) record.push(radius * Math.sin(angle));
  }
  return record;
}

export function signalSamples(N, preset, shift = 0, q = 1, phase = 0, seed = 1) {
  const record = lectureSignals[preset] || (preset === 'noise' ? gaussianRecord(N, seed) : preset === 'prbs15' ? prbsSequence(4) : preset === 'prbs31' ? prbsSequence(5) : null);
  if (record && record.length !== N) throw new Error('The selected record must use its full period.');
  return Array.from({ length: N }, (_, n) => {
    const t = ((n - shift) % N + N) % N;
    if (record) return record[t];
    const w = TAU * t / N;
    switch (preset) {
      case 'cosine': return Math.cos(q * w + phase);
      case 'sine': return Math.sin(q * w + phase);
      case 'square': return t < N / 2 ? 1 : -1;
      case 'pulse': return t < Math.max(1, Math.round(N / 4)) ? 1 : 0;
      case 'impulse': return t === 0 ? 1 : 0;
      case 'constant': return 1;
      case 'alternating': return t % 2 ? -1 : 1;
      default: return 0.6 + 1.2 * Math.cos(w) + 0.8 * Math.sin(2 * w) + 0.4 * Math.cos(3 * w + Math.PI / 3);
    }
  });
}

export function dftCoefficients(x) {
  const N = x.length;
  return Array.from({ length: N }, (_, k) => {
    let re = 0, im = 0;
    x.forEach((v, n) => {
      const angle = TAU * k * n / N;
      re += v * Math.cos(angle) / N;
      im -= v * Math.sin(angle) / N;
    });
    return { re: clean(re), im: clean(im) };
  });
}

export function correlationSteps(x, k) {
  const N = x.length;
  const products = x.map((v, n) => ({ re: v * Math.cos(TAU * k * n / N), im: -v * Math.sin(TAU * k * n / N) }));
  const path = [{ re: 0, im: 0 }];
  for (const p of products) {
    const last = path[path.length - 1];
    path.push({ re: clean(last.re + p.re / N), im: clean(last.im + p.im / N) });
  }
  return { products, path };
}

export function reconstruct(coeffs, maxHarmonic) {
  const N = coeffs.length;
  return Array.from({ length: N }, (_, n) => coeffs.reduce((sum, a, k) => {
    if (Math.min(k, N - k) > maxHarmonic) return sum;
    const angle = TAU * k * n / N;
    return sum + a.re * Math.cos(angle) - a.im * Math.sin(angle);
  }, 0));
}

export function orthogonalitySteps(N, m, k) {
  const products = Array.from({ length: N }, (_, n) => ({ re: Math.cos(TAU * (m - k) * n / N), im: Math.sin(TAU * (m - k) * n / N) }));
  const path = [{ re: 0, im: 0 }];
  for (const p of products) {
    const last = path[path.length - 1];
    path.push({ re: clean(last.re + p.re / N), im: clean(last.im + p.im / N) });
  }
  return { products, path };
}

export function harmonicVector(N, r) {
  return Array.from({ length: N }, (_, n) => ({
    re: clean(Math.cos(TAU * r * n / N) / Math.sqrt(N)),
    im: clean(Math.sin(TAU * r * n / N) / Math.sqrt(N))
  }));
}

// Linear in the first argument, matching the correlation convention in this studio.
export function hermitianSteps(u, v) {
  if (u.length !== v.length) throw new Error('The vectors must have the same dimension.');
  const products = u.map((a, n) => ({
    re: clean(a.re * v[n].re + a.im * v[n].im),
    im: clean(a.im * v[n].re - a.re * v[n].im)
  }));
  const path = [{ re: 0, im: 0 }];
  for (const p of products) {
    const last = path[path.length - 1];
    path.push({ re: clean(last.re + p.re), im: clean(last.im + p.im) });
  }
  return { products, path };
}

export function clean(x) { return Math.abs(x) < 1e-12 ? 0 : x; }
export function signedIndex(k, N) { return k > N / 2 ? k - N : k; }


