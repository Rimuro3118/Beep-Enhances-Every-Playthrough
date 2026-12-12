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

// main.js / preload.js are not loaded by any other test: a syntax error there only shows when the
// app starts, so check them here.
test('main.js, preload.js y los scripts del renderer compilan', () => {
  const { execFileSync } = require('node:child_process');
  for (const f of ['main.js', 'preload.js', 'worker/conflict-worker.js', 'renderer/app.js', 'renderer/ordenador.js', 'renderer/principal.js', 'renderer/vista.js']) {
    execFileSync(process.execPath, ['--check', path.join(raiz, f)]);
  }
});

// Nuestra versión nunca se actualiza sola desde el GitHub de Derthi: una actualización
// automática reemplazaría esta app por la original.
test('no busca ni instala actualizaciones del repo original', () => {
  assert.ok(!fs.existsSync(path.join(raiz, 'lib', 'updater.js')));
  for (const f of ['main.js', 'preload.js', 'renderer/app.js', 'renderer/index.html', 'package.json']) {
    const fuente = fs.readFileSync(path.join(raiz, f), 'utf8');
    assert.doesNotMatch(fuente, /api\.github\.com|releases\/latest|check-for-update|download-update|checkForUpdate|update-btn|github\.com\/Derthi/, f);
  }
});

test('la licencia MIT y el copyright de Derthi van junto al .exe', () => {
  assert.match(fs.readFileSync(path.join(raiz, 'LICENSE'), 'utf8'), /MIT License[\s\S]*Copyright \(c\) 2026 Derthi/);
  assert.ok([].concat(build.extraFiles || []).includes('LICENSE'), 'LICENSE no está en build.extraFiles');
});
