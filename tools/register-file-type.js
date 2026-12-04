/**
 * Adds "Adobe for desktop" to the Windows "Open with" list for PDF files.
 *
 *   npm run register-pdf      register
 *   npm run unregister-pdf    undo
 *
 * Everything is written under HKEY_CURRENT_USER only — no administrator
 * rights and nothing machine-wide. The default PDF program is NOT changed:
 * the UserChoice key, which decides what a double click opens, is never
 * touched. This only adds our app as one more option under "Open with".
 *
 * Four things have to line up for Windows to offer an app:
 *   1. a ProgID               — the file type, its icon and its open command
 *   2. Applications\<exe>     — the program itself, with SupportedTypes
 *   3. Classes\.pdf\OpenWithProgids   — the type is offered for .pdf
 *   4. Explorer's own FileExts store  — the list the shell menu reads from
 * Registering the app's Capabilities on top of that also makes it show up in
 * Settings → Default apps.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const APP_NAME = 'Adobe for desktop';
const EXE_NAME = `${APP_NAME}.exe`;
const PROGID = 'AdobeForDesktop.pdf';
const root = path.join(__dirname, '..');
const remove = process.argv.includes('--remove');

const CLASSES = 'HKCU:\\Software\\Classes';
const PROGID_KEY = `${CLASSES}\\${PROGID}`;
const APP_KEY = `${CLASSES}\\Applications\\${EXE_NAME}`;
const OPEN_WITH_PROGIDS = `${CLASSES}\\.pdf\\OpenWithProgids`;
const CAPABILITIES_KEY = 'HKCU:\\Software\\AdobeForDesktop\\Capabilities';
const REGISTERED_APPS = 'HKCU:\\Software\\RegisteredApplications';
const FILE_EXTS = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf';
const VERB_KEY = `${CLASSES}\\SystemFileAssociations\\.pdf\\shell\\AdobeForDesktop.Open`;
const UNINSTALL_KEY =
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AdobeForDesktop';

if (process.platform !== 'win32') {
  console.log('This only applies to Windows — skipping.');
  process.exit(0);
}

function findApp() {
  const outDir = path.join(root, 'out');
  if (!fs.existsSync(outDir)) return null;
  for (const entry of fs.readdirSync(outDir)) {
    const dir = path.join(outDir, entry);
    const exe = path.join(dir, EXE_NAME);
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
    Remove-Item -Path 'HKCU:\\Software\\AdobeForDesktop' -Recurse -Force
    Remove-Item -Path ${psQuote(VERB_KEY)} -Recurse -Force
    Remove-Item -Path ${psQuote(UNINSTALL_KEY)} -Recurse -Force
    Remove-ItemProperty -Path ${psQuote(OPEN_WITH_PROGIDS)} -Name ${psQuote(PROGID)} -Force
    Remove-ItemProperty -Path ${psQuote(REGISTERED_APPS)} -Name ${psQuote(APP_NAME)} -Force
    Remove-ItemProperty -Path ${psQuote(FILE_EXTS + '\\OpenWithProgids')} -Name ${psQuote(PROGID)} -Force

    # Drop our entry from Explorer's "open with" MRU list.
    $owl = ${psQuote(FILE_EXTS + '\\OpenWithList')}
    if (Test-Path $owl) {
      $key = Get-Item $owl
      foreach ($name in @($key.Property)) {
        if ($name -eq 'MRUList') { continue }
        if ((Get-ItemProperty -Path $owl -Name $name).$name -eq ${psQuote(EXE_NAME)}) {
          Remove-ItemProperty -Path $owl -Name $name -Force
          $mru = (Get-ItemProperty -Path $owl -Name 'MRUList').MRUList
          if ($mru) { Set-ItemProperty -Path $owl -Name 'MRUList' -Value ($mru -replace [regex]::Escape($name), '') }
        }
      }
    }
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

const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

// "Uninstall" undoes this registration; it never deletes the app itself.
const nodeExe = fs.existsSync('C:\\Program Files\\nodejs\\node.exe')
  ? 'C:\\Program Files\\nodejs\\node.exe'
  : process.execPath;
const uninstallCommand = `"${nodeExe}" "${path.join(__dirname, 'register-file-type.js')}" --remove`;

powershell(`
  $ErrorActionPreference = 'Stop'

  function Initialize-RegKey($keyPath) {
    if (-not (Test-Path $keyPath)) { New-Item -Path $keyPath -Force | Out-Null }
  }

  function Set-RegKey($keyPath, $value) {
    Initialize-RegKey $keyPath
    if ($null -ne $value) { Set-ItemProperty -Path $keyPath -Name '(Default)' -Value $value }
  }

  # 1. A file type of our own: friendly name, icon, and the command that opens it.
  Set-RegKey ${psQuote(PROGID_KEY)} 'מסמך PDF'
  Set-RegKey ${psQuote(PROGID_KEY + '\\DefaultIcon')} ${psQuote(icon + ',0')}
  Set-RegKey ${psQuote(PROGID_KEY + '\\shell\\open\\command')} ${psQuote(command)}
  Set-ItemProperty -Path ${psQuote(PROGID_KEY)} -Name 'FriendlyTypeName' -Value ${psQuote(APP_NAME)}

  # 2. The executable itself, so it appears under "Choose another app".
  Set-RegKey ${psQuote(APP_KEY)} $null
  Set-ItemProperty -Path ${psQuote(APP_KEY)} -Name 'FriendlyAppName' -Value ${psQuote(APP_NAME)}
  Set-RegKey ${psQuote(APP_KEY + '\\DefaultIcon')} ${psQuote(icon + ',0')}
  Set-RegKey ${psQuote(APP_KEY + '\\shell\\open\\command')} ${psQuote(command)}
  Initialize-RegKey ${psQuote(APP_KEY + '\\SupportedTypes')}
  Set-ItemProperty -Path ${psQuote(APP_KEY + '\\SupportedTypes')} -Name '.pdf' -Value ''

  # 3. Offer the type for .pdf. The default program is left exactly as it was.
  Initialize-RegKey ${psQuote(OPEN_WITH_PROGIDS)}
  Set-ItemProperty -Path ${psQuote(OPEN_WITH_PROGIDS)} -Name ${psQuote(PROGID)} -Value ([byte[]]@()) -Type None

  # 4. Explorer keeps its own per-user list, and that is what the shell menu
  #    actually reads. Without this the app never shows up in "Open with".
  Initialize-RegKey ${psQuote(FILE_EXTS + '\\OpenWithProgids')}
  Set-ItemProperty -Path ${psQuote(FILE_EXTS + '\\OpenWithProgids')} -Name ${psQuote(PROGID)} -Value ([byte[]]@()) -Type None

  $owl = ${psQuote(FILE_EXTS + '\\OpenWithList')}
  Initialize-RegKey $owl
  $used = @(Get-Item $owl | Select-Object -ExpandProperty Property) | Where-Object { $_ -ne 'MRUList' }
  $letter = $null
  foreach ($name in $used) {
    if ((Get-ItemProperty -Path $owl -Name $name).$name -eq ${psQuote(EXE_NAME)}) { $letter = $name }
  }
  if (-not $letter) {
    foreach ($candidate in [char[]]'abcdefghijklmnopqrstuvwxyz') {
      if ($used -notcontains [string]$candidate) { $letter = [string]$candidate; break }
    }
    Set-ItemProperty -Path $owl -Name $letter -Value ${psQuote(EXE_NAME)}
  }
  $mru = (Get-ItemProperty -Path $owl -Name 'MRUList' -ErrorAction SilentlyContinue).MRUList
  if (-not $mru) { $mru = '' }
  if ($mru -notlike ('*' + $letter + '*')) { Set-ItemProperty -Path $owl -Name 'MRUList' -Value ($mru + $letter) }

  # 5. Advertise the app so it also shows in Settings -> Default apps.
  Initialize-RegKey ${psQuote(CAPABILITIES_KEY)}
  Set-ItemProperty -Path ${psQuote(CAPABILITIES_KEY)} -Name 'ApplicationName' -Value ${psQuote(APP_NAME)}
  Set-ItemProperty -Path ${psQuote(CAPABILITIES_KEY)} -Name 'ApplicationDescription' -Value 'עורך PDF — פתיחה, עריכה, חתימה, מיזוג ופיצול'
  Set-ItemProperty -Path ${psQuote(CAPABILITIES_KEY)} -Name 'ApplicationIcon' -Value ${psQuote(icon + ',0')}
  Initialize-RegKey ${psQuote(CAPABILITIES_KEY + '\\FileAssociations')}
  Set-ItemProperty -Path ${psQuote(CAPABILITIES_KEY + '\\FileAssociations')} -Name '.pdf' -Value ${psQuote(PROGID)}
  Initialize-RegKey ${psQuote(REGISTERED_APPS)}
  Set-ItemProperty -Path ${psQuote(REGISTERED_APPS)} -Name ${psQuote(APP_NAME)} -Value 'Software\\AdobeForDesktop\\Capabilities'

  # 6. A context-menu verb of our own, directly on the PDF file type.
  #    Windows 11's "Open with" dialog identifies programs by the version
  #    information compiled into the .exe, and ours still reads "Electron"
  #    because Smart App Control refuses to run a rebranded binary. This verb
  #    does not go through that resolver, so it always shows up — under
  #    "Show more options" in the Windows 11 context menu.
  Set-RegKey ${psQuote(VERB_KEY)} $null
  Set-ItemProperty -Path ${psQuote(VERB_KEY)} -Name 'MUIVerb' -Value 'פתיחה ב-Adobe for desktop'
  Set-ItemProperty -Path ${psQuote(VERB_KEY)} -Name 'Icon' -Value ${psQuote(icon + ',0')}
  Set-RegKey ${psQuote(VERB_KEY + '\\command')} ${psQuote(command)}

  # 7. Register as an installed program, so Windows lists it in
  #    Settings -> Installed apps like any other desktop application.
  Initialize-RegKey ${psQuote(UNINSTALL_KEY)}
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'DisplayName' -Value ${psQuote(APP_NAME)}
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'DisplayIcon' -Value ${psQuote(icon)}
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'DisplayVersion' -Value ${psQuote(version)}
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'Publisher' -Value 'Guy Ashar'
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'InstallLocation' -Value ${psQuote(app.dir)}
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'UninstallString' -Value ${psQuote(uninstallCommand)}
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'NoModify' -Value 1 -Type DWord
  Set-ItemProperty -Path ${psQuote(UNINSTALL_KEY)} -Name 'NoRepair' -Value 1 -Type DWord

  ${REFRESH_SHELL}
`);

console.log(`"${APP_NAME}" registered for PDF files.`);
console.log(`App: ${app.exe}`);
console.log('');
console.log('Right-click a PDF → "Show more options" → "פתיחה ב-Adobe for desktop".');
console.log('The default PDF program was not changed.');
