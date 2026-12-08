import { windowValues } from './dsp.mjs';

const profiles = {
  hann: {
    name: 'Hann', a: '0.5', b: '0.5',
    description: 'A raised-cosine taper: zero at both ends and largest in the middle. It brings each frame smoothly to zero, reducing the abrupt cut at its boundaries.',
    accessible: 'Hann window: a smooth raised cosine with zero weight at both ends and unit weight at the centre.'
  },
  hamming: {
    name: 'Hamming', a: '0.54', b: '0.46',
    description: 'A rounded taper with weight 0.08 at both ends and the largest weight in the middle. Its endpoints stay slightly above zero, unlike the Hann window.',
    accessible: 'Hamming window: a rounded taper with weight 0.08 at both ends and unit weight at the centre.'
  },
  rect: {
    name: 'Rectangular',
    description: 'Every sample inside the frame has weight 1. The sharp cut to zero at each boundary can produce stronger spectral leakage than a smooth taper.',
    accessible: 'Rectangular window: constant unit weight inside the frame and zero outside, with sharp jumps at both boundaries.'
  }
};

function formula(profile,type){
  const lhs='<mi>w</mi><mo>[</mo><mi>n</mi><mo>]</mo><mo>=</mo>';
  const rhs=type==='rect'?'<mn>1</mn>':`<mn>${profile.a}</mn><mo>−</mo><mn>${profile.b}</mn><mi mathvariant="normal">cos</mi><mo>(</mo><mfrac><mrow><mn>2</mn><mi>π</mi><mi>n</mi></mrow><mrow><mi>M</mi><mo>−</mo><mn>1</mn></mrow></mfrac><mo>)</mo>`;
  return `<math xmlns="http://www.w3.org/1998/Math/MathML" aria-label="${type==='rect'?'w of n equals one':`w of n equals ${profile.a} minus ${profile.b} times cosine of two pi n over M minus one`}">${lhs}${rhs}</math><span class="window-domain">0 ≤ n ≤ M − 1</span>`;
}

export function syncWindowPreview(type,context){
  const profile=profiles[type]||profiles.hann,svg=document.getElementById('window-preview');
  if(svg.dataset.window!==type){
    svg.dataset.window=type;
    const weights=windowValues(129,type),x=u=>40+(u+.1)/1.2*300,y=w=>108-84*w;
    // Draw the zero extension as well as the actual profile, so edge jumps remain visible.
    let path=`M ${x(-.1)} ${y(0)} L ${x(0)} ${y(0)}`;
    weights.forEach((w,n)=>{path+=` L ${x(n/(weights.length-1)).toFixed(2)} ${y(w).toFixed(2)}`;});
    path+=` L ${x(1)} ${y(0)} L ${x(1.1)} ${y(0)}`;
    const yticks=[0,.5,1].map(v=>`<path class="window-grid" d="M 40 ${y(v)} H 340"/><text class="window-tick" x="33" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('');
    const xticks=[0,.5,1].map(v=>`<path class="window-grid" d="M ${x(v)} 16 V 108"/><text class="window-tick" x="${x(v)}" y="126" text-anchor="middle">${v===.5?'½':v}</text>`).join('');
    svg.innerHTML=`${yticks}${xticks}<path class="window-shape-fill" d="${path} Z"/><path class="window-axis" d="M 40 16 V 108 H 340"/><path class="window-shape-line" d="${path}"/><text class="window-axis-title" x="40" y="12" text-anchor="start">w[n]</text><text class="window-axis-title" x="190" y="150" text-anchor="middle">Normalised position n / (M − 1)</text>`;
    svg.setAttribute('aria-label',profile.accessible);
    document.getElementById('window-preview-name').textContent=profile.name+' window';
    document.getElementById('window-shape-description').textContent=profile.description;
    document.getElementById('window-shape-formula').innerHTML=formula(profile,type);
  }
  document.getElementById('window-shape-context').textContent=context.view==='resolution'
    ?`M is the length in samples. The same shape is stretched over ${context.short} ms and ${context.long} ms. All windows are zero outside the frame.`
    :`M is the number of samples in the ${context.ms} ms frame. All windows are zero outside the frame.`;
}
