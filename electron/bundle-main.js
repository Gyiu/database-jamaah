const path = require('path');
const esbuild = require('esbuild');

esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, 'main.js')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: path.resolve(__dirname, '..', 'dist-electron', 'main.cjs'),
  external: ['electron', 'sql.js'],
});

console.log('Bundled dist-electron/main.cjs successfully.');
