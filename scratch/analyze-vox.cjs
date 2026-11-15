const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  const src = '/Users/nachovinilo/.gemini/antigravity/brain/2fd7eeb6-9c16-43b2-b06b-2690b4fe2893/.user_uploaded/media_1793665236330_0f1f11a4.png';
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
        const rows = [];
        for (let y = 0; y < img.height; y++) {
          let burgundy = 0;
          for (let x = 0; x < img.width; x++) {
            const idx = (y * img.width + x) * 4;
            const r = data[idx], g = data[idx+1], b = data[idx+2];
            if (r > 100 && g < 45 && b > 45) burgundy++;
          }
          if (burgundy > 50) rows.push(y);
        }
        resolve({
          width: img.width,
          height: img.height,
          firstBurgundyY: rows[0],
          lastBurgundyY: rows[rows.length - 1],
          count: rows.length
        });
      };
      img.src = 'data:image/png;base64,' + '${b64}';
    });
  `);

  console.log('Analysis:', res);
  app.quit();
});
