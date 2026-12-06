/**
 * Section classifier: scores each section of the pyramid with the evidence of a mod
 * (internal records, folder files, Steam tags, text, guide votes) and picks the best one.
 * All rules come from secciones.json; this file has no section-specific logic.
 */

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const macroDe = (codigo) => String(codigo).split('.')[0];
const redondear = (n) => Math.round(n * 100) / 100;

function patronArchivo(p) {
  const pat = p.toLowerCase();
  if (pat.startsWith('*.')) {
    const ext = pat.slice(1);
    return (f) => f.endsWith(ext);
  }
  if (pat.endsWith('/**')) {
    const dir = pat.slice(0, -3);
    return (f) => f.startsWith(dir + '/') || f.includes('/' + dir + '/');
  }
  return (f) => f.includes(pat);
}

function regexPalabra(kw) {
  return new RegExp(`(^|[^a-z0-9])${escape(kw.toLowerCase())}([^a-z0-9]|$)`);
}

/** Pre-compiles the rules file (call once). */
function compileRules(rules) {
  const secciones = rules.secciones.map((s, indice) => {
    const sn = s.senales || {};
    return {
      codigo: s.codigo,
      nombre: s.nombre,
      indice,
      macro: macroDe(s.codigo),
      registros: sn.registros || [],
      registrosNuevos: sn.registrosNuevos || [],
      registrosEditados: sn.registrosEditados || [],
      archivos: (sn.archivos || []).map(patronArchivo),
      tags: (sn.tags || []).map((t) => t.toLowerCase()),
      texto: (sn.texto || []).map((kw) => ({ kw, re: regexPalabra(kw) })),
    };
  });
  const indice = new Map(secciones.map((s) => [s.codigo, s.indice]));
  return {
    rules,
    secciones,
    indice,
    tagsIgnorados: new Set((rules.tagsIgnorados || []).map((t) => t.toLowerCase())),
    parcheTexto: (rules.parches?.texto || []).map(regexPalabra),
    parcheMenciones: (rules.parches?.menciones || []).map(regexPalabra),
    parcheExcepciones: (rules.parches?.excepciones || []).map((e) => new RegExp(e, "i")),
    separador: rules.separadores ? new RegExp(rules.separadores, 'i') : null,
  };
}

function limpiarTexto(s, max) {
  return String(s || '')
    .replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .slice(0, max)
    .toLowerCase();
}

/** Points of every section with its reasons (without guide votes). */
function puntuar(signals, c) {
  const { pesos, texto: cfgTexto = {} } = c.rules;
  const titulo = limpiarTexto(signals.titulo, 300);
  const desc = limpiarTexto(signals.descripcion, 1500);
  const tags = signals.tags.map((t) => t.toLowerCase()).filter((t) => !c.tagsIgnorados.has(t));
  // Record types can weigh less than 1 (rules.registrosPeso): e.g. thousands of tiny dialogue lines
  // should not outweigh the armours and factions of the same mod.
  const porTipo = signals.registros.porTipo;
  const pesoTipo = (t) => c.rules.registrosPeso?.[t] ?? 1;
  const total = Object.entries(porTipo).reduce((n, [t, v]) => n + pesoTipo(t) * (v.nuevos + v.editados), 0);
  const cuenta = (tipos, campo) =>
    tipos.reduce((n, t) => n + (porTipo[t] ? pesoTipo(t) * (campo ? porTipo[t][campo] : porTipo[t].nuevos + porTipo[t].editados) : 0), 0);

  const puntos = new Map();
  const motivos = [];
  const sumar = (s, fuente, pts, detalle) => {
    if (pts <= 0) return;
    puntos.set(s.codigo, (puntos.get(s.codigo) || 0) + pts);
    motivos.push({ codigo: s.codigo, fuente, puntos: redondear(pts), detalle });
  };

  for (const s of c.secciones) {
    if (total > 0) {
      const n = cuenta(s.registros) + cuenta(s.registrosNuevos, 'nuevos') + cuenta(s.registrosEditados, 'editados');
      if (n) sumar(s, 'registros', pesos.registros * (n / total), `${Math.round((100 * n) / total)}% de los registros`);
    }
    if (s.archivos.length && signals.archivos.length) {
      const n = signals.archivos.filter((f) => s.archivos.some((m) => m(f))).length;
      if (n) sumar(s, 'archivos', pesos.archivos * Math.min(1, (2 * n) / signals.archivos.length), `${n} archivos`);
    }
    if (s.tags.length && tags.length) {
      const hits = tags.filter((t) => s.tags.includes(t));
      if (hits.length) sumar(s, 'tags', pesos.tags * (hits.length / tags.length), hits.join(', '));
    }
    if (s.texto.length) {
      let valor = 0;
      const hits = [];
      for (const { kw, re } of s.texto) {
        if (re.test(titulo)) {
          valor += cfgTexto.multiplicadorTitulo || 2;
          hits.push(`"${kw}" (título)`);
        } else if (re.test(desc)) {
          valor += cfgTexto.multiplicadorDescripcion ?? 0.5;
          hits.push(`"${kw}"`);
        }
      }
      if (valor) sumar(s, 'texto', pesos.texto * Math.min(cfgTexto.maxPalabras || 3, valor), hits.slice(0, 4).join(', '));
    }
  }
  return { puntos, motivos };
}

/** Picks macro section, then sub-section; ties go to the one lower in the pyramid. */
function elegir(puntos, c) {
  // Aisle score = best shelf + a fraction of the other shelves (rules.pasillo.restoFactor), so that
  // evidence spread over several shelves counts, but an aisle with many shelves does not win by volume.
  const factor = c.rules.pasillo?.restoFactor ?? 0.5;
  const estantes = new Map();
  for (const [codigo, pts] of puntos) (estantes.get(macroDe(codigo)) || estantes.set(macroDe(codigo), []).get(macroDe(codigo))).push(pts);
  const porMacro = new Map();
  for (const [macro, lista] of estantes) {
    const [mejor, ...resto] = lista.sort((x, y) => y - x);
    porMacro.set(macro, mejor + factor * resto.reduce((x, y) => x + y, 0));
  }
  const orden = [...porMacro.entries()].sort((a, b) => b[1] - a[1] || (c.indice.get(b[0]) ?? 0) - (c.indice.get(a[0]) ?? 0));
  if (!orden.length) return null;
  const [macro, top] = orden[0];
  const segundo = orden[1]?.[1] || 0;
  const subs = [...puntos.entries()]
    .filter(([codigo]) => macroDe(codigo) === macro && codigo !== macro)
    .sort((a, b) => b[1] - a[1] || c.indice.get(b[0]) - c.indice.get(a[0]));
  const seccion = subs.length && subs[0][1] > 0 ? subs[0][0] : macro;
  return {
    seccion,
    macro,
    puntos: redondear(top),
    margen: top > 0 ? redondear((top - segundo) / top) : 0,
    alternativas: orden.slice(0, 3).map(([codigo, pts]) => ({ codigo, puntos: redondear(pts) })),
  };
}

/**
 * Classifies one mod.
 * @param {ReturnType<import('./signals').buildSignals>} signals
 * @param {ReturnType<typeof compileRules>} c
 * @param {{ s: Record<string, number> } | null} [conocido]  guide votes for this mod (section -> votes)
 */
function classify(signals, c, conocido = null) {
  const { rules } = c;
  const base = { filename: signals.filename, esSeparador: false, esParche: false };

  const sep = c.separador && c.separador.exec(signals.filename.replace(/\.mod$/i, ''));
  if (sep || /^kenshi load order organizer/i.test(signals.filename)) {
    const codigo = sep && sep[1] && c.indice.has(sep[1]) ? sep[1] : null;
    return { ...base, esSeparador: true, seccion: codigo, macro: codigo && macroDe(codigo), puntos: 0, margen: 1, confianza: 'alta', revisar: false, motivos: [{ fuente: 'separador', detalle: 'separador de orden de carga' }], alternativas: [] };
  }

  const { puntos, motivos } = puntuar(signals, c);

  if (conocido && conocido.s) {
    const votos = Object.values(conocido.s).reduce((a, b) => a + b, 0);
    for (const [codigo, v] of Object.entries(conocido.s)) {
      if (!c.indice.has(codigo)) continue;
      const pts = rules.pesos.guia * (v / votos);
      puntos.set(codigo, (puntos.get(codigo) || 0) + pts);
      motivos.push({ codigo, fuente: 'guia', puntos: redondear(pts), detalle: `${v} de ${votos} guías` });
    }
  }

  // Patches: detected by name or by mostly editing records of their own dependencies.
  // Title says patch/fix, or names a big overhaul it adapts to ("X - UWE"), unless it is a known exception.
  const nombres = [signals.titulo.toLowerCase(), signals.filename.toLowerCase().replace(/.mod$/, "")];
  const excepcion = c.parcheExcepciones.some((re) => nombres.some((t) => re.test(t)));
  const tituloParche = !excepcion && [...c.parcheTexto, ...c.parcheMenciones].some((re) => nombres.some((t) => re.test(t)));
  const deps = new Set(signals.dependencias.map((d) => d.toLowerCase()));
  const editadosDeDeps = Object.entries(signals.origenes).filter(([o]) => deps.has(o)).reduce((n, [, k]) => n + k, 0);
  const porDependencias = deps.size >= 2 && signals.registros.total > 0 && editadosDeDeps / signals.registros.total >= 0.5;
  const esParche = tituloParche || porDependencias;

  const guiaParche = conocido && conocido.s && Object.keys(conocido.s).some((k) => macroDe(k) === rules.parches?.seccion);
  // For patches, the content (what they patch) decides the sub-section of the patches aisle.
  const sinParches = new Map([...puntos].filter(([k]) => macroDe(k) !== rules.parches?.seccion));
  const eleccion = elegir(esParche && !guiaParche ? sinParches : puntos, c);

  let resultado;
  if (!eleccion || eleccion.puntos <= 0) {
    resultado = { seccion: rules.porDefecto, macro: macroDe(rules.porDefecto), puntos: 0, margen: 0, alternativas: [] };
  } else {
    resultado = eleccion;
  }

  if (esParche && rules.parches && !guiaParche) {
    const mapa = rules.parches.mapa || {};
    const destino = mapa[resultado.seccion] || mapa[resultado.macro] || rules.parches.seccion;
    motivos.push({ codigo: destino, fuente: 'parche', puntos: 0, detalle: tituloParche ? 'nombre de parche' : `edita registros de ${[...deps].join(', ')}` });
    resultado = { ...resultado, contenido: resultado.seccion, seccion: destino, macro: macroDe(destino) };
  }

  const { minimoPuntos = 3, margenMinimo = 0.2 } = rules.confianza || {};
  const revisar = resultado.puntos < minimoPuntos || resultado.margen < margenMinimo;
  const confianza = revisar ? 'baja' : resultado.margen >= 0.5 && resultado.puntos >= 10 ? 'alta' : 'media';

  return {
    ...base,
    ...resultado,
    esParche,
    confianza,
    revisar,
    motivos: motivos.sort((a, b) => b.puntos - a.puntos).slice(0, 6),
  };
}

module.exports = { compileRules, classify, macroDe };
