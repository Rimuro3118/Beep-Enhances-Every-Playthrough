#!/usr/bin/env node
// Evaluates the classifier + sorter against guides that already have the answer:
//   node tools/sorter/evaluar.js <colecciones.json> [--coleccion id]
// For every ordered collection (KLOO separators spread over the list) it classifies its mods
// from their Steam data alone (title, description, tags; guide knowledge OFF) and compares:
//   - section hit rate (exact and aisle), by aisle, confusion pairs, confident vs "revisar";
//   - pairwise agreement of the proposed order with the author's order.
// Writes tools/sorter/salida/evaluacion.json and prints one summary line.
const fs = require('fs');
const path = require('path');
const { buildSignals } = require('../../lib/sorter/parser');
const { classify, macroDe } = require('../../lib/sorter/motor-reglas');
const { ordenarGrafo } = require('../../lib/sorter/grafo-parches');
const { cargar } = require('../../lib/sorter');
const { detallesSteam } = require('./steam-cache');

const args = process.argv.slice(2);
const iCol = args.indexOf('--coleccion');
const soloCol = iCol >= 0 ? args[iCol + 1] : null;
const ruta = args.find((a, i) => iCol < 0 || (i !== iCol && i !== iCol + 1));
if (!ruta) {
  console.error('Uso: node tools/sorter/evaluar.js <colecciones.json> [--coleccion id]');
  process.exit(1);
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

/** Fraction of pairs (a, b) ordered the same way in both rankings. */
function acuerdo(ordenA, ordenB) {
  const rb = new Map(ordenB.map((x, i) => [x, i]));
  const comunes = ordenA.filter((x) => rb.has(x));
  let iguales = 0;
  let total = 0;
  for (let i = 0; i < comunes.length; i++) for (let j = i + 1; j < comunes.length; j++) {
    total++;
    if (rb.get(comunes[i]) < rb.get(comunes[j])) iguales++;
  }
  return total ? Math.round((iguales / total) * 1000) / 1000 : null;
}

(async () => {
  const { c } = cargar();
  const datos = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const colecciones = datos.colecciones.filter((col) => {
    const seps = col.separadores.filter((s) => s.codigo);
    return (!soloCol || col.id === soloCol) && seps.length >= 5 && seps.at(-1).pos > col.total * 0.5;
  });
  const ids = colecciones.flatMap((col) => col.mods.map((m) => m.id));
  const steam = await detallesSteam(ids);

  const informe = { colecciones: [] };
  for (const col of colecciones) {
    const mods = col.mods.filter((m) => m.seccion);
    const filas = mods.map((m) => {
      const st = steam[m.id] || {};
      const s = buildSignals({ filename: `${m.id}.mod`, workshopId: m.id, titulo: st.title || m.titulo, descripcion: st.description, tags: st.tags });
      return { m, r: classify(s, c) };
    });

    const porMacro = {};
    const confusion = {};
    let exactos = 0;
    let pasillo = 0;
    let seguros = 0;
    let segurosBien = 0;
    for (const { m, r } of filas) {
      const real = macroDe(m.seccion);
      const bien = macroDe(r.seccion) === real;
      exactos += r.seccion === m.seccion;
      pasillo += bien;
      if (!r.revisar) {
        seguros++;
        segurosBien += bien;
      }
      const pm = (porMacro[real] ||= { total: 0, bien: 0 });
      pm.total++;
      pm.bien += bien;
      if (!bien) {
        const k = `${real}→${macroDe(r.seccion)}`;
        confusion[k] = (confusion[k] || 0) + 1;
      }
    }

    // Order: start from a neutral order (by workshop id) so the author's order does not leak in.
    const neutro = filas.slice().sort((a, b) => a.m.id.localeCompare(b.m.id));
    const real = mods.map((m) => m.id);
    const propuesto = ordenarGrafo(neutro.map(({ m, r }) => ({ filename: m.id, seccion: r.seccion, esParche: false })), c).orden;
    const conSeccionReal = ordenarGrafo(neutro.map(({ m }) => ({ filename: m.id, seccion: m.seccion })), c).orden;

    informe.colecciones.push({
      id: col.id,
      titulo: col.titulo,
      mods: filas.length,
      aciertoSeccionExacta: pct(exactos, filas.length),
      aciertoPasillo: pct(pasillo, filas.length),
      marcadosRevisar: pct(filas.length - seguros, filas.length),
      aciertoPasilloSinRevisar: pct(segurosBien, seguros),
      porPasillo: Object.fromEntries(Object.entries(porMacro).sort((a, b) => a[0] - b[0]).map(([k, v]) => [k, { ...v, acierto: pct(v.bien, v.total) }])),
      confusiones: Object.entries(confusion).sort((a, b) => b[1] - a[1]).slice(0, 15),
      acuerdoOrden: { propuesto: acuerdo(propuesto, real), ordenNeutro: acuerdo(neutro.map((f) => f.m.id), real), techoConSeccionesReales: acuerdo(conSeccionReal, real) },
      errores: filas
        .filter(({ m, r }) => macroDe(r.seccion) !== macroDe(m.seccion))
        .map(({ m, r }) => ({ id: m.id, titulo: m.titulo, real: m.seccion, propuesto: r.seccion, puntos: r.puntos, revisar: r.revisar, motivos: r.motivos.slice(0, 3).map((x) => `${x.codigo} ${x.fuente} +${x.puntos} (${x.detalle})`) })),
    });
  }

  const salida = path.join(__dirname, 'salida', 'evaluacion.json');
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, JSON.stringify(informe, null, 2) + '\n');
  console.log(JSON.stringify({
    ruta: path.relative(process.cwd(), salida),
    colecciones: informe.colecciones.map(({ errores, porPasillo, confusiones, ...resto }) => resto),
  }));
})().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
