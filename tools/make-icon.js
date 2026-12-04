/**
 * Renders tools/logo.html with Chromium (via Electron) and writes the app icons:
 *   assets/icon.png   512x512, used by the window / Linux
 *   assets/icon.ico   multi-size Windows icon (16..256), used by the taskbar,
 *                     the packaged .exe, shortcuts and the Squirrel installer
 *
 * Run with:  npm run icons
 */
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

/** Pack PNG buffers into a Windows .ico container (PNG-compressed entries). */
function buildIco(images) {
  const count = images.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;

  images.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o + 0); // width  (0 means 256)
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1); // height
    dir.writeUInt8(0, o + 2);  // palette colours
    dir.writeUInt8(0, o + 3);  // reserved
    dir.writeUInt16LE(1, o + 4);  // colour planes
    dir.writeUInt16LE(32, o + 6); // bits per pixel
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });

  return Buffer.concat([header, dir, ...images.map((i) => i.data)]);
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });

  await win.loadFile(path.join(__dirname, 'logo.html'));
  // Give Chromium a frame to rasterise the gradients, filters and shadows.
  await new Promise((r) => setTimeout(r, 400));

  const shot = await win.webContents.capturePage();
  if (shot.isEmpty()) throw new Error('capturePage returned an empty image');

  fs.writeFileSync(path.join(OUT, 'icon.png'), shot.resize({ width: 512, height: 512, quality: 'best' }).toPNG());

  const images = SIZES.map((size) => ({
    size,
    data: nativeImage
      .createFromBuffer(shot.toPNG())
      .resize({ width: size, height: size, quality: 'best' })
      .toPNG(),
  }));
  fs.writeFileSync(path.join(OUT, 'icon.ico'), buildIco(images));

  console.log('icon.png  512x512');
  console.log('icon.ico  ' + SIZES.join(', '));
  win.destroy();
  app.quit();
}).catch((err) => {
  console.error('Icon generation failed:', err);
  process.exitCode = 1;
  app.quit();
});
