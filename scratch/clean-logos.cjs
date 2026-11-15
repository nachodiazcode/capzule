const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  const ampsDir = path.join(__dirname, '../assets/amps');

  const html = `
  <!DOCTYPE html>
  <html><body><canvas id="c"></canvas><script>
    const { ipcRenderer } = require('electron');
    const fs = require('fs');
    const path = require('path');

    function keyOutColor(srcPath, outPath, targetR, targetG, targetB, tolerance) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.getElementById('c');
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0);

          const imgData = ctx.getImageData(0, 0, c.width, c.height);
          const data = imgData.data;

          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i+1], b = data[i+2];
            const dist = Math.sqrt((r - targetR)**2 + (g - targetG)**2 + (b - targetB)**2);
            if (dist < tolerance) {
              data[i+3] = 0; // Transparent
            } else if (dist < tolerance + 20) {
              // Smooth edge
              const factor = (dist - tolerance) / 20;
              data[i+3] = Math.round(data[i+3] * factor);
            }
          }

          ctx.putImageData(imgData, 0, 0);
          const dataUrl = c.toDataURL('image/png');
          const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
          fs.writeFileSync(outPath, buf);
          console.log('Saved keyed image:', outPath);
          resolve();
        };
        img.onerror = e => reject(new Error('Image failed to load: ' + srcPath));
        const b64 = fs.readFileSync(srcPath).toString('base64');
        img.src = 'data:image/png;base64,' + b64;
      });
    }

    (async () => {
      try {
        // Marshall Dookie script logo: key out powder blue background
        await keyOutColor('${path.join(ampsDir, 'marshall_script_logo.png')}', '${path.join(ampsDir, 'marshall_script_logo.png')}', 188, 218, 231, 38);

        // Orange logo: key out pure white enamel background
        await keyOutColor('${path.join(ampsDir, 'orange_logo.png')}', '${path.join(ampsDir, 'orange_logo.png')}', 255, 255, 255, 30);

        // Orange crest: key out pure white enamel background
        await keyOutColor('${path.join(ampsDir, 'orange_crest.png')}', '${path.join(ampsDir, 'orange_crest.png')}', 255, 255, 255, 30);

        // Marshall white logo: key out black basketweave background
        await keyOutColor('${path.join(ampsDir, 'marshall_white_logo.png')}', '${path.join(ampsDir, 'marshall_white_logo.png')}', 22, 22, 22, 35);

        // Slash signatures: key out gold panel background
        await keyOutColor('${path.join(ampsDir, 'slash_signatures.png')}', '${path.join(ampsDir, 'slash_signatures.png')}', 205, 170, 85, 45);

        // Slash skull badge: key out gold panel background
        await keyOutColor('${path.join(ampsDir, 'slash_skull_badge.png')}', '${path.join(ampsDir, 'slash_skull_badge.png')}', 205, 170, 85, 45);

        ipcRenderer.send('done', { ok: true });
      } catch (err) {
        console.error(err);
        ipcRenderer.send('done', { ok: false, error: err.message });
      }
    })();
  </script></body></html>
  `;

  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const { ipcMain } = require('electron');
  ipcMain.once('done', (e, res) => {
    console.log('Keying result:', res);
    setTimeout(() => app.quit(), 200);
  });
});
