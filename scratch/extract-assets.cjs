const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });

  const outDir = path.join(__dirname, '../assets/amps');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const html = `
  <!DOCTYPE html>
  <html><body><canvas id="c"></canvas><script>
    const { ipcRenderer } = require('electron');
    const fs = require('fs');
    const path = require('path');

    async function processDookie() {
      const img = new Image();
      img.src = 'file:///Users/nachovinilo/.gemini/antigravity/brain/2fd7eeb6-9c16-43b2-b06b-2690b4fe2893/.user_uploaded/media_1793642854588_ecbe79b0.png';
      await new Promise(r => img.onload = r);

      const c = document.getElementById('c');
      const ctx = c.getContext('2d');
      console.log('Image dimensions:', img.width, img.height);

      function crop(x, y, w, h, outFile) {
        c.width = w;
        c.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        fs.writeFileSync(outFile, buf);
        console.log('Saved', outFile);
      }

      // Proportions in 1024x342:
      // Dookie badge: x ~ 10, y ~ 26, w ~ 150, h ~ 40
      crop(10, 26, 145, 38, '${path.join(outDir, 'dookie_badge.png')}');

      // Marshall logo: x ~ 370, y ~ 75, w ~ 240, h ~ 65
      crop(370, 75, 240, 65, '${path.join(outDir, 'marshall_dookie_logo.png')}');

      // Powder blue tolex swatch:
      crop(250, 40, 80, 80, '${path.join(outDir, 'powder_blue_tolex.png')}');

      // Gold panel controls crop:
      crop(200, 225, 600, 85, '${path.join(outDir, 'dookie_gold_panel.png')}');
    }

    async function processSlash() {
      const img = new Image();
      img.src = 'file:///Users/nachovinilo/.gemini/antigravity/brain/2fd7eeb6-9c16-43b2-b06b-2690b4fe2893/.user_uploaded/media_1793643688398_122e0d64.png';
      await new Promise(r => img.onload = r);

      const c = document.getElementById('c');
      const ctx = c.getContext('2d');
      console.log('Slash image dimensions:', img.width, img.height);

      function crop(x, y, w, h, outFile) {
        c.width = w;
        c.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        fs.writeFileSync(outFile, buf);
        console.log('Saved', outFile);
      }

      // Marshall white script logo: x ~ 270, y ~ 125, w ~ 380, h ~ 110
      crop(270, 125, 380, 110, '${path.join(outDir, 'marshall_white_logo.png')}');

      // Slash skull badge: x ~ 330, y ~ 295, w ~ 60, h ~ 60
      crop(330, 295, 60, 60, '${path.join(outDir, 'slash_skull_badge.png')}');
    }

    async function processVox() {
      const img = new Image();
      img.src = 'file:///Users/nachovinilo/.gemini/antigravity/brain/2fd7eeb6-9c16-43b2-b06b-2690b4fe2893/.user_uploaded/media_1793643777452_8c7aa290.png';
      await new Promise(r => img.onload = r);

      const c = document.getElementById('c');
      const ctx = c.getContext('2d');

      function crop(x, y, w, h, outFile) {
        c.width = w;
        c.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        fs.writeFileSync(outFile, buf);
        console.log('Saved', outFile);
      }

      // VOX gold badge: x ~ 75, y ~ 160, w ~ 80, h ~ 30
      crop(75, 160, 80, 30, '${path.join(outDir, 'vox_badge.png')}');

      // VOX diamond grille cloth swatch:
      crop(100, 240, 160, 160, '${path.join(outDir, 'vox_diamonds.png')}');
    }

    async function processMesa() {
      const img = new Image();
      img.src = 'file:///Users/nachovinilo/.gemini/antigravity/brain/2fd7eeb6-9c16-43b2-b06b-2690b4fe2893/.user_uploaded/media_1793655530825_46f16eb9.png';
      await new Promise(r => img.onload = r);

      const c = document.getElementById('c');
      const ctx = c.getContext('2d');

      function crop(x, y, w, h, outFile) {
        c.width = w;
        c.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        fs.writeFileSync(outFile, buf);
        console.log('Saved', outFile);
      }

      // MESA/BOOGIE badge: x ~ 160, y ~ 460, w ~ 360, h ~ 100
      // Image is 676x380 approx, let's see actual size
      console.log('Mesa img size:', img.width, img.height);
      const scale = img.width / 676;
      crop(160 * scale, 180 * scale, 240 * scale, 50 * scale, '${path.join(outDir, 'mesa_boogie_badge.png')}');
      crop(460 * scale, 260 * scale, 100 * scale, 40 * scale, '${path.join(outDir, 'mesa_iic_badge.png')}');
    }

    (async () => {
      try {
        await processDookie();
        await processSlash();
        await processVox();
        await processMesa();
        ipcRenderer.send('done', { ok: true });
      } catch (e) {
        console.error(e);
        ipcRenderer.send('done', { ok: false, error: e.message });
      }
    })();
  </script></body></html>
  `;

  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const { ipcMain } = require('electron');
  ipcMain.once('done', (e, res) => {
    console.log('All crops done:', res);
    setTimeout(() => app.quit(), 200);
  });
});
