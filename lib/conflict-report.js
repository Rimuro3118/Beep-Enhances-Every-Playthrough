// Turns a detectConflicts() result into a compact, deterministic JSON report.
//
// detectConflicts() lists each conflict once per mod involved (good for the UI).
// The report lists each conflict once, with every mod involved and the winner, so it
// can be read by scripts or diffed between scans.

const KIND_ORDER = ['DATA', 'ASSET', 'LEVEL'];

function kindOf(type) {
  if (type === 'ASSET') return 'ASSET';
  if (String(type).startsWith('LEVEL')) return 'LEVEL';
  return 'DATA';
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
  }
  return value;
}

/**
 * @param {Object} conflictData - result of detectConflicts()
 * @returns {Object} { summary, conflicts: [ { kind, type, name, key, winner, mods, values? } ], parseErrors }
 */
function buildConflictReport(conflictData) {
  const unique = new Map();
  for (const list of Object.values(conflictData.modConflicts || {})) {
    for (const c of list) {
      const id = `${c.type}\u0000${c.name}\u0000${c.key}`;
      if (unique.has(id)) continue;
      const entry = {
        kind: kindOf(c.type),
        type: c.type,
        name: c.name,
        key: c.key,
        winner: c.winner,
        mods: (c.allMods || []).map((m) => ({ filename: m.filename, loadOrder: m.loadOrder })),
      };
      if (c.keyDesc) entry.description = c.keyDesc;
      if (c.values && Object.keys(c.values).length > 0) entry.values = c.values;
      unique.set(id, entry);
    }
  }

  const conflicts = [...unique.values()].sort((a, b) =>
    KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
    || String(a.type).localeCompare(String(b.type))
    || String(a.name).localeCompare(String(b.name))
    || String(a.key).localeCompare(String(b.key)));

  const byKind = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
  const perMod = {};
  for (const c of conflicts) {
    byKind[c.kind]++;
    for (const m of c.mods) perMod[m.filename] = (perMod[m.filename] || 0) + 1;
  }

  return sortKeys({
    summary: {
      conflicts: conflicts.length,
      byKind,
      modsWithConflicts: Object.keys(perMod).length,
      conflictsPerMod: perMod,
      assetSkipped: conflictData.assetSkipped || { documentation: 0, ignored: 0, identical: 0 },
    },
    conflicts,
    parseErrors: conflictData.parseErrors || [],
  });
}

function toStableJson(report) {
  return JSON.stringify(report, null, 2) + '\n';
}

module.exports = { buildConflictReport, toStableJson };
