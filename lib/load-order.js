const fs = require('fs');
const path = require('path');

const MAX_HISTORIAL = 10;

/** Writes a file atomically: temp file in the same folder, then rename (no half-written mods.cfg). */
function escribirAtomico(ruta, contenido) {
  const tmp = `${ruta}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, contenido, 'utf8');
  try {
    fs.renameSync(tmp, ruta);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw err;
  }
}

function sello(fecha) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${fecha.getFullYear()}${p(fecha.getMonth() + 1)}${p(fecha.getDate())}-${p(fecha.getHours())}${p(fecha.getMinutes())}${p(fecha.getSeconds())}-${p(fecha.getMilliseconds(), 3)}`;
}

/** Lists the history backups (newest first). */
function listarRespaldos(historialDir) {
  if (!historialDir || !fs.existsSync(historialDir)) return [];
  return fs
    .readdirSync(historialDir)
    .filter((f) => /^mods-\d{8}-\d{6}-\d{3}\.cfg$/.test(f))
    .sort()
    .reverse()
    .map((f) => path.join(historialDir, f));
}

/**
 * Saves the load order. Before touching mods.cfg it copies the current one to mods.cfg.bak and,
 * if `opciones.historialDir` is given, to a timestamped history (last 10 kept). The write is atomic.
 * @param {string} gamePath
 * @param {string[]} activeModFilenames
 * @param {{ historialDir?: string, ahora?: Date }} [opciones]
 */
function saveLoadOrder(gamePath, activeModFilenames, opciones = {}) {
  const dataDir = path.join(gamePath, 'data');
  const cfgPath = path.join(dataDir, 'mods.cfg');
  const backupPath = path.join(dataDir, 'mods.cfg.bak');

  if (!fs.existsSync(dataDir)) {
    return { success: false, error: 'Kenshi data directory not found: ' + dataDir };
  }

  try {
    let respaldo = null;
    if (fs.existsSync(cfgPath)) {
      fs.copyFileSync(cfgPath, backupPath);
      if (opciones.historialDir) {
        fs.mkdirSync(opciones.historialDir, { recursive: true });
        respaldo = path.join(opciones.historialDir, `mods-${sello(opciones.ahora || new Date())}.cfg`);
        fs.copyFileSync(cfgPath, respaldo);
        for (const viejo of listarRespaldos(opciones.historialDir).slice(MAX_HISTORIAL)) fs.unlinkSync(viejo);
      }
    }

    escribirAtomico(cfgPath, activeModFilenames.join('\r\n'));
    return { success: true, backup: fs.existsSync(backupPath) ? backupPath : null, historial: respaldo };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Restores mods.cfg from a backup file (mods.cfg.bak or a history entry). The current mods.cfg is
 * itself saved to the history first, so a restore can be undone.
 */
function restoreLoadOrder(gamePath, origen, opciones = {}) {
  try {
    const lineas = fs.readFileSync(origen, 'utf8').split(/\r?\n/).filter((l) => l.trim());
    return saveLoadOrder(gamePath, lineas, opciones);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = { saveLoadOrder, restoreLoadOrder, listarRespaldos, MAX_HISTORIAL };
