import {PI,systems,getSystem,defaults,response,simulate,formatNumber as f,piText} from './core.js';
import {frequencyChart,timeChart,phasorChart} from './charts.js?v=20261212-time-plots';
import {analysePower} from './power.js';
import {renderPower} from './power-ui.js';
import {renderMath,renderEquationPanel} from './equations.js';
const $=id=>document.getElementById(id);
const state={id:'difference',p:{},w:PI/2,N:24,cursor:0,guides:true,db:false,playing:false,sweeping:false,speed:3,tab:'response'};
let data,curve,powerData,lastFrame=0,lastSample=-1,animationHandle=0;
for(const group of [...new Set(systems.map(s=>s.group))]){const g=document.createElement('optgroup');g.label=group;systems.filter(s=>s.group===group).forEach(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.name;g.append(o);});$('system').append(g);}
function stop(){state.playing=false;state.sweeping=false;lastFrame=0;cancelAnimationFrame(animationHandle);$('play').textContent='Play samples';$('sweep').textContent='Sweep frequency';}
function choose(id,p={},w=state.w){stop();state.id=id;state.p={...defaults(id),...p};state.w=w;state.cursor=0;$('system').value=id;buildParameters();update(true);}
function buildParameters(){
 $('parameters').replaceChildren();
 for(const p of getSystem(state.id).params||[]){const wrap=document.createElement('div');wrap.className='parameter';const id='param-'+p.key;wrap.innerHTML=`<div class="label-row"><label for="${id}">${p.label}</label><output id="value-${p.key}" for="${id}"></output></div><input id="${id}" type="range" min="${p.min}" max="${p.max}" step="${p.step}">`;$('parameters').append(wrap);$(id).value=state.p[p.key];$(id).addEventListener('input',()=>{state.p[p.key]=Number($(id).value);stop();update(true);});}
}
function gainText(h){return h.mag===0?'0':f(h.mag);}
function phaseText(h){return h.phase===null?'Undefined':f(h.phase*180/PI,1)+'°';}
function update(recompute=false){
 if(recompute){data=simulate(state.id,state.p,state.w,state.N);curve=Array.from({length:601},(_,i)=>response(state.id,state.p,i*PI/600));lastSample=-1;}
 const h=data.h,sys=getSystem(state.id);
 if(recompute){
 $('frequency').value=state.w/PI;$('frequencyValue').textContent=piText(state.w);$('frequencyUnits').textContent=`${f(state.w,4)} rad/sample · ${f(state.w/(2*PI),4)} cycles/sample`;
 document.querySelectorAll('[data-frequency]').forEach(b=>b.classList.toggle('on',Math.abs(Number(b.dataset.frequency)-state.w/PI)<1e-7));
 for(const p of sys.params||[])$('value-'+p.key).textContent=f(state.p[p.key],2);
 $('systemDescription').textContent=sys.description;renderEquationPanel(state);
 const db=h.mag===0?'−∞':f(20*Math.log10(h.mag),2);
 renderMath($('gainPlotValue'),state.db?String.raw`20\log_{10}|H|=${db.replace('−','-').replace('∞',String.raw`\infty`)}\,\mathrm{dB}`:String.raw`|H|=${gainText(h)}`);
 if(h.phase===null){$('phasePlotValue').textContent='Undefined at H = 0';delete $('phasePlotValue').dataset.tex;}else renderMath($('phasePlotValue'),String.raw`\angle H=${f(h.phase*180/PI,1).replace('−','-')}^{\circ}`);
 $('selectedFrequency').textContent=piText(state.w);$('gainValue').textContent=gainText(h);$('phaseValue').textContent=phaseText(h);
 $('delayValue').innerHTML=state.w<1e-10||h.phase===null?'—':`${f(-h.phase/state.w,3)} <small>samples</small>`;
 $('frequencyHint').textContent=state.db?'Click or drag to select ω. The dB plot is clipped below −50 dB.':'Click or drag either plot to select ω.';
 $('timeNote').textContent=h.mag===0?'This frequency is removed completely. Its phase is undefined; any phase choice in the symbolic formula gives the same zero output.':state.w===0?'At DC the input is constant. The real value H(1) gives its steady gain.':Math.abs(state.w-PI)<1e-9?'At π the input alternates +1, −1. The real value H(eʲπ) multiplies this alternating sequence.':'The cosine is present for all integer n. The output has the same ω, with amplitude |H| and phase φ. Dotted guides help reveal the phase shift.';
 for(const [id,active] of [['linear',!state.db],['decibels',state.db]]){$(id).classList.toggle('on',active);$(id).setAttribute('aria-pressed',String(active));}
 if(state.tab==='response'){frequencyChart($('magnitude'),curve,h,state.w,'magnitude',state.db);frequencyChart($('phasePlot'),curve,h,state.w,'phase',false);}
 }
 $('sample').max=state.N-1;$('sample').value=Math.floor(state.cursor);$('sampleValue').textContent='n = '+Math.floor(state.cursor);
 if(state.tab==='power'){if(recompute||!powerData)powerData=analysePower(state.id,state.p,state.w,32);renderPower(powerData,curve,state,recompute);}
 else{timeChart($('inputTimePlot'),data,state,'input');timeChart($('outputTimePlot'),data,state,'output');phasorChart($('phasor'),h,state.w,Math.floor(state.cursor));if(lastSample!==Math.floor(state.cursor)){lastSample=Math.floor(state.cursor);updateSample();}}
}
function updateSample(){
 const n=Math.floor(state.cursor),sys=getSystem(state.id),{a,b}=sys.coeff(state.p),h=data.h;
 $('sampleHeading').textContent=`At sample n = ${n}`;
 const terms=[];
 b.forEach((k,i)=>{if(k!==0)terms.push(`${f(k)} × (${f(data.input(n-i))})`);});
 a.slice(1).forEach((k,i)=>{if(k!==0)terms.push(`${f(-k)} × (${f(data.output(n-i-1))})`);});
 $('sampleCalculation').textContent=`y[${n}] = ${terms.join(' + ').replaceAll('+ −','− ')} = ${f(data.y[n])}`;
 const cols=Array.from({length:6},(_,i)=>i),row=(name,values,cls='')=>`<tr class="${cls}"><th scope="row">${name}</th>${cols.map(i=>`<td class="${i===n?'highlight':''}">${f(values[i],2)}</td>`).join('')}</tr>`;
 let rows=`<thead><tr><th scope="col">n</th>${cols.map(i=>`<th scope="col" class="${i===n?'highlight':''}">${i}</th>`).join('')}</tr></thead><tbody>${row('x[n]',data.x,'input')}`;
 if(state.id==='difference'||state.id==='average2')rows+=row('x[n−1]',cols.map(i=>data.input(i-1)));
 rows+=row('y[n]',data.y,'output');$('sampleTable').innerHTML=rows+'</tbody>';
 $('sampleFootnote').textContent='First six samples. The input and steady output extend to negative n as well.';
 $('phasorValues').innerHTML=`<span class="input">Re(input) = ${f(data.x[n])}</span><br><span class="output">Re(steady output) = ${f(data.ss[n])}</span>`;
}
function frame(now){
 if(!state.playing&&!state.sweeping)return;const dt=lastFrame?Math.min((now-lastFrame)/1000,.1):0;lastFrame=now;
 if(state.sweeping){state.w=Math.min(PI,state.w+dt*PI/14);state.cursor=0;update(true);if(state.w>=PI){stop();return;}}
 else {state.cursor=Math.min(state.N-1,state.cursor+dt*state.speed);update(false);if(state.cursor>=state.N-1){stop();return;}}
 animationHandle=requestAnimationFrame(frame);
}
$('system').addEventListener('change',()=>choose($('system').value));
$('frequency').addEventListener('input',()=>{stop();state.w=Number($('frequency').value)*PI;update(true);});
document.querySelectorAll('[data-frequency]').forEach(b=>b.addEventListener('click',()=>{stop();state.w=Number(b.dataset.frequency)*PI;update(true);}));
for(const id of ['magnitude','phasePlot','powerGainPlot']){const canvas=$(id);let dragging=false;const set=e=>{stop();const r=canvas.getBoundingClientRect();state.w=PI*Math.min(1,Math.max(0,(e.clientX-r.left-46)/(r.width-60)));update(true);};canvas.addEventListener('pointerdown',e=>{dragging=true;canvas.setPointerCapture(e.pointerId);set(e);});canvas.addEventListener('pointermove',e=>{if(dragging)set(e);});canvas.addEventListener('pointerup',()=>{dragging=false;});canvas.addEventListener('pointercancel',()=>{dragging=false;});}
const presets={slide:()=>choose('difference',{},PI/2),dc:()=>choose('average2',{},0),alternating:()=>choose('average2',{},PI),feedback:()=>choose('recursive',{a:-.5},.85*PI),phase:()=>choose('allpass',{a:.5},PI/2)};
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',presets[b.dataset.preset]));
for(const [id,db] of [['linear',false],['decibels',true]])$(id).addEventListener('click',()=>{state.db=db;update(true);});
$('guides').addEventListener('change',()=>{state.guides=$('guides').checked;update();});
$('window').addEventListener('change',()=>{stop();state.N=Number($('window').value);state.cursor=Math.min(state.cursor,state.N-1);update(true);});
$('sample').addEventListener('input',()=>{stop();state.cursor=Number($('sample').value);update();});
$('step').addEventListener('click',()=>{stop();state.cursor=Math.min(state.N-1,Math.floor(state.cursor)+1);update();});
$('rewind').addEventListener('click',()=>{stop();state.cursor=0;update();});
$('speed').addEventListener('change',()=>{state.speed=Number($('speed').value);});
$('play').addEventListener('click',()=>{if(state.playing){stop();return;}stop();if(state.cursor>=state.N-1)state.cursor=0;state.playing=true;$('play').textContent='Pause samples';animationHandle=requestAnimationFrame(frame);});
$('sweep').addEventListener('click',()=>{if(state.sweeping){stop();return;}stop();if(state.w>=PI)state.w=0;state.sweeping=true;$('sweep').textContent='Pause sweep';animationHandle=requestAnimationFrame(frame);});
$('reset').addEventListener('click',()=>{history.replaceState(null,'',location.pathname+location.search);state.db=false;state.guides=true;state.N=24;state.speed=3;$('guides').checked=true;$('window').value='24';$('speed').value='3';selectTab('response',false);choose('difference',{},PI/2);});
$('share').addEventListener('click',async()=>{const p=new URLSearchParams({system:state.id,omega:String(Number((state.w/PI).toFixed(6))),tab:state.tab});for(const [k,v]of Object.entries(state.p))p.set(k,v);const url=location.origin+location.pathname+'#'+p;history.replaceState(null,'','#'+p);try{await navigator.clipboard.writeText(url);$('share').textContent='Example link copied';}catch{$('share').textContent='Example saved in address bar';}setTimeout(()=>{$('share').textContent='Copy this example';},2500);});
let resizeTimer;new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(data)update(true);},70);}).observe(document.querySelector('.experiment'));
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
function restore(){
 const p=new URLSearchParams(location.hash.slice(1));
 if(p.has('mode')){p.delete('mode');const fragment=p.toString();history.replaceState(null,'',location.pathname+location.search+(fragment?'#'+fragment:''));}
 const requested=p.get('system'),id=systems.some(s=>s.id===requested)?requested:'difference',params=defaults(id);
 for(const v of getSystem(id).params||[]){const num=Number(p.get(v.key));if(p.has(v.key)&&Number.isFinite(num))params[v.key]=Math.min(v.max,Math.max(v.min,Math.round(num/v.step)*v.step));}
 const w=p.has('omega')?Number(p.get('omega')):.5;
 selectTab(p.get('tab')==='power'?'power':'response',false);choose(id,params,Math.min(1,Math.max(0,Number.isFinite(w)?w:.5))*PI);
}
function selectTab(name,render=true){
 stop();state.tab=name;$('responseView').hidden=name!=='response';$('powerView').hidden=name!=='power';
 for(const [id,key]of [['responseTab','response'],['powerTab','power']]){$(id).setAttribute('aria-selected',String(name===key));$(id).tabIndex=name===key?0:-1;}
 if(render)update(true);
}
for(const [id,key]of [['responseTab','response'],['powerTab','power']]){
 $(id).addEventListener('click',()=>selectTab(key));
 $(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?'response':e.key==='End'?'power':state.tab==='response'?'power':'response';selectTab(next);$(next==='power'?'powerTab':'responseTab').focus();}});
}
renderMath($('inputTimeLabel'),String.raw`x[n]`);renderMath($('outputTimeLabel'),String.raw`y_{\mathrm{ss}}[n]`);
window.addEventListener('hashchange',restore);restore();
