"use strict";
// Efectos por instrumento: catálogo de equipos, presets y cálculos puros (curvas, mapeos, impulsos). Se prueba con node --test.
// Guitarra y bajo: 4 pedales → amplificador → gabinete → 2 racks. Voz, piano y batería: 4 procesadores de estudio → 2 racks.
// Cada bloque: {kind, on, p:{...}}.
(function(root){
if(typeof module==='object'&&module.exports&&!root.CapzuleCapture)root.CapzuleCapture=require('./capture-core.js');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const k=(name,label,min,max,def,unit='',step)=>({name,label,min,max,def,unit,step:step??(max-min>20?1:0.1)});
const KNOB10=(name,label,def)=>k(name,label,0,10,def);

// Pedales y racks: nombres genéricos y diseño propio de Capzule.
const GEAR={
 capture:{slot:'stomp',type:'Capturas',name:'Captura Capzule',studio:true,color:'#314c58',ink:'#dceaf0',knobs:[k('input','Entrada',-18,18,0,'dB',0.1),k('output','Salida',-24,12,0,'dB',0.1)]},
 gate:{slot:'stomp',type:'Dinámica',name:'Puerta de ruido',color:'#e9e3d3',ink:'#2b2b2b',knobs:[k('threshold','Umbral',-90,-20,-60,'dB'),k('release','Release',0.02,1,0.15,'s',0.01),k('depth','Profundidad',-90,0,-40,'dB')]},
 comp:{slot:'stomp',type:'Dinámica',name:'Compresor',color:'#2f5fa8',ink:'#f2f5fa',knobs:[k('threshold','Umbral',-50,0,-24,'dB'),k('ratio','Ratio',1,12,4,':1'),KNOB10('level','Nivel',5)]},
 boost:{slot:'stomp',type:'Ganancia',name:'Booster',color:'#1f2124',ink:'#e8e8e8',knobs:[KNOB10('level','Nivel',5),KNOB10('tone','Tono',5)]},
 od:{slot:'stomp',type:'Ganancia',name:'Overdrive verde',color:'#3c9a5b',ink:'#f1f7f2',knobs:[KNOB10('drive','Drive',4),KNOB10('tone','Tono',5),KNOB10('level','Nivel',6)]},
 sd:{slot:'stomp',type:'Ganancia',name:'Overdrive amarillo',color:'#e8c234',ink:'#1d1d1d',knobs:[KNOB10('level','Nivel',6),KNOB10('drive','Drive',3),KNOB10('tone','Tono',5)]},
 dist:{slot:'stomp',type:'Ganancia',name:'Distorsión',color:'#e2742c',ink:'#1b1b1b',knobs:[KNOB10('drive','Drive',6),KNOB10('tone','Tono',5),KNOB10('level','Nivel',5)]},
 geq:{slot:'stomp',type:'Ecualizador',name:'EQ gráfico 7 bandas',color:'#c9ced3',ink:'#1b1e21',knobs:[100,200,400,800,1600,3200,6400].map(f=>k('b'+f,f>=1000?`${f/1000}k`:String(f),-15,15,0,'dB',0.1)).concat([k('level','Nivel',-15,15,0,'dB',0.1)]),sliders:true},
 chorus:{slot:'stomp',type:'Modulación',name:'Chorus',color:'#7cc3d8',ink:'#10262d',knobs:[KNOB10('rate','Velocidad',3),KNOB10('depth','Profundidad',5),KNOB10('mix','Mezcla',5)]},
 echo:{slot:'stomp',type:'Delay',name:'Eco analógico',color:'#365245',ink:'#e6efe9',knobs:[k('time','Tiempo',40,900,380,'ms'),KNOB10('feedback','Repeticiones',3),KNOB10('mix','Mezcla',3)]},
 hall:{slot:'rack',type:'Reverb',name:'Hall reverb',color:'#22252a',ink:'#f05a4f',knobs:[k('size','Tamaño',0,30,20),k('decay','Decay',300,8000,2500,'ms'),k('predelay','Pre-delay',0,200,0,'ms'),k('hpf','HPF',20,800,220,'Hz'),k('mix','Mezcla',0,100,15,'%')]},
 plate:{slot:'rack',type:'Reverb',name:'Plate reverb',color:'#22252a',ink:'#f0b44f',knobs:[k('decay','Decay',300,5000,1400,'ms'),k('predelay','Pre-delay',0,120,10,'ms'),k('tone','Brillo',0,10,6),k('mix','Mezcla',0,100,12,'%')]},
 studiodelay:{slot:'rack',type:'Delay',name:'Delay de estudio',color:'#22252a',ink:'#5fc4f0',knobs:[k('time','Tiempo',40,1500,450,'ms'),KNOB10('feedback','Repeticiones',3),k('tone','Filtro',800,12000,4500,'Hz'),k('mix','Mezcla',0,100,15,'%')]},
 room:{slot:'rack',type:'Reverb',name:'Sala de estudio',color:'#22252a',ink:'#8fe0a0',knobs:[k('size','Tamaño',0,30,6),k('decay','Decay',200,2500,700,'ms'),k('predelay','Pre-delay',0,60,4,'ms'),k('mix','Mezcla',0,100,18,'%')]},
 // Procesadores de estudio (van en los espacios de pedal; se dibujan como unidades de rack).
 eq4:{slot:'stomp',type:'Ecualizador',name:'EQ de estudio',studio:true,color:'#2a2e33',ink:'#9fd4ff',knobs:[k('hpf','Corte graves',20,400,20,'Hz'),k('low','Graves',-12,12,0,'dB',0.1),k('mid','Medios',-12,12,0,'dB',0.1),k('midf','Frec. medios',200,5000,1000,'Hz'),k('high','Agudos',-12,12,0,'dB',0.1),k('level','Nivel',-12,12,0,'dB',0.1)]},
 // Compresor de estudio: los parámetros clásicos a la vista. 'auto' (oculta en las perillas) decide si se compensa solo el volumen.
 studiocomp:{slot:'stomp',type:'Dinámica',name:'Compresor de estudio',studio:true,graph:true,color:'#1b2228',ink:'#7fe0c4',knobs:[k('threshold','Umbral',-60,0,-18,'dB',0.5),k('ratio','Ratio',1,20,4,':1',0.1),k('attack','Ataque',0.1,100,10,'ms',0.1),k('release','Release',20,1000,150,'ms'),k('knee','Codo',0,24,6,'dB',0.5),k('makeup','Compensación',-6,24,0,'dB',0.1),k('mix','Mezcla',0,100,100,'%'),{...k('auto','Compensación automática',0,1,1,'',1),hidden:true}]},
 // Compresor FET de estudio: umbral fijo; se comprime subiendo la entrada. Ataque y release van de 1 (lento) a 7 (rápido).
 // ratio es un índice de FET_RATIOS (el último, «Todos», es el modo de todos los botones apretados). meter: 0 GR, 1 entrada, 2 salida.
 fet:{slot:'stomp',type:'Dinámica',name:'Compresor FET',studio:true,fet:true,color:'#141516',ink:'#e9e4d6',knobs:[k('input','Entrada',0,10,4,'',0.1),k('output','Salida',0,10,5,'',0.1),k('attack','Ataque',1,7,3,'',0.1),k('release','Release',1,7,5,'',0.1),k('mix','Mezcla',0,100,100,'%'),{...k('ratio','Ratio',0,4,0,'',1),hidden:true},{...k('meter','Medidor',0,2,0,'',1),hidden:true}]},
 // Nivelador óptico: Ganancia y Reducción de picos de 0 a 100, Énfasis de agudos en el detector. Ocultas: mode (0 Comp, 1 Limit),
 // meter (0 reducción, 1 salida +10, 2 salida +4) y finish (acabado del frente: 0 gris, 1 plata, 2 clásico).
 opto:{slot:'stomp',type:'Dinámica',name:'Nivelador óptico',studio:true,opto:true,color:'#cfc6b4',ink:'#a8262a',knobs:[k('gain','Ganancia',0,100,40,'',0.5),k('peak','Reducción de picos',0,100,40,'',0.5),k('emphasis','Énfasis',0,100,0,'',1),{...k('mode','Comp/Limit',0,1,0,'',1),hidden:true},{...k('meter','Medidor',0,2,0,'',1),hidden:true},{...k('finish','Acabado',0,2,0,'',1),hidden:true}]},
 tubecomp:{slot:'stomp',type:'Dinámica',name:'Compresor de válvulas',studio:true,vu:true,color:'#3b3226',ink:'#f2c879',knobs:[KNOB10('peak','Reducción',4),KNOB10('gain','Ganancia',5),k('mix','Mezcla',0,100,100,'%')]},
 buscomp:{slot:'stomp',type:'Dinámica',name:'Compresor de bus',studio:true,vu:true,color:'#24282d',ink:'#ff8a65',knobs:[k('threshold','Umbral',-40,0,-18,'dB'),k('ratio','Ratio',1.5,10,4,':1'),k('attack','Ataque',1,100,30,'ms'),k('release','Release',50,1000,200,'ms'),k('makeup','Ganancia',0,12,3,'dB',0.1),k('mix','Mezcla',0,100,100,'%')]},
 deesser:{slot:'stomp',type:'Dinámica',name:'De-esser',studio:true,color:'#2b2f36',ink:'#b6a4ff',knobs:[k('freq','Frecuencia',3000,10000,6000,'Hz'),KNOB10('amount','Cantidad',4)]},
 tape:{slot:'stomp',type:'Saturación',name:'Cinta',studio:true,color:'#33291f',ink:'#ffb067',knobs:[KNOB10('drive','Saturación',3),KNOB10('warmth','Calidez',4),k('level','Nivel',-12,12,0,'dB',0.1)]},
 bassdrive:{slot:'stomp',type:'Ganancia',name:'Overdrive de bajo',color:'#5a3a8c',ink:'#f1ecf8',knobs:[KNOB10('drive','Drive',5),KNOB10('blend','Mezcla',5),KNOB10('level','Nivel',5)]},
};
// Instrumentos: qué cadena usan y qué equipos ofrece cada sección (Voz primero). Todas tienen el EQ de estudio.
const INSTRUMENTS={
 voice:{name:'Voz',accent:'#5fb4ff',amp:false,stomps:['capture','gate','eq4','studiocomp','fet','opto','tubecomp','comp','deesser','tape','chorus','echo'],racks:['plate','hall','room','studiodelay']},
 guitar:{name:'Guitarra',accent:'#e8a33d',amp:true,stomps:['capture','gate','comp','studiocomp','fet','opto','boost','od','sd','dist','geq','eq4','chorus','echo'],racks:['hall','plate','room','studiodelay'],defaults:['crunch','v412']},
 bass:{name:'Bajo',accent:'#57d38c',amp:true,stomps:['capture','gate','comp','studiocomp','fet','opto','bassdrive','geq','eq4','chorus'],racks:['room','plate','studiodelay'],defaults:['tube300','b810']},
 piano:{name:'Piano',accent:'#efe4c8',amp:false,stomps:['eq4','studiocomp','fet','opto','tubecomp','comp','tape','chorus','echo'],racks:['hall','plate','room','studiodelay']},
 drums:{name:'Batería',accent:'#ff6b5e',amp:false,stomps:['capture','gate','eq4','studiocomp','fet','opto','buscomp','tape','comp'],racks:['room','plate','hall']},
};
const instrumentOf=rig=>INSTRUMENTS[rig?.instrument]?rig.instrument:'guitar';
// Amplificadores: rango de ganancia del previo, dureza del recorte y voz del ecualizador.
const AMPS={
 voxac30:{name:'Capzule C30 · Normal',voice:'vox',channel:'normal',panel:'#9b7652',tolex:'#25201a',gain:[-10,22],hard:0.75,mid:[850,0.65],treble:2800,power:0.28,out:-6,desc:'Modelo propio de limpio británico: limpio cálido, ataque redondo y crunch suave. No es una emulación de circuito.'},
 voxtb:{name:'Capzule C30 · Brillante',voice:'vox',channel:'topboost',panel:'#9b7652',tolex:'#25201a',gain:[-8,25],hard:0.9,mid:[1100,0.7],treble:2400,power:0.32,out:-7,desc:'Modelo propio: brillo, graves/agudos interactivos, Tone Cut y trémolo. Contorno es una extensión de Capzule.'},
 clean:{name:'Limpio americano',panel:'#c7ccd1',tolex:'#1b1c1e',gain:[0,24],hard:0.6,mid:[500,0.6],treble:2600,power:0.15,out:-2,desc:'Limpios grandes con brillo; saturación suave al subir.'},
 crunch:{name:'Crunch británico',panel:'#d9c7a0',tolex:'#2a211b',gain:[8,34],hard:1.1,mid:[700,0.7],treble:2800,power:0.35,out:-5,desc:'Rock clásico: rasgueo con mordida y medios al frente.'},
 brit100:{name:'Británico 100W',panel:'#d4b25f',tolex:'#141414',gain:[12,44],hard:1.4,mid:[650,0.8],treble:3000,power:0.5,out:-8,desc:'Lead cremoso de alta ganancia con medios gruesos.'},
 cali:{name:'Californiano lead',panel:'#26282b',tolex:'#0b0b0c',gain:[16,52],hard:1.9,mid:[750,0.85],treble:3200,power:0.55,out:-10,desc:'Lead de alta ganancia muy apretado; con los medios bajos da el sonido «scooped» del thrash.'},
 orange:{name:'Naranja británico',panel:'#e9e4d8',tolex:'#e46c1f',gain:[10,42],hard:1.2,mid:[550,0.6],treble:2600,power:0.45,out:-7,desc:'Medios gruesos y graves peludos; rock y stoner con pocas perillas.'},
 custom100:{name:'Británico Custom 100',panel:'#1d1f22',tolex:'#121315',gain:[2,26],hard:0.8,mid:[600,0.5],treble:3100,power:0.3,out:-3,desc:'Enorme headroom limpio y fuerte; satura solo a volumen alto.'},
 modern:{name:'Moderno alta ganancia',panel:'#4a4f55',tolex:'#0d0e10',gain:[18,54],hard:2.2,mid:[800,0.9],treble:3400,power:0.6,out:-10,desc:'Ajustado y agresivo; graves firmes para riffs.'},
 // Bajo: corte de graves más bajo y una parte de la señal limpia por debajo de 250 Hz para que no pierda cuerpo.
 tube300:{for:'bass',name:'Válvulas 300W',panel:'#c9ccd0',tolex:'#151618',gain:[0,26],hard:0.9,mid:[500,0.7],treble:2200,power:0.3,out:-4,hp:32,bassF:80,blend:0.45,desc:'El clásico de rock: graves enormes y medios que empujan.'},
 vintagebass:{for:'bass',name:'Vintage de estudio',panel:'#9aa0a6',tolex:'#24384d',gain:[0,18],hard:0.7,mid:[400,0.6],treble:1800,power:0.2,out:-3,hp:35,bassF:90,blend:0.5,desc:'Redondo y cálido, de discos de los 60 y 70.'},
 modernbass:{for:'bass',name:'Moderno limpio',panel:'#2b2e33',tolex:'#0d0e10',gain:[0,14],hard:0.5,mid:[800,0.8],treble:3200,power:0.15,out:-2,hp:30,bassF:70,blend:0.6,desc:'Hi-fi, definido y brillante; ideal para slap y funk.'},
 fuzzbass:{for:'bass',name:'Bajo saturado',panel:'#5a3a8c',tolex:'#111013',gain:[10,40],hard:1.6,mid:[700,0.8],treble:2600,power:0.45,out:-8,hp:35,bassF:90,blend:0.55,desc:'Distorsión gruesa con los graves limpios intactos.'},
};
const AMP_KNOBS=[KNOB10('gain','Gain',6),KNOB10('bass','Bass',5),KNOB10('middle','Middle',5),KNOB10('treble','Treble',5),KNOB10('presence','Presence',5),KNOB10('master','Master',5)];
// Gabinetes: resonancia grave, pico de presencia y corte de agudos del micrófono en el centro.
const CABS={
 vox212:{name:'Capzule · 2x12 abierto',res:[115,1.6,0.8],peak:[2100,2.5],lpCenter:6300,lpEdge:3300,hpf:75,desc:'Gabinete aproximado por filtros: abierto, medios vivos y agudos redondeados; no usa IR de un altavoz real.'},
 v412:{name:'4x12 británico V',res:[105,5,1.2],peak:[2600,4],lpCenter:7200,lpEdge:3200,hpf:75,desc:'Cerrado, graves profundos y medios agresivos.'},
 g412:{name:'4x12 británico G',res:[95,4,1.1],peak:[2200,2.5],lpCenter:6400,lpEdge:3000,hpf:70,desc:'Más suave y redondo; clásico de los 70.'},
 o212:{name:'2x12 abierto',res:[125,2,0.9],peak:[3000,3],lpCenter:8000,lpEdge:3600,hpf:90,desc:'Abierto y aireado, ideal para limpios.'},
 c112:{name:'1x12 combo',res:[140,3,1.3],peak:[2400,3],lpCenter:6000,lpEdge:2900,hpf:100,desc:'Compacto y medioso.'},
 b810:{for:'bass',name:'8x10 de bajo',res:[70,5,1.0],peak:[1600,2],lpCenter:5200,lpEdge:2800,hpf:35,desc:'La «nevera»: graves profundos y pegada de rock.'},
 b410:{for:'bass',name:'4x10 de bajo',res:[90,3,1.1],peak:[2400,3],lpCenter:6500,lpEdge:3200,hpf:40,desc:'Apretado y con ataque; corta en la mezcla.'},
 b115:{for:'bass',name:'1x15 de bajo',res:[60,4,0.9],peak:[1200,1.5],lpCenter:4200,lpEdge:2400,hpf:32,desc:'Redondo y profundo, sonido vintage.'},
 ir:{name:'IR propio',desc:'Carga un archivo .wav de respuesta de impulso (gabinete + micrófono reales).'},
};
// Amplificadores y gabinetes disponibles para cada instrumento (el IR propio sirve para ambos).
const gearFor=(table,instrument)=>Object.keys(table).filter(kind=>kind==='ir'||(table[kind].for||'guitar')===instrument);
const VOX_KNOBS=[...AMP_KNOBS.map(x=>x.name==='presence'?{...x,label:'Tone Cut',def:3}:x.name==='middle'?{...x,label:'Contorno'}:x),k('tremSpeed','Trémolo Hz',1,10,4,'Hz',0.1),k('tremDepth','Trémolo',0,100,0,'%',1)];
const ampKnobs=kind=>AMPS[kind]?.voice==='vox'?VOX_KNOBS:AMP_KNOBS;
const voxTone=p=>({bass:knobDb(p.bass,10)-(p.treble/10)*2.5,treble:knobDb(p.treble,12)-(p.bass/10)*1.5,cutHz:14000*(1800/14000)**(p.presence/10)});
const CAB_KNOBS=[k('mic','Micrófono',0,1,0.3,'',0.01),k('distance','Distancia',0,1,0.2,'',0.01),k('room','Sala',0,1,0.1,'',0.01),k('level','Nivel',-12,12,0,'dB',0.1)];

const defaults=knobs=>Object.fromEntries(knobs.map(x=>[x.name,x.def]));
const knobsOf=block=>block.slot==='amp'?ampKnobs(block.kind):block.slot==='cab'?CAB_KNOBS:GEAR[block.kind]?.knobs||[];
function makeBlock(slot,kind,p={}){
 const base={slot,kind,on:true};
 const knobs=slot==='amp'?ampKnobs(kind):slot==='cab'?CAB_KNOBS:GEAR[kind].knobs;
 return {...base,p:{...defaults(knobs),...p}};
}
function emptyRig(instrument='guitar'){
 const def=INSTRUMENTS[instrument]||INSTRUMENTS.guitar;
 return {on:true,instrument:INSTRUMENTS[instrument]?instrument:'guitar',preset:'',out:0,stomps:[null,null,null,null],amp:def.amp?makeBlock('amp',def.defaults[0]):null,cab:def.amp?makeBlock('cab',def.defaults[1]):null,racks:[null,null]};
}
// Limpia lo que venga de disco o de un preset: modelos desconocidos y valores fuera de rango.
function normalize(rig){
 const r=rig||{},instrument=instrumentOf(r),def=INSTRUMENTS[instrument];
 const clean=(block,slot)=>{
  if((slot==='amp'||slot==='cab')&&!def.amp)return null;
  if(!block)return slot==='amp'||slot==='cab'?makeBlock(slot,def.defaults[slot==='amp'?0:1]):null;
  const valid=slot==='amp'?gearFor(AMPS,instrument).includes(block.kind):slot==='cab'?gearFor(CABS,instrument).includes(block.kind):GEAR[block.kind]?.slot===slot&&def[slot+'s'].includes(block.kind);
  if(!valid)return slot==='amp'?makeBlock('amp',def.defaults[0]):slot==='cab'?makeBlock('cab',def.defaults[1]):null;
  const out=makeBlock(slot,block.kind);out.on=block.on!==false;
  for(const knob of knobsOf(out)){const v=Number(block.p?.[knob.name]);if(Number.isFinite(v))out.p[knob.name]=clamp(v,knob.min,knob.max)}
  if(slot==='cab'&&block.ir&&typeof block.ir.bufferId==='string')out.ir={bufferId:block.ir.bufferId,name:String(block.ir.name||'IR')};
  if(block.kind==='capture'&&block.model)out.model=globalThis.CapzuleCapture.validate(block.model);
  return out;
 };
 return {on:r.on!==false,instrument,preset:String(r.preset||''),out:clamp(Number(r.out)||0,-24,12),
  stomps:[0,1,2,3].map(i=>clean(r.stomps?.[i],'stomp')),amp:clean(r.amp,'amp'),cab:clean(r.cab,'cab'),racks:[0,1].map(i=>clean(r.racks?.[i],'rack'))};
}
// Firma de estructura: si cambia, se reconstruye el grafo; si no, solo se mueven parámetros.
function structure(rig){
 if(!rig?.on)return 'off';
 const b=x=>x?`${x.kind}${x.on?'':'·off'}${x.ir?'·'+x.ir.bufferId:''}${x.model?'·'+JSON.stringify(x.model):''}`:'-';
 return [...rig.stomps.map(b),b(rig.amp),b(rig.cab),...rig.racks.map(b)].join('|');
}

// Curvas de saturación (tanh asimétrica: armónicos pares como en válvulas). hard: dureza del recorte.
function curve(hard,asym=0.12,n=2048){
 const c=new Float32Array(n),norm=Math.tanh(hard*(1+asym));
 for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(hard*(x+asym*x*x))/norm}
 return c;
}
// Web Audio suma una ganancia automática al comprimir; esto la calcula (en dB) para poder anularla.
const compMakeupDb=(threshold,ratio)=>0.6*Math.max(0,-threshold)*(1-1/ratio);
// Curva del compresor (dB de entrada → dB de salida): igual bajo el umbral, pendiente 1/ratio encima y un codo suave
// que empieza en el umbral y dura 'knee' dB, como el DynamicsCompressor de Web Audio.
function compCurve(x,threshold,ratio,knee=0){
 if(x<=threshold)return x;
 if(knee>0&&x<threshold+knee){const t=(x-threshold)/knee;return threshold+knee*(t+(1/ratio-1)*t*t/2)}
 return threshold+(knee>0?knee*(1+1/ratio)/2:0)+(x-threshold-knee)/ratio;
}
// Atajos del compresor de estudio, con los mismos parámetros que explica cualquier curso de compresión.
// Compresor FET: ratios de sus botones y mapeos de las perillas (umbral fijo en -24 dB, como los FET clásicos).
const FET_RATIOS=[{label:'4',ratio:4},{label:'8',ratio:8},{label:'12',ratio:12},{label:'20',ratio:20},{label:'Todos',ratio:20,all:true}];
const fetInputDb=v=>v*3.6;                    // 0–10 → 0…+36 dB hacia el umbral fijo
const fetOutputDb=v=>(v-5)*4.8;               // 5 = 0 dB, ±24 dB
const fetAttack=v=>0.0008*(0.02/0.8)**((v-1)/6);   // 1 → 800 µs, 7 → 20 µs
const fetRelease=v=>1.1*(0.05/1.1)**((v-1)/6);     // 1 → 1,1 s, 7 → 50 ms
// Nivelador óptico: Ganancia 40 ≈ 0 dB; Reducción de picos sube la ganancia del detector (más luz → más compresión).
const optoGainDb=v=>(v-40)*0.5;
const optoPeakDb=v=>v*0.5;
const OPTO_FINISHES=[{id:'gris',name:'Azul estudio'},{id:'plata',name:'Plata'},{id:'clasico',name:'Clásico'}];
const COMP_STYLES=[
 {id:'suave',name:'Suave',p:{threshold:-18,ratio:2,attack:15,release:200,knee:10}},
 {id:'voz',name:'Voz',p:{threshold:-22,ratio:3,attack:5,release:120,knee:6}},
 {id:'firme',name:'Firme',p:{threshold:-26,ratio:6,attack:3,release:80,knee:4}},
 {id:'golpe',name:'Golpe de batería',p:{threshold:-20,ratio:4,attack:30,release:150,knee:3}},
 {id:'limitador',name:'Limitador',p:{threshold:-6,ratio:20,attack:0.5,release:50,knee:0}}
];
const knobDb=(v,range=12)=>(v-5)/5*range;      // perilla 0–10 → ±range dB, 5 = plano
const ampGainDb=(model,v)=>model.gain[0]+(model.gain[1]-model.gain[0])*v/10;
const micCutoff=(cab,mic)=>cab.lpCenter*(cab.lpEdge/cab.lpCenter)**clamp(mic,0,1);
// Reverb: ruido con caída exponencial (−60 dB en "decay"); size densifica y ensancha.
function impulse(rate,decayMs,size=15,seed=12345){
 const length=Math.max(1,Math.floor(rate*Math.min(10,decayMs/1000*1.1))),chans=[new Float32Array(length),new Float32Array(length)];
 let s=seed;const rnd=()=>{s=(s*16807)%2147483647;return s/2147483647*2-1};
 const tau=decayMs/1000/6.91,early=Math.floor(rate*(0.004+size/30*0.03));
 for(const data of chans)for(let i=0;i<length;i++){const t=i/rate;const env=Math.exp(-t/tau)*(i<early?i/early:1);data[i]=rnd()*env*0.5}
 return chans;
}

const st=(kind,p)=>makeBlock('stomp',kind,p),rk=(kind,p)=>makeBlock('rack',kind,p);
// Presets inspirados en sonidos conocidos; los valores vienen de recetas públicas de tono, como punto de partida.
const PRESETS=[
 {id:'beatclean',name:'Beat · limpio 60s',note:'Punto de partida propio: Normal cálido, gabinete abierto y sala corta. Ajusta Gain a la salida de tu guitarra.',rig:{on:true,out:0,stomps:[null,null,null,null],amp:makeBlock('amp','voxac30',{gain:3.2,bass:5,middle:5,treble:5.8,presence:2.5,master:5}),cab:makeBlock('cab','vox212',{mic:0.42,distance:0.3,room:0.1}),racks:[rk('room',{size:10,decay:700,predelay:8,mix:8}),null]}},
 {id:'beatjangle',name:'Beat · jangle brillante',note:'Top Boost con ataque brillante y eco corto discreto; receta propia, no un preset histórico.',rig:{on:true,out:0,stomps:[st('echo',{time:110,feedback:1,mix:0.8}),null,null,null],amp:makeBlock('amp','voxtb',{gain:4,bass:3.8,middle:5.2,treble:6.5,presence:3.2,master:5}),cab:makeBlock('cab','vox212',{mic:0.35,distance:0.25,room:0.12}),racks:[rk('plate',{decay:850,predelay:10,tone:5,mix:7}),null]}},
 {id:'beatcrunch',name:'Beat · crunch de Liverpool',note:'Top Boost al borde de saturación. Baja el volumen de la guitarra para limpiar; receta propia.',rig:{on:true,out:0,stomps:[null,null,null,null],amp:makeBlock('amp','voxtb',{gain:6.8,bass:4,middle:5.8,treble:6,presence:4,master:5}),cab:makeBlock('cab','vox212',{mic:0.48,distance:0.3,room:0.08}),racks:[rk('room',{size:10,decay:650,predelay:5,mix:6}),null]}},
 {id:'balada91',name:'Balada épica · 1991',note:'Inspirado en «November Rain»: gate, overdrive como boost, 100W británico con gain 7.8, 4x12 y hall largo al 15 %.',
  rig:{on:true,out:0,stomps:[st('gate',{threshold:-60.8,release:0.15,depth:-40}),st('sd',{level:7,drive:1.5,tone:5}),st('geq',{b3200:-1.4}),null],amp:makeBlock('amp','brit100',{gain:7.8,bass:4,middle:5.5,treble:5,presence:3,master:6}),cab:makeBlock('cab','v412',{mic:0.25,distance:0.2,room:0.12}),racks:[rk('hall',{size:20,decay:4300,predelay:0,hpf:220,mix:15}),null]}},
 {id:'grunge91',name:'Grunge · 1991',note:'Inspirado en «Even Flow»: overdrive verde empujando un crunch británico, medios presentes y una placa corta.',
  rig:{on:true,out:0,stomps:[st('gate',{threshold:-62,release:0.2,depth:-30}),st('od',{drive:3,tone:6,level:6.5}),null,null],amp:makeBlock('amp','crunch',{gain:7,bass:6,middle:6.5,treble:6,presence:5,master:6}),cab:makeBlock('cab','g412',{mic:0.4,distance:0.25,room:0.15}),racks:[rk('plate',{decay:1200,predelay:15,tone:5,mix:8}),null]}},
 {id:'thrash88',name:'Thrash · 1988',note:'Inspirado en «Blackened»: lead californiano con gain 9.5, medios casi en cero y EQ gráfico en V (graves y agudos arriba, medios abajo).',
  rig:{on:true,out:0,stomps:[st('gate',{threshold:-55,release:0.06,depth:-70}),st('geq',{b100:4,b200:2,b400:-2,b800:-5,b1600:-2.5,b3200:2,b6400:4}),null,null],amp:makeBlock('amp','cali',{gain:9.5,bass:6,middle:1,treble:7,presence:6,master:5}),cab:makeBlock('cab','v412',{mic:0.2,distance:0.15,room:0.05}),racks:[null,null]}},
 {id:'crunch',name:'Crunch clásico',note:'Rock de rasgueo: crunch británico sin pedales y un poco de sala.',
  rig:{on:true,out:0,stomps:[null,null,null,null],amp:makeBlock('amp','crunch',{gain:5.5,bass:5,middle:6,treble:6,presence:5.5,master:5}),cab:makeBlock('cab','v412',{mic:0.35,distance:0.2,room:0.15}),racks:[null,null]}},
 {id:'limpio',name:'Limpio cristalino',note:'Compresor, chorus suave, limpio americano en 2x12 abierto, hall y delay de estudio.',
  rig:{on:true,out:0,stomps:[st('comp',{threshold:-28,ratio:4,level:5.5}),st('chorus',{rate:2.5,depth:4,mix:4}),null,null],amp:makeBlock('amp','clean',{gain:3,bass:5.5,middle:4.5,treble:6.5,presence:6,master:5}),cab:makeBlock('cab','o212',{mic:0.3,distance:0.3,room:0.2}),racks:[rk('hall',{size:16,decay:2600,predelay:20,hpf:200,mix:20}),rk('studiodelay',{time:420,feedback:3,tone:4000,mix:15})]}},
 {id:'moderno',name:'Moderno alta ganancia',note:'Gate firme, booster delante y amplificador moderno para riffs apretados.',
  rig:{on:true,out:0,stomps:[st('gate',{threshold:-50,release:0.08,depth:-60}),st('boost',{level:6,tone:6}),null,null],amp:makeBlock('amp','modern',{gain:7.5,bass:6,middle:4.5,treble:6,presence:6,master:5}),cab:makeBlock('cab','v412',{mic:0.2,distance:0.1,room:0.05}),racks:[rk('plate',{decay:900,predelay:0,tone:6,mix:6}),null]}},
 // Voz
 {id:'vozrock',instrument:'voice',name:'Voz rock',note:'Gate suave, EQ que limpia graves y suma presencia, compresor de válvulas, de-esser y placa corta.',
  rig:{on:true,instrument:'voice',out:0,stomps:[st('gate',{threshold:-58,release:0.2,depth:-20}),st('eq4',{hpf:100,low:-1.5,mid:2.5,midf:3000,high:2,level:0}),st('tubecomp',{peak:5.5,gain:5.5,mix:100}),st('deesser',{freq:6500,amount:4.5})],amp:null,cab:null,racks:[rk('plate',{decay:1300,predelay:20,tone:6,mix:12}),rk('studiodelay',{time:300,feedback:2,tone:4000,mix:8})]}},
 {id:'vozbalada',instrument:'voice',name:'Voz balada',note:'Compresión suave y aire arriba; hall largo y delay para una voz íntima pero grande.',
  rig:{on:true,instrument:'voice',out:0,stomps:[st('eq4',{hpf:90,low:0,mid:-1.5,midf:400,high:3,level:0}),st('tubecomp',{peak:4,gain:5,mix:100}),st('deesser',{freq:7000,amount:3.5}),null],amp:null,cab:null,racks:[rk('hall',{size:22,decay:3200,predelay:40,hpf:250,mix:16}),rk('studiodelay',{time:450,feedback:3,tone:3500,mix:10})]}},
 {id:'vozhablada',instrument:'voice',name:'Voz hablada',note:'Para narración o voces guía: gate, EQ claro, compresor firme y sin efectos de ambiente.',
  rig:{on:true,instrument:'voice',out:0,stomps:[st('gate',{threshold:-55,release:0.15,depth:-30}),st('eq4',{hpf:80,low:-1,mid:2,midf:2500,high:1,level:0}),st('comp',{threshold:-22,ratio:3,level:5}),st('deesser',{freq:6000,amount:4})],amp:null,cab:null,racks:[null,null]}},
 {id:'vozoptica',instrument:'voice',name:'Voz con óptico',note:'El clásico para voces: nivelador óptico en Comp con reducción de picos media, un poco de énfasis para las «s» y una placa suave.',
  rig:{on:true,instrument:'voice',out:0,stomps:[st('eq4',{hpf:90,low:-1,mid:1.5,midf:2800,high:2,level:0}),st('opto',{gain:52,peak:45,emphasis:25,mode:0,meter:0,finish:0}),null,null],amp:null,cab:null,racks:[rk('plate',{decay:1400,predelay:20,tone:6,mix:12}),null]}},
 // Bajo
 {id:'bajorock',instrument:'bass',name:'Bajo rock',note:'Compresor parejo, válvulas 300W y la 8x10: graves grandes con medios que empujan.',
  rig:{on:true,instrument:'bass',out:0,stomps:[st('comp',{threshold:-24,ratio:4,level:5.5}),null,null,null],amp:makeBlock('amp','tube300',{gain:5,bass:6,middle:5.5,treble:5,presence:4.5,master:5}),cab:makeBlock('cab','b810',{mic:0.3,distance:0.2,room:0.05}),racks:[null,null]}},
 {id:'bajogrunge',instrument:'bass',name:'Bajo grunge',note:'Overdrive de bajo mezclado con la señal limpia y una 4x10 que corta.',
  rig:{on:true,instrument:'bass',out:0,stomps:[st('comp',{threshold:-20,ratio:3,level:5}),st('bassdrive',{drive:6,blend:5.5,level:5}),null,null],amp:makeBlock('amp','tube300',{gain:6,bass:6,middle:6,treble:5.5,presence:5,master:5}),cab:makeBlock('cab','b410',{mic:0.35,distance:0.2,room:0.05}),racks:[null,null]}},
 {id:'bajovintage',instrument:'bass',name:'Bajo vintage',note:'Vintage de estudio en 1x15: redondo, cálido y sin agudos de más.',
  rig:{on:true,instrument:'bass',out:0,stomps:[st('eq4',{hpf:30,low:1.5,mid:0,midf:800,high:-3,level:0}),null,null,null],amp:makeBlock('amp','vintagebass',{gain:4,bass:6,middle:5,treble:4,presence:4,master:5}),cab:makeBlock('cab','b115',{mic:0.4,distance:0.3,room:0.1}),racks:[rk('room',{size:5,decay:500,predelay:2,mix:6}),null]}},
 {id:'bajofet',instrument:'bass',name:'Bajo con FET',note:'El truco clásico: compresor FET con ratio 4, ataque medio y release rápido para un bajo parejo y con pegada, antes de las válvulas.',
  rig:{on:true,instrument:'bass',out:0,stomps:[st('fet',{input:5,output:5.5,attack:3,release:6,mix:100,ratio:0,meter:0}),null,null,null],amp:makeBlock('amp','tube300',{gain:4.5,bass:6,middle:5.5,treble:5,presence:4.5,master:5}),cab:makeBlock('cab','b810',{mic:0.3,distance:0.2,room:0.05}),racks:[null,null]}},
 // Piano
 {id:'pianobrillante',instrument:'piano',name:'Piano brillante',note:'Presencia arriba, compresión suave y un hall amplio: para pop y baladas.',
  rig:{on:true,instrument:'piano',out:0,stomps:[st('eq4',{hpf:40,low:-1,mid:-1.5,midf:350,high:2.5,level:0}),st('comp',{threshold:-20,ratio:2,level:5.5}),null,null],amp:null,cab:null,racks:[rk('hall',{size:20,decay:2600,predelay:25,hpf:200,mix:14}),null]}},
 {id:'pianocalido',instrument:'piano',name:'Piano cálido',note:'Agudos suavizados, cinta para redondear y una placa corta.',
  rig:{on:true,instrument:'piano',out:0,stomps:[st('eq4',{hpf:35,low:1,mid:0,midf:800,high:-2.5,level:0}),st('tape',{drive:3.5,warmth:6,level:0}),st('tubecomp',{peak:3,gain:5,mix:70}),null],amp:null,cab:null,racks:[rk('plate',{decay:1500,predelay:15,tone:4,mix:12}),null]}},
 {id:'pianobar',instrument:'piano',name:'Piano de bar',note:'Honky-tonk: un chorus leve que desafina, cinta y sala pequeña.',
  rig:{on:true,instrument:'piano',out:0,stomps:[st('chorus',{rate:1.5,depth:3,mix:3.5}),st('eq4',{hpf:60,low:-2,mid:2,midf:1500,high:1,level:0}),st('tape',{drive:4,warmth:5,level:0}),null],amp:null,cab:null,racks:[rk('room',{size:8,decay:800,predelay:5,mix:16}),null]}},
 // Batería
 {id:'tomvivo',instrument:'drums',name:'Tom · mezcla en vivo',note:'Como en la serie de Cristian Villanueva: puerta suave que actúa como expansor (deja la resonancia y no deja pasar el ride), EQ que limpia y define, y compresión 5:1 solo para los picos.',
  rig:{on:true,instrument:'drums',out:0,stomps:[st('gate',{threshold:-45,release:0.35,depth:-15}),st('eq4',{hpf:70,low:0,mid:-3,midf:400,high:1.5,level:0}),st('comp',{threshold:-18,ratio:5,level:5.5}),null],amp:null,cab:null,racks:[rk('room',{size:6,decay:600,predelay:3,mix:10}),null]}},
 {id:'bateriarock',instrument:'drums',name:'Batería rock',note:'EQ con pegada, compresor de bus con ataque lento para que pase el golpe y una sala.',
  rig:{on:true,instrument:'drums',out:0,stomps:[st('eq4',{hpf:30,low:2,mid:-2,midf:450,high:2,level:0}),st('buscomp',{threshold:-20,ratio:4,attack:30,release:200,makeup:3,mix:100}),null,null],amp:null,cab:null,racks:[rk('room',{size:10,decay:900,predelay:6,mix:15}),null]}},
 {id:'bateria88',instrument:'drums',name:'Batería thrash · 1988',note:'Graves y agudos arriba, medios muy abajo, compresión fuerte y una sala corta y seca.',
  rig:{on:true,instrument:'drums',out:0,stomps:[st('gate',{threshold:-50,release:0.08,depth:-40}),st('eq4',{hpf:35,low:3,mid:-5,midf:500,high:3.5,level:0}),st('buscomp',{threshold:-24,ratio:6,attack:10,release:120,makeup:4,mix:100}),null],amp:null,cab:null,racks:[rk('room',{size:5,decay:500,predelay:2,mix:10}),null]}},
 {id:'bateriavintage',instrument:'drums',name:'Batería vintage',note:'Cinta, compresión en paralelo y una placa: sonido de los 70.',
  rig:{on:true,instrument:'drums',out:0,stomps:[st('tape',{drive:5,warmth:6,level:0}),st('buscomp',{threshold:-26,ratio:4,attack:20,release:250,makeup:4,mix:50}),st('eq4',{hpf:30,low:1,mid:0,midf:1000,high:-2,level:0}),null],amp:null,cab:null,racks:[rk('plate',{decay:1600,predelay:10,tone:5,mix:10}),null]}}
];
function preset(id){const p=PRESETS.find(x=>x.id===id);return p?{...normalize(JSON.parse(JSON.stringify(p.rig))),preset:p.id}:null}

const api={GEAR,AMPS,CABS,INSTRUMENTS,instrumentOf,gearFor,AMP_KNOBS,VOX_KNOBS,ampKnobs,voxTone,CAB_KNOBS,PRESETS,makeBlock,emptyRig,normalize,structure,knobsOf,curve,knobDb,compMakeupDb,compCurve,COMP_STYLES,FET_RATIOS,optoGainDb,optoPeakDb,OPTO_FINISHES,fetInputDb,fetOutputDb,fetAttack,fetRelease,ampGainDb,micCutoff,impulse,preset,clamp};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzuleRig=api;
})(typeof self!=='undefined'?self:globalThis);
