const fs = require('fs');
const path = require('path');
const { parseModDetails } = require('../mod-data-parser');

// Files that every mod folder has and say nothing about its content.
const ARCHIVOS_NEUTROS = new Set(['.mod', '.img', '.info', '.txt', '.md']);

/** Origin file of an item, from its stringID "<n>-<origin file>" ("" if unknown). */
function origenDe(stringID) {
  const m = /^\d+-(.+)$/.exec(String(stringID || ''));
  return m ? m[1].toLowerCase() : '';
}

/**
 * Parser: turns a mod (its .mod records, folder files and Steam data) into classification signals.
 */

/**
 * Builds the classification signals of one mod (pure).
 * @param {object} p
 * @param {string} p.filename         e.g. "Stolzy.mod"
 * @param {string} [p.workshopId]
 * @param {string} [p.titulo]         Steam title (or display name)
 * @param {string} [p.descripcion]    Steam description and/or the .mod description
 * @param {string[]} [p.tags]         Steam tags
 * @param {string[]} [p.dependencias]
 * @param {string[]} [p.referencias]
 * @param {{type:string,name:string,stringID:string}[]} [p.items]  from parseModDetails
 * @param {string[]} [p.archivos]     paths relative to the mod folder
 * @param {Set<string>} [p.origenesBase] origin files of the base game (lowercase), see leerOrigenesBase
 * @param {string[]} [p.referenciados]  stringIDs of the objects the mod points to (reference lists)
 */
function buildSignals(p) {
  const filename = String(p.filename || '');
  const propio = filename.toLowerCase();
  const porTipo = {};
  const origenes = {};
  const externos = {};
  const baseSet = p.origenesBase || new Set();
  let total = 0;
  for (const it of p.items || []) {
    const o = origenDe(it.stringID);
    const nuevo = o === '' || o === propio;
    const t = (porTipo[it.type] ||= { nuevos: 0, editados: 0 });
    if (nuevo) t.nuevos++;
    else {
      t.editados++;
      origenes[o] = (origenes[o] || 0) + 1;
      if (!baseSet.has(o)) externos[o] = (externos[o] || 0) + 1;
    }
    total++;
  }
  // Objects of other mods this mod points to (a hairstyle, an item in a shop list...): if that mod
  // is missing, those objects do not exist. Strong evidence of a dependency.
  // Objects defined inside this same .mod are not external, whatever file name their id carries.
  const propios = new Set((p.items || []).map((it) => String(it.stringID || '').toLowerCase()));
  const referenciasExternas = {};
  for (const sid of p.referenciados || []) {
    if (propios.has(String(sid).toLowerCase())) continue;
    const o = origenDe(sid);
    if (o && o !== propio && !baseSet.has(o)) referenciasExternas[o] = (referenciasExternas[o] || 0) + 1;
  }
  const archivos = (p.archivos || [])
    .map((a) => a.split(path.sep).join('/').toLowerCase())
    .filter((a) => !ARCHIVOS_NEUTROS.has(path.extname(a)));
  return {
    filename,
    workshopId: p.workshopId ? String(p.workshopId) : null,
    titulo: String(p.titulo || filename.replace(/\.mod$/i, '')),
    descripcion: String(p.descripcion || ''),
    tags: [...new Set(p.tags || [])],
    dependencias: (p.dependencias || []).filter(Boolean),
    referencias: (p.referencias || []).filter(Boolean),
    registros: { total, porTipo },
    origenes,
    // Records taken from files that are neither this mod nor the base game: other mods it relies on.
    origenesExternos: externos,
    referenciasExternas,
    archivos,
  };
}

/** Lists files under `dir`, relative to it (I/O). */
function listarArchivos(dir) {
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(path.relative(dir, full));
    }
  };
  walk(dir);
  return out;
}

/**
 * Reads a discovered mod (I/O): its records and folder files -> { signals, touches, legible }.
 * @param {object} mod  object from mod-discovery (filename, filePath, dependencies, references, url, description)
 * @param {{title?:string, description?:string, tags?:string[]}} [steam]
 * @param {{origenesBase?: Set<string>}} [opciones]
 */
function leerMod(mod, steam = {}, opciones = {}) {
  const details = parseModDetails(mod.filePath);
  const workshopId = /[?&]id=(\d+)/.exec(mod.url || '')?.[1] || null;
  const signals = buildSignals({
    filename: mod.filename,
    workshopId,
    titulo: steam.title || mod.displayName,
    descripcion: [steam.description, mod.description].filter(Boolean).join('\n'),
    tags: steam.tags,
    dependencias: mod.dependencies,
    referencias: mod.references,
    items: details ? details.items : [],
    archivos: listarArchivos(path.dirname(mod.filePath)),
    origenesBase: opciones.origenesBase,
    referenciados: details ? details.touches.filter((t) => t.key.startsWith('ref:')).map((t) => t.value) : [],
  });
  return { signals, touches: details ? details.touches : [], legible: !!details };
}

/** Same as leerMod, signals only. */
function readModSignals(mod, steam = {}, opciones = {}) {
  return leerMod(mod, steam, opciones).signals;
}

/**
 * Origin files used by the base game itself (I/O): the stringIDs of Kenshi/data/*.base|*.mod
 * name internal development files ("dialogue (10).mod", "__march 18.mod"...). Records from those
 * origins are base-game records, not hidden dependencies on other mods.
 * @param {string} gamePath
 * @returns {Set<string>}
 */
function leerOrigenesBase(gamePath) {
  const dir = path.join(gamePath, 'data');
  const out = new Set(['gamedata.base', 'rebirth.mod', 'newwworld.mod', 'dialogue.mod']);
  let archivos = [];
  try {
    archivos = fs.readdirSync(dir).filter((f) => /.(base|mod)$/i.test(f));
  } catch {
    return out;
  }
  for (const f of archivos) {
    out.add(f.toLowerCase());
    const d = parseModDetails(path.join(dir, f));
    for (const it of d ? d.items : []) {
      const o = origenDe(it.stringID);
      if (o) out.add(o);
    }
  }
  return out;
}

module.exports = { buildSignals, leerMod, readModSignals, listarArchivos, origenDe, leerOrigenesBase };
