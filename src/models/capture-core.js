/* Modelo aprendido propio: FIR causal → tanh con bias, por etapas. Sin pesos de terceros. */
(function(root){
'use strict';
function validate(data){
 if(!data||data.format!=='capzule-capture-v1')throw Error('Formato de captura desconocido');
 if(![44100,48000,88200,96000].includes(data.sampleRate))throw Error('Frecuencia de captura no soportada');
 if(!Array.isArray(data.stages)||!data.stages.length||data.stages.length>4)throw Error('La captura requiere entre 1 y 4 etapas');
 const number=(v,min,max)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Parámetro de captura inválido');return v};
 const stages=data.stages.map(s=>{if(!Array.isArray(s.taps)||!s.taps.length||s.taps.length>63)throw Error('Filtro de captura inválido');const taps=s.taps.map(v=>number(v,-8,8));if(taps.reduce((a,v)=>a+Math.abs(v),0)>16)throw Error('Ganancia de filtro excesiva');return {taps,drive:number(s.drive,0.01,16),bias:number(s.bias,-1,1),gain:number(s.gain,0.01,4)}});
 return {format:'capzule-capture-v1',name:String(data.name||'Mi captura').slice(0,80),sampleRate:data.sampleRate,stages};
}
class Processor{
 constructor(model,channels=2){this.model=validate(model);this.states=Array.from({length:channels},()=>this.model.stages.map(s=>({ring:new Float64Array(s.taps.length),at:0})));}
 sample(x,channel=0){const states=this.states[channel];for(let n=0;n<this.model.stages.length;n++){const s=this.model.stages[n],state=states[n];state.ring[state.at]=x;let y=0;for(let k=0;k<s.taps.length;k++)y+=s.taps[k]*state.ring[(state.at-k+s.taps.length)%s.taps.length];state.at=(state.at+1)%s.taps.length;x=(Math.tanh(s.drive*y+s.bias)-Math.tanh(s.bias))*s.gain}return x;}
}
const api={validate,Processor};root.CapzuleCapture=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
