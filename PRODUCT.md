# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Two audiences with equal weight:
- The maintainer: an expert Kenshi player with a list of up to ~700 mods, own compatibility patches and engine modding. Needs speed, evidence and full control (expert mode).
- Kenshi players from the Steam Workshop/Nexus at any level, who want a working load order without learning the KLOO separator system (simple mode).

## Product Purpose
BEEP Kenshi Mod Manager is a desktop app (Electron) that orders the mods in Kenshi's `mods.cfg`, detects field conflicts and missing dependencies, and explains every placement in plain language. Success: the player presses Ordenar, reviews a clear before/after, saves, and plays without crashes or silent overrides.

## Positioning
The sorter (kenshi-sorter core) reads what each `.mod` actually edits (records, fields, files), plus Workshop descriptions, Required items and real community guides, and places mods into the KLOO separator tree ([1]–[12]) with a one-line reason ("Crea 13 animales → Animales"). User decisions are stored and learned from.

## Operating Context
- Used on a desktop PC, often maximized, but must also work in a small window next to the game or on a laptop (from ~1100 px wide).
- Workflow: analyse → review proposal (before/after, warnings, conflicts) → confirm sections for doubtful mods → save `mods.cfg` with a confirmation code and dated backup → launch Kenshi.
- Works offline; Steam data is cached.

## Capabilities and Constraints
- Never writes `mods.cfg` without explicit confirmation; always keeps backups.
- Terminology: sección/separador KLOO, parche, núcleo (Reactive World, UWE…), conflicto real vs intencional, decisión (override), "colocado automáticamente", "por confirmar".
- 11 UI languages (`renderer/locales/*.json`); English is the fallback. New keys go at least to es and en. Layouts must survive long strings (German, Russian).
- Stack: Electron, CommonJS, vanilla HTML/CSS/JS renderer (no framework).

## Brand Commitments
- Name: BEEP Kenshi Mod Manager.
- Visual constraints set by the user: sober dark charcoal/slate (no pure black, no neon); colour with meaning: amber = warnings/decisions, soft terracotta = critical, sage green = resolved; monospace for file names and IDs. Modern, not generic-AI looking.

## Evidence on Hand
Real data: the maintainer's 31 active mods and ~700-mod collections, KLOO guide data (`kenshi-sorter/data/conocimiento.json`). No testimonials, user counts or benchmarks exist; do not invent them.

## Product Principles
1. Explain, don't just sort: every position has a reason a player understands.
2. The user's decision wins and is remembered.
3. Nothing destructive without a preview and a backup.
4. Simple by default, full evidence one step away.
5. Offline first.

## Accessibility & Inclusion
Full keyboard use (lists, drag alternatives, Ctrl+K), colour never the only signal (text/labels next to colour), reduced-motion respected.
