export const TAU = 2 * Math.PI;
export const add = (a,b) => ({re:a.re+b.re, im:a.im+b.im});
export const mul = (a,b) => ({re:a.re*b.re-a.im*b.im, im:a.re*b.im+a.im*b.re});
export const scale = (a,s) => ({re:a.re*s, im:a.im*s});
export const expj = t => ({re:Math.cos(t),im:Math.sin(t)});
export const abs = z => Math.hypot(z.re,z.im);
export function divide(a,b) {
  const d=b.re*b.re+b.im*b.im;
  return d<1e-28 ? {re:NaN,im:NaN} : {re:(a.re*b.re+a.im*b.im)/d,im:(a.im*b.re-a.re*b.im)/d};
}
export const phase = z => abs(z)<1e-9 ? null : Math.atan2(z.im,z.re);
export function firResponse(b,w) {
  return b.reduce((v,[k,c])=>add(v,scale(expj(-k*w),c)),{re:0,im:0});
}
export function response(spec,w) {
  const den=spec.a.reduce((v,c,k)=>add(v,scale(expj(-k*w),c)),{re:0,im:0});
  return divide(firResponse(spec.b,w),den);
}
export function delayed(spec,d) {
  return {...spec,b:spec.b.map(([k,b])=>[k+d,b]),delay:d,causal:spec.b.every(([k,b])=>Math.abs(b)<1e-14||k+d>=0)};
}
export const PRESETS = [
  {id:'recursive',name:'First-order recursive filter',kind:'Recursive · causal',equation:'eq-recursive',transform:'h-recursive',limit:5,
   description:'Change the sign of a: positive feedback favours low frequencies; negative a favours frequencies near Nyquist.'},
  {id:'resonator',name:'Second-order recursive filter',kind:'Recursive · causal',equation:'eq-resonator',transform:'h-resonator',limit:10,
   description:'Move θ to shift the resonant region. Increase r to make the response more selective and the impulse response decay more slowly.'},
  {id:'average2',name:'Two-sample moving average',kind:'FIR · causal',equation:'eq-average2',transform:'h-average2',limit:2,
   description:'At DC the samples reinforce each other. At Nyquist consecutive samples have opposite signs and cancel.'},
  {id:'average5',name:'Centred five-sample average',kind:'FIR · noncausal',equation:'eq-average5',transform:'h-average5',limit:2,
   description:'This centred average uses two future samples. Add two samples of delay to obtain a causal filter with exactly the same magnitude response.'},
  {id:'backward',name:'Backward difference',kind:'FIR · causal',equation:'eq-backward',transform:'h-backward',limit:4,
   description:'A two-point approximation to the continuous-time derivative. It introduces phase error as well as an amplitude error.'},
  {id:'central3',name:'Three-point derivative',kind:'FIR · noncausal',equation:'eq-central3',transform:'h-central3',limit:4,
   description:'The centred difference uses one past and one future sample. Its gain tends to zero again at Nyquist.'},
  {id:'central5',name:'Five-point derivative',kind:'FIR · noncausal',equation:'eq-central5',transform:'h-central5',limit:4,
   description:'The five-point stencil is a fourth-order approximation to the derivative of a smooth sampled signal. Its centre coefficient is zero.'},
  {id:'simpsonArea',name:'Simpson: area over two intervals',kind:'FIR · causal',equation:'eq-simpson-area',transform:'h-simpson-area',limit:4,
   description:'This three-tap FIR estimates area over the latest two sampling intervals. Accumulating those areas produces the recursive Simpson integrator in the integration tab.'},
  {id:'custom',name:'Custom difference equation',kind:'Your coefficients',equation:'eq-custom',transform:'h-custom',limit:5,
   description:'Enter bₖ starting at the chosen index k. Negative k uses future input samples. The feedback coefficients define a decaying causal recursion.'}
];
export function makeFilter(id,p={}) {
  const Ts=p.Ts??1, a=p.a??.65, r=p.r??.75,theta=p.theta??.35*Math.PI;
  const base=PRESETS.find(x=>x.id===id);
  if(!base) throw new Error('Unknown filter');
  let b,den=[1];
  if(id==='recursive') {b=[[0,1]];den=[1,-a];}
  if(id==='resonator') {b=[[0,1]];den=[1,-2*r*Math.cos(theta),r*r];}
  if(id==='average2') b=[[0,.5],[1,.5]];
  if(id==='average5') b=[-2,-1,0,1,2].map(k=>[k,.2]);
  if(id==='backward') b=[[0,1/Ts],[1,-1/Ts]];
  if(id==='central3') b=[[-1,1/(2*Ts)],[0,0],[1,-1/(2*Ts)]];
  if(id==='central5') b=[[-2,-1/(12*Ts)],[-1,8/(12*Ts)],[0,0],[1,-8/(12*Ts)],[2,1/(12*Ts)]];
  if(id==='simpsonArea') b=[[0,Ts/3],[1,4*Ts/3],[2,Ts/3]];
  if(id==='custom') {b=p.custom?.b??[[0,1]];den=p.custom?.a??[1,-.65,0];}
  const spec={...base,b,a:den,Ts,causal:b.every(([k,c])=>k>=0||Math.abs(c)<1e-14),delay:0};
  const d=p.causalDelay&&['average5','central3','central5'].includes(id)?(id==='central3'?1:2):0;
  return d ? delayed(spec,d):spec;
}
export function impulse(spec,nmin=-5,nmax=40) {
  const start=Math.min(0,...spec.b.map(x=>x[0]));
  const h=new Map();
  for(let n=start;n<=nmax;n++) {
    let v=spec.b.reduce((s,[k,b])=>s+(n===k?b:0),0);
    for(let k=1;k<spec.a.length;k++) v-=spec.a[k]*(h.get(n-k)??0);
    h.set(n,v/spec.a[0]);
  }
  return Array.from({length:nmax-nmin+1},(_,i)=>[nmin+i,h.get(nmin+i)??0]);
}
export function realOutput(spec,components,n) {
  return components.reduce((v,c)=>{
    const h=response(spec,c.w),t=c.w*n+(c.phase??0);
    return v+c.amplitude*(h.re*Math.cos(t)-h.im*Math.sin(t));
  },0);
}
export function stableSecondOrder(a1,a2) {
  if(!Number.isFinite(a1)||!Number.isFinite(a2)) return false;
  // Strict Schur conditions for the real monic polynomial z²+a₁z+a₂.
  return Math.abs(a2)<1 && 1+a1+a2>0 && 1-a1+a2>0;
}
export function parseCustom(text,start,a1,a2) {
  const vals=text.trim().split(/[\s,;]+/).filter(Boolean).map(Number);
  if(!vals.length||vals.length>13||vals.some(x=>!Number.isFinite(x)||Math.abs(x)>100)) throw new Error('Enter 1–13 finite feedforward coefficients, separated by commas.');
  if(!Number.isInteger(start)||start< -6||start>6) throw new Error('The first index k must be an integer between −6 and 6.');
  if(!stableSecondOrder(a1,a2)) throw new Error('These feedback coefficients do not give a decaying causal recursion. Try a₁ = −0.65 and a₂ = 0.');
  return {b:vals.map((v,i)=>[start+i,v]),a:[1,a1,a2]};
}
export function sinusoidSamples(w,N=24) {return Array.from({length:N+1},(_,n)=>Math.cos(w*n));}
export function numericalIntegrals(x,Ts=1,seed='trapezoid') {
  const simpson=Array(x.length).fill(0),trap=Array(x.length).fill(0);
  if(x.length>1) simpson[1]=seed==='zero'?0:Ts*(x[0]+x[1])/2;
  for(let n=1;n<x.length;n++) {
    trap[n]=trap[n-1]+Ts*(x[n]+x[n-1])/2;
    if(n>=2) simpson[n]=simpson[n-2]+Ts*(x[n]+4*x[n-1]+x[n-2])/3;
  }
  return {simpson,trap};
}
export function simpsonImpulse(N=24,Ts=1) {
  const h=Array(N+1).fill(0);
  for(let n=0;n<=N;n++) h[n]=(n>=2?h[n-2]:0)+Ts/3*((n===0?1:0)+(n===1?4:0)+(n===2?1:0));
  return h;
}
export function simpsonParticular(w,Ts=1) {
  if(Math.abs(Math.sin(w))<1e-10) return null;
  return {re:0,im:-Ts*(2+Math.cos(w))/(3*Math.sin(w))};
}
export function integrationSignal(kind,w,N=24,Ts=1) {
  const value=n=>kind==='constant'?1:kind==='cubic'?(n/N)**3:Math.cos((kind==='nyquist'?Math.PI:w)*n);
  const integral=n=>kind==='constant'?n*Ts:kind==='cubic'?Ts*n**4/(4*N**3):(kind==='nyquist'?Ts*Math.sin(Math.PI*n)/Math.PI:Ts*Math.sin(w*n)/w);
  return {x:Array.from({length:N+1},(_,n)=>value(n)),value,integral};
}
export const quadraticThrough3 = (x0,x1,x2,u) => .5*(u-1)*(u-2)*x0-u*(u-2)*x1+.5*u*(u-1)*x2;
