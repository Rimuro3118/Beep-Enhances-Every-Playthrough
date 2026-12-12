const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { esWeb, permitidaEnApp, protegerWebview } = require('../lib/navegacion');

test('el navegador integrado solo carga Steam, Nexus y sus subdominios', () => {
  for (const url of [
    'https://steamcommunity.com/sharedfiles/filedetails/?id=1850250979',
    'https://store.steampowered.com/app/233860/Kenshi/',
    'https://login.steampowered.com/',
    'https://steampowered.com/',
    'https://www.nexusmods.com/kenshi/search/?gsearch=Dark%20UI',
    'https://users.nexusmods.com/',
    'https://STEAMCOMMUNITY.COM/app/233860/workshop/',
    'about:blank',
  ]) assert.ok(permitidaEnApp(url), url);
});

test('lo demás no se carga dentro de la app, aunque se parezca', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=x',
    'https://discord.gg/abc',
    'https://github.com/Rimuro3118',
    'https://steamcommunity.com.evil.example/',
    'https://evilsteamcommunity.com/',
    'https://nexusmods.com@evil.example/',
    'file:///C:/Windows/win.ini',
    'javascript:alert(1)',
    'steam://run/233860',
    'no es una url',
    '',
  ]) assert.ok(!permitidaEnApp(url), url);
});

test('fuera de la app solo se abren enlaces web', () => {
  assert.ok(esWeb('https://discord.gg/abc'));
  assert.ok(esWeb('http://example.com/'));
  for (const url of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'steam://run/233860', 'ms-settings:', 'x']) {
    assert.ok(!esWeb(url), url);
  }
});

function webviewFalso() {
  const c = new EventEmitter();
  c.cargadas = [];
  c.loadURL = (url) => c.cargadas.push(url);
  c.setWindowOpenHandler = (h) => { c.abrir = h; };
  return c;
}

function navegar(c, evento, url) {
  let bloqueada = false;
  c.emit(evento, { preventDefault: () => { bloqueada = true; } }, url);
  return bloqueada;
}

test('un enlace externo en el webview se abre en el navegador del sistema', () => {
  const c = webviewFalso();
  const fuera = [];
  protegerWebview(c, (url) => fuera.push(url));

  assert.equal(navegar(c, 'will-navigate', 'https://steamcommunity.com/id/x'), false);
  assert.equal(navegar(c, 'will-navigate', 'https://www.youtube.com/watch?v=x'), true);
  assert.equal(navegar(c, 'will-redirect', 'https://discord.gg/abc'), true);
  assert.equal(navegar(c, 'will-navigate', 'file:///C:/Windows/win.ini'), true);
  assert.deepEqual(fuera, ['https://www.youtube.com/watch?v=x', 'https://discord.gg/abc']);

  // target=_blank / window.open: Steam or Nexus stays in the same webview, the rest goes outside.
  assert.deepEqual(c.abrir({ url: 'https://www.nexusmods.com/kenshi/mods/1' }), { action: 'deny' });
  assert.deepEqual(c.abrir({ url: 'https://github.com/Rimuro3118' }), { action: 'deny' });
  assert.deepEqual(c.cargadas, ['https://www.nexusmods.com/kenshi/mods/1']);
  assert.deepEqual(fuera.slice(2), ['https://github.com/Rimuro3118']);
});

test('main.js aplica el filtro a cada webview y al abrir enlaces externos', () => {
  const fuente = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(fuente, /'will-attach-webview'[\s\S]*permitidaEnApp\(params\.src\)/);
  assert.match(fuente, /'did-attach-webview'[\s\S]*protegerWebview\(/);
  assert.match(fuente, /'open-external'[\s\S]{0,80}esWeb\(url\)/);
});

// Without allowpopups Electron drops target=_blank links before setWindowOpenHandler runs,
// so external links in mod descriptions would silently do nothing.
test('cada webview deja pasar las ventanas nuevas al filtro (allowpopups)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  const webviews = html.match(/<webview[^>]*>/g);
  assert.ok(webviews.length >= 3);
  for (const w of webviews) assert.match(w, /\ballowpopups\b/, w);
});
