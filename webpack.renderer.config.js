const path = require('path');
const CopyWebpackPlugin = require('copy-webpack-plugin');

const rules = [
  {
    test: /\.tsx?$/,
    exclude: /node_modules/,
    use: { loader: 'ts-loader', options: { transpileOnly: true } },
  },
  {
    test: /\.css$/,
    use: [
      'style-loader',
      'css-loader',
      'postcss-loader',
    ],
  },
  {
    test: /\.(png|jpe?g|gif|svg|woff2?|eot|ttf|otf)$/,
    type: 'asset/resource',
  },
];

module.exports = {
  module: { rules },
  plugins: [
    new CopyWebpackPlugin({
      patterns: [
        {
          from: path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps'),
          to: 'cmaps',
        },
        {
          from: path.resolve(__dirname, 'node_modules/pdfjs-dist/standard_fonts'),
          to: 'standard_fonts',
        },
      ],
    }),
  ],
  resolve: {
    extensions: ['.js', '.ts', '.tsx', '.css', '.json'],
    fallback: {
      canvas: false,
      path: false,
      fs: false,
      http: false,
      https: false,
      url: false,
      zlib: false,
      stream: false,
    },
  },
};
