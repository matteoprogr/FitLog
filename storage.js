export const initialState = () => ({
  version: 1, workouts: [], routines: [], weights: [], foods: [], favorites: [], mealPlan: [], workoutProgram: [],
  draft: null, timer: null
});

export async function openStorage() {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('fitlog-diary', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('diary');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return {
    read: () => new Promise((resolve, reject) => {
      const request = database.transaction('diary').objectStore('diary').get('state');
      request.onsuccess = () => resolve(request.result ?? initialState());
      request.onerror = () => reject(request.error);
    }),
    write: state => new Promise((resolve, reject) => {
      const transaction = database.transaction('diary', 'readwrite');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore('diary').put(state, 'state');
    })
  };
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = value => typeof value === 'string';
const number = value => Number.isFinite(value) && value >= 0;
const optional = (value, check) => value === null || check(value);
const date = value => string(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const list = (value, check) => Array.isArray(value) && value.every(check) &&
  new Set(value.map(item => item.id)).size === value.length;
const entry = (value, check) => object(value) && string(value.id) && Boolean(value.id) && check(value);
const set = value => entry(value, item =>
  ['load', 'reps', 'seconds', 'distance', 'rpe'].every(key => item[key] === '' || number(item[key])) &&
  (item.done === undefined || typeof item.done === 'boolean'));
const exercise = value => entry(value, item =>
  string(item.name) && string(item.group) && ['load', 'reps', 'time', 'distance'].includes(item.metric) &&
  list(item.sets, set));
const workout = value => entry(value, item =>
  string(item.name) && ['Sala pesi', 'Circuito', 'Cardio', 'Altro'].includes(item.type) &&
  date(item.date) && string(item.note) && number(item.rounds) && number(item.elapsed) &&
  optional(item.started, number) && list(item.exercises, exercise) &&
  (item.circuitEntry === undefined || ['total', 'per-round'].includes(item.circuitEntry)) &&
  (item.programSlot === undefined || string(item.programSlot)));
const food = value => entry(value, item => string(item.name) && optional(item.kcal, number) &&
  ['protein', 'carbs', 'fat'].every(key => optional(item[key], number)));
const meal = value => entry(value, item => string(item.name) && optional(item.manual, number) &&
  list(item.items, food) && (item.note === undefined || string(item.note)) &&
  (item.planSlot === undefined || string(item.planSlot)));
const plannedSlot = value => entry(value, slot => Number.isInteger(slot.weekday) && slot.weekday >= 0 && slot.weekday <= 6 &&
  Array.isArray(slot.versions) && slot.versions.length > 0 &&
  slot.versions.every(version => object(version) && date(version.date) && number(version.order) && optional(version.meal, meal)) &&
  new Set(slot.versions.map(version => version.date)).size === slot.versions.length);
const programSlot = value => entry(value, slot =>
  Number.isInteger(slot.weekday) && slot.weekday >= 0 && slot.weekday <= 6 && string(slot.routineId) && Boolean(slot.routineId));
const diary = value => entry(value, row => date(row.date) && optional(row.manual, number) && list(row.meals, meal) &&
  (row.planOverrides === undefined || list(row.planOverrides, item => entry(item, override =>
    optional(override.meal, meal) && typeof override.skipped === 'boolean'))) &&
  new Set(row.meals.flatMap(item => item.planSlot === undefined ? [] : [item.planSlot])).size ===
    row.meals.filter(item => item.planSlot !== undefined).length);
const timer = value => object(value) && ['watch', 'down', 'interval'].includes(value.mode) &&
  ['duration', 'work', 'rest', 'rounds'].every(key => Number.isInteger(value[key]) && value[key] > 0) &&
  number(value.elapsed) && optional(value.started, number);

export function validateBackup(value) {
  if (!object(value) || value.version !== 1 ||
      !list(value.workouts, workout) || !list(value.routines, workout) ||
      !list(value.weights, item => entry(item, row => date(row.date) && number(row.kg) && row.kg > 0)) ||
      !list(value.foods, diary) || (value.mealPlan !== undefined && !list(value.mealPlan, plannedSlot)) ||
      (value.workoutProgram !== undefined && !list(value.workoutProgram, programSlot)) ||
      !list(value.favorites, meal) || !optional(value.draft, workout) || !optional(value.timer, timer)) {
    throw new Error('Il file non è un backup FitLog valido.');
  }
  return { ...value, mealPlan: value.mealPlan ?? [], workoutProgram: value.workoutProgram ?? [] };
}
