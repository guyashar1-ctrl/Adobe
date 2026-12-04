/**
 * Creates Desktop and Start-menu shortcuts for the packaged app, so it behaves
 * like any other installed Windows program (own icon, pinnable, searchable).
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const APP_NAME = 'Adobe for desktop';
const root = path.join(__dirname, '..');

if (process.platform !== 'win32') {
  console.log('Shortcuts are only created on Windows — skipping.');
  process.exit(0);
}

const outDir = path.join(root, 'out');
const buildDir = fs.existsSync(outDir)
  ? fs.readdirSync(outDir).map((d) => path.join(outDir, d)).find((d) => {
      try {
        return fs.statSync(d).isDirectory() && fs.existsSync(path.join(d, `${APP_NAME}.exe`));
      } catch {
        return false;
      }
    })
  : undefined;

if (!buildDir) {
  console.error('No packaged app found in "out". Run "npm run build" first.');
  process.exit(1);
}

const exe = path.join(buildDir, `${APP_NAME}.exe`);
const icoNextToApp = path.join(buildDir, `${APP_NAME}.ico`);
const icon = fs.existsSync(icoNextToApp) ? icoNextToApp : exe + ',0';
const desktop = path.join(process.env.USERPROFILE || '', 'Desktop', `${APP_NAME}.lnk`);
const startMenu = path.join(
  process.env.APPDATA || '',
  'Microsoft', 'Windows', 'Start Menu', 'Programs', `${APP_NAME}.lnk`
);

for (const link of [desktop, startMenu]) {
  const script = `
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut(${JSON.stringify(link)})
    $s.TargetPath = ${JSON.stringify(exe)}
    $s.WorkingDirectory = ${JSON.stringify(buildDir)}
    $s.IconLocation = ${JSON.stringify(icon)}
    $s.Description = 'עורך PDF - Adobe for desktop'
    $s.Save()
  `;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'inherit',
    windowsHide: true,
  });
  console.log('Shortcut created: ' + link);
}

console.log('\nApp: ' + exe);
