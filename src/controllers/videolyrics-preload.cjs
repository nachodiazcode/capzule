const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('capzuleVideo',{export:payload=>ipcRenderer.invoke('capzule-video-export',payload),cancel:()=>ipcRenderer.invoke('capzule-video-cancel'),onProgress:callback=>{const listener=(_e,data)=>callback(data);ipcRenderer.on('capzule-video-progress',listener);return ()=>ipcRenderer.removeListener('capzule-video-progress',listener)}});
contextBridge.exposeInMainWorld('capzuleLive',{
 permissions:()=>ipcRenderer.invoke('capzule-live-permissions'),
 beginSave:name=>ipcRenderer.invoke('capzule-live-begin-save',{name}),
 autosave:name=>ipcRenderer.invoke('capzule-live-autosave',{name})
});
