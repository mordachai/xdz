import XDZActorSheet from './base-actor-sheet.mjs';
import { COMMANDO_LOADOUT } from '../../helpers/commando-loadout.mjs';
import CommandoHudApp from '../../apps/commando-hud.mjs';

/**
 * The Commando (player character) sheet — mirrors the printed XDZ character sheet.
 */
export default class CommandoSheet extends XDZActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ['xdz', 'sheet', 'actor', 'commando'],
    position: { width: 340, height: 'auto' },
    actions: {
      setPip: this._onSetPip,
      weaponRoll: this._onWeaponRoll,
      weaponAmmo: this._onWeaponAmmo,
      weaponSecondary: this._onWeaponSecondary,
      toggleEquip: this._onToggleEquip,
      loadoutPrev: this._onLoadoutPrev,
      loadoutNext: this._onLoadoutNext,
      themePrev: this._onThemePrev,
      themeNext: this._onThemeNext,
      openHud: this._onOpenHud,
    },
  };

  static PARTS = {
    sheet: { template: 'systems/xdz/templates/actor/commando-sheet.hbs', scrollable: [''] },
  };

  /** Available compact-sheet color themes, in cycling order. */
  static THEMES = ['green', 'blue', 'orange', 'white'];

  /** Index of the visible weapon-card page in the loadout pager. @private */
  _loadoutPage = 0;

  /** Weapon cards shown per loadout page. @private */
  _loadoutPageSize = 2;

  /** Total loadout pages for a given weapon count (always >= 1). @private */
  _loadoutPages(weaponCount) {
    return Math.max(1, Math.ceil(weaponCount / this._loadoutPageSize));
  }

  /**
   * Redirect to the HUD popup instead of the normal sheet when that's the
   * actor's persisted choice (see `_onOpenHud` / CommandoHudApp#_onBackToSheet).
   * Fires once per open (state was CLOSED/NONE), not on data-triggered
   * re-renders of an already-open sheet, so it can't fight the HUD's own
   * "back to sheet" redirect.
   * @override
   */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    if (this.actor.getFlag('xdz', 'sheetMode') === 'hud') this._redirectToHud();
  }

  /** Close this sheet and open (or focus) the HUD popup in its place. @private */
  async _redirectToHud() {
    await this.close();
    const existing = Object.values(this.actor.apps).find((app) => app instanceof CommandoHudApp);
    if (existing) existing.bringToFront();
    else await new CommandoHudApp({ document: this.actor }).render(true);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.actor.system;

    if (this.isEditable) await this._syncLoadout();

    context.weapons = this.actor.items.filter((i) => i.type === 'weapon').map((item) => this._prepareWeapon(item));
    context.gear = this.actor.items.filter((i) => i.type === 'gear');

    const totalPages = this._loadoutPages(context.weapons.length);
    this._loadoutPage = this._loadoutPage % totalPages;
    context.loadoutWeapons = context.weapons.slice(this._loadoutPage * this._loadoutPageSize, this._loadoutPage * this._loadoutPageSize + this._loadoutPageSize);
    context.loadoutMultiPage = totalPages > 1;

    context.theme = this.actor.getFlag('xdz', 'sheetTheme') ?? CommandoSheet.THEMES[0];

    context.injuryPips = Array.fromRange(CONFIG.XDZ.injuryDeath).map((i) => ({
      index: i,
      filled: i < system.injuries.value,
    }));

    // Armor is sourced from equipped armor gear items, not an actor field —
    // pip count/fill are a sum across them (front-loaded, same spend order
    // as applyInjury() in xeno-attacks.mjs); the label's hover shows which
    // item(s) it's coming from. Pip filled = spent (same "filled = bad"
    // convention as Injury), empty = still has capacity to absorb damage.
    const armorItems = this.actor.items.filter((i) => i.type === 'gear' && i.system.isArmor && i.system.equipped);
    const armorMax = armorItems.reduce((sum, i) => sum + i.system.armor.max, 0);
    const armorValue = armorItems.reduce((sum, i) => sum + i.system.armor.value, 0);
    const armorSpent = armorMax - armorValue;
    context.armorPips = Array.fromRange(armorMax).map((i) => ({
      index: i,
      filled: i < armorSpent,
    }));
    context.armorItemNames = armorItems.map((i) => i.name).join(', ');

    // Full-width ECG strip swaps wholesale per injury level (1 = healthy, 6 = flatline).
    context.injuryLevel = Math.max(1, Math.min(system.injuries.value, CONFIG.XDZ.injuryDeath));

    // Sweep speeds up as injuries pile on — 6s healthy down to 1.0s near death.
    const injuryRatio = Math.min(system.injuries.value / CONFIG.XDZ.injuryDeath, 1);
    context.ecgSpeed = `${(6.0 - injuryRatio * 1.0).toFixed(2)}s`;

    context.trainingRows = Object.entries(CONFIG.XDZ.trainings).map(([key, label], i) => ({
      key,
      label,
      path: `training.${key}`,
      rollAction: 'rollTraining',
      value: system.training[key],
      reverse: i % 2 === 1,
      pips: this._buildPips(system.training[key], CONFIG.XDZ.statPipMax),
    }));

    context.resistanceRows = Object.entries(CONFIG.XDZ.resistances).map(([key, label], i) => ({
      key,
      label,
      path: `resistances.${key}`,
      rollAction: 'rollResistance',
      value: system.resistances[key],
      reverse: i % 2 === 1,
      stacked: true,
      pips: this._buildPips(system.resistances[key], CONFIG.XDZ.statPipMax),
    }));

    return context;
  }

  /**
   * Keep the Commando's 3 baked weapons in lockstep with COMMANDO_LOADOUT
   * (name/img/dice/rules/pip maxes). Only the player-editable state — pip
   * value and equipped — survives a spec change; value is clamped to the
   * new max. Creates any missing weapon and deletes anything that doesn't
   * belong to the fixed loadout. @private
   */
  async _syncLoadout() {
    const weapons = this.actor.itemTypes.weapon;
    const toCreate = [];
    const toUpdate = [];
    const toDelete = weapons.filter((w) => !COMMANDO_LOADOUT.some((spec) => spec.name === w.name)).map((w) => w.id);

    for (const spec of COMMANDO_LOADOUT) {
      const existing = weapons.find((w) => w.name === spec.name);
      if (!existing) {
        toCreate.push(spec);
        continue;
      }
      const system = foundry.utils.mergeObject(spec.system, {
        equipped: existing.system.equipped,
        ammo: { value: Math.clamp(existing.system.ammo.value, 0, spec.system.ammo.max) },
        secondary: { value: Math.clamp(existing.system.secondary.value, 0, spec.system.secondary.max) },
        damaged: { value: Math.clamp(existing.system.damaged.value, 0, spec.system.damaged.max) },
      }, { inplace: false });

      if (existing.img !== spec.img || !foundry.utils.equals(existing.system.toObject(), system)) {
        toUpdate.push({ _id: existing.id, img: spec.img, system });
      }
    }

    if (toDelete.length) await this.actor.deleteEmbeddedDocuments('Item', toDelete);
    if (toCreate.length) await this.actor.createEmbeddedDocuments('Item', toCreate);
    if (toUpdate.length) await this.actor.updateEmbeddedDocuments('Item', toUpdate);
  }

  /** Build a filled/empty pip row of `max` length for a stat display. @private */
  _buildPips(value, max) {
    return Array.fromRange(max).map((i) => ({ filled: i < value }));
  }

  /** Attach derived display data to a weapon item for the sheet. @private */
  _prepareWeapon(item) {
    return {
      item,
      system: item.system,
      ammoPips: this._buildPips(item.system.ammo.value, item.system.ammo.max),
      secondaryPips: this._buildPips(item.system.secondary.value, item.system.secondary.max),
      damagedPips: this._buildPips(item.system.damaged.value, item.system.damaged.max),
    };
  }

  /* -------------------------------------------- */
  /*  Actions                                      */
  /* -------------------------------------------- */

  /**
   * Click-to-set pip tracker shared by injuries, training, resistances, and
   * per-weapon resource tracks (ammo/secondary/damaged). Clicking a pip sets
   * the value to that pip's rank; clicking the currently-filled top pip
   * clears it back by one (toggle-off), matching physical sheet bookkeeping.
   */
  static async _onSetPip(event, target) {
    const path = target.dataset.path;
    const index = Number(target.dataset.index);

    if (target.dataset.scope === 'item') {
      const li = target.closest('[data-item-id]');
      const item = this.actor.items.get(li?.dataset.itemId);
      if (!item) return;
      const current = foundry.utils.getProperty(item.system, path) ?? 0;
      const max = foundry.utils.getProperty(item.system, path.replace('.value', '.max')) ?? Infinity;
      const value = Math.clamp(current === index + 1 ? index : index + 1, 0, max);
      return item.update({ [`system.${path}`]: value });
    }

    if (target.dataset.scope === 'armor') {
      // Armor pips are a sum across equipped armor gear items. Filled = spent
      // (same "filled = bad" convention as Injury) — clicking a pip sets the
      // spent total, converts back to remaining value, then redistributes
      // that across the items in order (fill earliest first), same
      // front-load convention applyInjury() uses to spend it
      // (module/macros/xeno-attacks.mjs).
      const armorItems = this.actor.items.filter((i) => i.type === 'gear' && i.system.isArmor && i.system.equipped);
      const max = armorItems.reduce((sum, i) => sum + i.system.armor.max, 0);
      const value = armorItems.reduce((sum, i) => sum + i.system.armor.value, 0);
      const spent = max - value;
      const newSpent = Math.clamp(spent === index + 1 ? index : index + 1, 0, max);
      let remaining = max - newSpent;
      const updates = armorItems.map((item) => {
        const assigned = Math.min(remaining, item.system.armor.max);
        remaining -= assigned;
        return { _id: item.id, 'system.armor.value': assigned };
      });
      return this.actor.updateEmbeddedDocuments('Item', updates);
    }

    const isStatPath = path.startsWith('training.') || path.startsWith('resistances.');
    const cap = isStatPath ? CONFIG.XDZ.statPipMax : CONFIG.XDZ.injuryDeath;
    const current = foundry.utils.getProperty(this.actor.system, path) ?? 0;
    const value = Math.clamp(current === index + 1 ? index : index + 1, 0, cap);
    return this.actor.update({ [`system.${path}`]: value });
  }

  /** Block firing an unequipped weapon, with a warning toast. @private */
  static _requireEquipped(item) {
    if (item && !item.system.equipped) {
      ui.notifications.warn(game.i18n.format('XDZ.Weapon.NotEquipped', { name: item.name }));
      return false;
    }
    return true;
  }

  static async _onWeaponRoll(event, target) {
    const li = target.closest('[data-item-id]');
    const item = this.actor.items.get(li?.dataset.itemId);
    if (!this.constructor._requireEquipped(item)) return;
    return item?.rollAttack('normal');
  }

  static async _onWeaponAmmo(event, target) {
    const li = target.closest('[data-item-id]');
    const item = this.actor.items.get(li?.dataset.itemId);
    if (!this.constructor._requireEquipped(item)) return;
    return item?.rollAttack('ammo');
  }

  static async _onWeaponSecondary(event, target) {
    const li = target.closest('[data-item-id]');
    const item = this.actor.items.get(li?.dataset.itemId);
    if (!this.constructor._requireEquipped(item)) return;
    return item?.rollSecondary();
  }

  static _onLoadoutPrev(event, target) {
    const totalPages = this._loadoutPages(this.actor.itemTypes.weapon.length);
    this._loadoutPage = (this._loadoutPage - 1 + totalPages) % totalPages;
    this.render();
  }

  static _onLoadoutNext(event, target) {
    const totalPages = this._loadoutPages(this.actor.itemTypes.weapon.length);
    this._loadoutPage = (this._loadoutPage + 1) % totalPages;
    this.render();
  }

  /** Cycle the compact sheet's color theme back/forward and persist it on the actor. @private */
  static async _onThemePrev(event, target) {
    return this._cycleTheme(-1);
  }

  static async _onThemeNext(event, target) {
    return this._cycleTheme(1);
  }

  _cycleTheme(step) {
    const themes = CommandoSheet.THEMES;
    const current = this.actor.getFlag('xdz', 'sheetTheme') ?? themes[0];
    const index = (themes.indexOf(current) + step + themes.length) % themes.length;
    return this.actor.setFlag('xdz', 'sheetTheme', themes[index]);
  }

  /** Open (or focus) this actor's compact read-only HUD popup, and persist HUD as the actor's sheet mode. @private */
  static async _onOpenHud(event, target) {
    await this.actor.setFlag('xdz', 'sheetMode', 'hud');
    const existing = Object.values(this.actor.apps).find((app) => app instanceof CommandoHudApp);
    if (existing) existing.bringToFront();
    else await new CommandoHudApp({ document: this.actor }).render(true);
    return this.close();
  }

  static async _onToggleEquip(event, target) {
    const li = target.closest('[data-item-id]');
    const item = this.actor.items.get(li?.dataset.itemId);
    if (!item) return;
    const equipped = !item.system.equipped;
    if (equipped && item.type === 'weapon') {
      // Exclusivity cuts both ways: equipping this weapon kicks out any
      // other equipped weapon if EITHER side is marked exclusive — a
      // Heavy Gun (exclusive) already equipped must drop when you equip a
      // Flame/Pulse (non-exclusive), not just the other way around.
      const others = this.actor.items.filter((i) => i.type === 'weapon' && i.id !== item.id && i.system.equipped
        && (item.system.discardOthersOnEquip || i.system.discardOthersOnEquip));
      if (others.length) await this.actor.updateEmbeddedDocuments('Item', others.map((i) => ({ _id: i.id, 'system.equipped': false })));
    }
    return item.update({ 'system.equipped': equipped });
  }
}
