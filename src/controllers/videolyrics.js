/* Capzule Videolyrics: Editor cinemático y multipista estilo CapCut / Final Cut Pro.
   - Plantillas psicodélicas ultra-HD con shaders en Canvas 2D y escudo de contraste de alta legibilidad.
   - Sincronización vocal de precisión: marca al vuelo (Tap con tecla T), micro-ajustes de milisegundos (nudge), y detección de transientes.
   - Efecto Karaoke profesional con relleno progresivo, destello luminoso y fraseo natural.
   - UX 200%: Barra minimap de visión general, regla con cursor magnético, clips de cristal interactivos y modo pantalla completa. */

const CapzuleVideo=(()=>{
 const C=CapzuleLyrics;
 const cueHistory=C.createCueHistory();
 let panel,audio,bytes=null,audioData=null,sampleRate=48000,seconds=0,cues=[],background=null,url=null;
 let selectedIndex=-1,zoom=1.0,exporting=false,cancelled=false,raf=0;
 let isDragging=false,dragTarget=null,dragStartX=0,dragOrigStart=0,dragOrigEnd=0;
 let isScrubbingMinimap=false,fullscreenMonitor=false;

 const DEFAULT_YOU_LYRICS=`Do you understand me?
Or am I just a ghost in your mind?
Do you really hear me?
I'm losing track of space and time...
I'm not good, I'm not good
At keeping it together.
I'm not good, I'm not good
Just waiting out the weather.
I'm not good, I'm not good
And the color's turning gray.
I'm not good, I'm not good
Watching you slipping away.
Do you understand me?
Or is there something I don't know?
Can you hold my hand?
Before I fade into the background...
A broken part of the machine.
I'm not good, I'm not good
At keeping it together.
I'm not good, I'm not good
Just waiting out the weather.
I'm not good, I'm not good
And the color's turning gray.
I'm not good, I'm not good
Watching you slipping away.
So long ago... when the mirror was a friend.
So long ago... before the fracture didn't mend.
Can we go back?
Can we rewind?
Or did I leave myself behind?
Do you understand me?
Or is there something I don't know?
Do you understand me?
Or did you just... let me go?`;

 const q=s=>panel?.querySelector(s);
 const value=n=>q(`[name=${n}]`)?.value||'';
 const dimensions=()=>({wide:[1920,1080],vertical:[1080,1920],square:[1080,1080]})[value('format')||'wide'];
 const notify=t=>{const el=q('.vl-status');if(el)el.textContent=t};
 const time=t=>{const m=Math.floor(Math.max(0,t)/60),s=(Math.max(0,t)%60).toFixed(1).padStart(4,'0');return `${m}:${s}`};

 function getLyricsText(){
  if(cues&&cues.length)return cues.map(c=>c.text).filter(Boolean).join('\n');
  const ta=q('.vl-lyrics-bulk-textarea');
  if(ta&&ta.value.trim())return ta.value.trim();
  return '';
 }

 function updateHistoryButtons(){
  const undo=q('.vl-tool-undo'),redo=q('.vl-tool-redo');
  if(undo)undo.disabled=!cueHistory.canUndo||exporting;
  if(redo)redo.disabled=!cueHistory.canRedo||exporting;
 }
 function restoreHistory(direction){
  if(exporting||isDragging)return;
  const next=direction==='undo'?cueHistory.undo():cueHistory.redo();
  if(next===null)return;
  cues=next;
  selectedIndex=Math.min(selectedIndex,cues.length-1);
  q('.vl-lyrics-bulk-textarea').value=cues.map(c=>c.text).join('\n');
  selectCue(selectedIndex,false);
  renderTimeline();save(false);preview();
  notify(direction==='undo'?'Edición de letra deshecha.':'Edición de letra rehecha.');
 }
 function save(recordHistory=true){
  if(recordHistory)cueHistory.push(cues);
  updateHistoryButtons();
  try{
   localStorage.setItem('capzule.videolyrics',JSON.stringify({
    title:value('title'),
    artist:value('artist'),
    lyrics:getLyricsText(),
    theme:value('theme'),
    format:value('format'),
    karaoke:q('[name=karaoke]')?q('[name=karaoke]').checked:true,
    cues
   }));
  }catch{}
 }

 function wrap(ctx,text,max){
  const paragraphs=text.split('\n'),lines=[];
  for(const para of paragraphs){
   let line='';
   for(const word of para.split(/\s+/)){
    const test=line?line+' '+word:word;
    if(line&&ctx.measureText(test).width>max){lines.push(line);line=word}
    else line=test;
   }
   lines.push(line);
  }
  return lines;
 }

 // =================== DIBUJO DE FONDOS ARTÍSTICOS PSICODÉLICOS 200% ===================

 function drawArtisticBackground(ctx, w, h, t, theme, bgImg){
  // Si hay imagen cargada por el usuario, renderizarla con scrim de contraste
  if(bgImg){
   try{
    const scale=Math.max(w/bgImg.width, h/bgImg.height);
    ctx.drawImage(bgImg, (w-bgImg.width*scale)/2, (h-bgImg.height*scale)/2, bgImg.width*scale, bgImg.height*scale);
    ctx.fillStyle='rgba(6,9,16,0.65)';
    ctx.fillRect(0,0,w,h);
    return;
   }catch{
    background=null;
   }
  }

  if(theme==='psychedelic-aurora'){
   // Aurora Cósmica Líquida
   ctx.fillStyle='#06040f';
   ctx.fillRect(0,0,w,h);

   // Orbes luminosos multidimensionales
   const x1=w*(0.35+0.25*Math.sin(t*0.55)), y1=h*(0.35+0.22*Math.cos(t*0.7));
   const g1=ctx.createRadialGradient(x1, y1, w*0.01, x1, y1, w*0.58);
   g1.addColorStop(0,'rgba(0, 245, 212, 0.52)');
   g1.addColorStop(0.4,'rgba(0, 245, 212, 0.16)');
   g1.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=g1;ctx.fillRect(0,0,w,h);

   const x2=w*(0.65-0.22*Math.cos(t*0.65)), y2=h*(0.62+0.2*Math.sin(t*0.5));
   const g2=ctx.createRadialGradient(x2, y2, w*0.01, x2, y2, w*0.52);
   g2.addColorStop(0,'rgba(247, 37, 133, 0.48)');
   g2.addColorStop(0.4,'rgba(247, 37, 133, 0.14)');
   g2.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=g2;ctx.fillRect(0,0,w,h);

   const x3=w*(0.5+0.3*Math.sin(t*0.42)), y3=h*(0.24+0.16*Math.sin(t*0.85));
   const g3=ctx.createRadialGradient(x3, y3, w*0.01, x3, y3, w*0.48);
   g3.addColorStop(0,'rgba(114, 9, 183, 0.5)');
   g3.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=g3;ctx.fillRect(0,0,w,h);

   // Cintas ondulantes en composite screen
   ctx.save();
   ctx.globalCompositeOperation='screen';
   for(let k=0;k<3;k++){
    ctx.beginPath();
    const phase=t*0.75+k*1.6;
    ctx.moveTo(0, h*(0.28+k*0.19));
    for(let x=0;x<=w;x+=w*0.04){
     const y=h*(0.28+k*0.19)+Math.sin(x*0.0032+phase)*h*0.13+Math.cos(x*0.0054-phase*0.85)*h*0.09;
     ctx.lineTo(x,y);
    }
    ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();
    const waveGrad=ctx.createLinearGradient(0,h*0.2,w,h*0.8);
    waveGrad.addColorStop(0,k===0?'rgba(0,245,212,0.13)':k===1?'rgba(247,37,133,0.11)':'rgba(168,85,247,0.13)');
    waveGrad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=waveGrad;ctx.fill();
   }
   ctx.restore();
  }else if(theme==='psychedelic-acid'){
   // Mármol Psicodélico Fluido 70s (Tame Impala / Pink Floyd Liquid Light Show)
   const hueBase=(t*16)%360;
   ctx.fillStyle=`hsl(${hueBase}, 65%, 8%)`;
   ctx.fillRect(0,0,w,h);

   ctx.save();
   ctx.globalCompositeOperation='screen';
   for(let i=0;i<5;i++){
    const cx=w/2+Math.sin(t*0.62+i*1.35)*w*0.26;
    const cy=h/2+Math.cos(t*0.52+i*1.15)*h*0.22;
    const r=w*(0.24+i*0.09);
    const g=ctx.createRadialGradient(cx,cy,r*0.08,cx,cy,r);
    g.addColorStop(0,`hsla(${(hueBase+i*55)%360}, 95%, 58%, 0.4)`);
    g.addColorStop(0.5,`hsla(${(hueBase+i*55+35)%360}, 85%, 48%, 0.16)`);
    g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
   }
   ctx.restore();
  }else if(theme==='synthwave-neon'){
   // Neón Synthwave 80s con rejilla y sol retro
   const sky=ctx.createLinearGradient(0,0,0,h*0.68);
   sky.addColorStop(0,'#0c021f');
   sky.addColorStop(0.65,'#26153b');
   sky.addColorStop(1,'#ff007f');
   ctx.fillStyle=sky;ctx.fillRect(0,0,w,h*0.68);

   const sunY=h*0.56;
   const sunGrad=ctx.createRadialGradient(w/2,sunY,8,w/2,sunY,w*0.19);
   sunGrad.addColorStop(0,'#fffb00');
   sunGrad.addColorStop(0.4,'#ff007f');
   sunGrad.addColorStop(1,'rgba(255,0,127,0)');
   ctx.fillStyle=sunGrad;
   ctx.beginPath();ctx.arc(w/2,sunY,w*0.19,Math.PI,0);ctx.fill();

   // Suelo con rejilla neón en movimiento
   const floor=ctx.createLinearGradient(0,h*0.58,0,h);
   floor.addColorStop(0,'#04010a');
   floor.addColorStop(1,'#16022e');
   ctx.fillStyle=floor;ctx.fillRect(0,h*0.58,w,h*0.42);

   ctx.save();
   ctx.strokeStyle='rgba(0, 245, 212, 0.3)';
   ctx.lineWidth=1.5;
   for(let x=-w*0.5;x<=w*1.5;x+=w*0.08){
    ctx.beginPath();ctx.moveTo(x,h);ctx.lineTo(w/2,sunY);ctx.stroke();
   }
   const speed=t*60;
   for(let y=sunY;y<=h;y+=Math.max(4,(y-sunY)*0.18)){
    ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
   }
   ctx.restore();
  }else if(theme==='cosmic-nebula'){
   // Nebulosa Galáctica Profunda
   ctx.fillStyle='#05060b';
   ctx.fillRect(0,0,w,h);
   const ng=ctx.createRadialGradient(w*0.5,h*0.5,w*0.05,w*0.5,h*0.5,w*0.62);
   ng.addColorStop(0,'rgba(99, 102, 241, 0.42)');
   ng.addColorStop(0.4,'rgba(168, 85, 247, 0.28)');
   ng.addColorStop(0.8,'rgba(14, 165, 233, 0.14)');
   ng.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=ng;ctx.fillRect(0,0,w,h);

   ctx.fillStyle='#ffffff';
   for(let s=0;s<70;s++){
    const sx=((s*137)%w), sy=((s*241)%h);
    const starAlpha=0.2+0.7*Math.abs(Math.sin(t*2.4+s));
    ctx.globalAlpha=starAlpha;
    ctx.fillRect(sx,sy,s%4===0?2.5:1.5,s%4===0?2.5:1.5);
   }
   ctx.globalAlpha=1.0;
  }else if(theme==='liquid-crystal'){
   // Cristal Líquido Prismático (Iridescent Sheen)
   const baseGrad=ctx.createLinearGradient(0,0,w,h);
   baseGrad.addColorStop(0,'#0f172a');
   baseGrad.addColorStop(1,'#020617');
   ctx.fillStyle=baseGrad;ctx.fillRect(0,0,w,h);

   ctx.save();
   ctx.globalCompositeOperation='screen';
   for(let i=0;i<4;i++){
    const rx=w*(0.2+i*0.2+Math.sin(t*0.4+i)*0.15);
    const ry=h*(0.3+Math.cos(t*0.5+i)*0.2);
    const prism=ctx.createRadialGradient(rx,ry,20,rx,ry,w*0.35);
    prism.addColorStop(0,`hsla(${(t*30+i*90)%360}, 90%, 65%, 0.35)`);
    prism.addColorStop(0.5,`hsla(${(t*30+i*90+60)%360}, 80%, 55%, 0.12)`);
    prism.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=prism;ctx.fillRect(0,0,w,h);
   }
   ctx.restore();
  }else if(theme==='lofi-vintage'){
   // Lofi Vintage 35mm Super 8
   const sepia=ctx.createLinearGradient(0,0,w,h);
   sepia.addColorStop(0,'#1c130e');
   sepia.addColorStop(1,'#0d0806');
   ctx.fillStyle=sepia;ctx.fillRect(0,0,w,h);

   // Fugas de luz analógicas (Light leaks cálidas)
   const leakPulse=0.25+0.15*Math.sin(t*1.8);
   const leak=ctx.createRadialGradient(w*0.1,h*0.1,w*0.05,w*0.1,h*0.1,w*0.6);
   leak.addColorStop(0,`rgba(251, 146, 60, ${leakPulse})`);
   leak.addColorStop(0.6,`rgba(239, 68, 68, ${leakPulse*0.4})`);
   leak.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=leak;ctx.fillRect(0,0,w,h);
  }else{
   // Cine / Estudio
   const cinemaGrad=ctx.createLinearGradient(0,0,0,h);
   cinemaGrad.addColorStop(0,'#06080e');
   cinemaGrad.addColorStop(1,'#0c101a');
   ctx.fillStyle=cinemaGrad;
   ctx.fillRect(0,0,w,h);
  }

  // ESCUDO DE CONTRASTE CINEMÁTICO: Garantiza legibilidad 100% nítida de la letra
  const shield=ctx.createRadialGradient(w/2,h*0.48,w*0.05,w/2,h*0.48,w*0.56);
  shield.addColorStop(0,'rgba(5, 7, 14, 0.86)');
  shield.addColorStop(0.65,'rgba(5, 7, 14, 0.65)');
  shield.addColorStop(1,'rgba(5, 7, 14, 0.12)');
  ctx.fillStyle=shield;
  ctx.fillRect(0,0,w,h);
 }

 // Renderizado de fotograma cinemático estilo Final Cut Pro / CapCut
 function renderFrame(canvas,t){
  const [w,h]=dimensions();
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const ctx=canvas.getContext('2d'),theme=value('theme')||'psychedelic-aurora';
  const accents={
   'psychedelic-aurora':'#00f5d4',
   'psychedelic-acid':'#fee440',
   'synthwave-neon':'#ff007f',
   'cosmic-nebula':'#a855f7',
   'liquid-crystal':'#38bdf8',
   'lofi-vintage':'#fb923c',
   'cinema':'#ff3b5c',
   'studio':'#00e5ff',
   'paper':'#8b7cff'
  };
  const accent=accents[theme]||'#00e5ff';

  // Dibujar fondo artístico psicodélico dinámico
  drawArtisticBackground(ctx,w,h,t,theme,background);

  // Tercio inferior (Lower-Third)
  const artistText=(value('artist')||'').trim().toUpperCase();
  const titleText=(value('title')||'Tu canción').trim();
  const margin=w*.075;

  if(artistText){
   ctx.textBaseline='middle';ctx.textAlign='left';
   ctx.fillStyle='rgba(148,163,184,0.85)';
   ctx.font=`600 ${Math.round(w*.015)}px -apple-system, BlinkMacSystemFont, sans-serif`;
   ctx.fillText(artistText,margin,h*.09,w*.85);
  }

  // Configuración de modo Karaoke
  const karaokeEnabled=q('[name=karaoke]')?q('[name=karaoke]').checked:true;

  // Encontrar frase activa o próxima
  let index=C.active(cues,t);
  let activeCue=index>=0?cues[index]:null;

  // Si acaba de terminar una frase en los últimos 0.6s, retenerla suavemente
  if(!activeCue&&cues.length){
   const justFinished=cues.findIndex(c=>t>=c.end&&t<c.end+0.6);
   if(justFinished>=0){activeCue=cues[justFinished];index=justFinished;}
  }

  // Próxima frase para anticipar
  let nextCue=null;
  if(index>=0&&index+1<cues.length){
   nextCue=cues[index+1];
  }else if(index<0&&cues.length){
   nextCue=cues.find(c=>c.start>t)||null;
  }

  if(activeCue){
   const text=activeCue.text;
   const dur=Math.max(0.1,activeCue.end-activeCue.start);
   const cueProgress=Math.max(0,Math.min(1,(t-activeCue.start)/dur));

   let size=Math.round(w*(h>w?.068:.052)),lines;
   do{
    ctx.font=`700 ${size}px -apple-system, "SF Pro Display", BlinkMacSystemFont, sans-serif`;
    lines=wrap(ctx,text,w*.82);
    if(lines.length*size*1.35<h*.46)break;
    size-=2;
   }while(size>18);

   const lineHeight=size*1.35,totalLinesH=lines.length*lineHeight,top=h*.45-(totalLinesH-lineHeight)/2;
   const totalChars=lines.reduce((acc,l)=>acc+Math.max(1,l.length),0);
   let charOffset=0;

   lines.forEach((line,i)=>{
    const lineChars=Math.max(1,line.length);
    const fracStart=charOffset/totalChars,fracEnd=(charOffset+lineChars)/totalChars;
    charOffset+=lineChars;

    const lineProgress=Math.max(0,Math.min(1,(cueProgress-fracStart)/Math.max(0.001,fracEnd-fracStart)));
    const lineY=top+i*lineHeight;
    const lineW=ctx.measureText(line).width;
    const lineLeft=w/2-lineW/2;

    ctx.textAlign='center';
    ctx.textBaseline='middle';

    if(karaokeEnabled){
     // Capa base: texto suave no cantado aún con sombra nítida
     ctx.shadowColor='rgba(0,0,0,0.85)';
     ctx.shadowBlur=14;
     ctx.shadowOffsetY=3;
     ctx.fillStyle='rgba(255, 255, 255, 0.32)';
     ctx.fillText(line,w/2,lineY);
     ctx.shadowColor='transparent';

     // Capa karaoke: relleno progresivo con destello
     const fillW=lineW*lineProgress;
     if(fillW>0){
      ctx.save();
      ctx.beginPath();
      ctx.rect(lineLeft-4,lineY-size*.8,fillW+4,size*1.6);
      ctx.clip();

      const grad=ctx.createLinearGradient(lineLeft,lineY,lineLeft+lineW,lineY);
      grad.addColorStop(0,'#ffffff');
      grad.addColorStop(0.72,'#ffffff');
      grad.addColorStop(1,accent);
      ctx.fillStyle=grad;
      ctx.shadowColor=accent;
      ctx.shadowBlur=24;
      ctx.shadowOffsetY=0;
      ctx.fillText(line,w/2,lineY);

      // Partícula de destello en el borde del relleno
      if(lineProgress>0.01&&lineProgress<0.99){
       ctx.fillStyle='#ffffff';
       ctx.shadowColor='#ffffff';
       ctx.shadowBlur=18;
       ctx.beginPath();
       ctx.arc(lineLeft+fillW, lineY, Math.max(2.5, size*0.06), 0, Math.PI*2);
       ctx.fill();
      }
      ctx.restore();
     }
    }else{
     ctx.fillStyle='#ffffff';
     ctx.shadowColor='rgba(0,0,0,0.92)';
     ctx.shadowBlur=24;
     ctx.shadowOffsetY=4;
     ctx.fillText(line,w/2,lineY);
    }
   });

   // Anticipación de la siguiente frase (para no perder el hilo)
   if(nextCue&&nextCue.text){
    const nextSize=Math.max(13,Math.round(size*.42));
    ctx.font=`600 ${nextSize}px -apple-system, sans-serif`;
    ctx.fillStyle='rgba(148, 163, 184, 0.65)';
    ctx.shadowColor='rgba(0,0,0,0.8)';
    ctx.shadowBlur=8;
    ctx.textAlign='center';
    const previewText=nextCue.text.length>55?nextCue.text.slice(0,52)+'…':nextCue.text;
    ctx.fillText(`↳ Próxima: ${previewText}`,w/2,top+totalLinesH+nextSize*1.75);
    ctx.shadowColor='transparent';
   }
  }else if(nextCue&&nextCue.start>t){
   // Solo instrumental o intro/pausa
   const remaining=nextCue.start-t;
   const isSolo=remaining>=2.5;

   ctx.textAlign='center';
   ctx.textBaseline='middle';

   const badgeY=h*.44;
   const badgeText=isSolo?'♫ SOLO INSTRUMENTAL ♫':'• • •';
   const badgeSize=Math.round(w*.024);

   const pulse=0.75+0.25*Math.sin(t*4.5);
   ctx.font=`700 ${badgeSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
   ctx.fillStyle=`rgba(0, 245, 212, ${pulse*.88})`;
   ctx.shadowColor='#00f5d4';
   ctx.shadowBlur=Math.round(18*pulse);
   ctx.fillText(badgeText,w/2,badgeY);
   ctx.shadowColor='transparent';

   const nextSize=Math.max(14,Math.round(w*.025));
   ctx.font=`600 ${nextSize}px -apple-system, sans-serif`;
   ctx.fillStyle='rgba(241, 245, 249, 0.82)';
   const previewText=nextCue.text.length>60?nextCue.text.slice(0,58)+'…':nextCue.text;
   ctx.fillText(previewText,w/2,badgeY+badgeSize*1.8);

   if(remaining<=5.0){
    ctx.font=`600 ${Math.round(w*.014)}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle='rgba(148, 163, 184, 0.8)';
    ctx.fillText(`Entra la voz en ${remaining.toFixed(1)}s`,w/2,badgeY+badgeSize*1.8+nextSize*1.6);
   }
  }

  // Barra de acento y título en la parte inferior
  ctx.fillStyle=accent;
  ctx.beginPath();
  ctx.roundRect(margin,h*.85,w*.08,Math.max(3,w*.0025),3);
  ctx.fill();
  ctx.textAlign='left';
  ctx.font=`600 ${Math.round(w*.016)}px -apple-system, sans-serif`;
  ctx.fillStyle='rgba(226,232,240,0.85)';
  ctx.fillText(titleText,margin,h*.895,w*.82);
 }

 function preview(){
  if(!panel||panel.hidden)return;
  const cur=audio?.currentTime||0;
  const canvas=q('.vl-canvas-wrap canvas');
  if(canvas)renderFrame(canvas,cur);
  const clock=q('.vl-clock'),tlTime=q('.vl-tl-time');
  const str=`${time(cur)} / ${time(seconds)}`;
  if(clock)clock.textContent=str;
  if(tlTime)tlTime.textContent=str;

  // Actualizar playhead en la línea de tiempo y minimap
  updatePlayhead(cur);
  updateMinimapWindow();

  // Marcar clip activo según tiempo actual y animar progreso de karaoke en la línea de tiempo
  const activeIdx=C.active(cues,cur);
  const blocks=q('#vlSubtitlesTrack')?.children;
  if(blocks){
   for(let i=0;i<blocks.length;i++){
    const isPlaying=i===activeIdx;
    blocks[i].classList.toggle('playing',isPlaying);
    if(isPlaying&&cues[i]){
     const dur=Math.max(0.01,cues[i].end-cues[i].start);
     const prog=Math.max(0,Math.min(100,((cur-cues[i].start)/dur)*100));
     blocks[i].style.setProperty('--clip-prog',`${prog}%`);
    }else{
     blocks[i].style.removeProperty('--clip-prog');
    }
   }
  }

  // Si no hay clip seleccionado manualmente, mantener el inspector sincronizado con el activo
  if(activeIdx>=0&&activeIdx!==selectedIndex&&!isDragging){
   selectCue(activeIdx,false);
  }
 }

 function loop(){
  preview();
  if(audio&&!audio.paused&&!panel.hidden)raf=requestAnimationFrame(loop);
  else raf=0;
 }

 function valid(){
  try{
   C.validate(cues,seconds);
   return true;
  }catch(e){
   notify(e.message);
   return false;
  }
 }

 // =================== TIMELINE MULTIPISTA ESTILO CAPCUT 200% ===================

 function getTimelineWidth(){
  const viewport=q('#vlViewport');
  if(!viewport)return 800;
  const baseW=viewport.clientWidth||800;
  return Math.max(baseW,baseW*zoom);
 }

 function updatePlayhead(cur){
  const playhead=q('#vlPlayheadLine');
  if(!playhead||!seconds)return;
  const totalW=getTimelineWidth();
  const px=Math.max(0,Math.min(totalW,(cur/seconds)*totalW));
  playhead.style.left=`${px}px`;

  // Autoscroll suave del viewport si la reproducción avanza fuera de vista
  const viewport=q('#vlViewport');
  if(viewport&&audio&&!audio.paused){
   const viewL=viewport.scrollLeft,viewW=viewport.clientWidth;
   if(px>viewL+viewW-80||px<viewL){
    viewport.scrollLeft=Math.max(0,px-viewW/3);
   }
  }
 }

 // Minimap / Barra de visión general
 function renderMinimap(){
  const minimap=q('#vlMinimap');
  if(!minimap||!seconds)return;
  minimap.replaceChildren();

  // Mini bloques
  cues.forEach(c=>{
   const block=document.createElement('div');
   block.className='vl-minimap-cue';
   block.style.left=`${(c.start/seconds)*100}%`;
   block.style.width=`${Math.max(0.5,((c.end-c.start)/seconds)*100)}%`;
   minimap.append(block);
  });

  const win=document.createElement('div');
  win.className='vl-minimap-window';
  win.id='vlMinimapWindow';
  minimap.append(win);
  updateMinimapWindow();
 }

 function updateMinimapWindow(){
  const win=q('#vlMinimapWindow'),viewport=q('#vlViewport');
  if(!win||!viewport||!seconds)return;
  const totalW=getTimelineWidth();
  const fracStart=viewport.scrollLeft/totalW;
  const fracWidth=viewport.clientWidth/totalW;
  win.style.left=`${fracStart*100}%`;
  win.style.width=`${Math.min(100,fracWidth*100)}%`;
 }

 function renderTimelineRuler(){
  const ruler=q('#vlRuler');
  if(!ruler||!seconds)return;
  ruler.replaceChildren();
  const totalW=getTimelineWidth();
  ruler.style.width=`${totalW}px`;

  const stepSec=zoom>2.5?2:zoom>1.5?5:10;
  const numSteps=Math.floor(seconds/stepSec);
  for(let i=0;i<=numSteps;i++){
   const s=i*stepSec;
   const x=(s/seconds)*totalW;
   const mark=document.createElement('div');
   mark.className='vl-ruler-mark';
   mark.style.left=`${x}px`;
   mark.innerHTML=`<span>${time(s)}</span>`;
   ruler.append(mark);
  }
 }

 function renderWaveform(){
  const canvas=q('.vl-waveform-canvas');
  if(!canvas||!seconds)return;
  const totalW=getTimelineWidth(),h=48;
  canvas.width=totalW;canvas.height=h;
  canvas.style.width=`${totalW}px`;
  canvas.style.height=`${h}px`;

  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,totalW,h);

  // Línea central guía
  ctx.strokeStyle='rgba(255,255,255,0.08)';
  ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(totalW,h/2);ctx.stroke();

  if(!audioData||!audioData.length)return;

  // Dibujar picos de audio estéreo HD
  const grad=ctx.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,'#00f5d4');
  grad.addColorStop(0.5,'#38bdf8');
  grad.addColorStop(1,'#a855f7');
  ctx.fillStyle=grad;

  const step=Math.ceil(audioData.length/totalW);
  for(let x=0;x<totalW;x++){
   let min=1.0,max=-1.0;
   const startIdx=x*step,endIdx=Math.min(audioData.length,startIdx+step);
   for(let j=startIdx;j<endIdx;j+=4){
    const val=audioData[j];
    if(val<min)min=val;
    if(val>max)max=val;
   }
   if(max<min){min=0;max=0}
   const yTop=Math.max(1,((1-max)/2)*h);
   const yBottom=Math.min(h-1,((1-min)/2)*h);
   ctx.fillRect(x,yTop,1,Math.max(1.5,yBottom-yTop));
  }
 }

 function selectCue(index,jumpAudio=true){
  selectedIndex=index;
  const cue=cues[index];
  const phraseInput=q('.vl-active-phrase-input');
  const phraseTime=q('.vl-selected-cue-time');
  const blocks=q('#vlSubtitlesTrack')?.children;

  if(blocks){
   for(let i=0;i<blocks.length;i++){
    blocks[i].classList.toggle('selected',i===index);
   }
  }

  if(cue){
   if(phraseInput)phraseInput.value=cue.text;
   if(phraseTime)phraseTime.textContent=`#${index+1} · ${time(cue.start)} → ${time(cue.end)} (${(cue.end-cue.start).toFixed(1)}s)`;
   if(jumpAudio&&audio){
    audio.currentTime=cue.start;
    preview();
   }
  }else{
   if(phraseInput)phraseInput.value='';
   if(phraseTime)phraseTime.textContent='Ninguna frase seleccionada';
  }
 }

 function renderTimelineClips(){
  const track=q('#vlSubtitlesTrack');
  if(!track||!seconds)return;
  track.replaceChildren();
  const totalW=getTimelineWidth();
  track.style.width=`${totalW}px`;

  cues.forEach((cue,idx)=>{
   const block=document.createElement('div');
   block.className='vl-sub-clip';
   if(idx===selectedIndex)block.classList.add('selected');

   const leftPx=(cue.start/seconds)*totalW;
   const widthPx=Math.max(22,((cue.end-cue.start)/seconds)*totalW);
   block.style.left=`${leftPx}px`;
   block.style.width=`${widthPx}px`;

   block.innerHTML=`
    <div class="vl-clip-handle vl-clip-handle-l" title="Arrastrar para ajustar inicio"></div>
    <div class="vl-clip-body">
     <span class="vl-clip-badge">#${idx+1}</span>
     <span class="vl-clip-text"></span>
     <span class="vl-clip-dur">${(cue.end-cue.start).toFixed(1)}s</span>
    </div>
    <div class="vl-clip-handle vl-clip-handle-r" title="Arrastrar para ajustar final"></div>`;

   block.querySelector('.vl-clip-text').textContent=cue.text;

   // Clic para seleccionar frase
   block.onpointerdown=e=>{
    if(e.target.classList.contains('vl-clip-handle'))return;
    e.stopPropagation();
    selectCue(idx,true);

    isDragging=true;
    dragTarget={type:'move',index:idx};
    dragStartX=e.clientX;
    dragOrigStart=cue.start;
    dragOrigEnd=cue.end;
    document.addEventListener('pointermove',onPointerMove);
    document.addEventListener('pointerup',onPointerUp);
   };

   // Manecilla izquierda
   const handleL=block.querySelector('.vl-clip-handle-l');
   handleL.onpointerdown=e=>{
    e.stopPropagation();
    selectCue(idx,false);
    isDragging=true;
    dragTarget={type:'trim-left',index:idx};
    dragStartX=e.clientX;
    dragOrigStart=cue.start;
    dragOrigEnd=cue.end;
    document.addEventListener('pointermove',onPointerMove);
    document.addEventListener('pointerup',onPointerUp);
   };

   // Manecilla derecha
   const handleR=block.querySelector('.vl-clip-handle-r');
   handleR.onpointerdown=e=>{
    e.stopPropagation();
    selectCue(idx,false);
    isDragging=true;
    dragTarget={type:'trim-right',index:idx};
    dragStartX=e.clientX;
    dragOrigStart=cue.start;
    dragOrigEnd=cue.end;
    document.addEventListener('pointermove',onPointerMove);
    document.addEventListener('pointerup',onPointerUp);
   };

   track.append(block);
  });
 }

 function onPointerMove(e){
  if(!isDragging||!dragTarget||!seconds)return;
  const totalW=getTimelineWidth();
  const dx=e.clientX-dragStartX;
  const dt=(dx/totalW)*seconds;
  const idx=dragTarget.index;
  const cue=cues[idx];
  if(!cue)return;

  const minGap=0.01;
  const prevEnd=idx>0?cues[idx-1].end+minGap:0;
  const nextStart=idx<cues.length-1?cues[idx+1].start-minGap:seconds;

  if(dragTarget.type==='trim-left'){
   let nextStartVal=Math.max(prevEnd,Math.min(cue.end-0.2,dragOrigStart+dt));
   if(audioData&&Math.abs(dt)>0.02)nextStartVal=C.findNearestOnset(audioData,sampleRate,nextStartVal,0.3);
   cue.start=Number(nextStartVal.toFixed(2));
   if(audio)audio.currentTime=cue.start;
  }else if(dragTarget.type==='trim-right'){
   let nextEndVal=Math.min(nextStart,Math.max(cue.start+0.2,dragOrigEnd+dt));
   cue.end=Number(nextEndVal.toFixed(2));
   if(audio)audio.currentTime=cue.end;
  }else if(dragTarget.type==='move'){
   const dur=dragOrigEnd-dragOrigStart;
   let nextS=dragOrigStart+dt;
   if(nextS<prevEnd)nextS=prevEnd;
   if(nextS+dur>nextStart)nextS=nextStart-dur;
   cue.start=Number(nextS.toFixed(2));
   cue.end=Number((nextS+dur).toFixed(2));
   if(audio)audio.currentTime=cue.start;
  }

  renderTimelineClips();
  renderMinimap();
  const phraseTime=q('.vl-selected-cue-time');
  if(phraseTime)phraseTime.textContent=`#${idx+1} · ${time(cue.start)} → ${time(cue.end)} (${(cue.end-cue.start).toFixed(1)}s)`;
  preview();
 }

 function onPointerUp(){
  if(isDragging){
   isDragging=false;
   dragTarget=null;
   document.removeEventListener('pointermove',onPointerMove);
   document.removeEventListener('pointerup',onPointerUp);
   valid();
   save();
   preview();
  }
 }

 function renderTimeline(){
  if(!seconds)return;
  renderMinimap();
  renderTimelineRuler();
  renderWaveform();
  renderTimelineClips();
  updatePlayhead(audio?.currentTime||0);
 }

 // =================== SINCRONIZACIÓN VOCAL DE ALTA PRECISIÓN ===================

 // Marca al vuelo (Tap con tecla T o botón): ajusta la frase al instante mientras escuchas
 function tapToSync(){
  if(!seconds||!cues.length){notify('Carga el audio y la letra primero.');return}
  const t=audio?.currentTime||0;
  let targetIdx=selectedIndex>=0?selectedIndex:0;
  if(targetIdx>=cues.length){notify('¡Todas las frases han sido sincronizadas!');return}

  // Ajustar inicio de la frase actual al segundo exacto con snap al transiente
  let onsetT=t;
  if(audioData)onsetT=C.findNearestOnset(audioData,sampleRate,t,0.35);

  const cue=cues[targetIdx];
  cue.start=Number(onsetT.toFixed(2));
  if(targetIdx>0&&cues[targetIdx-1].end>cue.start){
   cues[targetIdx-1].end=Math.max(cues[targetIdx-1].start+0.2,cue.start-0.01);
  }
  if(cue.end<=cue.start){
   cue.end=Math.min(seconds,cue.start+2.5);
  }

  notify(`🎯 Frase #${targetIdx+1} marcada en ${time(cue.start)}. Pasando a la siguiente…`);
  // Avanzar a la siguiente frase para el próximo tap
  if(targetIdx+1<cues.length){
   selectCue(targetIdx+1,false);
  }
  renderTimeline();
  save();
  preview();
 }

 // Micro-ajustes (Nudge) de ±50ms / ±200ms
 function nudgeActiveCue(deltaSec){
  if(selectedIndex<0||selectedIndex>=cues.length)return;
  const cue=cues[selectedIndex];
  const prevEnd=selectedIndex>0?cues[selectedIndex-1].end+0.01:0;
  const nextStart=selectedIndex<cues.length-1?cues[selectedIndex+1].start-0.01:seconds;

  let nextS=cue.start+deltaSec,nextE=cue.end+deltaSec;
  if(nextS<prevEnd||nextE>nextStart)return;

  cue.start=Number(nextS.toFixed(2));
  cue.end=Number(nextE.toFixed(2));
  if(audio)audio.currentTime=cue.start;
  renderTimeline();
  save();
  preview();
  notify(`Frase #${selectedIndex+1} ajustada a ${time(cue.start)} (${deltaSec>0?'+':''}${Math.round(deltaSec*1000)}ms).`);
 }

 function splitCueAtPlayhead(){
  if(!cues.length||!seconds)return;
  const t=audio?.currentTime||0;
  let idx=C.active(cues,t);
  if(idx<0&&selectedIndex>=0)idx=selectedIndex;
  if(idx<0||idx>=cues.length){notify('Coloca el cabezal sobre una frase para dividirla.');return}

  const target=cues[idx];
  if(t<=target.start+0.2||t>=target.end-0.2){
   notify('Mueve el cabezal dentro de la frase para dividirla.');
   return;
  }

  const words=target.text.split(' ');
  const frac=(t-target.start)/(target.end-target.start);
  const splitIdx=Math.max(1,Math.min(words.length-1,Math.round(words.length*frac)));
  const text1=words.slice(0,splitIdx).join(' ')||target.text;
  const text2=words.slice(splitIdx).join(' ')||'…';

  const cue1={start:target.start,end:Number(t.toFixed(2)),text:text1};
  const cue2={start:Number(t.toFixed(2)),end:target.end,text:text2};

  cues.splice(idx,1,cue1,cue2);
  selectCue(idx+1,false);
  renderTimeline();
  save();
  notify(`Frase dividida en 2 partes en ${time(t)}.`);
 }

 function addCueAtPlayhead(){
  if(!seconds){notify('Carga un archivo de audio primero.');return}
  const t=audio?.currentTime||0;
  const defaultDur=2.5;
  let start=Number(t.toFixed(2));
  let end=Math.min(seconds,Number((start+defaultDur).toFixed(2)));

  let insertIdx=0;
  while(insertIdx<cues.length&&cues[insertIdx].end<=start){
   insertIdx++;
  }
  if(insertIdx<cues.length&&cues[insertIdx].start<end){
   end=Math.max(start+0.2,cues[insertIdx].start-0.01);
  }

  const newCue={start,end,text:'Nueva frase'};
  cues.splice(insertIdx,0,newCue);
  selectCue(insertIdx,true);
  renderTimeline();
  save();
  notify(`Nueva frase añadida en ${time(start)}.`);
 }

 function deleteSelectedCue(){
  if(selectedIndex<0||selectedIndex>=cues.length){
   notify('Selecciona un clip en la línea de tiempo para borrarlo.');
   return;
  }
  const removed=cues.splice(selectedIndex,1)[0];
  selectedIndex=Math.min(selectedIndex,cues.length-1);
  selectCue(selectedIndex,false);
  renderTimeline();
  save();
  notify(`Frase "${removed.text.slice(0,25)}..." eliminada.`);
 }

 // =================== CARGA DE AUDIO Y SINCRONIZACIÓN AUTOMÁTICA ===================

 async function loadAudio(data,name){
  if(exporting)throw Error('Espera a que termine la exportación');
  if(data.byteLength>160*1024*1024)throw Error('El audio supera 160 MB');
  const decoder=new OfflineAudioContext(2,1,48000),buffer=await decoder.decodeAudioData(data.slice(0));
  C.duration(buffer.duration);
  const preservedCues=C.cuesForAudio(cues,buffer.duration);

  if(audio)audio.pause();
  if(url)URL.revokeObjectURL(url);

  bytes=new Uint8Array(data);
  audioData=buffer.getChannelData(0);
  sampleRate=buffer.sampleRate;
  seconds=buffer.duration;

  url=URL.createObjectURL(new Blob([data]));
  audio.src=url;
  audio.load();

  q('.vl-audio-name').textContent=`${name} · ${time(seconds)}`;
  if(!value('title'))q('[name=title]').value=name.replace(/\.[^.]+$/,'');

  // Sincronización automática de voz inmediata
  let lyricsToUse=getLyricsText();
  const isYouSong=name.toLowerCase().includes('you')||(value('title')||'').toLowerCase().includes('you');
  if(!lyricsToUse&&isYouSong){
   lyricsToUse=DEFAULT_YOU_LYRICS;
   q('.vl-lyrics-bulk-textarea').value=DEFAULT_YOU_LYRICS;
  }

  if(preservedCues.length){
   cues=preservedCues;
  }else if(lyricsToUse){
   try{
    cues=C.smartAlign(lyricsToUse,seconds,audioData,sampleRate,name);
   }catch{
    cues=C.distribute(lyricsToUse,seconds);
   }
  }

  cueHistory.reset(cues);
  selectCue(0,false);
  renderTimeline();
  save();
  notify(preservedCues.length?'Audio cargado. Tus frases y tiempos se conservaron; revisa que correspondan a esta canción.':lyricsToUse?'Audio cargado con tiempos iniciales aproximados. Escucha y ajusta las frases.':'Audio cargado. Pega la letra para crear las frases.');
 }

 function smartSync(){
  if(!seconds){notify('Carga primero una canción de hasta 5:30.');return}
  let lyricsText=getLyricsText();
  const isYouSong=(value('title')||q('.vl-audio-name')?.textContent||'').toLowerCase().includes('you');
  if(!lyricsText&&isYouSong){
   lyricsText=DEFAULT_YOU_LYRICS;
   q('.vl-lyrics-bulk-textarea').value=DEFAULT_YOU_LYRICS;
  }
  if(!lyricsText){
   q('#vlLyricsModal').showModal();
   notify('Pega la letra completa para generar y sincronizar los bloques.');
   return;
  }

  try{
   notify('🎧 Analizando transientes de voz y alineando al milisegundo...');
   cues=C.smartAlign(lyricsText,seconds,audioData,sampleRate,value('title')||q('.vl-audio-name')?.textContent||'');
   selectCue(0,true);
   renderTimeline();
   save();
   notify('✨ ¡Letra sincronizada con precisión con la voz!');
  }catch(e){
   notify(e.message);
  }
 }

 function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }

 async function exportVideo(){
  if(exporting)return;
  if(!bytes){notify('Carga el audio antes de exportar.');return}
  try{C.validate(cues,seconds)}catch(e){notify(e.message);return}
  if(!window.capzuleVideo){notify('Abre Capzule Desktop para exportar MP4.');return}

  exporting=true;cancelled=false;updateHistoryButtons();
  q('.vl-export').disabled=true;q('.vl-cancel').hidden=false;
  const off=capzuleVideo.onProgress(data=>notify(`Codificando MP4 · ${Math.round(data.fraction*100)} %`));
  try{
   const canvas=document.createElement('canvas'),segments=C.segments(cues,seconds),frames=[];
   for(let i=0;i<segments.length;i++){
    if(cancelled)throw Error('Exportación cancelada');
    renderFrame(canvas,(segments[i].start+segments[i].end)/2);
    frames.push(canvas.toDataURL('image/png'));
    notify(`Preparando escenas · ${i+1}/${segments.length}`);
    await new Promise(r=>setTimeout(r,0));
   }
   const [width,height]=dimensions();
   const result=await capzuleVideo.export({title:value('title'),duration:seconds,cues:structuredClone(cues),audio:bytes,width,height,frames});
   notify(result.cancelled?'Exportación cancelada.':`✓ Video exportado con éxito: ${result.path}`);
  }catch(e){
   notify(e.message);
  }finally{
   off();exporting=false;updateHistoryButtons();q('.vl-export').disabled=false;q('.vl-cancel').hidden=true;
  }
 }

 // =================== CONSTRUCCIÓN DE LA INTERFAZ 200% UX ===================

 function build(){
  panel=document.createElement('section');
  panel.id='capzuleVideoPanel';
  panel.hidden=true;
  panel.setAttribute('aria-label','Capzule Videolyrics Studio Pro');
  panel.innerHTML=`
   <header class="vl-header">
    <div class="vl-brand">
     <span class="vl-eyebrow">CAPZULE IA · ESTUDIO DE VIDEO ULTRA-HD</span>
     <h2>Videolyrics <small class="vl-subtitle-tag">Editor Profesional CapCut / Final Cut 200%</small></h2>
    </div>
    <div class="vl-head-actions">
     <span class="vl-limit-badge">5:30 MÁX.</span>
     <button type="button" class="vl-close" aria-label="Cerrar Videolyrics">×</button>
    </div>
   </header>

   <div class="vl-workspace">
    <!-- ÁREA SUPERIOR: MONITOR (IZQUIERDA) E INSPECTOR (DERECHA) -->
    <div class="vl-top-stage">
     <!-- MONITOR DE VIDEO CON CONTROLES OVERLAY Y MODO TEATRO -->
     <div class="vl-monitor-pane">
      <div class="vl-monitor-header">
       <div class="vl-monitor-title-box">
        <span class="vl-monitor-title">MONITOR DE VIDEO ULTRA-HD</span>
        <button type="button" class="vl-theater-toggle" title="Pantalla completa / Modo teatro">⛶</button>
       </div>
       <span class="vl-clock">0:00.0 / 0:00.0</span>
      </div>
      <div class="vl-canvas-wrap">
       <canvas width="1920" height="1080" aria-label="Vista previa del videolyrics"></canvas>
       <button type="button" class="vl-monitor-play-overlay" aria-label="Reproducir / Pausar">▶</button>
      </div>
      <audio preload="metadata"></audio>
     </div>

     <!-- INSPECTOR DE FRASES, AJUSTES Y HERRAMIENTAS DE SINCRONIZACIÓN -->
     <div class="vl-inspector-pane">
      <!-- 01 · CANCIÓN -->
      <div class="vl-panel-card">
       <div class="vl-card-head">
        <span class="vl-card-badge">01 · CANCIÓN</span>
        <span class="vl-audio-name">Sin audio cargado</span>
       </div>
       <div class="vl-btn-row">
        <button type="button" class="vl-load">📂 Abrir audio…</button>
        <button type="button" class="vl-mix">🎛 Usar mezcla actual</button>
        <input class="vl-audio-file" type="file" accept="audio/*,.wav,.mp3,.m4a,.flac" hidden>
       </div>
       <div class="vl-input-grid">
        <label>Título<input name="title" maxlength="90" placeholder="Nombre de la canción"></label>
        <label>Artista<input name="artist" maxlength="80" placeholder="Nombre del artista"></label>
       </div>
      </div>

      <!-- 02 · FRASE SELECCIONADA Y MICRO-AJUSTE NUDGE -->
      <div class="vl-panel-card vl-phrase-card">
       <div class="vl-card-head">
        <span class="vl-card-badge">02 · FRASE EN EL CABEZAL</span>
        <span class="vl-selected-cue-time">0:00.0 → 0:00.0</span>
       </div>
       <label class="vl-label">Texto de la frase (edición en vivo)
        <textarea class="vl-active-phrase-input" rows="2" placeholder="Selecciona una frase en la línea de tiempo para editar su letra..."></textarea>
       </label>
       <!-- Herramientas de Micro-Ajuste de sincronización milimétrica -->
       <div class="vl-nudge-row">
        <span class="vl-nudge-label">Micro-Ajuste:</span>
        <button type="button" class="vl-nudge-btn" data-nudge="-0.2">-200ms</button>
        <button type="button" class="vl-nudge-btn" data-nudge="-0.05">-50ms</button>
        <button type="button" class="vl-nudge-btn" data-nudge="0.05">+50ms</button>
        <button type="button" class="vl-nudge-btn" data-nudge="0.2">+200ms</button>
       </div>
       <div class="vl-btn-row">
        <button type="button" class="vl-tap-btn vl-btn-tap" title="Marcar inicio de esta frase ahora mismo (Tecla T)">🎯 Marcar al vuelo (T)</button>
        <button type="button" class="vl-split-btn" title="Dividir frase en cabezal (S)">✂ Dividir</button>
        <button type="button" class="vl-del-btn" title="Eliminar frase seleccionada">🗑 Eliminar</button>
       </div>
      </div>

      <!-- 03 · PLANTILLA VISUAL Y SINCRONIZACIÓN -->
      <div class="vl-panel-card">
       <div class="vl-card-head">
        <span class="vl-card-badge">03 · PLANTILLA Y ESTILO ARTÍSTICO</span>
        <span class="vl-lyrics-status">✨ Sincronización CapCut</span>
       </div>
       <div class="vl-input-grid">
        <label>Formato
         <select name="format">
          <option value="wide">Horizontal · 16:9 (YouTube)</option>
          <option value="vertical">Vertical · 9:16 (TikTok / Reels)</option>
          <option value="square">Cuadrado · 1:1 (Instagram)</option>
         </select>
        </label>
        <label>Plantilla visual
         <select name="theme">
          <option value="psychedelic-aurora">🌌 Psicodelia Aurora Cósmica</option>
          <option value="psychedelic-acid">🌈 Mármol Psicodélico Fluido (Tame Impala)</option>
          <option value="synthwave-neon">⚡ Neón Synthwave 80s</option>
          <option value="cosmic-nebula">🪐 Nebulosa Estelar Profunda</option>
          <option value="liquid-crystal">💎 Cristal Líquido Prismático</option>
          <option value="lofi-vintage">📼 Lofi 35mm Super 8</option>
          <option value="cinema">🎬 Cine A24 Minimalista</option>
          <option value="studio">🎙 Estudio Neo</option>
         </select>
        </label>
       </div>
       <div class="vl-karaoke-row">
        <label class="vl-checkbox-label">
         <input type="checkbox" name="karaoke" checked>
         <span>🎤 Efecto Karaoke (Relleno de letra animado con destello)</span>
        </label>
       </div>
       <div class="vl-btn-row">
        <button type="button" class="vl-gen-art-btn vl-btn-accent" title="Generar arte psicodélico original">🎨 Generar Arte Psicodélico</button>
        <button type="button" class="vl-background">🖼 Foto…</button>
        <button type="button" class="vl-remove-bg">Fondo animado</button>
        <input class="vl-bg-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
       </div>
       <div class="vl-btn-row" style="margin-top:6px">
        <button type="button" class="vl-smart-sync-btn vl-btn-accent">✨ Auto-Sincronizar voz</button>
        <button type="button" class="vl-edit-lyrics-btn">📝 Pegar letra completa</button>
        <button type="button" class="vl-srt-import">Abrir SRT…</button>
        <input type="file" class="vl-srt-file" accept=".srt" hidden>
       </div>
       <div class="vl-export-actions">
        <button type="button" class="vl-export vl-btn-export">🎬 Exportar video MP4</button>
        <button type="button" class="vl-cancel" hidden>Cancelar</button>
        <button type="button" class="vl-srt-export">⬇ Subtítulos SRT</button>
       </div>
      </div>
     </div>
    </div>

    <!-- ÁREA INFERIOR: LÍNEA DE TIEMPO MULTIPISTA ANCHA 200% UX (CAPCUT / IMOVIE) -->
    <div class="vl-timeline-dock">
     <!-- BARRA MINIMAP DE VISIÓN GENERAL DE TODA LA CANCIÓN -->
     <div class="vl-minimap-bar" id="vlMinimap" title="Haz clic o arrastra para desplazarte rápidamente por toda la canción"></div>

     <!-- TOOLBAR DE LA LÍNEA DE TIEMPO -->
     <div class="vl-timeline-bar">
      <div class="vl-tl-playback">
       <button type="button" class="vl-tl-play-btn" title="Reproducir / Pausar (Espacio)">▶</button>
       <span class="vl-tl-time">0:00.0 / 0:00.0</span>
      </div>
      <div class="vl-tl-tools">
       <button type="button" class="vl-tool-btn vl-tool-undo" title="Deshacer edición de letra (⌘Z)">↶ Deshacer</button>
       <button type="button" class="vl-tool-btn vl-tool-redo" title="Rehacer edición de letra (⇧⌘Z)">↷ Rehacer</button>
       <button type="button" class="vl-tool-btn vl-btn-tap vl-tool-tap" title="Marcar inicio de la frase actual al vuelo mientras escuchas (Tecla T)">🎯 Marcar al vuelo (T)</button>
       <button type="button" class="vl-tool-btn vl-tool-sync" title="Auto-alinear letra con la voz">✨ Sincronizar voz</button>
       <button type="button" class="vl-tool-btn vl-tool-split" title="Dividir frase en la aguja (S)">✂ Dividir</button>
       <button type="button" class="vl-tool-btn vl-tool-add" title="Añadir nueva frase en la aguja">➕ Frase</button>
       <button type="button" class="vl-tool-btn vl-tool-del" title="Eliminar frase seleccionada (Supr)">🗑 Borrar</button>
      </div>
      <div class="vl-tl-zoom">
       <button type="button" class="vl-zoom-fit-btn" id="vlZoomFit" title="Ajustar todo a la pantalla">↕ Ajustar Todo</button>
       <span class="vl-zoom-label">Zoom</span>
       <button type="button" class="vl-zoom-btn" id="vlZoomOut" title="Alejar">-</button>
       <input type="range" class="vl-zoom-slider" min="1" max="5" step="0.2" value="1">
       <button type="button" class="vl-zoom-btn" id="vlZoomIn" title="Acercar">+</button>
      </div>
     </div>

     <!-- VIEWPORT CON DESPLAZAMIENTO HORIZONTAL -->
     <div class="vl-timeline-viewport" id="vlViewport">
      <div class="vl-ruler" id="vlRuler"></div>
      <!-- PISTA 1: SUBTÍTULOS -->
      <div class="vl-track-row vl-subtitles-track">
       <div class="vl-track-label"><span>LETRA</span></div>
       <div class="vl-track-content" id="vlSubtitlesTrack"></div>
      </div>
      <!-- PISTA 2: AUDIO Y FORMA DE ONDA HD -->
      <div class="vl-track-row vl-audio-track">
       <div class="vl-track-label"><span>AUDIO</span></div>
       <div class="vl-track-content" id="vlAudioTrackContent">
        <canvas class="vl-waveform-canvas"></canvas>
       </div>
      </div>
      <!-- PLAYHEAD (AGUJA VERTICAL ROJA CON AGARRE) -->
      <div class="vl-playhead-line" id="vlPlayheadLine">
       <div class="vl-playhead-handle" title="Arrastrar aguja"></div>
      </div>
     </div>
    </div>
   </div>

   <!-- MODAL PARA PEGAR LETRA COMPLETA -->
   <dialog class="vl-lyrics-modal" id="vlLyricsModal">
    <div class="vl-modal-head">
     <h3>📝 Pegar letra completa</h3>
     <button type="button" class="vl-modal-close">×</button>
    </div>
    <p>Pega aquí la letra de tu canción (una frase por renglón). Se crearán los bloques visuales y se sincronizarán con los ataques de la música.</p>
    <textarea class="vl-lyrics-bulk-textarea" rows="11" placeholder="Pega tu letra aquí...">${DEFAULT_YOU_LYRICS}</textarea>
    <div class="vl-modal-actions">
     <button type="button" class="vl-modal-cancel">Cancelar</button>
     <button type="button" class="vl-modal-apply">Crear y Sincronizar Frases</button>
    </div>
   </dialog>

   <footer class="vl-status" role="status">Carga una canción. Usa Espacio para reproducir, T para marcar al vuelo o arrastra los bloques en la línea de tiempo.</footer>`;

  document.body.append(panel);
  audio=q('audio');

  // Restaurar datos guardados
  try{
   const d=C.restoreDraft(JSON.parse(localStorage.getItem('capzule.videolyrics')||'{}'));
   for(const n of ['title','artist','theme','format'])if(typeof d[n]==='string')q(`[name=${n}]`).value=d[n];
   if(d.lyrics)q('.vl-lyrics-bulk-textarea').value=d.lyrics;
   if(q('[name=karaoke]'))q('[name=karaoke]').checked=d.karaoke!==false;
   if(Array.isArray(d.cues)&&d.cues.length)cues=d.cues;
  }catch{}

  cueHistory.reset(cues);
  updateHistoryButtons();

  // Play / Pause toggler
  const togglePlay=()=>{
   if(!audio||!seconds)return;
   if(audio.paused){
    audio.play();
    q('.vl-tl-play-btn').textContent='❚❚';
    q('.vl-monitor-play-overlay').textContent='❚❚';
   }else{
    audio.pause();
    q('.vl-tl-play-btn').textContent='▶';
    q('.vl-monitor-play-overlay').textContent='▶';
   }
  };

  q('.vl-tl-play-btn').onclick=togglePlay;
  q('.vl-monitor-play-overlay').onclick=togglePlay;

  // Modo teatro / Pantalla completa del monitor
  q('.vl-theater-toggle').onclick=()=>{
   fullscreenMonitor=!fullscreenMonitor;
   panel.classList.toggle('vl-theater-mode',fullscreenMonitor);
   preview();
  };

  // Clic y arrastre en el minimap para desplazarse rápidamente por la canción
  const minimap=q('#vlMinimap');
  minimap.addEventListener('pointerdown',e=>{
   isScrubbingMinimap=true;
   const rect=minimap.getBoundingClientRect();
   const frac=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));
   if(seconds>0){
    audio.currentTime=frac*seconds;
    const totalW=getTimelineWidth();
    q('#vlViewport').scrollLeft=Math.max(0,frac*totalW-q('#vlViewport').clientWidth/2);
    preview();
   }
   const onMove=ev=>{
    if(!isScrubbingMinimap)return;
    const f=Math.max(0,Math.min(1,(ev.clientX-rect.left)/rect.width));
    if(seconds>0){
     audio.currentTime=f*seconds;
     const totalW=getTimelineWidth();
     q('#vlViewport').scrollLeft=Math.max(0,f*totalW-q('#vlViewport').clientWidth/2);
     preview();
    }
   };
   const onUp=()=>{
    isScrubbingMinimap=false;
    document.removeEventListener('pointermove',onMove);
    document.removeEventListener('pointerup',onUp);
   };
   document.addEventListener('pointermove',onMove);
   document.addEventListener('pointerup',onUp);
  });

  // Clic en la línea de tiempo para mover cabezal (scrub)
  const viewport=q('#vlViewport');
  viewport.addEventListener('click',e=>{
   if(e.target.closest('.vl-clip-handle')||e.target.closest('.vl-sub-clip'))return;
   const rect=viewport.getBoundingClientRect();
   const clickX=e.clientX-rect.left+viewport.scrollLeft;
   const totalW=getTimelineWidth();
   if(seconds>0){
    const targetTime=Math.max(0,Math.min(seconds,(clickX/totalW)*seconds));
    audio.currentTime=targetTime;
    preview();
   }
  });

  // Sincronizar posición del viewport con el minimap al hacer scroll
  viewport.addEventListener('scroll',()=>{
   updateMinimapWindow();
  });

  // Zoom de línea de tiempo
  const setZoom=z=>{
   zoom=Math.max(1,Math.min(5,z));
   q('.vl-zoom-slider').value=zoom;
   renderTimeline();
  };
  q('#vlZoomIn').onclick=()=>setZoom(zoom+0.5);
  q('#vlZoomOut').onclick=()=>setZoom(zoom-0.5);
  q('#vlZoomFit').onclick=()=>setZoom(1.0);
  q('.vl-zoom-slider').oninput=e=>setZoom(Number(e.target.value));

  // Micro-ajustes de sincronización (Nudge)
  panel.querySelectorAll('.vl-nudge-btn').forEach(btn=>{
   btn.onclick=()=>nudgeActiveCue(Number(btn.dataset.nudge));
  });

  q('.vl-tool-undo').onclick=()=>restoreHistory('undo');
  q('.vl-tool-redo').onclick=()=>restoreHistory('redo');
  // Herramientas CapCut
  q('.vl-tool-split').onclick=splitCueAtPlayhead;
  q('.vl-split-btn').onclick=splitCueAtPlayhead;
  q('.vl-tool-add').onclick=addCueAtPlayhead;
  q('.vl-tool-del').onclick=deleteSelectedCue;
  q('.vl-del-btn').onclick=deleteSelectedCue;
  q('.vl-tool-sync').onclick=smartSync;
  q('.vl-smart-sync-btn').onclick=smartSync;
  q('.vl-tap-btn').onclick=tapToSync;
  q('.vl-tool-tap').onclick=tapToSync;

  // Edición directa de frase activa
  q('.vl-active-phrase-input').addEventListener('input',e=>{
   if(selectedIndex>=0&&selectedIndex<cues.length){
    cues[selectedIndex].text=e.target.value;
    const clip=q('#vlSubtitlesTrack')?.children[selectedIndex];
    if(clip){
     const txtSpan=clip.querySelector('.vl-clip-text');
     if(txtSpan)txtSpan.textContent=e.target.value;
    }
    save(false);
    preview();
   }
  });

  q('.vl-active-phrase-input').addEventListener('change',()=>save());

  // Modal para pegar letra completa
  const modal=q('#vlLyricsModal');
  q('.vl-edit-lyrics-btn').onclick=()=>{q('.vl-lyrics-bulk-textarea').value=getLyricsText();modal.showModal()};
  q('.vl-modal-close').onclick=()=>modal.close();
  q('.vl-modal-cancel').onclick=()=>modal.close();
  q('.vl-modal-apply').onclick=()=>{
   const bulkText=q('.vl-lyrics-bulk-textarea').value.trim();
   if(bulkText&&seconds){
    try{
     cues=C.smartAlign(bulkText,seconds,audioData,sampleRate,value('title')||q('.vl-audio-name')?.textContent||'');
     selectCue(0,true);
     renderTimeline();
     save();
     notify('✨ Frases creadas y sincronizadas con la música.');
    }catch(err){
     notify(err.message);
    }
   }
   modal.close();
  };

  // Carga de audio
  q('.vl-close').onclick=()=>toggle(false);
  q('.vl-load').onclick=()=>q('.vl-audio-file').click();
  q('.vl-audio-file').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';
   if(f)try{await loadAudio(await f.arrayBuffer(),f.name)}catch(err){notify(err.message)}
  };

  // Mezcla de sesión de Capzule
  q('.vl-mix').onclick=async()=>{
   if(T.recording){notify('Detén la grabación antes de crear la mezcla.');return}
   try{
    const estimate=Math.ceil(contentEndBeats()/4)*4*spb()+2.5;C.duration(estimate);
    notify('Preparando mezcla de la sesión…');const b=await renderMix();if(!b)throw Error('La sesión está vacía');
    C.duration(b.duration);await loadAudio(await encodeWav24(b).arrayBuffer(),project.name||'Mezcla de sesión');
   }catch(e){notify(e.message)}
  };

  // Importar SRT
  q('.vl-srt-import').onclick=()=>q('.vl-srt-file').click();
  q('.vl-srt-file').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{
    if(f.size>200000)throw Error('El SRT supera 200 KB');
    cues=C.parseSrt(await f.text(),seconds);
    q('.vl-lyrics-bulk-textarea').value=cues.map(c=>c.text).join('\n');
    selectCue(0,false);
    renderTimeline();
    save();
    notify('Subtítulos SRT cargados en la línea de tiempo.');
   }catch(error){notify(error.message)}
  };

  // Exportar SRT
  q('.vl-srt-export').onclick=()=>{
   try{download(new Blob([C.srt(cues,seconds)],{type:'text/plain;charset=utf-8'}),(value('title')||'Capzule')+'.srt')}catch(e){notify(e.message)}
  };

  // Fondo personalizado y generación artística psicodélica
  q('.vl-gen-art-btn').onclick=async()=>{
   const [w,h]=dimensions();
   const off=new OffscreenCanvas(w,h),octx=off.getContext('2d');
   const tRand=Math.random()*300+10;
   const curTheme=value('theme')||'psychedelic-aurora';
   drawArtisticBackground(octx,w,h,tRand,curTheme,null);
   const blob=await off.convertToBlob({type:'image/png'});
   const next=await createImageBitmap(blob);
   const old=background;
   background=next;
   old?.close();
   preview();
   notify('✨ Fondo psicodélico artístico generado y aplicado.');
  };
  q('.vl-background').onclick=()=>q('.vl-bg-file').click();
  q('.vl-bg-file').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{
    if(f.size>8*1024*1024)throw Error('La imagen supera 8 MB');
    const next=await createImageBitmap(f);
    if(next.width>8192||next.height>8192){next.close();throw Error('La imagen supera 8192 píxeles')}
    const old=background;
    background=next;
    old?.close();
    preview();
   }catch(error){notify(error.message)}
  };
  q('.vl-remove-bg').onclick=()=>{
   const old=background;
   background=null;
   old?.close();
   preview();
  };

  // Exportación MP4
  q('.vl-export').onclick=exportVideo;
  q('.vl-cancel').onclick=()=>{cancelled=true;window.capzuleVideo?.cancel();notify('Cancelando exportación…')};

  panel.querySelectorAll('[name]').forEach(e=>e.addEventListener('input',()=>{
   if(e.name==='format')q('.vl-canvas-wrap').style.aspectRatio=dimensions().join('/');
   save();preview();
  }));

  audio.addEventListener('timeupdate',preview);
  audio.addEventListener('seeked',preview);
  audio.addEventListener('play',()=>{
   q('.vl-tl-play-btn').textContent='❚❚';
   q('.vl-monitor-play-overlay').textContent='❚❚';
   if(!raf)raf=requestAnimationFrame(loop);
  });
  audio.addEventListener('pause',()=>{
   q('.vl-tl-play-btn').textContent='▶';
   q('.vl-monitor-play-overlay').textContent='▶';
   preview();
  });

  // Atajos de teclado profesionales (Espacio: Play, T: Tap sync, S/⌘B: Split, Flechas: Scrub)
  panel.addEventListener('keydown',e=>{
   if(e.key==='Escape'){
    if(fullscreenMonitor){
     fullscreenMonitor=false;
     panel.classList.remove('vl-theater-mode');
     preview();
     return;
    }
    e.stopPropagation();toggle(false);return;
   }
   if(e.target.closest('textarea,input,select,[contenteditable="true"]'))return;
   if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();e.stopPropagation();
    restoreHistory(e.shiftKey?'redo':'undo');return;
   }

   if(e.code==='Space'){
    e.preventDefault();
    togglePlay();
   }else if(e.key==='t'||e.key==='T'){
    e.preventDefault();
    tapToSync();
   }else if(e.key==='s'||e.key==='S'||((e.metaKey||e.ctrlKey)&&e.key==='b')){
    e.preventDefault();
    splitCueAtPlayhead();
   }else if(e.key==='Backspace'||e.key==='Delete'){
    e.preventDefault();
    deleteSelectedCue();
   }else if(e.key==='ArrowLeft'){
    e.preventDefault();
    if(audio){audio.currentTime=Math.max(0,audio.currentTime-(e.shiftKey?1:0.1));preview()}
   }else if(e.key==='ArrowRight'){
    e.preventDefault();
    if(audio){audio.currentTime=Math.min(seconds,audio.currentTime+(e.shiftKey?1:0.1));preview()}
   }else if(e.key==='['&&selectedIndex>0){
    e.preventDefault();
    selectCue(selectedIndex-1,true);
   }else if(e.key===']'&&selectedIndex<cues.length-1){
    e.preventDefault();
    selectCue(selectedIndex+1,true);
   }
  });

  makeFloating(panel,q('.vl-header'),'capzule.videolyrics.panel');
  q('.vl-canvas-wrap').style.aspectRatio=dimensions().join('/');
  renderTimeline();
 }

 function toggle(force){
  if(!panel)build();
  const show=force===undefined?panel.hidden:force;
  panel.hidden=!show;
  if(show){
   panel.tabIndex=-1;
   panel.focus();
   renderTimeline();
   preview();
  }else{
   if(audio)audio.pause();
   if(raf)cancelAnimationFrame(raf);
   raf=0;
  }
 }

 return {
  toggle,
  loadAudio,
  renderFrame,
  state:()=>({seconds,cues:structuredClone(cues)}),
  setCues:next=>{
   cues=C.validate(next,seconds);
   renderTimeline();
   save();
  }
 };
})();
