// The mathematical model is independent of the canvas and interface.
export const TAU = 2 * Math.PI;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const magnitude = p => Math.hypot(p.re, p.im);
export const degrees = x => x * 180 / Math.PI;
export const wrap = x => ((x + 180) % 360 + 360) % 360 - 180;

export function expand(groups) {
  return groups.flatMap(g => g.form === 'pair'
    ? [{...g, im: Math.abs(g.im), key: `${g.id}:0`}, {...g, im: -Math.abs(g.im), key: `${g.id}:1`}]
    : [{...g, im: 0, key: `${g.id}:0`}]);
}

export function reduce(groups, gain = 1) {
  const all = expand(groups), cancelled = new Set(), matches = [];
  const zeros = all.filter(r => r.kind === 'zero'), poles = all.filter(r => r.kind === 'pole');
  for (const z of zeros) {
    const p = poles.find(p => !cancelled.has(p.key) && Math.hypot(p.re-z.re, p.im-z.im) <= 1e-10 * Math.max(1, magnitude(p), magnitude(z)));
    if (p) { cancelled.add(z.key); cancelled.add(p.key); matches.push([z,p]); }
  }
  // K=0 is the zero input/output transfer function, including removable poles.
  const active = gain === 0 ? [] : all.filter(r => !cancelled.has(r.key));
  return {all, active, cancelled, matches, zeros: active.filter(r => r.kind === 'zero'), poles: active.filter(r => r.kind === 'pole')};
}

export function analyse(groups, gain) {
  const reduced = reduce(groups, gain);
  const radius = Math.max(0, ...reduced.poles.map(magnitude));
  const delay = reduced.poles.length - reduced.zeros.length;
  const causal = delay >= 0;
  const boundary = reduced.poles.some(p => Math.abs(magnitude(p)-1) < 1e-10);
  const stable = radius < 1-1e-10;
  return {...reduced, radius, delay, causal, boundary, stable,
    rocAll: reduced.poles.length === 0 && delay === 0,
    status: !causal ? 'Advance required' : boundary ? 'Pole on unit circle' : stable ? 'Stable · causal' : 'Unstable · causal'};
}

export function at(roots, gain, theta) {
  if (gain === 0) return {db: -Infinity, linear: 0, phase: NaN, log: -Infinity};
  const x = Math.cos(theta), y = Math.sin(theta);
  let log = Math.log(Math.abs(gain)), angle = gain < 0 ? Math.PI : 0;
  let hitZero = false, hitPole = false;
  for (const r of roots) {
    const dx=x-r.re, dy=y-r.im, dist=Math.hypot(dx,dy), sign=r.kind === 'zero' ? 1 : -1;
    if (dist < 1e-12) { if (sign > 0) hitZero = true; else hitPole = true; }
    else { log += sign*Math.log(dist); angle += sign*Math.atan2(dy,dx); }
  }
  if (hitZero || hitPole) return {db: hitPole ? Infinity : -Infinity, linear: hitPole ? Infinity : 0, phase: NaN, log: hitPole ? Infinity : -Infinity};
  return {db: 20*log/Math.LN10, linear: Math.exp(log), phase: degrees(angle), log};
}

export function dc(groups, gain) {
  return at(reduce(groups,gain).active, gain, 0);
}

export function dcReal(groups, gain) {
  const v=dc(groups,gain);
  return Number.isFinite(v.linear) ? v.linear*Math.cos(v.phase*Math.PI/180 || 0) : NaN;
}

export function gainForDC(groups, target) {
  const v=dcReal(groups,1);
  return Number.isFinite(v) && Math.abs(v)>1e-12 ? target/v : null;
}

export function makeSpectrum(groups, gain, min=0, max=Math.PI, count=1000, requestedNormalisation=false) {
  const model=analyse(groups,gain), rootsById = new Map(groups.map(g=>[g.id,model.active.filter(r=>r.id===g.id)]));
  const dcFactors=groups.map(g=>at(rootsById.get(g.id),1,0));
  const normalised=requestedNormalisation && dcFactors.every(v=>Number.isFinite(v.db) && Number.isFinite(v.phase));
  const contributions=groups.map((g,i)=>({...g, roots:rootsById.get(g.id), dc:dcFactors[i], data:[]}));
  const dcGain=dcReal(groups,gain);
  const adjustedGain=normalised ? dcGain : gain;
  const gainDb=adjustedGain === 0 ? -Infinity : 20*Math.log10(Math.abs(adjustedGain));
  let gainPhase=adjustedGain < 0 ? 180 : 0;
  // Anchor the total to a principal phase at the start, then keep it continuous.
  // Assign the equivalent 360° shift to the constant gain so factor phases sum.
  const initialPhase=gainPhase+contributions.reduce((sum,g)=>sum+at(g.roots,1,min).phase-(normalised?g.dc.phase:0),0);
  if(Number.isFinite(initialPhase)){
    let principal=wrap(initialPhase);
    if(Math.abs(principal+180)<1e-9)principal=180;
    gainPhase-=360*Math.round((initialPhase-principal)/360);
  }
  const rootPrevious = new Map(), rootOffsets = new Map(), data=[];
  for(let i=0;i<=count;i++) {
    const theta=min+(max-min)*i/count;
    let phase=gainPhase, totalDb=gainDb, phaseDefined=gain !== 0;
    for(const contribution of contributions) {
      const v=at(contribution.roots,1,theta);
      let p=0, defined=true;
      for(const r of contribution.roots) {
        const dx=Math.cos(theta)-r.re,dy=Math.sin(theta)-r.im;
        if(Math.hypot(dx,dy)<1e-12) {defined=false;continue;}
        const raw=degrees(Math.atan2(dy,dx));
        const prev=rootPrevious.get(r.key);
        let offset=rootOffsets.get(r.key)||0;
        if(prev!==undefined) {if(raw-prev>180)offset-=360;else if(raw-prev < -180)offset+=360;}
        rootPrevious.set(r.key,raw);rootOffsets.set(r.key,offset);
        p+=(r.kind==='zero'?1:-1)*(raw+offset);
      }
      if(normalised) p-=contribution.dc.phase;
      const db=v.db-(normalised ? contribution.dc.db : 0);
      contribution.data.push({theta, db, linear:Math.pow(10,db/20), phase:defined?p:NaN});
      totalDb+=db;phase+=p;phaseDefined=phaseDefined&&defined;
    }
    data.push({theta,db:totalDb,linear:Math.pow(10,totalDb/20),phase:phaseDefined?phase:NaN});
  }
  return {model, data, contributions, gain:adjustedGain, gainDb, gainPhase, normalised, min,max,count};
}

export function polynomial(roots) {
  let p=[{re:1,im:0}];
  for(const r of roots) {
    const next=Array.from({length:p.length+1},()=>({re:0,im:0}));
    for(let i=0;i<p.length;i++) {
      next[i].re+=p[i].re;next[i].im+=p[i].im;
      next[i+1].re-=p[i].re*r.re-p[i].im*r.im;
      next[i+1].im-=p[i].re*r.im+p[i].im*r.re;
    }
    p=next;
  }
  return p.map(x=>Math.abs(x.re)<1e-14?0:x.re);
}

export function coefficients(groups,gain) {
  const a=analyse(groups,gain);
  return {a:polynomial(a.poles), b:polynomial(a.zeros).map(x=>gain*x), delay:a.delay, causal:a.causal, model:a};
}

export function simulate(groups,gain,{count=48,type='step',amplitude=1,frequency=1,fs=10}={}) {
  const c=coefficients(groups,gain);
  if(!c.causal) return {...c,x:[],y:[],invalid:'More zeros than poles give positive powers of z. This transfer function has no causal realisation; remove a zero or add a pole to show a causal response.'};
  const x=Array.from({length:count},(_,n)=>amplitude*(type==='impulse'?(n===0?1:0):type==='ramp'?n:type==='sine'?Math.sin(TAU*frequency*n/fs):1));
  const y=[];let overflow=false;
  for(let n=0;n<count;n++) {
    let val=0;
    for(let i=0;i<c.b.length;i++) if(n-c.delay-i>=0) val+=c.b[i]*x[n-c.delay-i];
    for(let i=1;i<c.a.length;i++) if(n-i>=0) val-=c.a[i]*y[n-i];
    if(!Number.isFinite(val)||Math.abs(val)>1e100) {overflow=true;break;}
    y.push(val);
  }
  return {...c,x,y,overflow};
}

const root=(kind,re,im=0,form='real')=>({kind,re,im,form});
export const PRESETS={
  lowpass:{title:'First-order low-pass',description:'Move the pole towards +1: the low-frequency peak sharpens and the step response slows down. Keep DC gain holds H(1) fixed.',gain:.3,lock:true,roots:[root('pole',.7),root('zero',0)]},
  negative:{title:'Negative real pole',description:'A pole near −1 emphasises frequencies near Nyquist. Its impulse response alternates in sign. Compare with a pole near +1.',gain:1.7,lock:true,roots:[root('pole',-.7),root('zero',0)]},
  delayed:{title:'A first-order system with one sample of delay',description:'H(z)=0.3/(z−0.7) has no zero at the origin. Compare its phase and first output sample with the low-pass example.',gain:.3,lock:true,roots:[root('pole',.7)]},
  resonator:{title:'Resonant pole pair',description:'The pole angles locate the resonant region. Move the pair radially towards the unit circle to sharpen the peak and lengthen the ringing.',gain:1-2*.88*Math.cos(Math.PI/3)+.88**2,lock:true,roots:[root('pole',.88*Math.cos(Math.PI/3),.88*Math.sin(Math.PI/3),'pair'),root('zero',0,0,'pair')]},
  notch:{title:'A notch from zeros on the unit circle',description:'At f=fₛ/6 the moving point meets a zero, so the magnitude is exactly zero and the phase is undefined. Nearby poles set the width of the notch.',gain:.91,lock:true,roots:[root('pole',.45,.9*Math.sqrt(3)/2,'pair'),root('zero',.5,Math.sqrt(3)/2,'pair')]},
  average:{title:'Two-point moving average',description:'H(z)=(1+z⁻¹)/2. A zero at z=−1 rejects the alternating sequence; the pole at the origin accounts for the one-sample delay term.',gain:.5,lock:true,roots:[root('pole',0),root('zero',-1)]},
  difference:{title:'First difference',description:'H(z)=1−z⁻¹ gives y[n]=x[n]−x[n−1]. Its zero at z=1 removes a constant input; its gain increases towards Nyquist.',gain:1,lock:false,roots:[root('pole',0),root('zero',1)]},
  delay:{title:'One-sample pure delay',description:'H(z)=z⁻¹. The distance from the origin to every point on the unit circle is one: magnitude stays at 0 dB while phase decreases by 360° per revolution.',gain:1,lock:true,roots:[root('pole',0)]},
  allpass:{title:'All-pass filter',description:'The zero is the reciprocal of the pole. The magnitude is one at every frequency, while the phase varies. Move a root to break this relationship.',gain:-.6,lock:false,roots:[root('pole',.6),root('zero',1/.6)]},
  accumulator:{title:'Accumulator',description:'H(z)=z/(z−1), so y[n]=y[n−1]+x[n]. The causal ROC is |z|>1; it excludes the unit circle. Inspect the growing step response.',gain:1,lock:false,roots:[root('pole',1),root('zero',0)]},
  unstable:{title:'A pole outside the unit circle',description:'The causal ROC excludes the unit circle. A finite algebraic value of H there is not a frequency response of this causal system. Compare the time response.',gain:.2,lock:false,roots:[root('pole',1.1),root('zero',0)]},
  cancellation:{title:'Exact pole–zero cancellation',description:'The pole and zero at 1.1 cancel in this input/output transfer function. Move the selected zero away to reveal the unstable pole; return it exactly to 1.1 to restore cancellation.',gain:.4,lock:true,roots:[root('pole',1.1),root('pole',.6),root('zero',1.1),root('zero',0)],select:2},
  empty:{title:'Build your own system',description:'Choose Add pole or Add zero and click the z-plane. Conjugate pairs preserve real coefficients. The fields below the plane give precise positions.',gain:1,lock:false,roots:[]}
};
