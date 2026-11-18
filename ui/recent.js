/* Archivo → Abrir recientes. Recuerda los audios, MIDI y videos que se abren desde el disco
   (botón Importar, ⌘I o arrastrados desde el Finder) y los vuelve a importar desde el menú. */

// Envuelve la importación de media.js: lo que llegue con ruta en el disco pasa a la lista de recientes.
const recentBaseImportFiles = importFiles;
importFiles = async function (files, trackIndex, beat) {
  const list = [...(files || [])];
  const result = await recentBaseImportFiles(list, trackIndex, beat);
  recentRemember(list);
  return result;
};

function recentPathOf(file) {
  try { return mediaKnownPaths.get(file) || window.capzuleRecent?.pathForFile(file) || ''; } catch { return ''; }
}

function recentRemember(files) {
  const paths = files.map(recentPathOf).filter(Boolean);
  if (paths.length && window.capzuleRecent?.add) window.capzuleRecent.add(paths).catch(() => { /* la lista es opcional */ });
}

// Lo llama el menú: trae el archivo desde el disco y lo importa como el botón Importar (pista elegida, en el cursor).
async function openRecentFile(filePath) {
  const name = String(filePath || '').split(/[\\/]/).pop() || 'archivo';
  status(`Abriendo «${name}»…`, true);
  let response = null;
  try { response = await fetch(`/recent-file?path=${encodeURIComponent(filePath)}`); } catch { /* sin respuesta */ }
  if (!response?.ok) {
    status(`No se encontró «${name}»: se movió o se borró, y se quitó de Abrir recientes`, true);
    return false;
  }
  const blob = await response.blob();
  const type = response.headers.get('Content-Type') || '';
  const file = new File([blob], name, {
    type: type === 'application/octet-stream' ? '' : type,
    lastModified: Number(response.headers.get('X-Last-Modified')) || Date.now()
  });
  mediaKnownPaths.set(file, filePath);
  await importFiles([file], ui.selTrack, ui.playBeat);
  return true;
}
