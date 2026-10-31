/* Efectos: panel con una sección por instrumento (guitarra, voz, bajo, piano, batería). Cada sección muestra su cadena,
   el equipo elegido con sus perillas y un catálogo propio. Edita track.fx.rig de la pista seleccionada; Ctrl/⌘Z deshace. */
const RigUI=(()=>{
 const R=window.CapzuleRig,el=id=>document.getElementById(id);
 let sel={slot:'amp',index:0},initialized=false,dragging=false;
 const track=()=>selectedTrack();
 const rigOf=t=>t?.fx.rig?R.normalize(t.fx.rig):null;
 const INSTRUMENT_ICONS={
  guitar:'<path d="M14.5 1.5 9 7"/><path d="M8.6 7.4c-1.3-1.3-3.5-1-4.4.6-.4.7-1 1-1.8 1.1-1.5.3-2.1 2.2-1 3.3l1.6 1.6c1.1 1.1 3 .5 3.3-1 .1-.8.4-1.4 1.1-1.8 1.6-.9 1.9-3.1.6-4.4Z"/><circle cx="5.6" cy="10.4" r="1"/>',
  voice:'<rect x="5.5" y="1.5" width="5" height="8" rx="2.5"/><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2.5M5.5 15h5"/>',
  bass:'<path d="M15 1 9.5 6.5"/><path d="M9 7c-1.2-1.2-3.2-.9-4 .5-.4.6-.9.9-1.6 1-1.4.3-1.9 2-.9 3l1.4 1.4c1 1 2.8.5 3-.9.1-.7.4-1.2 1-1.6 1.4-.8 1.7-2.8.5-4Z"/><path d="M12.5 2.2 13.8 3.5M11.3 3.4l1.3 1.3"/>',
  piano:'<rect x="1.5" y="3" width="13" height="10" rx="1.5"/><path d="M5 3v10M8 3v10M11 3v10"/><path d="M4 3h2v5H4zM10 3h2v5h-2z" fill="currentColor"/>',
  drums:'<ellipse cx="8" cy="6" rx="6" ry="2.2"/><path d="M2 6v5c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V6"/><path d="M11 1.5 8.5 5M5 1.5 7.5 5"/>'
 };
 // Sección que corresponde a una pista sin efectos todavía, según su nombre; si el nombre no lo dice, Voz.
 function trackInstrument(t){
  if(t?.fx.rig)return R.instrumentOf(t.fx.rig);
  const role=roleOf(t);if(role==='voz')return 'voice';if(role==='bajo')return 'bass';if(role==='bateria')return 'drums';
  if(role==='guitarra')return 'guitar';
  return /piano|tecla|keys|órgano|organo|hammond|synth|sinte/i.test(t?.name||'')?'piano':'voice';
 }
 const instrumentOfTrack=()=>trackInstrument(track());
 function blockAt(rig,s=sel){return s.slot==='stomp'?rig.stomps[s.index]:s.slot==='rack'?rig.racks[s.index]:rig[s.slot]}
 function store(rig,label){const t=track();if(!t)return;t.fx.rig=rig;if(A?.strips.get(t.id))applyStrip(A,A.strips.get(t.id),t);if(label){commit(label);renderTracks()}}
 function edit(label,fn){const t=track();if(!t)return;const rig=rigOf(t)||R.emptyRig(instrumentOfTrack());fn(rig);rig.preset='';store(rig,label);render()}
 const fmt=(knob,v)=>knob.unit==='dB'?`${v>0?'+':''}${v.toFixed(1)} dB`:knob.unit==='ms'?`${Math.round(v)} ms`:knob.unit==='Hz'?`${Math.round(v)} Hz`:knob.unit==='%'?`${Math.round(v)} %`:knob.unit==='s'?`${Math.round(v*1000)} ms`:knob.unit===':1'?`${v.toFixed(1)}:1`:v.toFixed(knob.max<=1?2:1);

 // Perilla: arrastre vertical (Mayús = fino), rueda, flechas y doble clic para el valor por defecto.
 function knob(def,value,onInput,onCommit,size=''){
  const wrap=document.createElement('div');wrap.className=`rig-knob ${size}`;
  wrap.innerHTML=`<div class="rig-knob-dial" role="slider" tabindex="0" aria-label="${escapeHtml(def.label)}" aria-valuemin="${def.min}" aria-valuemax="${def.max}"><i></i></div><span class="rig-knob-label">${escapeHtml(def.label)}</span><output></output>`;
  const dial=wrap.querySelector('.rig-knob-dial'),out=wrap.querySelector('output');let v=value;
  const show=()=>{const t=(v-def.min)/(def.max-def.min);dial.style.setProperty('--t',t.toFixed(4));out.textContent=fmt(def,v);dial.setAttribute('aria-valuenow',String(v));dial.setAttribute('aria-valuetext',fmt(def,v))};
  const setValue=(next,commitNow)=>{const step=def.step||0.1;next=Math.round(R.clamp(next,def.min,def.max)/step)*step;if(Math.abs(next-v)<1e-9&&!commitNow)return;v=+next.toFixed(4);show();onInput(v);if(commitNow)onCommit(v)};
  dial.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();dial.setPointerCapture(event.pointerId);dragging=true;wrap.classList.add('active');const y0=event.clientY,v0=v;
   const move=e=>setValue(v0+(y0-e.clientY)/(e.shiftKey?600:160)*(def.max-def.min));
   const up=()=>{dial.removeEventListener('pointermove',move);dragging=false;wrap.classList.remove('active');onCommit(v)};
   dial.addEventListener('pointermove',move);dial.addEventListener('pointerup',up,{once:true});dial.addEventListener('pointercancel',up,{once:true})});
  dial.addEventListener('wheel',event=>{event.preventDefault();setValue(v-Math.sign(event.deltaY)*(def.max-def.min)/50,true)},{passive:false});
  dial.addEventListener('keydown',event=>{const big=(def.max-def.min)/10,small=(def.max-def.min)/100;const d={ArrowUp:small,ArrowRight:small,ArrowDown:-small,ArrowLeft:-small,PageUp:big,PageDown:-big}[event.key];if(d===undefined)return;event.preventDefault();event.stopPropagation();setValue(v+d,true)});
  dial.addEventListener('dblclick',()=>setValue(def.def,true));
  show();return wrap;
 }
 function knobsFor(block,knobs,size){
  const row=document.createElement('div');row.className='rig-knobs';
  for(const def of knobs.filter(knob=>!knob.hidden))row.append(knob(def,block.p[def.name],v=>{const t=track(),rig=rigOf(t);if(!rig)return;blockAt(rig).p[def.name]=v;rig.preset='';store(rig)},()=>{const rig=rigOf(track());if(rig)store(rig,`Efectos: ${def.label}`);renderPresetSelect()},size));
  return row;
 }

 function chainButton(rig,slot,index,block,label){
  const b=document.createElement('button');b.type='button';b.className=`rig-node slot-${slot}${block?'':' empty'}${block&&!block.on?' off':''}${sel.slot===slot&&sel.index===index?' selected':''}`;
  const name=block?(slot==='amp'?R.AMPS[block.kind].name:slot==='cab'?(block.kind==='ir'?block.ir?.name||'IR propio':R.CABS[block.kind].name):R.GEAR[block.kind].name):label;
  const color=block?(slot==='amp'?R.AMPS[block.kind].panel:slot==='cab'?'#6d6457':R.GEAR[block.kind].color):'transparent';
  b.innerHTML=`<span class="rig-node-art" style="--c:${color}"></span><span class="rig-node-name">${escapeHtml(name)}</span>${block?`<span class="rig-led${block.on?' on':''}" role="switch" aria-checked="${block.on}" aria-label="Encender o apagar ${escapeHtml(name)}" tabindex="0"></span>`:''}`;
  if(block&&(slot==='stomp'||slot==='rack')){const x=document.createElement('span');x.className='rig-node-remove';x.setAttribute('role','button');x.setAttribute('aria-label',`Quitar ${name}`);x.title='Quitar';x.textContent='×';
   x.onclick=event=>{event.stopPropagation();edit(`Efectos: quitar ${name}`,r=>{(slot==='stomp'?r.stomps:r.racks)[index]=null})};b.append(x)}
  b.title=name;
  b.onclick=event=>{if(event.target.closest('.rig-led,.rig-node-remove'))return;sel={slot,index};render()};
  const led=b.querySelector('.rig-led');if(led){const toggle=event=>{event.stopPropagation();edit(`Efectos: ${block.on?'apagar':'encender'} ${name}`,r=>{blockAt(r,{slot,index}).on=!block.on})};led.onclick=toggle;led.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(e)}}}
  return b;
 }
 function renderChain(rig){
  const row=el('rigChain');row.replaceChildren();const studio=!rig.amp;
  const arrow=()=>{const a=document.createElement('span');a.className='rig-wire';a.setAttribute('aria-hidden','true');return a};
  const input=document.createElement('span');input.className='rig-jack';input.textContent='ENTRADA';row.append(input);
  rig.stomps.forEach((b,i)=>{row.append(arrow(),chainButton(rig,'stomp',i,b,studio?'+ Procesador':'+ Pedal'))});
  if(!studio)row.append(arrow(),chainButton(rig,'amp',0,rig.amp),arrow(),chainButton(rig,'cab',0,rig.cab));
  rig.racks.forEach((b,i)=>{row.append(arrow(),chainButton(rig,'rack',i,b,'+ Rack'))});
  const out=document.createElement('span');out.className='rig-jack';out.textContent='SALIDA';row.append(arrow(),out);
 }

 // Espacio vacío: tarjetas grandes con los equipos de esta sección y para qué sirve cada uno; un clic lo agrega.
 const GEAR_HINTS={gate:'Silencia el ruido entre frases',comp:'Empareja el volumen, sencillo',studiocomp:'Compresor completo con gráfico y explicación',fet:'Rápido y con carácter, estilo 1176',opto:'Suave y musical para voces, estilo LA-2A',tubecomp:'Compresión cálida de válvulas',buscomp:'Pega la batería, con mezcla paralela',deesser:'Baja las «s» y los silbidos',eq4:'Ecualizador de estudio de 4 bandas',geq:'EQ gráfico de 7 bandas',tape:'Saturación y calidez de cinta',boost:'Sube el volumen y empuja el amplificador',od:'Overdrive verde, medios al frente',sd:'Overdrive amarillo, suave',dist:'Distorsión fuerte',bassdrive:'Distorsión para bajo sin perder graves',chorus:'Ensancha y hace ondular el sonido',echo:'Repeticiones cálidas',hall:'Reverb de sala grande',plate:'Reverb de placa, brillante',room:'Sala de estudio corta',studiodelay:'Delay limpio de estudio'};
 function pickerFor(rig){
  const inst=R.INSTRUMENTS[R.instrumentOf(rig)],kinds=inst[sel.slot+'s'],wrap=document.createElement('div');wrap.className='rig-picker';
  wrap.innerHTML=`<div class="rig-picker-head"><strong>${sel.slot==='rack'?'Elige un rack':rig.amp?'Elige un pedal':'Elige un procesador'}</strong><span>Espacio ${sel.index+1} · ${inst.name}</span></div>`;
  const grid=document.createElement('div');grid.className='rig-picker-grid';
  const groups=new Map();for(const kind of kinds){const g=R.GEAR[kind];if(!groups.has(g.type))groups.set(g.type,[]);groups.get(g.type).push(kind)}
  for(const [type,list] of groups){const h=document.createElement('h4');h.textContent=type;grid.append(h);
   for(const kind of list){const g=R.GEAR[kind],b=document.createElement('button');b.type='button';b.className='rig-pick';b.style.setProperty('--c',g.color);
    b.innerHTML=`<span class="rig-pick-art"></span><span><strong>${escapeHtml(g.name)}</strong><small>${escapeHtml(GEAR_HINTS[kind]||g.type)}</small></span>`;
    b.onclick=()=>edit(`Efectos: ${g.name}`,r=>{(sel.slot==='stomp'?r.stomps:r.racks)[sel.index]=R.makeBlock(sel.slot,kind)});grid.append(b)}}
  wrap.append(grid);return wrap;
 }
 function renderStage(rig){
  const stage=el('rigStage');stage.replaceChildren();const block=blockAt(rig);stage.className=`rig-stage slot-${sel.slot}${!rig.amp||(sel.slot==='stomp'&&R.GEAR[block?.kind]?.studio)?' studio':''}`;
  if(!block){stage.classList.add('picking');stage.append(pickerFor(rig));return}
  const footer=document.createElement('div');footer.className='rig-stage-actions';
  const power=document.createElement('button');power.type='button';power.textContent=block.on?'Apagar':'Encender';power.onclick=()=>edit('Efectos: encender/apagar',r=>{blockAt(r).on=!block.on});footer.append(power);
  if(sel.slot==='stomp'||sel.slot==='rack'){const remove=document.createElement('button');remove.type='button';remove.textContent='Quitar';remove.onclick=()=>edit('Efectos: quitar equipo',r=>{(sel.slot==='stomp'?r.stomps:r.racks)[sel.index]=null});footer.append(remove)}
  if(sel.slot==='stomp'&&R.GEAR[block.kind].studio){
   // Procesador de estudio: unidad de rack con sus perillas y, en los compresores, un vúmetro de reducción.
   const g=R.GEAR[block.kind],unit=document.createElement('div');unit.className=`rig-rack rig-studio${block.on?'':' off'}`;unit.style.setProperty('--ink',g.ink);unit.style.setProperty('--face',g.color);
   unit.innerHTML=`<div class="rig-rack-ears"></div><div class="rig-rack-title">${escapeHtml(g.name.toUpperCase())}<small>${escapeHtml(g.type)}</small></div>`;
   const body=document.createElement('div');body.className='rig-studio-body';
   if(g.vu){const vu=document.createElement('div');vu.className='rig-vu';vu.innerHTML='<svg viewBox="0 0 120 70" aria-hidden="true"><path d="M14 58a52 52 0 0 1 92 0" class="vu-arc"/><path d="M84 22a52 52 0 0 1 22 36" class="vu-red"/>'+[0,1,2,3,4,5,6].map(i=>{const a=(-50+i*100/6)*Math.PI/180;return `<line x1="${60+44*Math.sin(a)}" y1="${62-44*Math.cos(a)}" x2="${60+50*Math.sin(a)}" y2="${62-50*Math.cos(a)}" class="vu-tick"/>`}).join('')+'<line x1="60" y1="62" x2="60" y2="14" class="vu-needle"/><circle cx="60" cy="62" r="4" class="vu-hub"/></svg><span>REDUCCIÓN</span>';body.append(vu)}
   if(g.opto){stage.append(optoPanel(block,g));stage.append(footer);return}
   if(g.fet){unit.classList.add('rig-fet-unit');body.append(fetPanel(block,g))}else if(g.graph)body.append(compPanel(block,g));else body.append(knobsFor(block,g.knobs,'small'));unit.append(body);
   if(block.kind==='capture'){
    const capture=document.createElement('div');capture.className='capture-controls';const info=document.createElement('p');info.textContent=block.model?`${block.model.name} · ${block.model.sampleRate} Hz · filtros y saturación aprendidos`:'Sin captura cargada · la señal pasa sin procesar';
    const load=document.createElement('button');load.type='button';load.textContent='Cargar captura…';load.onclick=()=>{const file=document.createElement('input');file.type='file';file.accept='.json';file.onchange=async()=>{try{const chosen=file.files[0];if(!chosen)return;if(chosen.size>65536)throw Error('La captura supera 64 KB');const model=CapzuleCapture.validate(JSON.parse(await chosen.text()));const e=ensureLive();if(e.ctx.sampleRate!==model.sampleRate)throw Error(`La captura requiere ${model.sampleRate} Hz; la interfaz usa ${e.ctx.sampleRate} Hz`);edit('Cargar captura',r=>{blockAt(r).model=model})}catch(error){status(error.message,true)}};file.click()};capture.append(info,load);unit.append(capture);
   }
   stage.append(unit);
  }else if(sel.slot==='stomp'){
   const g=R.GEAR[block.kind],pedal=document.createElement('div');pedal.className=`rig-pedal${block.on?'':' off'}${g.sliders?' wide':''}`;pedal.style.setProperty('--c',g.color);pedal.style.setProperty('--ink',g.ink);
   if(g.sliders){
    const bank=document.createElement('div');bank.className='rig-sliders';
    for(const def of g.knobs){const col=document.createElement('label');col.className='rig-slider';col.innerHTML=`<output>${fmt(def,block.p[def.name])}</output><input type="range" min="${def.min}" max="${def.max}" step="0.1" value="${block.p[def.name]}" aria-label="${escapeHtml(def.label)}"><span>${escapeHtml(def.label)}</span>`;const input=col.querySelector('input');
     input.oninput=()=>{const rig2=rigOf(track());blockAt(rig2).p[def.name]=Number(input.value);rig2.preset='';store(rig2);col.querySelector('output').textContent=fmt(def,Number(input.value))};input.onchange=()=>{store(rigOf(track()),`Efectos: ${def.label}`);renderPresetSelect()};input.ondblclick=()=>{input.value=String(def.def);input.oninput();input.onchange()};bank.append(col)}
    pedal.append(bank);
   }else pedal.append(knobsFor(block,g.knobs));
   const name=document.createElement('div');name.className='rig-pedal-name';name.textContent=g.name;
   const led=document.createElement('span');led.className=`rig-pedal-led${block.on?' on':''}`;
   const sw=document.createElement('button');sw.type='button';sw.className='rig-footswitch';sw.setAttribute('aria-label',`Pisar ${g.name}`);sw.onclick=()=>edit(`Efectos: ${block.on?'apagar':'encender'} ${g.name}`,r=>{blockAt(r).on=!block.on});
   pedal.append(led,name,sw);stage.append(pedal);
  }else if(sel.slot==='rack'){
   const g=R.GEAR[block.kind],rack=document.createElement('div');rack.className=`rig-rack${block.on?'':' off'}`;rack.style.setProperty('--ink',g.ink);
   rack.innerHTML=`<div class="rig-rack-ears"></div><div class="rig-rack-title">${escapeHtml(g.name.toUpperCase())}</div>`;rack.append(knobsFor(block,g.knobs,'small'));stage.append(rack);
  }else if(sel.slot==='amp'){
   const m=R.AMPS[block.kind],amp=document.createElement('div');amp.className=`rig-amp capzule-head${m.voice==='vox'?' vox-head':''}${block.on?'':' off'}`;amp.style.setProperty('--panel',m.panel);amp.style.setProperty('--tolex',m.tolex);
   const family=R.instrumentOf(rig),models=Object.entries(R.AMPS).filter(([,v])=>(v.for||'guitar')===family);
   const cabName=rig.cab?(rig.cab.kind==='ir'?(rig.cab.ir?.name||'IR propio'):R.CABS[rig.cab.kind]?.name):'Sin gabinete';
   amp.innerHTML=`<div class="amp-handle" aria-hidden="true"><i></i></div><div class="rig-amp-top"><span class="amp-series">CAPZULE AMPLIFICATION<small>HEAD SERIES · ${family==='bass'?'BASS':'GUITAR'}</small></span><label class="amp-model-label">MODELO<select class="amp-model-select" aria-label="Modelo de amplificador">${models.map(([id,v])=>`<option value="${id}"${id===block.kind?' selected':''}>${escapeHtml(v.name)}</option>`).join('')}</select></label></div>
    <div class="rig-amp-grille"><i class="amp-bolt a" aria-hidden="true"></i><i class="amp-bolt b" aria-hidden="true"></i><span class="rig-amp-logo">${m.voice==='vox'?'Capzule C30':'Capzule'}</span><span class="amp-grille-badge">${escapeHtml(m.name)}</span></div>`;
   const panel=document.createElement('div');panel.className='rig-amp-panel';
   panel.innerHTML='<span class="amp-input" aria-hidden="true"><i></i>INPUT</span>';
   panel.append(knobsFor(block,R.knobsOf(block)));
   const power=document.createElement('button');power.type='button';power.className='amp-power';power.setAttribute('aria-label','Encender o apagar amplificador');power.setAttribute('aria-pressed',String(block.on));
   power.innerHTML=`<span class="rig-amp-jewel${block.on?' on':''}" aria-hidden="true"></span><span class="amp-power-switch" aria-hidden="true">⏻</span><span>${block.on?'ENCENDIDO':'APAGADO'}</span>`;
   power.onclick=()=>edit(block.on?'Amplificador: apagar':'Amplificador: encender',r=>{blockAt(r).on=!block.on});panel.append(power);amp.append(panel);
   const info=document.createElement('div');info.className='amp-info';info.innerHTML=`<span>${escapeHtml(m.desc)}</span><span class="amp-cab-badge">GABINETE · ${escapeHtml(cabName)}</span>`;amp.append(info);
   amp.querySelector('.amp-model-select').onchange=event=>{const kind=event.target.value;edit(`Amplificador: ${R.AMPS[kind].name}`,r=>{const previous=blockAt(r);r.amp=R.makeBlock('amp',kind);r.amp.p={...r.amp.p,...previous.p};r.amp.on=previous.on})};
   stage.append(amp);
  }else{
   const cab=document.createElement('div');cab.className=`rig-cab${block.on?'':' off'}`;
   const info=block.kind==='ir'?(block.ir?`IR cargado: ${block.ir.name}`:'Sin archivo IR: suena sin gabinete hasta que cargues uno.'):R.CABS[block.kind].desc;
   cab.innerHTML=`<div class="rig-speaker" title="Arrastra el micrófono: centro = brillante, borde = oscuro"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="96" class="sp-frame"/><circle cx="100" cy="100" r="84" class="sp-cone"/>${[70,56,42].map(r=>`<circle cx="100" cy="100" r="${r}" class="sp-ring"/>`).join('')}<circle cx="100" cy="100" r="22" class="sp-cap"/><line x1="100" y1="100" x2="196" y2="100" class="sp-axis"/></svg><span class="rig-mic" role="slider" tabindex="0" aria-label="Posición del micrófono" aria-valuemin="0" aria-valuemax="1"></span></div><div class="rig-cab-side"><div class="rig-cab-info">${escapeHtml(info)}</div></div>`;
   const side=cab.querySelector('.rig-cab-side');side.append(knobsFor(block,R.CAB_KNOBS.filter(k=>k.name!=='mic'),'small'));
   if(block.kind==='ir'){const load=document.createElement('button');load.type='button';load.textContent=block.ir?'Cambiar IR…':'Cargar IR (.wav)…';load.onclick=()=>el('rigIrFile').click();side.append(load)}
   const mic=cab.querySelector('.rig-mic'),speaker=cab.querySelector('.rig-speaker');
   const place=v=>{mic.style.left=`${50+v*42}%`;mic.setAttribute('aria-valuenow',v.toFixed(2));mic.setAttribute('aria-valuetext',v<0.2?'Centro':v>0.75?'Borde':'Intermedio')};place(block.p.mic);
   const setMic=(v,done)=>{const rig2=rigOf(track());blockAt(rig2).p.mic=R.clamp(v,0,1);rig2.preset='';place(blockAt(rig2).p.mic);store(rig2,done?'Efectos: micrófono':undefined);if(done)renderPresetSelect()};
   mic.addEventListener('pointerdown',event=>{event.preventDefault();mic.setPointerCapture(event.pointerId);dragging=true;const box=speaker.getBoundingClientRect();
    const move=e=>setMic((e.clientX-box.left-box.width/2)/(box.width*0.42));const up=e=>{mic.removeEventListener('pointermove',move);dragging=false;setMic((e.clientX-box.left-box.width/2)/(box.width*0.42),true)};
    mic.addEventListener('pointermove',move);mic.addEventListener('pointerup',up,{once:true})});
   mic.addEventListener('keydown',event=>{const d={ArrowRight:0.05,ArrowLeft:-0.05}[event.key];if(d===undefined)return;event.preventDefault();event.stopPropagation();setMic(blockAt(rigOf(track())).p.mic+d,true)});
   stage.append(cab);
  }
  stage.append(footer);
 }

 function renderCatalog(rig){
  const list=el('rigCatalog');list.replaceChildren();const current=blockAt(rig);
  const inst=R.INSTRUMENTS[R.instrumentOf(rig)];
  const title={stomp:inst.amp?'Pedales':'Procesadores',amp:'Amplificadores',cab:'Gabinetes',rack:'Rack'}[sel.slot];el('rigCatTitle').textContent=`${title} · ${inst.name}`;
  const tile=(kind,name,desc,color,onPick)=>{const b=document.createElement('button');b.type='button';b.className=`rig-tile${current?.kind===kind?' selected':''}`;b.innerHTML=`<span class="rig-tile-art" style="--c:${color}"></span><span><strong>${escapeHtml(name)}</strong>${desc?`<small>${escapeHtml(desc)}</small>`:''}</span>`;b.onclick=onPick;return b};
  if(sel.slot==='amp')for(const [kind,m] of R.gearFor(R.AMPS,rig.instrument).map(kind=>[kind,R.AMPS[kind]]))list.append(tile(kind,m.name,m.desc,m.panel,()=>edit(`Efectos: ${m.name}`,r=>{r.amp={...r.amp,kind}})));
  else if(sel.slot==='cab')for(const [kind,c] of R.gearFor(R.CABS,rig.instrument).map(kind=>[kind,R.CABS[kind]]))list.append(tile(kind,c.name,c.desc,'#6d6457',()=>{if(kind==='ir'&&!rig.cab.ir){el('rigIrFile').click();return}edit(`Efectos: ${c.name}`,r=>{r.cab={...r.cab,kind}})}));
  else{
   const groups=new Map();for(const kind of inst[sel.slot+'s']){const g=R.GEAR[kind];if(!groups.has(g.type))groups.set(g.type,[]);groups.get(g.type).push([kind,g])}
   for(const [type,items] of groups){const h=document.createElement('h4');h.textContent=type;list.append(h);for(const [kind,g] of items)list.append(tile(kind,g.name,'',g.color,()=>edit(`Efectos: ${g.name}`,r=>{(sel.slot==='stomp'?r.stomps:r.racks)[sel.index]=R.makeBlock(sel.slot,kind)})))}
  }
 }

 function userPresets(){try{return JSON.parse(localStorage.getItem('capzule.rigPresets'))||[]}catch{return []}}
 function renderPresetSelect(){
  const select=el('rigPreset'),rig=rigOf(track());
  const users=userPresets();
  const inst=rig?R.instrumentOf(rig):instrumentOfTrack(),mine=p=>(p.instrument||'guitar')===inst;
  select.innerHTML=`<option value="">${rig?.preset?'Preset':'Personalizado'}</option><optgroup label="Capzule · ${R.INSTRUMENTS[inst].name}">${R.PRESETS.filter(mine).map(p=>`<option value="b:${p.id}">${escapeHtml(p.name)}</option>`).join('')}</optgroup>${users.some(p=>R.instrumentOf(p.rig)===inst)?`<optgroup label="Mis presets">${users.map((p,i)=>R.instrumentOf(p.rig)===inst?`<option value="u:${i}">${escapeHtml(p.name)}</option>`:'').join('')}</optgroup>`:''}`;
  select.value=rig?.preset?(rig.preset.startsWith('u:')?rig.preset:`b:${rig.preset}`):'';
  const note=rig?.preset&&!rig.preset.startsWith('u:')?R.PRESETS.find(p=>p.id===rig.preset)?.note:'';
  el('rigNote').textContent=note||'Arrastra una perilla hacia arriba o abajo (Mayús para ajuste fino). Doble clic vuelve al valor inicial.';
 }
 function render(){
  const dialog=el('rigDialog');if(!dialog?.open)return;const t=track();
  el('rigTrack').innerHTML=project.tracks.map((x,i)=>`<option value="${i}">${String(i+1).padStart(2,'0')} · ${escapeHtml(x.name)}</option>`).join('');el('rigTrack').value=String(ui.selTrack);
  if(!t){el('rigStage').innerHTML='<div class="rig-empty"><strong>No hay pistas</strong><span>Agrega una pista para usar los efectos.</span></div>';return}
  const rig=rigOf(t)||{...R.emptyRig(instrumentOfTrack()),on:false},inst=R.instrumentOf(rig);
  if(!rig.amp&&(sel.slot==='amp'||sel.slot==='cab'))sel={slot:'stomp',index:Math.max(0,rig.stomps.findIndex(Boolean))};
  dialog.style.setProperty('--rg-accent',R.INSTRUMENTS[inst].accent);dialog.dataset.instrument=inst;
  el('rigInstruments').querySelectorAll('button').forEach(b=>{const on=b.dataset.instrument===inst;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1});
  el('rigOn').checked=rig.on&&!!t.fx.rig;el('rigBody').classList.toggle('bypassed',!el('rigOn').checked);
  el('rigListen').classList.toggle('active',!!t.monitor);el('rigListen').textContent=t.monitor?'Escuchando (E)':'Escucharme (E)';
  renderChain(rig);renderStage(rig);renderCatalog(rig);renderPresetSelect();
  if(el('rigStage').querySelector('.rig-vu'))requestAnimationFrame(vuTick);
 }
 async function loadIr(file){
  try{
   const e=ensureLive(),data=await e.ctx.decodeAudioData(await file.arrayBuffer());
   const length=Math.min(data.length,Math.round(data.sampleRate*1.5)),buffer=new AudioBuffer({length,numberOfChannels:1,sampleRate:data.sampleRate});
   buffer.copyToChannel(data.getChannelData(0).slice(0,length),0);
   const id=nextId('b');buffers.set(id,buffer);sel={slot:'cab',index:0};
   edit(`Efectos: IR ${file.name}`,r=>{r.cab={...r.cab,kind:'ir',on:true,ir:{bufferId:id,name:file.name.replace(/\.[^.]+$/,'')}}});
   status(`IR «${file.name}» cargado (${(length/data.sampleRate*1000).toFixed(0)} ms)`);
  }catch(error){status(`No se pudo leer el IR: ${error.message}`,true)}
 }
 // Cambiar de sección rearma la cadena para ese instrumento (⌘Z vuelve a la anterior).
 function chooseInstrument(inst){
  const t=track();if(!t||R.instrumentOf(rigOf(t)||{instrument:trackInstrument(t)})===inst&&t.fx.rig)return render();
  const before=rigOf(t),rig=R.emptyRig(inst);rig.on=before?before.on:false;
  sel=R.INSTRUMENTS[inst].amp?{slot:'amp',index:0}:{slot:'stomp',index:0};
  store(rig,`Efectos: sección ${R.INSTRUMENTS[inst].name}`);render();
  status(`Efectos de ${t.name}: ${R.INSTRUMENTS[inst].name}. Elige un preset o arma la cadena. ⌘Z para volver.`);
 }
 function setupInstruments(){
  const nav=el('rigInstruments'),keys=Object.keys(R.INSTRUMENTS);
  nav.innerHTML=keys.map(key=>`<button type="button" role="tab" data-instrument="${key}" style="--tab:${R.INSTRUMENTS[key].accent}"><svg viewBox="0 0 16 16" aria-hidden="true">${INSTRUMENT_ICONS[key]}</svg>${R.INSTRUMENTS[key].name}</button>`).join('');
  nav.querySelectorAll('button').forEach((b,i,all)=>{b.onclick=()=>chooseInstrument(b.dataset.instrument);b.onkeydown=event=>{const d={ArrowRight:1,ArrowLeft:-1}[event.key];if(!d)return;event.preventDefault();event.stopPropagation();const next=all[(i+d+all.length)%all.length];next.focus();chooseInstrument(next.dataset.instrument)}});
 }
 // Compresor de estudio: gráfico de entrada/salida con la línea roja del umbral, medidor de reducción,
 // estilos rápidos, compensación automática y una frase que explica lo que hacen los ajustes.
 function compPanel(block,g){
  const wrap=document.createElement('div');wrap.className='rig-comp';
  wrap.innerHTML=`<div class="rig-comp-view"><canvas class="rig-comp-graph" width="200" height="200" role="img" aria-label="Curva del compresor: entrada a la izquierda, salida hacia arriba; la línea roja es el umbral"></canvas><div class="rig-comp-gr" aria-hidden="true"><i></i><span>GR</span></div></div><div class="rig-comp-side"><div class="rig-comp-styles" role="group" aria-label="Estilos rápidos">${R.COMP_STYLES.map(st=>`<button type="button" data-style="${st.id}">${escapeHtml(st.name)}</button>`).join('')}</div><p class="rig-comp-explain" aria-live="polite"></p><label class="rig-comp-auto"><input type="checkbox"${block.p.auto?' checked':''}> Compensación automática del volumen</label></div>`;
  wrap.querySelector('.rig-comp-side').insertBefore(knobsFor(block,g.knobs.filter(knob=>!knob.hidden),'small'),wrap.querySelector('.rig-comp-explain'));
  wrap.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{const st=R.COMP_STYLES.find(x=>x.id===b.dataset.style);edit(`Compresor: estilo ${st.name}`,r=>{Object.assign(blockAt(r).p,st.p)})});
  wrap.querySelector('.rig-comp-auto input').onchange=event=>edit(event.target.checked?'Compresor: compensación automática':'Compresor: compensación manual',r=>{blockAt(r).p.auto=event.target.checked?1:0});
  requestAnimationFrame(compTick);return wrap;
 }
 // Compresor FET: frente de aluminio con perillas plateadas, botones de ratio, vúmetro amarillo y selector de medidor.
 function fetPanel(block,g){
  const def=name=>g.knobs.find(x=>x.name===name),one=(name,size)=>{const k=knobsFor(block,[def(name)],size).firstChild;k.classList.add('fet-'+name);return k};
  const wrap=document.createElement('div');wrap.className='rig-fet';
  const column=(...items)=>{const c=document.createElement('div');c.className='fet-col';c.append(...items);return c};
  const timing=column(one('attack','fet-small'),one('release','fet-small'));timing.classList.add('fet-timing');timing.insertAdjacentHTML('beforeend','<span class="fet-hint">1 lento · 7 rápido</span>');
  const ratios=document.createElement('div');ratios.className='fet-ratios';ratios.setAttribute('role','radiogroup');ratios.setAttribute('aria-label','Ratio');
  ratios.innerHTML='<span class="fet-caption">RATIO</span>'+R.FET_RATIOS.map((r,i)=>`<button type="button" role="radio" aria-checked="${Math.round(block.p.ratio)===i}" class="${Math.round(block.p.ratio)===i?'on':''}" data-ratio="${i}"><i></i>${r.label}</button>`).slice().reverse().join('');
  ratios.querySelectorAll('button').forEach(b=>b.onclick=()=>edit(`Compresor FET: ratio ${R.FET_RATIOS[b.dataset.ratio].label}`,r=>{blockAt(r).p.ratio=Number(b.dataset.ratio)}));
  const meter=document.createElement('div');meter.className='fet-meter';
  meter.innerHTML=`<div class="fet-vu"><svg viewBox="0 0 160 92" aria-hidden="true"><path d="M18 78a70 70 0 0 1 124 0" class="vu-arc"/><path d="M112 32a70 70 0 0 1 30 46" class="vu-red"/>${[-20,-10,-7,-5,-3,-1,0,1,2,3].map(v=>{const a=fetVuAngle(v)*Math.PI/180;return `<line x1="${80+58*Math.sin(a)}" y1="${84-58*Math.cos(a)}" x2="${80+(v%5===0||v>=0?66:62)*Math.sin(a)}" y2="${84-(v%5===0||v>=0?66:62)*Math.cos(a)}" class="vu-tick"/><text x="${80+74*Math.sin(a)}" y="${84-74*Math.cos(a)}" class="vu-num${v>0?' red':''}">${[-20,-10,-5,0,3].includes(v)?(v>0?'+':'')+v:''}</text>`}).join('')}<text x="80" y="62" class="vu-label">VU</text><line x1="80" y1="84" x2="80" y2="22" class="vu-needle"/><circle cx="80" cy="84" r="5" class="vu-hub"/></svg></div><div class="fet-brand"><strong>CAPZULE</strong><span>C-76 · COMPRESOR FET</span></div>`;
  const modes=document.createElement('div');modes.className='fet-ratios fet-modes';modes.setAttribute('role','radiogroup');modes.setAttribute('aria-label','Qué muestra el medidor');
  modes.innerHTML='<span class="fet-caption">MEDIDOR</span>'+['GR','IN','OUT'].map((label,i)=>`<button type="button" role="radio" aria-checked="${Math.round(block.p.meter)===i}" class="${Math.round(block.p.meter)===i?'on':''}" data-meter="${i}" title="${['Reducción de ganancia','Nivel de entrada','Nivel de salida'][i]}"><i></i>${label}</button>`).join('');
  modes.querySelectorAll('button').forEach(b=>b.onclick=()=>edit('Compresor FET: medidor',r=>{blockAt(r).p.meter=Number(b.dataset.meter)}));
  const mix=one('mix','fet-mid');mix.insertAdjacentHTML('beforeend','<span class="fet-drywet"><b>SECO</b><b>COMP</b></span>');
  wrap.append(one('input','fet-big'),one('output','fet-big'),timing,ratios,meter,modes,mix);
  requestAnimationFrame(fetTick);return wrap;
 }
 // Nivelador óptico: frente de rack completo (gris, plata o clásico) con perillas negras numeradas de 0 a 100,
 // interruptor Comp/Limit, Énfasis, VU de aguja con selector Reducción / Salida +10 / Salida +4 e interruptor de encendido.
 function optoPanel(block,g){
  const finish=R.OPTO_FINISHES[Math.round(block.p.finish)]||R.OPTO_FINISHES[0],def=name=>g.knobs.find(x=>x.name===name);
  const scale=()=>`<svg class="opto-scale" viewBox="0 0 120 120" aria-hidden="true">${[0,10,20,30,40,50,60,70,80,90,100].map(v=>{const a=(-135+v*2.7)*Math.PI/180;return `<text x="${60+50*Math.sin(a)}" y="${60-50*Math.cos(a)}">${v}</text>`}).join('')}</svg>`;
  const big=name=>{const k=knobsFor(block,[def(name)],'opto-big').firstChild;k.classList.add('opto-'+name);k.insertAdjacentHTML('afterbegin',scale());return k};
  const unit=document.createElement('div');unit.className=`rig-opto finish-${finish.id}${block.on?'':' off'}`;
  const vu=`<svg viewBox="0 0 160 92" aria-hidden="true"><path d="M18 78a70 70 0 0 1 124 0" class="vu-arc"/><path d="M112 32a70 70 0 0 1 30 46" class="vu-red"/>${[-20,-10,-7,-5,-3,-2,-1,0,1,2,3].map(v=>{const a=fetVuAngle(v)*Math.PI/180;return `<line x1="${80+58*Math.sin(a)}" y1="${84-58*Math.cos(a)}" x2="${80+64*Math.sin(a)}" y2="${84-64*Math.cos(a)}" class="vu-tick${v>0?' red':''}"/><text x="${80+71*Math.sin(a)}" y="${84-71*Math.cos(a)}" class="vu-num${v>0?' red':''}">${[-20,-10,-5,0,3].includes(v)?(v>0?'+'+v:v):''}</text>`}).join('')}<text x="22" y="40" class="vu-side">VU</text><text x="138" y="40" class="vu-side red">VU</text><text x="80" y="66" class="vu-brand">CAPZULE</text><line x1="80" y1="84" x2="80" y2="24" class="vu-needle"/></svg>`;
  const mode=Math.round(block.p.mode),meter=Math.round(block.p.meter);
  unit.innerHTML=`<i class="opto-screw a"></i><i class="opto-screw b"></i><i class="opto-screw c"></i><i class="opto-screw d"></i>
   <div class="opto-brand"><strong>Capzule</strong><span>INGENIERÍA DE AUDIO</span></div><div class="opto-model">NIVELADOR ÓPTICO<br>CAPZULE C-2A</div>
   <div class="opto-left"><span class="opto-plate">LIMIT</span><button type="button" class="opto-toggle${mode?' up':''}" role="switch" aria-checked="${!!mode}" aria-label="Comp o Limit"><i></i></button><span class="opto-plate">COMP</span></div>
   <div class="opto-emph"></div><div class="opto-gain"></div>
   <div class="opto-vu"><span class="opto-vu-title">INDICADOR DE NIVEL VU</span>${vu}</div>
   <div class="opto-peak"></div>
   <div class="opto-right"><div class="opto-selector" role="radiogroup" aria-label="Qué muestra el medidor"><span class="opto-caption">REDUCCIÓN</span><button type="button" data-meter="1" class="${meter===1?'on':''}">SALIDA +10</button><button type="button" data-meter="0" class="opto-sel-gr${meter===0?' on':''}" aria-label="Reducción de ganancia"></button><button type="button" data-meter="2" class="${meter===2?'on':''}">SALIDA +4</button><i class="opto-sel-knob" style="--r:${[0,-50,50][meter]}deg"></i></div>
   <div class="opto-power"><span>ENCENDIDO</span><button type="button" class="opto-toggle${block.on?' up':''}" role="switch" aria-checked="${block.on}" aria-label="Encender o apagar el nivelador"><i></i></button><b class="opto-lamp${block.on?' on':''}"></b></div></div>`;
  const emph=knobsFor(block,[def('emphasis')],'opto-small').firstChild;emph.querySelector('.rig-knob-label').textContent='ÉNFASIS';unit.querySelector('.opto-emph').append(emph);
  unit.querySelector('.opto-gain').append(big('gain'));unit.querySelector('.opto-peak').append(big('peak'));
  unit.querySelector('.opto-left .opto-toggle').onclick=()=>edit(mode?'Nivelador: Comp':'Nivelador: Limit',r=>{blockAt(r).p.mode=mode?0:1});
  unit.querySelector('.opto-power .opto-toggle').onclick=()=>edit(block.on?'Nivelador: apagar':'Nivelador: encender',r=>{blockAt(r).on=!block.on});
  unit.querySelectorAll('[data-meter]').forEach(b=>b.onclick=()=>edit('Nivelador: medidor',r=>{blockAt(r).p.meter=Number(b.dataset.meter)}));
  const finishes=document.createElement('div');finishes.className='opto-finishes';finishes.setAttribute('role','radiogroup');finishes.setAttribute('aria-label','Acabado del frente');
  finishes.innerHTML='<span>Acabado</span>'+R.OPTO_FINISHES.map((f,i)=>`<button type="button" role="radio" aria-checked="${f===finish}" class="finish-${f.id}${f===finish?' on':''}" data-finish="${i}"><i></i>${f.name}</button>`).join('');
  finishes.querySelectorAll('button').forEach(b=>b.onclick=()=>edit(`Nivelador: acabado ${R.OPTO_FINISHES[b.dataset.finish].name}`,r=>{blockAt(r).p.finish=Number(b.dataset.finish)}));
  const wrap=document.createElement('div');wrap.className='rig-opto-wrap';wrap.append(unit,finishes);
  requestAnimationFrame(()=>{fitOpto();optoTick()});return wrap;
 }
 // El frente mide como un rack real (~990 px); si el panel es más angosto, se escala entero en vez de desarmarse.
 function fitOpto(){const unit=el('rigStage')?.querySelector('.rig-opto');if(unit)unit.style.zoom=''}
 const optoNeedle={angle:fetVuAngle(0)};
 function optoTick(){
  const dialog=el('rigDialog'),needle=dialog?.querySelector('.opto-vu .vu-needle');if(!dialog?.open||!needle)return;
  requestAnimationFrame(optoTick);
  const t=track(),rig=rigOf(t),block=rig&&blockAt(rig);if(!block||block.kind!=='opto')return;
  const strip=t&&A?.strips.get(t.id),at=[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on).indexOf(block);
  const live=at>=0?strip?.rigBlocks?.[at]?.built.levels?.():null,meter=Math.round(block.p.meter);
  // Reducción: la aguja descansa en 0 y baja hacia la izquierda. Salida: 0 VU = −18 dBFS en +4; en +10 lee 6 dB menos.
  const value=meter===0?-Math.max(0,-(live?.reduction||0)):live?live.output+18-(meter===1?6:0):-20;
  const target=fetVuAngle(value);optoNeedle.angle+=(target-optoNeedle.angle)*0.12;
  needle.setAttribute('transform',`rotate(${optoNeedle.angle.toFixed(2)} 80 84)`);
 }
 // VU de −20 a +3: escala comprimida a la izquierda, como los medidores de aguja.
 function fetVuAngle(v){v=R.clamp(v,-20,3);return v<=0?-48+48*((v+20)/20)**1.6:v*4.6}
 const fetNeedle={angle:-48};
 function fetTick(){
  const dialog=el('rigDialog'),needle=dialog?.querySelector('.fet-vu .vu-needle');if(!dialog?.open||!needle)return;
  requestAnimationFrame(fetTick);
  const t=track(),rig=rigOf(t),block=rig&&blockAt(rig);if(!block||block.kind!=='fet')return;
  const strip=t&&A?.strips.get(t.id),at=[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on).indexOf(block);
  const live=at>=0?strip?.rigBlocks?.[at]?.built.levels?.():null,mode=Math.round(block.p.meter);
  // GR: 0 dB de reducción deja la aguja en 0 VU; entrada y salida: 0 VU = −18 dBFS.
  const value=mode===0?-Math.max(0,-(live?.reduction||0)):live?(mode===1?live.input:live.output)+18:-20;
  const target=fetVuAngle(value);fetNeedle.angle+=(target-fetNeedle.angle)*(target<fetNeedle.angle?0.18:0.3);
  needle.setAttribute('transform',`rotate(${fetNeedle.angle.toFixed(2)} 80 84)`);
 }
 function compExplain(p){
  if(p.ratio<=1.05)return 'Con ratio 1:1 el compresor no baja nada: sube el ratio para que actúe.';
  const knee=p.knee>=8?'El codo suave hace que empiece de a poco.':p.knee<2?'El codo duro hace que actúe de golpe.':'';
  return `Cuando el sonido pasa de ${p.threshold} dB (la línea roja), por cada ${Math.round(p.ratio*10)/10} dB que entran sale 1 dB. Empieza a bajar el volumen en ${p.attack<1?p.attack.toFixed(1):Math.round(p.attack)} ms y lo suelta en ${Math.round(p.release)} ms. ${knee}`.trim();
 }
 const compMeter={input:-120,output:-120};
 function compTick(){
  const dialog=el('rigDialog'),canvas=dialog?.querySelector('.rig-comp-graph');if(!dialog?.open||!canvas)return;
  requestAnimationFrame(compTick);
  const t=track(),rig=rigOf(t),block=rig&&blockAt(rig);if(!block||block.kind!=='studiocomp')return;
  const p=block.p,strip=t&&A?.strips.get(t.id),at=[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on).indexOf(block);
  const live=at>=0?strip?.rigBlocks?.[at]?.built.levels?.():null;
  compMeter.input=Math.max(live?.input??-120,compMeter.input-1.2);compMeter.output=Math.max(live?.output??-120,compMeter.output-1.2);
  const reduction=Math.max(0,-(live?.reduction||0));
  const explain=canvas.closest('.rig-comp').querySelector('.rig-comp-explain'),text=compExplain(p);if(explain.textContent!==text)explain.textContent=text;
  canvas.closest('.rig-comp').querySelector('.rig-comp-gr i').style.height=`${Math.min(100,reduction/20*100)}%`;
  canvas.closest('.rig-comp').querySelectorAll('[data-style]').forEach(b=>{const st=R.COMP_STYLES.find(x=>x.id===b.dataset.style);b.classList.toggle('active',Object.entries(st.p).every(([key,v])=>Math.abs(p[key]-v)<1e-6))});
  // Dibujo: -60…0 dB en ambos ejes.
  const ratio=window.devicePixelRatio||1,w=canvas.clientWidth||200,h=canvas.clientHeight||200;
  if(canvas.width!==Math.round(w*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
  const pen=canvas.getContext('2d');pen.setTransform(ratio,0,0,ratio,0,0);
  const L=26,B=20,pw=w-L-6,ph=h-B-6,x=db=>L+(R.clamp(db,-60,0)+60)/60*pw,y=db=>6+ph-(R.clamp(db,-60,0)+60)/60*ph;
  pen.fillStyle='#0b0f12';pen.fillRect(0,0,w,h);
  pen.font='9px ui-monospace, Menlo, monospace';pen.fillStyle='#5c6a74';pen.textAlign='right';pen.textBaseline='middle';
  for(const db of [-48,-36,-24,-12]){pen.fillStyle='#ffffff0d';pen.fillRect(x(db),6,1,ph);pen.fillRect(L,y(db),pw,1);pen.fillStyle='#5c6a74';pen.fillText(String(db),L-4,y(db));pen.textAlign='center';pen.fillText(String(db),x(db),h-9);pen.textAlign='right'}
  pen.setLineDash([3,3]);pen.strokeStyle='#ffffff26';pen.beginPath();pen.moveTo(x(-60),y(-60));pen.lineTo(x(0),y(0));pen.stroke();pen.setLineDash([]);
  const makeup=(p.auto?R.compMakeupDb(p.threshold,p.ratio):0)+p.makeup,out=db=>R.compCurve(db,p.threshold,p.ratio,p.knee)+makeup;
  pen.fillStyle='#ff4b3a14';pen.fillRect(x(p.threshold),6,x(0)-x(p.threshold),ph);
  pen.strokeStyle='#ff4b3a';pen.lineWidth=1.5;pen.beginPath();pen.moveTo(x(p.threshold),6);pen.lineTo(x(p.threshold),6+ph);pen.stroke();
  pen.fillStyle='#ff7b6e';pen.textAlign='left';pen.font='600 9px -apple-system, sans-serif';pen.fillText('UMBRAL',Math.min(x(p.threshold)+4,w-44),12);
  pen.strokeStyle=getComputedStyle(dialog).getPropertyValue('--rg-accent').trim()||'#7fe0c4';pen.lineWidth=2;pen.beginPath();
  for(let db=-60;db<=0;db+=0.5){const px=x(db),py=y(out(db));db===-60?pen.moveTo(px,py):pen.lineTo(px,py)}pen.stroke();
  if(compMeter.input>-60){const px=x(compMeter.input),py=y(out(compMeter.input));pen.fillStyle='#fff';pen.beginPath();pen.arc(px,py,4,0,Math.PI*2);pen.fill();pen.fillStyle='#ffffff40';pen.beginPath();pen.arc(px,py,8,0,Math.PI*2);pen.fill()}
  pen.fillStyle='#8b949c';pen.font='600 9px -apple-system, sans-serif';pen.textAlign='left';pen.fillText('ENTRADA →',L+2,h-1.5);
  pen.save();pen.translate(8,6+ph/2);pen.rotate(-Math.PI/2);pen.textAlign='center';pen.fillText('SALIDA →',0,0);pen.restore();
 }
 // Vúmetro: lee la reducción del compresor seleccionado mientras el panel está abierto.
 function vuTick(){
  const dialog=el('rigDialog'),needle=dialog?.querySelector('.rig-vu .vu-needle');if(!dialog?.open||!needle)return;
  requestAnimationFrame(vuTick);
  const t=track(),rig=rigOf(t),block=rig&&blockAt(rig),strip=t&&A?.strips.get(t.id);
  const at=rig?[...rig.stomps,rig.amp,rig.cab,...rig.racks].filter(b=>b&&b.on).indexOf(block):-1;
  const reduction=at>=0?(strip?.rigBlocks?.[at]?.built.reduction?.()||0):0,target=R.clamp(-reduction/20,0,1);
  const angle=50-target*100,current=Number(needle.dataset.angle??50),next=current+(angle-current)*0.25;
  needle.dataset.angle=String(next);needle.setAttribute('transform',`rotate(${next.toFixed(2)} 60 62)`);
 }
 function setup(){
  if(initialized)return;initialized=true;const dialog=el('rigDialog');setupInstruments();
  el('rigClose').onclick=()=>dialog.close();
  el('rigTrack').onchange=()=>{ui.selTrack=Number(el('rigTrack').value);refreshAll();render()};
  el('rigOn').onchange=()=>{const t=track();if(!t)return;const rig=rigOf(t)||R.emptyRig();rig.on=el('rigOn').checked;store(rig,rig.on?'Efectos encendidos':'Efectos apagados');render()};
  el('rigPreset').onchange=()=>{const v=el('rigPreset').value,t=track();if(!v||!t)return;let rig;
   if(v.startsWith('b:'))rig=R.preset(v.slice(2));else{const p=userPresets()[Number(v.slice(2))];if(p)rig={...R.normalize(p.rig),preset:v}}
   if(rig){rig.on=true;store(rig,`Preset: ${el('rigPreset').selectedOptions[0].textContent}`);render()}};
  el('rigSave').onclick=()=>{el('rigSaveForm').hidden=false;el('rigSaveName').value='';el('rigSaveName').focus()};
  el('rigSaveCancel').onclick=()=>{el('rigSaveForm').hidden=true};
  el('rigSaveForm').onsubmit=event=>{event.preventDefault();const name=el('rigSaveName').value.trim(),rig=rigOf(track());if(!name||!rig)return;const list=userPresets().filter(p=>p.name!==name);list.push({name,rig});try{localStorage.setItem('capzule.rigPresets',JSON.stringify(list))}catch{status('No se pudo guardar el preset',true);return}rig.preset=`u:${list.length-1}`;store(rig);el('rigSaveForm').hidden=true;render();status(`Preset «${name}» guardado`)};
  el('rigListen').onclick=async()=>{const t=track();if(!t)return;t.monitor=!t.monitor;if(t.monitor&&!A?.input&&!await ensureInput())t.monitor=false;if(A)syncEngine(A);renderTracks();render();if(t.monitor)status('Te escuchas por los efectos. Apaga el Direct Monitor de la interfaz y usa audífonos.')};
  el('rigIrFile').onchange=event=>{const file=event.target.files[0];event.target.value='';if(file)loadIr(file)};
  // Espacio sigue siendo Play; el resto de atajos del arreglo no se disparan con la ventana abierta.
  el('rigUndo').onclick=()=>undoRedo(false);el('rigRedo').onclick=()=>undoRedo(true);
  // ⌘Z y ⇧⌘Z funcionan con el panel en foco (también al tocar perillas).
  dialog.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z'&&!event.altKey&&!event.target.closest('input[type=text],input:not([type]),textarea')){event.preventDefault();event.stopPropagation();undoRedo(event.shiftKey);return}if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dialog.close();return}if(event.key===' '&&!event.target.closest('button,input,select,[role=slider],[role=switch]'))return;event.stopPropagation()});
  setupFloating(dialog);new ResizeObserver(fitOpto).observe(el('rigStage'));
 }
 // Panel flotante: no bloquea el arreglo, se mueve arrastrando el encabezado y recuerda posición y tamaño.
 function setupFloating(dialog){
  const header=dialog.querySelector('.rig-header'),saved=(()=>{try{return JSON.parse(localStorage.getItem('capzule.rigPanel'))||{}}catch{return {}}})();
  const place=(x,y)=>{const w=dialog.offsetWidth||900,h=dialog.offsetHeight||600;x=clamp(x,8-w+160,window.innerWidth-160);y=clamp(y,8,window.innerHeight-48);dialog.style.left=`${x}px`;dialog.style.top=`${y}px`;return {x,y}};
  const remember=()=>{try{localStorage.setItem('capzule.rigPanel',JSON.stringify({x:dialog.offsetLeft,y:dialog.offsetTop,w:dialog.offsetWidth,h:dialog.offsetHeight}))}catch{}};
  if(saved.w)dialog.style.width=`${saved.w}px`;if(saved.h)dialog.style.height=`${saved.h}px`;
  dialog.dataset.placed=saved.x!=null?'1':'';if(saved.x!=null){dialog.style.left=`${saved.x}px`;dialog.style.top=`${saved.y}px`}
  header.addEventListener('pointerdown',event=>{
   if(event.button!==0||event.target.closest('button,select,input,label,form'))return;
   const start={x:event.clientX,y:event.clientY,left:dialog.offsetLeft,top:dialog.offsetTop};header.setPointerCapture(event.pointerId);dialog.classList.add('dragging');
   const move=e=>place(start.left+e.clientX-start.x,start.top+e.clientY-start.y);
   const up=()=>{header.removeEventListener('pointermove',move);header.removeEventListener('pointerup',up);header.removeEventListener('pointercancel',up);dialog.classList.remove('dragging');remember()};
   header.addEventListener('pointermove',move);header.addEventListener('pointerup',up);header.addEventListener('pointercancel',up);
  });
  header.addEventListener('dblclick',event=>{if(event.target.closest('button,select,input,label,form'))return;center();remember()});
  new ResizeObserver(()=>{if(dialog.open)remember()}).observe(dialog);
  window.addEventListener('resize',()=>{if(dialog.open)place(dialog.offsetLeft,dialog.offsetTop)});
  function center(){place((window.innerWidth-dialog.offsetWidth)/2,Math.max(56,(window.innerHeight-dialog.offsetHeight)/2))}
  dialog.centerPanel=center;
 }
 function open(){setup();const dialog=el('rigDialog');if(!dialog.open){dialog.show();if(!dialog.dataset.placed){dialog.centerPanel();dialog.dataset.placed='1'}}render()}
 // Lleva el panel al primer equipo de la lista que haya en la cadena; si no hay ninguno, agrega «fallback» en el primer
 // espacio libre. Una pista sin efectos recibe la cadena de su sección con amplificador y gabinete apagados.
 function focusKind(kinds,fallback,label){
  const t=track();if(!t)return false;open();
  let rig=rigOf(t),index=rig?rig.stomps.findIndex(b=>b&&kinds.includes(b.kind)):-1;
  if(index<0){
   if(!rig){rig=R.emptyRig(instrumentOfTrack());if(rig.amp){rig.amp.on=false;rig.cab.on=false}}
   index=rig.stomps.findIndex(b=>!b);
   if(index<0){sel={slot:'stomp',index:0};render();status('No queda espacio libre en la cadena: quita un equipo para agregar el compresor',true);return false}
   rig.stomps[index]=R.makeBlock('stomp',fallback);rig.preset='';store(rig,label);
  }
  sel={slot:'stomp',index};render();return true;
 }
 function openAmps(){
  const t=track();if(!t){status('Selecciona una pista para abrir los amplificadores',true);return}
  let rig=rigOf(t);
  if(!rig){rig=R.emptyRig('guitar');rig.amp.on=false;rig.cab.on=false;store(rig,'Abrir amplificadores de guitarra')}
  if(!R.INSTRUMENTS[R.instrumentOf(rig)].amp){open();status('Selecciona una pista de guitarra o bajo para abrir su amplificador',true);return}
  sel={slot:'amp',index:0};open();
 }
 const selectedBlock=()=>{const rig=rigOf(track());return rig&&blockAt(rig)};
 return {open,openAmps,render,focusKind,selectedBlock,state:()=>({sel,rig:rigOf(track())})};
})();
function openRig(){RigUI.open()}
// Con el panel abierto, elegir otra pista en el arreglo actualiza lo que muestra.
const rigBaseRenderRack=renderRack;renderRack=function(){rigBaseRenderRack();RigUI.render()};
function toggleRig(){const dialog=document.getElementById('rigDialog');if(dialog?.open)dialog.close();else openRig()}
for(const id of ['rigToggle','rigOpenPedals'])document.getElementById(id)?.addEventListener('click',openRig);

function capzuleSelectAllOrAmps(){
 const focused=document.activeElement;
 if(focused?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return 'native';
 RigUI.openAmps();return 'amps';
}
