const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compararSecciones, agruparGuardado, conteos, soloCambios, textoRespaldo, buscarMods } = require('../renderer/vista');

const ESPERADO = ['1', '1.1', '1.2', '2', '3', '3.1', '5.2', '7', '7.1', '9', '9.1', '9.8', '10', '10.1', '10.2', '11', '12'];

test('orden numérico de secciones: 1, 1.1, 2 … 9.8, 10, 10.1, 11, 12', () => {
  // Un objeto JS pondría '2', '11', '12' (claves enteras) antes que '1.1': aquí no.
  const obj = Object.fromEntries([...ESPERADO].reverse().map((c) => [c, true]));
  assert.deepEqual(Object.keys(obj).sort(compararSecciones), ESPERADO);
});

test('las secciones que la app recibe del núcleo están en orden numérico', async () => {
  const ks = await import('kenshi-sorter');
  const codigos = ks.cargarReglas().reglas.secciones.map((s) => s.codigo);
  assert.deepEqual([...codigos].sort(compararSecciones), codigos);
  assert.deepEqual(codigos.filter((c) => ESPERADO.includes(c)), ESPERADO);
});

test('agruparGuardado: respeta el orden de mods.cfg y abre grupo en cada cambio de sección', () => {
  const orden = ['[1]---UI---.mod', 'Ui.mod', 'Anim.mod', 'Raza.mod', 'Ui2.mod', 'Suelto.mod'];
  const detalle = [
    { archivo: '[1]---UI---.mod', seccion: '1' },
    { archivo: 'UI.mod', seccion: '1.1' },
    { archivo: 'Anim.mod', seccion: '2' },
    { archivo: 'Raza.mod', seccionSugerida: '3.1' },
    { archivo: 'Ui2.mod', seccionHeredada: '1.1' },
  ];
  const g = agruparGuardado(orden, detalle, [{ codigo: '1', nombre: 'UI y gráficos' }, { codigo: '1.1', nombre: 'UI' }]);
  assert.deepEqual(g.map((x) => [x.codigo, x.filas.map((f) => f.pos), x.mods]), [
    ['1', [1], 0], ['1.1', [2], 1], ['2', [3], 1], ['3.1', [4], 1], ['1.1', [5], 1], [null, [6], 1],
  ]);
  assert.equal(g[0].filas[0].separador, true);
  const p = agruparGuardado(['Raza.mod', 'Raza patch.mod', 'Otra.mod', 'Suelto patch.mod'], [
    { archivo: 'Raza.mod', seccion: '3.1' }, { archivo: 'Raza patch.mod', seccion: '9.1', padre: 'Raza.mod' },
    { archivo: 'Otra.mod', seccion: '3.1' }, { archivo: 'Suelto patch.mod', seccion: '9.1', padre: 'Lejos.mod' },
  ], []);
  assert.deepEqual(p.map((x) => [x.codigo, x.mods]), [['3.1', 3], ['9.1', 1]], 'el parche bajo su padre no abre grupo');
  assert.equal(g[1].nombre, 'UI');
});

test('conteos: un solo número de cambios, críticos, avisos y por confirmar', () => {
  const informe = {
    diff: { movidos: [{}, {}], activados: [{}], quitados: [] },
    avisos: [{ nivel: 'critico' }, { nivel: 'aviso' }, { nivel: 'aviso' }, { nivel: 'info' }],
    detalle: [{ porConfirmar: true }, {}],
  };
  assert.deepEqual(conteos(informe), { cambios: 3, criticos: 1, avisos: 2, porConfirmar: 1 });
  assert.deepEqual(conteos(null), { cambios: 0, criticos: 0, avisos: 0, porConfirmar: 0 });
});

test('soloCambios: pliega los tramos sin cambios con su rango', () => {
  const detalle = ['A', 'B', 'C', 'D', 'E'].map((x, i) => ({ archivo: `${x}.mod`, posicion: i + 1 }));
  const r = soloCambios(detalle, { movidos: [{ archivo: 'c.mod' }], activados: [{ archivo: 'E.mod' }] });
  assert.deepEqual(r.map((x) => (x.d ? x.d.archivo : `${x.sinCambios}:${x.desde}-${x.hasta}`)), ['2:1-2', 'C.mod', '1:4-4', 'E.mod']);
});

test('textoRespaldo: fecha y hora y qué contiene, nunca el nombre del .bak', () => {
  const T = { 'ordenador.respaldo_aplicar': 'antes de aplicar', 'ordenador.respaldo_restaurar': 'antes de restaurar', 'vista.nMods': '{n} mods', 'ordenador.respaldoSinFecha': 'Respaldo sin fecha' };
  const t = (k, p) => (T[k] || k).replace('{n}', p && p.n);
  const nombre = 'mods.cfg.20261208-174210.aplicar.bak';
  assert.equal(textoRespaldo({ nombre, fecha: '2026-12-08 17:42:10', motivo: 'aplicar', lineas: 31 }, t), '2026-12-08 17:42:10 · antes de aplicar · 31 mods');
  assert.equal(textoRespaldo({ nombre, fecha: '2026-12-08 17:50:00', motivo: 'restaurar', lineas: 31 }, t), '2026-12-08 17:50:00 · antes de restaurar · 31 mods');
  assert.equal(textoRespaldo({ nombre: 'mods.cfg.20261206-153651.bak', fecha: '2026-12-06 15:36:51', motivo: null }, t), '2026-12-06 15:36:51', 'viejo: solo fecha y hora');
  assert.ok(!textoRespaldo({ nombre, fecha: null, motivo: null }, t).includes('.bak'));
});

test('700 mods: agrupar y plegar en poco tiempo', () => {
  const orden = Array.from({ length: 700 }, (_, i) => `M${i}.mod`);
  const detalle = orden.map((archivo, i) => ({ archivo, posicion: i + 1, seccion: ESPERADO[Math.floor(i / 42)] }));
  const t0 = performance.now();
  const g = agruparGuardado(orden, detalle, []);
  soloCambios(detalle, { movidos: detalle.filter((_, i) => i % 17 === 0), activados: [] });
  assert.equal(g.reduce((n, x) => n + x.filas.length, 0), 700);
  assert.ok(performance.now() - t0 < 100);
});

test('buscarMods: todas las palabras, sin mayúsculas, el nombre que empieza así primero', () => {
  const items = [
    { archivo: 'Better Hives.mod' },
    { archivo: 'Hive Overhaul.mod', titulo: 'Hives rework' },
    { archivo: 'Dark UI.mod' },
    { archivo: 'Cosas.mod', titulo: 'Hive armor pack' },
    { archivo: 'Archive tools.mod' },
  ];
  const nombres = (q, max) => buscarMods(items, q, max).map((x) => x.archivo);
  assert.deepEqual(nombres('hive'), ['Hive Overhaul.mod', 'Better Hives.mod', 'Archive tools.mod', 'Cosas.mod']);
  assert.deepEqual(nombres('HIVE armor'), ['Cosas.mod'], 'también busca en el título');
  assert.deepEqual(nombres('ui dark'), ['Dark UI.mod'], 'palabras en cualquier orden');
  assert.deepEqual(nombres('hive', 2), ['Hive Overhaul.mod', 'Better Hives.mod']);
  assert.deepEqual(nombres('   '), []);
  assert.deepEqual(nombres('[1]'), [], 'caracteres de regex no rompen');
  assert.deepEqual(nombres('.mod'), [], 'la extensión no cuenta');
});
