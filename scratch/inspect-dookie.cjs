const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const html = `
  <!DOCTYPE html>
  <html>
  <body>
  <canvas id="c"></canvas>
  <script>
    const fs = require('fs');
    const img = new Image();
    img.onload = () => {
      console.log('Image loaded:', img.width, img.height);
      const c = document.getElementById('c');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);

      // Check coordinates for Dookie badge, Marshall logo, and lower panel
      console.log('Canvas ready');
      require('electron').ipcRenderer.send('done', { width: img.width, height: img.height });
    };
    img.src = 'file:///Users/nachovinilo/.gemini/antigravity/brain/2fd7eeb6-9c16-43b2-b06b-2690b4fe2893/.user_uploaded/media_1793642854588_ecbe79b0.png';
  </script>
  </body>
  </html>
  `;
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  const { ipcMain } = require('electron');
  ipcMain.once('done', (e, data) => {
    console.log('Inspection result:', data);
    app.quit();
  });
});
