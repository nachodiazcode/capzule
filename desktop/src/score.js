/* Partitura: abre MusicXML, Guitar Pro 7/8 o tab en texto, dibuja la tablatura y la toca para practicar.
   Tiene su propio reproductor (velocidad y loop de compases sin tocar la sesión); con la sesión sonando, el cursor la sigue. */
const ScoreView=(()=>{
 const core=window.CapzuleScore;
 const PX=64,LINE=14,TOP=34,LEFT=28;
 const S={score:null,line:null,track:0,playing:false,pos:0,loop:null,speed:1,segs:[],sched:0,timer:0,stopAt:Infinity,sources:new Set(),out:null,raf:0,lastX:-1};
 const el=id=>document.getElementById(id);
 const x=beat=>LEFT+beat*PX;
 const track=()=>S.score?.tracks[S.track];
 const strings=()=>track()?.tuning.length||6;
 const y=s=>TOP+(s-1)*LINE;
 const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

 function loopRange(){if(!S.loop)return null;const ms=S.score.measures,a=ms[S.loop[0]],b=ms[S.loop[1]];return [a.start,b.start+b.length]}
 function render(){
  const svg=el('scoreSvg'),t=track();el('scoreEmpty').hidden=!!t;svg.toggleAttribute('hidden',!t);if(!t)return;
  const n=strings(),bottom=y(n),width=x(S.line.end)+LEFT,height=bottom+40,ms=S.score.measures,parts=[];
  svg.setAttribute('width',width);svg.setAttribute('height',height);svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
  const range=loopRange();
  if(range)parts.push(`<rect class="score-loop-band" x="${x(range[0])}" y="4" width="${x(range[1])-x(range[0])}" height="${height-8}" rx="4"/>`);
  t.tuning.slice().reverse().forEach((m,i)=>parts.push(`<text class="score-tuning" x="${LEFT-10}" y="${y(i+1)+3.5}">${NAMES[m%12]}</text>`));
  for(let s=1;s<=n;s++)parts.push(`<line class="score-string" x1="${LEFT}" x2="${x(S.line.end)}" y1="${y(s)}" y2="${y(s)}"/>`);
  ms.forEach((m,i)=>{
   const bx=x(m.start),sig=i===0||m.beats!==ms[i-1].beats||m.beatType!==ms[i-1].beatType,tempo=i===0||m.tempo!==ms[i-1].tempo;
   parts.push(`<line class="score-bar" x1="${bx}" x2="${bx}" y1="${y(1)}" y2="${bottom}"/>`);
   parts.push(`<g class="score-measure" data-measure="${i}"><rect x="${bx}" y="2" width="${m.length*PX}" height="${TOP-14}"/><text x="${bx+4}" y="15">${i+1}${sig?` · ${m.beats}/${m.beatType}`:''}${tempo?` · ♩=${Math.round(m.tempo)}`:''}</text></g>`);
  });
  parts.push(`<line class="score-bar end" x1="${x(S.line.end)}" x2="${x(S.line.end)}" y1="${y(1)}" y2="${bottom}"/>`);
  for(const e of t.events){
   const ex=x(e.beat);
   for(const note of e.notes){const label=note.tie?`(${note.f})`:String(note.f),w=label.length*6.4+4;parts.push(`<rect class="score-fret-bg" x="${ex-w/2}" y="${y(note.s)-6}" width="${w}" height="12"/><text class="score-fret${note.tie?' tie':''}" x="${ex}" y="${y(note.s)+4}">${label}</text>`)}
   // Ritmo bajo la tab: plica para negras o menos, banderas para corcheas y semicorcheas, punto si es con puntillo.
   const base=[4,2,1,0.5,0.25,0.125,0.0625].find(v=>Math.abs(e.dur-v)<1e-6||Math.abs(e.dur-v*1.5)<1e-6),dotted=base!==undefined&&Math.abs(e.dur-base*1.5)<1e-6,value=base??e.dur;
   const sy=bottom+8,ey=bottom+26;
   if(value<=1)parts.push(`<line class="score-stem" x1="${ex}" x2="${ex}" y1="${sy}" y2="${ey}"/>`);
   else parts.push(`<circle class="score-head${value>=4?' whole':''}" cx="${ex}" cy="${ey-3}" r="3"/>`);
   const flags=value<=0.0625?4:value<=0.125?3:value<=0.25?2:value<=0.5?1:0;
   for(let f=0;f<flags;f++)parts.push(`<line class="score-stem" x1="${ex}" x2="${ex+7}" y1="${ey-f*4}" y2="${ey-f*4-4}"/>`);
   if(dotted)parts.push(`<circle class="score-dot" cx="${ex+5}" cy="${sy+4}" r="1.6"/>`);
  }
  parts.push(`<line id="scoreCursor" x1="0" x2="0" y1="6" y2="${height-6}"/>`);
  svg.innerHTML=parts.join('');S.lastX=-1;
 }
 function syncControls(){
  const has=!!S.score;
  el('scoreTitle').textContent=has?S.score.title:'Sin partitura';
  el('scoreTrack').innerHTML=has?S.score.tracks.map((t,i)=>`<option value="${i}">${escapeHtml(t.name)} · ${t.tuning.length} cuerdas</option>`).join(''):'';
  el('scoreTrack').value=String(S.track);el('scoreTrack').disabled=!has||S.score.tracks.length<2;
  el('scorePlay').disabled=!has;el('scorePlay').textContent=S.playing?'■ Detener':'▶ Practicar';el('scorePlay').classList.toggle('active',S.playing);
  el('scoreLoop').textContent=S.loop?(S.loop[0]===S.loop[1]?`Loop: compás ${S.loop[0]+1}`:`Loop: compases ${S.loop[0]+1}–${S.loop[1]+1}`):'Clic en un número de compás para repetirlo · Mayús+clic amplía';
  el('scoreLoopClear').hidden=!S.loop;
 }

 // Reproductor: tramos {t0,from}; el loop agrega un tramo nuevo en el instante en que termina el anterior.
 const timeOf=(seg,beat)=>seg.t0+(S.line.sec(beat)-S.line.sec(seg.from))/S.speed;
 const beatAt=(seg,time)=>S.line.beat(S.line.sec(seg.from)+(time-seg.t0)*S.speed);
 function output(){const e=ensureLive();if(S.out?.context!==e.ctx){S.out=e.ctx.createGain();S.out.gain.value=0.9;S.out.connect(e.master)}return e}
 function schedule(seg,from,to){
  const e=A,t=track();
  if(el('scoreSound').checked)for(const ev of t.events){
   if(ev.beat<from||ev.beat>=to)continue;
   const when=timeOf(seg,ev.beat),dur=Math.min(2.5,(S.line.sec(ev.beat+ev.dur)-S.line.sec(ev.beat))/S.speed);
   for(const note of ev.notes)if(!note.tie)pluck(e.ctx,S.out,440*2**((note.m-69)/12),when,dur,0.9,S.sources);
  }
  if(el('scoreClick').checked)for(let b=Math.ceil(from-1e-9);b<to;b++){const m=S.score.measures[S.line.measureAt(b)];metroClick(e.ctx,e.metro,timeOf(seg,b),Math.abs(b-m.start)<1e-9,S.sources)}
 }
 function pump(){
  const horizon=A.ctx.currentTime+0.2;
  for(let guard=0;guard<16;guard++){
   const seg=S.segs.at(-1),range=loopRange(),end=range?range[1]:S.line.end,tEnd=timeOf(seg,end);
   const until=tEnd<=horizon?end:Math.min(end,beatAt(seg,horizon));
   if(until>S.sched)schedule(seg,S.sched,until);S.sched=Math.max(S.sched,until);
   if(tEnd>horizon)break;
   if(range){S.segs.push({t0:tEnd,from:range[0]});S.sched=range[0];if(S.segs.length>6)S.segs.shift();continue}
   S.stopAt=tEnd;clearInterval(S.timer);S.timer=0;break;
  }
 }
 function heardBeat(){
  const now=A.ctx.currentTime-(A.ctx.outputLatency||0)-(A.ctx.baseLatency||0);
  let seg=S.segs[0];for(const s of S.segs)if(s.t0<=now)seg=s;
  return Math.max(seg.from,beatAt(seg,now));
 }
 function play(){
  if(!S.score||S.playing)return;
  const e=output(),range=loopRange();let from=S.pos;
  if(range&&(from<range[0]||from>=range[1]))from=range[0];if(from>=S.line.end-1e-6)from=0;
  S.segs=[{t0:e.ctx.currentTime+0.12,from}];S.sched=from;S.stopAt=Infinity;S.playing=true;
  clearInterval(S.timer);S.timer=setInterval(pump,25);pump();syncControls();
 }
 function stop(atEnd=false){
  if(!S.playing)return;
  S.pos=atEnd?0:heardBeat();clearInterval(S.timer);S.timer=0;
  for(const source of S.sources)try{source.stop()}catch{}
  S.sources.clear();S.playing=false;syncControls();
 }
 function restart(){if(S.playing){stop();play()}}

 function frame(){
  if(el('desktopScore').hidden||!S.score){S.raf=0;return}
  let beat=S.pos;
  if(S.playing){if(A.ctx.currentTime>=S.stopAt){stop(true);beat=0}else beat=heardBeat()}
  else if(T.playing)beat=currentBeat();
  const cursor=el('scoreCursor');
  if(cursor){
   const cx=x(Math.min(beat,S.line.end));
   if(Math.abs(cx-S.lastX)>0.3){cursor.setAttribute('x1',cx);cursor.setAttribute('x2',cx);S.lastX=cx}
   const view=el('scoreView');
   if((S.playing||T.playing)&&(cx<view.scrollLeft+40||cx>view.scrollLeft+view.clientWidth*0.7))view.scrollLeft=cx-view.clientWidth*0.25;
  }
  S.raf=requestAnimationFrame(frame);
 }
 function startFrames(){if(!S.raf)S.raf=requestAnimationFrame(frame)}

 function setScore(score,source){
  stop();S.score=score;S.line=core.timeline(score);S.track=0;S.pos=0;S.loop=null;
  try{const json=JSON.stringify(score);if(json.length<4e6)localStorage.setItem('capzule.score',json);else localStorage.removeItem('capzule.score')}catch{}
  syncControls();render();el('scoreView').scrollLeft=0;startFrames();
  const notes=score.tracks.reduce((sum,t)=>sum+t.events.length,0);
  status(`Partitura «${score.title}» cargada desde ${source}: ${score.measures.length} compases, ${score.tracks.length} ${score.tracks.length===1?'pista':'pistas'}, ${notes} golpes.`);
 }
 const inflateRaw=async data=>new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
 async function openFile(file){
  try{setScore(await core.parseFile(file.name,new Uint8Array(await file.arrayBuffer()),inflateRaw),file.name);toggle(true)}
  catch(error){status(`No se pudo leer «${file.name}»: ${error.message}`,true)}
 }

 function toggle(force){
  const panel=el('desktopScore'),show=typeof force==='boolean'?force:panel.hidden;
  panel.hidden=!show;try{localStorage.setItem('capzule.scoreOpen',String(show))}catch{}
  el('scoreToggle').classList.toggle('active',show);el('scoreToggle').setAttribute('aria-pressed',String(show));
  if(show){render();startFrames()}else stop();
 }
 function setup(){
  el('scoreToggle').onclick=()=>toggle();
  el('scoreOpen').onclick=()=>el('scoreFile').click();
  el('scoreFile').onchange=event=>{const file=event.target.files[0];event.target.value='';if(file)openFile(file)};
  el('scorePaste').onclick=()=>{el('scorePasteError').hidden=true;el('scorePasteDialog').showModal();el('scorePasteText').focus()};
  el('scorePasteCancel').onclick=()=>el('scorePasteDialog').close();
  el('scorePasteLoad').onclick=()=>{try{setScore(core.parseAsciiTab(el('scorePasteText').value),'texto pegado');el('scorePasteDialog').close();toggle(true)}catch(error){el('scorePasteError').textContent=error.message;el('scorePasteError').hidden=false}};
  el('scorePasteDialog').addEventListener('keydown',event=>event.stopPropagation());
  el('scoreTrack').onchange=()=>{S.track=Number(el('scoreTrack').value);render();restart()};
  el('scorePlay').onclick=()=>S.playing?stop():play();
  el('scoreSpeed').oninput=()=>{S.speed=Number(el('scoreSpeed').value)/100;el('scoreSpeedOut').textContent=`${el('scoreSpeed').value}%`};
  el('scoreSpeed').onchange=restart;
  el('scoreLoopClear').onclick=()=>{S.loop=null;render();syncControls()};
  el('scoreSvg').addEventListener('click',event=>{
   if(!S.score)return;
   const measure=event.target.closest('.score-measure');
   if(measure){const i=Number(measure.dataset.measure);S.loop=event.shiftKey&&S.loop?[Math.min(S.loop[0],i),Math.max(S.loop[1],i)]:[i,i];if(!S.playing)S.pos=S.score.measures[S.loop[0]].start;render();syncControls();restart();return}
   const box=el('scoreSvg').getBoundingClientRect(),beat=Math.max(0,Math.min(S.line.end,(event.clientX-box.left-LEFT)/PX));
   const playing=S.playing;stop();S.pos=beat;if(playing)play();
  });
  try{const saved=localStorage.getItem('capzule.score');if(saved){S.score=JSON.parse(saved);S.line=core.timeline(S.score)}}catch{S.score=null}
  syncControls();
  try{if(localStorage.getItem('capzule.scoreOpen')==='true')toggle(true)}catch{}
 }
 setup();
 return {toggle,openFile,setScore,play,stop,state:()=>({playing:S.playing,pos:S.pos,loop:S.loop,speed:S.speed,sources:S.sources.size,title:S.score?.title})};
})();
function toggleScore(){ScoreView.toggle()}
