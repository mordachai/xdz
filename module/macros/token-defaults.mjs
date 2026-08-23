import TokenDefaults from '../apps/token-defaults.mjs';

/** GM-only: open the Token Defaults bulk-edit dialog (see apps/token-defaults.mjs). */
export function openTokenDefaults() {
  if (!game.user.isGM) return;
  new TokenDefaults().render(true);
}
