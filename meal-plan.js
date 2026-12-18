export function weekday(date) {
  return new Date(date + 'T12:00:00').getDay();
}

export function plannedVersion(slot, date) {
  return slot?.versions.reduce((current, version) =>
    version.date <= date && (!current || current.date < version.date) ? version : current, null);
}

export function setPlannedVersion(slot, date, meal, order) {
  const existing = slot.versions.find(version => version.date === date);
  const next = { date, meal, order };
  if (existing) Object.assign(existing, next);
  else slot.versions.push(next);
}

export function setRecurringMeal(slot, date, meal, order) {
  setPlannedVersion(slot, date, meal, order);
  for (const version of slot.versions) {
    if (version.date > date && version.meal !== null) version.meal = meal;
  }
}

export function clearMealPlanFrom(plan, diary, date) {
  const slots = new Set(plan.map(slot => slot.id));
  let changed = false;
  for (const slot of plan) {
    const active = plannedVersion(slot, date);
    if (!active?.meal && !slot.versions.some(version => version.date > date && version.meal)) continue;
    setRecurringMeal(slot, date, null, active?.order ?? 0);
    changed = true;
  }
  for (const entry of diary) {
    if (entry.date < date || !entry.planOverrides?.length) continue;
    const kept = entry.planOverrides.filter(item => !slots.has(item.id));
    if (kept.length !== entry.planOverrides.length) {
      entry.planOverrides = kept;
      changed = true;
    }
  }
  return changed;
}

export function mealPlanMode(modes, date) {
  return modes.filter(item => item.id <= date).sort((a, b) => b.id.localeCompare(a.id))[0]?.mode ?? 'weekly';
}

export function mealsForDate(plan, date, diary, dayType) {
  return plan.filter(slot => dayType === undefined ? !slot.dayType && slot.weekday === weekday(date) :
    Boolean(dayType) && slot.dayType === dayType).flatMap(slot => {
    const version = plannedVersion(slot, date);
    const override = diary?.planOverrides?.find(item => item.id === slot.id);
    const logged = diary?.meals.find(meal => meal.planSlot === slot.id);
    if (override?.removed) return [];
    const meal = override?.meal ?? version?.meal ?? logged;
    return meal ? [{ slot, meal, logged, skipped: !logged && Boolean(override?.skipped),
      order: version?.order ?? 0 }] : [];
  }).sort((a, b) => a.order - b.order);
}

export function setDailyOverride(diary, key, meal) {
  Object.assign(dailyOverride(diary, key), { meal, skipped: false, removed: false });
}

export function removeDailyMeal(diary, key) {
  Object.assign(dailyOverride(diary, key), { removed: true, skipped: false });
}

export function setDailySkip(diary, key, skipped) {
  dailyOverride(diary, key).skipped = skipped;
}

function dailyOverride(diary, key) {
  diary.planOverrides ??= [];
  const existing = diary.planOverrides.find(item => item.id === key);
  if (existing) return existing;
  const item = { id: key, meal: null, skipped: false };
  diary.planOverrides.push(item);
  return item;
}
