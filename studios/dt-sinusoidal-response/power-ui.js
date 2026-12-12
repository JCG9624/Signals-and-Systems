import {formatNumber as f,PI} from './core.js';
import {frequencyChart} from './charts.js';
import {squaredSignal} from './power-charts.js';
import {renderMath} from './equations.js';
const $=id=>document.getElementById(id);
const number=(v,d=4)=>v!==0&&Math.abs(v)<10**-d?v.toExponential(2).replace('e-','e−'):f(v,d);
export function renderPower(data,curve,state,redrawFrequency){
 const endpoint=state.w===0||Math.abs(state.w-PI)<1e-12;
 $('inputPower').textContent=number(data.px);$('powerMultiplier').textContent=number(data.gain);$('outputPower').textContent=number(data.py);$('powerGainValue').textContent='|H|² = '+number(data.gain);
 $('powerNote').textContent=endpoint?'At 0 and π, the unit cosine has squared samples equal to 1, so Px = 1 and Py = |H|².':'For a unit cosine with 0 < ω < π, Px = ½. Its steady-state output power is Py = |H|²/2. Phase changes the samples but not their average power.';
 renderMath($('powerRelation'),String.raw`P_y=\left|H(e^{j\omega})\right|^2P_x`);
 const powerTex=v=>v>0&&v<1e-4?v.toExponential(2).replace(/e([+-]?\d+)/,(_,n)=>String.raw`\times10^{${Number(n)}}`):f(v,4);
 renderMath($('inputSquaredLabel'),String.raw`|x[n]|^2`);
 renderMath($('outputSquaredLabel'),String.raw`|y_{\mathrm{ss}}[n]|^2`);
 renderMath($('inputMeanValue'),String.raw`P_x=`+powerTex(data.px));
 renderMath($('outputMeanValue'),String.raw`P_y=`+powerTex(data.py));
 renderMath($('powerDefinition'),String.raw`P_x=\frac{1}{N_0}\sum_{n=0}^{N_0-1}|x[n]|^2`);
 if(redrawFrequency)frequencyChart($('powerGainPlot'),curve.map(h=>({...h,mag:h.mag*h.mag})),{...data.h,mag:data.gain},state.w,'magnitude',false);
 squaredSignal($('inputPowerPlot'),data.x2,data.px,'input');
 squaredSignal($('outputPowerPlot'),data.y2,data.py,'output');
}
