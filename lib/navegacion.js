// Which pages the built-in browser (<webview>) may load. Anything else opens in the user's
// default browser: a remote page inside an old or misconfigured Electron is the riskiest surface
// the app has, and mod descriptions link to all kinds of sites.
const DOMINIOS_PERMITIDOS = ['steamcommunity.com', 'steampowered.com', 'nexusmods.com'];

function analizar(url) {
  try { return new URL(url); } catch { return null; }
}

/** http(s) only: what shell.openExternal may receive (never file:, javascript:, custom schemes). */
function esWeb(url) {
  const u = analizar(url);
  return !!u && (u.protocol === 'https:' || u.protocol === 'http:');
}

/** True when the built-in browser may show this URL: Steam or Nexus (and their subdomains), or about:blank. */
function permitidaEnApp(url) {
  if (url === 'about:blank') return true;
  if (!esWeb(url)) return false;
  const host = analizar(url).hostname.toLowerCase();
  return DOMINIOS_PERMITIDOS.some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * Wires the filter into a <webview>'s webContents: allowed links stay in the app, other web links
 * open in the default browser, everything else is dropped.
 */
function protegerWebview(contents, abrirFuera) {
  const desviar = (event, url) => {
    if (permitidaEnApp(url)) return;
    event.preventDefault();
    if (esWeb(url)) abrirFuera(url);
  };
  contents.on('will-navigate', desviar);
  contents.on('will-redirect', desviar);
  contents.setWindowOpenHandler(({ url }) => {
    if (permitidaEnApp(url)) contents.loadURL(url);
    else if (esWeb(url)) abrirFuera(url);
    return { action: 'deny' };
  });
}

module.exports = { DOMINIOS_PERMITIDOS, esWeb, permitidaEnApp, protegerWebview };
