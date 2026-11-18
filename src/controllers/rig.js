/* Efectos: arma el grafo de cada pista entre s.rigIn y s.rigOut (guitarra y bajo: 4 pedales → amplificador → gabinete → 2 racks;
   voz, piano y batería: 4 procesadores de estudio → 2 racks).
   Si cambia la estructura (modelo, encendido, IR) se reconstruye; si no, solo se mueven parámetros con rampas. */
const rigReady=new WeakSet(),rigLoading=new WeakMap(),rigImpulses=new Map();
const rigSupersonicModules=new WeakMap(),rigSupersonicLoading=new WeakMap(),rigSupersonicFailures=new WeakMap();
const rigSupersonicNames=['channel','fat','vintageVolume','vintageTreble','vintageBass','gain','gain2','treble','bass','middle','master'];
let rigSupersonicCompilation;
const rigDS1Modules=new WeakMap(),rigDS1Loading=new WeakMap(),rigDS1Failures=new WeakMap();
const rigDS1Names=['dist','tone','level'];
let rigDS1Compilation;
function rigPrepare(ctx){
 if(rigReady.has(ctx))return Promise.resolve(true);
 if(!rigLoading.has(ctx))rigLoading.set(ctx,Promise.all([ctx.audioWorklet.addModule('rig-worklet.js'),ctx.audioWorklet.addModule('capture-worklet.js')]).then(()=>{rigReady.add(ctx);return true}).catch(()=>false));
 return rigLoading.get(ctx);
}
function rigPrepareSupersonic(ctx){
 if(rigSupersonicModules.has(ctx))return Promise.resolve(rigSupersonicModules.get(ctx));
 if(!rigSupersonicLoading.has(ctx)){
  if(!rigSupersonicCompilation)rigSupersonicCompilation=fetch('supersonic-dsp.wasm').then(response=>{
   if(!response.ok)throw Error(`HTTP ${response.status}`);
   return response.arrayBuffer();
  }).then(bytes=>WebAssembly.compile(bytes)).catch(error=>{rigSupersonicCompilation=null;throw error});
  const ready=Promise.all([ctx.audioWorklet.addModule('supersonic-worklet.js'),rigSupersonicCompilation])
   .then(([,module])=>{
    const probe=new WebAssembly.Instance(module),dsp=probe.exports;
    const required=['capzule_init','capzule_input','capzule_output','capzule_controls','capzule_max_frames','capzule_configure','capzule_process'];
    if(!(dsp.memory instanceof WebAssembly.Memory)||required.some(name=>typeof dsp[name]!=='function')||!dsp.capzule_init(ctx.sampleRate))throw Error('Módulo DSP incompatible');
    const frames=dsp.capzule_max_frames();if(frames<128||frames>16384)throw Error('Tamaño de bloque DSP incompatible');
    const defaults=CapzuleRig.makeBlock('amp','supersonic').p,controls=new Float32Array(dsp.memory.buffer,dsp.capzule_controls(),rigSupersonicNames.length);
    rigSupersonicNames.forEach((name,index)=>{controls[index]=defaults[name]});
    for(let channel=0;channel<2;channel++){new Float32Array(dsp.memory.buffer,dsp.capzule_input(channel),frames);new Float32Array(dsp.memory.buffer,dsp.capzule_output(channel),frames)}
    if(!dsp.capzule_configure()||!dsp.capzule_process(1,2))throw Error('No se pudo inicializar el DSP');
    rigSupersonicModules.set(ctx,module);return module;
   }).catch(error=>{rigSupersonicLoading.delete(ctx);throw Error(`No se pudo cargar el modelo Super-Sonic: ${error.message}`)});
  rigSupersonicLoading.set(ctx,ready);
 }
 return rigSupersonicLoading.get(ctx);
}
function rigPrepareDS1(ctx){
 if(rigDS1Modules.has(ctx))return Promise.resolve(rigDS1Modules.get(ctx));
 if(!rigDS1Loading.has(ctx)){
  if(!rigDS1Compilation)rigDS1Compilation=fetch('ds1-dsp.wasm').then(response=>{
   if(!response.ok)throw Error(`HTTP ${response.status}`);
   return response.arrayBuffer();
  }).then(bytes=>WebAssembly.compile(bytes)).catch(error=>{rigDS1Compilation=null;throw error});
  const ready=Promise.all([ctx.audioWorklet.addModule('ds1-worklet.js'),rigDS1Compilation])
   .then(([,module])=>{
    const probe=new WebAssembly.Instance(module),dsp=probe.exports;
    const required=['capzule_init','capzule_input','capzule_output','capzule_controls','capzule_max_frames','capzule_configure','capzule_process'];
    if(!(dsp.memory instanceof WebAssembly.Memory)||required.some(name=>typeof dsp[name]!=='function')||!dsp.capzule_init(ctx.sampleRate))throw Error('Módulo DSP incompatible');
    const frames=dsp.capzule_max_frames();if(frames<128||frames>16384)throw Error('Tamaño de bloque DSP incompatible');
    const defaults=CapzuleRig.makeBlock('stomp','bossds1').p,controls=new Float32Array(dsp.memory.buffer,dsp.capzule_controls(),rigDS1Names.length);
    rigDS1Names.forEach((name,index)=>{controls[index]=defaults[name]});
    for(let channel=0;channel<2;channel++){new Float32Array(dsp.memory.buffer,dsp.capzule_input(channel),frames);new Float32Array(dsp.memory.buffer,dsp.capzule_output(channel),frames)}
    if(!dsp.capzule_configure()||!dsp.capzule_process(1,2))throw Error('No se pudo inicializar el DSP');
    rigDS1Failures.delete(ctx);rigDS1Modules.set(ctx,module);return module;
   }).catch(error=>{rigDS1Loading.delete(ctx);throw Error(`No se pudo cargar el modelo Boss DS-1: ${error.message}`)});
  rigDS1Loading.set(ctx,ready);
 }
 return rigDS1Loading.get(ctx);
}
async function rigPrepareProjectAmps(ctx,tracks){
 const needsSupersonic=tracks.some(track=>{
  if(!track.fx?.rig)return false;
  const rig=CapzuleRig.normalize(track.fx.rig);
  return rig.on&&rig.amp?.on&&rig.amp.kind==='supersonic';
 });
 const needsDS1=tracks.some(track=>{
  if(!track.fx?.rig)return false;
  const rig=CapzuleRig.normalize(track.fx.rig);
  return rig.on&&rig.stomps.some(block=>block?.on&&block.kind==='bossds1');
 });
 if(needsSupersonic)await rigPrepareSupersonic(ctx);
 if(needsDS1)await rigPrepareDS1(ctx);
}
function rigSupersonicError(ctx,error){
 if(rigSupersonicFailures.has(ctx))return;
 rigSupersonicFailures.set(ctx,error);rigSupersonicModules.delete(ctx);
 console.error('Super-Sonic C++:',error);
 const live=A?.ctx===ctx;
 status(`No se pudo usar el Super-Sonic C++: ${error.message}. ${live?'Se conserva el modelo anterior.':'Se cancelará la exportación.'}`,true);
 if(live)syncEngine(A);
}
function rigDS1Error(ctx,error){
 if(rigDS1Failures.has(ctx))return;
 rigDS1Failures.set(ctx,error);rigDS1Modules.delete(ctx);
 console.error('Boss DS-1 C++:',error);
 const live=A?.ctx===ctx;
 status(`No se pudo usar el Boss DS-1 C++: ${error.message}. ${live?'Se conserva el modelo anterior.':'Se cancelará la exportación.'}`,true);
 if(live)syncEngine(A);
}
function rigImpulse(ctx,decay,size,seed){
 const key=`${ctx.sampleRate}|${Math.round(decay/50)}|${Math.round(size)}|${seed}`;let buffer=rigImpulses.get(key);
 if(!buffer){const chans=CapzuleRig.impulse(ctx.sampleRate,decay,size,seed);buffer=new AudioBuffer({length:chans[0].length,numberOfChannels:2,sampleRate:ctx.sampleRate});buffer.copyToChannel(chans[0],0);buffer.copyToChannel(chans[1],1);if(rigImpulses.size>24)rigImpulses.clear();rigImpulses.set(key,buffer)}
 return buffer;
}
// IR a energía unitaria: un impulso unitario no cambia el nivel; la normalización propia de Web Audio apaga los IR cortos.
const rigIrCache=new WeakMap();
function rigNormalizedIr(buffer){
 if(!buffer)return null;if(rigIrCache.has(buffer))return rigIrCache.get(buffer);
 const data=buffer.getChannelData(0),energy=Math.sqrt(data.reduce((sum,v)=>sum+v*v,0))||1,out=new AudioBuffer({length:buffer.length,numberOfChannels:1,sampleRate:buffer.sampleRate});
 out.copyToChannel(data.map(v=>v/energy),0);rigIrCache.set(buffer,out);return out;
}
const rigCurves=new Map();
function rigCurve(hard,asym){const key=`${hard}|${asym}`;if(!rigCurves.has(key))rigCurves.set(key,CapzuleRig.curve(hard,asym));return rigCurves.get(key)}

// Cada constructor devuelve {input, output, set(p), nodes} — nodes se desconecta al reconstruir.
function rigNode(ctx){
 const nodes=[],make=(type,props={})=>{const node=ctx[`create${type}`]();for(const [k,v] of Object.entries(props)){if(node[k] instanceof AudioParam)node[k].value=v;else node[k]=v}nodes.push(node);return node};
 const chain=(...list)=>{for(let i=0;i+1<list.length;i++)list[i].connect(list[i+1]);return list};
 return {nodes,make,chain};
}
function rigBlock(ctx,block,now){
 const R=CapzuleRig,{nodes,make,chain}=rigNode(ctx),P=(param,value)=>setParam(param,value,ctx,now);
 const wetDry=()=>{const input=make('Gain'),output=make('Gain'),dry=make('Gain'),wet=make('Gain');input.connect(dry);dry.connect(output);wet.connect(output);return {input,output,dry,wet}};
 const kind=block.slot==='amp'?'amp':block.slot==='cab'?(block.kind==='ir'?'ir':'cab'):block.kind;
 // El compresor nativo retrasa la señal unos ms: la rama seca pasa por uno neutro para que la mezcla paralela no haga peine.
 const matched=()=>make('DynamicsCompressor',{threshold:0,ratio:1,knee:0});
 switch(kind){
  case 'capture':{
   const input=make('Gain'),output=make('Gain');
   if(!block.model){input.connect(output);return {input,output,nodes,set(){}}}
   const model=CapzuleCapture.validate(block.model);
   if(model.sampleRate!==ctx.sampleRate)throw Error(`La captura ${model.name} requiere ${model.sampleRate} Hz`);
   if(!rigReady.has(ctx)){input.connect(output);return {input,output,nodes,set(){}}}
   const processor=new AudioWorkletNode(ctx,'capzule-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{model}});nodes.push(processor);input.connect(processor);processor.connect(output);
   return {input,output,nodes,set:p=>{P(input.gain,dbToGain(p.input));P(output.gain,dbToGain(p.output))}};
  }

  case 'gate':{
   if(!rigReady.has(ctx)){const g=make('Gain');return {input:g,output:g,nodes,set(){}}}
   const node=new AudioWorkletNode(ctx,'capzule-gate',{numberOfInputs:1,numberOfOutputs:1});nodes.push(node);
   const at=name=>node.parameters.get(name);
   return {input:node,output:node,nodes,set:p=>{P(at('threshold'),p.threshold);P(at('release'),p.release);P(at('depth'),p.depth)}};
  }
  case 'boost':{const [i,tone,o]=chain(make('Gain'),make('BiquadFilter',{type:'highshelf',frequency:2000}),make('Gain'));return {input:i,output:o,nodes,set:p=>{P(o.gain,dbToGain(p.level*2));P(tone.gain,R.knobDb(p.tone,6))}}}
  case 'od':case 'sd':case 'dist':{
   const green=kind==='od',dist=kind==='dist';
   const [i,hp,mid,pre,shaper,tone,o]=chain(make('Gain'),make('BiquadFilter',{type:'highpass',frequency:green?650:dist?120:350,Q:0.5}),make('BiquadFilter',{type:'peaking',frequency:green?720:dist?900:1000,Q:0.8,gain:green?5:dist?-2:3}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowpass',Q:0.6}),make('Gain'));
   shaper.curve=rigCurve(dist?3:green?1.1:1.3,dist?0.04:0.15);
   // El overdrive verde deja pasar parte de los graves limpios: aprieta sin adelgazar.
   if(green){const low=make('BiquadFilter',{type:'lowpass',frequency:300}),lowGain=make('Gain',{gain:0.35});chain(i,low,lowGain,o)}
   return {input:i,output:o,nodes,set:p=>{P(pre.gain,dbToGain((dist?20:6)+p.drive*(dist?3.5:3)));P(tone.frequency,(dist?1500:900)*(dist?5.5:6.5)**(p.tone/10));P(o.gain,dbToGain((p.level-(dist?5:6))*3))}};
  }
  case 'bossds1':{
   const module=rigDS1Modules.get(ctx);
   if(module){
    const node=new AudioWorkletNode(ctx,'capzule-ds1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'clamped-max',processorOptions:{module}});nodes.push(node);
    node.onprocessorerror=()=>rigDS1Error(ctx,Error('Falló el procesador de audio'));
    node.port.onmessage=event=>{if(event.data?.type==='error')rigDS1Error(ctx,Error(event.data.message))};
    const at=name=>node.parameters.get(name);
    return {input:node,output:node,nodes,set:p=>{P(at('dist'),p.dist);P(at('tone'),p.tone);P(at('level'),p.level)}};
   }
   // Mientras carga el DSP C++, una distorsión nativa con los mismos controles.
   const [i,hp,pre,shaper,tone,o]=chain(make('Gain'),make('BiquadFilter',{type:'highpass',frequency:120,Q:0.6}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowpass',Q:0.6}),make('Gain'));
   shaper.curve=rigCurve(2.4,0.03);
   return {input:i,output:o,nodes,set:p=>{P(pre.gain,dbToGain(12+p.dist*3.5));P(tone.frequency,900*(7**(p.tone/10)));P(o.gain,dbToGain((p.level-5)*3))}};
  }
  case 'comp':{const [c,o]=chain(make('DynamicsCompressor',{knee:6,attack:0.008,release:0.2}),make('Gain'));return {input:c,output:o,nodes,set:p=>{P(c.threshold,p.threshold);P(c.ratio,p.ratio);P(o.gain,dbToGain((p.level-5)*3+Math.abs(p.threshold)*(1-1/p.ratio)*0.35))}}}
  case 'geq':{
   const bands=[100,200,400,800,1600,3200,6400],filters=bands.map(f=>make('BiquadFilter',{type:'peaking',frequency:f,Q:1.4})),o=make('Gain');chain(...filters,o);
   return {input:filters[0],output:o,nodes,set:p=>{filters.forEach((f,i)=>P(f.gain,p['b'+bands[i]]));P(o.gain,dbToGain(p.level))}};
  }
  case 'eq4':{
   const [hp,low,mid,high,o]=chain(make('BiquadFilter',{type:'highpass',Q:0.7}),make('BiquadFilter',{type:'lowshelf',frequency:110}),make('BiquadFilter',{type:'peaking',Q:0.9}),make('BiquadFilter',{type:'highshelf',frequency:8000}),make('Gain'));
   return {input:hp,output:o,nodes,set:p=>{P(hp.frequency,p.hpf<=20?10:p.hpf);P(low.gain,p.low);P(mid.frequency,p.midf);P(mid.gain,p.mid);P(high.gain,p.high);P(o.gain,dbToGain(p.level))}};
  }
  case 'tubecomp':case 'buscomp':{
   // Rama comprimida (con válvula en el de válvulas) mezclada con la seca alineada; se anula la ganancia automática del nodo.
   const tube=kind==='tubecomp',w=wetDry(),dry=matched(),c=make('DynamicsCompressor'),makeup=make('Gain');
   w.input.disconnect();chain(w.input,dry,w.dry);
   if(tube){const shaper=make('WaveShaper',{oversample:'2x'});shaper.curve=rigCurve(0.9,0.08);chain(w.input,c,shaper,makeup,w.wet)}else chain(w.input,c,makeup,w.wet);
   return {...w,nodes,reduction:()=>c.reduction,set:p=>{
    const threshold=tube?-10-p.peak*3.2:p.threshold,ratio=tube?4:p.ratio,mix=p.mix/100;
    P(c.threshold,threshold);P(c.ratio,ratio);P(c.knee,tube?10:4);P(c.attack,tube?0.01:p.attack/1000);P(c.release,tube?0.3:p.release/1000);
    P(makeup.gain,dbToGain(-R.compMakeupDb(threshold,ratio)+(tube?(p.gain-5)*2.4+p.peak*1.2:p.makeup)));P(w.wet.gain,mix);P(w.dry.gain,1-mix);
   }};
  }
  case 'studiocomp':{
   // Medidores de entrada y salida para el gráfico; la ganancia automática del nodo se deja o se anula según 'auto'.
   const w=wetDry(),dry=matched(),c=make('DynamicsCompressor'),makeup=make('Gain'),inMeter=make('Analyser',{fftSize:1024}),outMeter=make('Analyser',{fftSize:1024});
   w.input.disconnect();chain(w.input,dry,w.dry);chain(w.input,c,makeup,w.wet);w.input.connect(inMeter);w.output.connect(outMeter);
   const buffer=new Float32Array(1024),peakDb=node=>{node.getFloatTimeDomainData(buffer);let m=0;for(const v of buffer){const a=Math.abs(v);if(a>m)m=a}return m>1e-6?20*Math.log10(m):-120};
   return {...w,nodes,reduction:()=>c.reduction,levels:()=>({input:peakDb(inMeter),output:peakDb(outMeter),reduction:c.reduction}),set:p=>{
    const mix=p.mix/100;P(c.threshold,p.threshold);P(c.ratio,p.ratio);P(c.knee,p.knee);P(c.attack,p.attack/1000);P(c.release,p.release/1000);
    P(makeup.gain,dbToGain((p.auto?0:-R.compMakeupDb(p.threshold,p.ratio))+p.makeup));P(w.wet.gain,mix);P(w.dry.gain,1-mix);
   }};
  }
  case 'opto':{
   // Célula óptica en rig-worklet.js; mientras carga, un compresor nativo lento con ratio parecido.
   if(rigReady.has(ctx)){
    const node=new AudioWorkletNode(ctx,'capzule-opto',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});nodes.push(node);
    const at=name=>node.parameters.get(name),db=v=>v>1e-6?20*Math.log10(v):-120;let last={gr:0,output:0};node.port.onmessage=event=>{last=event.data};
    return {input:node,output:node,nodes,reduction:()=>-last.gr,levels:()=>({input:-120,output:db(last.output),reduction:-last.gr}),set:p=>{P(at('peak'),R.optoPeakDb(p.peak));P(at('gain'),R.optoGainDb(p.gain));P(at('limit'),p.mode);P(at('emphasis'),p.emphasis/100)}};
   }
   const [c,fix,o]=chain(make('DynamicsCompressor',{knee:12,attack:0.01,release:0.5}),make('Gain'),make('Gain'));
   return {input:c,output:o,nodes,reduction:()=>c.reduction,set:p=>{const threshold=-R.optoPeakDb(p.peak),ratio=p.mode?10:3;P(c.threshold,threshold);P(c.ratio,ratio);P(fix.gain,dbToGain(-R.compMakeupDb(threshold,ratio)));P(o.gain,dbToGain(R.optoGainDb(p.gain)))}};
  }
  case 'fet':{
   // Con el worklet cargado: modelo por realimentación a 2x (rig-worklet.js). Mientras carga, la versión nativa de abajo.
   if(rigReady.has(ctx)){
    const node=new AudioWorkletNode(ctx,'capzule-fet',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});nodes.push(node);
    const at=name=>node.parameters.get(name),db=v=>v>1e-6?20*Math.log10(v):-120;let last={gr:0,input:0,output:0};
    node.port.onmessage=event=>{last=event.data};
    return {input:node,output:node,nodes,reduction:()=>-last.gr,levels:()=>({input:db(last.input),output:db(last.output),reduction:-last.gr}),set:p=>{
     const r=R.FET_RATIOS[Math.round(p.ratio)]||R.FET_RATIOS[0];
     P(at('input'),R.fetInputDb(p.input));P(at('output'),R.fetOutputDb(p.output));P(at('attack'),R.fetAttack(p.attack));P(at('release'),R.fetRelease(p.release));P(at('ratio'),r.ratio);P(at('all'),r.all?1:0);P(at('mix'),p.mix/100);
    }};
   }
   // Entrada → compresor de umbral fijo → color FET (más saturado en «Todos») → salida; mezcla paralela con la seca alineada.
   const w=wetDry(),dry=matched(),pre=make('Gain'),c=make('DynamicsCompressor',{threshold:-24,knee:0}),fix=make('Gain'),shaper=make('WaveShaper',{oversample:'4x'}),post=make('Gain'),inMeter=make('Analyser',{fftSize:1024}),outMeter=make('Analyser',{fftSize:1024});
   w.input.disconnect();chain(w.input,dry,w.dry);chain(w.input,pre,c,fix,shaper,post,w.wet);w.input.connect(inMeter);w.output.connect(outMeter);
   const buffer=new Float32Array(1024),peakDb=node=>{node.getFloatTimeDomainData(buffer);let m=0;for(const v of buffer){const x=Math.abs(v);if(x>m)m=x}return m>1e-6?20*Math.log10(m):-120};
   let mode='';
   return {...w,nodes,reduction:()=>c.reduction,levels:()=>({input:peakDb(inMeter),output:peakDb(outMeter),reduction:c.reduction}),set:p=>{
    const r=R.FET_RATIOS[Math.round(p.ratio)]||R.FET_RATIOS[0],mix=p.mix/100;
    if(mode!==(r.all?'all':'normal')){mode=r.all?'all':'normal';shaper.curve=rigCurve(r.all?1.7:0.8,r.all?0.18:0.1)}
    P(pre.gain,dbToGain(R.fetInputDb(p.input)));P(c.ratio,r.ratio);P(c.attack,R.fetAttack(p.attack)*(r.all?0.5:1));P(c.release,R.fetRelease(p.release));
    P(fix.gain,dbToGain(-R.compMakeupDb(-24,r.ratio)));P(post.gain,dbToGain(R.fetOutputDb(p.output)-(r.all?4:1)));P(w.wet.gain,mix);P(w.dry.gain,1-mix);
   }};
  }
  case 'deesser':{
   // Banda alta = señal − paso bajo; solo esa banda se comprime. Sin compresión, la suma devuelve la señal intacta.
   const input=make('Gain'),o=make('Gain'),lp=make('BiquadFilter',{type:'lowpass',Q:0.5}),neg=make('Gain',{gain:-1}),high=make('Gain'),c=make('DynamicsCompressor',{knee:3,attack:0.002,release:0.08}),lowMatched=matched(),fix=make('Gain');
   chain(input,lp,lowMatched,o);input.connect(high);lp.connect(neg);neg.connect(high);chain(high,c,fix,o);
   return {input,output:o,nodes,reduction:()=>c.reduction,set:p=>{const threshold=-14-p.amount*3.4;P(lp.frequency,p.freq);P(c.threshold,threshold);P(c.ratio,8);P(fix.gain,dbToGain(-R.compMakeupDb(threshold,8)))}};
  }
  case 'tape':{
   const [i,pre,shaper,post,warm,o]=chain(make('Gain'),make('Gain'),make('WaveShaper',{oversample:'2x'}),make('Gain'),make('BiquadFilter',{type:'lowpass',Q:0.5}),make('Gain'));
   shaper.curve=rigCurve(1.2,0.06);
   return {input:i,output:o,nodes,set:p=>{const drive=dbToGain(p.drive*1.8);P(pre.gain,drive);P(post.gain,1/Math.sqrt(drive));P(warm.frequency,18000*(0.3**(p.warmth/10)));P(o.gain,dbToGain(p.level))}};
  }
  case 'bassdrive':{
   const w=wetDry(),[hp,pre,shaper,tone]=chain(make('BiquadFilter',{type:'highpass',frequency:180,Q:0.6}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowpass',frequency:3200,Q:0.6}));
   shaper.curve=rigCurve(2.2,0.1);chain(w.input,hp);chain(tone,w.wet);
   return {...w,nodes,set:p=>{P(pre.gain,dbToGain(8+p.drive*3));P(w.wet.gain,p.blend/10*0.7);P(w.dry.gain,1-p.blend/10*0.6);P(w.output.gain,dbToGain((p.level-5)*3))}};
  }
  case 'chorus':{
   const chorus=createChorus(ctx);for(const node of chorus.nodes)nodes.push(node);
   return {input:chorus.input,output:chorus.output,nodes,set:p=>tuneChorus(chorus,ctx,now,0.16+p.rate/10*3,p.depth/10,p.mix/10)};
  }
  case 'echo':case 'studiodelay':{
   const w=wetDry(),d=ctx.createDelay(2),filter=make('BiquadFilter',{type:'lowpass'}),fb=make('Gain');
   nodes.push(d);chain(w.input,d,filter,w.wet);filter.connect(fb);fb.connect(d);
   return {...w,nodes,set:p=>{P(d.delayTime,p.time/1000);P(fb.gain,p.feedback/10*0.85);P(filter.frequency,kind==='echo'?2600:p.tone);P(w.wet.gain,kind==='echo'?p.mix/10:p.mix/100*1.4)}};
  }
  case 'hall':case 'plate':case 'room':{
   const w=wetDry(),pre=ctx.createDelay(0.5),conv=make('Convolver'),hp=make('BiquadFilter',{type:'highpass'}),shelf=make('BiquadFilter',{type:'highshelf',frequency:4000});nodes.push(pre);
   chain(w.input,pre,conv,hp,shelf,w.wet);let impulseKey='';
   return {...w,nodes,set:p=>{
    const size=kind==='plate'?6:p.size,key=`${Math.round(p.decay/50)}|${Math.round(size)}`;
    if(key!==impulseKey){conv.buffer=rigImpulse(ctx,p.decay,size,kind==='hall'?777:kind==='room'?3131:4242);impulseKey=key}
    P(pre.delayTime,p.predelay/1000);P(hp.frequency,kind==='hall'?p.hpf:kind==='room'?120:180);P(shelf.gain,kind==='plate'?R.knobDb(p.tone,6):-2);P(w.wet.gain,p.mix/100*1.6);
   }};
  }
  case 'amp':{
   const model=R.AMPS[block.kind];
   if(model.voice==='supersonic'){
    const withReverb=(input,level,setBase)=>{
     const o=make('Gain'),dry=make('Gain'),wet=make('Gain'),delay=ctx.createDelay(0.1),conv=make('Convolver'),verbCut=make('BiquadFilter',{type:'lowpass',frequency:5200,Q:0.5});nodes.push(delay);
     delay.delayTime.value=0.016;
     chain(level,dry,o);chain(delay,conv,verbCut,wet,o);let revWired=false;
     return {input,output:o,nodes,set:p=>{setBase(p);const wetLevel=p.reverb/10*0.5;
      if(wetLevel>0.001){if(!conv.buffer)conv.buffer=rigImpulse(ctx,1800,4,221961);if(!revWired){level.connect(delay);revWired=true}}
      else if(revWired){try{level.disconnect(delay)}catch{}revWired=false}
      P(dry.gain,1-wetLevel*0.2);P(wet.gain,wetLevel)}};
    };
    const module=rigSupersonicModules.get(ctx);
    if(module){
     const amp=new AudioWorkletNode(ctx,'capzule-supersonic',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'clamped-max',processorOptions:{module}});nodes.push(amp);
     amp.onprocessorerror=()=>rigSupersonicError(ctx,Error('Falló el procesador de audio'));
     amp.port.onmessage=event=>{if(event.data?.type==='error')rigSupersonicError(ctx,Error(event.data.message))};
     return withReverb(amp,amp,p=>{
      for(const name of rigSupersonicNames)P(amp.parameters.get(name),p[name]);
     });
    }
    // Modelo anterior mientras el procesador C++ carga o si se informa un fallo.
    const [i,hp,preBass,preMid,preTreble,gain1,stage1,gain2,stage2,bass,mid,treble,level]=chain(
     make('Gain'),make('BiquadFilter',{type:'highpass',frequency:65,Q:0.6}),
     make('BiquadFilter',{type:'lowshelf',frequency:130}),make('BiquadFilter',{type:'peaking',frequency:550,Q:0.65}),make('BiquadFilter',{type:'highshelf',frequency:2800}),
     make('Gain'),make('WaveShaper',{oversample:'4x'}),make('Gain'),make('WaveShaper',{oversample:'4x'}),
     make('BiquadFilter',{type:'lowshelf',frequency:130}),make('BiquadFilter',{type:'peaking',frequency:650,Q:0.7}),make('BiquadFilter',{type:'highshelf',frequency:2800}),make('Gain'));
    stage1.curve=rigCurve(1.1,0.07);stage2.curve=rigCurve(0.95,0.03);
    return withReverb(i,level,p=>{const t=R.supersonicParams(p);
     P(preBass.gain,t.preBass);P(preMid.gain,t.preMiddle);P(preTreble.gain,t.preTreble);
     P(gain1.gain,dbToGain(t.firstDb));P(gain2.gain,dbToGain(t.secondDb));
     P(bass.gain,t.bass);P(mid.gain,t.middle);P(treble.gain,t.treble);P(level.gain,t.level);
    });
   }
   if(model.voice==='vox'){
    // Modelo VOX AC30 Pro: previo 12AX7 con saturación orgánica EL84 Clase A sin NFB, Chime británico,
    // Tone Stack interactivo (Top Boost) o directo (Normal), filtro pasivo Tone Cut,
    // tanque de reverb a resortes Accutronics con tono dedicado y trémolo óptico clásico.
    const [i,hp,pre,chime,stage,bass,mid,treble,power,drive,cut]=chain(
      make('Gain'),
      make('BiquadFilter',{type:'highpass',frequency:62,Q:0.65}),
      make('Gain'),
      make('BiquadFilter',{type:'peaking',frequency:3200,Q:0.75}),
      make('WaveShaper',{oversample:'4x'}),
      make('BiquadFilter',{type:'lowshelf',frequency:160}),
      make('BiquadFilter',{type:'peaking',frequency:model.mid[0],Q:model.mid[1]}),
      make('BiquadFilter',{type:'highshelf',frequency:model.treble}),
      make('Gain'),
      make('WaveShaper',{oversample:'4x'}),
      make('BiquadFilter',{type:'lowpass',Q:0.55})
    );
    const cleanChannel=model.channel==='normal';
    stage.curve=rigCurve(cleanChannel?model.hard*0.62:model.hard,0.06);
    drive.curve=rigCurve(cleanChannel?0.46:0.82,0.028);

    const dry=make('Gain'),wet=make('Gain'),mix=make('Gain'),trem=make('Gain'),out=make('Gain'),
          conv=make('Convolver'),verbTone=make('BiquadFilter',{type:'lowpass',Q:0.6});
    chain(cut,dry,mix);
    chain(conv,verbTone,wet,mix);
    chain(mix,trem,out);
    let revWired=false;

    const osc=make('Oscillator',{type:'sine'}),depth=make('Gain');
    osc.connect(depth);depth.connect(trem.gain);osc.start(0);

    return {input:i,output:out,nodes,set:p=>{
     const tone=R.voxTone(p),tb=model.channel==='topboost',head=R.voxDrive(model,p.gain);
     P(pre.gain,dbToGain(head.preDb));
     P(chime.gain,tb?Math.max(0,5.0-p.gain*0.4):1.0);
     P(bass.gain,tb?tone.bass:R.knobDb(p.bass,6));
     P(mid.gain,R.knobDb(p.middle,5));
     P(treble.gain,tb?tone.treble:R.knobDb(p.treble,6));
     P(power.gain,0.65+p.master/10*model.power*3);
     P(cut.frequency,Math.min(ctx.sampleRate*0.45,tone.cutHz));

     const wetLevel=((p.reverb??p.reverbLevel??0)/10)*0.52;
     // El spring toma la señal después del volumen de potencia y antes del recorte EL84.
     if(wetLevel>0.001){if(!conv.buffer)conv.buffer=rigImpulse(ctx,2100,4,3030);if(!revWired){power.connect(conv);revWired=true}}
     else if(revWired){try{power.disconnect(conv)}catch{}revWired=false}
     P(dry.gain,1-wetLevel*0.25);
     P(wet.gain,wetLevel);
     const rTone=p.reverbTone??5;
     P(verbTone.frequency,clamp(1600+rTone*620,1200,8500));

     const d=(p.tremDepth??0)/100*0.48;
     P(trem.gain,1-d);
     P(depth.gain,d);
     P(osc.frequency,p.tremSpeed??4);

     P(out.gain,dbToGain(model.out+(p.master-5)*1.5+head.postDb));
    }};
   }
   if(model.voice==='superbeatle'){
    // Thomas Organ V1141, canal Bass: previo a transistores con mucho headroom, graves firmes,
    // brillo Vox y reverb/tremolo globales. Aproximación musical, no emulación de circuito.
    const [i,hp,pre,stage,bass,treble,power,o]=chain(make('Gain'),make('BiquadFilter',{type:'highpass',frequency:model.hp,Q:0.6}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowshelf',frequency:model.bassF}),make('BiquadFilter',{type:'highshelf',frequency:model.treble}),make('Gain'),make('Gain'));
    stage.curve=rigCurve(model.hard,0.08);
    if(model.blend){const low=make('BiquadFilter',{type:'lowpass',frequency:250,Q:0.6}),lowGain=make('Gain',{gain:model.blend});chain(i,low,lowGain,o)}
    const dry=make('Gain'),wet=make('Gain'),mix=make('Gain'),trem=make('Gain'),out=make('Gain'),conv=make('Convolver'),cut=make('BiquadFilter',{type:'lowpass',frequency:5200,Q:0.5});
    chain(o,dry,mix);chain(conv,cut,wet,mix);chain(mix,trem,out);let revWired=false;
    const osc=make('Oscillator',{type:'sine'}),depth=make('Gain');osc.connect(depth);depth.connect(trem.gain);osc.start(0);
    return {input:i,output:out,nodes,set:p=>{
     P(pre.gain,dbToGain(R.ampGainDb(model,p.gain)));P(bass.gain,R.knobDb(p.bass,10));P(treble.gain,R.knobDb(p.treble,10));
     P(power.gain,0.35+p.master/10*model.power*3);P(o.gain,dbToGain(model.out-3+(p.master-5)*1.5));
     const wetLevel=(p.reverb??0)/10*0.45;
     if(wetLevel>0.001){if(!conv.buffer)conv.buffer=rigImpulse(ctx,1700,5,1141);if(!revWired){o.connect(conv);revWired=true}}
     else if(revWired){try{o.disconnect(conv)}catch{}revWired=false}
     P(dry.gain,1-wetLevel*0.2);P(wet.gain,wetLevel);
     const d=(p.tremDepth??0)/100*0.4;P(trem.gain,1-d);P(depth.gain,d);P(osc.frequency,p.tremSpeed??4);
    }};
   }

   const [i,hp,pre,stage,bass,mid,treble,power,shaper2,presence,o]=chain(make('Gain'),make('BiquadFilter',{type:'highpass',frequency:model.hp||70,Q:0.6}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowshelf',frequency:model.bassF||120}),make('BiquadFilter',{type:'peaking',frequency:model.mid[0],Q:model.mid[1]}),make('BiquadFilter',{type:'highshelf',frequency:model.treble}),make('Gain'),make('WaveShaper',{oversample:'2x'}),make('BiquadFilter',{type:'highshelf',frequency:4500}),make('Gain'));
   stage.curve=rigCurve(model.hard,0.14);shaper2.curve=rigCurve(1.1,0.04);
   // Bajo: los graves limpios por debajo de 250 Hz se suman a la salida para que la saturación no se coma el cuerpo.
   if(model.blend){const low=make('BiquadFilter',{type:'lowpass',frequency:250,Q:0.6}),lowGain=make('Gain',{gain:model.blend});chain(i,low,lowGain,o)}
   const setBase=p=>{
    P(pre.gain,dbToGain(R.ampGainDb(model,p.gain)));P(bass.gain,R.knobDb(p.bass,12));P(mid.gain,R.knobDb(p.middle,12));P(treble.gain,R.knobDb(p.treble,12));
    P(power.gain,0.35+p.master/10*model.power*3);P(presence.gain,R.knobDb(p.presence,9));P(o.gain,dbToGain(model.out-3+(p.master-5)*1.5));
   };
   if(model.voice==='mesa'){
    const freqs=[80,240,750,2200,6600],bands=freqs.map(f=>make('BiquadFilter',{type:'peaking',frequency:f,Q:f===80?0.8:1.05})),out=make('Gain');
    chain(o,...bands,out);
    return {input:i,output:out,nodes,set:p=>{const t=R.mesaParams(p);setBase(t);bands.forEach((band,index)=>P(band.gain,t.eq[index]));P(out.gain,t.leadMaster<=0?0:1)}};
   }
   if(model.voice==='twin'){
    // Retain the existing Normal-channel signal path and legacy parameters.
    const dry=make('Gain'),wet=make('Gain'),mix=make('Gain'),trem=make('Gain'),out=make('Gain'),conv=make('Convolver'),cut=make('BiquadFilter',{type:'lowpass',frequency:5200,Q:0.5});
    chain(o,dry,mix);chain(conv,cut,wet,mix);chain(mix,trem,out);let revWired=false;
    const osc=make('Oscillator',{type:'sine'}),depth=make('Gain');osc.connect(depth);depth.connect(trem.gain);osc.start(0);
    return {input:i,output:out,nodes,set:p=>{const t=R.twinParams(p);setBase(t);
     P(presence.gain,R.knobDb(t.presence,9)+(t.bright?3:0));
     if(t.wet>0.001){if(!conv.buffer)conv.buffer=rigImpulse(ctx,1900,4,651965);if(!revWired){o.connect(conv);revWired=true}}
     else if(revWired){try{o.disconnect(conv)}catch{}revWired=false}
     P(dry.gain,1-t.wet*0.2);P(wet.gain,t.wet);P(trem.gain,1-t.depth);P(depth.gain,t.depth);P(osc.frequency,t.speed);P(out.gain,t.gain===0?0:1);
    }};
   }
   return {input:i,output:o,nodes,set:setBase};
  }
  case 'cab':case 'ir':{
   const input=make('Gain'),body=make('Gain'),roomConv=make('Convolver'),room=make('Gain'),o=make('Gain');
   let set,roomWired=false;
   if(kind==='ir'){
    const conv=make('Convolver'),buffer=rigNormalizedIr(buffers.get(block.ir?.bufferId));conv.normalize=false;
    if(buffer){conv.buffer=buffer;chain(input,conv,body)}else input.connect(body);
    set=p=>{P(o.gain,dbToGain(p.level))};
   }else{
    const cab=R.CABS[block.kind];
    const [hp,res,peak,lp1,lp2]=chain(make('BiquadFilter',{type:'highpass',Q:0.7}),make('BiquadFilter',{type:'peaking',frequency:cab.res[0],Q:cab.res[2]}),make('BiquadFilter',{type:'peaking',frequency:cab.peak[0],Q:1.2}),make('BiquadFilter',{type:'lowpass',Q:0.9}),make('BiquadFilter',{type:'lowpass',Q:0.6}));
    chain(input,hp);lp2.connect(body);
    // Micrófono: centro = brillante; borde = oscuro. Cerca: más graves (efecto de proximidad).
    set=p=>{const cut=R.micCutoff(cab,p.mic);P(hp.frequency,cab.hpf+p.distance*70);P(res.gain,cab.res[1]+(1-p.distance)*2.5);P(peak.gain,cab.peak[1]*(1-p.mic*0.8));P(lp1.frequency,cut);P(lp2.frequency,cut*1.35);P(o.gain,dbToGain(p.level-4))};
   }
   body.connect(o);roomConv.connect(room);room.connect(o);
   return {input,output:o,nodes,set:p=>{set(p);const rm=(p.room||0)*0.9;
    if(rm>0.001){if(!roomConv.buffer)roomConv.buffer=rigImpulse(ctx,700,8,99);if(!roomWired){body.connect(roomConv);roomWired=true}}
    else if(roomWired){try{body.disconnect(roomConv)}catch{}roomWired=false}
    P(room.gain,rm)}};
  }
 }
 const g=make('Gain');return {input:g,output:g,nodes,set(){}};
}
function rigTeardown(s){
 for(const node of s.rigNodes||[]){try{node.stop?.()}catch{}try{node.disconnect()}catch{}}
 s.rigNodes=[];s.rigBlocks=[];
}
function rigBuild(e,s,rig){
 try{s.rigIn.disconnect()}catch{}
 rigTeardown(s);
 const ctx=e.ctx,now=!e.live;
 if(!rig||!rig.on){s.rigIn.connect(s.rigOut);return}
 const blocks=[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on);
 let at=s.rigIn;
 for(const block of blocks){const built=rigBlock(ctx,block,now);at.connect(built.input);at=built.output;s.rigNodes.push(...built.nodes);s.rigBlocks.push({block,built})}
 const out=ctx.createGain();s.rigNodes.push(out);at.connect(out);out.connect(s.rigOut);s.rigOutGain=out;
}
function rigApply(e,s,track){
 const ctx=e.ctx,rig=track.fx.rig?CapzuleRig.normalize(track.fx.rig):null;
 const needsGate=!!rig?.on&&[...rig.stomps,...rig.racks].some(b=>b?.on&&['gate','fet','opto','capture'].includes(b.kind));
 const needsSupersonic=!!rig?.on&&rig.amp?.on&&rig.amp.kind==='supersonic';
 const needsDS1=!!rig?.on&&rig.stomps.some(b=>b?.on&&b.kind==='bossds1');
 if(needsGate&&!rigReady.has(ctx))rigPrepare(ctx).then(ok=>{if(ok&&A?.ctx===ctx)syncEngine(A)});
 if(needsSupersonic&&!rigSupersonicModules.has(ctx)){
  if(!e.live)throw Error('El modelo Super-Sonic no está preparado para renderizar');
  if(!rigSupersonicFailures.has(ctx)&&!rigSupersonicLoading.has(ctx))
   rigPrepareSupersonic(ctx).then(()=>{if(A?.ctx===ctx)syncEngine(A)}).catch(error=>rigSupersonicError(ctx,error));
 }
 if(needsDS1&&!rigDS1Modules.has(ctx)){
  if(!e.live)throw Error('El modelo Boss DS-1 no está preparado para renderizar');
  if(!rigDS1Failures.has(ctx)&&!rigDS1Loading.has(ctx))
   rigPrepareDS1(ctx).then(()=>{if(A?.ctx===ctx)syncEngine(A)}).catch(error=>rigDS1Error(ctx,error));
 }
 const signature=CapzuleRig.structure(rig)+(needsGate&&!rigReady.has(ctx)?'·sin-gate':'')+(needsSupersonic&&rigSupersonicModules.has(ctx)?'·cpp':'')+(needsDS1&&rigDS1Modules.has(ctx)?'·ds1':'')+(needsDS1&&!rigDS1Modules.has(ctx)?'·sin-ds1':'');
 if(s.rigSignature!==signature){rigBuild(e,s,rig);s.rigSignature=signature}
 if(!rig?.on)return;
 const blocks=[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on);
 blocks.forEach((block,i)=>s.rigBlocks[i]?.built.set(block.p));
 setParam(s.rigOutGain.gain,dbToGain(rig.out),ctx,!e.live);
}
