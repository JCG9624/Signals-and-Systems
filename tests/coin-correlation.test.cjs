const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','Coin_Flip_Autocorrelation_Studio.html'),'utf8');
const context=vm.createContext({});
vm.runInContext(html.match(/<script id="coin-math">([\s\S]*?)<\/script>/)[1],context);
const M=context.CoinCorrelationMath;
const near=(a,b,tol=1e-11)=>assert.ok(Math.abs(a-b)<tol, a+' != '+b);
function patterns(n){return Array.from({length:2**n},(_,bits)=>Array.from({length:n},(_,i)=>(bits>>i)&1?1:-1));}

test('the notes record reproduces the published mean, energy and lag estimates',()=>{
  const w=Array.from(M.NOTES),s=M.stats(w);
  assert.equal(w.length,20);assert.equal(s.heads,12);assert.equal(s.tails,8);
  near(s.mean,.2);assert.equal(s.energy,20);
  [1,-1/19,1/9,3/17,0,1/15,0,-7/13,0,1/11,-1/5].forEach((value,k)=>near(M.estimate(w,k).value,value));
  const q=M.estimate(w,1);assert.equal(q.positive,9);assert.equal(q.negative,10);
});
test('building the sum adds only selected products and keeps the full overlap denominator',()=>{
  const w=Array.from(M.NOTES),k=7,total=w.length-k;
  for(let count=0;count<=total;count++){
    const products=Array.from({length:count},(_,i)=>w[k+i]*w[i]);
    const sum=products.reduce((a,b)=>a+b,0),partial=M.accumulation(w,k,count);
    assert.equal(partial.total,total);assert.equal(partial.included,count);
    assert.equal(partial.positive,products.filter(v=>v===1).length);
    assert.equal(partial.negative,products.filter(v=>v===-1).length);
    assert.equal(partial.sum,sum);near(partial.contribution,sum/total);
    assert.equal(partial.complete,count===total);
  }
  near(M.accumulation(w,7,1).contribution,-1/13);
  near(M.accumulation(w,7).contribution,-7/13);
  near(M.accumulation(w,0,3).contribution,3/20);
});
test('an empty or unavailable sum has no estimate and invalid partial counts are rejected',()=>{
  assert.equal(M.accumulation([],0).contribution,null);
  assert.equal(M.accumulation([1,-1],2).contribution,null);
  assert.equal(M.accumulation([1,-1],1,0).sum,0);
  for(const count of [-1,.5,2])assert.throws(()=>M.accumulation([1,-1],1,count));
});
test('pairs preserve physical sample indices and never include unavailable samples',()=>{
  const rows=M.pairs([1,-1,-1,1],2);
  assert.equal(rows.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(rows)),[
    {n:2,m:0,a:-1,b:1,product:-1},{n:3,m:1,a:1,b:-1,product:-1}
  ]);
  for(const prefix of [[],[1],[1,-1]])assert.equal(M.estimate(prefix,2).value,null);
});
test('zero-lag estimate is one for every nonempty revealed prefix; raw sum is the energy',()=>{
  for(const w of patterns(6))for(let n=1;n<=6;n++){
    const q=M.estimate(w.slice(0,n),0);
    assert.equal(q.value,1);assert.equal(q.sum,n);assert.equal(q.count,n);
    assert.equal(q.negative,0);
  }
  assert.equal(M.estimate([],0).value,null);
});
test('at the last available lag there is exactly one product, which can be either sign',()=>{
  for(const w of patterns(5)){
    const q=M.estimate(w,4);
    assert.equal(q.count,1);assert.equal(q.value,w[4]*w[0]);assert.equal(Math.abs(q.value),1);
    assert.equal(M.estimate(w,5).value,null);
  }
});
test('overlap normalisation agrees with an independent zero-padded finite-correlation calculation',()=>{
  const w=Array.from(M.NOTES),at=n=>n>=0&&n<w.length?w[n]:0;
  for(let k=0;k<w.length;k++){
    const rPlus=w.reduce((sum,v,n)=>sum+v*at(n-k),0);
    const rMinus=w.reduce((sum,v,n)=>sum+v*at(n+k),0);
    near(rPlus,rMinus);
    near(M.estimate(w,k).value,rPlus/(w.length-k));
  }
});
test('the estimator is unbiased over all outcomes of independent fair coins',()=>{
  const records=patterns(7);
  for(let k=0;k<7;k++){
    let sum=0,squares=0;
    for(const w of records){const value=M.estimate(w,k).value;sum+=value;squares+=value**2;}
    near(sum/records.length,k===0?1:0);
    near(squares/records.length-(sum/records.length)**2,k===0?0:1/(7-k));
  }
});
test('an alternating record has the expected signed autocorrelation at all available lags',()=>{
  const w=Array.from({length:20},(_,i)=>i%2?-1:1);
  for(let k=0;k<20;k++)near(M.estimate(w,k).value,(-1)**k);
});
test('ensemble averaging averages complete record estimates without concatenating records',()=>{
  const acc=M.ensemble(3);
  M.addRecord(acc,[1,1,1]);M.addRecord(acc,[1,-1,1]);
  assert.equal(acc.count,2);
  const mean=M.averages(acc);near(mean[0],1);near(mean[1],0);near(mean[2],1);
  assert.throws(()=>M.addRecord(acc,[1,-1]));
});
test('averaging every equally likely finite record recovers the white-noise autocorrelation',()=>{
  const acc=M.ensemble(6);
  for(const w of patterns(6))M.addRecord(acc,w);
  M.averages(acc).forEach((value,k)=>near(value,k===0?1:0));
});
test('fair bits map to unit-magnitude signs; invalid records and lags are rejected',()=>{
  let i=0;const bits=[0,1,1,0];
  assert.deepEqual(Array.from(M.generate(4,()=>bits[i++])),[-1,1,1,-1]);
  assert.throws(()=>M.generate(3,()=>.5));
  assert.throws(()=>M.estimate([1,0,-1],1));
  assert.throws(()=>M.estimate([1,-1],-1));
  assert.throws(()=>M.estimate([1,-1],.5));
});

