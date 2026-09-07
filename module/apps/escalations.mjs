import { rollEscalation } from '../macros/escalation-roll.mjs';
import { stripLocTokens } from './mission-objectives.mjs';

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ApplicationV2 } = foundry.applications.api;

/**
 * The "Escalations" picker — same CRT dialog as MissionObjectives, but for
 * the once-per-XENO-turn ESCALATION roll. Lists all 20 KB escalations with a
 * radio each. "Roll Selected" forces that entry (no die); "Roll Random"
 * reproduces the plain `rollEscalation()` 1D20 draw. Mission type for any
 * LOCATION placeholder still comes from the `currentMissionType` flag, same
 * as the macro — no type toggle here.
 */
export default class Escalations extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'xdz-escalations',
    classes: ['xdz', 'xdz-escalations-app'],
    tag: 'div',
    window: { title: 'XDZ.EscalationGenerator.Title', icon: 'fa-solid fa-triangle-exclamation' },
    position: { width: 620, height: 'auto' },
    actions: {
      rollSelected: Escalations._onRollSelected,
      rollRandom: Escalations._onRollRandom,
    },
  };

  static PARTS = {
    body: { template: 'systems/xdz/templates/apps/escalations.hbs' },
  };

  /** @override */
  async _prepareContext(options) {
    return {
      theme: game.settings.get('xdz', 'sheetTheme'),
      escalations: CONFIG.XDZ.escalations.map((e) => ({
        num: e.num,
        id: e.id,
        label: game.i18n.localize(e.label),
        preview: stripLocTokens(game.i18n.localize(e.desc)),
      })),
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);

    // "Roll Selected" is dead until a radio is ticked.
    const btn = this.element.querySelector('[data-action="rollSelected"]');
    this.element.querySelectorAll('input[name="esc"]').forEach((el) =>
      el.addEventListener('change', () => btn && (btn.disabled = false)),
    );
  }

  static async _onRollSelected() {
    const id = this.element.querySelector('input[name="esc"]:checked')?.value;
    if (!id) return;
    await rollEscalation({ escalationId: id });
    this.close();
  }

  static async _onRollRandom() {
    await rollEscalation();
    this.close();
  }
}

/**
 * Open the Escalations picker — the API call behind the Journal-directory
 * header button, exposed as `xdz.macros.openEscalations()` for a hotbar
 * macro. Same visibility gate as the button (GM, or any player when not
 * playing with a GM).
 */
export function openEscalations() {
  if (!game.user.isGM && game.settings.get('xdz', 'playWithGM')) return;
  new Escalations().render(true);
}
