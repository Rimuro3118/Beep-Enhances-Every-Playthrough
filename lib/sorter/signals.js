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
 */
function buildSignals(p) {
  const filename = String(p.filename || '');
  const propio = filename.toLowerCase();
  const porTipo = {};
  const origenes = {};
  let total = 0;
  for (const it of p.items || []) {
    const o = origenDe(it.stringID);
    const nuevo = o === '' || o === propio;
    const t = (porTipo[it.type] ||= { nuevos: 0, editados: 0 });
    if (nuevo) t.nuevos++;
    else {
      t.editados++;
      origenes[o] = (origenes[o] || 0) + 1;
    }
    total++;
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
 * Reads the signals of a discovered mod (I/O): its records and its folder files.
 * @param {object} mod  object from mod-discovery (filename, filePath, dependencies, references, url, description)
 * @param {{title?:string, description?:string, tags?:string[]}} [steam]
 */
function readModSignals(mod, steam = {}) {
  const details = parseModDetails(mod.filePath);
  const workshopId = /[?&]id=(\d+)/.exec(mod.url || '')?.[1] || null;
  return buildSignals({
    filename: mod.filename,
    workshopId,
    titulo: steam.title || mod.displayName,
    descripcion: [steam.description, mod.description].filter(Boolean).join('\n'),
    tags: steam.tags,
    dependencias: mod.dependencies,
    referencias: mod.references,
    items: details ? details.items : [],
    archivos: listarArchivos(path.dirname(mod.filePath)),
  });
}

module.exports = { buildSignals, readModSignals, listarArchivos, origenDe };
