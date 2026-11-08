'use strict';
module.exports=function sidebar(html,js){
 const button=id=>{const match=html.match(new RegExp('<button[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/button>'));if(!match)throw Error('Falta herramienta '+id);return match[0]};
 const option=(id,label)=>button(id).replace('</button>',`<span>${label}</span></button>`);
 const old=html.match(/<div class="header-corner">[\s\S]*?<\/div>\s*<\/div>/);if(!old)throw Error('No se encontró el encabezado de pistas');
 html=html.replace(old[0],`<div class="header-corner desktop-sidebar-heading"><div class="sidebar-heading-title"><strong>PISTAS</strong><span id="trackCountLabel">0</span></div><div class="sidebar-heading-actions">${button('btnAddTrack')}</div><div id="sidebarOptions" popover hidden><strong>EDITAR REGIONES</strong>${option('btnSplitClip','Dividir en el cursor')}${option('btnDuplicateClip','Repetir selección')}${option('btnDeleteClip','Eliminar selección')}<hr>${option('btnZoomOut','Alejar timeline')}${option('btnZoomIn','Acercar timeline')}</div></div>`);
 html=html.replace('<script src="app.js">','<script src="sidebar.js"></script><script src="app.js">');
 js=js.replace('const ROW = 84;','const ROW = 104;');
 const start=js.indexOf('    header.innerHTML = `',js.indexOf('function renderTracks()'));
 const end=js.indexOf('    header.addEventListener("pointerdown"',start);
 if(start<0||end<0)throw Error('No se encontró el render de pistas');
 js=js.slice(0,start)+'    header.innerHTML=desktopTrackHeader(track,index);initTrackPanKnob(header,track);\n'+js.slice(end);
 js=js.replace('$("trackCountLabel").textContent = `${n} ${n === 1 ? "PISTA" : "PISTAS"} + BATERÍA`;','$("trackCountLabel").textContent=String(n);');
 // Selecting a different row must not destroy the control before its click/drag arrives.
 js=js.replace('header.addEventListener("pointerdown", () => { if (ui.selTrack !== index) { ui.selTrack = index; renderTracks(); renderLanes(); renderRack(); } });','header.addEventListener("pointerdown", event=>{if(event.button!==0||ui.selTrack===index)return;ui.selTrack=index;headers.querySelectorAll(".track-header-row").forEach((row,i)=>row.classList.toggle("selected",i===index));renderLanes();renderRack();});');
 js=js.replace('if (act === "delete") { deleteTrack(index); return; }','if (act === "delete") { deleteTrack(index); return; }\n        if (act === "keep") { saveTrackForArtisan(track); return; }');
 const inputStart=js.indexOf('    const inputRow=document.createElement');const inputEnd=js.indexOf('    const vol =',inputStart);
 if(inputStart<0||inputEnd<0)throw Error('No se encontró el selector de entrada');
 js=js.slice(0,inputStart)+'    header.querySelector(".track-input-row select").onchange=event=>setTrackInput(track,Number(event.target.value));\n'+js.slice(inputEnd);
 js=js.replace('pan.title = `Paneo ${panText(track.pan)}`;','pan.title = `Panorama ${panText(track.pan)}`;header.querySelector(".pan-readout").textContent=panText(track.pan);const kd=header.querySelector(".pan-knob-dial");if(kd)kd.style.setProperty("--pan-angle",(track.pan*135)+"deg");');
 js=js.replace('fills[index].style.height = `${meterHeight(v) * 100}%`;','const mh=`${meterHeight(v)*100}%`;fills[index].style.width=mh;fills[index].style.height=mh;');
 js=js.replace('  refreshAll();\n  return track;','  refreshAll();\n  requestAnimationFrame(()=>{const hl=$("trackHeadersList"),tl=$("timelineScrollArea");if(hl)hl.scrollTop=hl.scrollHeight;if(tl)tl.scrollTop=tl.scrollHeight;});\n  return track;');
 js=js.replace('  $("timelineScrollArea").addEventListener("scroll", () => {\n    $("rulerScroll").scrollLeft = $("timelineScrollArea").scrollLeft;\n    $("trackHeadersList").scrollTop = $("timelineScrollArea").scrollTop;\n  });','  $("timelineScrollArea").addEventListener("scroll", () => {\n    $("rulerScroll").scrollLeft = $("timelineScrollArea").scrollLeft;\n    if ($("trackHeadersList").scrollTop !== $("timelineScrollArea").scrollTop) $("trackHeadersList").scrollTop = $("timelineScrollArea").scrollTop;\n    if (typeof closeTrackInputMenus === "function") closeTrackInputMenus();\n  });\n  $("trackHeadersList").addEventListener("scroll", () => {\n    if ($("timelineScrollArea").scrollTop !== $("trackHeadersList").scrollTop) $("timelineScrollArea").scrollTop = $("trackHeadersList").scrollTop;\n    if (typeof closeTrackInputMenus === "function") closeTrackInputMenus();\n  });');
 js=js.replace('function openGear(tab, forceOpen) {','function openGear(tab, forceOpen) { if (tab === "tab-drums") tab = "tab-studio-fx";');
 return {html,js};
};
