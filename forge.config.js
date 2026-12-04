const path = require('path');

const ICON = path.join(__dirname, 'assets', 'icon'); // packager appends .ico / .icns / .png

module.exports = {
  packagerConfig: {
    name: 'Adobe for desktop',
    executableName: 'Adobe for desktop',
    icon: ICON,
    asar: true,
    appCopyright: `Copyright © ${new Date().getFullYear()} Guy Ashar`,
    win32metadata: {
      CompanyName: 'Guy Ashar',
      FileDescription: 'Adobe for desktop — PDF editor',
      ProductName: 'Adobe for desktop',
      InternalName: 'Adobe for desktop',
    },
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'AdobeForDesktop',
        setupExe: 'Adobe for desktop Setup.exe',
        shortcutName: 'Adobe for desktop',
        setupIcon: path.join(__dirname, 'assets', 'icon.ico'),
        iconUrl: 'file:///' + path.join(__dirname, 'assets', 'icon.ico').split(path.sep).join('/'),
      },
    },
    { name: '@electron-forge/maker-zip', platforms: ['darwin'] },
    {
      name: '@electron-forge/maker-deb',
      config: { options: { icon: path.join(__dirname, 'assets', 'icon.png') } },
    },
    {
      name: '@electron-forge/maker-rpm',
      config: { options: { icon: path.join(__dirname, 'assets', 'icon.png') } },
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-webpack',
      config: {
        mainConfig: './webpack.main.config.js',
        renderer: {
          config: './webpack.renderer.config.js',
          entryPoints: [
            {
              html: './src/renderer/index.html',
              js: './src/renderer/index.tsx',
              name: 'main_window',
              preload: {
                js: './src/preload/preload.ts',
              },
            },
          ],
        },
      },
    },
  ],
};
