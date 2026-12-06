import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makePlant,discretize,frequencyCT,frequencyDT,stepCT,stepDT,poleMap,PRESETS,polyRoots,polyval,abs,sub,C,leastSolve} from '../studios/ct-to-dt/numerics.mjs';
const close=(a,b,tol=2e-7)=>assert.ok(Math.abs(a-b)<tol*Math.max(1,Math.abs(b)),`${a} differs from ${b}`);
const fixtures=JSON.parse(readFileSync(new URL('./ct-to-dt-scipy-reference.json',import.meta.url)));
for(const c of fixtures){
  const p=makePlant(c.num,c.den),d=discretize(p,c.T,c.method,c.options);
  for(const reference of c.frequency){const h=frequencyDT(d,reference.f);close(h.re,reference.re);close(h.im,reference.im);}
  const step=stepDT(d,c.step.length);assert.equal(step.length,c.step.length);
  c.step.forEach((value,i)=>close(step[i].y,value,2e-6));
}
console.log(`PASS ${fixtures.length} independent SciPy conversions: transfer response and initial step samples.`);

for(const key of ['second','first','resonant','integrator','double','inverse','fastslow','unstable']){
 const x=PRESETS[key],p=makePlant(x.num,x.den),T=x.T,d=discretize(p,T,'zoh');
 const reference=stepCT(p,20*T,20),samples=stepDT(d,21);
 reference.forEach((v,i)=>close(samples[i].y,v.y,1e-9));
 const pre=discretize(p,T,'prewarp',{prewarp:.17/T}),a=frequencyCT(p,.17/T),b=frequencyDT(pre,.17/T);close(a.re,b.re,1e-8);close(a.im,b.im,1e-8);
}
console.log('PASS ZOH sample matching and exact prewarp calibration.');

const first=makePlant([1],[1,1]);
for(const T of [.05,.5,1]){const zoh=discretize(first,T,'zoh'),matched=discretize(first,T,'matched');[0,.01,.2,.48/T].forEach(f=>{const a=frequencyDT(zoh,f),b=frequencyDT(matched,f);close(a.re,b.re,1e-10);close(a.im,b.im,1e-10);});}
const mi=discretize(makePlant([11],[1,1,0]),.1,'matched');close(mi.b[1],11*.1*(1-Math.exp(-.1))/2,1e-11);close(mi.b[2],mi.b[1],1e-11);
const integrator=makePlant([1],[1,0]);for(const method of ['zoh','foh','impulse','tustin','matched'])close(discretize(integrator,.2,method).poles[0].re,1);
const pure=makePlant([1],[1,0,4*Math.PI*Math.PI]);assert.throws(()=>discretize(pure,1,'matched'),/aliases/);
console.log('PASS matched-conversion delay/zero convention and integrators.');

assert.equal(discretize(first,3,'forward').stable,false);assert.equal(discretize(first,3,'backward').stable,true);assert.equal(discretize(first,3,'tustin').stable,true);
const unstable=makePlant([1],[1,-1]);assert.equal(discretize(unstable,3,'zoh').stable,false);assert.equal(discretize(unstable,3,'backward').stable,true);
assert.throws(()=>discretize(first,.3,'prewarp',{prewarp:2}),/Nyquist/);
assert.throws(()=>discretize(makePlant([1,1],[1,2]),.1,'impulse'),/strictly proper/);
for(const [alpha,method] of [[0,'forward'],[.5,'tustin'],[1,'backward']]){const a=discretize(first,.4,'gbt',{alpha}),b=discretize(first,.4,method);a.a.forEach((v,i)=>close(v,b.a[i],1e-12));a.b.forEach((v,i)=>close(v,b.b[i],1e-12));}
console.log('PASS stability boundaries, unsupported cases and generalised bilinear endpoints.');

for(const p of [[1,10,35,50,24],[1,4,6,4,1],[1,0,0,0,0],[1,2,5,6,4]]){
 const rr=polyRoots(p);assert.equal(rr.length,p.length-1);for(const r of rr)assert.ok(abs(polyval(p,r))<2e-5*Math.max(1,...p.map(Math.abs)));
}
const reduced=makePlant([1,1],[1,3,2]);assert.equal(reduced.n,1);close(reduced.num[0],1);close(reduced.den[1],2);
const solution=leastSolve([[1,0],[0,1],[1,1]],[2,-1,1]);close(solution[0],2,1e-12);close(solution[1],-1,1e-12);
for(const key of ['second','first','resonant','notch','fastslow']){
 const x=PRESETS[key],p=makePlant(x.num,x.den),fit=discretize(p,x.T,'least'),tu=discretize(p,x.T,'tustin');let ef=0,et=0;
 for(let i=0;i<240;i++){const f=(i+.5)/(480*x.T),target=frequencyCT(p,f);ef+=abs(sub(frequencyDT(fit,f),target))**2;et+=abs(sub(frequencyDT(tu,f),target))**2;}
 assert.ok(ef<=et*(1+1e-7)+1e-12,`Fit should improve or retain the baseline objective: ${key}`);
}
console.log('PASS root residuals, exact common-factor removal and independent least-squares objective checks.');
