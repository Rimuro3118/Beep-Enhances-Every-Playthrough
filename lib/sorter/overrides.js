/**
 * The user's manual decisions (overrides.json, in BEEP's user-data folder, never in the repo).
 * Keyed by Workshop id when there is one, otherwise by .mod filename (lowercase):
 *   { "version": 1, "mods": { "2822248814": { "seccion": "7.1", "despuesDe": ["X.mod"], "antesDe": [], "fijar": false, "nota": "" } } }
 * Overrides beat the section classification; requirements declared in the .mod still win over them.
 */
const fs = require('fs');
const path = require('path');

const VACIO = { version: 1, mods: {} };

function claveOverride(signals) {
  return signals.workshopId ? String(signals.workshopId) : String(signals.filename || '').toLowerCase();
}

function leerOverrides(ruta) {
  try {
    const datos = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    return { version: 1, mods: datos && typeof datos.mods === 'object' ? datos.mods : {} };
  } catch {
    return { ...VACIO, mods: {} };
  }
}

function guardarOverrides(ruta, datos) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const limpio = { version: 1, mods: {} };
  for (const k of Object.keys(datos.mods || {}).sort()) {
    const o = datos.mods[k];
    const e = {};
    if (o.seccion) e.seccion = String(o.seccion);
    if (o.antesDe?.length) e.antesDe = [...o.antesDe];
    if (o.despuesDe?.length) e.despuesDe = [...o.despuesDe];
    if (o.fijar) e.fijar = true;
    if (o.nota) e.nota = String(o.nota);
    if (Object.keys(e).length) limpio.mods[k] = e;
  }
  const tmp = `${ruta}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(limpio, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, ruta);
  return limpio;
}

/** Sets (or clears, with null) one mod's override and returns the new data (pure). */
function ponerOverride(datos, clave, cambio) {
  const mods = { ...(datos.mods || {}) };
  if (cambio === null) delete mods[clave];
  else mods[clave] = { ...(mods[clave] || {}), ...cambio };
  return { version: 1, mods };
}

module.exports = { claveOverride, leerOverrides, guardarOverrides, ponerOverride };
