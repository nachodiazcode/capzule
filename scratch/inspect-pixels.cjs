const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  const src = path.join(__dirname, 'vox-isolated-view.png');
  const b64 = fs.readFileSync(src).toString('base64');
  await win.loadURL('about:blank');
  const res = await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;
        let whitePixels = 0, blackPixels = 0, other = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i+1], b = data[i+2];
          if (r > 200 && g > 200 && b > 200) whitePixels++;
          else if (r < 30 && g < 30 && b < 30) blackPixels++;
          else other++;
        }
        resolve({ w: img.width, h: img.height, whitePixels, blackPixels, other });
      };
      img.src = 'data:image/png;base64,' + '${b64}';
    });
  `);
  console.log('Pixels:', res);
  app.quit();
});
