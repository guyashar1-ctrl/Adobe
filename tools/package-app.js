/**
 * Builds the standalone Windows application into out/.
 *
 * electron-packager cannot run on this machine (it dies silently while
 * re-extracting the 115 MB Electron zip), so this assembles the same layout
 * from the Electron runtime that is already in node_modules:
 *
 *   out/Adobe for desktop-win32-x64/
 *     Adobe for desktop.exe      <- electron.exe, renamed + icon/version patched
 *     resources/app.asar         <- our webpack bundles, package.json and assets
 *     ... Electron runtime files
 *
 * Run with:  npm run build
 */
const fs = require('fs');
const path = require('path');

const APP_NAME = 'Adobe for desktop';
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const arch = process.arch === 'ia32' ? 'ia32' : 'x64';

const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
const webpackOut = fs.existsSync(path.join(root, '.webpack', 'prod'))
  ? path.join(root, '.webpack', 'prod')
  : path.join(root, '.webpack');
const outDir = path.join(root, 'out', `${APP_NAME}-win32-${arch}`);
const stageDir = path.join(root, '.build-tmp', 'app');

function step(msg) {
  process.stdout.write(`  ${msg}\n`);
}

function assert(condition, message) {
  if (!condition) {
    console.error(`\n✖ ${message}\n`);
    process.exit(1);
  }
}

assert(fs.existsSync(electronDist), `Electron runtime not found at ${electronDist}. Run "npm install".`);
assert(
  fs.existsSync(path.join(webpackOut, 'main', 'index.js')),
  `No production bundle in ${webpackOut}. Run "npm run bundle" first.`
);
assert(
  fs.existsSync(path.join(root, 'assets', 'icon.ico')),
  'assets/icon.ico is missing. Run "npm run icons" first.'
);

console.log(`\nPackaging ${APP_NAME} ${pkg.version} (win32-${arch})`);

// 1. Stage the application payload ------------------------------------------
step('Staging application files');
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

fs.cpSync(path.join(webpackOut, 'main'), path.join(stageDir, '.webpack', 'main'), { recursive: true });
fs.cpSync(path.join(webpackOut, 'renderer'), path.join(stageDir, '.webpack', 'renderer'), { recursive: true });
fs.cpSync(path.join(root, 'assets'), path.join(stageDir, 'assets'), { recursive: true });

fs.writeFileSync(
  path.join(stageDir, 'package.json'),
  JSON.stringify(
    {
      name: pkg.name,
      productName: APP_NAME,
      version: pkg.version,
      description: pkg.description,
      author: pkg.author,
      main: '.webpack/main',
    },
    null,
    2
  )
);

// 2. Copy the Electron runtime ----------------------------------------------
step('Copying the Electron runtime');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(electronDist, outDir, { recursive: true });
fs.rmSync(path.join(outDir, 'resources', 'default_app.asar'), { force: true });
// The window icon is also kept unpacked so nativeImage never has to read it
// from inside the asar archive.
fs.cpSync(path.join(root, 'assets'), path.join(outDir, 'resources', 'assets'), { recursive: true });

// 3. Pack the payload into resources/app.asar --------------------------------
step('Writing resources/app.asar');
const asar = require('@electron/asar');
const asarPath = path.join(outDir, 'resources', 'app.asar');
// asar.createPackage is async; run it before the remaining synchronous steps.
module.exports = asar
  .createPackage(stageDir, asarPath)
  .then(() => {
    // 4. Rename the executable and stamp it with our icon and metadata --------
    step('Naming the executable');
    const exe = path.join(outDir, `${APP_NAME}.exe`);
    fs.renameSync(path.join(outDir, 'electron.exe'), exe);

    // Windows Smart App Control blocks unsigned executables whose resources
    // have been patched, so the binary is left byte-identical (a rename does
    // not change it). The app still shows its own icon everywhere the user
    // looks: the window and taskbar set it at runtime, and the desktop and
    // Start-menu shortcuts point at the .ico copied next to the app.
    fs.copyFileSync(path.join(root, 'assets', 'icon.ico'), path.join(outDir, APP_NAME + '.ico'));
    fs.rmSync(stageDir, { recursive: true, force: true });
    console.log(`\n✔ ${path.join(outDir, APP_NAME + '.exe')}\n`);
  })
  .catch((err) => {
    console.error('\n✖ Packaging failed:', err.message, '\n');
    process.exit(1);
  });
