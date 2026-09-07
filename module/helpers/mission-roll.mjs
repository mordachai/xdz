import { resolveEntry, evacTag } from './mission-rolls.mjs';
import { getMissionJournal, appendJournalPage } from './journal-log.mjs';
import { shuffleArray } from '../apps/map-generator.mjs';

const TYPE_LABEL_KEYS = { ship: 'XDZ.MissionGenerator.Starship', colony: 'XDZ.MissionGenerator.Colony' };

const MISSION_OBJECTIVE_COUNT = 3;

/**
 * Picks the OBJECTIVE entries for a mission. With no `objectiveIds` (or an
 * empty list) it's the original behavior — 3 random entries. Given a list:
 * fewer than 3 ids are topped up with random non-picked entries to reach 3,
 * exactly 3 are used as-is, and more than 3 produce an oversized mission
 * (every picked entry, no trimming). Always returned in table (`num`) order.
 */
function pickObjectives(objectiveIds) {
  const all = CONFIG.XDZ.objectives;
  let chosen;
  if (objectiveIds?.length) {
    const wanted = new Set(objectiveIds);
    chosen = all.filter((o) => wanted.has(o.id));
    if (chosen.length < MISSION_OBJECTIVE_COUNT) {
      const fill = shuffleArray(all.filter((o) => !wanted.has(o.id))).slice(0, MISSION_OBJECTIVE_COUNT - chosen.length);
      chosen = chosen.concat(fill);
    }
  } else {
    chosen = shuffleArray(all).slice(0, MISSION_OBJECTIVE_COUNT);
  }
  return chosen.sort((a, b) => a.num - b.num);
}

/**
 * Rolls one mission of `type` ('ship' | 'colony') — OBJECTIVES from
 * KB §"mission objectives" + the fixed EVAC anchor, each LOCATION-rolled
 * against the matching STARSHIP/COLONY list — and appends it as a new page
 * to the "Mission Objectives" journal, styled as an old green-screen
 * terminal readout. Wired to the "Mission Objectives" button in the Journal
 * directory header (which opens the MissionObjectives picker), and exposed
 * as `xdz.macros.rollMission(type)` for a hotbar macro. Callable by players
 * too, for gmless play.
 *
 * `objectiveIds` (optional): ids from CONFIG.XDZ.objectives to use instead
 * of a full random draw — see pickObjectives for the fewer/exact/more rules.
 */
export async function rollMission(type, { objectiveIds = null } = {}) {
  const objectives = pickObjectives(objectiveIds).map((objective) => resolveEntry(objective, type));

  const typeLabel = game.i18n.localize(TYPE_LABEL_KEYS[type]);
  const data = {
    type,
    typeLabel,
    typeLabelUpper: typeLabel.toUpperCase(),
    timestamp: new Date().toLocaleString(),
    objectives,
    evacTag: evacTag(type),
  };

  const bodyHtml = await foundry.applications.handlebars.renderTemplate('systems/xdz/templates/journal/mission-objectives-page.hbs', data);
  const journal = await getMissionJournal();
  const page = await appendJournalPage(
    journal,
    `${data.typeLabelUpper} ${game.i18n.localize('XDZ.MissionGenerator.Mission')} — ${data.timestamp}`,
    `<div class="xdz xdz-journal-sheet">${bodyHtml}</div>`,
  );
  journal.sheet.render(true, { pageId: page.id });

  await xdz.state.setFlag('xdz', 'currentMissionType', type);
}
