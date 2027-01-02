import { PORTION_UNITS } from './shopping-list.js';
import { isCatalogProfile } from './workout-design.js';

export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayLabels = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
export const WORKOUT_TYPES = ['Sala pesi', 'Circuito', 'Cardio', 'Altro'];
export const MEASURES = ['load', 'reps', 'time', 'distance'];
export const SET_KINDS = ['Normale', 'Riscaldamento', 'Drop set', 'Cedimento'];

const mealExample = {
  version: 1, type: 'meal-plan', days: [{ day: 'monday', meals: [{
    name: 'Colazione', note: 'Yogurt e avena', kcal: null,
    items: [{ name: 'Yogurt', quantity: 150, unit: 'g', kcal: 120, protein: null, carbs: null, fat: null }]
  }] }]
};
export const customMealPlanExample = {
  filename: 'fitlog-esempio-piano-personalizzato.json',
  example: {
    version: 1, type: 'meal-plan-custom', dayTypes: [
      { name: 'Allenamento', meals: mealExample.days[0].meals },
      { name: 'Riposo', meals: [{
        name: 'Pranzo', note: '', kcal: null,
        items: [{ name: 'Riso', quantity: 80, unit: 'g', kcal: null, protein: null, carbs: null, fat: null }]
      }] }
    ],
    assignments: []
  }
};
const workoutDetails = {
  name: 'Allenamento A', workoutType: 'Sala pesi',
  note: '', rounds: null, circuitEntry: null,
  exercises: [{ name: 'Squat', metric: 'load', restSeconds: 90, superset: '',
    sets: Array.from({ length: 3 }, () => ({
      loadKg: 40, reps: 8, durationSeconds: null, distanceKm: null, kind: 'Normale', rir: 2
    })) }]
};
const workoutExample = { version: 1, type: 'workout-routine', day: 'monday', ...workoutDetails };
export const workoutProgramExample = {
  filename: 'fitlog-esempio-programma-allenamento.json',
  example: {
    version: 1, type: 'workout-program', days: [
      { day: 'monday', routines: [workoutDetails] },
      { day: 'wednesday', routines: [{
        name: 'Mobilità', workoutType: 'Altro', note: '', rounds: null, circuitEntry: null,
        exercises: [{ name: 'Plank', metric: 'time', restSeconds: 30, superset: '',
          sets: [{ loadKg: null, reps: null, durationSeconds: 30, distanceKm: null, kind: 'Normale' }] }]
      }] }
    ]
  }
};

const instructions = `Mantieni l’ordine delle voci. Se un dato ambiguo impedisce di compilare il file, chiedimi di chiarirlo.
Altrimenti restituisci soltanto il JSON, senza Markdown. Usa numeri senza virgolette e il punto per i decimali.
Usa null quando un valore numerico manca o non si applica; usa 0 soltanto se indicato. Non inventare valori.`;

export const importFormats = {
  'meal-plan': {
    label: 'Piano alimentare', filename: 'fitlog-esempio-piano-alimentare.json', example: mealExample,
    prompt: `Converti il piano alimentare allegato in un file JSON scaricabile e importabile in FitLog. Mantieni giorni, pasti, alimenti, porzioni e valori già indicati. Integra solo i valori nutrizionali mancanti secondo le regole qui sotto.
${instructions}

Per un piano basato sui giorni della settimana usa meal-plan:
${JSON.stringify(mealExample, null, 2)}

Per un piano basato su tipologie di giornata, per esempio Allenamento e Riposo, usa meal-plan-custom:
${JSON.stringify(customMealPlanExample.example, null, 2)}

Regole:
- Scegli un solo formato in base all’organizzazione del documento. Per meal-plan, i giorni ammessi sono monday, tuesday, wednesday, thursday, friday, saturday e sunday. Includi solo i giorni presenti, una volta ciascuno.
- Per meal-plan-custom, inserisci in dayTypes tutte le tipologie di giornata indicate nel documento, con il loro nome e i rispettivi pasti. Usa nomi distinti e mantieni le differenze esplicite tra le tipologie.
- In meal-plan-custom, assignments è un elenco facoltativo di oggetti con "date" (data esplicita nel formato YYYY-MM-DD) e "dayType" (nome esatto di una tipologia in dayTypes). Includi solo assegnazioni a date effettivamente riportate nel documento; se mancano, usa un elenco vuoto. L’utente potrà fare le assegnazioni manualmente in FitLog.
- In name scrivi solo il nome dell’alimento. Mantieni le caratteristiche che distinguono il prodotto, come «riso cotto» o «latte scremato».
- Trascrivi la porzione in quantity (numero) e unit. Usa g per grammi, kg per chilogrammi, ml per millilitri, l per litri e pz per pezzi. Per esempio, «150 g di yogurt» diventa name «Yogurt», quantity 150, unit «g». Converti le quantità solo quando l’equivalenza è esatta, per esempio 1,5 hg diventa 150 g. Mantieni crudo o cotto come indicato.
- Per «una mela» usa quantity 1 e unit «pz». Un eventuale peso medio usato per stimare i nutrienti va nelle note. Se manca una quantità precisa o trovi una misura vaga come «quanto basta», usa null sia per quantity sia per unit e conserva la dicitura originale in note.
- kcal indica le chilocalorie. protein, carbs e fat sono in grammi e si riferiscono alla porzione indicata.
- Per ciascun alimento controlla separatamente kcal, carbs, fat e protein. Cerca online solo i valori mancanti. Conserva ogni valore già presente, incluso uno zero esplicito, anche se la fonte online riporta un valore diverso.
- Per un prodotto di marca cerca prima l’etichetta nutrizionale esatta. Se manca o non riporta tutti i valori richiesti, usa una voce generica comparabile da una tabella ufficiale di composizione. Sceglila in base al tipo di alimento, alla preparazione (per esempio crudo o cotto) e alle caratteristiche rilevanti indicate nel piano, come intero, scremato o senza zuccheri aggiunti. Se trovi una corrispondenza ragionevole, preferisci la stima a null.
- Riporta i valori per la porzione del piano. Se la fonte riporta valori per 100 g e il piano indica 150 g, moltiplica per 1,5. Se la porzione è espressa in unità, per esempio una mela, puoi usare il peso medio di una unità riportato da una fonte e indicarlo nelle note. Chiedi un chiarimento o usa null solo se manca una porzione utilizzabile, anche approssimativa, oppure se non trovi una fonte o un alimento comparabile credibile.
- In note del pasto conserva le indicazioni originali. Per i valori approssimati, scrivi «stima».
- Compila le kcal del pasto soltanto se il documento riporta quel totale. Se c’è soltanto una descrizione, usa note e lascia items vuoto.`
  },
  'workout-routine': {
    label: 'Scheda di allenamento', filename: 'fitlog-esempio-scheda-allenamento.json', example: workoutExample,
    prompt: `Converti il documento di allenamento allegato in un file JSON scaricabile e importabile in FitLog.
${instructions}

Per una singola scheda, usa workout-routine:
${JSON.stringify(workoutExample, null, 2)}

Per un programma che assegna più schede o la stessa scheda a più giorni, usa workout-program:
${JSON.stringify(workoutProgramExample.example, null, 2)}

Regole:
- Giorni ammessi: monday, tuesday, wednesday, thursday, friday, saturday e sunday.
- Per workout-routine usa day quando il giorno della settimana è esplicito, oppure null se manca. Per indicazioni come «Giorno 1» o «Allenamento A», chiedimi il giorno oppure lascia day a null.
- Per workout-program includi solo i giorni espliciti, una volta ciascuno, e inserisci una o più schede in routines. Se un giorno è ambiguo, chiedimi di chiarirlo. Se più schede sono prive di assegnazione, chiedimi quale convertire separatamente.
- Nelle voci di routines usa i campi della scheda di allenamento, con il giorno indicato nel gruppo esterno. Ometti version, type e day nelle singole voci di routines.
- workoutType ammette ${WORKOUT_TYPES.join(', ')}.
- metric ammette load per carico e ripetizioni, reps per ripetizioni a corpo libero, time per esercizi a tempo e distance per distanza.
- Indica loadKg in kg, durationSeconds e restSeconds in secondi, distanceKm in km. Il recupero deve essere in secondi interi.
- Scrivi ogni serie separatamente e mantieni le differenze tra serie. Per esempio, 3×8 corrisponde a tre elementi in sets.
- Per load compila solo loadKg e reps; per reps solo reps; per time solo durationSeconds; per distance usa distanceKm e, se presente, durationSeconds. Usa null per le misure non applicabili.
- kind ammette ${SET_KINDS.join(', ')}. Usa Normale quando il tipo non è specificato.
- Se nella scheda è indicato lo sforzo, aggiungi rir oppure rpe, da 0 a 10 a passi di 0,5. Usa al massimo uno dei due campi per serie. Omettili se lo sforzo non è specificato.
- Usa lo stesso valore superset per gli esercizi dello stesso gruppo. Usa una stringa vuota per note o superset quando sono assenti.
- Per Circuito, circuitEntry vale per-round se le serie descrivono un giro, oppure total se descrivono tutto il circuito. Se non è chiaro, chiedi.
- Per per-round serve un numero di giri intero e positivo in rounds: chiedilo se manca. Per un circuito registrato per intero, usa null se i giri non sono indicati. Per gli altri tipi usa null per rounds e circuitEntry.`
  }
};

const fail = (path, message) => { throw new Error(`${path}: ${message}.`); };
const object = (value, path, fields) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'serve un oggetto JSON');
  const unexpected = fields && Object.keys(value).find(key => !fields.includes(key));
  if (unexpected) fail(path, `campo non previsto: ${unexpected}`);
  return value;
};
const list = (value, path, read, required = false) => {
  if (!Array.isArray(value) || (required && !value.length)) {
    fail(path, required ? 'serve un elenco con almeno una voce' : 'serve un elenco');
  }
  return value.map((item, index) => read(item, `${path} → voce ${index + 1}`));
};
const text = (value, path, required = false) => {
  if (!required && value == null) return '';
  if (typeof value !== 'string' || (required && !value.trim())) fail(path, required ? 'serve un testo non vuoto' : 'serve un testo');
  return value.trim();
};
const choose = (value, path, choices) => {
  if (!choices.includes(value)) fail(path, `valori ammessi: ${choices.join(', ')}`);
  return value;
};
const number = (value, path, { min = 0, max = Infinity, integer = false } = {}) => {
  if (value == null) return null;
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    const range = Number.isFinite(max) ? `tra ${min} e ${max}` : `maggiore o uguale a ${min}`;
    fail(path, `serve un numero ${integer ? 'intero ' : ''}${range}, oppure null`);
  }
  return value;
};

function readMeal(value, path) {
  const meal = object(value, path, ['name', 'note', 'kcal', 'items']);
  const name = text(meal.name, `${path} → name`, true);
  const label = `${path} (${name})`;
  return {
    name, note: text(meal.note, `${label} → note`), kcal: number(meal.kcal, `${label} → kcal`),
    items: list(meal.items, `${label} → Alimenti`, (value, field) => {
      const item = object(value, field, ['name', 'quantity', 'unit', 'kcal', 'protein', 'carbs', 'fat']);
      const hasPortion = Object.hasOwn(item, 'quantity') || Object.hasOwn(item, 'unit');
      const quantity = number(item.quantity, `${field} → quantity`);
      const unit = item.unit == null ? null : choose(item.unit, `${field} → unit`, PORTION_UNITS);
      if ((quantity === null) !== (unit === null)) fail(field, 'compila quantity e unit insieme, oppure usa null per entrambi');
      return {
        name: text(item.name, `${field} → name`, true),
        ...(hasPortion ? { quantity, unit } : {}),
        kcal: number(item.kcal, `${field} → kcal`), protein: number(item.protein, `${field} → protein`),
        carbs: number(item.carbs, `${field} → carbs`), fat: number(item.fat, `${field} → fat`)
      };
    })
  };
}

function readPlan(document) {
  object(document, 'File', ['version', 'type', 'days']);
  const seen = new Set();
  return list(document.days, 'Giorni', (value, path) => {
    const entry = object(value, path, ['day', 'meals']);
    const day = choose(entry.day, `${path} → day`, DAYS);
    if (seen.has(day)) fail(path, `il giorno ${day} compare più di una volta`);
    seen.add(day);
    return { day, meals: list(entry.meals, `${dayLabels[DAYS.indexOf(day)]} → Pasti`, readMeal) };
  }, true);
}

function readCustomPlan(document) {
  object(document, 'File', ['version', 'type', 'dayTypes', 'assignments']);
  const seen = new Set();
  const dayTypes = list(document.dayTypes, 'Tipologie di giornata', (value, path) => {
    const type = object(value, path, ['name', 'meals']);
    const name = text(type.name, `${path} → name`, true);
    const key = name.toLocaleLowerCase('it-IT');
    if (seen.has(key)) fail(path, `la tipologia ${name} compare più di una volta`);
    seen.add(key);
    return { name, meals: list(type.meals, `${path} (${name}) → Pasti`, readMeal) };
  }, true);
  if (!dayTypes.some(type => type.meals.length)) fail('Tipologie di giornata', 'includi almeno un pasto da importare');
  const dates = new Set();
  const assignments = list(document.assignments === undefined ? [] : document.assignments, 'Assegnazioni', (value, path) => {
    const entry = object(value, path, ['date', 'dayType']);
    const date = entry.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) fail(`${path} → date`, 'serve una data valida nel formato YYYY-MM-DD');
    if (dates.has(date)) fail(path, `la data ${date} compare più di una volta`);
    dates.add(date);
    const dayType = choose(entry.dayType, `${path} → dayType`, dayTypes.map(type => type.name));
    return { date, dayType };
  });
  return { dayTypes, assignments };
}

const routineFields = ['name', 'workoutType', 'note', 'rounds', 'circuitEntry', 'exercises'];
const fieldsByMeasure = {
  load: ['loadKg', 'reps'], reps: ['reps'], time: ['durationSeconds'], distance: ['distanceKm', 'durationSeconds']
};
function readRoutine(document, path) {
  const name = text(document.name, `${path} → name`, true);
  const type = choose(document.workoutType, `${path} → workoutType`, WORKOUT_TYPES);
  const rounds = number(document.rounds, `${path} → rounds`, { integer: true, min: 1 });
  const circuitEntry = document.circuitEntry ?? null;
  if (type === 'Circuito') {
    choose(circuitEntry, `${path} → circuitEntry`, ['per-round', 'total']);
    if (circuitEntry === 'per-round' && rounds === null) fail(`${path} → rounds`, 'indica il numero di giri per le serie per giro');
  } else if (rounds !== null || circuitEntry !== null) {
    fail(`${path} → Circuito`, 'usa null per rounds e circuitEntry quando il tipo di allenamento non è Circuito');
  }
  const exercises = list(document.exercises, `${path} → Esercizi`, (value, path) => {
    const exercise = object(value, path, ['name', 'metric', 'restSeconds', 'superset', 'sets', 'profile', 'maxLoadKg', 'maxReps']);
    const name = text(exercise.name, `${path} → name`, true);
    const label = `${path} (${name})`;
    const metric = choose(exercise.metric, `${label} → metric`, MEASURES);
    const sets = list(exercise.sets, `${label} → Serie`, (value, field) => {
      const set = object(value, field, ['loadKg', 'reps', 'durationSeconds', 'distanceKm', 'kind', 'rir', 'rpe']);
      const measures = Object.fromEntries(['loadKg', 'reps', 'durationSeconds', 'distanceKm'].map(key => {
        const measure = number(set[key], `${field} → ${key}`, { integer: key === 'reps' });
        if (measure !== null && !fieldsByMeasure[metric].includes(key)) fail(`${field} → ${key}`, `usa null per la misura ${metric}`);
        return [key, measure];
      }));
      const rir = number(set.rir, `${field} → rir`, { max: 10 });
      const rpe = number(set.rpe, `${field} → rpe`, { max: 10 });
      if (rir !== null && rpe !== null) fail(field, 'usa solo uno tra rir e rpe');
      if ([rir, rpe].some(value => value !== null && !Number.isInteger(value * 2))) fail(field, 'usa passi di 0,5 per rir e rpe');
      return { ...measures, kind: choose(set.kind ?? 'Normale', `${field} → kind`, SET_KINDS), rir, rpe };
    });
    if (exercise.profile !== undefined && !isCatalogProfile(exercise.profile)) fail(label, 'profilo muscolare non valido');
    const maxLoadKg = number(exercise.maxLoadKg, `${label} → maxLoadKg`, { min: .01 });
    const maxReps = number(exercise.maxReps, `${label} → maxReps`, { integer: true, min: 1 });
    return { name, metric, sets, ...(exercise.profile ? { profile: exercise.profile } : {}),
      ...(maxLoadKg !== null ? { maxLoadKg } : {}), ...(maxReps !== null ? { maxReps } : {}),
      restSeconds: number(exercise.restSeconds, `${label} → restSeconds`, { integer: true, max: 86400 }),
      superset: text(exercise.superset, `${label} → superset`) };
  }, true);
  return { name, type, rounds, circuitEntry, exercises, note: text(document.note, `${path} → note`) };
}

export function makeRoutineExport(workout, catalog) {
  const grouped = new Map();
  const used = new Set(workout.exercises.map(exercise => exercise.group?.trim()));
  let pair = 1;
  for (const exercise of workout.exercises) {
    if (!exercise.supersetPartner || grouped.has(exercise.id)) continue;
    const partner = workout.exercises.find(item => item.id === exercise.supersetPartner && item.supersetPartner === exercise.id);
    if (!partner || partner === exercise) continue;
    let group;
    do { group = `Superserie ${pair++}`; } while (used.has(group));
    grouped.set(exercise.id, group);
    grouped.set(partner.id, group);
  }
  const value = input => input === '' || input == null ? null : input;
  const circuit = workout.type === 'Circuito';
  return {
    version: 1, type: 'workout-routine', day: null, name: workout.name.trim(), workoutType: workout.type, note: workout.note,
    rounds: circuit && workout.rounds > 0 ? workout.rounds : null, circuitEntry: circuit ? workout.circuitEntry ?? 'total' : null,
    exercises: workout.exercises.map(exercise => {
      const profile = catalog.get(exercise.catalogId);
      const fields = fieldsByMeasure[exercise.metric];
      return {
        name: exercise.name.trim(), metric: exercise.metric, restSeconds: value(exercise.rest),
        superset: grouped.get(exercise.id) ?? exercise.group?.trim() ?? '',
        ...(profile ? { profile } : {}),
        ...(exercise.metric === 'load' && exercise.maxLoad !== undefined ? { maxLoadKg: exercise.maxLoad } : {}),
        ...(exercise.metric === 'reps' && exercise.maxReps !== undefined ? { maxReps: exercise.maxReps } : {}),
        sets: exercise.sets.map(set => ({
          loadKg: fields.includes('loadKg') ? value(set.load) : null,
          reps: fields.includes('reps') ? value(set.reps) : null,
          durationSeconds: fields.includes('durationSeconds') ? value(set.seconds) : null,
          distanceKm: fields.includes('distanceKm') ? value(set.distance) : null,
          kind: set.kind ?? 'Normale', rir: value(set.rir), rpe: value(set.rir) === null ? value(set.rpe) : null
        }))
      };
    })
  };
}

function readWorkoutImport(document) {
  if (document.type === 'workout-routine') {
    object(document, 'File', ['version', 'type', 'day', ...routineFields]);
    const day = document.day == null ? null : choose(document.day, 'Scheda → day', DAYS);
    return [{ day, routines: [readRoutine(document, 'Scheda')] }];
  }
  if (document.type !== 'workout-program') fail('File → type', 'per questa sezione serve workout-routine o workout-program');
  object(document, 'File', ['version', 'type', 'days']);
  const seen = new Set();
  return list(document.days, 'Giorni', (value, path) => {
    const entry = object(value, path, ['day', 'routines']);
    const day = choose(entry.day, `${path} → day`, DAYS);
    if (seen.has(day)) fail(path, `il giorno ${day} compare più di una volta`);
    seen.add(day);
    const routines = list(entry.routines, `${dayLabels[DAYS.indexOf(day)]} → Schede`, (value, path) =>
      readRoutine(object(value, path, routineFields), path), true);
    return { day, routines };
  }, true);
}

export function parseImport(source, expectedType) {
  let document;
  try {
    document = JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch {
    fail('File', 'il contenuto non è JSON valido');
  }
  object(document, 'File');
  if (document.version !== 1) fail('File → version', 'usa la versione 1 del formato FitLog');
  if (expectedType === 'workout-routine') return readWorkoutImport(document);
  if (expectedType === 'meal-plan' && document.type === 'meal-plan-custom') return readCustomPlan(document);
  if (document.type !== expectedType) fail('File → type', `per questa sezione serve ${expectedType} o meal-plan-custom`);
  const days = readPlan(document);
  if (!days.some(entry => entry.meals.length)) fail('Giorni', 'includi almeno un pasto da importare');
  return days;
}
