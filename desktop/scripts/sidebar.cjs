'use strict';
module.exports=function sidebar(html,js){
 const button=id=>{const match=html.match(new RegExp('<button[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/button>'));if(!match)throw Error('Falta herramienta '+id);return match[0]};
 const option=(id,label)=>button(id).replace('</button>',`<span>${label}</span></button>`);
 const old=html.match(/<div class="header-corner">[\s\S]*?<\/div>\s*<\/div>/);if(!old)throw Error('No se encontró el encabezado de pistas');
 html=html.replace(old[0],`<div class="header-corner desktop-sidebar-heading"><div class="sidebar-heading-title"><strong>PISTAS</strong><span id="trackCountLabel">0</span></div><div class="sidebar-heading-actions">${button('btnAddTrack')}</div><div id="sidebarOptions" popover hidden><strong>EDITAR REGIONES</strong>${option('btnSplitClip','Dividir en el cursor')}${option('btnDuplicateClip','Repetir selección')}${option('btnDeleteClip','Eliminar selección')}<hr>${option('btnZoomOut','Alejar timeline')}${option('btnZoomIn','Acercar timeline')}</div></div>`);
 html=html.replace('<script src="app.js">','<script src="sidebar.js"></script><script src="app.js">');
 const start=js.indexOf('    header.innerHTML = `',js.indexOf('function renderTracks()'));
 const end=js.indexOf('    header.addEventListener("pointerdown"',start);
 if(start<0||end<0)throw Error('No se encontró el render de pistas');
 js=js.slice(0,start)+'    header.innerHTML=desktopTrackHeader(track,index);\n'+js.slice(end);
 js=js.replace('$("trackCountLabel").textContent = `${n} ${n === 1 ? "PISTA" : "PISTAS"} + BATERÍA`;','$("trackCountLabel").textContent=String(n);');
 // Selecting a different row must not destroy the control before its click/drag arrives.
 js=js.replace('header.addEventListener("pointerdown", () => { if (ui.selTrack !== index) { ui.selTrack = index; renderTracks(); renderLanes(); renderRack(); } });','header.addEventListener("pointerdown", event=>{if(event.button!==0||ui.selTrack===index)return;ui.selTrack=index;headers.querySelectorAll(".track-header-row").forEach((row,i)=>row.classList.toggle("selected",i===index));renderLanes();renderRack();});');
 const inputStart=js.indexOf('    const inputRow=document.createElement');const inputEnd=js.indexOf('    const vol =',inputStart);
 if(inputStart<0||inputEnd<0)throw Error('No se encontró el selector de entrada');
 js=js.slice(0,inputStart)+'    header.querySelector(".track-input-row select").onchange=event=>setTrackInput(track,Number(event.target.value));\n'+js.slice(inputEnd);
 js=js.replace('pan.title = `Paneo ${panText(track.pan)}`;','pan.title = `Panorama ${panText(track.pan)}`;header.querySelector(".pan-readout").textContent=panText(track.pan);');
 return {html,js};
};
