const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  const src = path.join(__dirname, '../assets/amps/vox_ac30_isolated.png');
  const b64 = fs.readFileSync(src).toString('base64');

  await win.loadURL('about:blank');
  const info = await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;

        // Find faceplate bounds (burgundy: R > 90, G < 40, B < 40)
        let minX = img.width, maxX = 0, minY = img.height, maxY = 0;
        for (let y = 0; y < img.height; y++) {
          for (let x = 0; x < img.width; x++) {
            const idx = (y * img.width + x) * 4;
            const r = data[idx], g = data[idx+1], b = data[idx+2], a = data[idx+3];
            if (a > 200 && r > 90 && g < 45 && b < 45) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        resolve({ width: img.width, height: img.height, faceplate: { minX, maxX, minY, maxY } });
      };
      img.src = 'data:image/png;base64,' + '${b64}';
    });
  `);

  console.log('Image info:', info);
  app.quit();
});
