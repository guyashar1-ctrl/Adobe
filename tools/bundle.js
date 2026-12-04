/**
 * Production webpack build for the packaged app.
 *
 * Mirrors what @electron-forge/plugin-webpack does for `package`, but runs
 * standalone so the build does not depend on electron-packager (which cannot
 * run on this machine). Output layout, which main.ts relies on:
 *
 *   .webpack/prod/main/index.js
 *   .webpack/prod/renderer/main_window/{index.html,index.js,preload.js}
 *   .webpack/prod/renderer/{cmaps,standard_fonts,<hashed fonts>}
 */
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');

const root = path.join(__dirname, '..');
const out = path.join(root, '.webpack', 'prod');

const mainConfig = require(path.join(root, 'webpack.main.config.js'));
const rendererConfig = require(path.join(root, 'webpack.renderer.config.js'));

/** In production the main bundle resolves its siblings on disk. */
const ENTRY_DEFINES = {
  MAIN_WINDOW_WEBPACK_ENTRY:
    "`file://${require('path').resolve(__dirname, '..', 'renderer', 'main_window', 'index.html')}`",
  MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY:
    "require('path').resolve(__dirname, '..', 'renderer', 'main_window', 'preload.js')",
};

const main = {
  ...mainConfig,
  mode: 'production',
  target: 'electron-main',
  devtool: 'source-map',
  output: { path: path.join(out, 'main'), filename: 'index.js' },
  plugins: [...(mainConfig.plugins || []), new webpack.DefinePlugin(ENTRY_DEFINES)],
};

const renderer = {
  ...rendererConfig,
  mode: 'production',
  target: 'web',
  devtool: 'source-map',
  entry: { main_window: path.join(root, 'src', 'renderer', 'index.tsx') },
  output: {
    path: path.join(out, 'renderer'),
    filename: '[name]/index.js',
    assetModuleFilename: '[contenthash][ext]',
    publicPath: '../',
  },
  plugins: [
    ...(rendererConfig.plugins || []),
    new HtmlWebpackPlugin({
      template: path.join(root, 'src', 'renderer', 'index.html'),
      filename: 'main_window/index.html',
      chunks: ['main_window'],
    }),
  ],
};

const preload = {
  mode: 'production',
  target: 'electron-preload',
  devtool: 'source-map',
  entry: path.join(root, 'src', 'preload', 'preload.ts'),
  module: { rules: rendererConfig.module.rules },
  resolve: rendererConfig.resolve,
  output: { path: path.join(out, 'renderer', 'main_window'), filename: 'preload.js' },
};

function run(name, config) {
  return new Promise((resolve, reject) => {
    process.stdout.write(`  building ${name}...`);
    webpack(config, (err, stats) => {
      if (err) return reject(err);
      if (stats.hasErrors()) {
        process.stdout.write(' failed\n');
        return reject(new Error(stats.toString({ colors: false, all: false, errors: true })));
      }
      const warnings = stats.compilation.warnings.length;
      process.stdout.write(` ok${warnings ? ` (${warnings} warnings)` : ''}\n`);
      resolve();
    });
  });
}

(async () => {
  console.log('\nBuilding production bundles');
  require('fs').rmSync(out, { recursive: true, force: true });
  await run('main', main);
  await run('renderer', renderer);
  await run('preload', preload);
  console.log('');
})().catch((err) => {
  console.error('\n✖ Bundle failed:\n' + err.message + '\n');
  process.exit(1);
});
