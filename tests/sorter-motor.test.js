const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildSignals, origenDe } = require('../lib/sorter/parser');
const { compileRules, classify } = require('../lib/sorter/motor-reglas');
const reglasReales = require('../lib/sorter/secciones.json');
const { reglas, c, item, sig } = require('./sorter-helpers');

test('Parser: origen, registros nuevos frente a editados y externos', () => {
  assert.equal(origenDe('123-gamedata.base'), 'gamedata.base');
  assert.equal(origenDe('raro'), '');
  const s = sig({
    items: [...item('RACE', 'Mod.mod', 2), ...item('RACE', 'gamedata.base'), ...item('HEAD', 'Pelo.mod')],
    origenesBase: new Set(['gamedata.base']),
  });
  assert.deepEqual(s.registros, { total: 4, porTipo: { RACE: { nuevos: 2, editados: 1 }, HEAD: { nuevos: 0, editados: 1 } } });
  assert.deepEqual(s.origenesExternos, { 'pelo.mod': 1 }, 'el juego base no cuenta como dependencia');
});

test('Parser: ignora archivos neutros y normaliza rutas', () => {
  assert.deepEqual(sig({ archivos: ['Mod.mod', '_Mod.img', 'Data\\Thing.ZONE'] }).archivos, ['data/thing.zone']);
});

test('los registros internos pesan más que el nombre', () => {
  const r = classify(sig({ titulo: 'El Ojo del Desierto', items: [...item('VENDOR_LIST', 'Mod.mod', 8), ...item('ARMOUR', 'Mod.mod', 2)] }), c);
  assert.equal(r.seccion, '10');
  assert.equal(r.motivos[0].fuente, 'registros');
});

test('pasillo = mejor estante + 0,5 × resto; empate de estantes hacia abajo', () => {
  const r = classify(sig({ items: [...item('TOWN', 'Mod.mod', 4), ...item('ARMOUR', 'Mod.mod', 3), ...item('WEAPON', 'Mod.mod', 3)] }), c);
  assert.equal(r.macro, '7', '3 + 0,5×3 = 4,5 > 4');
  assert.equal(r.seccion, '7.3');
});

test('empate entre pasillos: gana el que va más abajo y queda para revisar', () => {
  const r = classify(sig({ items: [...item('ARMOUR', 'Mod.mod', 1), ...item('TOWN', 'Mod.mod', 1)] }), c);
  assert.equal(r.macro, '8');
  assert.equal(r.revisar, true);
});

test('condiciones: "requiere" bloquea una sección y "extra" suma puntos', () => {
  // A race mod full of animations: section 2 requires NOT nuevo:RACE, so it cannot win there.
  const r = classify(sig({ items: [...item('ANIMATION', 'Mod.mod', 6), ...item('RACE', 'Mod.mod', 2)] }), c);
  assert.equal(r.seccion, '3.1');
  assert.ok(r.motivos.some((m) => m.fuente === 'condicion' && m.detalle === 'raza con animaciones'));
  assert.equal(classify(sig({ items: item('ANIMATION', 'Mod.mod', 6) }), c).seccion, '2');
});

test('nuevas razas frente a ediciones de razas', () => {
  assert.equal(classify(sig({ items: item('RACE', 'Mod.mod', 3) }), c).seccion, '3.1');
  assert.equal(classify(sig({ items: item('RACE', 'gamedata.base', 3) }), c).seccion, '3.2');
});

test('registrosPeso: muchas líneas de diálogo no tapan al contenido principal', () => {
  const secciones = [...reglas.secciones, { codigo: '12', nombre: 'Diálogos', senales: { registros: ['DIALOGUE_LINE'] } }];
  const s = sig({ items: [...item('DIALOGUE_LINE', 'Mod.mod', 50), ...item('ARMOUR', 'Mod.mod', 10)] });
  assert.equal(classify(s, compileRules({ ...reglas, secciones })).seccion, '12');
  assert.equal(classify(s, compileRules({ ...reglas, secciones, registrosPeso: { DIALOGUE_LINE: 0.1 } })).seccion, '7.1');
});

test('sin señales -> sección por defecto, confianza baja y revisar', () => {
  const r = classify(sig({ titulo: 'Xyz' }), c);
  assert.deepEqual([r.seccion, r.confianza, r.revisar], ['11', 'baja', true]);
});

test('los votos de las guías pesan más que los registros', () => {
  assert.equal(classify(sig({ items: item('ARMOUR', 'Mod.mod', 5) }), c, { conocido: { s: { 10: 2 } } }).seccion, '10');
});

test('anclaje: el overhaul no baila por puntos', () => {
  const r = classify(sig({ filename: 'Universal Wasteland Expansion.mod', items: item('ARMOUR', 'x.mod', 9) }), c);
  assert.deepEqual([r.seccion, r.anclado, r.posAnclaje, r.esParche, r.confianza], ['8', true, 0.9, false, 'alta']);
});

test('override del usuario manda sobre anclaje y puntos', () => {
  const r = classify(sig({ filename: 'Universal Wasteland Expansion.mod' }), c, { override: { seccion: '1' } });
  assert.equal(r.seccion, '1');
  assert.equal(r.override, true);
  assert.equal(r.motivos[0].fuente, 'override');
  assert.equal(classify(sig({ titulo: 'x' }), c, { override: { seccion: 'no-existe' } }).override, false, 'sección inválida se ignora');
});

test('parches: van al pasillo 9 según lo que parchean', () => {
  const r = classify(sig({ titulo: 'Armor patch', items: item('ARMOUR', 'Otro.mod', 3) }), c);
  assert.deepEqual([r.esParche, r.contenido, r.seccion], [true, '7.1', '9.5']);
  const d = classify(sig({ dependencias: ['A.mod', 'B.mod'], items: [...item('RACE', 'a.mod', 2), ...item('RACE', 'b.mod', 1)] }), c);
  assert.deepEqual([d.esParche, d.seccion], [true, '9.1']);
});

test('tipo de hijo: contenido, integración o corrección', () => {
  assert.equal(classify(sig({ titulo: 'Armor Addon' }), c).tipoHijo, 'contenido');
  assert.equal(classify(sig({ titulo: 'Armor fix' }), c).tipoHijo, 'correccion');
  assert.equal(classify(sig({ titulo: 'Bridge', items: item('ARMOUR', 'Mod.mod', 3) }), c).tipoHijo, 'contenido', 'mayoría de registros nuevos');
  assert.equal(classify(sig({ titulo: 'Bridge', items: item('ARMOUR', 'otro.mod', 3) }), c).tipoHijo, 'correccion', 'solo edita');
  assert.equal(classify(sig({ titulo: 'Bridge' }), c).tipoHijo, 'integracion');
});

test('separadores KLOO', () => {
  const r = classify(sig({ filename: '[7]----------[Armor & Weapons]----------.mod' }), c);
  assert.deepEqual([r.esSeparador, r.seccion], [true, '7']);
});

test('secciones.json real: compila, códigos únicos y en orden de pirámide', () => {
  const real = compileRules(reglasReales);
  const codigos = reglasReales.secciones.map((s) => s.codigo);
  assert.equal(new Set(codigos).size, codigos.length);
  const num = (k) => k.split('.').map(Number);
  for (let i = 1; i < codigos.length; i++) {
    const [a, b] = [num(codigos[i - 1]), num(codigos[i])];
    const cmp = a.reduce((acc, x, j) => acc || x - (b[j] ?? -1), 0) || a.length - b.length;
    assert.ok(cmp < 0, `${codigos[i - 1]} debe ir antes que ${codigos[i]}`);
  }
  for (const k of Object.values(reglasReales.parches.mapa)) assert.ok(real.indice.has(k), `mapa de parches: ${k}`);
  for (const a of reglasReales.anclajes) assert.ok(real.indice.has(a.seccion), `anclaje: ${a.patron}`);
  assert.ok(real.indice.has(reglasReales.porDefecto));
});

test('secciones.json real: una condición mal escrita da error con la sección', () => {
  const malo = { ...reglasReales, secciones: [{ codigo: '1', nombre: 'x', requiere: 'ANIMATION AND' }] };
  assert.throws(() => compileRules(malo), /sección 1 \(requiere\)/);
});

test('Parser + motor: buildSignals sin items no falla', () => {
  assert.equal(classify(buildSignals({ filename: 'Vacio.mod' }), c).seccion, '11');
});
