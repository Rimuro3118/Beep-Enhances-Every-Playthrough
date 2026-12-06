// Based on the test from the community PR #8 (Derthi/BEEP-Kenshi-Mod-Manager),
// extended for documentation files, identical copies and the result cache.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { detectConflicts } = require('../lib/conflict-detector');
const resultCache = require('../lib/result-cache');

function makeMods(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'beep-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  resultCache.clear();

  return ['A', 'B'].map((name) => {
    const dir = path.join(root, name);
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'textures'), { recursive: true });

    const filename = `${name}.mod`;
    const filePath = path.join(dir, filename);
    const modData = Buffer.alloc(32);
    modData.writeInt32LE(16, 0);
    fs.writeFileSync(filePath, modData);

    // Documentation: never a real conflict.
    fs.writeFileSync(path.join(dir, 'credits.txt'), `credits ${name}`);
    fs.writeFileSync(path.join(dir, 'docs', 'license.txt'), `license ${name}`);
    // Real asset conflict: same path, different content.
    fs.writeFileSync(path.join(dir, 'armor.dds'), `armor ${name}`);
    fs.writeFileSync(path.join(dir, 'textures', 'icon.dds'), `icon ${name}`);
    // Shared asset: identical bytes in both mods.
    fs.writeFileSync(path.join(dir, 'textures', 'shared.dds'), 'same texture');
    // Sector edit: a data conflict, not an asset one.
    fs.writeFileSync(path.join(dir, 'zone.1.2.zone'), '');

    return { filename, filePath };
  });
}

const assetKeys = (result) => result.modConflicts['A.mod']
  .filter((c) => c.type === 'ASSET')
  .map((c) => c.key)
  .sort();

test('documentation and identical copies are skipped and counted', (t) => {
  const mods = makeMods(t);
  const result = detectConflicts(mods);

  assert.deepEqual(result.parseErrors, []);
  assert.deepEqual(assetKeys(result), ['armor.dds', 'icon.dds']);
  assert.deepEqual(result.assetSkipped, { documentation: 2, ignored: 0, identical: 1 });
  assert.ok(result.modConflicts['A.mod'].some((c) => c.type === 'LEVEL:EXTERIORS'));
});

test('the user ignore list hides only matching assets, never data conflicts', (t) => {
  const mods = makeMods(t);
  const result = detectConflicts(mods, undefined, null, {
    ignoredFiles: [' ARMOR.DDS ', 'zone.1.2.zone'],
  });

  assert.deepEqual(assetKeys(result), ['icon.dds']);
  assert.equal(result.assetSkipped.ignored, 1);
  // Sector edits are not asset files: the ignore list must not hide them.
  assert.ok(result.modConflicts['A.mod'].some((c) => c.type === 'LEVEL:EXTERIORS'));
});

test('a path entry matches only that folder', (t) => {
  const mods = makeMods(t);
  const result = detectConflicts(mods, undefined, null, { ignoredFiles: ['other/icon.dds'] });
  assert.deepEqual(assetKeys(result), ['armor.dds', 'icon.dds']);

  const exact = detectConflicts(mods, undefined, null, { ignoredFiles: ['textures/icon.dds'] });
  assert.deepEqual(assetKeys(exact), ['armor.dds']);
});

test('changing the ignore list is not answered from a stale cache', (t) => {
  const mods = makeMods(t);
  const before = detectConflicts(mods);
  const after = detectConflicts(mods, undefined, null, { ignoredFiles: ['armor.dds'] });
  const again = detectConflicts(mods);

  assert.equal(after.totalConflicts, before.totalConflicts - 1);
  assert.equal(again.totalConflicts, before.totalConflicts);
});
