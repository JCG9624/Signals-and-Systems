import {PRESETS,makeFilter,response,impulse,realOutput,abs,phase,parseCustom,delayed,numericalIntegrals,integrationSignal,simpsonImpulse,simpsonParticular,quadraticThrough3} from './core.js';
import {equations} from './math.js';

const $=id=>document.getElementById(id);
const colors={orange:'#dc6617',blue:'#2771bb',teal:'#008b80',purple:'#8762bd',gray:'#71869a'};
const state={tab:'sweep',preset:'recursive',a:.65,r:.75,theta:.35*Math.PI,omega:.25*Math.PI,Ts:1,limit:5,causalDelay:false,hidden:false,
  custom:{b:[[0,1]],a:[1,-.65,0]},diffOmega:.25*Math.PI,diffDelay:false,diffBackward:true,diffThree:true,diffFive:true,
  intKind:'cosine',intOmega:.12*Math.PI,intIndex:8,intRange:4,showOdd:false,oddSeed:'trapezoid',
  components:[{w:.12*Math.PI,amplitude:1},{w:.4*Math.PI,amplitude:.7},{w:.78*Math.PI,amplitude:.5}]};
let playing=null,lastFrame=0,animationId=null,resizeTimer;
const fmt=(x,d=3)=>Math.abs(x)<1e-10?'0':!Number.isFinite(x)?'—':Number(x.toFixed(d)).toString();
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function math(el,key){el.innerHTML=equations[key]??'';}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function readHash(){
  const q=new URLSearchParams(location.hash.slice(1));
  const numeric={a:[-.9,.9],r:[.15,.92],theta:[.12,.88],omega:[-1,1],Ts:[.01,1],limit:[2,1000],diffOmega:[0,1],intOmega:[.01,.99],intIndex:[2,24],intRange:[4,100]};
  for(const [key,[lo,hi]] of Object.entries(numeric))if(q.has(key)){
    const x=Number(q.get(key));if(Number.isFinite(x)){const v=clamp(x,lo,hi);state[key]=['theta','omega','diffOmega','intOmega'].includes(key)?v*Math.PI:v;}
  }
  if(![1,.1,.01].includes(state.Ts))state.Ts=1;
  if(![2,4,5,10,25,100,1000].includes(state.limit))state.limit=5;
  if(![4,10,30,100].includes(state.intRange))state.intRange=4;
  state.intIndex=2*Math.round(state.intIndex/2);
  if(['sweep','mix','differentiate','integrate'].includes(q.get('tab')))state.tab=q.get('tab');
  if(PRESETS.some(p=>p.id===q.get('preset')))state.preset=q.get('preset');
  if(['cosine','constant','cubic','nyquist'].includes(q.get('intKind')))state.intKind=q.get('intKind');
  for(const key of ['causalDelay','diffDelay','showOdd'])if(q.has(key))state[key]=q.get(key)==='1';
  if(q.get('oddSeed')==='zero')state.oddSeed='zero';
  if(q.has('custom'))try{const c=JSON.parse(q.get('custom'));state.custom=parseCustom(c.b.map(x=>x[1]).join(','),c.b[0][0],c.a[1]??0,c.a[2]??0);}catch{}
  if(q.has('mix'))try{const c=JSON.parse(q.get('mix'));if(c.length===3&&c.every(p=>Number.isFinite(p[0])&&Number.isFinite(p[1])))state.components=c.map(p=>({w:clamp(p[0],.02,.98)*Math.PI,amplitude:clamp(p[1],0,2)}));}catch{}
}
function writeHash(){
  const q=new URLSearchParams({tab:state.tab,preset:state.preset,a:fmt(state.a),r:fmt(state.r),theta:fmt(state.theta/Math.PI),omega:fmt(state.omega/Math.PI),Ts:state.Ts,limit:state.limit});
  if(state.causalDelay)q.set('causalDelay','1');
  if(state.preset==='custom')q.set('custom',JSON.stringify(state.custom));
  if(state.tab==='mix')q.set('mix',JSON.stringify(state.components.map(p=>[Number((p.w/Math.PI).toFixed(3)),p.amplitude])));
  if(state.tab==='differentiate'){q.set('diffOmega',fmt(state.diffOmega/Math.PI));q.set('diffDelay',state.diffDelay?'1':'0');}
  if(state.tab==='integrate'){for(const k of ['intKind','intIndex','intRange','oddSeed'])q.set(k,state[k]);q.set('intOmega',fmt(state.intOmega/Math.PI));q.set('showOdd',state.showOdd?'1':'0');}
  history.replaceState(null,'',`#${q}`);
}
function plot(id,opt){
  const el=$(id),W=Math.max(290,el.clientWidth||600),H=el.clientHeight||229;
  const m={l:51,r:17,t:22,b:37},pw=W-m.l-m.r,ph=H-m.t-m.b;
  const X=x=>m.l+(x-opt.xmin)/(opt.xmax-opt.xmin)*pw,Y=y=>H-m.b-(y-opt.ymin)/(opt.ymax-opt.ymin)*ph;
  const num=x=>Number(x.toFixed(3));
  const ticks=opt.xticks??Array.from({length:5},(_,i)=>opt.xmin+(opt.xmax-opt.xmin)*i/4);
  const yt=opt.yticks??Array.from({length:5},(_,i)=>opt.ymin+(opt.ymax-opt.ymin)*i/4);
  const tickFormat=x=>Math.abs(x)>=1000?x.toExponential(0):fmt(x,2);
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><clipPath id="clip-${id}"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath></defs>`;
  for(const y of yt)svg+=`<path d="M${m.l} ${num(Y(y))}H${W-m.r}" stroke="${Math.abs(y)<1e-10?'#c0cfdd':'#e9eff4'}" stroke-width="${Math.abs(y)<1e-10?1.2:1}"/><text x="${m.l-9}" y="${num(Y(y)+4)}" text-anchor="end" fill="#718497" font-size="14">${escapeText(tickFormat(y))}</text>`;
  for(const x of ticks)svg+=`<path d="M${num(X(x))} ${m.t}V${H-m.b}" stroke="${Math.abs(x)<1e-10?'#cbd7e2':'#edf2f6'}"/><text x="${num(X(x))}" y="${H-m.b+20}" text-anchor="middle" fill="#718497" font-size="14">${escapeText(opt.xformat?opt.xformat(x):tickFormat(x))}</text>`;
  svg+=`<text x="${m.l}" y="12" fill="#6a8196" font-size="14">${escapeText(opt.ylabel??'')}</text><text x="${W-m.r}" y="${H-2}" text-anchor="end" fill="#6a8196" font-size="14">${escapeText(opt.xlabel??'')}</text><g clip-path="url(#clip-${id})">`;
  for(const s of opt.series??[]){
    const pts=s.points.filter(p=>p&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
    const c=s.color??colors.orange;
    if(s.fill&&pts.length){svg+=`<path d="M${num(X(pts[0][0]))} ${num(Y(0))} ${pts.map(p=>`L${num(X(p[0]))} ${num(Y(p[1]))}`).join(' ')} L${num(X(pts.at(-1)[0]))} ${num(Y(0))}Z" fill="${c}" opacity=".1"/>`;}
    if(s.type==='stem')for(const [x,y]of pts)svg+=`<path d="M${num(X(x))} ${num(Y(clamp(0,opt.ymin,opt.ymax)))}V${num(Y(y))}" stroke="${c}" opacity="${s.opacity??.8}" stroke-width="${s.width??1.5}"/><circle cx="${num(X(x))}" cy="${num(Y(y))}" r="${s.radius??2.8}" fill="${s.open?'white':c}" stroke="${c}" stroke-width="1.3"/>`;
    else {
      let path='',prev=null;
      for(const p of s.points){if(!p||!Number.isFinite(p[0])||!Number.isFinite(p[1])){prev=null;continue;}
        const jump=s.maxJump&&prev&&Math.abs(p[1]-prev[1])>s.maxJump;
        path+=`${!prev||jump?'M':'L'}${num(X(p[0]))} ${num(Y(p[1]))} `;prev=p;}
      svg+=`<path d="${path}" fill="none" stroke="${c}" stroke-width="${s.width??2.2}" stroke-linejoin="round" stroke-linecap="round" ${s.dash?'stroke-dasharray="'+s.dash+'"':''} opacity="${s.opacity??1}"/>`;
      if(s.dots)for(const[x,y]of pts)svg+=`<circle cx="${num(X(x))}" cy="${num(Y(y))}" r="${s.radius??3}" fill="${s.open?'white':c}" stroke="${c}" stroke-width="1.3"/>`;
    }
  }
  if(opt.marker!=null){const xx=X(opt.marker);svg+=`<path d="M${num(xx)} ${m.t}V${H-m.b}" stroke="#d87937" stroke-dasharray="3 5" stroke-width="1.2" opacity=".7"/>`;}
  if(opt.point&&Number.isFinite(opt.point[1]))svg+=`<circle cx="${num(X(opt.point[0]))}" cy="${num(Y(opt.point[1]))}" r="5" fill="white" stroke="${colors.orange}" stroke-width="2.7"/>`;
  svg+='</g>';
  const clipped=(opt.series??[]).some(s=>s.points.some(p=>p&&Number.isFinite(p[1])&&(p[1]>opt.ymax+1e-8||p[1]<opt.ymin-1e-8)));
  if(clipped&&opt.clipNotice!==false)svg+=`<text x="${W-m.r}" y="12" text-anchor="end" fill="#9a5e25" font-size="11.5">Outside fixed range</text>`;
  el.innerHTML=svg+'</svg>';
  el._plot={m,W,pw,xmin:opt.xmin,xmax:opt.xmax};
}
const grid=(start,end,N,fn)=>Array.from({length:N+1},(_,i)=>{const x=start+(end-start)*i/N;return[x,fn(x)];});
const freqOptions={xmin:-1,xmax:1,xticks:[-1,-.5,0,.5,1],xlabel:'ω / π'};
function parameter(id,label,min,max,step,value,display){
  return `<div class="parameter"><div class="label-value"><label for="${id}">${label}</label><output id="${id}-value">${escapeText(display)}</output></div><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></div>`;
}
function setupParameters(){
  let html='';
  if(state.preset==='recursive')html=parameter('coefficient-a','Feedback coefficient a',-.9,.9,.01,state.a,fmt(state.a))+'<div class="button-row"><button id="lowpass-choice" class="button secondary">Low-pass</button><button id="highpass-choice" class="button secondary">High-pass</button></div>';
  if(state.preset==='resonator')html=parameter('coefficient-r','Decay parameter r',.15,.92,.01,state.r,fmt(state.r))+parameter('coefficient-theta','Angle θ / π',.12,.88,.005,state.theta/Math.PI,fmt(state.theta/Math.PI));
  $('parameters').innerHTML=html;
  for(const [id,key,convert]of [['coefficient-a','a',x=>x],['coefficient-r','r',x=>x],['coefficient-theta','theta',x=>x*Math.PI]])if($(id))$(id).addEventListener('input',e=>{state[key]=convert(+e.target.value);$(`${id}-value`).textContent=fmt(+e.target.value);renderFilter();writeHash();});
  if($('lowpass-choice'))for(const[id,v]of [['lowpass-choice',.65],['highpass-choice',-.65]])$(id).onclick=()=>{state.a=v;$('coefficient-a').value=v;$('coefficient-a-value').textContent=fmt(v);renderFilter();writeHash();};
  const canDelay=['average5','central3','central5'].includes(state.preset);
  $('delay-wrap').hidden=!canDelay;$('delay-label').textContent=state.preset==='central3'?'Add one sample of delay':'Add two samples of delay';
  $('custom-wrap').hidden=state.preset!=='custom';
  $('causal-delay').checked=state.causalDelay;
}
function syncControls(){
  $('preset').value=state.preset;$('sample-time').value=state.Ts;$('plot-range').value=state.limit;$('frequency').value=state.omega/Math.PI;
  $('diff-frequency').value=state.diffOmega/Math.PI;$('diff-delay').checked=state.diffDelay;
  $('integration-input').value=state.intKind;$('int-frequency').value=state.intOmega/Math.PI;$('integration-index').value=state.intIndex;$('integration-range').value=state.intRange;$('show-odd').checked=state.showOdd;$('odd-seed').value=state.oddSeed;
  $('custom-b').value=state.custom.b.map(x=>x[1]).join(', ');$('custom-start').value=state.custom.b[0][0];$('custom-a1').value=state.custom.a[1]??0;$('custom-a2').value=state.custom.a[2]??0;
  for(const[id,key]of [['diff-backward','diffBackward'],['diff-three','diffThree'],['diff-five','diffFive']])$(id).checked=state[key];
}
function renderHeader(spec){
  math($('system-equation'),spec.equation+(spec.delay?'-delayed':''));
  math($('system-transform'),spec.transform+(spec.delay?'-delayed':''));
  const kind=spec.a.length>1&&spec.a.slice(1).some(x=>x!==0)?'Recursive':'FIR';
  $('causality-badge').textContent=`${kind} · ${spec.causal?'causal':'noncausal'}${spec.delay?' · delayed':''}`;
  $('causality-badge').classList.toggle('noncausal',!spec.causal);
  $('system-description').textContent=spec.description+(spec.delay?' The displayed equation includes the selected delay.':'');
  $('coefficient-readout').hidden=state.preset!=='custom';
  if(state.preset==='custom')$('coefficient-readout').textContent=`a₁ = ${fmt(spec.a[1]??0)}, a₂ = ${fmt(spec.a[2]??0)}; `+spec.b.map(([k,b])=>`b[${k}] = ${fmt(b)}`).join(' · ');
  $('delay-equation').hidden=!spec.delay;
}
function renderSweep(spec){
  const h=response(spec,state.omega),g=abs(h),p=phase(h);
  $('frequency-value').textContent=fmt(state.omega/Math.PI);
  $('frequency-hz').textContent=`f = ${fmt(state.omega/(2*Math.PI*state.Ts))} Hz · f / fₛ = ${fmt(state.omega/(2*Math.PI))}`;
  $('stat-frequency').textContent=`${fmt(state.omega/Math.PI)}π`;
  $('stat-gain').textContent=state.hidden?'Hidden':fmt(g,4);
  $('stat-phase').textContent=state.hidden?'Hidden':p===null?'Undefined':`${fmt(p*180/Math.PI,1)}°`;
  const responsePoints=grid(-1,1,800,t=>abs(response(spec,t*Math.PI)));
  const phases=grid(-1,1,800,t=>{const p=phase(response(spec,t*Math.PI));return p===null?NaN:p*180/Math.PI;});
  plot('magnitude-plot',{...freqOptions,ymin:0,ymax:state.limit,ylabel:'Gain',series:[{points:responsePoints}],marker:state.omega/Math.PI,point:[state.omega/Math.PI,g]});
  plot('phase-plot',{...freqOptions,ymin:-180,ymax:180,yticks:[-180,-90,0,90,180],ylabel:'Degrees',series:[{points:phases,maxJump:160}],marker:state.omega/Math.PI,point:p===null?null:[state.omega/Math.PI,p*180/Math.PI]});
  const comp=[{w:state.omega,amplitude:1}],xi=n=>Math.cos(state.omega*n),yo=n=>realOutput(spec,comp,n);
  plot('wave-plot',{xmin:-8,xmax:24,xticks:[-8,0,8,16,24],ymin:-state.limit,ymax:state.limit,xlabel:'Sample index n',ylabel:'Amplitude',series:[{points:grid(-8,24,500,xi),color:colors.blue,dash:'4 4',opacity:.5,width:1.4},{points:grid(-8,24,32,xi),type:'stem',color:colors.blue,opacity:.5,radius:2.4},{points:grid(-8,24,500,yo),color:colors.orange,width:2},{points:grid(-8,24,32,yo),type:'stem',color:colors.orange,radius:2.8}]});
  const recursive=spec.a.slice(1).some(x=>Math.abs(x)>0);
  const nmax=recursive?36:Math.max(6,...spec.b.map(x=>x[0]+1)),nmin=Math.min(-4,...spec.b.map(x=>x[0]-1));
  plot('impulse-plot',{xmin:nmin-.5,xmax:nmax+.5,xticks:recursive?[-4,0,12,24,36]:undefined,ymin:-state.limit/2,ymax:state.limit/2,xlabel:'Sample index n',ylabel:'h[n]',series:[{points:impulse(spec,nmin,nmax),type:'stem',color:colors.orange}]});
  $('impulse-type').textContent=recursive?'Infinite response · finite window':'Finite impulse response';
  $('impulse-note').textContent=spec.causal?'h[n] = 0 for n < 0':'Nonzero h[n] for negative n';
  for(const el of document.querySelectorAll('.predict-cover'))el.hidden=!state.hidden;
  $('hide-response').textContent=state.hidden?'Reveal frequency response':'Hide response to predict';
}
function renderComponents(){
  $('component-controls').innerHTML=state.components.map((c,i)=>`<div class="component-control"><label for="component-frequency-${i}">Component ${i+1}<output id="component-value-${i}">${fmt(c.w/Math.PI)}π</output></label><input id="component-frequency-${i}" data-component="${i}" data-field="w" type="range" min="0.02" max="0.98" step="0.01" value="${c.w/Math.PI}"><div class="label-value"><label for="component-amplitude-${i}">Amplitude</label><output id="amplitude-value-${i}">${fmt(c.amplitude)}</output></div><input id="component-amplitude-${i}" data-component="${i}" data-field="amplitude" type="range" min="0" max="2" step="0.05" value="${c.amplitude}"></div>`).join('');
  $('component-controls').querySelectorAll('input').forEach(el=>el.oninput=e=>{const i=+e.target.dataset.component,k=e.target.dataset.field;state.components[i][k]=+e.target.value*(k==='w'?Math.PI:1);$(`component-value-${i}`).textContent=`${fmt(state.components[i].w/Math.PI)}π`;$(`amplitude-value-${i}`).textContent=fmt(state.components[i].amplitude);renderMix(makeFilter(state.preset,state));writeHash();});
}
function renderMix(spec){
  const groups=new Map();
  for(const c of state.components){const k=c.w.toFixed(9);groups.set(k,{w:c.w,A:(groups.get(k)?.A??0)+c.amplitude});}
  const inputs=[],outputs=[];
  for(const c of groups.values())for(const sign of [-1,1]){inputs.push([sign*c.w/Math.PI,c.A/2]);outputs.push([sign*c.w/Math.PI,c.A*abs(response(spec,c.w))/2]);}
  plot('mix-input-spectrum',{...freqOptions,ymin:0,ymax:2,ylabel:'Complex-exponential coefficient',series:[{points:inputs,type:'stem',color:colors.blue,width:2.5,radius:4}]});
  plot('mix-output-spectrum',{...freqOptions,ymin:0,ymax:state.limit,ylabel:'Complex-exponential coefficient',series:[{points:outputs,type:'stem',color:colors.orange,width:2.5,radius:4}]});
  const input=n=>state.components.reduce((s,c)=>s+c.amplitude*Math.cos(c.w*n),0),out=n=>realOutput(spec,state.components,n);
  plot('mix-wave',{xmin:0,xmax:40,xticks:[0,10,20,30,40],ymin:-state.limit,ymax:state.limit,xlabel:'Sample index n',ylabel:'Amplitude',series:[{points:grid(0,40,800,input),color:colors.blue,opacity:.6,dash:'4 4',width:1.6},{points:grid(0,40,40,input),type:'stem',color:colors.blue,radius:2.2,opacity:.45},{points:grid(0,40,800,out),color:colors.orange},{points:grid(0,40,40,out),type:'stem',color:colors.orange,radius:2.6}]});
  $('mix-table').innerHTML=state.components.map((c,i)=>{const h=response(spec,c.w),g=abs(h),p=phase(h);return`<tr><td>Cosine ${i+1}</td><td>${fmt(c.w/Math.PI)}</td><td>${fmt(c.amplitude)}</td><td>${fmt(g)}</td><td>${fmt(c.amplitude*g)}</td><td>${p===null?'Undefined':fmt(p*180/Math.PI,1)+'°'}</td></tr>`;}).join('');
}
function renderFilter(){
  const spec=makeFilter(state.preset,state);renderHeader(spec);
  if(state.tab==='mix')renderMix(spec);else renderSweep(spec);
}
function renderDifferentiation(){
  const w=state.diffOmega;
  math($('diff-equation'),state.diffDelay?'eq-central5-delayed':'eq-central5');
  math($('diff-transform'),state.diffDelay?'h-central5-delayed':'h-central5');
  $('diff-formula-note').textContent=state.diffDelay?'This causal FIR estimates the derivative at (n−2)Tₛ with fourth-order accuracy. Its magnitude is the same as the centred stencil; two samples of latency change its phase.':'For samples x[n] = x(nTₛ) of a sufficiently smooth function, this approximates its first derivative at nTₛ with an error of order Tₛ⁴. The centre sample has coefficient zero.';
  const defs=[['backward',colors.blue,state.diffBackward],['central3',colors.purple,state.diffThree],['central5',colors.orange,state.diffFive]].filter(x=>x[2]);
  const fs=defs.map(([id,color])=>({id,color,spec:makeFilter(id,{Ts:1,causalDelay:id==='central5'&&state.diffDelay})}));
  const ref=grid(0,.999,600,t=>t*Math.PI);
  const gainSeries=[{points:ref,color:colors.teal,dash:'6 4',width:2}];
  const ratioSeries=[{points:[[0,1],[1,1]],color:colors.teal,dash:'6 4',width:1.7}];
  for(const f of fs){gainSeries.push({points:grid(0,1,600,t=>abs(response(f.spec,t*Math.PI))),color:f.color});ratioSeries.push({points:grid(0,1,600,t=>t<1e-10?1:abs(response(f.spec,t*Math.PI))/(t*Math.PI)),color:f.color});}
  const common={xmin:0,xmax:1,xticks:[0,.25,.5,.75,1],xlabel:'ω / π',marker:w/Math.PI};
  plot('diff-gain-plot',{...common,ymin:0,ymax:3.5,yticks:[0,1,2,3],ylabel:'Gain × Tₛ',series:gainSeries});
  plot('diff-ratio-plot',{...common,ymin:0,ymax:1.1,yticks:[0,.25,.5,.75,1],ylabel:'Numerical gain / reference gain',series:ratioSeries});
  const series=[{points:grid(-4,28,900,n=>-w*Math.sin(w*n)),color:colors.teal,dash:'6 4',width:2},{points:grid(-4,28,32,n=>-w*Math.sin(w*n)),type:'stem',color:colors.teal,open:true,opacity:.45,radius:3}];
  for(const f of fs){const y=n=>realOutput(f.spec,[{w,amplitude:1}],n);series.push({points:grid(-4,28,900,y),color:f.color,opacity:f.id==='central5'?1:.7,width:f.id==='central5'?2.3:1.6},{points:grid(-4,28,32,y),type:'stem',color:f.color,opacity:.7,radius:f.id==='central5'?3:2.2});}
  plot('diff-wave-plot',{xmin:-4,xmax:28,xticks:[0,7,14,21,28],ymin:-3.5,ymax:3.5,yticks:[-3,-1.5,0,1.5,3],xlabel:'Sample index n',ylabel:'Derivative × Tₛ',series});
  const h=abs(response(makeFilter('central5',{Ts:1}),w)),ratio=w<1e-10?1:h/w;
  $('diff-frequency-value').textContent=fmt(w/Math.PI);
  $('diff-error').textContent=`${fmt(100*Math.abs(1-ratio),2)}%`;
  $('diff-ratio').textContent=fmt(ratio,5);$('diff-latency').textContent=state.diffDelay?'2 samples':'0 samples';
  $('diff-causality').textContent=state.diffDelay?'Delayed five-point filter: causal':'Five-point stencil: noncausal';
  $('diff-causality-text').textContent=state.diffDelay?'The output at n estimates the derivative at n−2. It uses current and past inputs.':'Two future samples are needed. Adding two samples of delay makes the FIR causal.';
  $('diff-delay-note').hidden=!state.diffDelay;
}
function renderIntegration(){
  const w=state.intOmega,N=24,Ts=state.Ts,n=state.intIndex;
  const signal=integrationSignal(state.intKind,w,N,Ts),vals=numericalIntegrals(signal.x,Ts,state.oddSeed);
  const s=vals.simpson,even=Array.from({length:13},(_,i)=>[i*2,s[i*2]/Ts]),odd=Array.from({length:12},(_,i)=>[i*2+1,s[i*2+1]/Ts]);
  const exact=grid(0,N,700,t=>signal.integral(t)/Ts);
  const ser=[{points:exact,color:colors.teal,dash:'6 4',width:2},{points:vals.trap.map((y,i)=>[i,y/Ts]),color:colors.blue,dots:true,radius:2,opacity:.6,width:1.5},{points:even,color:colors.orange,dots:true,radius:3.8,width:2.3}];
  if(state.showOdd)ser.push({points:odd,color:colors.purple,dots:true,radius:3,width:1.8});
  plot('integral-plot',{xmin:0,xmax:24,xticks:[0,6,12,18,24],ymin:-state.intRange,ymax:state.intRange,xlabel:'Sample index n',ylabel:'Integral / Tₛ',series:ser,marker:n,point:[n,s[n]/Ts]});
  const x0=signal.x[n-2],x1=signal.x[n-1],x2=signal.x[n];
  plot('simpson-panel-plot',{xmin:n-2,xmax:n,xticks:[n-2,n-1,n],ymin:-1.35,ymax:1.35,yticks:[-1,0,1],xlabel:'Sample position t / Tₛ',ylabel:'x(t)',series:[{points:grid(n-2,n,200,t=>signal.value(t)),color:colors.blue,dash:'5 4',width:2},{points:grid(n-2,n,200,t=>quadraticThrough3(x0,x1,x2,t-(n-2))),color:colors.orange,fill:true,width:2.2},{points:[[n-2,x0],[n-1,x1],[n,x2]],type:'stem',color:colors.orange,radius:4.2,width:1.8}]});
  plot('simpson-impulse-plot',{xmin:-1,xmax:24,xticks:[0,6,12,18,24],ymin:0,ymax:1.6,yticks:[0,1/3,2/3,1,4/3],xlabel:'Sample index n',ylabel:'h[n] / Tₛ',series:[{points:simpsonImpulse(24).map((v,i)=>[i,v]),type:'stem',color:colors.orange}]});
  if(document.querySelector('.harmonic-details').open)plot('simpson-harmonic-plot',{xmin:0,xmax:1,xticks:[0,.25,.5,.75,1],ymin:-15,ymax:55,yticks:[-10,0,20,40],xlabel:'ω / π',ylabel:'20 log₁₀(|ratio| / Tₛ), dB',series:[{points:grid(.001,.999,800,t=>20*Math.log10(abs(simpsonParticular(t*Math.PI)))),color:colors.orange},{points:grid(.001,.999,800,t=>20*Math.log10(1/(t*Math.PI))),color:colors.teal,dash:'6 4'}]});
  $('int-frequency-wrap').hidden=state.intKind!=='cosine';$('int-frequency-value').textContent=fmt(w/Math.PI);
  $('integration-index-value').textContent=n;$('odd-legend').hidden=!state.showOdd;
  $('int-area').textContent=fmt((x0+4*x1+x2)/3,6);$('int-value').textContent=fmt(s[n]/Ts,6);$('int-error').textContent=fmt((s[n]-signal.integral(n))/Ts,7);
  $('previous-pair').disabled=n<=2;$('next-pair').disabled=n>=24;
  $('integration-function').textContent=state.intKind==='cosine'?`x(t) = cos(${fmt(w/Math.PI)}πt / Tₛ)`:state.intKind==='constant'?'x(t) = 1':state.intKind==='cubic'?'x(t) = (t / (24Tₛ))³':'x(t) = cos(πt / Tₛ)';
  const observations={cosine:'Try a low frequency first, then move towards Nyquist. The even-chain quadrature becomes much less accurate near Nyquist.',constant:'For a constant input, Simpson gives y[n] = nTₛ on the even chain: the integral grows without bound.',cubic:'At even endpoints, composite Simpson integration is exact for this cubic polynomial (apart from rounding). The trapezoidal rule is not.',nyquist:'The exact integral is zero at every sample. Simpson’s even and odd chains drift in opposite directions because its recurrence is singular at Nyquist.'};
  $('integration-observation').textContent=observations[state.intKind];
}
function renderActive(){
  if(state.tab==='sweep'||state.tab==='mix')renderFilter();
  if(state.tab==='differentiate')renderDifferentiation();
  if(state.tab==='integrate')renderIntegration();
}
function setTab(tab,save=true){
  stopAnimation();state.tab=tab;
  document.querySelectorAll('.tab').forEach(el=>{const active=el.dataset.tab===tab;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  $('filter-workspace').hidden=!['sweep','mix'].includes(tab);$('sweep-view').hidden=tab!=='sweep';$('mix-view').hidden=tab!=='mix';$('differentiate-view').hidden=tab!=='differentiate';$('integrate-view').hidden=tab!=='integrate';
  $('probe-controls').hidden=tab==='mix';$('hide-response').hidden=tab==='mix';
  renderActive();if(save)writeHash();
}
function stopAnimation(){
  if(animationId)cancelAnimationFrame(animationId);animationId=null;playing=null;
  $('sweep-play').textContent='Sweep frequency';$('diff-play').textContent='Sweep frequency';
}
function toggleAnimation(mode){
  if(playing===mode){stopAnimation();writeHash();return;}
  stopAnimation();playing=mode;lastFrame=0;
  const key=mode==='sweep'?'omega':'diffOmega',input=mode==='sweep'?'frequency':'diff-frequency',button=mode==='sweep'?'sweep-play':'diff-play';
  if(state[key]>=.995*Math.PI||state[key]<0)state[key]=.001*Math.PI;
  $(button).textContent='Pause sweep';
  const tick=t=>{if(playing!==mode)return;if(!lastFrame)lastFrame=t;const dt=Math.min((t-lastFrame)/1000,.1);if(dt>=1/24){lastFrame=t;state[key]=Math.min(Math.PI,state[key]+dt*Math.PI/15);$(input).value=state[key]/Math.PI;if(mode==='sweep')renderSweep(makeFilter(state.preset,state));else renderDifferentiation();if(state[key]>=Math.PI){stopAnimation();writeHash();return;}}animationId=requestAnimationFrame(tick);};
  animationId=requestAnimationFrame(tick);
}
function plotProbe(id,key,input){
  $(id).addEventListener('pointerdown',e=>{const cfg=$(id)._plot;if(!cfg)return;const rect=$(id).getBoundingClientRect();const t=clamp((e.clientX-rect.left-cfg.m.l)/cfg.pw,0,1),v=cfg.xmin+t*(cfg.xmax-cfg.xmin);stopAnimation();state[key]=v*Math.PI;$(input).value=v;renderActive();writeHash();});
}

readHash();
document.querySelectorAll('[data-math]').forEach(el=>math(el,el.dataset.math));
$('preset').innerHTML=PRESETS.map(p=>`<option value="${p.id}">${escapeText(p.name)}</option>`).join('');
syncControls();setupParameters();renderComponents();
document.querySelectorAll('.tab').forEach(el=>el.onclick=()=>setTab(el.dataset.tab));
$('preset').onchange=e=>{stopAnimation();state.preset=e.target.value;state.limit=PRESETS.find(p=>p.id===state.preset).limit;state.causalDelay=false;$('plot-range').value=state.limit;setupParameters();renderFilter();writeHash();};
$('sample-time').onchange=e=>{state.Ts=+e.target.value;renderActive();writeHash();};
$('plot-range').onchange=e=>{state.limit=+e.target.value;renderFilter();writeHash();};
$('causal-delay').onchange=e=>{state.causalDelay=e.target.checked;renderFilter();writeHash();};
$('frequency').oninput=e=>{stopAnimation();state.omega=+e.target.value*Math.PI;renderSweep(makeFilter(state.preset,state));writeHash();};
$('sweep-play').onclick=()=>toggleAnimation('sweep');$('probe-reset').onclick=()=>{stopAnimation();state.omega=.25*Math.PI;$('frequency').value=.25;renderSweep(makeFilter(state.preset,state));writeHash();};
$('hide-response').onclick=()=>{state.hidden=!state.hidden;renderSweep(makeFilter(state.preset,state));};
$('custom-apply').onclick=()=>{try{state.custom=parseCustom($('custom-b').value,+$('custom-start').value,+$('custom-a1').value,+$('custom-a2').value);$('custom-error').textContent='';renderFilter();writeHash();}catch(e){$('custom-error').textContent=e.message;}};
$('diff-frequency').oninput=e=>{stopAnimation();state.diffOmega=+e.target.value*Math.PI;renderDifferentiation();writeHash();};$('diff-play').onclick=()=>toggleAnimation('diff');
for(const[id,key]of [['diff-backward','diffBackward'],['diff-three','diffThree'],['diff-five','diffFive'],['diff-delay','diffDelay']])$(id).onchange=e=>{state[key]=e.target.checked;renderDifferentiation();writeHash();};
$('use-derivative-filter').onclick=()=>{state.preset='central5';state.limit=4;state.omega=state.diffOmega;state.causalDelay=state.diffDelay;syncControls();setupParameters();setTab('sweep');};
$('use-simpson-area').onclick=()=>{state.preset='simpsonArea';state.limit=4;syncControls();setupParameters();setTab('sweep');};
$('integration-input').onchange=e=>{state.intKind=e.target.value;state.intRange=state.intKind==='constant'?30:state.intKind==='cubic'?10:state.intKind==='nyquist'?10:4;$('integration-range').value=state.intRange;renderIntegration();writeHash();};
$('int-frequency').oninput=e=>{state.intOmega=+e.target.value*Math.PI;renderIntegration();writeHash();};
$('integration-index').oninput=e=>{state.intIndex=+e.target.value;renderIntegration();writeHash();};
for(const[id,delta]of [['previous-pair',-2],['next-pair',2]])$(id).onclick=()=>{state.intIndex=clamp(state.intIndex+delta,2,24);$('integration-index').value=state.intIndex;renderIntegration();writeHash();};
$('integration-range').onchange=e=>{state.intRange=+e.target.value;renderIntegration();writeHash();};
$('show-odd').onchange=e=>{state.showOdd=e.target.checked;renderIntegration();writeHash();};$('odd-seed').onchange=e=>{state.oddSeed=e.target.value;renderIntegration();writeHash();};
document.querySelector('.harmonic-details').addEventListener('toggle',()=>{if(state.tab==='integrate')renderIntegration();});
for(const id of ['magnitude-plot','phase-plot'])plotProbe(id,'omega','frequency');
for(const id of ['diff-gain-plot','diff-ratio-plot'])plotProbe(id,'diffOmega','diff-frequency');
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(renderActive,100);});
window.addEventListener('hashchange',()=>{readHash();syncControls();setupParameters();renderComponents();setTab(state.tab,false);});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAnimation();});
setTab(state.tab,false);
