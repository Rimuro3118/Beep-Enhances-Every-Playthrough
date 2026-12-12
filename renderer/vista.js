// Pure helpers shared by the main screen and the sorter panel (and the tests): the saved order
// grouped by section, the one count of warnings every screen shows, and "only what changes".
(function (root) {
  /** Section codes compared as numbers: 1 < 1.1 < 2 < 9.8 < 10 < 10.1 < 11 < 12. */
  function compararSecciones(a, b) {
    const x = String(a).split('.').map(Number);
    const y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === undefined) return -1;
      if (y[i] === undefined) return 1;
      if (x[i] !== y[i]) return x[i] - y[i];
    }
    return 0;
  }

  const esSeparador = (archivo) => /^\[\d+(\.\d+)*\]/.test(archivo);
  const seccionDe = (d) => (d ? d.seccion || d.seccionSugerida || d.seccionHeredada || null : null);

  /**
   * The saved mods.cfg order, untouched, cut into runs of the same section (a new header each time
   * the section changes, so an unsorted mods.cfg shows its real order, not the proposal's).
   * @param {string[]} ordenActual  mods.cfg lines
   * @param {object[]} detalle      analysis rows (archivo, seccion, seccionSugerida, seccionHeredada…)
   * @param {{codigo:string,nombre:string}[]} secciones
   */
  function agruparGuardado(ordenActual, detalle, secciones) {
    const porArchivo = new Map((detalle || []).map((d) => [d.archivo.toLowerCase(), d]));
    const nombre = new Map((secciones || []).map((s) => [s.codigo, s.nombre]));
    const grupos = [];
    (ordenActual || []).forEach((archivo, i) => {
      const d = porArchivo.get(archivo.toLowerCase());
      const codigo = seccionDe(d);
      let g = grupos[grupos.length - 1];
      // A patch right under its parent's group stays there (it is glued to its parent, not a new section).
      const bajoSuPadre = g && d && d.padre && g.archivos.has(d.padre.toLowerCase());
      if (!g || (g.codigo !== codigo && !bajoSuPadre)) {
        g = { codigo, nombre: codigo ? nombre.get(codigo) || '' : '', filas: [], archivos: new Set() };
        grupos.push(g);
      }
      g.archivos.add(archivo.toLowerCase());
      g.filas.push({ pos: i + 1, archivo, d: d || null, separador: esSeparador(archivo) });
    });
    for (const g of grupos) {
      g.mods = g.filas.filter((f) => !f.separador).length;
      delete g.archivos;
    }
    return grupos;
  }

  /** The one count every screen shows (header, banner, tab, Play button). */
  function conteos(informe) {
    if (!informe) return { cambios: 0, criticos: 0, avisos: 0, porConfirmar: 0 };
    const dif = informe.diff || { movidos: [], activados: [], quitados: [] };
    const av = informe.avisos || [];
    return {
      cambios: dif.movidos.length + dif.activados.length + dif.quitados.length,
      criticos: av.filter((a) => a.nivel === 'critico').length,
      avisos: av.filter((a) => a.nivel === 'aviso').length,
      porConfirmar: (informe.detalle || []).filter((d) => d.porConfirmar).length,
    };
  }

  /**
   * Proposal rows with the unchanged runs folded: [{ d } | { sinCambios: n, desde, hasta }].
   * A row changes if it moved (relative order) or is new in mods.cfg.
   */
  function soloCambios(detalle, diff) {
    const cambia = new Set([...(diff.movidos || []), ...(diff.activados || [])].map((x) => x.archivo.toLowerCase()));
    const out = [];
    for (const d of detalle) {
      if (cambia.has(d.archivo.toLowerCase())) {
        out.push({ d });
        continue;
      }
      const ultimo = out[out.length - 1];
      if (ultimo && ultimo.sinCambios) {
        ultimo.sinCambios++;
        ultimo.hasta = d.posicion;
      } else out.push({ sinCambios: 1, desde: d.posicion, hasta: d.posicion });
    }
    return out;
  }

  /**
   * A backup as the user reads it: "2026-12-08 17:42:10 · antes de aplicar · 31 mods". Never the
   * .bak file name; an older backup with no reason shows only its date and time.
   * @param {{ nombre:string, fecha:string|null, motivo:string|null, lineas?:number }} r
   * @param {(clave:string, p?:object) => string} t
   */
  function textoRespaldo(r, t) {
    const partes = [r.fecha || t('ordenador.respaldoSinFecha')];
    if (r.motivo === 'aplicar' || r.motivo === 'restaurar') partes.push(t(`ordenador.respaldo_${r.motivo}`));
    if (r.lineas != null) partes.push(t('vista.nMods', { n: r.lineas }));
    return partes.join(' · ');
  }

  /**
   * Command palette search: mods whose file name or title contain every word typed, best first
   * (name starts with it, then a word of the name does, then anywhere; ties keep list order).
   * @param {{archivo:string, titulo?:string}[]} items
   * @returns the matching items, at most max
   */
  function buscarMods(items, consulta, max = 8) {
    const q = String(consulta || '').toLowerCase().trim();
    if (!q) return [];
    const palabras = q.split(/\s+/);
    const inicioPalabra = (s) => {
      for (let k = s.indexOf(q); k >= 0; k = s.indexOf(q, k + 1)) if (k === 0 || !/[a-z0-9]/.test(s[k - 1])) return true;
      return false;
    };
    const res = [];
    (items || []).forEach((it, i) => {
      const nombre = it.archivo.toLowerCase().replace(/\.mod$/, '');
      const texto = `${nombre} ${(it.titulo || '').toLowerCase()}`;
      if (!palabras.every((p) => texto.includes(p))) return;
      const rango = nombre.startsWith(q) ? 0 : inicioPalabra(nombre) ? 1 : nombre.includes(q) ? 2 : 3;
      res.push({ it, rango, i });
    });
    return res.sort((a, b) => a.rango - b.rango || a.i - b.i).slice(0, max).map((r) => r.it);
  }

  const api = { compararSecciones, agruparGuardado, conteos, soloCambios, esSeparador, textoRespaldo, buscarMods };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeepVista = api;
})(typeof window !== 'undefined' ? window : globalThis);
