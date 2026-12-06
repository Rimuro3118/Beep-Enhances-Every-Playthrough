// ===== Load-order sorter panel =====
// Shows the proposed order as a family tree (parent -> patch -> sub-patch), the warnings and
// the field conflicts. Analysis only reads files; mods.cfg is written solely after the user
// confirms, through the same save path as the main window (mods.cfg.bak + history).
// Uses globals from app.js: t, config, mods, categories, modCategories, modOrders,
// UNCATEGORIZED, syncModCategories, persistConfig, renderColumns, computeLoadOrder, setStatus.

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
  let seleccion = null; // filename
  let ocupado = false;
  let pendiente = null; // { lista, texto, origen }
  let quitarProgreso = null;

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
  function tagSeccion(codigo) {
    return el('span', 'section-tag', codigo || '–');
  }
  const ajustesParches = () => document.querySelector('input[name="ord-parches"]:checked').value;

  // ---------- open / close ----------
  async function abrir() {
    panel.classList.remove('hidden');
    document.body.classList.add('ordenador-abierto');
    const guardado = config && config.ordenador;
    if (guardado) {
      const radio = document.querySelector(`input[name="ord-parches"][value="${guardado.parches}"]`);
      if (radio) radio.checked = true;
      $('ord-todos').checked = !!guardado.todos;
      $('ord-guias').checked = guardado.usarGuias !== false;
    }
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
  async function analizar() {
    if (ocupado || !config || !config.gamePath) return;
    ocupado = true;
    btnAnalizar.disabled = true;
    btnAplicar.disabled = true;
    ocultarConfirmacion();
    estado.className = 'ord-estado';
    estado.textContent = t('ordenador.analizando');
    lista.setAttribute('aria-busy', 'true');
    panel.classList.add('ord-cargando');

    const opciones = { parches: ajustesParches(), todos: $('ord-todos').checked, usarGuias: $('ord-guias').checked };
    config.ordenador = opciones;
    persistConfig();

    if (typeof window.api.onWorkerProgress === 'function') {
      quitarProgreso = window.api.onWorkerProgress((m) => {
        if (m && m.phase === 'ordenador-leer') estado.textContent = t('ordenador.leyendo', { done: m.done, total: m.total });
      });
    }
    try {
      informe = await window.api.ordenadorAnalizar({ gamePath: config.gamePath, steamModsPath: config.steamModsPath, ...opciones });
      if (!informe.filas.some((f) => f.filename === seleccion)) seleccion = informe.filas[0] ? informe.filas[0].filename : null;
      pintar();
      const cambios = informe.filas.filter((f) => f.posicion !== f.antes).length;
      estado.textContent = t('ordenador.listo', { total: informe.total, cambios });
    } catch (err) {
      informe = null;
      pintar();
      estado.className = 'ord-estado ord-estado-error';
      estado.textContent = t('ordenador.errorAnalisis', { error: err.message || String(err) });
    } finally {
      if (quitarProgreso) quitarProgreso();
      quitarProgreso = null;
      ocupado = false;
      btnAnalizar.disabled = false;
      lista.removeAttribute('aria-busy');
      panel.classList.remove('ord-cargando');
    }
  }

  // ---------- rendering ----------
  function marcasDe(f) {
    const criticos = new Set();
    const avisos = new Set();
    for (const a of informe.avisos) {
      if (!a.mods || !a.mods.includes(f.filename)) continue;
      if (a.nivel === 'critico') criticos.add(a.tipo);
      else if (a.nivel === 'aviso') avisos.add(a.tipo);
    }
    const falta = informe.faltantes.filter((x) => x.mod === f.filename);
    const out = [];
    if (falta.length) out.push(chip(t('ordenador.marcaFaltaRequisito'), 'crit', falta.map((x) => x.requiere).join(', ')));
    else if (criticos.size) out.push(chip(t('ordenador.marcaCritico'), 'crit'));
    if (f.ocultasFaltantes && f.ocultasFaltantes.length) out.push(chip(t('ordenador.marcaObjetosAusentes'), 'warn', f.ocultasFaltantes.join(', ')));
    if (f.override) out.push(chip(t('ordenador.marcaOverride'), 'warn'));
    else if (avisos.size) out.push(chip(t('ordenador.marcaAviso'), 'warn'));
    if (f.revisar && !f.override) out.push(chip(t('ordenador.marcaRevisar'), 'warn', t('ordenador.revisarTooltip')));
    if (f.anclado) out.push(chip(t('ordenador.marcaAnclado'), 'neutro'));
    if (!f.activo) out.push(chip(t('ordenador.marcaInactivo'), 'tenue'));
    return out;
  }

  function delta(f) {
    const d = f.antes - f.posicion;
    if (!f.antes || d === 0) return el('span', 'ord-delta ord-delta-igual', '·');
    const s = el('span', 'ord-delta', `${d > 0 ? '↑' : '↓'}${Math.abs(d)}`);
    s.title = t('ordenador.antesEn', { n: f.antes });
    return s;
  }

  function pintarLista() {
    lista.textContent = '';
    if (!informe || !informe.filas.length) {
      vacio.classList.remove('hidden');
      return;
    }
    vacio.classList.add('hidden');
    const frag = document.createDocumentFragment();
    informe.filas.forEach((f, i) => {
      const li = el('li', 'ord-fila');
      li.setAttribute('role', 'option');
      li.dataset.filename = f.filename;
      li.setAttribute('aria-selected', String(f.filename === seleccion));
      if (f.esSeparador) li.classList.add('ord-separador');
      const siguiente = informe.filas[i + 1];
      const ultimoHijo = !siguiente || (siguiente.nivel || 0) < (f.nivel || 0);

      li.append(el('span', 'ord-pos', String(f.posicion)), delta(f));
      const arbol = el('span', 'ord-arbol');
      const nivel = f.nivel || 0;
      if (nivel > 0) {
        const guias = el('span', `ord-guias${ultimoHijo ? ' ord-guias-fin' : ''}`);
        guias.style.setProperty('--nivel', String(nivel));
        arbol.append(guias);
      }
      arbol.append(tagSeccion(f.seccion));
      const nombre = el('span', 'ord-nombre', f.filename);
      nombre.title = f.titulo && f.titulo !== f.filename.replace(/\.mod$/i, '') ? `${f.titulo}\n${f.filename}` : f.filename;
      arbol.append(nombre);
      if (f.padre) arbol.title = t('ordenador.bajoPadre', { padre: f.padre });
      li.append(arbol);
      const marcas = el('span', 'ord-marcas');
      marcas.append(...marcasDe(f));
      li.append(marcas);
      frag.append(li);
    });
    lista.append(frag);
  }

  function pintarMod() {
    const cont = $('ord-panel-mod');
    cont.textContent = '';
    const f = informe && informe.filas.find((x) => x.filename === seleccion);
    if (!f) {
      cont.append(el('p', 'ord-nota', t('ordenador.eligeMod')));
      return;
    }
    const cab = el('div', 'ord-mod-cabecera');
    cab.append(tagSeccion(f.seccion), el('span', 'ord-mod-seccion', f.seccionNombre || ''));
    cont.append(el('h3', 'ord-mod-nombre', f.filename));
    if (f.titulo && f.titulo !== f.filename.replace(/\.mod$/i, '')) cont.append(el('p', 'ord-mod-titulo', f.titulo));
    cont.append(cab);

    const datos = el('dl', 'ord-datos');
    const fila = (k, v, mono) => {
      datos.append(el('dt', null, k));
      const dd = el('dd', mono ? 'ord-mono' : null, v);
      datos.append(dd);
      return dd;
    };
    fila(t('ordenador.posicion'), t('ordenador.posicionValor', { ahora: f.posicion, antes: f.antes || '–' }));
    fila(t('ordenador.confianza'), t(`ordenador.confianza_${f.confianza}`));
    if (f.porGuias) fila(t('ordenador.fuente'), t('ordenador.fuenteGuias'));
    if (f.padre) fila(t('ordenador.padre'), f.padre, true);
    if (f.parche) fila(t('ordenador.tipo'), t(`ordenador.hijo_${f.tipoHijo || 'integracion'}`));
    if (f.workshopId) fila('Workshop', f.workshopId, true);
    fila(t('ordenador.registros'), String(f.registros));
    if (f.dependenciasOcultas && f.dependenciasOcultas.length) fila(t('ordenador.ocultas'), f.dependenciasOcultas.join(', '), true);
    if (f.ocultasFaltantes && f.ocultasFaltantes.length) fila(t('ordenador.ausentes'), f.ocultasFaltantes.join(', '), true).classList.add('ord-texto-warn');
    cont.append(datos);

    cont.append(el('h4', 'ord-subtitulo', t('ordenador.motivos')));
    const motivos = el('ul', 'ord-motivos');
    for (const m of (f.motivos || []).slice(0, 8)) {
      const li = el('li');
      if (m.codigo) li.append(tagSeccion(m.codigo));
      li.append(el('span', 'ord-motivo-fuente', m.fuente));
      if (m.detalle) li.append(el('span', 'ord-motivo-detalle', m.detalle));
      if (typeof m.puntos === 'number') li.append(el('span', 'ord-motivo-puntos', `+${Math.round(m.puntos * 10) / 10}`));
      motivos.append(li);
    }
    cont.append(motivos);

    if (f.alternativas && f.alternativas.length) {
      cont.append(el('h4', 'ord-subtitulo', t('ordenador.alternativas')));
      const alt = el('p', 'ord-alternativas');
      for (const a of f.alternativas.slice(0, 4)) {
        const s = el('span', 'ord-alt');
        s.append(tagSeccion(a.codigo || a.seccion), el('span', null, typeof a.puntos === 'number' ? ` ${Math.round(a.puntos * 10) / 10}` : ''));
        alt.append(s);
      }
      cont.append(alt);
    }

    cont.append(editorOverride(f));
  }

  function editorOverride(f) {
    const caja = el('div', 'ord-override');
    caja.append(el('h4', 'ord-subtitulo', t('ordenador.override')));
    caja.append(el('p', 'ord-nota', t('ordenador.overrideAyuda')));

    const filaSel = el('label', 'ord-campo');
    filaSel.append(el('span', null, t('ordenador.overrideSeccion')));
    const sel = el('select');
    sel.append(new Option(t('ordenador.automatica'), ''));
    for (const s of informe.secciones) sel.append(new Option(`${s.codigo}  ${s.nombre}`, s.codigo));
    filaSel.append(sel);

    const fijar = el('label', 'ord-check');
    const cb = el('input');
    cb.type = 'checkbox';
    fijar.append(cb, el('span', null, ` ${t('ordenador.fijar')}`));

    const botones = el('div', 'ord-override-botones');
    const guardar = el('button', 'btn btn-sm', t('ordenador.guardarOverride'));
    const quitar = el('button', 'btn btn-sm', t('ordenador.quitarOverride'));
    botones.append(guardar, quitar);
    caja.append(filaSel, fijar, botones);

    window.api.ordenadorOverrides().then((datos) => {
      const actual = (datos.mods || {})[f.clave] || {};
      sel.value = actual.seccion || '';
      cb.checked = !!actual.fijar;
      quitar.disabled = !Object.keys(actual).length;
    });

    guardar.addEventListener('click', async () => {
      const cambio = {};
      if (sel.value) cambio.seccion = sel.value;
      if (cb.checked) cambio.fijar = true;
      await window.api.ordenadorPonerOverride(f.clave, Object.keys(cambio).length ? cambio : null);
      analizar();
    });
    quitar.addEventListener('click', async () => {
      await window.api.ordenadorPonerOverride(f.clave, null);
      analizar();
    });
    return caja;
  }

  function pintarAvisos() {
    const cont = $('ord-panel-avisos');
    cont.textContent = '';
    const avisos = informe ? informe.avisos : [];
    const relevantes = avisos.filter((a) => a.nivel !== 'info');
    $('ord-n-avisos').textContent = relevantes.length ? String(relevantes.length) : '';
    $('ord-n-avisos').className = `ord-n${avisos.some((a) => a.nivel === 'critico') ? ' ord-n-crit' : relevantes.length ? ' ord-n-warn' : ''}`;
    if (!avisos.length) {
      cont.append(el('p', 'ord-nota ord-texto-ok', t('ordenador.sinAvisos')));
      return;
    }
    const orden = { critico: 0, aviso: 1, info: 2 };
    const ul = el('ul', 'ord-avisos');
    for (const a of [...avisos].sort((x, y) => orden[x.nivel] - orden[y.nivel])) {
      const li = el('li', `ord-aviso ord-aviso-${a.nivel}`);
      li.append(el('span', 'ord-aviso-nivel', t(`ordenador.nivel_${a.nivel}`)), el('span', 'ord-aviso-texto', a.texto));
      if (a.mods && a.mods[0]) {
        li.tabIndex = 0;
        li.addEventListener('click', () => seleccionar(a.mods[0], true));
      }
      ul.append(li);
    }
    cont.append(ul);
  }

  function pintarConflictos() {
    const cont = $('ord-panel-conflictos');
    cont.textContent = '';
    if (!informe) return;
    const c = informe.conflictos.propuesto;
    const r = c.resumen;
    const total = r.rojo + r.ambar + r.verde;
    $('ord-n-conflictos').textContent = total ? String(total) : '';
    $('ord-n-conflictos').className = `ord-n${r.rojo ? ' ord-n-crit' : r.ambar ? ' ord-n-warn' : ''}`;

    cont.append(el('p', 'ord-nota', t('ordenador.conflictosAyuda')));
    const res = el('div', 'ord-resumen-conflictos');
    res.append(
      chip(t('ordenador.semaforoRojo', { n: r.rojo }), r.rojo ? 'crit' : 'tenue', t('ordenador.semaforoRojoAyuda')),
      chip(t('ordenador.semaforoAmbar', { n: r.ambar }), r.ambar ? 'warn' : 'tenue', t('ordenador.semaforoAmbarAyuda')),
      chip(t('ordenador.semaforoVerde', { n: r.verde }), r.verde ? 'ok' : 'tenue', t('ordenador.semaforoVerdeAyuda')),
    );
    cont.append(res);
    const actual = informe.conflictos.actual.resumen;
    cont.append(el('p', 'ord-nota', t('ordenador.conflictosComparar', { rojo: actual.rojo, ambar: actual.ambar, verde: actual.verde })));

    if (!total) {
      cont.append(el('p', 'ord-nota ord-texto-ok', t('ordenador.sinConflictos')));
      return;
    }
    const tabla = el('table', 'ord-tabla');
    const thead = el('thead');
    const trh = el('tr');
    for (const k of ['colObjeto', 'colCampo', 'colGana']) trh.append(el('th', null, t(`ordenador.${k}`)));
    thead.append(trh);
    const tbody = el('tbody');
    for (const x of c.conflictos.slice(0, 300)) {
      const tr = el('tr', `ord-conf-${x.nivel}`);
      const obj = el('td');
      obj.append(el('span', `ord-punto ord-punto-${x.nivel}`), el('span', 'ord-mono', `${x.tipo} · ${x.objeto}`));
      tr.append(obj, el('td', 'ord-mono', x.campo), el('td', 'ord-mono', x.gana));
      tr.title = x.valores.map((v) => `${v.mod}: ${v.valor}`).join('\n');
      tbody.append(tr);
    }
    tabla.append(thead, tbody);
    cont.append(tabla);
    if (c.conflictos.length > 300 || c.truncado) cont.append(el('p', 'ord-nota', t('ordenador.conflictosTruncado')));
  }

  function pintar() {
    pintarLista();
    pintarMod();
    pintarAvisos();
    pintarConflictos();
    const hay = !!(informe && informe.orden.length);
    btnAplicar.disabled = !hay;
    $('ord-resumen-cambios').textContent = hay ? t('ordenador.resumenModo', { modo: t(`ordenador.modo_${informe.modo}`) }) : '';
  }

  function seleccionar(filename, mostrar) {
    seleccion = filename;
    for (const li of lista.children) li.setAttribute('aria-selected', String(li.dataset.filename === filename));
    const li = [...lista.children].find((x) => x.dataset.filename === filename);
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
    for (const p of ['mod', 'avisos', 'conflictos']) $(`ord-panel-${p}`).classList.toggle('hidden', p !== nombre);
  }

  // ---------- applying to the columns and to mods.cfg ----------
  // KLOO aisle -> default category, by name (English and Spanish). Unknown aisles stay in the
  // current block, so the column order always reproduces the proposed order exactly.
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
    const pasillo = String(seccion || '').split('.')[0];
    const re = CATEGORIA_POR_PASILLO[pasillo];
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

  /** Arranges the columns so that computeLoadOrder() returns exactly `nombres` (active, in order). */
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
      // Never go back to an earlier column: that would break the order.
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
    return [...enLista];
  }

  function pedirConfirmacion(nombres, origen) {
    pendiente = { nombres, origen };
    $('ord-confirmar-texto').textContent =
      origen === 'propuesta'
        ? t('ordenador.confirmarAplicar', { n: nombres.length })
        : t('ordenador.confirmarRestaurar', { n: nombres.length, respaldo: origen });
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
    const { nombres, origen } = pendiente;
    ocultarConfirmacion();
    const seccion = new Map((informe ? informe.filas : []).map((f) => [f.filename, f.seccion]));
    const aplicados = aplicarAColumnas(nombres, (fn) => (origen === 'propuesta' ? seccion.get(fn) : null));
    const ordenFinal = computeLoadOrder();
    const coincide = ordenFinal.length === aplicados.length && ordenFinal.every((f, i) => f === aplicados[i]);
    const r = await window.api.saveLoadOrder({ gamePath: config.gamePath, activeModFilenames: ordenFinal });
    if (r && r.success) {
      estado.className = 'ord-estado ord-estado-ok';
      estado.textContent = coincide ? t('ordenador.escrito', { n: ordenFinal.length }) : t('ordenador.escritoAjustado', { n: ordenFinal.length });
      setStatus(t('status.saved'), 'success');
      cargarRespaldos();
      if (origen === 'propuesta') analizar();
    } else {
      estado.className = 'ord-estado ord-estado-error';
      estado.textContent = t('status.saveError', { error: (r && r.error) || '?' });
    }
  }

  async function cargarRespaldos() {
    const sel = $('ord-respaldo-sel');
    sel.textContent = '';
    let lista = [];
    try {
      lista = await window.api.ordenadorRespaldos(config.gamePath);
    } catch {
      lista = [];
    }
    if (!lista.length) sel.append(new Option(t('ordenador.sinRespaldos'), ''));
    for (const r of lista) {
      const fecha = new Date(r.fecha).toLocaleString();
      sel.append(new Option(r.bak ? `mods.cfg.bak · ${fecha}` : fecha, r.ruta));
    }
    $('ord-restaurar').disabled = !lista.length;
  }

  // ---------- events ----------
  $('ordenador-btn').addEventListener('click', abrir);
  $('ord-cerrar').addEventListener('click', cerrar);
  btnAnalizar.addEventListener('click', analizar);
  for (const r of document.querySelectorAll('input[name="ord-parches"]')) r.addEventListener('change', analizar);
  $('ord-todos').addEventListener('change', analizar);
  $('ord-guias').addEventListener('change', analizar);
  for (const b of document.querySelectorAll('.ord-pestana')) b.addEventListener('click', () => cambiarPestana(b.dataset.pestana));

  lista.addEventListener('click', (e) => {
    const li = e.target.closest('.ord-fila');
    if (li) seleccionar(li.dataset.filename, true);
  });
  lista.addEventListener('keydown', (e) => {
    if (!informe || !informe.filas.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const i = informe.filas.findIndex((f) => f.filename === seleccion);
    const j = Math.min(informe.filas.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
    seleccionar(informe.filas[j].filename, false);
  });

  btnAplicar.addEventListener('click', () => informe && pedirConfirmacion(informe.orden, 'propuesta'));
  $('ord-restaurar').addEventListener('click', async () => {
    const sel = $('ord-respaldo-sel');
    if (!sel.value) return;
    try {
      const nombres = await window.api.ordenadorLeerRespaldo(sel.value);
      pedirConfirmacion(nombres, sel.options[sel.selectedIndex].textContent);
    } catch (err) {
      estado.className = 'ord-estado ord-estado-error';
      estado.textContent = err.message || String(err);
    }
  });
  $('ord-confirmar-no').addEventListener('click', ocultarConfirmacion);
  $('ord-confirmar-si').addEventListener('click', escribir);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.classList.contains('hidden')) return;
    if (pendiente) ocultarConfirmacion();
    else cerrar();
  });
})();
