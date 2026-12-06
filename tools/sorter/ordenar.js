#!/usr/bin/env node
// Proposes a load order for the mods installed on this computer. It NEVER writes mods.cfg.
//   node tools/sorter/ordenar.js [--juego <ruta Kenshi>] [--workshop <ruta 233860>] [--todos] [--juntos] [--sin-guias] [--overrides <overrides.json>]
// --todos: include installed mods that are not active in mods.cfg.
// --juntos: patches together in [9] (default: hanging under their parent, family tree).
// --sin-guias: ignore guide knowledge (only the mod's own evidence).
// Writes tools/sorter/salida/orden-propuesto.json (every decision with its reasons + field conflicts)
// and orden-propuesto.cfg (ready to review), and prints one summary line.
const fs = require('fs');
const path = require('path');
const { detectKenshiPaths } = require('../../lib/steam-detect');
const { analizarInstalacion } = require('../../lib/sorter/analizar-instalacion');
const { leerOverrides } = require('../../lib/sorter/overrides');
const { detallesSteam } = require('./steam-cache');

const args = process.argv.slice(2);
const valor = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);

(async () => {
  const detectado = detectKenshiPaths() || {};
  const gamePath = valor('--juego') || detectado.gamePath;
  if (!gamePath) throw new Error('No encuentro Kenshi; usa --juego <ruta>');

  const informe = await analizarInstalacion({
    gamePath,
    steamModsPath: valor('--workshop') || detectado.steamModsPath,
    todos: args.includes('--todos'),
    parches: args.includes('--juntos') ? 'juntos' : 'pegados',
    usarGuias: !args.includes('--sin-guias'),
    overrides: valor('--overrides') ? leerOverrides(valor('--overrides')) : undefined,
    detallesSteam,
  });

  const dir = path.join(__dirname, 'salida');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'orden-propuesto.json'), JSON.stringify(informe, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'orden-propuesto.cfg'), informe.orden.join('\n') + '\n');

  console.log(JSON.stringify({
    ruta: path.relative(process.cwd(), path.join(dir, 'orden-propuesto.json')),
    modo: informe.modo,
    mods: informe.total,
    activos: informe.activos,
    cambiosDePosicion: informe.filas.filter((f) => f.posicion !== f.antes).length,
    porGuias: informe.filas.filter((f) => f.porGuias).length,
    revisar: informe.filas.filter((f) => f.revisar).map((f) => f.filename),
    avisos: informe.avisos.map((a) => `${a.nivel}: ${a.texto}`),
    conflictos: { propuesto: informe.conflictos.propuesto.resumen, actual: informe.conflictos.actual.resumen },
  }));
})().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
