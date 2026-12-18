export const PORTION_UNITS = ['g', 'kg', 'ml', 'l', 'pz'];

export function manualItemsForWeek(weeks, date) {
  return weeks.flatMap(week => (week.manualItems ?? [])
    .filter(item => week.id === date || (item.recurring && week.id < date && (!item.untilWeek || date < item.untilWeek)))
    .map(item => ({ ...item, sourceWeek: week.id })));
}

export function shoppingResolutionsForWeek(weeks, date) {
  const resolved = new Map();
  for (const week of weeks.filter(week => week.id <= date).sort((a, b) => a.id.localeCompare(b.id))) {
    for (const id of week.clearedResolutions ?? []) resolved.delete(id);
    for (const item of week.resolutions ?? []) resolved.set(item.id, item);
  }
  return [...resolved.values()];
}

const measure = '(kg|g|mg|ml|cl|dl|l|litri?|vasett[oi]|confezion[ei]|bust[ae]|lattin[ae]|bottigli[ae]|pezzi?|fett[ae])';
const amount = '(\\d+(?:[.,]\\d+)?)';
const prefix = new RegExp(`^${amount}\\s*${measure}\\s+(?:di\\s+)?(.+)$`, 'i');
const suffix = new RegExp(`^(.+?)\\s+${amount}\\s*${measure}$`, 'i');
const count = new RegExp(`^${amount}\\s+([^\\d%.,/–—-].*)$`);
const measures = {
  kg: ['g', 1000], g: ['g', 1], mg: ['g', .001],
  l: ['ml', 1000], litro: ['ml', 1000], litri: ['ml', 1000], dl: ['ml', 100], cl: ['ml', 10], ml: ['ml', 1],
  vasetto: ['vasetto', 1], vasetti: ['vasetto', 1], confezione: ['confezione', 1], confezioni: ['confezione', 1],
  busta: ['busta', 1], buste: ['busta', 1], lattina: ['lattina', 1], lattine: ['lattina', 1],
  bottiglia: ['bottiglia', 1], bottiglie: ['bottiglia', 1], pezzo: ['pezzo', 1], pezzi: ['pezzo', 1],
  fetta: ['fetta', 1], fette: ['fetta', 1]
};
const plurals = { mele: 'mela', pere: 'pera', banane: 'banana', arance: 'arancia', uova: 'uovo' };
const normalize = value => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('it-IT');

function portion(text) {
  const first = text.match(prefix);
  const last = text.match(suffix);
  if (first || last) {
    const [, name, raw, symbol] = first ? [null, first[3], first[1], first[2]] : last;
    const [unit, scale] = measures[symbol.toLowerCase()];
    const quantity = Number(raw.replace(',', '.')) * scale;
    return Number.isFinite(quantity) && !/\d/.test(name) ? { name, quantity, unit } : null;
  }
  const units = text.match(count);
  if (!units || /\d|\bdi\b|^(?:circa|o|a|porzion[ei]|manciat[ae]|cucchiai?\w*)\b/i.test(units[2])) return null;
  const quantity = Number(units[1].replace(',', '.'));
  return Number.isFinite(quantity) ? { name: units[2], quantity, unit: 'pezzo' } : null;
}

export function editableFoodPortion(item) {
  if (!item || Object.hasOwn(item, 'quantity')) return item;
  const parsed = portion(item.name.trim());
  if (!parsed) return item;
  const unit = parsed.unit === 'pezzo' ? 'pz' : parsed.unit;
  return PORTION_UNITS.includes(unit) ? { ...item, name: parsed.name, quantity: parsed.quantity, unit } : item;
}

export function shoppingRows(entries, resolutions = [], discarded = [], manualItems = []) {
  const groups = new Map();
  const unmeasured = [];
  const resolved = new Map(resolutions.map(item => [item.id, item]));
  const excluded = new Set(discarded);
  function add(parsed, source, manualId) {
    if (parsed.quantity === 0) return;
    const name = normalize(parsed.name);
    const key = JSON.stringify([parsed.unit === 'pezzo' ? plurals[name] ?? name : name, parsed.unit]);
    const row = groups.get(key) ?? { ...parsed, quantity: 0, sources: new Set(), manualIds: [] };
    row.quantity += parsed.quantity;
    if (source) row.sources.add(source);
    if (manualId) row.manualIds.push(manualId);
    groups.set(key, row);
  }
  function addUnmeasured(context, id, type, name) {
    if (excluded.has(id)) return;
    const source = JSON.stringify([type, normalize(name)]);
    const resolution = resolved.get(source);
    if (resolution) {
      const [unit, scale] = normalizedUnit(resolution.unit);
      add({ name: resolution.name, quantity: resolution.quantity * scale, unit }, source);
    } else {
      unmeasured.push({ ...context, id, name, source });
    }
  }
  const normalizedUnit = unit => unit === 'pz' ? ['pezzo', 1] : measures[unit] ?? [];
  for (const { date, slot, meal } of entries) {
    const context = { date, meal: meal.name };
    if (!meal.items.length) {
      const description = meal.note?.trim() || meal.name;
      addUnmeasured(context, JSON.stringify([date, slot, description]), 'meal', description);
    }
    for (const item of meal.items) {
      const structured = Object.hasOwn(item, 'quantity');
      const [unit, scale] = normalizedUnit(item.unit);
      const parsed = structured ? (item.quantity !== null && unit ? { name: item.name, quantity: item.quantity * scale, unit } : null) :
        portion(item.name.trim());
      if (!parsed) {
        addUnmeasured(context, JSON.stringify([date, slot, item.id, item.name]), 'item', item.name);
        continue;
      }
      add(parsed);
    }
  }
  for (const item of manualItems) {
    const [unit, scale] = normalizedUnit(item.unit);
    add({ name: item.name, quantity: item.quantity * scale, unit }, null, item.id);
  }
  const measured = [...groups].map(([key, row]) => ({ ...row, sources: [...row.sources], id: JSON.stringify([key, Number(row.quantity.toPrecision(12))]) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
  return { measured, unmeasured };
}

