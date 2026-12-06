import assert from 'node:assert/strict';
import {fftTrace,directDFT,bitReverseOrder,presetInput,add,sub,mul} from '../studios/fft-butterfly/fft.mjs';
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-9,`${label}: ${a} vs ${b}`);
assert.deepEqual(bitReverseOrder(8),[0,4,2,6,1,5,3,7]);
assert.throws(()=>bitReverseOrder(15),/power-of-two/);
for(const N of [2,4,8,16,32]) {
  const presets=['ramp','impulse','constant','cosine','sine','exponential','mixture','random'];
  const cases=presets.map(p=>presetInput(N,p));
  cases.push(Array.from({length:N},(_,n)=>({re:Math.sin(n*1.37)+n/11,im:Math.cos(n*.83)-n/17})));
  for(const input of cases) {
    const before=structuredClone(input),t=fftTrace(input),d=directDFT(input);
    assert.deepEqual(input,before,'FFT does not mutate input');
    assert.equal(t.butterflies.length,N/2*Math.log2(N));
    for(let k=0;k<N;k++){near(t.output[k].re,d[k].re,'FFT/DFT real');near(t.output[k].im,d[k].im,'FFT/DFT imaginary');}
    for(const b of t.butterflies) {
      near(Math.hypot(b.W.re,b.W.im),1,'Unit twiddle magnitude');
      assert.equal(b.r,b.j*N/b.m);
      assert.deepEqual(b.a,t.stages[b.stage-1][b.p]);
      assert.deepEqual(b.b,t.stages[b.stage-1][b.q]);
      const upper=add(b.a,mul(b.W,b.b)),lower=sub(b.a,mul(b.W,b.b));
      near(upper.re,b.upper.re,'Butterfly upper real');near(upper.im,b.upper.im,'Butterfly upper imaginary');
      near(lower.re,b.lower.re,'Butterfly lower real');near(lower.im,b.lower.im,'Butterfly lower imaginary');
    }
  }
  const impulse=fftTrace(presetInput(N,'impulse')).output;
  impulse.forEach(a=>{near(a.re,1,'Impulse transform real');near(a.im,0,'Impulse transform imaginary');});
  const tone=fftTrace(presetInput(N,'exponential',1)).output;
  tone.forEach((a,k)=>{near(a.re,k===1?N:0,'Positive complex exponential at bin 1');near(a.im,0,'Complex exponential imaginary');});
}
const lastStage=fftTrace(presetInput(8,'ramp')).butterflies.filter(b=>b.stage===3);
assert.deepEqual(lastStage.map(b=>b.r),[0,1,2,3],'All four last-stage twiddles include unity');
const notes = fftTrace(presetInput(4,'notes'));
assert.deepEqual(notes.stages[1].map(a=>Math.round(a.re)),[5,-1,-3,5],'Lecture example even and odd two-point DFTs');
const expectedNotes = [{re:2,im:0},{re:-1,im:-5},{re:8,im:0},{re:-1,im:5}];
notes.output.forEach((a,k)=>{near(a.re,expectedNotes[k].re,'Lecture notes FFT real');near(a.im,expectedNotes[k].im,'Lecture notes FFT imaginary');});
assert.throws(()=>presetInput(8,'notes'),/four samples/);
console.log('FFT checks passed: bit reversal, every butterfly, all twiddle slots, known transforms, complex inputs and direct-DFT agreement for N = 2, 4, 8, 16, 32.');
