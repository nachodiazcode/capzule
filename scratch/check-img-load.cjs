const { app, BrowserWindow } = require('electron');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  win.webContents.on('console-message', (e, level, message) => {
    console.log('CONSOLE:', message);
  });

  await win.loadFile(path.join(__dirname, '../ui/index.html'));

  const res = await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      openRig();
      setTimeout(() => {
        const sel = document.querySelector('.amp-model-select');
        if (sel) {
          sel.value = 'voxac30';
          sel.dispatchEvent(new Event('change'));
        }
        setTimeout(() => {
          const img = document.querySelector('.vox-chassis-img');
          resolve({
            found: !!img,
            src: img ? img.src : null,
            complete: img ? img.complete : false,
            naturalWidth: img ? img.naturalWidth : 0,
            naturalHeight: img ? img.naturalHeight : 0
          });
        }, 500);
      }, 500);
    });
  `);

  console.log('Image status in UI:', res);
  app.quit();
});
