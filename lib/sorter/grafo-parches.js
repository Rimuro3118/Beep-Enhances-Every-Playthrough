/**
 * GrafoParches: builds the dependency graph of the mod list and produces the load order.
 *
 * Edges ("X must load after Y") and their strength:
 *   3  requirement declared in the .mod header            -> never broken
 *   2  reference declared in the header, hidden dependency (records taken from another mod of the list),
 *      user override "antesDe"/"despuesDe"                 -> broken only to resolve a cycle, with a warning
 * Soft order (no edges): fixed first/last, pyramid section, anchor position, guide position, current position.
 *
 * Patch modes:
 *   "pegados" (default): family tree. Each patch hangs right under the parent that ends up lowest
 *     (bridge patches go under their lowest parent), its own children hang under it, and siblings go
 *     content -> integration -> corrections.
 *   "juntos": patches stay in their section of the patches aisle ([9]).
 *
 * Pure and deterministic: same input -> same output. Never writes anything.
 */

const clave = (s) => String(s || '').toLowerCase();
const RANGO_HIJO = { contenido: 0, integracion: 1, correccion: 2 };

/**
 * Kahn's algorithm with a priority key. When it gets stuck (cycle) it drops the weakest unmet edges
 * of the best candidate and reports them.
 * @returns {{ orden: number[], rotas: {de:number, a:number, fuerza:number}[] }}
 */
function kahn(n, entrantes, cmp) {
  const hecho = new Array(n).fill(false);
  const orden = [];
  const rotas = [];
  const pendientes = (i) => [...entrantes[i]].filter(([j]) => !hecho[j]);
  for (let paso = 0; paso < n; paso++) {
    let mejor = -1;
    for (let i = 0; i < n; i++) if (!hecho[i] && pendientes(i).length === 0 && (mejor < 0 || cmp(i, mejor) < 0)) mejor = i;
    if (mejor < 0) {
      // Cycle: prefer the mod whose unmet edges are the weakest (overrides/references before requirements).
      let mejorFuerza = Infinity;
      for (let i = 0; i < n; i++) {
        if (hecho[i]) continue;
        const f = Math.max(...pendientes(i).map(([, fuerza]) => fuerza));
        if (f < mejorFuerza || (f === mejorFuerza && cmp(i, mejor) < 0)) {
          mejorFuerza = f;
          mejor = i;
        }
      }
      for (const [j, fuerza] of pendientes(mejor)) rotas.push({ de: j, a: mejor, fuerza });
    }
    hecho[mejor] = true;
    orden.push(mejor);
  }
  return { orden, rotas };
}

/**
 * @param {Array<{
 *   filename: string, seccion: string|null, esParche?: boolean, esSeparador?: boolean,
 *   anclado?: boolean, posAnclaje?: number|null, tipoHijo?: 'contenido'|'integracion'|'correccion',
 *   dependencias?: string[], referencias?: string[], ocultas?: string[], posGuia?: number|null,
 *   override?: { antesDe?: string[], despuesDe?: string[], fijar?: boolean } | null
 * }>} entradas  in their current order
 * @param {ReturnType<import('./motor-reglas').compileRules>} c
 * @param {{ parches?: 'pegados' | 'juntos' }} [opciones]
 */
function ordenarGrafo(entradas, c, opciones = {}) {
  const modo = opciones.parches || c.rules.ordenPorDefecto?.parches || 'pegados';
  const n = entradas.length;
  const porClave = new Map(entradas.map((e, i) => [clave(e.filename), i]));
  const fijos = (c.rules.fijos || []).map((f) => ({ ...f, re: new RegExp(f.patron, 'i') }));
  const avisos = [];

  // --- Edges -------------------------------------------------------------------------------
  const entrantes = entradas.map(() => new Map()); // i -> Map(j -> strength): j before i
  const padres = entradas.map(() => new Set()); // tree parents (no overrides)
  const faltantes = [];
  const unir = (j, i, fuerza) => {
    if (j === i) return;
    entrantes[i].set(j, Math.max(entrantes[i].get(j) || 0, fuerza));
  };
  entradas.forEach((e, i) => {
    for (const [lista, fuerza, esPadre] of [[e.dependencias, 3, true], [e.referencias, 2, true], [e.ocultas, 2, true]]) {
      for (const d of lista || []) {
        const j = porClave.get(clave(d));
        if (j === undefined) {
          if (fuerza === 3) faltantes.push({ mod: e.filename, requiere: d });
          continue;
        }
        unir(j, i, fuerza);
        if (esPadre && j !== i) padres[i].add(j);
      }
    }
    for (const d of e.override?.despuesDe || []) {
      const j = porClave.get(clave(d));
      if (j !== undefined) unir(j, i, 2);
    }
    for (const d of e.override?.antesDe || []) {
      const j = porClave.get(clave(d));
      if (j !== undefined) unir(i, j, 2);
    }
  });

  // --- Soft key ----------------------------------------------------------------------------
  const info = entradas.map((e, i) => {
    const fijo = fijos.find((f) => f.re.test(e.filename));
    const seccion = e.seccion != null && c.indice.has(e.seccion) ? c.indice.get(e.seccion) : c.indice.get(c.rules.porDefecto) ?? c.secciones.length;
    let pos = i / Math.max(1, n);
    if (e.esSeparador) pos = -1; // separators open their section
    else if (e.anclado && e.posAnclaje != null) pos = e.posAnclaje;
    else if (e.posGuia != null) pos = e.posGuia;
    return { grupo: fijo ? (fijo.posicion === 'primero' ? 0 : 2) : 1, seccion, pos, fijo };
  });
  const cmpBase = (a, b) =>
    info[a].grupo - info[b].grupo || info[a].seccion - info[b].seccion || info[a].pos - info[b].pos || a - b;

  const base = kahn(n, entrantes, cmpBase);
  for (const r of base.rotas) {
    const de = entradas[r.de].filename;
    const a = entradas[r.a].filename;
    avisos.push(
      r.fuerza >= 3
        ? { nivel: 'critico', tipo: 'ciclo-requisitos', mods: [de, a], texto: `Ciclo de requisitos: ${a} y ${de} se exigen mutuamente; uno de los dos fallará.` }
        : { nivel: 'aviso', tipo: 'regla-rota', mods: [de, a], texto: `No se pudo cumplir "${a} después de ${de}" porque contradice un requisito.` },
    );
    entrantes[r.a].delete(r.de);
    padres[r.a].delete(r.de);
  }

  // --- Family tree ("pegados") ------------------------------------------------------------
  let deseado = base.orden;
  const ancla = new Array(n).fill(-1);
  const esHijo = (i) => modo === 'pegados' && entradas[i].esParche && !entradas[i].esSeparador && info[i].grupo === 1 && padres[i].size > 0;
  if (modo === 'pegados') {
    for (let iter = 0; iter < 6; iter++) {
      const pos = new Map(deseado.map((x, k) => [x, k]));
      const hijos = new Map();
      for (let i = 0; i < n; i++) {
        if (!esHijo(i)) continue;
        // Bridge patches: hang under the parent that is lowest in the current order.
        ancla[i] = [...padres[i]].reduce((m, j) => (pos.get(j) > pos.get(m) ? j : m));
        if (!hijos.has(ancla[i])) hijos.set(ancla[i], []);
        hijos.get(ancla[i]).push(i);
      }
      for (const lista of hijos.values())
        lista.sort((a, b) => RANGO_HIJO[entradas[a].tipoHijo || 'integracion'] - RANGO_HIJO[entradas[b].tipoHijo || 'integracion'] || pos.get(a) - pos.get(b));
      const salida = [];
      const visto = new Set();
      const colocar = (x) => {
        if (visto.has(x)) return;
        visto.add(x);
        salida.push(x);
        for (const h of hijos.get(x) || []) colocar(h);
      };
      for (const x of deseado) if (!esHijo(x)) colocar(x);
      for (const x of deseado) colocar(x); // safety: anything not reached keeps its place
      const igual = salida.every((x, k) => x === deseado[k]);
      deseado = salida;
      if (igual) break;
    }
  }

  // Final pass: honour every remaining edge while staying as close as possible to the desired order.
  const posDeseada = new Map(deseado.map((x, k) => [x, k]));
  let final = kahn(n, entrantes, (a, b) => info[a].grupo - info[b].grupo || posDeseada.get(a) - posDeseada.get(b)).orden;

  // Pinned mods ("fijar"): keep their current position if that does not break a requirement.
  for (let i = 0; i < n; i++) {
    if (!entradas[i].override?.fijar) continue;
    const sin = final.filter((x) => x !== i);
    const destino = Math.min(i, sin.length);
    const prueba = [...sin.slice(0, destino), i, ...sin.slice(destino)];
    const p = new Map(prueba.map((x, k) => [x, k]));
    const rompe = [...entrantes[i].keys()].some((j) => p.get(j) > destino) || entradas.some((_, k) => entrantes[k].has(i) && p.get(k) < destino);
    if (rompe) avisos.push({ nivel: 'aviso', tipo: 'fijar-imposible', mods: [entradas[i].filename], texto: `${entradas[i].filename} no puede quedarse fijo en la posición ${i + 1}: rompería un requisito.` });
    else final = prueba;
  }

  // Depth in the family tree (for the UI).
  const nivel = new Array(n).fill(0);
  const calcNivel = (i, guard = 0) => (ancla[i] < 0 || guard > n ? 0 : 1 + calcNivel(ancla[i], guard + 1));
  for (let i = 0; i < n; i++) nivel[i] = calcNivel(i);

  const nombreSeccion = new Map(c.secciones.map((s) => [s.indice, `[${s.codigo}] ${s.nombre}`]));
  return {
    modo,
    orden: final.map((i) => entradas[i].filename),
    detalle: final.map((i, k) => {
      let motivo;
      if (info[i].fijo) motivo = `fijo (${info[i].fijo.posicion}): ${info[i].fijo.fuente}`;
      else if (ancla[i] >= 0) motivo = `parche de ${entradas[ancla[i]].filename}`;
      else if (entradas[i].esSeparador) motivo = 'separador de sección';
      else motivo = nombreSeccion.get(info[i].seccion) || 'sin sección';
      return {
        posicion: k + 1,
        filename: entradas[i].filename,
        antes: i + 1,
        motivo,
        padre: ancla[i] >= 0 ? entradas[ancla[i]].filename : null,
        nivel: nivel[i],
        despuesDe: [...entrantes[i].keys()].map((j) => entradas[j].filename),
      };
    }),
    faltantes,
    avisos,
  };
}

module.exports = { ordenarGrafo, kahn };
