/**
 * Frees the webpack dev-server port before `npm start`.
 *
 * A leftover dev server from a previous run keeps listening on port 9000, and
 * electron-forge then dies with EADDRINUSE before any window appears — which
 * looks exactly like "the app doesn't open". This kills only our own leftover
 * processes: node/electron whose command line points at this project folder.
 */
const { execFileSync } = require('child_process');
const path = require('path');

const port = Number(process.argv[2] || 9000);
const projectDir = path.join(__dirname, '..');

if (process.platform !== 'win32') process.exit(0);

function ps(script) {
  try {
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
    }).trim();
  } catch {
    return '';
  }
}

const pids = ps(
  `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue |` +
  ` Select-Object -ExpandProperty OwningProcess -Unique`
)
  .split(/\s+/)
  .filter(Boolean);

for (const pid of pids) {
  const info = ps(
    `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue;` +
    ` if ($p) { "$($p.Name)|$($p.CommandLine)" }`
  );
  const [name = '', commandLine = ''] = info.split('|');
  const isOurs =
    /^(node|electron)\.exe$/i.test(name.trim()) &&
    commandLine.toLowerCase().includes(projectDir.toLowerCase());

  if (isOurs) {
    ps(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`);
    console.log(`Freed port ${port} (stopped leftover ${name.trim()} ${pid}).`);
  } else if (name) {
    console.warn(
      `Port ${port} is used by ${name.trim()} (pid ${pid}), which is not part of this project — leaving it alone.`
    );
  }
}
