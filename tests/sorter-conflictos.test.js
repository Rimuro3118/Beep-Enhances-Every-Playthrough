const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { analizarConflictos, nivelDe } = require('../lib/sorter/analizador-conflictos');
const { leerOverrides, guardarOverrides, ponerOverride, claveOverride } = require('../lib/sorter/overrides');
const { saveLoadOrder, restoreLoadOrder, listarRespaldos } = require('../lib/load-order');
const { reglas } = require('./sorter-helpers');

const t = (type, id, key, value, datos) => ({ type, name: id.toUpperCase(), id, key, value, ...(datos ? { datos } : {}) });

test('mismo campo con valores distintos = conflicto; gana el último', () => {
  const r = analizarConflictos(
    [
      { filename: 'A.mod', touches: [t('WEAPON', '1-x.mod', 'damage', '10'), t('WEAPON', '1-x.mod', 'weight', '3')] },
      { filename: 'B.mod', touches: [t('WEAPON', '1-x.mod', 'damage', '20'), t('WEAPON', '1-x.mod', 'price', '9')] },
    ],
    reglas,
  );
  assert.deepEqual(r.resumen, { verde: 1, ambar: 0, rojo: 0, objetos: 1 });
  assert.equal(r.conflictos[0].campo, 'damage');
  assert.equal(r.conflictos[0].gana, 'B.mod');
  assert.deepEqual(r.pares, [{ a: 'A.mod', b: 'B.mod', gana: 'B.mod', campos: 1, nivel: 'verde' }]);
});

test('campos distintos, valores iguales o entradas de lista distintas no chocan', () => {
  const r = analizarConflictos(
    [
      { filename: 'A.mod', touches: [t('WEAPON', '1-x.mod', 'weight', '3'), t('VENDOR_LIST', '2-x.mod', 'ref:items:9-x.mod', '9-x.mod', '1,0,0')] },
      { filename: 'B.mod', touches: [t('WEAPON', '1-x.mod', 'damage', '20'), t('WEAPON', '1-x.mod', 'weight', '3'), t('VENDOR_LIST', '2-x.mod', 'ref:items:8-x.mod', '8-x.mod', '1,0,0')] },
    ],
    reglas,
  );
  assert.equal(r.conflictos.length, 0);
});

test('entradas de lista con cantidades distintas sí chocan; el semáforo usa el tipo', () => {
  const r = analizarConflictos(
    [
      { filename: 'A.mod', touches: [t('VENDOR_LIST', '2-x.mod', 'ref:items:9-x.mod', '9-x.mod', '5,0,0'), t('DIALOGUE', '3-x.mod', 'text', 'hola')] },
      { filename: 'B.mod', touches: [t('VENDOR_LIST', '2-x.mod', 'ref:items:9-x.mod', '9-x.mod', '1,0,0'), t('DIALOGUE', '3-x.mod', 'text', 'adiós'), t('RACE', '4-x.mod', 'speed', '1')] },
      { filename: 'C.mod', touches: [t('RACE', '4-x.mod', 'speed', '2')] },
    ],
    reglas,
  );
  assert.deepEqual(r.resumen, { verde: 1, ambar: 1, rojo: 1, objetos: 3 });
  assert.equal(r.conflictos[0].nivel, 'rojo', 'los críticos primero');
  assert.equal(r.conflictos.find((x) => x.tipo === 'VENDOR_LIST').campo, 'items → 9-x.mod');
  assert.equal(nivelDe('TIPO_RARO', reglas), 'ambar');
});

test('overrides: guardar, leer y limpiar', () => {
  const ruta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'beep-ov-')), 'overrides.json');
  assert.deepEqual(leerOverrides(ruta), { version: 1, mods: {} }, 'sin archivo = vacío');
  let d = ponerOverride(leerOverrides(ruta), '123', { seccion: '7.1', despuesDe: ['X.mod'] });
  d = ponerOverride(d, 'b.mod', { fijar: true });
  guardarOverrides(ruta, d);
  assert.deepEqual(leerOverrides(ruta).mods, { 123: { seccion: '7.1', despuesDe: ['X.mod'] }, 'b.mod': { fijar: true } });
  guardarOverrides(ruta, ponerOverride(leerOverrides(ruta), '123', null));
  assert.deepEqual(Object.keys(leerOverrides(ruta).mods), ['b.mod']);
  assert.equal(claveOverride({ workshopId: '5', filename: 'A.mod' }), '5');
  assert.equal(claveOverride({ workshopId: null, filename: 'A.mod' }), 'a.mod');
});

test('mods.cfg: .bak, historial limitado a 10, escritura atómica y restaurar', () => {
  const juego = fs.mkdtempSync(path.join(os.tmpdir(), 'beep-cfg-'));
  const hist = path.join(juego, 'historial');
  fs.mkdirSync(path.join(juego, 'data'));
  const cfg = path.join(juego, 'data', 'mods.cfg');
  fs.writeFileSync(cfg, 'Original.mod');

  let r = saveLoadOrder(juego, ['A.mod', 'B.mod'], { historialDir: hist, ahora: new Date(2026, 0, 1, 10, 0, 0) });
  assert.equal(r.success, true);
  assert.equal(fs.readFileSync(cfg, 'utf8'), 'A.mod\r\nB.mod');
  assert.equal(fs.readFileSync(path.join(juego, 'data', 'mods.cfg.bak'), 'utf8'), 'Original.mod');
  assert.equal(fs.readFileSync(r.historial, 'utf8'), 'Original.mod');
  assert.deepEqual(fs.readdirSync(path.join(juego, 'data')).filter((f) => f.endsWith('.tmp')), [], 'sin temporales');

  for (let k = 1; k <= 12; k++) saveLoadOrder(juego, [`M${k}.mod`], { historialDir: hist, ahora: new Date(2026, 0, 1, 11, 0, k) });
  assert.equal(listarRespaldos(hist).length, 10);

  r = restoreLoadOrder(juego, path.join(juego, 'data', 'mods.cfg.bak'), { historialDir: hist });
  assert.equal(r.success, true);
  assert.equal(fs.readFileSync(cfg, 'utf8'), 'M11.mod');
});
