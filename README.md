# BEEP — Beep Enhances Every Playthrough

*A Kenshi mod manager that reads your mods and proposes a real load order.*

**Maintained and expanded by Luis ([@Rimuro3118](https://github.com/Rimuro3118))** · *Mantenido y ampliado por Luis ([@Rimuro3118](https://github.com/Rimuro3118))*

> Active continuation (MIT fork) of **BEEP Kenshi Mod Manager** by **Derthi**.
> Includes the 1.2.11–1.2.12 fixes by **lurmoumu**. Sorting engine: [kenshi-sorter](https://github.com/Rimuro3118/kenshi-sorter).

[English](#english) · [Español](#español) · [Technical reference](#technical-reference)

---

## English

### Why this exists

BEEP by Derthi was one of the best mod managers for Kenshi: categories, deep conflict detection and a conflict map. Its last release was **1.2.10** (June 2026). Since then, development has been quiet.

This fork keeps BEEP alive and goes after the problem every heavy Kenshi modder has: **what order should 300, 500 or 700 mods load in?** Original BEEP helped you *organize* mods into categories by hand (or with help from an AI chatbot). This version **reads the mods themselves** and proposes an order, explaining every placement.

This fork, its sorting engine `kenshi-sorter` and all the new features were created and developed by **Luis (@Rimuro3118)**, working with the support of AI (Claude, by Anthropic). Luis decided what to build, how it should behave and what to keep or reject, and tested it against his own Kenshi install. The AI helped write and review code, tests and documentation.

It is released under the same MIT license. All credit for the original app goes to Derthi.

### What it does

**The Sorter (new, powered by kenshi-sorter)**
- **Reads `.mod` files directly.** It parses Kenshi's binary format (v16 and v17): header, dependencies, references, records and fields. A correct read ends exactly at the last byte of the file. This was checked against every installed mod and the four base game files.
- **Understands what each mod does.** It knows which objects a mod adds, which vanilla objects it edits and which other mods' objects it touches. With that, it classifies the mod into the 12 sections of the KLOO (*Kenshi Load Order Organizer*) scheme (UI, races, factions, economy, animals…) by evidence: fields edited, record types, files shipped, Workshop tags and title. Example: *"Changes the money of 12 traders → Economy (money)."*
- **Smart ordering.** A single topological sort with priorities: hard requirements first, then your own rules, then soft hints. Patches and translations stay glued right under their parent mod, and dependency cycles are broken in a deterministic way.
- **Source priority.** Your decisions beat your Steam collection, which beats Workshop guides, which beat content analysis. A single guide never overrules your collection.
- **Honest confidence.** When the evidence is weak, the mod is placed automatically and marked as such. It only asks you to confirm when there are also real conflicts.
- **Learns from your decisions.** When you place a mod, similar mods follow. You can export your decisions to share them.
- **Missing requirements.** Dependencies that are missing, inactive or load in the wrong order are flagged, and Steam Workshop "Required items" are checked. When Steam gives no data, the mod shows "requirements not verified" instead of pretending it has none.
- **Field-level conflicts.** It detects when two mods change the same field of the same object with different values, shows who wins, and gives a red/amber/green level. Intended overrides (patches, translations) are separated from real conflicts. How Kenshi merges two mods is not fully documented, so every conflict lists the assumptions it relies on.
- **"Before you play" checklist.** Critical problems, pending changes and anything that still needs your confirmation, in one place.

**Safety first**
- Nothing is written without a preview. Applying a new order needs the confirmation code from that preview, and it is refused if `mods.cfg` changed in the meantime.
- It will not write `mods.cfg` while Kenshi is running.
- Every write makes a timestamped backup that says what it contains ("before applying", "before restoring"). The last 10 are kept, and you can restore any of them in one click.
- Lines in `mods.cfg` for mods that are not installed are kept.

**Steam, done politely**
- Only the official Steam Web API is used, never page scraping: requests go in batches of 100, at least 2 seconds apart, and back off when Steam rate-limits.
- A one-week cache. Sorting never waits for Steam: it uses the cache and refreshes in the background. Without internet, everything still works.

**Interface**
- A new main screen shows your saved `mods.cfg` order grouped by section, with three main buttons: **Sort**, **Save order** and **Play**. Everything else lives in a Tools menu.
- A simple Sorter view shows only what changes (unchanged stretches are folded), with **Discard** and **Apply N changes**.
- One single count of changes, critical issues and warnings, the same everywhere.
- **Play** warns you about critical issues or unapplied changes before launching.
- A new charcoal/slate theme where color has meaning: amber for warnings, terracotta for critical issues, green for resolved.
- Full Spanish translation, plus completed de, fr, ja, ko, pl, pt, ru, tr and zh. (The new Sorter panel is in English and Spanish for now.)

**Everything from original BEEP is still here**
Category columns with drag and drop, deep conflict detection (records, level data, interiors and asset overrides), the interactive 4K conflict map, import/export, Mod Packs, AI-assisted sorting, Steam and GOG detection, mod notes and the tutorial. The built-in browser shows the Kenshi modding guide and the Kenshi Steam Workshop, plus each mod's page: its Steam Workshop page for Workshop mods, or a Nexus Mods search for its name for local mods.

**Other fixes and improvements**
- A file-conflict filter: documentation files and identical copies are skipped, and you can set an ignore list with `*` and `**` wildcards. Based on the idea from community PR #8.
- Resizable columns and an export of conflicts to JSON.
- A scrollable, searchable "Move to category" menu.
- Exact dependency matching, plus Linux path fixes.
- Updated to Electron 45.
- A safer built-in browser: it only loads Steam and Nexus Mods pages. Any other link (YouTube, Discord, GitHub…) opens in your default browser.
- Conflict detection runs in a background process (1.2.11, lurmoumu).
- A fix for AI Sort Import silently doing nothing (1.2.12, lurmoumu).

### What changed compared to Derthi's BEEP 1.2.10

| | BEEP 1.2.10 (Derthi) | This version |
|---|---|---|
| Load order | You sort by hand into categories, or paste an AI chatbot's answer | Reads every `.mod` and proposes an order, explaining why each mod goes where |
| Classification | Manual / AI chatbot | Automatic by content, your collection and Workshop guides; learns from your decisions |
| Dependencies | Missing, inactive and wrong order | The same, plus Workshop "Required items" and an honest "not verified" when Steam has no data |
| Conflicts | Deep detection by record, level and asset | The same, plus field-level conflicts with severity and intended overrides separated out |
| Writing mods.cfg | Saves directly (a single `mods.cfg.backup`) | Preview + confirmation code, refuses while Kenshi runs, 10 timestamped backups, one-click restore |
| Steam | Workshop descriptions for the AI export | Official API only, rate-limit aware, one-week cache, works offline |
| Main screen | Category columns with many buttons | Your order by section; Sort, Save, Play; the classic view is still in the menu |
| Updates | Auto-update from Derthi's GitHub | No auto-update: the app never replaces itself |
| Engine | Inside the app | A separate, tested MIT library (`kenshi-sorter`) |
| Runtime | Electron 35 | Electron 45 |

### Challenge to the Kenshi community

Got a load order that takes 20 minutes just to scroll through? **We want it.**

Throw everything at BEEP: 300, 500, 700+ mods, overhauls stacked on overhauls, half-translated patches, mods that require mods that require mods. Then tell us:

- How long the analysis took, and how many mods you have.
- Which mods it placed wrong, and where they should go.
- Any conflict it missed, or flagged by mistake.
- Whether it crashed, froze or slowed down.

Open an issue with your mod count and, if you can, your exported decisions. The bigger and uglier the list, the better. **Break it, and we'll fix it.**

### Install

1. Download the latest release from the [Releases](https://github.com/Rimuro3118/Beep-Enhances-Every-Playthrough/releases) page and extract it anywhere. It's portable: no installer.
2. Run `BEEP Kenshi Mod Manager.exe`.
3. Your settings are stored in `%APPDATA%\kenshi-mod-manager`, and the sorter's cache and decisions in `%LOCALAPPDATA%\kenshi-sorter`.

Works with the **Steam** and **GOG** versions of Kenshi. Windows 64-bit. Linux support is inherited from the original but has not been tested in this version.

BEEP also has a [Steam Workshop page](https://steamcommunity.com/sharedfiles/filedetails/?id=3855172545). It only hosts an empty placeholder mod: the app itself is downloaded from Releases, and subscribing does not change your game.

### Credits

- **Luis (@Rimuro3118)**: this fork, the `kenshi-sorter` engine and all the new features, developed with the support of AI (Claude, by Anthropic).
- **Derthi**: original BEEP Kenshi Mod Manager (MIT). See [`LICENSE`](LICENSE).
- **lurmoumu**: versions 1.2.11–1.2.12.
- Community contributors to the original project (PR #8 and the reported issues).
- Kenshi is a game by Lo-Fi Games. This is an unofficial fan tool.

---

## Español

### Por qué existe

BEEP, de Derthi, fue uno de los mejores gestores de mods de Kenshi: categorías, detección profunda de conflictos y un mapa de conflictos. Su última versión fue la **1.2.10** (junio de 2026). Desde entonces, el desarrollo está parado.

Este fork mantiene BEEP vivo y va a por el problema que tiene todo el que juega Kenshi con muchos mods: **¿en qué orden cargo 300, 500 o 700 mods?** El BEEP original te ayudaba a *organizar* los mods en categorías a mano (o con ayuda de un chatbot de IA). Esta versión **lee los propios mods** y propone un orden, explicando por qué va cada uno donde va.

Este fork, su motor de ordenamiento `kenshi-sorter` y todas las funciones nuevas los creó y desarrolló **Luis (@Rimuro3118)**, trabajando con apoyo de inteligencia artificial (Claude, de Anthropic). Luis decidió qué construir, cómo debía comportarse y qué conservar o descartar, y lo probó con su propia instalación de Kenshi. La IA ayudó a escribir y revisar el código, las pruebas y la documentación.

Se publica con la misma licencia MIT. Todo el mérito de la app original es de Derthi.

### Qué hace

**El Ordenador (nuevo, con el motor kenshi-sorter)**
- **Lee los archivos `.mod` directamente.** Analiza el formato binario de Kenshi (v16 y v17): cabecera, dependencias, referencias, registros y campos. Una lectura correcta termina justo en el último byte del archivo. Se comprobó con todos los mods instalados y los cuatro archivos del juego base.
- **Entiende qué hace cada mod.** Sabe qué objetos añade, qué objetos vanilla edita y qué objetos de otros mods toca. Con eso lo clasifica en las 12 secciones del esquema KLOO (*Kenshi Load Order Organizer*) (interfaz, razas, facciones, economía, animales…) según la evidencia: campos que edita, tipos de registro, archivos que trae, etiquetas del Workshop y título. Ejemplo: *«Cambia el dinero de 12 comerciantes → Economía (dinero)».*
- **Ordenamiento inteligente.** Un solo orden topológico con prioridades: primero los requisitos obligatorios, luego tus reglas y luego las pistas suaves. Los parches y las traducciones quedan pegados justo debajo de su mod, y los ciclos de dependencias se rompen de forma determinista.
- **Prioridad de fuentes.** Tus decisiones mandan sobre tu colección de Steam, tu colección sobre las guías del Workshop, y las guías sobre el análisis del contenido. Una sola guía nunca gana a tu colección.
- **Confianza honesta.** Si la evidencia es débil, coloca el mod automáticamente y lo marca. Solo te pide confirmación si además hay conflictos reales.
- **Aprende de tus decisiones.** Cuando colocas un mod, los parecidos lo siguen. Puedes exportar tus decisiones para compartirlas.
- **Requisitos que faltan.** Avisa de las dependencias que faltan, están desactivadas o cargan en mal orden, y comprueba los «Required items» del Workshop. Si Steam no da datos, el mod aparece como «requisitos no verificados» en vez de fingir que no tiene ninguno.
- **Conflictos por campo.** Detecta cuando dos mods cambian el mismo campo del mismo objeto con valores distintos, muestra quién gana y le da un nivel rojo, ámbar o verde. Separa los conflictos intencionales (parches, traducciones) de los reales. Cómo combina Kenshi dos mods no está documentado del todo, así que cada conflicto indica los supuestos en los que se basa.
- **Lista «Antes de jugar».** Problemas críticos, cambios pendientes y lo que aún necesita tu confirmación, todo en un sitio.

**Seguridad ante todo**
- Nada se escribe sin vista previa. Aplicar un orden nuevo exige el código de confirmación de esa vista previa, y se rechaza si `mods.cfg` cambió mientras tanto.
- No escribe `mods.cfg` con Kenshi abierto.
- Cada escritura crea un respaldo con fecha y hora que dice qué contiene («antes de aplicar», «antes de restaurar»). Se guardan los 10 últimos y puedes restaurar cualquiera con un clic.
- Las líneas de `mods.cfg` de mods no instalados se conservan.

**Steam, con buenos modales**
- Solo usa la Web API oficial de Steam, nunca lee las páginas: peticiones en lotes de 100, con al menos 2 segundos entre una y otra, y espera cuando Steam limita.
- Caché de una semana. El análisis nunca espera a Steam: ordena con la caché y actualiza en segundo plano. Sin internet, todo sigue funcionando.

**Interfaz**
- Una nueva pantalla principal muestra tu orden guardado de `mods.cfg` agrupado por secciones, con tres botones principales: **Ordenar**, **Guardar orden** y **Jugar**. Todo lo demás está en el menú Herramientas.
- Una vista simple del Ordenador muestra solo lo que cambia (los tramos sin cambios se pliegan), con **Descartar** y **Aplicar N cambios**.
- Un solo conteo de cambios, problemas críticos y avisos, el mismo en toda la app.
- **Jugar** te avisa de los problemas críticos o los cambios sin aplicar antes de lanzar el juego.
- Nuevo tema carbón/pizarra donde el color tiene significado: ámbar para los avisos, terracota para los críticos y verde para lo resuelto.
- Traducción completa al español, y completadas de, fr, ja, ko, pl, pt, ru, tr y zh. (El nuevo panel del Ordenador está por ahora en inglés y español.)

**Todo lo del BEEP original sigue aquí**
Columnas por categoría con arrastrar y soltar, detección profunda de conflictos (registros, level data, interiores y archivos sobrescritos), el mapa interactivo de conflictos en 4K, importar/exportar, Mod Packs, ordenamiento asistido por IA, detección de Steam y GOG, notas por mod y el tutorial. El navegador integrado muestra la guía de modding de Kenshi y el Workshop de Kenshi en Steam, además de la página de cada mod: su página del Workshop si es de Steam, o una búsqueda por su nombre en Nexus Mods si es un mod local.

**Otros arreglos y mejoras**
- Filtro de conflictos de archivos: se omiten los archivos de documentación y las copias idénticas, y puedes definir una lista de ignorados con comodines `*` y `**`. Basado en la idea de la PR #8 de la comunidad.
- Columnas ajustables y exportación de conflictos a JSON.
- Menú «Mover a categoría» con barra de desplazamiento y buscador.
- Dependencias con coincidencia exacta y arreglos de rutas en Linux.
- Actualizado a Electron 45.
- Navegador integrado más seguro: solo carga páginas de Steam y Nexus Mods. Cualquier otro enlace (YouTube, Discord, GitHub…) se abre en tu navegador predeterminado.
- La detección de conflictos corre en un proceso aparte (1.2.11, lurmoumu).
- Arreglo de la importación del orden por IA, que antes no hacía nada sin avisar (1.2.12, lurmoumu).

### Qué cambia frente al BEEP 1.2.10 de Derthi

| | BEEP 1.2.10 (Derthi) | Esta versión |
|---|---|---|
| Orden de carga | Ordenas a mano por categorías, o pegas la respuesta de un chatbot de IA | Lee cada `.mod` y propone un orden, explicando por qué va cada mod donde va |
| Clasificación | Manual / chatbot de IA | Automática por contenido, tu colección y las guías del Workshop; aprende de tus decisiones |
| Dependencias | Faltantes, inactivas y en mal orden | Lo mismo, más los «Required items» del Workshop y un «no verificado» honesto cuando Steam no tiene datos |
| Conflictos | Detección profunda por registro, level data y archivos | Lo mismo, más conflictos por campo con gravedad y los intencionales separados |
| Escribir mods.cfg | Guarda directamente (un solo `mods.cfg.backup`) | Vista previa + código de confirmación, se niega con Kenshi abierto, 10 respaldos con fecha, restaurar con un clic |
| Steam | Descripciones del Workshop para la exportación a IA | Solo la API oficial, respeta los límites, caché de una semana, funciona sin internet |
| Pantalla principal | Columnas por categoría con muchos botones | Tu orden por secciones; Ordenar, Guardar, Jugar; la vista clásica sigue en el menú |
| Actualizaciones | Se actualiza sola desde el GitHub de Derthi | Sin actualización automática: la app nunca se reemplaza sola |
| Motor | Dentro de la app | Una biblioteca aparte, con pruebas y licencia MIT (`kenshi-sorter`) |
| Motor de la app | Electron 35 | Electron 45 |

### Reto a la comunidad de Kenshi

¿Tienes una lista de mods que tardas 20 minutos solo en recorrer? **La queremos.**

Lánzale todo a BEEP: 300, 500, 700+ mods, overhauls encima de overhauls, parches a medio traducir, mods que necesitan mods que necesitan otros mods. Y luego cuéntanos:

- Cuánto tardó el análisis y cuántos mods tienes.
- Qué mods colocó mal y dónde deberían ir.
- Qué conflicto se le escapó o marcó por error.
- Si se cerró, se congeló o fue lento.

Abre un issue con tu número de mods y, si puedes, tus decisiones exportadas. Cuanto más grande y caótica la lista, mejor. **Rómpelo, y lo arreglamos.**

### Instalación

1. Descarga la última versión desde la página de [Releases](https://github.com/Rimuro3118/Beep-Enhances-Every-Playthrough/releases) y descomprímela donde quieras. Es portable: no hay instalador.
2. Ejecuta `BEEP Kenshi Mod Manager.exe`.
3. Tus ajustes se guardan en `%APPDATA%\kenshi-mod-manager`, y la caché y las decisiones del Ordenador en `%LOCALAPPDATA%\kenshi-sorter`.

Funciona con las versiones de **Steam** y **GOG** de Kenshi. Windows de 64 bits. El soporte de Linux viene del original, pero no se ha probado en esta versión.

BEEP también tiene [página en el Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3855172545). Solo contiene un mod vacío de presentación: la app se descarga desde Releases, y suscribirte no cambia tu partida.

### Créditos

- **Luis (@Rimuro3118)**: este fork, el motor `kenshi-sorter` y todas las funciones nuevas, desarrollados con apoyo de inteligencia artificial (Claude, de Anthropic).
- **Derthi**: BEEP Kenshi Mod Manager original (MIT). Ver [`LICENSE`](LICENSE).
- **lurmoumu**: versiones 1.2.11–1.2.12.
- Colaboradores de la comunidad del proyecto original (PR #8 y los issues reportados).
- Kenshi es un juego de Lo-Fi Games. Esta es una herramienta no oficial hecha por fans.

---

## Technical reference

### From source

```bash
git clone https://github.com/Rimuro3118/Beep-Enhances-Every-Playthrough.git
cd Beep-Enhances-Every-Playthrough
npm install
npm start
```

`npm install` fetches the `kenshi-sorter` engine from GitHub (`github:Rimuro3118/kenshi-sorter`, pinned to a tag).

### Test and build

```bash
npm test
npm run build
```

The portable build is written to `dist/win-unpacked/`.

### How it works

- Mods are discovered from `{GamePath}/Mods/` (local) and Steam Workshop (`steamapps/workshop/content/233860/`).
- Mod metadata (author, description, dependencies) is read from the binary `.mod` file header.
- Dependencies are matched by exact file name (case-insensitive, `.mod` optional).
- Conflict detection parses `.mod` files for data conflicts, `.level` files for world/interior conflicts, and scans directories for asset overrides.
- Level data items with zone coordinates are mapped to the Kenshi world map for visual conflict display.
- Load order is saved to `{GamePath}/data/mods.cfg`, the same file Kenshi reads.
- Categories, mod assignments and ordering are stored in `%APPDATA%\kenshi-mod-manager\config.json`.

### AI Sort Export Modes

- **Uncategorized Only**: only unsorted mods, full descriptions (recommended).
- **Uncategorized Compact**: unsorted mods with tags and truncated descriptions (best for 50+ mods).
- **All Mods Compact**: everything in one file with tags and short descriptions (handles 500+ mods).
- **All Mods Full**: complete descriptions (most accurate, largest file).
- **Split Batches**: multiple files with about 50 mods each.

The AI's reply must contain bracketed category headers, each followed by `filename.mod` lines:

```text
[UI, Graphics, Performance]
Dark UI.mod
Nice Map.mod

[Animations]
AnimationOverhaul.mod
```

Matching is forgiving: case does not matter, list markers and trailing comments are stripped, a shortened header like `[UI]` matches `UI, Graphics, Performance`, and mods under an unknown category are reported as unmatched instead of being dropped somewhere random.

### Troubleshooting

**Apply Order does nothing.**
The import dialog stays open and shows the reason. The two real causes are:

1. The reply has no `[Category]` header lines. The parser needs at least one bracketed header before it accepts filenames.
2. The reply uses category names you do not have. Names are matched case-insensitively with a prefix fallback, but `[Weapons]` will not match a category called `Armor & Weapons` unless that is the closest prefix.

**Only some mods were applied.**
The status bar reports how many filenames and category names failed. Open the DevTools console (`Ctrl+Shift+I`): the exact filenames and unknown category names are logged with a `[BEEP v1.3.0]` prefix.

**Symlink creation fails on Windows.**
Creating directory symlinks requires administrator rights. Use the in-app relaunch-as-admin action, or enable Windows Developer Mode.

## License

[MIT](LICENSE). Original work © 2026 Derthi.
