/**
 * Facade of the load-order sorter. Four modules with separate responsibilities:
 *   parser.js                 Parser: .mod records + folder files + Steam data -> signals
 *   motor-reglas.js           MotorReglas: signals + guides + anchors + overrides -> section
 *   grafo-parches.js          GrafoParches: requirements, hidden dependencies, family tree -> order
 *   analizador-conflictos.js  AnalizadorConflictos: same field, different values -> report (read only)
 * It only proposes; applying the order (writing mods.cfg) is up to the caller after user confirmation.
 */
const fs = require('fs');
const path = require('path');
const { compileRules, classify } = require('./motor-reglas');
const { ordenarGrafo } = require('./grafo-parches');
const { analizarConflictos } = require('./analizador-conflictos');
const { claveOverride } = require('./overrides');

const RULES_PATH = path.join(__dirname, 'secciones.json');
const KNOWLEDGE_PATH = path.join(__dirname, 'conocimiento.json');

function cargarJson(ruta, porDefecto) {
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch {
    return porDefecto;
  }
}

/** Loads and compiles the rules (secciones.json) and the guide knowledge (conocimiento.json). */
function cargar({ reglas = RULES_PATH, conocimiento = KNOWLEDGE_PATH } = {}) {
  return {
    c: compileRules(typeof reglas === 'string' ? cargarJson(reglas, null) : reglas),
    conocimiento: typeof conocimiento === 'string' ? cargarJson(conocimiento, { porId: {}, porArchivo: {} }) : conocimiento,
  };
}

function buscarConocido(signals, conocimiento) {
  if (!conocimiento) return null;
  return (signals.workshopId && conocimiento.porId?.[signals.workshopId]) || conocimiento.porArchivo?.[signals.filename.toLowerCase()] || null;
}

/**
 * @param {ReturnType<import('./parser').buildSignals>[]} lista  signals in the current load order
 * @param {{ c: object, conocimiento: object }} base   from cargar()
 * @param {{ parches?: 'pegados'|'juntos', usarGuias?: boolean, overrides?: { mods: object } }} [opciones]
 */
function proponerOrden(lista, base, opciones = {}) {
  const { c } = base;
  const conocimiento = opciones.usarGuias === false ? null : base.conocimiento;
  const overrides = opciones.overrides?.mods || {};
  const presentes = new Set(lista.map((s) => s.filename.toLowerCase()));
  const avisos = [];

  const clasificacion = lista.map((s) => {
    const override = overrides[claveOverride(s)] || null;
    const conocido = buscarConocido(s, conocimiento);
    const r = classify(s, c, { conocido, override });
    const propio = s.filename.toLowerCase();
    const declaradas = new Set([...s.dependencias, ...s.referencias].map((d) => d.toLowerCase()));
    const porRegistros = Object.keys(s.origenesExternos || {}).filter((o) => o !== propio && !declaradas.has(o));
    const porReferencias = Object.keys(s.referenciasExternas || {}).filter((o) => o !== propio && !declaradas.has(o));
    // Hidden dependency: objects/records of another installed mod used without declaring it.
    const ocultas = [...new Set([...porReferencias, ...porRegistros])].filter((o) => presentes.has(o));
    // Hidden orphans. Strong: it points to objects of a mod you do not have (they will be missing).
    // Weak: some of its records carry another file name (often the author's own development file).
    const ocultasFaltantes = porReferencias.filter((o) => !presentes.has(o));
    const origenesAjenos = porRegistros.filter((o) => !presentes.has(o) && !ocultasFaltantes.includes(o));
    return { ...r, conocido: !!conocido, posGuia: conocido?.p ?? null, dependenciasOcultas: ocultas, ocultasFaltantes, origenesAjenos, overrideDatos: override };
  });

  clasificacion.forEach((x) => {
    if (x.ocultasFaltantes.length)
      avisos.push({ nivel: 'aviso', tipo: 'padre-oculto-faltante', mods: [x.filename], texto: `${x.filename} usa objetos de ${x.ocultasFaltantes.join(', ')}, que no tienes instalado: esos objetos faltarán (dependencia no declarada).` });
    if (x.origenesAjenos.length)
      avisos.push({ nivel: 'info', tipo: 'origen-ajeno', mods: [x.filename], texto: `${x.filename} contiene registros creados en ${x.origenesAjenos.join(', ')} (suele ser un archivo de desarrollo del autor; solo informativo).` });
    if (x.dependenciasOcultas.length)
      avisos.push({ nivel: 'info', tipo: 'dependencia-oculta', mods: [x.filename, ...x.dependenciasOcultas], texto: `${x.filename} usa registros de ${x.dependenciasOcultas.join(', ')} sin declararlo; se cargará después.` });
  });

  const entradas = lista.map((s, i) => {
    const x = clasificacion[i];
    return {
      filename: s.filename,
      seccion: x.seccion,
      esParche: x.esParche,
      esSeparador: x.esSeparador,
      anclado: x.anclado,
      posAnclaje: x.posAnclaje,
      tipoHijo: x.tipoHijo,
      dependencias: s.dependencias,
      referencias: s.referencias,
      ocultas: x.dependenciasOcultas,
      posGuia: x.posGuia,
      override: x.overrideDatos,
    };
  });

  const grafo = ordenarGrafo(entradas, c, opciones);
  for (const f of grafo.faltantes)
    avisos.unshift({ nivel: 'critico', tipo: 'padre-faltante', mods: [f.mod], texto: `${f.mod} requiere ${f.requiere}, que no está en la lista.` });

  return { clasificacion, ...grafo, avisos: [...avisos, ...grafo.avisos] };
}

/**
 * Field conflict report (read only) for a given order.
 * @param {{ filename: string, touches: object[] }[]} mods
 * @param {string[]} orden  filenames in load order
 * @param {{ c: object }} base
 */
function informeConflictos(mods, orden, base) {
  const porNombre = new Map(mods.map((m) => [m.filename.toLowerCase(), m]));
  const enOrden = orden.map((f) => porNombre.get(f.toLowerCase())).filter(Boolean);
  return analizarConflictos(enOrden, base.c.rules);
}

module.exports = { cargar, proponerOrden, informeConflictos, buscarConocido, RULES_PATH, KNOWLEDGE_PATH };
