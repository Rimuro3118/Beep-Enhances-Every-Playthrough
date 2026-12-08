/**
 * Bridge between BEEP (CommonJS) and the kenshi-sorter core (ES module, file:../kenshi-sorter).
 * Used by the worker (analysis) and by the main process (overrides, writing, backups).
 * Nothing here writes mods.cfg except escribirModsCfg of the core, which requires the
 * confirmation code of the preview the user saw.
 */
const path = require('path');

let nucleoP = null;
/** The core, imported once. */
const nucleo = () => (nucleoP ||= import('kenshi-sorter'));

/**
 * Refreshes the Workshop details cache (descriptions, tags, Required items) of the installed
 * Workshop mods through the Steam Web API only (batches of 100, 2 s apart, backoff on 429, a week
 * of cache). Runs in the background: one refresh at a time, the next analysis uses what it saved.
 */
let refresco = null;
function refrescarEnSegundoPlano(ks, p) {
  if (refresco) return refresco;
  refresco = (async () => {
    try {
      const ids = ks.listarMods({ juego: p.gamePath, workshop: p.steamModsPath || null }).map((m) => m.workshopId).filter(Boolean);
      await ks.detallesWorkshop(ids, { rutaCache: ks.rutaCacheWorkshop(p.dirCache), requeridos: true });
    } catch {
      // offline or a bad cache: the next analysis just uses what there is
    } finally {
      refresco = null;
    }
  })();
  return refresco;
}

/** Steam limited us recently (the core saves the pause in the cache): tell the user. */
function steamEnPausa(ks, dirCache) {
  try {
    const meta = JSON.parse(require('fs').readFileSync(ks.rutaCacheWorkshop(dirCache), 'utf8'))._meta;
    return !!meta && meta.limitadoHasta > Date.now();
  } catch {
    return false;
  }
}

/**
 * Runs the read-only analysis and returns what the sorter panel draws. It never waits for Steam:
 * it sorts with the cached Workshop data and refreshes that cache in the background.
 * @param {{ gamePath:string, steamModsPath?:string|null, dirCache:string, rutaOverrides:string,
 *           usarGuias?:boolean, red?:boolean }} p   red: false = do not ask Steam (cache only)
 */
async function analizarOrden(p) {
  const ks = await nucleo();
  const a = ks.analizarInstalacion({ juego: p.gamePath, workshop: p.steamModsPath || null }, {
    dirCache: p.dirCache,
    rutaOverrides: p.rutaOverrides,
    usarGuias: p.usarGuias !== false,
  });
  const enPausa = steamEnPausa(ks, p.dirCache);
  if (p.red !== false && !enPausa) refrescarEnSegundoPlano(ks, p);
  const { reglas } = ks.cargarReglas();
  const overrides = ks.leerOverrides(p.rutaOverrides);
  return {
    rutaCfg: a.rutaCfg,
    ordenActual: a.ordenActual,
    orden: a.orden,
    lineas: a.lineas,
    detalle: a.detalle.map((d) => {
      const clave = ks.claveOverride({ workshopId: d.workshopId, archivo: d.archivo });
      return { ...d, clave, override: !!overrides.mods[clave] };
    }),
    avisos: enPausa
      ? [...a.avisos, { nivel: 'aviso', tipo: 'steam-limitado', mods: [], texto: 'Steam ha limitado las peticiones: se usan los datos guardados y no se le volverá a preguntar durante 30 minutos.' }]
      : a.avisos,
    checklist: a.checklist || [],
    descartadas: a.descartadas,
    diff: a.diff,
    conflictos: a.conflictos,
    ficha: a.ficha,
    escribible: a.escribible,
    ms: a.ms,
    secciones: reglas.secciones.map((s) => ({ codigo: s.codigo, nombre: s.nombre })),
    overrides,
  };
}

/**
 * Applies one change from the panel to overrides.json and returns the saved data.
 * cambio: null (clear the mod) | { seccion } | { despuesDe } | { quitarDespuesDe } |
 *         { fijar: true, archivo, ordenActual } | { fijar: false }
 */
async function cambiarOverride(rutaOverrides, clave, cambio) {
  const ks = await nucleo();
  const datos = ks.leerOverrides(rutaOverrides);
  const k = String(clave);
  const actual = datos.mods[k] || {};
  let nuevo;
  if (cambio === null) nuevo = ks.ponerOverride(datos, k, null);
  else if (cambio.despuesDe) nuevo = ks.ponerDespues(datos, k, String(cambio.despuesDe));
  else if (cambio.quitarDespuesDe) nuevo = ks.ponerOverride(datos, k, { despuesDe: (actual.despuesDe || []).filter((x) => x !== cambio.quitarDespuesDe) });
  else if (cambio.fijar === true) nuevo = ks.fijarMod(datos, k, String(cambio.archivo), cambio.ordenActual || []);
  else if (cambio.fijar === false) nuevo = ks.ponerOverride(datos, k, { fijar: false, fijadoBajo: undefined });
  else if ('seccion' in cambio) nuevo = ks.ponerOverride(datos, k, { seccion: cambio.seccion || undefined });
  else throw new Error('Cambio de override no reconocido');
  return ks.guardarOverrides(rutaOverrides, nuevo);
}

/**
 * The user's decisions as a file to send back (pure): each decision with the mod's ids and what
 * BEEP had suggested before it. No paths or personal data, only mod names and Workshop ids.
 * @param {{ mods: Record<string, object> }} overrides
 * @param {object[]} detalle  rows of the last analysis (clave, archivo, workshopId, titulo, sugerencia)
 */
function informeDecisiones(overrides, detalle, { app = 'BEEP Kenshi Mod Manager', fecha = new Date().toISOString() } = {}) {
  const porClave = new Map((detalle || []).map((d) => [String(d.clave), d]));
  const decisiones = Object.keys(overrides.mods || {}).sort().map((clave) => {
    const d = porClave.get(clave) || {};
    const s = d.sugerencia || null;
    return {
      clave,
      workshopId: d.workshopId || (/^\d+$/.test(clave) ? clave : null),
      archivo: d.archivo || (/\.mod$/i.test(clave) ? clave : null),
      titulo: d.titulo || null,
      decision: overrides.mods[clave],
      sugerenciaBEEP: s ? { seccion: s.seccion ?? null, confianza: s.confianza ?? null, explicacion: s.explicacion ?? null } : null,
    };
  });
  return { formato: 'beep-decisiones', version: 1, app, fecha, decisiones };
}

/** Writes mods.cfg through the core (code check, Kenshi-running check, dated backup). */
async function aplicarOrden(gamePath, lineas, ficha, opciones = {}) {
  const ks = await nucleo();
  const r = ks.escribirModsCfg(path.join(gamePath, 'data', 'mods.cfg'), lineas, { ficha, ...opciones });
  return { ...r, respaldo: r.respaldo ? path.basename(r.respaldo) : null };
}

/**
 * Backups next to mods.cfg, newest first: file name, date and time, what it holds ('aplicar' =
 * the order before applying, 'restaurar' = before restoring, null = an older backup) and lines.
 */
async function listarRespaldos(gamePath) {
  const ks = await nucleo();
  const fs = require('fs');
  return ks.listarRespaldos(path.join(gamePath, 'data', 'mods.cfg')).map((ruta) => ({
    nombre: path.basename(ruta),
    fecha: (ks.infoRespaldo(ruta) || {}).fecha || null,
    motivo: (ks.infoRespaldo(ruta) || {}).motivo || null,
    lineas: fs.readFileSync(ruta, 'utf8').split(/\r?\n/).filter((l) => l.trim()).length,
  }));
}

/** Restores a backup given by its bare file name (the core checks the name pattern). */
async function restaurar(gamePath, nombre, opciones = {}) {
  if (typeof nombre !== 'string' || path.basename(nombre) !== nombre) throw new Error('Nombre de respaldo no válido');
  const ks = await nucleo();
  const r = ks.restaurarRespaldo(path.join(gamePath, 'data', 'mods.cfg'), { respaldo: nombre, ...opciones });
  return { lineas: r.lineas, respaldoPrevio: r.respaldoPrevio ? path.basename(r.respaldoPrevio) : null };
}

module.exports = { nucleo, analizarOrden, refrescarEnSegundoPlano, cambiarOverride, aplicarOrden, listarRespaldos, restaurar, informeDecisiones };
