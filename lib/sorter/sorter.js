/**
 * Load-order sorter: topological sort (Kahn) with a priority key.
 *   Hard rules: a mod loads after its dependencies and references (when present in the list);
 *               "fixed" mods go first/last (rules.fijos).
 *   Soft rules: pyramid section order, then position in the guides, then the current position.
 * Pure and deterministic: same input -> same output. Never writes anything.
 */

const clave = (s) => String(s || '').toLowerCase();

/**
 * @param {Array<{ filename: string, seccion: string|null, esParche?: boolean, esSeparador?: boolean,
 *                 dependencias?: string[], referencias?: string[], extra?: string[], posGuia?: number|null }>} entradas
 *   in their current order; `extra` = soft "load after" edges (e.g. hidden dependencies from stringIDs).
 * @param {ReturnType<import('./classifier').compileRules>} c
 * @param {{ parches?: 'juntos' | 'pegados' }} [opciones]
 */
function sortMods(entradas, c, opciones = {}) {
  const modo = opciones.parches || 'juntos';
  const n = entradas.length;
  const porClave = new Map(entradas.map((e, i) => [clave(e.filename), i]));
  const fijos = (c.rules.fijos || []).map((f) => ({ ...f, re: new RegExp(f.patron, 'i') }));
  const totalSecciones = c.secciones.length;

  const info = entradas.map((e, i) => {
    const fijo = fijos.find((f) => f.re.test(e.filename));
    const idx = e.seccion != null && c.indice.has(e.seccion) ? c.indice.get(e.seccion) : c.indice.get(c.rules.porDefecto) ?? totalSecciones;
    return {
      i,
      e,
      grupo: fijo ? (fijo.posicion === 'primero' ? 0 : 2) : 1,
      seccion: idx,
      // Separators open their section; then guide position; mods without one keep their relative place.
      pos: e.esSeparador ? -1 : e.posGuia ?? i / Math.max(1, n),
      fijo,
    };
  });

  // Edges: dependency -> mod.
  const antes = entradas.map(() => new Set());
  const faltantes = [];
  entradas.forEach((e, i) => {
    for (const [lista, dura] of [[e.dependencias, true], [e.referencias, false], [e.extra, false]]) {
      for (const d of lista || []) {
        const j = porClave.get(clave(d));
        if (j === undefined) {
          if (dura) faltantes.push({ mod: e.filename, requiere: d });
        } else if (j !== i) antes[i].add(j);
      }
    }
  });

  const cmp = (a, b) =>
    a.grupo - b.grupo || a.seccion - b.seccion || a.pos - b.pos || a.i - b.i;

  // Kahn with priority (n is a few hundred: a linear scan per step is enough).
  const pendientes = antes.map((s) => s.size);
  const despues = entradas.map(() => []);
  antes.forEach((s, i) => s.forEach((j) => despues[j].push(i)));
  const hecho = new Array(n).fill(false);
  const orden = [];
  const ciclos = [];
  for (let paso = 0; paso < n; paso++) {
    let mejor = null;
    for (const x of info) if (!hecho[x.i] && pendientes[x.i] === 0 && (!mejor || cmp(x, mejor) < 0)) mejor = x;
    if (!mejor) {
      // Cycle: take the best remaining mod and report which requirements could not be honoured.
      for (const x of info) if (!hecho[x.i] && (!mejor || cmp(x, mejor) < 0)) mejor = x;
      ciclos.push({ mod: mejor.e.filename, sinCumplir: [...antes[mejor.i]].filter((j) => !hecho[j]).map((j) => entradas[j].filename) });
    }
    hecho[mejor.i] = true;
    orden.push(mejor.i);
    for (const k of despues[mejor.i]) pendientes[k]--;
  }

  // "pegados": move each patch right after the last of the mods it depends on.
  let final = orden;
  if (modo === 'pegados') {
    final = orden.slice();
    for (const i of orden) {
      if (!entradas[i].esParche || info[i].grupo !== 1) continue;
      const maestros = [...antes[i]];
      if (!maestros.length) continue;
      final.splice(final.indexOf(i), 1);
      const ultimo = Math.max(...maestros.map((j) => final.indexOf(j)));
      final.splice(ultimo + 1, 0, i);
    }
  }

  const nombreSeccion = new Map(c.secciones.map((s) => [s.indice, `[${s.codigo}] ${s.nombre}`]));
  return {
    orden: final.map((i) => entradas[i].filename),
    detalle: final.map((i, pos) => {
      const x = info[i];
      const requisitos = [...antes[i]].map((j) => entradas[j].filename);
      let motivo;
      if (x.fijo) motivo = `fijo (${x.fijo.posicion}): ${x.fijo.fuente}`;
      else if (entradas[i].esSeparador) motivo = 'separador de sección';
      else motivo = nombreSeccion.get(x.seccion) || 'sin sección';
      return { posicion: pos + 1, filename: entradas[i].filename, antes: x.i + 1, motivo, despuesDe: requisitos };
    }),
    faltantes,
    ciclos,
  };
}

module.exports = { sortMods };
