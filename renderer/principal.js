// ===== Main screen: the saved order grouped by section =====
// Shows mods.cfg exactly as saved (positions of mods.cfg, not of the proposal), cut into sections
// with the classification of the last analysis. The toolbar keeps four buttons: Sort, Save order,
// Play and Tools; everything else lives in the Tools menu. The classic columns view is in Tools.
// Uses globals from app.js: t, config, mods, persistConfig, renderColumns, updateDetailPanel,
// selectedMod, saveBtn; and BeepVista, BeepOrdenador.

/** "9 critical · 40 unapplied changes", or '' when there is nothing pending (Play button, dialog). */
function textoFalta(c) {
  return [c.criticos && t('vista.criticos', { n: c.criticos }), c.cambios && t('vista.sinAplicar', { n: c.cambios })].filter(Boolean).join(' · ');
}

(() => {
  const $ = (id) => document.getElementById(id);
  const lista = $('vs-lista');
  const vista = $('vista-secciones');
  const columnas = document.querySelector('.columns-wrapper');
  const herrBtn = $('herr-btn');
  const herrMenu = $('herr-menu');
  const guardarBtn = $('guardar-btn');
  let seleccion = null;

  function el(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined && texto !== null) n.textContent = texto;
    return n;
  }

  const informe = () => (window.BeepOrdenador ? window.BeepOrdenador.informe() : null);

  /** mods.cfg order: from the analysis, or (before it arrives) from the mods BEEP already read. */
  function ordenGuardado() {
    const inf = informe();
    if (inf) return inf.ordenActual;
    return mods.filter((m) => m.order >= 0).sort((a, b) => a.order - b.order).map((m) => m.filename);
  }

  function pintarLista() {
    const inf = informe();
    const grupos = BeepVista.agruparGuardado(ordenGuardado(), inf ? inf.detalle : [], inf ? inf.secciones : []);
    const criticos = new Set();
    for (const a of inf ? inf.avisos : []) if (a.nivel === 'critico') for (const m of a.mods || []) criticos.add(m.toLowerCase());
    const frag = document.createDocumentFragment();
    for (const g of grupos) {
      const cab = el('li', 'vs-grupo');
      cab.setAttribute('role', 'presentation');
      cab.append(el('span', 'section-tag', g.codigo || '–'), el('span', 'vs-grupo-nombre', g.codigo ? g.nombre : inf ? t('vista.sinSeccion') : t('vista.analizando')));
      if (g.mods) cab.append(el('span', 'vs-grupo-n', t('vista.nMods', { n: g.mods })));
      frag.append(cab);
      for (const f of g.filas) {
        const li = el('li', `vs-fila${f.separador ? ' vs-separador' : ''}`);
        li.dataset.archivo = f.archivo;
        if (f.archivo === seleccion) li.classList.add('activa');
        const nombre = el('span', 'vs-nombre');
        const propia = f.d && (f.d.seccion || f.d.seccionSugerida || f.d.seccionHeredada);
        if (propia && propia !== g.codigo) nombre.append(el('span', 'section-tag vs-tag-propia', propia)); // a patch under its parent
        nombre.append(document.createTextNode(f.archivo));
        li.append(el('span', 'vs-pos', `#${f.pos}`), nombre);
        const estado = el('span', 'vs-estado');
        if (f.separador) estado.append(el('span', 'vs-nota', t('vista.separador')));
        else if (criticos.has(f.archivo.toLowerCase())) estado.append(el('span', 'ord-chip ord-chip-crit', t('ordenador.marcaCritico')));
        else if (f.d && f.d.porConfirmar) estado.append(el('span', 'ord-chip ord-chip-warn', t('ordenador.marcaConfirmar')));
        else if (!f.d && inf) estado.append(el('span', 'vs-nota', t('vista.noInstalado')));
        li.append(estado);
        if (f.d && f.d.titulo && f.d.titulo !== f.archivo.replace(/\.mod$/i, '')) li.title = f.d.titulo;
        frag.append(li);
      }
    }
    lista.textContent = '';
    lista.append(frag);
  }

  function pintarCabecera() {
    const inf = informe();
    const c = BeepVista.conteos(inf);
    const banner = $('vs-banner');
    banner.textContent = '';
    const texto = el('span', 'vs-banner-texto');
    texto.append(document.createTextNode(t('vista.viendo')));
    if (inf) {
      const partes = [c.cambios ? t('vista.propuesta', { n: c.cambios }) : t('vista.alDia')];
      if (c.criticos) partes.push(t('vista.criticos', { n: c.criticos }));
      if (c.avisos) partes.push(t('vista.avisos', { n: c.avisos }));
      texto.append(document.createTextNode(` ${partes.join(' · ')}`));
    }
    banner.append(texto);
    if (inf && c.cambios) {
      const b = el('button', 'btn btn-sm', t('vista.revisar'));
      b.type = 'button';
      b.addEventListener('click', () => window.BeepOrdenador.abrir());
      banner.append(b);
    }
    const falta = textoFalta(c);
    const play = $('play-btn');
    play.classList.toggle('btn-play-pendiente', !!falta);
    $('play-falta').textContent = falta ? ` · ${falta}` : '';
    play.title = falta ? t('vista.jugarFalta', { falta }) : '';
    pintarGuardar();
  }

  /** Save order: applies the proposal in the sorter, saves the columns in the classic view; else off. */
  function pintarGuardar() {
    const ord = window.BeepOrdenador;
    const enOrdenador = ord && ord.abierto();
    const n = BeepVista.conteos(informe()).cambios;
    guardarBtn.disabled = !(config && config.vistaClasica) && !(enOrdenador && n);
    guardarBtn.title = guardarBtn.disabled ? t('toolbar.guardarOrdenAyuda') : '';
  }

  function ponerVista() {
    const clasica = !!(config && config.vistaClasica);
    vista.classList.toggle('hidden', clasica);
    columnas.classList.toggle('hidden', !clasica);
    $('vista-btn').textContent = t(clasica ? 'toolbar.vistaSecciones' : 'toolbar.vistaColumnas');
    if (clasica) renderColumns();
    else pintar();
    pintarGuardar();
    updateDepStatus();
  }

  function pintar() {
    pintarCabecera();
    if (!vista.classList.contains('hidden')) pintarLista();
  }

  // ---------- Tools menu ----------
  function menu(abrir) {
    herrMenu.classList.toggle('hidden', !abrir);
    herrBtn.setAttribute('aria-expanded', String(abrir));
  }
  herrBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu(herrMenu.classList.contains('hidden'));
  });
  herrMenu.addEventListener('click', (e) => {
    if (e.target.closest('.herr-item')) menu(false);
  });
  document.addEventListener('click', (e) => {
    if (!herrMenu.contains(e.target)) menu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !herrMenu.classList.contains('hidden')) {
      menu(false);
      herrBtn.focus();
    }
  });
  $('vista-btn').addEventListener('click', () => {
    config.vistaClasica = !config.vistaClasica;
    persistConfig();
    ponerVista();
  });

  guardarBtn.addEventListener('click', () => {
    if (window.BeepOrdenador && window.BeepOrdenador.abierto()) window.BeepOrdenador.aplicar();
    else if (config.vistaClasica) saveBtn.click();
  });

  lista.addEventListener('click', (e) => {
    const li = e.target.closest('.vs-fila');
    if (!li) return;
    seleccion = li.dataset.archivo;
    for (const x of lista.querySelectorAll('.vs-fila.activa')) x.classList.remove('activa');
    li.classList.add('activa');
    const m = mods.find((x) => x.filename === seleccion);
    if (m) {
      selectedMod = m;
      updateDetailPanel();
    }
  });

  document.addEventListener('beep:mods-cargados', ponerVista);
  document.addEventListener('beep:informe', pintar);
  // The sorter opens and closes over this screen: keep "Save order" in step.
  new MutationObserver(pintarGuardar).observe($('ordenador'), { attributes: true, attributeFilter: ['class'] });
})();
