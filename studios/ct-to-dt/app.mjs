import {TAU,C,abs,sub,cexp,scale,phase,wrap,finite,makePlant,frequencyCT,frequencyDT,stepCT,stepDT,discretize,METHODS,PRESETS,clamp} from './numerics.mjs?v=9f44393422ba';
import {COLOURS,fmt,niceStep,lineChart,plane,xFromPointer} from './charts.mjs?v=d9764fd50830';

const $=id=>document.getElementById(id),$$=s=>[...document.querySelectorAll(s)];
const initial=PRESETS.second;
let state={preset:'second',num:[...initial.num],den:[...initial.den],T:initial.T,methods:['zoh','tustin','matched'],focus:'zoh',tab:'step',prewarp:1,fitOrder:0,alpha:.5,duration:5,ymin:-.2,ymax:1.6,errorLimit:.3,stepStyle:'samples',fmin:.02,fmax:8,xLog:true,magScale:'db',wrapped:false,probe:1,warped:false,magMin:-60,magMax:20,linearMax:2,phaseMin:-225,phaseMax:45,sRange:8.5,zRange:1.5,showZeros:false,mapGrid:true,region:true,sweepMin:.02,sweepMax:.8,loop:false};
let plant,models=new Map(),failures=new Map(),plantKey='',modelKey='',ctDataKey='',ctData=[],stepKey='',stepData=new Map(),sampleReference=[],frequencyKey='',frequencyData=[],frequencyModels=new Map();
let playing=false,raf=0,last=0,toastTimer=0,methodSignature='',matlabText='';
const textNumber=(x,d=5)=>fmt(x,d).replace('−','-').replace(/([\d.]+)e([−+\-]?\d+)/,(_,a,b)=>`${a}\\times10^{${b.replace('−','-')}}`);
function tex(el,s){try{window.katex.render(s,el,{throwOnError:false,output:'mathml',strict:false});}catch{el.textContent=s;}}
function input(id,value){if(document.activeElement!==$(id))$(id).value=String(value);}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400);}
function complex(z,d=4){if(!finite(z))return 'undefined';if(Math.abs(z.im)<1e-8)return fmt(z.re,d);return `${Math.abs(z.re)<1e-9?'':fmt(z.re,d)}${z.im<0?' − ':Math.abs(z.re)<1e-9?'':' + '}j${fmt(Math.abs(z.im),d)}`.trim();}
function polyTex(a,variable='s',inverse=false){
  const norm=Math.max(...a.map(Math.abs),1e-300),terms=[];
  a.forEach((v,i)=>{if(Math.abs(v)<norm*1e-9)return;const power=inverse?-i:a.length-1-i,coefficient=Math.abs(v),symbol=power===0?'':power===1?variable:`${variable}^{${power}}`,number=symbol&&Math.abs(coefficient-1)<1e-9?'':textNumber(coefficient);terms.push(`${v<0?'-':terms.length?'+':''}${number}${symbol}`);});
  return terms.join('')||'0';
}
function ratioTex(num,den,variable='s',inverse=false){const n=polyTex(num,variable,inverse),d=polyTex(den,variable,inverse);return d==='1'?n:`\\frac{${n}}{${d}}`;}
function options(){return {prewarp:state.prewarp,fitOrder:state.fitOrder,alpha:state.alpha};}
function compute(){
  const pk=JSON.stringify([state.num,state.den]);
  if(pk!==plantKey){plant=makePlant(state.num,state.den);plantKey=pk;}
  const mk=JSON.stringify([pk,state.T,state.methods,options()]);
  if(mk!==modelKey){models=new Map();failures=new Map();for(const id of state.methods){try{models.set(id,discretize(plant,state.T,id,options()));}catch(e){failures.set(id,e.message);}}modelKey=mk;}
  if(!state.methods.includes(state.focus))state.focus=state.methods[0]||'zoh';
}
function getCT(){const key=JSON.stringify([plantKey,state.duration]);if(key!==ctDataKey){ctData=stepCT(plant,state.duration,800);ctDataKey=key;}return ctData;}
function getSteps(){
  const key=JSON.stringify([modelKey,state.duration]);if(key!==stepKey){const count=Math.min(12000,Math.floor(state.duration/state.T+1e-9)+1);stepData=new Map([...models].map(([id,d])=>[id,stepDT(d,count)]));sampleReference=stepDT(discretize(plant,state.T,'zoh'),count);stepKey=key;}
  return stepData;
}
function readings(h){const mag=abs(h);return {mag,db:mag===0?-Infinity:20*Math.log10(mag),phase:mag>1e-14&&finite(h)?phase(h):NaN};}
function responseSeries(evaluate,frequencies){
  let previous=null,offset=0;
  return frequencies.map(f=>{const h=evaluate(f),v=readings(h);if(Number.isFinite(v.phase)){if(previous!==null){if(v.phase-previous>180)offset-=360;else if(v.phase-previous< -180)offset+=360;}previous=v.phase;v.phase+=offset;}return {f,h,...v};});
}
function getFrequencies(){
  const key=JSON.stringify([modelKey,state.fmin,state.fmax,state.xLog]);if(key!==frequencyKey){const f=Array.from({length:601},(_,i)=>state.xLog?state.fmin*(state.fmax/state.fmin)**(i/600):state.fmin+(state.fmax-state.fmin)*i/600);frequencyData=responseSeries(x=>frequencyCT(plant,x),f);frequencyModels=new Map([...models].map(([id,d])=>[id,responseSeries(x=>x<=1/(2*state.T)*(1+1e-10)?frequencyDT(d,x):C(NaN,NaN),f)]));frequencyKey=key;}
}
function ctStable(){return plant.poles.every(p=>p.re< -1e-9);}
function ctBoundary(){return !plant.poles.some(p=>p.re>1e-9)&&plant.poles.some(p=>Math.abs(p.re)<1e-9);}
function stabilityText(d){return d.stable?'Stable':d.radius>1+1e-9?'Unstable':'Unit-circle pole';}
function dcValue(num,den,inverse=false){const a=inverse?num.reduce((s,v)=>s+v,0):num.at(-1),b=inverse?den.reduce((s,v)=>s+v,0):den.at(-1);return Math.abs(b)<1e-11*Math.max(1,...den.map(Math.abs))?'DC pole':fmt(a/b,5);}

function restore(){
  try{const params=new URLSearchParams(location.hash.slice(1)),raw=params.get('state');if(!raw)return false;const s=JSON.parse(raw);
    if(!Array.isArray(s.num)||!Array.isArray(s.den)||s.num.length>5||s.den.length>5||![...s.num,...s.den].every(x=>Number.isFinite(x)&&Math.abs(x)<1e9))return false;
    makePlant(s.num,s.den);state.num=s.num;state.den=s.den;
    if(Number.isFinite(s.T)&&s.T>=.002&&s.T<=5)state.T=s.T;
    if(Array.isArray(s.methods)&&s.methods.length&&s.methods.every(x=>METHODS[x]))state.methods=[...new Set(s.methods)];
    if(METHODS[s.focus])state.focus=s.focus;if(['step','frequency','poles'].includes(s.tab))state.tab=s.tab;
    if(PRESETS[s.preset]||s.preset==='custom')state.preset=s.preset;
    for(const key of ['prewarp','alpha','duration','ymin','ymax','errorLimit','fmin','fmax','probe','magMin','magMax','linearMax','phaseMin','phaseMax','sRange','zRange','sweepMin','sweepMax'])if(Number.isFinite(s[key])&&Math.abs(s[key])<1e8)state[key]=s[key];
    state.alpha=clamp(state.alpha,0,1);state.prewarp=Math.max(1e-6,state.prewarp);state.duration=clamp(state.duration,.1,60);
    if(state.ymax<=state.ymin){state.ymin=-.2;state.ymax=1.6;}state.errorLimit=Math.max(.001,state.errorLimit);
    if(state.fmin<=0||state.fmax<=state.fmin){state.fmin=.02;state.fmax=8;}
    if(state.magMax<=state.magMin){state.magMin=-60;state.magMax=20;}state.linearMax=Math.max(.1,state.linearMax);
    if(state.phaseMax<=state.phaseMin){state.phaseMin=-225;state.phaseMax=45;}
    state.sRange=clamp(state.sRange,.1,1e4);state.zRange=clamp(state.zRange,.25,20);
    if(state.sweepMin<.002||state.sweepMax>5||state.sweepMax<=state.sweepMin){state.sweepMin=.02;state.sweepMax=.8;}
    if(Number.isInteger(s.fitOrder))state.fitOrder=clamp(s.fitOrder,0,4);
    for(const key of ['xLog','wrapped','warped','showZeros','mapGrid','region','loop'])if(typeof s[key]==='boolean')state[key]=s[key];
    if(['samples','stairs'].includes(s.stepStyle))state.stepStyle=s.stepStyle;
    if(['db','linear'].includes(s.magScale))state.magScale=s.magScale;
    return true;
  }catch{return false;}
}
function save(){try{history.replaceState(null,'',`#${new URLSearchParams({state:JSON.stringify(state)})}`);}catch{}}
function stop(persist=true){playing=false;cancelAnimationFrame(raf);raf=0;last=0;$('animate').textContent='Animate Tₛ';if(persist)save();}
function usePreset(id){stop(false);if(id==='custom'){$('coefficient-editor').open=true;state.preset='custom';syncControls();return;}const p=PRESETS[id];state.preset=id;state.num=[...p.num];state.den=[...p.den];state.T=p.T;state.duration=p.horizon;state.fmax=p.frequencyMax;state.fmin=Math.min(.02,p.frequencyMax/200);state.prewarp=p.prewarp;state.probe=p.prewarp;compute();fitViews();render();save();}
function fitStep(){
  getCT();getSteps();let lo=0,hi=0;for(const values of [ctData,...stepData.values()])for(const v of values)if(Number.isFinite(v.y)){lo=Math.min(lo,v.y);hi=Math.max(hi,v.y);}if(hi-lo<1e-9){lo-=1;hi+=1;}
  const pad=(hi-lo)*.12,step=niceStep(hi-lo,5);state.ymin=Math.floor((lo-pad)/step)*step;state.ymax=Math.ceil((hi+pad)/step)*step;
  let error=0;for(const values of stepData.values())values.forEach((v,i)=>{if(sampleReference[i])error=Math.max(error,Math.abs(v.y-sampleReference[i].y));});
  const unit=niceStep(Math.max(.04,error*2.2),4);state.errorLimit=Math.max(.02,Math.ceil(error*1.12/unit)*unit);
}
function fitFrequency(){getFrequencies();const data=[frequencyData,...frequencyModels.values()].flat();const db=data.map(v=>v.db).filter(x=>Number.isFinite(x)&&x> -160&&x<160),ph=data.map(v=>v.phase).filter(Number.isFinite),lin=data.map(v=>v.mag).filter(x=>Number.isFinite(x)&&x<1000);
  if(db.length){state.magMin=Math.floor((Math.min(...db)-4)/20)*20;state.magMax=Math.ceil((Math.max(...db)+4)/20)*20;}
  state.linearMax=Math.max(1,...lin)*1.12;
  if(ph.length){state.phaseMin=Math.floor((Math.min(...ph)-8)/45)*45;state.phaseMax=Math.ceil((Math.max(...ph)+8)/45)*45;if(state.phaseMin===state.phaseMax)state.phaseMax+=45;}
}
function fitPlanes(){state.sRange=Math.max(1,...[...plant.poles,...(state.showZeros?plant.zeros:[])].map(abs))*1.35;state.zRange=Math.max(1.35,...[...models.values()].flatMap(d=>[...d.poles,...(state.showZeros?d.zeros:[])].map(p=>abs(p)*1.18)).filter(v=>v<20));}
function fitViews(){fitStep();fitFrequency();fitPlanes();}

function syncMethods(){
  const signature=JSON.stringify([state.methods,state.focus,[...failures]]);if(signature===methodSignature)return;methodSignature=signature;
  for(const [target,extensions] of [['method-list',false],['extension-list',true]]){
    const root=$(target);root.replaceChildren();
    for(const [id,m] of Object.entries(METHODS).filter(([,m])=>!!m.extension===extensions)){
      const label=document.createElement('label');label.className=`method-row${state.focus===id?' inspecting':''}`;label.style.setProperty('--method-colour',m.colour);label.title=m.summary;
      const check=document.createElement('input');check.type='checkbox';check.checked=state.methods.includes(id);check.setAttribute('aria-label',`Compare ${m.label}`);check.id=`method-${id}`;
      const swatch=document.createElement('i');swatch.className='swatch';swatch.style.borderColor=m.colour;
      const name=document.createElement('span');name.textContent=m.label;label.append(check,swatch,name);
      if(failures.has(id)){const badge=document.createElement('small');badge.className='method-badge';badge.textContent='unavailable';label.append(badge);}
      check.onchange=()=>{stop(false);if(check.checked)state.methods.push(id);else if(state.methods.length>1)state.methods=state.methods.filter(x=>x!==id);else{check.checked=true;toast('Keep at least one method selected.');return;}if(!state.methods.includes(state.focus))state.focus=state.methods[0];compute();render();save();};
      root.append(label);
    }
  }
  const select=$('inspect-method');select.replaceChildren();for(const id of state.methods){const o=document.createElement('option');o.value=id;o.textContent=METHODS[id].label;select.append(o);}select.value=state.focus;
}
function syncControls(){
  const fields=[['preset','preset'],['sample-time','T'],['duration','duration'],['step-style','stepStyle'],['step-min','ymin'],['step-max','ymax'],['frequency-min','fmin'],['frequency-max','fmax'],['magnitude-scale','magScale'],['probe','probe'],['prewarp-frequency','prewarp'],['fit-order','fitOrder'],['alpha','alpha'],['sweep-min','sweepMin'],['sweep-max','sweepMax']];
  for(const [id,key] of fields)input(id,typeof state[key]==='number'?Number(state[key].toPrecision(7)):state[key]);input('frequency-axis',state.xLog?'log':'linear');input('numerator',state.num.join(' '));input('denominator',state.den.join(' '));
  for(const [id,key] of [['loop','loop'],['wrapped-phase','wrapped'],['warped-reference','warped'],['show-zeros','showZeros'],['map-grid','mapGrid'],['stability-region','region']])$(id).checked=state[key];
  $('sample-slider').value=clamp(Math.log(state.T/state.sweepMin)/Math.log(state.sweepMax/state.sweepMin)*1000,0,1000);$('sample-slider').setAttribute('aria-valuetext',`${fmt(state.T,5)} seconds`);
  $('sweep-min-label').textContent=`${fmt(state.sweepMin,4)} s`;$('sweep-max-label').textContent=`${fmt(state.sweepMax,4)} s`;
  $('sample-rate').textContent=`fₛ = ${fmt(1/state.T,3)} Hz`;$('alpha-value').textContent=fmt(state.alpha,2);
  $('example-note').textContent=PRESETS[state.preset]?.note||'Edit the coefficients and compare the resulting discrete equivalents.';
  $$('[data-tab]').forEach(b=>{const active=b.dataset.tab===state.tab;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;$(b.getAttribute('aria-controls')).hidden=!active;});
  const warpable=['tustin','prewarp'].includes(state.focus)||state.focus==='gbt'&&Math.abs(state.alpha-.5)<1e-12;
  $('warped-reference').disabled=!warpable;$('probe-prewarp').disabled=state.prewarp<=0;
  $('warped-reference').checked=state.warped&&warpable;
  $('magnitude-title').textContent=`Magnitude · ${state.magScale==='db'?'dB':'linear'}`;
  syncMethods();
}
function renderSource(){tex($('ct-formula'),`\\textcolor{#d46b16}{H_c}(s)=${ratioTex(plant.num,plant.den)}`);
  $('ct-status').textContent=ctStable()?'CT stable':ctBoundary()?'CT boundary pole':'CT unstable';$('ct-status').className=`badge${ctStable()?'':' warn'}`;
  $('order-label').textContent=`Order ${plant.n}`;
  $('ct-stats').textContent=`DC gain: ${dcValue(plant.num,plant.den)}${plant.cancelled?` · ${plant.cancelled} common factor${plant.cancelled>1?'s':''} cancelled`:''}`;
  $('sampling-stats').textContent=`Tₛ = ${fmt(state.T,5)} s · Nyquist = ${fmt(1/(2*state.T),4)} Hz`;
}
function renderLegend(){
  const legend=$('legend');legend.replaceChildren();const ct=document.createElement('span');ct.className='ct-reference';ct.innerHTML='<i class="line" style="border-color:#d46b16"></i>Continuous Hc';legend.append(ct);
  for(const id of state.methods){if(!models.has(id))continue;const b=document.createElement('button');b.className=id===state.focus?'active':'';const swatch=document.createElement('i');swatch.className='line';swatch.style.borderColor=METHODS[id].colour;b.append(swatch,document.createTextNode(METHODS[id].short));b.onclick=()=>{state.focus=id;render();save();};legend.append(b);}
  const warning=$('availability');warning.hidden=!failures.size;warning.textContent=[...failures].map(([id,message])=>`${METHODS[id].short}: ${message}`).join(' ');
}
function methodFormula(id){
  if(id==='zoh')return 'A_d=e^{AT_s},\\quad B_d=\\int_0^{T_s}e^{A\\tau}B\\,d\\tau';
  if(id==='foh')return 'u(t)=u[n]+\\frac{t-nT_s}{T_s}\\bigl(u[n+1]-u[n]\\bigr)';
  if(id==='impulse')return 'h_d[n]=T_s h_c(nT_s)';
  if(id==='matched')return 'p_d=e^{p_cT_s},\\quad q_d=e^{q_cT_s}';
  if(id==='least')return '\\min_{a,b}\\sum_k\\left|H_d(e^{j2\\pi f_kT_s})-H_c(j2\\pi f_k)\\right|^2';
  if(id==='prewarp')return 's=\\kappa\\frac{z-1}{z+1},\\quad\\kappa=\\frac{2\\pi f_p}{\\tan(\\pi f_pT_s)}';
  const alpha=id==='forward'?0:id==='backward'?1:id==='tustin'?.5:state.alpha;
  if(alpha===0)return 's\\approx\\frac{z-1}{T_s}';if(alpha===1)return 's\\approx\\frac{z-1}{T_s z}';if(alpha===.5)return 's\\approx\\frac{2}{T_s}\\frac{z-1}{z+1}';
  return `s\\approx\\frac{z-1}{T_s\\left(${textNumber(alpha,2)}z+${textNumber(1-alpha,2)}\\right)}`;
}
function renderInspector(){
  const id=state.focus,m=METHODS[id],d=models.get(id);$('inspected-title').textContent=m.label;$('inspected-title').style.color=m.colour;input('inspect-method',id);
  if(d)tex($('dt-formula'),`\\textcolor{${m.colour}}{H_d}(z)=${ratioTex(d.b,d.a,'z',true)}`);else $('dt-formula').textContent=failures.get(id)||'No conversion selected.';
  $('method-explanation').textContent=m.summary;tex($('method-equation'),methodFormula(id));
  let detail=id==='foh'?'A zero-state FOH transfer-function step can have a nonzero first sample. Matching a continuous initial state additionally requires the initial-state map returned by c2d.':id==='matched'?'Extra zeros at −1 account for all but one zero at infinity. The low-frequency gain coefficient is matched, including for integrators.':id==='least'?`Fitted order ${d?d.a.length-1:state.fitOrder||plant.n}. ${d?`Relative RMS complex fit error: ${fmt(d.fitRms*100,4)}% on the internal uniform grid.`:''} MATLAB’s optimizer can give a different fit.`:id==='prewarp'?`Calibration at fₚ = ${fmt(state.prewarp,5)} Hz. MATLAB takes this frequency in rad/s: 2πfₚ = ${fmt(TAU*state.prewarp,5)}.`:id==='impulse'?'Impulse matching does not impose a matching DC gain or a matching step response.':id==='forward'?'The Euler stability disk in the s-plane shrinks as the sampling period increases.':id==='backward'?'A stable discrete approximation can sometimes conceal an unstable continuous-time pole. Always inspect the CT model too.':id==='gbt'?`Generalised bilinear weighting α = ${fmt(state.alpha,2)}. This is an integration comparison from the literature, rather than an additional named c2d method.`:'Use the same physical sampling period for every selected method.';
  if(id==='least'&&d&&d.fitRms===undefined)detail='The continuous model is a static gain; no dynamic frequency fit is needed.';
  if(d&&!d.stable)detail+=` This equivalent has ${d.radius>1+1e-9?'a pole outside the unit circle':'a unit-circle pole'}; its causal system is not energy-bounded stable.`;
  $('method-detail').textContent=detail;
}

function drawStep(){
  getCT();getSteps();const series=[{id:'ct',colour:COLOURS.ct,width:2.8,data:ctData.map(v=>({x:v.t,y:v.y}))}],errors=[];const rows=[];let clipped=false;
  for(const [id,d] of models){const values=stepData.get(id),m=METHODS[id],focus=id===state.focus,errs=values.map((v,i)=>({x:v.t,y:v.y-(sampleReference[i]?.y??0)}));
    series.push({id,colour:m.colour,width:focus?2:1.4,opacity:focus?1:.78,points:true,pointSize:focus?3:2.3,line:state.stepStyle==='stairs',stairs:state.stepStyle==='stairs',data:values.map(v=>({x:v.t,y:v.y}))});
    errors.push({id,colour:m.colour,width:1.4,points:true,pointSize:2,stems:errs.length<150,data:errs,opacity:focus?1:.72});
    const rmse=Math.sqrt(errs.reduce((s,v)=>s+v.y*v.y,0)/Math.max(1,errs.length)),max=Math.max(0,...errs.map(v=>Math.abs(v.y)));
    rows.push(`<tr${focus?' class="selected"':''}><td class="method-cell" style="color:${m.colour}">${m.short}</td><td>${fmt(rmse,6)}</td><td>${fmt(max,6)}</td><td>${dcValue(d.b,d.a,true)}</td><td class="${d.stable?'stable':'unstable'}-cell">${stabilityText(d)}</td></tr>`);
    if(values.some(v=>v.y<state.ymin||v.y>state.ymax))clipped=true;
  }
  lineChart($('step-chart'),{series,bounds:{xmin:0,xmax:state.duration,ymin:state.ymin,ymax:state.ymax},xLabel:'Time t (s)'});
  lineChart($('step-error-chart'),{series:errors,bounds:{xmin:0,xmax:state.duration,ymin:-state.errorLimit,ymax:state.errorLimit},xLabel:'Time nTₛ (s)'});
  $('step-rows').innerHTML=rows.join('');
  let note='ZOH reproduces the CT step values at sampling instants. Matching pole locations alone does not ensure the same step response.';
  if(state.methods.includes('foh'))note+=' Modified FOH uses a different input/startup convention; a zero-state transfer-function step need not coincide at t=0.';
  if(state.stepStyle==='stairs')note+=' The staircase is a display of held DT output values, rather than the continuous plant’s intersample output.';
  if(clipped)note+=' Some values are outside the fixed amplitude limits; use Fit amplitudes to inspect them.';
  if(Math.floor(state.duration/state.T)+1>12000)note+=' The display is limited to the first 12,000 samples.';
  $('step-note').textContent=note;
  $('step-readout').textContent=`Tₛ = ${fmt(state.T,5)} s · ${sampleReference.length} sample values in view${clipped?' · Some samples exceed the fixed y limits.':''}`;
}
function probePhase(values,h){const v=readings(h);if(!Number.isFinite(v.phase))return v.phase;const near=values.reduce((best,x)=>Math.abs(x.f-state.probe)<Math.abs(best.f-state.probe)?x:best,values[0]);if(near&&Number.isFinite(near.phase))v.phase+=360*Math.round((near.phase-v.phase)/360);return state.wrapped?wrap(v.phase):v.phase;}
function warpFrequency(f){const h=state.focus==='prewarp'?Math.tan(Math.PI*state.prewarp*state.T)/(Math.PI*state.prewarp):state.T;return Math.tan(Math.PI*f*state.T)/(Math.PI*h);}
function drawFrequency(){
  getFrequencies();const nyquist=1/(2*state.T),warpable=['tustin','prewarp'].includes(state.focus)||state.focus==='gbt'&&Math.abs(state.alpha-.5)<1e-12;
  const ctProbe=frequencyCT(plant,state.probe),ctRead=readings(ctProbe),ctP=probePhase(frequencyData,ctProbe);
  const traces=[{id:'ct',colour:COLOURS.ct,data:frequencyData,probe:ctRead,probePhase:ctP,width:2.8}];
  for(const [id,d] of models){const values=frequencyModels.get(id),h=state.probe<=nyquist?frequencyDT(d,state.probe):C(NaN,NaN);traces.push({id,colour:METHODS[id].colour,data:values,probe:readings(h),probePhase:probePhase(values,h),width:id===state.focus?2.5:1.6,opacity:id===state.focus?1:.78});}
  if(state.warped&&warpable&&models.has(state.focus)){const data=responseSeries(f=>f<nyquist?frequencyCT(plant,warpFrequency(f)):C(NaN,NaN),frequencyData.map(v=>v.f)),h=state.probe<nyquist?frequencyCT(plant,warpFrequency(state.probe)):C(NaN,NaN);traces.push({id:'warped',colour:'#6a8194',dash:[5,4],width:2,data,probe:readings(h),probePhase:probePhase(data,h)});}
  const mag=v=>state.magScale==='db'?v.db:v.mag,ph=v=>state.wrapped&&Number.isFinite(v.phase)?wrap(v.phase):v.phase;
  const magSeries=traces.map(s=>({...s,data:s.data.map(v=>({x:v.f,y:mag(v)})),probe:{y:mag(s.probe)}}));
  const phaseSeries=traces.map(s=>({...s,data:s.data.map(v=>({x:v.f,y:ph(v)})),probe:{y:s.probePhase}}));
  const x={xmin:state.fmin,xmax:state.fmax};
  lineChart($('magnitude-chart'),{series:magSeries,bounds:{...x,ymin:state.magScale==='db'?state.magMin:0,ymax:state.magScale==='db'?state.magMax:state.linearMax},xLog:state.xLog,xLabel:'Frequency f (Hz)',yStep:state.magScale==='db'?20*Math.max(1,Math.ceil((state.magMax-state.magMin)/120)):undefined,shadeFrom:nyquist,cursorX:state.probe});
  lineChart($('phase-chart'),{series:phaseSeries,bounds:{...x,ymin:state.wrapped?-180:state.phaseMin,ymax:state.wrapped?180:state.phaseMax},xLog:state.xLog,xLabel:'Frequency f (Hz)',yStep:45*Math.max(1,Math.ceil((state.phaseMax-state.phaseMin)/270)),shadeFrom:nyquist,cursorX:state.probe,breakJump:state.wrapped?180:undefined});
  const rows=[`<tr><td class="method-cell" style="color:${COLOURS.ct}">Continuous Hc</td><td>${fmt(ctRead.mag,5)}</td><td>${fmt(ctRead.db,3)}</td><td>${fmt(ctP,2)}</td><td>—</td></tr>`];
  for(const [id,d] of models){const h=state.probe<=nyquist?frequencyDT(d,state.probe):C(NaN,NaN),v=readings(h),p=probePhase(frequencyModels.get(id),h);rows.push(`<tr${id===state.focus?' class="selected"':''}><td class="method-cell" style="color:${METHODS[id].colour}">${METHODS[id].short}</td><td>${fmt(v.mag,5)}</td><td>${fmt(v.db,3)}</td><td>${fmt(p,2)}</td><td>${fmt(abs(sub(h,ctProbe)),5)}</td></tr>`);}
  $('frequency-rows').innerHTML=rows.join('');$('nyquist-caption').textContent=`Nyquist: ${fmt(nyquist,4)} Hz`;
  $('frequency-readout').textContent=`Probe f = ${fmt(state.probe,5)} Hz · CT magnitude ${fmt(ctRead.db,3)} dB · CT phase ${Number.isFinite(ctP)?fmt(ctP,2)+'°':'undefined'}${state.probe>nyquist?' · The probe is above Nyquist.':''}`;
  const unstable=[...models].filter(([,d])=>!d.stable).map(([id])=>METHODS[id].short);
  $('frequency-status').textContent=!ctStable()?'The CT model is not energy-bounded stable. These frequency traces are algebraic evaluations; a causal Fourier response needs its frequency contour in the ROC.':unstable.length?`${unstable.join(', ')} ${unstable.length>1?'are':'is'} not energy-bounded stable. Their unit-circle curves are algebraic evaluations.`:'';
  let note='Frequency response is compared at equal f in Hz. Reducing Tₛ moves Nyquist to a higher frequency and usually reduces discretisation error over a fixed physical band.';
  if(state.methods.includes('prewarp')&&models.has('prewarp'))note+=` Prewarped Tustin matches the complex CT response at ${fmt(state.prewarp,4)} Hz.`;
  if(state.warped&&warpable&&models.has(state.focus)&&state.probe<nyquist)note+=` The dashed warped CT reference uses f_c = ${fmt(warpFrequency(state.probe),5)} Hz at this probe; its curve coincides with the inspected bilinear equivalent.`;
  if(state.methods.includes('impulse'))note+=' Impulse invariance can alias high-frequency dynamics.';
  $('frequency-note').textContent=note;
}
function regionForFocus(){
  if(!state.region||!models.has(state.focus)||state.focus==='least')return null;
  if(['zoh','foh','impulse','matched','tustin','prewarp'].includes(state.focus))return {type:'half'};
  const alpha=state.focus==='forward'?0:state.focus==='backward'?1:state.alpha;if(Math.abs(alpha-.5)<1e-9)return {type:'half'};
  const center=-1/(state.T*(1-2*alpha));return {type:alpha<.5?'inside':'outside',center,radius:Math.abs(center)};
}
function drawPoles(){
  const ctMarks=plant.poles.map((p,i)=>({point:p,kind:'pole',colour:COLOURS.ct,id:'ct',label:p.im>=0?`p${i+1}`:'',selected:true}));
  if(state.showZeros)ctMarks.push(...plant.zeros.map((p,i)=>({point:p,kind:'zero',colour:COLOURS.ct,id:'ct',label:p.im>=0?`q${i+1}`:''})));
  plane($('s-plane'),{range:state.sRange,marks:ctMarks,region:regionForFocus(),nyquistBand:state.mapGrid?Math.PI/state.T:null});
  const marks=[];for(const [id,d] of models){d.poles.forEach((p,i)=>marks.push({point:p,kind:'pole',id,colour:METHODS[id].colour,selected:id===state.focus,label:id===state.focus&&p.im>=0?`p${i+1}`:''}));if(state.showZeros)d.zeros.forEach((p,i)=>marks.push({point:p,kind:'zero',id,colour:METHODS[id].colour,selected:id===state.focus,label:id===state.focus&&p.im>=0?`q${i+1}`:''}));}
  plane($('z-plane'),{range:state.zRange,marks,unitCircle:true,reference:plant.poles.map(p=>cexp(scale(p,state.T))).filter(finite),exponentialRings:state.mapGrid?[.25,.5,1].map(v=>Math.exp(-v*state.sRange*state.T)):[]});
  let mapping=state.focus==='least'?'\\text{Fitted poles: no pointwise CT-to-DT pole map.}':state.focus==='prewarp'?'z=\\frac{1+s/\\kappa}{1-s/\\kappa},\\quad\\kappa=\\frac{2\\pi f_p}{\\tan(\\pi f_pT_s)}':['zoh','foh','impulse','matched'].includes(state.focus)?'z=e^{sT_s},\\qquad |z|=e^{T_s\\operatorname{Re}(s)}':`z=\\frac{1+(1-\\alpha)T_s s}{1-\\alpha T_s s},\\quad\\alpha=${textNumber(state.focus==='forward'?0:state.focus==='backward'?1:state.focus==='tustin'?.5:state.alpha,2)}`;
  tex($('pole-mapping-equation'),mapping);
  const rows=[];for(const [id,d] of models)rows.push(`<tr${id===state.focus?' class="selected"':''}><td class="method-cell" style="color:${METHODS[id].colour}">${METHODS[id].short}</td><td>${d.poles.map(p=>complex(p,5)).join('; ')||'No poles'}</td><td>${fmt(d.radius,6)}</td><td class="${d.stable?'stable':'unstable'}-cell">${stabilityText(d)}</td></tr>`);
  $('pole-rows').innerHTML=rows.join('');
  let note='× Poles · ○ Zeros when enabled · Faint rings: exponential-map reference. Coloured halo segments indicate coincident poles from different methods. The shaded s-plane region gives stable discrete poles under the inspected mapping.';
  if(state.focus==='least')note+=' Fitting can change every pole and can introduce unstable poles; use the fitted-order control to compare.';
  if(state.focus==='forward')note+=' Forward Euler requires |1+Tₛp|<1; its stability region is a disk, rather than the whole left half-plane.';
  if(state.focus==='backward'||state.focus==='gbt'&&state.alpha>.5)note+=' The approximation can also map some unstable CT poles inside the unit circle; this does not stabilise the physical CT model.';
  if(plant.poles.some(p=>Math.abs(p.im)>=Math.PI/state.T))note+=' Some CT modes lie beyond the principal Nyquist band, so exponential mapping folds their oscillation angles.';
  if([...models.values()].some(d=>d.poles.some(p=>Math.max(Math.abs(p.re),Math.abs(p.im))>state.zRange)))note+=' Some poles lie outside the fixed z-plane view; use Fit planes.';
  $('pole-note').textContent=note;
}
function paint(){if(state.tab==='step')drawStep();else if(state.tab==='frequency')drawFrequency();else drawPoles();}
function render(){compute();syncControls();renderSource();renderLegend();renderInspector();paint();}

function matlabCode(){
  const ids=[...models.keys()],lines=['% CT to DT Conversion Studio','% Requires Control System Toolbox.','clear; close all;',`Ts = ${state.T};`,`Hc = tf([${plant.num.join(' ')}],[${plant.den.join(' ')}]);`,`t = 0:Ts:${state.duration};`,'models = {Hc}; names = {\'Continuous\'};'];
  for(const [i,id] of ids.entries()){
    if(id==='prewarp')lines.push(`opts = c2dOptions('Method','tustin','PrewarpFrequency',${TAU*state.prewarp});`,`Hd = c2d(Hc,Ts,opts);`);
    else if(id==='least')lines.push('% MATLAB uses its own vector-fitting optimizer; fitted coefficients can differ.',`opts = c2dOptions('Method','least-squares','FitOrder',${state.fitOrder||plant.n||1});`,'Hd = c2d(Hc,Ts,opts);');
    else if(METHODS[id].extension){const a=id==='forward'?0:id==='backward'?1:state.alpha;lines.push(`[A,B,C,D] = ssdata(ss(Hc)); alpha = ${a};`,'M = eye(size(A))-alpha*Ts*A;','Ad = M\\(eye(size(A))+(1-alpha)*Ts*A); Bd = M\\(Ts*B);','Cd = C/M; Dd = D+alpha*C*Bd;','Hd = ss(Ad,Bd,Cd,Dd,Ts);');}
    else lines.push(`Hd = c2d(Hc,Ts,'${METHODS[id].matlab}');`);
    lines.push(`models{end+1} = Hd; names{end+1} = '${METHODS[id].label.replaceAll("'","''")}';`);
  }
  lines.push("figure('Name','Step response'); hold on;",`tc = linspace(0,${state.duration},1000);`,`plot(tc,squeeze(step(Hc,tc)),'LineWidth',2);`,'for k=2:numel(models), stairs(t,squeeze(step(models{k},t))); end',"grid on; xlabel('Time (s)'); ylabel('Output'); legend(names,'Location','best');",`f = logspace(log10(${Math.min(state.fmin,Math.min(state.fmax,.4999/state.T)/10)}),log10(${Math.min(state.fmax,.4999/state.T)}),600);`,`figure('Name','Frequency response'); tiledlayout(2,1);`,'for row=1:2','    nexttile; hold on;','    for k=1:numel(models)','        r = squeeze(freqresp(models{k},2*pi*f));',"        if row==1, y=20*log10(abs(r)); else, y=unwrap(angle(r))*180/pi; end",'        semilogx(f,y);','    end',"    grid on; xlabel('Frequency (Hz)');", "    if row==1, ylabel('Magnitude (dB)'); else, ylabel('Phase (degrees)'); end",'end',"legend(names,'Location','best');", "figure('Name','Pole positions'); tiledlayout(1,2); nexttile;",'pzmap(Hc); grid on; title(\'Continuous time\'); nexttile; hold on;','theta=linspace(0,2*pi,400); plot(cos(theta),sin(theta),\'k:\');','for k=2:numel(models), p=pole(models{k}); plot(real(p),imag(p),\'x\',\'MarkerSize\',8); end',"axis equal; grid on; xlabel('Re(z)'); ylabel('Im(z)'); title('Discrete poles');",'legend([{\'Unit circle\'},names(2:end)],\'Location\',\'best\');');
  return lines.join('\n');
}

for(const [id,key,type] of [['duration','duration','duration'],['step-min','ymin','min'],['step-max','ymax','max'],['frequency-min','fmin','fmin'],['frequency-max','fmax','fmax'],['prewarp-frequency','prewarp','positive'],['probe','probe','positive'],['sweep-min','sweepMin','smin'],['sweep-max','sweepMax','smax']]){
  $(id).onchange=e=>{const value=Number(e.target.value);let valid=Number.isFinite(value)&&e.target.value.trim()!=='';valid&&=type==='duration'?value>=.1&&value<=60:type==='min'?value<state.ymax:type==='max'?value>state.ymin:type==='fmin'?value>0&&value<state.fmax:type==='fmax'?value>state.fmin:type==='smin'?value>=.002&&value<state.sweepMax:type==='smax'?value>state.sweepMin&&value<=5:value>0;if(!valid){toast('Choose a valid value within the indicated limits.');syncControls();return;}stop(false);state[key]=value;if(type==='duration')fitStep();render();save();};
}
$('sample-time').onchange=e=>{const T=Number(e.target.value);if(!(T>=.002&&T<=5)){toast('Choose a sample period between 0.002 s and 5 s.');syncControls();return;}stop(false);state.T=T;render();save();};
$('sample-slider').oninput=e=>{stop(false);state.T=state.sweepMin*(state.sweepMax/state.sweepMin)**(Number(e.target.value)/1000);render();};$('sample-slider').onchange=save;
$('preset').onchange=e=>usePreset(e.target.value);
$('apply-model').onclick=()=>{try{const parse=s=>s.replace(/[\[\]]/g,' ').trim().split(/[\s,;]+/).filter(Boolean).map(v=>{if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v))throw new Error('Use numbers separated by spaces or commas.');return Number(v);}),num=parse($('numerator').value),den=parse($('denominator').value);makePlant(num,den);stop(false);state.num=num;state.den=den;state.preset='custom';$('model-error').hidden=true;compute();fitViews();render();save();}catch(e){$('model-error').textContent=e.message;$('model-error').hidden=false;}};
$('core-methods').onclick=()=>{stop(false);state.methods=Object.keys(METHODS).filter(id=>!METHODS[id].extension);render();save();};
$('alpha').oninput=e=>{stop(false);state.alpha=Number(e.target.value);render();};$('alpha').onchange=save;
$('fit-order').onchange=e=>{stop(false);state.fitOrder=Number(e.target.value);render();save();};
$('inspect-method').onchange=e=>{state.focus=e.target.value;render();save();};
for(const [id,key] of [['show-zeros','showZeros'],['map-grid','mapGrid'],['stability-region','region'],['wrapped-phase','wrapped'],['warped-reference','warped'],['loop','loop']])$(id).onchange=e=>{state[key]=e.target.checked;render();save();};
for(const [id,key] of [['magnitude-scale','magScale'],['step-style','stepStyle']])$(id).onchange=e=>{state[key]=e.target.value;render();save();};
$('frequency-axis').onchange=e=>{state.xLog=e.target.value==='log';render();save();};
$$('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab;render();save();});
document.querySelector('.tabs').onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=$$('[data-tab]'),at=tabs.indexOf(document.activeElement),i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(at+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[i].click();tabs[i].focus();};
$('fit-step').onclick=()=>{fitStep();render();save();};$('fit-frequency').onclick=()=>{fitFrequency();render();save();};$('fit-poles').onclick=()=>{fitPlanes();render();save();};
$('zoom-in').onclick=()=>{state.sRange=Math.max(.1,state.sRange/1.25);state.zRange=Math.max(.25,state.zRange/1.25);drawPoles();save();};$('zoom-out').onclick=()=>{state.sRange*=1.25;state.zRange*=1.25;drawPoles();save();};
$('probe-prewarp').onclick=()=>{state.probe=state.prewarp;render();save();};
for(const id of ['magnitude-chart','phase-chart']){
  const probe=e=>{state.probe=xFromPointer($(id),e.clientX,{xmin:state.fmin,xmax:state.fmax},state.xLog);input('probe',Number(state.probe.toPrecision(7)));drawFrequency();};
  $(id).onpointerdown=e=>{e.preventDefault();$(id).setPointerCapture(e.pointerId);probe(e);};$(id).onpointermove=e=>{if(e.buttons===1)probe(e);};$(id).onpointerup=save;
}
$('step-chart').onpointermove=e=>{const t=xFromPointer($('step-chart'),e.clientX,{xmin:0,xmax:state.duration}),n=Math.min(sampleReference.length-1,Math.max(0,Math.round(t/state.T))),d=stepData.get(state.focus);$('step-readout').textContent=`n = ${n} · t = ${fmt(n*state.T,5)} s · CT sample ${fmt(sampleReference[n]?.y??NaN,6)}${d?.[n]?` · ${METHODS[state.focus].short} ${fmt(d[n].y,6)} · error ${fmt(d[n].y-sampleReference[n].y,6)}`:''}`;};
function tick(now){if(!playing)return;if(!last)last=now;const elapsed=now-last;if(elapsed<65){raf=requestAnimationFrame(tick);return;}last=now;const p=Math.log(state.T/state.sweepMin)/Math.log(state.sweepMax/state.sweepMin)+Math.min(elapsed,250)/14000;if(p>=1&&!state.loop){state.T=state.sweepMax;render();stop();return;}state.T=state.sweepMin*(state.sweepMax/state.sweepMin)**(p%1);render();raf=requestAnimationFrame(tick);}
$('animate').onclick=()=>{if(playing){stop();return;}if(state.T>=state.sweepMax||state.T<state.sweepMin)state.T=state.sweepMin;playing=true;last=0;$('animate').textContent='Pause';raf=requestAnimationFrame(tick);};
$('reset-time').onclick=()=>{stop(false);state.T=PRESETS[state.preset]?.T??.12;render();save();};
$('share').onclick=async()=>{save();try{await navigator.clipboard.writeText(location.href);toast('Setup link copied, including the model, methods and view.');}catch{toast('The current address contains this setup.');}};
$('matlab').onclick=()=>{matlabText=matlabCode();$('matlab-code').textContent=matlabText;$('matlab-dialog').showModal();};$('close-matlab').onclick=()=>$('matlab-dialog').close();
$('copy-matlab').onclick=async()=>{try{await navigator.clipboard.writeText(matlabText);toast('MATLAB code copied.');}catch{toast('Select and copy the code shown in the window.');}};
$('download-matlab').onclick=()=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([matlabText+'\n'],{type:'text/plain'}));a.href=url;a.download='CT_to_DT_Comparison.m';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Full screen is unavailable in this view.');}};
document.addEventListener('fullscreenchange',()=>{$('fullscreen').textContent=document.fullscreenElement?'Exit full screen':'Full screen';paint();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('resize',()=>requestAnimationFrame(paint));
window.addEventListener('hashchange',()=>{stop(false);restore();render();});
const restored=restore();compute();if(!restored)fitViews();if(restored&&state.methods.some(id=>METHODS[id].extension))$('extra-methods').open=true;$$('[data-tex]').forEach(el=>tex(el,el.dataset.tex));render();
