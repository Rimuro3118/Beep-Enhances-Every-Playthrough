const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const build = require('../package.json').build;

// Regression: worker/ was unpacked out of app.asar while it requires ../lib/*, which lives only
// inside the asar, so the packaged worker died on start (sorter and conflict scan broken).
test('el worker no se desempaqueta lejos de lib/ que necesita', () => {
  const fuente = fs.readFileSync(path.join(raiz, 'worker', 'conflict-worker.js'), 'utf8');
  assert.match(fuente, /require\('\.\.\/lib\//);
  const unpack = [].concat(build.asarUnpack || []);
  assert.ok(!unpack.some((g) => g.startsWith('worker')), 'worker/ desempaquetado sin lib/');
});

test('el paquete incluye lib, worker y el núcleo kenshi-sorter', () => {
  for (const g of ['lib/**/*', 'worker/**/*']) assert.ok(build.files.includes(g), g);
  assert.ok(require('../package.json').dependencies['kenshi-sorter']);
  assert.ok(fs.existsSync(path.join(raiz, 'node_modules', 'kenshi-sorter', 'src', 'index.js')));
});
