import {PI,formatNumber,steadyValue} from './core.js';
const C={blue:'#1464aa',orange:'#d56016',ink:'#233b55',muted:'#63778c',line:'#e6ecf3',violet:'#7755bb'};
function context(canvas){const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio||1;if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);c.font='12px system-ui';c.lineWidth=1;return {c,w,h};}
function line(c,x,y,X,Y,color,width=1,dash=[]){c.beginPath();c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.moveTo(x,y);c.lineTo(X,Y);c.stroke();c.setLineDash([]);}
function dot(c,x,y,color,r=4,ring=false){c.beginPath();c.arc(x,y,r,0,2*PI);c.fillStyle=ring?'#fff':color;c.fill();if(ring){c.strokeStyle=color;c.lineWidth=1.6;c.stroke();}}
function label(c,s,x,y,align='center',color=C.muted){c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y);}
function nice(v){const scale=10**Math.floor(Math.log10(Math.max(v,1e-6)));return [1,2,2.5,5,10].find(x=>x*scale>=v)*scale;}
export function frequencyChart(canvas,curve,chosen,omega,kind,db){
 const {c,w,h}=context(canvas),L=46,R=w-14,T=12,B=h-43,X=v=>L+v/PI*(R-L);
 let lo=0,hi=1,ticks=[];
 if(kind==='phase'){lo=-PI;hi=PI;ticks=[-PI,-PI/2,0,PI/2,PI];}
 else if(db){lo=-50;hi=Math.max(10,Math.ceil(20*Math.log10(Math.max(...curve.map(x=>x.mag),1))/10)*10);for(let i=lo;i<=hi;i+=hi>30?20:10)ticks.push(i);}
 else {hi=nice(Math.max(...curve.map(x=>x.mag),.5)*1.08);ticks=Array.from({length:5},(_,i)=>hi*i/4);}
 const Y=v=>B-(v-lo)/(hi-lo)*(B-T),value=x=>kind==='phase'?x.phase:db?(x.mag===0?lo:Math.max(lo,20*Math.log10(x.mag))):x.mag;
 for(const v of ticks){line(c,L,Y(v),R,Y(v),C.line);label(c,kind==='phase'?formatNumber(v*180/PI,0)+'°':formatNumber(v,1),L-7,Y(v),'right');}
 for(let i=0;i<=4;i++){const x=L+(R-L)*i/4;line(c,x,T,x,B,C.line);label(c,['0','π/4','π/2','3π/4','π'][i],x,B+17);}
 line(c,L,B,R,B,'#a6b7c8');line(c,L,T,L,B,'#a6b7c8');
 c.save();c.beginPath();c.rect(L,T,R-L,B-T);c.clip();c.strokeStyle=C.blue;c.lineWidth=2.2;c.beginPath();let prev=null;
 curve.forEach((v,i)=>{const y=value(v),x=L+i/(curve.length-1)*(R-L);if(y===null){prev=null;return;}if(prev===null||(kind==='phase'&&Math.abs(y-prev)>PI))c.moveTo(x,Y(y));else c.lineTo(x,Y(y));prev=y;});c.stroke();c.restore();
 const sx=X(omega);line(c,sx,T,sx,B,C.orange,1.3,[4,4]);const y=value(chosen);if(y!==null)dot(c,sx,Y(y),C.orange,4,true);
 label(c,'ω (rad/sample)',(L+R)/2,B+34);
}
export function timeChart(canvas,data,s){
 const {c,w,h}=context(canvas),L=43,R=w-12,T=20,B=h-42,N=s.N;
 const peak=Math.max(1,data.h.mag,...data.y.map(Math.abs)),limit=nice(peak*1.16),X=n=>L+n/(N-1)*(R-L),Y=v=>T+(limit-v)/(2*limit)*(B-T);
 for(let i=-2;i<=2;i++){const v=limit*i/2;line(c,L,Y(v),R,Y(v),i===0?'#b4c2d1':C.line);label(c,formatNumber(v,1),L-7,Y(v),'right');}
 const stride=N===24?4:N===48?8:16;
 for(let n=0;n<N;n+=stride){line(c,X(n),T,X(n),B,C.line);label(c,String(n),X(n),B+17);}
 label(c,String(N-1),X(N-1),B+17);label(c,'Sample index n',(L+R)/2,B+34);
 const n=Math.floor(s.cursor);c.fillStyle='#fef0e4';c.fillRect(Math.max(L,X(n)-4),T,8,B-T);
 c.save();c.beginPath();c.rect(L-5,T-5,R-L+10,B-T+10);c.clip();
 if(s.guides){for(const isOutput of [false,true]){c.beginPath();c.setLineDash([2,4]);c.strokeStyle=isOutput?'#df9c6c':'#9ebedb';c.lineWidth=1.2;for(let j=0;j<=800;j++){const t=(N-1)*j/800,v=isOutput?steadyValue(data.h,s.w,t):Math.cos(s.w*t);j?c.lineTo(X(t),Y(v)):c.moveTo(X(t),Y(v));}c.stroke();c.setLineDash([]);}}

 for(let i=0;i<N;i++){line(c,X(i),Y(0),X(i),Y(data.x[i]),C.blue,2.1);dot(c,X(i),Y(data.x[i]),C.blue,3.7,true);line(c,X(i),Y(0),X(i),Y(data.y[i]),C.orange,1.3);dot(c,X(i),Y(data.y[i]),C.orange,2.5);}
 c.restore();line(c,X(n),T,X(n),B,'#7a8fa6',1,[3,3]);dot(c,X(n),Y(data.x[n]),C.blue,5.1,true);dot(c,X(n),Y(data.y[n]),C.orange,3.6);
 label(c,`±${formatNumber(limit)} · shared scale`,R,T-10,'right',C.muted);
}
function vector(c,cx,cy,dx,dy,color,width=2){line(c,cx,cy,cx+dx,cy+dy,color,width);const a=Math.atan2(dy,dx),len=7;line(c,cx+dx,cy+dy,cx+dx-len*Math.cos(a-.45),cy+dy-len*Math.sin(a-.45),color,width);line(c,cx+dx,cy+dy,cx+dx-len*Math.cos(a+.45),cy+dy-len*Math.sin(a+.45),color,width);}
export function phasorChart(canvas,h,w0,cursor){
 const {c,w,h:height}=context(canvas),cx=w/2,cy=height/2,rad=Math.min(w,height)/2-25,max=Math.max(1,h.mag)*1.12,k=rad/max,angle=w0*cursor;
 line(c,15,cy,w-15,cy,'#bdcbd9');line(c,cx,20,cx,height-17,'#bdcbd9');label(c,'Re',w-16,cy+14,'right');label(c,'Im',cx+8,13,'left');
 c.beginPath();c.arc(cx,cy,k,0,2*PI);c.strokeStyle='#b7cde1';c.setLineDash([3,4]);c.stroke();c.setLineDash([]);
 const ix=Math.cos(angle),iy=Math.sin(angle),ox=h.re*ix-h.im*iy,oy=h.re*iy+h.im*ix;
 if(h.phase!==null&&Math.abs(h.phase)>.02){c.beginPath();c.arc(cx,cy,19,-angle,-angle-h.phase,h.phase>0);c.strokeStyle=C.violet;c.lineWidth=2;c.stroke();}
 line(c,cx+ix*k,cy-iy*k,cx+ix*k,cy,C.blue,1,[2,3]);line(c,cx+ox*k,cy-oy*k,cx+ox*k,cy,C.orange,1,[2,3]);
 vector(c,cx,cy,ix*k,-iy*k,C.blue,2.6);if(h.mag>1e-10)vector(c,cx,cy,ox*k,-oy*k,C.orange,2.1);else dot(c,cx,cy,C.orange,4);
 dot(c,cx+ix*k,cy,C.blue,3.4,true);dot(c,cx+ox*k,cy,C.orange,2.7);
 label(c,`Unit circle: |x| = 1`,cx,height-5,'center');
}
