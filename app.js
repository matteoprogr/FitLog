import { defaultCardioCategories, homeCards, initialState, migrateSupersets, navigationSections, openStorage, validateBackup } from './storage.js';
import { clock, elapsed, setupTimer } from './timer.js';
import { clearMealPlanFrom, mealPlanMode, mealsForDate, plannedVersion, removeDailyMeal, setDailyOverride, setDailySkip, setPlannedVersion, setRecurringMeal, weekday } from './meal-plan.js';
import { DAYS, SET_KINDS, WORKOUT_TYPES, customMealPlanExample, importFormats, makeRoutineExport, parseImport, workoutProgramExample } from './imports.js';
import { PORTION_UNITS, editableFoodPortion, manualItemsForWeek, shoppingResolutionsForWeek, shoppingRows } from './shopping-list.js';
import { shoppingCategories, shoppingCategory } from './shopping-categories.js';
import { analyzeWorkoutDesign, analyzeWorkoutWeek, cardioMuscleProfiles, catalogSearchKey, exerciseReference, muscleGroups, performedMuscles, plannedEffort, stockExercises, suggestedCatalogProfiles, validateWorkoutDesign } from './workout-design.js';
import { compareWorkoutExercises, progressionReview, scoreCriteria, scoreWorkoutWeek } from './workout-planning.js';

const $ = selector => document.querySelector(selector);
const view = $('#view');
const fmt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const pretty = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium' });
const id = () => crypto.randomUUID();
const day = (date = new Date()) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
const parseDay = value => new Date(`${value}T12:00:00`);
const dateLabel = value => pretty.format(parseDay(value));
const nextDate = (date, offset) => {
  const value = parseDay(date);
  value.setDate(value.getDate() + offset);
  return day(value);
};
const dateRangeLabel = (start, end) => start === end ? dateLabel(start) : `${dateLabel(start)} – ${dateLabel(end)}`;
const inRange = (date, range) => date >= range.start && date <= range.end;
const periodChoices = { week: 'Settimana', month: 'Mese', year: 'Anno', custom: 'Personalizzato' };
const calendarRange = (mode, today = day()) => {
  const date = parseDay(today);
  if (mode === 'week') {
    const start = nextDate(today, -(date.getDay() + 6) % 7);
    return { start, end: nextDate(start, 6), days: 7 };
  }
  if (mode === 'month') {
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return { start: `${today.slice(0, 7)}-01`, end: day(last), days: 30 };
  }
  return { start: `${today.slice(0, 4)}-01-01`, end: `${today.slice(0, 4)}-12-31`, days: 365 };
};
const customRange = () => ({ start: nextDate(day(), -6), end: day(), days: 7 });

function averageWeight(points, range) {
  const average = [];
  let first = 0;
  let total = 0;
  for (const [index, point] of points.entries()) {
    if (point.date > range.end) break;
    total += point.value;
    const start = nextDate(point.date, 1 - range.days);
    while (points[first].date < start) total -= points[first++].value;
    const count = index - first + 1;
    if (point.date >= range.start && count >= 2) average.push({ date: point.date, value: total / count });
  }
  return average;
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const clean = value => value.trim();
const number = value => value === '' || value === null ? null : Number(value);
const byNewest = (a, b) => b.date.localeCompare(a.date);
const types = WORKOUT_TYPES;
const metrics = { load: 'Carico e ripetizioni', reps: 'Ripetizioni', time: 'Tempo', distance: 'Distanza' };
const options = (values, selected) => Object.entries(values).map(([key, label]) =>
  `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
const choices = values => Object.fromEntries(values.map(value => [value, value]));
const button = (label, action, key = '', style = 'secondary') =>
  `<button type="button" class="${style}" data-action="${action}" data-key="${esc(key)}">${label}</button>`;
const actionMenu = (label, ...actions) =>
  `<details class="action-menu"><summary aria-label="${esc('Azioni ' + label)}"><span aria-hidden="true">···</span></summary>
    <div class="menu-actions">${actions.join('')}</div></details>`;
const link = (label, page, style = '') => `<a class="button ${style}" href="#${page}">${label}</a>`;
const intro = (title, description = '') =>
  `<header class="intro"><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</header>`;
const empty = text => `<p class="muted">${text}</p>`;
const field = (label, name, value = '', attributes = '') =>
  `<label>${label}<input name="${name}" value="${esc(value)}" ${attributes}></label>`;
const numeric = (label, name, value, min = 0, step = 'any', max = '', placeholder = '') =>
  field(label, name, value, `type="number" inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${min}" step="${step}" ${max === '' ? '' : `max="${max}"`}
    ${placeholder ? `placeholder="${esc(placeholder)}"` : ''}`);
const required = html => html.replace('<input ', '<input required ');
const foodLabel = item => item.quantity == null ? item.name : `${item.name} · ${fmt.format(item.quantity)} ${item.unit}`;
const portionFields = (item, suffix = '') =>
  `${numeric('Quantità', 'quantity' + suffix, item?.quantity)}
  <label>Unità <select name="unit${suffix}">${options({ '': 'Scegli unità', ...choices(PORTION_UNITS) }, item?.unit ?? '')}</select></label>`;
function readPortion(fields, suffix = '', previous) {
  const quantity = number(fields.get('quantity' + suffix));
  const unit = fields.get('unit' + suffix) || null;
  return quantity === null && unit === null && previous?.quantity === undefined ? {} : { quantity, unit };
}
const incompletePortion = item => (item.quantity == null) !== (item.unit == null);
const foodNutrients = { kcal: 'kcal', protein: 'g proteine', carbs: 'g carboidrati', fat: 'g grassi' };
const foodSearchFields = ['name', 'quantity', 'unit', ...Object.keys(foodNutrients)];
const foodSearch = (suffix = '') => `<details class="food-search" data-food-search="${suffix}">
  <summary>Usa un alimento già registrato</summary>
  <label>Cerca per nome <input type="search" data-food-query autocomplete="off"></label>
  <div class="food-search-results" data-food-results aria-live="polite"></div>
</details>`;
const betterRecord = (record, best) => !best || record.value > best.value ||
  (record.value === best.value && record.repetitions > best.repetitions);
const baseSet = () => ({ id: id(), load: '', reps: '', seconds: '', distance: '', rpe: '', kind: 'Normale' });
const baseWorkout = () => ({
  id: id(), date: day(), name: '', type: types[0], note: '', rounds: 0,
  elapsed: 0, started: null, exercises: [], circuitEntry: 'total'
});
const baseMeal = (name = '') => ({ id: id(), name, manual: null, items: [] });
const measureFields = { load: ['reps'], reps: ['reps'], time: ['seconds'], distance: ['distance', 'seconds'] };
const completed = exercise => exercise.sets.filter(set => set.done !== false && measureFields[exercise.metric].some(key => set[key] !== ''));
const roundMultiplier = workout => workout.type === 'Circuito' && workout.circuitEntry === 'per-round' ? workout.rounds : 1;
const sumSets = (workout, measure) => roundMultiplier(workout) * workout.exercises.reduce((total, exercise) =>
  total + completed(exercise).reduce((sum, set) => sum + measure(set, exercise.metric), 0), 0);
const volume = workout => sumSets(workout, (set, metric) => metric === 'load' ? Number(set.load) * Number(set.reps) : 0);
const bodyReps = workout => sumSets(workout, (set, metric) =>
  metric === 'reps' || (metric === 'load' && Number(set.load) === 0) ? Number(set.reps) : 0);
const exerciseTime = workout => sumSets(workout, (set, metric) =>
  ['time', 'distance'].includes(metric) ? Number(set.seconds) : 0);
const distance = workout => sumSets(workout, (set, metric) => metric === 'distance' ? Number(set.distance) : 0);
const duration = workout => clock(workout.elapsed);
const mealTotal = meal => meal.manual ?? meal.items.reduce((sum, item) => sum + item.kcal, 0);
const hasMealCalories = meal => meal.manual !== null || meal.items.some(item => item.kcal !== null);
const hasCompleteMealCalories = meal => meal.manual !== null ||
  (meal.items.length > 0 && meal.items.every(item => item.kcal !== null));
const mealCalories = meal => !hasMealCalories(meal) ? 'Calorie da inserire' :
  `${fmt.format(mealTotal(meal))} kcal${hasCompleteMealCalories(meal) ? '' : ' note'}`;
const foodTotal = entry => entry.manual ?? entry.meals.reduce((sum, meal) => sum + mealTotal(meal), 0);
const totalLabel = (manual, detailed) => manual === null ? '' :
  manual >= detailed ? `${fmt.format(manual - detailed)} kcal ancora da dettagliare` :
    `Il dettaglio supera il totale dichiarato di ${fmt.format(detailed - manual)} kcal`;

let storage;
let state = initialState();
let ready = false;
let notification;
let writes = Promise.resolve();
let writable = true;
let routine;
let workoutEditor = '';
let sessionPreview = null;
let programDate = day();
let progressionRoutineId = '';
let assignNewRoutine = false;
let weightEdit = '';
let nutritionDate = day();
let nutritionTab = 'diary';
let shoppingDate = null;
const shoppingGroupState = new Map();
let shoppingEditor = null;
let planDay = null;
let planType = '';
let appointmentEdit = '';
const expandedExercises = new Set();
const visibleSupersets = new WeakMap();
let supersetEditor = null;
const visibleRpe = new WeakMap();
const expandedHistories = new Set();
const android = window.FitLogAndroid;
let cardioSaving = false;
let cardioActivity = 'run';
let cardioManager = false;
let cardioCategoryEdit = '';
const cardioState = () => android ? JSON.parse(android.gpsState()) : {};
const apkLink = '<a class="button" href="./downloads/FitLog.apk" download>Scarica APK Android</a>';
let planEditor = null;
let mealEdit = '';
let foodEdit = '';
let progress = { type: '', period: 'session', metric: 'duration', exercise: '', cardio: '', exerciseCardio: 'distance', muscleMetric: 'total', muscleType: '' };
const graphFilters = {
  weight: { mode: 'month', custom: customRange() },
  macros: { mode: 'month', custom: customRange() },
  training: { mode: 'month', custom: customRange() }
};
let showWeightAverage = false;
let showWeightCalories = false;
let showCalorieAverage = false;
const historyPages = { workout: 0, weight: 0 };
const chartData = new Map();
let historyType = '';
let timer;
let fileImport = null;
let installPrompt;
let installRequested = false;
let installedHere = false;
const standalone = window.matchMedia('(display-mode: standalone)');
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const graphRange = filter => filter.mode === 'custom' ? filter.custom : calendarRange(filter.mode);

function periodControls(key) {
  const filter = graphFilters[key];
  const { start, end } = graphRange(filter);
  return `<div class="stack period-controls">
    <label>Periodo <select data-graph-period="${key}">${options(periodChoices, filter.mode)}</select></label>
    ${filter.mode === 'custom' ? `<form class="fields" data-graph-range="${key}">
      ${required(field('Data iniziale', 'start', start, 'type="date"'))}
      ${required(field('Data finale', 'end', end, 'type="date"'))}
      <button type="submit">Applica</button></form>` : ''}
    <small>Periodo mostrato · ${dateRangeLabel(start, end)}</small>
  </div>`;
}

function paginate(length, requested, buttonAttribute, label) {
  const size = 10;
  const count = Math.ceil(length / size);
  const index = Math.max(0, Math.min(requested, count - 1));
  const pageButton = (direction, name, icon, disabled) =>
    `<button type="button" class="secondary" ${buttonAttribute} data-step="${direction}" data-index="${index + direction}"
      aria-label="${name}" ${disabled ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg></button>`;
  const controls = count > 1 ?
    `<div class="pagination" role="group" aria-label="${label}">
      ${pageButton(-1, 'Pagina precedente', 'm15 6-6 6 6 6', index === 0)}
      <span role="status">Pagina ${index + 1} di ${count}</span>
      ${pageButton(1, 'Pagina successiva', 'm9 6 6 6-6 6', index === count - 1)}</div>` : '';
  return { index, start: index * size, end: (index + 1) * size, controls };
}

function historyList(rows, key, markup, emptyMessage) {
  const { index, start, end, controls } = paginate(rows.length, historyPages[key], `data-history="${key}"`, 'Pagine dello storico');
  historyPages[key] = index;
  return rows.length ? rows.slice(start, end).map(markup).join('') + controls : empty(emptyMessage);
}

function historyHeading(title, key, count) {
  const expanded = expandedHistories.has(key);
  return `<h2 class="history-heading"><button class="disclosure-toggle" type="button" data-action="toggle-history" data-key="${key}" aria-expanded="${expanded}">${title} (${count})</button></h2>`;
}

const cardioCategoryFor = (gps, name) => state.cardioCategories.find(row => row.id ===
  (gps.categoryId ?? defaultCardioCategories().find(category => category.name === name)?.id));
const cardioEligible = gps => gps.recordPolicy === 'include' || (!gps.partial && gps.recordPolicy !== 'exclude');
const cardioCategoryOptions = (current = '', includeArchived = false) => Object.fromEntries(state.cardioCategories
  .filter(row => includeArchived || !row.archived || row.id === current)
  .map(row => [row.id, row.name + (row.archived ? ' (archiviata)' : '')]));
const cardioMeasures = { pace: 'Passo (min/km)', speed: 'Velocità (km/h)' };
const cardioRecordChoices = { include: 'Includi nei record', exclude: 'Escludi dai record' };
const cardioMuscleProfile = category => category && (Object.hasOwn(cardioMuscleProfiles, category.id) ?
  cardioMuscleProfiles[category.id] : cardioMuscleProfiles[category.muscleProfile]);

function cardioMuscleDetails(gps, name) {
  const profile = cardioMuscleProfile(cardioCategoryFor(gps, name));
  if (!profile) return '';
  return `<h3>Muscoli coinvolti</h3><dl class="cardio-stats">
    <div><dt>Principali</dt><dd>${profile.primary.map(key => muscleGroups[key]).join(', ')}</dd></div>
    <div><dt>Di supporto</dt><dd>${profile.support.map(key => muscleGroups[key]).join(', ')}</dd></div>
  </dl><small>Profilo orientativo dell’attività cardio.</small>`;
}

function cardioCategoriesCard() {
  const edited = state.cardioCategories.find(row => row.id === cardioCategoryEdit);
  return `<section class="card" id="cardio-categories"><div class="row"><h2>Categorie cardio</h2>${button('Chiudi', 'close-cardio-categories')}</div>
    ${state.cardioCategories.map(row => `<div class="entry card-menu-heading"><span><strong>${esc(row.name)}</strong> · ${cardioMeasures[row.measure]}${row.archived ? ' · Archiviata' : ''}
      ${cardioMuscleProfile(row) ? `<br><small>Profilo muscolare · ${cardioMuscleProfile(row).name}</small>` : ''}</span>
      ${actionMenu(row.name, button('Modifica', 'edit-cardio-category', row.id),
        button(row.archived ? 'Riattiva' : 'Archivia', 'toggle-cardio-category', row.id))}</div>`).join('')}
    <form class="stack" id="cardio-category-form"><h3>${edited ? 'Modifica categoria' : 'Nuova categoria cardio'}</h3>
      ${required(field('Nome', 'name', edited?.name ?? '', 'maxlength="50"'))}
      <label>Misura preferita <select name="measure">${options(cardioMeasures, edited?.measure ?? 'pace')}</select></label>
      ${edited && Object.hasOwn(cardioMuscleProfiles, edited.id) ? '' :
        `<label>Profilo muscolare <select name="muscleProfile">${options({ '': 'Nessun profilo',
          ...Object.fromEntries(Object.entries(cardioMuscleProfiles).map(([key, profile]) => [key, profile.name])) }, edited?.muscleProfile ?? '')}</select></label>`}
      <div class="actions"><button type="submit">Salva categoria</button>${edited ? button('Annulla', 'edit-cardio-category') : ''}</div>
    </form></section>`;
}

const gpsPace = seconds => Number.isFinite(seconds) && seconds > 0 ? `${clock(Math.round(seconds))} min/km` : '—';
const fastestGpsKm = gps => gps.splits.reduce((best, seconds) => seconds > 0 ? Math.min(best, seconds) : best, Infinity);

function cardioHistorySummary(gps) {
  const km = gps.meters / 1000;
  const elevation = [['ascent', '↑', 'Salita'], ['descent', '↓', 'Discesa']]
    .filter(([key]) => Number.isFinite(gps[key]))
    .map(([key, arrow, label], index) => {
      const meters = fmt.format(Math.round(gps[key]));
      return `<span class="cardio-elevation-value">${index ? '<span aria-hidden="true">· </span>' : ''}<span aria-label="${label} ${meters} metri">${arrow} ${meters} m</span></span>`;
    }).join(' ');
  const stats = [
    ['Distanza', `${fmt.format(km)} km`],
    ['Dislivello', elevation || '—'],
    ['Km più veloce', gpsPace(fastestGpsKm(gps))],
    ['Passo medio', gpsPace(gps.seconds / km)]
  ];
  return `<div class="cardio-stats">${stats.map(([label, value]) => `<div><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>`;
}

function cardioStats(gps) {
  const km = gps.meters / 1000;
  const pace = gpsPace(gps.seconds / km);
  const speed = gps.seconds > 0 ? `${fmt.format(km * 3600 / gps.seconds)} km/h` : '—';
  const current = gps.status === 'running' ? `<div><small>Velocità attuale</small><strong>${fmt.format(gps.speed || 0)} km/h</strong></div><div><small>Passo attuale</small><strong>${gps.speed > 0 ? clock(Math.round(3600 / gps.speed)) + ' min/km' : '—'}</strong></div>` : '';
  const bestSeconds = fastestGpsKm(gps);
  const best = Number.isFinite(bestSeconds) ? `<div class="cardio-best"><span>Chilometro più veloce:</span><strong>${clock(Math.round(bestSeconds))} min/km</strong><strong>${fmt.format(3600 / bestSeconds)} km/h</strong></div>` : '';
  const completeSplits = gps.splits.filter(seconds => seconds > 0);
  const variation = completeSplits.length > 1 ? `<p><small>Scarto tra il km più rapido e quello più lento · ${clock(Math.round(completeSplits.reduce((max, seconds) => Math.max(max, seconds), 0) - bestSeconds))}</small></p>` : '';
  const peak = gps.peakSpeed > 0 ? `<div><small>Velocità di punta</small><strong>${fmt.format(gps.peakSpeed)} km/h</strong></div>` : '';
  const elevation = [['ascent', 'Dislivello positivo'], ['descent', 'Dislivello negativo']]
    .map(([key, label]) => Number.isFinite(gps[key]) ? `<div><small>${label}</small><strong>${fmt.format(Math.round(gps[key]))} m</strong></div>` : '').join('');
  return `<div class="cardio-stats"><div><small>Distanza</small><strong>${fmt.format(km)} km</strong></div><div><small>Tempo attivo</small><strong>${clock(Math.floor(gps.seconds))}</strong></div><div><small>Passo medio</small><strong>${pace}</strong></div><div><small>Velocità media</small><strong>${speed}</strong></div>${peak}${elevation}${current}</div>${elevation || ['running', 'paused'].includes(gps.status) ? '' : empty('Dislivello non disponibile.')}${best}${variation}${gps.partial ? '<p class="muted">Rilevazione parziale: il segnale GPS è stato interrotto o impreciso.</p>' : ''}`;
}

function elevationProfile(gps) {
  const profile = gps.elevationProfile;
  if (!profile || profile.length < 2 || profile.every(point => point.start)) return '';
  let low = Infinity;
  let high = -Infinity;
  for (const point of profile) {
    low = Math.min(low, point.altitude);
    high = Math.max(high, point.altitude);
  }
  const step = Math.max(5, Math.ceil((high - low) / 20) * 5);
  const base = Math.floor(low / step) * step;
  const top = Math.max(base + step, Math.ceil(high / step) * step);
  const axis = Array.from({ length: Math.round((top - base) / step) + 1 }, (_, index) => {
    const altitude = base + index * step;
    return { altitude, label: fmt.format(altitude) };
  });
  const left = 20 + Math.max(...axis.map(({ label }) => label.length)) * 20;
  const right = 610;
  const distance = Math.max(1, gps.meters, profile.at(-1).meters);
  const wholeKm = Math.floor(distance / 1000);
  const kmStep = Math.max(1, Math.ceil(wholeKm / 6));
  const x = meters => left + (right - left) * meters / distance;
  const y = altitude => 280 - 235 * (altitude - base) / (top - base);
  const path = profile.map(({ meters, altitude, start }, index) => `${index && !start ? 'L' : 'M'}${x(meters)} ${y(altitude)}`).join(' ');
  const stride = Math.ceil(profile.length / 30);
  return `<details class="elevation-profile"><summary>Profilo altimetrico</summary>
    <p class="muted">Quota GPS stimata lungo il percorso. Tocca un punto per leggere distanza e quota.</p>
    <div class="chart-frame cardio-chart-panel"><svg class="chart" viewBox="0 0 640 320" role="group" aria-label="Profilo altimetrico, quota in metri e distanza in chilometri">
      ${axis.map(({ altitude, label }) => `<line x1="${left}" x2="${right}" y1="${y(altitude)}" y2="${y(altitude)}" stroke="#dce5da"/><text class="chart-axis" x="${left - 8}" y="${y(altitude)}" text-anchor="end" dominant-baseline="middle">${label}</text>`).join('')}
      ${Array.from({ length: Math.floor(wholeKm / kmStep) + 1 }, (_, index) => {
        const km = index * kmStep;
        const tickX = x(km * 1000);
        return `<text class="chart-axis" x="${tickX}" y="308" text-anchor="${tickX > right - 24 ? 'end' : 'middle'}">${km}</text>`;
      }).join('')}
      <path d="${path}" fill="none" stroke="#245c4e" stroke-width="3" stroke-linejoin="round"/>
      ${profile.filter((_, index) => index % stride === 0 || index === profile.length - 1).map(({ meters, altitude }) => {
        const label = esc(`${fmt.format(meters / 1000)} km · ${fmt.format(Math.round(altitude))} m`);
        return `<g class="chart-point" tabindex="0" role="button" aria-expanded="false" aria-label="${label}" data-point="${label}">
          <circle class="point-hit" cx="${x(meters)}" cy="${y(altitude)}" r="15" fill="transparent"/>
          <circle class="point-dot" cx="${x(meters)}" cy="${y(altitude)}" r="5" fill="#245c4e"/><title>${label}</title></g>`;
      }).join('')}
    </svg><div class="point-label" role="status" hidden></div></div></details>`;
}

function splitChart(splits, mode, measure) {
  const speed = measure === 'speed';
  const unit = speed ? 'km/h' : 'min/km';
  const valueLabel = value => speed ? fmt.format(value) : clock(Math.round(value * 60));
  const values = splits.map(({ km, seconds }) => seconds > 0 ? speed ? km * 3600 / seconds : seconds / km / 60 : null);
  const max = values.reduce((limit, value) => Math.max(limit, value ?? 0), 0);
  if (!max) return empty('Nessun intertempo con durata disponibile.');
  const step = 510 / splits.length;
  const x = index => 100 + step * (index + .5);
  const y = value => 280 - value / max * 235;
  const width = Math.min(step * .72, 44);
  const ticks = Array.from({ length: 5 }, (_, index) => max * index / 4);
  return `<div class="chart-frame split-chart${mode === 'bars' ? ' cardio-chart-panel' : ''}"><svg class="chart" viewBox="0 0 640 320" role="group" aria-label="Intertempi in ${unit}">
    ${ticks.map(value => `<line x1="100" x2="610" y1="${y(value)}" y2="${y(value)}" stroke="#dce5da"/><text class="chart-axis" x="92" y="${y(value)}" text-anchor="end" dominant-baseline="middle">${valueLabel(value)}</text>`).join('')}
    ${mode === 'line' ? `<path d="${values.map((value, i) => value === null ? '' : `${i && values[i - 1] !== null ? 'L' : 'M'}${x(i)} ${y(value)}`).join(' ')}" fill="none" stroke="#245c4e" stroke-width="3"/>` : ''}
    ${splits.map(({ label, km, seconds, fastest, partial }, i) => {
      const value = values[i];
      const description = esc(`${label} · ${fmt.format(km)} km · ${clock(Math.round(seconds))}${value === null ? '' : ` · ${clock(Math.round(seconds / km))} min/km · ${fmt.format(km * 3600 / seconds)} km/h`}${fastest ? ' · Intertempo più veloce' : ''}`);
      const color = partial ? '#76512d' : fastest ? '#a34a24' : '#245c4e';
      return `${i % Math.ceil(splits.length / 6) === 0 || partial ? `<text class="chart-axis" x="${x(i)}" y="308" text-anchor="middle">${partial ? 'Parz.' : i + 1}</text>` : ''}
        ${value === null ? '' : `<g class="chart-point" tabindex="0" role="button" aria-expanded="false" aria-label="${description}" data-point="${description}">
        ${mode === 'line' ? `<circle class="point-hit" cx="${x(i)}" cy="${y(value)}" r="15" fill="transparent"/><circle class="point-dot" cx="${x(i)}" cy="${y(value)}" r="5" fill="${color}"/>` :
        `<rect class="point-dot split-bar${fastest ? ' split-bar-fastest' : partial ? ' split-bar-partial' : ''}" x="${x(i) - width / 2}" y="${y(value)}" width="${width}" height="${280 - y(value)}" rx="${Math.min(8, width / 2)}"/>`}<title>${description}</title></g>`}`;
    }).join('')}</svg><div class="point-label" role="status" hidden></div></div>`;
}

function cardioSplits(gps, activity) {
  const fastest = gps.splits.reduce((best, seconds, i) => seconds > 0 && (best < 0 || seconds < gps.splits[best]) ? i : best, -1);
  const splits = gps.splits.map((seconds, i) => ({ label: `Km ${i + 1}`, km: 1, seconds, fastest: i === fastest }));
  const remainder = gps.meters / 1000 - gps.splits.length;
  if (remainder > .001) splits.push({ label: `Ultimi ${fmt.format(remainder)} km`, km: remainder, seconds: Math.max(0, gps.seconds - gps.splitSeconds), partial: true });
  if (!splits.length) return '';
  const measure = cardioCategoryFor(gps, activity)?.measure ?? 'pace';
  return `<details data-split-chart="${esc(JSON.stringify(splits))}"><summary>Tempi per chilometro</summary>
    <div class="fields"><label>Grafico <select data-split-mode>${options({ bars: 'Barre', line: 'Linea' }, 'bars')}</select></label>
      <label>Misura <select data-split-measure>${options({ pace: 'Passo', speed: 'Velocità' }, measure)}</select></label></div>
    <div data-split-output>${splitChart(splits, 'bars', measure)}</div>
    <ul class="chart-values">${splits.map(({ label, seconds }) => `<li>${esc(label)} <strong>${clock(Math.round(seconds))}</strong></li>`).join('')}</ul></details>`;
}

function cardioCard(gps = cardioState(), open = $('#cardio-card')?.open) {
  const status = gps.status || 'idle';
  const statusLabel = { running: 'In registrazione', paused: 'In pausa', finished: 'Da salvare' }[status];
  const choices = cardioCategoryOptions();
  const content = !android ? `<p>Traccia le attività all’aperto con l’app Android.</p>${apkLink}` :
    status === 'idle' ? Object.keys(choices).length ?
      `<div class="cardio-start"><label>Attività <select id="cardio-activity">${options(choices, cardioActivity)}</select></label>${button('Avvia GPS', 'gps-start', '', '')}</div>` :
      empty('Crea o riattiva una categoria cardio per iniziare.') :
    `<p id="cardio-signal" role="status">${esc(gps.signal)}</p><div id="cardio-live">${cardioStats(gps)}</div>${status === 'finished' ? cardioSplits(gps, gps.activity) : ''}
    ${status === 'finished' && gps.partial ? `<label>Sessione parziale nei record <select id="gps-record-policy">${options({ '': 'Scegli un’opzione', ...cardioRecordChoices }, '')}</select></label>` : ''}
    <div class="actions">${status === 'running' ? button('Pausa', 'gps-pause') : status === 'paused' ? button('Riprendi', 'gps-resume', '', '') : ''}${status === 'finished' ? button('Salva allenamento', 'gps-save', '', '') + button('Scarta', 'gps-clear', '', 'danger') : button('Termina', 'gps-finish', '', '')}</div>`;
  return `<details class="card" id="cardio-card" data-status="${esc(status)}" ${(open ?? status !== 'idle') ? 'open' : ''}>
    <summary class="card-disclosure-title">Cardio GPS${statusLabel ? ` <small>· ${esc(gps.activity)} · ${statusLabel}</small>` : ''}</summary>${content}
    <div class="card-menu-heading"><span>Categorie cardio</span>${actionMenu('Cardio GPS', button('Gestisci categorie cardio', 'open-cardio-categories'))}</div></details>`;
}

function updateCardio() {
  if (!android || !ready || !$('#cardio-card')) return;
  const gps = cardioState();
  const card = $('#cardio-card');
  const status = gps.status || 'idle';
  if (card.dataset.status !== status) {
    card.outerHTML = cardioCard(gps, status !== 'idle' && (card.dataset.status === 'idle' || card.open));
  } else if ($('#cardio-live')) {
    $('#cardio-live').innerHTML = cardioStats(gps);
    $('#cardio-signal').textContent = gps.signal;
  }
}

function chartDataPage(key, requested = 0) {
  const labels = chartData.get(key);
  const { start, end, controls } = paginate(labels.length, requested, `data-chart-page="${key}"`, 'Pagine dei dati del grafico');
  return `<ul class="chart-values">${labels.slice(start, end).map(label => `<li>${esc(label)}</li>`).join('')}</ul>${controls}`;
}

function notify(message) {
  $('#status').textContent = message;
  clearTimeout(notification);
  notification = setTimeout(() => { $('#status').textContent = ''; }, 4500);
}

const confirmDialog = $('#confirm-dialog');
let confirmationPending = false;

function confirmAction(trigger, title, action, message) {
  if (confirmationPending) return Promise.resolve(false);
  const returnFocus = trigger?.closest('.action-menu')?.querySelector('summary') ?? trigger;
  const sourcePage = page();
  const confirmButton = $('#confirm-action');
  $('#confirm-title').textContent = title;
  $('#confirm-message').textContent = message;
  confirmButton.textContent = action;
  confirmButton.classList.toggle('danger', ['Elimina', 'Rimuovi', 'Scarta', 'Svuota piano', 'Sostituisci piano'].includes(action));
  confirmDialog.returnValue = 'cancel';
  return new Promise(resolve => {
    confirmationPending = true;
    confirmDialog.addEventListener('close', () => {
      confirmationPending = false;
      resolve(confirmDialog.returnValue === 'confirm' && page() === sourcePage);
      requestAnimationFrame(() => {
        if (page() !== sourcePage || document.querySelector('dialog[open]')) return;
        const target = returnFocus?.isConnected ? returnFocus : view.querySelector('h1');
        if (target?.matches('h1')) target.tabIndex = -1;
        target?.focus({ preventScroll: true });
      });
    }, { once: true });
    confirmDialog.showModal();
  });
}

function persist(trackChange = true) {
  if (trackChange) {
    state.backupStatus.firstChange ??= Date.now();
    state.backupStatus.lastChange = Date.now();
  }
  const snapshot = structuredClone(state);
  writes = writes.catch(() => {}).then(() => storage.write(snapshot));
  writes.catch(() => notify('Salvataggio locale fallito. Esporta un backup dalla sezione Dati.'));
  return writes;
}

function page() {
  const name = location.hash.slice(1);
  return ['oggi', 'allenamenti', 'peso', 'alimentazione', 'progressi', 'agenda', 'dati', 'info'].includes(name) ? name : 'oggi';
}

function render() {
  const active = page();
  chartData.clear();
  const nav = $('.bottom-nav');
  const { hiddenSections } = state.interfaceSettings;
  for (const anchor of nav.querySelectorAll(':scope > [data-page]')) {
    anchor.hidden = hiddenSections.includes(anchor.dataset.page);
    if (!anchor.hidden && anchor.dataset.page === active) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  $('#open-more').hidden = !hiddenSections.length;
  $('#open-more').classList.toggle('active', hiddenSections.includes(active));
  nav.style.setProperty('--nav-count', nav.querySelectorAll(':scope > [data-page]:not([hidden])').length + Number(!$('#open-more').hidden));
  if ($('#open-more').hidden) closeMore();
  const pages = { oggi: home, allenamenti: workouts, peso: weights, alimentazione: nutrition, progressi: charts, agenda, dati, info };
  view.innerHTML = pages[active]();
  updateWorkoutClock();
}

const morePanel = $('#more-panel');
const moreToggle = $('#open-more');
const sectionIcons = Object.fromEntries([...document.querySelectorAll('.bottom-nav > [data-page]')]
  .map(anchor => [anchor.dataset.page, anchor.querySelector('svg').outerHTML]));

function closeMore() {
  morePanel.inert = true;
  moreToggle.setAttribute('aria-expanded', 'false');
}

moreToggle.addEventListener('click', () => {
  if (!morePanel.inert) return closeMore();
  $('#more-links').innerHTML = Object.entries(navigationSections).filter(([key]) => state.interfaceSettings.hiddenSections.includes(key))
    .map(([key, title]) => `<a href="#${key}" aria-label="${title}" title="${title}"${key === page() ? ' aria-current="page"' : ''}>${sectionIcons[key]}</a>`).join('');
  morePanel.inert = false;
  moreToggle.setAttribute('aria-expanded', 'true');
});
morePanel.addEventListener('click', event => {
  const anchor = event.target.closest('a');
  if (!anchor) return;
  closeMore();
  if (anchor.id !== 'open-interface-settings') return;
  event.preventDefault();
  if (page() !== 'dati') {
    window.addEventListener('hashchange', focusInterfaceSettings, { once: true });
    location.hash = 'dati';
  } else focusInterfaceSettings();
});
document.addEventListener('click', event => {
  if (!morePanel.inert && !event.target.closest('.bottom-nav')) closeMore();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || morePanel.inert) return;
  closeMore();
  moreToggle.focus();
});

function focusInterfaceSettings() {
  $('#interface-settings')?.scrollIntoView({ block: 'start' });
  $('#interface-settings h2')?.focus({ preventScroll: true });
}

function home() {
  const weight = [...state.weights].sort(byNewest)[0];
  const food = state.foods.find(entry => entry.date === day());
  const recent = [...state.workouts].sort(byNewest);
  const pending = plannedRowsForDiary(day(), food).filter(row => !row.logged && !row.skipped);
  const scheduled = scheduledWorkouts(day()).filter(slot =>
    !state.workouts.some(row => row.date === day() && row.programSlot === slot.id))
    .map(slot => slot.template);
  const upcoming = upcomingAppointments().slice(0, 3);
  const cards = ([key, markup]) => state.interfaceSettings.hiddenCards.includes(key) ? '' : markup;
  const overview = [
    ['training', `<a class="card stat peach" href="#allenamenti"><span>Allenamenti salvati</span><strong>${recent.length}</strong><small>Apri lo storico ↗</small></a>`],
    ['weight', `<a class="card stat lilac" href="#peso"><span>Ultima pesata</span><strong>${weight ? `${fmt.format(weight.kg)} kg` : '—'}</strong><small>${weight ? dateLabel(weight.date) : 'Aggiungi una pesata'} ↗</small></a>`],
    ['nutrition', `<a class="card stat yellow" href="#alimentazione"><span>Alimentazione di oggi</span><strong>${food && (food.manual !== null || food.meals.some(hasMealCalories)) ? `${fmt.format(foodTotal(food))} kcal` : '—'}</strong><small>Apri il diario ↗</small></a>`]
  ].map(cards).join('');
  const tasks = [
    ['program', `<section class="card"><h2>Oggi · Allenamento</h2>${scheduled.length ? scheduled.map(item => `<p>${esc(item.name)}</p>`).join('') : empty('Nessuna sessione prevista da completare.')}${button('Apri allenamenti', 'open-today-program')}</section>`],
    ['meals', `<section class="card"><h2>Pasti da confermare</h2>${pending.length ? pending.map(row => `<p>${esc(row.meal.name)}</p>`).join('') : empty('Nessun pasto previsto da confermare.')}${button('Apri il diario di oggi', 'open-today-diary')}</section>`],
    ['appointments', `<section class="card"><h2>Prossimi appuntamenti</h2>${upcoming.length ? upcoming.map(item => `<p>${esc(item.title)} · ${dateLabel(item.date)} ${esc(item.time)}</p>`).join('') : empty('Nessun appuntamento in programma.')}${link('Apri agenda', 'agenda', 'secondary')}</section>`]
  ].map(cards).join('');
  return `<section class="hero"><h1>Il tuo diario</h1><p>Allenamento, peso e alimentazione in un unico posto.</p>
    <div class="actions">${state.draft ? button('Riprendi allenamento', 'resume', '', '') : ''}
    ${link('Vedi i progressi', 'progressi', 'secondary')}</div></section>
    ${overview ? `<div class="grid">${overview}</div>` : ''}${tasks ? `<div class="grid">${tasks}</div>` : ''}
    ${state.interfaceSettings.hiddenCards.includes('recent') ? '' : `<section class="card"><h2>Ultimi allenamenti</h2>${recent.length ?
      recent.slice(0, 3).map(item => `<div class="entry row"><strong>${esc(item.name)}</strong><small>${dateLabel(item.date)} · ${esc(item.type)} · ${duration(item)}</small></div>`).join('') :
      empty('Qui compariranno i tuoi allenamenti salvati.')}</section>`}`;
}

function workoutRow(item, kind) {
  const isRoutine = kind === 'routine';
  return `<div class="entry"><div class="card-menu-heading"><div><strong>${esc(item.name)}</strong><br><small>${isRoutine ? '' : `${dateLabel(item.date)} · ${duration(item)} · `}${esc(item.type)} · ${item.exercises.length} esercizi</small></div>
    ${isRoutine ? `<div class="heading-primary-action">${button('Avvia', 'start-routine', item.id, '')}</div>` : ''}
    ${actionMenu(item.name, button('Dettagli', `edit-${kind}`, item.id),
      ...(isRoutine ? [button('Esporta scheda JSON', 'export-routine', item.id)] : []),
      ...(isRoutine ? [] : [button('Duplica', 'duplicate', item.id), button('Crea scheda', 'make-routine', item.id)]),
      button('Elimina', `delete-${kind}`, item.id, 'danger'))}</div>
      ${!isRoutine && item.gps ? cardioHistorySummary(item.gps) : ''}</div>`;
}

function workouts() {
  if (workoutEditor === 'preview' && sessionPreview) return workoutOverview(sessionPreview.item, sessionPreview.kind);
  if (workoutEditor === 'preview-edit' && sessionPreview?.edit) {
    return workoutForm(sessionPreview.edit, sessionPreview.kind === 'routine', sessionPreview.kind);
  }
  if (workoutEditor === 'routine' && routine) return workoutForm(routine, true);
  const recent = [...state.workouts].sort(byNewest).filter(item => !historyType || item.type === historyType);
  return `${intro('Allenamenti')}<div class="stack">
    ${cardioCard()}
    ${cardioManager ? cardioCategoriesCard() : ''}
    <section class="card"><div class="row"><h2>Sessione</h2><div class="actions">
    ${state.draft ? button('Riprendi', 'resume', '', '') : button('Avvia ora', 'start', '', '') + button('Registra a posteriori', 'past')}</div></div>
    ${state.draft ? `<p>${esc(state.draft.name || 'Allenamento in corso')} · ${clock(elapsed(state.draft))}</p>` : ''}</section>
    ${workoutProgram()}
    ${workoutPlanningPanel()}
    <section class="card"><div class="card-menu-heading"><h2>Schede</h2>
    ${actionMenu('Schede', button('Progettazione schede', 'new-routine'), button('Importa scheda o programma', 'open-file-import', 'workout-routine'))}</div>
    ${state.routines.length ? state.routines.map(item => workoutRow(item, 'routine')).join('') : empty('Crea una scheda da riutilizzare negli allenamenti.')}</section>
    ${importPanel('workout-routine')}
    <section class="card">${historyHeading('Storico', 'workout', state.workouts.length)}<div ${expandedHistories.has('workout') ? '' : 'hidden'}><label>Tipologia <select id="history-type">${options({ '': 'Tutte', ...choices(types) }, historyType)}</select></label>
    ${historyList(recent, 'workout', item => workoutRow(item, 'workout'), 'Nessuna sessione per questo filtro.')}</div></section>
  </div>`;
}

function lastExercise(name, exclude) {
  for (const workout of [...state.workouts].sort(byNewest)) {
    if (workout.id === exclude) continue;
    const exercise = workout.exercises.find(item => clean(item.name).toLowerCase() === clean(name).toLowerCase() && completed(item).length);
    if (exercise) return exercise;
  }
  return null;
}

function setSummary(set, metric) {
  if (metric === 'load') return `${set.load === '' ? '—' : fmt.format(set.load)} kg × ${set.reps === '' ? '—' : set.reps}`;
  if (metric === 'reps') return `${set.reps === '' ? '—' : set.reps} rip.`;
  return [set.seconds === '' ? '' : clock(set.seconds), set.distance === '' ? '' : `${fmt.format(set.distance)} km`].filter(Boolean).join(' · ');
}

const exerciseName = exercise => exercise.name.trim() || 'Esercizio';
const supersetPartner = (workout, exercise) => workout.exercises.find(row => row.id === exercise.supersetPartner);

function unlinkSuperset(workout, exercise) {
  const partner = supersetPartner(workout, exercise);
  if (partner?.supersetPartner === exercise.id) delete partner.supersetPartner;
  delete exercise.supersetPartner;
  exercise.group = '';
}

function supersetSelector(workout, exercise, partner) {
  const candidates = workout.exercises.flatMap((row, index) => {
    if (row === exercise) return [];
    const linked = supersetPartner(workout, row);
    const currentGroup = linked && linked !== exercise ? ` · con ${exerciseName(linked)}` : row.group.trim() ? ` · gruppo ${row.group.trim()}` : '';
    return [[row.id, `${index + 1}. ${exerciseName(row)}${currentGroup}`]];
  });
  return `<div class="stack"><label>Esercizio in superserie <select data-superset-select>
    ${options(Object.fromEntries([['', 'Seleziona esercizio'], ...candidates]), partner?.id ?? '')}</select></label>
    <div class="actions">${button('Collega esercizi', 'link-superset', '', '')}${button('Annulla', 'cancel-superset')}</div></div>`;
}

function workoutExerciseGroups(workout) {
  const shown = new Set();
  return workout.exercises.flatMap(exercise => {
    if (shown.has(exercise.id)) return [];
    const partner = supersetPartner(workout, exercise);
    if (partner === exercise || partner?.supersetPartner !== exercise.id) return [[exercise]];
    shown.add(exercise.id);
    shown.add(partner.id);
    return [[exercise, partner]];
  });
}

function workoutExerciseBlocks(workout, renderExercise) {
  return workoutExerciseGroups(workout).map(([exercise, partner]) => partner ?
    `<section class="card superset-card"><h2>Superserie</h2>
      ${renderExercise(exercise, true)}${renderExercise(partner, true)}</section>` : renderExercise(exercise)).join('');
}

const workoutStepKey = (exerciseId, setId) => JSON.stringify([exerciseId, setId]);
const guidedCircuit = workout => workout.type === 'Circuito' && workout.circuitEntry === 'per-round' &&
  Number.isSafeInteger(workout.rounds) && workout.rounds > 1;

function workoutGuide(workout, reviewedRound) {
  const steps = workoutExerciseGroups(workout).flatMap(group => {
    const length = Math.max(1, ...group.map(exercise => exercise.sets.length));
    return Array.from({ length }, (_, index) => group.flatMap(exercise => {
      const set = exercise.sets[index];
      return set || (index === 0 && !exercise.sets.length) ? [{ exercise, set }] : [];
    })).flat();
  });
  const valid = new Set(workout.exercises.flatMap(exercise => [
    workoutStepKey(exercise.id, null), ...exercise.sets.map(set => workoutStepKey(exercise.id, set.id))
  ]));
  const circuit = guidedCircuit(workout);
  const history = (workout.workoutProgress ?? []).filter(({ exerciseId, setId, round }) =>
    valid.has(workoutStepKey(exerciseId, setId)) && (circuit ? (round ?? 1) <= workout.rounds : round === undefined));
  const byRound = new Map();
  for (const step of history) {
    const round = circuit ? step.round ?? 1 : null;
    if (!byRound.has(round)) byRound.set(round, []);
    byRound.get(round).push(step);
  }
  const stateForRound = round => {
    const entries = byRound.get(round) ?? [];
    const done = new Set(entries.map(({ exerciseId, setId }) => workoutStepKey(exerciseId, setId)));
    const skipped = new Set(workout.exercises.filter(exercise =>
      ((!circuit || round === 1) && exercise.skipped) || done.has(workoutStepKey(exercise.id, null))).map(exercise => exercise.id));
    const pending = steps.filter(({ exercise, set }) => !skipped.has(exercise.id) && !done.has(workoutStepKey(exercise.id, set?.id ?? null)));
    return { entries, done, skipped, pending };
  };
  let round = circuit ? 1 : null;
  let progress = stateForRound(round);
  while (circuit && steps.length && !progress.pending.length && round < workout.rounds) {
    round++;
    progress = stateForRound(round);
  }
  const automaticRound = round;
  const finished = steps.length > 0 && !progress.pending.length;
  const finishedRounds = circuit && steps.length ? round - Number(progress.pending.length > 0) +
    [...byRound.keys()].filter(candidate => candidate > round && !stateForRound(candidate).pending.length).length : 0;
  const reviewing = circuit && Number.isSafeInteger(reviewedRound) && reviewedRound > 0 && reviewedRound <= workout.rounds;
  if (reviewing && reviewedRound !== round) {
    round = reviewedRound;
    progress = stateForRound(round);
  }
  const selection = workout.selectedWorkoutSet;
  const selected = selection && (!circuit || (selection.round ?? 1) === round) ?
    progress.pending.find(({ exercise, set }) => exercise.id === selection.exerciseId && set?.id === selection.setId) : null;
  const visitedRounds = circuit ? [...new Set([1, automaticRound, round, ...byRound.keys()])].sort((a, b) => a - b) : [];
  return { ...progress, current: selected ?? progress.pending[0], history, round, automaticRound, visitedRounds, finishedRounds, reviewing, finished };
}

function stopWorkoutClock(workout) {
  workout.elapsed = elapsed(workout);
  workout.started = null;
}

function saveCircuitSets(workout, guide) {
  const entries = guide.history.filter(step => step.setId !== null);
  const performed = new Map();
  for (const { exerciseId, setId, round = 1, recordedSet } of entries) {
    if (!performed.has(round)) performed.set(round, new Map());
    performed.get(round).set(workoutStepKey(exerciseId, setId), recordedSet);
  }
  const rounds = [...new Set([...performed.keys(), ...guide.history.map(step => step.round ?? 1)])].sort((a, b) => a - b);
  if (workout.exercises.some(exercise => exercise.skipped) && !rounds.includes(1)) rounds.unshift(1);
  for (const exercise of workout.exercises) {
    exercise.sets = rounds.flatMap(round => exercise.sets.map(set => {
      const key = workoutStepKey(exercise.id, set.id);
      const sets = performed.get(round);
      return { ...(sets?.get(key) ?? set), id: id(), circuitRound: round, done: sets?.has(key) ?? false };
    }));
    delete exercise.skipped;
  }
  workout.circuitEntry = 'total';
  workout.completedCircuitRounds = guide.finishedRounds;
}

function focusWorkoutAdvance(previousExercise, newRound = false) {
  const nextExercise = view.querySelector('.session-exercise-current');
  if (nextExercise && (newRound || nextExercise.dataset.exercise !== previousExercise?.id)) {
    const title = nextExercise.querySelector('summary');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'center' });
    return;
  }
  view.querySelector('.session-set-current .series-check, .session-exercise-current .exercise-skip, #workout-guide-end')?.focus();
}

function closeRoundExercises() {
  for (const card of view.querySelectorAll('.session-exercise[open]')) card.open = false;
}

function workoutOverview(item, kind) {
  const saved = kind === 'saved';
  const isRoutine = kind === 'routine';
  const active = kind === 'active';
  const past = kind === 'past';
  const guide = active ? workoutGuide(item, sessionPreview?.circuitRound) : null;
  const clockLabel = item.started === null ? 'Riprendi allenamento' : 'Pausa allenamento';
  const bulkRounds = [...new Set(guide?.history.filter(step => step.bulk === true).map(step => step.round ?? 1))].sort((a, b) => b - a);
  const canComplete = guide?.pending.some(({ set }) => set);
  const undoRound = guide?.round && !canComplete ?
    (guide.reviewing ? bulkRounds.find(round => round === guide.round) : bulkRounds[0]) : undefined;
  const canUndoBulk = guide?.round ? undoRound !== undefined : bulkRounds.length > 0;
  const bulkLabel = guide?.round ? canUndoBulk ? `Annulla completamento giro ${undoRound}` : `Completa giro ${guide.round}` :
    canUndoBulk ? 'Annulla completamento in blocco' : 'Segna tutta la scheda come eseguita';
  const openExercises = new Set([...view.querySelectorAll('.session-exercise[open]')].map(row => row.dataset.exercise));
  const details = [
    ...(isRoutine ? [] : [['Data', dateLabel(item.date)]]), ['Tipologia', item.type], ['Esercizi', item.exercises.length],
    ...(saved ? [['Durata', duration(item)]] : []),
    ...(item.type === 'Circuito' ? [[item.completedCircuitRounds === undefined ? 'Giri' : 'Giri previsti', item.rounds],
      ['Serie registrate', item.circuitEntry === 'per-round' ? 'Un giro da ripetere' : 'Tutto il circuito']] : []),
    ...(saved && item.completedCircuitRounds !== undefined ? [['Giri terminati', `${item.completedCircuitRounds} di ${item.rounds}`]] : [])
  ];
  return `${intro(isRoutine ? 'Scheda di allenamento' : saved ? 'Dettagli sessione' : active ? 'Allenamento in corso' : 'Anteprima allenamento')}<div class="stack">
    <section class="card"><div class="card-menu-heading"><h2>${esc(item.name || 'Nuovo allenamento')}</h2>
      ${actionMenu('sessione',
        ...(active ? [button('Salva allenamento', 'save-active-preview')] : []),
        ...(guide?.round ? bulkRounds.filter(round => round !== undoRound).map(round =>
          button(`Annulla completamento giro ${round}`, 'undo-workout-round', round)) : []),
        button('Modifica', 'edit-session-preview'),
        ...(isRoutine ? [button('Salva versione', 'open-workout-version'), button('Esporta scheda JSON', 'export-routine', item.id)] : []),
        ...(saved && item.gps ? [button('Categoria e record GPS', 'open-gps-settings')] : []),
        button('Indietro', 'leave-workout'),
        ...(active ? [button('Scarta bozza', 'discard', '', 'danger')] : []))}</div>
      <dl class="session-summary">${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      ${item.note ? `<p class="meal-note">${esc(item.note)}</p>` : ''}
      ${past || active || saved ? '' : button('Inizia allenamento', 'begin-preview-workout', '', '')}
      ${guide?.round ? `<div class="circuit-round-controls">
        <p class="circuit-round-status" role="status"><strong tabindex="-1" id="workout-guide-end">${guide.current || guide.reviewing ?
          `Giro ${guide.round} di ${item.rounds}` : `${guide.finishedRounds} di ${item.rounds} giri terminati`}</strong>
          ${guide.current || guide.reviewing ? `<small> · ${guide.finishedRounds} di ${item.rounds} giri terminati</small>` : ''}</p>
        <label>Visualizza giro <select id="workout-circuit-round">
          <option value="">Segui il giro corrente</option>
          ${guide.visitedRounds.map(round => `<option value="${round}" ${guide.reviewing && guide.round === round ? 'selected' : ''}>Giro ${round}</option>`).join('')}
        </select></label>
      </div>` :
        guide && !guide.current && item.exercises.length ? '<p><strong tabindex="-1" id="workout-guide-end">Nessuna serie da fare</strong></p>' : ''}
      ${active ? `<div class="workout-summary-controls"><strong id="workout-clock">${clock(elapsed(item))}</strong>
        <button type="button" class="secondary workout-summary-icon" data-action="preview-clock" aria-label="${clockLabel}" title="${clockLabel}">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${item.started === null ? '<path d="M8 5v14l11-7z"/>' : '<path d="M7 5h4v14H7zM14 5h4v14h-4z"/>'}</svg>
        </button>
        ${canUndoBulk || canComplete ? `
        <button type="button" class="workout-summary-icon${canUndoBulk ? ' secondary' : ''}" data-action="${undoRound === undefined ? 'complete-workout-sets' : 'undo-workout-round'}"
          data-key="${undoRound ?? ''}" aria-label="${bulkLabel}" title="${bulkLabel}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="${canUndoBulk ? 'm9 4-5 5 5 5M4 9h10a5 5 0 0 1 0 10h-3' : 'm3 7 2 2 4-4m-6 10 2 2 4-4M13 8h8m-8 8h8'}"/>
          </svg>
        </button>` : ''}</div>` : ''}
    </section>
    ${isRoutine ? `<details class="card"><summary class="card-disclosure-title">Analisi della seduta</summary>
      ${workoutDesignStats(item, new Map(workoutCatalog().map(entry => [entry.id, entry])))}</details>
      <dialog id="workout-version-dialog" aria-labelledby="workout-version-title">
        <h2 id="workout-version-title">Salva versione</h2>
        <form id="save-workout-version" class="stack">
          ${field('Nome della versione', 'name', '', 'maxlength="100" placeholder="Es. Prima settimana" autofocus')}
          <div class="actions">${button('Annulla', 'close-workout-version')}<button type="submit">Salva versione</button></div>
        </form></dialog>` : ''}
    ${item.gps ? `<section class="card"><h2>Dettagli GPS</h2>${cardioStats(item.gps)}${cardioMuscleDetails(item.gps, item.name)}${elevationProfile(item.gps)}${cardioSplits(item.gps, item.name)}
      <details id="gps-settings"><summary>Categoria e record GPS</summary>
      ${item.gps.partial ? `<p>Record personali · ${cardioRecordChoices[item.gps.recordPolicy] ?? 'Da valutare'}</p>` : ''}
      <form class="fields" id="gps-settings-form"><label>Categoria <select name="category">${options(
        { '': 'Senza categoria', ...cardioCategoryOptions(cardioCategoryFor(item.gps, item.name)?.id) }, cardioCategoryFor(item.gps, item.name)?.id ?? '')}</select></label>
      ${item.gps.partial ? `<label>Record personali <select name="recordPolicy">${options({ pending: 'Da valutare', ...cardioRecordChoices }, item.gps.recordPolicy ?? 'pending')}</select></label>` : ''}
      <button type="submit">Salva impostazioni GPS</button></form></details></section>` : ''}
    ${workoutExerciseBlocks(item, (exercise, paired) => {
      const sets = saved && !exercise.sets.some(set => set.done !== undefined) ? completed(exercise) : exercise.sets;
      const current = guide?.current?.exercise === exercise;
      const skipped = guide ? guide.skipped.has(exercise.id) : exercise.skipped;
      const doneCount = sets.filter(set => active ? guide.done.has(workoutStepKey(exercise.id, set.id)) : set.done === true).length;
      const recovery = active && exercise.rest > 0;
      const skipAction = active && (skipped || !sets.length || doneCount < sets.length);
      const skipButton = skipAction ? `<button type="button" class="secondary exercise-skip" data-action="toggle-workout-skip" aria-label="${skipped ? 'Ripristina esercizio' : 'Salta esercizio'}" title="${skipped ? 'Ripristina esercizio' : 'Salta esercizio'}"><span aria-hidden="true">${skipped ? '↶' : '⏭'}</span></button>` : '';
      const columns = exercise.metric === 'load' ? [['load', 'kg'], ['reps', 'Rip.']] :
        exercise.metric === 'reps' ? [['reps', 'Rip.']] :
          exercise.metric === 'distance' ? [['distance', 'km'], ['seconds', 'Tempo']] : [['seconds', 'Tempo']];
      const card = `<details class="${paired ? 'superset-exercise' : 'card'} session-exercise${current ? ' session-exercise-current' : ''}${recovery || skipAction ? ' session-with-header-action' : ''}" data-exercise="${esc(exercise.id)}" ${current || openExercises.has(exercise.id) ? 'open' : ''}><summary>${esc(exerciseName(exercise))}${current ? ' <small>· In corso</small>' : ''}
        ${skipped ? ` <small>· ${doneCount ? `${doneCount} ${doneCount === 1 ? 'eseguita' : 'eseguite'} · ${sets.length - doneCount} ${sets.length - doneCount === 1 ? 'saltata' : 'saltate'}` : 'Saltato'}</small>` : ''}</summary>
        ${recovery ? '<div class="exercise-recovery"><output data-recovery-countdown aria-label="Tempo di recupero restante" aria-live="off" hidden></output><button type="button" class="secondary recovery-icon" data-action="exercise-rest" aria-label="Avvia recupero" title="Avvia recupero"><span aria-hidden="true">◷</span></button></div>' :
          skipAction ? `<div class="exercise-recovery">${skipButton}</div>` : ''}
        <p class="session-exercise-meta"><small>${metrics[exercise.metric]}${exercise.rest > 0 ? ` · Recupero ${fmt.format(exercise.rest)} s` : ''}</small>
          ${recovery ? skipButton : ''}</p>
        ${sets.length ? `<table><thead><tr><th scope="col">Serie</th>${columns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}${active ? '<th class="session-set-status" scope="col" aria-label="Serie eseguita"></th>' : ''}</tr></thead>
          <tbody>${sets.map((set, index) => {
            const currentSet = current && guide.current.set === set;
            const done = guide?.done.has(workoutStepKey(exercise.id, set.id));
            return `<tr data-set="${esc(set.id)}"${active && !done && !skipped ? ' data-action="select-workout-set" tabindex="0"' : ''}${currentSet ? ' class="session-set-current" aria-current="step"' : ''}><th scope="row">${index + 1}
          ${saved && set.circuitRound ? `<small>Giro ${set.circuitRound}</small>` : ''}
          ${saved && set.done !== false && Number.isFinite(set.intensityReference) ? `<small>Rif. ${fmt.format(set.intensityReference)} ${exercise.metric === 'load' ? 'kg' : 'rip.'}</small>` : ''}
          ${currentSet ? '<small>Corrente</small>' : ''}
          ${(skipped && active && !done) || (saved && set.done === false) ? `<small>${skipped ? 'Saltata' : 'Non eseguita'}</small>` : ''}
          ${set.kind && set.kind !== 'Normale' ? `<small>${esc(set.kind)}</small>` : ''}${set.rir != null && set.rir !== '' ? `<small>RIR ${esc(set.rir)}</small>` : set.rpe !== '' ? `<small>RPE ${esc(set.rpe)}</small>` : ''}</th>
          ${columns.map(([key]) => `<td>${set[key] === '' ? '—' : key === 'seconds' ? clock(set[key]) : fmt.format(set[key])}</td>`).join('')}
          ${active ? `<td class="session-set-status"><button type="button" class="series-check" data-action="toggle-set-done" ${skipped ? 'disabled' : ''} aria-pressed="${done}"
            aria-label="${esc(`${exerciseName(exercise)}, serie ${index + 1} eseguita`)}"><span aria-hidden="true">${done ? '✓' : ''}</span></button></td>` : ''}</tr>`;
          }).join('')}</tbody></table>` :
          empty(saved ? 'Nessuna serie registrata.' : 'Nessuna serie prevista.')}</details>`;
      return skipAction ? `<div class="session-exercise-shell${paired ? ' superset-exercise-shell' : ''}" data-preview-exercise="${esc(exercise.id)}">
        ${card}<div class="collapsed-skip-action" data-exercise="${esc(exercise.id)}">${skipButton}</div></div>` : card;
    }) || empty('Nessun esercizio.')}
  </div>`;
}

function renderWorkoutPage() {
  render();
  window.scrollTo(0, 0);
  const heading = view.querySelector('h1');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

const workoutCatalog = () => [...stockExercises, ...state.exerciseCatalog].sort((a, b) => a.name.localeCompare(b.name, 'it'));
const catalogDescription = profile => [
  profile.equipment,
  `Diretto: ${profile.primary.map(key => muscleGroups[key]).join(', ')}`,
  ...(Object.keys(profile.secondary).length ? [`Indiretto: ${Object.entries(profile.secondary).map(([key, weight]) => `${muscleGroups[key]} × ${fmt.format(weight)}`).join(', ')}`] : [])
].filter(Boolean).join(' · ');

function catalogResults(query) {
  const terms = catalogSearchKey(query).split(' ').filter(Boolean);
  const matches = workoutCatalog().filter(entry => {
    const text = catalogSearchKey([entry.name, entry.equipment, ...entry.aliases,
      ...entry.primary.map(key => muscleGroups[key]), ...Object.keys(entry.secondary).map(key => muscleGroups[key])].join(' '));
    return terms.every(term => text.includes(term));
  });
  return matches.length ? matches.map(entry => `<div class="exercise-catalog-row">
    <div><strong>${esc(entry.name)}</strong><small>${esc(catalogDescription(entry))}</small></div>
    <button type="button" class="secondary" data-action="add-catalog-exercise" data-key="${esc(entry.id)}" aria-label="Aggiungi ${esc(entry.name)}">Aggiungi</button>
  </div>`).join('') : empty('Nessun esercizio corrispondente.');
}

function workoutCatalogPanel() {
  const previous = $('[data-exercise-catalog]');
  const query = previous?.querySelector('[data-catalog-query]').value ?? '';
  return `<details class="card exercise-catalog" data-exercise-catalog ${(previous?.open ?? matchMedia('(min-width: 62rem)').matches) ? 'open' : ''}>
    <summary class="card-disclosure-title">Catalogo esercizi</summary>
    <label>Cerca esercizi <input type="search" data-catalog-query value="${esc(query)}" placeholder="Nome, attrezzatura o muscolo"></label>
    <div class="exercise-catalog-results" data-catalog-results aria-live="polite">${catalogResults(query)}</div>
    <details class="custom-catalog-exercise">
      <summary>Crea esercizio personalizzato</summary>
      <div class="fields">
        <label>Nome <input data-catalog-field="name" maxlength="100"></label>
        <label>Attrezzatura <input data-catalog-field="equipment" maxlength="80"></label>
        <label>Sinonimi <input data-catalog-field="aliases" maxlength="200" placeholder="Separati da virgola"></label>
        <label>Misura <select data-catalog-field="metric">${options(metrics, 'load')}</select></label>
      </div>
      <p class="muted">Per ogni muscolo scegli un contributo diretto o una frazione indiretta. Un muscolo diretto vale una serie.</p>
      <div class="fields">${Object.entries(muscleGroups).map(([key, label]) => `<label>${label} <select data-catalog-muscle="${key}">
        ${options({ '': 'Nessuno', direct: 'Diretto', '0.25': 'Indiretto · 0,25', '0.5': 'Indiretto · 0,5', '0.75': 'Indiretto · 0,75' }, '')}
      </select></label>`).join('')}</div>
      ${button('Salva nel catalogo e aggiungi', 'create-catalog-exercise')}
    </details>
  </details>`;
}

function exerciseLinkPanel(item, catalog) {
  const exercises = item.exercises.filter(exercise => exercise.name.trim());
  if (!exercises.length) return '';
  const linked = exercises.filter(exercise => catalog.has(exercise.catalogId)).length;
  return `<details class="card exercise-links" id="routine-exercise-links" ${$('#routine-exercise-links')?.open ? 'open' : ''}>
    <summary class="card-disclosure-title">Collega esercizi al catalogo <small>· ${linked}/${exercises.length}</small></summary>
    <p class="muted">Scegli un esercizio del catalogo per ogni voce della scheda. Il collegamento aggiunge il profilo muscolare. Nome, serie, carichi e recuperi restano quelli della scheda.</p>
    <div class="stack">${exercises.map((exercise, index) => {
      const matches = suggestedCatalogProfiles(exercise.name, catalog.values());
      const suggestedIds = new Set(matches.map(profile => profile.id));
      const selected = exercise.catalogId ?? '';
      const choices = profiles => options(Object.fromEntries(profiles.map(profile => [profile.id, profile.name])), selected);
      return `<label>${index + 1}. ${esc(exercise.name)}
        <select data-exercise-link="${esc(exercise.id)}">${options({ '': 'Nessun collegamento' }, selected)}
          ${matches.length ? `<optgroup label="Corrispondenze suggerite">${choices(matches)}</optgroup>` : ''}
          <optgroup label="Catalogo esercizi">${choices([...catalog.values()].filter(profile => !suggestedIds.has(profile.id)))}</optgroup>
        </select></label>`;
    }).join('')}</div>
  </details>`;
}

function addCatalogExercise(item, profile) {
  const exercise = { id: id(), name: profile.name, group: '', rest: 0, metric: profile.metric, catalogId: profile.id, sets: [baseSet()] };
  item.exercises.push(exercise);
  expandedExercises.add(exercise.id);
  render();
  view.querySelector(`[data-exercise="${CSS.escape(exercise.id)}"] .exercise-heading`)?.focus();
}

const designDurationLabel = seconds => `${Math.ceil(seconds / 60)} min`;
function designDurationRange(low, high) {
  if (!high) return '—';
  return Math.ceil(low / 60) === Math.ceil(high / 60) ? designDurationLabel(high) :
    `${designDurationLabel(low)} – ${designDurationLabel(high)}`;
}

const designMeasures = measures => `<dl class="session-summary">${measures.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

function muscleIntensityRows(intensity) {
  const rows = [];
  for (const [prefix, label] of [['load', 'Intensità del carico'], ['reps', 'Ripetizioni rispetto al riferimento']]) {
    const total = intensity[prefix + 'Total'];
    const known = intensity[prefix + 'Known'];
    if (!total) continue;
    const average = known ? `${fmt.format(100 * intensity[prefix + 'Sum'] / known)}% · ` : '— · ';
    rows.push([label, `${average}${fmt.format(known)} su ${fmt.format(total)} serie eq.`]);
  }
  return rows;
}

const muscleDetailRows = rows => `<dl class="weekly-muscle-details">${rows.map(([label, value, warning]) =>
  `<div${warning ? ' class="design-warning"' : ''}><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

function muscleVolumeList(rows, detail) {
  if (!rows.length) return empty('Nessuna serie associata a un profilo muscolare.');
  const max = Math.max(1, ...rows.map(row => row.direct + row.indirect));
  return `<ul class="muscle-volume-list${detail ? ' weekly-muscle-list' : ''}">${rows.map(row => {
    const name = `<strong>${muscleGroups[row.key]}</strong>`;
    const counts = `<small>${fmt.format(row.direct)} dirette · ${fmt.format(row.indirect)} equivalenti indirette</small>`;
    const bar = `<span class="muscle-volume-bar" aria-hidden="true"><span style="width:${row.direct / max * 100}%"></span><span style="width:${row.indirect / max * 100}%"></span></span>`;
    const sources = row.sources.length ? `<small>${row.sources.map(source => `${esc(source.name)} · ${fmt.format(source.value)} ${source.kind === 'direct' ? 'dir.' : 'ind.'}`).join(' / ')}</small>` : '';
    const intensity = muscleIntensityRows(row.intensity);
    if (!detail) return `<li><div>${name}${counts}${intensity.map(([label, value]) =>
      `<small>${label} · ${value}</small>`).join('')}</div>${bar}${sources}</li>`;
    const id = 'weekly-muscle-volume-' + row.key;
    const values = [
      ['Serie dirette', fmt.format(row.direct)], ['Equivalenti indirette', fmt.format(row.indirect)],
      ...(row.sources.length ? [['Esercizi', `<ul>${row.sources.map(source =>
        `<li>${esc(source.name)} · ${fmt.format(source.value)} ${source.kind === 'direct' ? 'dir.' : 'ind.'}</li>`).join('')}</ul>`]] : []),
      ...intensity, ...detail(row)
    ];
    return `<li><details id="${id}" ${$('#' + id)?.open ? 'open' : ''}>
      <summary class="weekly-muscle-summary"><span class="weekly-muscle-header">${name}
        <small>${fmt.format(row.total)} serie eq.</small></span>${bar}</summary>
      ${muscleDetailRows(values)}
    </details></li>`;
  }).join('')}</ul>`;
}

function workoutDesignStats(item, catalog) {
  const stats = analyzeWorkoutDesign(item, workoutExerciseGroups(item), catalog, state.workouts);
  const measures = [
    ['Tonnellaggio', `${fmt.format(stats.tonnage)} kg`], ['Serie di lavoro', fmt.format(stats.sets)],
    ['Durata stimata', designDurationRange(stats.durationLow, stats.durationHigh)], ...(stats.bodyReps ? [['Ripetizioni a corpo libero', fmt.format(stats.bodyReps)]] : []),
    ...(stats.timedSeconds ? [['Tempo degli esercizi', designDurationLabel(stats.timedSeconds)]] : []),
    ...(stats.distance ? [['Distanza', `${fmt.format(stats.distance)} km`]] : [])
  ];
  return `${designMeasures(measures)}
    ${stats.missingRounds ? empty('Imposta i giri per calcolare il volume e la durata del circuito.') : ''}
    ${stats.missingLoads ? empty(`${fmt.format(stats.missingLoads)} serie con carico o ripetizioni mancanti, escluse dal tonnellaggio.`) : ''}
    ${stats.missingDuration ? empty(`Stima parziale · ${fmt.format(stats.missingDuration)} serie senza ripetizioni o durata.`) : ''}
    <p class="muted">Stima con 2–4 secondi per ripetizione, durate inserite, recuperi tra serie o coppie in superserie e 30 secondi tra blocchi. Le serie di riscaldamento contano nella durata.</p>
    <h3>Distribuzione muscolare per seduta</h3>
    ${stats.unassigned ? empty(`${fmt.format(stats.unassigned)} serie di lavoro senza profilo muscolare. Collega gli esercizi al catalogo per includerle nella distribuzione.`) : ''}
    ${muscleVolumeList(stats.muscles)}
    ${workoutEffortSummary(plannedEffort(item), 'routine-effort')}
    <h3>Validazione scheda</h3>${workoutDesignIssues(validateWorkoutDesign(item, stats, state.designSettings), 'Nessuna segnalazione per questa scheda.')}`;
}

const exerciseReferencePlaceholder = reference => reference && reference.source !== 'manual' ? fmt.format(reference.value) : '';

function exerciseReferenceLabel(exercise, reference) {
  if (!reference) return 'Riferimento non disponibile.';
  const unit = exercise.metric === 'load' ? 'kg' : 'rip.';
  const value = `${fmt.format(reference.value)} ${unit}`;
  if (reference.source === 'manual') return `Riferimento impostato · ${value}`;
  const observed = exercise.metric === 'reps' && reference.rir === null;
  const source = observed ? 'Miglior risultato registrato' : reference.source === 'history' ? 'Stima dallo Storico' : 'Stima dalla scheda';
  const series = `${exercise.metric === 'load' ? fmt.format(reference.load) + ' kg × ' : ''}${reference.reps} rip.`;
  return `${source} · ${value} · ${series}${reference.rir === null ? '' : ` a RIR ${fmt.format(reference.rir)}`}${reference.date ? ` · ${dateLabel(reference.date)}` : ''}${reference.lowPrecision ? ' · Stima indicativa' : ''}`;
}

function workoutForm(item, isRoutine, previewMode = '') {
  const setField = (label, key, set, step, max) => numeric(label, key, set[key], 0, step, max);
  const catalog = isRoutine || previewMode === 'saved' ? new Map(workoutCatalog().map(entry => [entry.id, entry])) : null;
  return `${intro(isRoutine ? 'Progettazione schede' : previewMode ? 'Modifica sessione' :
    state.workouts.some(row => row.id === item.id) ? 'Dettagli sessione' : 'Sessione di allenamento')}
    <form id="workout-form" class="stack${isRoutine ? ' routine-designer' : ''}">
      <section class="card${isRoutine ? ' routine-designer-settings' : ''}"><div class="fields">
        ${required(field('Nome', 'name', item.name, 'maxlength="100" placeholder="Es. Full body"'))}
        <label>Tipologia <select name="type">${options(choices(types), item.type)}</select></label>
        ${isRoutine ? '' : required(field('Data', 'date', item.date, 'type="date"'))}
      </div>
      ${item.type === 'Circuito' ? `<div class="circuit-fields">${numeric('Giri', 'rounds', item.rounds || '', item.circuitEntry === 'per-round' ? 1 : 0, 1)}
        <label>Le serie registrate coprono <select name="circuit-entry">${options({
          total: 'Tutto il circuito', 'per-round': 'Un giro da ripetere'
        }, item.circuitEntry ?? 'total')}</select></label>
        ${item.circuitEntry === 'per-round' ? '<small>Inserisci le serie di un giro. Durante un circuito guidato di più giri, FitLog registra le serie di ogni giro separatamente.</small>' : ''}</div>` : ''}
      ${isRoutine || previewMode === 'planned' ? '' : `<div class="fields">${numeric('Tempo accumulato (min, modificabile)', 'minutes', Math.round(item.elapsed / .6) / 100, 0, 'any')}</div>`}
      <label>Note <textarea name="note" rows="2">${esc(item.note)}</textarea></label>
      </section>
      ${isRoutine ? `<aside class="stack routine-designer-tools" aria-label="Catalogo e analisi">${workoutCatalogPanel()}
        <div data-exercise-link-panel>${exerciseLinkPanel(item, catalog)}</div>
        <details class="card" data-design-analysis ${($('[data-design-analysis]')?.open ?? matchMedia('(min-width: 62rem)').matches) ? 'open' : ''}>
          <summary class="card-disclosure-title">Analisi della seduta</summary>
          <div data-design-stats>${workoutDesignStats(item, catalog)}</div>
        </details></aside><div class="stack routine-designer-exercises">` : ''}
      ${workoutExerciseBlocks(item, (exercise, paired) => {
        const previous = isRoutine ? null : lastExercise(exercise.name, item.id);
        const expanded = expandedExercises.has(exercise.id);
        const name = esc(exerciseName(exercise));
        const partner = supersetPartner(item, exercise);
        const group = exercise.group.trim();
        const linked = Boolean(partner || group);
        const showSuperset = !paired && linked && (visibleSupersets.get(exercise) ?? true);
        const showRpe = visibleRpe.get(exercise) ?? exercise.sets.some(set => set.rpe !== '' || (set.rir != null && set.rir !== ''));
        const hasMax = ['load', 'reps'].includes(exercise.metric);
        const reference = hasMax ? exerciseReference(exercise, state.workouts, item.id) : null;
        const referencePlaceholder = exerciseReferencePlaceholder(reference);
        return `<section class="${paired ? 'superset-exercise' : 'card'}" data-exercise="${esc(exercise.id)}">
          <div class="card-menu-heading"><button type="button" class="disclosure-toggle exercise-heading" data-action="toggle-exercise" data-key="${esc(exercise.id)}" aria-expanded="${expanded}">${name}${showSuperset ? `<small>Superserie ${partner ? 'con ' + esc(exerciseName(partner)) : esc(group)}</small>` : ''}</button>
          ${actionMenu(exercise.name || 'esercizio',
              button(linked ? 'Cambia superserie' : 'Imposta superserie', 'open-superset'),
              ...(linked && !paired ? [button(showSuperset ? 'Nascondi superserie' : 'Mostra superserie', showSuperset ? 'hide-superset' : 'show-superset')] : []),
              ...(linked ? [button('Rimuovi superserie', 'remove-superset')] : []),
              showRpe ? button('Nascondi RIR / RPE', 'hide-rpe') : button('Mostra RIR / RPE', 'show-rpe'),
              button('Rimuovi esercizio', 'remove-exercise', '', 'danger'))}</div>
          <div class="exercise-content" ${expanded ? '' : 'hidden'}>
          <div class="fields">${required(field('Esercizio', 'exercise-name', exercise.name, 'maxlength="100" placeholder="Es. Squat"'))}
            <label>Misura <select name="metric">${options(metrics, exercise.metric)}</select></label>
            ${hasMax ? '' : numeric('Recupero (s)', 'rest', exercise.rest, 0, 1, 86400)}
          </div>
          ${hasMax ? `<div class="exercise-recovery-reference">
            ${numeric('Recupero (s)', 'rest', exercise.rest, 0, 1, 86400)}
            ${exercise.metric === 'load' ? numeric('Massimale (kg)', 'max-load', exercise.maxLoad, .01, 'any', '', referencePlaceholder) :
              numeric('Massimale (rip.)', 'max-reps', exercise.maxReps, 1, 1, '', referencePlaceholder)}
            <small data-reference-output>${esc(exerciseReferenceLabel(exercise, reference))}</small>
          </div>` : ''}
          ${catalog ? `<label>Profilo muscolare <select name="catalog-id">
            ${options({ '': 'Nessun profilo', ...Object.fromEntries([...catalog].map(([key, entry]) => [key, entry.name])) }, exercise.catalogId ?? '')}
          </select></label>
          ${catalog.has(exercise.catalogId) ? `<small>${esc(catalogDescription(catalog.get(exercise.catalogId)))}</small>` : ''}` : ''}
          ${supersetEditor === exercise ? supersetSelector(item, exercise, partner) : ''}
          ${showRpe ? '<small>Per ogni serie puoi indicare RIR oppure RPE. Compilando un valore si svuota l’altro.</small>' : ''}
          <small data-previous ${previous ? '' : 'hidden'}>${previous ? `Ultima sessione · ${completed(previous).map(set => setSummary(set, previous.metric)).join(' / ')}` : ''}</small>
          <div>${exercise.sets.map((set, index) => `<div class="set" data-set="${esc(set.id)}">
            <div class="card-menu-heading set-heading"><small>Serie ${index + 1}</small>
              ${actionMenu('serie ' + (index + 1), button('Elimina serie', 'remove-set', '', 'danger'))}</div>
            ${exercise.metric === 'load' ? setField('kg', 'load', set, 'any') : ''}
            ${['load', 'reps'].includes(exercise.metric) ? setField('Rip.', 'reps', set, 1) : setField('Secondi', 'seconds', set, 'any')}
            ${exercise.metric === 'distance' ? setField('km', 'distance', set, 'any') : ''}
            ${showRpe ? setField('RIR', 'rir', set, '0.5', 10) + setField('RPE', 'rpe', set, '0.5', 10) : ''}
            <label>Tipo <select name="kind">${options(choices(SET_KINDS), set.kind ?? 'Normale')}</select></label></div>`).join('')}</div>
          <div class="actions">${button('Aggiungi serie', 'add-set')}</div></div>
        </section>`;
      })}
      ${isRoutine ? '</div>' : ''}
      <section class="card actions${isRoutine ? ' routine-designer-actions' : ' workout-footer'}">${button('Aggiungi esercizio', 'add-exercise')}
        <button type="submit">${['planned', 'active'].includes(previewMode) ? 'Applica modifiche' : previewMode === 'saved' ? 'Salva modifiche' : isRoutine ? 'Salva scheda' : 'Salva allenamento'}</button>
        ${isRoutine ? button('Esporta scheda JSON', 'export-routine') : ''}
        ${previewMode ? button('Annulla', 'cancel-session-edit') : isRoutine ? button('Annulla', 'leave-workout') : ''}</section>
    </form>`;
}

function updateWorkoutClock() {
  const output = $('#workout-clock');
  if (output && state.draft) output.textContent = clock(elapsed(state.draft));
  const recovery = state.timer?.recovery;
  const seconds = recovery && state.timer.mode === 'down' && recovery.workoutId === state.draft?.id ?
    Math.ceil(state.timer.duration - elapsed(state.timer)) : 0;
  for (const countdown of view.querySelectorAll('[data-recovery-countdown]')) {
    const exercise = countdown.closest('[data-exercise]');
    const visible = seconds > 0 && recovery?.exerciseId === exercise.dataset.exercise;
    countdown.hidden = !visible;
    exercise.classList.toggle('recovery-counting', visible);
    if (visible && countdown.textContent !== clock(seconds)) countdown.textContent = clock(seconds);
  }
}

const activeWorkout = () => workoutEditor === 'preview-edit' ? sessionPreview?.edit : workoutEditor === 'routine' ? routine : state.draft;
function draftFrom(source) {
  const copy = source ? structuredClone(source) : baseWorkout();
  copy.id = id();
  copy.date = day();
  copy.elapsed = 0;
  copy.started = null;
  delete copy.programSlot;
  delete copy.routineId;
  delete copy.gps;
  delete copy.workoutProgress;
  delete copy.selectedWorkoutSet;
  delete copy.completedCircuitRounds;
  for (const exercise of copy.exercises) {
    delete exercise.skipped;
    for (const set of exercise.sets) {
      delete set.done;
      delete set.circuitRound;
      delete set.intensityReference;
    }
  }
  return copy;
}

function showWorkoutOverview(item, kind) {
  sessionPreview = { item, kind };
  workoutEditor = 'preview';
  if (page() === 'allenamenti') return renderWorkoutPage();
  location.hash = 'allenamenti';
}

function draftFromRoutine(source) {
  const draft = draftFrom(source);
  draft.routineId = source.id;
  return draft;
}

function workoutError(item) {
  if (!clean(item.name) || item.exercises.some(row => !clean(row.name))) return 'Compila il nome dell’allenamento e degli esercizi.';
  if (item.type === 'Circuito' && item.circuitEntry === 'per-round' && item.rounds < 1) return 'Inserisci il numero di giri.';
  return '';
}

function seriesReference(exercise, workoutId) {
  return exerciseReference(exercise, state.workouts, workoutId)?.value ?? null;
}

function recordWorkoutStep(exercise, set, round, reference) {
  return { exerciseId: exercise.id, setId: set.id, ...(round ? { round } : {}),
    recordedSet: { ...set, intensityReference: reference } };
}

function saveCompletedWorkout(item, guided = false) {
  const existing = state.workouts.some(row => row.id === item.id);
  const slot = state.workoutProgram.find(row => row.id === item.programSlot);
  if (slot && slot.weekday !== weekday(item.date)) delete item.programSlot;
  if (item.programSlot && state.workouts.some(row => row.id !== item.id && row.programSlot === item.programSlot && row.date === item.date)) {
    notify('La sessione prevista è già registrata per questa data.');
    return false;
  }
  item.elapsed = elapsed(item);
  item.started = null;
  if (guided) {
    const guide = workoutGuide(item);
    if (guide.round) saveCircuitSets(item, guide);
    else {
      const performed = new Map(guide.history.map(step => [workoutStepKey(step.exerciseId, step.setId), step.recordedSet]));
      for (const exercise of item.exercises) {
        for (const set of exercise.sets) {
          const key = workoutStepKey(exercise.id, set.id);
          set.done = guide.done.has(key);
          if (set.done) set.intensityReference = performed.get(key)?.intensityReference ?? null;
        }
      }
    }
  } else if (!existing) {
    for (const exercise of item.exercises) {
      const reference = seriesReference(exercise, item.id);
      for (const set of completed(exercise)) set.intensityReference = reference;
    }
  }
  delete item.workoutProgress;
  delete item.selectedWorkoutSet;
  remove(state.workouts, item.id);
  state.workouts.push(item);
  return true;
}

function chartAxis(points, unit, integerTicks, top, paceScale = false) {
  if (!points.length) return null;
  const max = points.reduce((highest, point) => Math.max(highest, point.value), -Infinity);
  const min = points.reduce((lowest, point) => Math.min(lowest, point.value), Infinity);
  const paddedLow = paceScale ? min * .85 : unit === 'kg' ? min - Math.max((max - min) * .1, .2) : 0;
  const paddedHigh = max + Math.max((max - paddedLow) * .12, unit === 'kg' ? .2 : 1);
  const low = integerTicks ? Math.max(0, Math.floor(paddedLow)) : paddedLow;
  const step = integerTicks ? Math.max(1, Math.ceil((paddedHigh - low) / 3)) : (paddedHigh - low) / 3;
  const high = low + 3 * step;
  const ticks = Array.from({ length: 4 }, (_, index) => {
    const value = low + index * step;
    return { value, label: paceScale ? clock(Math.round(value * 60)) : fmt.format(value) };
  });
  const margin = Math.min(196, Math.max(...ticks.map(tick => tick.label.length)) * 16 + 14);
  return { ticks, margin, y: value => {
    const position = (value - low) / (high - low);
    return paceScale ? top + (296 - top) * position : 296 - (296 - top) * position;
  } };
}

function chart(key, series, unit, range, { bySession = false, integerTicks = false, secondaryUnit, paceSpeedScale = false, groupedBars = false, sessionTimeline, hideLegend = false } = {}) {
  const values = series.flatMap(line => line.points).sort((a, b) => a.date.localeCompare(b.date));
  if (!values.length) return empty('Nessun dato per questa vista.');
  const firstDate = bySession ? sessionTimeline?.[0].date ?? values[0].date : range.start;
  const lastDate = bySession ? sessionTimeline?.at(-1).date ?? values.at(-1).date : range.end;
  const start = parseDay(firstDate).getTime();
  const end = parseDay(lastDate).getTime();
  const secondaryPoints = series.filter(line => line.secondary).flatMap(line => line.points);
  const top = secondaryPoints.length || paceSpeedScale ? 60 : 35;
  const primary = chartAxis(series.filter(line => !line.secondary).flatMap(line => line.points), unit, integerTicks, top, paceSpeedScale);
  const secondary = paceSpeedScale ? { ...primary, ticks: primary.ticks.map(({ value }) => ({ value, label: fmt.format(60 / value) })) } :
    chartAxis(secondaryPoints, secondaryUnit, true, top);
  const left = Math.max(paceSpeedScale ? 144 : 106, primary?.margin ?? 0);
  const right = secondary ? 640 - Math.max(paceSpeedScale ? 100 : 90, secondary.margin) : 612;
  const middle = (left + right) / 2;
  const barIndex = date => {
    if (groupedBars === 'month') return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
    if (groupedBars === 'week') return Date.parse(bucket(date, 'week')) / (7 * 86400000);
    return Date.parse(date) / 86400000;
  };
  const barSlot = groupedBars ? (right - left) / (barIndex(lastDate) - barIndex(firstDate) + 1) : 0;
  const barWidth = groupedBars ? Math.min(20, barSlot * .78 / series.length) : 0;
  const sessionCount = bySession ? sessionTimeline?.length ?? Math.max(...series.map(line => line.points.length)) : 0;
  const x = (date, index) => {
    if (bySession) return sessionCount === 1 ? middle : left + (right - left) * index / (sessionCount - 1);
    return start === end ? middle : left + (right - left) * (parseDay(date).getTime() - start) / (end - start);
  };
  const pointLabel = point => dateRangeLabel(point.date, point.end ?? point.date) + (point.name ? ' · ' + point.name : '');
  const lineUnit = line => line.secondary ? secondaryUnit : unit;
  const pointDetail = (line, point) => `${pointLabel(point)} · ${paceSpeedScale ?
    `${clock(Math.round(point.value * 60))} min/km · ${fmt.format(60 / point.value)} km/h` :
    `${line.name} · ${fmt.format(point.value)} ${lineUnit(line)}`}` +
    (point.sessions ? ` · ${point.sessions} ${point.sessions === 1 ? 'sessione' : 'sessioni'}` : '') +
    (point.partial ? ' · Totale parziale' : '') + (point.note ? ` · ${point.note}` : '');
  const rows = series.flatMap(line => line.points.map(point => ({ date: point.date, label: pointDetail(line, point) })));
  const barGroups = new Map();
  if (groupedBars) for (const [index, line] of series.entries()) {
    for (const point of line.points) {
      if (!barGroups.has(point.date)) barGroups.set(point.date, { end: point.end, points: [] });
      barGroups.get(point.date).points[index] = point;
    }
  }
  const colors = ['#245c4e', '#90509a', '#a34a24'];
  const colorFor = (line, index) => line.color ?? (line.secondary ? colors[2] : colors[index % colors.length]);
  const groupedLabels = [];
  const bars = [...barGroups].sort(([a], [b]) => a.localeCompare(b)).map(([date, group]) => {
    const title = dateRangeLabel(date, group.end ?? date);
    const lines = series.map(({ name }, index) => {
      const point = group.points[index];
      return `${name} · ${point ? `${fmt.format(point.value)} ${unit}${point.partial ? ' (parziale)' : ''}` : 'Nessun dato'}`;
    });
    const label = [title, ...lines].join('\n');
    groupedLabels.push(label);
    const center = left + barSlot * (barIndex(date) - barIndex(firstDate) + .5);
    return `<g class="chart-point macro-day" role="button" tabindex="0" aria-expanded="false" aria-label="${esc([title, ...lines].join(' · '))}" data-point="${esc(label)}">
      <rect class="point-dot macro-day-hit" x="${center - barSlot / 2}" y="${top}" width="${barSlot}" height="${296 - top}" rx="4"/>
      ${group.points.map((point, index) => {
        const height = Math.max(2, primary.y(0) - primary.y(point.value));
        const offset = barWidth * (index - (series.length - 1) / 2);
        return `<rect class="macro-bar" x="${center + offset - barWidth * .44}" y="${primary.y(0) - height}" width="${barWidth * .88}" height="${height}" rx="${Math.min(5, barWidth * .44)}" fill="${colorFor(series[index], index)}" ${point.partial ? 'fill-opacity=".55"' : ''}/>`;
      }).join('')}<title>${esc(label)}</title></g>`;
  }).join('');
  chartData.set(key, groupedBars ? groupedLabels : rows.sort((a, b) => a.date.localeCompare(b.date)).map(row => row.label));
  const grid = primary ?? secondary;
  return `<div class="chart-frame${groupedBars ? ' macro-chart-frame' : ''}">
    <svg class="chart" viewBox="0 0 640 350" role="group" aria-label="Grafico in ${esc(unit)}${secondary ? ' e ' + esc(secondaryUnit) : ''}">
    ${grid.ticks.map(({ value }) => `<line x1="${left}" x2="${right}" y1="${grid.y(value)}" y2="${grid.y(value)}" stroke="#dce5da"/>`).join('')}
    ${primary?.ticks.map(({ value, label }) =>
      `<text class="chart-axis" x="${left - 10}" y="${primary.y(value)}" dominant-baseline="middle" text-anchor="end">${label}</text>`).join('') ?? ''}
    ${secondary ? `<text class="chart-axis" x="${left - 10}" y="27" dominant-baseline="middle" text-anchor="end">${esc(unit)}</text>
      <text class="chart-axis chart-axis-secondary" x="${right + 10}" y="27" dominant-baseline="middle">${esc(secondaryUnit)}</text>
      ${secondary.ticks.map(({ value, label }) =>
        `<text class="chart-axis chart-axis-secondary" x="${right + 10}" y="${secondary.y(value)}" dominant-baseline="middle">${label}</text>`).join('')}` : ''}
    ${groupedBars ? bars : series.map((line, index) => {
      if (!line.points.length) return '';
      const { y } = line.secondary ? secondary : primary;
      const color = colorFor(line, index);
      return `<polyline points="${line.points.map((point, position) => `${x(point.date, point.position ?? position)},${y(point.value)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="3" ${line.dashed ? 'stroke-dasharray="7 5"' : ''}/>
        ${line.points.map((point, position) => {
          const label = esc(pointDetail(line, point));
          return `<g class="chart-point" transform="translate(${x(point.date, point.position ?? position)} ${y(point.value)})" role="button"
            tabindex="0" aria-expanded="false" aria-label="${label}" data-point="${label}">
            <circle class="point-hit" r="15" fill="transparent"/>
            <circle class="point-dot" ${point.partial ? `r="5" fill="#fffefa" stroke="${color}" stroke-width="2"` : `r="4" fill="${color}"`}><title>${label}</title></circle></g>`;
        }).join('')}`;
    }).join('')}
    <text class="chart-axis" x="${secondary ? 12 : left}" y="337">${dateLabel(firstDate)}</text>
    ${firstDate !== lastDate ? `<text class="chart-axis" x="${secondary ? 628 : right}" y="337" text-anchor="end">${dateLabel(lastDate)}</text>` : ''}
    </svg><div class="point-label" role="status" hidden></div></div>
    ${hideLegend ? '' : `<ul class="chart-values">${series.map((line, index) => `<li><span style="color:${colorFor(line, index)}" aria-hidden="true">●</span> ${esc(line.name)} (${esc(paceSpeedScale ? unit + ' e ' + secondaryUnit : lineUnit(line))})</li>`).join('')}
    ${values.some(point => point.partial) ? '<li><span class="chart-axis-secondary" aria-hidden="true">○</span> Totale parziale</li>' : ''}</ul>`}
    <details><summary>Dati del grafico</summary><div data-chart-data>${chartDataPage(key)}</div></details>`;
}

function caloriePoints(range) {
  return state.foods.filter(entry => inRange(entry.date, range)).sort((a, b) => a.date.localeCompare(b.date))
    .flatMap(entry => {
      if (entry.manual !== null) return [{ date: entry.date, value: entry.manual }];
      if (!entry.meals.some(hasMealCalories)) return [];
      const plan = plannedRowsForDiary(entry.date, entry);
      const partial = (planMode(entry.date) === 'custom' && !assignedType(entry.date)) ||
        plan.some(row => !row.logged && !row.skipped) || entry.meals.some(meal => !hasCompleteMealCalories(meal));
      return [{ date: entry.date, value: foodTotal(entry), partial }];
    });
}

function macroStatistics() {
  const range = graphRange(graphFilters.macros);
  const mode = graphFilters.macros.mode;
  const grouping = mode === 'year' || range.days > 62 ? 'month' : mode === 'month' ? 'week' : 'day';
  const entries = state.foods.filter(entry => inRange(entry.date, range)).sort((a, b) => a.date.localeCompare(b.date))
    .map(entry => ({
      date: entry.date,
      items: entry.meals.flatMap(meal => meal.items),
      incomplete: entry.meals.some(meal => !meal.items.length) ||
        (planMode(entry.date) === 'custom' && !assignedType(entry.date)) ||
        plannedRowsForDiary(entry.date, entry).some(row => !row.logged && !row.skipped)
    }));
  const nutrients = [['carbs', 'Carboidrati', '#245c4e'], ['fat', 'Grassi', '#ffd000'], ['protein', 'Proteine', '#90509a']];
  const stats = nutrients.map(([key, name, color]) => {
    const daily = entries.flatMap(entry => {
      const known = entry.items.filter(item => item[key] != null);
      return known.length ? [{ date: entry.date, value: known.reduce((sum, item) => sum + item[key], 0),
        partial: entry.incomplete || known.length !== entry.items.length }] : [];
    });
    const daysLabel = count => `${count} ${count === 1 ? 'giorno' : 'giorni'}`;
    const mean = rows => rows.reduce((sum, row) => sum + row.value, 0) / rows.length;
    const partial = daily.filter(row => row.partial).length;
    const groups = new Map();
    if (grouping !== 'day') for (const point of daily) {
      const start = bucket(point.date, grouping);
      if (!groups.has(start)) groups.set(start, []);
      groups.get(start).push(point);
    }
    const points = grouping === 'day' ? daily : [...groups].map(([date, rows]) => {
      const end = grouping === 'week' ? nextDate(date, 6) : calendarRange('month', date).end;
      return { date: date < range.start ? range.start : date, end: end > range.end ? range.end : end,
        value: mean(rows), partial: rows.some(row => row.partial) };
    });
    const dailyAverage = daily.length ? `${fmt.format(mean(daily))} g al giorno` : 'Nessun dato';
    const coverage = daily.length ? `${daysLabel(daily.length)} con dati${partial ? ` (${partial} ${partial === 1 ? 'parziale' : 'parziali'})` : ''}` : '0 giorni con dati';
    return { name, color, points, dailyAverage, coverage };
  });
  return `<section class="card macro-statistics"><h2>Macronutrienti assunti</h2>${periodControls('macros')}
    <dl class="macro-summary">${stats.map(({ name, color, dailyAverage, coverage }) => `<div style="--macro-color:${color}"><dt>${name}</dt><dd><strong>${dailyAverage}</strong><small>${coverage}</small></dd></div>`).join('')}</dl>
    <p class="muted">${{ day: 'Grammi registrati per giorno.', week: 'Medie giornaliere per settimana, da lunedì a domenica.', month: 'Medie giornaliere per mese.' }[grouping]}</p>
    ${chart('macros', stats, 'g', range, { groupedBars: grouping })}</section>`;
}

function weights() {
  const sorted = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  const edited = sorted.find(row => row.id === weightEdit);
  const points = sorted.map(row => ({ date: row.date, value: row.kg }));
  const range = graphRange(graphFilters.weight);
  const series = [{ name: 'Pesate', points: points.filter(point => inRange(point.date, range)) }];
  const average = showWeightAverage ? averageWeight(points, range) : [];
  const averageName = `Media mobile a ${range.days} ${range.days === 1 ? 'giorno' : 'giorni'}`;
  if (average.length) series.push({ name: averageName, points: average });
  const calories = showWeightCalories ? caloriePoints(range) : [];
  if (calories.length) series.push({ name: 'Calorie assunte', points: calories, secondary: true });
  const calorieAverage = showCalorieAverage ? averageWeight(caloriePoints({ start: nextDate(range.start, 1 - range.days), end: range.end })
    .filter(point => !point.partial), range) : [];
  if (calorieAverage.length) series.push({ name: `Media calorie a ${range.days} giorni`, points: calorieAverage, secondary: true, color: '#76512d', dashed: true });
  const weightOption = (label, key, active) =>
    `<button type="button" class="secondary weight-option" data-action="toggle-weight-option" data-key="${key}" aria-pressed="${active}"><span aria-hidden="true">${active ? '✓' : ''}</span>${label}</button>`;
  return `${intro('Peso corporeo')}<div class="stack">
    <form class="card" id="weight-form"><h2>${edited ? 'Modifica pesata' : 'Aggiungi pesata'}</h2><div class="fields">
    ${required(field('Data', 'date', edited?.date ?? day(), 'type="date"'))}${required(numeric('Peso (kg)', 'kg', edited?.kg, .1, 'any'))}
    <button type="submit">Salva pesata</button>${edited ? button('Annulla', 'cancel-weight') : ''}</div></form>
    <section class="card"><div class="card-menu-heading" id="weight-chart-options"><h2>Andamento</h2>
      ${actionMenu('Andamento', weightOption('Media mobile del peso', 'average', showWeightAverage),
        weightOption('Calorie assunte', 'calories', showWeightCalories),
        weightOption('Media mobile delle calorie', 'calorie-average', showCalorieAverage))}</div>
      ${periodControls('weight')}
      ${showWeightAverage && !average.length ? empty('Servono almeno due pesate nella finestra di calcolo.') : ''}
      ${showWeightCalories && !calories.length ? empty('Nessuna caloria registrata nel periodo scelto.') : ''}
      ${showCalorieAverage && !calorieAverage.length ? empty('Servono almeno due giornate con un totale calorico completo.') : ''}
      <div id="weight-chart">${chart('weight', series, 'kg', range, { secondaryUnit: 'kcal' })}</div></section>
    ${macroStatistics()}
    <section class="card">${historyHeading('Storico pesate', 'weight', sorted.length)}<div ${expandedHistories.has('weight') ? '' : 'hidden'}>${historyList(sorted.reverse(), 'weight', row =>
      `<div class="entry card-menu-heading"><span><strong>${fmt.format(row.kg)} kg</strong> · ${dateLabel(row.date)}</span>
      ${actionMenu('pesata', button('Modifica', 'edit-weight', row.id), button('Elimina', 'delete-weight', row.id, 'danger'))}</div>`, 'Nessuna pesata ancora.')}</div></section></div>`;
}

const nutritionEntry = () => state.foods.find(entry => entry.date === nutritionDate);
function ensureNutrition() {
  const existing = nutritionEntry();
  if (existing) return existing;
  const entry = { id: id(), date: nutritionDate, manual: null, meals: [] };
  state.foods.push(entry);
  return entry;
}

const weekdays = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const weekDaysInOrder = [1, 2, 3, 4, 5, 6, 0];
const weekdayGrid = (label, action, selected) => `<div class="weekday-picker weekday-grid" role="group" aria-label="${label}">${weekDaysInOrder.map(index =>
  `<button type="button" class="secondary" data-action="${action}" data-key="${index}" aria-label="${weekdays[index]}" aria-pressed="${index === selected}">
    <span class="weekday-full">${weekdays[index]}</span><span class="weekday-short">${weekdays[index].slice(0, 3)}</span>
  </button>`).join('')}</div>`;
const weekdayDate = (reference, index) => nextDate(bucket(reference, 'week'), (index + 6) % 7);

function scheduledWorkouts(date) {
  return state.workoutProgram.filter(slot => slot.weekday === weekday(date)).flatMap(slot => {
    const source = state.routines.find(item => item.id === slot.routineId);
    if (!source) return [];
    return [{ ...slot, template: source }];
  });
}

function routineSnapshot(workout) {
  const ids = new Set(workout.exercises.map(exercise => exercise.catalogId));
  return { workout: structuredClone(workout), profiles: structuredClone(workoutCatalog().filter(profile => ids.has(profile.id))) };
}

const planDate = index => weekdayDate(nutritionDate, index);
const planRows = date => mealsForDate(state.mealPlan, date);
const planMode = date => mealPlanMode(state.mealPlanModes, date);
const assignedType = date => state.mealDayAssignments.find(item => item.id === date)?.dayType ?? '';
const plannedRowsForDiary = (date, diary) => mealsForDate(state.mealPlan, date, diary,
  planMode(date) === 'custom' ? assignedType(date) : undefined).filter(row =>
  plannedVersion(row.slot, date)?.meal || diary?.planOverrides?.some(item => item.id === row.slot.id && item.meal));
const dailyPlanRows = () => plannedRowsForDiary(nutritionDate, nutritionEntry());
const chosenPlanDate = () => planDate(planDay ?? weekday(nutritionDate));
const selectedPlanType = () => state.mealDayTypes.find(item => item.id === planType) ?? state.mealDayTypes[0];
const editorDate = () => planMode(nutritionDate) === 'custom' ? nutritionDate : chosenPlanDate();
const editorRows = date => planMode(nutritionDate) === 'custom' ?
  mealsForDate(state.mealPlan, date, undefined, selectedPlanType()?.id ?? '') : planRows(date);
const nextMealOrder = date => planRows(date).reduce((max, row) => Math.max(max, row.order + 1), 0);

function copyDayForm(kind, source) {
  const meals = kind === 'meals';
  return `<details class="copy-day"><summary>${meals ? 'Copia tutti i pasti del giorno' : 'Copia tutte le schede del giorno'}</summary>
    <form class="stack" id="copy-${kind}-day">
      <fieldset><legend>Copia da ${weekdays[source]} a</legend><div class="weekday-picker">${weekDaysInOrder
        .filter(index => index !== source).map(index =>
          `<label class="inline"><input type="checkbox" name="target" value="${index}"> ${weekdays[index]}</label>`).join('')}</div></fieldset>
      <small>${meals ? 'Le copie si aggiungono al piano dalla data di ogni giorno selezionato.' :
        'Le schede vengono aggiunte ai giorni selezionati del programma.'}</small>
      <div class="actions"><button type="submit">Copia nei giorni selezionati</button></div>
    </form></details>`;
}

function workoutEffortSummary(effort, id) {
  const bands = [['nearLimit', 'RIR 0–1'], ['demanding', 'RIR oltre 1 fino a 3'], ['moderate', 'RIR oltre 3'], ['missing', 'Sforzo non indicato']];
  return `<details class="weekly-design-section" id="${id}" ${$('#' + id)?.open ? 'open' : ''}>
    <summary>Sforzo previsto</summary>
    ${Object.values(effort).some(Boolean) ? `<ul class="chart-values effort-rows">${bands.map(([key, label]) =>
      `<li><span>${label}</span><strong>${fmt.format(effort[key])} serie</strong></li>`).join('')}</ul>
      <small>RIR indica le ripetizioni in riserva. Per raggruppare le serie con RPE, FitLog usa la convenzione RIR = 10 − RPE.</small>` :
      empty('Nessuna serie di lavoro da analizzare.')}</details>`;
}

function workoutDesignIssues(issues, fallback) {
  return issues.length ? `<ul class="design-issues">${issues.map(({ level, message, workout, weekday }) =>
    `<li><strong>${level === 'error' ? 'Da correggere' : 'Da valutare'}</strong> · ${esc(message)}
    ${weekday === undefined ? '' : `<small>${weekdays[weekday]}${workout ? ` · ${esc(workout.name)}` : ''}</small>`}
    ${workout?.sourceRoutineId ? button('Dettagli', 'edit-routine', workout.sourceRoutineId) : ''}</li>`).join('')}</ul>` : empty(fallback);
}

function weeklyDesignSettings(settings) {
  return `<details class="weekly-design-section" id="weekly-design-settings" ${$('#weekly-design-settings')?.open ? 'open' : ''}>
    <summary>Criteri personali</summary>
    <form class="stack" id="weekly-design-form">
      <div class="fields">
        <div class="criterion-field">
          ${numeric('Intervallo minimo (giorni)', 'minRecoveryDays', settings.minRecoveryDays, 1, 1, 7)}
          <small>Inserisci quanti giorni vuoi lasciare tra due stimoli sullo stesso muscolo, anche indiretti. FitLog segnala gli intervalli più brevi. Con 2 giorni, lunedì–martedì genera un avviso e lunedì–mercoledì rispetta il criterio.</small>
        </div>
        <div class="criterion-field">
          ${numeric('Tempo disponibile a seduta (min)', 'maxSessionMinutes', settings.maxSessionMinutes, 1, 1)}
          <small>Inserisci i minuti che hai a disposizione per una seduta. FitLog confronta il limite con la durata stimata e segnala se potresti superarlo.</small>
        </div>
      </div>
      <small>Lascia vuoto un campo per disattivare il relativo controllo. Le soglie per muscolo usano la somma di serie dirette ed equivalenti indirette.</small>
      <div class="weekly-muscle-settings">${Object.entries(muscleGroups).map(([key, label]) => {
        const criteria = settings.muscles[key];
        const expanded = $('#weekly-muscle-' + key)?.open;
        const target = criteria?.min != null || criteria?.max != null ? ' · Soglia impostata' : '';
        return `<details id="weekly-muscle-${key}" ${expanded ? 'open' : ''}>
          <summary>${label}${criteria?.priority ? ' · Priorità' : ''}${target}</summary>
          <div class="fields">
            <div class="criterion-field">${numeric('Minimo settimanale', `min-${key}`, criteria?.min)}
              <small>Inserisci il numero minimo di serie che vuoi programmare per questo muscolo. FitLog segnala se il totale della settimana è sotto la soglia.</small>
            </div>
            <div class="criterion-field">${numeric('Massimo settimanale', `max-${key}`, criteria?.max)}
              <small>Inserisci il numero massimo di serie che vuoi programmare per questo muscolo. FitLog segnala se il totale della settimana supera la soglia.</small>
            </div>
          </div>
          <label class="design-priority-check"><input type="checkbox" name="priority-${key}" ${criteria?.priority ? 'checked' : ''}> Muscolo prioritario</label>
          <small>Spunta la casella se vuoi dare priorità a questo muscolo. FitLog mostra dove compare il primo esercizio diretto in ogni seduta e segnala se manca lavoro diretto.</small>
        </details>`;
      }).join('')}</div>
      <div><button type="submit">Salva criteri</button></div>
    </form>
  </details>`;
}

function workoutWeekScore(analysis, settings) {
  const weights = state.workoutPlanning.weights;
  const result = scoreWorkoutWeek(analysis, settings, weights);
  return `<details id="workout-week-score" class="weekly-design-section" ${$('#workout-week-score')?.open ? 'open' : ''}>
    <summary>Punteggio del programma${result.score !== null ? ` · ${result.score}/100${result.partial ? ' (parziale)' : ''}` : ''}</summary>
    <p class="muted"><small>Il punteggio da 0 a 100 indica quanto le sedute pianificate rispettano i tuoi criteri personali. Inserisci un peso da 0 a 10 per ciascun criterio. Un peso più alto conta di più nella media e 0 disattiva il criterio. Se mancano dati o soglie per un criterio attivo, FitLog lo esclude dalla media e indica che il punteggio è parziale.</small></p>
    ${result.score === null ? empty('Nessun criterio valutabile con i dati disponibili.') : ''}
    <form class="stack" id="workout-score-form">
      <div class="fields">${result.criteria.map(({ key, value, weight }) => `<div>
        ${numeric(scoreCriteria[key], key, weight, 0, 1, 10)}
        <small>${weight === 0 ? 'Disattivato' : value === null ? 'Dati insufficienti o criterio senza soglia' : `${Math.round(value * 100)}/100`}</small>
      </div>`).join('')}</div>
      <div><button type="submit">Salva pesi del punteggio</button></div>
    </form>
  </details>`;
}

function progressionPanel() {
  const eligible = state.routines.filter(workout => workout.exercises.some(row => row.metric === 'load'));
  const workout = eligible.find(row => row.id === progressionRoutineId) ?? eligible[0];
  if (!workout) return empty('Crea una scheda con esercizi a carico per pianificare la progressione.');
  const targets = state.workoutPlanning.targets.flatMap(target => {
    const routine = eligible.find(row => row.id === target.routineId);
    const exercise = routine?.exercises.find(row => row.id === target.exerciseId && row.metric === 'load');
    return exercise ? [{ target, routine, exercise }] : [];
  });
  return `<form id="progression-target-form" class="stack">
    <div class="fields">
      <label>Scheda <select name="routine" data-progression-routine>${options(Object.fromEntries(eligible.map(row => [row.id, row.name])), workout.id)}</select></label>
      <label>Esercizio <select name="exercise" required><option value="">Scegli esercizio</option>
        ${workout.exercises.filter(row => row.metric === 'load').map((exercise, index) => `<option value="${esc(exercise.id)}">${index + 1}. ${esc(exerciseName(exercise))}</option>`).join('')}</select></label>
      ${required(numeric('Ripetizioni minime', 'min', 8, 1, 1))}
      ${required(numeric('Ripetizioni obiettivo', 'max', 12, 1, 1))}
      ${required(numeric('Incremento (kg)', 'increment', 2.5, .01, .01))}
      ${numeric('RIR minimo (facoltativo)', 'minRir', '', 0, .5, 10)}
    </div><div><button type="submit">Salva obiettivo</button></div>
  </form>
  <div class="stack">${targets.map(({ target, routine, exercise }) => {
    const review = progressionReview(target, exercise, state.workouts);
    const messages = { missing: 'Serve una sessione confrontabile e il carico previsto per ogni serie.',
      different: 'L’ultima sessione ha carichi o numero di serie diversi dalla scheda.',
      continue: `${review.reached} su ${review.total} serie hanno raggiunto l’obiettivo. Mantieni il carico e punta alle ripetizioni obiettivo.`,
      ready: `Obiettivo raggiunto. Carichi proposti per serie: ${review.proposal?.map(load => fmt.format(load) + ' kg').join(' / ')}.` };
    return `<div class="entry"><div class="card-menu-heading"><div><strong>${esc(exercise.name)}</strong><small> · ${esc(routine.name)}</small></div>
      ${actionMenu('obiettivo', button('Modifica', 'edit-progression-target', target.id), button('Rimuovi', 'delete-progression-target', target.id, 'danger'))}</div>
      <small>${target.min}–${target.max} rip. · incremento ${fmt.format(target.increment)} kg${target.minRir === null ? '' : ` · RIR minimo ${fmt.format(target.minRir)}`}</small>
      ${review.latest ? `<p>Ultima sessione confrontata · ${dateLabel(review.latest.workout.date)}<br>
        <small>${review.latest.sets.map(set => `${esc(setSummary(set, 'load'))}${set.done === false ? ' (non eseguita)' : ''}`).join(' / ') || 'Nessuna serie di lavoro'}</small></p>` : ''}
      <p>${messages[review.status]}</p>
      ${review.recent.length > 1 ? `<details><summary>Prestazioni recenti</summary><ul class="chart-values">${review.recent.map(entry =>
        `<li><span>${dateLabel(entry.workout.date)}</span><strong>${entry.sets.filter(set => set.done !== false)
          .map(set => esc(setSummary(set, 'load'))).join(' / ') || '—'}</strong></li>`).join('')}</ul></details>` : ''}
      ${review.status === 'ready' ? button('Applica alla scheda', 'apply-progression', target.id, '') : ''}</div>`;
  }).join('')}</div>`;
}

function comparisonChoices() {
  return new Map([
    ...state.routines.map(row => ['r:' + row.id, { workout: row, label: `${row.name} · Attuale` }]),
    ...state.workoutPlanning.versions.map(row => ['v:' + row.id, { ...row.snapshot, label: `${row.snapshot.workout.name} · ${row.name}` }])
  ]);
}

function workoutComparison(leftKey, rightKey) {
  const choices = comparisonChoices();
  const left = choices.get(leftKey);
  const right = choices.get(rightKey);
  if (!left || !right) return empty('Seleziona due schede o versioni da confrontare.');
  if (leftKey === rightKey) return empty('Scegli due elementi diversi.');
  const summarize = ({ workout, profiles }) => analyzeWorkoutDesign(workout, workoutExerciseGroups(workout),
    new Map((profiles ?? workoutCatalog()).map(row => [row.id, row])));
  const a = summarize(left);
  const b = summarize(right);
  const delta = value => `${value > 0 ? '+' : ''}${fmt.format(value)}`;
  const duration = stats => stats.durationHigh ?
    `${Math.ceil(stats.durationLow / 60)}–${Math.ceil(stats.durationHigh / 60)} min${stats.missingDuration ? ' (parziale)' : ''}` : '—';
  const muscles = new Set([...a.muscles, ...b.muscles].map(row => row.key));
  const muscleValue = (stats, key) => {
    const row = stats.muscles.find(row => row.key === key);
    return `${fmt.format(row?.direct ?? 0)} dir. · ${fmt.format(row?.indirect ?? 0)} ind.`;
  };
  const efforts = [plannedEffort(left.workout), plannedEffort(right.workout)];
  const changes = compareWorkoutExercises(left.workout, right.workout);
  const rows = [
    ['Tipologia', left.workout.type, right.workout.type],
    ['Tonnellaggio', `${fmt.format(a.tonnage)} kg`, `${fmt.format(b.tonnage)} kg (${delta(b.tonnage - a.tonnage)} kg)`],
    ['Serie di lavoro', fmt.format(a.sets), `${fmt.format(b.sets)} (${delta(b.sets - a.sets)})`],
    ['Serie senza profilo', fmt.format(a.unassigned), fmt.format(b.unassigned)],
    ['Durata stimata', duration(a), duration(b)],
    ...[['nearLimit', 'RIR 0–1'], ['demanding', 'RIR oltre 1 fino a 3'], ['moderate', 'RIR oltre 3'],
      ['missing', 'Sforzo non indicato']].map(([key, label]) => [label, ...efforts.map(effort => fmt.format(effort[key]))]),
    ...[...muscles].map(key => [muscleGroups[key], muscleValue(a, key), muscleValue(b, key)])
  ];
  return `<div class="workout-comparison-table"><table><thead><tr><th scope="col">Misura</th><th scope="col">${esc(left.label)}</th><th scope="col">${esc(right.label)}</th></tr></thead>
    <tbody>${rows.map(([label, first, second]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(first)}</td><td>${esc(second)}</td></tr>`).join('')}</tbody></table></div>
    ${changes.length ? `<ul>${changes.map(change => `<li>${change.kind} · ${esc(change.name)}</li>`).join('')}</ul>` : empty('Gli esercizi, l’ordine e le relative impostazioni coincidono.')}`;
}

function workoutPlanningPanel() {
  const open = selector => $(selector)?.open ? 'open' : '';
  const choices = { '': 'Scegli', ...Object.fromEntries([...comparisonChoices()].map(([key, row]) => [key, row.label])) };
  const left = $('#compare-workout-left')?.value ?? '';
  const right = $('#compare-workout-right')?.value ?? '';
  return `<details class="card" id="workout-planning" ${open('#workout-planning')}>
    <summary class="card-disclosure-title">Pianificazione e confronto</summary>
    <details class="weekly-design-section" id="progression-planner" ${open('#progression-planner')}><summary>Progressione</summary>
      <p class="muted">Quando tutte le serie raggiungono il limite alto con il carico pianificato, FitLog propone l’incremento. Se applichi la proposta, le ripetizioni ripartono dal limite basso.</p>
      ${progressionPanel()}</details>
    <details class="weekly-design-section" id="workout-comparison" ${open('#workout-comparison')}><summary>Confronta schede e versioni</summary>
      <p class="muted">Per salvare una versione, apri Dettagli di una scheda e scegli Salva versione dal menu ⋯.</p>
      <div class="fields"><label>Prima scheda <select id="compare-workout-left">${options(choices, left)}</select></label>
        <label>Seconda scheda <select id="compare-workout-right">${options(choices, right)}</select></label></div>
      <div id="workout-comparison-result">${workoutComparison(left, right)}</div>
      ${state.workoutPlanning.versions.length ? `<details><summary>Versioni salvate</summary><ul class="chart-values">
        ${state.workoutPlanning.versions.map(row => `<li><span>${esc(row.snapshot.workout.name)} · ${esc(row.name)} · ${dateLabel(row.date)}</span>
          ${button('Elimina', 'delete-workout-version', row.id, 'danger')}</li>`).join('')}</ul></details>` : ''}
    </details>
  </details>`;
}

function weeklyDesignAnalysis() {
  const settings = state.designSettings;
  const catalog = new Map(workoutCatalog().map(entry => [entry.id, entry]));
  const routines = new Map(state.routines.map(row => [row.id, { ...row, sourceRoutineId: row.id }]));
  const analysis = analyzeWorkoutWeek(state.workoutProgram, routines, catalog, workoutExerciseGroups, settings, state.workouts);
  const shortDay = day => weekdays[day].slice(0, 3);
  const gapLabel = gap => `${shortDay(gap.from)} → ${shortDay(gap.to)} · ${gap.days} ${gap.days === 1 ? 'giorno' : 'giorni'}`;
  const listValues = values => values.length ? `<ul>${values.map(value => `<li>${value}</li>`).join('')}</ul>` : '—';
  const dayValues = days => days.length ? `${days.length} gg · ${days.map(shortDay).join(', ')}` : '0 gg';
  const muscleDetails = row => {
    const min = row.limits?.min;
    const max = row.limits?.max;
    const threshold = [min == null ? '' : `Min ${fmt.format(min)}`, max == null ? '' : `Max ${fmt.format(max)}`].filter(Boolean).join(' · ');
    const status = analysis.unassigned ? ' (sulle serie con profilo)' : '';
    return [
      ['Lavoro diretto', dayValues(row.directDays)], ['Solo indiretto', dayValues(row.indirectDays)],
      ['Intervalli', listValues(row.gaps.map(gapLabel))],
      ...(threshold ? [['Soglia di volume', threshold]] : []),
      ...(row.outside ? [['Volume', `${row.outside === 'below' ? 'Sotto il minimo' : 'Sopra il massimo'}${status}`, true]] : []),
      ...(row.closeGaps.length ? [['Intervalli sotto il minimo', listValues(row.closeGaps.map(gapLabel)), true]] : []),
      ...(row.limits?.priority ? [['Priorità muscolare', row.directStimuli.length ?
        `Primo esercizio diretto${listValues(row.directStimuli.map(({ weekday, workout, position }) =>
          `${shortDay(weekday)} ${esc(workout)} (#${position})`))}` : 'Manca lavoro diretto nel programma.', !row.directStimuli.length]] : [])
    ];
  };
  const duration = designDurationRange(analysis.duration.reduce((sum, session) => sum + session.low, 0),
    analysis.duration.reduce((sum, session) => sum + session.high, 0));
  const partialDuration = analysis.duration.filter(session => session.partial).length;
  return `<details class="weekly-design-section" id="weekly-design-analysis" ${$('#weekly-design-analysis')?.open ? 'open' : ''}>
    <summary>Analisi del programma settimanale</summary>
    <p class="muted">Analisi delle schede assegnate da lunedì a domenica. Gli intervalli considerano il calendario, compreso il passaggio alla settimana successiva.</p>
    ${weeklyDesignSettings(settings)}
    <details class="weekly-design-section" id="weekly-design-muscles" ${$('#weekly-design-muscles')?.open ? 'open' : ''}>
      <summary>Valutazione del programma settimanale</summary>
      ${analysis.sessions ? designMeasures([
        ['Sedute pianificate', fmt.format(analysis.sessions)], ['Tonnellaggio', `${fmt.format(analysis.tonnage)} kg`],
        ['Serie di lavoro', fmt.format(analysis.workSets)], ['Durata totale stimata', duration]
      ]) : empty('Assegna almeno una scheda per analizzare la settimana.')}
      ${analysis.missingLoads ? empty(`${fmt.format(analysis.missingLoads)} serie con carico o ripetizioni mancanti, escluse dal tonnellaggio.`) : ''}
      ${partialDuration ? empty(`Durata parziale · dati insufficienti in ${fmt.format(partialDuration)} su ${fmt.format(analysis.sessions)} sedute.`) : ''}
      ${analysis.unassigned ? empty(`${fmt.format(analysis.unassigned)} serie senza profilo muscolare. Frequenza e distribuzione muscolare sono parziali.`) : ''}
      ${analysis.muscles.length ? `<h3>Distribuzione muscolare settimanale</h3>${muscleVolumeList(analysis.muscles, muscleDetails)}` : ''}
    </details>
    ${workoutEffortSummary(analysis.effort, 'weekly-effort')}
    <h3>Validazione del programma</h3>${workoutDesignIssues(analysis.issues, analysis.sessions ? 'Nessuna segnalazione per le schede assegnate.' : 'Nessuna scheda da validare.')}
    ${workoutWeekScore(analysis, settings)}
  </details>`;
}

function workoutProgram() {
  const assignment = $('#program-assignment');
  const selectedRoutine = assignment?.querySelector('select')?.value ?? '';
  const selected = weekday(programDate);
  const routines = new Map(state.routines.map(item => [item.id, item]));
  const slots = scheduledWorkouts(programDate);
  const past = programDate < day();
  return `<section class="card" id="workout-program">
    <div class="row"><div><h2>Programma settimanale</h2><small>Schede organizzate per giorno della settimana</small></div>
      <label>Data <input type="date" id="program-date" value="${programDate}"></label></div>
    ${weekdayGrid('Giorno del programma', 'pick-program-day', selected)}
    <h3>${weekdays[selected]} · ${dateLabel(programDate)}</h3>
    ${slots.length ? slots.map(slot => {
      const template = slot.template;
      const logged = state.workouts.find(item => item.programSlot === slot.id && item.date === programDate);
      const draft = state.draft?.programSlot === slot.id && state.draft.date === programDate;
      const logPast = past && !logged && !draft;
      return `<article class="entry"><div class="card-menu-heading">
        <div><strong>${esc(template.name)}</strong><br><small>${esc(template.type)} · ${template.exercises.length} esercizi${logged ? ' · Completato' : ''}</small></div>
        <div class="heading-primary-action">${logged ? button('Apri sessione', 'edit-workout', logged.id) :
          draft ? button('Riprendi', 'resume', '', '') : programDate === day() ?
            button('Avvia', 'start-program-slot', slot.id, '') : ''}</div>
        ${actionMenu(template.name, button('Rimuovi dal programma', 'remove-program-slot', slot.id, 'danger'))}</div>
        ${logPast ? `<div class="program-entry-record">${button('Registra sessione', 'start-program-slot', slot.id, '')}</div>` : ''}
      </article>`;
    }).join('') + copyDayForm('workouts', selected) : empty('Nessuna scheda assegnata a questo giorno.')}
    <details id="program-assignment" ${assignment?.open ? 'open' : ''}><summary>Assegna una scheda</summary>
    ${routines.size ? `<form class="fields" id="assign-program-routine">
      <label>Scheda <select name="routine" required>${options(Object.fromEntries([['', 'Scegli una scheda'], ...state.routines.map(item =>
        [item.id, item.name])]), selectedRoutine)}</select></label><button type="submit">Assegna al giorno</button></form>` : ''}
    ${button('Crea e assegna una scheda', 'new-program-routine')}</details>
    ${weeklyDesignAnalysis()}
  </section>`;
}

function mealDescription(meal) {
  return `${meal.note ? `<p class="meal-note">${esc(meal.note)}</p>` : ''}
    ${meal.items.length ? `<ul class="meal-items">${meal.items.map(item => `<li>${esc(foodLabel(item))}${item.kcal === null ? '' : ` · ${fmt.format(item.kcal)} kcal`}</li>`).join('')}</ul>` : ''}`;
}

function plannedDay() {
  const rows = dailyPlanRows();
  const pending = rows.filter(row => !row.logged && !row.skipped);
  const known = rows.filter(row => hasMealCalories(row.meal));
  const calories = known.reduce((sum, row) => sum + mealTotal(row.meal), 0);
  const total = known.length ? `${fmt.format(calories)} kcal ${rows.every(row => hasCompleteMealCalories(row.meal)) ? 'previste' : 'previste già note'}` : '';
  return `<section class="card"><div class="row"><div><h2>Pasti previsti</h2>${total ? `<small>${total}</small>` : ''}</div>
    ${pending.length ? button('Conferma tutta la giornata', 'confirm-plan-day', '', '') : ''}</div>
    ${planMode(nutritionDate) === 'custom' ? `<label>Tipo di giornata <select id="daily-meal-type">${options({
      '': 'Da assegnare', ...Object.fromEntries(state.mealDayTypes.map(item => [item.id, item.name]))
    }, assignedType(nutritionDate))}</select></label>` : ''}
    ${rows.length ? rows.map(({ slot, meal, logged, skipped }) => `<article class="entry plan-meal">
      <div class="card-menu-heading"><h3>${esc((logged ?? meal).name)}</h3>
      ${actionMenu(meal.name, button('Modifica', 'edit-daily-plan', slot.id),
        ...(logged ? [] : [button(skipped ? 'Ripristina pasto' : 'Salta pasto', 'toggle-plan-skip', slot.id),
          button('Elimina per oggi', 'delete-daily-plan', slot.id, 'danger')]),
        button('Elimina dal piano', 'delete-recurring-plan', slot.id, 'danger'))}</div>
      <small><span class="meal-status ${logged ? 'done' : skipped ? 'skipped' : 'pending'}">${logged ? 'Registrato' : skipped ? 'Saltato' : 'Da confermare'}</span> · ${mealCalories(logged ?? meal)}</small>
      ${mealDescription(logged ?? meal)}
      ${!logged && !skipped ? button('Conferma pasto', 'confirm-plan-meal', slot.id) : ''}
    </article>`).join('') : empty('Nessun pasto previsto per questo giorno.')}</section>`;
}

function weeklyPlan() {
  const selected = planDay ?? weekday(nutritionDate);
  const date = chosenPlanDate();
  const rows = planRows(date);
  return `<section class="card">
    <div class="card-menu-heading"><div><h2>Piano settimanale</h2><small>Settimana dal ${dateLabel(bucket(nutritionDate, 'week'))}</small></div>
    ${actionMenu('Piano settimanale', button('Importa piano', 'open-file-import', 'meal-plan'), button('Aggiungi pasto previsto', 'new-plan-meal'))}</div>
    ${weekdayGrid('Giorno del piano', 'pick-plan-day', selected)}
    <small>Modifiche valide da ${weekdays[selected].toLowerCase()} ${dateLabel(date)}.</small>
    ${rows.length ? rows.map(({ slot, meal }, index) => `<article class="entry plan-meal">
      <div class="card-menu-heading"><h3>${esc(meal.name)}</h3>
      ${actionMenu(meal.name, button('Modifica', 'edit-weekly-plan', slot.id),
        ...(index > 0 ? [button('Sposta su', 'plan-move-up', slot.id)] : []),
        ...(index < rows.length - 1 ? [button('Sposta giù', 'plan-move-down', slot.id)] : []),
        button('Rimuovi dal piano', 'remove-plan-meal', slot.id, 'danger'))}</div>
      <small>${mealCalories(meal)}</small>${mealDescription(meal)}</article>`).join('') + copyDayForm('meals', selected) : empty('Aggiungi il primo pasto previsto per questo giorno.')}
    ${state.mealPlan.length ? `<details class="copy-day"><summary>Svuota piano</summary>
      <form class="stack" id="clear-meal-plan">
        ${required(field('Rimuovi i pasti dal', 'date', nutritionDate, 'type="date"'))}
        <p>Rimuove i pasti previsti da quella data, in tutti i giorni della settimana. I pasti registrati restano nel diario.</p>
        <div class="actions"><button type="submit" class="danger">Svuota piano</button></div>
      </form></details>` : ''}</section>`;
}

function customMealPlan() {
  const selected = selectedPlanType();
  const rows = selected ? editorRows(nutritionDate) : [];
  const start = bucket(nutritionDate, 'week');
  const days = Object.fromEntries(state.mealDayTypes.map(item => [item.id, item.name]));
  return `<section class="card"><div class="card-menu-heading"><h2>Piano personalizzato</h2>
      ${actionMenu('Piano personalizzato', button('Importa piano', 'open-file-import', 'meal-plan'),
        ...(selected ? [button('Aggiungi pasto previsto', 'new-plan-meal')] : []))}</div>
    <form class="fields" id="new-meal-day-type">${required(field('Nuovo tipo di giornata', 'name', '', 'placeholder="Es. Allenamento" maxlength="80"'))}
      <button type="submit">Crea giornata</button></form>
    ${selected ? `<label>Giornata da configurare <select id="plan-day-type">${options(days, selected.id)}</select></label>
      <form class="fields" id="rename-meal-day-type">${required(field('Nome della giornata', 'name', selected.name))}<button type="submit">Rinomina</button></form>
      <small>Modifiche valide dal ${dateLabel(nutritionDate)}.</small>
      ${rows.length ? rows.map(({ slot, meal }, index) => `<article class="entry plan-meal"><div class="card-menu-heading"><h3>${esc(meal.name)}</h3>
        ${actionMenu(meal.name, button('Modifica', 'edit-weekly-plan', slot.id),
          ...(index ? [button('Sposta su', 'plan-move-up', slot.id)] : []),
          ...(index < rows.length - 1 ? [button('Sposta giù', 'plan-move-down', slot.id)] : []),
          button('Elimina dal piano', 'remove-plan-meal', slot.id, 'danger'))}</div>
        <small>${mealCalories(meal)}</small>${mealDescription(meal)}</article>`).join('') : empty('Aggiungi i pasti di questa tipologia.')}` : empty('Crea una tipologia di giornata per iniziare.')}
    <form id="assign-meal-week" class="stack"><h3>Assegna le giornate · ${dateRangeLabel(start, nextDate(start, 6))}</h3>
      ${Array.from({ length: 7 }, (_, index) => {
        const date = nextDate(start, index);
        const custom = planMode(date) === 'custom';
        return `<label>${weekdays[weekday(date)]} · ${dateLabel(date)} <select name="assignment-${date}" ${custom ? '' : 'disabled'}>
          ${custom ? options({ '': 'Da assegnare', ...days }, assignedType(date)) : '<option>Piano settimanale</option>'}</select></label>`;
      }).join('')}
      <button type="submit">Salva assegnazioni</button></form>
    ${state.mealPlan.some(slot => slot.dayType) ? `<details class="copy-day"><summary>Svuota piano</summary>
      <form class="stack" id="clear-meal-plan">${required(field('Rimuovi i pasti dal', 'date', nutritionDate, 'type="date"'))}
      <button type="submit" class="danger">Svuota piano personalizzato</button></form></details>` : ''}</section>`;
}

function assignMealDay(date, dayType) {
  remove(state.mealDayAssignments, date);
  if (dayType && state.mealDayTypes.some(item => item.id === dayType)) state.mealDayAssignments.push({ id: date, dayType });
}

function planSources(date) {
  const week = bucket(date, 'week');
  return [
    ...state.favorites.map(meal => [`favorite:${meal.id}`, meal, `Preferiti · ${meal.name}`]),
    ...state.mealDayTypes.flatMap(type => mealsForDate(state.mealPlan, date, undefined, type.id)
      .map(({ slot, meal }) => [`plan:${slot.id}`, meal, `${type.name} · ${meal.name}`])),
    ...weekDaysInOrder.flatMap(index => {
      const sourceDate = nextDate(week, (index + 6) % 7);
      if (sourceDate === date) return [];
      return planRows(sourceDate).map(({ slot, meal }) => [`plan:${slot.id}`, meal, `${weekdays[index]} · ${meal.name}`]);
    })
  ];
}

function planMealForm() {
  const { date, mode, meal, scope } = planEditor;
  const sources = planSources(date);
  const scoped = mode === 'daily';
  return `<form class="card" id="plan-meal-form">
    <div class="row"><div><h2>${scoped ? 'Modifica pasto previsto' : 'Pasto del piano alimentare'}</h2>
      <small>${weekdays[weekday(date)]} · ${dateLabel(date)}</small></div>${button('Annulla', 'cancel-plan-edit')}</div>
    ${sources.length ? `<div class="fields"><label>Copia un pasto <select name="source"><option value="">Scegli un pasto</option>
      ${sources.map(([key, , label]) => `<option value="${esc(key)}">${esc(label)}</option>`).join('')}</select></label>
      <button type="button" class="secondary" data-plan-operation value="copy">Copia nell’editor</button></div>` : ''}
    <div class="fields">${required(field('Nome del pasto', 'name', meal.name, 'maxlength="100" placeholder="Es. Colazione"'))}
      ${numeric('Stima del pasto (kcal)', 'kcal', meal.manual)}</div>
    <label>Descrizione <textarea name="note" rows="2" placeholder="Es. Yogurt con avena e frutta">${esc(meal.note)}</textarea></label>
    ${meal.items.length ? '<small>Modifica la quantità per ricalcolare automaticamente i nutrienti già inseriti.</small>' : ''}
    ${meal.items.map((item, index) => `<div class="entry disclosure-with-menu">
      <details ${item.name ? '' : 'open'}><summary>${esc(item.name || 'Nuovo alimento')}</summary>
      ${foodSearch(`-${index}`)}
      <div class="fields">${required(field('Alimento', `item-name-${index}`, item.name))}
        ${portionFields(item, `-${index}`)}
        ${numeric('Energia (kcal)', `item-kcal-${index}`, item.kcal)}${numeric('Proteine (g)', `item-protein-${index}`, item.protein)}
        ${numeric('Carboidrati (g)', `item-carbs-${index}`, item.carbs)}${numeric('Grassi (g)', `item-fat-${index}`, item.fat)}</div></details>
      ${actionMenu('alimento ' + (index + 1), `<button type="button" class="danger" data-plan-operation value="remove-${index}">Elimina alimento</button>`)}
    </div>`).join('')}
    <button type="button" class="secondary" data-plan-operation value="add">Aggiungi alimento</button>
    ${scoped ? `<label>La modifica vale <select name="scope">${options({ day: 'Solo per quel giorno', onward: 'Da quel giorno in poi' }, scope)}</select></label>` : ''}
    <div class="actions"><button type="submit" name="operation" value="save">${scoped ? 'Salva modifica' : 'Salva nel piano settimanale'}</button></div>
  </form>`;
}

function shoppingWeek(id, create = false) {
  const found = state.shoppingChecks.find(week => week.id === id);
  if (found || !create) return found;
  const week = { id, items: [], resolutions: [] };
  state.shoppingChecks.push(week);
  return week;
}

function removeEmptyShoppingWeek(week) {
  if (!week.items.length && !week.resolutions?.length && !week.clearedResolutions?.length &&
      !week.discarded?.length && !week.manualItems?.length) {
    remove(state.shoppingChecks, week.id);
  }
}

function stopShoppingItem(item, weekId) {
  const source = shoppingWeek(item.sourceWeek);
  if (item.sourceWeek === weekId) {
    remove(source.manualItems, item.id);
    removeEmptyShoppingWeek(source);
  } else {
    source.manualItems.find(row => row.id === item.id).untilWeek = weekId;
  }
}

function shoppingList() {
  const start = bucket(shoppingDate ?? nutritionDate, 'week');
  const end = nextDate(start, 6);
  const entries = Array.from({ length: 7 }, (_, index) => {
    const date = nextDate(start, index);
    const diary = state.foods.find(row => row.date === date);
    return plannedRowsForDiary(date, diary).filter(row => !row.skipped)
      .map(row => ({ date, slot: row.slot.id, meal: row.meal }));
  }).flat();
  const week = shoppingWeek(start);
  const resolutions = shoppingResolutionsForWeek(state.shoppingChecks, start);
  const manualItems = manualItemsForWeek(state.shoppingChecks, start);
  const { measured, unmeasured } = shoppingRows(entries, resolutions, week?.discarded, manualItems);
  const checked = new Set(week?.items ?? []);
  const edited = shoppingEditor?.week === start ? shoppingEditor : null;
  const quantity = ({ unit, quantity }) => {
    if (unit === 'g' && quantity >= 1000) return `${fmt.format(quantity / 1000)} kg`;
    if (unit === 'ml' && quantity >= 1000) return `${fmt.format(quantity / 1000)} l`;
    if (unit === 'g' && quantity < 1) return `${fmt.format(quantity * 1000)} mg`;
    const plural = { pezzo: 'pezzi', vasetto: 'vasetti', confezione: 'confezioni', busta: 'buste', lattina: 'lattine',
      bottiglia: 'bottiglie', fetta: 'fette' };
    return `${fmt.format(quantity)} ${quantity === 1 ? unit : plural[unit] ?? unit}`;
  };
  const item = (row, amount, detail, actions) => `<li data-shopping-name="${esc(row.name)}"><div class="shopping-row"><label class="shopping-item">
    <input type="checkbox" data-shopping-item="${esc(row.id)}" ${checked.has(row.id) ? 'checked' : ''}>
    <span><strong>${esc(row.name)}</strong></span><small class="shopping-quantity">${esc(amount)}</small></label>
    ${actions.length ? actionMenu(row.name, ...actions) : ''}</div>${detail ? `<small class="shopping-detail">${detail}</small>` : ''}</li>`;
  const measuredItem = row => item(row, quantity(row),
    row.manualIds.some(key => manualItems.find(item => item.id === key)?.recurring) ? 'Voce ricorrente' : '', [...row.sources.map(source => {
      const { original } = resolutions.find(item => item.id === source);
      return button(row.sources.length === 1 ? 'Modifica nome e quantità' : `Modifica ${esc(original)}`, 'edit-shopping-resolution', source);
    }), ...row.manualIds.flatMap(key => {
      const manual = manualItems.find(item => item.id === key);
      const label = row.manualIds.length === 1 ? 'voce aggiunta' : esc(`${manual.name} · ${fmt.format(manual.quantity)} ${manual.unit}`);
      return [button(`Modifica ${label}`, 'edit-shopping-item', key), button(`Elimina ${label}`, 'delete-shopping-item', key, 'danger')];
    })]);
  const unmeasuredItem = row => item(row, '—', `${dateLabel(row.date)} · ${esc(row.meal)}`, [
    button('Specifica nome e quantità', 'edit-shopping-resolution', row.source),
    button('Elimina voce', 'discard-shopping-item', row.id, 'danger')
  ]);
  const group = (key, title, rows, markup, initiallyOpen = true) => {
    const groupKey = `${start}:${key}`;
    const open = shoppingGroupState.get(groupKey) ?? initiallyOpen;
    return rows.length ? `<details class="shopping-category" data-shopping-group="${esc(groupKey)}" ${open ? 'open' : ''}>
      <summary>${esc(title)} <small>· ${rows.length}</small></summary><ul class="shopping-items">${markup}</ul></details>` : '';
  };
  const pending = measured.filter(row => !checked.has(row.id));
  const missing = unmeasured.filter(row => !checked.has(row.id));
  const purchasedMeasured = measured.filter(row => checked.has(row.id));
  const purchasedMissing = unmeasured.filter(row => checked.has(row.id));
  const purchased = [...purchasedMeasured, ...purchasedMissing];
  const categories = new Map();
  for (const row of pending) {
    const category = shoppingCategory(row.name);
    if (!categories.has(category)) categories.set(category, []);
    categories.get(category).push(row);
  }
  const remaining = pending.length + missing.length;
  return `<section class="card" id="shopping-list" data-week="${start}">
    <div class="row"><div><h2>Lista della spesa</h2><p>${dateRangeLabel(start, end)}</p></div>
      <label>Settimana di riferimento <input type="date" id="shopping-date" value="${shoppingDate ?? nutritionDate}"></label>
      ${button('Aggiungi voce', 'add-shopping-item', '', '')}</div>
    <p id="shopping-remaining" role="status" tabindex="-1">${remaining} ${remaining === 1 ? 'voce da acquistare' : 'voci da acquistare'}</p>
    ${Array.from({ length: 7 }, (_, i) => nextDate(start, i)).some(date => planMode(date) === 'custom' && !assignedType(date)) ?
      '<p class="import-warning">Alcune giornate del piano personalizzato sono ancora da assegnare. La lista potrebbe essere incompleta.</p>' : ''}
    ${edited ? `<form class="stack" id="shopping-resolution">
      <h3>${edited.manual ? (edited.id ? 'Modifica voce aggiunta' : 'Aggiungi voce') : 'Specifica nome e quantità'}</h3>
      ${edited.manual ? '' : `<p>Nome e quantità si applicano a ogni occorrenza di «${esc(edited.original)}» da questa settimana in poi.</p>`}
      <div class="fields">${required(field('Nome', 'name', edited.name))}
        ${portionFields(edited)}
        ${edited.manual ? `<label>Frequenza <select name="recurrence">${options({
          once: 'Una tantum', weekly: 'Ricorrente ogni settimana'
        }, edited.recurring ? 'weekly' : 'once')}</select></label>` : ''}</div>
      <div class="actions"><button type="submit">${edited.manual ? 'Salva voce' : 'Salva quantità'}</button>
        ${button('Annulla', 'cancel-shopping-resolution')}
        ${!edited.manual && resolutions.some(row => row.id === edited.id) ? button('Riporta da verificare da questa settimana', 'reset-shopping-resolution') : ''}</div>
    </form>` : ''}
    ${shoppingCategories.map(category => {
      const rows = categories.get(category) ?? [];
      return group(`category-${category}`, category, rows, rows.map(measuredItem).join(''));
    }).join('')}
    ${group('missing', 'Quantità da verificare', missing, missing.map(unmeasuredItem).join(''))}
    ${!remaining ? empty(purchased.length ? 'Hai spuntato tutte le voci di questa settimana.' : 'Nessuna voce da acquistare per questa settimana.') : ''}
    ${group('purchased', 'Già acquistati', purchased, purchasedMeasured.map(measuredItem).join('') + purchasedMissing.map(unmeasuredItem).join(''), false)}
    </section>`;
}

function nutrition() {
  const tabs = `<div class="actions nutrition-tabs" role="group" aria-label="Viste alimentazione">
    ${Object.entries({ diary: 'Diario giornaliero', plan: planMode(nutritionDate) === 'custom' ? 'Piano personalizzato' : 'Piano settimanale', shopping: 'Lista della spesa' }).map(([tab, title]) =>
      `<button type="button" class="secondary" data-action="nutrition-tab" data-key="${tab}"
      aria-pressed="${tab === nutritionTab}">${title}</button>`).join('')}</div>`;
  const heading = intro('Alimentazione') + tabs;
  if (nutritionTab === 'shopping') return heading + shoppingList();
  const entry = nutritionEntry();
  const meal = entry?.meals.find(item => item.id === mealEdit);
  const meals = entry?.meals ?? [];
  const detailed = meals.reduce((sum, item) => sum + mealTotal(item), 0);
  const macros = meals.flatMap(item => item.items);
  const macroTotals = [['protein', 'Proteine'], ['carbs', 'Carboidrati'], ['fat', 'Grassi']]
    .filter(([key]) => macros.some(item => item[key] !== null))
    .map(([key, label]) => {
      const grams = macros.reduce((sum, item) => sum + (item[key] ?? 0), 0);
      return `<div><dt>${label}</dt><dd>${fmt.format(grams)} g</dd></div>`;
    });
  const dayField = `<label>${nutritionTab === 'plan' ? 'Data di riferimento' : 'Giorno'} <input type="date" id="nutrition-date" value="${nutritionDate}"></label>`;
  if (nutritionTab === 'plan') return `${heading}<div class="stack"><section class="card yellow">${dayField}
    <form class="fields" id="meal-plan-mode"><label>Modalità dal giorno selezionato <select name="mode">${options({
      weekly: 'Settimanale', custom: 'Personalizzata'
    }, planMode(nutritionDate))}</select></label><button type="submit">Applica modalità</button></form></section>
    ${planMode(nutritionDate) === 'custom' ? customMealPlan() : weeklyPlan()}${importPanel('meal-plan')}${planEditor ? planMealForm() : ''}</div>`;
  return `${heading}<div class="stack">
    <section class="card yellow"><div class="row">${dayField}
    <strong>${entry && (entry.manual !== null || meals.some(hasMealCalories)) ? `${fmt.format(foodTotal(entry))} kcal ${entry.manual === null && meals.some(meal => !hasCompleteMealCalories(meal)) ? 'registrate già note' : 'registrate'}` : '— kcal registrate'}</strong></div>
    <form id="nutrition-total" class="fields">${numeric('Totale dichiarato (kcal)', 'kcal', entry?.manual)}
    <button type="submit">Salva totale</button>${entry?.manual != null ? button('Usa somma dei pasti', 'clear-total') : ''}</form>
    ${entry?.manual != null ? `<small>${fmt.format(detailed)} kcal attribuite ai pasti · ${totalLabel(entry.manual, detailed)}</small>` : ''}
    ${macroTotals.length ? `<div><h3 id="macro-heading">Macronutrienti degli alimenti registrati</h3>
      <dl class="macro-totals" aria-labelledby="macro-heading">${macroTotals.join('')}</dl></div>` : ''}</section>
    ${plannedDay()}${planEditor ? planMealForm() : ''}
    <section class="card"><div class="row"><h2>Pasti registrati</h2>${button('Aggiungi pasto', 'new-meal', '', '')}</div>
    ${meals.length ? meals.map(item => `<div class="entry"><div class="card-menu-heading"><div><strong>${esc(item.name || 'Nuovo pasto')}</strong><br><small>${mealCalories(item)} · ${item.items.length} alimenti</small></div>
    ${actionMenu(item.name || 'pasto', button('Apri e modifica', 'edit-meal', item.id), button('Elimina', 'delete-meal', item.id, 'danger'))}</div>
    ${item.note ? `<p class="meal-note">${esc(item.note)}</p>` : ''}</div>`).join('') :
    empty('Puoi registrare un pasto come stima o aggiungere i singoli alimenti.')}</section>
    ${meal ? mealForm(meal) : ''}
    <div class="grid"><section class="card"><h2>Preferiti e ricette</h2>
    ${state.favorites.length ? state.favorites.map(item => `<div class="entry stack"><div class="card-menu-heading"><span>${esc(item.name)} <small>· ${mealCalories(item)}${hasMealCalories(item) ? ' per porzione' : ''}</small></span>
      ${actionMenu(item.name, button('Elimina', 'delete-favorite', item.id, 'danger'))}</div>
      <form class="fields favorite-form"><input type="hidden" name="favorite" value="${esc(item.id)}">
      ${required(numeric('Porzioni', 'portions', 1, .01, 'any', 1000))}
      <button type="submit">Aggiungi</button></form></div>`).join('') : empty('Apri un pasto per salvarlo e riutilizzarlo.')}</section>
    <section class="card"><h2>Copia un pasto passato</h2><form id="copy-meal" class="stack">
    <label>Pasto <select name="source" required><option value="">Scegli un pasto</option>${[...state.foods].sort(byNewest).filter(row => row.date !== nutritionDate)
      .flatMap(row => row.meals.map(item => `<option value="${esc(item.id)}">${dateLabel(row.date)} · ${esc(item.name || 'Pasto')}</option>`)).join('')}</select></label>
    <button type="submit">Copia nel giorno selezionato</button></form></section></div></div>`;
}

function mealForm(meal) {
  const edited = editableFoodPortion(meal.items.find(item => item.id === foodEdit));
  const sum = meal.items.reduce((total, item) => total + item.kcal, 0);
  return `<section class="card" id="meal-editor"><div class="row"><h2>${esc(meal.name || 'Nuovo pasto')}</h2>${button('Chiudi', 'close-meal')}</div>
    <form id="meal-form" class="fields">${required(field('Nome del pasto', 'name', meal.name, 'placeholder="Es. Colazione"'))}
    ${numeric('Stima del pasto (kcal)', 'kcal', meal.manual)}<button type="submit">Salva pasto</button></form>
    ${meal.manual !== null ? `<small>${fmt.format(sum)} kcal dagli alimenti · ${totalLabel(meal.manual, sum)}</small>
    ${button('Usa somma degli alimenti', 'clear-meal-total')}` : ''}
    ${meal.items.map(item => `<div class="entry disclosure-with-menu"><details ${item.id === foodEdit ? 'open' : ''}>
      <summary>${esc(item.name)}</summary>
      ${item.id === foodEdit ? foodForm(edited) : `<p>${esc(foodLabel(item))}${item.kcal === null ? '' : ` · ${fmt.format(item.kcal)} kcal`}</p>
        ${[['protein', 'Proteine'], ['carbs', 'Carboidrati'], ['fat', 'Grassi']].filter(([key]) => item[key] != null)
          .map(([key, label]) => `<p><small>${label} · ${fmt.format(item[key])} g</small></p>`).join('')}
        ${button('Modifica alimento', 'edit-food', item.id)}`}</details>
      ${actionMenu(item.name, button('Modifica', 'edit-food', item.id), button('Elimina', 'delete-food', item.id, 'danger'))}</div>`).join('')}
    ${edited ? '' : foodForm()}
    ${button('Salva nei preferiti / ricette', 'save-favorite')}</section>`;
}

function foodForm(edited) {
  return `<form id="food-form" class="stack"><h3>${edited ? 'Modifica alimento' : 'Aggiungi alimento'}</h3>
      ${edited ? '' : foodSearch()}
      ${edited ? '<small>Quando cambi la quantità, i nutrienti già inseriti vengono ricalcolati.</small>' : ''}
      <div class="fields">${required(field('Alimento', 'name', edited?.name, 'placeholder="Es. Yogurt"'))}
      ${portionFields(edited)}
      ${numeric('Energia (kcal)', 'kcal', edited?.kcal)}${numeric('Proteine (g)', 'protein', edited?.protein)}
      ${numeric('Carboidrati (g)', 'carbs', edited?.carbs)}${numeric('Grassi (g)', 'fat', edited?.fat)}</div>
      <div class="actions"><button type="submit">Salva alimento</button>${edited ? button('Annulla', 'cancel-food') : ''}</div></form>`;
}

function bucket(date, period) {
  if (period === 'month') return `${date.slice(0, 7)}-01`;
  if (period !== 'week') return date;
  const monday = parseDay(date);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return day(monday);
}
const progressMetrics = {
  duration: ['Durata', 'min', row => row.elapsed / 60],
  volume: ['Volume con carico', 'kg × rip.', volume],
  reps: ['Ripetizioni a corpo libero', 'rip.', bodyReps],
  rounds: ['Giri di circuito', 'giri', row => row.completedCircuitRounds ?? row.rounds],
  exerciseTime: ['Tempo degli esercizi', 'min', row => exerciseTime(row) / 60],
  distance: ['Distanza', 'km', distance]
};

function bestCardioWindow(splits, km) {
  let best = Infinity, sum = 0, missing = 0;
  for (const [index, time] of splits.entries()) {
    sum += time;
    if (time <= 0) missing++;
    if (index >= km) {
      const previous = splits[index - km];
      sum -= previous;
      if (previous <= 0) missing--;
    }
    if (index >= km - 1 && !missing) best = Math.min(sum, best);
  }
  return Number.isFinite(best) ? best : null;
}

function cardioRecords(rows) {
  const pace = seconds => `${clock(Math.round(seconds))} min/km`;
  const rules = [
    { label: 'Distanza più lunga', value: gps => gps.meters / 1000, format: value => `${fmt.format(value)} km` },
    { label: 'Chilometro più rapido', value: gps => bestCardioWindow(gps.splits, 1), format: pace, lower: true },
    { label: 'Miglior passo medio (almeno 5 km)', value: gps => gps.meters >= 5000 && gps.seconds > 0 ? gps.seconds / (gps.meters / 1000) : null, format: pace, lower: true },
    { label: 'Migliori 5 km consecutivi', value: gps => bestCardioWindow(gps.splits, 5), format: clock, lower: true },
    { label: 'Migliori 10 km consecutivi', value: gps => bestCardioWindow(gps.splits, 10), format: clock, lower: true },
    { label: 'Velocità di punta', value: gps => gps.peakSpeed, format: value => `${fmt.format(value)} km/h` },
    { label: 'Maggior dislivello positivo', value: gps => gps.ascent, format: value => `${fmt.format(Math.round(value))} m` }
  ];
  return rules.flatMap(rule => {
    let best;
    for (const row of rows) {
      const value = rule.value(row.gps);
      if (value > 0 && (!best || (rule.lower ? value < best.value : value > best.value))) best = { row, value };
    }
    return best ? [{ label: rule.label, value: rule.format(best.value), row: best.row, raw: best.value }] : [];
  });
}

function cardioRecordGroups(rows) {
  const categories = new Map();
  for (const row of rows) {
    if (!cardioEligible(row.gps)) continue;
    const category = cardioCategoryFor(row.gps, row.name);
    const key = category?.id ?? '';
    if (!categories.has(key)) categories.set(key, { name: category?.name ?? 'Senza categoria', rows: [] });
    categories.get(key).rows.push(row);
  }
  return [...categories.values()].map(category => {
    const best = cardioRecords(category.rows);
    return best.length ? `<details class="entry"><summary>${esc(category.name)}</summary>
      <ul class="chart-values cardio-record-list">${best.map(({ label, value, row, raw }) =>
        `<li><div class="card-menu-heading"><span><strong>${label}</strong> · ${value}${label === 'Chilometro più rapido' ? ` · ${fmt.format(3600 / raw)} km/h` : ''}</span>
          ${actionMenu(label, button('Dettagli', 'edit-workout', row.id))}</div>
          <small>${dateLabel(row.date)} · ${esc(row.name)}${row.gps.partial ? ' · GPS parziale' : ''}</small>
          </li>`).join('')}</ul></details>` : '';
  }).join('');
}

function cardioProgress(history, range) {
  const rows = history.filter(row => inRange(row.date, range));
  const totalKm = rows.reduce((sum, row) => sum + row.gps.meters / 1000, 0);
  const totalTime = rows.reduce((sum, row) => sum + row.gps.seconds, 0);
  const points = rows.filter(row => row.gps.meters > 0 && row.gps.seconds > 0)
    .map(row => ({ date: row.date, name: row.name, partial: row.gps.partial, value: row.gps.seconds / (row.gps.meters / 1000) / 60 }));
  const ascent = rows.filter(row => Number.isFinite(row.gps.ascent))
    .map(row => ({ date: row.date, name: row.name, partial: row.gps.partial, value: Math.round(row.gps.ascent) }));
  return `<details class="card" id="cardio-progress" ${$('#cardio-progress')?.open ? 'open' : ''}>
    <summary class="card-disclosure-title">Passo e velocità GPS</summary>
    <label>Categoria cardio <select data-progress="cardio">${options({ '': 'Tutte', ...cardioCategoryOptions('', true), uncategorized: 'Senza categoria' }, progress.cardio)}</select></label>
    ${rows.length ? `<ul class="chart-values"><li>Sessioni <strong>${rows.length}</strong></li><li>Distanza totale <strong>${fmt.format(totalKm)} km</strong></li><li>Tempo attivo <strong>${clock(Math.round(totalTime))}</strong></li></ul>` : ''}
    ${chart('cardio-pace', [{ name: 'Passo e velocità media', points }], 'min/km', range, { bySession: true, secondaryUnit: 'km/h', paceSpeedScale: true })}
    <h3>Dislivello positivo</h3>
    ${ascent.length ? `<ul class="chart-values"><li>Salita totale <strong>${fmt.format(ascent.reduce((sum, point) => sum + point.value, 0))} m</strong></li><li>Sessioni con dislivello <strong>${ascent.length} / ${rows.length}</strong></li></ul>
      ${chart('cardio-ascent', [{ name: 'Dislivello positivo', points: ascent }], 'm', range, { bySession: true, integerTicks: true })}` : empty('Nessuna sessione con dislivello disponibile nel periodo scelto.')}
    <h3>Record del periodo</h3>${cardioRecordGroups(rows) || empty('Nessuna prestazione ammessa ai record nel periodo scelto.')}
    <h3>Record assoluti</h3>${cardioRecordGroups(history) || empty('Nessuna prestazione ammessa ai record nello storico.')}</details>`;
}

const muscleProgressMeasures = {
  total: ['Serie equivalenti', 'serie eq.'], direct: ['Serie dirette', 'serie'],
  indirect: ['Serie indirette equivalenti', 'serie eq.'], frequency: ['Frequenza', 'giorni'],
  load: ['Intensità del carico', '%'], reps: ['Ripetizioni rispetto al riferimento', '%']
};
const cardioMuscleProgressMeasures = {
  total: ['Serie cardio', 'serie cardio'], direct: ['Coinvolgimento principale', 'serie cardio'],
  indirect: ['Coinvolgimento di supporto', 'serie cardio'], frequency: ['Frequenza', 'giorni']
};
const muscleColors = ['#245c4e', '#90509a', '#a34a24', '#2563a6', '#925566', '#597a19', '#b7313e',
  '#6c4a24', '#18777c', '#5747ad', '#ad6117', '#405a68', '#9d3175'];
const hiddenProgressMuscles = new Set();

function addMuscleProgress(target, key, muscle, date) {
  if (!target.has(key)) target.set(key, { ...muscle, days: new Set([date]) });
  else {
    const row = target.get(key);
    for (const [field, value] of Object.entries(muscle)) row[field] += value;
    row.days.add(date);
  }
}

function performedCardioMuscles(workout) {
  const muscles = new Map();
  let unassigned = 0;
  const categoryNamed = name => state.cardioCategories.find(row => normalizeName(row.name) === normalizeName(name));
  const sessionCategory = workout.gps ? cardioCategoryFor(workout.gps, workout.name) : categoryNamed(workout.name);
  for (const exercise of workout.exercises) {
    const count = completed(exercise).filter(set => set.kind !== 'Riscaldamento' &&
      (!exercise.skipped || set.done === true)).length;
    if (!count) continue;
    const category = workout.gps ? sessionCategory : categoryNamed(exercise.name) ?? sessionCategory;
    const profile = cardioMuscleProfile(category);
    if (!profile) {
      unassigned += count;
      continue;
    }
    for (const [groups, field] of [[profile.primary, 'direct'], [profile.support, 'indirect']]) {
      for (const key of groups) {
        const row = muscles.get(key) ?? { direct: 0, indirect: 0 };
        row[field] += count;
        muscles.set(key, row);
      }
    }
  }
  return { muscles, unassigned };
}

function muscleProgressCard(rows, range) {
  const catalog = new Map(workoutCatalog().map(entry => [entry.id, entry]));
  const groups = new Map();
  const totals = new Map();
  const bySession = progress.period === 'session';
  const cardio = progress.muscleType === 'Cardio';
  let unassigned = 0;
  for (const workout of rows) {
    const type = workout.gps ? 'Cardio' : workout.type;
    if (!inRange(workout.date, range) || (progress.muscleType && type !== progress.muscleType)) continue;
    const result = cardio ? performedCardioMuscles(workout) : performedMuscles(workout, catalog, completed);
    unassigned += result.unassigned;
    if (!result.muscles.size) continue;
    const key = bySession ? workout.id : bucket(workout.date, progress.period);
    if (!groups.has(key)) {
      const end = bySession ? workout.date : progress.period === 'week' ? nextDate(key, 6) : calendarRange('month', key).end;
      groups.set(key, { date: bySession ? workout.date : key < range.start ? range.start : key,
        end: end > range.end ? range.end : end, name: bySession ? workout.name : '', muscles: new Map() });
    }
    for (const [muscle, row] of result.muscles) {
      addMuscleProgress(groups.get(key).muscles, muscle, row, workout.date);
      addMuscleProgress(totals, muscle, row, workout.date);
    }
  }
  const timeline = [...groups.values()];
  const measures = cardio ? cardioMuscleProgressMeasures : muscleProgressMeasures;
  const metric = Object.hasOwn(measures, progress.muscleMetric) ? progress.muscleMetric : 'total';
  const relative = metric === 'load' || metric === 'reps';
  const [label, unit] = measures[metric];
  const average = (row, metric) => row[metric + 'Known'] ? 100 * row[metric + 'Sum'] / row[metric + 'Known'] : null;
  const coverage = (row, metric) => `${fmt.format(row[metric + 'Known'])} su ${fmt.format(row[metric + 'Total'])} serie eq.`;
  const series = Object.entries(muscleGroups).flatMap(([key, name], index) => {
    if (!totals.has(key)) return [];
    return [{ key, name, color: muscleColors[index], dashed: index >= 7, points: timeline.flatMap((group, position) => {
      const row = group.muscles.get(key);
      if (!row) return [];
      const value = relative ? average(row, metric) : metric === 'frequency' ? row.days.size :
        metric === 'direct' || metric === 'indirect' ? row[metric] : row.direct + row.indirect;
      if (value === null) return [];
      const involvement = cardio ? `${fmt.format(row.direct)} principali · ${fmt.format(row.indirect)} di supporto` :
        `${fmt.format(row.direct)} dirette · ${fmt.format(row.indirect)} equivalenti indirette`;
      const note = `${involvement} · ${row.days.size} gg${relative ? ' · ' + coverage(row, metric) : ''}`;
      return [{ date: group.date, end: group.end, name: group.name, position, value, note }];
    }) }];
  }).filter(line => line.points.length);
  const visible = series.filter(line => !hiddenProgressMuscles.has(line.key));
  const allVisible = visible.length === series.length;
  const intensityCell = (row, metric) => {
    const value = average(row, metric);
    return value === null ? '—' : `${fmt.format(value)}%<br><small>${coverage(row, metric)}</small>`;
  };
  return `<details class="card" id="muscle-progress" ${$('#muscle-progress')?.open ? 'open' : ''}>
    <summary class="card-disclosure-title">Gruppi muscolari allenati</summary>
    <p class="muted">${cardio ? 'Serie cardio eseguite nel periodo, distinte tra coinvolgimento principale e di supporto.' :
      'Serie di forza eseguite nel periodo. Seleziona Cardio per consultare le serie cardio.'} Il grafico usa il raggruppamento scelto in Andamento degli allenamenti.</p>
    <div class="fields">
      <label>Tipologia <select data-progress="muscleType">${options({ '': 'Tutte', ...choices(types) }, progress.muscleType)}</select></label>
      <label>Misura <select data-progress="muscleMetric">${options(Object.fromEntries(Object.entries(measures).map(([key, [title]]) => [key, title])), metric)}</select></label>
    </div>
    ${unassigned ? empty(`${fmt.format(unassigned)} serie senza profilo muscolare. ${cardio ?
      'Per le sessioni GPS puoi scegliere una categoria con profilo da Categoria e record GPS.' :
      'Puoi collegarle dal menu Modifica nei dettagli della sessione.'}`) : ''}
    ${relative ? '<p class="muted"><small>L’intensità usa il riferimento della serie al momento della registrazione. Le serie senza riferimento restano fuori dalla media.</small></p>' : ''}
    ${visible.length ? chart('muscle-progress', visible, unit, range,
      { bySession, sessionTimeline: timeline, integerTicks: true, hideLegend: true }) :
      series.length ? empty('Seleziona un muscolo nella legenda per mostrare la sua linea.') :
      empty(relative ? `Nessun riferimento registrato per ${label.toLocaleLowerCase('it-IT')} nel periodo.` : 'Nessuna serie eseguita con profilo muscolare nel periodo.')}
    ${series.length ? `<ul class="chart-values muscle-chart-legend" aria-label="Muscoli visibili nel grafico">${series.map(line =>
      `<li><button type="button" class="secondary" data-action="toggle-progress-muscle" data-key="${line.key}" aria-pressed="${!hiddenProgressMuscles.has(line.key)}">
        <span style="color:${line.color}" aria-hidden="true">●</span>${esc(line.name)}</button></li>`).join('')}
      <li><button type="button" class="secondary muscle-legend-visibility" data-action="toggle-progress-muscle" data-key="all"
        aria-label="Tutte le linee" aria-pressed="${allVisible}" title="${allVisible ? 'Nascondi tutte le linee' : 'Mostra tutte le linee'}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>
          ${allVisible ? '' : '<path d="M3 3l18 18"/>'}
        </svg></button></li></ul>` : ''}
    ${totals.size ? `<details><summary>Riepilogo del periodo</summary><div class="workout-comparison-table"><table>
      <thead><tr><th scope="col">Muscolo</th><th scope="col">${cardio ? 'Principali' : 'Dirette'}</th><th scope="col">${cardio ? 'Di supporto' : 'Indirette eq.'}</th><th scope="col">Giorni</th>
        ${cardio ? '' : '<th scope="col">Intensità carico</th><th scope="col">Ripetizioni relative</th>'}</tr></thead>
      <tbody>${[...totals].map(([key, row]) => `<tr><th scope="row">${muscleGroups[key]}</th><td>${fmt.format(row.direct)}</td>
        <td>${fmt.format(row.indirect)}</td><td>${row.days.size}</td>${cardio ? '' :
          `<td>${intensityCell(row, 'load')}</td><td>${intensityCell(row, 'reps')}</td>`}</tr>`).join('')}</tbody>
      </table></div></details>` : ''}
  </details>`;
}

function charts() {
  const range = graphRange(graphFilters.training);
  const rows = [...state.workouts].sort((a, b) => a.date.localeCompare(b.date));
  const matchingType = rows.filter(row => !progress.type || row.type === progress.type);
  const selected = matchingType.filter(row => inRange(row.date, range));
  const totals = Object.entries(progressMetrics).flatMap(([key, [label, unit, measure]]) => {
    if (key === 'duration') return [];
    const total = selected.reduce((sum, row) => sum + measure(row), 0);
    return total > 0 ? [`<li>${label} <strong>${fmt.format(total)} ${unit}</strong></li>`] : [];
  });
  const [, unit, measure] = progressMetrics[progress.metric];
  const data = new Map();
  const bySession = progress.period === 'session';
  if (!bySession) {
    for (const row of selected) {
      const key = bucket(row.date, progress.period);
      if (!data.has(key)) {
        const end = progress.period === 'week' ? nextDate(key, 6) : calendarRange('month', key).end;
        data.set(key, { date: key < range.start ? range.start : key, end: end > range.end ? range.end : end, value: 0, sessions: 0 });
      }
      const point = data.get(key);
      point.value += measure(row);
      point.sessions++;
    }
  }
  const series = bySession ? selected.map(row => ({ date: row.date, value: measure(row), name: row.name })) : [...data.values()];
  const exerciseKey = item => JSON.stringify([item.name.trim().toLowerCase(), item.metric]);
  const exercises = new Map();
  matchingType.flatMap(row => row.exercises).forEach(item => exercises.set(exerciseKey(item), `${item.name} · ${metrics[item.metric]}`));
  const distanceExercise = JSON.parse(progress.exercise || '[]')[1] === 'distance';
  const filteredCardio = row => !progress.cardio ||
    (cardioCategoryFor(row.gps, row.name)?.id ?? 'uncategorized') === progress.cardio;
  const byPace = distanceExercise && progress.exerciseCardio === 'pace';
  const better = byPace ? (candidate, best) => !best || candidate.value < best.value : betterRecord;
  const records = matchingType.flatMap(row => row.exercises.filter(item => exerciseKey(item) === progress.exercise)
    .flatMap(item => completed(item).flatMap(set => {
      const key = { load: 'load', reps: 'reps', time: 'seconds', distance: 'distance' }[item.metric];
      if (set[key] === '') return [];
      const partial = row.gps?.partial ?? false;
      const eligible = !row.gps || cardioEligible(row.gps);
      if (distanceExercise && progress.exerciseCardio !== 'distance') {
        if (!(set.distance > 0 && set.seconds > 0)) return [];
        return [{ date: row.date, value: byPace ? set.seconds / set.distance / 60 : set.distance * 3600 / set.seconds,
          unit: byPace ? 'min/km' : 'km/h', note: setSummary(set, item.metric), partial, eligible }];
      }
      const unit = { load: 'kg', reps: 'rip.', time: 's', distance: 'km' }[item.metric];
      return [{ date: row.date, value: set[key], repetitions: item.metric === 'load' ? Number(set.reps) : 0, unit, note: setSummary(set, item.metric), partial, eligible }];
    })));
  const bestByDay = new Map();
  for (const record of records) {
    if (!inRange(record.date, range)) continue;
    if (better(record, bestByDay.get(record.date))) bestByDay.set(record.date, record);
  }
  const record = records.reduce((best, item) => item.eligible && better(item, best) ? item : best, null);
  const cardio = rows.filter(row => row.gps && filteredCardio(row));
  const exerciseValue = distanceExercise && progress.exerciseCardio !== 'distance' && record ?
    ` · ${byPace ? clock(Math.round(record.value * 60)) : fmt.format(record.value)} ${record.unit}` : '';
  return `${intro('Progressi')}<div class="stack"><section class="card">${periodControls('training')}</section>
    <section class="card"><h2>Andamento degli allenamenti</h2>
    <div class="fields"><label>Tipologia <select data-progress="type">${options({ '': 'Tutte', ...choices(types) }, progress.type)}</select></label>
    <label>Raggruppa per <select data-progress="period">${options({ session: 'Sessione', week: 'Settimana', month: 'Mese' }, progress.period)}</select></label>
    <label>Misura <select data-progress="metric">${options(Object.fromEntries(Object.entries(progressMetrics).map(([key, [label]]) => [key, label])), progress.metric)}</select></label></div>
    ${totals.length ? `<ul class="chart-values" aria-label="Totali degli allenamenti filtrati">${totals.join('')}</ul>` : ''}
    ${chart('training', [{ name: progressMetrics[progress.metric][0], points: series }], unit, range, { bySession, integerTicks: true })}</section>
    <section class="card"><h2>Progressi per esercizio</h2>
    <label>Esercizio <select data-progress="exercise">${options({ '': 'Scegli esercizio', ...Object.fromEntries(exercises) }, progress.exercise)}</select></label>
    ${distanceExercise ? `<label>Misura cardio <select data-progress="exerciseCardio">${options({ distance: 'Distanza', ...cardioMeasures }, progress.exerciseCardio)}</select></label>` : ''}
    ${record ? `<p><strong>Record personale nello storico</strong>${exerciseValue} · ${esc(record.note)} · ${dateLabel(record.date)}${record.partial ? ' · GPS parziale' : ''}</p>` : ''}
    ${records.length ? chart('exercise', [{ name: 'Miglior serie del giorno', points: [...bestByDay.values()] }], records[0].unit, range,
      { integerTicks: !distanceExercise || progress.exerciseCardio === 'distance', ...(byPace ? { paceSpeedScale: true, secondaryUnit: 'km/h' } : {}) }) :
      empty(progress.exercise ? 'Nessuna serie disponibile per questo esercizio e questa misura.' : 'Seleziona un esercizio con serie registrate.')}</section>
    ${muscleProgressCard(rows, range)}
    ${cardioProgress(cardio, range)}</div>`;
}

function upcomingAppointments() {
  const now = new Date();
  return [...state.appointments].filter(item => new Date(`${item.date}T${item.time}`) >= now)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}

const appointmentReminders = { day: '1 giorno prima', week: '1 settimana prima', off: 'Disattivato' };
const appointmentReminderDialog = $('#appointment-reminder');
let shownAppointments = [];

function checkReminders() {
  if (!ready || !writable || document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return;
  const now = Date.now();
  shownAppointments = upcomingAppointments().filter(item => {
    const days = { day: 1, week: 7 }[item.reminder];
    return days && !item.reminderSeen && now >= Date.parse(`${nextDate(item.date, -days)}T${item.time}`);
  });
  if (!shownAppointments.length) return checkBackupReminder();
  $('#appointment-reminder-items').innerHTML = shownAppointments.map(item =>
    `<li><strong>${esc(item.title)}</strong><br>${dateLabel(item.date)} · ${esc(item.time)}${item.place ? `<br>${esc(item.place)}` : ''}</li>`).join('');
  appointmentReminderDialog.returnValue = 'dismiss';
  appointmentReminderDialog.showModal();
}

appointmentReminderDialog.addEventListener('close', () => {
  for (const item of shownAppointments) if (state.appointments.includes(item)) item.reminderSeen = true;
  shownAppointments = [];
  persist(false);
  if (appointmentReminderDialog.returnValue === 'agenda') {
    if (page() !== 'agenda') location.hash = 'agenda';
    else $('#upcoming-appointments')?.scrollIntoView({ block: 'nearest' });
  }
});

function agenda() {
  const edited = state.appointments.find(item => item.id === appointmentEdit);
  const appointments = [...state.appointments].sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  const upcoming = new Set(upcomingAppointments().map(item => item.id));
  const rows = list => list.length ? list.map(item => `<article class="entry">
    <div class="card-menu-heading"><h3>${esc(item.title)}</h3>
    ${actionMenu(item.title, button('Esporta ICS', 'export-appointment', item.id), button('Modifica', 'edit-appointment', item.id),
      button('Elimina', 'delete-appointment', item.id, 'danger'))}</div><p>${dateLabel(item.date)} · ${esc(item.time)}</p>
    ${item.place ? `<small>${esc(item.place)}</small>` : ''}${item.note ? `<p class="meal-note">${esc(item.note)}</p>` : ''}
    ${upcoming.has(item.id) && item.reminder && item.reminder !== 'off' ? `<p><small>Promemoria · ${item.reminderSeen ? 'Visualizzato' : appointmentReminders[item.reminder]}</small></p>` : ''}
    </article>`).join('') : empty('Nessun appuntamento.');
  return `${intro('Agenda')}<div class="stack">
    <details class="card" ${edited ? 'open' : ''}><summary class="card-disclosure-title">${edited ? 'Modifica appuntamento' : 'Nuovo appuntamento'}</summary>
    <form id="appointment-form" class="stack">
      ${required(field('Titolo', 'title', edited?.title, 'placeholder="Es. Nutrizionista"'))}
      <input type="hidden" name="date" value="${esc(edited?.date ?? day())}">
      <input type="hidden" name="time" value="${esc(edited?.time ?? '')}">
      <div><label for="open-appointment-picker">Data e ora</label>
      <button type="button" class="secondary appointment-date-button" id="open-appointment-picker" data-action="appointment-picker">
        <span id="appointment-date-label">${dateLabel(edited?.date ?? day())}${edited?.time ? ' · ' + esc(edited.time) : ' · Imposta l’ora'}</span>
      </button></div>
      <label>Promemoria <select name="reminder">${options(appointmentReminders, edited ? edited.reminder ?? 'off' : 'day')}</select></label>
      ${field('Luogo', 'place', edited?.place)}<label>Note <textarea name="note" rows="2">${esc(edited?.note)}</textarea></label>
      <div class="actions"><button type="submit">Salva appuntamento</button>${edited ? button('Annulla', 'cancel-appointment') : ''}</div></form></details>
    <section class="card" id="upcoming-appointments"><h2>Prossimi appuntamenti</h2>${rows(appointments.filter(item => upcoming.has(item.id)))}</section>
    <section class="card"><h2>Appuntamenti passati</h2>${rows(appointments.filter(item => !upcoming.has(item.id)).reverse())}</section></div>`;
}

const appointmentPicker = $('#appointment-picker');
const appointmentPickerForm = $('#appointment-picker-form');
let appointmentPickerDate = '';
let appointmentPickerMonth = '';

function renderAppointmentCalendar() {
  const first = parseDay(appointmentPickerMonth);
  const month = first.getMonth();
  const last = parseDay(appointmentPickerMonth);
  last.setMonth(month + 1, 0);
  const count = last.getDate();
  const offset = (first.getDay() + 6) % 7;
  $('#picker-month-label').textContent = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(first);
  $('#picker-calendar').innerHTML = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(name =>
    `<small aria-hidden="true">${name}</small>`).join('') +
    '<span></span>'.repeat(offset) + Array.from({ length: count }, (_, index) => {
      const date = nextDate(appointmentPickerMonth, index);
      return `<button type="button" class="secondary" data-picker-date="${date}" aria-label="${dateLabel(date)}"
        aria-pressed="${date === appointmentPickerDate}" ${date === day() ? 'aria-current="date"' : ''}>${index + 1}</button>`;
    }).join('');
}

function openAppointmentPicker() {
  const form = $('#appointment-form');
  if (!form) return;
  appointmentPickerDate = form.elements.date.value || day();
  appointmentPickerMonth = appointmentPickerDate.slice(0, 7) + '-01';
  const now = new Date();
  const [hour, minute] = form.elements.time.value ? form.elements.time.value.split(':') : [now.getHours(), now.getMinutes()];
  appointmentPickerForm.elements.hour.value = String(hour).padStart(2, '0');
  appointmentPickerForm.elements.minute.value = String(minute).padStart(2, '0');
  renderAppointmentCalendar();
  appointmentPicker.showModal();
  appointmentPicker.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

appointmentPicker.addEventListener('click', event => {
  const date = event.target.closest('[data-picker-date]');
  const month = event.target.closest('[data-month-step]');
  if (date) {
    appointmentPickerDate = date.dataset.pickerDate;
    renderAppointmentCalendar();
    appointmentPicker.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  if (month) {
    const first = parseDay(appointmentPickerMonth);
    first.setMonth(first.getMonth() + Number(month.dataset.monthStep));
    if (first.getFullYear() < 1 || first.getFullYear() > 9999) return;
    appointmentPickerMonth = day(first);
    renderAppointmentCalendar();
  }
});
$('#cancel-appointment-picker').addEventListener('click', () => appointmentPicker.close());
appointmentPickerForm.addEventListener('submit', event => {
  event.preventDefault();
  const form = $('#appointment-form');
  if (!form) return appointmentPicker.close();
  const time = [appointmentPickerForm.elements.hour.value, appointmentPickerForm.elements.minute.value]
    .map(value => String(Number(value)).padStart(2, '0')).join(':');
  form.elements.date.value = appointmentPickerDate;
  form.elements.time.value = time;
  $('#appointment-date-label').textContent = `${dateLabel(appointmentPickerDate)} · ${time}`;
  appointmentPicker.close();
});

function exportAppointment(item) {
  const escapeIcs = text => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, char => '\\' + char);
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const start = item.date.replaceAll('-', '') + 'T' + item.time.replace(':', '') + '00';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FitLog//Agenda//IT', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', 'UID:' + encodeURIComponent(item.id) + '@fitlog', 'DTSTAMP:' + stamp, 'DTSTART:' + start, 'SUMMARY:' + escapeIcs(item.title),
    'LOCATION:' + escapeIcs(item.place), 'DESCRIPTION:' + escapeIcs(item.note), 'END:VEVENT', 'END:VCALENDAR'];
  const encoder = new TextEncoder();
  const folded = lines.map(line => {
    let result = '';
    let bytes = 0;
    for (const char of line) {
      const length = encoder.encode(char).length;
      if (bytes + length > 75) {
        result += '\r\n ';
        bytes = 1;
      }
      result += char;
      bytes += length;
    }
    return result;
  });
  download(`fitlog-appuntamento-${item.date}.ics`, folded.join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
}

function exportBackup() {
  const status = state.backupStatus;
  status.lastExport = Date.now();
  status.snoozeUntil = null;
  download(`fitlog-${day()}.json`, JSON.stringify(state, null, 2), 'application/json');
  if (writable) persist(false);
  if (page() === 'dati') render();
}

const backupDialog = $('#backup-dialog');
function checkBackupReminder() {
  if (!ready || !writable || document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return;
  const status = state.backupStatus;
  const interval = { weekly: 7, monthly: 30, off: 0 }[status.frequency ?? 'weekly'];
  if (!interval) return;
  const now = Date.now();
  const since = status.lastExport ?? status.firstChange;
  if (since === null || status.lastChange === null || (status.lastExport !== null && status.lastChange <= status.lastExport) ||
      now < since + interval * 86400000 || now < (status.snoozeUntil ?? 0)) return;
  backupDialog.returnValue = 'later';
  backupDialog.showModal();
}
backupDialog.addEventListener('close', () => {
  if (backupDialog.returnValue === 'export') exportBackup();
  else {
    state.backupStatus.snoozeUntil = Date.now() + 86400000;
    persist(false);
  }
});

function dati() {
  const settings = state.interfaceSettings;
  const visibilityChoices = (name, labels, hidden) => Object.entries(labels).map(([key, title]) =>
    `<label class="inline"${name === 'sections' ? ` title="${title}"` : ''}><input type="checkbox" name="${name}" value="${key}" ${hidden.includes(key) ? '' : 'checked'}${name === 'sections' ? ` aria-label="${title}"` : ''}>${name === 'sections' ? sectionIcons[key] : `<span>${title}</span>`}</label>`).join('');
  return `${intro('I tuoi dati', 'Lo storico è salvato in questo browser.')}<div class="grid">
    ${android ? '<section class="card"><h2>FitLog Android</h2><p>App installata. Il GPS funziona anche a schermo spento.</p></section>' : `<section class="card"><h2>App Android</h2><p>Scarica FitLog per usare il GPS anche con lo schermo spento. Per trasferire il diario esporta il backup JSON e ripristinalo nell’app Android.</p>${apkLink}</section>`}
    <section class="card"><h2>Esporta</h2><p>Salva una copia completa o apri i dati in un foglio di calcolo.</p>
      <small>${state.backupStatus.lastExport ? 'Ultimo export avviato · ' + new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(state.backupStatus.lastExport) : 'Nessun export registrato.'}</small><div class="actions">
      ${button('Backup JSON', 'export-json', '', '')}${button('Esporta CSV', 'export-csv')}</div></section>
    <form class="card" id="backup-settings"><h2>Promemoria backup</h2>
      <label>Frequenza <select name="frequency">${options({
        weekly: 'Settimanale (7 giorni)', monthly: 'Mensile (30 giorni)', off: 'Disattivato'
      }, state.backupStatus.frequency ?? 'weekly')}</select></label>
      <p class="backup-settings-description">Il promemoria appare quando FitLog è aperta e ci sono modifiche da conservare.</p>
      <button type="submit">Salva impostazione</button></form>
    <form class="card" id="interface-settings"><h2 tabindex="-1">Personalizza interfaccia</h2>
      <p>Seleziona ciò che vuoi tenere in evidenza. Le sezioni tolte dalla barra sono accessibili da Altro.</p>
      <div class="visibility-options">
        <fieldset><legend>Barra inferiore</legend><div class="visibility-icons">${visibilityChoices('sections', navigationSections, settings.hiddenSections)}</div></fieldset>
        <fieldset class="visibility-cards"><legend>Card di Oggi</legend>${visibilityChoices('cards', homeCards, settings.hiddenCards)}</fieldset>
      </div>
      <button type="submit">Salva preferenze</button></form>
    <form class="card" id="import-form"><h2>Ripristina da backup</h2><p>Il ripristino sostituisce i dati presenti, compresa la sessione in corso.</p>
    <label>File di backup <input type="file" name="backup" accept=".json,application/json" required></label><button type="submit">Ripristina</button></form></div>`;
}

function installCard() {
  if (android) return '<section class="card" id="install-card"><h2>FitLog Android</h2><p>App installata sul dispositivo.</p></section>';
  const installed = standalone.matches || navigator.standalone || installedHere;
  const instructions = appleMobile ?
    'In Safari, tocca Condividi, poi Aggiungi alla schermata Home e attiva Apri come app web.' :
    'Apri il menu del browser e cerca Installa app o Aggiungi alla schermata Home. In Safari su Mac, usa File → Aggiungi al Dock.';
  return `<section class="card" id="install-card"><h2>Installa FitLog</h2>
    ${installed ? '<p role="status">FitLog è installata su questo dispositivo.</p>' : `
      <p>Aggiungi FitLog alle tue app per aprire il diario in una finestra dedicata.</p>
      ${installPrompt ? button('Installa FitLog', 'install-app', '', '') : `<p>${instructions}</p>`}`}
    ${button('Approfondisci', 'open-info', 'install')}${apkLink}</section>`;
}

function importHelp() {
  return `<div id="import-help" class="stack">
    <p>Allega il documento originale alla tua AI e incolla il prompt corrispondente. Se contiene dati personali che preferisci tenere privati, rimuovili prima di allegarlo.</p>
    <p>Scarica il JSON generato e usa <strong>Importa piano</strong> in Alimentazione oppure <strong>Importa scheda o programma</strong> in Allenamenti. Per il piano puoi scegliere una modalità settimanale o personalizzata e aggiungere o sostituire i pasti da una data. Per gli allenamenti puoi importare una singola scheda oppure un programma completo con assegnazioni ai giorni.</p>
    <p><strong>Prima di caricare il JSON, confrontalo con l’originale.</strong> Verifica i giorni della settimana, i pasti, le porzioni e le calorie oppure le assegnazioni delle schede, gli esercizi, le serie, i carichi, le ripetizioni e i recuperi. Controlla gli stessi dati nell’anteprima di FitLog prima di confermare.</p>
    <p>Per i valori nutrizionali integrati da Internet, verifica le fonti e le stime eventualmente riportate nelle note. Controlla che l’alimento generico usato sia comparabile e che i valori si riferiscano alla porzione indicata nel piano. Le quantità e le unità separate nel JSON aiutano anche a calcolare la lista della spesa.</p>
    ${Object.entries(importFormats).map(([type, format]) => `<details class="entry prompt-details">
      <summary>${format.label}</summary>
      <div class="actions">${button('Copia prompt', 'copy-import-prompt', type, '')}
      ${button('Scarica esempio JSON', 'download-import-example', type)}
      ${type === 'meal-plan' ? button('Scarica esempio piano personalizzato', 'download-import-example', 'meal-plan-custom') : ''}
      ${type === 'workout-routine' ? button('Scarica esempio programma settimanale', 'download-import-example', 'workout-program') : ''}</div>
      <p class="prompt-status" role="status"></p>
      <label>Prompt per ${format.label.toLowerCase()}
        <textarea id="prompt-${type}" rows="12" readonly>${esc(format.prompt)}</textarea>
      </label></details>`).join('')}
  </div>`;
}

async function copyImportPrompt(type, trigger) {
  const prompt = importFormats[type].prompt;
  const textarea = $(`#prompt-${type}`);
  const status = trigger.closest('details').querySelector('.prompt-status');
  try {
    await navigator.clipboard.writeText(prompt);
    trigger.textContent = 'Copiato';
    status.textContent = 'Prompt copiato.';
    setTimeout(() => { trigger.textContent = 'Copia prompt'; }, 2000);
  } catch {
    textarea?.focus();
    textarea?.select();
    status.textContent = 'Testo selezionato. Usa il comando Copia del dispositivo.';
  }
}

$('#info-dialog').addEventListener('click', event => {
  const trigger = event.target.closest('button[data-action]');
  if (!trigger) return;
  const { action, key } = trigger.dataset;
  if (action === 'copy-import-prompt') return copyImportPrompt(key, trigger);
  if (action === 'download-import-example') {
    const format = key === 'workout-program' ? workoutProgramExample : key === 'meal-plan-custom' ? customMealPlanExample : importFormats[key];
    return download(format.filename, JSON.stringify(format.example, null, 2) + '\n', 'application/json');
  }
});

function refreshInstallCard() {
  const card = $('#install-card');
  if (card) card.outerHTML = installCard();
}

async function installApp(trigger) {
  if (!installPrompt || installRequested) return;
  const prompt = installPrompt;
  installRequested = true;
  trigger.disabled = true;
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') installedHere = true;
  } catch {
    notify('Apri il menu del browser per installare FitLog.');
  } finally {
    if (installPrompt === prompt) installPrompt = null;
    installRequested = false;
    refreshInstallCard();
  }
}

const infoSections = [
  ['install', 'Installazione e uso offline', 'Installa FitLog per aprirla dalla schermata Home.',
    ['Installazione', 'Apri FitLog in un browser compatibile tramite HTTPS. Usa il pulsante Installa FitLog, se disponibile, oppure il menu del browser. Su iPhone, in Safari, usa Condividi e Aggiungi alla schermata Home, con Apri come app web.'],
    ['Uso offline e dati', 'Dopo il primo caricamento online FitLog può funzionare offline. Il diario è conservato nella memoria locale del browser o dell’app web installata. Se cambi dispositivo o profilo del browser, usa un backup JSON per trasferire i dati.']],
  ['oggi', 'Oggi', 'Consulta i dati e gli impegni della giornata.',
    ['Riepilogo', 'Le tre card mostrano il numero degli allenamenti salvati, l’ultima pesata e le calorie registrate oggi. Toccando una card apri la sezione corrispondente.'],
    ['Impegni di oggi', 'Gli allenamenti previsti mostrano le schede ancora da completare per il giorno corrente. Nei pasti da confermare trovi quelli previsti e ancora in sospeso. I prossimi appuntamenti vengono mostrati in ordine di data e ora.'],
    ['Riprendere un allenamento', 'Se una sessione è ancora in corso, usa Riprendi allenamento. Ultimi allenamenti mostra fino a tre sessioni salvate in ordine di data. Lo storico completo si trova in Allenamenti.']],
  ['allenamenti', 'Allenamenti', 'Crea schede, pianifica le sessioni e registra gli esercizi.',
    ['Cardio GPS', 'Nell’app Android apri Cardio GPS con la freccia, scegli corsa, camminata o bicicletta e premi Avvia GPS consentendo la posizione precisa. Chiudendo la card la registrazione continua e lo stato resta accanto al titolo. Puoi mettere in pausa, riprendere e terminare anche una sessione svolta con schermo spento. Salva allenamento registra distanza, durata, passo, velocità media e tempi dei singoli chilometri nello storico. Quando il GPS fornisce misure di quota sufficienti, FitLog stima salita e discesa in metri. La notifica GPS mostra i metri di salita accanto ai chilometri quando il dato è disponibile e Android consente di vedere la notifica a schermo bloccato. Nello storico trovi distanza, dislivello con salita e discesa, chilometro più veloce e passo medio. Dal menu ⋯ scegli Dettagli per vedere tutti i dati e i grafici nella sezione Dettagli GPS. Apri Profilo altimetrico per vedere la quota lungo il percorso. I tratti senza campioni sufficienti possono lasciare interruzioni nel profilo.'],
    ['Anteprima e avvio', 'Avvia ora, Avvia da Schede o Programma settimanale e Duplica aprono un’anteprima con il riepilogo e gli esercizi. Tocca la freccia di un esercizio per leggere le serie. Nel menu ⋯ trovi Modifica e Indietro. Le modifiche fatte qui valgono per la sessione. Inizia allenamento fa partire il cronometro nella stessa vista.'],
    ['Allenamento in corso', 'Le icone Pausa e Riprendi sono accanto al cronometro. Il cronometro si ferma automaticamente quando tutte le serie sono eseguite o saltate. La lista con doppia spunta, in basso a destra nel riepilogo, segna come eseguite tutte le serie rimanenti dopo la conferma. Dopo la conferma, nello stesso punto compare la freccia di annullamento. Toccala per annullare il completamento in blocco e conservare le spunte manuali. Gli esercizi saltati conservano le spunte già registrate. Nel menu ⋯ del riepilogo trovi Salva allenamento, Modifica, Indietro e Scarta bozza. Applica modifiche ti riporta al riepilogo. Usa Riprendi dall’elenco per ritrovare la sessione in corso.'],
    ['Guida alle serie', 'Durante l’allenamento FitLog evidenzia l’esercizio e la serie correnti. Per scegliere un’altra serie ancora da fare, apri la card dell’esercizio e tocca la sua riga. Usa il cerchio a destra per segnare la serie come eseguita o togliere la spunta. Quando completi la serie corrente, la guida torna alla prima serie ancora da fare, alternando gli esercizi nelle superserie. Se la guida passa a un altro esercizio, porta in vista il suo titolo e chiude la card precedente se tutte le sue serie sono eseguite.', 'Se hai impostato un recupero, la spunta avvia il conto alla rovescia accanto all’icona del timer. Puoi avviarlo anche toccando l’icona.', 'Salta o Ripristina è a destra del nome anche quando la card è chiusa. A card aperta, l’icona è sotto il timer oppure in alto a destra se l’esercizio è senza recupero. Salta esercizio chiude la card e porta in vista il prossimo esercizio da fare. Le serie già spuntate continuano a contare. La serie corrente, le spunte e i salti si conservano nella bozza. Al salvataggio, volume e record usano solo le serie spuntate con dati registrati.'],
    ['Circuiti a più giri', 'Con Un giro da ripetere, l’allenamento mostra il giro corrente. Quando tutte le serie sono spuntate o saltate, FitLog passa al giro successivo con nuove spunte. Il salto vale solo per quel giro. Il cronometro continua tra un giro e l’altro e si ferma alla fine dell’ultimo giro. La bozza conserva il punto raggiunto. Usa Visualizza giro per controllare o correggere un giro già iniziato. Le spunte degli altri giri restano salvate. Scegli Segui il giro corrente per riprendere l’avanzamento automatico.', 'La doppia spunta è disponibile dall’inizio di ogni giro e lo completa dopo la conferma. Dal menu ⋯ puoi annullare le spunte aggiunte in blocco a un singolo giro, mantenendo quelle manuali. Quando non ci sono altre serie da completare, la freccia offre lo stesso annullamento per l’ultimo giro completato in blocco.', 'Se salvi prima dell’ultimo giro, FitLog include le serie eseguite anche nel giro parziale. Nei dettagli storici trovi il giro di ogni serie.'],
    ['Registrare una sessione passata', 'Usa Registra a posteriori oppure seleziona un giorno passato nel Programma settimanale. Per una scheda ancora da registrare, il pulsante Registra sessione si trova sotto il nome e il riepilogo. Nel menu ⋯ dell’anteprima scegli Modifica per inserire i dati senza avviare il cronometro.'],
    ['Schede e programma', 'Nel menu ⋯ della card Schede trovi Progettazione schede e Importa scheda o programma. Dal menu ⋯ di una singola scheda, Dettagli apre la sua anteprima. Da lì puoi scegliere Inizia allenamento per usarla oppure Modifica nel menu ⋯ per aggiornare la scheda salvata.', 'Nel Programma settimanale seleziona il giorno e apri Assegna una scheda con la freccia. Puoi assegnare più schede allo stesso giorno e copiarle in più destinazioni. Le schede importate con un giorno vengono assegnate automaticamente. Le sessioni sono legate alla data scelta.'],
    ['Progettazione schede', 'Da Allenamenti, apri il menu ⋯ di Schede e scegli Progettazione schede. Cerca per nome, attrezzatura o muscolo nel Catalogo esercizi, oppure crea un esercizio personalizzato. Se hai già una scheda, apri Dettagli e scegli Modifica dal menu ⋯. Nell’editor apri Collega esercizi al catalogo e scegli la voce corrispondente per ciascun esercizio. FitLog suggerisce ogni voce che condivide almeno una parola di tre o più caratteri con il nome dell’esercizio, anche nei sinonimi. Le corrispondenze esatte compaiono per prime. Puoi usare anche il campo Profilo muscolare nella singola card. Salva la scheda per conservare i collegamenti. Su desktop trovi l’editor a sinistra e catalogo e analisi a destra.', 'Analisi della seduta mostra il tonnellaggio delle serie di lavoro, il numero di serie, la durata stimata e il volume per muscolo. Le serie dirette valgono una serie per muscolo primario. Per i secondari il calcolo applica le frazioni del profilo. Le serie di riscaldamento contano nella durata. Il backup include gli esercizi personalizzati e i collegamenti al catalogo.'],
    ['Trasferire una scheda su un altro dispositivo', 'Premi Esporta scheda JSON dall’editor o dal menu ⋯ di una scheda salvata. Copia il file sullo smartphone e, in Allenamenti → Schede → ⋯, scegli Importa scheda o programma. Dopo l’anteprima, conferma l’importazione. Il file conserva esercizi, serie, recuperi, superserie, sforzo e profili muscolari. Si importa come singola scheda, pronta da assegnare al giorno che preferisci.'],
    ['Analisi del programma settimanale', 'Apri la voce sotto Assegna una scheda in Allenamenti. Apri Valutazione del programma settimanale per vedere sedute, tonnellaggio, serie di lavoro e durata totale stimata. A card chiusa vedi il nome del muscolo, il totale delle serie equivalenti a destra e la barra sotto. Tocca la freccia per vedere i conteggi, gli esercizi che contribuiscono, Lavoro diretto, Solo indiretto e Intervalli, incluso il passaggio da domenica a lunedì. L’analisi usa le schede pianificate.', 'In Criteri personali puoi impostare l’intervallo minimo in giorni, il tempo disponibile per seduta, le soglie settimanali e le priorità muscolari. Per i muscoli prioritari vedi dove compare il primo esercizio diretto in ogni seduta. L’intervallo minimo è il numero di giorni che vuoi lasciare tra due allenamenti programmati che coinvolgono lo stesso muscolo, anche indirettamente. Se imposti 2 giorni e alleni i pettorali lunedì e martedì, FitLog segnala che l’intervallo è di 1 giorno. Da lunedì a mercoledì passano 2 giorni e il criterio è rispettato. Il controllo vale anche tra domenica e lunedì. Lascia vuoto il campo per disattivarlo.', 'Dal menu ⋯ di un esercizio scegli Mostra RIR / RPE e inserisci una sola misura per serie. La distribuzione dello sforzo include una voce per le serie senza valore. Validazione indica i dati mancanti e i possibili problemi di pianificazione.'],
    ['Pianificazione e confronto', 'In Allenamenti apri Pianificazione e confronto. In Progressione imposta per ogni esercizio a carico un intervallo di ripetizioni, un incremento e, se vuoi, il RIR minimo. FitLog consulta lo storico e propone un aumento quando tutte le serie raggiungono il limite alto con il carico della scheda. Applica la proposta solo se vuoi aggiornare la scheda attuale.', 'In Dettagli di una scheda, scegli Salva versione dal menu ⋯ per salvare una copia della scheda con i profili usati. In Confronta schede e versioni scegli due elementi per leggere le differenze. Nell’Analisi del programma settimanale, Punteggio del programma riassume i criteri che hai impostato. Il peso zero esclude un criterio e la dicitura Parziale indica dati insufficienti.'],
    ['Esercizi e serie', 'Tocca il nome dell’esercizio o la freccia per aprire o chiudere la card. Aggiungi esercizio in fondo alla pagina apre il nuovo esercizio pronto per la compilazione.', 'Scegli la misura adatta. Per i pesi inserisci kg e ripetizioni, per il corpo libero le ripetizioni, per gli esercizi a tempo la durata in secondi, per la distanza i km e, se presente, il tempo. Dal menu ⋯ puoi mostrare o nascondere RIR / RPE. I valori già inseriti si conservano.', 'Nel menu ⋯ scegli Imposta superserie, seleziona un altro esercizio della scheda e premi Collega esercizi. Puoi cambiare o rimuovere il collegamento da entrambi gli esercizi.', 'Le serie con dati vengono conteggiate automaticamente al salvataggio. Per i circuiti indica i giri e scegli se hai registrato tutto il circuito o un solo giro da ripetere.'],
    ['Massimale e intensità', 'Il campo Massimale si trova a destra di Recupero nella card dell’esercizio. Inserisci il massimo in kg per una ripetizione negli esercizi con carico, oppure il massimo numero di ripetizioni per quelli a corpo libero. Se lasci vuoto il campo, FitLog cerca un riferimento nello Storico e, quando possibile, usa le serie della scheda come stima alternativa. Per i carichi, FitLog dà precedenza alle serie con RIR o RPE. Quando non ci sono valori di sforzo, confronta le stime ottenute da kg e ripetizioni nello Storico e nella scheda e sceglie la più alta. Sopra 10 ripetizioni, incluse quelle in riserva, indica che la stima è indicativa. Il valore di riferimento disponibile compare in grigio nel campo vuoto e il riepilogo ne indica la provenienza.', 'Nella distribuzione muscolare, FitLog mostra la percentuale del carico e il rapporto con il riferimento di ripetizioni. Le fasce RIR/RPE si trovano nel riepilogo generale Sforzo previsto. Le medie usano le serie di lavoro con un riferimento valido e i coefficienti del profilo muscolare. Il riepilogo indica quante serie equivalenti sono coperte.'],
    ['Recuperi e timer', 'Imposta i secondi di recupero nell’esercizio e usa l’icona del cronometro per avviarli. Il Timer in alto offre cronometro, conto alla rovescia e intervalli lavoro/pausa, con avvio, pausa e azzeramento. Gli avvisi a schermo bloccato dipendono dal browser e dal dispositivo.'],
    ['Superserie', 'I due esercizi collegati compaiono uno sotto l’altro in un unico blocco Superserie, sia nella scheda sia durante l’allenamento. Ogni esercizio ha la propria freccia e il proprio menu ⋯. Le serie e il volume si registrano per ciascun esercizio. Rimuovendo il collegamento, gli esercizi tornano nel loro ordine originale.'],
    ['Storico', 'Tocca la freccia a sinistra di Storico per aprirlo, filtrare per tipologia e sfogliare dieci voci per pagina. Dal menu ⋯ della sessione scegli Dettagli per consultarla. Nel menu ⋯ dei Dettagli trovi Modifica e Indietro. Dall’elenco puoi anche duplicare la sessione, crearne una scheda oppure eliminarla.'],
    ['Intertempi GPS', 'Nello storico apri Dettagli GPS per vedere il riepilogo, compresi passo e velocità del chilometro più rapido. In Tempi per chilometro scegli Barre o Linea e Passo o Velocità. Tocca una barra o un punto per leggere distanza, durata, passo e velocità dell’intertempo. L’ultimo tratto parziale è indicato separatamente.']],
  ['peso', 'Peso', 'Registra il peso e confronta l’andamento con le calorie assunte.',
    ['Pesate', 'Inserisci data e peso in kg e salva. Tocca la freccia a sinistra di Storico pesate per aprire o chiudere l’elenco. Puoi correggere o eliminare una pesata dal suo menu ⋯. Se inserisci una seconda pesata per la stessa data, FitLog chiede se vuoi sostituire quella esistente. Lo storico mostra dieci voci per pagina.'],
    ['Grafico del peso', 'Il periodo iniziale è il mese corrente. Puoi scegliere settimana, mese, anno o un intervallo personalizzato. La linea delle pesate è sempre presente quando ci sono misure per il periodo. Tocca un punto per leggerne data e valore, oppure consulta Dati del grafico con la paginazione.'],
    ['Media mobile', 'La media mobile attenua le oscillazioni quotidiane per evidenziare la tendenza. La finestra è di 7 giorni per la settimana, 30 per il mese, 365 per l’anno oppure pari alla durata del periodo personalizzato. Per ogni pesata FitLog calcola la media delle misure disponibili nella finestra, comprese quelle precedenti all’inizio della vista quando pertinenti.', 'Per esempio, con pesate di 74,0 kg, 74,6 kg e 74,3 kg, la media è 74,3 kg. I giorni senza pesata restano fuori dal calcolo. Servono almeno due pesate nella finestra.'],
    ['Calorie e media calorica', 'Nel menu ⋯ di Andamento attiva Calorie assunte per vedere i totali giornalieri sull’asse destro in kcal e il peso sull’asse sinistro in kg. FitLog usa il totale dichiarato o la somma dei pasti registrati e segnala i totali parziali quando mancano pasti previsti o valori calorici.', 'Dallo stesso menu puoi attivare separatamente la media mobile del peso e quella delle calorie. Per le calorie servono almeno due giornate con un totale completo nella finestra di calcolo.'],
    ['Macronutrienti assunti', 'In Peso scegli il periodo della card Macronutrienti assunti per vedere carboidrati, grassi e proteine in grammi. I riepiloghi mostrano la media giornaliera e quanti giorni contribuiscono per ciascun nutriente. Le barre più chiare indicano dati parziali.', 'Nella vista Settimana le barre sono giornaliere. In Mese le medie giornaliere sono raggruppate per settimana, da lunedì a domenica, considerando i soli giorni del mese selezionato. In Anno sono raggruppate per mese. Tocca un gruppo per leggere insieme tutti e tre i valori.']],
  ['alimentazione', 'Alimentazione', 'Organizza la dieta, registra i pasti e prepara la lista della spesa.',
    ['Diario giornaliero', 'Seleziona una data e registra il totale calorico oppure i pasti e i singoli alimenti. I valori di proteine, carboidrati e grassi sono espressi in grammi e vengono sommati dagli alimenti inseriti.', 'Il totale dichiarato della giornata ha precedenza sulla somma dei pasti. Per esempio, 2.100 kcal dichiarate e un pranzo confermato da 650 kcal danno un totale giornaliero di 2.100 kcal, con 650 attribuite ai pasti. Usa Usa somma dei pasti per calcolare il totale dai pasti. Per un pasto vale la stessa regola tra stima dichiarata e somma degli alimenti.'],
    ['Conferma e modifica dei pasti', 'I pasti previsti mostrano lo stato Da confermare, Registrato o Saltato. Usa Conferma pasto per registrare una voce oppure Conferma tutta la giornata per aggiungere i pasti in sospeso. Il menu ⋯ permette di saltare o ripristinare un pasto, eliminarlo dalla giornata o dal piano, e modificarlo solo per quella data oppure da quella data in poi. I pasti già registrati si possono correggere o eliminare anche dallo storico della giornata.'],
    ['Piano settimanale', 'La griglia mostra i giorni da lunedì a domenica. Scegli il giorno, poi apri il menu ⋯ in alto a destra per aggiungere un pasto previsto oppure importare un piano da JSON. Puoi modificare l’ordine dei pasti o copiarli verso più giorni. Importa piano mostra un’anteprima e permette di aggiungere o sostituire i pasti dalla data scelta. Svuota piano rimuove i pasti previsti da quella data. Quelli registrati restano nel diario.'],
    ['Piano personalizzato', 'Nella scheda Piano settimanale o Piano personalizzato, scegli la modalità Personalizzata e premi Applica modalità dalla data desiderata. Crea tipologie di giornata, come Allenamento, Cardio e Riposo, e aggiungi i pasti a ciascuna. In Assegna le giornate indica quale tipologia seguire per ogni data e salva. Puoi anche assegnare il tipo di giornata direttamente dal diario.', 'Il formato JSON meal-plan-custom permette di importare tipologie e, facoltativamente, assegnazioni a date esplicite. Puoi aggiungere o sostituire il piano. I giorni ancora da assegnare vengono segnalati nella lista della spesa.'],
    ['Alimenti, porzioni e preferiti', 'In Modifica pasto tocca il nome o la freccia di un alimento per aprirne i dettagli. Usa quantità e unità separate, scegliendo g, kg, ml, l o pz. Quando cambi la quantità in un’unità compatibile, FitLog ricalcola i nutrienti già disponibili in proporzione. Per esempio, 100 g di pasta con 70 g di carboidrati diventano 84 g di carboidrati a 120 g di pasta.', 'Quando aggiungi un alimento nel diario o in un pasto previsto, apri Usa un alimento già registrato e cerca per nome. Scegli una voce per copiare porzione, calorie e macronutrienti dal diario. Le modifiche alla copia valgono per il pasto che stai compilando. Puoi salvare un pasto nei preferiti o nelle ricette, riusarlo scegliendo il numero di porzioni oppure copiare un pasto passato. Le quantità strutturate e i valori nutrizionali vengono scalati quando cambi il numero di porzioni.'],
    ['Lista della spesa', 'Seleziona una qualsiasi data della settimana. FitLog usa il piano valido per ciascun giorno, comprese le modifiche occasionali, ed esclude i pasti saltati o rimossi. Le quantità compatibili dello stesso alimento si sommano. Per esempio, 40 g e 60 g di avena diventano 100 g. Le quantità sono allineate a destra. Tocca la freccia di una categoria per aprirla o chiuderla. Le voci spuntate passano in Già acquistati, in fondo alla lista. Apri il gruppo e togli la spunta per ripristinare una voce. Le spunte sono salvate per settimana.', 'In Quantità da verificare trovi gli alimenti con porzioni incerte e le descrizioni dei pasti privi di dettagli. Nel menu ⋯ usa Specifica nome e quantità per risolvere tutte le occorrenze della stessa voce da questa settimana in poi. Se inserisci 200 g per due occorrenze di verdure a piacere, la lista avrà 400 g. Puoi correggere la risoluzione, riportarla da verificare o eliminare una singola occorrenza per la settimana.', 'Usa Aggiungi voce per prodotti extra. I nuovi campi partono da 1 pz. Scegli Una tantum o Ricorrente ogni settimana. Le voci ricorrenti compaiono anche nelle settimane successive, con spunte indipendenti. Dal menu puoi correggerle o interromperle dalla settimana selezionata.']],
  ['progressi', 'Progressi', 'Esplora durata, volume e record degli allenamenti.',
    ['Gruppi muscolari allenati', 'In Progressi, apri Gruppi muscolari allenati per vedere in un solo grafico i muscoli coinvolti nelle sessioni del periodo. Puoi scegliere serie dirette, indirette, frequenza o intensità. La frequenza conta i giorni distinti. Tocca il nome di un muscolo nella legenda per nascondere o mostrare la sua linea. Usa l’icona a occhio in fondo alla legenda per nascondere tutte le linee o ripristinarle. Tocca un punto per leggere i valori del muscolo.', 'FitLog conta le serie eseguite con profilo muscolare, compresi i singoli giri dei circuiti guidati. Puoi collegare gli esercizi senza profilo dai dettagli della sessione. L’intensità usa il riferimento archiviato con la serie, oppure quello manuale già disponibile nella sessione storica. Le serie senza riferimento non entrano nella media.'],
    ['Passo e velocità GPS', 'Ogni sessione appare come un singolo punto. Leggi il passo medio in min/km sull’asse sinistro e la velocità media in km/h sull’asse destro. Toccando il punto vedi entrambi i valori e l’eventuale indicazione di rilevazione parziale. Il grafico Dislivello positivo mostra i metri di salita per sessione e segue periodo e categoria cardio. Il riepilogo indica quante sessioni hanno dati di quota.'],
    ['Profili muscolari cardio', 'Camminata, Corsa e Bicicletta hanno un profilo muscolare predefinito. In Cardio GPS → Gestisci categorie cardio puoi associare uno di questi profili a una categoria personalizzata. Nei Dettagli GPS trovi i gruppi principali e quelli di supporto. In Progressi → Gruppi muscolari allenati, scegli la tipologia Cardio per vedere le serie delle attività con profilo e distinguere muscoli principali e di supporto. FitLog tiene questi dati separati dalle serie di forza e dal punteggio del programma.'],
    ['Categorie e record cardio', 'In Cardio GPS apri il menu ⋯ e scegli Gestisci categorie cardio per creare, rinominare o archiviare una categoria. In Progressi il filtro Categoria cardio si applica al grafico GPS, ai totali e ai record per attività. I Record del periodo seguono le date selezionate. I Record assoluti considerano tutto lo storico. Il record di dislivello positivo indica la maggiore salita accumulata in una singola sessione ammessa ai record. Tocca la freccia di una categoria per consultarli.', 'Le sessioni GPS parziali restano nello storico. Al salvataggio scegli se includerle nei record. Puoi cambiare scelta o categoria dal menu ⋯ nei Dettagli della sessione, alla voce Categoria e record GPS.', 'I migliori 5 e 10 km usano intertempi chilometrici consecutivi. La velocità di punta viene rilevata sulle nuove sessioni quando il GPS fornisce campioni sufficienti, usando un valore sostenuto per almeno tre secondi. In Progressi per esercizio puoi scegliere distanza, passo o velocità per gli esercizi a distanza.'],
    ['Filtri e lettura dei grafici', 'Il periodo iniziale è il mese corrente. Puoi scegliere settimana, anno o un intervallo personalizzato. Il filtro Tipologia di Andamento non modifica il grafico GPS. Il raggruppamento iniziale è per sessione; puoi scegliere anche settimana e mese. I valori sulle tacche verticali sono interi, mentre l’etichetta del punto e Dati del grafico mantengono i decimali quando presenti.'],
    ['Misure dell’allenamento', 'Durata indica il tempo delle sessioni. Volume con carico somma kg × ripetizioni delle serie registrate. Per esempio, 50 kg × 8 ripetizioni contribuiscono 400 kg × rip. Ripetizioni a corpo libero conta quelle degli esercizi a ripetizioni o senza carico; tempo degli esercizi somma la durata delle serie a tempo e distanza. Distanza somma i km, mentre Giri di circuito somma i giri inseriti.', 'Per le schede e le registrazioni manuali con Un giro da ripetere, le misure inserite per giro vengono moltiplicate per il numero di giri. Nei circuiti guidati con più giri, FitLog somma le serie effettivamente spuntate.'],
    ['Record personale', 'Seleziona un esercizio. Il record considera tutto lo storico della misura selezionata e il filtro per tipologia. Per gli esercizi con carico vince il peso maggiore; a parità di kg vince il numero maggiore di ripetizioni. Per esempio, 8 kg × 8 ripetizioni supera 8 kg × 6. Per il corpo libero, gli esercizi a tempo e quelli a distanza conta rispettivamente il massimo di ripetizioni, durata o km.', 'Il grafico della migliore serie giornaliera usa lo stesso criterio e mostra le giornate del periodo selezionato.']],
  ['agenda', 'Agenda', 'Organizza gli appuntamenti e trasferiscili al calendario.',
    ['Inserimento e gestione', 'Apri Nuovo appuntamento con la freccia. Inserisci titolo, data, ora, luogo facoltativo e note, quindi premi Salva appuntamento. Gli appuntamenti sono divisi tra prossimi e passati. Dal menu ⋯ puoi correggerli o eliminarli. I prossimi tre compaiono anche in Oggi.'],
    ['Data e ora', 'Tocca il campo Data e ora, scegli il giorno nel calendario con le frecce per cambiare mese e inserisci ore e minuti. Usa Imposta per riportare i valori nell’appuntamento, poi Salva appuntamento.'],
    ['Promemoria', 'Quando crei un appuntamento puoi scegliere 1 giorno prima, 1 settimana prima o Disattivato. Per i nuovi appuntamenti il valore iniziale è 1 giorno prima. FitLog mostra gli avvisi insieme, in una modale, quando l’app è visibile e l’appuntamento deve ancora iniziare. Se cambi data, ora o anticipo, l’avviso viene ricalcolato.'],
    ['Esportazione ICS', 'Nel menu di un appuntamento scegli Esporta ICS per scaricare il file. Aprilo con il calendario del telefono o del computer per importare l’evento nella relativa applicazione.']],
  ['dati', 'Dati', 'Salva, esporta e ripristina una copia del diario.',
    ['Personalizza interfaccia', 'In Dati → Personalizza interfaccia scegli quali sezioni tenere nella barra inferiore e quali card mostrare in Oggi. Ritrovi le sezioni nascoste sotto Altro. Le preferenze sono incluse nel backup JSON.'],
    ['Backup JSON', 'Premi Backup JSON per scaricare una copia completa. Include schede e sessioni di allenamento, catalogo esercizi personalizzato, criteri e pesi di progettazione, obiettivi di progressione, versioni, eventuale bozza e timer, programma settimanale, pesate, dati GPS con dislivello e profilo altimetrico quando disponibili, diario alimentare, piano settimanale e personalizzato, tipologie e assegnazioni delle giornate, preferiti, lista della spesa con spunte e voci ricorrenti, quantità risolte e appuntamenti.'],
    ['Ripristino', 'In Ripristina da backup scegli un file JSON creato da FitLog. Dopo la conferma il file sostituisce i dati locali. Puoi usarlo anche per trasferire il diario a un altro browser o dispositivo. Conserva una copia su un percorso che saprai ritrovare.'],
    ['Esportazione CSV', 'Usa Esporta CSV per consultare i dati registrati in un foglio di calcolo. Per il ripristino completo del diario usa il backup JSON.'],
    ['Promemoria di backup', 'In Dati → Promemoria backup scegli Settimanale (7 giorni), Mensile (30 giorni) o Disattivato e salva l’impostazione. La frequenza scelta viene conservata nel backup.',
      'FitLog registra quando viene avviato l’ultimo export. Alla scadenza, se ci sono modifiche da conservare, mostra la richiesta solo quando l’app è visibile. Puoi esportare subito oppure scegliere Ricordamelo domani.']]
];
function info() {
  return `${intro('Info', 'Come usare il diario FitLog.')}<div class="grid">${installCard()}${infoSections.filter(([key]) => key !== 'install').map(([key, title, description]) =>
    `<section class="card info-card"><h2>${title}</h2><p>${description}</p><div class="actions info-actions">
      ${button('Approfondisci', 'open-info', key)}<a class="button secondary" href="#${key}" aria-label="Apri ${esc(title)}">Apri</a></div></section>`).join('')}
    <section class="card info-card"><h2>Importazione da file</h2><p>Prompt, istruzioni ed esempi JSON per importare piani alimentari e schede di allenamento.</p>
      <div class="actions info-actions">${button('Approfondisci', 'open-info', 'import')}</div></section></div>`;
}

function download(filename, contents, type) {
  if (android) return android.saveFile(filename, contents, type);
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: filename });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportRoutine(workout) {
  const error = workoutError(workout);
  if (error) return notify(error);
  const catalog = new Map(workoutCatalog().map(entry => [entry.id, entry]));
  const document = JSON.stringify(makeRoutineExport(workout, catalog), null, 2);
  try {
    parseImport(document, 'workout-routine');
  } catch (error) {
    return notify(error.message);
  }
  const name = catalogSearchKey(workout.name).replaceAll(' ', '-').slice(0, 80) || 'allenamento';
  return download(`fitlog-scheda-${name}.json`, document, 'application/json');
}

function importExerciseProfile(profile, catalog) {
  if (!profile) return {};
  const signature = ({ name, equipment, metric, primary, secondary, aliases }) => JSON.stringify([
    name, equipment, metric, [...primary].sort(), Object.entries(secondary).sort(), [...aliases].sort()
  ]);
  const match = catalog.find(entry => signature(entry) === signature(profile));
  if (match) return { catalogId: match.id };
  const { name, equipment, metric, primary, secondary, aliases } = profile;
  const catalogId = profile.id.startsWith('custom-') && !catalog.some(entry => entry.id === profile.id) ?
    profile.id : 'custom-' + id();
  const entry = { id: catalogId, name, equipment, metric, primary, secondary, aliases };
  state.exerciseCatalog.push(entry);
  catalog.push(entry);
  return { catalogId };
}

const normalizeName = name => name.trim().toLocaleLowerCase('it-IT');
const importNumber = (value, unit) => value === null ? '' : `${fmt.format(value)} ${unit}`;
const isCustomMealImport = draft => draft.type === 'meal-plan' && !Array.isArray(draft.data);

function importDays(draft) {
  const custom = isCustomMealImport(draft);
  const entries = custom ? draft.data.dayTypes : draft.data.filter(entry => entry.meals.length);
  return entries.map(entry => {
    const index = custom ? weekday(draft.date) : DAYS.indexOf(entry.day);
    const date = custom ? draft.date : nextDate(draft.date, (index - weekday(draft.date) + 7) % 7);
    const existingType = custom ? state.mealDayTypes.find(type => normalizeName(type.name) === normalizeName(entry.name)) : null;
    const existingMeals = custom ? mealsForDate(state.mealPlan, date, undefined, existingType?.id ?? '') : planRows(date);
    const used = new Set(draft.mode === 'replace' ? [] : existingMeals.map(row => normalizeName(row.meal.name)));
    const duplicates = [];
    for (const meal of entry.meals) {
      const name = normalizeName(meal.name);
      if (used.has(name)) duplicates.push(meal.name);
      used.add(name);
    }
    return { date, index, typeName: custom ? entry.name : null, existingType, meals: entry.meals, duplicates: [...new Set(duplicates)] };
  });
}

function previewMealPlan(draft) {
  const groups = importDays(draft);
  const custom = isCustomMealImport(draft);
  const modeName = custom ? 'personalizzata' : 'settimanale';
  const futureMode = state.mealPlanModes.filter(item => item.id > draft.date).sort((a, b) => a.id.localeCompare(b.id))[0];
  const assignments = custom ? draft.data.assignments : [];
  const assignmentPreview = custom ? (assignments.length ? `<section class="entry"><h3>Assegnazioni alle date</h3>
    ${assignments.map(item => `<p>${dateLabel(item.date)} · ${esc(item.dayType)}${item.date < draft.date ? ' · Precedente alla data di validità' : ''}</p>`).join('')}</section>` :
    '<p>Nessuna data nel file. Potrai assegnare le tipologie nel programma personalizzato.</p>') : '';
  const summary = draft.mode === 'replace' ?
    `<p class="import-warning">Dal ${dateLabel(draft.date)} il nuovo piano sostituirà quello ${modeName === 'personalizzata' ? 'personalizzato' : 'settimanale'} esistente. I pasti già registrati resteranno nel diario. ${custom ?
      'Le assegnazioni future a tipologie assenti dal file saranno rimosse.' : 'I giorni assenti dal file resteranno vuoti.'}</p>` :
    '<p>I pasti importati verranno aggiunti a quelli già previsti.</p>';
  return `<p>Modalità ${modeName} dal ${dateLabel(draft.date)}.${futureMode ? ` Prossimo cambio programmato: ${dateLabel(futureMode.id)}.` : ''}</p>` + summary +
    groups.map(({ date, index, typeName, existingType, meals, duplicates }) => `<section class="entry">
    <h3>${custom ? esc(typeName) : weekdays[index]} · da ${dateLabel(date)}</h3>
    ${custom && existingType ? '<small>Tipologia già presente: verrà riutilizzata.</small>' : ''}
    ${!meals.length ? empty('Nessun pasto previsto per questa tipologia.') : ''}
    ${duplicates.length ? `<p class="import-warning">Pasti con nome già presente: ${esc(duplicates.join(', '))}. Verranno aggiunti come voci separate.</p>` : ''}
    ${meals.map(meal => `<div class="import-preview-entry"><strong>${esc(meal.name)}</strong>
      <small> · ${mealCalories({ ...meal, manual: meal.kcal })}</small>
      ${meal.note ? `<p class="meal-note">${esc(meal.note)}</p>` : ''}
      ${meal.items.length ? `<ul class="meal-items">${meal.items.map(item => {
        const values = [importNumber(item.kcal, 'kcal'), importNumber(item.protein, 'g proteine'),
          importNumber(item.carbs, 'g carboidrati'), importNumber(item.fat, 'g grassi')].filter(Boolean);
        return `<li>${esc(foodLabel(item))}${values.length ? ` · ${values.join(' · ')}` : ''}</li>`;
      }).join('')}</ul>` : ''}</div>`).join('')}</section>`).join('') + assignmentPreview;
}

function previewRoutine(data, warning) {
  const circuit = data.type === 'Circuito' ? [
    importNumber(data.rounds, 'giri'), data.circuitEntry === 'per-round' ? 'Serie di un giro' : 'Serie dell’intero circuito'
  ].filter(Boolean) : [];
  return `<h4>${esc(data.name)}</h4><p>${[esc(data.type), ...circuit].join(' · ')}</p>
    ${data.note ? `<p class="meal-note">${esc(data.note)}</p>` : ''}
    ${warning ? `<p class="import-warning">${warning}</p>` : ''}
    ${data.exercises.map(exercise => `<section class="entry"><strong>${esc(exercise.name)}</strong>
      <p>${metrics[exercise.metric]}${exercise.restSeconds !== null ? ` · Recupero ${fmt.format(exercise.restSeconds)} s` : ''}
      ${exercise.superset ? ` · Superserie ${esc(exercise.superset)}` : ''}</p>
      ${exercise.sets.length ? `<ol class="meal-items">${exercise.sets.map(set => {
        const values = [importNumber(set.loadKg, 'kg'), importNumber(set.reps, 'rip.'), importNumber(set.durationSeconds, 's'),
          importNumber(set.distanceKm, 'km'), set.rir == null ? '' : `RIR ${fmt.format(set.rir)}`,
          set.rpe == null ? '' : `RPE ${fmt.format(set.rpe)}`].filter(Boolean);
        return `<li>${set.kind} · ${values.length ? values.join(' · ') : 'Valori da inserire'}</li>`;
      }).join('')}</ol>` : empty('Nessuna serie specificata.')}</section>`).join('')}`;
}

function previewWorkoutImport(groups) {
  const names = new Set(state.routines.map(item => normalizeName(item.name)));
  const seen = new Set();
  return groups.map(({ day, routines }) => `<section class="entry">
    <h3>${day === null ? 'Senza assegnazione settimanale' : weekdays[DAYS.indexOf(day)]}</h3>
    ${routines.map(routine => {
      const signature = JSON.stringify(routine);
      const name = normalizeName(routine.name);
      let warning = '';
      if (seen.has(signature)) warning = 'Questa scheda è già presente nel file. Verrà salvata una sola volta e assegnata ai giorni indicati.';
      else if (names.has(name)) warning = 'Esiste già una scheda con questo nome. La nuova scheda verrà aggiunta come voce separata.';
      seen.add(signature);
      names.add(name);
      return `<div class="import-preview-entry">${previewRoutine(routine, warning)}</div>`;
    }).join('')}</section>`).join('');
}

function importPanel(type) {
  if (fileImport?.type !== type) return '';
  const draft = fileImport;
  const meals = type === 'meal-plan';
  return `<section class="card" id="file-import">
    <div class="row"><h2 tabindex="-1">${meals ? 'Importa piano alimentare' : 'Importa scheda o programma di allenamento'}</h2>
      ${button('Chiudi', 'close-file-import')}</div>
    <form class="fields" id="read-import-file">
      <label>File JSON <input type="file" name="document" accept=".json,application/json" required></label>
      <button type="submit">Carica anteprima</button></form>
    <p><a href="#info">Prompt per l’AI e file di esempio in Info</a></p>
    ${draft.error ? `<p class="import-warning" role="alert">${esc(draft.error)}</p>` : ''}
    ${draft.data ? `<section class="stack" id="import-preview"><div><h3 id="import-preview-heading" tabindex="-1">Anteprima importazione</h3>
      <small>${esc(draft.filename)}</small></div>
      <p>Confronta l’anteprima con il documento originale prima di confermare.</p>
      <form class="stack" id="confirm-file-import">
        ${meals ? `<div class="fields">${required(field('Valido dal', 'import-date', draft.date, 'type="date"'))}
          <label>Come importare <select name="import-mode">${options({
            append: 'Aggiungi al piano esistente', replace: 'Sostituisci il piano esistente'
          }, draft.mode)}</select></label></div>` : ''}
        <div class="stack" id="import-preview-data">${meals ? previewMealPlan(draft) : previewWorkoutImport(draft.data)}</div>
        <div class="actions"><button type="submit">Conferma importazione</button></div>
      </form></section>` : ''}</section>`;
}

function saveImportedFile(draft, date) {
  if (draft.type === 'meal-plan') {
    const custom = isCustomMealImport(draft);
    const groups = importDays({ ...draft, date });
    const importedTypes = new Map();
    const slots = groups.flatMap(({ date, index, typeName, existingType, meals }) => {
      let dayType;
      if (custom) {
        const type = existingType ?? { id: id(), name: typeName };
        if (!existingType) state.mealDayTypes.push(type);
        dayType = type.id;
        importedTypes.set(typeName, dayType);
      }
      const current = custom ? mealsForDate(state.mealPlan, date, undefined, dayType) : planRows(date);
      const firstOrder = draft.mode === 'replace' ? 0 : current.reduce((max, row) => Math.max(max, row.order + 1), 0);
      return meals.map(({ name, note, kcal, items }, position) => {
        const slot = { id: id(), weekday: index, versions: [], ...(custom ? { dayType } : {}) };
        const meal = { id: id(), name, note, manual: kcal, items: items.map(item => ({ ...item, id: id() })) };
        setPlannedVersion(slot, date, meal, firstOrder + position);
        return slot;
      });
    });
    if (draft.mode === 'replace') {
      clearMealPlanFrom(state.mealPlan.filter(slot => Boolean(slot.dayType) === custom), state.foods, date);
      if (custom) {
        const included = new Set(importedTypes.values());
        state.mealDayAssignments = state.mealDayAssignments.filter(item => item.id < date || included.has(item.dayType));
      }
    }
    state.mealPlan = state.mealPlan.concat(slots);
    if (planMode(date) !== (custom ? 'custom' : 'weekly')) {
      remove(state.mealPlanModes, date);
      state.mealPlanModes.push({ id: date, mode: custom ? 'custom' : 'weekly' });
    }
    if (custom) {
      for (const assignment of draft.data.assignments) assignMealDay(assignment.date, importedTypes.get(assignment.dayType));
      planType = importedTypes.values().next().value;
    }
    nutritionDate = custom ? date : groups.map(group => group.date).sort()[0];
    planDay = weekday(nutritionDate);
    fileImport = null;
    return saveAndRender(`Piano ${draft.mode === 'replace' ? 'sostituito' : 'importato'}. ${slots.length} ${slots.length === 1 ? 'pasto aggiunto' : 'pasti aggiunti'}.`);
  }
  const imported = new Map();
  let assignments = 0;
  const catalog = workoutCatalog();
  for (const { day, routines } of draft.data) {
    for (const source of routines) {
      const signature = JSON.stringify(source);
      if (!imported.has(signature)) {
        const { name, type, note, rounds, circuitEntry, exercises } = source;
        const routine = { ...baseWorkout(), name, type, note, rounds: rounds ?? 0, circuitEntry: circuitEntry ?? 'total',
          exercises: exercises.map(exercise => ({ id: id(), name: exercise.name, metric: exercise.metric, group: exercise.superset,
            ...importExerciseProfile(exercise.profile, catalog),
            ...(exercise.maxLoadKg != null ? { maxLoad: exercise.maxLoadKg } : {}),
            ...(exercise.maxReps != null ? { maxReps: exercise.maxReps } : {}),
            rest: exercise.restSeconds ?? 0, sets: exercise.sets.map(set => ({ ...baseSet(), load: set.loadKg ?? '',
              reps: set.reps ?? '', seconds: set.durationSeconds ?? '', distance: set.distanceKm ?? '', kind: set.kind,
              rir: set.rir ?? '', rpe: set.rpe ?? '' })) })) };
        imported.set(signature, routine.id);
        migrateSupersets(routine);
        state.routines.push(routine);
      }
      if (day !== null && addProgramRoutine(DAYS.indexOf(day), imported.get(signature))) assignments++;
    }
  }
  fileImport = null;
  const count = imported.size === 1 ? '1 scheda importata' : `${imported.size} schede importate`;
  saveAndRender(assignments ? `${count}. ${assignments === 1 ? '1 assegnazione' : `${assignments} assegnazioni`} nel programma settimanale.` : `${count}.`);
}

function exportCsv() {
  const rows = [['Area', 'Data', 'Titolo', 'Tipologia', 'Dettaglio', 'Durata (s)', 'Carico (kg)', 'Ripetizioni', 'Distanza (km)', 'Giri', 'RPE', 'Peso (kg)', 'Energia (kcal)', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)']];
  for (const item of state.workouts) {
    rows.push(['Allenamento', item.date, item.name, item.type, item.note, item.elapsed, '', '', '', item.rounds]);
    for (const exercise of item.exercises) for (const set of completed(exercise)) {
      rows.push(['Serie', item.date, item.name, exercise.name, set.kind ?? 'Normale', set.seconds, set.load, set.reps, set.distance, '', set.rpe]);
    }
  }
  for (const row of state.weights) rows.push(['Pesata', row.date, '', '', '', '', '', '', '', '', '', row.kg]);
  for (const row of state.foods) {
    rows.push(['Totale alimentare', row.date, '', '', '', '', '', '', '', '', '', '', foodTotal(row)]);
    for (const meal of row.meals) {
      rows.push(['Pasto', row.date, meal.name, '', '', '', '', '', '', '', '', '', mealTotal(meal)]);
      for (const item of meal.items) {
        rows.push(['Alimento', row.date, meal.name, '', foodLabel(item), '', '', '', '', '', '', '', item.kcal, item.protein, item.carbs, item.fat]);
      }
    }
  }
  const cell = value => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  download(`fitlog-${day()}.csv`, '\uFEFF' + rows.map(row =>
    Array.from({ length: rows[0].length }, (_, index) => cell(row[index])).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

function copyMeal(source, portions = 1) {
  const scale = value => value === null ? null : value * portions;
  return { id: id(), name: portions === 1 ? source.name : `${source.name} (${fmt.format(portions)} porzioni)`, note: source.note ?? '',
    manual: scale(source.manual), items: source.items.map(item => ({ ...item, id: id(), kcal: scale(item.kcal),
      ...(item.quantity === undefined ? {} : { quantity: scale(item.quantity) }),
      protein: scale(item.protein), carbs: scale(item.carbs), fat: scale(item.fat) })) };
}
function openPlanEditor(mode, date, slot, source) {
  mealEdit = foodEdit = '';
  planEditor = { mode, date, slot, dayType: slot?.dayType ?? (mode === 'weekly' && planMode(nutritionDate) === 'custom' ? selectedPlanType()?.id : undefined),
    scope: 'day', meal: source ? copyMeal(source) : baseMeal() };
  planEditor.meal.items = planEditor.meal.items.map(editableFoodPortion);
  render();
  if (source) $('#plan-meal-form')?.scrollIntoView({ block: 'nearest' });
  else $('#plan-meal-form [name=name]')?.focus();
}

function confirmPlanMeals(key) {
  const pending = dailyPlanRows().filter(row => !row.logged && !row.skipped && (!key || row.slot.id === key));
  if (!pending.length) return;
  const diary = ensureNutrition();
  for (const { slot, meal } of pending) diary.meals.push({ ...copyMeal(meal), planSlot: slot.id });
  saveAndRender(key ? 'Pasto registrato.' : `${pending.length} ${pending.length === 1 ? 'pasto registrato' : 'pasti registrati'}.`);
}

function movePlanMeal(key, offset) {
  const date = editorDate();
  const rows = editorRows(date);
  const index = rows.findIndex(row => row.slot.id === key);
  if (index < 0 || !rows[index + offset]) return;
  const [row] = rows.splice(index, 1);
  rows.splice(index + offset, 0, row);
  rows.forEach(({ slot, meal, order }, position) => {
    if (order !== position) setPlannedVersion(slot, date, meal, position);
  });
  saveAndRender('Ordine aggiornato.');
}

function addProgramRoutine(weekdayIndex, routineId) {
  if (state.workoutProgram.some(slot => slot.weekday === weekdayIndex && slot.routineId === routineId)) return false;
  state.workoutProgram.push({ id: id(), weekday: weekdayIndex, routineId });
  return true;
}

function copyWeeklyDay(kind, fields) {
  const meals = kind === 'meals';
  const source = meals ? chosenPlanDate() : programDate;
  const sourceDay = weekday(source);
  const targets = [...new Set(fields.getAll('target').map(Number))]
    .filter(index => weekDaysInOrder.includes(index) && index !== sourceDay);
  if (!targets.length) return notify('Scegli almeno un giorno di destinazione.');
  if (meals) {
    const rows = planRows(source);
    if (!rows.length) return;
    for (const index of targets) {
      const date = planDate(index);
      const firstOrder = nextMealOrder(date);
      for (const [position, { meal }] of rows.entries()) {
        const slot = { id: id(), weekday: index, versions: [] };
        setPlannedVersion(slot, date, copyMeal(meal), firstOrder + position);
        state.mealPlan.push(slot);
      }
    }
    return saveAndRender(`Pasti copiati in ${targets.map(index => weekdays[index].toLowerCase()).join(', ')}.`);
  }
  const sourceRoutines = state.workoutProgram.filter(slot => slot.weekday === sourceDay &&
    state.routines.some(item => item.id === slot.routineId));
  let added = 0;
  for (const index of targets) {
    for (const slot of sourceRoutines) {
      if (addProgramRoutine(index, slot.routineId)) added++;
    }
  }
  if (!added) return notify('Le schede sono già presenti nei giorni selezionati.');
  saveAndRender(added === 1 ? 'Scheda copiata nel programma.' : `${added} schede copiate nel programma.`);
}

function submitPlanMeal(fields, operation) {
  const { date, mode, slot, meal } = planEditor;
  const value = name => fields.get(name);
  const scope = value('scope') ?? planEditor.scope;
  const edited = { ...meal, name: clean(value('name')), note: clean(value('note')), manual: number(value('kcal')),
    items: meal.items.map((item, index) => ({ id: item.id, name: clean(value(`item-name-${index}`)), kcal: number(value(`item-kcal-${index}`)),
      ...readPortion(fields, `-${index}`, item),
      protein: number(value(`item-protein-${index}`)), carbs: number(value(`item-carbs-${index}`)), fat: number(value(`item-fat-${index}`)) })) };
  if (operation === 'copy') {
    const source = planSources(date).find(([key]) => key === value('source'));
    if (!source) return notify('Scegli un pasto da copiare.');
    planEditor.meal = copyMeal(source[1]);
    planEditor.meal.items = planEditor.meal.items.map(editableFoodPortion);
  } else if (operation === 'add' || operation.startsWith('remove-')) {
    if (operation === 'add') edited.items.push({ id: id(), name: '', kcal: null, protein: null, carbs: null, fat: null });
    else edited.items.splice(Number(operation.slice(7)), 1);
    planEditor.meal = edited;
  } else {
    if (!edited.name || edited.items.some(item => !item.name)) return notify('Compila il nome del pasto e degli alimenti.');
    const incomplete = edited.items.findIndex(incompletePortion);
    if (incomplete >= 0) {
      const field = $(`#plan-meal-form [name="${edited.items[incomplete].quantity == null ? 'quantity' : 'unit'}-${incomplete}"]`);
      if (field) {
        field.closest('details').open = true;
        field.focus();
      }
      return notify('Compila quantità e unità insieme per ogni alimento.');
    }
    if (mode === 'daily') {
      const diary = ensureNutrition();
      const logged = diary.meals.find(item => item.planSlot === slot.id);
      if (scope === 'onward') {
        setRecurringMeal(slot, date, edited, plannedVersion(slot, date)?.order ?? nextMealOrder(date));
        if (diary.planOverrides) remove(diary.planOverrides, slot.id);
      } else {
        setDailyOverride(diary, slot.id, edited);
      }
      if (logged) Object.assign(logged, copyMeal(edited), { id: logged.id, planSlot: slot.id });
    } else {
      const target = slot ?? { id: id(), weekday: weekday(date), versions: [],
        ...(planEditor.dayType ? { dayType: planEditor.dayType } : {}) };
      const nextOrder = editorRows(date).reduce((max, row) => Math.max(max, row.order + 1), 0);
      setRecurringMeal(target, date, edited, plannedVersion(target, date)?.order ?? nextOrder);
      if (!slot) state.mealPlan.push(target);
    }
    planEditor = null;
    return saveAndRender(mode === 'weekly' || scope === 'onward' ? 'Piano alimentare aggiornato.' : 'Modifica salvata per il giorno selezionato.');
  }
  planEditor.scope = scope;
  render();
  if (operation === 'add') $(`#plan-meal-form [name="item-name-${edited.items.length - 1}"]`)?.focus();
  else $('#plan-meal-form [name=name]')?.focus();
}
const findMeal = () => nutritionEntry()?.meals.find(item => item.id === mealEdit);
const findSet = (target, item) => {
  const exercise = item.exercises.find(row => row.id === target.closest('[data-exercise]')?.dataset.exercise);
  const set = exercise?.sets.find(row => row.id === target.closest('[data-set]')?.dataset.set);
  return [exercise, set];
};
function editMeal(key) {
  planEditor = null;
  mealEdit = key;
  foodEdit = '';
  render();
  $('#meal-editor')?.scrollIntoView({ block: 'nearest' });
}
function remove(list, key) {
  const index = list.findIndex(item => item.id === key);
  if (index >= 0) list.splice(index, 1);
}
function saveAndRender(message) {
  persist();
  render();
  if (message) notify(message);
}

view.addEventListener('click', async event => {
  const foodChoice = event.target.closest('[data-food-choice]');
  if (foodChoice) {
    const search = foodChoice.closest('[data-food-search]');
    const form = search.closest('form');
    const suffix = search.dataset.foodSearch;
    const item = JSON.parse(foodChoice.dataset.foodChoice);
    for (const key of foodSearchFields) {
      const prefix = suffix && !['quantity', 'unit'].includes(key) ? 'item-' : '';
      const field = form.elements[prefix + key + suffix];
      field.value = item[key] ?? '';
      if (key === 'unit') {
        const unit = field.value;
        for (const option of field.options) option.defaultSelected = option.value === unit;
      } else {
        field.defaultValue = field.value;
      }
    }
    const quantity = form.elements['quantity' + suffix];
    portionReferences.delete(quantity);
    search.open = false;
    search.querySelector('summary').focus();
    return;
  }
  const planOperation = event.target.closest('[data-plan-operation]');
  if (planOperation && planEditor) return submitPlanMeal(new FormData(planOperation.form), planOperation.value);
  const chartPager = event.target.closest('[data-chart-page]');
  if (chartPager) {
    const { chartPage, index, step } = chartPager.dataset;
    const container = chartPager.closest('[data-chart-data]');
    container.innerHTML = chartDataPage(chartPage, Number(index));
    const sameDirection = container.querySelector(`[data-step="${step}"]:enabled`);
    (sameDirection ?? container.querySelector('[data-chart-page]:enabled'))?.focus();
    return;
  }
  const pager = event.target.closest('[data-history]');
  if (pager) {
    const { history, step, index } = pager.dataset;
    historyPages[history] = Number(index);
    render();
    const previous = view.querySelector(`[data-history="${history}"][data-step="${step}"]:enabled`);
    (previous ?? view.querySelector(`[data-history="${history}"]:enabled`))?.focus();
    return;
  }
  const point = event.target.closest('.chart-point');
  if (point) return selectChartPoint(point);
  const trigger = event.target.closest('button, tr[data-action="select-workout-set"]');
  if (!trigger?.dataset.action) return;
  const { action, key } = trigger.dataset;
  if (action === 'toggle-weight-option') {
    if (key === 'average') showWeightAverage = !showWeightAverage;
    if (key === 'calories') showWeightCalories = !showWeightCalories;
    if (key === 'calorie-average') showCalorieAverage = !showCalorieAverage;
    render();
    return $('#weight-chart-options summary')?.focus({ preventScroll: true });
  }
  if (action === 'toggle-progress-muscle') {
    if (key === 'all') {
      if (trigger.getAttribute('aria-pressed') === 'true') Object.keys(muscleGroups).forEach(muscle => hiddenProgressMuscles.add(muscle));
      else hiddenProgressMuscles.clear();
    } else if (!Object.hasOwn(muscleGroups, key)) return;
    else if (hiddenProgressMuscles.has(key)) hiddenProgressMuscles.delete(key);
    else hiddenProgressMuscles.add(key);
    render();
    return view.querySelector(`[data-action="toggle-progress-muscle"][data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  if (action === 'toggle-history') {
    if (expandedHistories.has(key)) expandedHistories.delete(key);
    else expandedHistories.add(key);
    render();
    view.querySelector(`[data-action="toggle-history"][data-key="${key}"]`)?.focus();
    return;
  }
  if (action.startsWith('gps-') && android) {
    if (!writable) return notify('Archiviazione locale non disponibile.');
    if (action === 'gps-clear' && !await confirmAction(trigger, 'Scartare il tracciamento?', 'Scarta', 'La sessione GPS sarà eliminata.')) return;
    if (action !== 'gps-save') {
      const selected = $('#cardio-activity')?.value;
      const category = state.cardioCategories.find(row => row.id === selected && !row.archived);
      if (action === 'gps-start' && !category) return notify('Scegli una categoria cardio attiva.');
      android.gpsCommand(action.slice(4), category?.name ?? '', day(), category?.id ?? '');
      return;
    }
    if (cardioSaving) return;
    const gps = cardioState();
    if (gps.status !== 'finished') return;
    const recordPolicy = $('#gps-record-policy')?.value;
    if (gps.partial && !Object.hasOwn(cardioRecordChoices, recordPolicy)) {
      $('#gps-record-policy')?.focus();
      return notify('Scegli se includere questa sessione parziale nei record.');
    }
    cardioSaving = true;
    const item = { ...baseWorkout(), id: gps.id, date: gps.date, name: gps.activity, type: 'Cardio', elapsed: gps.seconds,
      gps: { meters: gps.meters, seconds: gps.seconds, splits: gps.splits, splitSeconds: gps.splitSeconds, partial: gps.partial,
        ...(gps.categoryId ? { categoryId: gps.categoryId } : {}), ...(gps.peakSpeed > 0 ? { peakSpeed: gps.peakSpeed } : {}),
        ...(Number.isFinite(gps.ascent) ? { ascent: gps.ascent, descent: gps.descent } : {}),
        ...(gps.elevationProfile?.length ? { elevationProfile: gps.elevationProfile } : {}),
        ...(gps.partial ? { recordPolicy } : {}) },
      exercises: [{ id: id(), name: gps.activity, group: '', rest: 0, metric: 'distance', sets: [{ ...baseSet(), distance: gps.meters / 1000, seconds: gps.seconds }] }] };
    if (!state.workouts.some(row => row.id === item.id)) state.workouts.push(item);
    try {
      await persist();
      android.gpsCommand('clear', '', '', '');
      expandedHistories.add('workout');
      historyType = '';
      historyPages.workout = 0;
      render();
      notify('Attività cardio salvata.');
    } catch { notify('Salvataggio fallito. Riprova.'); }
    finally { cardioSaving = false; }
    return;
  }
  if (action === 'install-app') return installApp(trigger);
  if (action === 'open-info') {
    if (key === 'import') {
      $('#info-title').textContent = 'Importazione da file';
      $('#info-content').innerHTML = importHelp();
      $('#info-dialog').showModal();
      return;
    }
    const section = infoSections.find(row => row[0] === key);
    if (!section) return;
    $('#info-title').textContent = section[1];
    $('#info-content').innerHTML = section.slice(3).map(([title, ...paragraphs]) =>
      `<section><h3>${esc(title)}</h3>${paragraphs.map(paragraph => `<p>${esc(paragraph)}</p>`).join('')}</section>`).join('');
    $('#info-dialog').showModal();
    return;
  }
  if (action === 'export-appointment') {
    const appointment = state.appointments.find(item => item.id === key);
    if (appointment) exportAppointment(appointment);
    return;
  }
  if (!writable && !['export-json', 'export-csv'].includes(action)) return notify('Archiviazione locale non disponibile.');
  const saved = state.workouts.find(row => row.id === key);
  const template = state.routines.find(row => row.id === key);
  const item = activeWorkout();
  switch (action) {
    case 'open-cardio-categories':
      cardioManager = true;
      render();
      return $('#cardio-categories')?.scrollIntoView({ block: 'nearest' });
    case 'close-cardio-categories':
      cardioManager = false;
      cardioCategoryEdit = '';
      return render();
    case 'edit-cardio-category':
      cardioCategoryEdit = key;
      render();
      return $('#cardio-category-form [name=name]')?.focus();
    case 'toggle-cardio-category': {
      const row = state.cardioCategories.find(item => item.id === key);
      if (!row) return;
      row.archived = !row.archived;
      return saveAndRender(row.archived ? 'Categoria archiviata.' : 'Categoria riattivata.');
    }
    case 'open-gps-settings': {
      const panel = $('#gps-settings');
      if (!panel) return;
      panel.open = true;
      panel.querySelector('summary')?.focus({ preventScroll: true });
      return panel.scrollIntoView({ block: 'start' });
    }
    case 'appointment-picker':
      return openAppointmentPicker();
    case 'open-today-program':
      programDate = day();
      workoutEditor = '';
      location.hash = 'allenamenti';
      return;
    case 'edit-appointment':
      appointmentEdit = key;
      render();
      return $('#appointment-form [name=title]')?.focus();
    case 'cancel-appointment':
      appointmentEdit = '';
      return render();
    case 'delete-appointment':
      if (!await confirmAction(trigger, 'Eliminare l’appuntamento?', 'Elimina', 'L’appuntamento verrà rimosso dall’agenda.')) return;
      remove(state.appointments, key);
      if (appointmentEdit === key) appointmentEdit = '';
      return saveAndRender('Appuntamento eliminato.');
    case 'open-today-diary':
      nutritionDate = day();
      nutritionTab = 'diary';
      mealEdit = foodEdit = '';
      planEditor = null;
      location.hash = 'alimentazione';
      return;
    case 'toggle-exercise':
      if (expandedExercises.has(key)) expandedExercises.delete(key);
      else expandedExercises.add(key);
      render();
      view.querySelector(`[data-action="toggle-exercise"][data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
      return;
    case 'open-file-import':
      fileImport = { type: key, date: key === 'meal-plan' ? nutritionDate : day(), mode: 'append', data: null, error: '' };
      planEditor = null;
      render();
      return $('#file-import input[type="file"]')?.focus();
    case 'close-file-import': {
      const type = fileImport?.type;
      fileImport = null;
      render();
      return view.querySelector(`[data-action="open-file-import"][data-key="${type}"]`)?.focus();
    }
    case 'start': return showWorkoutOverview(draftFrom(), 'planned');
    case 'past': return showWorkoutOverview(draftFrom(), 'past');
    case 'resume':
      return state.draft && showWorkoutOverview(state.draft, 'active');
    case 'start-routine': {
      if (!template) return;
      return showWorkoutOverview(draftFromRoutine(template), 'planned');
    }
    case 'begin-preview-workout': {
      if (!sessionPreview || !['planned', 'routine'].includes(sessionPreview.kind)) return;
      if (state.draft) return notify('Salva o scarta la sessione in corso prima di iniziarne un’altra.');
      const draft = sessionPreview.kind === 'routine' ? draftFromRoutine(sessionPreview.item) : sessionPreview.item;
      draft.started = Date.now();
      draft.workoutProgress = [];
      state.draft = draft;
      persist();
      return showWorkoutOverview(draft, 'active');
    }
    case 'select-workout-set': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      const [exercise, set] = findSet(trigger, draft);
      const { round, pending } = workoutGuide(draft, sessionPreview.circuitRound);
      if (!exercise || !set || !pending.some(step => step.exercise === exercise && step.set === set)) return;
      draft.selectedWorkoutSet = { exerciseId: exercise.id, setId: set.id, ...(round ? { round } : {}) };
      persist();
      render();
      return view.querySelector('.session-set-current')?.focus({ preventScroll: true });
    }
    case 'toggle-set-done': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      const { current, history, entries, round, skipped } = workoutGuide(draft, sessionPreview.circuitRound);
      const [exercise, set] = findSet(trigger, draft);
      if (!exercise || !set || skipped.has(exercise.id)) return;
      const index = history.indexOf(entries.find(step => step.exerciseId === exercise.id && step.setId === set.id));
      if (index >= 0) history.splice(index, 1);
      else history.push(recordWorkoutStep(exercise, set, round, seriesReference(exercise, draft.id)));
      draft.workoutProgress = history;
      if (index < 0 && draft.selectedWorkoutSet?.exerciseId === exercise.id && draft.selectedWorkoutSet.setId === set.id) {
        delete draft.selectedWorkoutSet;
      }
      const next = workoutGuide(draft, sessionPreview.circuitRound);
      const newRound = next.round !== round;
      if (next.finished) stopWorkoutClock(draft);
      if (newRound) {
        delete draft.selectedWorkoutSet;
        closeRoundExercises();
      }
      persist();
      if (index < 0 && exercise.rest > 0 && !sessionPreview.circuitRound) {
        timer.recover(exercise.rest, { workoutId: state.draft.id, exerciseId: exercise.id });
      }
      const advanced = index < 0 && current?.exercise === exercise && current.set === set;
      if (advanced && !newRound) {
        if (next.current && next.current.exercise !== exercise && exercise.sets.every(row => next.done.has(workoutStepKey(exercise.id, row.id)))) {
          trigger.closest('details').open = false;
        }
      }
      render();
      if (advanced || newRound) return focusWorkoutAdvance(exercise, newRound);
      const selector = `[data-exercise="${CSS.escape(exercise.id)}"] [data-set="${CSS.escape(set.id)}"] .series-check`;
      return view.querySelector(selector)?.focus();
    }
    case 'toggle-workout-skip': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      const [exercise] = findSet(trigger, draft);
      if (!exercise) return;
      const { history, entries, round, skipped } = workoutGuide(draft, sessionPreview.circuitRound);
      const restoring = skipped.has(exercise.id);
      const skipEntry = entries.find(step => step.exerciseId === exercise.id && step.setId === null);
      draft.workoutProgress = history.filter(step => step !== skipEntry);
      if (restoring) {
        if (!round || round === 1) delete exercise.skipped;
      } else {
        if (round) draft.workoutProgress.push({ exerciseId: exercise.id, setId: null, round });
        else exercise.skipped = true;
        if (draft.selectedWorkoutSet?.exerciseId === exercise.id) delete draft.selectedWorkoutSet;
        const card = trigger.closest('details.session-exercise');
        if (card) card.open = false;
      }
      const next = workoutGuide(draft, sessionPreview.circuitRound);
      const newRound = next.round !== round;
      if (next.finished) stopWorkoutClock(draft);
      if (newRound) {
        delete draft.selectedWorkoutSet;
        closeRoundExercises();
      }
      persist();
      render();
      if (!restoring || newRound) return focusWorkoutAdvance(exercise, newRound);
      const selector = `[data-preview-exercise="${CSS.escape(exercise.id)}"] :is(details[open], .collapsed-skip-action) .exercise-skip`;
      return view.querySelector(selector)?.focus();
    }
    case 'complete-workout-sets': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      const { history, pending, round } = workoutGuide(draft, sessionPreview.circuitRound);
      if (!round && history.some(step => step.bulk === true)) {
        draft.workoutProgress = history.filter(step => step.bulk !== true);
        saveAndRender('Completamento in blocco annullato.');
        return view.querySelector('[data-action="complete-workout-sets"]')?.focus({ preventScroll: true });
      }
      const references = new Map();
      const completed = pending.flatMap(({ exercise, set }) => {
        if (!set) return [];
        if (!references.has(exercise.id)) references.set(exercise.id, seriesReference(exercise, draft.id));
        return [{ ...recordWorkoutStep(exercise, set, round, references.get(exercise.id)), bulk: true }];
      });
      if (!completed.length) return;
      if (!await confirmAction(trigger, round ? `Completare il giro ${round}?` : 'Segnare tutta la scheda come eseguita?',
        round ? 'Completa giro' : 'Segna tutte come eseguite',
        'Verranno spuntate le serie ancora da fare degli esercizi non saltati.')) return;
      if (sessionPreview?.kind !== 'active' || state.draft !== draft) return;
      draft.workoutProgress = history.concat(completed);
      delete draft.selectedWorkoutSet;
      const next = workoutGuide(draft, sessionPreview.circuitRound);
      const newRound = next.round !== round;
      if (next.finished) stopWorkoutClock(draft);
      if (newRound) closeRoundExercises();
      saveAndRender(round && newRound ? `Giro ${round} terminato.` : 'Serie segnate come eseguite.');
      if (round && (newRound || !next.current)) requestAnimationFrame(() => focusWorkoutAdvance(null, newRound));
      return;
    }
    case 'undo-workout-round': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      const { history, round } = workoutGuide(draft, sessionPreview.circuitRound);
      const undoRound = Number(key);
      if (!round || !history.some(step => step.bulk === true && (step.round ?? 1) === undoRound)) return;
      draft.workoutProgress = history.filter(step => step.bulk !== true || (step.round ?? 1) !== undoRound);
      delete draft.selectedWorkoutSet;
      const newRound = workoutGuide(draft, sessionPreview.circuitRound).round !== round;
      if (newRound) closeRoundExercises();
      saveAndRender(`Completamento del giro ${undoRound} annullato.`);
      return focusWorkoutAdvance(null, newRound);
    }
    case 'preview-clock': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      if (draft.started === null) draft.started = Date.now();
      else stopWorkoutClock(draft);
      persist();
      render();
      return view.querySelector('[data-action="preview-clock"]')?.focus({ preventScroll: true });
    }
    case 'save-active-preview': {
      if (sessionPreview?.kind !== 'active' || !state.draft) return;
      const draft = state.draft;
      const error = workoutError(draft);
      if (error) return notify(error);
      if (!saveCompletedWorkout(draft, true)) return;
      state.draft = null;
      persist();
      showWorkoutOverview(draft, 'saved');
      return notify('Allenamento salvato.');
    }
    case 'edit-session-preview':
      if (!sessionPreview) return;
      if (sessionPreview.kind === 'saved' && state.draft?.id === sessionPreview.item.id) return notify('Riprendi la bozza per modificare questa sessione.');
      sessionPreview.edit = structuredClone(sessionPreview.item);
      if (sessionPreview.edit.gps && sessionPreview.edit.gps.categoryId === undefined) {
        sessionPreview.edit.gps.categoryId = cardioCategoryFor(sessionPreview.edit.gps, sessionPreview.edit.name)?.id ?? '';
      }
      expandedExercises.clear();
      workoutEditor = 'preview-edit';
      return renderWorkoutPage();
    case 'cancel-session-edit':
      sessionPreview.edit = null;
      supersetEditor = null;
      workoutEditor = 'preview';
      return renderWorkoutPage();
    case 'pick-program-day':
      programDate = weekdayDate(programDate, Number(key));
      render();
      return view.querySelector(`[data-action="pick-program-day"][data-key="${key}"]`)?.focus();
    case 'start-program-slot': {
      const slot = scheduledWorkouts(programDate).find(row => row.id === key);
      if (!slot || programDate > day()) return;
      if (state.workouts.some(row => row.programSlot === key && row.date === programDate)) return;
      const draft = draftFromRoutine(slot.template);
      draft.date = programDate;
      draft.programSlot = key;
      return showWorkoutOverview(draft, programDate < day() ? 'past' : 'planned');
    }
    case 'edit-progression-target': {
      const target = state.workoutPlanning.targets.find(row => row.id === key);
      if (!target) return;
      progressionRoutineId = target.routineId;
      render();
      const form = $('#progression-target-form');
      for (const [name, value] of Object.entries({ exercise: target.exerciseId, min: target.min, max: target.max,
        increment: target.increment, minRir: target.minRir ?? '' })) form.elements[name].value = value;
      return form.elements.exercise.focus();
    }
    case 'delete-progression-target':
      if (!await confirmAction(trigger, 'Rimuovere l’obiettivo?', 'Rimuovi', 'La scheda e le sessioni registrate restano disponibili.')) return;
      remove(state.workoutPlanning.targets, key);
      return saveAndRender('Obiettivo rimosso.');
    case 'apply-progression': {
      const target = state.workoutPlanning.targets.find(row => row.id === key);
      const source = state.routines.find(row => row.id === target?.routineId);
      const exercise = source?.exercises.find(row => row.id === target.exerciseId && row.metric === 'load');
      if (!exercise) return;
      const review = progressionReview(target, exercise, state.workouts);
      if (review.status !== 'ready') return;
      if (!await confirmAction(trigger, 'Applicare la progressione?', 'Applica alla scheda',
        `Il nuovo carico sarà salvato nella scheda attuale e le ripetizioni torneranno a ${target.min}. Versioni e sessioni registrate conservano i loro dati.`)) return;
      exercise.sets.filter(set => set.kind !== 'Riscaldamento').forEach((set, index) => {
        set.load = review.proposal[index];
        set.reps = target.min;
      });
      return saveAndRender('Progressione applicata alla scheda.');
    }
    case 'open-workout-version': {
      if (sessionPreview?.kind !== 'routine') return;
      const dialog = $('#workout-version-dialog');
      if (!dialog || dialog.open) return;
      const summary = trigger.closest('.action-menu')?.querySelector('summary');
      dialog.querySelector('form').reset();
      dialog.addEventListener('close', () => summary?.focus({ preventScroll: true }), { once: true });
      return dialog.showModal();
    }
    case 'close-workout-version':
      return $('#workout-version-dialog')?.close();
    case 'delete-workout-version':
      if (!await confirmAction(trigger, 'Eliminare la versione?', 'Elimina',
        'La scheda attuale resta disponibile.')) return;
      remove(state.workoutPlanning.versions, key);
      return saveAndRender('Versione eliminata.');
    case 'remove-program-slot':
      if (!await confirmAction(trigger, 'Rimuovere la scheda dal programma?', 'Rimuovi',
        'La scheda resterà disponibile tra le schede salvate.')) return;
      remove(state.workoutProgram, key);
      return saveAndRender('Scheda rimossa dal programma.');
    case 'duplicate': return saved && showWorkoutOverview(draftFrom(saved), 'planned');
    case 'edit-workout':
      if (!saved) return;
      return showWorkoutOverview(saved, 'saved');
    case 'edit-routine':
      if (!template) return;
      sessionPreview = { item: template, kind: 'routine' };
      workoutEditor = 'preview';
      return renderWorkoutPage();
    case 'new-routine':
    case 'new-program-routine':
    case 'make-routine':
      expandedExercises.clear();
      assignNewRoutine = action === 'new-program-routine';
      routine = template ? structuredClone(template) : draftFrom(action === 'make-routine' ? saved : null);
      workoutEditor = 'routine';
      return render();
    case 'leave-workout':
      routine = null;
      sessionPreview = null;
      assignNewRoutine = false;
      workoutEditor = '';
      return render();
    case 'discard':
      if (!await confirmAction(trigger, 'Scartare la bozza?', 'Scarta',
        'I dati inseriti nella sessione in corso verranno scartati.')) return;
      state.draft = null;
      sessionPreview = null;
      workoutEditor = '';
      return saveAndRender('Bozza scartata.');
    case 'delete-workout':
    case 'delete-routine': {
      if (state.draft?.id === key) return notify('La sessione è aperta in una bozza.');
      const isRoutine = action === 'delete-routine';
      const scheduled = isRoutine && state.workoutProgram.some(row => row.routineId === key);
      if (!await confirmAction(trigger, isRoutine ? 'Eliminare la scheda?' : 'Eliminare l’allenamento?', 'Elimina',
        scheduled ? 'La scheda verrà rimossa anche dal programma settimanale.' :
          isRoutine ? 'La scheda verrà rimossa dalle schede salvate.' : 'La sessione verrà rimossa dallo storico e dai grafici.')) return;
      remove(action === 'delete-workout' ? state.workouts : state.routines, key);
      if (action === 'delete-routine') {
        state.workoutProgram = state.workoutProgram.filter(slot => slot.routineId !== key);
        state.workoutPlanning.targets = state.workoutPlanning.targets.filter(target => target.routineId !== key);
      }
      return saveAndRender('Voce eliminata.');
    }
    case 'exercise-rest': {
      const [exercise] = findSet(trigger, item);
      if (exercise.rest > 0) {
        timer.recover(exercise.rest, { workoutId: item.id, exerciseId: exercise.id });
        updateWorkoutClock();
      }
      return;
    }
    case 'open-superset': {
      if (item.exercises.length < 2) return notify('Aggiungi un secondo esercizio per impostare una superserie.');
      [supersetEditor] = findSet(trigger, item);
      expandedExercises.add(supersetEditor.id);
      render();
      return view.querySelector('[data-superset-select]')?.focus();
    }
    case 'cancel-superset':
      supersetEditor = null;
      return render();
    case 'link-superset': {
      const [exercise] = findSet(trigger, item);
      const targetId = trigger.closest('[data-exercise]').querySelector('[data-superset-select]').value;
      const target = item.exercises.find(row => row.id === targetId && row !== exercise);
      if (!target) return notify('Seleziona un altro esercizio della scheda.');
      const current = supersetPartner(item, exercise);
      if (current === target) {
        supersetEditor = null;
        visibleSupersets.set(exercise, true);
        return render();
      }
      const links = [[exercise, current], [target, supersetPartner(item, target)]].flatMap(([row, partner]) => {
        if (partner) return [`${exerciseName(row)} con ${exerciseName(partner)}`];
        const group = row.group.trim();
        return group ? [`${exerciseName(row)} nel gruppo ${group}`] : [];
      });
      if (links.length && !await confirmAction(trigger, 'Sostituire la superserie?', 'Sostituisci', `Verranno modificati questi collegamenti (${links.join(' · ')}).`)) return;
      if (activeWorkout() !== item || supersetEditor !== exercise) return;
      unlinkSuperset(item, exercise);
      unlinkSuperset(item, target);
      exercise.supersetPartner = target.id;
      target.supersetPartner = exercise.id;
      visibleSupersets.set(exercise, true);
      visibleSupersets.set(target, true);
      supersetEditor = null;
      break;
    }
    case 'remove-superset': {
      const [exercise] = findSet(trigger, item);
      unlinkSuperset(item, exercise);
      supersetEditor = null;
      break;
    }
    case 'show-superset':
    case 'hide-superset':
    case 'show-rpe':
    case 'hide-rpe': {
      const [exercise] = findSet(trigger, item);
      const isSuperset = action.endsWith('superset');
      const show = action.startsWith('show-');
      (isSuperset ? visibleSupersets : visibleRpe).set(exercise, show);
      if (show && !isSuperset) expandedExercises.add(exercise.id);
      render();
      const section = view.querySelector(`[data-exercise="${CSS.escape(exercise.id)}"]`);
      const menu = section?.querySelector(':scope > .card-menu-heading > .action-menu > summary');
      if (!show || isSuperset) return menu?.focus({ preventScroll: true });
      (section?.querySelector('[name="rpe"]') ?? section?.querySelector('[data-action="add-set"]'))?.focus();
      return;
    }
    case 'add-catalog-exercise':
    case 'create-catalog-exercise': {
      if (!item || !trigger.closest('#workout-form [data-exercise-catalog]')) return;
      if (action === 'add-catalog-exercise') {
        const profile = workoutCatalog().find(entry => entry.id === key);
        if (profile) addCatalogExercise(item, profile);
        return;
      }
      const editor = trigger.closest('.custom-catalog-exercise');
      const fieldValue = key => clean(editor.querySelector(`[data-catalog-field="${key}"]`).value);
      const name = fieldValue('name');
      if (!name) return notify('Inserisci il nome dell’esercizio.');
      if (workoutCatalog().some(entry => catalogSearchKey(entry.name) === catalogSearchKey(name))) return notify('Esiste già un esercizio con questo nome.');
      const selected = [...editor.querySelectorAll('[data-catalog-muscle]')].filter(field => field.value);
      const primary = selected.filter(field => field.value === 'direct').map(field => field.dataset.catalogMuscle);
      if (!primary.length) return notify('Seleziona almeno un muscolo con contributo diretto.');
      const secondary = Object.fromEntries(selected.filter(field => field.value !== 'direct')
        .map(field => [field.dataset.catalogMuscle, Number(field.value)]));
      const profile = { id: 'custom-' + id(), name, equipment: fieldValue('equipment'), metric: fieldValue('metric'),
        aliases: fieldValue('aliases').split(',').map(clean).filter(Boolean), primary, secondary };
      state.exerciseCatalog.push(profile);
      persist();
      addCatalogExercise(item, profile);
      return notify('Esercizio salvato nel catalogo.');
    }
    case 'add-exercise':
      item.exercises.push({ id: id(), name: '', group: '', rest: 0,
        metric: item.type === 'Cardio' ? 'distance' : 'load', sets: [baseSet()] });
      expandedExercises.add(item.exercises.at(-1).id);
      break;
    case 'add-set': {
      const [exercise] = findSet(trigger, item);
      const previous = exercise.sets.at(-1);
      const set = previous ? { ...previous, id: id() } : baseSet();
      delete set.done;
      delete set.intensityReference;
      exercise.sets.push(set);
      break;
    }
    case 'remove-set': {
      const [exercise, set] = findSet(trigger, item);
      remove(exercise.sets, set.id);
      break;
    }
    case 'remove-exercise': {
      const [exercise] = findSet(trigger, item);
      unlinkSuperset(item, exercise);
      if (supersetEditor === exercise) supersetEditor = null;
      remove(item.exercises, exercise.id);
      expandedExercises.delete(exercise.id);
      break;
    }
    case 'edit-weight':
      weightEdit = key;
      render();
      return $('#weight-form input')?.focus();
    case 'cancel-weight':
      weightEdit = '';
      return render();
    case 'delete-weight':
      if (!await confirmAction(trigger, 'Eliminare la pesata?', 'Elimina',
        'La pesata verrà rimossa dallo storico e dal grafico del peso.')) return;
      remove(state.weights, key);
      if (weightEdit === key) weightEdit = '';
      return saveAndRender('Pesata eliminata.');
    case 'clear-total':
      nutritionEntry().manual = null;
      return saveAndRender();
    case 'nutrition-tab':
      nutritionTab = key;
      shoppingEditor = null;
      fileImport = null;
      planEditor = null;
      mealEdit = foodEdit = '';
      return render();
    case 'edit-shopping-resolution': {
      const week = trigger.closest('[data-week]').dataset.week;
      const previous = shoppingResolutionsForWeek(state.shoppingChecks, week).find(item => item.id === key);
      const original = trigger.closest('[data-shopping-name]').dataset.shoppingName;
      shoppingEditor = { id: key, original, name: original, ...previous, week };
      render();
      return $('#shopping-resolution')?.scrollIntoView({ block: 'nearest' });
    }
    case 'add-shopping-item':
    case 'edit-shopping-item': {
      const week = trigger.closest('[data-week]').dataset.week;
      const previous = manualItemsForWeek(state.shoppingChecks, week).find(item => item.id === key);
      if (action === 'edit-shopping-item' && !previous) return;
      shoppingEditor = { quantity: 1, unit: 'pz', ...previous, week, manual: true };
      render();
      if (action === 'edit-shopping-item') return $('#shopping-resolution')?.scrollIntoView({ block: 'nearest' });
      return $('#shopping-resolution [name="name"]')?.focus();
    }
    case 'delete-shopping-item': {
      const week = trigger.closest('[data-week]').dataset.week;
      const item = manualItemsForWeek(state.shoppingChecks, week).find(item => item.id === key);
      if (!item) return;
      if (!await confirmAction(trigger, 'Eliminare la voce aggiunta?', 'Elimina',
        item.recurring ? 'La voce ricorrente verrà rimossa da questa settimana in poi.' :
          'La quantità aggiunta a mano verrà rimossa dalla lista di questa settimana.')) return;
      stopShoppingItem(item, week);
      shoppingEditor = null;
      return saveAndRender('Voce aggiunta rimossa.');
    }
    case 'cancel-shopping-resolution':
      shoppingEditor = null;
      return render();
    case 'discard-shopping-item': {
      const weekId = trigger.closest('[data-week]').dataset.week;
      if (!await confirmAction(trigger, 'Eliminare la voce dalla lista?', 'Elimina',
        'La voce verrà rimossa dalla lista della spesa di questa settimana. Il piano alimentare resterà disponibile.')) return;
      const week = shoppingWeek(weekId, true);
      week.discarded ??= [];
      if (!week.discarded.includes(key)) week.discarded.push(key);
      week.items = week.items.filter(item => item !== key);
      shoppingEditor = null;
      return saveAndRender('Voce rimossa dalla lista della spesa.');
    }
    case 'reset-shopping-resolution': {
      const week = shoppingWeek(shoppingEditor.week, true);
      if (week.resolutions) remove(week.resolutions, shoppingEditor.id);
      week.clearedResolutions = [...new Set([...(week.clearedResolutions ?? []), shoppingEditor.id])];
      shoppingEditor = null;
      return saveAndRender('Voce da verificare da questa settimana in poi.');
    }
    case 'pick-plan-day':
      planDay = Number(key);
      planEditor = null;
      render();
      return view.querySelector(`[data-action="pick-plan-day"][data-key="${key}"]`)?.focus();
    case 'new-plan-meal':
      return openPlanEditor('weekly', editorDate());
    case 'edit-weekly-plan': {
      const date = editorDate();
      const row = editorRows(date).find(candidate => candidate.slot.id === key);
      if (row) return openPlanEditor('weekly', date, row.slot, row.meal);
      return;
    }
    case 'edit-daily-plan': {
      const row = dailyPlanRows().find(candidate => candidate.slot.id === key);
      if (row) return openPlanEditor('daily', nutritionDate, row.slot, row.logged ?? row.meal);
      return;
    }
    case 'cancel-plan-edit':
      planEditor = null;
      return render();
    case 'confirm-plan-meal':
    case 'confirm-plan-day':
      return confirmPlanMeals(key);
    case 'toggle-plan-skip': {
      const row = dailyPlanRows().find(candidate => candidate.slot.id === key);
      if (!row || row.logged) return;
      setDailySkip(ensureNutrition(), key, !row.skipped);
      return saveAndRender(row.skipped ? 'Pasto ripristinato.' : 'Pasto segnalato come saltato.');
    }
    case 'delete-daily-plan': {
      const row = dailyPlanRows().find(candidate => candidate.slot.id === key);
      if (!row || row.logged || !await confirmAction(trigger, 'Eliminare il pasto di oggi?', 'Elimina',
        `Il pasto verrà rimosso dalla giornata del ${dateLabel(nutritionDate)}.`)) return;
      removeDailyMeal(ensureNutrition(), key);
      return saveAndRender('Pasto rimosso dalla giornata.');
    }
    case 'plan-move-up':
    case 'plan-move-down':
      return movePlanMeal(key, action === 'plan-move-up' ? -1 : 1);
    case 'delete-recurring-plan':
    case 'remove-plan-meal': {
      const daily = action === 'delete-recurring-plan';
      const date = daily ? nutritionDate : editorDate();
      const row = (daily ? dailyPlanRows() : editorRows(date)).find(candidate => candidate.slot.id === key);
      if (!row || !await confirmAction(trigger, 'Rimuovere il pasto dal piano?', 'Rimuovi',
        `Il pasto verrà rimosso dal piano a partire dal ${dateLabel(date)}. I pasti già registrati resteranno nel diario.`)) return;
      clearMealPlanFrom([row.slot], state.foods, date);
      planEditor = null;
      return saveAndRender('Pasto rimosso dal piano settimanale.');
    }
    case 'new-meal': {
      const meal = baseMeal('Pasto');
      ensureNutrition().meals.push(meal);
      persist();
      return editMeal(meal.id);
    }
    case 'edit-meal': return editMeal(key);
    case 'close-meal': return editMeal('');
    case 'delete-meal':
      if (!await confirmAction(trigger, 'Eliminare il pasto?', 'Elimina',
        'Il pasto e i suoi alimenti verranno rimossi dal diario giornaliero.')) return;
      remove(nutritionEntry().meals, key);
      if (mealEdit === key) mealEdit = foodEdit = '';
      return saveAndRender('Pasto eliminato.');
    case 'clear-meal-total':
      findMeal().manual = null;
      return saveAndRender();
    case 'edit-food':
      foodEdit = key;
      render();
      return $('#food-form')?.scrollIntoView({ block: 'nearest' });
    case 'cancel-food':
      foodEdit = '';
      return render();
    case 'delete-food':
      if (!await confirmAction(trigger, 'Eliminare l’alimento?', 'Elimina',
        'L’alimento verrà rimosso dal pasto.')) return;
      remove(findMeal().items, key);
      if (foodEdit === key) foodEdit = '';
      return saveAndRender('Alimento eliminato.');
    case 'save-favorite':
      state.favorites.push(copyMeal(findMeal()));
      return saveAndRender('Pasto salvato nei preferiti.');
    case 'delete-favorite':
      if (!await confirmAction(trigger, 'Eliminare il preferito?', 'Elimina',
        'La voce verrà rimossa dai preferiti e dalle ricette salvate.')) return;
      remove(state.favorites, key);
      return saveAndRender('Preferito eliminato.');
    case 'export-routine': {
      const source = key ? template : item;
      if (source) return exportRoutine(source);
      return;
    }
    case 'export-json':
      return exportBackup();
    case 'export-csv': return exportCsv();
    default: return;
  }
  render();
  if (action === 'add-exercise') view.querySelectorAll('[name="exercise-name"]').item(item.exercises.length - 1)?.focus();
});

function readWorkoutInput(target) {
  const item = activeWorkout();
  const [exercise, set] = findSet(target, item);
  const { name, value } = target;
  if (target.validity.badInput || target.validity.rangeUnderflow || target.validity.rangeOverflow ||
      target.validity.stepMismatch || target.validity.tooLong || (name === 'date' && !value)) return;
  if (name === 'name' || name === 'note' || name === 'type' || name === 'date') item[name] = value;
  if (name === 'rounds') item.rounds = Number(value);
  if (name === 'circuit-entry') item.circuitEntry = value;
  if (name === 'minutes') {
    item.elapsed = Number(value) * 60;
    if (item.started !== null) item.started = Date.now();
  }
  if (name === 'exercise-name') exercise.name = value;
  if (name === 'metric') exercise.metric = value;
  if (name === 'catalog-id') {
    if (value) exercise.catalogId = value;
    else delete exercise.catalogId;
  }
  if (name === 'rest') exercise.rest = Number(value);
  if (name === 'max-load' || name === 'max-reps') {
    const key = name === 'max-load' ? 'maxLoad' : 'maxReps';
    if (value) exercise[key] = Number(value);
    else delete exercise[key];
  }
  if (set && ['load', 'reps', 'seconds', 'distance', 'rpe', 'rir'].includes(name)) {
    set[name] = number(value) ?? '';
    if (value !== '' && ['rpe', 'rir'].includes(name)) {
      const other = name === 'rpe' ? 'rir' : 'rpe';
      set[other] = '';
      target.closest('[data-set]').querySelector(`[name="${other}"]`).value = '';
    }
  }
  if (name === 'kind') set.kind = value;
}

const portionReferences = new WeakMap();
function adjustFoodPortion(target) {
  const form = target.closest('#food-form, #plan-meal-form');
  if (!form) return;
  const match = target.name?.match(/^(?:item-)?(quantity|unit|kcal|protein|carbs|fat)(-\d+)?$/);
  if (!match) return;
  const [, key, suffix = ''] = match;
  const names = Object.keys(foodNutrients);
  const nutrientField = name => form.elements[(suffix ? 'item-' : '') + name + suffix];
  const quantityField = form.elements['quantity' + suffix];
  const unitField = form.elements['unit' + suffix];
  if (!quantityField || !unitField) return;
  const units = { g: ['mass', 1], kg: ['mass', 1000], ml: ['volume', 1], l: ['volume', 1000], pz: ['count', 1] };
  const portion = (amount, unit) => amount > 0 && units[unit] ? { family: units[unit][0], quantity: amount * units[unit][1] } : null;
  const current = portion(Number(quantityField.value), unitField.value);
  let references = portionReferences.get(quantityField);
  if (!references) {
    const initial = portion(Number(quantityField.defaultValue), [...unitField.options].find(option => option.defaultSelected)?.value);
    references = Object.fromEntries(names.map(name => [name, { portion: initial, value: number(nutrientField(name).defaultValue) }]));
    portionReferences.set(quantityField, references);
  }
  if (names.includes(key)) {
    references[key] = { portion: current, value: number(target.value) };
    return;
  }
  if (!current) return;
  for (const name of names) {
    const reference = references[name];
    const field = nutrientField(name);
    if (!reference.portion) references[name] = { portion: current, value: number(field.value) };
    else if (reference.value !== null && reference.portion.family === current.family) {
      field.value = Number((reference.value * current.quantity / reference.portion.quantity).toPrecision(12));
    }
  }
}

function registeredFoodMatches(query) {
  const keys = new Map();
  for (const entry of state.foods) {
    for (const meal of entry.meals) {
      for (const item of meal.items) {
        const name = normalizeName(item.name);
        if (!name.includes(query)) continue;
        const values = foodSearchFields.map(key => item[key] ?? null);
        values[0] = name;
        const key = JSON.stringify(values);
        if (!keys.has(key)) keys.set(key, Object.fromEntries(foodSearchFields.map(field => [field, item[field] ?? null])));
      }
    }
  }
  return [...keys.values()].sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

function refreshWorkoutDesign() {
  const output = $('[data-design-stats]');
  if (output) output.innerHTML = workoutDesignStats(activeWorkout(), new Map(workoutCatalog().map(entry => [entry.id, entry])));
}

function refreshExerciseReference(target) {
  const output = target.closest('[data-exercise]')?.querySelector('[data-reference-output]');
  if (!output) return;
  const workout = activeWorkout();
  const [exercise] = findSet(target, workout);
  const reference = exerciseReference(exercise, state.workouts, workout.id);
  output.parentElement.querySelector('[name^="max-"]').placeholder = exerciseReferencePlaceholder(reference);
  output.textContent = exerciseReferenceLabel(exercise, reference);
}

view.addEventListener('input', ({ target }) => {
  if (target.matches('[data-catalog-query]')) {
    target.closest('[data-exercise-catalog]').querySelector('[data-catalog-results]').innerHTML = catalogResults(target.value);
    return;
  }
  if (target.matches('[data-food-query]')) {
    const query = normalizeName(target.value);
    const output = target.closest('[data-food-search]').querySelector('[data-food-results]');
    if (!query) { output.textContent = ''; return; }
    const matches = registeredFoodMatches(query);
    output.innerHTML = matches.length ? matches.slice(0, 20).map(item => {
      const nutrients = Object.entries(foodNutrients).filter(([key]) => item[key] != null)
        .map(([key, label]) => `${fmt.format(item[key])} ${label}`).join(' · ');
      return `<button type="button" class="secondary" data-food-choice="${esc(JSON.stringify(item))}"><strong>${esc(foodLabel(item))}</strong>
        ${nutrients ? `<small>${esc(nutrients)}</small>` : ''}</button>`;
    }).join('') + (matches.length > 20 ? '<small>Affina la ricerca per vedere gli altri risultati.</small>' : '') :
      empty('Nessun alimento registrato con questo nome.');
    return;
  }
  adjustFoodPortion(target);
  if (target.closest('#workout-form') && target.matches('input[name]:not([type=checkbox]), textarea[name]')) {
    readWorkoutInput(target);
    refreshExerciseReference(target);
    refreshWorkoutDesign();
  }
});

view.addEventListener('change', ({ target }) => {
  if (target.id === 'workout-circuit-round' && sessionPreview?.kind === 'active' && state.draft) {
    const round = Number(target.value);
    if (round && !workoutGuide(state.draft, sessionPreview.circuitRound).visitedRounds.includes(round)) return;
    sessionPreview.circuitRound = round || undefined;
    closeRoundExercises();
    render();
    return $('#workout-circuit-round')?.focus({ preventScroll: true });
  }
  if (target.matches('.routine-designer [data-exercise-link]')) {
    const key = target.dataset.exerciseLink;
    const exercise = activeWorkout()?.exercises.find(row => row.id === key);
    if (!exercise) return;
    if (target.value && workoutCatalog().some(profile => profile.id === target.value)) exercise.catalogId = target.value;
    else delete exercise.catalogId;
    render();
    return view.querySelector(`[data-exercise-link="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  if (target.matches('[data-split-mode], [data-split-measure]')) {
    const panel = target.closest('[data-split-chart]');
    panel.querySelector('[data-split-output]').innerHTML = splitChart(JSON.parse(panel.dataset.splitChart),
      panel.querySelector('[data-split-mode]').value, panel.querySelector('[data-split-measure]').value);
    return;
  }
  if (target.id === 'cardio-activity') { cardioActivity = target.value; return; }
  if (target.name?.startsWith('unit')) adjustFoodPortion(target);
  if (target.id === 'shopping-date' && target.value) {
    shoppingDate = target.value;
    shoppingEditor = null;
    render();
    $('#shopping-date')?.focus();
    return;
  }
  if (target.dataset.shoppingItem) {
    if (!writable) {
      target.checked = !target.checked;
      return notify('Archiviazione locale non disponibile.');
    }
    const id = target.closest('[data-week]').dataset.week;
    const week = shoppingWeek(id, true);
    const items = new Set(week.items);
    const itemId = target.dataset.shoppingItem;
    if (target.checked) items.add(itemId);
    else items.delete(itemId);
    week.items = [...items];
    removeEmptyShoppingWeek(week);
    const group = target.closest('[data-shopping-group]');
    const siblings = [...group.querySelectorAll('[data-shopping-item]')];
    const index = siblings.indexOf(target);
    const next = siblings[index + 1] ?? siblings[index - 1];
    const form = $('#shopping-resolution');
    const fields = form ? new FormData(form) : null;
    for (const details of view.querySelectorAll('[data-shopping-group]')) shoppingGroupState.set(details.dataset.shoppingGroup, details.open);
    persist();
    render();
    const editor = $('#shopping-resolution');
    if (fields && editor) for (const [name, value] of fields) editor.elements.namedItem(name).value = value;
    const selector = target.checked ? next?.dataset.shoppingItem : itemId;
    const checkbox = selector ? view.querySelector(`[data-shopping-group][open] [data-shopping-item="${CSS.escape(selector)}"]`) : null;
    (checkbox ?? view.querySelector(`[data-shopping-group="${CSS.escape(group.dataset.shoppingGroup)}"] > summary`) ??
      $('#shopping-remaining'))?.focus({ preventScroll: true });
    return;
  }
  if (['import-date', 'import-mode'].includes(target.name) && fileImport?.type === 'meal-plan' && fileImport.data && target.value) {
    if (target.name === 'import-date') fileImport.date = target.value;
    else fileImport.mode = target.value;
    $('#import-preview-data').innerHTML = previewMealPlan(fileImport);
    return;
  }
  if (target.closest('#workout-form')) {
    if (target.matches('select[name]')) readWorkoutInput(target);
    if (['type', 'metric', 'circuit-entry', 'catalog-id'].includes(target.name)) {
      const section = target.closest('[data-exercise]')?.dataset.exercise;
      render();
      const scope = section ? view.querySelector(`[data-exercise="${CSS.escape(section)}"]`) : view;
      scope?.querySelector(`[name="${target.name}"]`)?.focus({ preventScroll: true });
    } else if (target.name === 'kind') {
      refreshExerciseReference(target);
      refreshWorkoutDesign();
    }
    if (target.name === 'exercise-name') {
      const item = activeWorkout();
      const [exercise] = findSet(target, item);
      const previous = sessionPreview?.kind === 'routine' || workoutEditor === 'routine' ? null : lastExercise(exercise.name, item.id);
      const summary = target.closest('[data-exercise]').querySelector('[data-previous]');
      summary.textContent = previous ?
        'Ultima sessione · ' + completed(previous).map(set => setSummary(set, previous.metric)).join(' / ') : '';
      summary.hidden = !previous;
      const links = $('[data-exercise-link-panel]');
      if (links) links.innerHTML = exerciseLinkPanel(item, new Map(workoutCatalog().map(entry => [entry.id, entry])));
    }
    return;
  }
  if (target.matches('[data-progression-routine]')) {
    progressionRoutineId = target.value;
    render();
    return $('[data-progression-routine]')?.focus({ preventScroll: true });
  }
  if (['compare-workout-left', 'compare-workout-right'].includes(target.id)) {
    $('#workout-comparison-result').innerHTML = workoutComparison($('#compare-workout-left').value, $('#compare-workout-right').value);
    return;
  }
  if (target.id === 'history-type') {
    historyType = target.value;
    historyPages.workout = 0;
    render();
    $('#history-type').focus();
  }
  if (target.id === 'nutrition-date' && target.value) {
    nutritionDate = target.value;
    planDay = null;
    editMeal('');
  }
  if (target.id === 'plan-day-type') {
    planType = target.value;
    planEditor = null;
    render();
  }
  if (target.id === 'daily-meal-type') {
    assignMealDay(nutritionDate, target.value);
    planEditor = null;
    saveAndRender('Giornata aggiornata.');
  }
  if (target.id === 'program-date' && target.value) {
    programDate = target.value;
    render();
    $('#program-date')?.focus();
  }
  if (target.dataset.progress) {
    progress[target.dataset.progress] = target.value;
    if (target.dataset.progress === 'type') progress.exercise = '';
    render();
    view.querySelector(`[data-progress="${target.dataset.progress}"]`)?.focus({ preventScroll: true });
  }
  if (target.dataset.graphPeriod) {
    const key = target.dataset.graphPeriod;
    graphFilters[key].mode = target.value;
    render();
    view.querySelector(`[data-graph-period="${key}"]`).focus();
  }
});

view.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  const value = name => fields.get(name);
  if (form.dataset.graphRange) {
    const key = form.dataset.graphRange;
    const start = value('start');
    const end = value('end');
    if (Date.parse(end) < Date.parse(start)) {
      notify('La data finale deve essere uguale o successiva alla data iniziale.');
      form.elements.end.focus();
      return;
    }
    const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
    graphFilters[key].custom = { start, end, days };
    render();
    view.querySelector(`[data-graph-range="${key}"] button`).focus();
    return;
  }
  if (!writable) return notify('Archiviazione locale non disponibile.');
  if (form.id === 'appointment-form') {
    const title = clean(value('title'));
    if (!title) return notify('Inserisci il titolo dell’appuntamento.');
    if (!value('date') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value('time'))) {
      notify('Imposta data e ora dell’appuntamento.');
      $('#open-appointment-picker')?.focus();
      return;
    }
    const reminder = value('reminder');
    if (!Object.hasOwn(appointmentReminders, reminder)) return;
    const previous = state.appointments.find(row => row.id === appointmentEdit);
    const date = value('date'), time = value('time');
    const reminderSeen = Boolean(previous?.reminderSeen && previous.date === date && previous.time === time && previous.reminder === reminder);
    const item = { id: appointmentEdit || id(), title, date, time, place: clean(value('place')), note: clean(value('note')), reminder, reminderSeen };
    remove(state.appointments, item.id);
    state.appointments.push(item);
    appointmentEdit = '';
    saveAndRender('Appuntamento salvato.');
    return checkReminders();
  }
  if (form.id === 'cardio-category-form') {
    const name = clean(value('name'));
    const measure = value('measure');
    const muscleProfile = value('muscleProfile') || '';
    if (!name || !Object.hasOwn(cardioMeasures, measure)) return notify('Inserisci il nome e la misura della categoria.');
    if (state.cardioCategories.some(row => row.id !== cardioCategoryEdit && normalizeName(row.name) === normalizeName(name))) {
      return notify('Esiste già una categoria con questo nome.');
    }
    const edited = state.cardioCategories.find(row => row.id === cardioCategoryEdit);
    if (muscleProfile && !Object.hasOwn(cardioMuscleProfiles, muscleProfile)) return;
    if (edited) {
      Object.assign(edited, { name, measure });
      if (!Object.hasOwn(cardioMuscleProfiles, edited.id)) edited.muscleProfile = muscleProfile;
    } else state.cardioCategories.push({ id: id(), name, measure, muscleProfile, archived: false });
    cardioCategoryEdit = '';
    return saveAndRender('Categoria cardio salvata.');
  }
  if (form.id === 'gps-settings-form') {
    const item = sessionPreview?.kind === 'saved' ? sessionPreview.item : null;
    if (!item?.gps || !state.workouts.includes(item)) return;
    const categoryId = value('category');
    if (categoryId && !state.cardioCategories.some(row => row.id === categoryId)) return;
    item.gps.categoryId = categoryId;
    const policy = value('recordPolicy');
    if (item.gps.partial && ['pending', 'include', 'exclude'].includes(policy)) item.gps.recordPolicy = policy;
    return saveAndRender('Impostazioni GPS salvate.');
  }
  if (form.id === 'interface-settings') {
    const fields = new FormData(form);
    state.interfaceSettings = {
      hiddenSections: Object.keys(navigationSections).filter(key => !fields.getAll('sections').includes(key)),
      hiddenCards: Object.keys(homeCards).filter(key => !fields.getAll('cards').includes(key))
    };
    saveAndRender('Preferenze salvate.');
    return focusInterfaceSettings();
  }
  if (form.id === 'backup-settings') {
    const frequency = value('frequency');
    if (!['weekly', 'monthly', 'off'].includes(frequency)) return;
    if (state.backupStatus.frequency !== frequency) state.backupStatus.snoozeUntil = null;
    state.backupStatus.frequency = frequency;
    persist(false);
    render();
    notify('Impostazione del promemoria salvata.');
    checkReminders();
    return;
  }
  if (form.id === 'meal-plan-mode') {
    remove(state.mealPlanModes, nutritionDate);
    state.mealPlanModes.push({ id: nutritionDate, mode: value('mode') });
    planEditor = null;
    fileImport = null;
    return saveAndRender('Modalità del piano aggiornata.');
  }
  if (form.id === 'new-meal-day-type' || form.id === 'rename-meal-day-type') {
    const name = clean(value('name'));
    if (!name) return notify('Inserisci il nome della giornata.');
    const existing = form.id === 'rename-meal-day-type' ? selectedPlanType() : null;
    if (existing) existing.name = name;
    else {
      planType = id();
      state.mealDayTypes.push({ id: planType, name });
    }
    return saveAndRender('Tipologia di giornata salvata.');
  }
  if (form.id === 'assign-meal-week') {
    const start = bucket(nutritionDate, 'week');
    for (let index = 0; index < 7; index++) {
      const date = nextDate(start, index);
      if (planMode(date) === 'custom') assignMealDay(date, value('assignment-' + date));
    }
    return saveAndRender('Assegnazioni salvate.');
  }
  if (form.id === 'shopping-resolution' && shoppingEditor) {
    const name = clean(value('name'));
    const { quantity, unit } = readPortion(fields);
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || !PORTION_UNITS.includes(unit)) {
      return notify('Inserisci un nome, una quantità positiva e un’unità.');
    }
    if (shoppingEditor.manual) {
      const { id: manualId, week: weekId, sourceWeek, untilWeek } = shoppingEditor;
      const recurring = value('recurrence') === 'weekly';
      const updated = { name, quantity, unit, recurring, untilWeek: recurring ? untilWeek : undefined };
      const week = shoppingWeek(weekId, true);
      week.manualItems ??= [];
      if (manualId && sourceWeek === weekId) {
        Object.assign(week.manualItems.find(item => item.id === manualId), updated);
      } else {
        if (manualId) stopShoppingItem(shoppingEditor, weekId);
        week.manualItems.push({ id: id(), ...updated });
      }
      shoppingEditor = null;
      return saveAndRender(manualId ? 'Voce aggiornata.' : 'Voce aggiunta alla lista.');
    }
    const week = shoppingWeek(shoppingEditor.week, true);
    week.resolutions ??= [];
    const { id: resolutionId, original } = shoppingEditor;
    remove(week.resolutions, resolutionId);
    if (week.clearedResolutions) week.clearedResolutions = week.clearedResolutions.filter(id => id !== resolutionId);
    week.resolutions.push({ id: resolutionId, original, name, quantity, unit });
    shoppingEditor = null;
    return saveAndRender('Quantità aggiornata da questa settimana in poi.');
  }
  if (form.id === 'read-import-file' && fileImport) {
    const draft = fileImport;
    if (draft.reading) return;
    draft.reading = true;
    draft.data = null;
    draft.error = '';
    $('#import-preview')?.remove();
    $('#file-import [role="alert"]')?.remove();
    form.setAttribute('aria-busy', 'true');
    form.querySelector('button').disabled = true;
    try {
      const file = value('document');
      draft.filename = file.name;
      draft.data = parseImport(await file.text(), draft.type);
    } catch (error) {
      draft.error = error.message || 'Impossibile leggere il file.';
    } finally {
      draft.reading = false;
      if (fileImport === draft) {
        render();
        ($('#import-preview-heading') ?? $('#file-import input[type="file"]'))?.focus();
      }
    }
    return;
  }
  if (form.id === 'confirm-file-import' && fileImport?.data && !fileImport.reading) {
    const draft = fileImport;
    const date = value('import-date');
    const mode = value('import-mode') === 'replace' ? 'replace' : 'append';
    if (isCustomMealImport(draft) && draft.data.assignments.some(item => item.date < date)) {
      return notify('Scegli una data di validità uguale o precedente alla prima assegnazione.');
    }
    if (draft.type === 'meal-plan' && mode === 'replace') {
      if (!await confirmAction(event.submitter ?? form.querySelector('button[type="submit"]'),
        'Sostituire il piano alimentare?', 'Sostituisci piano',
        `Il nuovo piano sostituirà quello esistente dal ${dateLabel(date)}. I pasti registrati resteranno nel diario.`)) return;
      if (fileImport !== draft || !form.isConnected) return;
    }
    return saveImportedFile({ ...draft, mode }, date);
  }
  if (form.id === 'clear-meal-plan') {
    const date = value('date');
    if (!await confirmAction(event.submitter ?? form.querySelector('button[type="submit"]'),
      'Svuotare il piano alimentare?', 'Svuota piano',
      `I pasti previsti dal ${dateLabel(date)} verranno rimossi. I pasti registrati resteranno nel diario.`)) return;
    if (!form.isConnected) return;
    const custom = planMode(nutritionDate) === 'custom';
    if (!clearMealPlanFrom(state.mealPlan.filter(slot => Boolean(slot.dayType) === custom), state.foods, date)) return notify('Nessun pasto previsto da rimuovere da questa data.');
    nutritionDate = date;
    planDay = null;
    planEditor = null;
    fileImport = null;
    return saveAndRender('Piano svuotato dalla data scelta.');
  }
  if (form.id === 'plan-meal-form' && planEditor) {
    return submitPlanMeal(fields, 'save');
  }
  if (form.id === 'copy-meals-day' || form.id === 'copy-workouts-day') {
    return copyWeeklyDay(form.id === 'copy-meals-day' ? 'meals' : 'workouts', fields);
  }
  if (form.id === 'assign-program-routine') {
    const routineId = value('routine');
    if (!state.routines.some(item => item.id === routineId)) return;
    if (!addProgramRoutine(weekday(programDate), routineId)) return notify('La scheda è già assegnata a questo giorno.');
    return saveAndRender('Scheda assegnata al giorno.');
  }
  if (form.id === 'workout-score-form') {
    state.workoutPlanning.weights = Object.fromEntries(Object.keys(scoreCriteria).map(key => [key, number(value(key)) ?? 0]));
    return saveAndRender('Pesi del punteggio salvati.');
  }
  if (form.id === 'save-workout-version') {
    if (sessionPreview?.kind !== 'routine' || !form.closest('dialog')?.open) return;
    state.workoutPlanning.versions.push({ id: id(), name: clean(value('name')) || `Versione del ${dateLabel(day())}`,
      date: day(), snapshot: routineSnapshot(sessionPreview.item) });
    persist();
    form.closest('dialog').close();
    return notify('Versione della scheda salvata.');
  }
  if (form.id === 'progression-target-form') {
    const routineId = value('routine');
    const exerciseId = value('exercise');
    if (!state.routines.find(row => row.id === routineId)?.exercises.some(row => row.id === exerciseId && row.metric === 'load')) return;
    const min = number(value('min'));
    const max = number(value('max'));
    if (min > max) return notify('Le ripetizioni obiettivo devono essere almeno pari alle ripetizioni minime.');
    const existing = state.workoutPlanning.targets.find(row => row.routineId === routineId && row.exerciseId === exerciseId);
    const target = { id: existing?.id ?? id(), routineId, exerciseId, min, max,
      increment: number(value('increment')), minRir: number(value('minRir')) };
    if (![min, max].every(value => Number.isSafeInteger(value) && value > 0) || !Number.isFinite(target.increment) || target.increment < .01) {
      return notify('Controlla ripetizioni e incremento.');
    }
    if (existing) Object.assign(existing, target);
    else state.workoutPlanning.targets.push(target);
    progressionRoutineId = routineId;
    return saveAndRender('Obiettivo di progressione salvato.');
  }
  if (form.id === 'weekly-design-form') {
    const muscles = {};
    for (const [key, label] of Object.entries(muscleGroups)) {
      const min = number(value(`min-${key}`));
      const max = number(value(`max-${key}`));
      const priority = fields.has(`priority-${key}`);
      if (min !== null && max !== null && min > max) {
        form.elements[`max-${key}`].focus();
        return notify(`${label}: il massimo deve essere almeno pari al minimo.`);
      }
      if (min !== null || max !== null || priority) muscles[key] = { min, max, priority };
    }
    state.designSettings = { minRecoveryDays: number(value('minRecoveryDays')),
      maxSessionMinutes: number(value('maxSessionMinutes')), muscles };
    saveAndRender('Criteri di progettazione salvati.');
    return $('#weekly-design-form button[type="submit"]')?.focus({ preventScroll: true });
  }
  if (form.id === 'workout-form') {
    const item = activeWorkout();
    const editingPreview = workoutEditor === 'preview-edit';
    const isRoutine = workoutEditor === 'routine' || (editingPreview && sessionPreview.kind === 'routine');
    const error = workoutError(item);
    if (error) return notify(error);
    item.name = clean(item.name);
    item.exercises.forEach(row => { row.name = clean(row.name); });
    if (editingPreview && ['planned', 'active'].includes(sessionPreview.kind)) {
      if (sessionPreview.kind === 'active') {
        const { current, history, finished } = workoutGuide(item, sessionPreview.circuitRound);
        item.workoutProgress = history;
        if (finished) stopWorkoutClock(item);
        if (item.selectedWorkoutSet && (current?.exercise.id !== item.selectedWorkoutSet.exerciseId || current.set?.id !== item.selectedWorkoutSet.setId)) {
          delete item.selectedWorkoutSet;
        }
        state.draft = item;
        persist();
      }
      sessionPreview.item = item;
      sessionPreview.edit = null;
      supersetEditor = null;
      workoutEditor = 'preview';
      return renderWorkoutPage();
    }
    if (isRoutine) {
      remove(state.routines, item.id);
      state.routines.push(item);
    } else {
      if (!saveCompletedWorkout(item)) return;
      if (!editingPreview) state.draft = null;
    }
    if (editingPreview) {
      sessionPreview = { item, kind: isRoutine ? 'routine' : 'saved' };
      supersetEditor = null;
      workoutEditor = 'preview';
      persist();
      renderWorkoutPage();
      return notify(isRoutine ? 'Scheda salvata.' : 'Allenamento salvato.');
    }
    if (isRoutine && assignNewRoutine && !editingPreview) addProgramRoutine(weekday(programDate), item.id);
    const message = isRoutine && assignNewRoutine ? 'Scheda salvata e assegnata al giorno.' :
      isRoutine ? 'Scheda salvata.' : 'Allenamento salvato.';
    assignNewRoutine = false;
    workoutEditor = '';
    routine = null;
    supersetEditor = null;
    return saveAndRender(message);
  }
  if (form.id === 'weight-form') {
    const date = value('date');
    const existing = state.weights.find(row => row.date === date && row.id !== weightEdit);
    if (existing && !await confirmAction(event.submitter ?? form.querySelector('button[type="submit"]'),
      'Sostituire la pesata?', 'Sostituisci', `La pesata del ${dateLabel(date)} verrà aggiornata con il nuovo valore.`)) return;
    if (existing) remove(state.weights, existing.id);
    if (weightEdit) remove(state.weights, weightEdit);
    state.weights.push({ id: weightEdit || id(), date, kg: Number(value('kg')) });
    weightEdit = '';
    return saveAndRender('Pesata salvata.');
  }
  if (form.id === 'nutrition-total') {
    ensureNutrition().manual = number(value('kcal'));
    return saveAndRender('Totale aggiornato.');
  }
  if (form.id === 'meal-form') {
    if (!clean(value('name'))) return notify('Inserisci il nome del pasto.');
    Object.assign(findMeal(), { name: clean(value('name')), manual: number(value('kcal')) });
    return saveAndRender('Pasto salvato.');
  }
  if (form.id === 'food-form') {
    if (!clean(value('name'))) return notify('Inserisci il nome dell’alimento.');
    const meal = findMeal();
    const position = meal.items.findIndex(item => item.id === foodEdit);
    const food = { id: foodEdit || id(), name: clean(value('name')), kcal: number(value('kcal')),
      ...readPortion(fields, '', meal.items[position]),
      protein: number(value('protein')), carbs: number(value('carbs')), fat: number(value('fat')) };
    if (incompletePortion(food)) return notify('Compila quantità e unità insieme.');
    if (position === -1) meal.items.push(food);
    else meal.items[position] = food;
    foodEdit = '';
    return saveAndRender('Alimento salvato.');
  }
  if (form.id === 'copy-meal') {
    const source = state.foods.flatMap(row => row.meals).find(row => row.id === value('source'));
    if (!source) return;
    ensureNutrition().meals.push(copyMeal(source));
    return saveAndRender('Pasto copiato.');
  }
  if (form.matches('.favorite-form')) {
    const source = state.favorites.find(row => row.id === value('favorite'));
    if (!source) return;
    ensureNutrition().meals.push(copyMeal(source, Number(value('portions'))));
    return saveAndRender('Pasto aggiunto al diario.');
  }
  if (form.id === 'import-form') {
    try {
      const backup = validateBackup(JSON.parse(await value('backup').text()));
      if (!form.isConnected || !await confirmAction(event.submitter ?? form.querySelector('button[type="submit"]'),
        'Ripristinare il backup?', 'Ripristina backup', 'I dati di questo browser verranno sostituiti con quelli del file selezionato.')) return;
      await writes.catch(() => {});
      await storage.write(backup);
      state = backup;
      appointmentEdit = '';
      shoppingEditor = null;
      planType = '';
      fileImport = null;
      routine = null;
      assignNewRoutine = false;
      planEditor = null;
      workoutEditor = weightEdit = mealEdit = foodEdit = '';
      sessionPreview = null;
      timer.refresh();
      render();
      notify('Backup ripristinato.');
    } catch (error) {
      notify(error instanceof SyntaxError ? 'Il file contiene JSON non valido.' : error.message || 'Ripristino fallito.');
    }
  }
});

function placeOverlay(anchor, overlay, preferBelow) {
  const viewPort = window.visualViewport;
  const inset = 8;
  const leftEdge = (viewPort?.offsetLeft ?? 0) + inset;
  const topEdge = (viewPort?.offsetTop ?? 0) + inset;
  const rightEdge = leftEdge + (viewPort?.width ?? document.documentElement.clientWidth) - inset * 2;
  const visualBottom = topEdge + (viewPort?.height ?? window.innerHeight) - inset * 2;
  const nav = $('.bottom-nav').getBoundingClientRect();
  const bottomEdge = nav.height ? Math.min(visualBottom, nav.top - inset) : visualBottom;
  const rect = anchor.getBoundingClientRect();
  if (rect.bottom <= topEdge || rect.top >= bottomEdge || bottomEdge <= topEdge) return false;
  overlay.style.maxWidth = `${rightEdge - leftEdge}px`;
  overlay.style.maxHeight = '';
  const { width, height } = overlay.getBoundingClientRect();
  const above = Math.max(0, rect.top - topEdge - inset);
  const below = Math.max(0, bottomEdge - rect.bottom - inset);
  const openBelow = preferBelow ? (height <= below || (height > above && below >= above)) :
    (height > above && (height <= below || below > above));
  const available = openBelow ? below : above;
  const anchored = available >= 36 || height <= available;
  const maxHeight = anchored ? available : bottomEdge - topEdge;
  const visibleHeight = Math.min(height, maxHeight);
  const top = !anchored ? (openBelow ? bottomEdge - visibleHeight : topEdge) :
    openBelow ? rect.bottom + inset : rect.top - inset - visibleHeight;
  const left = preferBelow ? rect.right - width : rect.left + (rect.width - width) / 2;
  overlay.style.maxHeight = `${maxHeight}px`;
  overlay.style.left = `${Math.max(leftEdge, Math.min(left, rightEdge - width))}px`;
  overlay.style.top = `${top}px`;
  return true;
}

function closeChartPoint(point) {
  point.setAttribute('aria-expanded', 'false');
  point.closest('.chart-frame').querySelector('.point-label').hidden = true;
}

function selectChartPoint(point) {
  const active = view.querySelector('.chart-point[aria-expanded="true"]');
  if (active) closeChartPoint(active);
  if (active === point) return;
  const label = point.closest('.chart-frame').querySelector('.point-label');
  label.hidden = false;
  label.textContent = point.dataset.point;
  point.setAttribute('aria-expanded', 'true');
  if (!placeOverlay(point.querySelector('.point-dot'), label, false)) closeChartPoint(point);
}

function positionMenu(menu) {
  if (!placeOverlay(menu.querySelector('summary'), menu.querySelector('.menu-actions'), true)) menu.open = false;
}

function repositionOverlays() {
  for (const menu of view.querySelectorAll('.action-menu[open]')) positionMenu(menu);
  const point = view.querySelector('.chart-point[aria-expanded="true"]');
  if (!point) return;
  const label = point.closest('.chart-frame').querySelector('.point-label');
  if (!placeOverlay(point.querySelector('.point-dot'), label, false)) closeChartPoint(point);
}

view.addEventListener('toggle', event => {
  if (event.target.matches('.action-menu[open]')) positionMenu(event.target);
  if (event.target.isConnected && event.target.matches('[data-shopping-group]')) {
    shoppingGroupState.set(event.target.dataset.shoppingGroup, event.target.open);
  }
}, true);
view.addEventListener('invalid', event => {
  const food = event.target.closest('#plan-meal-form .entry > details, #meal-editor .entry > details');
  if (food) food.open = true;
  const content = event.target.closest('.exercise-content[hidden]');
  if (!content) return;
  const section = content.closest('[data-exercise]');
  expandedExercises.add(section.dataset.exercise);
  content.hidden = false;
  const toggle = section.querySelector('[data-action="toggle-exercise"]');
  toggle.setAttribute('aria-expanded', 'true');
}, true);
window.addEventListener('resize', repositionOverlays);
window.addEventListener('scroll', repositionOverlays, { passive: true });
window.visualViewport?.addEventListener('resize', repositionOverlays);
window.visualViewport?.addEventListener('scroll', repositionOverlays);
function updateVisibleViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  const bottom = Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height);
  root.style.setProperty('--viewport-height', `${viewport.height}px`);
  root.style.setProperty('--viewport-top', `${viewport.offsetTop}px`);
  root.style.setProperty('--viewport-bottom-inset', `${bottom}px`);
  root.classList.toggle('keyboard-open', viewport.scale === 1 && window.innerHeight - viewport.height > 100 &&
    document.activeElement?.matches('input:not([type=hidden]), textarea'));
}
window.visualViewport?.addEventListener('resize', updateVisibleViewport);
window.visualViewport?.addEventListener('scroll', updateVisibleViewport);
window.addEventListener('resize', updateVisibleViewport);
document.addEventListener('focusin', updateVisibleViewport);
document.addEventListener('focusout', () => requestAnimationFrame(updateVisibleViewport));
updateVisibleViewport();

document.addEventListener('click', event => {
  const menu = event.target.closest('.action-menu');
  const action = event.target.closest('[data-action]');
  for (const open of view.querySelectorAll('.action-menu[open]')) {
    if (open !== menu || action) open.open = false;
  }
  if (!event.target.closest('.chart-point, .point-label')) {
    const active = view.querySelector('.chart-point[aria-expanded="true"]');
    if (active) closeChartPoint(active);
  }
}, true);

document.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('[data-food-query], [data-catalog-query], input[data-catalog-field]')) {
    event.preventDefault();
    return;
  }
  const point = event.target.closest('.chart-point');
  if (event.target.matches?.('tr[data-action="select-workout-set"]') && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (point && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    selectChartPoint(point);
    return;
  }
  if (event.key !== 'Escape') return;
  const active = view.querySelector('.chart-point[aria-expanded="true"]');
  if (active) closeChartPoint(active);
  const menu = view.querySelector('.action-menu[open]');
  if (!menu) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  refreshInstallCard();
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installedHere = true;
  refreshInstallCard();
});

standalone.addEventListener('change', refreshInstallCard);

window.addEventListener('hashchange', () => {
  if (!ready) return;
  supersetEditor = null;
  closeMore();
  if (confirmDialog.open) confirmDialog.close('cancel');
  if (appointmentPicker.open) appointmentPicker.close();
  fileImport = null;
  render();
  window.scrollTo(0, 0);
});

async function start() {
  $('#today').textContent = new Intl.DateTimeFormat('it-IT', { dateStyle: 'full' }).format(new Date());
  try {
    storage = await openStorage();
    state = { ...initialState(), ...await storage.read() };
    state.mealPlan ??= [];
    state.shoppingChecks ??= [];
    state.workoutProgram ??= [];
    for (const workout of [...state.workouts, ...state.routines, state.draft]) {
      if (workout) migrateSupersets(workout);
    }
    state.backupStatus.frequency ??= 'weekly';
    if (state.backupStatus.firstChange === null && [state.workouts, state.weights, state.foods, state.mealPlan, state.routines, state.shoppingChecks].some(rows => rows.length)) {
      state.backupStatus.firstChange = state.backupStatus.lastChange = Date.now();
      persist(false);
    }
  } catch {
    writable = false;
    notify('Archiviazione locale non disponibile in questo browser.');
  }
  timer = setupTimer(() => state.timer, value => {
    state.timer = value;
    if (writable) persist();
  }, notify);
  timer.refresh();
  ready = true;
  render();
  setInterval(updateWorkoutClock, 250);
  if (android) setInterval(updateCardio, 1000);
  checkReminders();
  setInterval(checkReminders, 60000);
  document.addEventListener('visibilitychange', checkReminders);
  if (!android && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

start();

