// ===== Load-order sorter panel (kenshi-sorter core) =====
// Shows the proposed order as a family tree (parent -> patch -> sub-patch) with the reason for
// every move, the warnings, the field conflicts and the user's decisions (overrides). The
// analysis only reads files. mods.cfg is written only after the user confirms, by the core, with
// the confirmation code of the preview on screen (it refuses if mods.cfg changed or Kenshi is
// open) and a timestamped backup next to mods.cfg.
// Uses globals from app.js: t, config, mods, categories, modCategories, modOrders, UNCATEGORIZED,
// syncModCategories, persistConfig, renderColumns, computeLoadOrder, setStatus, loadMods.

(() => {
  const $ = (id) => document.getElementById(id);
  const panel = $('ordenador');
  const lista = $('ord-lista');
  const vacio = $('ord-vacio');
  const estado = $('ord-estado');
  const btnAnalizar = $('ord-analizar');
  const btnAplicar = $('ord-aplicar');
  const confirmar = $('ord-confirmar');
  const acciones = $('ord-acciones');

  let informe = null;
  let seleccion = null; // archivo
  let ocupado = false;
  let pendiente = null; // { tipo: 'aplicar'|'restaurar', respaldo? }
  let filtroConflictos = 'todos';
  let verFueraSemaforo = false;
  let verTodo = false; // simple mode: only what changes
  let opcionesRestauradas = false;
  const { conteos, soloCambios } = window.BeepVista;

  function restaurarOpciones() {
    if (opcionesRestauradas) return;
    opcionesRestauradas = true;
    const guardado = config && config.ordenador;
    if (guardado) {
      $('ord-juntos').checked = !!guardado.juntos;
      $('ord-guias').checked = guardado.usarGuias !== false;
    }
  }

  lista.setAttribute('aria-label', t('ordenador.titulo'));

  // ---------- small DOM helpers ----------
  function el(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined && texto !== null) n.textContent = texto;
    return n;
  }
  function chip(texto, tono, titulo) {
    const c = el('span', `ord-chip ord-chip-${tono}`, texto);
    if (titulo) c.title = titulo;
    return c;
  }
  function tagSeccion(codigo, dudosa) {
    const s = el('span', `section-tag${dudosa ? ' section-tag-dudosa' : ''}`, codigo || '–');
    if (dudosa) s.title = t('ordenador.seccionSugerida', { seccion: codigo });
    return s;
  }
  function boton(texto, clase, accion) {
    const b = el('button', `btn btn-sm${clase ? ` ${clase}` : ''}`, texto);
    b.type = 'button';
    b.addEventListener('click', accion);
    return b;
  }
  const nombreSeccion = (codigo) => {
    const s = informe && informe.secciones.find((x) => x.codigo === codigo);
    return s ? s.nombre : '';
  };
  const filaDe = (archivo) => informe && informe.detalle.find((d) => d.archivo === archivo);
  const ponerEstado = (texto, tono) => {
    estado.className = `ord-estado${tono ? ` ord-estado-${tono}` : ''}`;
    estado.textContent = texto;
  };

  // ---------- open / close ----------
  function abrir() {
    panel.classList.remove('hidden');
    document.body.classList.add('ordenador-abierto');
    restaurarOpciones();
    cargarRespaldos();
    if (!informe) analizar();
    else lista.focus();
  }
  function cerrar() {
    if (ocupado) return;
    panel.classList.add('hidden');
    document.body.classList.remove('ordenador-abierto');
    ocultarConfirmacion();
    $('ordenador-btn').focus();
  }

  // ---------- analysis ----------
  // One analysis at a time: a second call waits for the one running (so a message set after it stays).
  let enCurso = null;
  function analizar() {
    if (!enCurso) enCurso = analizarAhora().finally(() => (enCurso = null));
    return enCurso;
  }
  async function analizarAhora() {
    if (ocupado || !config || !config.gamePath) return;
    restaurarOpciones();
    ocupado = true;
    btnAnalizar.disabled = true;
    btnAplicar.disabled = true;
    ocultarConfirmacion();
    ponerEstado(t('ordenador.analizando'));
    lista.setAttribute('aria-busy', 'true');
    panel.classList.add('ord-cargando');
    config.ordenador = { juntos: $('ord-juntos').checked, usarGuias: $('ord-guias').checked };
    persistConfig();
    try {
      informe = await window.api.ordenadorAnalizar({ gamePath: config.gamePath, steamModsPath: config.steamModsPath, usarGuias: $('ord-guias').checked });
      if (!filaDe(seleccion)) seleccion = informe.detalle[0] ? informe.detalle[0].archivo : null;
      pintar();
      ponerEstado(t('ordenador.listo', { total: informe.detalle.length, cambios: informe.diff.movidos.length, ms: informe.ms }));
    } catch (err) {
      informe = null;
      pintar();
      ponerEstado(t('ordenador.errorAnalisis', { error: limpiarError(err) }), 'error');
    } finally {
      ocupado = false;
      btnAnalizar.disabled = false;
      lista.removeAttribute('aria-busy');
      panel.classList.remove('ord-cargando');
      document.dispatchEvent(new Event('beep:informe'));
    }
  }
  const limpiarError = (err) => String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- list (family tree) ----------
  const avisosDe = (archivo) => (informe ? informe.avisos.filter((a) => a.mods && a.mods.includes(archivo)) : []);

  function marcasDe(d) {
    const out = [];
    const av = avisosDe(d.archivo);
    const crit = av.filter((a) => a.nivel === 'critico');
    if (crit.length) out.push(chip(crit.some((a) => a.tipo === 'padre-faltante') ? t('ordenador.marcaFaltaPadre') : t('ordenador.marcaCritico'), 'crit', crit.map((a) => a.texto).join('\n')));
    if (d.override) out.push(chip(t('ordenador.marcaOverride'), 'warn', t('ordenador.marcaOverrideAyuda')));
    if (d.seccionSugerida && !d.override) out.push(chip(t('ordenador.marcaConfirmar'), 'warn', t('ordenador.marcaConfirmarAyuda', { seccion: d.seccionSugerida })));
    else if (d.automatico) out.push(chip(t('ordenador.marcaAuto'), 'neutro', t('ordenador.marcaAutoAyuda')));
    else if (av.some((a) => a.nivel === 'aviso')) out.push(chip(t('ordenador.marcaAviso'), 'warn', av.filter((a) => a.nivel === 'aviso').map((a) => a.texto).join('\n')));
    if (d.revisar && !d.seccionSugerida) out.push(chip(t('ordenador.marcaRevisar'), 'warn', t('ordenador.revisarAyuda')));
    if (d.cambiadoDesdeUltimoAnalisis) out.push(chip(t('ordenador.marcaCambiado'), 'neutro', t('ordenador.marcaCambiadoAyuda')));
    return out;
  }

  function delta(d) {
    if (!d.antes) return el('span', 'ord-delta ord-delta-nuevo', t('ordenador.nuevo'));
    const n = d.antes - d.posicion;
    if (n === 0) return el('span', 'ord-delta ord-delta-igual', String(d.antes));
    const s = el('span', 'ord-delta ord-delta-movido', String(d.antes));
    s.title = t(n > 0 ? 'ordenador.subio' : 'ordenador.bajo', { n: Math.abs(n), antes: d.antes });
    return s;
  }

  /** Vertical guides of the tree: one column per level; elbow on the row's own level. */
  function guias(filas, i) {
    const nivel = filas[i].nivel || 0;
    const caja = el('span', 'ord-guias');
    caja.setAttribute('aria-hidden', 'true');
    const sigueEn = (d) => {
      for (let j = i + 1; j < filas.length; j++) {
        const n = filas[j].nivel || 0;
        if (n < d) return false;
        if (n === d) return true;
      }
      return false;
    };
    for (let d = 1; d <= nivel; d++) {
      const g = el('span', 'ord-guia');
      if (d < nivel) g.classList.add(sigueEn(d) ? 'ord-guia-linea' : 'ord-guia-vacia');
      else g.classList.add(sigueEn(d) ? 'ord-guia-rama' : 'ord-guia-fin');
      caja.append(g);
    }
    return caja;
  }

  const macroDe = (d) => String(d.seccion || d.seccionSugerida || '').split('.')[0];

  function filaLista(d, filas, i) {
    const li = el('li', 'ord-fila');
    li.setAttribute('role', 'option');
    li.dataset.archivo = d.archivo;
    li.setAttribute('aria-selected', String(d.archivo === seleccion));
    if (d.antes && d.antes !== d.posicion) li.classList.add('ord-fila-movida');
    li.append(el('span', 'ord-pos', String(d.posicion)), delta(d));
    const arbol = el('span', 'ord-arbol');
    if ((d.nivel || 0) > 0) arbol.append(guias(filas, i));
    const codigo = d.seccion || d.seccionSugerida || d.seccionHeredada;
    arbol.append(tagSeccion(codigo, !d.seccion && !!d.seccionSugerida));
    const nombre = el('span', 'ord-nombre', d.archivo);
    nombre.title = d.titulo && d.titulo !== d.archivo.replace(/\.mod$/i, '') ? `${d.titulo}\n${d.archivo}` : d.archivo;
    arbol.append(nombre);
    if (d.padre) arbol.title = t('ordenador.bajoPadre', { padre: d.padre });
    li.append(arbol);
    const marcas = el('span', 'ord-marcas');
    marcas.append(...marcasDe(d));
    li.append(marcas);
    return li;
  }

  function cabeceraMacro(codigo, texto) {
    const li = el('li', 'ord-grupo');
    li.setAttribute('role', 'presentation');
    li.append(tagSeccion(codigo), el('span', 'ord-grupo-nombre', texto));
    return li;
  }

  function pintarLista() {
    lista.textContent = '';
    if (!informe || !informe.detalle.length) {
      vacio.classList.remove('hidden');
      return;
    }
    vacio.classList.add('hidden');
    const frag = document.createDocumentFragment();
    const todas = informe.detalle;
    if (!verTodo) {
      for (const x of soloCambios(todas, informe.diff)) {
        if (x.d) frag.append(filaLista(x.d, [x.d], 0));
        else {
          const li = el('li', 'ord-plegado');
          li.setAttribute('role', 'presentation');
          li.append(el('span', null, t('ordenador.sinCambiosN', { n: x.sinCambios })), el('span', 'ord-plegado-rango', x.desde === x.hasta ? `#${x.desde}` : `#${x.desde}–#${x.hasta}`));
          frag.append(li);
        }
      }
      lista.append(frag);
      return;
    }
    const juntos = $('ord-juntos').checked;
    // "Together in [9]" is only a view: the real positions (and mods.cfg) do not change.
    const esHijo = (d) => (d.nivel || 0) > 0;
    const principales = juntos ? todas.filter((d) => !esHijo(d)) : todas;
    let macro = null;
    principales.forEach((d, i) => {
      // A low-confidence mod stays where it is: it does not open a section of its own.
      if (!esHijo(d) && d.seccion) {
        const m = macroDe(d);
        if (m && m !== macro) {
          macro = m;
          frag.append(cabeceraMacro(m, nombreSeccion(m)));
        }
      }
      frag.append(filaLista(d, principales, i));
    });
    if (juntos) {
      const hijos = todas.filter(esHijo).map((d) => ({ ...d, nivel: 0 }));
      if (hijos.length) {
        frag.append(cabeceraMacro('9', t('ordenador.vistaJuntos')));
        hijos.forEach((d, i) => frag.append(filaLista(d, hijos, i)));
      }
    }
    lista.append(frag);
  }

  // ---------- side panel: the selected mod ----------
  function pintarMod() {
    const cont = $('ord-panel-mod');
    cont.textContent = '';
    const d = filaDe(seleccion);
    if (!d) {
      cont.append(el('p', 'ord-nota', t('ordenador.eligeMod')));
      return;
    }
    cont.append(el('h3', 'ord-mod-nombre', d.archivo));
    if (d.titulo && d.titulo !== d.archivo.replace(/\.mod$/i, '')) cont.append(el('p', 'ord-mod-titulo', d.titulo));

    const cab = el('div', 'ord-mod-cabecera');
    const codigo = d.seccion || d.seccionSugerida || d.seccionHeredada;
    cab.append(tagSeccion(codigo, !d.seccion && !!d.seccionSugerida), el('span', 'ord-mod-seccion', nombreSeccion(codigo)));
    if (!d.seccion && d.seccionSugerida) cab.append(chip(t('ordenador.sinConfirmar'), 'warn'));
    else if (d.seccionHeredada && !d.seccion) cab.append(chip(t('ordenador.heredada'), 'neutro', t('ordenador.heredadaAyuda')));
    cont.append(cab);

    // Plain-language reason: what BEEP detected -> where it goes (and what it suggested before your decision).
    if (d.explicacion) {
      cont.append(el('h4', 'ord-subtitulo', t('ordenador.porQue')), el('p', 'ord-explicacion', d.explicacion));
      if (d.override && d.sugerencia && d.sugerencia.explicacion && d.sugerencia.seccion !== d.seccion) cont.append(el('p', 'ord-nota', t('ordenador.sugeriaBeep', { texto: d.sugerencia.explicacion })));
      if (d.automatico) cont.append(el('p', 'ord-nota', t('ordenador.autoNota')));
    }

    const datos = el('dl', 'ord-datos');
    const fila = (k, v, mono) => {
      datos.append(el('dt', null, k));
      const dd = el('dd', mono ? 'ord-mono' : null, v);
      datos.append(dd);
      return dd;
    };
    fila(t('ordenador.posicion'), d.antes ? t('ordenador.posicionValor', { ahora: d.posicion, antes: d.antes }) : t('ordenador.posicionNueva', { ahora: d.posicion }));
    fila(t('ordenador.confianza'), t(`ordenador.confianza_${d.confianza || 'baja'}`));
    if (d.padre) fila(t('ordenador.padre'), d.padre, true);
    if (d.tipoHermano) fila(t('ordenador.tipo'), t(`ordenador.hermano_${d.tipoHermano}`));
    if (d.workshopId) fila('Workshop', d.workshopId, true);
    if (d.porGuias) fila(t('ordenador.fuente'), t('ordenador.fuenteGuias'));
    cont.append(datos);

    cont.append(el('h4', 'ord-subtitulo', t('ordenador.motivos')));
    const motivos = el('ul', 'ord-motivos');
    for (const m of d.motivos || []) motivos.append(el('li', null, m));
    cont.append(motivos);

    // Top two options with their evidence: the confidence comes from the gap between them.
    if (d.evidencia && d.evidencia.length) {
      cont.append(el('h4', 'ord-subtitulo', t('ordenador.opciones')));
      const ops = el('div', 'ord-opciones-sec');
      for (const ev of d.evidencia.slice(0, 2)) {
        const det = el('details', 'ord-evidencia');
        const sum = el('summary');
        sum.append(tagSeccion(ev.seccion), el('span', 'ord-ev-nombre', nombreSeccion(ev.seccion)), el('span', 'ord-ev-puntos', t('ordenador.puntos', { n: Math.round(ev.total * 100) / 100 })));
        det.append(sum);
        const ul = el('ul', 'ord-ev-lista');
        for (const m of ev.motivos) ul.append(el('li', null, m));
        det.append(ul);
        ops.append(det);
      }
      cont.append(ops);
    }

    cont.append(editorOverride(d));
  }

  async function cambiarOverride(d, cambio) {
    try {
      await window.api.ordenadorOverride(d.clave, cambio);
      await analizar();
    } catch (err) {
      ponerEstado(limpiarError(err), 'error');
    }
  }

  function editorOverride(d) {
    const caja = el('section', 'ord-override');
    caja.append(el('h4', 'ord-subtitulo', t('ordenador.decisiones')));
    const actual = (informe.overrides.mods || {})[d.clave] || {};

    if (d.seccionSugerida && !actual.seccion) {
      const p = el('p', 'ord-nota ord-texto-warn', t('ordenador.confirmarAyuda', { seccion: d.seccionSugerida, nombre: nombreSeccion(d.seccionSugerida) }));
      caja.append(p, boton(t('ordenador.confirmarSeccion', { seccion: d.seccionSugerida }), 'btn-primary', () => cambiarOverride(d, { seccion: d.seccionSugerida })));
    }

    const filaSel = el('label', 'ord-campo');
    filaSel.append(el('span', null, t('ordenador.overrideSeccion')));
    const sel = el('select');
    sel.append(new Option(t('ordenador.automatica'), ''));
    for (const s of informe.secciones) sel.append(new Option(`${s.codigo}  ${s.nombre}`, s.codigo));
    sel.value = actual.seccion || '';
    sel.addEventListener('change', () => cambiarOverride(d, { seccion: sel.value || null }));
    filaSel.append(sel);
    caja.append(filaSel);

    const filaDesp = el('label', 'ord-campo');
    filaDesp.append(el('span', null, t('ordenador.cargarDespues')));
    const selD = el('select');
    selD.append(new Option(t('ordenador.eligeOtro'), ''));
    for (const x of informe.detalle) if (x.archivo !== d.archivo && !(actual.despuesDe || []).includes(x.archivo)) selD.append(new Option(x.archivo, x.archivo));
    selD.addEventListener('change', () => selD.value && cambiarOverride(d, { despuesDe: selD.value }));
    filaDesp.append(selD);
    caja.append(filaDesp);
    for (const otro of actual.despuesDe || []) {
      const r = el('div', 'ord-regla');
      r.append(el('span', null, t('ordenador.despuesDe')), el('span', 'ord-mono', otro), boton(t('ordenador.quitar'), null, () => cambiarOverride(d, { quitarDespuesDe: otro })));
      caja.append(r);
    }

    const filaFijar = el('div', 'ord-regla');
    if (actual.fijar) {
      filaFijar.append(el('span', null, actual.fijadoBajo ? t('ordenador.fijadoBajo', { vecino: actual.fijadoBajo }) : t('ordenador.fijadoPrimero')));
      filaFijar.append(boton(t('ordenador.soltar'), null, () => cambiarOverride(d, { fijar: false })));
    } else {
      filaFijar.append(boton(t('ordenador.fijar'), null, () => cambiarOverride(d, { fijar: true, archivo: d.archivo, ordenActual: informe.ordenActual })));
      filaFijar.title = t('ordenador.fijarAyuda');
    }
    caja.append(filaFijar);

    if (Object.keys(actual).length) caja.append(boton(t('ordenador.quitarTodo'), 'ord-btn-discreto', () => cambiarOverride(d, null)));
    return caja;
  }

  // ---------- warnings ----------
  /** "Before playing": steps some mods ask for in their Workshop description (e.g. import the save). */
  function pintarChecklist(cont) {
    const items = informe.checklist || [];
    if (!items.length) return;
    cont.append(el('h4', 'ord-subtitulo', t('ordenador.antesDeJugar')));
    const ul = el('ul', 'ord-checklist');
    for (const c of items) {
      const li = el('li', 'ord-check');
      const lbl = el('label');
      const caja = el('input');
      caja.type = 'checkbox';
      lbl.append(caja, el('span', null, t(`ordenador.chk_${c.tipo}`, { mods: c.mods.join(', ') })));
      li.append(lbl);
      ul.append(li);
    }
    cont.append(ul);
  }

  function pintarAvisos() {
    const cont = $('ord-panel-avisos');
    cont.textContent = '';
    const avisos = informe ? informe.avisos : [];
    const cu = conteos(informe);
    const n = $('ord-n-avisos');
    n.textContent = cu.criticos + cu.avisos ? String(cu.criticos + cu.avisos) : '';
    n.className = `ord-n${cu.criticos ? ' ord-n-crit' : cu.avisos ? ' ord-n-warn' : ''}`;
    if (!informe) return;
    pintarChecklist(cont);
    if (!avisos.length) {
      cont.append(el('p', 'ord-nota ord-texto-ok', t('ordenador.sinAvisos')));
      return;
    }
    const orden = { critico: 0, aviso: 1, info: 2 };
    const ul = el('ul', 'ord-avisos');
    for (const a of [...avisos].sort((x, y) => orden[x.nivel] - orden[y.nivel])) {
      const li = el('li', `ord-aviso ord-aviso-${a.nivel}`);
      li.append(el('span', 'ord-aviso-nivel', t(`ordenador.nivel_${a.nivel}`)), el('span', 'ord-aviso-texto', a.texto));
      const destino = a.mods && a.mods.find((m) => filaDe(m));
      if (destino) {
        li.tabIndex = 0;
        li.classList.add('ord-enlazable');
        li.addEventListener('click', () => seleccionar(destino, true));
        li.addEventListener('keydown', (e) => e.key === 'Enter' && seleccionar(destino, true));
      }
      ul.append(li);
    }
    cont.append(ul);
    if (informe.descartadas.length) {
      cont.append(el('h4', 'ord-subtitulo', t('ordenador.descartadas')));
      const ud = el('ul', 'ord-motivos');
      for (const x of informe.descartadas) ud.append(el('li', null, t('ordenador.descartada', { mod: x.mod, otro: x.despuesDe, motivo: x.motivo })));
      cont.append(ud);
    }
  }

  // ---------- field conflicts ----------
  function pintarConflictos() {
    const cont = $('ord-panel-conflictos');
    cont.textContent = '';
    const n = $('ord-n-conflictos');
    if (!informe || !informe.conflictos) {
      n.textContent = '';
      return;
    }
    const c = informe.conflictos.propuesto;
    const r = c.resumen;
    const total = r.rojo + r.ambar + r.verde;
    n.textContent = total ? String(total) : '';
    n.className = `ord-n${r.rojo ? ' ord-n-crit' : r.ambar ? ' ord-n-warn' : ''}`;

    if (!c.supuestos.verificado) {
      const aviso = el('p', 'ord-supuestos');
      aviso.append(el('strong', null, t('ordenador.noVerificado')), document.createTextNode(` ${t('ordenador.supuestosTexto')}`));
      cont.append(aviso);
    }

    const res = el('div', 'ord-semaforo');
    const celda = (clave, valor, tono, ayuda) => {
      const b = el('button', `ord-semaforo-celda${filtroConflictos === clave ? ' activa' : ''}`);
      b.type = 'button';
      b.title = ayuda;
      b.append(el('span', `ord-semaforo-n${valor ? ` ord-tono-${tono}` : ''}`, String(valor)), el('span', 'ord-semaforo-k', t(`ordenador.nivelConf_${clave}`)));
      b.addEventListener('click', () => {
        filtroConflictos = filtroConflictos === clave ? 'todos' : clave;
        pintarConflictos();
      });
      return b;
    };
    res.append(
      celda('rojo', r.rojo, 'crit', t('ordenador.rojoAyuda')),
      celda('ambar', r.ambar, 'warn', t('ordenador.ambarAyuda')),
      celda('verde', r.verde, 'ok', t('ordenador.verdeAyuda')),
    );
    cont.append(res);
    const actual = informe.conflictos.actual;
    cont.append(el('p', 'ord-nota', t('ordenador.conflictosComparar', { rojo: actual.rojo, ambar: actual.ambar, verde: actual.verde })));

    const fuera = el('label', 'ord-check ord-fuera');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = verFueraSemaforo;
    cb.addEventListener('change', () => {
      verFueraSemaforo = cb.checked;
      pintarConflictos();
    });
    fuera.append(cb, el('span', null, ` ${t('ordenador.verFuera', { int: r.intencionales, prob: r.probablementeIntencionales })}`));
    cont.append(fuera, el('p', 'ord-nota', t('ordenador.listasCompartidas', { n: r.listasCompartidas })));

    if (c.pares.length) {
      cont.append(el('h4', 'ord-subtitulo', t('ordenador.pares')));
      const ul = el('ul', 'ord-pares');
      for (const p of c.pares.slice(0, 12)) {
        const li = el('li');
        const nombres = el('span', 'ord-mono', `${p.a}  ·  ${p.b}`);
        nombres.title = `${p.a}
${p.b}`;
        li.append(el('span', `ord-punto ord-punto-${p.nivel}`), nombres, el('span', 'ord-par-detalle', t('ordenador.parDetalle', { n: p.campos, gana: p.gana })));
        ul.append(li);
      }
      cont.append(ul);
    }

    const filas = c.conflictos.filter((x) => {
      const fueraSem = x.intencional || x.probablementeIntencional;
      if (fueraSem && !verFueraSemaforo) return false;
      return filtroConflictos === 'todos' || (x.nivel === filtroConflictos && !fueraSem);
    });
    if (!filas.length) {
      cont.append(el('p', 'ord-nota ord-texto-ok', total ? t('ordenador.sinFiltrados') : t('ordenador.sinConflictos')));
      return;
    }
    const ul = el('ul', 'ord-conflictos');
    for (const x of filas.slice(0, 300)) {
      const det = el('details', 'ord-conflicto');
      const sum = el('summary');
      const etiqueta = x.intencional ? t('ordenador.intencional') : x.probablementeIntencional ? t('ordenador.probable') : null;
      sum.append(el('span', `ord-punto ord-punto-${etiqueta ? 'fuera' : x.nivel}`), el('span', 'ord-conf-objeto', `${x.objeto}`), el('span', 'ord-conf-campo ord-mono', x.campo));
      if (etiqueta) sum.append(chip(etiqueta, 'neutro'));
      det.append(sum);
      const tabla = el('dl', 'ord-valores');
      for (const v of x.valores) {
        const gana = v.mod === x.gana;
        tabla.append(el('dt', `ord-mono${gana ? ' ord-gana' : ''}`, v.mod));
        const dd = el('dd', 'ord-mono', String(v.valor));
        if (v.repiteVanilla) dd.append(chip(t('ordenador.vanilla'), 'neutro'));
        if (gana) dd.append(chip(t('ordenador.gana'), 'ok'));
        tabla.append(dd);
      }
      det.append(tabla, el('p', 'ord-nota', `${x.tipo} · ${x.id}${x.verificado ? '' : ` · ${t('ordenador.noVerificadoCorto')}`}`));
      ul.append(det);
    }
    cont.append(ul);
    if (filas.length > 300 || c.truncado) cont.append(el('p', 'ord-nota', t('ordenador.conflictosTruncado')));
  }

  // ---------- all the user's decisions ----------
  function pintarOverrides() {
    const cont = $('ord-panel-overrides');
    cont.textContent = '';
    const datos = informe ? informe.overrides.mods || {} : {};
    const claves = Object.keys(datos);
    $('ord-n-overrides').textContent = claves.length ? String(claves.length) : '';
    if (!informe) return;
    cont.append(el('p', 'ord-nota', t('ordenador.overridesAyuda')));
    const exp = el('div', 'ord-ov-exportar');
    exp.append(boton(t('ordenador.exportarDecisiones'), null, exportarDecisiones), el('span', 'ord-nota', t('ordenador.exportarAyuda')));
    cont.append(exp);
    if (!claves.length) {
      cont.append(el('p', 'ord-nota', t('ordenador.sinOverrides')));
      return;
    }
    const porClave = new Map(informe.detalle.map((d) => [d.clave, d]));
    const ul = el('ul', 'ord-lista-overrides');
    for (const k of claves) {
      const o = datos[k];
      const d = porClave.get(k);
      const li = el('li');
      const cab = el('div', 'ord-ov-cab');
      cab.append(el('span', 'ord-mono', d ? d.archivo : k));
      if (!d) cab.append(chip(t('ordenador.noInstalado'), 'neutro'));
      li.append(cab);
      const partes = [];
      if (o.seccion) partes.push(t('ordenador.ovSeccion', { seccion: o.seccion, nombre: nombreSeccion(o.seccion) }));
      for (const x of o.despuesDe || []) partes.push(t('ordenador.ovDespues', { otro: x }));
      for (const x of o.antesDe || []) partes.push(t('ordenador.ovAntes', { otro: x }));
      if (o.fijar) partes.push(o.fijadoBajo ? t('ordenador.fijadoBajo', { vecino: o.fijadoBajo }) : t('ordenador.fijadoPrimero'));
      li.append(el('p', 'ord-ov-texto', partes.join(' · ')));
      const acc = el('div', 'ord-ov-acciones');
      if (d) acc.append(boton(t('ordenador.verMod'), null, () => seleccionar(d.archivo, true)));
      acc.append(boton(t('ordenador.quitarTodo'), 'ord-btn-discreto', () => cambiarOverride({ clave: k }, null)));
      li.append(acc);
      ul.append(li);
    }
    cont.append(ul);
  }

  async function exportarDecisiones() {
    try {
      const detalle = informe.detalle.map((d) => ({ clave: d.clave, archivo: d.archivo, workshopId: d.workshopId, titulo: d.titulo, sugerencia: d.sugerencia }));
      const r = await window.api.ordenadorExportarDecisiones(detalle);
      if (r) ponerEstado(t('ordenador.exportadas', { n: r.decisiones, ruta: r.filePath }));
    } catch (err) {
      ponerEstado(limpiarError(err), 'error');
    }
  }

  // ---------- summary strip and footer ----------
  function pintarResumen() {
    const barra = $('ord-resumen');
    barra.textContent = '';
    if (!informe) return;
    const dif = informe.diff;
    const cu = conteos(informe);
    const item = (texto, tono) => barra.append(el('span', `ord-dato${tono ? ` ord-tono-${tono}` : ''}`, texto));
    item(t('ordenador.rMods', { n: informe.detalle.length }));
    item(t('vista.cambios', { n: cu.cambios }), cu.cambios ? null : 'ok');
    if (dif.activados.length) item(t('ordenador.rActivados', { n: dif.activados.length }), 'warn');
    if (cu.porConfirmar) item(t('ordenador.rConfirmar', { n: cu.porConfirmar }), 'warn');
    const auto = informe.detalle.filter((d) => d.automatico).length;
    if (auto) item(t('ordenador.rAuto', { n: auto }));
    if (cu.criticos) item(t('vista.criticos', { n: cu.criticos }), 'crit');
    if (cu.avisos) item(t('vista.avisos', { n: cu.avisos }), 'warn');
    if (informe.conflictos) {
      const r = informe.conflictos.propuesto.resumen;
      item(t('ordenador.rConflictos', { rojo: r.rojo, ambar: r.ambar, verde: r.verde }), r.rojo ? 'crit' : r.ambar ? 'warn' : 'ok');
    }
  }

  function pintar() {
    pintarResumen();
    pintarLista();
    pintarMod();
    pintarAvisos();
    pintarConflictos();
    pintarOverrides();
    const hay = !!(informe && informe.lineas.length);
    const n = conteos(informe).cambios;
    const cambia = hay && n > 0;
    btnAplicar.disabled = !hay || !informe.escribible || !cambia;
    btnAplicar.textContent = cambia ? t('ordenador.aplicarN', { n }) : t('ordenador.aplicar');
    $('ord-resumen-cambios').textContent = !hay ? '' : cambia ? t('vista.sinAplicar', { n }) : t('ordenador.yaOrdenado');
    $('ord-resumen-cambios').title = hay && cambia ? t('ordenador.codigo', { ficha: informe.ficha }) : '';
    $('ord-f-n-cambios').textContent = hay ? String(n) : '';
    $('ord-f-n-todo').textContent = informe ? String(informe.detalle.length) : '';
  }

  function seleccionar(archivo, mostrar) {
    seleccion = archivo;
    for (const li of lista.querySelectorAll('.ord-fila')) li.setAttribute('aria-selected', String(li.dataset.archivo === archivo));
    const li = [...lista.querySelectorAll('.ord-fila')].find((x) => x.dataset.archivo === archivo);
    if (li) li.scrollIntoView({ block: 'nearest' });
    pintarMod();
    if (mostrar) cambiarPestana('mod');
  }

  function cambiarPestana(nombre) {
    for (const b of document.querySelectorAll('.ord-pestana')) {
      const activa = b.dataset.pestana === nombre;
      b.classList.toggle('activa', activa);
      b.setAttribute('aria-selected', String(activa));
    }
    for (const p of ['mod', 'avisos', 'conflictos', 'overrides']) $(`ord-panel-${p}`).classList.toggle('hidden', p !== nombre);
  }

  // ---------- writing mods.cfg ----------
  // KLOO aisle -> BEEP column, by name (English and Spanish). After the core writes mods.cfg the
  // columns are rearranged so that BEEP's own "Save" reproduces the same order. Unknown aisles
  // stay in the current column; a column is never revisited, so the order is kept exactly.
  const CATEGORIA_POR_PASILLO = {
    1: /ui|graphic|performance|interfaz|gr[aá]fic|rendimiento/i,
    2: /animation|animaci/i,
    3: /race|raza/i,
    4: /animal|start|inicio|criatura/i,
    5: /faction|facci/i,
    6: /building|edific/i,
    7: /armou?r|weapon|armadura|arma/i,
    8: /overhaul|world|mundo/i,
    9: /patch|parche/i,
    10: /econom/i,
  };

  function categoriaPara(seccion, actual, ordenadas) {
    const re = CATEGORIA_POR_PASILLO[String(seccion || '').split('.')[0]];
    if (re) {
      const i = ordenadas.findIndex((c) => re.test(c.name));
      if (i >= 0) return i;
    }
    if (actual !== undefined) {
      const i = ordenadas.findIndex((c) => c.id === actual);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** Arranges the columns so that computeLoadOrder() returns `nombres` (active, in order). */
  function aplicarAColumnas(nombres, seccionDe) {
    const ordenadas = [...categories].sort((a, b) => a.order - b.order);
    ordenadas.push({ id: UNCATEGORIZED, name: '' });
    const porNombre = new Map(mods.map((m) => [m.filename, m]));
    const enLista = new Set();
    const nuevos = new Map();
    let bloque = 0;
    for (const fn of nombres) {
      const m = porNombre.get(fn);
      if (!m || enLista.has(fn)) continue;
      enLista.add(fn);
      const deseada = categoriaPara(seccionDe(fn), m.category, ordenadas);
      bloque = Math.max(bloque, deseada < 0 ? bloque : deseada);
      const cat = ordenadas[bloque];
      m.category = cat.id;
      m.active = true;
      if (cat.id !== UNCATEGORIZED) modCategories[fn] = cat.id;
      else delete modCategories[fn];
      if (!nuevos.has(cat.id)) nuevos.set(cat.id, []);
      nuevos.get(cat.id).push(fn);
    }
    for (const m of mods) if (!enLista.has(m.filename)) m.active = false;
    for (const cat of ordenadas) {
      const propios = nuevos.get(cat.id) || [];
      const resto = (modOrders[cat.id] || []).filter((f) => !enLista.has(f));
      modOrders[cat.id] = [...propios, ...resto];
    }
    syncModCategories();
    persistConfig();
    renderColumns();
  }

  function pedirConfirmacion(p) {
    pendiente = p;
    const texto = $('ord-confirmar-texto');
    if (p.tipo === 'aplicar') {
      const dif = informe.diff;
      texto.textContent = t('ordenador.confirmarAplicar', { lineas: informe.lineas.length, movidos: dif.movidos.length, activados: dif.activados.length, ficha: informe.ficha });
    } else {
      texto.textContent = t('ordenador.confirmarRestaurar', { respaldo: BeepVista.textoRespaldo(p.respaldo, t) });
    }
    acciones.classList.add('hidden');
    confirmar.classList.remove('hidden');
    $('ord-confirmar-no').focus();
  }
  function ocultarConfirmacion() {
    pendiente = null;
    confirmar.classList.add('hidden');
    acciones.classList.remove('hidden');
  }

  async function escribir() {
    if (!pendiente) return;
    const p = pendiente;
    ocultarConfirmacion();
    try {
      let mensaje;
      if (p.tipo === 'aplicar') {
        const r = await window.api.ordenadorAplicar({ gamePath: config.gamePath, lineas: informe.lineas, ficha: informe.ficha });
        const seccion = new Map(informe.detalle.map((d) => [d.archivo, d.seccion || d.seccionHeredada]));
        aplicarAColumnas(informe.orden, (fn) => seccion.get(fn));
        const coincide = JSON.stringify(computeLoadOrder()) === JSON.stringify(informe.orden);
        mensaje = t(coincide ? 'ordenador.escrito' : 'ordenador.escritoColumnas', { n: r.lineas, respaldo: fechaDe(r.respaldo) });
      } else {
        await window.api.ordenadorRestaurar(config.gamePath, p.respaldo.nombre);
        mensaje = t('ordenador.restauradoDe', { fecha: p.respaldo.fecha || '–' });
        if (typeof loadMods === 'function') await loadMods();
      }
      setStatus(t('status.saved'), 'success');
      await cargarRespaldos();
      await analizar();
      ponerEstado(mensaje, 'ok'); // after the new analysis, so its "ready" line does not hide it
    } catch (err) {
      ponerEstado(limpiarError(err), 'error');
    }
  }

  async function cargarRespaldos() {
    const sel = $('ord-respaldo-sel');
    sel.textContent = '';
    let respaldos = [];
    try {
      respaldos = await window.api.ordenadorRespaldos(config.gamePath);
    } catch {
      respaldos = [];
    }
    listaRespaldos = respaldos;
    // Nothing chosen by default: after a restore the newest backup is the one just made, and
    // having it selected looked like one more restore was needed.
    sel.append(new Option(t(respaldos.length ? 'ordenador.eligeRespaldo' : 'ordenador.sinRespaldos'), ''));
    for (const r of respaldos) sel.append(new Option(BeepVista.textoRespaldo(r, t), r.nombre));
    sel.value = '';
    $('ord-restaurar').disabled = true;
  }
  let listaRespaldos = [];
  /** "2026-12-08 17:42:10" from a backup file name (never the name itself). */
  const fechaDe = (nombre) => {
    const m = /(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(String(nombre || ''));
    return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : '–';
  };

  // ---------- events ----------
  function ponerFiltro(todo) {
    verTodo = todo;
    for (const [id, activa] of [['ord-f-cambios', !todo], ['ord-f-todo', todo]]) {
      $(id).classList.toggle('activa', activa);
      $(id).setAttribute('aria-pressed', String(activa));
    }
    pintarLista();
  }
  $('ord-f-cambios').addEventListener('click', () => ponerFiltro(false));
  $('ord-f-todo').addEventListener('click', () => ponerFiltro(true));
  $('ord-descartar').addEventListener('click', cerrar); // the proposal is never saved: closing discards it
  // The main screen sorts its saved order by section with this analysis (cache only, no waiting on Steam).
  document.addEventListener('beep:mods-cargados', analizar);
  window.BeepOrdenador = { informe: () => informe, abrir, abierto: () => !panel.classList.contains('hidden') };

  $('ordenador-btn').addEventListener('click', abrir);
  $('ord-cerrar').addEventListener('click', cerrar);
  btnAnalizar.addEventListener('click', analizar);
  $('ord-guias').addEventListener('change', analizar);
  $('ord-juntos').addEventListener('change', () => {
    config.ordenador = { ...(config.ordenador || {}), juntos: $('ord-juntos').checked };
    persistConfig();
    pintarLista();
  });
  for (const b of document.querySelectorAll('.ord-pestana')) b.addEventListener('click', () => cambiarPestana(b.dataset.pestana));

  lista.addEventListener('click', (e) => {
    const li = e.target.closest('.ord-fila');
    if (li) seleccionar(li.dataset.archivo, true);
  });
  lista.addEventListener('keydown', (e) => {
    if (!informe || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const filas = [...lista.querySelectorAll('.ord-fila')].map((li) => li.dataset.archivo);
    const i = filas.indexOf(seleccion);
    const j = Math.min(filas.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
    seleccionar(filas[j], false);
  });

  btnAplicar.addEventListener('click', () => informe && pedirConfirmacion({ tipo: 'aplicar' }));
  $('ord-respaldo-sel').addEventListener('change', (e) => {
    $('ord-restaurar').disabled = !e.target.value;
  });
  $('ord-restaurar').addEventListener('click', () => {
    const r = listaRespaldos.find((x) => x.nombre === $('ord-respaldo-sel').value);
    if (r) pedirConfirmacion({ tipo: 'restaurar', respaldo: r });
  });
  $('ord-confirmar-no').addEventListener('click', ocultarConfirmacion);
  $('ord-confirmar-si').addEventListener('click', escribir);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.classList.contains('hidden')) return;
    if (pendiente) ocultarConfirmacion();
    else cerrar();
  });
})();
