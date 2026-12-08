import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fft, magnitude, nextPow2, readPCM, assemble, reverseSignal, stft, fullSpectrum, frameSamples } from '../studios/speech-spectrogram/dsp.mjs';

test('radix-2 FFT matches the defining DFT including phase', () => {
  const x=Array.from({length:32},(_,n)=>Math.sin(.37*n)+.2*Math.cos(.13*n)+n/50);
  const actual=fft(x);
  for(let k=0;k<x.length;k++){
    let re=0,im=0;for(let n=0;n<x.length;n++){re+=x[n]*Math.cos(-2*Math.PI*k*n/x.length);im+=x[n]*Math.sin(-2*Math.PI*k*n/x.length);}
    assert.ok(Math.abs(re-actual.re[k])<1e-11);assert.ok(Math.abs(im-actual.im[k])<1e-11);
  }
});

test('one-sided magnitudes use the correct DC, sinusoid and Nyquist amplitudes',()=>{
  const N=128,x=Float64Array.from({length:N},(_,n)=>.3+.7*Math.cos(2*Math.PI*9*n/N)+.2*(-1)**n),a=magnitude(x);
  assert.ok(Math.abs(a[0]-.3)<1e-12);assert.ok(Math.abs(a[9]-.7)<1e-12);assert.ok(Math.abs(a[N/2]-.2)<1e-12);
});

test('20 actual speech assets decode and all have valid original 8 kHz audio',async()=>{
  const files=await readdir(new URL('../studios/speech-spectrogram/assets/audio/',import.meta.url));assert.equal(files.length,20);
  for(const file of files){const b=await readFile(new URL('../studios/speech-spectrogram/assets/audio/'+file,import.meta.url));const s=readPCM(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));assert.equal(s.fs,8000);assert.ok(s.data.length>1000);assert.ok(s.data.some(v=>Math.abs(v)>.05));assert.ok(s.data.every(Number.isFinite));}
});

test('real concatenated speech and its full time reversal have equal FFT magnitudes',async()=>{
  const parts=await Promise.all([1,2,3].map(async d=>{const b=await readFile(new URL(`../studios/speech-spectrogram/assets/audio/${d}_jackson_0.wav`,import.meta.url));return readPCM(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));}));
  const x={...assemble(parts,['one','two','three']),id:'test'},y=reverseSignal(x);
  assert.deepEqual(y.segments.map(s=>s.label),['three (reversed)','two (reversed)','one (reversed)']);
  assert.equal(x.data.length,y.data.length);assert.equal(y.data[100],x.data[x.data.length-101]);
  const a=fullSpectrum(x).amp,b=fullSpectrum(y).amp;let err=0,peak=0;
  for(let i=0;i<a.length;i++){err=Math.max(err,Math.abs(a[i]-b[i]));peak=Math.max(peak,a[i]);}
  assert.ok(err/peak<1e-10,`normalised magnitude error ${err/peak}`);
});

test('STFT puts a tone at the correct frequency and preserves it when zero-padding',()=>{
  const fs=8000,signal={data:Float32Array.from({length:1600},(_,n)=>.5*Math.cos(2*Math.PI*1000*n/fs)),fs};
  for(const pad of [1,2,4]){
    const spec=stft(signal,{ms:32,hop:4,window:'hann',pad});
    const m=20,frame=spec.db.slice(m*spec.bins,(m+1)*spec.bins),k=frame.indexOf(Math.max(...frame));
    assert.equal(k*fs/spec.nfft,1000);assert.ok(Math.abs(frame[k]-20*Math.log10(.5))<.001);
    const samples=frameSamples(signal,spec,m);assert.equal(samples.weighted.length,256);assert.equal(samples.weighted[0],0);assert.equal(samples.weighted.at(-1),0);
  }
});

test('edge frames use zero extension and silence stays finite at every supported setting',()=>{
  const signal={data:new Float32Array(1000),fs:8000};
  for(const window of ['hann','hamming','rect'])for(const ms of [8,25,100]){
    const s=stft(signal,{ms,hop:5,window,pad:2});assert.equal(s.frames,25);assert.equal(s.nfft,nextPow2(ms*8)*2);assert.ok(s.db.every(v=>v===-200));
    const first=frameSamples(signal,s,0);assert.ok(first.raw.every(v=>v===0));
  }
});
