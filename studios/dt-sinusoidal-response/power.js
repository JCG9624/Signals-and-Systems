import {PI,simulate} from './core.js';

// Exact mean powers of the periodic sinusoidal steady-state signals.
export function analysePower(id,p,w,length=32){
 const signals=simulate(id,p,w,length),{x,y,h}=signals;
 const x2=x.map(v=>v*v),y2=y.map(v=>v*v);
 const px=w===0||Math.abs(w-PI)<1e-12?1:.5,gain=h.mag*h.mag,py=gain*px;
 return {...signals,x2,y2,px,py,gain};
}
