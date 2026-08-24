const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ApplicationV2 } = foundry.applications.api;

/** Item types the picker can browse, in tab order. */
const TABS = ['gear', 'armor', 'weapon'];

/**
 * Browse world + compendium Items (Gear / Weapon tabs) and add a copy to an
 * Actor — either via the Add button or by dragging a row onto the sheet
 * (standard Foundry {type:'Item', uuid} drag payload, so the sheet's own
 * default drop handling picks it up). Defaults to only showing items flagged
 * Starter Gear (flags.xdz.isStarterGear), with a toggle to browse everything.
 */
export default class ItemPicker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'xdz-item-picker',
    classes: ['xdz', 'item-picker'],
    tag: 'div',
    window: { title: 'XDZ.ItemPicker.Title', icon: 'fa-solid fa-boxes-stacked', resizable: true },
    position: { width: 420, height: 560 },
  };

  static PARTS = {
    body: { template: 'systems/xdz/templates/apps/item-picker.hbs' },
  };

  constructor(options = {}) {
    super(options);
    this.actor = options.actor;
    this.tab = TABS.includes(options.tab) ? options.tab : 'gear';
    this.starterOnly = true;
    this.query = '';
  }

  get title() {
    return game.i18n.localize('XDZ.ItemPicker.Title');
  }

  /** @override */
  async _prepareContext(options) {
    const rows = await this._collect(this.tab);
    rows.sort((a, b) => a.name.localeCompare(b.name));
    return {
      tabs: TABS.map((key) => ({ key, label: game.i18n.localize(`XDZ.ItemPicker.Tab.${key}`), active: key === this.tab })),
      rows,
      starterOnly: this.starterOnly,
      query: this.query,
      isGM: game.user.isGM,
    };
  }

  /**
   * Every world + compendium Item of the given type, as a display row.
   * Compendium items are loaded as full Documents (`getDocuments()`), not a
   * fields-limited `getIndex()` — modules like Babele translate compendium
   * content at document load, and a custom-fields index request isn't a
   * reliably translated path the way a full document fetch is. @private
   */
  async _collect(tab) {
    const type = tab === 'armor' ? 'gear' : tab;
    const wantArmor = tab === 'armor';
    const rows = [];

    for (const item of game.items) {
      if (item.type !== type || !!item.system.isArmor !== wantArmor) continue;
      rows.push(this._toRow(item.uuid, item.name, item.img, item.system.description, item.getFlag('xdz', 'isStarterGear'), false));
    }

    for (const pack of game.packs) {
      if (pack.documentName !== 'Item') continue;
      const docs = await pack.getDocuments();
      for (const doc of docs) {
        if (doc.type !== type || !!doc.system.isArmor !== wantArmor) continue;
        rows.push(this._toRow(doc.uuid, doc.name, doc.img, doc.system.description, doc.getFlag('xdz', 'isStarterGear'), pack.locked));
      }
    }

    return rows;
  }

  _toRow(uuid, name, img, description, starter, locked) {
    const plain = this._plainText(description);
    return {
      uuid,
      name,
      img,
      description: plain,
      starter: !!starter,
      locked: !!locked,
      search: `${name} ${plain}`.toLowerCase(),
    };
  }

  /** Strip HTML and truncate a gear/weapon description for the row subtitle. @private */
  _plainText(html, max = 140) {
    if (!html) return '';
    const div = document.createElement('div');
    div.innerHTML = html;
    const text = (div.textContent ?? '').trim().replace(/\s+/g, ' ');
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;

    root.querySelectorAll('[data-action="pickerTab"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tab = btn.dataset.tab;
        this.render();
      });
    });

    root.querySelector('[name="starterOnly"]')?.addEventListener('change', (event) => {
      this.starterOnly = event.target.checked;
      this._applyFilter();
    });

    const search = root.querySelector('[name="search"]');
    if (search) {
      search.value = this.query;
      search.addEventListener('input', () => {
        this.query = search.value;
        this._applyFilter();
      });
    }

    root.querySelectorAll('[data-action="pickerAdd"]').forEach((btn) => {
      btn.addEventListener('click', () => this._onAdd(btn.closest('[data-uuid]')?.dataset.uuid));
    });

    root.querySelectorAll('[data-action="pickerStarter"]').forEach((checkbox) => {
      checkbox.addEventListener('change', (event) => {
        const row = checkbox.closest('[data-uuid]');
        row.dataset.starter = event.target.checked;
        this._onToggleStarter(row.dataset.uuid, event.target.checked);
        this._applyFilter();
      });
    });

    root.querySelectorAll('.xdz-item-picker-row').forEach((row) => {
      row.addEventListener('dragstart', (event) => {
        event.dataTransfer.setData('text/plain', JSON.stringify({ type: 'Item', uuid: row.dataset.uuid }));
      });
      row.querySelector('.xdz-item-picker-icon')?.addEventListener('dblclick', (event) => {
        event.preventDefault();
        this._onOpenItem(row.dataset.uuid);
      });
    });

    this._applyFilter();
  }

  /** Show/hide rows in place (no re-render) so the search field never loses focus mid-type. @private */
  _applyFilter() {
    const root = this.element;
    const query = this.query.trim().toLowerCase();
    let visible = 0;
    root.querySelectorAll('.xdz-item-picker-row').forEach((row) => {
      const show = (!this.starterOnly || row.dataset.starter === 'true') && (!query || row.dataset.search.includes(query));
      row.classList.toggle('xdz-hidden', !show);
      if (show) visible++;
    });
    root.querySelector('.xdz-item-picker-empty')?.classList.toggle('xdz-hidden', visible > 0);
  }

  async _onAdd(uuid) {
    if (!uuid || !this.actor) return;
    const source = await fromUuid(uuid);
    if (!source) return;
    const data = source.toObject();
    delete data._id;
    await this.actor.createEmbeddedDocuments('Item', [data]);
  }

  /** Open the source item's sheet, but only if this user can actually view it. @private */
  async _onOpenItem(uuid) {
    if (!uuid) return;
    const item = await fromUuid(uuid);
    if (item?.testUserPermission(game.user, 'LIMITED')) item.sheet.render(true);
  }

  /** GM-only bulk tagging: flip Starter Gear on the source item without opening its sheet. @private */
  async _onToggleStarter(uuid, starter) {
    if (!uuid || !game.user.isGM) return;
    const item = await fromUuid(uuid);
    if (item?.pack && game.packs.get(item.pack)?.locked) return;
    await item?.setFlag('xdz', 'isStarterGear', starter);
  }
}
