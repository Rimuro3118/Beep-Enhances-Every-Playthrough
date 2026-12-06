const { test } = require('node:test');
const assert = require('node:assert/strict');
const { modKey, findDependency, checkDependencies } = require('../renderer/deps');

const mod = (filename, extra = {}) => ({ filename, active: true, dependencies: [], references: [], ...extra });

test('modKey ignores case, spaces and the .mod extension', () => {
  assert.equal(modKey(' Hats.MOD '), 'hats');
  assert.equal(modKey('Hats'), 'hats');
  assert.equal(modKey(undefined), '');
});

test('dependencies match the exact mod, not any name containing it', () => {
  const mods = [mod('Better Hats.mod'), mod('Hats Retexture.mod')];
  assert.equal(findDependency(mods, 'Hats'), undefined);

  mods.push(mod('hats.mod'));
  assert.equal(findDependency(mods, 'Hats').filename, 'hats.mod');
  assert.equal(findDependency(mods, ''), undefined);
});

test('an active copy wins over an inactive duplicate', () => {
  const mods = [mod('Hats.mod', { active: false, source: 'local' }), mod('Hats.mod', { source: 'steam' })];
  assert.equal(findDependency(mods, 'Hats').source, 'steam');
});

test('reports missing, inactive and wrong-order dependencies', () => {
  const mods = [
    mod('Patch.mod', { dependencies: ['Base', 'Disabled', 'Ghost'] }),
    mod('Base.mod'),
    mod('Disabled.mod', { active: false }),
    mod('Ok.mod', { references: ['Base'] }),
  ];
  const order = { 'Patch.mod': 1, 'Base.mod': 2, 'Ok.mod': 3 };
  const problems = checkDependencies(mods, order).map((p) => `${p.mod.filename}:${p.dep}:${p.kind}`);
  assert.deepEqual(problems, [
    'Patch.mod:Base:order',
    'Patch.mod:Disabled:inactive',
    'Patch.mod:Ghost:missing',
  ]);
});

test('inactive mods are not checked, and no order means no order problems', () => {
  const mods = [mod('A.mod', { active: false, dependencies: ['Ghost'] }), mod('B.mod', { dependencies: ['C'] }), mod('C.mod')];
  assert.deepEqual(checkDependencies(mods), []);
});
