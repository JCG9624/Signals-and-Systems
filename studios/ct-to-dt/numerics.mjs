export const TAU=2*Math.PI;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const C=(re=0,im=0)=>({re,im});
export const add=(a,b)=>C(a.re+b.re,a.im+b.im);
export const sub=(a,b)=>C(a.re-b.re,a.im-b.im);
export const mul=(a,b)=>C(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
export const scale=(a,k)=>C(a.re*k,a.im*k);
export const abs=a=>Math.hypot(a.re,a.im);
export const div=(a,b)=>{const d=b.re*b.re+b.im*b.im;return C((a.re*b.re+a.im*b.im)/d,(a.im*b.re-a.re*b.im)/d);};
export const cexp=a=>scale(C(Math.cos(a.im),Math.sin(a.im)),Math.exp(a.re));
export const phase=a=>Math.atan2(a.im,a.re)*180/Math.PI;
export const finite=a=>Number.isFinite(a.re)&&Number.isFinite(a.im);
export const wrap=a=>((a+180)%360+360)%360-180;
export function polyval(p,z){return p.reduce((a,b)=>add(mul(a,z),C(b)),C());}
export function trim(p,tol=1e-13){p=[...p];const m=Math.max(...p.map(Math.abs),1e-300);while(p.length>1&&Math.abs(p[0])<tol*m)p.shift();return p;}
export function convolution(a,b){const c=Array(a.length+b.length-1).fill(0);a.forEach((x,i)=>b.forEach((y,j)=>c[i+j]+=x*y));return c;}
export function realPolynomial(roots){let p=[C(1)];for(const r of roots){const q=Array.from({length:p.length+1},()=>C());for(let i=0;i<p.length;i++){q[i]=add(q[i],p[i]);q[i+1]=sub(q[i+1],mul(p[i],r));}p=q;}return p.map(z=>z.re);}

// Small real polynomials: closed forms for degrees one/two, simultaneous roots
// with Aberth corrections for degrees three/four and an independent residual check.
export function polyRoots(input){
  let p=trim(input),zeroCount=0;
  if(p.length<=1)return [];
  while(p.length>1&&Math.abs(p.at(-1))<1e-14*Math.max(...p.map(Math.abs))){p.pop();zeroCount++;}
  const zeroRoots=Array.from({length:zeroCount},()=>C());
  const n=p.length-1;if(!n)return zeroRoots;
  p=p.map(x=>x/p[0]);
  if(n===1)return [...zeroRoots,C(-p[1])];
  if(n===2){const d=p[1]*p[1]-4*p[2];if(d>=0){const q=-.5*(p[1]+(p[1]>=0?1:-1)*Math.sqrt(d));return [...zeroRoots,C(q),C(q===0?0:p[2]/q)];}return [...zeroRoots,C(-p[1]/2,Math.sqrt(-d)/2),C(-p[1]/2,-Math.sqrt(-d)/2)];}
  // Scale the root variable before iteration to limit coefficient imbalance.
  const radius=Math.max(1e-8,...p.slice(1).map((a,i)=>Math.pow(Math.abs(a),1/(i+1))));
  const q=p.map((a,i)=>a/radius**i),der=q.slice(0,-1).map((a,i)=>a*(n-i));
  let roots=Array.from({length:n},(_,i)=>scale(C(Math.cos(TAU*(i+.37)/n),Math.sin(TAU*(i+.37)/n)),1.4));
  for(let iteration=0;iteration<350;iteration++){
    let change=0;
    for(let k=0;k<n;k++){
      const value=polyval(q,roots[k]),slope=polyval(der,roots[k]);
      if(abs(value)<1e-15)continue;
      let ratio=div(value,slope),sum=C();
      for(let j=0;j<n;j++)if(j!==k)sum=add(sum,div(C(1),sub(roots[k],roots[j])));
      let delta=div(ratio,sub(C(1),mul(ratio,sum)));
      if(!finite(delta))delta=scale(C(Math.cos(k+iteration),Math.sin(k+iteration)),1e-6);
      if(abs(delta)>2)delta=scale(delta,2/abs(delta));
      roots[k]=sub(roots[k],delta);change=Math.max(change,abs(delta));
    }
    if(change<2e-13)break;
  }
  roots=roots.map(z=>scale(z,radius));
  for(const z of roots)if(Math.abs(z.im)<1e-7*Math.max(1,Math.abs(z.re)))z.im=0;
  // Restore conjugacy without altering real-coefficient roots' ordering.
  for(let i=0;i<roots.length;i++)if(roots[i].im>0){let j=-1,d=Infinity;for(let k=0;k<roots.length;k++)if(roots[k].im<0){const e=Math.hypot(roots[i].re-roots[k].re,roots[i].im+roots[k].im);if(e<d){d=e;j=k;}}if(j>=0){const re=(roots[i].re+roots[j].re)/2,im=(roots[i].im-roots[j].im)/2;roots[i]=C(re,im);roots[j]=C(re,-im);}}
  return [...zeroRoots,...roots].sort((a,b)=>a.re-b.re||b.im-a.im);
}

export const zeros=(n,m=n)=>Array.from({length:n},()=>Array(m).fill(0));
export const identity=n=>Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?1:0));
export const mscale=(A,k)=>A.map(row=>row.map(x=>x*k));
export const madd=(A,B)=>A.map((r,i)=>r.map((x,j)=>x+B[i][j]));
export const mmul=(A,B)=>A.map(row=>B[0].map((_,j)=>row.reduce((s,v,k)=>s+v*B[k][j],0)));
export const mv=(A,x)=>A.map(row=>row.reduce((s,a,i)=>s+a*x[i],0));
export const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=A=>Math.max(...A.map(r=>r.reduce((s,x)=>s+Math.abs(x),0)),0);
export function solve(A,B){
  const n=A.length,m=B[0].length,M=A.map((r,i)=>[...r,...B[i]]);
  for(let k=0;k<n;k++){
    let pivot=k;for(let i=k+1;i<n;i++)if(Math.abs(M[i][k])>Math.abs(M[pivot][k]))pivot=i;
    if(Math.abs(M[pivot][k])<1e-15)throw new Error('The conversion has a singular matrix at this sample time.');
    [M[k],M[pivot]]=[M[pivot],M[k]];const v=M[k][k];for(let j=k;j<n+m;j++)M[k][j]/=v;
    for(let i=0;i<n;i++)if(i!==k){const t=M[i][k];for(let j=k;j<n+m;j++)M[i][j]-=t*M[k][j];}
  }
  return M.map(r=>r.slice(n));
}
export function expm(A){
  const n=A.length;if(!n)return [];
  const times=Math.max(0,Math.ceil(Math.log2(Math.max(1,norm(A)/.45)))),B=mscale(A,2**-times);
  let term=identity(n),result=identity(n);
  for(let k=1;k<=60;k++){term=mscale(mmul(term,B),1/k);result=madd(result,term);if(norm(term)<1e-17*Math.max(1,norm(result)))break;}
  for(let k=0;k<times;k++)result=mmul(result,result);
  if(!result.flat().every(Number.isFinite))throw new Error('This sample time produces a numerical overflow.');
  return result;
}
export function characteristic(A){let B=identity(A.length),a=[1];for(let k=1;k<=A.length;k++){B=mmul(A,B);const ck=-B.reduce((s,r,i)=>s+r[i],0)/k;a.push(ck);B=madd(B,mscale(identity(A.length),ck));}return a;}

function polyDivide(a,b){a=[...a];const q=Array(Math.max(1,a.length-b.length+1)).fill(0);for(let i=0;i<=a.length-b.length;i++){q[i]=a[i]/b[0];for(let j=0;j<b.length;j++)a[i+j]-=q[i]*b[j];}return {q:trim(q),r:trim(a.slice(Math.max(0,a.length-b.length+1)))};}
function cancelCommon(num,den){
  let a=den.map(x=>x/den[0]),b=num.map(x=>x/num[0]);
  for(let k=0;k<5&&b.length>1;k++){
    const {r}=polyDivide(a,b);
    if(Math.max(...r.map(Math.abs),0)<1e-10*Math.max(1,...a.map(Math.abs),...b.map(Math.abs))){return {num:polyDivide(num,b).q,den:polyDivide(den,b).q,cancelled:b.length-1};}
    a=b;b=r.map(x=>x/r[0]);
  }
  return {num,den,cancelled:0};
}
export function makePlant(numerator,denominator){
  if(!numerator.length||!denominator.length||![...numerator,...denominator].every(Number.isFinite))throw new Error('Enter finite numerator and denominator coefficients.');
  let num=trim(numerator),den=trim(denominator);
  if(den.every(v=>v===0))throw new Error('The denominator cannot be zero.');
  if(den.length>5)throw new Error('Use a denominator of order four or lower.');
  if(num.length>den.length)throw new Error('Use a proper transfer function: numerator order cannot exceed denominator order.');
  if(num.every(v=>v===0))return {num:[0],den:[1],poles:[],zeros:[],n:0,A:[],B:[],C:[],D:0,cancelled:0};
  const reduced=cancelCommon(num,den);num=reduced.num;den=reduced.den;
  const a0=den[0];num=num.map(x=>x/a0);den=den.map(x=>x/a0);
  const n=den.length-1,padded=[...Array(n+1-num.length).fill(0),...num],D=padded[0];
  const A=zeros(n),B=Array(n).fill(0);if(n){A[0]=den.slice(1).map(x=>-x);for(let i=1;i<n;i++)A[i][i-1]=1;B[0]=1;}
  return {num,den,poles:polyRoots(den),zeros:polyRoots(num),n,A,B,C:padded.slice(1).map((x,i)=>x-D*den[i+1]),D,cancelled:reduced.cancelled};
}
export function frequencyCT(p,f){return div(polyval(p.num,C(0,TAU*f)),polyval(p.den,C(0,TAU*f)));}
export function frequencyDT(p,f,T=p.T){const z=C(Math.cos(TAU*f*T),Math.sin(TAU*f*T));return div(polyval(p.b,z),polyval(p.a,z));}
function zeroHoldState(p,T){const n=p.n,M=zeros(n+1);for(let i=0;i<n;i++){for(let j=0;j<n;j++)M[i][j]=p.A[i][j]*T;M[i][n]=p.B[i]*T;}const E=expm(M);return {A:E.slice(0,n).map(r=>r.slice(0,n)),B:E.slice(0,n).map(r=>r[n]),C:[...p.C],D:p.D};}
function stateToTF(s){
  const n=s.A.length;if(!n)return {a:[1],b:[s.D]};
  const a=characteristic(s.A),h=[s.D];let v=[...s.B];
  for(let i=1;i<=n;i++){h.push(dot(s.C,v));v=mv(s.A,v);}
  let b=h.map((x,k)=>x+a.slice(1,k+1).reduce((sum,ai,i)=>sum+ai*h[k-i-1],0));
  const tolerance=Math.max(...b.map(Math.abs),1e-300)*1e-10;b=b.map(x=>Math.abs(x)<tolerance?0:x);
  return {a,b};
}

export const METHODS={
  zoh:{label:'Zero-order hold',short:'ZOH',colour:'#087c77',matlab:'zoh',summary:'Exact sample values for inputs held constant between samples.'},
  foh:{label:'First-order hold',short:'FOH',colour:'#8051b6',matlab:'foh',summary:'MATLAB’s modified FOH: a triangle / ramp-invariant conversion for linearly interpolated input samples.'},
  impulse:{label:'Impulse invariance',short:'Impulse',colour:'#b94c7f',matlab:'impulse',summary:'Preserves sampled impulse response: h_d[n] = Tₛ h_c(nTₛ). Requires a strictly proper model.'},
  tustin:{label:'Tustin',short:'Tustin',colour:'#3974c0',matlab:'tustin',summary:'Bilinear conversion. Preserves stability but warps the frequency axis.'},
  prewarp:{label:'Tustin + prewarping',short:'Prewarped',colour:'#8d55bb',matlab:'tustin',summary:'Bilinear conversion calibrated to match the complex frequency response at the chosen prewarp frequency.'},
  matched:{label:'Pole–zero matching',short:'Matched',colour:'#a36c1d',matlab:'matched',summary:'Maps finite roots exponentially and matches low-frequency gain. A strictly proper model keeps one more pole than finite zeros.'},
  least:{label:'Least-squares fit',short:'Least squares',colour:'#a84637',matlab:'least-squares',summary:'Fits complex frequency response below Nyquist. This iterative rational fit is independent of MATLAB’s vector-fitting optimizer; the coefficients can differ.'},
  forward:{label:'Forward Euler',short:'Forward Euler',colour:'#cc485a',extension:true,summary:'An explicit integration approximation. A stable continuous pole can leave the unit circle as Tₛ increases.'},
  backward:{label:'Backward Euler',short:'Backward Euler',colour:'#67852d',extension:true,summary:'An implicit integration approximation. It damps fast modes more strongly than Tustin.'},
  gbt:{label:'Generalised bilinear',short:'GBT',colour:'#3e8da2',extension:true,summary:'A tunable family: α=0 gives forward Euler, α=½ Tustin and α=1 backward Euler.'}
};
export function poleMap(p,T,method,options={}){
  if(['zoh','foh','impulse','matched'].includes(method))return cexp(scale(p,T));
  let alpha=method==='forward'?0:method==='backward'?1:method==='gbt'?(options.alpha??.5):.5;
  let h=T;if(method==='prewarp'){const fp=options.prewarp??1;if(!(fp>0&&fp<1/(2*T)))throw new Error('The prewarp frequency must be positive and below Nyquist.');h=Math.tan(Math.PI*fp*T)/(Math.PI*fp);}
  return div(add(C(1),scale(p,(1-alpha)*h)),sub(C(1),scale(p,alpha*h)));
}
function matching(p,T){
  const poles=p.poles.map(z=>cexp(scale(z,T))),zz=p.zeros.map(z=>cexp(scale(z,T)));
  for(const [source,mapped] of [[p.poles,poles],[p.zeros,zz]])for(let i=0;i<source.length;i++)if(abs(source[i])>1e-7&&abs(sub(mapped[i],C(1)))<1e-10)throw new Error('A nonzero CT root aliases to z=1, making low-frequency gain matching singular.');
  for(let i=0;i<p.n-p.zeros.length-1;i++)zz.push(C(-1));
  let np=0,nz=0;while(np<p.den.length-1&&Math.abs(p.den[p.den.length-1-np])<1e-12)np++;while(nz<p.num.length-1&&Math.abs(p.num[p.num.length-1-nz])<1e-12)nz++;
  const leadingLow=p.num[p.num.length-1-nz]/p.den[p.den.length-1-np];
  let gain=C(leadingLow*T**(np-nz));
  poles.forEach(z=>{if(abs(sub(z,C(1)))>1e-9)gain=mul(gain,sub(C(1),z));});
  zz.forEach(z=>{if(abs(sub(z,C(1)))>1e-9)gain=div(gain,sub(C(1),z));});
  if(!finite(gain)||Math.abs(gain.im)>1e-6*Math.max(1,Math.abs(gain.re)))throw new Error('Pole matching is ill-conditioned at this sample time.');
  const a=realPolynomial(poles),b0=realPolynomial(zz).map(x=>x*gain.re),b=[...Array(a.length-b0.length).fill(0),...b0];
  return {a,b,poles};
}

// Column-scaled Householder least squares. No normal equations are formed.
export function leastSolve(rows,target,ridge=1e-10){
  const cols=rows[0].length,scales=Array.from({length:cols},(_,j)=>Math.hypot(...rows.map(r=>r[j]))||1);
  const A=rows.map(r=>r.map((x,j)=>x/scales[j])),b=[...target];
  for(let i=0;i<cols;i++){const row=Array(cols).fill(0);row[i]=ridge;A.push(row);b.push(0);}
  for(let k=0;k<cols;k++){
    let size=0;for(let i=k;i<A.length;i++)size=Math.hypot(size,A[i][k]);
    if(size<1e-15)continue;
    const sign=A[k][k]>=0?1:-1,v=A.slice(k).map(r=>r[k]);v[0]+=sign*size;
    const vv=dot(v,v);if(!vv)continue;
    for(let j=k;j<cols;j++){let t=0;for(let i=k;i<A.length;i++)t+=v[i-k]*A[i][j];t*=2/vv;for(let i=k;i<A.length;i++)A[i][j]-=t*v[i-k];}
    let t=0;for(let i=k;i<A.length;i++)t+=v[i-k]*b[i];t*=2/vv;for(let i=k;i<A.length;i++)b[i]-=t*v[i-k];
  }
  const x=Array(cols).fill(0);for(let i=cols-1;i>=0;i--){let v=b[i];for(let j=i+1;j<cols;j++)v-=A[i][j]*x[j];x[i]=Math.abs(A[i][i])<1e-14?0:v/A[i][i];}
  return x.map((v,i)=>v/scales[i]);
}
const qpoly=(a,q)=>a.reduceRight((sum,v)=>add(mul(sum,q),C(v)),C());
function fitFrequency(p,T,order){
  if(!p.n)return {a:[1],b:[p.D],fitRms:0};
  const n=order||p.n,count=240,samples=[];
  for(let i=0;i<count;i++){const theta=(i+.5)*Math.PI/count,q=C(Math.cos(theta),-Math.sin(theta)),target=frequencyCT(p,theta/(TAU*T));if(finite(target)&&abs(target)<1e12)samples.push({q,target,powers:Array.from({length:n+1},(_,k)=>C(Math.cos(theta*k),-Math.sin(theta*k)))});}
  const targetNorm=Math.max(1e-20,samples.reduce((s,x)=>s+abs(x.target)**2,0));
  const score=(a,b)=>samples.reduce((s,x)=>{const h=div(qpoly(b,x.q),qpoly(a,x.q));return s+abs(sub(h,x.target))**2;},0)/targetNorm;
  let a=[1,...Array(n).fill(0)],b=Array(n+1).fill(0),best={a,b,error:Infinity};
  if(n>=p.n){const baseline=discretize(p,T,'tustin');const aa=[...baseline.a,...Array(n-p.n).fill(0)],bb=[...baseline.b,...Array(n-p.n).fill(0)];best={a:aa,b:bb,error:score(aa,bb)};}
  // Sanathanan–Koerner style reweighting, followed by true output-error steps.
  for(let iteration=0;iteration<14;iteration++){
    const rows=[],rhs=[];
    for(const s of samples){const weight=1/Math.max(1e-5,abs(qpoly(a,s.q))),row=[...s.powers,...s.powers.slice(1).map(v=>scale(mul(s.target,v),-1))];rows.push(row.map(v=>v.re*weight),row.map(v=>v.im*weight));rhs.push(s.target.re*weight,s.target.im*weight);}
    const x=leastSolve(rows,rhs);b=x.slice(0,n+1);a=[1,...x.slice(n+1)];const error=score(a,b);
    if(error<best.error&&[...a,...b].every(Number.isFinite))best={a:[...a],b:[...b],error};
  }
  a=[...best.a];b=[...best.b];
  for(let iteration=0;iteration<14;iteration++){
    const rows=[],rhs=[];
    for(const s of samples){const A=qpoly(a,s.q),H=div(qpoly(b,s.q),A),res=sub(s.target,H),row=[...s.powers.map(v=>div(v,A)),...s.powers.slice(1).map(v=>scale(div(mul(H,v),A),-1))];rows.push(row.map(v=>v.re),row.map(v=>v.im));rhs.push(res.re,res.im);}
    const d=leastSolve(rows,rhs,1e-8);let improved=false;
    for(let t=1;t>=1/128;t/=2){const bb=b.map((x,i)=>x+t*d[i]),aa=[1,...a.slice(1).map((x,i)=>x+t*d[n+1+i])],error=score(aa,bb);if(error<best.error){best={a:aa,b:bb,error};a=aa;b=bb;improved=true;break;}}
    if(!improved)break;
  }
  if(!Number.isFinite(best.error))throw new Error('The frequency fit did not converge for this model.');
  return {a:best.a,b:best.b,fitRms:Math.sqrt(best.error),poles:polyRoots(best.a),iterations:28};
}

export function discretize(p,T,method,options={}){
  if(!(T>0&&Number.isFinite(T)))throw new Error('Use a positive sample period.');
  if(!METHODS[method])throw new Error('Unknown conversion method.');
  if(method==='impulse'&&Math.abs(p.D)>1e-13)throw new Error('Impulse invariance needs a strictly proper continuous-time model.');
  if(method==='prewarp'&&!((options.prewarp??1)>0&&(options.prewarp??1)<1/(2*T)))throw new Error('Choose a prewarp frequency below Nyquist.');
  let s=null,result;
  if(!p.n)result={a:[1],b:[p.D],poles:[]};
  else if(method==='matched')result=matching(p,T);
  else if(method==='least')result=fitFrequency(p,T,options.fitOrder);
  else {
    const n=p.n;
    if(method==='zoh')s=zeroHoldState(p,T);
    else if(method==='foh'){
      const M=zeros(n+2);for(let i=0;i<n;i++){for(let j=0;j<n;j++)M[i][j]=p.A[i][j]*T;M[i][n]=p.B[i]*T;}M[n][n+1]=1;
      const E=expm(M),A=E.slice(0,n).map(r=>r.slice(0,n)),g=E.slice(0,n).map(r=>r[n]),h=E.slice(0,n).map(r=>r[n+1]);
      const Ah=mv(A,h);s={A,B:g.map((v,i)=>v-h[i]+Ah[i]),C:[...p.C],D:p.D+dot(p.C,h),initialInputState:h.map(x=>-x)};
    }else if(method==='impulse'){
      const A=expm(mscale(p.A,T));s={A,B:mv(A,p.B).map(v=>T*v),C:[...p.C],D:T*dot(p.C,p.B)};
    }else {
      const alpha=method==='forward'?0:method==='backward'?1:method==='gbt'?(options.alpha??.5):.5;
      const h=method==='prewarp'?Math.tan(Math.PI*options.prewarp*T)/(Math.PI*options.prewarp):T;
      const inverse=solve(madd(identity(n),mscale(p.A,-alpha*h)),identity(n));
      const A=mmul(inverse,madd(identity(n),mscale(p.A,(1-alpha)*h))),B=mv(inverse,p.B).map(x=>h*x),Ct=mmul([p.C],inverse)[0];
      s={A,B,C:Ct,D:p.D+alpha*dot(p.C,B)};
    }
    result={...stateToTF(s),poles:p.poles.map(v=>poleMap(v,T,method,options)),state:s};
  }
  if(![...result.a,...result.b,...result.poles.flatMap(p=>[p.re,p.im])].every(Number.isFinite))throw new Error('The conversion is not finite at this sample time.');
  const a0=result.a[0];result.a=result.a.map(v=>v/a0);result.b=result.b.map(v=>v/a0);
  result.zeros=polyRoots(result.b);result.T=T;result.method=method;
  result.radius=Math.max(0,...result.poles.map(abs));result.stable=result.radius<1-1e-9;
  result.boundary=result.poles.some(p=>Math.abs(abs(p)-1)<1e-9);
  return result;
}

export function stepCT(p,duration,count=700){
  if(!p.n)return Array.from({length:count+1},(_,i)=>({t:duration*i/count,y:p.D}));
  const s=zeroHoldState(p,duration/count),data=[];let x=Array(p.n).fill(0);
  for(let i=0;i<=count;i++){data.push({t:duration*i/count,y:dot(p.C,x)+p.D});x=mv(s.A,x).map((v,j)=>v+s.B[j]);}
  return data;
}
export function stepDT(d,count){
  const data=[];let x=d.state?Array(d.state.A.length).fill(0):null;
  for(let n=0;n<count;n++){
    let y;
    if(x){y=dot(d.state.C,x)+d.state.D;x=mv(d.state.A,x).map((v,i)=>v+d.state.B[i]);}
    else {y=d.b.reduce((s,b,i)=>s+(n>=i?b:0),0);for(let i=1;i<d.a.length;i++)if(n>=i)y-=d.a[i]*data[n-i].y;}
    if(!Number.isFinite(y)||Math.abs(y)>1e80)break;data.push({n,t:n*d.T,y});
  }
  return data;
}

export const PRESETS={
  second:{title:'Underdamped second-order system',note:'Compare exact ZOH sample values with the phase and frequency distortion of the other conversions.',num:[39.47841760435743],den:[1,3.141592653589793,39.47841760435743],T:.12,horizon:5,frequencyMax:8,prewarp:1},
  first:{title:'First-order low-pass',note:'For a first-order low-pass, ZOH and MATLAB-style matched conversion coincide. Tustin introduces a zero at −1.',num:[1],den:[1,1],T:.4,horizon:7,frequencyMax:2,prewarp:.25},
  resonant:{title:'Lightly damped resonance',note:'Set the prewarp frequency to 1 Hz and compare how the resonance is preserved as the sampling period increases.',num:[39.47841760435743],den:[1,1.0053096491487339,39.47841760435743],T:.12,horizon:8,frequencyMax:5,prewarp:1},
  notch:{title:'Notch filter',note:'Prewarp at the 1 Hz notch. The model has a direct term, so impulse invariance is unavailable.',num:[1,0,39.47841760435743],den:[1,1.5079644737231006,39.47841760435743],T:.15,horizon:5,frequencyMax:6,prewarp:1},
  integrator:{title:'Integrator',note:'An integrator maps to a pole at z=1. The causal frequency response is singular at DC.',num:[1],den:[1,0],T:.4,horizon:5,frequencyMax:3,prewarp:.5},
  double:{title:'Double integrator',note:'Compare repeated poles at z=1 and the different sampling zeros introduced by the conversions.',num:[1],den:[1,0,0],T:.3,horizon:4,frequencyMax:3,prewarp:.5},
  inverse:{title:'Right-half-plane zero',note:'The right-half-plane zero gives an inverse response. Inspect how each method maps this zero.',num:[-19.739208802178716,39.47841760435743],den:[1,4.39822971502571,39.47841760435743],T:.1,horizon:5,frequencyMax:6,prewarp:1},
  fastslow:{title:'Slow and fast poles',note:'Two time scales expose the difference between preserving sampled time response and fitting frequency response below Nyquist.',num:[100],den:[1,101,100],T:.2,horizon:7,frequencyMax:20,prewarp:1},
  unstable:{title:'Unstable real pole',note:'An unstable CT pole stays outside the unit circle under exact exponential mapping. Backward Euler can conceal it at a sufficiently coarse sample time.',num:[1],den:[1,-1],T:.4,horizon:3,frequencyMax:3,prewarp:.25}
};
