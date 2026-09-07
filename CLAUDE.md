# XDZ — Xeno Dead Zone (Foundry VTT system)

Unofficial system for the Xeno Dead Zone tabletop game. Foundry v13/v14, ApplicationV2.

## Build

- `npm run build` — compile `src/scss/xdz.scss` → `css/xdz.css`. `npm run watch` for auto-rebuild.
- CSS is the **only** build step. `module/*.mjs` load directly (`esmodules: ["module/xdz.mjs"]`) — no bundler. Editing a `.mjs` needs a full Foundry hard-reload (ES modules are cached).
- `npm run pack` / `npm run unpack` — compendium ↔ `packs/_source/*` JSON. Needs the `fvtt` CLI; Foundry must be closed. CI rebuilds packs on release.

## Layout

- `module/xdz.mjs` — entry point: settings, sheet registration, hooks, `globalThis.xdz` (`{ apps, macros, config, state }`).
- `module/apps/` — ApplicationV2 UIs: combat carousel, HUD badges (TN, timers), map generator, mission-objectives / escalations pickers, item picker, token defaults, commando HUD.
- `module/macros/` — table actions, exposed on `xdz.macros.*` and shipped in the Macros pack.
- `module/sheets/`, `module/data/` — actor/item sheets + DataModels (commando, character, xeno, npc, vehicle / weapon, gear).
- `module/helpers/` — `mission-roll` (generate mission), `mission-rolls` (`resolveEntry` + loc tags), `journal-log`, `config` (CONFIG.XDZ tables), `table-state`, `auto-kill`, `combat-groups`.
- `templates/` hbs, `lang/` en + pt-BR, `packs/_source/` pack JSON, `tools/` (door-mapper etc).

## Conventions

- **CONFIG.XDZ** (`helpers/config.mjs`) holds the rulebook tables: `objectives` (20), `escalations` (20), `locations.{ship,colony}` (16 each), `evacLocations`. Entries carry i18n keys plus `%LOC1..3%` / `%LOCLIST%` placeholders; `resolveEntry(entry, type)` fills them.
- **Shared table state** lives as flags on a dedicated JournalEntry (`xdz.state`, see `table-state.mjs`), **not** world Settings — so non-GM clients can write it in no-GM mode. TN, timers, `currentMissionType` live there.
- **`playWithGM` world setting** — on: spawn rolls whisper GM, spawned tokens hidden, mission rolls / carousel controls gate to GM. Off: any player drives shared state.
- **Theme** — `sheetTheme` client setting (`green` / `blue` / `orange` / `white`) → `data-theme` on roots. Two visual languages: paper dossier (`.xdz-sheet`) and CRT terminal (carousel, chat, journal pages, the picker dialogs). CRT surfaces key `--xdz-accent` / `--xdz-accent-dim` off `data-theme`.
- **Namespaced Foundry APIs** — `foundry.applications.handlebars.loadTemplates` / `renderTemplate`, never the deprecated globals.
- **Scene-control tools** — click handler is `onChange`, not `onClick` (both toggle and button tools).
- Journal pages are baked static HTML with no theme; `renderJournalEntryPageTextSheet` stamps the current theme on render.
- Sidebar entry points (Map Generator, Mission Objectives, Escalations) are added in `renderSceneDirectory` / `renderJournalDirectory` header-actions, not scene-control tools — those bail on `!canvas.ready` (a fresh world with zero scenes).

## Feature map

- **Maps** — `MapGenerator` (16-location ship/colony builder, B&W/color), generated-door retexture (`onUpdateWallDoorState`), `lockDoors`, `areaLegends`, click-to-pan (`renderChatMessageHTML` + location tags in `xdz.mjs`).
- **Mission** — `MissionObjectives` picker, `Escalations` picker (`openEscalations` / `rollEscalation`), `rollAssets`, `rollLocation`, `rollMission`; all logged to the "Mission Objectives" journal.
- **Combat** — `TnTracker` + `RoundTimer` HUD badges (toggle via the token scene-control), `CombatCarousel` turn bar, auto-kill (destroy die → remove xeno threat, `auto-kill.mjs`), auto-roll-damage, xeno-attack macros (`xenoAttack` / `xenoAmbush` / `xenoPanic` / `hazardDeath`, multi-target + resistance/armor).
- **Actors/Items** — 5 actor + 2 item types, `CommandoHudApp` compact dashboard, `ItemPicker`, `TokenDefaults` bulk prototype editor. Armor is an item; soak resolves before injury.
- **Packs** — npcs, vehicles, assets, weapons, extragear, tables, macros, journals (rules reference).

## Public API

See the **Scripting API** section of `README.md` for the full `xdz.macros.*` /
`xdz.apps.*` surface. Keep that table in sync when adding or renaming a macro.
