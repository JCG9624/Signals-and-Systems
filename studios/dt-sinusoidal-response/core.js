export const PI = Math.PI;
export const systems = [
  {id:'difference',name:'First difference',group:'From the slides',description:'Subtract the previous sample. Slow changes cancel; fast changes are emphasised.',equation:'y[n] = x[n] − x[n−1]',transfer:'1 − e<sup>−jω</sup>',coeff:()=>({b:[1,-1],a:[1]})},
  {id:'average2',name:'Two-sample average',group:'From the slides',description:'Average neighbouring samples. Constant inputs pass; alternating samples cancel.',equation:'y[n] = ½(x[n] + x[n−1])',transfer:'½(1 + e<sup>−jω</sup>)',coeff:()=>({b:[.5,.5],a:[1]})},
  {id:'recursive',name:'First-order recursion',group:'From the slides',description:'Positive feedback favours low frequencies; negative feedback favours frequencies near π.',equation:'y[n] = a y[n−1] + x[n]',transfer:'<span class="frac"><span>1</span><span>1 − a e<sup>−jω</sup></span></span>',params:[{key:'a',label:'Feedback a',min:-.95,max:.95,step:.01,value:.5}],coeff:p=>({b:[1],a:[1,-p.a]})},
  {id:'averageM',name:'M-sample moving average',group:'Further exploration',description:'A longer average introduces more frequency nulls and a larger phase shift.',equation:'y[n] = (x[n] + ⋯ + x[n−M+1])/M',transfer:'<span class="frac"><span>1 + e<sup>−jω</sup> + ⋯ + e<sup>−jω(M−1)</sup></span><span>M</span></span>',params:[{key:'M',label:'Window length M',min:2,max:12,step:1,value:4}],coeff:p=>({b:Array(p.M).fill(1/p.M),a:[1]})},
  {id:'delay',name:'Pure delay',group:'Further exploration',description:'A delay preserves amplitude and changes phase. The output is the input shifted by d samples.',equation:'y[n] = x[n−d]',transfer:'e<sup>−jωd</sup>',params:[{key:'d',label:'Delay d (samples)',min:1,max:8,step:1,value:2}],coeff:p=>({b:[...Array(p.d).fill(0),1],a:[1]})},
  {id:'allpass',name:'First-order all-pass',group:'Further exploration',description:'Every frequency keeps its amplitude, while its phase changes with a and ω.',equation:'y[n] + a y[n−1] = a x[n] + x[n−1]',transfer:'<span class="frac"><span>a + e<sup>−jω</sup></span><span>1 + a e<sup>−jω</sup></span></span>',params:[{key:'a',label:'Parameter a',min:-.95,max:.95,step:.01,value:.5}],coeff:p=>({b:[p.a,1],a:[1,p.a]})},
  {id:'resonator',name:'Second-order recursion',group:'Further exploration',description:'Change the pole radius r and pole angle θ to shape a resonant response. The input coefficient is 1.',equation:'y[n] = 2r cos(θ)y[n−1] − r²y[n−2] + x[n]',transfer:'<span class="frac"><span>1</span><span>1 − 2r cos(θ)e<sup>−jω</sup> + r²e<sup>−j2ω</sup></span></span>',params:[{key:'r',label:'Pole radius r',min:.1,max:.95,step:.01,value:.8},{key:'theta',label:'Pole angle θ / π',min:.1,max:.9,step:.01,value:.4}],coeff:p=>({b:[1],a:[1,-2*p.r*Math.cos(p.theta*PI),p.r*p.r]})}
];
export const getSystem=id=>systems.find(s=>s.id===id) || systems[0];
export const defaults=id=>Object.fromEntries((getSystem(id).params||[]).map(p=>[p.key,p.value]));
export function response(id,p,w){
  const {a,b}=getSystem(id).coeff(p);
  const evalPoly=c=>c.reduce((v,k,i)=>[v[0]+k*Math.cos(w*i),v[1]-k*Math.sin(w*i)],[0,0]);
  const [br,bi]=evalPoly(b),[ar,ai]=evalPoly(a),den=ar*ar+ai*ai;
  const re=(br*ar+bi*ai)/den,im=(bi*ar-br*ai)/den,mag=Math.hypot(re,im);
  return {re,im,mag:mag<1e-10?0:mag,phase:mag<1e-10?null:Math.atan2(im,re)};
}
export const steadyValue=(h,w,n)=>h.re*Math.cos(w*n)-h.im*Math.sin(w*n);
export function simulate(id,p,w,N=48){
  const {a,b}=getSystem(id).coeff(p),h=response(id,p,w),x=[],y=[],ss=[];
  const input=n=>Math.cos(w*n);
  const output=n=>n<0?steadyValue(h,w,n):y[n];
  for(let n=0;n<N;n++){
    x.push(input(n));ss.push(steadyValue(h,w,n));
    y.push((b.reduce((v,k,i)=>v+k*input(n-i),0)-a.slice(1).reduce((v,k,i)=>v+k*output(n-i-1),0))/a[0]);
  }
  return {x,y,ss,h,input,output};
}
export function formatNumber(v,d=3){return Math.abs(v)<.5*10**-d?'0':Number(v.toFixed(d)).toString().replace('-','−');}
export function piText(v){
  const r=v/PI;if(Math.abs(r)<1e-8)return '0';
  for(const d of [1,2,3,4,6,8,12,16,20,32]){const n=Math.round(r*d);if(Math.abs(r-n/d)<1e-6)return `${n<0?'−':''}${Math.abs(n)===1?'':Math.abs(n)}π${d===1?'':'/'+d}`;}
  return `${formatNumber(r,4)}π`;
}
