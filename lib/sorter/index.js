/**
 * Facade: signals of a mod list -> section of each mod -> proposed load order.
 * It only proposes; applying the order (writing mods.cfg) is up to the caller after user confirmation.
 */
const fs = require('fs');
const path = require('path');
const { compileRules, classify } = require('./classifier');
const { sortMods } = require('./sorter');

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
 * @param {ReturnType<import('./signals').buildSignals>[]} lista  signals in the current load order
 * @param {{ c: object, conocimiento: object }} base   from cargar()
 * @param {{ parches?: 'juntos'|'pegados', usarGuias?: boolean }} [opciones]
 */
function proponerOrden(lista, base, opciones = {}) {
  const { c } = base;
  const conocimiento = opciones.usarGuias === false ? null : base.conocimiento;
  const presentes = new Set(lista.map((s) => s.filename.toLowerCase()));

  const clasificacion = lista.map((s) => {
    const conocido = buscarConocido(s, conocimiento);
    const r = classify(s, c, conocido);
    // Hidden dependencies: records taken from another mod of the list that is not declared.
    const declaradas = new Set([...s.dependencias, ...s.referencias].map((d) => d.toLowerCase()));
    const ocultas = Object.keys(s.origenes).filter((o) => presentes.has(o) && o !== s.filename.toLowerCase() && !declaradas.has(o));
    return { ...r, conocido: !!conocido, posGuia: conocido?.p ?? null, dependenciasOcultas: ocultas };
  });

  const entradas = lista.map((s, i) => ({
    filename: s.filename,
    seccion: clasificacion[i].seccion,
    esParche: clasificacion[i].esParche,
    esSeparador: clasificacion[i].esSeparador,
    dependencias: s.dependencias,
    referencias: s.referencias,
    extra: clasificacion[i].dependenciasOcultas,
    posGuia: clasificacion[i].posGuia,
  }));

  return { clasificacion, ...sortMods(entradas, c, opciones) };
}

module.exports = { cargar, proponerOrden, buscarConocido, RULES_PATH, KNOWLEDGE_PATH };
