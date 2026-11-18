const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('capzuleVideo',{export:payload=>ipcRenderer.invoke('capzule-video-export',payload),cancel:()=>ipcRenderer.invoke('capzule-video-cancel'),onProgress:callback=>{const listener=(_e,data)=>callback(data);ipcRenderer.on('capzule-video-progress',listener);return ()=>ipcRenderer.removeListener('capzule-video-progress',listener)}});
contextBridge.exposeInMainWorld('capzuleArtisan',{
 status:()=>ipcRenderer.invoke('capzule-artisan-status'),
 generate:payload=>ipcRenderer.invoke('capzule-artisan-generate',payload),
 read:id=>ipcRenderer.invoke('capzule-artisan-read',id),
 remove:id=>ipcRenderer.invoke('capzule-artisan-remove',id),
 keep:payload=>ipcRenderer.invoke('capzule-artisan-keep',payload),
 cancel:()=>ipcRenderer.invoke('capzule-artisan-cancel'),
 onProgress:callback=>{const listener=(_event,data)=>callback(data);ipcRenderer.on('capzule-artisan-progress',listener);return ()=>ipcRenderer.removeListener('capzule-artisan-progress',listener)}
});
contextBridge.exposeInMainWorld('capzuleStems',{
 pathForFile:file=>webUtils.getPathForFile(file),
 status:()=>ipcRenderer.invoke('capzule-stems-status'),
 pick:()=>ipcRenderer.invoke('capzule-stems-pick'),
 separate:payload=>ipcRenderer.invoke('capzule-stems-separate',payload),
 read:(id,stem)=>ipcRenderer.invoke('capzule-stems-read',id,stem),
 remove:id=>ipcRenderer.invoke('capzule-stems-remove',id),
 cancel:()=>ipcRenderer.invoke('capzule-stems-cancel'),
 onProgress:callback=>{const listener=(_event,data)=>callback(data);ipcRenderer.on('capzule-stems-progress',listener);return ()=>ipcRenderer.removeListener('capzule-stems-progress',listener)}
});
contextBridge.exposeInMainWorld('capzuleLive',{
 permissions:()=>ipcRenderer.invoke('capzule-live-permissions'),
 beginSave:name=>ipcRenderer.invoke('capzule-live-begin-save',{name}),
 autosave:name=>ipcRenderer.invoke('capzule-live-autosave',{name})
});
contextBridge.exposeInMainWorld('capzuleFiles',{
 pickWav:payload=>ipcRenderer.invoke('capzule-save-wav-pick',typeof payload==='string'?{name:payload}:(payload||{})),
 writeWav:payload=>ipcRenderer.invoke('capzule-save-wav-write',payload)
});
contextBridge.exposeInMainWorld('capzuleRecent',{
 pathForFile:file=>{try{return webUtils.getPathForFile(file)||''}catch{return ''}},
 add:paths=>ipcRenderer.invoke('capzule-recent-add',paths)
});
contextBridge.exposeInMainWorld('capzuleMedia',{
 pathForFile:file=>webUtils.getPathForFile(file),
 extractAudio:filePath=>ipcRenderer.invoke('capzule-media-audio',filePath),
 transcodeVideo:filePath=>ipcRenderer.invoke('capzule-media-transcode',filePath),
 exportCover:payload=>ipcRenderer.invoke('capzule-cover-video-export',payload)
});
