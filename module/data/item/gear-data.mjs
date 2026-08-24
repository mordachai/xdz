const fields = foundry.data.fields;

/**
 * Data model for the Gear item type — pistols, decks of cards, keepsakes,
 * med kits, anything improvised at the table.
 */
export default class GearData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      quantity: new fields.NumberField({ required: true, integer: true, min: 0, initial: 1 }),
      equipped: new fields.BooleanField({ required: true, initial: false }),
      isArmor: new fields.BooleanField({ required: true, initial: false }),
      armor: new fields.SchemaField({
        max: new fields.NumberField({ required: true, integer: true, min: 0, initial: 0 }),
        value: new fields.NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      }),
      description: new fields.HTMLField({ required: true, blank: true, initial: '' }),
    };
  }

  /** @override */
  prepareDerivedData() {
    this.armor.value = Math.min(this.armor.value, this.armor.max);
  }
}
