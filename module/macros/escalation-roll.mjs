import { resolveEntry } from '../helpers/mission-rolls.mjs';
import { getMissionJournal, appendJournalPage } from '../helpers/journal-log.mjs';
import { spawnBreeder, spawnRogueCommandos, spawnSwarm } from './spawn-xenos.mjs';
import { show3d, createRolledMessage } from './location-roll.mjs';

// Escalations that spawn actors on the scene, keyed by CONFIG.XDZ.escalations entry id.
const SPAWN_HANDLERS = {
  theBreeder: spawnBreeder,
  rogueCommandos: spawnRogueCommandos,
  swarm: spawnSwarm,
};

/**
 * Rolls 1D20 on XDZ.escalations (KB "mission ESCALATIONS", rolled once per
 * XENO turn) and posts a CRT-styled chat card. Exposed as `xdz.macros.
 * rollEscalation()` for a hotbar macro. Pass `{ escalationId }` (the
 * Escalations picker's "Roll Selected") to force a specific entry — the die
 * is skipped and the card carries no roll. Any LOCATION-roll placeholder in
 * the result resolves against the last mission type rolled by
 * MissionGenerator (`currentMissionType` flag on the shared table-state
 * JournalEntry, see table-state.mjs), defaulting to 'colony' if no mission
 * has been rolled yet this world.
 *
 * Also logs the roll as its own page in the "Mission Objectives" journal,
 * appended after the mission briefing page (not nested inside it) — a
 * running record of the mission's complications. Unlike MissionGenerator,
 * this does not pop the journal open every time — it's called once per
 * XENO turn and shouldn't interrupt play.
 */
export async function rollEscalation({ escalationId = null } = {}) {
  let roll = null;
  let entry;
  if (escalationId) {
    entry = CONFIG.XDZ.escalations.find((e) => e.id === escalationId);
  } else {
    roll = await new Roll('1d20').evaluate();
    await show3d(roll);
    entry = CONFIG.XDZ.escalations.find((e) => e.num === roll.total);
  }
  const type = xdz.state?.getFlag('xdz', 'currentMissionType') ?? 'colony';
  const resolved = resolveEntry(entry, type);
  const timestamp = new Date().toLocaleString();

  const chatContent = await foundry.applications.handlebars.renderTemplate('systems/xdz/templates/chat/escalation-card.hbs', {
    num: resolved.num,
    label: resolved.label,
    desc: resolved.desc,
  });
  await createRolledMessage({
    speaker: ChatMessage.getSpeaker(),
    content: chatContent,
    rolls: roll ? [roll] : [],
  });

  const pageBody = await foundry.applications.handlebars.renderTemplate('systems/xdz/templates/journal/escalation-page.hbs', {
    num: resolved.num,
    label: resolved.label,
    desc: resolved.desc,
    timestamp,
  });
  const journal = await getMissionJournal();
  await appendJournalPage(
    journal,
    `${game.i18n.localize('XDZ.Escalation.Title')} ${resolved.num} — ${resolved.label.toUpperCase()} — ${timestamp}`,
    `<div class="xdz xdz-journal-sheet xdz-journal-escalation">${pageBody}</div>`,
  );

  await SPAWN_HANDLERS[entry.id]?.();
}
