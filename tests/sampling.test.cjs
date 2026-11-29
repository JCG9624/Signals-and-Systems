const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const html=readFileSync(join(__dirname,'..','Sampling_ZOH_Studio.html'),'utf8');
const context=vm.createContext({});
vm.runInContext(html.match(/<script id="sampling-math">([\s\S]*?)<\/script>/)[1],context);
const M=context.SamplingMath;
const base={signal:'cosine',frequency:1,sampling:6,amplitude:1,phase:0,span:4};
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);

test('samples use physical time nT_s, including negative indices',()=>{
  const p={...base,frequency:1.7,sampling:5.5,phase:37};
  for(const q of M.samples(p)) {near(q.t,q.n/p.sampling);near(q.y,Math.cos(2*Math.PI*p.frequency*q.t+37*Math.PI/180));}
});
test('ZOH is constant on the correct half-open intervals, also for negative time',()=>{
  const p={...base,phase:13,sampling:3.7};
  for(let n=-10;n<=10;n++)for(const fraction of [0,.1,.5,.999999])near(M.heldValue(p,(n+fraction)/p.sampling),M.value(p,n/p.sampling));
  for(let n=-10;n<=10;n++)near(M.heldValue(p,(n+1)/p.sampling),M.value(p,(n+1)/p.sampling));
});
test('noncausal interpolation passes through every sample, including negative-time samples',()=>{
  for(const signal of ['cosine','two','sinc','sinc2'])for(const sampling of [.5,3.7,32]) {
    const p={...base,signal,sampling,frequency:1.35,phase:37};
    for(let n=-12;n<=12;n++)near(M.linearInterpolatedValue(p,n/sampling),M.value(p,n/sampling));
  }
});
test('noncausal interpolation follows the straight segment between consecutive samples without overshoot',()=>{
  for(const signal of ['cosine','two','sinc','sinc2'])for(const sampling of [.5,3.7,32]) {
    const p={...base,signal,sampling,frequency:1.35,phase:37};
    for(let n=-10;n<=10;n++) {
      const a=M.value(p,n/sampling),b=M.value(p,(n+1)/sampling);
      for(const fraction of [.125,.5,.9,.999]) {
        const actual=M.linearInterpolatedValue(p,(n+fraction)/sampling);
        near(actual,(1-fraction)*a+fraction*b);
        assert.ok(actual>=Math.min(a,b)-1e-10&&actual<=Math.max(a,b)+1e-10);
      }
    }
  }
});
test('noncausal interpolation is continuous at sampling instants while ZOH can jump',()=>{
  const p={...base,frequency:1.7,sampling:3.7,phase:23},eps=1e-8/p.sampling;
  for(let n=-10;n<=10;n++) {
    const t=n/p.sampling,value=M.value(p,t);
    near(M.linearInterpolatedValue(p,t-eps),value,1e-7);
    near(M.linearInterpolatedValue(p,t+eps),value,1e-7);
  }
  assert.ok(Math.abs(M.heldValue(p,1/p.sampling-eps)-M.heldValue(p,1/p.sampling))>.1);
});
test('causal FOH accesses exactly the current and previous sample, never a future sample',()=>{
  const p={...base,sampling:3.7};
  for(let n=-12;n<=12;n++)for(const fraction of [0,.1,.5,.999]) {
    const accessed=[];
    const sample=k=>{accessed.push(k);assert.ok(k<=n);return k*k-.3*k;};
    const actual=M.causalFirstOrderHeldValue(p,(n+fraction)/p.sampling,sample);
    assert.deepEqual(accessed,[n,n-1]);
    near(actual,sample(n)+fraction*(sample(n)-sample(n-1)));
  }
});
test('causal FOH reproduces an affine sequence exactly without reset jumps',()=>{
  const p={...base,sampling:3.7};
  for(const [slope,offset] of [[0,2],[3,-2],[-.7,1.3]])for(const t of [-3,-.73,0,.21,2]) {
    near(M.causalFirstOrderHeldValue(p,t,n=>slope*n+offset),slope*t*p.sampling+offset);
  }
});
test('causal FOH extrapolates the backward-difference slope and may overshoot',()=>{
  const p={...base,sampling:4};
  for(const fraction of [0,.25,.5,.999])near(M.causalFirstOrderHeldValue(p,fraction/4),1+fraction);
  assert.ok(M.causalFirstOrderHeldValue(p,.2)>1.5);
  near(M.causalFirstOrderHeldValue(p,.25),0);
});
test('causal FOH jump equals the second backward difference at each sample',()=>{
  for(const signal of ['cosine','two','sinc','sinc2']) {
    const p={...base,signal,sampling:3.7,phase:23};
    for(let n=-10;n<=10;n++) {
      const current=M.value(p,n/p.sampling),previous=M.value(p,(n-1)/p.sampling),older=M.value(p,(n-2)/p.sampling);
      const right=M.causalFirstOrderHeldValue(p,n/p.sampling),left=M.causalFirstOrderHeldValue(p,(n-1e-8)/p.sampling);
      near(right,current);
      near(left,2*previous-older,1e-7);
      near(right-left,current-2*previous+older,1e-7);
    }
  }
});
test('folding a 5 Hz cosine at 6 Hz keeps the correct phase',()=>{
  const p={...base,frequency:5,sampling:6,phase:25},r=M.reconstructor(p);
  near(M.fold(5,6),-1);
  for(const t of [-1.73,-.1,0,.08,1.2])near(r(t),Math.cos(2*Math.PI*t-25*Math.PI/180));
  for(let n=-15;n<=15;n++)near(r(n/6),M.value(p,n/6));
});
test('all-zero samples at the Nyquist boundary reconstruct to zero',()=>{
  const p={...base,frequency:2,sampling:4,phase:90},r=M.reconstructor(p);
  assert.equal(M.nyquist(p).kind,'boundary');
  for(const t of [-.73,-.125,0,.125,.9])near(r(t),0);
  near(M.value(p,.125),-1);
});
test('boundary reconstruction preserves the sampled cosine component',()=>{
  for(const phase of [0,25,90,-135]){const p={...base,frequency:2,sampling:4,phase},r=M.reconstructor(p);for(const t of [-.2,0,.13,.5])near(r(t),Math.cos(phase*Math.PI/180)*Math.cos(4*Math.PI*t));}
});
test('colliding tones are combined as complex weights before plotting magnitudes',()=>{
  const p={...base,signal:'two',frequency:2,sampling:6,phase:50},r=M.reconstructor(p);
  for(let n=-20;n<=20;n++)near(r(n/6),M.value(p,n/6));
  const merged=M.mergeLines([{f:1,re:0,im:1},{f:1,re:0,im:-1}]);
  assert.equal(merged.length,0);
});
test('rectangular and triangular spectra invert to the stated sinc pulses',()=>{
  for(const signal of ['sinc','sinc2'])for(const frequency of [.25,1,5.7]){
    const p={...base,signal,frequency,amplitude:1.7,sampling:2.3*frequency},r=M.reconstructor(p);
    for(const t of [-3,-.41,-.000001,0,.000001,.23,2.7])near(r(t),M.value(p,t),2e-9);
  }
});
test('aliased broadband reconstructions still pass through every sample',()=>{
  for(const signal of ['sinc','sinc2'])for(const sampling of [.5,.7,1.5,3.9]){
    const p={...base,signal,frequency:2,amplitude:.8,sampling},r=M.reconstructor(p);
    for(let n=-12;n<=12;n++)near(r(n/sampling),M.value(p,n/sampling),3e-9);
  }
});
test('overlapping rectangular replicas add and include the factor 1/T_s',()=>{
  const p={...base,signal:'sinc',frequency:1,sampling:1.5};
  near(M.spectrumValue(p,0,[-2,-1,0,1,2],p.sampling),.75);
  near(M.spectrumValue(p,.75,[-2,-1,0,1,2],p.sampling),1.5);
});
test('the strict sampling condition distinguishes sufficient, boundary and low rates',()=>{
  assert.equal(M.nyquist({...base,sampling:2.001}).kind,'safe');
  assert.equal(M.nyquist({...base,sampling:2}).kind,'boundary');
  assert.equal(M.nyquist({...base,sampling:1.999}).kind,'alias');
  near(M.maxFrequency({...base,signal:'two'}),2);
});
test('spectral construction includes every visible replica without invisible extra steps',()=>{
  for(const signal of ['sinc','sinc2'])for(const sampling of [.5,1.5,4,32]) {
    const p={...base,signal,sampling};
    for(const B of [1.5,2.6*sampling]) {
      const ks=M.copyOrder(p,B);
      for(let k=-100;k<=100;k++) {
        const touches=Math.abs(k*sampling)-p.frequency<=B+1e-9;
        assert.equal(ks.includes(k),touches);
      }
    }
  }
});
