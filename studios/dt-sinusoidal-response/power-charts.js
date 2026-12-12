import {formatNumber as f} from './core.js';
const blue='#1464aa',orange='#d56016',muted='#63778c',grid='#e6ecf3';
function context(canvas){const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio||1;canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.font='12px system-ui';return {c,w,h};}
function line(c,x,y,X,Y,color,width=1,dash=[]){c.beginPath();c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.moveTo(x,y);c.lineTo(X,Y);c.stroke();c.setLineDash([]);}
function text(c,s,x,y,align='center',color=muted){c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y);}
function dot(c,x,y,color,r=3){c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle='#fff';c.fill();c.strokeStyle=color;c.lineWidth=1.7;c.stroke();}
function nice(v){const k=10**Math.floor(Math.log10(Math.max(v,1e-6)));return [1,2,2.5,5,10].find(n=>n*k>=v)*k;}
function powerNumber(v){return v!==0&&(Math.abs(v)<.001||Math.abs(v)>=1e4)?v.toExponential(2).replace('e-','e−'):f(v,4);}
function axes(canvas,peak,maxX,xLabel){
 const {c,w,h}=context(canvas),top=nice((peak>0?peak:1)*1.12),ticks=Array.from({length:5},(_,i)=>top*i/4),L=Math.max(48,...ticks.map(v=>c.measureText(powerNumber(v)).width+12)),R=w-14,T=18,B=h-43,X=n=>L+n/maxX*(R-L),Y=v=>B-v/top*(B-T);
 for(const v of ticks){line(c,L,Y(v),R,Y(v),grid);text(c,powerNumber(v),L-7,Y(v),'right');}
 line(c,L,T,L,B,'#a6b7c8');line(c,L,B,R,B,'#a6b7c8');text(c,xLabel,(L+R)/2,B+34);return {c,L,R,T,B,X,Y};
}
export function squaredSignal(canvas,samples,mean,kind){
 const values=mean===0?samples.map(()=>0):samples;
 const color=kind==='input'?blue:orange,length=Math.min(32,values.length),peak=Math.max(mean,...values.slice(0,length)),{c,L,R,T,B,X,Y}=axes(canvas,peak,length-1,'Sample index n');
 for(let n=0;n<length;n+=8){line(c,X(n),T,X(n),B,grid);text(c,String(n),X(n),B+16);}text(c,String(length-1),X(length-1),B+16);
 line(c,L,Y(mean),R,Y(mean),'#40566e',1.5,[6,5]);
 for(let n=0;n<length;n++){line(c,X(n),Y(0),X(n),Y(values[n]),color,1.8);dot(c,X(n),Y(values[n]),color,3.1);}
}
