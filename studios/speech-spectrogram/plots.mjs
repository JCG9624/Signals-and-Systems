const ink = '#526d7f', grid = '#e3eaf0', orange = '#db6a24';
const stops = ['#0b1233','#271b5c','#5f2379','#a42e75','#dd495a','#f9843d','#fec76b','#fcf5b8'].map(h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16)));
const palette = Array.from({ length:256 }, (_,i) => {
  const t = i/255*(stops.length-1), j = Math.min(stops.length-2,Math.floor(t)), f = t-j;
  return stops[j].map((v,k) => Math.round(v*(1-f)+stops[j+1][k]*f));
});
const images = new WeakMap();

function setup(canvas, bounds) {
  const box = canvas.getBoundingClientRect(), W = Math.max(240,box.width), H = Math.max(90,box.height), dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(W*dpr) || canvas.height !== Math.round(H*dpr)) { canvas.width=Math.round(W*dpr); canvas.height=Math.round(H*dpr); }
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const p={left:51,right:15,top:11,bottom:33};
  const w=W-p.left-p.right,h=H-p.top-p.bottom;
  const x=v=>p.left+(v-bounds.x0)/(bounds.x1-bounds.x0)*w;
  const y=v=>p.top+(bounds.y1-v)/(bounds.y1-bounds.y0)*h;
  ctx.font='12px system-ui, sans-serif';ctx.fillStyle=ink;ctx.lineWidth=1;
  canvas._plot={left:p.left,top:p.top,w,h,x0:bounds.x0,x1:bounds.x1};
  return {ctx,W,H,p,w,h,x,y,b:bounds};
}

function axes(q,{xticks=4,yticks=4,xlabel='Time (s)',ylabel='',dark=false,yformat=null}={}) {
  const {ctx,p,w,h,x,y,b,H,W}=q;
  ctx.save();ctx.font='12px system-ui, sans-serif';ctx.lineWidth=1;
  for(let i=0;i<=xticks;i++) {
    const v=b.x0+(b.x1-b.x0)*i/xticks,px=x(v);
    ctx.strokeStyle=dark?'#ffffff0a':grid;ctx.beginPath();ctx.moveTo(px,p.top);ctx.lineTo(px,p.top+h);ctx.stroke();
    ctx.fillStyle=ink;ctx.textAlign='center';
    const text=b.x1>100?v.toFixed(0):v.toFixed(b.x1-b.x0<0.2?3:2);
    ctx.fillText(text,px,p.top+h+16);
  }
  for(let i=0;i<=yticks;i++) {
    const v=b.y0+(b.y1-b.y0)*i/yticks,py=y(v);
    ctx.strokeStyle=dark?'#ffffff12':grid;ctx.beginPath();ctx.moveTo(p.left,py);ctx.lineTo(p.left+w,py);ctx.stroke();
    ctx.fillStyle=ink;ctx.textAlign='right';ctx.fillText(yformat?yformat(v):v.toFixed(0),p.left-7,py+4);
  }
  ctx.fillStyle=ink;ctx.textAlign='right';ctx.font='11px system-ui, sans-serif';ctx.fillText(xlabel,W-15,H-1);
  if(ylabel){ctx.save();ctx.translate(11,p.top+h/2);ctx.rotate(-Math.PI/2);ctx.textAlign='center';ctx.fillText(ylabel,0,0);ctx.restore();}
  ctx.restore();
}

function clip(q,fn){const{ctx,p,w,h}=q;ctx.save();ctx.beginPath();ctx.rect(p.left,p.top,w,h);ctx.clip();fn();ctx.restore();}

export function waveform(canvas,signal,{time=null,windowMs=0,maxTime=null,labels=false,scale=null,color='#2366a4'}={}) {
  const duration=signal.data.length/signal.fs;
  const ymax=scale||Math.max(.12,...[...Array(50)].map((_,i)=>Math.abs(signal.data[Math.min(signal.data.length-1,Math.floor(i*signal.data.length/50))]||0)));
  // An envelope per display pixel preserves short transients without plotting every sample.
  const q=setup(canvas,{x0:0,x1:maxTime||duration,y0:-ymax,y1:ymax}),{ctx,p,w,h,x,y}=q;
  axes(q,{yticks:2,yformat:v=>v.toFixed(1),ylabel:'Amplitude'});
  clip(q,()=>{
    if(time!==null&&windowMs){ctx.fillStyle='#db6a2420';ctx.fillRect(x(time-windowMs/2000),p.top,x(time+windowMs/2000)-x(time-windowMs/2000),h);}
    ctx.strokeStyle=color;ctx.lineWidth=1;
    ctx.beginPath();
    for(let px=0;px<=w;px++) {
      const a=Math.floor(px/w*q.b.x1*signal.fs),b=Math.min(signal.data.length,Math.max(a+1,Math.ceil((px+1)/w*q.b.x1*signal.fs)));
      if(a>=signal.data.length)continue;
      let lo=1,hi=-1;for(let i=a;i<b;i++){lo=Math.min(lo,signal.data[i]);hi=Math.max(hi,signal.data[i]);}
      ctx.moveTo(p.left+px,y(lo));ctx.lineTo(p.left+px,y(hi));
    }ctx.stroke();
    if(labels){ctx.font='11px system-ui, sans-serif';ctx.textAlign='center';ctx.fillStyle='#466c81';for(const s of signal.segments||[]){const cx=x((s.start+s.end)/2);ctx.fillText(s.label,cx,p.top+11);}}
    if(time!==null){ctx.strokeStyle=orange;ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(x(time),p.top);ctx.lineTo(x(time),p.top+h);ctx.stroke();}
  });
}

function imageFor(spec,range){
  let cache=images.get(spec);if(!cache){cache=new Map();images.set(spec,cache);}if(cache.has(range))return cache.get(range);
  const canvas=document.createElement('canvas');canvas.width=spec.frames;canvas.height=spec.bins;
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(spec.frames,spec.bins);
  for(let m=0;m<spec.frames;m++)for(let k=0;k<spec.bins;k++){
    const db=spec.db[m*spec.bins+k],value=Math.max(0,Math.min(255,Math.round((db+range)/range*255)));
    const ix=((spec.bins-1-k)*spec.frames+m)*4,col=palette[value];
    im.data[ix]=col[0];im.data[ix+1]=col[1];im.data[ix+2]=col[2];im.data[ix+3]=255;
  }
  ctx.putImageData(im,0,0);cache.set(range,canvas);return canvas;
}

export function spectrogram(canvas,spec,{range=75,time=null,reveal=false,maxTime=null,maxFrequency=null}={}) {
  const fmax=maxFrequency||spec.fs/2,q=setup(canvas,{x0:0,x1:maxTime||spec.duration,y0:0,y1:fmax}),{ctx,p,w,h,x}=q;
  ctx.fillStyle='#0b1233';ctx.fillRect(p.left,p.top,w,h);
  clip(q,()=>{
    ctx.imageSmoothingEnabled=false;
    const dt=spec.hop/spec.fs,top=(1-fmax/(spec.fs/2))*spec.bins;
    ctx.drawImage(imageFor(spec,range),0,top,spec.frames,spec.bins-top,x(-dt/2),p.top,x((spec.frames-.5)*dt)-x(-dt/2),h);
    if(reveal&&time!==null){ctx.fillStyle='#0b1233';ctx.fillRect(x(time+dt/2),p.top,w,h);}
    if(time!==null){ctx.strokeStyle='#fff5de';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x(time),p.top);ctx.lineTo(x(time),p.top+h);ctx.stroke();}
  });
  axes(q,{ylabel:'Frequency (Hz)',dark:true,yticks:4});
}

export function lineSpectrum(canvas,series,{range=75,maxFrequency=4000}={}) {
  const q=setup(canvas,{x0:0,x1:maxFrequency,y0:-range,y1:0}),{ctx,p,w,x,y}=q;
  axes(q,{xlabel:'Frequency (Hz)',ylabel:'Magnitude (dB)',yticks:3,xticks:4});
  clip(q,()=>{for(const s of series){
    ctx.strokeStyle=s.color;ctx.lineWidth=s.dash?1.6:1.45;ctx.setLineDash(s.dash||[]);ctx.beginPath();
    const count=Math.floor(maxFrequency/s.fs*s.nfft)+1,step=Math.max(1,Math.floor(count/w));
    for(let k=0;k<count;k+=step){let v=-150;for(let i=k;i<Math.min(k+step,s.db.length);i++)v=Math.max(v,s.db[i]);const px=x(k*s.fs/s.nfft),py=y(v);if(k===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}ctx.stroke();
  }});
}

export function localWaveform(canvas,raw,weighted,fs) {
  let peak=.05;for(const v of raw)peak=Math.max(peak,Math.abs(v)*1.15);
  const ms=raw.length/fs*1000,q=setup(canvas,{x0:-ms/2,x1:ms/2,y0:-peak,y1:peak}),{ctx,x,y}=q;
  axes(q,{xlabel:'Time relative to frame centre (ms)',ylabel:'Amplitude',yticks:2,yformat:v=>v.toFixed(2)});
  clip(q,()=>{for(const [data,color,width] of [[raw,'#b2c0cb',1],[weighted,orange,1.5]]){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();for(let n=0;n<data.length;n++){const px=x((n-raw.length/2)/fs*1000),py=y(data[n]);if(n===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}ctx.stroke();}});
}

export function chartTime(canvas,event){const p=canvas._plot;if(!p)return 0;const rect=canvas.getBoundingClientRect();return p.x0+Math.max(0,Math.min(1,(event.clientX-rect.left-p.left)/p.w))*(p.x1-p.x0);}
