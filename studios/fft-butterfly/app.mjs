import { fftTrace, directDFT, presetInput, TAU } from './fft.mjs';
const $ = id => document.getElementById(id);
const C = { blue:'#2462b4', teal:'#087f83', purple:'#7a43b2', orange:'#d9631b', navy:'#122d49', grey:'#dbe4ee', complete:'#8daed0' };
const validPresets = ['ramp','notes','impulse','constant','cosine','sine','exponential','mixture','random','custom'];
const params = new URLSearchParams(location.search);
const bounded = (v,lo,hi,fallback) => v !== null && Number.isFinite(Number(v)) ? Math.max(lo,Math.min(hi,Math.round(Number(v)))) : fallback;
const state = {
  N: [4,8,16].includes(Number(params.get('N'))) ? Number(params.get('N')) : 8,
  preset: validPresets.includes(params.get('preset')) ? params.get('preset') : 'ramp',
  q: 1, seed: bounded(params.get('seed'),0,4294967295,2026), cursor: 0, playing: false, delay: 550, editor: false
};
if (state.preset === 'notes') state.N = 4;
state.q = bounded(params.get('q'),0,state.N-1,1);
let input = presetInput(state.N,state.preset,state.q,state.seed), trace, reference, producers, timer, toastTimer, editorLength = 0;
if (state.preset === 'custom') {
  const pairs = (params.get('data') || '').split(';').map(s => s.split(',').map(Number));
  if (pairs.length === state.N && pairs.every(p => p.length === 2 && p.every(Number.isFinite))) input = pairs.map(([re,im])=>({re,im}));
  state.editor = true;
}
function refreshData() {
  trace = fftTrace(input); reference = directDFT(input);
  producers = Array.from({length:trace.levels+1},()=>Array(state.N));
  trace.butterflies.forEach(b=>{ producers[b.stage][b.p]=b; producers[b.stage][b.q]=b; });
}
refreshData();
state.cursor = bounded(params.get('step'),0,trace.butterflies.length*4-1,0);
const selectedIndex = () => Math.floor(state.cursor/4);
const phase = () => state.cursor%4;
const selected = () => trace.butterflies[selectedIndex()];
const maxCursor = () => trace.butterflies.length*4-1;
const phaseNames = ['Inputs','Multiply','Add','Subtract'];
const fmt = (n,d=3) => (Math.abs(n)<0.5*10**-d?0:n).toFixed(d);
const complex = a => `${fmt(a.re)} ${a.im < -0.0005?'−':'+'} j${fmt(Math.abs(a.im))}`;
const compact = a => {
  const re=Number(fmt(a.re,2)), im=Number(fmt(a.im,2));
  if (!im) return String(re);
  if (!re) return `${im<0?'−':''}${Math.abs(im)}j`;
  return `${re}${im<0?'−':'+'}${Math.abs(im)}j`;
};
const xml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const subs = n => String(n).replace(/\d/g,c=>'₀₁₂₃₄₅₆₇₈₉'[Number(c)]);
const supers = n => String(n).replace(/\d/g,c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]);
const Wtext = b => `W${subs(state.N)}${supers(b.r)}`;

function ready(stage,row) {
  if (!stage) return true;
  const b=producers[stage][row];
  return b.index<selectedIndex() || (b.index===selectedIndex() && phase()>=(row===b.p?2:3));
}

function renderNetwork() {
  const b=selected(), columns=trace.levels+1, x0=100, dx=160, top=65, dy=47;
  const w=x0+trace.levels*dx+130, h=top+(state.N-1)*dy+43;
  const xp=s=>x0+s*dx, yp=r=>top+r*dy;
  let out = '';
  for (let s=0;s<columns;s++) {
    out += `<text class="network-stage" x="${xp(s)}" y="23" text-anchor="middle">${s===0?'Reordered input':`Stage ${s}`}</text><text class="network-small" x="${xp(s)}" y="40" text-anchor="middle">${s===0?'bit-reversed indices':`${2**s}-point groups`}</text>`;
    if(s===b.stage) out += `<rect x="${xp(s)-64}" y="49" width="128" height="${h-59}" rx="7" fill="#fff8f1"/>`;
  }
  for (const f of trace.butterflies) {
    const xa=xp(f.stage-1)+48, xb=xp(f.stage)-48, ya=yp(f.p), yb=yp(f.q);
    const active=f.index===b.index, done=f.index<b.index || (active&&phase()===3);
    const color=active?C.orange:done?C.complete:C.grey, stroke=active?2.2:1.1;
    const paths=[`M${xa} ${ya}L${xb} ${ya}`,`M${xa} ${ya}L${xb} ${yb}`,`M${xa} ${yb}L${xb} ${ya}`,`M${xa} ${yb}L${xb} ${yb}`];
    out += `<g data-butterfly="${f.index}"><title>${xml(`Stage ${f.stage}, butterfly ${f.local+1}: rows ${f.p} and ${f.q}, ${Wtext(f)}. Select to inspect.`)}</title>`;
    paths.forEach((p,i)=>out += `<path d="${p}" fill="none" stroke="${active&&i>=2?C.purple:color}" stroke-width="${stroke}" opacity="${active?0.95:0.75}"/>`);
    paths.forEach(p=>out += `<path d="${p}" class="network-hit"/>`);
    out += `<text class="network-twiddle${active?' active':''}" x="${(xa+xb)/2}" y="${yb+19}" text-anchor="middle">${Wtext(f)}${f.r===0?' = 1':''}</text></g>`;
  }
  for(let s=0;s<columns;s++) for(let row=0;row<state.N;row++) {
    const isReady=ready(s,row), isA=s===b.stage-1&&row===b.p, isB=s===b.stage-1&&row===b.q;
    const isOutput=s===b.stage&&(row===b.p||row===b.q), producer=s?producers[s][row]:null;
    let stroke=isA?C.blue:isB?C.teal:isOutput?C.orange:isReady?C.complete:'#d8e1eb';
    let fill=isA?'#e8f1fc':isB?'#e8f6f5':isOutput&&isReady?'#fff0e4':isReady?'#fff':'#f6f8fb';
    out += `<g ${s?`data-butterfly="${producer.index}" class="network-node-hit"`:''}><rect x="${xp(s)-48}" y="${yp(row)-13}" width="96" height="26" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${isA||isB||isOutput?1.7:1}" ${!isReady?'stroke-dasharray="3 3"':''}/><text x="${xp(s)}" y="${yp(row)+4}" text-anchor="middle" class="network-value${!isReady?' network-pending':''}">${isReady?xml(compact(trace.stages[s][row])):'···'}</text><title>${xml(s===0?`x[${trace.order[row]}] = ${complex(trace.stages[s][row])}`:`Stage ${s}, row ${row}: ${isReady?complex(trace.stages[s][row]):'waiting to be computed'}`)}</title></g>`;
    if(s===0) out += `<text x="8" y="${yp(row)+4}" class="network-index">x[${trace.order[row]}]</text>`;
    if(s===trace.levels) out += `<text x="${xp(s)+60}" y="${yp(row)+4}" class="network-index network-output">X[${row}]</text>`;
  }
  $('network').innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="min-width:${w}px" role="img" aria-label="${state.N}-point radix-2 FFT. Selected stage ${b.stage}, butterfly ${b.local+1}, rows ${b.p} and ${b.q}. Coloured nodes show computed values. Every twiddle factor is explicit."><title>FFT butterfly network</title><g aria-hidden="true">${out}</g></svg>`;
  $('network-heading').textContent=`${state.N} samples · ${trace.levels} stages`;
  $('network-progress').textContent=`${Math.floor((state.cursor+1)/4)} of ${trace.butterflies.length} computed`;
}

function renderButterflyDiagram() {
  const p=phase(), b=selected();
  const colorT=p>=1?C.purple:'#b8c6d5', colorUpper=p>=2?C.orange:'#c3cfdc', colorLower=p>=3?C.orange:'#c3cfdc';
  let out=`<defs><marker id="mini-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="context-stroke"/></marker></defs>`;
  out+=`<path d="M28 40H244M28 40L244 140" stroke="${C.blue}" stroke-width="1.8" fill="none"/><path d="M28 140H96" stroke="${C.teal}" stroke-width="1.8"/><path d="M132 140H244M132 140L244 40" stroke="${colorT}" stroke-width="1.8" fill="none"/><path d="M268 40H339" stroke="${colorUpper}" stroke-width="2" marker-end="url(#mini-arrow)"/><path d="M268 140H339" stroke="${colorLower}" stroke-width="2" marker-end="url(#mini-arrow)"/>`;
  out+=`<rect x="95" y="123" width="38" height="34" rx="5" stroke="${colorT}" fill="#faf7fd"/><text x="114" y="145" text-anchor="middle" style="fill:${C.purple}">W</text><circle cx="256" cy="40" r="13" fill="#fff" stroke="${colorUpper}" stroke-width="1.7"/><circle cx="256" cy="140" r="13" fill="#fff" stroke="${colorLower}" stroke-width="1.7"/><text x="256" y="46" text-anchor="middle">+</text><text x="256" y="146" text-anchor="middle">−</text>`;
  out+=`<text x="12" y="45" style="fill:${C.blue}">a</text><text x="12" y="145" style="fill:${C.teal}">b</text><text x="178" y="157" style="fill:${colorT}">t</text><text x="341" y="44" style="fill:${colorUpper};font-size:14px">upper</text><text x="341" y="144" style="fill:${colorLower};font-size:14px">lower</text><text x="181" y="191" text-anchor="middle" style="font-size:14px;fill:#72879b">${xml(Wtext(b))} multiplies the lower input</text>`;
  $('butterfly-diagram').innerHTML=`<svg viewBox="0 0 385 206" role="img" aria-label="Butterfly: multiply the lower input b by W, then form a plus W b and a minus W b."><title>One FFT butterfly</title>${out}</svg>`;
}

function gcd(a,b){return b?gcd(b,a%b):a;}
function angleText(r,N) {
  if(!r)return '0';
  const g=gcd(2*r,N), numerator=2*r/g, denominator=N/g;
  return `−${numerator===1?'':numerator}π${denominator===1?'':`/${denominator}`}`;
}

function renderTwiddle() {
  const b=selected(), ox=72,oy=71,radius=46, px=ox+radius*b.W.re,py=oy-radius*b.W.im,theta=-TAU*b.r/state.N;
  const arcRadius=27, ax=ox+arcRadius*b.W.re, ay=oy-arcRadius*b.W.im;
  let out=`<circle cx="${ox}" cy="${oy}" r="${radius}" fill="#faf7fd" stroke="#d9cfe6"/><line x1="9" x2="137" y1="${oy}" y2="${oy}" stroke="#c5d0dd"/><line x1="${ox}" x2="${ox}" y1="8" y2="133" stroke="#c5d0dd"/><text x="139" y="75">Re</text><text x="77" y="12">Im</text><text x="${ox+radius-2}" y="86">1</text><line x1="${ox}" y1="${oy}" x2="${px}" y2="${py}" stroke="${C.purple}" stroke-width="2.3"/><circle cx="${px}" cy="${py}" r="4" fill="${C.purple}"/>`;
  if(b.r) out+=`<path d="M${ox+arcRadius} ${oy}A${arcRadius} ${arcRadius} 0 0 1 ${ax} ${ay}" fill="none" stroke="#bc8fce" stroke-width="1.6"/>`;
  out+=`<text x="${Math.min(131,px+5)}" y="${py-8}" style="fill:${C.purple};font-weight:600">W</text>`;
  $('twiddle-chart').innerHTML=`<svg viewBox="0 0 162 145" role="img" aria-label="Twiddle on the unit circle, angle ${fmt(theta*180/Math.PI,0)} degrees. Real part ${fmt(b.W.re)}, imaginary part ${fmt(b.W.im)}."><title>Twiddle factor on the unit circle</title>${out}</svg>`;
  $('twiddle-formula').innerHTML=`W<sub>${state.N}</sub><sup>${b.r}</sup> = e<sup>j(${angleText(b.r,state.N)})</sup>`;
  $('twiddle-value').textContent=complex(b.W);
  $('twiddle-kind').textContent=b.r===0?'Unity':Math.abs(b.W.re)<1e-10?'Quarter turn':'Unit magnitude';
  $('twiddle-explanation').textContent=b.r===0?'W = 1 leaves b unchanged. This multiplication is still shown in the network.':`Multiplication rotates b clockwise by ${fmt(-theta*180/Math.PI,0)}°. Its magnitude stays the same.`;
}

function renderInspector() {
  const b=selected(), p=phase();
  $('inspector-heading').textContent=`Stage ${b.stage} · Butterfly ${b.local+1}`;
  $('pair-label').textContent=`Previous-stage rows ${b.p} and ${b.q}; outputs return to these two rows.`;
  $('value-a').textContent=complex(b.a);$('value-b').textContent=complex(b.b);
  $('multiply-substitution').textContent=`(${complex(b.W)}) × (${complex(b.b)})`;
  $('add-substitution').textContent=p>=1?`(${complex(b.a)}) + (${complex(b.t)})`:'Use the product t from the multiplication step.';
  $('subtract-substitution').textContent=p>=1?`(${complex(b.a)}) − (${complex(b.t)})`:'Use the same product t.';
  for(const [id,level,value] of [['multiply',1,b.t],['add',2,b.upper],['subtract',3,b.lower]]) {
    $(`${id}-row`).classList.toggle('waiting',p<level);$(`${id}-row`).classList.toggle('current',p===level);
    $(id==='multiply'?'value-t':id==='add'?'value-upper':'value-lower').textContent=p>=level?complex(value):'Waiting';
  }
  for(let i=0;i<4;i++){ $(`phase-${i}`).classList.toggle('active',p===i);$(`phase-${i}`).classList.toggle('done',p>i);$(`phase-${i}`).setAttribute('aria-pressed',String(p===i)); }
  const messages=[`Read a and b from ${b.stage===1?'the reordered input':`stage ${b.stage-1}`}. This butterfly uses ${Wtext(b)}.`,`The product t = Wb is ready. Reuse this same product for both outputs.`,`The upper output a + t is ready. The lower output still needs its subtraction.`,`Both outputs are ready. Continue with the next butterfly.`];
  $('phase-message').textContent=state.cursor===maxCursor()?'FFT complete. Every frequency bin has been computed and checked against the direct DFT.':messages[p];
  renderButterflyDiagram();renderTwiddle();
}

function renderResults() {
  let rows='', count=0,maxError=0;
  trace.output.forEach((value,k)=>{
    const computed=ready(trace.levels,k), error=Math.hypot(value.re-reference[k].re,value.im-reference[k].im);
    if(computed){count++;maxError=Math.max(maxError,error);}
    const active=selected().stage===trace.levels&&(k===selected().p||k===selected().q);
    rows+=`<tr${active?' class="selected"':''}><td>${k}</td><td class="${computed?'fft-value':'pending'}">${computed?xml(complex(value)):'Waiting for final stage'}</td><td>${xml(complex(reference[k]))}</td><td>${computed?fmt(Math.hypot(value.re,value.im)):'—'}</td><td>${computed?(error<1e-13?'&lt; 10⁻¹³':error.toExponential(2)):'—'}</td></tr>`;
  });
  $('result-rows').innerHTML=rows;
  $('verification-status').textContent=count===state.N?`DFT agrees · max error ${maxError<1e-13?'< 10⁻¹³':maxError.toExponential(2)}`:count?`${count} / ${state.N} final bins computed`:'Awaiting final-stage outputs';
}

function syncEditor() {
  if(editorLength!==state.N) {
    $('sample-fields').innerHTML=input.map((_,n)=>`<div class="sample-field"><span>x[${n}]</span><label>Re<input type="number" step="any" data-n="${n}" data-part="re" aria-label="Real part of x ${n}"></label><label>Im<input type="number" step="any" data-n="${n}" data-part="im" aria-label="Imaginary part of x ${n}"></label></div>`).join('');
    editorLength=state.N;
  }
  $('sample-fields').querySelectorAll('input').forEach(field=>{if(document.activeElement!==field)field.value=String(input[Number(field.dataset.n)][field.dataset.part]);});
  $('input-editor').hidden=!state.editor;$('toggle-editor').setAttribute('aria-expanded',String(state.editor));$('toggle-editor').textContent=state.editor?'Close editor':'Edit samples';
}

function syncControls() {
  const b=selected();
  $('preset').value=state.preset;$('length').value=state.N;$('length').disabled=state.preset==='notes';$('tone').max=state.N-1;$('tone').value=state.q;
  $('notes-example-note').hidden=state.preset!=='notes';
  $('tone-field').hidden=!['cosine','sine','exponential'].includes(state.preset);$('new-random').hidden=state.preset!=='random';
  $('stage-count').textContent=`${trace.levels} stages`;$('butterfly-count').textContent=`${trace.butterflies.length} butterflies`;
  $('input-record').textContent=`[${input.map(compact).join(', ')}]`;
  $('stage').innerHTML=Array.from({length:trace.levels},(_,i)=>`<option value="${i+1}">Stage ${i+1} · ${2**(i+1)}-point groups</option>`).join('');$('stage').value=b.stage;
  $('butterfly').innerHTML=trace.butterflies.filter(f=>f.stage===b.stage).map(f=>`<option value="${f.index}">${f.local+1}: rows ${f.p} & ${f.q} · ${Wtext(f)}</option>`).join('');$('butterfly').value=b.index;
  $('stage-explanation').textContent=`Each ${b.m}-point group contains ${b.m/2} ${b.m===2?'butterfly':'butterflies'}. Here j = ${b.j}, so r = jN/${b.m} = ${b.r}.`;
  $('progress').max=maxCursor();$('progress').value=state.cursor;
  $('progress-label').innerHTML=`Butterfly ${b.index+1} / ${trace.butterflies.length}<b>${phaseNames[phase()]}</b>`;
  $('progress').setAttribute('aria-label',`FFT calculation step: butterfly ${b.index+1}, ${phaseNames[phase()]}`);
  $('play').textContent=state.playing?'Pause':'Animate FFT';$('next-calculation').disabled=state.playing||state.cursor===maxCursor();
  $('previous-butterfly').disabled=b.index===0;$('next-butterfly').disabled=b.index===trace.butterflies.length-1;
  const bits=trace.levels;
  $('bit-order').innerHTML=trace.order.map((n,row)=>`<div><b>row ${row}: x[${n}]</b><code>${row.toString(2).padStart(bits,'0')} reversed = ${n.toString(2).padStart(bits,'0')}</code></div>`).join('');
  $('work-comparison').textContent=`For N = ${state.N}: ${state.N**2} direct-DFT terms, or ${trace.butterflies.length} FFT butterflies with ${2*trace.butterflies.length} complex additions/subtractions. The ${trace.butterflies.length} twiddle slots include simple factors such as 1.`;
  syncEditor();
}

function updateURL() {
  const p=new URLSearchParams({N:String(state.N),preset:state.preset,step:String(state.cursor)});
  if(['cosine','sine','exponential'].includes(state.preset))p.set('q',state.q);
  if(state.preset==='random')p.set('seed',state.seed);
  if(state.preset==='custom')p.set('data',input.map(a=>`${a.re},${a.im}`).join(';'));
  history.replaceState(null,'',`${location.pathname}?${p}`);
}
function render(){syncControls();renderNetwork();renderInspector();renderResults();updateURL();}
function stop(){clearTimeout(timer);timer=null;state.playing=false;}
function seek(cursor){stop();state.cursor=Math.max(0,Math.min(maxCursor(),cursor));render();}
function newInput(){stop();state.cursor=0;refreshData();render();}
function tick(){if(!state.playing)return;state.cursor++;if(state.cursor>=maxCursor()){state.cursor=maxCursor();stop();}render();if(state.playing)timer=setTimeout(tick,state.delay);}

$('preset').addEventListener('change',e=>{state.preset=e.target.value;if(state.preset==='notes'){state.N=4;state.q%=4;}if(state.preset==='custom')state.editor=true;else input=presetInput(state.N,state.preset,state.q,state.seed);newInput();});
$('length').addEventListener('change',e=>{state.N=Number(e.target.value);state.q%=state.N;if(state.preset==='custom')input=Array.from({length:state.N},(_,n)=>input[n]?{...input[n]}:{re:0,im:0});else input=presetInput(state.N,state.preset,state.q,state.seed);newInput();});
$('tone').addEventListener('input',e=>{if(e.target.value==='')return;state.q=bounded(e.target.value,0,state.N-1,1);input=presetInput(state.N,state.preset,state.q,state.seed);newInput();});
$('new-random').addEventListener('click',()=>{state.seed=(state.seed+1)>>>0;input=presetInput(state.N,'random',state.q,state.seed);newInput();});
$('reset-input').addEventListener('click',()=>{state.N=8;state.preset='ramp';state.q=1;state.seed=2026;input=presetInput(8,'ramp');newInput();});
$('toggle-editor').addEventListener('click',()=>{state.editor=!state.editor;syncEditor();});
$('sample-fields').addEventListener('input',e=>{const field=e.target.closest('input[data-n]');if(!field||field.value===''||!Number.isFinite(Number(field.value)))return;input[Number(field.dataset.n)][field.dataset.part]=Number(field.value);state.preset='custom';newInput();});
$('stage').addEventListener('change',e=>seek((Number(e.target.value)-1)*(state.N/2)*4));
$('butterfly').addEventListener('change',e=>seek(Number(e.target.value)*4));
for(let p=0;p<4;p++)$(`phase-${p}`).addEventListener('click',()=>seek(selectedIndex()*4+p));
$('network').addEventListener('click',e=>{const group=e.target.closest('[data-butterfly]');if(group)seek(Number(group.dataset.butterfly)*4);});
$('progress').addEventListener('input',e=>seek(Number(e.target.value)));
$('next-calculation').addEventListener('click',()=>seek(state.cursor+1));
$('previous-butterfly').addEventListener('click',()=>seek((selectedIndex()-1)*4));
$('next-butterfly').addEventListener('click',()=>seek((selectedIndex()+1)*4));
$('show-all').addEventListener('click',()=>seek(maxCursor()));
$('play').addEventListener('click',()=>{if(state.playing){stop();render();return;}if(state.cursor===maxCursor())state.cursor=0;state.playing=true;render();timer=setTimeout(tick,state.delay);});
$('speed').addEventListener('change',e=>{state.delay=Number(e.target.value);});
$('copy-link').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);toast('Setup link copied.');}catch{toast('Copy the current address to share this setup.');}});
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.add('visible');toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3000);}
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();render();}});
render();
