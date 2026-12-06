/**
 * Boolean conditions for secciones.json.
 *
 * Text form (case-insensitive operators, parentheses allowed):
 *   "ANIMATION AND NOT nuevo:RACE"
 *   "(tag:GUI OR archivo:*.layout) AND NOT WEAPON"
 *   "VENDOR_LIST>=30%"
 * Atoms:
 *   TYPE                 the mod has at least one record of TYPE (new or edited)
 *   nuevo:TYPE           ... a record of TYPE created by the mod itself
 *   editado:TYPE         ... a record of TYPE that edits someone else's (base game or another mod)
 *   TYPE>=N%             records of TYPE are at least N% of the (weighted) records
 *   tag:VALOR            Steam tag (quotes for spaces: tag:"Total Overhaul")
 *   titulo:PALABRA       whole word in the title
 *   texto:PALABRA        whole word in the title or description
 *   archivo:PATRON       a folder file matches (*.ext, dir/**, or substring)
 *   dependencias         the mod declares requirements
 *   registros            the mod has records at all
 * JSON form is also accepted: { "y": [...] }, { "o": [...] }, { "no": ... } with text atoms inside.
 */

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function patronArchivo(p) {
  const pat = String(p).toLowerCase();
  if (pat.startsWith('*.')) return (f) => f.endsWith(pat.slice(1));
  if (pat.endsWith('/**')) {
    const dir = pat.slice(0, -3);
    return (f) => f.startsWith(dir + '/') || f.includes('/' + dir + '/');
  }
  return (f) => f.includes(pat);
}

const regexPalabra = (kw) => new RegExp(`(^|[^a-z0-9])${escape(String(kw).toLowerCase())}([^a-z0-9]|$)`);

function tokenizar(texto) {
  const tokens = [];
  const re = /\s*(\(|\)|&&|\|\||!|[A-Za-z_]+:"[^"]*"|"[^"]*"|[^\s()]+)/y;
  let m;
  let pos = 0;
  while (pos < texto.length) {
    re.lastIndex = pos;
    m = re.exec(texto);
    if (!m) {
      if (/^\s*$/.test(texto.slice(pos))) break;
      throw new Error(`condición inválida cerca de "${texto.slice(pos, pos + 15)}"`);
    }
    tokens.push(m[1]);
    pos = re.lastIndex;
  }
  return tokens;
}

/** Parses a condition (text or JSON form) into an AST. Throws with a clear message if invalid. */
function parseCondicion(entrada) {
  if (entrada && typeof entrada === 'object') {
    if (Array.isArray(entrada.y)) return { op: 'y', hijos: entrada.y.map(parseCondicion) };
    if (Array.isArray(entrada.o)) return { op: 'o', hijos: entrada.o.map(parseCondicion) };
    if ('no' in entrada) return { op: 'no', hijo: parseCondicion(entrada.no) };
    throw new Error(`condición JSON inválida: ${JSON.stringify(entrada)}`);
  }
  const tokens = tokenizar(String(entrada));
  let i = 0;
  const ver = () => tokens[i];
  const es = (t, ...ops) => t !== undefined && ops.includes(t.toUpperCase());

  function o() {
    const hijos = [y()];
    while (es(ver(), 'OR', '||')) {
      i++;
      hijos.push(y());
    }
    return hijos.length === 1 ? hijos[0] : { op: 'o', hijos };
  }
  function y() {
    const hijos = [no()];
    while (es(ver(), 'AND', '&&')) {
      i++;
      hijos.push(no());
    }
    return hijos.length === 1 ? hijos[0] : { op: 'y', hijos };
  }
  function no() {
    if (es(ver(), 'NOT', '!')) {
      i++;
      return { op: 'no', hijo: no() };
    }
    return primario();
  }
  function primario() {
    const t = tokens[i++];
    if (t === undefined) throw new Error('condición incompleta');
    if (t === '(') {
      const e = o();
      if (tokens[i++] !== ')') throw new Error('falta ")" en la condición');
      return e;
    }
    if (t === ')' || es(t, 'AND', 'OR', '&&', '||')) throw new Error(`"${t}" inesperado en la condición`);
    return atomo(t);
  }

  const ast = o();
  if (i < tokens.length) throw new Error(`sobra "${tokens[i]}" en la condición`);
  return ast;
}

function atomo(t) {
  const sinComillas = (v) => v.replace(/^"|"$/g, '');
  const pct = /^([A-Z0-9_]+)>=(\d+(?:\.\d+)?)%$/.exec(t);
  if (pct) return { op: 'proporcion', tipo: pct[1], min: Number(pct[2]) / 100 };
  const m = /^([A-Za-z_]+):(.+)$/.exec(t);
  if (m) {
    const clave = m[1].toLowerCase();
    const valor = sinComillas(m[2]);
    if (clave === 'nuevo' || clave === 'editado') return { op: clave, tipo: valor.toUpperCase() };
    if (clave === 'tag') return { op: 'tag', valor: valor.toLowerCase() };
    if (clave === 'titulo' || clave === 'texto') return { op: clave, re: regexPalabra(valor), valor };
    if (clave === 'archivo') return { op: 'archivo', test: patronArchivo(valor), valor };
    throw new Error(`átomo desconocido "${t}"`);
  }
  const lower = t.toLowerCase();
  if (lower === 'dependencias' || lower === 'registros') return { op: lower };
  if (/^[A-Z0-9_]+$/.test(t)) return { op: 'registro', tipo: t };
  throw new Error(`átomo desconocido "${t}" (los tipos de registro van en MAYÚSCULAS)`);
}

/**
 * Evaluates an AST against a context built by contextoCondicion().
 * @returns {boolean}
 */
function evaluar(ast, ctx) {
  switch (ast.op) {
    case 'y':
      return ast.hijos.every((h) => evaluar(h, ctx));
    case 'o':
      return ast.hijos.some((h) => evaluar(h, ctx));
    case 'no':
      return !evaluar(ast.hijo, ctx);
    case 'registro': {
      const t = ctx.porTipo[ast.tipo];
      return !!t && t.nuevos + t.editados > 0;
    }
    case 'nuevo':
      return (ctx.porTipo[ast.tipo]?.nuevos || 0) > 0;
    case 'editado':
      return (ctx.porTipo[ast.tipo]?.editados || 0) > 0;
    case 'proporcion': {
      const t = ctx.porTipo[ast.tipo];
      return ctx.totalPonderado > 0 && !!t && (ctx.pesoTipo(ast.tipo) * (t.nuevos + t.editados)) / ctx.totalPonderado >= ast.min;
    }
    case 'tag':
      return ctx.tags.includes(ast.valor);
    case 'titulo':
      return ast.re.test(ctx.titulo);
    case 'texto':
      return ast.re.test(ctx.titulo) || ast.re.test(ctx.desc);
    case 'archivo':
      return ctx.archivos.some(ast.test);
    case 'dependencias':
      return ctx.dependencias > 0;
    case 'registros':
      return ctx.totalPonderado > 0;
    default:
      throw new Error(`operación desconocida ${ast.op}`);
  }
}

module.exports = { parseCondicion, evaluar, patronArchivo, regexPalabra };
