import { PORTION_UNITS } from './shopping-list.js';
import { cardioMuscleProfiles, defaultDesignSettings, isCatalogProfile, muscleGroups } from './workout-design.js';
import { defaultWorkoutPlanning, scoreCriteria } from './workout-planning.js';

export const navigationSections = { oggi: 'Oggi', allenamenti: 'Allenamenti', peso: 'Peso', alimentazione: 'Alimentazione', progressi: 'Progressi', agenda: 'Agenda', dati: 'Dati', info: 'Info' };
export const homeCards = { training: 'Allenamenti salvati', weight: 'Ultima pesata', nutrition: 'Alimentazione di oggi', program: 'Oggi · Allenamento', meals: 'Pasti da confermare', appointments: 'Prossimi appuntamenti', recent: 'Ultimi allenamenti' };
export const defaultCardioCategories = () => [
  { id: 'run', name: 'Corsa', measure: 'pace', archived: false },
  { id: 'walk', name: 'Camminata', measure: 'pace', archived: false },
  { id: 'bike', name: 'Bicicletta', measure: 'speed', archived: false }
];

export function migrateSupersets(workout) {
  const groups = new Map();
  for (const exercise of workout.exercises) {
    const group = exercise.group.trim();
    if (!group || exercise.supersetPartner !== undefined) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(exercise);
  }
  for (const exercises of groups.values()) {
    if (exercises.length === 2) {
      const [first, second] = exercises;
      first.supersetPartner = second.id;
      second.supersetPartner = first.id;
      first.group = second.group = '';
    } else {
      for (const exercise of exercises) exercise.supersetPartner = null;
    }
  }
}

export const initialState = () => ({
  version: 1, workouts: [], routines: [], weights: [], foods: [], favorites: [], mealPlan: [], workoutProgram: [], shoppingChecks: [],
  draft: null, timer: null, mealPlanModes: [], mealDayTypes: [], mealDayAssignments: [], appointments: [],
  backupStatus: { lastExport: null, firstChange: null, lastChange: null, snoozeUntil: null, frequency: 'weekly' },
  cardioCategories: defaultCardioCategories(),
  exerciseCatalog: [],
  designSettings: defaultDesignSettings(),
  workoutPlanning: defaultWorkoutPlanning(),
  interfaceSettings: { hiddenSections: [], hiddenCards: [] }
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
const catalogEntry = value => isCatalogProfile(value) && value.id.startsWith('custom-');
const set = value => entry(value, item =>
  ['load', 'reps', 'seconds', 'distance', 'rpe'].every(key => item[key] === '' || number(item[key])) &&
  (item.intensityReference === undefined || optional(item.intensityReference, reference => number(reference) && reference > 0)) &&
  (item.rir === undefined || item.rir === '' || (number(item.rir) && item.rir <= 10)) &&
  (item.done === undefined || typeof item.done === 'boolean') &&
  (item.circuitRound === undefined || (Number.isSafeInteger(item.circuitRound) && item.circuitRound > 0)));
const designSettings = value => object(value) &&
  optional(value.minRecoveryDays, days => Number.isInteger(days) && days >= 1 && days <= 7) &&
  optional(value.maxSessionMinutes, minutes => Number.isSafeInteger(minutes) && minutes > 0) &&
  object(value.muscles) && Object.entries(value.muscles).every(([key, criteria]) =>
    Object.hasOwn(muscleGroups, key) && object(criteria) && typeof criteria.priority === 'boolean' &&
    optional(criteria.min, number) && optional(criteria.max, number) &&
    (criteria.min === null || criteria.max === null || criteria.max >= criteria.min));
const exercise = value => entry(value, item =>
  string(item.name) && string(item.group) && ['load', 'reps', 'time', 'distance'].includes(item.metric) &&
  (item.maxLoad === undefined || (number(item.maxLoad) && item.maxLoad > 0)) &&
  (item.maxReps === undefined || (Number.isSafeInteger(item.maxReps) && item.maxReps > 0)) &&
  (item.catalogId === undefined || (string(item.catalogId) && Boolean(item.catalogId))) &&
  (item.supersetPartner === undefined || optional(item.supersetPartner, string)) &&
  (item.skipped === undefined || typeof item.skipped === 'boolean') &&
  list(item.sets, set));
const workout = value => entry(value, item =>
  string(item.name) && ['Sala pesi', 'Circuito', 'Cardio', 'Altro'].includes(item.type) &&
  date(item.date) && string(item.note) && number(item.rounds) && number(item.elapsed) &&
  optional(item.started, number) && list(item.exercises, exercise) &&
  (item.workoutProgress === undefined || (Array.isArray(item.workoutProgress) && item.workoutProgress.every(step =>
    object(step) && string(step.exerciseId) && Boolean(step.exerciseId) && optional(step.setId, string) &&
    (step.round === undefined || (Number.isSafeInteger(step.round) && step.round > 0)) &&
    (step.recordedSet === undefined || (step.recordedSet?.id === step.setId && set(step.recordedSet))) &&
    (step.bulk === undefined || typeof step.bulk === 'boolean')))) &&
  (item.selectedWorkoutSet === undefined || (object(item.selectedWorkoutSet) &&
    string(item.selectedWorkoutSet.exerciseId) && string(item.selectedWorkoutSet.setId) &&
    (item.selectedWorkoutSet.round === undefined || (Number.isSafeInteger(item.selectedWorkoutSet.round) && item.selectedWorkoutSet.round > 0)))) &&
  (item.completedCircuitRounds === undefined || (Number.isSafeInteger(item.completedCircuitRounds) && item.completedCircuitRounds >= 0)) &&
  item.exercises.every(row => row.supersetPartner == null || item.exercises.some(partner =>
    partner !== row && partner.id === row.supersetPartner && partner.supersetPartner === row.id)) &&
  (item.circuitEntry === undefined || ['total', 'per-round'].includes(item.circuitEntry)) &&
  (item.gps === undefined || (object(item.gps) && ['meters', 'seconds', 'splitSeconds'].every(key => number(item.gps[key])) &&
    Array.isArray(item.gps.splits) && item.gps.splits.every(number) && typeof item.gps.partial === 'boolean' &&
    (item.gps.categoryId === undefined || string(item.gps.categoryId)) &&
    (item.gps.peakSpeed === undefined || number(item.gps.peakSpeed)) &&
    (item.gps.ascent === undefined || number(item.gps.ascent)) &&
    (item.gps.descent === undefined || number(item.gps.descent)) &&
    (item.gps.elevationProfile === undefined || (Array.isArray(item.gps.elevationProfile) &&
      item.gps.elevationProfile.every((point, index, profile) => object(point) && number(point.meters) &&
        point.meters <= item.gps.meters && (!index || point.meters >= profile[index - 1].meters) &&
        Number.isFinite(point.altitude) && point.altitude >= -15000 && point.altitude <= 100000 &&
        (point.start === undefined || typeof point.start === 'boolean')))) &&
    (item.gps.recordPolicy === undefined || ['pending', 'include', 'exclude'].includes(item.gps.recordPolicy)))) &&
  (item.programSlot === undefined || string(item.programSlot)) &&
  (item.routineId === undefined || (string(item.routineId) && Boolean(item.routineId))));
const snapshot = value => object(value) && workout(value.workout) && list(value.profiles, isCatalogProfile);
const within = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const planning = value => object(value) &&
  list(value.targets, row => entry(row, target => string(target.routineId) && string(target.exerciseId) &&
    Number.isSafeInteger(target.min) && Number.isSafeInteger(target.max) && target.min > 0 && target.max >= target.min &&
    number(target.increment) && target.increment >= .01 && optional(target.minRir, rir => number(rir) && rir <= 10))) &&
  new Set(value.targets.map(row => JSON.stringify([row.routineId, row.exerciseId]))).size === value.targets.length &&
  list(value.versions, row => entry(row, version => string(version.name) && Boolean(version.name.trim()) &&
    date(version.date) && snapshot(version.snapshot))) &&
  object(value.weights) && Object.keys(scoreCriteria).every(key => within(value.weights[key], 0, 10));
const food = value => entry(value, item => string(item.name) && optional(item.kcal, number) &&
  ['protein', 'carbs', 'fat'].every(key => optional(item[key], number)) &&
  ((item.quantity === undefined && item.unit === undefined) ||
    (item.quantity === null && item.unit === null) ||
    (number(item.quantity) && PORTION_UNITS.includes(item.unit))));
const meal = value => entry(value, item => string(item.name) && optional(item.manual, number) &&
  list(item.items, food) && (item.note === undefined || string(item.note)) &&
  (item.planSlot === undefined || string(item.planSlot)));
const plannedSlot = value => entry(value, slot => Number.isInteger(slot.weekday) && slot.weekday >= 0 && slot.weekday <= 6 &&
  (slot.dayType === undefined || (string(slot.dayType) && Boolean(slot.dayType))) &&
  Array.isArray(slot.versions) && slot.versions.length > 0 &&
  slot.versions.every(version => object(version) && date(version.date) && number(version.order) && optional(version.meal, meal)) &&
  new Set(slot.versions.map(version => version.date)).size === slot.versions.length);
const programSlot = value => entry(value, slot =>
  Number.isInteger(slot.weekday) && slot.weekday >= 0 && slot.weekday <= 6 && string(slot.routineId) && Boolean(slot.routineId));
const diary = value => entry(value, row => date(row.date) && optional(row.manual, number) && list(row.meals, meal) &&
  (row.planOverrides === undefined || list(row.planOverrides, item => entry(item, override =>
    optional(override.meal, meal) && typeof override.skipped === 'boolean' &&
    (override.removed === undefined || typeof override.removed === 'boolean')))) &&
  new Set(row.meals.flatMap(item => item.planSlot === undefined ? [] : [item.planSlot])).size ===
    row.meals.filter(item => item.planSlot !== undefined).length);
const timer = value => object(value) && ['watch', 'down', 'interval'].includes(value.mode) &&
  ['duration', 'work', 'rest', 'rounds'].every(key => Number.isInteger(value[key]) && value[key] > 0) &&
  number(value.elapsed) && optional(value.started, number) &&
  (value.recovery === undefined || (object(value.recovery) &&
    string(value.recovery.workoutId) && string(value.recovery.exerciseId)));
const shoppingQuantity = item => string(item.name) && Boolean(item.name.trim()) && number(item.quantity) &&
  item.quantity > 0 && PORTION_UNITS.includes(item.unit);
const shoppingWeek = row => entry(row, week =>
  date(week.id) && Array.isArray(week.items) && week.items.every(string) &&
  (week.discarded === undefined || (Array.isArray(week.discarded) && week.discarded.every(string))) &&
  (week.clearedResolutions === undefined || (Array.isArray(week.clearedResolutions) && week.clearedResolutions.every(string))) &&
  (week.manualItems === undefined || list(week.manualItems, item => entry(item, row =>
    shoppingQuantity(row) && (row.recurring === undefined || typeof row.recurring === 'boolean') &&
    (row.untilWeek === undefined || (row.recurring === true && date(row.untilWeek) && row.untilWeek > week.id))))) &&
  (week.resolutions === undefined || list(week.resolutions, value => entry(value, item =>
    string(item.original) && shoppingQuantity(item)))));

export function validateBackup(value) {
  if (!object(value) || value.version !== 1 ||
      !list(value.workouts, workout) || !list(value.routines, workout) ||
      !list(value.weights, item => entry(item, row => date(row.date) && number(row.kg) && row.kg > 0)) ||
      (value.exerciseCatalog !== undefined && !list(value.exerciseCatalog, catalogEntry)) ||
      (value.designSettings !== undefined && !designSettings(value.designSettings)) ||
      (value.workoutPlanning !== undefined && !planning(value.workoutPlanning)) ||
      !list(value.foods, diary) || (value.mealPlan !== undefined && !list(value.mealPlan, plannedSlot)) ||
      (value.workoutProgram !== undefined && !list(value.workoutProgram, programSlot)) ||
      (value.shoppingChecks !== undefined && !list(value.shoppingChecks, shoppingWeek)) ||
      (value.mealPlanModes !== undefined && !list(value.mealPlanModes, item => entry(item, row => date(row.id) && ['weekly', 'custom'].includes(row.mode)))) ||
      (value.mealDayTypes !== undefined && !list(value.mealDayTypes, item => entry(item, row => string(row.name) && Boolean(row.name.trim())))) ||
      (value.mealDayAssignments !== undefined && !list(value.mealDayAssignments, item => entry(item, row => date(row.id) && string(row.dayType)))) ||
      (value.cardioCategories !== undefined && !list(value.cardioCategories, item => entry(item, row =>
        string(row.name) && Boolean(row.name.trim()) && ['pace', 'speed'].includes(row.measure) && typeof row.archived === 'boolean' &&
        (row.muscleProfile === undefined || row.muscleProfile === '' || Object.hasOwn(cardioMuscleProfiles, row.muscleProfile))))) ||
      (value.appointments !== undefined && !list(value.appointments, item => entry(item, row =>
        string(row.title) && Boolean(row.title.trim()) && date(row.date) && string(row.time) && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.time) &&
        string(row.place) && string(row.note) &&
        (row.reminder === undefined || ['off', 'day', 'week'].includes(row.reminder)) &&
        (row.reminderSeen === undefined || typeof row.reminderSeen === 'boolean')))) ||
      (value.interfaceSettings !== undefined && (!object(value.interfaceSettings) ||
        !Array.isArray(value.interfaceSettings.hiddenSections) || !value.interfaceSettings.hiddenSections.every(key => string(key) && Object.hasOwn(navigationSections, key)) ||
        !Array.isArray(value.interfaceSettings.hiddenCards) || !value.interfaceSettings.hiddenCards.every(key => string(key) && Object.hasOwn(homeCards, key)))) ||
      (value.backupStatus !== undefined && (!object(value.backupStatus) ||
        !['lastExport', 'firstChange', 'lastChange', 'snoozeUntil'].every(key => optional(value.backupStatus[key], number)) ||
        (value.backupStatus.frequency !== undefined && !['weekly', 'monthly', 'off'].includes(value.backupStatus.frequency)))) ||
      !list(value.favorites, meal) || !optional(value.draft, workout) || !optional(value.timer, timer)) {
    throw new Error('Il file non è un backup FitLog valido.');
  }
  const defaults = initialState();
  for (const workout of [...value.workouts, ...value.routines, value.draft]) {
    if (workout) migrateSupersets(workout);
  }
  return { ...defaults, ...value, mealPlan: value.mealPlan ?? [], workoutProgram: value.workoutProgram ?? [],
    shoppingChecks: value.shoppingChecks ?? [], backupStatus: { ...defaults.backupStatus, ...value.backupStatus } };
}
