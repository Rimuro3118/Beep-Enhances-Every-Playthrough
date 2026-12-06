/**
 * Orchestrator (I/O): analyses a Kenshi installation with the four sorter modules.
 * Shared by the app (IPC) and the command-line tool. Reads only; never writes mods.cfg.
 */
const path = require('path');
const { discoverMods } = require('../mod-discovery');
const { leerMod, leerOrigenesBase } = require('./parser');
const { cargar, proponerOrden, informeConflictos } = require('./index');
const { claveOverride } = require('./overrides');

const idWorkshop = (mod) => /[?&]id=(\d+)/.exec(mod.url || '')?.[1] || null;

/**
 * @param {object} p
 * @param {string} p.gamePath
 * @param {string} [p.steamModsPath]
 * @param {boolean} [p.todos]            include installed mods that are not active
 * @param {'pegados'|'juntos'} [p.parches]
 * @param {boolean} [p.usarGuias]
 * @param {{ mods: object }} [p.overrides]
 * @param {(ids: string[]) => Promise<Record<string, {title:string, description:string, tags:string[]}>>} [p.detallesSteam]
 * @param {(fase: string, hecho: number, total: number) => void} [p.progreso]
 */
async function analizarInstalacion(p) {
  const progreso = p.progreso || (() => {});
  const base = cargar();
  const mods = discoverMods(p.gamePath, p.steamModsPath);
  const lista = mods
    .filter((m) => p.todos || m.active)
    .sort((a, b) => (a.active === b.active ? a.order - b.order : a.active ? -1 : 1));

  const ids = lista.map(idWorkshop).filter(Boolean);
  let steam = {};
  if (ids.length && p.detallesSteam) {
    try {
      steam = await p.detallesSteam(ids);
    } catch {
      steam = {}; // offline: classify with the mods' own data
    }
  }

  const origenesBase = leerOrigenesBase(p.gamePath);
  const leidos = lista.map((m, k) => {
    progreso('leer', k + 1, lista.length);
    return { mod: m, ...leerMod(m, steam[idWorkshop(m)] || {}, { origenesBase }) };
  });

  const senales = leidos.map((x) => x.signals);
  const opciones = { parches: p.parches, usarGuias: p.usarGuias !== false, overrides: p.overrides };
  const r = proponerOrden(senales, base, opciones);
  const camposPorMod = leidos.map((x) => ({ filename: x.signals.filename, touches: x.touches }));
  const conflictosPropuesto = informeConflictos(camposPorMod, r.orden, base);
  const conflictosActual = informeConflictos(camposPorMod, senales.map((s) => s.filename), base);

  const porFilename = new Map(r.clasificacion.map((x) => [x.filename, x]));
  const porLeido = new Map(leidos.map((x) => [x.signals.filename, x]));
  const nombreSeccion = new Map(base.c.secciones.map((s) => [s.codigo, s.nombre]));

  return {
    juego: p.gamePath,
    workshop: p.steamModsPath || null,
    modo: r.modo,
    total: lista.length,
    activos: lista.filter((m) => m.active).length,
    ordenActual: senales.map((s) => s.filename),
    orden: r.orden,
    filas: r.detalle.map((d) => {
      const x = porFilename.get(d.filename);
      const l = porLeido.get(d.filename);
      return {
        ...d,
        clave: claveOverride(l.signals),
        titulo: l.signals.titulo,
        workshopId: l.signals.workshopId,
        activo: l.mod.active,
        legible: l.legible,
        registros: l.signals.registros.total,
        seccion: x.seccion,
        seccionNombre: nombreSeccion.get(x.seccion) || '',
        contenido: x.contenido || null,
        confianza: x.confianza,
        revisar: x.revisar,
        porGuias: x.conocido,
        parche: x.esParche,
        tipoHijo: x.tipoHijo,
        anclado: x.anclado,
        override: x.override,
        dependenciasOcultas: x.dependenciasOcultas,
        ocultasFaltantes: x.ocultasFaltantes,
        motivos: x.motivos,
        alternativas: x.alternativas,
      };
    }),
    secciones: base.c.secciones.map((s) => ({ codigo: s.codigo, nombre: s.nombre })),
    avisos: r.avisos,
    faltantes: r.faltantes,
    conflictos: { propuesto: conflictosPropuesto, actual: { resumen: conflictosActual.resumen } },
  };
}

module.exports = { analizarInstalacion, idWorkshop };
