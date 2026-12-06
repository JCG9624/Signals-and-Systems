import assert from 'node:assert/strict';
import {PRESETS,makeSpectrum,simulate,analyse,dcReal,at,reduce,coefficients} from '../studios/z-transform/model.mjs';
const roots=name=>PRESETS[name].roots.map((r,i)=>({...r,id:i+1}));
const close=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<tolerance,`${a} ≠ ${b}`);

// Check the actual recurrences and sample timing, including the zero at the origin.
let s=simulate(roots('lowpass'),.3,{type:'impulse',count:20});
s.y.forEach((y,n)=>close(y,.3*.7**n));
s=simulate(roots('delayed'),.3,{type:'impulse',count:20});
close(s.y[0],0);s.y.slice(1).forEach((y,n)=>close(y,.3*.7**n));
s=simulate(roots('average'),.5,{type:'impulse',count:8});
assert.deepEqual(s.y,[.5,.5,0,0,0,0,0,0]);
s=simulate(roots('difference'),1,{type:'step',count:8});
assert.deepEqual(s.y,[1,0,0,0,0,0,0,0]);
s=simulate(roots('accumulator'),1,{type:'step',count:8});
assert.deepEqual(s.y,[1,2,3,4,5,6,7,8]);
s=simulate(roots('delay'),1,{type:'impulse',count:8});
assert.deepEqual(s.y,[0,1,0,0,0,0,0,0]);

// A delay has exactly unit magnitude and a full negative revolution of phase.
let f=makeSpectrum(roots('delay'),1,-Math.PI,Math.PI,1000);
f.data.forEach(v=>close(v.db,0));
close(f.data.at(-1).phase-f.data[0].phase,-360);

// All-pass magnitude is flat despite its outside zero and nontrivial phase.
f=makeSpectrum(roots('allpass'),-.6,0,Math.PI,1000);
f.data.forEach(v=>close(v.db,0));
assert.ok(f.data.at(-1).phase<-170);

// Exact zeros, exact unit-circle poles and removable singularities are distinct.
const notch=at(reduce(roots('notch')).active,.91,Math.PI/3);
assert.equal(notch.linear,0);assert.ok(Number.isNaN(notch.phase));
const accum=at(reduce(roots('accumulator')).active,1,0);
assert.equal(accum.linear,Infinity);assert.ok(Number.isNaN(accum.phase));
const cancel=analyse(roots('cancellation'),.4);
assert.equal(cancel.matches.length,1);assert.equal(cancel.stable,true);close(cancel.radius,.6);
const removable=at(cancel.active,.4,Math.acos(1/1.1));
assert.ok(Number.isFinite(removable.linear));
assert.equal(analyse(roots('unstable'),.2).stable,false);
assert.equal(analyse(roots('accumulator'),1).boundary,true);
assert.equal(analyse(roots('allpass'),-.6).stable,true);
assert.equal(analyse(roots('unstable'),0).stable,true);

// Sum of factor contributions, raw and normalised, must reproduce the total.
for(const name of ['lowpass','negative','resonator','notch','allpass','cancellation']){
  for(const normalise of [false,true]){
    const p=PRESETS[name],f=makeSpectrum(roots(name),p.gain,-Math.PI,Math.PI,1000,normalise);
    for(let i=1;i<1000;i+=17){
      const db=f.gainDb+f.contributions.reduce((s,g)=>s+g.data[i].db,0);
      const phase=f.gainPhase+f.contributions.reduce((s,g)=>s+g.data[i].phase,0);
      close(db,f.data[i].db);close(phase,f.data[i].phase);
      close(f.data[i].db,at(f.model.active,p.gain,f.data[i].theta).db);
    }
  }
}

// Compare the frequency model to an independently computed DTFT of h[n].
for(const name of ['lowpass','negative','resonator','notch','average','difference','delay','allpass']){
  const p=PRESETS[name],h=simulate(roots(name),p.gain,{type:'impulse',count:1800}).y;
  for(const theta of [.13,.71,1.73,2.91]){
    let re=0,im=0;h.forEach((v,n)=>{re+=v*Math.cos(theta*n);im-=v*Math.sin(theta*n);});
    const exact=at(reduce(roots(name)).active,p.gain,theta);
    close(Math.hypot(re,im),exact.linear,1e-8);
    close(Math.cos(Math.atan2(im,re)-exact.phase*Math.PI/180),1,1e-8);
  }
}

// DC gain is a real signed value; DC normalisation must fail at a DC zero.
close(dcReal(roots('allpass'),-.6),1);
assert.equal(makeSpectrum(roots('difference'),1,0,Math.PI,100,true).normalised,false);
assert.equal(coefficients([{id:1,kind:'zero',form:'real',re:.5,im:0}],1).causal,false);
console.log('All model checks passed: sample timing, DTFT agreement, phase, notches, cancellation, ROC and normalisation.');
