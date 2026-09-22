# Xeno Dead Zone

Non-official Xeno Dead Zone system for Foundry VTT. XENO DEAD ZONE is a one-stop solution to scratch your itch for a night of great gaming in the world of deadly space predators and the badasses who fight them.

**DTRPG page ahead**, less than 5 bucks and it comes with cool VTT art! Check it out: <https://www.drivethrurpg.com/en/product/272915/xeno-dead-zone>

## Installation

```text
https://github.com/mordachai/xdz/releases/latest/download/system.json
```

## Features

### Scenes & Maps

<img width="950" alt="image" src="https://github.com/user-attachments/assets/0effc483-42f9-4b5c-8943-21cf2228a376" />

- **Random Scene Generator** — builds a 16-location ship or colony map from modular art, black & white or color. Button in the Scenes sidebar.
- **Click-to-Pan** — click a location name in a chat card or journal page to pan and ping it on the active scene. Off-map targets show a direction card instead.
- **Generated doors** — auto-textured leaf and frame; the paired AmbientLight recolors for locked / closed / open.
- **Security Lockdown** — 2D4 random doors on the scene start locked.
- **Area Legends** — per-scene overlay labelling the four map areas.

### Mission Flow

<img width="950" alt="image" src="https://github.com/user-attachments/assets/27d40394-7356-4961-a36b-d035ef0bf31e" />

- **Mission Objectives picker** — tick the objectives you want or roll 3 at random; Colony or Starship type. Writes a briefing page to the mission journal.
- **Escalations picker** — pick one or roll 1D20. Posts a chat card, logs a journal page, and spawns actors when the result calls for it. Once per XENO turn.
- **Deployed Assets** — 1D8 assets rolled off the ASSETS table at mission start, logged to the journal (GM-secret under Play with a GM).
- **Location Roll** — bare 3D4 AREA / LOCATION / QUADRANT roll.
- Every mission roll is recorded in one "Mission Objectives" journal entry.

### Combat

<img width="950"  alt="image" src="https://github.com/user-attachments/assets/8a379a1f-117a-4f1e-9d0f-5d2fc23315f5" />

- **Universal Target Number** — ICRPG-style shared TN, always-on HUD badge. GM-editable, or anyone in no-GM mode.
- **Real-time Timers** — any number of named round / countdown HUD timers, shared across all clients.
- **Combat Carousel** — floating turn-order bar. Marines reorder freely, named xenos get their own cards, the Drone swarm collapses to one card with a live headcount. Screen edge is configurable per client.
- **Attack automation** — an attack roll can auto-roll damage; destroy-die results auto-kill xeno tokens on the canvas with normal / explosive / piercing kill modes. Both toggleable.
- **Xeno action macros** — Attack / Ambush / Panic / Hazard death. Multi-target, with resistance and armor resolution.
- **Random Enemy Spawner** — spawns xenos at a rolled location and detects ambush (spawn on top of a player).

### Actors & Items

<img width="950" alt="image" src="https://github.com/user-attachments/assets/85c87d98-a597-43ad-afa7-b7b589743422" />


- **Actor types** — Commando (command-style sheet), Character (full RPG sheet), Xeno, NPC, Vehicle.
- **Commando HUD** — compact read-only dashboard popup (identity, injury, training, resistance, weapons, gear) with left/right-click adjust. Opened from the normal sheet.
- **Item types** — Weapon, Gear. Armor is gear-driven; soak resolves before injury.
- **Item Picker** — browse world and compendium gear / weapons, filter to Starter Gear, drag onto a sheet.
- **Token Defaults** — GM tool: bulk-edit prototype token settings across actor types, push to already-placed tokens, save as named templates.

### Compendiums

<img width="950" alt="image" src="https://github.com/user-attachments/assets/6a1800f4-bef8-4c91-966f-4068071c8ebe" />


NPCs, Vehicles, Assets, Weapons, Extra Gear, Tables, Macros, and Journals (rules reference).

### Presentation

<img width="950" alt="image" src="https://github.com/user-attachments/assets/1cb6c97b-ed86-43ec-a7fe-a8a97cd39e49" />


- **4 themes** — Green, Blue, Amber, White. Applies to sheets, chat cards, journals, HUD, and the carousel.
- **GM / No-GM mode** — GM mode whispers spawn rolls and hides spawned tokens from players; no-GM mode lets any player drive the shared table state.
- **Localization** — English and Português (Brasil). Babele-compatible.

## Scripting API

Everything the shipped macros call is exposed under the global `xdz` object, so
you can bind any of it to a hotbar macro, a key, or another module.

### `xdz.macros.*` — table actions

| Call | Does |
| --- | --- |
| `rollMission(type, { objectiveIds })` | Generate a mission. `type` is `"ship"` or `"colony"`. Omit `objectiveIds` (or pass `[]`) for the old 3-random draw; pass ids to force them (fewer than 3 topped up at random, more than 3 makes an oversized mission). Writes the briefing journal page. |
| `openEscalations()` | Open the Escalations picker dialog. |
| `rollEscalation({ escalationId })` | Roll 1D20 on the ESCALATION table. Pass `escalationId` (e.g. `"swarm"`) to force one — no die, no roll on the card. Posts the chat card + journal log and runs any spawn the result calls for. |
| `rollLocation()` | Bare 3D4 AREA / LOCATION / QUADRANT roll, posts a chat card. |
| `rollAssets()` | Roll 1D8 ASSETS for the current mission, log them to the journal. |
| `spawnXenos()` | Spawn xenos at a rolled LOCATION (detects ambush). |
| `spawnBreeder()` | Spawn a Breeder at a rolled LOCATION. |
| `spawnRogueCommandos()` | Spawn the rogue-commando group. |
| `spawnWicked()` | Spawn the "Something Wicked" enemy. |
| `spawnSwarm()` | Erupt a 1D12 Drone swarm — GM clicks the spot on the map (Esc cancels). |
| `lockDoors()` | Security Lockdown — 2D4 random doors on the scene start locked. |
| `areaLegends.draw()` / `.clear()` / `.toggle()` | Show / hide the four-area overlay on the current scene. |
| `xenoAttack({ ignoresArmor })` | Post a xeno Attack card against every targeted (or selected) PC. `ignoresArmor: true` bypasses armor soak. |
| `xenoAmbush({ ignoresArmor })` | Same, Ambush variant. |
| `xenoPanic({ ignoresArmor })` | Same, Panic variant. |
| `hazardDeath()` | Post a hazard-death save card for targeted / selected PCs. |
| `openTokenDefaults()` | Open the Token Defaults GM tool. |

### `xdz.apps.*` — UI classes

`MissionObjectives`, `Escalations`, `MapGenerator`, `CombatCarousel`, `TnTracker`,
`RoundTimer`, `CommandoHudApp`, `TokenDefaults`. Render any of them with, e.g.:

```js
new xdz.apps.MissionObjectives().render(true);
new xdz.apps.MapGenerator().render(true);
```

### Other

- `xdz.config` — `CONFIG.XDZ`: the rulebook tables (`objectives`, `escalations`, `locations.ship` / `.colony`, `evacLocations`).
- `xdz.state` — the shared table-state JournalEntry (TN, timers, `currentMissionType`), read via `xdz.state.getFlag('xdz', ...)`.
