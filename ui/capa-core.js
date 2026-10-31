"use strict";
// CAPA: decisiones de tiempo sin estado (ataques, compases, cierre al compás). Se prueba con node --test.
(function(root){
const mod=(v,m)=>((v%m)+m)%m;
// RMS en ventanas de 5 ms.
function envelope(samples,rate){
 const hop=Math.max(1,Math.round(rate*0.005)),n=Math.floor(samples.length/hop),env=new Float32Array(n);
 for(let i=0;i<n;i++){let sum=0;for(let j=i*hop;j<(i+1)*hop;j++)sum+=samples[j]*samples[j];env[i]=Math.sqrt(sum/hop)}
 return {env,hop};
}
// Ataques: subida brusca sobre el ruido de fondo, separados al menos 50 ms. Devuelve índices de muestra.
function attacks(samples,rate){
 const {env,hop}=envelope(samples,rate);if(env.length<8)return [];
 const sorted=Float32Array.from(env).sort(),floor=sorted[Math.floor(sorted.length*0.2)];
 const threshold=Math.max(floor*6,10**(-48/20)),found=[];let last=-Infinity;
 for(let i=6;i<env.length;i++){
  let before=0;for(let k=i-6;k<i;k++)before+=env[k];before=Math.max(before/6,1e-9);
  if(env[i]>threshold&&env[i]>before*1.6&&i-last>=10){
   // Retrocede hasta el inicio de la subida para no cortar el transitorio.
   let start=i;while(start>0&&env[start-1]>before*1.15&&i-start<4)start--;
   found.push(start*hop);last=i;
  }
 }
 return found;
}
// mode 'first': primer ataque de la ventana. 'nearest': el más cercano a target (muestra).
function findAttack(samples,rate,target,mode){
 const list=attacks(samples,rate);if(!list.length)return null;
 if(mode==='first')return list[0];
 return list.reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a);
}
// La primera capa fija la duración; elige cuántos compases tiene según el tempo más parecido al de la sesión.
function chooseBars(lengthSec,preferredBpm){
 const pref=preferredBpm>0?preferredBpm:120;let best=null;
 for(const bars of [1,2,4,8,16]){const bpm=bars*240/lengthSec;if(bpm<50||bpm>220)continue;const score=Math.abs(Math.log(bpm/pref));if(!best||score<best.score)best={bars,bpm,score}}
 if(!best){const bars=Math.max(1,Math.round(lengthSec*pref/240));best={bars,bpm:bars*240/lengthSec}}
 return {bars:best.bars,bpm:best.bpm};
}
// Pisar justo después del "uno" (15 % del compás) empieza en ese compás gracias al buffer; si no, en el siguiente.
function armBar(pos){const f=Math.floor(pos);return pos-f<0.15?f:f+1}
// Cerrar poco después de un límite (25 %) recorta hacia atrás; si no, sigue hasta el próximo límite.
function closeBar(pos,startBar){const f=Math.floor(pos);if(pos-f<0.25&&f>startBar)return f;return Math.max(startBar+1,Math.ceil(pos))}
// Las capas siguientes duran ½×, 1×, 2× o 4× la primera; en empate gana la más larga para no cortar música.
function snapLength(bars,master){
 const options=[master*4,master*2,master,master/2].filter(x=>x>=1&&Number.isInteger(x));
 return options.reduce((a,b)=>Math.abs(b-bars)<Math.abs(a-bars)?b:a);
}
// Fundido corto en los bordes: el loop se une sin clic.
function fadeEdges(data,rate,ms=4){
 const n=Math.min(Math.floor(data.length/2),Math.round(rate*ms/1000));
 for(let i=0;i<n;i++){const g=i/n;data[i]*=g;data[data.length-1-i]*=g}
 return data;
}
// Detección de umbral de audio para auto-disparo inteligente (evita retrasos al empezar a tocar).
function detectThreshold(samples,thresholdLinear=0.018){
 for(let i=0;i<samples.length;i++){if(Math.abs(samples[i])>=thresholdLinear)return i}
 return -1;
}
// Mezcla de capas para Overdub Infinito (Sound-on-Sound) con retención de feedback.
function mixOverdub(baseData,overdubData,feedback=1.0,overdubGain=1.0){
 const len=baseData.length,out=new Float32Array(len);
 for(let i=0;i<len;i++){
  const b=baseData[i]*feedback,o=(overdubData[i%overdubData.length]||0)*overdubGain;
  const sum=b+o;
  // Limitador suave analógico para evitar saturación digital brusca
  out[i]=sum>1.2?1.2:sum<-1.2?-1.2:sum-0.15*sum*sum*sum;
 }
 return out;
}
const api={attacks,findAttack,chooseBars,armBar,closeBar,snapLength,fadeEdges,mod,detectThreshold,mixOverdub};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzuleCapa=api;
})(typeof self!=='undefined'?self:globalThis);
