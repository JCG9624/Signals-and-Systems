import {TAU,clamp,degrees,wrap,magnitude,expand,analyse,at,dcReal,gainForDC,makeSpectrum,simulate,PRESETS} from './model.mjs';

const $=id=>document.getElementById(id);
const $$=selector=>[...document.querySelectorAll(selector)];
const colours={total:'#d46b16',pole:'#8051b6',zero:'#078979',gain:'#71849a',grid:'#e6edf2',text:'#5d7084'};
const palette=['#8051b6','#078979','#427bc2','#b94d81','#9b711a','#3c8b9c','#885e40','#5665a6'];
const colour=g=>palette[(g.id-1)%palette.length];
const clone=x=>JSON.parse(JSON.stringify(x));
const fmt=(x,d=4)=>!Number.isFinite(x)?Number.isNaN(x)?'undefined':x<0?'−∞':'∞':Math.abs(x)<1e-12?'0':Math.abs(x)>=1e6||Math.abs(x)<1e-4?x.toExponential(2).replace('e-','e−'):String(Number(x.toFixed(d))).replace('-','−');
const phaseText=p=>Number.isFinite(p)?`${fmt(p,2)}°`:'undefined';
const texnum=(x,d=4)=>fmt(x,d).replace('−','-').replace(/([\d.]+)e([−+-]?\d+)/,(_,a,b)=>`${a}\\times10^{${b.replace('−','-')}}`);
function math(el,tex){if(!el)return;try{window.katex.render(tex,el,{throwOnError:false,output:'mathml',strict:false});}catch{el.textContent=tex;}}
let state={roots:[],gain:.3,selected:1,nextId:3,mode:'move',form:'real',snap:false,range:1.5,showROC:false,showAngles:false,coordinateMode:'cartesian',preset:'lowpass',lock:true,dcTarget:1,lockPaused:false,tab:'geometry',fs:10,unit:'hz',interval:'half',position:250,speed:1,loop:false,contributions:'none',normalise:false,magUnit:'db',wrapped:false,input:'step',amplitude:1,sineFrequency:1,samples:48,showInput:true,timeAuto:true,timeMin:-1,timeMax:2};
state.roots=PRESETS.lowpass.roots.map((g,i)=>({...g,id:i+1}));
let spectrum=null,spectrumKey='',timeResult=null,timeKey='',playing=false,raf=0,lastFrame=0,drag=null,toastTimer=0,scheduled=0;
const undoStack=[],redoStack=[];

function restoreHash(){
  try{
    const params=new URLSearchParams(location.hash.slice(1));
    if(params.has('preset')&&PRESETS[params.get('preset')])applyPreset(params.get('preset'),false);
    if(!params.has('state'))return;
    const s=JSON.parse(params.get('state'));
    if(!Array.isArray(s.roots)||s.roots.length>16||!s.roots.every(g=>['pole','zero'].includes(g.kind)&&['real','pair'].includes(g.form)&&Number.isFinite(g.re)&&Number.isFinite(g.im)&&Math.abs(g.re)<=10&&Math.abs(g.im)<=10))return;
    if(!Number.isFinite(s.gain)||Math.abs(s.gain)>1e8)return;
    state.roots=s.roots.map((g,i)=>({kind:g.kind,form:g.form,re:g.re,im:Math.abs(g.im),id:i+1}));
    state.gain=s.gain;state.nextId=state.roots.length+1;state.selected=state.roots[0]?.id??null;
    if(['geometry','frequency','time'].includes(s.tab))state.tab=s.tab;
    if(Number.isFinite(s.fs)&&s.fs>0&&s.fs<1e9)state.fs=s.fs;
    if(['hz','normalised','radians'].includes(s.unit))state.unit=s.unit;
    if(['half','full'].includes(s.interval))state.interval=s.interval;
    if(Number.isFinite(s.position))state.position=clamp(s.position,0,1000);
    if(['none','selected','all'].includes(s.contributions))state.contributions=s.contributions;
    for(const key of ['normalise','wrapped','showROC','showAngles','showInput','timeAuto'])if(typeof s[key]==='boolean')state[key]=s[key];
    if(['db','linear'].includes(s.magUnit))state.magUnit=s.magUnit;
    if(['impulse','step','ramp','sine'].includes(s.input))state.input=s.input;
    if(Number.isFinite(s.amplitude)&&Math.abs(s.amplitude)<=1e6)state.amplitude=s.amplitude;
    if(Number.isFinite(s.sineFrequency)&&Math.abs(s.sineFrequency)<1e9)state.sineFrequency=s.sineFrequency;
    if(Number.isFinite(s.samples))state.samples=clamp(Math.round(s.samples),8,256);
    if(Number.isFinite(s.timeMin)&&Number.isFinite(s.timeMax)&&s.timeMin<s.timeMax){state.timeMin=s.timeMin;state.timeMax=s.timeMax;}
    state.preset=PRESETS[s.preset]?s.preset:'custom';
    state.lock=!!s.lock;const target=dcReal(state.roots,state.gain);state.dcTarget=Number.isFinite(target)?target:1;
  }catch{}
}
function persisted(){const {mode,nextId,selected,snap,range,coordinateMode,lockPaused,dcTarget,speed,loop,form,...rest}=state;return rest;}
function saveURL(){try{history.replaceState(null,'',`#${new URLSearchParams({state:JSON.stringify(persisted())})}`);}catch{}}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3200);}
function remember(){undoStack.push(clone(state));if(undoStack.length>70)undoStack.shift();redoStack.length=0;}
function pause(save=true){playing=false;cancelAnimationFrame(raf);raf=0;lastFrame=0;$('play').textContent='Play sweep';if(save)saveURL();}
function selected(){return state.roots.find(g=>g.id===state.selected);}
function maintainDC(){state.lockPaused=false;if(state.lock){const gain=gainForDC(state.roots,state.dcTarget);if(gain!==null&&Number.isFinite(gain)&&Math.abs(gain)<=1e8)state.gain=gain;else state.lockPaused=true;}}
function changed({preserveExample=false,lock=true}={}){if(lock)maintainDC();if(!preserveExample)state.preset='custom';render();saveURL();}
function edit(action,options={}){pause(false);remember();action();changed(options);}
function scheduleRender(){if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;render();});}
function applyPreset(name,rememberIt=true){
  if(rememberIt){pause(false);remember();}
  const p=PRESETS[name];if(!p)return;
  state.roots=p.roots.map((g,i)=>({...g,id:i+1}));state.nextId=state.roots.length+1;state.selected=state.roots[p.select??0]?.id??null;
  state.gain=p.gain;state.lock=p.lock;state.lockPaused=false;state.dcTarget=dcReal(state.roots,state.gain);state.range=1.5;state.preset=name;
  if(name==='allpass')state.range=2.1;
  state.position=250;
  if(name==='delay')state.contributions='none';
  if(rememberIt){render();saveURL();}
}
function limits(){return state.interval==='full'?[-Math.PI,Math.PI]:[0,Math.PI];}
function theta(){const [a,b]=limits();return a+(b-a)*state.position/1000;}
function coordinateFromTheta(t){return state.unit==='hz'?t/TAU*state.fs:state.unit==='normalised'?t/TAU:t;}
function thetaFromCoordinate(v){return state.unit==='hz'?v/state.fs*TAU:state.unit==='normalised'?v*TAU:v;}
function frequencyLabel(t,includeAngle=false){return state.unit==='hz'?`${fmt(t/TAU*state.fs,4)} Hz${includeAngle?` · θ = ${fmt(degrees(t),2)}°`:''}`:state.unit==='normalised'?`${fmt(t/TAU,4)} cycles/sample${includeAngle?` · θ = ${fmt(degrees(t),2)}°`:''}`:`${fmt(t,4)} rad/sample${includeAngle?` · θ = ${fmt(degrees(t),2)}°`:''}`;}
function updateSpectrum(){const [a,b]=limits();const key=JSON.stringify([state.roots,state.gain,a,b,state.normalise]);if(key!==spectrumKey){spectrum=makeSpectrum(state.roots,state.gain,a,b,1000,state.normalise);spectrumKey=key;}}
function nearest(){return clamp(Math.round(state.position),0,1000);}
function currentValue(contribution=null){
  let v=at(contribution?contribution.roots:spectrum.model.active,contribution?1:state.gain,theta());
  if(contribution&&spectrum.normalised){v={...v,db:v.db-contribution.dc.db,linear:v.linear/contribution.dc.linear,phase:v.phase-contribution.dc.phase};}
  const base=(contribution?contribution.data:spectrum.data)[nearest()].phase;
  if(Number.isFinite(base)&&Number.isFinite(v.phase))v.phase+=360*Math.round((base-v.phase)/360);
  return v;
}
function setInput(id,value){const el=$(id);if(document.activeElement!==el)el.value=String(value);}
function setCheck(id,value){$(id).checked=value;}
function rootText(g){return `${fmt(g.re)}${g.form==='pair'?` ± j${fmt(g.im)}`:''}`;}
function factorTex(g,delayForm=false){
  const r=g.re,q=g.re*g.re+g.im*g.im,z=delayForm?'z^{-1}':'z';
  const term=(v,power)=>Math.abs(v)<1e-12?'':`${v<0?'-':'+'}${Math.abs(v)===1?'':texnum(Math.abs(v))}${power}`;
  if(g.form==='pair'){
    if(!delayForm)return `\\left(z^2${term(-2*r,'z')}${term(q,'')}\\right)`;
    if(q<1e-14)return '1';return `\\left(1${term(-2*r,'z^{-1}')}${term(q,'z^{-2}')}\\right)`;
  }
  if(Math.abs(r)<1e-12)return delayForm?'1':'z';
  if(delayForm)return `\\left(1${term(-r,z)}\\right)`;
  return `\\left(z${term(-r,'')}\\right)`;
}
function productTex(kind,delayForm=false){return state.roots.filter(g=>g.kind===kind).map(g=>factorTex(g,delayForm)).filter(s=>s!=='1').join('')||'1';}
function renderFormula(){
  const head='\\textcolor{#d46b16}{H}(z)';
  let numerator=productTex('zero'),denominator=productTex('pole');
  math($('formula-z'),`${head}=${texnum(state.gain)}${denominator==='1'?(numerator==='1'?'':`\\,${numerator}`):`\\,\\frac{${numerator}}{${denominator}}`}`);
  numerator=productTex('zero',true);denominator=productTex('pole',true);
  const n=expand(state.roots).filter(g=>g.kind==='zero').length-expand(state.roots).filter(g=>g.kind==='pole').length;
  const power=n===0?'':n===1?'z':`z^{${n}}`;
  math($('formula-delay'),`${head}=${texnum(state.gain)}${power?`\\,${power}`:''}${denominator==='1'?(numerator==='1'?'':`\\,${numerator}`):`\\,\\frac{${numerator}}{${denominator}}`}`);
  const m=spectrum.model;
  $('formula-note').textContent=`K is the factor gain; DC corresponds to z = 1.${m.matches.length?` ${m.matches.length} matching pole–zero pair${m.matches.length>1?'s':''} cancelled in the total.`:''}${m.delay>0?` Relative delay: ${m.delay} sample${m.delay>1?'s':''}.`:''}${!m.causal?' More zeros than poles: a causal realisation is unavailable.':''}`;
  const value=dcReal(state.roots,state.gain);
  const algebraic=!(m.stable&&m.causal);
  $('dc-readout').textContent=`${algebraic?'Algebraic H(1)':'DC gain H(1)'} = ${fmt(value)}`;
  const invalid=state.lockPaused;
  $('dc-warning').hidden=!invalid;
  $('dc-warning').textContent='DC lock is paused: the present roots cannot give the requested finite DC gain.';
  setInput('gain',fmt(state.gain,8).replace('−','-'));
  $('gain').disabled=state.lock&&!state.lockPaused;setCheck('dc-lock',state.lock);
  $('dc-lock').disabled=!state.lock&&(!Number.isFinite(value)||Math.abs(value)<1e-12);
}
function renderRoots(){
  const s=selected(),model=spectrum.model;
  const np=model.all.filter(r=>r.kind==='pole').length,nz=model.all.filter(r=>r.kind==='zero').length;
  $('factor-count').textContent=`${np} pole${np===1?'':'s'} · ${nz} zero${nz===1?'':'s'}`;
  const list=$('factor-list');list.replaceChildren();
  if(!state.roots.length){const p=document.createElement('p');p.className='factor-empty';p.textContent='No roots. H(z) is a constant gain.';list.append(p);}
  for(const g of state.roots){
    const row=document.createElement('div');row.className=`factor-row${state.selected===g.id?' selected':''}`;
    const roots=model.all.filter(r=>r.id===g.id),cancelled=roots.every(r=>model.cancelled.has(r.key));
    if(cancelled)row.classList.add('cancelled');
    const pick=document.createElement('button');pick.className='factor-pick';pick.setAttribute('aria-pressed',String(state.selected===g.id));pick.style.color=colour(g);
    const label=document.createElement('strong');label.textContent=`${g.kind==='pole'?'× P':'○ Z'}${g.id}`;
    const value=document.createElement('span');value.className='root-value';value.textContent=rootText(g);
    pick.append(label,value);
    if(cancelled){const note=document.createElement('small');note.textContent='cancelled';pick.append(note);}
    pick.onclick=()=>{state.selected=g.id;render();};
    const remove=document.createElement('button');remove.className='factor-remove';remove.textContent='×';remove.setAttribute('aria-label',`Remove ${g.kind} ${g.id}`);remove.onclick=()=>removeRoot(g.id);
    row.append(pick,remove);list.append(row);
  }
  $('inspector').hidden=!s;
  if(!s)return;
  $('selected-title').textContent=`${s.kind==='pole'?'Pole':'Zero'} ${s.id}${s.form==='pair'?' · pair':''}`;
  setInput('coordinate-mode',state.coordinateMode);
  const polar=state.coordinateMode==='polar';
  $('coordinate-label-a').textContent=polar?'Radius |z|':'Real part';
  $('coordinate-label-b').textContent=polar?'Angle (degrees)':'Imaginary magnitude';
  setInput('coordinate-a',Number((polar?magnitude(s):s.re).toFixed(7)));
  setInput('coordinate-b',Number((polar?degrees(Math.atan2(s.im,s.re)):s.im).toFixed(7)));
  $('coordinate-b').disabled=s.form==='real';
  $('coordinate-a').min=polar?'0':'-10';$('coordinate-a').max='10';
  $('coordinate-b').min='0';$('coordinate-b').max=polar?'180':'10';
  $('coordinate-a').step=polar?'.01':'.05';$('coordinate-b').step=polar?'1':'.05';
  const angle=degrees(Math.atan2(s.im,s.re));
  $('factor-details').textContent=`Radius ${fmt(magnitude(s))} · angle ${fmt(angle,2)}° · angle frequency ${fmt(angle/360*state.fs)} Hz${s.form==='real'?' · real roots stay on the axis':''}`;
}
function renderROC(){
  const m=spectrum.model;
  $('pole-status').textContent=m.status;$('pole-status').className=`badge${m.stable&&m.causal?'':' warn'}`;
  $('roc-brief').textContent=m.rocAll?'All finite z':`|z| > ${fmt(m.radius)}`;
  const el=$('roc-note');el.classList.toggle('warn',!m.stable||!m.causal);
  let text=m.rocAll?'No uncancelled poles: the ROC is the entire finite z-plane.':`Exterior ROC: |z| > ${fmt(m.radius)}. `;
  text+=!m.causal?' Positive powers of z require an advance, so this rational form has no causal realisation.':m.stable?' The unit circle is included. The causal input/output system is energy-bounded stable.':m.boundary?' A pole lies on the unit circle. The causal ROC excludes it; the causal system is not energy-bounded stable.':' The outermost pole is outside the unit circle. The causal ROC excludes the unit circle; the causal system is unstable.';
  if(m.matches.length)text+=' Exact cancellations have been removed for this input/output ROC and stability check.';
  el.textContent=text;
  const warn=$('frequency-warning');warn.hidden=m.stable&&m.causal;
  warn.textContent=!m.causal?'Positive powers of z require future input samples. The causal time-response view is unavailable. Unit-circle plots use the exterior ROC convention.':m.stable?'':`Unit circle outside the causal ROC: the curves below are algebraic evaluations of H(z), not the DTFT of the causal impulse response.${m.boundary?' Values at a unit-circle pole are singular.':''}`;
}
function renderControls(){
  for(const [id,key] of [['preset','preset'],['root-form','form'],['sampling-frequency','fs'],['frequency-unit','unit'],['frequency-range','interval'],['speed','speed'],['contributions','contributions'],['magnitude-unit','magUnit'],['input-type','input'],['input-amplitude','amplitude'],['sine-frequency','sineFrequency'],['samples','samples'],['time-min','timeMin'],['time-max','timeMax']])setInput(id,state[key]);
  if(state.preset==='custom')$('preset').value='';
  for(const [id,key] of [['snap','snap'],['show-roc','showROC'],['show-angles','showAngles'],['loop','loop'],['normalise','normalise'],['wrapped','wrapped'],['show-input','showInput'],['time-auto','timeAuto']])setCheck(id,state[key]);
  $$('[data-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.mode===state.mode);b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));});
  $('plane').classList.toggle('add',['pole','zero'].includes(state.mode));$('plane').classList.toggle('erase',state.mode==='erase');
  $('add-root').disabled=!['pole','zero'].includes(state.mode);
  $('plane-range').textContent=`±${fmt(state.range,2)}`;
  $('edit-hint').textContent=state.mode==='move'?'Drag a root; conjugate pairs move together. Use the fields below for exact positions.':state.mode==='erase'?'Click a root to remove its factor, including its conjugate partner.':`Click to add a ${state.form==='pair'?'conjugate pair of '+state.mode+'s':'real '+state.mode}. Add at centre also works with the keyboard.`;
  $$('[data-tab]').forEach(b=>{const active=b.dataset.tab===state.tab;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;$(b.getAttribute('aria-controls')).hidden=!active;});
  $('shared-frequency').hidden=state.tab==='time';
  $('sine-frequency-label').hidden=state.input!=='sine';
  $('time-min').disabled=state.timeAuto;$('time-max').disabled=state.timeAuto;
  $('input-legend').hidden=!state.showInput;
  const p=PRESETS[state.preset];
  $('example-title').textContent=p?.title||'Your transfer function';
  $('example-description').textContent=p?.description||'Explore the root positions, unit-circle geometry and corresponding response. Select a factor to inspect its individual contribution.';
  $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
  $('probe-label').textContent=state.unit==='hz'?'f (Hz)':state.unit==='normalised'?'f / fₛ':'ω (rad/sample)';
  const [a,b]=limits();$('probe-frequency').min=coordinateFromTheta(a);$('probe-frequency').max=coordinateFromTheta(b);
  $('probe-angle').disabled=!selected();
  $('geo-mag-title').textContent=$('frequency-mag-title').textContent=`Magnitude · ${state.magUnit==='db'?'dB':'linear'}`;
  $('distance-column').textContent=spectrum.normalised?'Distance ratio(s)':'Distance(s)';
  let note='Magnitude multiplies zero distances and divides by pole distances. Vector angles add for zeros and subtract for poles. Phase is undefined wherever the total is zero or singular.';
  note+=spectrum.normalised?' Each factor is divided by its value at z=1; the constants move into the gain.':state.normalise?' DC normalisation is unavailable for a factor with a zero or pole at z=1. Raw factors are shown.':' Contributions use the root factors shown above.';
  if(mHasCancellation())note+=' Cancelled roots are omitted from the total and from the contributions.';
  $('geometry-footnote').textContent=note;
  math($('distance-equation'),'\\left|\\textcolor{#d46b16}{H}(e^{j2\\pi f/f_s})\\right|=|K'+(spectrum.normalised?'_n':'')+'|\\,\\frac{\\prod '+(spectrum.normalised?'r':'d')+'_{\\mathrm{zero}}}{\\prod '+(spectrum.normalised?'r':'d')+'_{\\mathrm{pole}}}');
  const legend=$('plot-legend');legend.replaceChildren();
  const addLegend=(label,c)=>{const span=document.createElement('span'),line=document.createElement('i');line.className='line';line.style.borderColor=c;span.append(line,document.createTextNode(label));legend.append(span);};
  addLegend('Total H',colours.total);
  if(state.contributions!=='none'){
    for(const g of shownContributions())addLegend(`${g.kind==='pole'?'P':'Z'}${g.id}${g.form==='pair'?' pair':''}`,colour(g));
    if(state.contributions==='all')addLegend(spectrum.normalised?'Gain Kₙ':'Gain K',colours.gain);
  }
}
function mHasCancellation(){return spectrum.model.matches.length>0;}
function shownContributions(){return spectrum.contributions.filter(g=>state.contributions==='all'||state.contributions==='selected'&&g.id===state.selected);}

function setupCanvas(id){
  const el=$(id),r=el.getBoundingClientRect();if(r.width<2||r.height<2)return null;
  const dpr=Math.min(devicePixelRatio||1,2),w=r.width,h=r.height;
  if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);}
  const c=el.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.font='13px system-ui';c.textBaseline='middle';
  return {el,c,w,h};
}
function niceStep(span,target=5){const raw=span/target,p=10**Math.floor(Math.log10(raw)),n=raw/p;return (n<=1?1:n<=2?2:n<=5?5:10)*p;}
function planeMetrics(w,h){const left=31,right=18,top=25,bottom=28,size=Math.min(w-left-right,h-top-bottom);const ox=left+(w-left-right)/2,oy=top+(h-top-bottom)/2,k=size/(2*state.range);return {ox,oy,k,left:13,right:w-8,top:17,bottom:h-19,X:x=>ox+k*x,Y:y=>oy-k*y};}
function line(c,x1,y1,x2,y2){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
function arrow(c,x1,y1,x2,y2,head=7){line(c,x1,y1,x2,y2);const a=Math.atan2(y2-y1,x2-x1);c.beginPath();c.moveTo(x2,y2);c.lineTo(x2-head*Math.cos(a-.38),y2-head*Math.sin(a-.38));c.moveTo(x2,y2);c.lineTo(x2-head*Math.cos(a+.38),y2-head*Math.sin(a+.38));c.stroke();}
function drawPlane(id,geometry=false){
  const v=setupCanvas(id);if(!v)return;const {c,w,h}=v,m=planeMetrics(w,h),{ox,oy,k,X,Y}=m;
  c.save();c.beginPath();c.rect(m.left,m.top,m.right-m.left,m.bottom-m.top);c.clip();
  c.fillStyle='#f4faf7';c.beginPath();c.arc(ox,oy,k,0,TAU);c.fill();
  if(state.showROC){c.fillStyle='#8bcabb26';c.beginPath();c.rect(m.left,m.top,m.right-m.left,m.bottom-m.top);if(!spectrum.model.rocAll)c.arc(ox,oy,spectrum.model.radius*k,0,TAU,true);c.fill('evenodd');}
  const step=niceStep(2*state.range,6);c.strokeStyle=colours.grid;c.lineWidth=1;
  for(let t=Math.ceil(-state.range/step)*step;t<=state.range+step*.01;t+=step){line(c,X(t),m.top,X(t),m.bottom);line(c,m.left,Y(t),m.right,Y(t));}
  c.strokeStyle='#a4b3c1';line(c,m.left,oy,m.right,oy);line(c,ox,m.top,ox,m.bottom);
  c.strokeStyle='#5d7e91';c.setLineDash([5,4]);c.lineWidth=1.6;c.beginPath();c.arc(ox,oy,k,0,TAU);c.stroke();c.setLineDash([]);
  if(state.showROC&&spectrum.model.poles.length){c.strokeStyle='#70a998';c.setLineDash([3,4]);c.beginPath();c.arc(ox,oy,k*spectrum.model.radius,0,TAU);c.stroke();c.setLineDash([]);}
  const t=theta(),qx=X(Math.cos(t)),qy=Y(Math.sin(t));
  if(geometry){
    const [start]=limits();c.strokeStyle='#d46b1660';c.lineWidth=4;c.beginPath();c.arc(ox,oy,k,-start,-t,true);c.stroke();
    c.strokeStyle='#a2b4bd';c.lineWidth=1;c.setLineDash([3,4]);line(c,ox,oy,qx,qy);c.setLineDash([]);
    for(const r of spectrum.model.active){
      const g=state.roots.find(g=>g.id===r.id);c.strokeStyle=colour(g);c.lineWidth=state.selected===g.id?2.6:1.6;c.globalAlpha=state.selected===g.id?1:.65;
      arrow(c,X(r.re),Y(r.im),qx,qy,6);
      if(state.showAngles){const angle=Math.atan2(Math.sin(t)-r.im,Math.cos(t)-r.re);c.lineWidth=1;line(c,X(r.re),Y(r.im),X(r.re)+23,Y(r.im));c.beginPath();c.arc(X(r.re),Y(r.im),18,0,-angle,angle>0);c.stroke();}
    }
    c.globalAlpha=1;
  }
  for(const r of spectrum.model.all){
    const g=state.roots.find(g=>g.id===r.id),x=X(r.re),y=Y(r.im),cancelled=spectrum.model.cancelled.has(r.key);
    c.strokeStyle=colour(g);c.lineWidth=2.3;c.globalAlpha=cancelled?.45:1;
    if(state.selected===g.id&&!geometry){c.fillStyle=colour(g)+'18';c.beginPath();c.arc(x,y,12,0,TAU);c.fill();}
    if(r.kind==='zero'){c.fillStyle='white';c.beginPath();c.arc(x,y,6.5,0,TAU);c.fill();c.stroke();}
    else {line(c,x-5,y-5,x+5,y+5);line(c,x+5,y-5,x-5,y+5);}
    if(r.im>=0){c.font='12px system-ui';c.fillStyle=colour(g);c.textAlign='left';c.fillText(`${g.kind==='pole'?'P':'Z'}${g.id}${g.form==='pair'&&g.im===0?' ×2':''}`,x+10,y-11);}
    c.globalAlpha=1;
  }
  if(geometry){
    c.fillStyle=colours.total;c.strokeStyle='white';c.lineWidth=2;c.beginPath();c.arc(qx,qy,5.5,0,TAU);c.fill();c.stroke();
    c.font='13px system-ui';c.fillStyle=colours.total;c.textAlign=qx>w*.65?'right':'left';c.fillText('z = eʲᶿ',qx+(qx>w*.65?-10:10),qy-14);
  }
  c.restore();c.font='12px system-ui';c.fillStyle=colours.text;c.textAlign='center';
  for(let t=Math.ceil(-state.range/step)*step;t<=state.range+step*.01;t+=step){if(Math.abs(t)>1e-10)c.fillText(fmt(t,2),X(t),Math.min(m.bottom,oy+16));}
  c.textAlign='right';for(let t=Math.ceil(-state.range/step)*step;t<=state.range+step*.01;t+=step)if(Math.abs(t)>1e-10)c.fillText(fmt(t,2),Math.max(24,ox-7),Y(t));
  c.textAlign='left';c.fillText('0',ox+5,oy+14);
  c.fillStyle='#4e6a7b';c.textAlign='center';
  if(state.range>1.05){c.fillText('DC',X(1),oy+31);c.fillText('Nyquist',X(-1),oy+31);}
}

function graphSeries(key){
  const f=v=>key==='phase'?(state.wrapped&&Number.isFinite(v.phase)?wrap(v.phase):v.phase):state.magUnit==='db'?v.db:v.linear;
  const series=[{data:spectrum.data.map(f),colour:colours.total,total:true}];
  if(state.contributions!=='none'){
    for(const g of shownContributions())series.push({data:g.data.map(f),colour:colour(g),group:g});
    if(state.contributions==='all')series.push({data:spectrum.data.map(()=>key==='phase'?(state.wrapped?wrap(spectrum.gainPhase):spectrum.gainPhase):state.magUnit==='db'?spectrum.gainDb:Math.abs(spectrum.gain)),colour:colours.gain});
  }
  return {series,f};
}
function graphBounds(series,key){
  const values=series.flatMap(s=>s.data).filter(Number.isFinite),db=key==='magnitude'&&state.magUnit==='db';
  let lo=values.length?Math.min(...values):db?-20:key==='phase'?-180:0,hi=values.length?Math.max(...values):db?20:key==='phase'?180:1;
  if(db){lo=Math.max(-160,lo);hi=Math.min(160,hi);}
  if(key==='magnitude'&&state.magUnit==='linear'){lo=0;hi=Math.min(hi,1000);}
  if(hi-lo<1e-8){const margin=db?10:key==='phase'?45:Math.max(1,Math.abs(hi)*.15);lo-=margin;hi+=margin;if(key==='magnitude'&&!db)lo=0;}
  const pad=(hi-lo)*.07,step=db?20*Math.max(1,Math.ceil((hi-lo)/100)):key==='phase'?45*Math.max(1,Math.ceil((hi-lo)/225)):niceStep((hi-lo)*1.15,4);
  lo=Math.floor((lo-(key==='magnitude'&&!db?0:pad))/step)*step;hi=Math.ceil((hi+pad)/step)*step;
  if(lo===hi)hi=lo+step;
  return {lo,hi,step};
}
function frequencyTick(t){if(state.unit==='radians'){const q=t/Math.PI;return Math.abs(q)<1e-9?'0':Math.abs(q-1)<1e-9?'π':Math.abs(q+1)<1e-9?'−π':`${fmt(q,2)}π`;}return fmt(coordinateFromTheta(t),3);}
function drawGraph(id,key,progressive){
  const v=setupCanvas(id);if(!v)return;const {c,w,h}=v,{series,f}=graphSeries(key),bounds=graphBounds(series,key);
  const box={x:w<330?45:51,y:10,w:w-(w<330?57:64),h:h-51},X=i=>box.x+i/1000*box.w,Y=y=>box.y+(bounds.hi-y)/(bounds.hi-bounds.lo)*box.h;
  c.font='12px system-ui';c.fillStyle=colours.text;c.lineWidth=1;
  for(let t=bounds.lo,n=0;t<=bounds.hi+bounds.step*.01&&n<20;t+=bounds.step,n++){c.strokeStyle=Math.abs(t)<1e-9?'#b9c8d3':colours.grid;line(c,box.x,Y(t),box.x+box.w,Y(t));c.textAlign='right';c.fillText(fmt(t,2),box.x-7,Y(t));}
  const [a,b]=limits(),ticks=w<340?2:4;
  for(let j=0;j<=ticks;j++){const x=X(j*1000/ticks),t=a+(b-a)*j/ticks;c.strokeStyle=colours.grid;line(c,x,box.y,x,box.y+box.h);c.textAlign='center';c.fillText(frequencyTick(t),x,box.y+box.h+15);}
  c.textAlign='right';c.fillText(state.unit==='hz'?'f (Hz)':state.unit==='normalised'?'f / fₛ (cycles/sample)':'ω (rad/sample)',box.x+box.w,h-7);
  c.save();c.beginPath();c.rect(box.x,box.y,box.w,box.h);c.clip();
  const stop=progressive?Math.floor(state.position):1000;
  for(const s of [...series].reverse()){
    c.strokeStyle=s.colour;c.lineWidth=s.total?2.6:1.7;c.setLineDash(s.total?[]:[5,3]);c.beginPath();let open=false,previous=0;
    for(let i=0;i<=stop;i++){const val=s.data[i];if(!Number.isFinite(val)||key==='phase'&&state.wrapped&&open&&Math.abs(val-previous)>180){open=false;if(!Number.isFinite(val))continue;}
      if(open)c.lineTo(X(i),Y(val));else{c.moveTo(X(i),Y(val));open=true;}previous=val;
    }
    if(progressive&&state.position>stop){const current=s.total?f(currentValue()):s.group?f(currentValue(s.group)):s.data[stop];if(Number.isFinite(current)&&open)c.lineTo(X(state.position),Y(current));}
    c.stroke();
  }
  c.setLineDash([3,4]);c.strokeStyle='#9eb1bf';c.lineWidth=1;line(c,X(state.position),box.y,X(state.position),box.y+box.h);c.setLineDash([]);
  const val=f(currentValue());c.fillStyle=colours.total;
  if(Number.isFinite(val)){c.beginPath();c.arc(X(state.position),Y(val),4,0,TAU);c.fill();}
  else if(!Number.isNaN(val)){const yy=val<0?box.y+box.h-3:box.y+3,dir=val<0?-1:1;c.beginPath();c.moveTo(X(state.position),yy);c.lineTo(X(state.position)-5,yy+dir*8);c.lineTo(X(state.position)+5,yy+dir*8);c.closePath();c.fill();}
  c.restore();
}

function updateFrequencyReadouts(){
  const t=theta(),value=currentValue(),phase=state.wrapped&&Number.isFinite(value.phase)?wrap(value.phase):value.phase;
  $('sweep').value=state.position;$('sweep').setAttribute('aria-valuetext',frequencyLabel(t,true));
  $('frequency-readout').textContent=frequencyLabel(t,true);
  setInput('probe-frequency',Number(coordinateFromTheta(t).toPrecision(8)));
  $('magnitude-readout').textContent=state.magUnit==='db'?`${fmt(value.db,2)} dB`:`${fmt(value.linear,4)}`;
  $('phase-readout').textContent=phaseText(phase);
  $('plot-readout').textContent=`${frequencyLabel(t,true)} · |H| = ${fmt(value.linear,5)} · ${fmt(value.db,2)} dB · phase ${phaseText(phase)}`;
  return {value,phase};
}
function updateGeometryTable(value,phase){
  const t=theta(),x=Math.cos(t),y=Math.sin(t),zeros=[],poles=[],rows=[];
  const gain=spectrum.gain;
  rows.push(`<tr><td>${spectrum.normalised?'Kₙ':'K'}</td><td>${fmt(Math.abs(gain),4)}</td><td>${fmt(spectrum.gainDb,2)}</td><td>${fmt(state.wrapped?wrap(spectrum.gainPhase):spectrum.gainPhase,2)}</td></tr>`);
  for(const g of spectrum.contributions){
    const rawDistances=g.roots.map(r=>Math.hypot(x-r.re,y-r.im));
    const distances=spectrum.normalised?rawDistances.map((d,i)=>d/Math.hypot(1-g.roots[i].re,g.roots[i].im)):rawDistances;
    const v=currentValue(g),p=state.wrapped&&Number.isFinite(v.phase)?wrap(v.phase):v.phase;
    rows.push(`<tr${g.id===state.selected?' class="selected"':''}><td style="color:${colour(g)}">${g.kind==='pole'?'× P':'○ Z'}${g.id}${g.form==='pair'?' (pair)':''}${g.roots.length?'':' · cancelled'}</td><td>${distances.map(d=>fmt(d,4)).join(' × ')||'1'}</td><td>${fmt(v.db,2)}</td><td>${fmt(p,2)}</td></tr>`);
    (g.kind==='pole'?poles:zeros).push(...distances);
  }
  rows.push(`<tr><th>Total H</th><th>${fmt(value.linear,5)}</th><th>${fmt(value.db,2)}</th><th>${fmt(phase,2)}</th></tr>`);
  $('contribution-rows').innerHTML=rows.join('');
  $('distance-numbers').textContent=`= ${fmt(Math.abs(gain),4)} × (${zeros.map(d=>fmt(d,4)).join(' × ')||'1'}) / (${poles.map(d=>fmt(d,4)).join(' × ')||'1'})`;
  $('geometry-values').textContent=`Magnitude ${fmt(value.linear,5)} (${fmt(value.db,2)} dB) · phase ${phaseText(phase)}`;
}

function equationTerms(coefficients,variable,offset=0){
  const terms=[];
  coefficients.forEach((a,i)=>{if(Math.abs(a)<1e-10)return;const n=i+offset,symbol=`${variable}[n${n?`-${n}`:''}]`,mag=Math.abs(a),s=terms.length?(a<0?'-':'+'):(a<0?'-':'');terms.push(`${s}${Math.abs(mag-1)<1e-10?'':texnum(mag)}${symbol}`);});
  return terms.join('')||'0';
}
function getTimeResult(){const key=JSON.stringify([state.roots,state.gain,state.samples,state.input,state.amplitude,state.sineFrequency,state.fs]);if(key!==timeKey){timeResult=simulate(state.roots,state.gain,{count:state.samples,type:state.input,amplitude:state.amplitude,frequency:state.sineFrequency,fs:state.fs});timeKey=key;}return timeResult;}
function renderTimeText(){
  const r=getTimeResult();
  math($('difference-equation'),r.causal?`${equationTerms(r.a,'y')}=${equationTerms(r.b,'x',r.delay)}`:'\\text{No causal realisation: more zeros than poles.}');
  const amp=texnum(state.amplitude);
  math($('input-equation'),`x[n]=${state.input==='impulse'?`${amp}\\delta[n]`:state.input==='step'?`${amp}u[n]`:state.input==='ramp'?`${amp}n\\,u[n]`:`${amp}\\sin\\!\\left(2\\pi\\,\\frac{${texnum(state.sineFrequency)}}{${texnum(state.fs)}}n\\right)u[n]`}`);
  $('time-empty').hidden=!r.invalid;$('time-empty').textContent=r.invalid||'';
  let status=r.invalid||`Zero initial conditions · ${state.samples} samples.${r.delay>0?` The first possible nonzero output is at n=${r.delay}.`:''}`;
  if(!r.invalid){status+=r.model.stable?' All uncancelled poles lie inside the unit circle.':r.model.boundary?' A unit-circle pole prevents energy-bounded stability.':' A pole outside the unit circle permits an exponentially growing response.';
    if(state.input==='sine'&&r.model.stable)status+=' After the transient, output amplitude and phase agree with the unit-circle frequency response.';
    if(r.overflow)status+=' Numerical growth exceeded the displayed range; later samples are omitted.';
  }
  $('time-status').textContent=status;$('time-status').classList.toggle('warn',!!r.invalid||!r.model.stable||r.overflow);
}
let timePlotBox=null;
function drawTime(){
  const v=setupCanvas('time-response');if(!v)return;const {c,w,h}=v,r=getTimeResult();
  const box={x:58,y:17,w:w-75,h:h-58},X=n=>box.x+n/(state.samples-1)*box.w;
  let lo=state.timeMin,hi=state.timeMax;
  if(state.timeAuto){const values=[0,...r.y,...(state.showInput?r.x:[])].filter(Number.isFinite);lo=Math.min(...values);hi=Math.max(...values);if(hi-lo<1e-10){lo-=1;hi+=1;}const margin=(hi-lo)*.12;lo-=margin;hi+=margin;}
  const step=niceStep(hi-lo,5);if(state.timeAuto){lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step;setInput('time-min',Number(lo.toPrecision(6)));setInput('time-max',Number(hi.toPrecision(6)));}
  const Y=a=>box.y+(hi-a)/(hi-lo)*box.h;
  c.font='12px system-ui';c.fillStyle=colours.text;
  for(let a=Math.ceil(lo/step)*step,n=0;a<=hi+step*.01&&n<20;a+=step,n++){c.strokeStyle=Math.abs(a)<1e-10?'#a8bac8':colours.grid;c.lineWidth=1;line(c,box.x,Y(a),box.x+box.w,Y(a));c.textAlign='right';c.fillText(fmt(a,3),box.x-7,Y(a));}
  const xstep=Math.max(1,Math.ceil((state.samples-1)/7/4)*4);
  for(let n=0;n<state.samples;n+=xstep){c.strokeStyle=colours.grid;line(c,X(n),box.y,X(n),box.y+box.h);c.textAlign='center';c.fillText(String(n),X(n),box.y+box.h+16);}
  c.textAlign='right';c.fillText('Sample index n',box.x+box.w,h-7);
  c.save();c.beginPath();c.rect(box.x-3,box.y,box.w+6,box.h);c.clip();
  function stems(values,colour,shift){c.strokeStyle=colour;c.fillStyle=colour;c.lineWidth=1.5;values.forEach((a,n)=>{const x=X(n)+shift,y=Y(a);line(c,x,Y(0),x,y);c.beginPath();c.arc(x,y,state.samples>100?2:3.2,0,TAU);c.fill();});}
  if(!r.invalid){if(state.showInput)stems(r.x,colours.blue,state.samples<100?-2:0);stems(r.y,colours.total,state.showInput&&state.samples<100?2:0);}
  c.restore();timePlotBox={...box,X,Y,lo,hi};
  $('time-readout').textContent=r.invalid?'Causal response unavailable.':`n = 0 · x[0] = ${fmt(r.x[0])} · y[0] = ${fmt(r.y[0])}`;
}

function paint(){
  if(!spectrum)return;
  drawPlane('plane');
  const {value,phase}=updateFrequencyReadouts();
  if(state.tab==='geometry'){drawPlane('geometry-plane',true);drawGraph('geometry-magnitude','magnitude',true);drawGraph('geometry-phase','phase',true);updateGeometryTable(value,phase);}
  else if(state.tab==='frequency'){drawGraph('frequency-magnitude','magnitude',false);drawGraph('frequency-phase','phase',false);}
  else drawTime();
}
function render(){updateSpectrum();renderFormula();renderRoots();renderROC();renderControls();if(state.tab==='time')renderTimeText();paint();}

function addRoot(re=0,im=0){
  if(state.roots.length>=16){toast('This explorer supports up to 16 root factors.');return;}
  edit(()=>{const id=state.nextId++;state.roots.push({id,kind:state.mode==='zero'?'zero':'pole',form:state.form,re:clamp(re,-10,10),im:state.form==='pair'?Math.abs(im):0});state.selected=id;state.mode='move';});
}
function removeRoot(id){edit(()=>{state.roots=state.roots.filter(g=>g.id!==id);if(state.selected===id)state.selected=state.roots.at(-1)?.id??null;});}
function eventPoint(event,el){const r=el.getBoundingClientRect();return {x:event.clientX-r.left,y:event.clientY-r.top,w:r.width,h:r.height};}
function hitRoot(p){const m=planeMetrics(p.w,p.h);let best=null,dist=17;for(const r of expand(state.roots)){const d=Math.hypot(m.X(r.re)-p.x,m.Y(r.im)-p.y);if(d<dist){best=r;dist=d;}}return best;}
function rootCoordinates(p){const m=planeMetrics(p.w,p.h);let re=clamp((p.x-m.ox)/m.k,-10,10),im=clamp((m.oy-p.y)/m.k,-10,10);if(state.snap){re=Math.round(re*20)/20;im=Math.round(im*20)/20;}return {re,im};}
function setPosition(position){state.position=clamp(position,0,1000);paint();}

$('plane').addEventListener('pointerdown',e=>{
  const p=eventPoint(e,$('plane')),hit=hitRoot(p);
  if(state.mode==='erase'){if(hit)removeRoot(hit.id);return;}
  if(state.mode==='pole'||state.mode==='zero'){const point=rootCoordinates(p);addRoot(point.re,point.im);return;}
  if(hit){pause(false);remember();state.selected=hit.id;drag={id:hit.id,sign:hit.im<0?-1:1};$('plane').setPointerCapture(e.pointerId);render();}
});
$('plane').addEventListener('pointermove',e=>{if(!drag)return;const g=selected();if(!g)return;const q=rootCoordinates(eventPoint(e,$('plane')));g.re=q.re;g.im=g.form==='pair'?Math.abs(q.im):0;state.preset='custom';maintainDC();scheduleRender();});
function endDrag(){if(drag){drag=null;render();saveURL();}}
$('plane').addEventListener('pointerup',endDrag);$('plane').addEventListener('pointercancel',endDrag);
$('plane').addEventListener('wheel',e=>{e.preventDefault();state.range=clamp(state.range*(e.deltaY>0?1.15:1/1.15),.35,12);renderControls();paint();},{passive:false});
$$('[data-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;renderControls();});
$('root-form').onchange=e=>{state.form=e.target.value;};$('snap').onchange=e=>{state.snap=e.target.checked;};
$('add-root').onclick=()=>addRoot(0,state.form==='pair'?.4:0);
$('remove-selected').onclick=()=>{if(selected())removeRoot(state.selected);};
$('coordinate-mode').onchange=e=>{state.coordinateMode=e.target.value;renderRoots();};
function coordinateEdit(){
  const g=selected();if(!g)return;const a=Number($('coordinate-a').value),b=Number($('coordinate-b').value);
  if(!Number.isFinite(a)||!Number.isFinite(b)){renderRoots();return;}
  edit(()=>{if(state.coordinateMode==='polar'){const radius=clamp(a,0,10),angle=g.form==='real'?(g.re<0?Math.PI:0):clamp(b,0,180)*Math.PI/180;g.re=radius*Math.cos(angle);g.im=g.form==='real'?0:radius*Math.sin(angle);}else{g.re=clamp(a,-10,10);g.im=g.form==='real'?0:clamp(b,0,10);}});
}
$('coordinate-a').onchange=coordinateEdit;$('coordinate-b').onchange=coordinateEdit;
$('gain').onchange=e=>{const value=Number(e.target.value);if(Number.isFinite(value)&&Math.abs(value)<=1e8)edit(()=>{state.gain=value;state.lock=false;},{lock:false});else renderFormula();};
$('dc-lock').onchange=e=>{const value=dcReal(state.roots,state.gain);edit(()=>{state.lock=e.target.checked;state.dcTarget=value;state.lockPaused=false;},{preserveExample:true,lock:false});};
$('preset').onchange=e=>{if(e.target.value)applyPreset(e.target.value);};
$('undo').onclick=()=>{if(!undoStack.length)return;pause(false);redoStack.push(clone(state));state=undoStack.pop();render();saveURL();};
$('redo').onclick=()=>{if(!redoStack.length)return;pause(false);undoStack.push(clone(state));state=redoStack.pop();render();saveURL();};
$('zoom-in').onclick=()=>{state.range=clamp(state.range/1.25,.35,12);renderControls();paint();};
$('zoom-out').onclick=()=>{state.range=clamp(state.range*1.25,.35,12);renderControls();paint();};
$('fit-plane').onclick=()=>{state.range=Math.max(1.35,...state.roots.map(g=>magnitude(g)*1.2));renderControls();paint();};
$('show-roc').onchange=e=>{state.showROC=e.target.checked;paint();saveURL();};
$('show-angles').onchange=e=>{state.showAngles=e.target.checked;paint();saveURL();};
$$('[data-tab]').forEach(b=>b.onclick=()=>{pause(false);state.tab=b.dataset.tab;render();saveURL();});
document.querySelector('.tabs').addEventListener('keydown',e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;e.preventDefault();const tabs=$$('[data-tab]'),at=tabs.indexOf(document.activeElement),i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(at+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[i].click();tabs[i].focus();});
$('sampling-frequency').onchange=e=>{const fs=Number(e.target.value);if(Number.isFinite(fs)&&fs>0&&fs<1e9){state.fs=fs;render();saveURL();}else renderControls();};
$('frequency-unit').onchange=e=>{state.unit=e.target.value;render();saveURL();};
$('frequency-range').onchange=e=>{pause(false);state.interval=e.target.value;state.position=state.interval==='full'?500:0;render();saveURL();};
$('contributions').onchange=e=>{state.contributions=e.target.value;render();saveURL();};
$('normalise').onchange=e=>{state.normalise=e.target.checked;render();saveURL();};
$('magnitude-unit').onchange=e=>{state.magUnit=e.target.value;render();saveURL();};
$('wrapped').onchange=e=>{state.wrapped=e.target.checked;paint();saveURL();};
$('sweep').oninput=e=>{pause(false);setPosition(Number(e.target.value));};$('sweep').onchange=saveURL;
$('probe-frequency').onchange=e=>{const v=Number(e.target.value);if(!Number.isFinite(v))return;pause(false);const [a,b]=limits();setPosition((thetaFromCoordinate(v)-a)/(b-a)*1000);saveURL();};
$('probe-angle').onclick=()=>{const g=selected();if(!g)return;pause(false);const t=Math.atan2(g.form==='pair'?g.im:0,g.re),[a,b]=limits();setPosition((t-a)/(b-a)*1000);saveURL();};
$('restart').onclick=()=>{pause(false);setPosition(0);saveURL();};
$('complete').onclick=()=>{pause(false);setPosition(1000);saveURL();};
$('speed').onchange=e=>{state.speed=Number(e.target.value);};$('loop').onchange=e=>{state.loop=e.target.checked;};
function tick(now){if(!playing)return;if(!lastFrame)lastFrame=now;const dt=Math.min(100,now-lastFrame);lastFrame=now;let next=state.position+dt*state.speed/14;if(next>=1000){if(state.loop)next%=1000;else{setPosition(1000);pause();return;}}setPosition(next);raf=requestAnimationFrame(tick);}
$('play').onclick=()=>{if(playing){pause();return;}if(state.position>=1000)state.position=0;playing=true;lastFrame=0;$('play').textContent='Pause';raf=requestAnimationFrame(tick);};
for(const id of ['frequency-magnitude','frequency-phase','geometry-magnitude','geometry-phase']){
  $(id).addEventListener('pointerdown',e=>{e.preventDefault();pause(false);$(id).setPointerCapture(e.pointerId);const p=eventPoint(e,$(id)),left=p.w<330?45:51;setPosition((p.x-left)/(p.w-(p.w<330?57:64))*1000);});
  $(id).addEventListener('pointermove',e=>{if(e.buttons!==1)return;const p=eventPoint(e,$(id)),left=p.w<330?45:51;setPosition((p.x-left)/(p.w-(p.w<330?57:64))*1000);});
  $(id).addEventListener('pointerup',saveURL);
}
for(const [id,key,type] of [['input-type','input','string'],['input-amplitude','amplitude','number'],['sine-frequency','sineFrequency','number'],['samples','samples','count'],['show-input','showInput','boolean'],['time-auto','timeAuto','boolean']]){
  $(id).onchange=e=>{let value=type==='boolean'?e.target.checked:type==='string'?e.target.value:Number(e.target.value);if(type==='count')value=clamp(Math.round(value),8,256);if(type!=='string'&&type!=='boolean'&&!Number.isFinite(value)){renderControls();return;}state[key]=value;render();saveURL();};
}
for(const [id,key] of [['time-min','timeMin'],['time-max','timeMax']])$(id).onchange=e=>{const val=Number(e.target.value);if(Number.isFinite(val)&&(key==='timeMin'?val<state.timeMax:val>state.timeMin)){state[key]=val;paint();saveURL();}else renderControls();};
$('time-response').onpointermove=e=>{if(!timePlotBox)return;const p=eventPoint(e,$('time-response')),n=clamp(Math.round((p.x-timePlotBox.x)/timePlotBox.w*(state.samples-1)),0,state.samples-1),r=getTimeResult();if(!r.invalid)$('time-readout').textContent=`n = ${n} · x[n] = ${fmt(r.x[n],6)} · y[n] = ${fmt(r.y[n]??NaN,6)}`;};
$('clear-roots').onclick=()=>applyPreset('empty');
$('copy-link').onclick=async()=>{saveURL();try{await navigator.clipboard.writeText(location.href);toast('Link copied with this system and view.');}catch{toast('The address bar contains the link with this system and view.');}};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Full screen is unavailable in this view.');}};
document.addEventListener('fullscreenchange',()=>{$('fullscreen').textContent=document.fullscreenElement?'Exit full screen':'Full screen';requestAnimationFrame(paint);});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
document.addEventListener('keydown',e=>{
  if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();}
  else if(e.key==='Escape'){state.mode='move';renderControls();}
  else if((e.key==='Delete'||e.key==='Backspace')&&selected()){e.preventDefault();removeRoot(state.selected);}
  else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&document.activeElement===$('plane')&&selected()){
    e.preventDefault();const g=selected(),delta=e.shiftKey?.1:.01;edit(()=>{if(e.key==='ArrowLeft')g.re=clamp(g.re-delta,-10,10);if(e.key==='ArrowRight')g.re=clamp(g.re+delta,-10,10);if(g.form==='pair'&&e.key==='ArrowUp')g.im=clamp(g.im+delta,0,10);if(g.form==='pair'&&e.key==='ArrowDown')g.im=clamp(g.im-delta,0,10);});
  }
});
window.addEventListener('resize',()=>requestAnimationFrame(paint));
window.addEventListener('hashchange',()=>{pause(false);restoreHash();render();});
restoreHash();
$$('[data-tex]').forEach(el=>math(el,el.dataset.tex));
render();
