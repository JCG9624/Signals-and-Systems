import {readPCM,assemble,reverseSignal,stft,fullSpectrum,frameSamples} from './dsp.mjs';
import {waveform,spectrogram,lineSpectrum,localWaveform,chartTime} from './plots.mjs';
import {syncWindowPreview} from './window-preview.mjs';

const $=id=>document.getElementById(id),words=['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine'];
const sequences={seq123:[1,2,3],seq321:[3,2,1],seq012:[0,1,2],seqall:[0,1,2,3,4,5,6,7,8,9]};
const titles={seq123:'One, two, three',seq321:'Three, two, one',seq012:'Zero, one, two',seqall:'Zero to nine'};
const sounds=[...Object.keys(sequences),...words.map((_,i)=>String(i))],views=['build','compare','resolution','why'];
const params=new URLSearchParams(location.search),choice=(name,list,fallback)=>list.includes(params.get(name))?params.get(name):fallback;
const number=(name,min,max,fallback)=>params.has(name)&&Number.isFinite(+params.get(name))?Math.max(min,Math.min(max,+params.get(name))):fallback;
const state={view:choice('view',views,'build'),sound:choice('sound',sounds,'seq123'),speaker:choice('speaker',['jackson','nicolas'],'jackson'),ms:Math.round(number('w',8,100,25)),hop:+choice('hop',['1','2','5','10','20'],'5'),window:choice('window',['hann','hamming','rect'],'hann'),pad:+choice('pad',['1','2','4'],'1'),range:+choice('range',['50','65','75','90'],'75'),frame:Math.round(number('frame',0,1e5,60)),reveal:false,short:8,long:64,a:choice('a',sounds,'3'),b:choice('b',sounds,'6'),sa:choice('sa',['jackson','nicolas'],'jackson'),sb:choice('sb',['jackson','nicolas'],'jackson')};
const bank=new Map(),specCache=new Map(),globalCache=new Map();
let active,activeSpec,reversed,revSpec,compA,compB,compSpecA,compSpecB,shortSpec,longSpec,uploaded;
let context,playback=null,scan=null,raf=0,loadEpoch=0,compareEpoch=0,toastTimer,changeTimer;
const colours={blue:'#2366a4',orange:'#db6a24'};
const frameTime=()=>activeSpec?state.frame*activeSpec.hop/activeSpec.fs:0;
const seconds=s=>`${s.toFixed(3)} s`;
const options=(extra={})=>({ms:state.ms,hop:state.hop,window:state.window,pad:state.pad,...extra});

async function recording(d,speaker){
  const key=`${speaker}:${d}`;
  if(!bank.has(key))bank.set(key,(async()=>{const r=await fetch(new URL(`./assets/audio/${d}_${speaker}_0.wav`,import.meta.url));if(!r.ok)throw new Error(`Could not load the recording of ${words[d]}. Please reload the page.`);const p=readPCM(await r.arrayBuffer());return{...p,id:key,title:words[d],speaker,segments:[{start:0,end:p.data.length/p.fs,label:words[d].toLowerCase()}]};})());
  return bank.get(key);
}
async function getSignal(sound,speaker){
  if(sound==='upload'){if(!uploaded)throw new Error('Open an audio file first.');return uploaded;}
  if(!sequences[sound])return recording(+sound,speaker);
  const key=`${speaker}:${sound}`;
  if(!bank.has(key))bank.set(key,(async()=>({...assemble(await Promise.all(sequences[sound].map(d=>recording(d,speaker))),sequences[sound].map(d=>words[d].toLowerCase())),id:key,title:titles[sound],speaker}))());
  return bank.get(key);
}
function spectrum(signal){if(!globalCache.has(signal.id))globalCache.set(signal.id,fullSpectrum(signal));return globalCache.get(signal.id);}
function transform(signal,opts=options()){
  const key=signal.id+JSON.stringify(opts);
  if(!specCache.has(key)){if(specCache.size>20)specCache.delete(specCache.keys().next().value);specCache.set(key,stft(signal,opts));}
  return specCache.get(key);
}
function peak(signal){if(!signal.peak){let p=.1;for(const v of signal.data)p=Math.max(p,Math.abs(v));signal.peak=p*1.12;}return signal.peak;}
function series(signal,color,dash){return{...spectrum(signal),color,dash};}
function toast(text){$('toast').textContent=text;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3200);}
function fail(e){console.error(e);$('error').textContent=e.message||'Something went wrong. Please reload the page.';$('error').hidden=false;}

function syncSettings(){
  syncWindowPreview(state.window,{view:state.view,ms:state.ms,short:state.short,long:state.long});
  document.querySelector('.studio-layout').classList.toggle('compare-mode',state.view==='compare');
  document.querySelector('.analysis-controls').classList.toggle('resolution-mode',state.view==='resolution');
  $('speaker').value=state.speaker;$('window-ms').value=state.ms;$('window-label').textContent=`${state.ms} ms`;$('hop').value=state.hop;$('window-type').value=state.window;$('padding').value=state.pad;$('db-range').value=state.range;
  $('compare-a').value=state.a;$('compare-b').value=state.b;$('speaker-a').value=state.sa;$('speaker-b').value=state.sb;
  $('reveal').checked=state.reveal;
  for(const el of document.querySelectorAll('[data-sound]')){el.classList.toggle('active',el.dataset.sound===state.sound);el.setAttribute('aria-pressed',String(el.dataset.sound===state.sound));}
  $('upload-choice').classList.toggle('active',state.sound==='upload');
  for(const v of views){const selected=v===state.view;$(v).hidden=!selected;$(`tab-${v}`).setAttribute('aria-selected',String(selected));$(`tab-${v}`).tabIndex=selected?0:-1;}
  // The dedicated window experiment uses its two local window lengths and a fixed hop.
  $('window-ms').disabled=state.view==='resolution';$('hop').disabled=state.view==='resolution';
  if(active){$('current-title').textContent=active.title;$('current-meta').textContent=`${(active.data.length/active.fs).toFixed(2)} s · ${(active.fs/1000).toFixed(0)} kHz · ${active.speaker==='local'?'your recording':state.speaker}`;}
}
function syncMeta(){
  if(!activeSpec)return;
  if(state.view==='resolution'){$('analysis-meta').textContent=`Compare ${state.short} ms and ${state.long} ms windows · 2 ms hop · ${(active.fs/1000).toFixed(0)} kHz sample rate · shared colour reference`;return;}
  if(state.view==='compare'&&compSpecA&&compSpecB){$('analysis-meta').textContent=`${state.ms} ms windows · ${compSpecA.nfft}-point FFT · ${state.hop} ms hop · A: ${compSpecA.frames} frames · B: ${compSpecB.frames} frames · shared colour reference`;return;}
  const overlap=100*(1-activeSpec.hop/activeSpec.M);
  $('analysis-meta').textContent=`${activeSpec.M} samples per window · ${activeSpec.nfft}-point FFT · Δf = ${(active.fs/activeSpec.nfft).toFixed(1)} Hz · ${overlap>=0?`${overlap.toFixed(0)}% overlap`:`${(-overlap).toFixed(0)}% gap between windows`} · ${activeSpec.frames} frames`;
}
function syncFrame(){
  if(!activeSpec)return;state.frame=Math.max(0,Math.min(activeSpec.frames-1,state.frame));
  $('position').max=activeSpec.frames-1;$('position').value=state.frame;$('position-value').textContent=seconds(frameTime());
  $('frame-label').textContent=seconds(frameTime());$('colour-label').textContent=`−${state.range} to 0 dB`;
  $('prev-frame').disabled=state.frame===0;$('next-frame').disabled=state.frame===activeSpec.frames-1;
  $('position').setAttribute('aria-valuetext',`${seconds(frameTime())}, frame ${state.frame+1} of ${activeSpec.frames}`);
}
function paintMain(){
  if(!active||!activeSpec||state.view!=='build')return;syncFrame();const time=frameTime();
  waveform($('main-wave'),active,{time,windowMs:state.ms,labels:true,scale:peak(active)});
  spectrogram($('main-spec'),activeSpec,{range:state.range,time,reveal:state.reveal});
  const {raw,weighted}=frameSamples(active,activeSpec,state.frame);localWaveform($('frame-wave'),raw,weighted,active.fs);
  lineSpectrum($('frame-spectrum'),[{...spectrum(active),color:'#7fa1c5'}, {db:activeSpec.db.subarray(state.frame*activeSpec.bins,(state.frame+1)*activeSpec.bins),nfft:activeSpec.nfft,fs:active.fs,color:colours.orange}],{range:state.range,maxFrequency:active.fs/2});
}
function paintCompare(){
  if(!compA||!compB||state.view!=='compare')return;
  const maxTime=Math.max(compA.data.length/compA.fs,compB.data.length/compB.fs),scale=Math.max(peak(compA),peak(compB));
  for(const [tag,signal,spec] of [['a',compA,compSpecA],['b',compB,compSpecB]]){
    const time=playback?.target===tag?playbackTime():null;
    waveform($(`compare-wave-${tag}`),signal,{maxTime,scale,time,color:tag==='a'?colours.blue:colours.orange});
    spectrogram($(`compare-spec-${tag}`),spec,{range:state.range,maxTime,time});
  }
  lineSpectrum($('compare-global'),[series(compA,colours.blue),series(compB,colours.orange)],{range:state.range,maxFrequency:Math.min(compA.fs,compB.fs)/2});
}
function paintResolution(){
  if(!shortSpec||!longSpec||state.view!=='resolution')return;
  const time=playback?.target==='resolution'?playbackTime():null;
  spectrogram($('short-spec'),shortSpec,{range:state.range,time});spectrogram($('long-spec'),longSpec,{range:state.range,time});
  $('short-info').textContent=`${shortSpec.M} samples · ${shortSpec.nfft}-point FFT · bin spacing ${(active.fs/shortSpec.nfft).toFixed(1)} Hz`;
  $('long-info').textContent=`${longSpec.M} samples · ${longSpec.nfft}-point FFT · bin spacing ${(active.fs/longSpec.nfft).toFixed(1)} Hz`;
}
function paintWhy(){
  if(!reversed||state.view!=='why')return;
  for(const [name,signal,spec] of [['original',active,activeSpec],['reverse',reversed,revSpec]]){
    const time=playback?.target===name?playbackTime():null;
    waveform($(`${name}-wave`),signal,{scale:peak(active),time});spectrogram($(`${name}-spec`),spec,{range:state.range,time});
  }
  lineSpectrum($('reverse-global'),[series(active,colours.blue),series(reversed,colours.orange,[4,4])],{range:state.range,maxFrequency:active.fs/2});
  const a=spectrum(active).amp,b=spectrum(reversed).amp;let error=0,max=1e-20;
  for(let k=0;k<a.length;k++){error=Math.max(error,Math.abs(a[k]-b[k]));max=Math.max(max,a[k]);}
  $('reversal-error').textContent=`Maximum magnitude difference / peak: ${(error/max).toExponential(1)} · equal to numerical precision`;
}
function paint(){if(state.view==='build')paintMain();if(state.view==='compare')paintCompare();if(state.view==='resolution')paintResolution();if(state.view==='why')paintWhy();}
async function prepareView(){
  if(!active)return;activeSpec=transform(active);state.frame=Math.min(state.frame,activeSpec.frames-1);
  if(state.view==='why'){reversed=reverseSignal(active);revSpec=transform(reversed);}
  if(state.view==='resolution'){shortSpec=transform(active,options({ms:state.short,hop:2}));longSpec=transform(active,options({ms:state.long,hop:2}));}
  if(state.view==='compare')await loadCompare();syncSettings();syncMeta();paint();
}
async function loadActive(){
  const epoch=++loadEpoch;stopAll();document.body.classList.add('busy');$('error').hidden=true;
  try{const signal=await getSignal(state.sound,state.speaker);if(epoch!==loadEpoch)return;active=signal;await prepareView();if(epoch!==loadEpoch)return;syncSettings();writeURL();}
  catch(e){if(epoch===loadEpoch)fail(e);}finally{if(epoch===loadEpoch)document.body.classList.remove('busy');}
}
async function loadCompare(){
  const epoch=++compareEpoch;
  const [a,b]=await Promise.all([getSignal(state.a,state.sa),getSignal(state.b,state.sb)]);if(epoch!==compareEpoch)return;
  compA=a;compB=b;compSpecA=transform(a);compSpecB=transform(b);syncMeta();paintCompare();
}
function writeURL(){
  const p=new URLSearchParams({view:state.view,sound:state.sound==='upload'?'seq123':state.sound,speaker:state.speaker,w:state.ms,hop:state.hop,window:state.window,pad:state.pad,range:state.range,frame:state.frame});
  if(state.view==='compare')for(const k of ['a','b','sa','sb'])p.set(k,state[k]);
  if(state.view==='resolution'){p.set('short',state.short);p.set('long',state.long);}
  history.replaceState(null,'',`${location.pathname}?${p}`);
}
function stopAll(){
  cancelAnimationFrame(raf);raf=0;scan=null;
  if(playback){playback.source.onended=null;try{playback.source.stop();}catch{}playback=null;}
  $('play-speech').innerHTML='<span class="play-icon" aria-hidden="true">▶</span> Play speech';$('animate').textContent='Animate STFT';
  $('play-a').textContent='Play A';$('play-b').textContent='Play B';$('play-original').textContent='Play original';$('play-reverse').textContent='Play reversed';$('play-resolution').textContent='Play current speech';
}
function playbackTime(){return playback?Math.min(playback.signal.data.length/playback.signal.fs,context.currentTime-playback.started):0;}
function audioContext(){if(!context)context=new(window.AudioContext||window.webkitAudioContext)();return context;}
async function play(signal,target){
  if(!signal)return;if(playback?.target===target){stopAll();paint();return;}stopAll();
  try{
    const ctx=audioContext();await ctx.resume();const buf=ctx.createBuffer(1,signal.data.length,signal.fs);buf.copyToChannel(signal.data,0);
    const source=ctx.createBufferSource();source.buffer=buf;source.connect(ctx.destination);
    playback={source,signal,target,started:ctx.currentTime};source.onended=()=>{if(playback?.source!==source)return;if(target==='build')state.frame=activeSpec.frames-1;stopAll();paint();};source.start();
    const button={build:'play-speech',a:'play-a',b:'play-b',original:'play-original',reverse:'play-reverse',resolution:'play-resolution'}[target];$(button).textContent='Stop audio';
    if(target==='build')state.frame=0;
    function tick(){if(!playback)return;if(target==='build')state.frame=Math.min(activeSpec.frames-1,Math.round(playbackTime()*active.fs/activeSpec.hop));paint();raf=requestAnimationFrame(tick);}tick();
  }catch(e){stopAll();fail(e);}
}
function animate(){
  if(!activeSpec)return;if(scan){stopAll();paintMain();return;}stopAll();
  if(state.frame>=activeSpec.frames-1||!state.reveal)state.frame=0;
  state.reveal=true;$('reveal').checked=true;scan={start:performance.now(),from:frameTime()};$('animate').textContent='Pause scan';
  function tick(now){if(!scan)return;const t=scan.from+(now-scan.start)/1000*.22;state.frame=Math.min(activeSpec.frames-1,Math.floor(t*active.fs/activeSpec.hop));paintMain();if(state.frame===activeSpec.frames-1){stopAll();paintMain();return;}raf=requestAnimationFrame(tick);}raf=requestAnimationFrame(tick);
}
function seek(frame){stopAll();state.frame=Math.max(0,Math.min(activeSpec.frames-1,Math.round(frame)));paintMain();writeURL();}
async function setView(view){stopAll();state.view=view;syncSettings();try{await prepareView();writeURL();}catch(e){fail(e);}}

$('digit-bank').innerHTML=words.map((word,i)=>`<button type="button" data-sound="${i}" aria-label="Choose the spoken word ${word}">${i}</button>`).join('');
for(const id of ['compare-a','compare-b'])for(const s of sounds){const o=document.createElement('option');o.value=s;o.textContent=titles[s]||words[+s];$(id).append(o);}
for(const el of document.querySelectorAll('[data-sound]'))el.addEventListener('click',()=>{state.sound=el.dataset.sound;state.frame=60;state.reveal=false;syncSettings();loadActive();});
$('speaker').addEventListener('change',e=>{state.speaker=e.target.value;state.frame=60;loadActive();});
for(const el of document.querySelectorAll('[data-view]'))el.addEventListener('click',()=>setView(el.dataset.view));
document.querySelector('.tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();let i=views.indexOf(state.view);i=e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowRight'?1:3))%4;$(`tab-${views[i]}`).focus();setView(views[i]);});
async function settingsChanged(){stopAll();try{await prepareView();writeURL();}catch(e){fail(e);}}
$('window-ms').addEventListener('input',e=>{state.ms=+e.target.value;$('window-label').textContent=`${state.ms} ms`;clearTimeout(changeTimer);changeTimer=setTimeout(settingsChanged,70);});
for(const [id,key] of [['hop','hop'],['window-type','window'],['padding','pad'],['db-range','range']])$(id).addEventListener('change',e=>{state[key]=key==='window'?e.target.value:+e.target.value;settingsChanged();});
$('position').addEventListener('input',e=>{if(activeSpec)seek(+e.target.value);});
$('prev-frame').addEventListener('click',()=>activeSpec&&seek(state.frame-1));$('next-frame').addEventListener('click',()=>activeSpec&&seek(state.frame+1));
for(const id of ['main-wave','main-spec'])$(id).addEventListener('pointerdown',e=>{if(activeSpec)seek(chartTime($(id),e)*active.fs/activeSpec.hop);});
$('reveal').addEventListener('change',e=>{state.reveal=e.target.checked;paintMain();});
$('show-all').addEventListener('click',()=>{stopAll();state.reveal=false;$('reveal').checked=false;paintMain();});
$('animate').addEventListener('click',animate);$('play-speech').addEventListener('click',()=>play(active,'build'));
$('play-a').addEventListener('click',()=>play(compA,'a'));$('play-b').addEventListener('click',()=>play(compB,'b'));
$('play-original').addEventListener('click',()=>play(active,'original'));$('play-reverse').addEventListener('click',()=>play(reversed,'reverse'));$('play-resolution').addEventListener('click',()=>play(active,'resolution'));
for(const [id,key] of [['compare-a','a'],['compare-b','b'],['speaker-a','sa'],['speaker-b','sb']])$(id).addEventListener('change',async e=>{stopAll();state[key]=e.target.value;document.querySelectorAll('[data-pair]').forEach(el=>el.classList.remove('active'));try{await loadCompare();writeURL();}catch(err){fail(err);}});
for(const el of document.querySelectorAll('[data-pair]'))el.addEventListener('click',async()=>{
  stopAll();const type=el.dataset.pair;
  if(type==='words')Object.assign(state,{a:'3',b:'6',sa:state.speaker,sb:state.speaker});
  if(type==='speakers')Object.assign(state,{a:'6',b:'6',sa:'jackson',sb:'nicolas'});
  if(type==='order')Object.assign(state,{a:'seq123',b:'seq321',sa:state.speaker,sb:state.speaker});
  document.querySelectorAll('[data-pair]').forEach(p=>p.classList.toggle('active',p===el));
  $('compare-insight').innerHTML=type==='order'?'<b>The same words can tell a different story.</b><p>Here the original word recordings are reassembled in a different order. Follow their local patterns in time. Their whole-record spectra are not mathematically identical; the exact matching example is in “Why one FFT falls short”.</p>':type==='speakers'?'<b>Same label, different voices.</b><p>Compare pitch, timing and pronunciation. A recogniser needs to tolerate this variation while preserving the distinction between words.</p>':'<b>Speech has a changing spectral signature.</b><p>Compare voiced regions with the noisier consonants. In “six”, look for the changing noisy and voiced regions. The exact pattern depends on the speaker.</p>';
  syncSettings();try{await loadCompare();writeURL();}catch(e){fail(e);}
});
state.short=+choice('short',['8','12','16'],'8');state.long=+choice('long',['40','64','100'],'64');$('short-ms').value=state.short;$('long-ms').value=state.long;
for(const [id,key] of [['short-ms','short'],['long-ms','long']])$(id).addEventListener('change',e=>{state[key]=+e.target.value;settingsChanged();});
$('share').addEventListener('click',async()=>{writeURL();if(state.sound==='upload'){toast('Local audio is not included in setup links. This link will open the built-in speech example.');return;}try{await navigator.clipboard.writeText(location.href);toast('Setup link copied.');}catch{toast('Copy the current browser address to share this setup.');}});
$('audio-upload').addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file)return;stopAll();
  if(file.size>30e6){toast('Please choose an audio file smaller than 30 MB.');e.target.value='';return;}
  try{
    const offline=new OfflineAudioContext(1,1,16000),buf=await offline.decodeAudioData(await file.arrayBuffer());
    const length=Math.min(buf.length,160000),data=new Float32Array(length);
    for(let c=0;c<buf.numberOfChannels;c++){const channel=buf.getChannelData(c);for(let n=0;n<length;n++)data[n]+=channel[n]/buf.numberOfChannels;}
    uploaded={id:`upload-${Date.now()}`,title:file.name,fs:16000,data,speaker:'local',segments:[]};state.sound='upload';state.frame=60;
    $('upload-choice').hidden=false;$('upload-choice').textContent=file.name;await loadActive();toast(buf.duration>10?'Using the first 10 seconds of your audio.':'Your audio is ready to explore.');
  }catch{toast('This audio could not be decoded. Try a WAV or MP3 file.');}finally{e.target.value='';}
});
$('upload-choice').addEventListener('click',()=>{state.sound='upload';loadActive();});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(paint,80);});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAll();});
syncSettings();loadActive();
