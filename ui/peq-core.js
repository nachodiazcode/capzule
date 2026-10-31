"use strict";
// EQ Capzule: formas de banda, modelos con los límites del equipo que imitan, notas musicales y orden de los cortes.
// Puro (sin Web Audio) para probarlo con node --test. track.fx.peq = {on, out, scale, bands:[{id, type, model, freq, gain, q, slope, on}]}.
(function(root){
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const TYPES={
 bell:{name:'Campana',gain:true,q:true},
 lowshelf:{name:'Shelf de graves',gain:true,q:false},
 highshelf:{name:'Shelf de agudos',gain:true,q:false},
 lowcut:{name:'Corte de graves',gain:false,q:true,slope:true},
 highcut:{name:'Corte de agudos',gain:false,q:true,slope:true},
 notch:{name:'Notch',gain:false,q:true},
 tilt:{name:'Inclinación',gain:true,q:false}
};
// Cada modelo limita la banda como el equipo real: formas, rango de frecuencia (o pasos fijos), ganancia, ancho y pendiente.
const MODELS={
 clean:{name:'Limpio',short:'LIM',color:'#7fd3ff',desc:'Digital y preciso: cualquier frecuencia, ancho y pendiente.',types:Object.keys(TYPES),freq:[10,30000],gain:30,q:[0.1,40],slopes:[12,24,48,96]},
 brit:{name:'Británico',short:'BRT',color:'#ff8f6b',desc:'Estilo consola británica: Q proporcional (con más ganancia la campana se estrecha), ±15 dB.',types:['bell','lowshelf','highshelf','lowcut','highcut'],freq:[30,16000],gain:15,q:[0.5,2.5],slopes:[12],proportional:true},
 classic:{name:'Clásico',short:'CLS',color:'#f2c14e',desc:'Estilo preamplificador de los 70: frecuencias en pasos, ancho fijo y musical, ±16 dB.',types:['lowshelf','bell','highshelf','lowcut'],gain:16,slopes:[12],
  steps:{lowshelf:[35,60,110,220],bell:[360,700,1600,3200,4800,7200],highshelf:[12000],lowcut:[50,80,160,300]},fixedQ:0.7},
 master:{name:'Mastering',short:'MST',color:'#9be37c',desc:'Estilo ecualizador de mastering: curvas anchas y suaves, ±12 dB en pasos de 0,5 dB.',types:['bell','lowshelf','highshelf','lowcut','highcut'],freq:[20,25000],gain:12,gainStep:0.5,q:[0.4,3],slopes:[12,24]}
};
const BAND_COLORS=['#7fd3ff','#ff8f6b','#9be37c','#c59bff','#ffd166','#5ee6c8','#ff7aa8','#8fb4ff'];
const MAX_BANDS=24;

const nearest=(list,v)=>list.reduce((best,x)=>Math.abs(Math.log(x/v))<Math.abs(Math.log(best/v))?x:best,list[0]);
// Ajusta una banda a su modelo. Cambiar a un modelo sin esa forma la lleva a la más parecida.
function constrain(band){
 const model=MODELS[band.model]?band.model:'clean',m=MODELS[model];
 let type=TYPES[band.type]?band.type:'bell';
 if(!m.types.includes(type))type=type==='highcut'&&m.types.includes('highshelf')?'highshelf':type==='tilt'?(m.types.includes('highshelf')?'highshelf':'bell'):'bell';
 const t=TYPES[type],steps=m.steps?.[type];
 let freq=Number(band.freq);if(!Number.isFinite(freq))freq=1000;
 freq=steps?nearest(steps,freq):clamp(freq,m.freq[0],m.freq[1]);
 let gain=t.gain?clamp(Number(band.gain)||0,-m.gain,m.gain):0;
 if(m.gainStep)gain=Math.round(gain/m.gainStep)*m.gainStep;
 let q=Number(band.q);if(!Number.isFinite(q))q=1;
 q=m.fixedQ??clamp(q,m.q[0],m.q[1]);
 const slope=nearest(m.slopes,Number(band.slope)||m.slopes[0]);
 return {id:String(band.id||''),type,model,freq:Math.round(freq*10)/10,gain:Math.round(gain*100)/100,q:Math.round(q*1000)/1000,slope,on:band.on!==false};
}
// Ancho real que usa el filtro: en el Británico la campana se estrecha al subir la ganancia.
function effectiveQ(band){
 const m=MODELS[band.model]||MODELS.clean;
 return band.type==='bell'&&m.proportional?band.q*(1+Math.abs(band.gain)/12):band.q;
}
// Etapas de biquad para un corte de N dB/oct (Butterworth): Q de cada etapa.
function cutStages(slope){
 const order=Math.max(2,Math.round(slope/6)),stages=order/2,qs=[];
 for(let k=1;k<=stages;k++)qs.push(1/(2*Math.cos(Math.PI*(2*k-1)/(2*order))));
 return qs;
}
const NOTES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function noteName(freq){const n=Math.round(12*Math.log2(freq/440))+57;return n<0?'':`${NOTES[n%12]}${Math.floor(n/12)}`}
function fmtFreq(f){return f>=1000?`${(f/1000).toFixed(f>=10000?1:2).replace(/\.?0+$/,'')} kHz`:`${f>=100?Math.round(f):f.toFixed(1)} Hz`}
function normalize(peq){
 const p=peq||{},bands=Array.isArray(p.bands)?p.bands.slice(0,MAX_BANDS).map(constrain):[];
 bands.forEach((b,i)=>{if(!b.id)b.id=`b${i+1}`});
 return {on:p.on!==false,out:clamp(Number(p.out)||0,-24,24),scale:[6,12,30].includes(p.scale)?p.scale:12,bands};
}
// Firma de estructura: cambia solo si cambian formas, pendientes, encendidos o la cantidad de bandas.
function structure(peq){return peq.on?peq.bands.map(b=>`${b.type}${b.on?'':'·off'}${b.type.endsWith('cut')?b.slope:''}`).join('|'):'off'}
function makeBand(id,freq,gain,model='clean',type='bell'){return constrain({id,type,model,freq,gain,q:type.endsWith('cut')?0.707:1,slope:24,on:true})}

// Recetas de partida. «Bombo» sigue la serie «Mezcla en vivo» (Cristian Villanueva): limpiar subgraves, quitar el «cartón»
// en 180–200 Hz y realzar el golpe de la maza cerca de 800 Hz. La resonancia molesta se busca a oído con el solo de banda.
const PRESETS=[
 {id:'bombo',name:'Bombo · mezcla en vivo',note:'Corte bajo 45 Hz, −4 dB en 190 Hz contra el sonido «acartonado» y +3 dB en 800 Hz para el golpe. Escúchalo con toda la batería, no solo.',
  bands:[{type:'lowcut',model:'clean',freq:45,slope:24,q:0.7},{type:'bell',model:'clean',freq:190,gain:-4,q:1.6},{type:'bell',model:'clean',freq:800,gain:3,q:1.4},{type:'highshelf',model:'clean',freq:6000,gain:1,q:1}]},
 // «Caja» sigue la misma serie: corte de graves en 128 Hz en ambos micrófonos para sacar bombo y bajo.
 {id:'caja-arriba',name:'Caja arriba · mezcla en vivo',note:'Corte en 128 Hz, menos medios y medios-agudos metálicos, aire en 8 kHz y una banda en 200 Hz lista para reforzar el cuerpo (empieza en 0 dB).',
  bands:[{type:'lowcut',model:'clean',freq:128,slope:24,q:0.707},{type:'bell',model:'clean',freq:200,gain:0,q:1.2},{type:'bell',model:'clean',freq:900,gain:-3,q:1.2},{type:'bell',model:'clean',freq:3000,gain:-2,q:1.4},{type:'highshelf',model:'clean',freq:8000,gain:3,q:1}]},
 {id:'caja-abajo',name:'Caja abajo · bordona',note:'Corte en 128 Hz, menos medios-agudos para evitar lo metálico y agudos arriba para el chasquido de la bordona. Revisa la polaridad junto a la caja de arriba.',
  bands:[{type:'lowcut',model:'clean',freq:128,slope:24,q:0.707},{type:'bell',model:'clean',freq:2500,gain:-3,q:1.4},{type:'highshelf',model:'clean',freq:8000,gain:4,q:1}]},
 // Toms y overheads de la misma serie: limpiar graves, despejar medios y no abusar de los agudos (resaltan platillos y caja).
 {id:'toms',name:'Toms · mezcla en vivo',note:'Corte bajo 70 Hz, −3 dB en 400 Hz para definir y apenas +1,5 dB de ataque arriba: más agudos traerían platillos y caja.',
  bands:[{type:'lowcut',model:'clean',freq:70,slope:24,q:0.707},{type:'bell',model:'clean',freq:400,gain:-3,q:1.3},{type:'highshelf',model:'clean',freq:5000,gain:1.5,q:1}]},
 {id:'overheads',name:'Overheads',note:'Corte bajo 180 Hz para que no entre el bombo, −1,5 dB en 3 kHz para suavizar el ataque de los toms y brillo moderado arriba.',
  bands:[{type:'lowcut',model:'clean',freq:180,slope:24,q:0.707},{type:'bell',model:'clean',freq:3000,gain:-1.5,q:1},{type:'highshelf',model:'master',freq:10000,gain:1,q:1}]},
 {id:'voz',name:'Voz clara',note:'Corte bajo 90 Hz, −2 dB en 300 Hz (barro), +2 dB en 3 kHz (presencia) y aire arriba de 10 kHz.',
  bands:[{type:'lowcut',model:'clean',freq:90,slope:24,q:0.7},{type:'bell',model:'brit',freq:300,gain:-2,q:1.2},{type:'bell',model:'brit',freq:3000,gain:2,q:1},{type:'highshelf',model:'master',freq:10000,gain:2,q:1}]},
 {id:'guitarra',name:'Guitarra en la mezcla',note:'Corte bajo 100 Hz para dejar sitio al bajo y al bombo, −2 dB en 400 Hz y algo de mordida en 2,5 kHz.',
  bands:[{type:'lowcut',model:'clean',freq:100,slope:24,q:0.7},{type:'bell',model:'clean',freq:400,gain:-2,q:1.4},{type:'bell',model:'clean',freq:2500,gain:1.5,q:1.2},{type:'highcut',model:'clean',freq:11000,slope:12,q:0.7}]},
 {id:'bajo',name:'Bajo con cuerpo',note:'Corte bajo 35 Hz, cuerpo en 90 Hz, −2 dB en 250 Hz y definición en 800 Hz.',
  bands:[{type:'lowcut',model:'clean',freq:35,slope:24,q:0.7},{type:'lowshelf',model:'classic',freq:110,gain:2,q:0.7},{type:'bell',model:'clean',freq:250,gain:-2,q:1.4},{type:'bell',model:'clean',freq:800,gain:2,q:1.2}]}
];
function presetBands(id){const p=PRESETS.find(x=>x.id===id);return p?p.bands.map((b,i)=>constrain({...b,id:`b${id}${i+1}`,on:true})):null}

const api={TYPES,MODELS,BAND_COLORS,MAX_BANDS,constrain,effectiveQ,cutStages,noteName,fmtFreq,normalize,structure,makeBand,PRESETS,presetBands,clamp};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzulePeq=api;
})(typeof self!=='undefined'?self:globalThis);
