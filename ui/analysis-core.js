"use strict";
(function(root){
const gainToDb=value=>20*Math.log10(Math.max(1e-12,value));
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}


function averageSpectrum(samples, rate) {
  const N = 8192, hop = 4096;
  const power = new Float64Array(N / 2);
  const window = new Float32Array(N);
  for (let i = 0; i < N; i += 1) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  let frames = 0;
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let start = 0; start + N <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < N; i += 1) energy += samples[start + i] ** 2;
    if (energy / N < 1e-5) continue;            // silencio: no cuenta
    for (let i = 0; i < N; i += 1) { re[i] = samples[start + i] * window[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < N / 2; k += 1) power[k] += re[k] * re[k] + im[k] * im[k];
    frames += 1;
  }
  if (!frames) return null;
  const binHz = rate / N;
  const level = (f, widthOct = 1 / 3) => {
    const lo = Math.max(1, Math.floor((f * 2 ** (-widthOct / 2)) / binHz));
    const hi = Math.min(N / 2 - 1, Math.ceil((f * 2 ** (widthOct / 2)) / binHz));
    let p = 0;
    for (let k = lo; k <= hi; k += 1) p += power[k];
    return 10 * Math.log10(p / (hi - lo + 1) / frames + 1e-20);
  };
  return { level, frames };
}


function tiltLine(level) {
  const points = [];
  for (let f = 50; f <= 12000; f *= 2 ** (1 / 6)) points.push({ x: Math.log2(f), y: level(f, 1 / 3) });
  let use = points;
  let a = 0, b = 0;
  for (let pass = 0; pass < 3; pass += 1) {
    const n = use.length;
    const mx = use.reduce((s, p) => s + p.x, 0) / n;
    const my = use.reduce((s, p) => s + p.y, 0) / n;
    let num = 0, den = 0;
    for (const p of use) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
    b = den ? num / den : 0;
    a = my - b * mx;
    use = points.filter((p) => Math.abs(p.y - (a + b * p.x)) < 6);
    if (use.length < 6) break;
  }
  return (f) => a + b * Math.log2(f);
}


function measureLevel(samples, rate) {
  const win = Math.max(1, Math.floor(rate * 0.4));
  let sum = 0, count = 0, peak = 0;
  for (let w = 0; w < samples.length; w += win) {
    const n = Math.min(win, samples.length - w);
    let ws = 0;
    for (let i = 0; i < n; i += 1) {
      const x = samples[w + i];
      ws += x * x;
      const a = Math.abs(x);
      if (a > peak) peak = a;
    }
    if (ws / n > 1e-5) { sum += ws; count += n; }
  }
  return { rmsDb: count ? 10 * Math.log10(sum / count) : -120, peakDb: gainToDb(peak), active: count / rate };
}


function analyze(samples,rate){
 const level=measureLevel(samples,rate), raw=averageSpectrum(samples,rate);
 if(!raw)return {level,spectrum:null};
 const bins=[];for(let f=30;f<=18000;f*=2**(1/12))bins.push({frequency:f,db:raw.level(f)});
 const tilt=tiltLine(raw.level);
 return {level,spectrum:{frames:raw.frames,bins:bins.map(b=>({...b,excess:b.db-tilt(b.frequency)}))},duration:samples.length/rate};
}
function intent(text){
 const t=text.toLowerCase();const negative=/(no|sin|menos)\s+(?:tanto\s+|tanta\s+)?(?:brillo|brillante|agudos|aspereza|sibilancia)/.test(t);
 if(/suav|aspero|áspero|agresiv|molest|sibil|chill|estriden/.test(t)||negative)return 'suavizar';
 if(/brill|claridad|presencia|aire|opac/.test(t))return 'brillo';
 if(/c[aá]lid|setenter|70|vintage|cuerpo|redond|dulce/.test(t))return 'calidez';
 if(/equilibr|limpi|corre|ruido|zumb|sopl|distorsi|analiz|medir|resonan|enmascar|hueco/.test(t)||!t.trim())return 'equilibrar';
 return 'desconocido';
}
function eqPurpose(text,requested='auto'){
 if(requested==='corrective'||requested==='tonal')return requested;
 return /corre|limpi|chill|estriden|molest|resonan|enmascar|hueco|picos?/.test(text.toLowerCase())||intent(text)==='equilibrar'?'corrective':'tonal';
}
function propose(analysis,frequencies,current,text,options={}){ 
 const purpose=eqPurpose(text,options.purpose),label=purpose==='corrective'?'Correctiva':'Tonal';

 const goal=intent(text);if(goal==='desconocido')return {goal,purpose,label,changes:[],notes:['No entendí ese objetivo. Prueba «más brillo», «más cálida» o «suavizar agudos».']};
 const notes=[purpose==='corrective'?'EQ correctiva: los recortes son candidatos para revisar por escucha; un exceso espectral puede ser parte del instrumento.':'EQ tonal: los cambios siguen tu preferencia de carácter, no un defecto detectado.','Análisis DSP y reglas locales. No hay modelo de lenguaje conectado.','Las diferencias espectrales describen energía; no demuestran por sí solas aspereza, ruido o un defecto.'];
 if(/enmascar|hueco|espacio.*voz/.test(text.toLowerCase()))return {goal,purpose,label,changes:[],notes:[...notes,'Para evaluar enmascaramiento hay que comparar instrumentos simultáneos. Este análisis de una pista no propone huecos automáticos.']};
 if(!analysis.spectrum || analysis.level.active<0.4)return {goal,purpose,label,changes:[],notes:[...notes,'No hay señal activa suficiente para una propuesta fiable.']};
 const nearest=f=>analysis.spectrum.bins.reduce((best,b)=>Math.abs(Math.log(b.frequency/f))<Math.abs(Math.log(best.frequency/f))?b:best);
 const changes=[];
 frequencies.forEach((f,i)=>{
  const b=nearest(f);let delta=0,reason='';
  if(purpose==='corrective' && b.excess>6 && f>=60 && f<=12000 && (goal==='equilibrar'||(goal==='suavizar'&&f>=2500))){delta=-Math.min(3,(b.excess-3)*0.4);reason=`Energía +${b.excess.toFixed(1)} dB respecto de la tendencia espectral; recorte conservador sugerido.`;}
  if(purpose==='tonal' && goal==='brillo' && f>=2500 && f<=8000){delta=1.2;reason='Preferencia solicitada de claridad; no es detección de falta de brillo.';}
  if(purpose==='tonal' && goal==='calidez' && f>=120 && f<=450){delta=1;reason='Preferencia de mayor cuerpo; no reproduce una banda ni amplificador concreto.';}
  if(purpose==='tonal' && goal==='calidez' && f>=6000){delta=-1;reason='Preferencia de agudos más contenidos.';}
  if(purpose==='tonal' && goal==='suavizar' && f>=2500 && f<=12000){delta=b.excess>3 ? -Math.min(3,b.excess*0.35):-1;reason='Preferencia solicitada de suavidad; verifica escuchando.';}
  const after=Math.round(Math.max(-18,Math.min(18,current[i]+delta))*10)/10;
  if(delta && after!==current[i])changes.push({band:i,frequency:f,before:current[i],after,reason,purpose});
 });
 if(/ruido|zumb|sopl|distorsi/.test(text.toLowerCase()))notes.push('No se ha separado ruido de señal ni medido su origen. No se aplica reducción de ruido, notch de zumbido ni restauración de distorsión.');
 if(analysis.level.peakDb>=-0.1)notes.push('Hay muestras cerca de 0 dBFS. Esto no prueba por sí solo clipping del convertidor.');
 return {goal,purpose,label,changes,notes};
}
const balanceSteps=[
 {id:'kick',label:'Bombo',advice:'Escucha el bombo aislado para elegir un nivel inicial; vuelve a la mezcla antes de ecualizar. Conserva margen en el master.'},
 {id:'drums',label:'Batería y percusión',advice:'Suma caja, overheads, rooms y platos poco a poco. Ajusta sus faders respecto al bombo y revisa el conjunto antes del EQ.'},
 {id:'lead',label:'Voz principal',advice:'Introduce la voz con la batería. Busca que la letra se entienda ajustando primero el fader; decide después si necesita EQ.'},
 {id:'backing',label:'Coros y dobles',advice:'Coloca coros y dobles detrás de la voz principal por escucha. No hay una diferencia fija de dB que sirva para todas las canciones.'},
 {id:'bass',label:'Bajo',advice:'Escucha el bajo junto al bombo y la caja. Ajusta primero su nivel y comprueba que se distingan antes de recortar frecuencias.'},
 {id:'acoustic',label:'Guitarra acústica',advice:'Añade la acústica sin tapar la voz. Prueba primero volumen y panorama; usa EQ si todavía compiten.'},
 {id:'electric',label:'Guitarra eléctrica',advice:'Añade las eléctricas al balance completo. Ajusta nivel y panorama conservando la voz y el peso del bajo y del bombo.'}
];
function balanceGuide(role='general'){
 const step=balanceSteps.find(s=>s.id===role);
 return {role:step?step.id:'general',label:step?step.label:'Sin instrumento elegido',
 advice:step?step.advice:'Empieza por los niveles y el panorama dentro de la canción. Elige un instrumento para ver su paso en el balance.',
 steps:balanceSteps.map(s=>({...s})),
 notes:['Guía basada en el resumen del método compartido por el usuario; no es un diagnóstico del audio.',
 'Los valores −15 y −10 dB del ejemplo dependen de la escala y calibración del analizador. No se usan como objetivos de pico, RMS ni LUFS.',
 'Esta medición analiza una pista; no mide enmascaramiento entre instrumentos ni el balance de toda la mezcla.',
 'Organiza tus pistas por familias y escucha su suma en el master. Esta guía no crea grupos ni un mixbus adicional.']};
}
const api={analyze,intent,propose,fft,balanceGuide,eqPurpose};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CapzuleAnalysis=api;
})(typeof self!=='undefined'?self:globalThis);
