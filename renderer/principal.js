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

  /**
   * Save order: saves the columns in the classic view; off in the section view. Hidden while the
   * sorter is open, where it only repeated "Apply N changes".
   */
  function pintarGuardar() {
    const ord = window.BeepOrdenador;
    guardarBtn.classList.toggle('hidden', !!(ord && ord.abierto()));
    guardarBtn.disabled = !(config && config.vistaClasica);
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
    if (config.vistaClasica) saveBtn.click();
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

  // ---------- Command palette (Ctrl+K): find a mod by name and jump to it ----------
  const paleta = $('paleta');
  const paletaInput = $('paleta-input');
  const paletaLista = $('paleta-lista');
  let resultados = [];
  let elegido = 0;
  let focoPrevio = null;

  const clasica = () => !!(config && config.vistaClasica);
  const filaDe = (archivo) => clasica()
    ? columnas.querySelector(`.mod-card[data-filename="${CSS.escape(archivo)}"]`)
    : lista.querySelector(`.vs-fila[data-archivo="${CSS.escape(archivo)}"]`);

  /** What the current view shows, in its order: only mods the palette can jump to. */
  function candidatos() {
    if (clasica()) {
      return [...columnas.querySelectorAll('.mod-card[data-filename]')]
        .filter((c) => c.offsetParent !== null)
        .map((c) => ({ archivo: c.dataset.filename, titulo: c.title || '', pos: '' }));
    }
    return [...lista.querySelectorAll('.vs-fila')].map((li) => ({
      archivo: li.dataset.archivo, titulo: li.title || '', pos: li.querySelector('.vs-pos').textContent,
    }));
  }

  function pintarPaleta() {
    resultados = BeepVista.buscarMods(candidatos(), paletaInput.value, 12);
    elegido = Math.min(elegido, Math.max(resultados.length - 1, 0));
    paletaLista.textContent = '';
    resultados.forEach((r, i) => {
      const li = el('li');
      li.id = `paleta-op-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === elegido));
      if (r.pos) li.append(el('span', 'vs-pos', r.pos));
      li.append(el('span', '', r.archivo));
      if (r.titulo) li.append(el('span', 'paleta-titulo', r.titulo));
      li.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
      li.addEventListener('click', () => saltar(r.archivo));
      paletaLista.append(li);
    });
    if (resultados.length) {
      paletaInput.setAttribute('aria-activedescendant', `paleta-op-${elegido}`);
      $(`paleta-op-${elegido}`).scrollIntoView({ block: 'nearest' });
    } else paletaInput.removeAttribute('aria-activedescendant');
    $('paleta-vacio').classList.toggle('hidden', !paletaInput.value.trim() || resultados.length > 0);
  }

  function abrirPaleta() {
    focoPrevio = document.activeElement;
    paletaInput.value = '';
    elegido = 0;
    paleta.classList.remove('hidden');
    pintarPaleta();
    paletaInput.focus();
  }

  function cerrarPaleta(devolverFoco = true) {
    paleta.classList.add('hidden');
    if (devolverFoco && focoPrevio && focoPrevio.isConnected) focoPrevio.focus();
  }

  /** Selects the mod as a click would (detail panel included) and scrolls it into view. */
  function saltar(archivo) {
    cerrarPaleta(false);
    const antes = filaDe(archivo);
    if (!antes) return;
    antes.click();
    const fila = filaDe(archivo) || antes; // the classic view repaints its cards on click
    fila.scrollIntoView({ block: 'center' });
    fila.classList.remove('paleta-salto');
    void fila.offsetWidth; // restart the highlight if the same row is picked twice
    fila.classList.add('paleta-salto');
    (clasica() ? fila : lista).focus({ preventScroll: true });
  }

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
    // Not over the sorter or an open dialog: the palette only jumps in the main list.
    if (!$('ordenador').classList.contains('hidden') || document.querySelector('.modal-overlay:not(.hidden)')) return;
    e.preventDefault();
    if (paleta.classList.contains('hidden')) abrirPaleta();
    else cerrarPaleta();
  });
  paletaInput.addEventListener('input', () => {
    elegido = 0;
    pintarPaleta();
  });
  paletaInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (resultados.length) elegido = (elegido + (e.key === 'ArrowDown' ? 1 : -1) + resultados.length) % resultados.length;
      pintarPaleta();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (resultados[elegido]) saltar(resultados[elegido].archivo);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cerrarPaleta();
    }
  });
  paleta.addEventListener('mousedown', (e) => {
    if (e.target === paleta) cerrarPaleta();
  });
})();
