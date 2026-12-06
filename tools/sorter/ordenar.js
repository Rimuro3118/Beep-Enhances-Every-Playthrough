#!/usr/bin/env node
// Proposes a load order for the mods installed on this computer. It NEVER writes mods.cfg.
//   node tools/sorter/ordenar.js [--juego <ruta Kenshi>] [--workshop <ruta 233860>] [--todos] [--pegados] [--sin-guias]
// --todos: include installed mods that are not active in mods.cfg.
// --pegados: patches right after their mod (default: together in [9]).
// --sin-guias: ignore guide knowledge (only the mod's own evidence).
// Writes tools/sorter/salida/orden-propuesto.json (with the reasons of every decision) and
// orden-propuesto.cfg (ready to review), and prints one summary line.
const fs = require('fs');
const path = require('path');
const { detectKenshiPaths } = require('../../lib/steam-detect');
const { discoverMods } = require('../../lib/mod-discovery');
const { readModSignals } = require('../../lib/sorter/signals');
const { cargar, proponerOrden } = require('../../lib/sorter');
const { detallesSteam } = require('./steam-cache');

const args = process.argv.slice(2);
const valor = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);

(async () => {
  const detectado = detectKenshiPaths() || {};
  const juego = valor('--juego') || detectado.gamePath;
  const workshop = valor('--workshop') || detectado.steamModsPath;
  if (!juego) throw new Error('No encuentro Kenshi; usa --juego <ruta>');

  const mods = discoverMods(juego, workshop);
  const lista = mods
    .filter((m) => args.includes('--todos') || m.active)
    .sort((a, b) => (a.active === b.active ? (a.order - b.order) : a.active ? -1 : 1));

  const ids = lista.map((m) => /[?&]id=(\d+)/.exec(m.url || '')?.[1]).filter(Boolean);
  const steam = ids.length ? await detallesSteam(ids) : {};
  const senales = lista.map((m) => readModSignals(m, steam[/[?&]id=(\d+)/.exec(m.url || '')?.[1]] || {}));

  const base = cargar();
  const r = proponerOrden(senales, base, { parches: args.includes('--pegados') ? 'pegados' : 'juntos', usarGuias: !args.includes('--sin-guias') });

  const porFilename = new Map(r.clasificacion.map((x) => [x.filename, x]));
  const informe = {
    juego,
    workshop,
    total: lista.length,
    orden: r.detalle.map((d) => {
      const x = porFilename.get(d.filename);
      return {
        ...d,
        seccion: x.seccion,
        confianza: x.confianza,
        revisar: x.revisar,
        porGuias: x.conocido,
        parche: x.esParche,
        dependenciasOcultas: x.dependenciasOcultas,
        motivos: x.motivos.map((m) => `${m.codigo ?? ''} ${m.fuente} +${m.puntos ?? 0} (${m.detalle})`),
        alternativas: x.alternativas,
      };
    }),
    faltantes: r.faltantes,
    ciclos: r.ciclos,
  };

  const dir = path.join(__dirname, 'salida');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'orden-propuesto.json'), JSON.stringify(informe, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'orden-propuesto.cfg'), r.orden.join('\n') + '\n');

  const cambiados = r.detalle.filter((d) => d.posicion !== d.antes).length;
  console.log(JSON.stringify({
    ruta: path.relative(process.cwd(), path.join(dir, 'orden-propuesto.json')),
    mods: lista.length,
    cambiosDePosicion: cambiados,
    porGuias: r.clasificacion.filter((x) => x.conocido).length,
    revisar: r.clasificacion.filter((x) => x.revisar).map((x) => x.filename),
    dependenciasOcultas: r.clasificacion.filter((x) => x.dependenciasOcultas.length).length,
    faltantes: r.faltantes.length,
    ciclos: r.ciclos.length,
  }));
})().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
