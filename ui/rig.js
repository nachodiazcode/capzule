/* Efectos: arma el grafo de cada pista entre s.rigIn y s.rigOut (guitarra y bajo: 4 pedales → amplificador → gabinete → 2 racks;
   voz, piano y batería: 4 procesadores de estudio → 2 racks).
   Si cambia la estructura (modelo, encendido, IR) se reconstruye; si no, solo se mueven parámetros con rampas. */
const rigReady=new WeakSet(),rigLoading=new WeakMap(),rigImpulses=new Map();
function rigPrepare(ctx){
 if(rigReady.has(ctx))return Promise.resolve(true);
 if(!rigLoading.has(ctx))rigLoading.set(ctx,Promise.all([ctx.audioWorklet.addModule('rig-worklet.js'),ctx.audioWorklet.addModule('capture-worklet.js')]).then(()=>{rigReady.add(ctx);return true}).catch(()=>false));
 return rigLoading.get(ctx);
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
   const w=wetDry(),delay=make('Delay',{delayTime:0.014}),lfo=make('Oscillator',{type:'sine'}),depth=make('Gain');
   chain(w.input,delay,w.wet);chain(lfo,depth,delay.delayTime);lfo.start();
   return {...w,nodes,set:p=>{P(lfo.frequency,0.1+p.rate*0.5);P(depth.gain,p.depth*0.0006);P(w.wet.gain,p.mix/10*0.8);P(w.dry.gain,1-p.mix/10*0.35)}};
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
   if(model.voice==='vox'){
    // Aproximación musical propia: dos saturaciones suaves, brillo previo, tone stack interactivo
    // y Tone Cut después de potencia. No se reutiliza DSP del editor USB de VOX.
    const [i,hp,pre,bright,stage,bass,mid,treble,power,drive,cut,trem,o]=chain(make('Gain'),make('BiquadFilter',{type:'highpass',frequency:65,Q:0.6}),make('Gain'),make('BiquadFilter',{type:'highshelf',frequency:1800}),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowshelf',frequency:180}),make('BiquadFilter',{type:'peaking',frequency:model.mid[0],Q:model.mid[1]}),make('BiquadFilter',{type:'highshelf',frequency:model.treble}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowpass',Q:0.55}),make('Gain'),make('Gain'));
    stage.curve=rigCurve(model.hard,0.06);drive.curve=rigCurve(0.8,0.025);
    const osc=make('Oscillator',{type:'sine'}),depth=make('Gain');osc.connect(depth);depth.connect(trem.gain);osc.start(0);
    return {input:i,output:o,nodes,set:p=>{const tone=R.voxTone(p),tb=model.channel==='topboost';
     P(pre.gain,dbToGain(R.ampGainDb(model,p.gain)));P(bright.gain,tb?Math.max(0,4.5-p.gain*0.35):0);
     P(bass.gain,tb?tone.bass:R.knobDb(p.bass,6));P(mid.gain,R.knobDb(p.middle,5));P(treble.gain,tb?tone.treble:R.knobDb(p.treble,6));
     P(power.gain,0.65+p.master/10*model.power*3);P(cut.frequency,Math.min(ctx.sampleRate*0.45,tone.cutHz));
     const d=(p.tremDepth??0)/100*0.48;P(trem.gain,1-d);P(depth.gain,d);P(osc.frequency,p.tremSpeed??4);P(o.gain,dbToGain(model.out+(p.master-5)*1.5));
    }};
   }

   const [i,hp,pre,stage,bass,mid,treble,power,shaper2,presence,o]=chain(make('Gain'),make('BiquadFilter',{type:'highpass',frequency:model.hp||70,Q:0.6}),make('Gain'),make('WaveShaper',{oversample:'4x'}),make('BiquadFilter',{type:'lowshelf',frequency:model.bassF||120}),make('BiquadFilter',{type:'peaking',frequency:model.mid[0],Q:model.mid[1]}),make('BiquadFilter',{type:'highshelf',frequency:model.treble}),make('Gain'),make('WaveShaper',{oversample:'2x'}),make('BiquadFilter',{type:'highshelf',frequency:4500}),make('Gain'));
   stage.curve=rigCurve(model.hard,0.14);shaper2.curve=rigCurve(1.1,0.04);
   // Bajo: los graves limpios por debajo de 250 Hz se suman a la salida para que la saturación no se coma el cuerpo.
   if(model.blend){const low=make('BiquadFilter',{type:'lowpass',frequency:250,Q:0.6}),lowGain=make('Gain',{gain:model.blend});chain(i,low,lowGain,o)}
   return {input:i,output:o,nodes,set:p=>{
    P(pre.gain,dbToGain(R.ampGainDb(model,p.gain)));P(bass.gain,R.knobDb(p.bass,12));P(mid.gain,R.knobDb(p.middle,12));P(treble.gain,R.knobDb(p.treble,12));
    P(power.gain,0.35+p.master/10*model.power*3);P(presence.gain,R.knobDb(p.presence,9));P(o.gain,dbToGain(model.out-3+(p.master-5)*1.5));
   }};
  }
  case 'cab':case 'ir':{
   const input=make('Gain'),body=make('Gain'),roomConv=make('Convolver'),room=make('Gain'),o=make('Gain');
   roomConv.buffer=rigImpulse(ctx,700,8,99);
   let set;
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
   body.connect(o);body.connect(roomConv);roomConv.connect(room);room.connect(o);
   return {input,output:o,nodes,set:p=>{set(p);P(room.gain,p.room*0.9)}};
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
 const needsGate=!!rig?.on&&rig.stomps.some(b=>b?.on&&['gate','fet','opto','capture'].includes(b.kind));
 if(needsGate&&!rigReady.has(ctx))rigPrepare(ctx).then(ok=>{if(ok&&A?.ctx===ctx)syncEngine(A)});
 const signature=CapzuleRig.structure(rig)+(needsGate&&!rigReady.has(ctx)?'·sin-gate':'');
 if(s.rigSignature!==signature){rigBuild(e,s,rig);s.rigSignature=signature}
 if(!rig?.on)return;
 const blocks=[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on);
 blocks.forEach((block,i)=>s.rigBlocks[i]?.built.set(block.p));
 setParam(s.rigOutGain.gain,dbToGain(rig.out),ctx,!e.live);
}
