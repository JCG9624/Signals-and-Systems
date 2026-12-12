import {piText} from './core.js';

export const systemMath={
 difference:{time:String.raw`y[n]=x[n]-x[n-1]`,response:String.raw`1-e^{-j\omega}`},
 average2:{time:String.raw`y[n]=\frac{x[n]+x[n-1]}{2}`,response:String.raw`\frac{1+e^{-j\omega}}{2}`},
 recursive:{time:String.raw`y[n]=a\,y[n-1]+x[n]`,response:String.raw`\frac{1}{1-ae^{-j\omega}}`},
 averageM:{time:String.raw`y[n]=\frac{1}{M}\sum_{k=0}^{M-1}x[n-k]`,response:String.raw`\frac{1}{M}\sum_{k=0}^{M-1}e^{-j\omega k}`},
 delay:{time:String.raw`y[n]=x[n-d]`,response:String.raw`e^{-j\omega d}`},
 allpass:{time:String.raw`y[n]+a\,y[n-1]=a\,x[n]+x[n-1]`,response:String.raw`\frac{a+e^{-j\omega}}{1+ae^{-j\omega}}`},
 resonator:{time:String.raw`\begin{aligned}y[n]&=2r\cos(\theta)\,y[n-1]\\&\quad-r^2y[n-2]+x[n]\end{aligned}`,response:String.raw`\frac{1}{1-2r\cos(\theta)e^{-j\omega}+r^2e^{-j2\omega}}`}
};

export function frequencyLatex(w){
 const text=piText(w),fraction=text.match(/^(\d*)π\/(\d+)$/);
 if(fraction)return `\\frac{${fraction[1]}\\pi}{${fraction[2]}}`;
 return text.replace('π',String.raw`\pi`).replace('−','-');
}

export function sinusoidMath(w,compact=false){
 const nu=frequencyLatex(w),H=String.raw`H\!\left(e^{j\,${nu}}\right)`;
 const input=String.raw`x[n]=\cos\!\left(${nu}\,n\right)`;
 const magnitude=String.raw`\left|${H}\right|`;
 const cosine=String.raw`\cos\!\left(${nu}\,n+\angle ${H}\right)`;
 const output=compact?String.raw`\begin{aligned}y_{\mathrm{ss}}[n]&=${magnitude}\\&\quad{}\times${cosine}\end{aligned}`:String.raw`y_{\mathrm{ss}}[n]=${magnitude}\,${cosine}`;
 return {input,output};
}

export function renderMath(element,tex){
 if(element.dataset.tex===tex)return;
 window.katex.render(String.raw`\displaystyle `+tex,element,{output:'mathml',throwOnError:true,strict:'error',trust:false});
 element.dataset.tex=tex;
}

export function renderEquationPanel(state){
 const system=systemMath[state.id],compact=document.getElementById('prediction').clientWidth<650;
 renderMath(document.getElementById('systemEquation'),system.time);
 renderMath(document.getElementById('transferEquation'),String.raw`H(e^{j\omega})=`+system.response);
 const selected=sinusoidMath(state.w,compact);
 renderMath(document.getElementById('inputEquation'),selected.input);
 const output=document.getElementById('outputEquation');output.dataset.compact=String(compact);
 renderMath(output,selected.output);
}
