const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ApplicationV2 } = foundry.applications.api;

/** Every Actor type in the system (see system.json's Actor block), with which ones are pre-checked in the target list by default — the player types, everything else off until the GM opts in. */
const ACTOR_TYPES = [
  { type: 'commando', active: true },
  { type: 'character', active: true },
  { type: 'npc', active: false },
  { type: 'xeno', active: false },
  { type: 'vehicle', active: false },
];

const WORLD_SETTING = 'tokenDefaultTemplates';

/**
 * GM tool: bulk-edit the prototype token settings (name-sync, displayName,
 * sight, ring, lockRotation, width/height/depth, texture fit/scale,
 * disposition) across every selected Actor, then push the same values onto
 * every placed Token instance of those Actors across every scene so already-
 * dropped tokens don't drift out of sync with the prototype (this matters
 * most for unlinked tokens, which never inherit prototype changes on their
 * own — see the "XDZ Spawn actorLink Policy" note: commando/character are
 * linked, but this tool still forces the sync explicitly rather than relying
 * on that, since a table can always flip actorLink by hand).
 * Settings can be saved/loaded/deleted as named templates, stored per-world.
 */
export default class TokenDefaults extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'xdz-token-defaults',
    classes: ['xdz', 'token-defaults'],
    tag: 'div',
    window: { title: 'XDZ.TokenDefaults.Title', icon: 'fa-solid fa-ring', resizable: true },
    position: { width: 480, height: 640 },
  };

  static PARTS = {
    body: { template: 'systems/xdz/templates/apps/token-defaults.hbs' },
  };

  static DISPLAY_MODES = [0, 10, 20, 30, 40, 50];
  static DISPOSITIONS = [-2, -1, 0, 1];
  static FIT_MODES = ['fill', 'contain', 'cover', 'width', 'height'];

  /** Which settings keys belong to each toggleable fieldset — a section's checkbox off means none of its keys make it into #readForm's output, so #onApply/buildTokenUpdate leave that part of the token untouched. */
  static SECTION_FIELDS = {
    general: ['matchName', 'displayName', 'disposition', 'lockRotation'],
    sight: ['sightEnabled', 'sightRange', 'sightAngle'],
    ring: ['ringEnabled', 'usePlayerColor', 'ringColor', 'ringBackground'],
    size: ['width', 'height', 'depth'],
    texture: ['textureFit', 'scaleX', 'scaleY'],
  };

  /** @override */
  async _prepareContext(options) {
    return {
      actorTypes: ACTOR_TYPES.map((t) => ({ type: t.type, active: t.active, label: game.i18n.localize(`XDZ.TokenDefaults.Types.${t.type}`) })),
      templates: Object.keys(this.#getTemplates()).sort(),
      displayModes: TokenDefaults.DISPLAY_MODES.map((v) => ({ value: v, label: game.i18n.localize(`TOKEN.DISPLAY_${this.#displayKey(v)}`) })),
      dispositions: TokenDefaults.DISPOSITIONS.map((v) => ({ value: v, label: game.i18n.localize(`TOKEN.DISPOSITION.${this.#dispositionKey(v)}`) })),
      fitModes: TokenDefaults.FIT_MODES,
      defaults: this.#defaultSettings(),
    };
  }

  #displayKey(v) {
    return { 0: 'NONE', 10: 'CONTROL', 20: 'OWNER_HOVER', 30: 'HOVER', 40: 'OWNER', 50: 'ALWAYS' }[v];
  }

  #dispositionKey(v) {
    return { [-2]: 'SECRET', [-1]: 'HOSTILE', 0: 'NEUTRAL', 1: 'FRIENDLY' }[v];
  }

  #defaultSettings() {
    return {
      matchName: true,
      displayName: 40,
      sightEnabled: true,
      sightRange: 30,
      sightAngle: 360,
      ringEnabled: true,
      usePlayerColor: true,
      ringColor: '#ffffff',
      ringBackground: '#000000',
      lockRotation: false,
      width: 1,
      height: 1,
      depth: 1,
      textureFit: 'contain',
      scaleX: 1,
      scaleY: 1,
      disposition: 1,
    };
  }

  #getTemplates() {
    return game.settings.get('xdz', WORLD_SETTING) ?? {};
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;

    root.querySelector('[data-action="apply"]')?.addEventListener('click', () => this.#onApply());
    root.querySelector('[data-action="save-template"]')?.addEventListener('click', () => this.#onSaveTemplate());
    root.querySelector('[data-action="delete-template"]')?.addEventListener('click', () => this.#onDeleteTemplate());
    root.querySelector('[name="templateSelect"]')?.addEventListener('change', (event) => this.#onLoadTemplate(event.target.value));

    root.querySelectorAll('.xdz-token-defaults-type-toggle').forEach((toggle) => {
      toggle.addEventListener('change', () => this.#updateMatchCount());
    });
    this.#updateMatchCount();

    root.querySelectorAll('.xdz-token-defaults-section-toggle').forEach((toggle) => {
      toggle.addEventListener('change', () => this.#updateSectionDisabled());
    });

    const usePlayerColor = root.querySelector('[name="usePlayerColor"]');
    usePlayerColor?.addEventListener('change', () => this.#updateSectionDisabled());

    this.#updateSectionDisabled();
  }

  #activeTypes() {
    return new Set(
      Array.from(this.element.querySelectorAll('.xdz-token-defaults-type-toggle:checked')).map((cb) => cb.dataset.type),
    );
  }

  #matchingActors() {
    const types = this.#activeTypes();
    return game.actors.filter((a) => types.has(a.type));
  }

  #updateMatchCount() {
    const el = this.element.querySelector('.xdz-token-defaults-match-count');
    if (!el) return;
    const count = this.#matchingActors().length;
    el.textContent = game.i18n.format('XDZ.TokenDefaults.MatchCount', { count });
  }

  #sectionEnabled(section) {
    return this.element.querySelector(`.xdz-token-defaults-section-toggle[data-section="${section}"]`)?.checked ?? true;
  }

  /** Grey out and disable every field under an unchecked section legend so it's visually obvious those settings are being skipped. Also re-applies the usePlayerColor -> ringColor/ringBackground lock, since toggling the ring section back on would otherwise blindly re-enable those two regardless of that checkbox. */
  #updateSectionDisabled() {
    const el = this.element;
    el.querySelectorAll('.xdz-token-defaults-section-toggle').forEach((toggle) => {
      const fieldset = toggle.closest('fieldset');
      if (!fieldset) return;
      const enabled = toggle.checked;
      fieldset.classList.toggle('xdz-token-defaults-section-disabled', !enabled);
      fieldset.querySelectorAll('input, select, color-picker').forEach((input) => {
        if (input === toggle) return;
        input.disabled = !enabled;
      });
    });

    const usePlayerColor = el.querySelector('[name="usePlayerColor"]');
    if (usePlayerColor?.checked) {
      const ringColor = el.querySelector('[name="ringColor"]');
      const ringBackground = el.querySelector('[name="ringBackground"]');
      if (ringColor) ringColor.disabled = true;
      if (ringBackground) ringBackground.disabled = true;
    }
  }

  /** Read every form control into a plain settings object — hand-wired rather than FormDataExtended for full control over the checkbox/select/color-picker mix. Keys whose section checkbox is unchecked are omitted entirely, not just skipped, so buildTokenUpdate can tell "leave alone" apart from "set to falsy". */
  #readForm() {
    const el = this.element;
    const val = (name) => el.querySelector(`[name="${name}"]`);
    const all = {
      matchName: val('matchName').checked,
      displayName: Number(val('displayName').value),
      sightEnabled: val('sightEnabled').checked,
      sightRange: Number(val('sightRange').value) || 0,
      sightAngle: Number(val('sightAngle').value) || 0,
      ringEnabled: val('ringEnabled').checked,
      usePlayerColor: val('usePlayerColor').checked,
      ringColor: val('ringColor').value || '#ffffff',
      ringBackground: val('ringBackground').value || '#000000',
      lockRotation: val('lockRotation').checked,
      width: Number(val('width').value) || 1,
      height: Number(val('height').value) || 1,
      depth: Number(val('depth').value) || 0,
      textureFit: val('textureFit').value,
      scaleX: Number(val('scaleX').value) || 1,
      scaleY: Number(val('scaleY').value) || 1,
      disposition: Number(val('disposition').value),
    };

    const settings = {};
    for (const [section, keys] of Object.entries(TokenDefaults.SECTION_FIELDS)) {
      if (!this.#sectionEnabled(section)) continue;
      for (const key of keys) settings[key] = all[key];
    }
    return settings;
  }

  #writeForm(settings) {
    const el = this.element;
    const set = (name, value) => {
      const input = el.querySelector(`[name="${name}"]`);
      if (!input) return;
      if (input.type === 'checkbox') input.checked = !!value;
      else input.value = value;
    };
    for (const [section, keys] of Object.entries(TokenDefaults.SECTION_FIELDS)) {
      const toggle = el.querySelector(`.xdz-token-defaults-section-toggle[data-section="${section}"]`);
      const has = keys.some((key) => key in settings);
      if (toggle) toggle.checked = has;
      for (const key of keys) {
        if (key in settings) set(key, settings[key]);
      }
    }
    el.querySelector('[name="usePlayerColor"]').dispatchEvent(new Event('change'));
    this.#updateSectionDisabled();
  }

  /** Build the (unprefixed) TokenDocument update payload shared by the Actor's prototypeToken and every placed Token instance. Only keys present in `settings` are included — a section whose checkbox was unchecked is absent from `settings` entirely, so its part of the token is left untouched rather than overwritten. */
  static buildTokenUpdate(settings, actor) {
    const update = {};
    if ('displayName' in settings) update.displayName = settings.displayName;
    if ('disposition' in settings) update.disposition = settings.disposition;
    if ('lockRotation' in settings) update.lockRotation = settings.lockRotation;
    if (settings.matchName) update.name = actor.name;

    if ('sightEnabled' in settings) update['sight.enabled'] = settings.sightEnabled;
    if ('sightRange' in settings) update['sight.range'] = settings.sightRange;
    if ('sightAngle' in settings) update['sight.angle'] = settings.sightAngle;

    if ('width' in settings) update.width = settings.width;
    if ('height' in settings) update.height = settings.height;
    if ('depth' in settings) update.depth = settings.depth;

    if ('textureFit' in settings) update['texture.fit'] = settings.textureFit;
    if ('scaleX' in settings) update['texture.scaleX'] = settings.scaleX;
    if ('scaleY' in settings) update['texture.scaleY'] = settings.scaleY;

    if ('ringEnabled' in settings) {
      update['ring.enabled'] = settings.ringEnabled;
      if (settings.ringEnabled) {
        const [ring, background] = settings.usePlayerColor
          ? [TokenDefaults.playerColorFor(actor), TokenDefaults.playerColorFor(actor)]
          : [settings.ringColor, settings.ringBackground];
        update['ring.colors.ring'] = ring;
        update['ring.colors.background'] = background;
      }
    }
    return update;
  }

  /** First non-GM User with OWNER permission on the actor, falling back to a neutral accent if it's unassigned/GM-only. */
  static playerColorFor(actor) {
    const owner = game.users.find((u) => !u.isGM && actor.testUserPermission(u, 'OWNER'));
    return owner?.color?.css ?? '#ff6400';
  }

  async #onApply() {
    const settings = this.#readForm();
    if (!Object.keys(settings).length) return ui.notifications.warn(game.i18n.localize('XDZ.TokenDefaults.NoSections'));
    const actors = this.#matchingActors();
    if (!actors.length) return ui.notifications.warn(game.i18n.localize('XDZ.TokenDefaults.NoTargets'));

    let actorCount = 0;
    let tokenCount = 0;
    for (const actor of actors) {
      const tokenUpdate = TokenDefaults.buildTokenUpdate(settings, actor);

      const actorUpdate = {};
      for (const [key, value] of Object.entries(tokenUpdate)) actorUpdate[`prototypeToken.${key}`] = value;
      await actor.update(actorUpdate);
      actorCount++;

      for (const scene of game.scenes) {
        const updates = scene.tokens.filter((t) => t.actorId === actor.id).map((t) => ({ _id: t.id, ...tokenUpdate }));
        if (!updates.length) continue;
        await scene.updateEmbeddedDocuments('Token', updates);
        tokenCount += updates.length;
      }
    }

    ui.notifications.info(game.i18n.format('XDZ.TokenDefaults.Applied', { actors: actorCount, tokens: tokenCount }));
  }

  async #onSaveTemplate() {
    const nameInput = this.element.querySelector('[name="templateName"]');
    const name = nameInput.value.trim();
    if (!name) return ui.notifications.warn(game.i18n.localize('XDZ.TokenDefaults.NeedTemplateName'));
    const templates = this.#getTemplates();
    templates[name] = this.#readForm();
    await game.settings.set('xdz', WORLD_SETTING, templates);
    nameInput.value = '';
    this.#refreshTemplateOptions(name);
  }

  async #onDeleteTemplate() {
    const select = this.element.querySelector('[name="templateSelect"]');
    const name = select.value;
    if (!name) return;
    const templates = this.#getTemplates();
    delete templates[name];
    await game.settings.set('xdz', WORLD_SETTING, templates);
    this.#refreshTemplateOptions();
  }

  /** Rebuild the template <select>'s options in place, without a full app re-render (which would discard whatever the GM has mid-typed into the rest of the form). */
  #refreshTemplateOptions(selected = '') {
    const select = this.element.querySelector('[name="templateSelect"]');
    const names = Object.keys(this.#getTemplates()).sort();
    select.innerHTML = `<option value="">${game.i18n.localize('XDZ.TokenDefaults.NoTemplate')}</option>${names.map((n) => `<option value="${n}">${n}</option>`).join('')}`;
    select.value = names.includes(selected) ? selected : '';
  }

  #onLoadTemplate(name) {
    if (!name) return;
    const settings = this.#getTemplates()[name];
    if (!settings) return;
    this.#writeForm(settings);
  }
}
