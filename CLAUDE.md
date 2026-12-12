# CLAUDE.md

Guía para Claude Code en este repositorio. Todo en español.

## Proyecto

BEEP Kenshi Mod Manager: app Electron (CommonJS, `require`) para ordenar mods de Kenshi (mods.cfg), detectar conflictos y dependencias. Fork propio; el trabajo va en la rama `mejoras`. Remotos: `origin` (original de Derthi), `lurmou` (fork con v1.2.11–1.2.12) y `mio` (repo propio Rimuro3118/Beep-Enhances-Every-Playthrough; la rama `ui-ordenador-wip` se sube como `main`).

## Comandos

```sh
npm start              # electron .
npm test               # node --test (tests/*.test.js)
node --test tests/deps.test.js   # un solo archivo
npm run build          # build Windows (dist/win-unpacked)
```

## Arquitectura

- `main.js` / `preload.js` — proceso principal de Electron e IPC.
- `lib/` — lógica (parser de .mod/FCS, orden de carga, conflictos, Steam API, filtro de falsos positivos en `asset-filter.js`).
- `worker/conflict-worker.js` — escaneo de conflictos en un worker.
- `renderer/` — UI (`app.js`, `deps.js`, `i18n.js`, `locales/*.json` en 11 idiomas).
- `tools/mod-db-builder/` — herramienta aparte para categorizar mods del Workshop.
- `tests/` — `node:test` + `node:assert/strict`.

## Reglas

- Cada función nueva o arreglo lleva su prueba en `tests/`; correr `npm test` tras cada cambio y no dar nada por terminado si falla.
- Textos de UI nuevos: añadir la clave en todos los `renderer/locales/*.json` (mínimo `es` y `en`).
- Verificar la UI uno mismo lanzando Electron con `--remote-debugging-port` y un cliente CDP, sin escribir la config real del usuario.
- Commits por bloque lógico en `mejoras`; nunca push sin que el usuario lo pida.
- Datos pesados (listas de ~700 mods, logs, colecciones de Steam): NO leerlos en el chat. Procesarlos con los scripts deterministas de `C:\Proyectos\mi-sistema` (salida JSON en `data/out/`) y leer solo el resumen.
- Steam: solo la Web API (GetPublishedFileDetails/GetCollectionDetails en lotes de 100), nunca páginas HTML; ≥2 s entre peticiones; ante 429 o «demasiadas solicitudes» esperar 30 s/1 min/2 min (3 intentos) y parar avisando; caché de una semana salvo que el usuario pida refrescar. El análisis nunca espera a Steam: ordena con la caché y refresca en segundo plano. «Sin datos» no es «sin requisitos»: se muestra «requisitos no verificados» y no se guarda una lista vacía.
- Ordenador: el núcleo es el paquete `kenshi-sorter` (`github:Rimuro3118/kenshi-sorter#vX.Y.Z`, ESM; código en `C:\Proyectos\kenshi-sorter`; para cambiarlo: tag nuevo allí y `npm install github:Rimuro3118/kenshi-sorter#vX.Y.Z` aquí) usado vía `lib/ordenador.js`. Ver memoria `beep-plan-ordenador`.

## Pendientes (rama `ui-ordenador-wip`; detenerse al final de cada bloque para revisión)

Reglas: nunca escribir mods.cfg sin confirmación; no hacer push; no pasar nada a `mejoras` todavía; todas las pruebas en verde al cerrar cada bloque; rutas `/c/...` en bash y `C:\...` con `;` en comandos para PowerShell.

### Bloque A — pendientes de la sesión anterior (hecho salvo el punto 4; esperando revisión)
1. Guardar CLAUDE.md en git.
2. `npm run build`: comprobar que el paquete incluye kenshi-sorter y que el panel Ordenador funciona compilado; corregir si no.
3. Borrar el ordenador antiguo `lib/sorter/` (+ `tools/sorter/`) y sus pruebas.
4. Los 9 idiomas restantes del panel Ordenador: pendiente (inglés como respaldo).

### Bloque B — clasificador que entiende los mods solo (hecho y revisado; ajustes abajo)
1. Firmas por sección en secciones.json: campos que edita + archivos que trae (p. ej. wages/money → Economía: dinero; stock/listas de tienda → Economía: tiendas; animales/esqueletos → Animales; facciones con escuadrones → Facciones). Basadas en campos reales de gamedata.base y de los mods instalados.
2. Explicación en lenguaje claro ("Cambia el dinero de 12 comerciantes → Economía (dinero)").
3. Overhauls detectados por amplitud (muchos objetos de muchos tipos); anclajes por nombre solo de respaldo.
4. Fallos: una sección con más puntos no puede perder por la suma de su macrosección; las palabras del título no superan a la evidencia de campos/registros.
5. Confianza baja sin conflictos reales → colocado solo, marcado "colocado automáticamente"; pedir confirmación solo si además hay conflictos reales (sin intencionales ni probablemente intencionales).
6. Aprender de overrides.json: clasificar mods parecidos (campos, tipos de registro, tags, palabras).
7. Con internet, leer y cachear la descripción del Workshop; sin internet todo sigue funcionando.
8. Mantener "Tus decisiones" + botón "Exportar mis decisiones" (decisiones, IDs, sugerencia de BEEP).
Prueba: desactivar temporalmente las decisiones (sin borrarlas) y mostrar dónde coloca los 31 mods con explicación (sobre todo KillerRobot, Blood Spiders Horror, Wandering Medics y los tres "shops have more") y cuántos quedan "por confirmar".

### Decisiones del usuario sobre la clasificación (revisión del bloque B)
- KLOO manda: 5.1 = ediciones de facciones existentes; 5.2 = facciones menores nuevas, escuadrones errantes y recompensas. 5.3, 6.3 y 6.4 se quedan (las usan las guías).
- Prioridad de fuentes: decisión del usuario > su colección del Workshop > guías > contenido. Una sola guía no gana a su colección (Driftmetal → 7.1).
- Colección del usuario: `colecciones-usuario.json` junto a overrides.json (datos del usuario, no del repo). Se importa con `kenshi-sorter/scripts/importar-colecciones.js` desde el inventario de la skill (solo «ordenado»/«manual», nunca «sugerido») o desde `scripts/steam-collections.js`.
- Facción nueva = 5.2 por defecto. «≥4 investigaciones y ≥2 lugares» es solo una señal débil hacia 8.2, con confianza baja y por debajo de decisiones, colección y guías. Validar con las colecciones completas.
- «shops have more blueprint +» va a 10 como decisión `soloEste`: no se generaliza a mods parecidos.
- OuroTech Robots va antes que Ouroboros (requisito arriba). Traducciones justo debajo de su mod.

### Pendientes
- Validar la señal débil de 8.2 con las colecciones completas del usuario.
- Steam (2026-12-08, una sola petición): GetCollectionDetails con Ouroboros 2056221034 devolvió `result: 9` sin `children`: NO trae los Required items de un mod normal (no devolvió OuroTech Robots). El núcleo ya lo trata como «requisitos no verificados». No reintentar ni probar otras vías sin que el usuario lo pida.
- Cuando instale OuroTech Robots y «Ancient Empire Samurai - EN Translation Patch»: verificar que quedan en su sitio.
- Scripts de la skill kenshi-modlist-architect (`workshop_info.py`, `build_inventory.py`) aún leen páginas HTML del Workshop: no usarlos sin `--sin-requisitos` hasta adaptarlos.
- Los 9 idiomas restantes del panel Ordenador.

### .exe portable (hecho)
- `npm run build` genera `dist/win-unpacked/BEEP Kenshi Mod Manager.exe` (portable, sin instalar; `dist/` fuera de git). Lleva kenshi-sorter dentro del asar y `LICENSE` junto al .exe (`build.extraFiles`).
- Sin actualizaciones automáticas: se quitó `lib/updater.js` (buscaba releases en el GitHub de Derthi y podía reemplazar la app). Prueba en `tests/empaquetado.test.js`.
- Acceso directo «BEEP» en el escritorio → ese .exe con el perfil normal (config en `%APPDATA%\kenshi-mod-manager`, decisiones y colección en `%LOCALAPPDATA%\kenshi-sorter`).

### Antes de publicar (completado, 2026-12-12)
- [x] Nombre: se mantiene BEEP como «Beep Enhances Every Playthrough» (repo `Rimuro3118/Beep-Enhances-Every-Playthrough`).
- [x] Créditos a Derthi: `LICENSE` MIT intacto; créditos en el README y en las notas del release.
- [x] Imágenes revisadas: `Beep.jpg`, `BeepFull.webp` e iconos son capturas del juego; el mapa se mantiene.
- [x] Publicado: release `v1.3.0` público (zip portable) y `Rimuro3118/kenshi-sorter` público (dependencia `github:…#v1.0.1`).
- Steam Workshop: material en `steam-workshop-release/` (ignorado por git): `.mod` vacío, `preview.jpg` y `descripcion-steam.txt`.

### Bloque C, fase 1 (hecha; esperando revisión)
- Pantalla principal = orden guardado de mods.cfg agrupado por secciones (`renderer/principal.js`); barra con Ordenar, Guardar orden, Jugar y Herramientas (el resto, y la vista clásica de columnas, en el menú). Jugar en esta vista no escribe mods.cfg y pregunta si hay críticos o cambios sin aplicar.
- Ordenador simple: «Solo lo que cambia» (tramos sin cambios plegados) / «Todo», Descartar y «Aplicar N cambios».
- Un solo conteo (`renderer/vista.js` → `conteos`) en cabecera, banner, pestaña Avisos y Jugar.
- Fase 2 pendiente: regla, líneas de unión, arrastrar y soltar, Ctrl+K, modo experto, mapa de conflictos, animaciones.

### Bloque C — rediseño de la interfaz (con la skill Impeccable) — propuesta en `docs/mockup-c/`, esperando aprobación; no programar todavía
1. Usar Impeccable (u otra skill de diseño de UI).
2. Pantalla principal: solo Ordenar, Guardar orden y Jugar visibles; el resto en menús/panel de herramientas. Mejor forma de mostrar las categorías vacías.
3. Panel Ordenador: animación al reordenar, vista antes/después, arrastrar y soltar para crear decisiones, mapa interactivo de conflictos, paleta Ctrl+K, modo simple/experto, "Por qué va aquí" con la frase del bloque B.
4. Identidad: oscuro sobrio carbón/pizarra (sin negro puro ni neón), color con significado (ámbar avisos/decisiones, terracota suave críticos, verde salvia resuelto), monoespaciada para archivos e IDs. Moderno, sin aspecto genérico de IA.
5. Mostrar propuesta (mockup/capturas) para aprobar ANTES de programar.
