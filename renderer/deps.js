// Dependency checks shared by the renderer (loaded as a plain <script>) and the tests (require).
//
// Kenshi lists dependencies/references by mod name without ".mod" ("Hats").
// They used to be matched by substring, so "Hats" was satisfied by "Better Hats.mod"
// and order checks compared against the wrong mod. Matching is now exact
// (case-insensitive, ".mod" optional), preferring an active copy when a mod is
// installed twice (e.g. Workshop + local).

(function (root) {
  function modKey(name) {
    return String(name || '').trim().toLowerCase().replace(/\.mod$/, '');
  }

  function findDependency(mods, dep) {
    const key = modKey(dep);
    if (!key) return undefined;
    let found;
    for (const m of mods) {
      if (modKey(m.filename) !== key) continue;
      if (m.active) return m;
      if (!found) found = m;
    }
    return found;
  }

  /**
   * @param {Array} mods - [{ filename, active, dependencies?, references? }]
   * @param {Object} order - { filename: load position } for active mods
   * @returns {Array} [{ mod, dep, kind: 'missing' | 'inactive' | 'order' }]
   */
  function checkDependencies(mods, order) {
    const problems = [];
    for (const mod of mods) {
      if (!mod.active) continue;
      for (const dep of (mod.dependencies || []).concat(mod.references || [])) {
        const target = findDependency(mods, dep);
        if (!target) problems.push({ mod, dep, kind: 'missing' });
        else if (!target.active) problems.push({ mod, dep, kind: 'inactive' });
        else if (order && order[mod.filename] && order[target.filename]
            && order[mod.filename] < order[target.filename]) {
          problems.push({ mod, dep, kind: 'order' });
        }
      }
    }
    return problems;
  }

  const api = { modKey, findDependency, checkDependencies };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeepDeps = api;
})(typeof window !== 'undefined' ? window : globalThis);
