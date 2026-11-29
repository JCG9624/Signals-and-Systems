const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','DT_Convolution_Studio.html'),'utf8');
const context=vm.createContext({});
vm.runInContext(html.match(/<script id="dt-convolution-math">([\s\S]*?)<\/script>/)[1],context);
const M=context.DTConvolutionMath;
const base={inputType:'custom',xValues:'1, 2, 0, -1',xStart:-1,xAmp:1,xLength:4,xRatio:.5,hType:'fir',hValues:'1, 0.5, 0.25',hShift:0,hGain:1,hLength:3,hRatio:.5};
const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const list=x=>JSON.parse(JSON.stringify(x));

test('the signed example agrees with direct polynomial multiplication, including negative indices',()=>{
  const x=M.input(base),h=M.kernel(base),expected={'-1':1,0:2.5,1:1.25,2:-.5,3:-.5,4:-.25};
  for(let n=-5;n<=8;n++)near(M.convolve(x,h,n),expected[n]||0);
});
test('unit-pulse decomposition recovers every input sample and is zero elsewhere',()=>{
  for(const inputType of ['custom','pulse','alternating','exponential','impulse']){
    const x=M.input({...base,inputType,xStart:-3,xAmp:-2});
    for(let n=-9;n<12;n++)near(M.decompose(x,n),M.finiteAt(x,n));
  }
});
test('each pulse response has the correct shift and scale and sums to the output',()=>{
  const x=M.input(base),h=M.kernel(base);
  near(M.contribution(x,h,-1,-1),1);
  near(M.contribution(x,h,-1,0),.5);
  near(M.contribution(x,h,2,2),-1);
  near(M.contribution(x,h,2,1),0);
  for(let n=-7;n<=10;n++)near(x.reduce((s,q)=>s+M.contribution(x,h,q.n,n),0),M.convolve(x,h,n));
});
test('two rectangular sequences produce the complete expected overlap counts',()=>{
  const x=M.input({...base,inputType:'pulse',xStart:0,xLength:4}),h=M.kernel({...base,hValues:'1, 1, 1'});
  assert.deepEqual(list(M.sequence(x,h,0,5)).map(q=>q.v),[1,2,3,3,2,1]);
  near(M.convolve(x,h,-1),0);near(M.convolve(x,h,6),0);
});
test('the default fixed observation has forward input and backward pulse-response indices',()=>{
  const rows=M.terms(M.input(base),M.kernel(base),2);
  assert.deepEqual(list(rows).map(q=>[q.l,q.arg,q.left,q.right,q.product]),[[-1,3,1,0,0],[0,2,2,.25,.5],[1,1,0,.5,0],[2,0,-1,1,-1]]);
  const sum=M.totals(rows);near(sum.positive,.5);near(sum.negative,-1);near(sum.total,-.5);
});
test('swapping sequences preserves all outputs, including infinite h and shifted origins',()=>{
  for(const hType of ['fir','average','difference','delay','accumulator','exponential'])for(const hShift of [-3,0,2]){
    const x=M.input({...base,xStart:-4}),h=M.kernel({...base,hType,hShift,hRatio:-.6});
    for(let n=-12;n<=18;n++){
      const swapped=M.terms(x,h,n,true);
      near(swapped.reduce((s,q)=>s+q.product,0),M.convolve(x,h,n));
      for(const q of swapped){near(q.left,h.at(q.l));near(q.right,M.finiteAt(x,n-q.l));}
    }
  }
});
test('a shifted unit-pulse response delays or advances the input without a sample-period factor',()=>{
  const x=M.input(base);
  for(const hShift of [-3,0,4]){
    const h=M.kernel({...base,hType:'delay',hShift,hGain:2});
    for(let n=-10;n<15;n++)near(M.convolve(x,h,n),2*M.finiteAt(x,n-hShift));
  }
});
test('a moving average includes both endpoints of its N-sample causal window',()=>{
  const x=M.input({...base,inputType:'pulse',xStart:0,xLength:4}),h=M.kernel({...base,hType:'average'});
  for(const [n,v] of [[-1,0],[0,1/3],[1,2/3],[2,1],[3,1],[4,2/3],[5,1/3],[6,0]])near(M.convolve(x,h,n),v);
});
test('first-difference convolution equals x[n] minus x[n-1]',()=>{
  const x=M.input(base),h=M.kernel({...base,hType:'difference'});
  for(let n=-8;n<12;n++)near(M.convolve(x,h,n),M.finiteAt(x,n)-M.finiteAt(x,n-1));
});
test('accumulation includes the sample at the observation index and retains the final sum',()=>{
  const x=M.input(base),h=M.kernel({...base,hType:'accumulator'});
  for(const [n,v] of [[-2,0],[-1,1],[0,3],[1,3],[2,2],[20,2],[1000,2]])near(M.convolve(x,h,n),v);
  const r=M.outputRange(x,h);assert.ok(r.max<1000);near(M.convolve(x,h,1000),2);
});
test('an exponential response satisfies the difference equation with no truncated history',()=>{
  const x=M.input(base);
  for(const ratio of [-1.1,-.5,0,.5,1,1.1])for(const shift of [-2,0,3]){
    const h=M.kernel({...base,hType:'exponential',hRatio:ratio,hShift:shift,hGain:1.7});
    for(let n=-8;n<55;n++)near(M.convolve(x,h,n)-ratio*M.convolve(x,h,n-1),1.7*M.finiteAt(x,n-shift),1e-8);
  }
});
test('finite convolution commutes for arbitrary coefficients via independent nested accumulation',()=>{
  const xs=[2,-3,.25,0,1],hs=[-.5,2,1,-2],x=xs.map((v,i)=>({n:i-3,v})),h=M.kernel({...base,hValues:hs.join(','),hShift:-2});
  const expected=new Map();
  xs.forEach((a,i)=>hs.forEach((b,j)=>{const n=i+j-5;expected.set(n,(expected.get(n)||0)+a*b);}));
  for(let n=-9;n<=7;n++)near(M.convolve(x,h,n),expected.get(n)||0);
});
test('convolution is linear in a signed input and invariant to integer shifts',()=>{
  const a=M.input(base),b=M.input({...base,xValues:'-1, 0, 3, 2'}),h=M.kernel({...base,hType:'exponential',hRatio:-.7});
  const combined=a.map((q,i)=>({n:q.n,v:2*q.v-3*b[i].v}));
  const shifted=a.map(q=>({n:q.n-4,v:q.v}));
  for(let n=-12;n<25;n++){
    near(M.convolve(combined,h,n),2*M.convolve(a,h,n)-3*M.convolve(b,h,n));
    near(M.convolve(shifted,h,n),M.convolve(a,h,n+4));
  }
});
test('zero input and zero system give zero outputs without special limiting approximations',()=>{
  const zero=M.input({...base,xValues:'0, 0, 0'}),x=M.input(base);
  for(const hType of ['fir','average','difference','delay','accumulator','exponential']){
    const h=M.kernel({...base,hType}),zeroH=M.kernel({...base,hType,hGain:0});
    for(let n=-9;n<=20;n++){near(M.convolve(zero,h,n),0);near(M.convolve(x,zeroH,n),0);}
  }
});
test('custom values reject invalid and excessively long sequences',()=>{
  assert.deepEqual(list(M.parseValues('1, -2; .5 0')), [1,-2,.5,0]);
  for(const bad of ['',', ,','1 nope','1 Infinity','11',Array(26).fill('1').join(',')])assert.throws(()=>M.parseValues(bad));
});
test('FIR support and its convolution remain finite when shifted left of zero',()=>{
  const x=M.input({...base,xStart:-5}),h=M.kernel({...base,hShift:-3});
  assert.equal(h.min,-3);assert.equal(h.max,-1);assert.equal(h.infinite,false);
  const r=M.outputRange(x,h);
  near(M.convolve(x,h,r.min),0);near(M.convolve(x,h,r.max),0);
  near(h.at(-3),1);near(h.at(-2),.5);near(h.at(-1),.25);near(h.at(0),0);
});

test('a fixed overlap window contains every contributing index throughout playback in either order',()=>{
  for(const hType of ['fir','accumulator','exponential'])for(const hShift of [-3,0,4]){
    const x=M.input(base),h=M.kernel({...base,hType,hShift}),r=M.outputRange(x,h);
    for(const swapped of [false,true]){
      const domain=M.overlapRange(x,h,r,swapped);
      for(let n=r.min;n<=r.max;n++){
        for(const q of M.terms(x,h,n,swapped))assert.ok(q.l>domain.min&&q.l<domain.max);
        if(!h.infinite){
          const ends=swapped?[h.min,h.max]:[n-h.max,n-h.min];
          for(const l of ends)assert.ok(l>domain.min&&l<domain.max);
        }
      }
    }
  }
});

test('the causal one-sample IIR has h[0]=0, h[1]=1 and geometric samples for every feedback regime',()=>{
  for(const a of [-2,-1.5,-1,-.5,0,.5,1,1.5,2]){
    const h=M.kernel({...base,hType:'exponential',hShift:1,hRatio:a});
    for(let n=-4;n<=0;n++)near(h.at(n),0);
    near(h.at(1),1);
    for(let n=2;n<=20;n++)near(h.at(n),a**(n-1));
  }
});
test('full convolution agrees with causal recursive evaluation across a in [-2,2]',()=>{
  const x=M.input({...base,xStart:-3,xValues:'1, -2, 0, 0.5, 3, -1'}),K=1.75;
  for(const a of [-2,-1.5,-1,-.5,0,.5,1,1.5,2])for(const d of [0,1,3]){
    const h=M.kernel({...base,hType:'exponential',hShift:d,hRatio:a,hGain:K});
    let previous=0;
    for(let n=x[0].n;n<=65;n++){
      const current=a*previous+K*M.finiteAt(x,n-d);
      near(M.convolve(x,h,n),current,1e-9);
      previous=current;
    }
  }
});
test('causal recursion outputs are unaffected by input samples later than n-d',()=>{
  const x=Array.from({length:13},(_,i)=>({n:i-4,v:Math.sin(i+1)}));
  for(const a of [-2,-.5,0,.5,2])for(const d of [0,1,3]){
    const h=M.kernel({...base,hType:'exponential',hShift:d,hRatio:a});
    for(let n=-6;n<=13;n++){
      const changed=x.map(q=>({n:q.n,v:q.n>n-d?q.v+1000:q.v}));
      near(M.convolve(changed,h,n),M.convolve(x,h,n));
    }
  }
});
test('zero feedback and zero gain are correctly represented as finite-response degeneracies',()=>{
  for(const hGain of [-2,0,1]){
    const h=M.kernel({...base,hType:'exponential',hShift:1,hRatio:0,hGain});
    assert.equal(h.infinite,false);assert.equal(h.max,1);
    for(let n=-3;n<=20;n++)near(h.at(n),n===1?hGain:0);
  }
  for(const a of [-2,0,2]){
    const h=M.kernel({...base,hType:'exponential',hShift:1,hRatio:a,hGain:0});
    assert.equal(h.infinite,false);
    for(let n=-3;n<=20;n++)near(h.at(n),0);
  }
});
