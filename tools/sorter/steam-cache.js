// Fetches Workshop details in batches of 100 with an on-disk cache (tools/sorter/cache/steam.json).
const fs = require('fs');
const path = require('path');
const { fetchWorkshopDetails } = require('../../lib/steam-api');

const RUTA = path.join(__dirname, 'cache', 'steam.json');

async function detallesSteam(ids) {
  let cache = {};
  try {
    cache = JSON.parse(fs.readFileSync(RUTA, 'utf8'));
  } catch {
    /* empty cache */
  }
  const faltan = [...new Set(ids)].filter((id) => !cache[id]);
  for (let i = 0; i < faltan.length; i += 100) {
    const lote = faltan.slice(i, i + 100);
    const r = await fetchWorkshopDetails(lote);
    // An empty answer means a network error: do not cache it, so the next run retries.
    if (!Object.keys(r).length) continue;
    for (const id of lote) cache[id] = r[id] || { title: '', description: '', tags: [], noEncontrado: true };
  }
  if (faltan.length) {
    fs.mkdirSync(path.dirname(RUTA), { recursive: true });
    fs.writeFileSync(RUTA, JSON.stringify(cache));
  }
  return cache;
}

module.exports = { detallesSteam };
