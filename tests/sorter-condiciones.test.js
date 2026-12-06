const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCondicion, evaluar } = require('../lib/sorter/condiciones');

const ctx = (over = {}) => ({
  porTipo: { ANIMATION: { nuevos: 3, editados: 0 }, RACE: { nuevos: 0, editados: 2 }, VENDOR_LIST: { nuevos: 5, editados: 0 } },
  pesoTipo: () => 1,
  totalPonderado: 10,
  titulo: 'better combat animations',
  desc: 'adds new idle stances',
  tags: ['graphical', 'total overhaul'],
  archivos: ['animations/idle.skeleton', 'data/x.zone'],
  dependencias: 1,
  ...over,
});
const ok = (expr, c = ctx()) => evaluar(parseCondicion(expr), c);

test('átomos de registros: tipo, nuevo, editado y proporción', () => {
  assert.equal(ok('ANIMATION'), true);
  assert.equal(ok('nuevo:RACE'), false);
  assert.equal(ok('editado:RACE'), true);
  assert.equal(ok('VENDOR_LIST>=50%'), true);
  assert.equal(ok('VENDOR_LIST>=60%'), false);
  assert.equal(ok('registros'), true);
  assert.equal(ok('registros', ctx({ totalPonderado: 0 })), false);
});

test('AND, OR, NOT, paréntesis y precedencia (NOT > AND > OR)', () => {
  assert.equal(ok('ANIMATION AND NOT nuevo:RACE'), true);
  assert.equal(ok('ANIMATION AND NOT editado:RACE'), false);
  assert.equal(ok('WEAPON OR ANIMATION AND nuevo:RACE'), false, 'AND antes que OR');
  assert.equal(ok('(WEAPON OR ANIMATION) AND editado:RACE'), true);
  assert.equal(ok('!WEAPON && (TOWN || ANIMATION)'), true, 'operadores simbólicos');
  assert.equal(ok('not WEAPON_X', ctx({ porTipo: {} })), true, 'operadores sin distinguir mayúsculas; tipo inexistente = falso');
});

test('tags, título, texto, archivos y dependencias', () => {
  assert.equal(ok('tag:"Total Overhaul"'), true);
  assert.equal(ok('tag:GUI'), false);
  assert.equal(ok('titulo:combat'), true);
  assert.equal(ok('titulo:idle'), false);
  assert.equal(ok('texto:idle'), true);
  assert.equal(ok('archivo:*.skeleton AND archivo:data/**'), true);
  assert.equal(ok('dependencias'), true);
});

test('forma JSON equivalente', () => {
  assert.equal(evaluar(parseCondicion({ y: ['ANIMATION', { no: 'nuevo:RACE' }] }), ctx()), true);
  assert.equal(evaluar(parseCondicion({ o: ['WEAPON', 'TOWN'] }), ctx()), false);
});

test('errores claros en condiciones mal escritas', () => {
  assert.throws(() => parseCondicion('ANIMATION AND'), /incompleta/);
  assert.throws(() => parseCondicion('(ANIMATION'), /falta "\)"/);
  assert.throws(() => parseCondicion('ANIMATION RACE'), /sobra/);
  assert.throws(() => parseCondicion('animation'), /MAYÚSCULAS/);
  assert.throws(() => parseCondicion('color:rojo'), /desconocido/);
  assert.throws(() => parseCondicion({ cosa: 1 }), /JSON inválida/);
});
