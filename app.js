import { initialState, openStorage, validateBackup } from './storage.js';
import { clock, elapsed, setupTimer } from './timer.js';
import { clearMealPlanFrom, mealsForDate, plannedVersion, setDailyOverride, setDailySkip, setPlannedVersion, setRecurringMeal, weekday } from './meal-plan.js';
import { DAYS, SET_KINDS, WORKOUT_TYPES, importFormats, parseImport, workoutProgramExample } from './imports.js';
import { PORTION_UNITS, manualItemsForWeek, shoppingResolutionsForWeek, shoppingRows } from './shopping-list.js';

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
const numeric = (label, name, value, min = 0, step = 'any', max = '') =>
  field(label, name, value, `type="number" min="${min}" step="${step}" ${max === '' ? '' : `max="${max}"`}`);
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
const baseSet = () => ({ id: id(), load: '', reps: '', seconds: '', distance: '', rpe: '', kind: 'Normale' });
const baseWorkout = () => ({
  id: id(), date: day(), name: '', type: types[0], note: '', rounds: 0,
  elapsed: 0, started: null, exercises: [], circuitEntry: 'total'
});
const baseMeal = (name = '') => ({ id: id(), name, manual: null, items: [] });
const measureFields = { load: ['reps'], reps: ['reps'], time: ['seconds'], distance: ['distance', 'seconds'] };
const completed = exercise => exercise.sets.filter(set => measureFields[exercise.metric].some(key => set[key] !== ''));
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
let programDate = day();
let assignNewRoutine = false;
let weightEdit = '';
let nutritionDate = day();
let nutritionTab = 'diary';
let shoppingDate = null;
let shoppingEditor = null;
let planDay = null;
let planEditor = null;
let mealEdit = '';
let foodEdit = '';
let progress = { type: '', period: 'session', metric: 'duration', exercise: '' };
const graphFilters = {
  weight: { mode: 'week', custom: customRange() },
  training: { mode: 'week', custom: customRange() }
};
let showWeightAverage = false;
let showWeightCalories = false;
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

function persist() {
  const snapshot = structuredClone(state);
  writes = writes.catch(() => {}).then(() => storage.write(snapshot));
  writes.catch(() => notify('Salvataggio locale fallito. Esporta un backup dalla sezione Dati.'));
  return writes;
}

function page() {
  const name = location.hash.slice(1);
  return ['oggi', 'allenamenti', 'peso', 'alimentazione', 'progressi', 'dati', 'info'].includes(name) ? name : 'oggi';
}

function render() {
  const active = page();
  chartData.clear();
  document.querySelectorAll('nav a').forEach(anchor => {
    if (anchor.dataset.page === active) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  });
  const pages = { oggi: home, allenamenti: workouts, peso: weights, alimentazione: nutrition, progressi: charts, dati, info };
  view.innerHTML = pages[active]();
  updateWorkoutClock();
}

function home() {
  const weight = [...state.weights].sort(byNewest)[0];
  const food = state.foods.find(entry => entry.date === day());
  const recent = [...state.workouts].sort(byNewest);
  return `<section class="hero"><h1>Il tuo diario</h1><p>Allenamento, peso e alimentazione in un unico posto.</p>
    <div class="actions">${state.draft ? button('Riprendi allenamento', 'resume', '', '') : ''}
    ${link('Vedi i progressi', 'progressi', 'secondary')}</div></section>
    <div class="grid">
      <a class="card stat peach" href="#allenamenti"><span>Allenamenti salvati</span><strong>${recent.length}</strong><small>Apri lo storico ↗</small></a>
      <a class="card stat lilac" href="#peso"><span>Ultima pesata</span><strong>${weight ? `${fmt.format(weight.kg)} kg` : '—'}</strong><small>${weight ? dateLabel(weight.date) : 'Aggiungi una pesata'} ↗</small></a>
      <a class="card stat yellow" href="#alimentazione"><span>Alimentazione di oggi</span><strong>${food && (food.manual !== null || food.meals.some(hasMealCalories)) ? `${fmt.format(foodTotal(food))} kcal` : '—'}</strong><small>Apri il diario ↗</small></a>
    </div><section class="card"><h2>Ultimi allenamenti</h2>${recent.length ?
      recent.slice(0, 3).map(item => `<div class="entry row"><strong>${esc(item.name)}</strong><small>${dateLabel(item.date)} · ${esc(item.type)} · ${duration(item)}</small></div>`).join('') :
      empty('Qui compariranno i tuoi allenamenti salvati.')}</section>`;
}

function workoutRow(item, kind) {
  const isRoutine = kind === 'routine';
  return `<div class="entry row with-menu"><div><strong>${esc(item.name)}</strong><br><small>${isRoutine ? '' : `${dateLabel(item.date)} · ${duration(item)} · `}${esc(item.type)} · ${item.exercises.length} esercizi</small></div>
    <div class="actions">${isRoutine ? button('Avvia', 'start-routine', item.id, '') : ''}
    ${actionMenu(item.name, button('Modifica', `edit-${kind}`, item.id),
      ...(isRoutine ? [] : [button('Duplica', 'duplicate', item.id), button('Crea scheda', 'make-routine', item.id)]),
      button('Elimina', `delete-${kind}`, item.id, 'danger'))}</div></div>`;
}

function workouts() {
  if (workoutEditor === 'routine' && routine) return workoutForm(routine, true);
  if (workoutEditor === 'draft' && state.draft) return workoutForm(state.draft, false);
  const recent = [...state.workouts].sort(byNewest).filter(item => !historyType || item.type === historyType);
  return `${intro('Allenamenti')}<div class="stack">
    <section class="card"><div class="row"><h2>Sessione</h2><div class="actions">
    ${state.draft ? button('Riprendi', 'resume', '', '') : button('Avvia ora', 'start', '', '') + button('Registra a posteriori', 'past')}</div></div>
    ${state.draft ? `<p>${esc(state.draft.name || 'Allenamento in corso')} · ${clock(elapsed(state.draft))}</p>` : ''}</section>
    ${workoutProgram()}
    <section class="card"><div class="row"><h2>Schede</h2><div class="actions">
    ${button('Importa scheda o programma', 'open-file-import', 'workout-routine')}${button('Nuova scheda', 'new-routine', '', '')}</div></div>
    ${state.routines.length ? state.routines.map(item => workoutRow(item, 'routine')).join('') : empty('Crea una scheda da riutilizzare negli allenamenti.')}</section>
    ${importPanel('workout-routine')}
    <section class="card"><div class="row"><h2>Storico</h2><label>Tipologia <select id="history-type">${options({ '': 'Tutte', ...choices(types) }, historyType)}</select></label></div>
    ${historyList(recent, 'workout', item => workoutRow(item, 'workout'), 'Nessuna sessione per questo filtro.')}</section>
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

function workoutForm(item, isRoutine) {
  const setField = (label, key, set, step, max) => numeric(label, key, set[key], 0, step, max);
  return `${intro(isRoutine ? 'Scheda di allenamento' : state.workouts.some(row => row.id === item.id) ? 'Dettagli sessione' : 'Sessione di allenamento')}
    <form id="workout-form" class="stack">
      <section class="card${isRoutine ? '' : ' with-menu workout-details'}"><div class="fields">
        ${required(field('Nome', 'name', item.name, 'maxlength="100" placeholder="Es. Full body"'))}
        <label>Tipologia <select name="type">${options(choices(types), item.type)}</select></label>
        ${isRoutine ? '' : required(field('Data', 'date', item.date, 'type="date"'))}
      </div>
      <div class="fields">${item.type === 'Circuito' ? `${numeric('Giri', 'rounds', item.rounds || '', item.circuitEntry === 'per-round' ? 1 : 0, 1)}
        <label>Le serie registrate coprono <select name="circuit-entry">${options({
          total: 'Tutto il circuito', 'per-round': 'Un giro da ripetere'
        }, item.circuitEntry ?? 'total')}</select></label>` : ''}
      ${isRoutine ? '' : numeric('Tempo accumulato (min, modificabile)', 'minutes', Math.round(item.elapsed / .6) / 100, 0, 'any')}</div>
      ${item.type === 'Circuito' && item.circuitEntry === 'per-round' ? '<small>Le misure delle serie saranno moltiplicate per il numero di giri.</small>' : ''}
      ${isRoutine ? '' : `<div class="actions"><strong id="workout-clock">${clock(elapsed(item))}</strong>
        ${button(item.started === null ? 'Avvia cronometro' : 'Pausa cronometro', 'workout-clock')}</div>`}
      <label>Note <textarea name="note" rows="2">${esc(item.note)}</textarea></label>
      ${isRoutine ? '' : actionMenu('allenamento', button('Torna alle schede', 'leave-workout'),
        button('Scarta bozza', 'discard', '', 'danger'))}
      </section>
      ${item.exercises.map(exercise => {
        const previous = isRoutine ? null : lastExercise(exercise.name, item.id);
        return `<section class="card with-menu" data-exercise="${esc(exercise.id)}">
          <div class="fields">${required(field('Esercizio', 'exercise-name', exercise.name, 'maxlength="100" placeholder="Es. Squat"'))}
            <label>Misura <select name="metric">${options(metrics, exercise.metric)}</select></label>
            ${field('Superserie', 'group', exercise.group, 'placeholder="Es. A" maxlength="24"')}
            ${numeric('Recupero (s)', 'rest', exercise.rest, 0, 1, 86400)}
          </div>
          <small data-previous ${previous ? '' : 'hidden'}>${previous ? `Ultima sessione · ${completed(previous).map(set => setSummary(set, previous.metric)).join(' / ')}` : ''}</small>
          <div>${exercise.sets.map((set, index) => `<div class="set with-menu" data-set="${esc(set.id)}">
            <small>Serie ${index + 1}</small>
            ${exercise.metric === 'load' ? setField('kg', 'load', set, 'any') : ''}
            ${['load', 'reps'].includes(exercise.metric) ? setField('Rip.', 'reps', set, 1) : setField('Secondi', 'seconds', set, 'any')}
            ${exercise.metric === 'distance' ? setField('km', 'distance', set, 'any') : ''}
            ${isRoutine ? '' : setField('RPE', 'rpe', set, '0.5', 10)}
            <label>Tipo <select name="kind">${options(choices(SET_KINDS), set.kind ?? 'Normale')}</select></label>
            ${actionMenu('serie ' + (index + 1), button('Elimina serie', 'remove-set', '', 'danger'))}</div>`).join('')}</div>
          <div class="actions">${button('Aggiungi serie', 'add-set')}
            ${isRoutine ? '' : `<button type="button" class="secondary" data-action="exercise-rest" aria-label="Avvia recupero" title="Avvia recupero" ${exercise.rest > 0 ? '' : 'hidden'}>◷</button>`}
            ${actionMenu(exercise.name || 'esercizio', button('Rimuovi esercizio', 'remove-exercise', '', 'danger'))}</div>
        </section>`;
      }).join('')}
      <section class="card actions${isRoutine ? '' : ' workout-footer'}">${button('Aggiungi esercizio', 'add-exercise')}
        <button type="submit">${isRoutine ? 'Salva scheda' : 'Salva allenamento'}</button>
        ${isRoutine ? button('Annulla', 'leave-workout') : ''}</section>
    </form>`;
}

function updateWorkoutClock() {
  const output = $('#workout-clock');
  if (output && state.draft) output.textContent = clock(elapsed(state.draft));
}

const activeWorkout = () => workoutEditor === 'routine' ? routine : state.draft;
function draftFrom(source) {
  const copy = source ? structuredClone(source) : baseWorkout();
  copy.id = id();
  copy.date = day();
  copy.elapsed = 0;
  copy.started = null;
  delete copy.programSlot;
  return copy;
}

function openDraft(item) {
  if (state.draft) return notify('Salva o scarta la sessione in corso prima di aprirne un’altra.');
  state.draft = item;
  workoutEditor = 'draft';
  persist();
  if (page() === 'allenamenti') render();
  else location.hash = 'allenamenti';
}

function chartAxis(points, unit, integerTicks, top) {
  if (!points.length) return null;
  const max = points.reduce((highest, point) => Math.max(highest, point.value), -Infinity);
  const min = points.reduce((lowest, point) => Math.min(lowest, point.value), Infinity);
  const paddedLow = unit === 'kg' ? min - Math.max((max - min) * .1, .2) : 0;
  const paddedHigh = max + Math.max((max - paddedLow) * .12, unit === 'kg' ? .2 : 1);
  const low = integerTicks ? Math.max(0, Math.floor(paddedLow)) : paddedLow;
  const step = integerTicks ? Math.max(1, Math.ceil((paddedHigh - low) / 3)) : (paddedHigh - low) / 3;
  const high = low + 3 * step;
  const ticks = Array.from({ length: 4 }, (_, index) => {
    const value = low + index * step;
    return { value, label: fmt.format(value) };
  });
  const margin = Math.min(196, Math.max(...ticks.map(tick => tick.label.length)) * 16 + 14);
  return { ticks, margin, y: value => 296 - (296 - top) * (value - low) / (high - low) };
}

function chart(key, series, unit, range, { bySession = false, integerTicks = false, secondaryUnit } = {}) {
  const values = series.flatMap(line => line.points).sort((a, b) => a.date.localeCompare(b.date));
  if (!values.length) return empty('Nessun dato per questa vista.');
  const firstDate = bySession ? values[0].date : range.start;
  const lastDate = bySession ? values.at(-1).date : range.end;
  const start = parseDay(firstDate).getTime();
  const end = parseDay(lastDate).getTime();
  const secondaryPoints = series.filter(line => line.secondary).flatMap(line => line.points);
  const top = secondaryPoints.length ? 60 : 35;
  const primary = chartAxis(series.filter(line => !line.secondary).flatMap(line => line.points), unit, integerTicks, top);
  const secondary = chartAxis(secondaryPoints, secondaryUnit, true, top);
  const left = Math.max(106, primary?.margin ?? 0);
  const right = secondary ? 640 - Math.max(90, secondary.margin) : 612;
  const middle = (left + right) / 2;
  const x = (date, index) => {
    if (bySession) return values.length === 1 ? middle : left + (right - left) * index / (values.length - 1);
    return start === end ? middle : left + (right - left) * (parseDay(date).getTime() - start) / (end - start);
  };
  const pointLabel = point => dateRangeLabel(point.date, point.end ?? point.date) + (point.name ? ' · ' + point.name : '');
  const lineUnit = line => line.secondary ? secondaryUnit : unit;
  const pointDetail = (line, point) => `${pointLabel(point)} · ${line.name} · ${fmt.format(point.value)} ${lineUnit(line)}` +
    (point.sessions ? ` · ${point.sessions} ${point.sessions === 1 ? 'sessione' : 'sessioni'}` : '') +
    (point.partial ? ' · Totale parziale' : '');
  const rows = series.flatMap(line => line.points.map(point => ({ date: point.date, label: pointDetail(line, point) })));
  chartData.set(key, rows.sort((a, b) => a.date.localeCompare(b.date)).map(row => row.label));
  const colors = ['#245c4e', '#90509a', '#a34a24'];
  const colorFor = (line, index) => line.secondary ? colors[2] : colors[index % colors.length];
  const grid = primary ?? secondary;
  return `<div class="chart-frame">
    <svg class="chart" viewBox="0 0 640 350" role="group" aria-label="Grafico in ${esc(unit)}${secondary ? ' e ' + esc(secondaryUnit) : ''}">
    ${grid.ticks.map(({ value }) => `<line x1="${left}" x2="${right}" y1="${grid.y(value)}" y2="${grid.y(value)}" stroke="#dce5da"/>`).join('')}
    ${primary?.ticks.map(({ value, label }) =>
      `<text class="chart-axis" x="${left - 10}" y="${primary.y(value)}" dominant-baseline="middle" text-anchor="end">${label}</text>`).join('') ?? ''}
    ${secondary ? `<text class="chart-axis" x="${left - 10}" y="27" dominant-baseline="middle" text-anchor="end">${esc(unit)}</text>
      <text class="chart-axis chart-axis-secondary" x="${right + 10}" y="27" dominant-baseline="middle">${esc(secondaryUnit)}</text>
      ${secondary.ticks.map(({ value, label }) =>
        `<text class="chart-axis chart-axis-secondary" x="${right + 10}" y="${secondary.y(value)}" dominant-baseline="middle">${label}</text>`).join('')}` : ''}
    ${series.map((line, index) => {
      if (!line.points.length) return '';
      const { y } = line.secondary ? secondary : primary;
      const color = colorFor(line, index);
      return `<polyline points="${line.points.map((point, position) => `${x(point.date, position)},${y(point.value)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="3"/>
        ${line.points.map((point, position) => {
          const label = esc(pointDetail(line, point));
          return `<g class="chart-point" transform="translate(${x(point.date, position)} ${y(point.value)})" role="button"
            tabindex="0" aria-expanded="false" aria-label="${label}" data-point="${label}">
            <circle class="point-hit" r="15" fill="transparent"/>
            <circle class="point-dot" ${point.partial ? `r="5" fill="#fffefa" stroke="${color}" stroke-width="2"` : `r="4" fill="${color}"`}><title>${label}</title></circle></g>`;
        }).join('')}`;
    }).join('')}
    <text class="chart-axis" x="${secondary ? 12 : left}" y="337">${dateLabel(firstDate)}</text>
    ${firstDate !== lastDate ? `<text class="chart-axis" x="${secondary ? 628 : right}" y="337" text-anchor="end">${dateLabel(lastDate)}</text>` : ''}
    </svg><div class="point-label" role="status" hidden></div></div>
    <ul class="chart-values">${series.map((line, index) => `<li><span style="color:${colorFor(line, index)}" aria-hidden="true">●</span> ${esc(line.name)} (${esc(lineUnit(line))})</li>`).join('')}
    ${values.some(point => point.partial) ? '<li><span class="chart-axis-secondary" aria-hidden="true">○</span> Totale parziale</li>' : ''}</ul>
    <details><summary>Dati del grafico</summary><div data-chart-data>${chartDataPage(key)}</div></details>`;
}

function caloriePoints(range) {
  return state.foods.filter(entry => inRange(entry.date, range)).sort((a, b) => a.date.localeCompare(b.date))
    .flatMap(entry => {
      if (entry.manual !== null) return [{ date: entry.date, value: entry.manual }];
      if (!entry.meals.some(hasMealCalories)) return [];
      const plan = mealsForDate(state.mealPlan, entry.date, entry);
      const partial = plan.some(row => !row.logged && !row.skipped) || entry.meals.some(meal => !hasCompleteMealCalories(meal));
      return [{ date: entry.date, value: foodTotal(entry), partial }];
    });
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
  return `${intro('Peso corporeo')}<div class="stack">
    <form class="card" id="weight-form"><h2>${edited ? 'Modifica pesata' : 'Aggiungi pesata'}</h2><div class="fields">
    ${required(field('Data', 'date', edited?.date ?? day(), 'type="date"'))}${required(numeric('Peso (kg)', 'kg', edited?.kg, .1, 'any'))}
    <button type="submit">Salva pesata</button>${edited ? button('Annulla', 'cancel-weight') : ''}</div></form>
    <section class="card"><h2>Andamento</h2>${periodControls('weight')}
      <label class="inline"><input type="checkbox" id="show-average" ${showWeightAverage ? 'checked' : ''}> ${averageName}</label>
      ${showWeightAverage && !average.length ? empty('Servono almeno due pesate nella finestra di calcolo.') : ''}
      <label class="inline"><input type="checkbox" id="show-calories" ${showWeightCalories ? 'checked' : ''}> Mostra calorie assunte</label>
      ${showWeightCalories && !calories.length ? empty('Nessuna caloria registrata nel periodo scelto.') : ''}
      <div id="weight-chart">${chart('weight', series, 'kg', range, { secondaryUnit: 'kcal' })}</div></section>
    <section class="card"><h2>Storico pesate</h2>${historyList(sorted.reverse(), 'weight', row =>
      `<div class="entry row with-menu"><span><strong>${fmt.format(row.kg)} kg</strong> · ${dateLabel(row.date)}</span>
      ${actionMenu('pesata', button('Modifica', 'edit-weight', row.id), button('Elimina', 'delete-weight', row.id, 'danger'))}</div>`, 'Nessuna pesata ancora.')}</section></div>`;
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
const weekdayDate = (reference, index) => nextDate(bucket(reference, 'week'), (index + 6) % 7);
const planDate = index => weekdayDate(nutritionDate, index);
const planRows = date => mealsForDate(state.mealPlan, date);
const plannedRowsForDiary = (date, diary) => mealsForDate(state.mealPlan, date, diary).filter(row =>
  plannedVersion(row.slot, date)?.meal || diary?.planOverrides?.some(item => item.id === row.slot.id && item.meal));
const dailyPlanRows = () => plannedRowsForDiary(nutritionDate, nutritionEntry());
const chosenPlanDate = () => planDate(planDay ?? weekday(nutritionDate));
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

function workoutProgram() {
  const selected = weekday(programDate);
  const routines = new Map(state.routines.map(item => [item.id, item]));
  const slots = state.workoutProgram.filter(slot => slot.weekday === selected && routines.has(slot.routineId));
  const past = programDate < day();
  return `<section class="card" id="workout-program">
    <div class="row"><div><h2>Programma settimanale</h2><small>Schede organizzate per giorno della settimana</small></div>
      <label>Data <input type="date" id="program-date" value="${programDate}"></label></div>
    <div class="weekday-picker" role="group" aria-label="Giorno del programma">${weekDaysInOrder.map(index =>
      `<button type="button" class="secondary" data-action="pick-program-day" data-key="${index}"
        aria-pressed="${index === selected}">${weekdays[index]}</button>`).join('')}</div>
    <h3>${weekdays[selected]} · ${dateLabel(programDate)}</h3>
    ${slots.length ? slots.map(slot => {
      const template = routines.get(slot.routineId);
      const logged = state.workouts.find(item => item.programSlot === slot.id && item.date === programDate);
      const draft = state.draft?.programSlot === slot.id && state.draft.date === programDate;
      return `<article class="entry row with-menu">
        <div><strong>${esc(template.name)}</strong><br><small>${esc(template.type)} · ${template.exercises.length} esercizi${logged ? ' · Completato' : ''}</small></div>
        <div class="actions">${logged ? button('Apri sessione', 'edit-workout', logged.id) :
          draft ? button('Riprendi', 'resume', '', '') : programDate <= day() ?
            button(past ? 'Registra sessione' : 'Avvia', 'start-program-slot', slot.id, '') : ''}
          ${actionMenu(template.name, button('Rimuovi dal programma', 'remove-program-slot', slot.id, 'danger'))}</div></article>`;
    }).join('') + copyDayForm('workouts', selected) : empty('Nessuna scheda assegnata a questo giorno.')}
    ${routines.size ? `<form class="fields" id="assign-program-routine">
      <label>Scheda <select name="routine" required><option value="">Scegli una scheda</option>${state.routines.map(item =>
        `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select></label><button type="submit">Assegna al giorno</button></form>` : ''}
    ${button('Crea e assegna una scheda', 'new-program-routine')}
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
    ${rows.length ? rows.map(({ slot, meal, logged, skipped }) => `<article class="entry with-menu plan-meal">
      <h3>${esc((logged ?? meal).name)}</h3>
      <small>${logged ? 'Registrato' : skipped ? 'Saltato' : 'Da confermare'} · ${mealCalories(logged ?? meal)}</small>
      ${mealDescription(logged ?? meal)}
      ${!logged && !skipped ? button('Conferma pasto', 'confirm-plan-meal', slot.id) : ''}
      ${actionMenu(meal.name, button('Modifica', 'edit-daily-plan', slot.id),
        ...(logged ? [] : [button(skipped ? 'Ripristina pasto' : 'Salta pasto', 'toggle-plan-skip', slot.id)]))}
    </article>`).join('') : empty('Nessun pasto previsto per questo giorno.')}</section>`;
}

function weeklyPlan() {
  const selected = planDay ?? weekday(nutritionDate);
  const date = chosenPlanDate();
  const rows = planRows(date);
  return `<section class="card">
    <div class="row"><div><h2>Piano settimanale</h2><small>Settimana dal ${dateLabel(bucket(nutritionDate, 'week'))}</small></div>
    <div class="actions">${button('Importa piano', 'open-file-import', 'meal-plan')}${button('Aggiungi pasto previsto', 'new-plan-meal', '', '')}</div></div>
    <div class="weekday-picker" role="group" aria-label="Giorno del piano">${weekDaysInOrder.map(index =>
      `<button type="button" class="secondary" data-action="pick-plan-day" data-key="${index}" aria-pressed="${index === selected}">${weekdays[index]}</button>`).join('')}</div>
    <small>Modifiche valide da ${weekdays[selected].toLowerCase()} ${dateLabel(date)}.</small>
    ${rows.length ? rows.map(({ slot, meal }, index) => `<article class="entry with-menu plan-meal">
      <h3>${esc(meal.name)}</h3><small>${mealCalories(meal)}</small>${mealDescription(meal)}
      ${actionMenu(meal.name, button('Modifica', 'edit-weekly-plan', slot.id),
        ...(index > 0 ? [button('Sposta su', 'plan-move-up', slot.id)] : []),
        ...(index < rows.length - 1 ? [button('Sposta giù', 'plan-move-down', slot.id)] : []),
        button('Rimuovi dal piano', 'remove-plan-meal', slot.id, 'danger'))}</article>`).join('') + copyDayForm('meals', selected) : empty('Aggiungi il primo pasto previsto per questo giorno.')}
    ${state.mealPlan.length ? `<details class="copy-day"><summary>Svuota piano</summary>
      <form class="stack" id="clear-meal-plan">
        ${required(field('Rimuovi i pasti dal', 'date', nutritionDate, 'type="date"'))}
        <p>Rimuove i pasti previsti da quella data, in tutti i giorni della settimana. I pasti registrati restano nel diario.</p>
        <div class="actions"><button type="submit" class="danger">Svuota piano</button></div>
      </form></details>` : ''}</section>`;
}

function planSources(date) {
  const week = bucket(date, 'week');
  return [
    ...state.favorites.map(meal => [`favorite:${meal.id}`, meal, `Preferiti · ${meal.name}`]),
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
    <div class="row"><div><h2>${scoped ? 'Modifica pasto previsto' : 'Pasto del piano settimanale'}</h2>
      <small>${weekdays[weekday(date)]} · ${dateLabel(date)}</small></div>${button('Annulla', 'cancel-plan-edit')}</div>
    ${sources.length ? `<div class="fields"><label>Copia un pasto <select name="source"><option value="">Scegli un pasto</option>
      ${sources.map(([key, , label]) => `<option value="${esc(key)}">${esc(label)}</option>`).join('')}</select></label>
      <button type="button" class="secondary" data-plan-operation value="copy">Copia nell’editor</button></div>` : ''}
    <div class="fields">${required(field('Nome del pasto', 'name', meal.name, 'maxlength="100" placeholder="Es. Colazione"'))}
      ${numeric('Stima del pasto (kcal)', 'kcal', meal.manual)}</div>
    <label>Descrizione <textarea name="note" rows="2" placeholder="Es. Yogurt con avena e frutta">${esc(meal.note)}</textarea></label>
    ${meal.items.map((item, index) => `<div class="entry with-menu">
      <div class="fields">${required(field('Alimento', `item-name-${index}`, item.name))}
        ${portionFields(item, `-${index}`)}
        ${numeric('Energia (kcal)', `item-kcal-${index}`, item.kcal)}${numeric('Proteine (g)', `item-protein-${index}`, item.protein)}
        ${numeric('Carboidrati (g)', `item-carbs-${index}`, item.carbs)}${numeric('Grassi (g)', `item-fat-${index}`, item.fat)}</div>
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
  const item = (row, detail, actions) => `<li ${actions.length ? 'class="with-menu"' : ''} data-shopping-name="${esc(row.name)}"><label class="shopping-item">
    <input type="checkbox" data-shopping-item="${esc(row.id)}" ${checked.has(row.id) ? 'checked' : ''}>
    <span><strong>${esc(row.name)}</strong><small>${detail}</small></span></label>
    ${actions.length ? actionMenu(row.name, ...actions) : ''}</li>`;
  return `<section class="card" id="shopping-list" data-week="${start}">
    <div class="row"><div><h2>Lista della spesa</h2><p>${dateRangeLabel(start, end)}</p></div>
      <label>Settimana di riferimento <input type="date" id="shopping-date" value="${shoppingDate ?? nutritionDate}"></label>
      ${button('Aggiungi voce', 'add-shopping-item', '', '')}</div>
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
    ${measured.length ? `<ul class="shopping-items">${measured.map(row => item(row, quantity(row) +
      (row.manualIds.some(key => manualItems.find(item => item.id === key)?.recurring) ? ' · Voce ricorrente' : ''), [...row.sources.map(source => {
      const { original } = resolutions.find(item => item.id === source);
      return button(row.sources.length === 1 ? 'Modifica nome e quantità' : `Modifica ${esc(original)}`, 'edit-shopping-resolution', source);
    }), ...row.manualIds.flatMap(key => {
      const manual = manualItems.find(item => item.id === key);
      const label = row.manualIds.length === 1 ? 'voce aggiunta' : esc(`${manual.name} · ${fmt.format(manual.quantity)} ${manual.unit}`);
      return [button(`Modifica ${label}`, 'edit-shopping-item', key), button(`Elimina ${label}`, 'delete-shopping-item', key, 'danger')];
    })])).join('')}</ul>` : ''}
    ${unmeasured.length ? `<h3>Quantità da verificare</h3><ul class="shopping-items">${unmeasured.map(row =>
      item(row, `${dateLabel(row.date)} · ${esc(row.meal)}`, [
        button('Specifica nome e quantità', 'edit-shopping-resolution', row.source),
        button('Elimina voce', 'discard-shopping-item', row.id, 'danger')
      ])).join('')}</ul>` : ''}
    ${!measured.length && !unmeasured.length ? empty('Nessuna voce da acquistare per questa settimana.') : ''}</section>`;
}

function nutrition() {
  const tabs = `<div class="actions nutrition-tabs" role="group" aria-label="Viste alimentazione">
    ${Object.entries({ diary: 'Diario giornaliero', plan: 'Piano settimanale', shopping: 'Lista della spesa' }).map(([tab, title]) =>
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
  if (nutritionTab === 'plan') return `${heading}<div class="stack"><section class="card yellow">${dayField}</section>
    ${weeklyPlan()}${importPanel('meal-plan')}${planEditor ? planMealForm() : ''}</div>`;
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
    ${meals.length ? meals.map(item => `<div class="entry row with-menu"><div><strong>${esc(item.name || 'Nuovo pasto')}</strong><br><small>${mealCalories(item)} · ${item.items.length} alimenti</small>${item.note ? `<p class="meal-note">${esc(item.note)}</p>` : ''}</div>
    <div class="actions">${actionMenu(item.name || 'pasto', button('Apri e modifica', 'edit-meal', item.id), button('Elimina', 'delete-meal', item.id, 'danger'))}</div></div>`).join('') :
    empty('Puoi registrare un pasto come stima o aggiungere i singoli alimenti.')}</section>
    ${meal ? mealForm(meal) : ''}
    <div class="grid"><section class="card"><h2>Preferiti e ricette</h2>
    ${state.favorites.length ? state.favorites.map(item => `<div class="entry stack with-menu"><span>${esc(item.name)} <small>· ${mealCalories(item)}${hasMealCalories(item) ? ' per porzione' : ''}</small></span>
      <form class="fields favorite-form"><input type="hidden" name="favorite" value="${esc(item.id)}">
      ${required(numeric('Porzioni', 'portions', 1, .01, 'any', 1000))}
      <button type="submit">Aggiungi</button>${actionMenu(item.name, button('Elimina', 'delete-favorite', item.id, 'danger'))}</form></div>`).join('') : empty('Apri un pasto per salvarlo e riutilizzarlo.')}</section>
    <section class="card"><h2>Copia un pasto passato</h2><form id="copy-meal" class="stack">
    <label>Pasto <select name="source" required><option value="">Scegli un pasto</option>${[...state.foods].sort(byNewest).filter(row => row.date !== nutritionDate)
      .flatMap(row => row.meals.map(item => `<option value="${esc(item.id)}">${dateLabel(row.date)} · ${esc(item.name || 'Pasto')}</option>`)).join('')}</select></label>
    <button type="submit">Copia nel giorno selezionato</button></form></section></div></div>`;
}

function mealForm(meal) {
  const edited = meal.items.find(item => item.id === foodEdit);
  const sum = meal.items.reduce((total, item) => total + item.kcal, 0);
  return `<section class="card" id="meal-editor"><div class="row"><h2>${esc(meal.name || 'Nuovo pasto')}</h2>${button('Chiudi', 'close-meal')}</div>
    <form id="meal-form" class="fields">${required(field('Nome del pasto', 'name', meal.name, 'placeholder="Es. Colazione"'))}
    ${numeric('Stima del pasto (kcal)', 'kcal', meal.manual)}<button type="submit">Salva pasto</button></form>
    ${meal.manual !== null ? `<small>${fmt.format(sum)} kcal dagli alimenti · ${totalLabel(meal.manual, sum)}</small>
    ${button('Usa somma degli alimenti', 'clear-meal-total')}` : ''}
    ${meal.items.map(item => `<div class="entry row with-menu"><span>${esc(foodLabel(item))}${item.kcal === null ? '' : ` · ${fmt.format(item.kcal)} kcal`}</span><div class="actions">
      ${actionMenu(item.name, button('Modifica', 'edit-food', item.id), button('Elimina', 'delete-food', item.id, 'danger'))}</div></div>`).join('')}
    <form id="food-form" class="stack"><h3>${edited ? 'Modifica alimento' : 'Aggiungi alimento'}</h3>
      <div class="fields">${required(field('Alimento', 'name', edited?.name, 'placeholder="Es. Yogurt"'))}
      ${portionFields(edited)}
      ${numeric('Energia (kcal)', 'kcal', edited?.kcal)}${numeric('Proteine (g)', 'protein', edited?.protein)}
      ${numeric('Carboidrati (g)', 'carbs', edited?.carbs)}${numeric('Grassi (g)', 'fat', edited?.fat)}</div>
      <div class="actions"><button type="submit">Salva alimento</button>${edited ? button('Annulla', 'cancel-food') : ''}</div></form>
    ${button('Salva nei preferiti / ricette', 'save-favorite')}</section>`;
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
  rounds: ['Giri di circuito', 'giri', row => row.rounds],
  exerciseTime: ['Tempo degli esercizi', 'min', row => exerciseTime(row) / 60],
  distance: ['Distanza', 'km', distance]
};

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
  const records = matchingType.flatMap(row => row.exercises.filter(item => exerciseKey(item) === progress.exercise)
    .flatMap(item => completed(item).flatMap(set => {
      const key = { load: 'load', reps: 'reps', time: 'seconds', distance: 'distance' }[item.metric];
      if (set[key] === '') return [];
      const unit = { load: 'kg', reps: 'rip.', time: 's', distance: 'km' }[item.metric];
      return [{ date: row.date, value: set[key], unit, note: setSummary(set, item.metric) }];
    })));
  const bestByDay = new Map();
  for (const record of records) {
    if (!inRange(record.date, range)) continue;
    if (!bestByDay.has(record.date) || record.value > bestByDay.get(record.date).value) bestByDay.set(record.date, record);
  }
  const record = records.reduce((best, item) => !best || item.value > best.value ? item : best, null);
  return `${intro('Progressi')}<div class="stack"><section class="card">${periodControls('training')}</section>
    <section class="card"><h2>Andamento degli allenamenti</h2>
    <div class="fields"><label>Tipologia <select data-progress="type">${options({ '': 'Tutte', ...choices(types) }, progress.type)}</select></label>
    <label>Raggruppa per <select data-progress="period">${options({ session: 'Sessione', week: 'Settimana', month: 'Mese' }, progress.period)}</select></label>
    <label>Misura <select data-progress="metric">${options(Object.fromEntries(Object.entries(progressMetrics).map(([key, [label]]) => [key, label])), progress.metric)}</select></label></div>
    ${totals.length ? `<ul class="chart-values" aria-label="Totali degli allenamenti filtrati">${totals.join('')}</ul>` : ''}
    ${chart('training', [{ name: progressMetrics[progress.metric][0], points: series }], unit, range, { bySession, integerTicks: true })}</section>
    <section class="card"><h2>Progressi per esercizio</h2>
    <label>Esercizio <select data-progress="exercise">${options({ '': 'Scegli esercizio', ...Object.fromEntries(exercises) }, progress.exercise)}</select></label>
    ${record ? `<p><strong>Record personale nello storico</strong> · ${esc(record.note)} · ${dateLabel(record.date)}</p>
    ${chart('exercise', [{ name: 'Miglior serie del giorno', points: [...bestByDay.values()] }], record.unit, range, { integerTicks: true })}` :
    empty(progress.exercise ? 'Nessuna serie per questo esercizio nel periodo scelto.' : 'Seleziona un esercizio con serie registrate.')}</section></div>`;
}

function dati() {
  return `${intro('I tuoi dati', 'Lo storico è salvato in questo browser.')}<div class="grid">
    <section class="card"><h2>Esporta</h2><p>Salva una copia completa o apri i dati in un foglio di calcolo.</p><div class="actions">
      ${button('Backup JSON', 'export-json', '', '')}${button('Esporta CSV', 'export-csv')}</div></section>
    <form class="card" id="import-form"><h2>Ripristina da backup</h2><p>Il ripristino sostituisce i dati presenti, compresa la sessione in corso.</p>
    <label>File di backup <input type="file" name="backup" accept=".json,application/json" required></label><button type="submit">Ripristina</button></form></div>`;
}

function installCard() {
  const installed = standalone.matches || navigator.standalone || installedHere;
  const instructions = appleMobile ?
    'In Safari, tocca Condividi, poi Aggiungi alla schermata Home e attiva Apri come app web.' :
    'Apri il menu del browser e cerca Installa app o Aggiungi alla schermata Home. In Safari su Mac, usa File → Aggiungi al Dock.';
  return `<section class="card" id="install-card"><h2>Installa FitLog</h2>
    ${installed ? '<p role="status">FitLog è installata su questo dispositivo.</p>' : `
      <p>Aggiungi FitLog alle tue app per aprire il diario in una finestra dedicata.</p>
      ${installPrompt ? button('Installa FitLog', 'install-app', '', '') : `<p>${instructions}</p>`}`}</section>`;
}

function importHelp() {
  return `<section class="card" id="import-help">
    <h2>Importazione da file</h2>
    <p>Allega il documento originale alla tua AI e incolla il prompt corrispondente. Se contiene dati personali che preferisci tenere privati, rimuovili prima di allegarlo.</p>
    <p><strong>Prima di caricare il JSON, confrontalo con l’originale.</strong> Verifica i giorni della settimana, i pasti, le porzioni e le calorie oppure le assegnazioni delle schede, gli esercizi, le serie, i carichi, le ripetizioni e i recuperi. Controlla gli stessi dati nell’anteprima di FitLog prima di confermare.</p>
    <p>Per i valori nutrizionali integrati da Internet, verifica nelle note le fonti e le stime. Controlla che l’alimento generico usato sia comparabile e che i valori si riferiscano alla porzione indicata nel piano.</p>
    ${Object.entries(importFormats).map(([type, format]) => `<details class="entry prompt-details">
      <summary>${format.label}</summary>
      <div class="actions">${button('Copia prompt', 'copy-import-prompt', type, '')}
      ${button('Scarica esempio JSON', 'download-import-example', type)}
      ${type === 'workout-routine' ? button('Scarica esempio programma settimanale', 'download-import-example', 'workout-program') : ''}</div>
      <label>Prompt per ${format.label.toLowerCase()}
        <textarea id="prompt-${type}" rows="12" readonly>${esc(format.prompt)}</textarea>
      </label></details>`).join('')}
  </section>`;
}

async function copyImportPrompt(type, trigger) {
  const prompt = importFormats[type].prompt;
  const textarea = $(`#prompt-${type}`);
  try {
    await navigator.clipboard.writeText(prompt);
    trigger.textContent = 'Copiato';
    notify('Prompt copiato.');
    setTimeout(() => { trigger.textContent = 'Copia prompt'; }, 2000);
  } catch {
    textarea?.focus();
    textarea?.select();
    notify('Testo selezionato. Usa il comando Copia del dispositivo.');
  }
}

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

function info() {
  const sections = [
    ['oggi', 'Oggi', 'Consulta le ultime attività, l’ultima pesata e le calorie registrate oggi. Se hai una sessione in corso, puoi riprenderla da qui.'],
    ['allenamenti', 'Allenamenti', 'Nel Programma settimanale assegna le schede ai giorni, copiale in altri giorni o avvia la sessione prevista. Puoi anche registrare un allenamento passato. Le serie con dati contano al salvataggio.'],
    ['peso', 'Peso', 'Inserisci data e peso. Scegli il periodo del grafico e tocca un punto per leggere la pesata.',
      'La media mobile attenua le oscillazioni quotidiane e aiuta a leggere la tendenza del peso. Con una finestra di 7 giorni, per ogni pesata FitLog calcola la media delle misure di quel giorno e dei sei precedenti. La durata della finestra segue il periodo selezionato.',
      'Per esempio, se negli ultimi sette giorni hai registrato 74,0 kg, 74,6 kg e 74,3 kg, la media è 74,3 kg. I giorni senza pesata restano fuori dal calcolo. A ogni nuova pesata la finestra avanza e le misure troppo vecchie escono dalla media.'],
    ['alimentazione', 'Alimentazione', 'Imposta i pasti nel Piano settimanale. Durante l’importazione puoi aggiungerli al piano esistente oppure sostituirlo da una data. Usa Svuota piano per rimuovere i pasti previsti senza caricare un nuovo file.',
      'Nel Diario giornaliero puoi confermare i pasti, saltarli o modificarli solo per il giorno scelto oppure da quella data in poi.',
      'In Lista della spesa scegli una settimana e spunta ciò che hai acquistato. FitLog somma le quantità compatibili e mostra a parte le voci da verificare.'],
    ['progressi', 'Progressi', 'Scegli le date da mostrare, poi la misura e il raggruppamento. Tocca un punto per leggerne i dati. Per i circuiti, 3 giri con 10 piegamenti e 15 squat per giro fanno 75 ripetizioni. Usa «Un giro da ripetere» se registri il contenuto di un solo giro.'],
    ['dati', 'Dati', 'Il diario è salvato in questo browser. Esporta un backup JSON per ripristinarlo o spostarlo su un altro dispositivo. Il ripristino sostituisce i dati presenti. Il CSV serve per consultare i dati in un foglio di calcolo. Dopo il primo caricamento l’app può funzionare offline.']
  ];
  return `${intro('Info', 'Come usare il diario FitLog.')}<div class="grid">${installCard()}${sections.map(([key, title, ...paragraphs]) =>
    `<section class="card"><h2>${title}</h2>${paragraphs.map(text => `<p>${text}</p>`).join('')}${link('Apri ' + title, key, 'secondary')}</section>`).join('')}</div>${importHelp()}`;
}

function download(filename, contents, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: filename });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const normalizeName = name => name.trim().toLocaleLowerCase('it-IT');
const importNumber = (value, unit) => value === null ? '' : `${fmt.format(value)} ${unit}`;

function importDays(draft) {
  return draft.data.filter(entry => entry.meals.length).map(entry => {
    const index = DAYS.indexOf(entry.day);
    const date = nextDate(draft.date, (index - weekday(draft.date) + 7) % 7);
    const used = new Set(draft.mode === 'replace' ? [] : planRows(date).map(row => normalizeName(row.meal.name)));
    const duplicates = [];
    for (const meal of entry.meals) {
      const name = normalizeName(meal.name);
      if (used.has(name)) duplicates.push(meal.name);
      used.add(name);
    }
    return { date, index, meals: entry.meals, duplicates: [...new Set(duplicates)] };
  });
}

function previewMealPlan(draft) {
  const groups = importDays(draft);
  const summary = draft.mode === 'replace' ?
    `<p class="import-warning">Dal ${dateLabel(draft.date)} il nuovo piano sostituirà quello esistente. I giorni assenti dal file resteranno vuoti e i pasti già registrati resteranno nel diario.</p>` :
    '<p>I pasti importati verranno aggiunti a quelli già previsti.</p>';
  return summary + groups.map(({ date, index, meals, duplicates }) => `<section class="entry">
    <h3>${weekdays[index]} · da ${dateLabel(date)}</h3>
    ${duplicates.length ? `<p class="import-warning">Pasti con nome già presente per questo giorno: ${esc(duplicates.join(', '))}. Verranno aggiunti come voci separate.</p>` : ''}
    ${meals.map(meal => `<div class="import-preview-entry"><strong>${esc(meal.name)}</strong>
      <small> · ${mealCalories({ ...meal, manual: meal.kcal })}</small>
      ${meal.note ? `<p class="meal-note">${esc(meal.note)}</p>` : ''}
      ${meal.items.length ? `<ul class="meal-items">${meal.items.map(item => {
        const values = [importNumber(item.kcal, 'kcal'), importNumber(item.protein, 'g proteine'),
          importNumber(item.carbs, 'g carboidrati'), importNumber(item.fat, 'g grassi')].filter(Boolean);
        return `<li>${esc(foodLabel(item))}${values.length ? ` · ${values.join(' · ')}` : ''}</li>`;
      }).join('')}</ul>` : ''}</div>`).join('')}</section>`).join('');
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
          importNumber(set.distanceKm, 'km')].filter(Boolean);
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
    const groups = importDays({ ...draft, date });
    const slots = groups.flatMap(({ date, index, meals }) => {
      const firstOrder = draft.mode === 'replace' ? 0 : nextMealOrder(date);
      return meals.map(({ name, note, kcal, items }, position) => {
        const slot = { id: id(), weekday: index, versions: [] };
        const meal = { id: id(), name, note, manual: kcal, items: items.map(item => ({ ...item, id: id() })) };
        setPlannedVersion(slot, date, meal, firstOrder + position);
        return slot;
      });
    });
    if (draft.mode === 'replace') clearMealPlanFrom(state.mealPlan, state.foods, date);
    state.mealPlan = state.mealPlan.concat(slots);
    nutritionDate = groups.map(group => group.date).sort()[0];
    planDay = weekday(nutritionDate);
    fileImport = null;
    return saveAndRender(`Piano ${draft.mode === 'replace' ? 'sostituito' : 'importato'}. ${slots.length} ${slots.length === 1 ? 'pasto aggiunto' : 'pasti aggiunti'}.`);
  }
  const imported = new Map();
  let assignments = 0;
  for (const { day, routines } of draft.data) {
    for (const source of routines) {
      const signature = JSON.stringify(source);
      if (!imported.has(signature)) {
        const { name, type, note, rounds, circuitEntry, exercises } = source;
        const routine = { ...baseWorkout(), name, type, note, rounds: rounds ?? 0, circuitEntry: circuitEntry ?? 'total',
          exercises: exercises.map(exercise => ({ id: id(), name: exercise.name, metric: exercise.metric, group: exercise.superset,
            rest: exercise.restSeconds ?? 0, sets: exercise.sets.map(set => ({ ...baseSet(), load: set.loadKg ?? '',
              reps: set.reps ?? '', seconds: set.durationSeconds ?? '', distance: set.distanceKm ?? '', kind: set.kind })) })) };
        imported.set(signature, routine.id);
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
  planEditor = { mode, date, slot, scope: 'day', meal: source ? copyMeal(source) : baseMeal() };
  render();
  $('#plan-meal-form [name=name]')?.focus();
}

function confirmPlanMeals(key) {
  const pending = dailyPlanRows().filter(row => !row.logged && !row.skipped && (!key || row.slot.id === key));
  if (!pending.length) return;
  const diary = ensureNutrition();
  for (const { slot, meal } of pending) diary.meals.push({ ...copyMeal(meal), planSlot: slot.id });
  saveAndRender(key ? 'Pasto registrato.' : `${pending.length} ${pending.length === 1 ? 'pasto registrato' : 'pasti registrati'}.`);
}

function movePlanMeal(key, offset) {
  const date = chosenPlanDate();
  const rows = planRows(date);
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
  } else if (operation === 'add' || operation.startsWith('remove-')) {
    if (operation === 'add') edited.items.push({ id: id(), name: '', kcal: null, protein: null, carbs: null, fat: null });
    else edited.items.splice(Number(operation.slice(7)), 1);
    planEditor.meal = edited;
  } else {
    if (!edited.name || edited.items.some(item => !item.name)) return notify('Compila il nome del pasto e degli alimenti.');
    if (edited.items.some(incompletePortion)) return notify('Compila quantità e unità insieme per ogni alimento.');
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
      const target = slot ?? { id: id(), weekday: weekday(date), versions: [] };
      setRecurringMeal(target, date, edited, plannedVersion(target, date)?.order ?? nextMealOrder(date));
      if (!slot) state.mealPlan.push(target);
    }
    planEditor = null;
    return saveAndRender(mode === 'weekly' || scope === 'onward' ? 'Piano settimanale aggiornato.' : 'Modifica salvata per il giorno selezionato.');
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
  const trigger = event.target.closest('button[data-action]');
  if (!trigger) return;
  const { action, key } = trigger.dataset;
  if (action === 'install-app') return installApp(trigger);
  if (action === 'copy-import-prompt') return copyImportPrompt(key, trigger);
  if (action === 'download-import-example') {
    const format = key === 'workout-program' ? workoutProgramExample : importFormats[key];
    return download(format.filename, JSON.stringify(format.example, null, 2) + '\n', 'application/json');
  }
  if (!writable && !['export-json', 'export-csv'].includes(action)) return notify('Archiviazione locale non disponibile.');
  const saved = state.workouts.find(row => row.id === key);
  const template = state.routines.find(row => row.id === key);
  const item = activeWorkout();
  switch (action) {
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
    case 'start': {
      const draft = draftFrom();
      draft.started = Date.now();
      return openDraft(draft);
    }
    case 'past': return openDraft(draftFrom());
    case 'resume':
      workoutEditor = 'draft';
      if (page() === 'allenamenti') return render();
      location.hash = 'allenamenti';
      return;
    case 'start-routine': {
      if (!template) return;
      const draft = draftFrom(template);
      draft.started = Date.now();
      return openDraft(draft);
    }
    case 'pick-program-day':
      programDate = weekdayDate(programDate, Number(key));
      render();
      return view.querySelector(`[data-action="pick-program-day"][data-key="${key}"]`)?.focus();
    case 'start-program-slot': {
      const slot = state.workoutProgram.find(row => row.id === key);
      const scheduled = state.routines.find(row => row.id === slot?.routineId);
      if (!scheduled || programDate > day() || slot.weekday !== weekday(programDate)) return;
      if (state.workouts.some(row => row.programSlot === key && row.date === programDate)) return;
      const draft = draftFrom(scheduled);
      draft.date = programDate;
      draft.programSlot = key;
      if (programDate === day()) draft.started = Date.now();
      return openDraft(draft);
    }
    case 'remove-program-slot':
      if (!await confirmAction(trigger, 'Rimuovere la scheda dal programma?', 'Rimuovi',
        'La scheda resterà disponibile tra le schede salvate.')) return;
      remove(state.workoutProgram, key);
      return saveAndRender('Scheda rimossa dal programma.');
    case 'duplicate': return saved && openDraft(draftFrom(saved));
    case 'edit-workout': return saved && openDraft(structuredClone(saved));
    case 'new-routine':
    case 'new-program-routine':
    case 'edit-routine':
    case 'make-routine':
      assignNewRoutine = action === 'new-program-routine';
      routine = template ? structuredClone(template) : draftFrom(action === 'make-routine' ? saved : null);
      workoutEditor = 'routine';
      return render();
    case 'leave-workout':
      routine = null;
      assignNewRoutine = false;
      workoutEditor = '';
      return render();
    case 'discard':
      if (!await confirmAction(trigger, 'Scartare la bozza?', 'Scarta',
        'I dati inseriti nella sessione in corso verranno scartati.')) return;
      state.draft = null;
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
      if (action === 'delete-routine') state.workoutProgram = state.workoutProgram.filter(slot => slot.routineId !== key);
      return saveAndRender('Voce eliminata.');
    }
    case 'workout-clock':
      if (item.started === null) item.started = Date.now();
      else {
        item.elapsed = elapsed(item);
        item.started = null;
      }
      break;
    case 'exercise-rest': {
      const [exercise] = findSet(trigger, item);
      if (exercise.rest > 0) timer.recover(exercise.rest);
      return;
    }
    case 'add-exercise':
      item.exercises.push({ id: id(), name: '', group: '', rest: 0,
        metric: item.type === 'Cardio' ? 'distance' : 'load', sets: [baseSet()] });
      break;
    case 'add-set': {
      const [exercise] = findSet(trigger, item);
      const previous = exercise.sets.at(-1);
      exercise.sets.push(previous ? { ...previous, id: id() } : baseSet());
      break;
    }
    case 'remove-set': {
      const [exercise, set] = findSet(trigger, item);
      remove(exercise.sets, set.id);
      break;
    }
    case 'remove-exercise': {
      const [exercise] = findSet(trigger, item);
      remove(item.exercises, exercise.id);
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
      return $('#shopping-resolution [name="name"]')?.focus();
    }
    case 'add-shopping-item':
    case 'edit-shopping-item': {
      const week = trigger.closest('[data-week]').dataset.week;
      const previous = manualItemsForWeek(state.shoppingChecks, week).find(item => item.id === key);
      if (action === 'edit-shopping-item' && !previous) return;
      shoppingEditor = { ...previous, week, manual: true };
      render();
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
      return openPlanEditor('weekly', chosenPlanDate());
    case 'edit-weekly-plan': {
      const date = chosenPlanDate();
      const row = planRows(date).find(candidate => candidate.slot.id === key);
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
    case 'plan-move-up':
    case 'plan-move-down':
      return movePlanMeal(key, action === 'plan-move-up' ? -1 : 1);
    case 'remove-plan-meal': {
      const date = chosenPlanDate();
      const row = planRows(date).find(candidate => candidate.slot.id === key);
      if (!row || !await confirmAction(trigger, 'Rimuovere il pasto dal piano?', 'Rimuovi',
        `Il pasto verrà rimosso dal piano a partire dal ${dateLabel(date)}. I pasti già registrati resteranno nel diario.`)) return;
      setRecurringMeal(row.slot, date, null, row.order);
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
      return $('#food-form input')?.focus();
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
    case 'export-json':
      return download(`fitlog-${day()}.json`, JSON.stringify(state, null, 2), 'application/json');
    case 'export-csv': return exportCsv();
    default: return;
  }
  if (workoutEditor === 'draft') persist();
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
  if (name === 'metric' || name === 'group') exercise[name] = value;
  if (name === 'rest') {
    exercise.rest = Number(value);
    const recovery = target.closest('[data-exercise]').querySelector('[data-action="exercise-rest"]');
    if (recovery) recovery.hidden = exercise.rest === 0;
  }
  if (set && ['load', 'reps', 'seconds', 'distance', 'rpe'].includes(name)) set[name] = number(value) ?? '';
  if (name === 'kind') set.kind = value;
  if (workoutEditor === 'draft') persist();
}

view.addEventListener('input', ({ target }) => {
  if (target.closest('#workout-form') && target.matches('input:not([type=checkbox]), textarea')) readWorkoutInput(target);
});

view.addEventListener('change', ({ target }) => {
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
    if (target.checked) items.add(target.dataset.shoppingItem);
    else items.delete(target.dataset.shoppingItem);
    week.items = [...items];
    removeEmptyShoppingWeek(week);
    persist();
    return;
  }
  if (['import-date', 'import-mode'].includes(target.name) && fileImport?.type === 'meal-plan' && fileImport.data && target.value) {
    if (target.name === 'import-date') fileImport.date = target.value;
    else fileImport.mode = target.value;
    $('#import-preview-data').innerHTML = previewMealPlan(fileImport);
    return;
  }
  if (target.closest('#workout-form')) {
    if (target.matches('select')) readWorkoutInput(target);
    if (['type', 'metric', 'circuit-entry'].includes(target.name)) render();
    if (target.name === 'exercise-name') {
      const item = activeWorkout();
      const [exercise] = findSet(target, item);
      const previous = workoutEditor === 'draft' ? lastExercise(exercise.name, item.id) : null;
      const summary = target.closest('[data-exercise]').querySelector('[data-previous]');
      summary.textContent = previous ?
        'Ultima sessione · ' + completed(previous).map(set => setSummary(set, previous.metric)).join(' / ') : '';
      summary.hidden = !previous;
    }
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
  if (target.id === 'program-date' && target.value) {
    programDate = target.value;
    render();
    $('#program-date')?.focus();
  }
  if (target.dataset.progress) {
    progress[target.dataset.progress] = target.value;
    if (target.dataset.progress === 'type') progress.exercise = '';
    render();
  }
  if (target.id === 'show-average') {
    showWeightAverage = target.checked;
    render();
    $('#show-average').focus();
  }
  if (target.id === 'show-calories') {
    showWeightCalories = target.checked;
    render();
    $('#show-calories').focus();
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
    if (!clearMealPlanFrom(state.mealPlan, state.foods, date)) return notify('Nessun pasto previsto da rimuovere da questa data.');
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
  if (form.id === 'workout-form') {
    const item = activeWorkout();
    const isRoutine = workoutEditor === 'routine';
    if (!clean(item.name) || item.exercises.some(row => !clean(row.name))) return notify('Compila il nome dell’allenamento e degli esercizi.');
    if (item.type === 'Circuito' && item.circuitEntry === 'per-round' && item.rounds < 1) return notify('Inserisci il numero di giri.');
    item.name = clean(item.name);
    item.exercises.forEach(row => { row.name = clean(row.name); });
    const destination = isRoutine ? state.routines : state.workouts;
    if (!isRoutine) {
      const slot = state.workoutProgram.find(row => row.id === item.programSlot);
      if (slot && slot.weekday !== weekday(item.date)) delete item.programSlot;
      if (item.programSlot && destination.some(row => row.id !== item.id && row.programSlot === item.programSlot && row.date === item.date)) {
        return notify('La sessione prevista è già registrata per questa data.');
      }
      item.elapsed = elapsed(item);
      item.started = null;
      state.draft = null;
    }
    remove(destination, item.id);
    destination.push(item);
    if (isRoutine && assignNewRoutine) addProgramRoutine(weekday(programDate), item.id);
    const message = isRoutine && assignNewRoutine ? 'Scheda salvata e assegnata al giorno.' :
      isRoutine ? 'Scheda salvata.' : 'Allenamento salvato.';
    assignNewRoutine = false;
    workoutEditor = '';
    routine = null;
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
      fileImport = null;
      routine = null;
      assignNewRoutine = false;
      planEditor = null;
      workoutEditor = weightEdit = mealEdit = foodEdit = '';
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
  const bottomEdge = Math.min(visualBottom, $('.bottom-nav').getBoundingClientRect().top - inset);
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
}, true);
window.addEventListener('resize', repositionOverlays);
window.addEventListener('scroll', repositionOverlays, { passive: true });
window.visualViewport?.addEventListener('resize', repositionOverlays);
window.visualViewport?.addEventListener('scroll', repositionOverlays);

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
  const point = event.target.closest('.chart-point');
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
  if (confirmDialog.open) confirmDialog.close('cancel');
  fileImport = null;
  render();
  window.scrollTo(0, 0);
});

async function start() {
  $('#today').textContent = new Intl.DateTimeFormat('it-IT', { dateStyle: 'full' }).format(new Date());
  try {
    storage = await openStorage();
    state = await storage.read();
    state.mealPlan ??= [];
    state.shoppingChecks ??= [];
    state.workoutProgram ??= [];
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
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

start();

