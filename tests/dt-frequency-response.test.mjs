import assert from 'node:assert/strict';
import {makeFilter,response,impulse,realOutput,abs,phase,delayed,parseCustom,stableSecondOrder,numericalIntegrals,integrationSignal,simpsonImpulse,simpsonParticular} from '../studios/dt-frequency-response/core.js';
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
const cclose=(a,b,tol=1e-9)=>{close(a.re,b.re,tol);close(a.im,b.im,tol);};
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS',name);}

test('Five-point stencil differentiates polynomials of degree 0 through 4 exactly',()=>{
  for(const Ts of [1,.1,.01])for(const n of [-3,0,4])for(let degree=0;degree<=4;degree++){
    const f=makeFilter('central5',{Ts}),actual=f.b.reduce((s,[k,b])=>s+b*((n-k)*Ts)**degree,0),expected=degree===0?0:degree*(n*Ts)**(degree-1);
    close(actual,expected,1e-9);
  }
});
test('Five-point response has the correct sign and fourth-order low-frequency amplitude error',()=>{
  for(const w of [.01,.1,.5,1,2,-.4]){
    const z=response(makeFilter('central5',{Ts:.1}),w);close(z.re,0);close(z.im,(8*Math.sin(w)-Math.sin(2*w))/.6);
  }
  const e=w=>1-abs(response(makeFilter('central5'),w))/w;
  assert.ok(e(.1)/e(.05)>15.9&&e(.1)/e(.05)<16.1);
  for(const id of ['central3','central5']){close(abs(response(makeFilter(id),0)),0);close(abs(response(makeFilter(id),Math.PI)),0);assert.equal(phase(response(makeFilter(id),Math.PI)),null);}
});
test('DTFTs of computed impulse responses match all filter formulas',()=>{
  const cases=['recursive','resonator','average2','average5','backward','central3','central5','simpsonArea','custom'];
  for(const id of cases){
    const f=makeFilter(id,{a:-.75,r:.85,theta:.31*Math.PI,Ts:.1,custom:parseCustom('1, -0.2, 0.1',-1,-.8,.2)}),h=impulse(f,-8,1000);
    for(const w of [-2.6,-.3,0,.7,2.8]){
      const computed=h.reduce((z,[n,v])=>({re:z.re+v*Math.cos(-w*n),im:z.im+v*Math.sin(-w*n)}),{re:0,im:0});
      cclose(computed,response(f,w),2e-9);
    }
  }
});
test('Every preset sinusoidal output satisfies its difference equation',()=>{
  for(const id of ['recursive','resonator','average2','average5','backward','central3','central5','simpsonArea'])for(const causalDelay of [false,true]){
    const f=makeFilter(id,{a:-.6,r:.78,Ts:.1,causalDelay}),cs=[{w:.17*Math.PI,amplitude:.8},{w:.73*Math.PI,amplitude:.3}];
    for(const n of [-10,0,7,21]){
      const lhs=f.a.reduce((s,a,k)=>s+a*realOutput(f,cs,n-k),0),rhs=f.b.reduce((s,[k,b])=>s+b*cs.reduce((v,c)=>v+c.amplitude*Math.cos(c.w*(n-k)),0),0);
      close(lhs,rhs,1e-10);
    }
  }
});
test('Causal delay preserves magnitude and shifts the derivative target by two samples',()=>{
  for(const id of ['average5','central3','central5']){
    const f=makeFilter(id),d=id==='central3'?1:2,g=makeFilter(id,{causalDelay:true});
    assert.equal(f.causal,false);assert.equal(g.causal,true);assert.ok(impulse(g,-5,-1).every(p=>p[1]===0));
    for(const w of [-2.5,-.1,.3,2.2]){const a=response(f,w),b=response(g,w);close(abs(a),abs(b));cclose(b,{re:a.re*Math.cos(-d*w)-a.im*Math.sin(-d*w),im:a.re*Math.sin(-d*w)+a.im*Math.cos(-d*w)});}
  }
  const f=makeFilter('central5',{Ts:.1,causalDelay:true}),n=6,actual=f.b.reduce((s,[k,b])=>s+b*((n-k)*.1)**3,0);close(actual,3*((n-2)*.1)**2);
});
test('Coefficient editor validates decaying recursions and future-input indexing',()=>{
  assert.equal(stableSecondOrder(-1.9,.95),true);assert.equal(stableSecondOrder(0,1),false);assert.equal(stableSecondOrder(1,0),false);
  assert.throws(()=>parseCustom('1, bad',0,-.5,0));assert.throws(()=>parseCustom('1',0,-2,0));assert.throws(()=>parseCustom('1',.5,0,0));
  const f=makeFilter('custom',{custom:parseCustom('-.25, 0, .25',-1,0,0)});assert.equal(f.causal,false);close(response(f,.6).im,-.5*Math.sin(.6));
});
test('Composite Simpson is exact for cubic data at every even endpoint',()=>{
  for(const Ts of [1,.1,.01]){
    const x=Array.from({length:25},(_,n)=>(n*Ts)**3),v=numericalIntegrals(x,Ts);
    for(let n=0;n<=24;n+=2)close(v.simpson[n],(n*Ts)**4/4,1e-9);
  }
});
test('Simpson parity chains are independent and integrate a constant correctly',()=>{
  const Ts=.1,x=Array(25).fill(1),a=numericalIntegrals(x,Ts,'trapezoid'),b=numericalIntegrals(x,Ts,'zero');
  for(let n=0;n<=24;n++){close(a.simpson[n],n*Ts);if(n%2===0)close(a.simpson[n],b.simpson[n]);else close(a.simpson[n]-b.simpson[n],Ts);}
});
test('Nyquist example displays the expected opposing Simpson drift',()=>{
  const Ts=.1,signal=integrationSignal('nyquist',.2,24,Ts),v=numericalIntegrals(signal.x,Ts);
  for(let n=0;n<=24;n++){close(signal.integral(n),0);close(v.trap[n],0);close(v.simpson[n],n%2?Ts*(n-1)/3:-Ts*n/3);}
});
test('Simpson zero-state impulse response persists and its harmonic quotient is correct',()=>{
  const h=simpsonImpulse(100);close(h[0],1/3);close(h[1],4/3);for(let n=2;n<=100;n++)close(h[n],n%2?4/3:2/3);
  assert.equal(simpsonParticular(0),null);assert.equal(simpsonParticular(Math.PI),null);
  const f={b:[[0,1/3],[1,4/3],[2,1/3]],a:[1,0,-1]};
  for(const w of [-2.8,-.2,.01,.5,2.9])cclose(simpsonParticular(w),response(f,w));
});
console.log(`${checks} numerical checks passed.`);
