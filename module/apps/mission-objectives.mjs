import { rollMission } from '../helpers/mission-roll.mjs';

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ApplicationV2 } = foundry.applications.api;

const MISSION_OBJECTIVE_COUNT = 3;

/** Drops the `%LOC1%`/`%LOC2%`/`%LOC3%`/`%LOCLIST%` roll placeholders from an
 * objective's description so the picker list reads as plain briefing prose —
 * the real LOCATION rolls still happen at generation time (resolveEntry). */
export function stripLocTokens(text) {
  return text.replace(/\s*%LOC(?:\d|LIST)%/g, '').replace(/\s{2,}/g, ' ').trim();
}

/**
 * The "Mission Objectives" dialog — one entry point for both mission types,
 * replacing the old pair of Colony/Ship header buttons. Lists all 20 KB
 * objectives with a checkbox each plus a Colony/Starship type toggle on top.
 * "Pick Random" reproduces the old always-random draw; "Pick Selected" honors
 * the ticked boxes (fewer than 3 topped up at random, exactly 3 used as-is,
 * more than 3 makes an oversized mission). Themed as the system's paper
 * dossier sheets (xdz.sheetTheme), not the green-screen journal page it writes.
 */
export default class MissionObjectives extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'xdz-mission-objectives',
    classes: ['xdz', 'xdz-mission-objectives-app'],
    tag: 'div',
    window: { title: 'XDZ.MissionGenerator.Title', icon: 'fa-solid fa-list-check' },
    position: { width: 620, height: 'auto' },
    actions: {
      pickSelected: MissionObjectives._onPickSelected,
      pickRandom: MissionObjectives._onPickRandom,
    },
  };

  static PARTS = {
    body: { template: 'systems/xdz/templates/apps/mission-objectives.hbs' },
  };

  /** @override */
  async _prepareContext(options) {
    return {
      theme: game.settings.get('xdz', 'sheetTheme'),
      target: MISSION_OBJECTIVE_COUNT,
      objectives: CONFIG.XDZ.objectives.map((o) => ({
        num: o.num,
        id: o.id,
        label: game.i18n.localize(o.label),
        preview: stripLocTokens(game.i18n.localize(o.desc)),
      })),
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);

    // Type toggles read as checkboxes but behave as one-of: ticking one
    // clears the other, and the last remaining tick can't be cleared.
    const types = [...this.element.querySelectorAll('input[name="type"]')];
    for (const box of types) {
      box.addEventListener('change', () => {
        if (box.checked) types.forEach((other) => other !== box && (other.checked = false));
        else box.checked = true;
      });
    }

    // Live "N/target" counter for the ticked objectives.
    this.element.querySelectorAll('input[name="obj"]').forEach((el) => el.addEventListener('change', () => this.#updateCount()));
    this.#updateCount();
  }

  #updateCount() {
    const el = this.element.querySelector('.xdz-mo-count-value');
    if (!el) return;
    const n = this.element.querySelectorAll('input[name="obj"]:checked').length;
    el.textContent = `${n}/${MISSION_OBJECTIVE_COUNT}${n > MISSION_OBJECTIVE_COUNT ? ` ${game.i18n.localize('XDZ.MissionGenerator.Extended')}` : ''}`;
  }

  #selectedType() {
    return this.element.querySelector('input[name="type"]:checked')?.value ?? 'colony';
  }

  static async _onPickSelected() {
    const ids = [...this.element.querySelectorAll('input[name="obj"]:checked')].map((el) => el.value);
    await rollMission(this.#selectedType(), { objectiveIds: ids });
    this.close();
  }

  static async _onPickRandom() {
    await rollMission(this.#selectedType());
    this.close();
  }
}
