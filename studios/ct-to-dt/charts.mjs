import {TAU,clamp} from './numerics.mjs?v=9f44393422ba';

export const COLOURS={ct:'#d46b16',ink:'#192e45',muted:'#607386',grid:'#e5ecf1'};
export function fmt(x,d=3){if(!Number.isFinite(x))return Number.isNaN(x)?'undefined':x<0?'−∞':'∞';if(Math.abs(x)<1e-12)return '0';if(Math.abs(x)>=1e5||Math.abs(x)<1e-4)return x.toExponential(2).replace('e-','e−');return String(Number(x.toFixed(d))).replace('-','−');}
export function niceStep(span,target=5){const raw=Math.max(span,1e-12)/target,p=10**Math.floor(Math.log10(raw)),n=raw/p;return(n<=1?1:n<=2?2:n<=5?5:10)*p;}
function setup(canvas){const r=canvas.getBoundingClientRect();if(r.width<2||r.height<2)return null;const d=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(r.width*d)||canvas.height!==Math.round(r.height*d)){canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d);}const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,r.width,r.height);c.font='12px system-ui';c.textBaseline='middle';return {c,w:r.width,h:r.height};}
function line(c,x1,y1,x2,y2){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
export function chartBox(canvas){const r=canvas.getBoundingClientRect();return {x:58,y:13,w:r.width-76,h:r.height-58};}
export function xFromPointer(canvas,clientX,bounds,log=false){const r=canvas.getBoundingClientRect(),b=chartBox(canvas),f=clamp((clientX-r.left-b.x)/b.w,0,1);return log?bounds.xmin*(bounds.xmax/bounds.xmin)**f:bounds.xmin+f*(bounds.xmax-bounds.xmin);}
export function lineChart(canvas,{series,bounds,xLog=false,xLabel='',yStep,shadeFrom,cursorX,breakJump,zeroLine=true}){
  const v=setup(canvas);if(!v)return;const {c,w,h}=v,b=chartBox(canvas),{xmin,xmax,ymin,ymax}=bounds;
  const X=x=>b.x+(xLog?Math.log(x/xmin)/Math.log(xmax/xmin):(x-xmin)/(xmax-xmin))*b.w,Y=y=>b.y+(ymax-y)/(ymax-ymin)*b.h;
  c.font='12px system-ui';c.fillStyle=COLOURS.muted;
  if(Number.isFinite(shadeFrom)&&shadeFrom<xmax){const start=Math.max(b.x,X(Math.max(shadeFrom,xmin)));c.fillStyle='#e7ecf37a';c.fillRect(start,b.y,b.x+b.w-start,b.h);c.fillStyle='#7a8898';c.textAlign='right';if(b.x+b.w-start>100)c.fillText('Above Nyquist',b.x+b.w-8,b.y+12);}
  const step=yStep||niceStep(ymax-ymin,5);
  for(let y=Math.ceil(ymin/step)*step,i=0;y<=ymax+step*.001&&i<30;y+=step,i++){c.strokeStyle=Math.abs(y)<step*1e-8&&zeroLine?'#b6c5d0':COLOURS.grid;c.lineWidth=1;line(c,b.x,Y(y),b.x+b.w,Y(y));c.fillStyle=COLOURS.muted;c.textAlign='right';c.fillText(fmt(y,3),b.x-8,Y(y));}
  let ticks=[];
  if(xLog){for(let decade=Math.floor(Math.log10(xmin));decade<=Math.ceil(Math.log10(xmax));decade++)for(const n of [1,2,5]){const x=n*10**decade;if(x>=xmin*(1-1e-9)&&x<=xmax*(1+1e-9))ticks.push(x);}ticks=ticks.filter((x,i,arr)=>i===0||X(x)-X(arr[i-1])>37);}
  else{const s=niceStep(xmax-xmin,6);for(let x=Math.ceil(xmin/s)*s,i=0;x<=xmax+s*.001&&i<25;x+=s,i++)ticks.push(x);}
  for(const x of ticks){c.strokeStyle=COLOURS.grid;c.lineWidth=1;line(c,X(x),b.y,X(x),b.y+b.h);c.fillStyle=COLOURS.muted;c.textAlign='center';c.fillText(fmt(x,3),X(x),b.y+b.h+16);}
  c.textAlign='right';c.fillText(xLabel,b.x+b.w,h-8);
  c.save();c.beginPath();c.rect(b.x,b.y,b.w,b.h);c.clip();
  for(const s of series){
    c.strokeStyle=s.colour;c.fillStyle=s.colour;c.globalAlpha=s.opacity??1;c.lineWidth=s.width??2;c.setLineDash(s.dash??[]);
    if(s.line!==false){c.beginPath();let open=false,last=null;for(const p of s.data){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||xLog&&p.x<=0){open=false;last=null;continue;}if(breakJump&&last&&Math.abs(p.y-last.y)>breakJump)open=false;const x=X(p.x),y=Y(p.y);if(open){if(s.stairs)c.lineTo(x,Y(last.y));c.lineTo(x,y);}else{c.moveTo(x,y);open=true;}last=p;}c.stroke();}
    c.setLineDash([]);
    if(s.points||s.stems){const stride=Math.max(1,Math.ceil(s.data.length/(s.maxPoints||150)));c.lineWidth=.9;for(let i=0;i<s.data.length;i+=stride){const p=s.data[i];if(!Number.isFinite(p.y)||p.x<xmin||p.x>xmax)continue;const x=X(p.x),y=Y(p.y);if(s.stems)line(c,x,Y(0),x,y);if(s.points){c.beginPath();c.arc(x,y,s.pointSize??2.8,0,TAU);c.fill();}}}
  }
  c.globalAlpha=1;c.setLineDash([]);
  if(Number.isFinite(shadeFrom)&&shadeFrom>=xmin&&shadeFrom<=xmax){c.strokeStyle='#8e9ba9';c.lineWidth=1.2;c.setLineDash([5,4]);line(c,X(shadeFrom),b.y,X(shadeFrom),b.y+b.h);c.setLineDash([]);}
  if(Number.isFinite(cursorX)&&cursorX>=xmin&&cursorX<=xmax){c.strokeStyle='#9eb0bd';c.lineWidth=1;c.setLineDash([3,4]);line(c,X(cursorX),b.y,X(cursorX),b.y+b.h);c.setLineDash([]);for(const s of series){const p=s.probe;if(p&&Number.isFinite(p.y)){c.fillStyle=s.colour;c.beginPath();c.arc(X(cursorX),Y(p.y),3.6,0,TAU);c.fill();}}}
  c.restore();
}

export function plane(canvas,{range=1.5,marks=[],unitCircle=false,exponentialRings=[],reference=[],region=null,nyquistBand=null}){
  const v=setup(canvas);if(!v)return;const {c,w,h}=v,box={x:17,y:23,w:w-29,h:h-45},k=Math.min(box.w-23,box.h-15)/(2*range),ox=box.x+box.w/2,oy=box.y+box.h/2,X=x=>ox+k*x,Y=y=>oy-k*y;
  c.save();c.beginPath();c.rect(box.x,box.y,box.w,box.h);c.clip();
  if(unitCircle){c.fillStyle='#f0f8f4';c.beginPath();c.arc(ox,oy,k,0,TAU);c.fill();}
  if(region){c.fillStyle='#dcefe383';if(region.type==='half')c.fillRect(box.x,box.y,ox-box.x,box.h);else{c.beginPath();if(region.type==='outside')c.rect(box.x,box.y,box.w,box.h);c.arc(X(region.center),oy,region.radius*k,0,TAU,region.type==='outside');c.fill(region.type==='outside'?'evenodd':'nonzero');}}
  const step=niceStep(2*range,6);c.strokeStyle=COLOURS.grid;c.lineWidth=1;
  for(let t=Math.ceil(-range/step)*step;t<=range+step*.001;t+=step){line(c,X(t),box.y,X(t),box.y+box.h);line(c,box.x,Y(t),box.x+box.w,Y(t));}
  if(exponentialRings.length){c.strokeStyle='#b8cac180';c.setLineDash([3,5]);for(const radius of exponentialRings){c.beginPath();c.arc(ox,oy,radius*k,0,TAU);c.stroke();}for(let i=0;i<8;i++)line(c,ox,oy,X(Math.cos(i*Math.PI/4)),Y(Math.sin(i*Math.PI/4)));c.setLineDash([]);}
  if(nyquistBand&&nyquistBand<range){c.strokeStyle='#8d9faf';c.setLineDash([5,5]);line(c,box.x,Y(nyquistBand),box.x+box.w,Y(nyquistBand));line(c,box.x,Y(-nyquistBand),box.x+box.w,Y(-nyquistBand));c.setLineDash([]);c.fillStyle='#718294';c.textAlign='left';c.font='11px system-ui';c.fillText('π/Tₛ',box.x+5,Y(nyquistBand)-9);c.fillText('−π/Tₛ',box.x+5,Y(-nyquistBand)+10);}
  c.strokeStyle='#a1b2bf';c.lineWidth=1;line(c,box.x,oy,box.x+box.w,oy);line(c,ox,box.y,ox,box.y+box.h);
  if(unitCircle){c.strokeStyle='#6b8492';c.lineWidth=1.5;c.setLineDash([5,4]);c.beginPath();c.arc(ox,oy,k,0,TAU);c.stroke();c.setLineDash([]);}
  c.strokeStyle='#768996';c.lineWidth=1;c.setLineDash([2,3]);for(const p of reference){c.beginPath();c.arc(X(p.re),Y(p.im),9,0,TAU);c.stroke();}c.setLineDash([]);
  const groups=[];for(const m of marks){let group=groups.find(g=>Math.hypot(g[0].point.re-m.point.re,g[0].point.im-m.point.im)<1e-6*range&&g[0].kind===m.kind);if(!group){group=[];groups.push(group);}group.push(m);}
  for(const group of groups){const m=group.find(x=>x.selected)||group[0],x=X(m.point.re),y=Y(m.point.im),unique=[...new Map(group.map(q=>[q.id,q])).values()];c.strokeStyle=m.colour;c.fillStyle='white';c.lineWidth=m.selected?2.6:2;
    if(m.kind==='zero'){c.beginPath();c.arc(x,y,5.5,0,TAU);c.fill();c.stroke();}else{line(c,x-5,y-5,x+5,y+5);line(c,x+5,y-5,x-5,y+5);}
    if(unique.length>1){unique.forEach((q,i)=>{c.strokeStyle=q.colour;c.lineWidth=2.3;c.beginPath();c.arc(x,y,10,TAU*i/unique.length+.13,TAU*(i+1)/unique.length-.13);c.stroke();});}
    if(m.label){c.font='12px system-ui';c.fillStyle=m.colour;c.textAlign=x>w*.7?'right':'left';c.fillText(m.label,x+(x>w*.7?-10:10),y-12);}
  }
  c.restore();c.font='12px system-ui';c.fillStyle=COLOURS.muted;c.textAlign='center';
  for(let t=Math.ceil(-range/step)*step;t<=range+step*.001;t+=step)if(Math.abs(t)>step*1e-7)c.fillText(fmt(t,2),X(t),Math.min(h-19,oy+15));
  c.textAlign='right';for(let t=Math.ceil(-range/step)*step;t<=range+step*.001;t+=step)if(Math.abs(t)>step*1e-7)c.fillText(fmt(t,2),Math.max(28,ox-7),Y(t));
  c.textAlign='left';c.fillText('0',ox+5,oy+14);
}
