// Bridge to the kenshi-sorter core (lib/ordenador.js) against a fake Kenshi install in a temp
// folder with synthetic .mod files. Never touches a real install.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ordenador = require('../lib/ordenador');

const GENERADOR = pathToFileURL(path.join(__dirname, '..', 'node_modules', 'kenshi-sorter', 'test', 'helpers', 'generador-mod.js')).href;

async function instalacion() {
  const { escribirMod, registros } = await import(GENERADOR);
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'beep-ord-'));
  const juego = path.join(raiz, 'Kenshi');
  fs.mkdirSync(path.join(juego, 'data'), { recursive: true });
  const mod = (nombre, def) => {
    const dir = path.join(juego, 'mods', nombre.replace(/\.mod$/, ''));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, nombre), escribirMod(def));
  };
  mod('Armaduras.mod', { registros: registros('ARMOUR', 'Armaduras.mod', 30) });
  mod('Armaduras patch.mod', { dependencias: ['Armaduras.mod'], registros: registros('ARMOUR', 'Armaduras.mod', 5) });
  mod('Peinados.mod', { registros: registros('HEAD', 'Peinados.mod', 30) });
  fs.writeFileSync(path.join(juego, 'data', 'mods.cfg'), 'Armaduras patch.mod\r\nArmaduras.mod\r\nPeinados.mod\r\n');
  return { juego, dirCache: path.join(raiz, 'datos', 'cache'), rutaOverrides: path.join(raiz, 'datos', 'overrides.json'), cfg: path.join(juego, 'data', 'mods.cfg') };
}

test('analizarOrden: propuesta con clave de overrides por fila, secciones y código', async () => {
  const x = await instalacion();
  const a = await ordenador.analizarOrden({ gamePath: x.juego, dirCache: x.dirCache, rutaOverrides: x.rutaOverrides });
  assert.deepEqual(a.lineas, ['Peinados.mod', 'Armaduras.mod', 'Armaduras patch.mod']);
  const parche = a.detalle.find((d) => d.archivo === 'Armaduras patch.mod');
  assert.equal(parche.padre, 'Armaduras.mod');
  assert.equal(parche.nivel, 1);
  assert.equal(parche.clave, 'armaduras patch.mod');
  assert.equal(parche.override, false);
  assert.match(a.ficha, /^[0-9a-f]{10}$/);
  assert.ok(a.secciones.some((s) => s.codigo === '9'));
  assert.ok(a.conflictos && a.conflictos.propuesto.supuestos.verificado === false);
  assert.equal(fs.readFileSync(x.cfg, 'utf8'), 'Armaduras patch.mod\r\nArmaduras.mod\r\nPeinados.mod\r\n', 'analizar no escribe');
});

test('cambiarOverride: sección, después de, fijar, quitar', async () => {
  const x = await instalacion();
  let d = await ordenador.cambiarOverride(x.rutaOverrides, 'peinados.mod', { seccion: '3.2' });
  assert.equal(d.mods['peinados.mod'].seccion, '3.2');
  d = await ordenador.cambiarOverride(x.rutaOverrides, 'peinados.mod', { despuesDe: 'Armaduras.mod' });
  assert.deepEqual(d.mods['peinados.mod'].despuesDe, ['Armaduras.mod']);
  d = await ordenador.cambiarOverride(x.rutaOverrides, 'peinados.mod', { quitarDespuesDe: 'Armaduras.mod' });
  assert.equal(d.mods['peinados.mod'].despuesDe, undefined);
  d = await ordenador.cambiarOverride(x.rutaOverrides, 'peinados.mod', { fijar: true, archivo: 'Peinados.mod', ordenActual: ['Armaduras.mod', 'Peinados.mod'] });
  assert.equal(d.mods['peinados.mod'].fijadoBajo, 'Armaduras.mod');
  d = await ordenador.cambiarOverride(x.rutaOverrides, 'peinados.mod', { fijar: false });
  assert.equal(d.mods['peinados.mod'].fijar, undefined);
  d = await ordenador.cambiarOverride(x.rutaOverrides, 'peinados.mod', null);
  assert.equal(d.mods['peinados.mod'], undefined);
  await assert.rejects(ordenador.cambiarOverride(x.rutaOverrides, 'x', { raro: 1 }), /no reconocido/);
});

test('aplicarOrden exige el código; escribe con respaldo y se puede restaurar', async () => {
  const x = await instalacion();
  const a = await ordenador.analizarOrden({ gamePath: x.juego, dirCache: x.dirCache, rutaOverrides: x.rutaOverrides });
  const cerrado = { abierto: () => false };
  await assert.rejects(ordenador.aplicarOrden(x.juego, a.lineas, '0000000000', cerrado), /código de confirmación/);
  await assert.rejects(ordenador.aplicarOrden(x.juego, a.lineas, a.ficha, { abierto: () => true }), /Kenshi está abierto/);
  const r = await ordenador.aplicarOrden(x.juego, a.lineas, a.ficha, cerrado);
  assert.match(r.respaldo, /^mods\.cfg\.\d{8}-\d{6}\.aplicar\.bak$/);
  assert.equal(fs.readFileSync(x.cfg, 'utf8'), 'Peinados.mod\r\nArmaduras.mod\r\nArmaduras patch.mod\r\n', 'conserva CRLF');
  const lista = await ordenador.listarRespaldos(x.juego);
  assert.deepEqual(lista.map((b) => b.lineas), [3]);
  await assert.rejects(ordenador.restaurar(x.juego, '../mods.cfg'), /no válido/);
  const rest = await ordenador.restaurar(x.juego, lista[0].nombre, { ...cerrado, fecha: new Date(2030, 0, 1) });
  assert.equal(rest.lineas, 3);
  assert.equal(fs.readFileSync(x.cfg, 'utf8'), 'Armaduras patch.mod\r\nArmaduras.mod\r\nPeinados.mod\r\n');
  // Punto 3/4: cada respaldo trae fecha y hora y qué contiene; el nuevo es «antes de restaurar».
  const despues = await ordenador.listarRespaldos(x.juego);
  assert.deepEqual(despues.map((b) => [b.fecha, b.motivo]), [['2030-01-01 00:00:00', 'restaurar'], [lista[0].fecha, 'aplicar']]);
  assert.match(lista[0].fecha, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
});

test('respaldos viejos sin motivo: solo fecha y hora', async () => {
  const x = await instalacion();
  fs.copyFileSync(x.cfg, path.join(path.dirname(x.cfg), 'mods.cfg.20261206-153651.bak'));
  assert.deepEqual(await ordenador.listarRespaldos(x.juego), [{ nombre: 'mods.cfg.20261206-153651.bak', fecha: '2026-12-06 15:36:51', motivo: null, lineas: 3 }]);
});

test('informeDecisiones: decisión, ids y lo que BEEP sugería; claves sin análisis se conservan', () => {
  const overrides = { mods: { 123: { seccion: '5.1' }, 'local.mod': { despuesDe: ['x.mod'] } } };
  const detalle = [{ clave: '123', archivo: 'A.mod', workshopId: '123', titulo: 'A', sugerencia: { seccion: '7.1', confianza: 'baja', explicacion: 'Crea 3 armaduras → Armaduras' } }];
  const r = ordenador.informeDecisiones(overrides, detalle, { app: 'BEEP test', fecha: 'F' });
  assert.equal(r.formato, 'beep-decisiones');
  assert.deepEqual(r.decisiones, [
    { clave: '123', workshopId: '123', archivo: 'A.mod', titulo: 'A', decision: { seccion: '5.1' }, sugerenciaBEEP: { seccion: '7.1', confianza: 'baja', explicacion: 'Crea 3 armaduras → Armaduras' } },
    { clave: 'local.mod', workshopId: null, archivo: 'local.mod', titulo: null, decision: { despuesDe: ['x.mod'] }, sugerenciaBEEP: null },
  ]);
});

test('analizarOrden: cada fila trae su explicación clara y si se colocó sola', async () => {
  const x = await instalacion();
  const a = await ordenador.analizarOrden({ gamePath: x.juego, dirCache: x.dirCache, rutaOverrides: x.rutaOverrides, red: false });
  for (const d of a.detalle) {
    assert.equal(typeof d.explicacion, 'string');
    assert.match(d.explicacion, / → /);
    assert.equal(typeof d.automatico, 'boolean');
  }
  assert.deepEqual(a.checklist, [], 'checklist "Antes de jugar" presente (vacía sin datos del Workshop)');
});

test('analizarOrden: si Steam limitó hace poco, no se le pregunta y se avisa', async () => {
  const x = await instalacion();
  const rutaWs = path.join(x.dirCache, '..', 'workshop.json');
  fs.mkdirSync(path.dirname(rutaWs), { recursive: true });
  fs.writeFileSync(rutaWs, JSON.stringify({ _meta: { limitadoHasta: Date.now() + 60_000 } }));
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = () => assert.fail('no debe llamar a Steam durante la pausa');
  try {
    const a = await ordenador.analizarOrden({ gamePath: x.juego, dirCache: x.dirCache, rutaOverrides: x.rutaOverrides });
    assert.ok(a.avisos.some((v) => v.tipo === 'steam-limitado'));
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('analizarOrden: no espera a Steam; ordena con la caché y actualiza en segundo plano', async () => {
  const x = await instalacion();
  const { escribirMod, registros } = await import(GENERADOR);
  const workshop = path.join(path.dirname(x.juego), 'workshop');
  fs.mkdirSync(path.join(workshop, '123456'), { recursive: true });
  fs.writeFileSync(path.join(workshop, '123456', 'W.mod'), escribirMod({ registros: registros('ARMOUR', 'W.mod', 3) }));
  let soltar;
  const pendiente = new Promise((ok) => { soltar = ok; });
  const llamadas = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url) => {
    llamadas.push(String(url));
    await pendiente; // Steam is slow: the analysis must not wait for it
    return { status: 200, ok: true, text: async () => JSON.stringify({ response: { publishedfiledetails: [{ publishedfileid: '123456', result: 1, title: 'W' }] } }) };
  };
  try {
    const a = await ordenador.analizarOrden({ gamePath: x.juego, steamModsPath: workshop, dirCache: x.dirCache, rutaOverrides: x.rutaOverrides });
    assert.ok(a.detalle.length >= 3, 'el análisis terminó con Steam todavía sin responder');
    assert.equal(llamadas.length, 1, 'la actualización ya empezó');
    soltar();
    await ordenador.refrescarEnSegundoPlano(); // the refresh in flight
    const cache = JSON.parse(fs.readFileSync(path.join(x.dirCache, '..', 'workshop.json'), 'utf8'));
    assert.equal(cache['123456'].title, 'W', 'la caché queda lista para el próximo análisis');
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
