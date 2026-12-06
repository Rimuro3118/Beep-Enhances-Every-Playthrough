const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildConflictReport, toStableJson } = require('../lib/conflict-report');

const A = { filename: 'A.mod', loadOrder: 1 };
const B = { filename: 'B.mod', loadOrder: 2 };
const C = { filename: 'C.mod', loadOrder: 3 };

// Same shape as detectConflicts(): each conflict repeated under every mod involved.
const asset = { type: 'ASSET', name: 'textures', key: 'icon.dds', allMods: [A, B], winner: 'B.mod' };
const data = {
  type: 'ITEM', name: 'Katana', key: 'damage', keyDesc: 'Base damage',
  allMods: [A, B, C], winner: 'C.mod', values: { 'A.mod': 10, 'B.mod': 12, 'C.mod': 15 },
};
const sector = { type: 'LEVEL:EXTERIORS', name: 'sector 1,2', key: 'placement', allMods: [B, C], winner: 'C.mod' };

const conflictData = {
  modConflicts: { 'A.mod': [asset, data], 'B.mod': [asset, data, sector], 'C.mod': [data, sector] },
  totalConflicts: 3,
  parseErrors: [],
  assetSkipped: { documentation: 4, ignored: 1, identical: 2 },
};

test('each conflict appears once, with all mods and the winner', () => {
  const report = buildConflictReport(conflictData);
  assert.equal(report.conflicts.length, 3);
  assert.deepEqual(report.conflicts.map((c) => c.kind), ['DATA', 'ASSET', 'LEVEL']);

  const katana = report.conflicts[0];
  assert.equal(katana.winner, 'C.mod');
  assert.equal(katana.description, 'Base damage');
  assert.deepEqual(katana.mods.map((m) => m.filename), ['A.mod', 'B.mod', 'C.mod']);
  assert.deepEqual(katana.values, { 'A.mod': 10, 'B.mod': 12, 'C.mod': 15 });
});

test('summary counts conflicts by kind and per mod', () => {
  const { summary } = buildConflictReport(conflictData);
  assert.equal(summary.conflicts, 3);
  assert.deepEqual(summary.byKind, { ASSET: 1, DATA: 1, LEVEL: 1 });
  assert.equal(summary.modsWithConflicts, 3);
  assert.deepEqual(summary.conflictsPerMod, { 'A.mod': 2, 'B.mod': 3, 'C.mod': 2 });
  assert.deepEqual(summary.assetSkipped, { documentation: 4, identical: 2, ignored: 1 });
});

test('output is deterministic regardless of input order', () => {
  const shuffled = {
    ...conflictData,
    modConflicts: { 'C.mod': [sector, data], 'A.mod': [data, asset], 'B.mod': [sector, asset, data] },
  };
  const first = toStableJson(buildConflictReport(conflictData));
  assert.equal(toStableJson(buildConflictReport(shuffled)), first);
  assert.ok(first.endsWith('}\n'));
});

test('an empty scan gives an empty report', () => {
  const report = buildConflictReport({ modConflicts: {}, totalConflicts: 0 });
  assert.equal(report.summary.conflicts, 0);
  assert.deepEqual(report.conflicts, []);
  assert.deepEqual(report.parseErrors, []);
});
