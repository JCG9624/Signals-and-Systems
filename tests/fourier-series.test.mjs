import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { alternateSampleSigns, lectureSignals, signalSamples, prbsSequence, gaussianRecord, dftCoefficients, correlationSteps, reconstruct, orthogonalitySteps, harmonicVector, hermitianSteps, TAU } from '../studios/fourier-series/math.mjs';
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-10, `${msg}: ${a} vs ${b}`);
for (const N of [4, 8, 15, 16, 31, 32]) {
  const presets = ['mixture', 'cosine', 'sine', 'square', 'pulse', 'impulse', 'constant', 'alternating', 'noise'];
  presets.push(...Object.keys(lectureSignals).filter(preset => lectureSignals[preset].length === N));
  if (N === 15) presets.push('prbs15');
  if (N === 31) presets.push('prbs31');
  for (const preset of presets) {
    const x = signalSamples(N, preset), a = dftCoefficients(x), y = reconstruct(a, Math.floor(N / 2));
    x.forEach((v, n) => near(y[n], v, `${preset}, N=${N}, inverse at n=${n}`));
    near(x.reduce((s, v) => s + v * v / N, 0), a.reduce((s, v) => s + v.re ** 2 + v.im ** 2, 0), 'Parseval normalisation');
    for (let k = 0; k < N; k++) {
      const p = correlationSteps(x, k).path[N];
      near(p.re, a[k].re, 'Real correlation'); near(p.im, a[k].im, 'Imaginary correlation');
      near(a[k].re, a[(N - k) % N].re, 'Real conjugate symmetry');
      near(a[k].im, -a[(N - k) % N].im, 'Imaginary conjugate symmetry');
    }
    if (N % 2 === 0) {
      const modulated = alternateSampleSigns(x), shifted = dftCoefficients(modulated);
      assert.deepEqual(alternateSampleSigns(modulated), x, 'Applying the alternating signs twice restores the input');
      shifted.forEach((value, k) => {
        const original = a[(k + N / 2) % N];
        near(value.re, original.re, `Half-record spectral shift, ${preset}, N=${N}, k=${k}: real`);
        near(value.im, original.im, `Half-record spectral shift, ${preset}, N=${N}, k=${k}: imaginary`);
      });
      reconstruct(shifted, N / 2).forEach((value, n) => near(value, modulated[n], 'Reconstruct the modulated signal'));
    }
  }
  const sine = dftCoefficients(signalSamples(N, 'sine'));
  near(sine[1].im, -0.5, 'Positive sine frequency uses a negative imaginary coefficient');
  near(sine[N - 1].im, 0.5, 'Negative sine frequency uses a positive imaginary coefficient');
  if (N % 2 === 0) {
    const alternating = dftCoefficients(signalSamples(N, 'alternating'));
    near(alternating[N / 2].re, 1, 'Nyquist coefficient occurs once');
  }
  const shifted = dftCoefficients(signalSamples(N, 'cosine', 3));
  near(shifted[1].re, 0.5 * Math.cos(TAU * 3 / N), 'Circular shift real phase');
  near(shifted[1].im, -0.5 * Math.sin(TAU * 3 / N), 'Circular shift imaginary phase');
  for (let m = 0; m < N; m++) for (let k = 0; k < N; k++) {
    const z = orthogonalitySteps(N, m, k).path[N];
    near(z.re, m === k ? 1 : 0, 'Basis orthogonality real'); near(z.im, 0, 'Basis orthogonality imaginary');
    const vm = harmonicVector(N, m), vk = harmonicVector(N, k);
    near(vm.reduce((s, a) => s + a.re ** 2 + a.im ** 2, 0), 1, 'Normalised harmonic has unit squared norm');
    const dot = hermitianSteps(vm, vk), signal = orthogonalitySteps(N, m, k);
    dot.path.forEach((a, n) => {
      near(a.re, signal.path[n].re, 'Vector and signal views agree at every partial sum: real');
      near(a.im, signal.path[n].im, 'Vector and signal views agree at every partial sum: imaginary');
    });
    near(dot.path[N].re, m === k ? 1 : 0, 'Hermitian dot product gives orthonormality');
    near(dot.path[N].im, 0, 'Complete Hermitian product is real');
  }
}
const notes = signalSamples(4, 'notes');
assert.deepEqual(notes, [2, 1, 3, -4], 'Example 13.2.1 uses the four samples from the lecture notes');
const notesCoefficients = dftCoefficients(notes);
const expectedNotes = [{ re: 0.5, im: 0 }, { re: -0.25, im: -1.25 }, { re: 2, im: 0 }, { re: -0.25, im: 1.25 }];
notesCoefficients.forEach((a, k) => {
  near(a.re, expectedNotes[k].re, `Lecture notes a${k}: real`);
  near(a.im, expectedNotes[k].im, `Lecture notes a${k}: imaginary`);
});
assert.deepEqual(signalSamples(4, 'notes', 1), [-4, 2, 1, 3], 'The lecture-notes record supports circular shifts');
assert.throws(() => signalSamples(8, 'notes'), /full period/);
const alternatingNotes = alternateSampleSigns(signalSamples(8, 'notes-repeat2'));
assert.deepEqual(alternatingNotes, [2, -1, 3, 4, 2, -1, 3, 4], 'MATLAB samples 2, 4, 6, 8 change sign');
assert.notDeepEqual(alternatingNotes, signalSamples(8, 'notes-opposite'), 'Alternating sample signs differs from negating the second block');
dftCoefficients(alternatingNotes).forEach((value, k) => {
  if (k % 2 === 1) near(Math.hypot(value.re, value.im), 0, 'An even-length repeated block retains even harmonics after modulation');
});
const oddLengthBlock = [1, 2, 4];
const modulatedOddRepetitions = alternateSampleSigns([...oddLengthBlock, ...oddLengthBlock]);
dftCoefficients(modulatedOddRepetitions).forEach((value, k) => {
  if (k % 2 === 0) near(Math.hypot(value.re, value.im), 0, 'An odd-length repeated block moves even harmonics to odd indices');
  else assert.ok(Math.hypot(value.re, value.im) > 0.1);
});
for (const repetitions of [2, 4]) {
  const N = 4 * repetitions, preset = `notes-repeat${repetitions}`;
  assert.deepEqual(signalSamples(N, preset), Array.from({ length: repetitions }, () => notes).flat(), 'Whole-record repetition preserves every sample');
  for (const shift of [0, 1, 3, 5, 15]) {
    const original = dftCoefficients(signalSamples(4, 'notes', shift));
    const repeated = dftCoefficients(signalSamples(N, preset, shift));
    repeated.forEach((a, k) => {
      const expected = k % repetitions === 0 ? original[k / repetitions] : { re: 0, im: 0 };
      near(a.re, expected.re, `${repetitions} repetitions, shift ${shift}, bin ${k}: real`);
      near(a.im, expected.im, `${repetitions} repetitions, shift ${shift}, bin ${k}: imaginary`);
    });
  }
  assert.throws(() => signalSamples(4, preset), /full period/);
}
assert.deepEqual(signalSamples(8, 'notes-opposite'), [2, 1, 3, -4, -2, -1, -3, 4], 'Only the second four-sample block changes sign');
for (const shift of [0, 1, 3, 7]) {
  const opposite = signalSamples(8, 'notes-opposite', shift), a = dftCoefficients(opposite);
  for (let n = 0; n < 4; n++) assert.equal(opposite[n + 4], -opposite[n], 'Opposite blocks have half-period antisymmetry');
  a.forEach((value, k) => {
    if (k % 2 === 0) {
      near(value.re, 0, `Opposite blocks, even harmonic ${k}: real`);
      near(value.im, 0, `Opposite blocks, even harmonic ${k}: imaginary`);
    } else assert.ok(Math.hypot(value.re, value.im) > 0.1, 'The lecture example has four nonzero odd harmonics');
  });
}
const oppositeCoefficients = dftCoefficients(signalSamples(8, 'notes-opposite'));
near(oppositeCoefficients[1].re, (2 + 5 / Math.sqrt(2)) / 4, 'Odd harmonic 1: analytical real coefficient');
near(oppositeCoefficients[1].im, (3 / Math.sqrt(2) - 3) / 4, 'Odd harmonic 1: analytical imaginary coefficient');
near(oppositeCoefficients[3].re, (2 - 5 / Math.sqrt(2)) / 4, 'Odd harmonic 3: analytical real coefficient');
near(oppositeCoefficients[3].im, (3 / Math.sqrt(2) + 3) / 4, 'Odd harmonic 3: analytical imaginary coefficient');
const conjugationCheck = hermitianSteps([{re:1,im:1}], [{re:2,im:3}]).path[1];
near(conjugationCheck.re, 5, 'Hermitian product conjugates the second operand: real');
near(conjugationCheck.im, -1, 'Hermitian product conjugates the second operand: imaginary');
assert.throws(() => hermitianSteps([{re:1,im:0}], []), /same dimension/);
for (const order of [4, 5]) {
  const sequence = prbsSequence(order), N = 2 ** order - 1;
  assert.equal(sequence.length, N);
  assert.ok(sequence.every(v => v === 1 || v === -1));
  assert.equal(Math.abs(sequence.reduce((s, v) => s + v, 0)), 1, 'PRBS has a one-sample binary imbalance');
  for (let lag = 0; lag < N; lag++) {
    const R = sequence.reduce((s, v, n) => s + v * sequence[(n + lag) % N] / N, 0);
    near(R, lag === 0 ? 1 : -1 / N, 'PRBS two-level circular autocorrelation');
    if (lag) assert.ok(sequence.some((v, n) => v !== sequence[(n + lag) % N]), 'No shorter PRBS period');
  }
  const a = dftCoefficients(sequence);
  near(Math.hypot(a[0].re, a[0].im), 1 / N, 'PRBS DC magnitude');
  a.slice(1).forEach(v => near(Math.hypot(v.re, v.im), Math.sqrt(N + 1) / N, 'PRBS flat non-DC spectrum'));
  const shifted = signalSamples(N, `prbs${N}`, 3);
  shifted.forEach((v, n) => assert.equal(v, sequence[(n - 3 + N) % N], 'Circular shift of PRBS'));
}
for (const N of [8, 15, 16, 31, 32]) {
  const first = gaussianRecord(N, 1234), second = gaussianRecord(N, 5678);
  assert.deepEqual(first, gaussianRecord(N, 1234), 'The same seed reproduces the same noise record');
  assert.notDeepEqual(first, second, 'A new seed creates a new record');
  assert.equal(first.length, N);
  assert.ok(first.every(Number.isFinite));
  const shifted = signalSamples(N, 'noise', 2, 1, 0, 1234);
  shifted.forEach((v, n) => assert.equal(v, first[(n - 2 + N) % N], 'Noise shifts preserve the stored record'));
}
assert.throws(() => signalSamples(16, 'prbs15'), /full period/);
// Keep changed HTML and module dependencies out of the browser's previous cache.
const assetHash = data => createHash('sha256').update(data).digest('hex').slice(0, 12);
const htmlSource = readFileSync(new URL('../Fourier_Series_Studio.html', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../studios/fourier-series/app.mjs', import.meta.url), 'utf8');
const mathSource = readFileSync(new URL('../studios/fourier-series/math.mjs', import.meta.url));
const styleSource = readFileSync(new URL('../studios/fourier-series/styles.css', import.meta.url));
const appVersion = htmlSource.match(/src="studios\/fourier-series\/app\.mjs\?v=([a-f0-9]{12})"/);
const mathVersion = appSource.match(/from '\.\/math\.mjs\?v=([a-f0-9]{12})'/);
const styleVersion = htmlSource.match(/href="studios\/fourier-series\/styles\.css\?v=([a-f0-9]{12})"/);
assert.ok(appVersion, 'The HTML must request a versioned application module');
assert.ok(mathVersion, 'The application must request a versioned mathematics module');
assert.ok(styleVersion, 'The HTML must request a versioned stylesheet');
assert.equal(appVersion[1], assetHash(appSource), 'The application URL changes with its contents');
assert.equal(mathVersion[1], assetHash(mathSource), 'The mathematics URL changes with its contents');
assert.equal(styleVersion[1], assetHash(styleSource), 'The stylesheet URL changes with its contents');
console.log('Mathematics checks passed: lecture-note repetitions and zero bins; opposite-sign blocks and odd harmonics; odd/even reconstruction and orthogonality; PRBS spectra; reproducible Gaussian records and circular shifts.');


