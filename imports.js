export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayLabels = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
export const WORKOUT_TYPES = ['Sala pesi', 'Circuito', 'Cardio', 'Altro'];
export const MEASURES = ['load', 'reps', 'time', 'distance'];
export const SET_KINDS = ['Normale', 'Riscaldamento', 'Drop set', 'Cedimento'];

const mealExample = {
  version: 1, type: 'meal-plan', days: [{ day: 'monday', meals: [{
    name: 'Colazione', note: 'Yogurt e avena', kcal: null,
    items: [{ name: 'Yogurt 150 g', kcal: 120, protein: null, carbs: null, fat: null }]
  }] }]
};
const workoutExample = {
  version: 1, type: 'workout-routine', name: 'Allenamento A', workoutType: 'Sala pesi',
  note: '', rounds: null, circuitEntry: null,
  exercises: [{ name: 'Squat', metric: 'load', restSeconds: 90, superset: '',
    sets: Array.from({ length: 3 }, () => ({
      loadKg: 40, reps: 8, durationSeconds: null, distanceKm: null, kind: 'Normale'
    })) }]
};

const instructions = `Mantieni l’ordine delle voci. Se un dato ambiguo impedisce di compilare il file, chiedimi di chiarirlo.
Altrimenti restituisci soltanto il JSON, senza Markdown. Usa numeri senza virgolette e il punto per i decimali.
Usa null quando un valore numerico manca o non si applica; usa 0 soltanto se indicato. Non inventare valori.`;

export const importFormats = {
  'meal-plan': {
    label: 'Piano alimentare', filename: 'fitlog-esempio-piano-alimentare.json', example: mealExample,
    prompt: `Converti il piano alimentare allegato in un file JSON importabile in FitLog. Trascrivi il piano senza modificarlo. Crea il file json da scaricare.
${instructions}

Formato:
${JSON.stringify(mealExample, null, 2)}

Regole:
- Giorni ammessi: monday, tuesday, wednesday, thursday, friday, saturday e sunday. Includi solo i giorni presenti, una volta ciascuno.
- Includi quantità e unità nel nome dell’alimento, quando indicate. Usa note per preparazione o altre indicazioni del pasto, oppure una stringa vuota.
- kcal indica le chilocalorie. protein, carbs e fat sono in grammi e si riferiscono alla porzione indicata.
- Compila le kcal del pasto soltanto se il documento riporta quel totale. Se c’è soltanto una descrizione, usa note e lascia items vuoto.`
  },
  'workout-routine': {
    label: 'Scheda di allenamento', filename: 'fitlog-esempio-scheda-allenamento.json', example: workoutExample,
    prompt: `Converti la scheda di allenamento allegata in un file JSON importabile in FitLog. Se contiene più schede, chiedimi quale convertire. Crea il file json da scaricare.
${instructions}

Formato:
${JSON.stringify(workoutExample, null, 2)}

Regole:
- workoutType ammette ${WORKOUT_TYPES.join(', ')}.
- metric ammette load per carico e ripetizioni, reps per ripetizioni a corpo libero, time per esercizi a tempo e distance per distanza.
- Indica loadKg in kg, durationSeconds e restSeconds in secondi, distanceKm in km. Il recupero deve essere in secondi interi.
- Scrivi ogni serie separatamente e mantieni le differenze tra serie. Per esempio, 3×8 corrisponde a tre elementi in sets.
- Per load compila solo loadKg e reps; per reps solo reps; per time solo durationSeconds; per distance usa distanceKm e, se presente, durationSeconds. Usa null per le misure non applicabili.
- kind ammette ${SET_KINDS.join(', ')}. Usa Normale quando il tipo non è specificato.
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
      const item = object(value, field, ['name', 'kcal', 'protein', 'carbs', 'fat']);
      return {
        name: text(item.name, `${field} → name`, true),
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

const fieldsByMeasure = {
  load: ['loadKg', 'reps'], reps: ['reps'], time: ['durationSeconds'], distance: ['distanceKm', 'durationSeconds']
};
function readRoutine(document) {
  object(document, 'File', ['version', 'type', 'name', 'workoutType', 'note', 'rounds', 'circuitEntry', 'exercises']);
  const name = text(document.name, 'Scheda → name', true);
  const type = choose(document.workoutType, 'Scheda → workoutType', WORKOUT_TYPES);
  const rounds = number(document.rounds, 'Scheda → rounds', { integer: true, min: 1 });
  const circuitEntry = document.circuitEntry ?? null;
  if (type === 'Circuito') {
    choose(circuitEntry, 'Scheda → circuitEntry', ['per-round', 'total']);
    if (circuitEntry === 'per-round' && rounds === null) fail('Scheda → rounds', 'indica il numero di giri per le serie per giro');
  } else if (rounds !== null || circuitEntry !== null) {
    fail('Scheda → Circuito', 'usa null per rounds e circuitEntry quando il tipo di allenamento non è Circuito');
  }
  const exercises = list(document.exercises, 'Esercizi', (value, path) => {
    const exercise = object(value, path, ['name', 'metric', 'restSeconds', 'superset', 'sets']);
    const name = text(exercise.name, `${path} → name`, true);
    const label = `${path} (${name})`;
    const metric = choose(exercise.metric, `${label} → metric`, MEASURES);
    const sets = list(exercise.sets, `${label} → Serie`, (value, field) => {
      const set = object(value, field, ['loadKg', 'reps', 'durationSeconds', 'distanceKm', 'kind']);
      const measures = Object.fromEntries(['loadKg', 'reps', 'durationSeconds', 'distanceKm'].map(key => {
        const measure = number(set[key], `${field} → ${key}`, { integer: key === 'reps' });
        if (measure !== null && !fieldsByMeasure[metric].includes(key)) fail(`${field} → ${key}`, `usa null per la misura ${metric}`);
        return [key, measure];
      }));
      return { ...measures, kind: choose(set.kind ?? 'Normale', `${field} → kind`, SET_KINDS) };
    });
    return { name, metric, sets, restSeconds: number(exercise.restSeconds, `${label} → restSeconds`, { integer: true, max: 86400 }),
      superset: text(exercise.superset, `${label} → superset`) };
  }, true);
  return { name, type, rounds, circuitEntry, exercises, note: text(document.note, 'Scheda → note') };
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
  if (document.type !== expectedType) fail('File → type', `per questa sezione serve ${expectedType}`);
  if (expectedType === 'workout-routine') return readRoutine(document);
  const days = readPlan(document);
  if (!days.some(entry => entry.meals.length)) fail('Giorni', 'includi almeno un pasto da importare');
  return days;
}
