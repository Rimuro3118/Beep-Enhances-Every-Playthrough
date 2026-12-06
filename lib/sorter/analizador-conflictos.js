/**
 * AnalizadorConflictos (phase 1, read only): which mods change the SAME field of the SAME object
 * with different values, and which one wins with a given load order (the last one).
 *
 * Kenshi applies only the fields a mod changes, so two mods editing different fields of one object
 * do not collide; a reference list entry (shop list item, squad member...) is its own field, so
 * different mods adding different entries do not collide either. Only same field + different value does.
 *
 * Every conflict gets a traffic-light level from rules.conflictos (by record type):
 *   verde: simple values on static objects (future auto-patch candidates)
 *   ambar: needs a human decision (characters, squads, races, factions, combat...)
 *   rojo:  never patch automatically (dialogue, world states, towns, game starts...)
 * Unknown types are "ambar". Nothing is written: this only reports.
 */

const NIVELES = ['verde', 'ambar', 'rojo'];

function nivelDe(tipo, reglas) {
  const cfg = reglas?.conflictos || {};
  for (const nivel of ['rojo', 'ambar', 'verde']) if ((cfg[nivel] || []).includes(tipo)) return nivel;
  return cfg.porDefecto || 'ambar';
}

/**
 * @param {{ filename: string, touches: { type: string, name: string, id?: string, key: string, value: string, datos?: string }[] }[]} mods
 *   in load order (first loads first)
 * @param {object} reglas  secciones.json (uses its `conflictos` block)
 * @param {{ maxDetalle?: number }} [opciones]
 */
function analizarConflictos(mods, reglas, opciones = {}) {
  const maxDetalle = opciones.maxDetalle ?? 2000;
  const campos = new Map(); // "id|key" -> [{ i, valor }]
  const meta = new Map(); // "id|key" -> { tipo, nombre, campo }

  mods.forEach((m, i) => {
    const vistos = new Set();
    for (const t of m.touches || []) {
      const objeto = t.id || `${t.type}:${t.name}`;
      const k = `${objeto}|${t.key}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      if (!campos.has(k)) {
        campos.set(k, []);
        meta.set(k, { tipo: t.type, nombre: t.name, objeto, campo: t.key });
      }
      campos.get(k).push({ i, valor: t.datos ?? t.value });
    }
  });

  const conflictos = [];
  const pares = new Map();
  const resumen = { verde: 0, ambar: 0, rojo: 0, objetos: 0 };
  const objetos = new Set();

  for (const [k, lista] of campos) {
    if (lista.length < 2 || new Set(lista.map((x) => x.valor)).size < 2) continue;
    const m = meta.get(k);
    const nivel = nivelDe(m.tipo, reglas);
    resumen[nivel]++;
    objetos.add(m.objeto);
    const gana = lista.reduce((a, b) => (b.i > a.i ? b : a));
    if (conflictos.length < maxDetalle) {
      conflictos.push({
        nivel,
        tipo: m.tipo,
        objeto: m.nombre || m.objeto,
        id: m.objeto,
        campo: m.campo.startsWith('ref:') ? m.campo.split(':').slice(1, 2).join('') + ' → ' + m.campo.split(':').slice(2).join(':') : m.campo,
        valores: lista.map((x) => ({ mod: mods[x.i].filename, valor: x.valor })),
        gana: mods[gana.i].filename,
      });
    }
    for (let a = 0; a < lista.length; a++) {
      for (let b = a + 1; b < lista.length; b++) {
        const [x, y] = [lista[a].i, lista[b].i].sort((p, q) => p - q);
        const pk = `${x}|${y}`;
        const p = pares.get(pk) || { a: mods[x].filename, b: mods[y].filename, gana: mods[y].filename, campos: 0, nivel: 'verde' };
        p.campos++;
        if (NIVELES.indexOf(nivel) > NIVELES.indexOf(p.nivel)) p.nivel = nivel;
        pares.set(pk, p);
      }
    }
  }
  resumen.objetos = objetos.size;

  const orden = (a, b) => NIVELES.indexOf(b.nivel) - NIVELES.indexOf(a.nivel);
  return {
    resumen,
    pares: [...pares.values()].sort((a, b) => orden(a, b) || b.campos - a.campos),
    conflictos: conflictos.sort((a, b) => orden(a, b) || a.objeto.localeCompare(b.objeto) || a.campo.localeCompare(b.campo)),
    truncado: resumen.verde + resumen.ambar + resumen.rojo > conflictos.length,
  };
}

module.exports = { analizarConflictos, nivelDe };
