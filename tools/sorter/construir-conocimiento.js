#!/usr/bin/env node
// Builds lib/sorter/conocimiento.json from the guide data exported by mi-sistema:
//   node tools/sorter/construir-conocimiento.js <colecciones.json> <ordenes.json> [--excluir id,id]
// colecciones.json: steam-collections.js output (workshop ids + KLOO section of each mod).
// ordenes.json:     steam-loadorders.js output (real mods.cfg of each guide, by filename).
// --excluir: collection ids left out (to evaluate without "knowing the answer").
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const iEx = args.indexOf('--excluir');
const excluir = new Set(iEx >= 0 ? args[iEx + 1].split(',') : []);
const [rutaCol, rutaOrd] = args.filter((a, i) => iEx < 0 || (i !== iEx && i !== iEx + 1));
const salida = path.join(__dirname, '..', '..', 'lib', 'sorter', 'conocimiento.json');

if (!rutaCol || !rutaOrd) {
  console.error('Uso: node tools/sorter/construir-conocimiento.js <colecciones.json> <ordenes.json> [--excluir id,id]');
  process.exit(1);
}

const leer = (r) => JSON.parse(fs.readFileSync(r, 'utf8'));
const redondear = (n) => Math.round(n * 1000) / 1000;

// A collection is a usable source only if its separators are spread over the list
// (an alphabetical list with all separators at the top is not a load order).
function ordenada(col) {
  const seps = col.separadores.filter((s) => s.codigo);
  return seps.length >= 5 && seps.at(-1).pos > col.total * 0.5;
}

function acumular(destino, clave, seccion, rel, fuente) {
  const d = (destino[clave] ||= { s: {}, _p: [], f: [] });
  if (seccion) d.s[seccion] = (d.s[seccion] || 0) + 1;
  if (rel != null) d._p.push(rel);
  if (!d.f.includes(fuente)) d.f.push(fuente);
}

function cerrar(tabla) {
  const out = {};
  for (const k of Object.keys(tabla).sort()) {
    const { s, _p, f } = tabla[k];
    const e = { f: f.sort() };
    if (Object.keys(s).length) e.s = s;
    if (_p.length) e.p = redondear(_p.reduce((a, b) => a + b, 0) / _p.length);
    out[k] = e;
  }
  return out;
}

const porId = {};
const porArchivo = {};
const fuentes = [];

for (const col of leer(rutaCol).colecciones) {
  if (excluir.has(col.id) || !ordenada(col)) continue;
  fuentes.push({ tipo: 'coleccion', id: col.id, titulo: col.titulo });
  col.mods.forEach((m, i) => acumular(porId, m.id, m.seccion, i / Math.max(1, col.mods.length - 1), col.id));
}

for (const o of leer(rutaOrd).ordenes) {
  if (excluir.has(o.id.split('/')[0])) continue;
  fuentes.push({ tipo: 'mods.cfg', id: o.id, titulo: o.titulo });
  o.mods.forEach((m, i) => acumular(porArchivo, m.titulo.toLowerCase() + '.mod', m.seccion, i / Math.max(1, o.mods.length - 1), o.id));
}

const datos = { version: 1, fuentes, porId: cerrar(porId), porArchivo: cerrar(porArchivo) };
fs.writeFileSync(salida, JSON.stringify(datos) + '\n');
console.log(JSON.stringify({ ruta: path.relative(process.cwd(), salida), fuentes: fuentes.length, porId: Object.keys(datos.porId).length, porArchivo: Object.keys(datos.porArchivo).length }));
