/**
 * MotorReglas: decides the section of each mod.
 *
 * Precedence (highest first):
 *   1. user override (overrides.json)         -> section fixed by the user
 *   2. anchor (rules.anclajes)                -> mega-mods / overhauls that must not move by points
 *   3. evidence points: guide votes, internal records, folder files, Steam tags, text,
 *      gated and boosted by boolean conditions (`requiere`, `extra`) of each section.
 * Hard requirements of the .mod are not decided here: the patch graph enforces them.
 *
 * All section knowledge lives in secciones.json; this file has no section-specific logic.
 */
const { parseCondicion, evaluar, patronArchivo, regexPalabra } = require('./condiciones');

const macroDe = (codigo) => String(codigo).split('.')[0];
const redondear = (n) => Math.round(n * 100) / 100;

function compilarCondicion(expr, donde) {
  try {
    return parseCondicion(expr);
  } catch (err) {
    throw new Error(`secciones.json, ${donde}: ${err.message}`);
  }
}

/** Pre-compiles the rules file (call once). Throws with the section code if a condition is invalid. */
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
      requiere: s.requiere ? compilarCondicion(s.requiere, `sección ${s.codigo} (requiere)`) : null,
      extra: (s.extra || []).map((e, k) => ({
        si: compilarCondicion(e.si, `sección ${s.codigo} (extra ${k + 1})`),
        puntos: e.puntos,
        motivo: e.motivo || (typeof e.si === 'string' ? e.si : 'condición'),
      })),
    };
  });
  const indice = new Map(secciones.map((s) => [s.codigo, s.indice]));
  const hermanos = rules.parches?.hermanos || {};
  return {
    rules,
    secciones,
    indice,
    tagsIgnorados: new Set((rules.tagsIgnorados || []).map((t) => t.toLowerCase())),
    parcheTexto: (rules.parches?.texto || []).map(regexPalabra),
    parcheMenciones: (rules.parches?.menciones || []).map(regexPalabra),
    parcheExcepciones: (rules.parches?.excepciones || []).map((e) => new RegExp(e, 'i')),
    hermanosContenido: (hermanos.contenido || []).map(regexPalabra),
    hermanosCorreccion: (hermanos.correccion || []).map(regexPalabra),
    anclajes: (rules.anclajes || []).map((a) => ({ ...a, re: new RegExp(a.patron, 'i') })),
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

/** Evaluation context shared by points and conditions. */
function contexto(signals, c) {
  const porTipo = signals.registros.porTipo;
  const pesoTipo = (t) => c.rules.registrosPeso?.[t] ?? 1;
  return {
    porTipo,
    pesoTipo,
    // Record types can weigh less than 1 (rules.registrosPeso): thousands of tiny dialogue lines
    // must not outweigh the armours and factions of the same mod.
    totalPonderado: Object.entries(porTipo).reduce((n, [t, v]) => n + pesoTipo(t) * (v.nuevos + v.editados), 0),
    titulo: limpiarTexto(signals.titulo, 300),
    desc: limpiarTexto(signals.descripcion, 1500),
    tags: signals.tags.map((t) => t.toLowerCase()).filter((t) => !c.tagsIgnorados.has(t)),
    archivos: signals.archivos,
    dependencias: signals.dependencias.length,
  };
}

/** Points of every section with its reasons (without guide votes). */
function puntuar(signals, c, ctx) {
  const { pesos, texto: cfgTexto = {} } = c.rules;
  const { porTipo, pesoTipo, totalPonderado: total } = ctx;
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
    if (s.requiere && !evaluar(s.requiere, ctx)) continue;
    if (total > 0) {
      const n = cuenta(s.registros) + cuenta(s.registrosNuevos, 'nuevos') + cuenta(s.registrosEditados, 'editados');
      if (n) sumar(s, 'registros', pesos.registros * (n / total), `${Math.round((100 * n) / total)}% de los registros`);
    }
    if (s.archivos.length && ctx.archivos.length) {
      const n = ctx.archivos.filter((f) => s.archivos.some((m) => m(f))).length;
      if (n) sumar(s, 'archivos', pesos.archivos * Math.min(1, (2 * n) / ctx.archivos.length), `${n} archivos`);
    }
    if (s.tags.length && ctx.tags.length) {
      const hits = ctx.tags.filter((t) => s.tags.includes(t));
      if (hits.length) sumar(s, 'tags', pesos.tags * (hits.length / ctx.tags.length), hits.join(', '));
    }
    if (s.texto.length) {
      let valor = 0;
      const hits = [];
      for (const { kw, re } of s.texto) {
        if (re.test(ctx.titulo)) {
          valor += cfgTexto.multiplicadorTitulo || 2;
          hits.push(`"${kw}" (título)`);
        } else if (re.test(ctx.desc)) {
          valor += cfgTexto.multiplicadorDescripcion ?? 0.5;
          hits.push(`"${kw}"`);
        }
      }
      if (valor) sumar(s, 'texto', pesos.texto * Math.min(cfgTexto.maxPalabras || 3, valor), hits.slice(0, 4).join(', '));
    }
    for (const e of s.extra) if (evaluar(e.si, ctx)) sumar(s, 'condicion', e.puntos, e.motivo);
  }
  return { puntos, motivos };
}

/** Picks macro section, then sub-section; ties go to the one lower in the pyramid. */
function elegir(puntos, c) {
  // Aisle score = best shelf + a fraction of the other shelves (rules.pasillo.restoFactor), so that
  // evidence spread over several shelves counts, but an aisle with many shelves does not win by volume.
  const factor = c.rules.pasillo?.restoFactor ?? 0.5;
  const estantes = new Map();
  for (const [codigo, pts] of puntos) {
    if (pts <= 0) continue;
    const m = macroDe(codigo);
    if (!estantes.has(m)) estantes.set(m, []);
    estantes.get(m).push(pts);
  }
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
    .filter(([codigo, pts]) => macroDe(codigo) === macro && codigo !== macro && pts > 0)
    .sort((a, b) => b[1] - a[1] || c.indice.get(b[0]) - c.indice.get(a[0]));
  return {
    seccion: subs.length ? subs[0][0] : macro,
    macro,
    puntos: redondear(top),
    margen: top > 0 ? redondear((top - segundo) / top) : 0,
    alternativas: orden.slice(0, 3).map(([codigo, pts]) => ({ codigo, puntos: redondear(pts) })),
  };
}

/** Kind of child in the patch family tree: content first, then integration, then corrections. */
function tipoHijo(signals, c, nombres) {
  const reg = signals.registros;
  const nuevos = Object.values(reg.porTipo).reduce((n, v) => n + v.nuevos, 0);
  if (c.hermanosCorreccion.some((re) => nombres.some((t) => re.test(t)))) return 'correccion';
  if (c.hermanosContenido.some((re) => nombres.some((t) => re.test(t)))) return 'contenido';
  if (reg.total > 0 && nuevos / reg.total >= 0.5) return 'contenido';
  if (reg.total > 0 && nuevos === 0) return 'correccion';
  return 'integracion';
}

/**
 * Classifies one mod.
 * @param {ReturnType<import('./parser').buildSignals>} signals
 * @param {ReturnType<typeof compileRules>} c
 * @param {{ conocido?: { s?: Record<string, number> } | null, override?: { seccion?: string } | null }} [opciones]
 */
function classify(signals, c, opciones = {}) {
  const { rules } = c;
  const conocido = opciones.conocido || null;
  const override = opciones.override || null;
  const nombres = [signals.titulo.toLowerCase(), signals.filename.toLowerCase().replace(/\.mod$/, '')];
  const base = { filename: signals.filename, esSeparador: false, esParche: false, anclado: false, override: false };

  const sep = c.separador && c.separador.exec(nombres[1]);
  if (sep || /^kenshi load order organizer/i.test(signals.filename)) {
    const codigo = sep && sep[1] && c.indice.has(sep[1]) ? sep[1] : null;
    return { ...base, esSeparador: true, seccion: codigo, macro: codigo && macroDe(codigo), puntos: 0, margen: 1, confianza: 'alta', revisar: false, tipoHijo: 'integracion', motivos: [{ fuente: 'separador', puntos: 0, detalle: 'separador de orden de carga' }], alternativas: [] };
  }

  const ctx = contexto(signals, c);
  const { puntos, motivos } = puntuar(signals, c, ctx);

  if (conocido && conocido.s) {
    const votos = Object.values(conocido.s).reduce((a, b) => a + b, 0);
    for (const [codigo, v] of Object.entries(conocido.s)) {
      if (!c.indice.has(codigo)) continue;
      const pts = rules.pesos.guia * (v / votos);
      puntos.set(codigo, (puntos.get(codigo) || 0) + pts);
      motivos.push({ codigo, fuente: 'guia', puntos: redondear(pts), detalle: `${v} de ${votos} guías` });
    }
  }

  // Patches: the title says patch/fix or names an overhaul it adapts to ("X - UWE"),
  // or the mod mostly edits records of its own requirements.
  const excepcion = c.parcheExcepciones.some((re) => nombres.some((t) => re.test(t)));
  const tituloParche = !excepcion && [...c.parcheTexto, ...c.parcheMenciones].some((re) => nombres.some((t) => re.test(t)));
  const deps = new Set(signals.dependencias.map((d) => d.toLowerCase()));
  const editadosDeDeps = Object.entries(signals.origenes).filter(([o]) => deps.has(o)).reduce((n, [, k]) => n + k, 0);
  const porDependencias = deps.size >= 2 && signals.registros.total > 0 && editadosDeDeps / signals.registros.total >= 0.5;
  const anclaje = c.anclajes.find((a) => nombres.some((t) => a.re.test(t)));
  const esParche = !anclaje && (tituloParche || porDependencias);

  const guiaParche = conocido && conocido.s && Object.keys(conocido.s).some((k) => macroDe(k) === rules.parches?.seccion);
  // For patches, the content (what they patch) decides the sub-section of the patches aisle.
  const sinParches = new Map([...puntos].filter(([k]) => macroDe(k) !== rules.parches?.seccion));
  const eleccion = elegir(esParche && !guiaParche ? sinParches : puntos, c);

  let resultado = eleccion || { seccion: rules.porDefecto, macro: macroDe(rules.porDefecto), puntos: 0, margen: 0, alternativas: [] };

  if (esParche && rules.parches && !guiaParche) {
    const mapa = rules.parches.mapa || {};
    const destino = mapa[resultado.seccion] || mapa[resultado.macro] || rules.parches.seccion;
    motivos.push({ codigo: destino, fuente: 'parche', puntos: 0, detalle: tituloParche ? 'nombre de parche' : `edita registros de ${[...deps].join(', ')}` });
    resultado = { ...resultado, contenido: resultado.seccion, seccion: destino, macro: macroDe(destino) };
  }

  const { minimoPuntos = 3, margenMinimo = 0.2 } = rules.confianza || {};
  let revisar = resultado.puntos < minimoPuntos || resultado.margen < margenMinimo;
  let confianza = revisar ? 'baja' : resultado.margen >= 0.5 && resultado.puntos >= 10 ? 'alta' : 'media';
  let anclado = false;
  let esOverride = false;

  if (anclaje && c.indice.has(anclaje.seccion)) {
    resultado = { ...resultado, seccion: anclaje.seccion, macro: macroDe(anclaje.seccion) };
    motivos.unshift({ codigo: anclaje.seccion, fuente: 'anclaje', puntos: 0, detalle: anclaje.fuente || 'mega-mod anclado' });
    anclado = true;
    revisar = false;
    confianza = 'alta';
  }
  if (override && override.seccion && c.indice.has(override.seccion)) {
    resultado = { ...resultado, seccion: override.seccion, macro: macroDe(override.seccion) };
    motivos.unshift({ codigo: override.seccion, fuente: 'override', puntos: 0, detalle: 'elegido por ti' });
    esOverride = true;
    revisar = false;
    confianza = 'alta';
  }

  const elegida = (m) => m.codigo === resultado.seccion || (m.codigo && macroDe(m.codigo) === resultado.macro) || m.codigo === resultado.contenido;
  const prioridad = (m) => (m.fuente === 'override' ? 4 : m.fuente === 'anclaje' ? 3 : m.fuente === 'parche' ? 2 : elegida(m) ? 1 : 0);
  return {
    ...base,
    ...resultado,
    esParche,
    anclado,
    posAnclaje: anclado ? anclaje.posicion ?? 1 : null,
    override: esOverride,
    tipoHijo: tipoHijo(signals, c, nombres),
    confianza,
    revisar,
    motivos: motivos.sort((a, b) => prioridad(b) - prioridad(a) || b.puntos - a.puntos).slice(0, 6),
  };
}

module.exports = { compileRules, classify, macroDe };
