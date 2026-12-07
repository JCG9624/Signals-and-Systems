import { TAU, alternateSampleSigns, lectureSignals, signalSamples, dftCoefficients, correlationSteps, reconstruct, orthogonalitySteps, harmonicVector, hermitianSteps, signedIndex } from './math.mjs?v=7de79f324e11';

const $ = id => document.getElementById(id);
const C = { blue: '#2462b4', purple: '#7a43b2', teal: '#087f83', orange: '#dc661c', grey: '#d7dfe9', navy: '#122d49' };
const validPresets = ['mixture', ...Object.keys(lectureSignals), 'cosine', 'sine', 'square', 'pulse', 'impulse', 'constant', 'alternating', 'noise', 'prbs15', 'prbs31'];
const validPeriods = [4, 8, 15, 16, 31, 32];
const params = new URLSearchParams(location.search);
const bounded = (v, lo, hi, fallback) => Number.isFinite(Number(v)) && v !== null ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : fallback;
const randomSeed = () => window.crypto?.getRandomValues ? window.crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 4294967296);
const initialPreset = validPresets.includes(params.get('preset')) ? params.get('preset') : 'mixture';
const requestedN = validPeriods.includes(Number(params.get('N'))) ? Number(params.get('N')) : 16;
const initialN = lectureSignals[initialPreset]?.length ?? (initialPreset === 'prbs15' ? 15 : initialPreset === 'prbs31' ? 31 : requestedN);
const initialBasisN = validPeriods.includes(Number(params.get('basisN'))) ? Number(params.get('basisN')) : initialN;
const initialTab = ['correlation', 'reconstruction', 'orthogonality'].includes(params.get('view')) ? params.get('view') : 'correlation';
const initialActiveN = initialTab === 'orthogonality' ? initialBasisN : initialN;
const state = {
  N: initialN, basisN: initialBasisN, preset: initialPreset,
  modulate: params.get('modulate') === '1' && initialN % 2 === 0,
  noiseSeed: bounded(params.get('seed'), 0, 4294967295, randomSeed()),
  k: bounded(params.get('k'), 0, initialActiveN - 1, 1), shift: bounded(params.get('shift'), 0, initialN - 1, 0),
  q: bounded(params.get('q'), 0, initialN - 1, 1), phase: bounded(params.get('phase'), -180, 180, 0),
  m: bounded(params.get('m'), 0, initialActiveN - 1, 2),
  tab: initialTab,
  orthogonalityView: params.get('orthoview') === 'vectors' ? 'vectors' : 'signal',
  included: initialActiveN, reconstructionH: 2, playing: false, delay: 400
};
const activePeriod = () => state.tab === 'orthogonality' ? state.basisN : state.N;
const maxHarmonic = () => Math.floor(state.N / 2);
let timer = null, toastTimer = null;
let sourceSamples = [], x = [], coeffs = [], steps = null, ortho = null, vectorM = [], vectorK = [], vectorSteps = null;
let modulationHasEffect = false;
const fmt = (value, digits = 3) => (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits);
const angleOf = a => Math.hypot(a.re, a.im) < 1e-10 ? '—' : `${fmt(Math.atan2(a.im, a.re) * 180 / Math.PI, 0)}°`;
const complexString = a => `${fmt(a.re)} ${a.im < -0.0005 ? '−' : '+'} j${fmt(Math.abs(a.im))}`;
const xml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

function refreshData() {
  sourceSamples = signalSamples(state.N, state.preset, state.shift, state.q, state.phase * Math.PI / 180, state.noiseSeed);
  x = state.modulate ? alternateSampleSigns(sourceSamples) : sourceSamples;
  modulationHasEffect = state.modulate && x.some((value, n) => Math.abs(value - sourceSamples[n]) > 1e-10);
  coeffs = dftCoefficients(x);
  steps = correlationSteps(x, state.k);
  ortho = orthogonalitySteps(state.basisN, state.m, state.k);
  vectorM = harmonicVector(state.basisN, state.m);
  vectorK = harmonicVector(state.basisN, state.k);
  vectorSteps = hermitianSteps(vectorM, vectorK);
}

function svgShell(width, height, label, content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(label)}"><title>${xml(label)}</title><g aria-hidden="true">${content}</g></svg>`;
}

function sampleChart(id, series, options = {}) {
  const el = $(id), w = Math.max(280, Math.round(el.getBoundingClientRect().width)), h = options.height || 195;
  const N = series[0].values.length, left = 38, right = 15, top = 17, bottom = 33;
  const values = series.flatMap(s => s.values);
  const maxAbs = Math.max(options.minScale || 0.35, ...values.map(v => Math.abs(v))) * 1.15;
  const scale = options.scale || Math.ceil(maxAbs * 4) / 4;
  const xp = n => left + (n + 0.3) * (w - left - right) / (N - 0.4);
  const yp = v => top + (scale - v) / (2 * scale) * (h - top - bottom);
  const content = [];
  [-scale, 0, scale].forEach(v => {
    content.push(`<line x1="${left - 1}" x2="${w - right}" y1="${yp(v)}" y2="${yp(v)}" class="${v === 0 ? 'baseline' : 'gridline'}"/><text x="${left - 8}" y="${yp(v) + 4}" text-anchor="end">${fmt(v, Math.abs(v) % 1 ? 2 : 0)}</text>`);
  });
  const stride = Math.max(1, Math.ceil(N / Math.max(4, Math.floor((w - 50) / 40))));
  for (let n = 0; n < N; n += stride) content.push(`<text x="${xp(n)}" y="${h - 16}" text-anchor="middle">${n}</text>`);
  content.push(`<text x="${w - 5}" y="${h - 1}" text-anchor="end" class="axis-label">n</text>`);
  series.forEach((s, si) => {
    const offset = series.length > 1 ? (si - (series.length - 1) / 2) * Math.min(4, (w - 50) / N * 0.18) : 0;
    s.values.forEach((v, n) => {
      const active = options.active === undefined || n < options.active;
      const color = active ? s.color : C.grey;
      const px = xp(n) + offset, py = yp(v);
      content.push(`<g opacity="${s.opacity || 1}"><title>${xml(`${s.name}: n = ${n}, value = ${fmt(v)}`)}</title><line x1="${px}" x2="${px}" y1="${yp(0)}" y2="${py}" stroke="${color}" stroke-width="${s.wide ? 2.5 : 1.6}"/><circle cx="${px}" cy="${py}" r="${s.hollow ? 4.1 : (N > 16 ? 2.6 : 3.4)}" fill="${s.hollow ? '#fff' : color}" stroke="${color}" stroke-width="${s.hollow ? 1.6 : 0}"/></g>`);
    });
  });
  el.innerHTML = svgShell(w, h, options.label || series.map(s => s.name).join(' and '), content.join(''));
}

function complexChart(id, path, count, height = 248) {
  const el = $(id), w = Math.max(185, Math.round(el.getBoundingClientRect().width)), h = height;
  const limit = Math.max(0.2, ...path.flatMap(p => [Math.abs(p.re), Math.abs(p.im)])) * 1.25;
  const left = 30, right = 32, top = 25, bottom = 30;
  const unit = Math.min(w - left - right, h - top - bottom) / (2 * limit);
  const ox = (w + left - right) / 2, oy = (h + top - bottom) / 2;
  const xp = v => ox + unit * v, yp = v => oy - unit * v;
  const range = Math.min(w - left - right, h - top - bottom) / 2;
  const p = path[Math.min(count, path.length - 1)];
  let out = `<defs><marker id="${id}-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${C.orange}"/></marker></defs>`;
  [0.5, 1].forEach(f => out += `<circle cx="${ox}" cy="${oy}" r="${range * f}" fill="none" stroke="#e8edf3" stroke-dasharray="3 4"/>`);
  out += `<line x1="${ox - range}" x2="${ox + range + 10}" y1="${oy}" y2="${oy}" class="baseline"/><line x1="${ox}" x2="${ox}" y1="${oy - range - 4}" y2="${oy + range + 4}" class="baseline"/><text x="${ox + range + 13}" y="${oy + 4}" class="axis-label">Re</text><text x="${ox + 5}" y="${oy - range - 10}" class="axis-label">Im</text><text x="${ox - 7}" y="${oy + 16}" text-anchor="end">0</text><text x="${ox + range}" y="${oy + 17}" text-anchor="middle">${fmt(limit, 2)}</text>`;
  if (count) {
    const points = path.slice(0, count + 1).map(v => `${xp(v.re)},${yp(v.im)}`).join(' ');
    out += `<polyline points="${points}" stroke="#9aafc5" stroke-width="1.5" fill="none"/>`;
    path.slice(1, count + 1).forEach((v, i) => out += `<circle cx="${xp(v.re)}" cy="${yp(v.im)}" r="2.6" fill="#91a8c2"><title>${xml(`After ${i + 1} samples: ${complexString(v)}`)}</title></circle>`);
    if (Math.hypot(p.re, p.im) > 1e-10) out += `<line x1="${ox}" y1="${oy}" x2="${xp(p.re)}" y2="${yp(p.im)}" stroke="${C.orange}" stroke-width="2.8" marker-end="url(#${id}-arrow)"/>`;
  }
  out += `<circle cx="${xp(p.re)}" cy="${yp(p.im)}" r="4.2" fill="${C.orange}"/>`;
  el.innerHTML = svgShell(w, h, `Complex accumulated sum after ${count} samples: ${complexString(p)}. Horizontal axis: real. Vertical axis: imaginary.`, out);
}

function spectrumChart() {
  const el = $('spectrum-chart'), w = Math.max(280, Math.round(el.getBoundingClientRect().width)), h = 169;
  const left = 32, right = 12, top = 12, bottom = 38, max = Math.max(0.1, ...coeffs.map(a => Math.hypot(a.re, a.im))) * 1.22;
  const dx = (w - left - right) / state.N, xp = k => left + dx * (k + 0.5), yp = v => h - bottom - v / max * (h - top - bottom);
  let out = `<line x1="${left}" x2="${w - right}" y1="${yp(0)}" y2="${yp(0)}" class="baseline"/>`;
  [0, max / 2, max].forEach(v => out += `<text x="${left - 6}" y="${yp(v) + 4}" text-anchor="end">${fmt(v, 1)}</text>`);
  coeffs.forEach((a, k) => {
    const mag = Math.hypot(a.re, a.im), color = k === state.k ? C.orange : '#638cbf';
    out += `<g><title>${xml(`k = ${k}, a k = ${complexString(a)}, magnitude = ${fmt(mag)}, phase = ${angleOf(a)}`)}</title>`;
    out += mag < 1e-10
      ? `<circle cx="${xp(k)}" cy="${yp(0)}" r="2.7" fill="white" stroke="${color}" stroke-width="1.6"/>`
      : `<rect x="${xp(k) - dx * 0.27}" width="${dx * .54}" y="${yp(mag)}" height="${yp(0) - yp(mag)}" fill="${color}" rx="1.5"/>`;
    if (state.N <= 16 || k % 4 === 0) out += `<text x="${xp(k)}" y="${h - bottom + 18}" text-anchor="middle" ${k === state.k ? 'class="svg-emphasis"' : ''}>${k}</text>`;
    out += `<rect data-k="${k}" class="hit-area" x="${left + k * dx}" y="${top}" width="${dx}" height="${h - top - 12}"/></g>`;
  });
  out += `<text x="${w - 3}" y="${h - 1}" text-anchor="end" class="axis-label">k</text>`;
  el.innerHTML = svgShell(w, h, 'All Fourier coefficient magnitudes. Orange indicates the selected reference harmonic.', out);
}

function renderCorrelation() {
  sampleChart('input-chart', [{ values: x, color: C.blue, name: 'Input x[n]' }], { label: 'One period of the input sequence' });
  const cos = Array.from({ length: state.N }, (_, n) => Math.cos(TAU * state.k * n / state.N));
  const nsin = Array.from({ length: state.N }, (_, n) => -Math.sin(TAU * state.k * n / state.N));
  sampleChart('basis-chart', [{ values: cos, color: C.purple, name: 'Cosine reference' }, { values: nsin, color: C.teal, name: 'Negative sine reference' }], { scale: 1.25, label: 'Real and imaginary parts of the conjugate complex exponential' });
  sampleChart('product-chart', [{ values: steps.products.map(p => p.re), color: C.purple, name: 'Real product' }, { values: steps.products.map(p => p.im), color: C.teal, name: 'Imaginary product' }], { height: 218, active: state.included, label: `Sample products. The first ${state.included} of ${state.N} are included in the sum.` });
  complexChart('complex-chart', steps.path, state.included);
  const a = steps.path[state.included], full = state.included === state.N;
  $('real-value').textContent = fmt(a.re);
  $('imag-value').textContent = fmt(a.im);
  $('magnitude-value').textContent = fmt(Math.hypot(a.re, a.im));
  $('angle-value').textContent = angleOf(a);
  $('coefficient-heading').innerHTML = full ? `The Fourier coefficient <i>a<sub>${state.k}</sub></i>` : `Partial sum <i>c<sub>${state.k}</sub>(${state.included})</i>`;
  $('sum-status').textContent = full ? 'Full period' : `${state.included} / ${state.N} samples`;
  $('product-count').textContent = `${state.included} of ${state.N} included`;
  $('sum-expression').innerHTML = `${full ? `a<sub>${state.k}</sub>` : `c<sub>${state.k}</sub>(${state.included})`} = ${complexString(a)}`;
  spectrumChart();
  const selected = coeffs[state.k], mag = Math.hypot(selected.re, selected.im);
  const idx = signedIndex(state.k, state.N);
  let insight;
  if (modulationHasEffect) {
    const originalBin = (state.k + state.N / 2) % state.N;
    insight = `Multiplication by (−1)ⁿ moves the original bin ${originalBin} to k = ${state.k}: a${state.k} = ${complexString(selected)}. The spectrum shifts by ${state.N / 2} bins, or 0.5 cycles/sample.`;
  }
  else if (state.preset === 'notes-repeat2' || state.preset === 'notes-repeat4') {
    const repetitions = state.N / 4;
    insight = state.k % repetitions
      ? `Extra frequency bin k = ${state.k}: a${state.k} = 0. The ${repetitions} repeated blocks cancel at this frequency. Zero coefficients are shown as circles on the axis.`
      : `k = ${state.k} has the same frequency (${fmt(idx / state.N)} cycles/sample) and normalised coefficient as k = ${state.k / repetitions} in a four-sample analysis of this signal. The fundamental period is still 4.`;
  }
  else if (state.preset === 'notes-opposite') insight = state.k % 2 === 0
    ? `Even harmonic k = ${state.k}: a${state.k} = 0. The two blocks cancel because x[n + 4] = −x[n].`
    : `Odd harmonic k = ${state.k}: the two half-period contributions reinforce. The sign change between the blocks leaves only odd harmonics.`;
  else if (state.k === 0) insight = `DC coefficient: a₀ = ${fmt(selected.re)}, the mean of x[n].`;
  else if (state.k === state.N / 2) insight = `The Nyquist basis is (−1)ⁿ. Its sine part is zero, so its coefficient is real.`;
  else if (mag < 1e-10) insight = `No component at harmonic ${idx}: both full-period correlations cancel to zero.`;
  else insight = `The pair k = ${state.k} and k = ${state.N - state.k} has amplitude ${fmt(2 * mag)}. For real x[n], these coefficients are complex conjugates.`;
  $('coefficient-insight').textContent = insight;
}

function componentFor(h) {
  const bins = coeffs.map((_, k) => Math.min(k, state.N - k) === h ? k : -1).filter(k => k >= 0);
  return Array.from({ length: state.N }, (_, n) => bins.reduce((s, k) => s + coeffs[k].re * Math.cos(TAU * k * n / state.N) - coeffs[k].im * Math.sin(TAU * k * n / state.N), 0));
}

function renderReconstruction() {
  const H = state.reconstructionH, y = reconstruct(coeffs, H), error = Math.max(...x.map((v, n) => Math.abs(v - y[n])));
  sampleChart('reconstruction-chart', [{ values: x, color: C.blue, name: 'Original input', hollow: true }, { values: y, color: C.orange, name: 'Partial reconstruction', wide: true }], { height: 285 });
  sampleChart('component-chart', [{ values: componentFor(H), color: C.orange, name: `Component ${H}` }], { height: 180 });
  $('reconstruction-error').textContent = `Max error ${fmt(error)}`;
  $('component-label').textContent = H === 0 ? 'DC component' : H === state.N / 2 ? `Nyquist harmonic ${H}` : `Pair ${H} and ${state.N - H}`;
  $('retained-label').textContent = H === maxHarmonic() ? 'All harmonics' : `Through harmonic ${H}`;
  $('reconstruction-note').textContent = H === maxHarmonic() ? 'Every Fourier basis signal is included. The reconstruction agrees with every input sample, up to numerical rounding.' : H === 0 ? 'Only the DC component is included. Add harmonic pairs to recover the changing part of the sequence.' : `Included: DC and harmonics 1 to ${H}, with their conjugate partners. Add the remaining pairs to recover the exact sequence.`;
  let rows = '';
  for (let r = 0; r <= maxHarmonic(); r++) {
    const a = coeffs[r], unique = r === 0 || r === state.N / 2, amp = Math.hypot(a.re, a.im) * (unique ? 1 : 2);
    const title = r === 0 ? '0 <small>DC</small>' : r === state.N / 2 ? `${r} <small>Nyquist</small>` : `${r} &amp; ${state.N - r}`;
    const phase = angleOf(a);
    rows += `<tr data-h="${r}" class="${r === H ? 'current' : r < H ? 'retained' : ''}" tabindex="0" aria-label="Reconstruct through harmonic ${r}, amplitude ${fmt(amp)}, phase ${phase}"><td>${title}</td><td>${fmt(amp)}</td><td>${phase}</td></tr>`;
  }
  $('harmonic-table-body').innerHTML = rows;
}

function renderMatrix() {
  const el = $('orthogonality-matrix'), w = Math.max(280, Math.round(el.getBoundingClientRect().width));
  const left = 42, top = 30, side = Math.min(w - left - 12, 355), h = side + top + 32, cell = side / state.basisN;
  let out = '';
  for (let m = 0; m < state.basisN; m++) for (let k = 0; k < state.basisN; k++) {
    const selected = m === state.m && k === state.k;
    out += `<rect data-m="${m}" data-k="${k}" class="matrix-cell${selected ? ' matrix-selected' : ''}" x="${left + k * cell + .5}" y="${top + m * cell + .5}" width="${Math.max(1, cell - 1)}" height="${Math.max(1, cell - 1)}" fill="${m === k ? C.blue : '#e8eff7'}"><title>m = ${m}, k = ${k}: ${m === k ? 1 : 0}</title></rect>`;
  }
  // Draw the selection last so its outline is visible above neighbouring cells.
  out += `<rect x="${left + state.k * cell}" y="${top + state.m * cell}" width="${cell}" height="${cell}" fill="none" stroke="${C.orange}" stroke-width="2.5" pointer-events="none"/>`;
  const stride = state.basisN <= 16 ? 2 : 4;
  for (let i = 0; i < state.basisN; i += stride) out += `<text x="${left + (i + .5) * cell}" y="${top - 10}" text-anchor="middle">${i}</text><text x="${left - 10}" y="${top + (i + .5) * cell + 4}" text-anchor="end">${i}</text>`;
  out += `<text x="${left + side + 5}" y="${top - 10}" class="axis-label">k</text><text x="9" y="${top + side / 2}" class="axis-label">m</text>`;
  el.innerHTML = svgShell(w, h, `Full-period orthogonality matrix: 1 on the diagonal and 0 elsewhere. Selected pair m = ${state.m}, k = ${state.k}.`, out);
}

const vectorSymbol = r => `<msub><mi mathvariant="bold">v</mi><mn>${r}</mn></msub>`;

function renderVectorView() {
  const norm = v => Math.sqrt(v.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0));
  $('vector-dimension').textContent = `${state.basisN} complex components`;
  $('vector-m-heading').innerHTML = `<math>${vectorSymbol(state.m)}<mo>,</mo><mspace width=".4em"/><mi>m</mi><mo>=</mo><mn>${state.m}</mn></math>`;
  $('vector-k-heading').innerHTML = `<math>${vectorSymbol(state.k)}<mo>,</mo><mspace width=".4em"/><mi>k</mi><mo>=</mo><mn>${state.k}</mn></math>`;
  function entries(v) {
    return v.map((a, n) => `<li class="${n < state.included ? 'included' : 'pending'}${n === state.included - 1 ? ' last-included' : ''}" aria-label="Component ${n}: ${xml(complexString(a))}${n < state.included ? ', included' : ', not yet included'}"><span class="component-index">${n}</span><span class="complex-entry">${complexString(a)}</span></li>`).join('');
  }
  $('vector-m-entries').innerHTML = entries(vectorM);
  $('vector-k-entries').innerHTML = entries(vectorK);
  $('vector-m-norm').innerHTML = `<math><mo>‖</mo>${vectorSymbol(state.m)}<mo>‖</mo><mo>=</mo><mn>${fmt(norm(vectorM))}</mn></math>`;
  $('vector-k-norm').innerHTML = `<math><mo>‖</mo>${vectorSymbol(state.k)}<mo>‖</mo><mo>=</mo><mn>${fmt(norm(vectorK))}</mn></math>`;
  const full = vectorSteps.path[state.basisN], partial = vectorSteps.path[state.included];
  $('vector-full-result').innerHTML = `<math display="block" aria-label="Full inner product equals ${fmt(full.re, 0)}"><mo stretchy="false">⟨</mo>${vectorSymbol(state.m)}<mo>,</mo>${vectorSymbol(state.k)}<mo stretchy="false">⟩</mo><mo>=</mo><mn>${fmt(full.re, 0)}</mn></math>`;
  $('vector-result-explanation').textContent = state.m === state.k ? 'Same harmonic: the inner product is the squared norm, equal to 1.' : 'Different harmonics: the inner product is 0. These unit vectors are orthogonal.';
  $('vector-product-progress').textContent = `${state.included} / ${state.basisN} components`;
  $('vector-current-sum').innerHTML = `<span>${state.included === state.basisN ? 'Full sum' : 'Partial sum'}</span><strong>${complexString(partial)}</strong>`;
  $('vector-products-body').innerHTML = vectorSteps.products.map((p, n) => `<tr class="${n < state.included ? 'included' : 'pending'}${n === state.included - 1 ? ' last-included' : ''}"><td>${n}</td><td>${complexString(p)}</td></tr>`).join('');
}

function renderOrthogonality() {
  const vectorView = state.orthogonalityView === 'vectors';
  $('orthogonal-signal-panel').hidden = vectorView;
  $('orthogonal-vector-panel').hidden = !vectorView;
  for (const view of ['signal', 'vectors']) {
    const active = view === state.orthogonalityView;
    $(`orthoview-${view}`).classList.toggle('active', active);
    $(`orthoview-${view}`).setAttribute('aria-selected', String(active));
    $(`orthoview-${view}`).tabIndex = active ? 0 : -1;
  }
  if (vectorView) { renderVectorView(); return; }
  sampleChart('orthogonal-products', [{ values: ortho.products.map(p => p.re), color: C.purple, name: 'Real part of basis product' }, { values: ortho.products.map(p => p.im), color: C.teal, name: 'Imaginary part of basis product' }], { height: 210, scale: 1.25, active: state.included });
  complexChart('orthogonal-complex', ortho.path, state.included, 220);
  const a = ortho.path[state.included], same = state.k === state.m;
  $('orthogonal-sum').textContent = complexString(a);
  $('orthogonal-result').innerHTML = `⟨b<sub>${state.m}</sub>, b<sub>${state.k}</sub>⟩ = ${same ? 1 : 0}`;
  $('orthogonality-insight').textContent = same ? 'The harmonics match. Every product is 1, so the average over a complete period is 1.' : 'The harmonics differ. The complex products balance around the origin and their average over a complete period is zero. Partial sums need not be zero.';
  renderMatrix();
}

function syncControls() {
  const independent = state.tab === 'orthogonality';
  const N = activePeriod(), isPrbs = state.preset === 'prbs15' || state.preset === 'prbs31';
  $('signal-controls').hidden = independent;
  $('signal-definition').hidden = independent;
  $('orthogonality-notice').hidden = !independent;
  $('preset').value = state.preset; $('period').value = state.N; $('basis-period').value = state.basisN;
  $('period').disabled = isPrbs || Boolean(lectureSignals[state.preset]);
  $('alternate-signs').checked = state.modulate;
  $('alternate-signs').disabled = state.N % 2 !== 0;
  $('modulation-hint').textContent = state.N % 2 === 0 ? 'Multiply by (−1)ⁿ' : 'Requires an even analysis period';
  $('new-noise').hidden = state.preset !== 'noise';
  for (const id of ['shift', 'tone-q']) $(id).max = state.N - 1;
  for (const id of ['harmonic', 'other-harmonic']) $(id).max = N - 1;
  $('shift').value = state.shift; $('shift-value').textContent = `${state.shift} ${state.shift === 1 ? 'sample' : 'samples'}`;
  $('tone-q').value = state.q; $('phase').value = state.phase; $('phase-value').textContent = `${state.phase}°`;
  $('tone-controls').hidden = !['cosine', 'sine'].includes(state.preset);
  $('harmonic').value = state.k; $('k-value').textContent = state.k; $('other-harmonic').value = state.m;
  $('reference-controls').hidden = state.tab === 'reconstruction';
  $('m-field').hidden = state.tab !== 'orthogonality';
  const idx = signedIndex(state.k, N);
  $('k-note').textContent = state.k === 0 ? 'DC: the constant basis signal' : state.k === N / 2 ? 'Nyquist: the alternating basis signal' : idx < 0 ? `Equivalent to harmonic ${idx}; indices repeat modulo ${N}` : `Normalised frequency k/N₀ = ${fmt(state.k / N)} cycles/sample`;
  $('previous-k').disabled = state.k === 0; $('next-k').disabled = state.k === N - 1;
  for (const tab of ['correlation', 'reconstruction', 'orthogonality']) {
    const active = tab === state.tab;
    $(tab).hidden = !active;
    $(`tab-${tab}`).classList.toggle('active', active);
    $(`tab-${tab}`).setAttribute('aria-selected', active ? 'true' : 'false');
    $(`tab-${tab}`).tabIndex = active ? 0 : -1;
  }
  const shift = state.shift ? `, circularly shifted by ${state.shift} ${state.shift === 1 ? 'sample' : 'samples'}` : '';
  const defs = {
    mixture: 'x[n] = 0.6 + 1.2 cos(ω₀n) + 0.8 sin(2ω₀n) + 0.4 cos(3ω₀n + π/3)',
    notes: '[x[0], x[1], x[2], x[3]] = [2, 1, 3, −4]',
    'notes-repeat2': 'Analysis block: [2, 1, 3, −4, 2, 1, 3, −4]',
    'notes-repeat4': 'Analysis block: four copies of [2, 1, 3, −4]',
    'notes-opposite': 'Analysis block: [2, 1, 3, −4, −2, −1, −3, 4]',
    cosine: `x[n] = cos(${state.q}ω₀n ${state.phase < 0 ? '−' : '+'} ${Math.abs(state.phase)}°)`,
    sine: `x[n] = sin(${state.q}ω₀n ${state.phase < 0 ? '−' : '+'} ${Math.abs(state.phase)}°)`,
    square: 'x[n] = 1 for 0 ≤ n < N₀/2; −1 for N₀/2 ≤ n < N₀',
    pulse: 'x[n] = 1 for 0 ≤ n < N₀/4; 0 for the rest of the period',
    impulse: 'x[0] = 1; x[n] = 0 for n = 1, …, N₀ − 1',
    constant: 'x[n] = 1', alternating: state.N % 2 === 0 ? 'x[n] = (−1)ⁿ' : 'x[n] = (−1)ⁿ within one record, followed by periodic repetition',
    noise: 'x[n] = w[n mod N₀], where w is one stored Gaussian noise record',
    prbs15: 'x[n] ∈ {−1, +1}: maximal-length PRBS from a 4-stage shift register',
    prbs31: 'x[n] ∈ {−1, +1}: maximal-length PRBS from a 5-stage shift register'
  };
  $('signal-definition').innerHTML = modulationHasEffect
    ? `<span class="math-serif">v[n]: ${defs[state.preset].replaceAll('x[', 'v[')}</span>${shift}. <span class="math-serif">x[n] = (−1)ⁿv[n]</span>, with period N₀ = ${state.N}.`
    : `<span class="math-serif">${defs[state.preset]}</span>${shift}. Repeated with period N₀ = ${state.N}.`;
  $('signal-experiment-note').hidden = independent || (!modulationHasEffect && !isPrbs && state.preset !== 'noise' && !lectureSignals[state.preset]);
  $('signal-experiment-note').textContent = modulationHasEffect ? modulationExperimentNote() : lectureSignals[state.preset]
    ? lectureExperimentNote()
    : isPrbs ? `The PRBS has a fixed maximal period of ${state.N} samples. All non-DC Fourier coefficients have the same magnitude; its small DC term reflects the one-sample imbalance between +1 and −1.` : 'One record is drawn from Gaussian white noise with population mean 0 and variance 1, then repeated. The repeated signal is periodic and has a line spectrum. Its sample mean and harmonic magnitudes fluctuate; a short record is not expected to have a perfectly flat spectrum.';
  syncTransport();
}

function lectureExperimentNote() {
  if (state.preset === 'notes-repeat2') return 'Two repetitions: the analysis period is N₀ = 8, while the fundamental period remains 4. Only k = 0, 2, 4, 6 are nonzero; all odd bins are zero. The nonzero normalised coefficients match a four-sample analysis of the same signal.';
  if (state.preset === 'notes-repeat4') return 'Four repetitions: the analysis period is N₀ = 16, while the fundamental period remains 4. Only k = 0, 4, 8, 12 are nonzero; the three extra bins between each pair are zero. The nonzero normalised coefficients match a four-sample analysis of the same signal.';
  if (state.preset === 'notes-opposite') return 'The second four-sample block has the opposite sign: x[n + 4] = −x[n]. The fundamental period is now 8. Even harmonics, including DC, cancel; only k = 1, 3, 5, 7 can be nonzero.';
  return state.shift ? 'Circularly shifted version of the lecture notes, Example 13.2.1. A circular shift changes the Fourier coefficient phases while preserving their magnitudes.' : 'Lecture notes, Example 13.2.1: a₀ = 0.5, a₁ = −0.25 − j1.25, a₂ = 2, a₃ = −0.25 + j1.25. Each coefficient is the correlation averaged over four samples.';
}

function modulationExperimentNote() {
  const half = state.N / 2;
  let note = `Alternate samples change sign (MATLAB: u(2:2:end) = -u(2:2:end)). The spectrum shifts by N₀/2 = ${half} bins, equal to π radians/sample. `;
  const repeatedHalves = sourceSamples.slice(0, half).every((value, n) => Math.abs(value - sourceSamples[n + half]) < 1e-10);
  if (repeatedHalves) note += half % 2 === 0
    ? `The identical halves each have ${half} samples. This shift is even, so the nonzero even bins stay at even indices; it does not create an odd-harmonics-only spectrum.`
    : `The identical halves each have ${half} samples. This shift is odd, so the nonzero even bins move to odd indices.`;
  else note += 'The sample signs alternate throughout the record; this operation differs from negating the second half.';
  return note;
}

function syncTransport() {
  const reconstruction = state.tab === 'reconstruction';
  const vectorView = state.tab === 'orthogonality' && state.orthogonalityView === 'vectors';
  const total = reconstruction ? maxHarmonic() : activePeriod(), current = reconstruction ? state.reconstructionH : state.included;
  $('progress').max = total; $('progress').value = current;
  $('progress-label').innerHTML = reconstruction ? `Highest harmonic <b>${current} / ${total}</b>` : `${vectorView ? 'Components' : 'Samples'} included <b>${current} / ${total}</b>`;
  $('play').textContent = state.playing ? 'Pause' : reconstruction ? 'Animate reconstruction' : vectorView ? 'Animate inner product' : state.tab === 'orthogonality' ? 'Animate cancellation' : 'Animate correlation';
  $('step').textContent = reconstruction ? 'Next harmonic' : vectorView ? 'Next component' : 'Next sample';
  $('step').disabled = current === total || state.playing;
  $('restart').textContent = reconstruction ? 'Start with DC' : 'Reset sum';
  $('finish').textContent = reconstruction ? 'All harmonics' : 'Show result';
}

function updateURL() {
  const p = new URLSearchParams();
  p.set('preset', state.preset); p.set('N', state.N); p.set('k', state.k);
  if (state.modulate) p.set('modulate', '1');
  if (state.basisN !== state.N) p.set('basisN', state.basisN);
  if (state.preset === 'noise') p.set('seed', state.noiseSeed);
  if (state.shift) p.set('shift', state.shift);
  if (['cosine', 'sine'].includes(state.preset)) { p.set('q', state.q); if (state.phase) p.set('phase', state.phase); }
  if (state.tab !== 'correlation') p.set('view', state.tab);
  if (state.tab === 'orthogonality') { p.set('m', state.m); if (state.orthogonalityView === 'vectors') p.set('orthoview', 'vectors'); }
  history.replaceState(null, '', `${location.pathname}?${p}`);
}

function render() {
  syncControls();
  if (state.tab === 'correlation') renderCorrelation();
  if (state.tab === 'reconstruction') renderReconstruction();
  if (state.tab === 'orthogonality') renderOrthogonality();
}

function changed({ full = true, reset = true } = {}) {
  stop();
  if (reset) state.included = activePeriod();
  if (full) refreshData();
  render(); updateURL();
}

function stop() { clearTimeout(timer); timer = null; state.playing = false; }

function advance() {
  if (state.tab === 'reconstruction') state.reconstructionH = Math.min(maxHarmonic(), state.reconstructionH + 1);
  else state.included = Math.min(activePeriod(), state.included + 1);
  render();
}

function isFinished() { return state.tab === 'reconstruction' ? state.reconstructionH >= maxHarmonic() : state.included >= activePeriod(); }

function tick() {
  if (!state.playing) return;
  advance();
  if (isFinished()) { stop(); syncTransport(); return; }
  timer = setTimeout(tick, state.delay);
}

function switchTab(tab) {
  const previousN = activePeriod();
  state.tab = tab;
  state.k %= activePeriod(); state.m %= activePeriod();
  if (previousN !== activePeriod()) state.included = activePeriod();
  changed({ reset: false });
}

function setSignalPeriod(N) {
  state.N = N; state.k %= N; state.m %= N; state.q %= N; state.shift %= N;
  if (N % 2 !== 0) state.modulate = false;
  state.reconstructionH = Math.min(state.reconstructionH, maxHarmonic());
}
$('preset').addEventListener('change', e => {
  state.preset = e.target.value;
  if (lectureSignals[state.preset]) { setSignalPeriod(lectureSignals[state.preset].length); state.shift = 0; }
  if (state.preset === 'prbs15') setSignalPeriod(15);
  if (state.preset === 'prbs31') setSignalPeriod(31);
  if (state.preset === 'noise') state.noiseSeed = randomSeed();
  state.reconstructionH = Math.min(2, maxHarmonic()); changed();
});
$('period').addEventListener('change', e => { setSignalPeriod(Number(e.target.value)); changed(); });
$('alternate-signs').addEventListener('change', e => { state.modulate = e.target.checked && state.N % 2 === 0; changed(); });
$('basis-period').addEventListener('change', e => {
  state.basisN = Number(e.target.value); state.k %= state.basisN; state.m %= state.basisN; changed();
});
$('new-noise').addEventListener('click', () => {
  const previous = state.noiseSeed;
  state.noiseSeed = randomSeed();
  if (state.noiseSeed === previous) state.noiseSeed = (previous + 1) >>> 0;
  changed(); toast('New noise record generated.');
});
$('shift').addEventListener('input', e => { state.shift = Number(e.target.value); changed(); });
$('tone-q').addEventListener('input', e => { if (e.target.value === '') return; state.q = bounded(e.target.value, 0, state.N - 1, 1); changed(); });
$('tone-q').addEventListener('change', e => { state.q = bounded(e.target.value, 0, state.N - 1, 1); changed(); });
$('phase').addEventListener('input', e => { state.phase = Number(e.target.value); changed(); });
$('harmonic').addEventListener('input', e => { state.k = Number(e.target.value); changed(); });
$('previous-k').addEventListener('click', () => { if (state.k > 0) { state.k--; changed(); } });
$('next-k').addEventListener('click', () => { if (state.k < activePeriod() - 1) { state.k++; changed(); } });
$('other-harmonic').addEventListener('input', e => { if (e.target.value === '') return; state.m = bounded(e.target.value, 0, activePeriod() - 1, 2); changed(); });
$('other-harmonic').addEventListener('change', e => { state.m = bounded(e.target.value, 0, activePeriod() - 1, 2); changed(); });
$('reset-setup').addEventListener('click', () => {
  Object.assign(state, { N: 16, basisN: 16, preset: 'mixture', modulate: false, noiseSeed: randomSeed(), k: 1, m: 2, shift: 0, q: 1, phase: 0, reconstructionH: 2 }); changed();
});
for (const tab of ['correlation', 'reconstruction', 'orthogonality']) $(`tab-${tab}`).addEventListener('click', () => switchTab(tab));
function switchOrthogonalityView(view) { state.orthogonalityView = view; changed({ full: false, reset: false }); }
for (const view of ['signal', 'vectors']) $(`orthoview-${view}`).addEventListener('click', () => switchOrthogonalityView(view));
document.querySelector('.orthogonality-view-toggle').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const view = e.key === 'Home' ? 'signal' : e.key === 'End' ? 'vectors' : state.orthogonalityView === 'signal' ? 'vectors' : 'signal';
  switchOrthogonalityView(view); $(`orthoview-${view}`).focus();
});
document.querySelector('.tabs').addEventListener('keydown', e => {
  const tabs = ['correlation', 'reconstruction', 'orthogonality'];
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (tabs.indexOf(state.tab) + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
  switchTab(tabs[next]); $(`tab-${tabs[next]}`).focus();
});
$('play').addEventListener('click', () => {
  if (state.playing) { stop(); syncTransport(); return; }
  if (isFinished()) { if (state.tab === 'reconstruction') state.reconstructionH = 0; else state.included = 0; }
  state.playing = true; render(); timer = setTimeout(tick, state.delay);
});
$('step').addEventListener('click', () => { stop(); advance(); });
$('restart').addEventListener('click', () => { stop(); if (state.tab === 'reconstruction') state.reconstructionH = 0; else state.included = 0; render(); });
$('finish').addEventListener('click', () => { stop(); if (state.tab === 'reconstruction') state.reconstructionH = maxHarmonic(); else state.included = activePeriod(); render(); });
$('progress').addEventListener('input', e => { stop(); if (state.tab === 'reconstruction') state.reconstructionH = Number(e.target.value); else state.included = Number(e.target.value); render(); });
$('speed').addEventListener('change', e => { state.delay = Number(e.target.value); });
$('spectrum-chart').addEventListener('click', e => { const target = e.target.closest('[data-k]'); if (target) { state.k = Number(target.dataset.k); changed(); } });
$('orthogonality-matrix').addEventListener('click', e => { const target = e.target.closest('[data-m]'); if (target) { state.m = Number(target.dataset.m); state.k = Number(target.dataset.k); changed(); } });
function selectH(e) { const row = e.target.closest('[data-h]'); if (row) { state.reconstructionH = Number(row.dataset.h); changed({ full: false, reset: false }); } }
$('harmonic-table-body').addEventListener('click', selectH);
$('harmonic-table-body').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const h = Number(e.target.closest('[data-h]')?.dataset.h); selectH(e); document.querySelector(`[data-h="${h}"]`)?.focus(); } });
$('share').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); toast('Setup link copied.'); }
  catch { toast('Copy the current address to share this setup.'); }
});
function toast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.add('visible'); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3000); }
let resizing = false;
window.addEventListener('resize', () => { if (resizing) return; resizing = true; requestAnimationFrame(() => { resizing = false; render(); }); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); syncTransport(); } });
refreshData(); render(); updateURL();


