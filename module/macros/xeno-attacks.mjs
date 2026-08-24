import { show3d, createRolledMessage } from './location-roll.mjs';
import { updateActorAsOwner, updateEmbeddedAsOwner } from '../helpers/relay-update.mjs';

// Each xeno action posts one card per targeted PC, each with a button that
// rolls that PC's matching resistance.
const ACTIONS = {
  attack: {
    titleKey: 'XDZ.Chat.XenoAttackTitle',
    tagKey: 'XDZ.Chat.XenoAttackTag',
    descKey: 'XDZ.Chat.XenoAttackDesc',
    resistance: 'dodge',
    buttonKey: 'XDZ.Chat.XenoAttackButton',
  },
  ambush: {
    titleKey: 'XDZ.Chat.XenoAmbushTitle',
    tagKey: 'XDZ.Chat.XenoAmbushTag',
    descKey: 'XDZ.Chat.XenoAmbushDesc',
    resistance: 'death',
    buttonKey: 'XDZ.Chat.XenoAmbushButton',
  },
  panic: {
    titleKey: 'XDZ.Chat.XenoPanicTitle',
    tagKey: 'XDZ.Chat.XenoPanicTag',
    descKey: 'XDZ.Chat.XenoPanicDesc',
    resistance: 'fear',
    buttonKey: 'XDZ.Chat.XenoPanicButton',
  },
};

async function renderXenoCard(data) {
  return foundry.applications.handlebars.renderTemplate('systems/xdz/templates/chat/xeno-card.hbs', {
    theme: game.settings.get('xdz', 'sheetTheme'),
    ...data,
  });
}

/**
 * Alias used as the chat card's "speaker" header. Cards are attacks/checks
 * caused by whatever's attacking, not by whichever token the GM has
 * selected/targeted — `ChatMessage.getSpeaker()` with no args would
 * otherwise default to that token (visibly wrong under the
 * select-instead-of-target setting, where the selected token IS the PC
 * being attacked). Falls back to a generic "Resistance" label since these
 * three actions aren't always tied to a specific xeno actor; callers that
 * do have one (a rogue commando, a colonist, a named xeno) should pass its
 * actual name as `source` instead.
 */
function defaultSourceAlias() {
  return game.i18n.localize('XDZ.Chat.DefaultSource');
}

async function postXenoCard(data) {
  const content = await renderXenoCard(data);
  const alias = data.source ?? defaultSourceAlias();
  return ChatMessage.create({ speaker: { alias }, content });
}

/**
 * Spends `amount` against the actor's equipped armor gear items first (in
 * `actor.items` order — no stacking-priority UI exists to pick otherwise),
 * then applies whatever's left as Injury points (clamped to the death
 * threshold). `ignoresArmor` skips the armor soak entirely (armor-piercing
 * attacks) — see `xenoAttack`/`xenoAmbush`/`xenoPanic`'s `opts` param.
 * Commando/character only. Any connected player can trigger this (resolving
 * a teammate's card, not just their own) — updateActorAsOwner/
 * updateEmbeddedAsOwner relay the writes to the responsible client when the
 * clicking user doesn't own `actor`.
 */
async function applyInjury(actor, amount, { ignoresArmor = false } = {}) {
  let remaining = amount;
  const itemUpdates = [];

  if (!ignoresArmor) {
    const armorItems = actor.items.filter((i) => i.type === 'gear' && i.system.isArmor && i.system.equipped && i.system.armor.value > 0);
    for (const item of armorItems) {
      if (remaining <= 0) break;
      const absorbed = Math.min(item.system.armor.value, remaining);
      remaining -= absorbed;
      itemUpdates.push({ _id: item.id, 'system.armor.value': item.system.armor.value - absorbed });
    }
  }

  if (itemUpdates.length) await updateEmbeddedAsOwner(actor, 'Item', itemUpdates);
  if (remaining > 0) {
    const next = Math.min((actor.system.injuries?.value ?? 0) + remaining, CONFIG.XDZ.injuryDeath);
    await updateActorAsOwner(actor, { 'system.injuries.value': next });
  }
}

/**
 * Resolves the single PC token an xeno-action macro should act on. Normally
 * that's Foundry's `game.user.targets` (T key); with the
 * `xenoActionsUseSelection` world setting on, the controlled/selected token
 * is used instead so the GM doesn't have to target on top of selecting.
 */
function getActionTokens() {
  if (game.settings.get('xdz', 'xenoActionsUseSelection')) return canvas.tokens?.controlled ?? [];
  return Array.from(game.user.targets);
}

/**
 * Shared entry point for the three hotbar macros below. Resolves tokens (see
 * `getActionTokens`), posts one card per commando/character among them; any
 * non-PC token is skipped. Warns if none resolve. `ignoresArmor` flags this
 * action as armor-piercing — carried on the card's button so the eventual
 * applyInjury() call bypasses armor soak (see resolveXenoResistance).
 */
async function postXenoAction(kind, { ignoresArmor = false } = {}) {
  const def = ACTIONS[kind];

  const tokens = getActionTokens();
  const actors = tokens
    .map((t) => t.actor)
    .filter((actor) => actor && (actor.type === 'commando' || actor.type === 'character'));
  if (!actors.length) {
    return ui.notifications.warn(game.i18n.localize('XDZ.Notifications.TargetNotPC'));
  }

  for (const actor of actors) {
    await postXenoCard({
      title: game.i18n.localize(def.titleKey),
      tag: game.i18n.localize(def.tagKey),
      targetImg: actor.img,
      targetName: actor.name,
      description: game.i18n.format(def.descKey, { name: actor.name }),
      button: {
        action: 'xdzRollXenoResistance',
        label: game.i18n.localize(def.buttonKey),
        actorUuid: actor.uuid,
        key: def.resistance,
        kind,
        ignoresArmor,
      },
    });
  }
}

/**
 * Optional `{ ignoresArmor }` lets a GM build an armor-piercing variant of a
 * xeno's attack — duplicate the hotbar macro and call e.g.
 * `xdz.macros.xenoAttack({ ignoresArmor: true })`.
 */
export const xenoAttack = (opts) => postXenoAction('attack', opts);
export const xenoAmbush = (opts) => postXenoAction('ambush', opts);
export const xenoPanic = (opts) => postXenoAction('panic', opts);

/**
 * Generic instant-death hazard (falls, explosions, vacuum exposure, etc.) —
 * unlike the three xeno actions above, no single line of flavor text covers
 * every case, so the card just uses a generic "avoid certain death" line.
 * Posts one card per targeted PC with a "Roll Death" button; a failed roll
 * is fatal outright (see resolveXenoResistance's 'hazard' branch below) —
 * no damage roll, no partial injury.
 */
export async function hazardDeath() {
  const tokens = getActionTokens();
  const actors = tokens
    .map((t) => t.actor)
    .filter((actor) => actor && (actor.type === 'commando' || actor.type === 'character'));
  if (!actors.length) {
    return ui.notifications.warn(game.i18n.localize('XDZ.Notifications.TargetNotPC'));
  }

  for (const actor of actors) {
    await postXenoCard({
      title: game.i18n.localize('XDZ.Chat.HazardTitle'),
      tag: game.i18n.localize('XDZ.Chat.HazardTag'),
      targetImg: actor.img,
      targetName: actor.name,
      description: game.i18n.format('XDZ.Chat.HazardDesc', { name: actor.name }),
      button: {
        action: 'xdzRollXenoResistance',
        label: game.i18n.localize('XDZ.Chat.HazardButton'),
        actorUuid: actor.uuid,
        key: 'death',
        kind: 'hazard',
      },
    });
  }
}

/**
 * Click handler for the "Roll Dodge/Death/Fear" button on a xeno-action
 * card (wired in module/xdz.mjs). Rolls the named resistance on `actorUuid`
 * (posts the normal check-card via XDZActor#rollResistance) then, only on a
 * failed roll, applies that action's consequence:
 * - attack: 1 flat injury, applied immediately.
 * - ambush: posts a follow-up card with a "Roll Damage (1d4)" button.
 * - panic: posts a flavor-only note (no automated damage/ammo spend — spending
 *   the ammo happens through the player's normal attack roll this turn).
 * - hazard: instant death — sets injuries straight to the death threshold,
 *   no damage roll (see hazardDeath() above).
 */
export async function resolveXenoResistance(actorUuid, key, kind, ignoresArmor = false) {
  const actor = await fromUuid(actorUuid);
  if (!actor) return;

  const result = await actor.rollResistance(key);
  if (!result || result.success) return;

  if (kind === 'attack') {
    await applyInjury(actor, 1, { ignoresArmor });
    await postXenoCard({
      title: game.i18n.localize('XDZ.Chat.XenoDamageTitle'),
      tag: game.i18n.localize('XDZ.Chat.XenoDamageTag'),
      targetImg: actor.img,
      targetName: actor.name,
      description: game.i18n.format('XDZ.Chat.XenoDamageDesc', { name: actor.name, amount: 1 }),
    });
  } else if (kind === 'ambush') {
    await postXenoCard({
      title: game.i18n.localize('XDZ.Chat.XenoAmbushDamageTitle'),
      tag: game.i18n.localize('XDZ.Chat.XenoAmbushDamageTag'),
      targetImg: actor.img,
      targetName: actor.name,
      description: game.i18n.format('XDZ.Chat.XenoAmbushDamageDesc', { name: actor.name }),
      button: {
        action: 'xdzRollXenoAmbushDamage',
        label: game.i18n.localize('XDZ.Chat.XenoAmbushDamageButton'),
        actorUuid: actor.uuid,
        ignoresArmor,
      },
    });
  } else if (kind === 'panic') {
    await postXenoCard({
      title: game.i18n.localize('XDZ.Chat.XenoPanicFailTitle'),
      tag: game.i18n.localize('XDZ.Chat.XenoPanicFailTag'),
      targetImg: actor.img,
      targetName: actor.name,
      description: game.i18n.format('XDZ.Chat.XenoPanicFailDesc', { name: actor.name }),
    });
  } else if (kind === 'hazard') {
    await updateActorAsOwner(actor, { 'system.injuries.value': CONFIG.XDZ.injuryDeath });
    await postXenoCard({
      title: game.i18n.localize('XDZ.Chat.HazardDeathTitle'),
      tag: game.i18n.localize('XDZ.Chat.HazardDeathTag'),
      targetImg: actor.img,
      targetName: actor.name,
      description: game.i18n.format('XDZ.Chat.HazardDeathDesc', { name: actor.name }),
    });
  }
}

/** Click handler for the Ambush follow-up's "Roll Damage (1d4)" button. */
export async function resolveXenoAmbushDamage(actorUuid, ignoresArmor = false) {
  const actor = await fromUuid(actorUuid);
  if (!actor) return;

  const roll = await new Roll('1d4').evaluate();
  await show3d(roll);
  await applyInjury(actor, roll.total, { ignoresArmor });

  const content = await renderXenoCard({
    title: game.i18n.localize('XDZ.Chat.XenoDamageTitle'),
    tag: game.i18n.localize('XDZ.Chat.XenoDamageTag'),
    targetImg: actor.img,
    targetName: actor.name,
    description: game.i18n.format('XDZ.Chat.XenoDamageDesc', { name: actor.name, amount: roll.total }),
  });
  await createRolledMessage({ speaker: { alias: defaultSourceAlias() }, content, rolls: [roll] });
}
