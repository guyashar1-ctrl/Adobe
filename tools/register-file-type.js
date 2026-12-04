/**
 * Adds "Adobe for desktop" to the Windows "Open with" list for PDF files.
 *
 *   npm run register-pdf      register
 *   npm run unregister-pdf    undo
 *
 * Everything is written under HKEY_CURRENT_USER only — no administrator
 * rights and nothing machine-wide. The default PDF program is NOT changed:
 * Windows keeps opening PDFs with whatever the user already chose, and this
 * only adds our app as one more option under "Open with".
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const APP_NAME = 'Adobe for desktop';
const PROGID = 'AdobeForDesktop.pdf';
const root = path.join(__dirname, '..');
const remove = process.argv.includes('--remove');

const CLASSES = 'HKCU:\\Software\\Classes';
const PROGID_KEY = `${CLASSES}\\${PROGID}`;
const APP_KEY = `${CLASSES}\\Applications\\${APP_NAME}.exe`;
const OPEN_WITH_KEY = `${CLASSES}\\.pdf\\OpenWithProgids`;

if (process.platform !== 'win32') {
  console.log('This only applies to Windows — skipping.');
  process.exit(0);
}

function findApp() {
  const outDir = path.join(root, 'out');
  if (!fs.existsSync(outDir)) return null;
  for (const entry of fs.readdirSync(outDir)) {
    const dir = path.join(outDir, entry);
    const exe = path.join(dir, `${APP_NAME}.exe`);
    if (fs.existsSync(exe)) return { dir, exe };
  }
  return null;
}

function powershell(script) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
  });
}

/** PowerShell single-quoted string literal. */
function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** Tells Explorer the associations changed, so the menu updates right away. */
const REFRESH_SHELL = `
Add-Type -Namespace Win32 -Name Shell -MemberDefinition @'
  [System.Runtime.InteropServices.DllImport("shell32.dll")]
  public static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);
'@ -ErrorAction SilentlyContinue
[Win32.Shell]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)
`;

if (remove) {
  powershell(`
    $ErrorActionPreference = 'SilentlyContinue'
    Remove-Item -Path ${psQuote(PROGID_KEY)} -Recurse -Force
    Remove-Item -Path ${psQuote(APP_KEY)} -Recurse -Force
    Remove-ItemProperty -Path ${psQuote(OPEN_WITH_KEY)} -Name ${psQuote(PROGID)} -Force
    ${REFRESH_SHELL}
  `);
  console.log(`"${APP_NAME}" removed from the Windows "Open with" list for PDF files.`);
  process.exit(0);
}

const app = findApp();
if (!app) {
  console.error('No packaged app found in "out". Run "npm run build" first.');
  process.exit(1);
}

const icon = fs.existsSync(path.join(app.dir, `${APP_NAME}.ico`))
  ? path.join(app.dir, `${APP_NAME}.ico`)
  : path.join(root, 'assets', 'icon.ico');

const command = `"${app.exe}" "%1"`;

powershell(`
  $ErrorActionPreference = 'Stop'

  function Set-RegKey($keyPath, $value) {
    New-Item -Path $keyPath -Force | Out-Null
    if ($null -ne $value) { Set-ItemProperty -Path $keyPath -Name '(Default)' -Value $value }
  }

  # A file type of our own: friendly name, icon, and the command that opens it.
  Set-RegKey ${psQuote(PROGID_KEY)} 'מסמך PDF'
  Set-RegKey ${psQuote(PROGID_KEY + '\\DefaultIcon')} ${psQuote(icon + ',0')}
  Set-RegKey ${psQuote(PROGID_KEY + '\\shell\\open\\command')} ${psQuote(command)}
  Set-ItemProperty -Path ${psQuote(PROGID_KEY)} -Name 'FriendlyTypeName' -Value ${psQuote(APP_NAME)}

  # The executable itself, so it appears under "Open with → Choose another app".
  Set-RegKey ${psQuote(APP_KEY)} $null
  Set-ItemProperty -Path ${psQuote(APP_KEY)} -Name 'FriendlyAppName' -Value ${psQuote(APP_NAME)}
  Set-RegKey ${psQuote(APP_KEY + '\\DefaultIcon')} ${psQuote(icon + ',0')}
  Set-RegKey ${psQuote(APP_KEY + '\\shell\\open\\command')} ${psQuote(command)}
  New-Item -Path ${psQuote(APP_KEY + '\\SupportedTypes')} -Force | Out-Null
  Set-ItemProperty -Path ${psQuote(APP_KEY + '\\SupportedTypes')} -Name '.pdf' -Value ''

  # Offer it for .pdf files. The default program is left exactly as it was.
  New-Item -Path ${psQuote(OPEN_WITH_KEY)} -Force | Out-Null
  Set-ItemProperty -Path ${psQuote(OPEN_WITH_KEY)} -Name ${psQuote(PROGID)} -Value ([byte[]]@()) -Type None

  ${REFRESH_SHELL}
`);

console.log(`"${APP_NAME}" now appears when you right-click a PDF → "Open with".`);
console.log(`App: ${app.exe}`);
console.log('The default PDF program was not changed.');
