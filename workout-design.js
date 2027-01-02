export const muscleGroups = {
  chest: 'Pettorali', lats: 'Dorsali', upperBack: 'Dorso alto', shoulders: 'Deltoidi',
  biceps: 'Bicipiti', triceps: 'Tricipiti', quads: 'Quadricipiti', hamstrings: 'Femorali',
  glutes: 'Glutei', calves: 'Polpacci', core: 'Addome e core', lowerBack: 'Lombari',
  adductors: 'Adduttori'
};

export const cardioMuscleProfiles = {
  walk: { name: 'Camminata', primary: ['calves', 'quads', 'glutes'], support: ['hamstrings'] },
  run: { name: 'Corsa', primary: ['calves', 'quads', 'glutes'], support: ['hamstrings', 'core'] },
  bike: { name: 'Bicicletta / cyclette', primary: ['quads', 'glutes'], support: ['hamstrings', 'calves'] }
};

const isCardioWorkout = workout => workout.type === 'Cardio' || Boolean(workout.gps);

export function isCatalogProfile(profile) {
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const string = value => typeof value === 'string';
  return object(profile) && string(profile.id) && Boolean(profile.id) &&
    string(profile.name) && Boolean(profile.name.trim()) && string(profile.equipment) &&
    ['load', 'reps', 'time', 'distance'].includes(profile.metric) && Array.isArray(profile.aliases) && profile.aliases.every(string) &&
    Array.isArray(profile.primary) && profile.primary.length > 0 && new Set(profile.primary).size === profile.primary.length &&
    profile.primary.every(key => string(key) && Object.hasOwn(muscleGroups, key)) &&
    object(profile.secondary) && Object.entries(profile.secondary).every(([key, weight]) =>
      Object.hasOwn(muscleGroups, key) && !profile.primary.includes(key) && Number.isFinite(weight) && weight > 0 && weight <= 1);
}

const stock = (id, name, equipment, metric, primary, secondary, aliases = []) =>
  ({ id, name, equipment, metric, primary, secondary, aliases });

export const stockExercises = [
  stock('bench-press', 'Panca piana con bilanciere', 'Bilanciere', 'load', ['chest'], { shoulders: .5, triceps: .5 }, ['panca piana', 'bench press']),
  stock('dumbbell-bench-press', 'Panca piana con manubri', 'Manubri', 'load', ['chest'], { shoulders: .5, triceps: .5 }, ['panca manubri', 'flat dumbbell press', 'dumbbell bench press']),
  stock('machine-chest-press', 'Chest press alla macchina', 'Macchina', 'load', ['chest'], { shoulders: .5, triceps: .5 }, ['chest press', 'machine chest press']),
  stock('incline-machine-chest-press', 'Chest press inclinata alla macchina', 'Macchina', 'load', ['chest'], { shoulders: .5, triceps: .5 }, ['upper chest press', 'incline chest press', 'incline machine chest press']),
  stock('incline-press', 'Panca inclinata con manubri', 'Manubri', 'load', ['chest'], { shoulders: .5, triceps: .5 }, ['incline dumbbell press']),
  stock('chest-fly', 'Croci ai cavi', 'Cavi', 'load', ['chest'], {}, ['cable fly']),
  stock('push-up', 'Piegamenti sulle braccia', 'Corpo libero', 'reps', ['chest'], { shoulders: .5, triceps: .5 }, ['push up', 'push-up', 'flessioni']),
  stock('parallel-bar-dip', 'Dip alle parallele', 'Parallele', 'reps', ['chest', 'triceps'], { shoulders: .5 }, ['dip parallele', 'dips', 'bar dip', 'parallel bar dip']),
  stock('pull-up', 'Trazioni alla sbarra', 'Sbarra', 'reps', ['lats'], { biceps: .5, upperBack: .5 }, ['pull up', 'pull-up', 'trazioni']),
  stock('chin-up', 'Trazioni a presa supina', 'Sbarra', 'reps', ['lats'], { biceps: .75, upperBack: .5 }, ['chin-up', 'chin up', 'chinup', 'trazioni supine']),
  stock('lat-pulldown', 'Lat machine', 'Macchina', 'load', ['lats'], { biceps: .5, upperBack: .5 }, ['lat pulldown']),
  stock('barbell-row', 'Rematore con bilanciere', 'Bilanciere', 'load', ['upperBack', 'lats'], { biceps: .5, lowerBack: .5 }, ['barbell row']),
  stock('one-arm-dumbbell-row', 'Rematore a un braccio con manubrio', 'Manubrio', 'load', ['upperBack', 'lats'], { biceps: .5, shoulders: .25 }, ['rematore manubrio', 'rematore con manubrio', 'rematore unilaterale', 'one-arm dumbbell row']),
  stock('cable-row', 'Rematore al cavo', 'Cavi', 'load', ['upperBack', 'lats'], { biceps: .5 }, ['pulley', 'low pulley', 'cable row']),
  stock('overhead-press', 'Military press', 'Bilanciere', 'load', ['shoulders'], { triceps: .5 }, ['overhead press', 'lento avanti']),
  stock('seated-dumbbell-shoulder-press', 'Shoulder press con manubri da seduti', 'Manubri', 'load', ['shoulders'], { triceps: .5 }, ['lento avanti con manubri', 'spinte sopra la testa con manubri', 'seated dumbbell shoulder press']),
  stock('lateral-raise', 'Alzate laterali', 'Manubri', 'load', ['shoulders'], {}, ['lateral raise']),
  stock('dumbbell-reverse-fly', 'Croci inverse con manubri', 'Manubri', 'load', ['shoulders'], { upperBack: .5 }, ['alzate posteriori', 'reverse fly', 'rear delt fly']),
  stock('face-pull', 'Face pull', 'Cavi', 'load', ['shoulders', 'upperBack'], {}, ['facepull']),
  stock('dumbbell-curl', 'Curl con manubri', 'Manubri', 'load', ['biceps'], {}, ['dumbbell curl']),
  stock('barbell-curl', 'Curl con bilanciere dritto', 'Bilanciere', 'load', ['biceps'], {}, ['curl con bilanciere', 'curl bilanciere', 'barbell curl']),
  stock('ez-bar-curl', 'Curl con bilanciere EZ', 'Bilanciere EZ', 'load', ['biceps'], {}, ['curl ez', 'ez bar curl', 'curl con bilanciere sagomato']),
  stock('cable-curl', 'Curl al cavo basso', 'Cavi', 'load', ['biceps'], {}, ['curl ai cavi', 'curl al cavo', 'cable curl']),
  stock('preacher-curl', 'Curl alla panca Scott', 'Panca Scott e bilanciere EZ', 'load', ['biceps'], {}, ['curl scott', 'panca scott', 'preacher curl']),
  stock('incline-dumbbell-curl', 'Curl con manubri su panca inclinata', 'Manubri e panca inclinabile', 'load', ['biceps'], {}, ['curl panca inclinata', 'incline curl', 'incline dumbbell curl']),
  stock('concentration-curl', 'Curl concentrato', 'Manubrio', 'load', ['biceps'], {}, ['curl di concentrazione', 'concentration curl']),
  stock('hammer-curl', 'Curl a martello', 'Manubri', 'load', ['biceps'], {}, ['hammer curl', 'curl presa neutra']),
  stock('triceps-pushdown', 'Pushdown per tricipiti', 'Cavi', 'load', ['triceps'], {}, ['triceps pushdown', 'push down al pulley', 'pushdown al pulley']),
  stock('ez-bar-french-press', 'French press su panca con bilanciere EZ', 'Bilanciere EZ', 'load', ['triceps'], {}, ['french press', 'frech press', 'lying triceps extension', 'estensioni tricipiti da sdraiato', 'skull crusher']),
  stock('dumbbell-french-press', 'French press da seduto con manubrio sopra la testa', 'Manubrio', 'load', ['triceps'], {}, ['french press con manubrio', 'frech press con manubrio', 'frech press con il manubrio', 'french press manubrio', 'french press da seduto', 'estensioni tricipiti sopra la testa con manubrio', 'seated overhead dumbbell triceps extension']),
  stock('overhead-cable-triceps-extension', 'Estensioni tricipiti sopra la testa ai cavi', 'Cavi', 'load', ['triceps'], {}, ['estensioni tricipiti overhead', 'overhead cable triceps extension', 'french press al cavo', 'frech press al cavo']),
  stock('back-squat', 'Squat con bilanciere', 'Bilanciere', 'load', ['quads', 'glutes'], { adductors: .5, core: .25 }, ['squat', 'back squat']),
  stock('goblet-squat', 'Goblet squat', 'Manubrio', 'load', ['quads', 'glutes'], { core: .25 }),
  stock('leg-press', 'Leg press', 'Macchina', 'load', ['quads'], { glutes: .5 }, ['pressa']),
  stock('leg-extension', 'Leg extension', 'Macchina', 'load', ['quads'], {}),
  stock('leg-curl', 'Leg curl', 'Macchina', 'load', ['hamstrings'], {}),
  stock('deadlift', 'Stacco da terra', 'Bilanciere', 'load', ['glutes', 'lowerBack'], { hamstrings: .5, upperBack: .5 }, ['deadlift']),
  stock('romanian-deadlift', 'Stacco rumeno', 'Bilanciere', 'load', ['hamstrings', 'glutes'], { lowerBack: .5 }, ['romanian deadlift', 'rdl']),
  stock('hyperextension-45', 'Hyperextension a 45°', 'Panca a 45°', 'reps', ['glutes', 'lowerBack'], { hamstrings: .5 }, ['hyrextesion', 'iperestensioni', 'back extension', '45 degree back extension']),
  stock('hip-thrust', 'Hip thrust', 'Bilanciere', 'load', ['glutes'], { hamstrings: .25 }),
  stock('lunge', 'Affondi con manubri', 'Manubri', 'load', ['quads', 'glutes'], { adductors: .25 }, ['affondi', 'lunges']),
  stock('calf-raise', 'Calf raise in piedi', 'Macchina', 'load', ['calves'], {}, ['polpacci']),
  stock('seated-calf-raise', 'Calf raise da seduti', 'Macchina', 'load', ['calves'], {}, ['seated calf', 'seated calf raise', 'calf seduto', 'polpacci da seduti']),
  stock('plank', 'Plank', 'Corpo libero', 'time', ['core'], {}),
  stock('side-plank', 'Plank laterale', 'Corpo libero', 'time', ['core'], {}, ['side plank', 'ponte laterale']),
  stock('crunch', 'Crunch', 'Corpo libero', 'reps', ['core'], {})
];

export const catalogSearchKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLocaleLowerCase('it-IT').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function suggestedCatalogProfiles(exerciseName, profiles) {
  const name = catalogSearchKey(exerciseName);
  const words = new Set(name.split(' ').filter(word => word.length > 2));
  if (!words.size) return [];
  return [...profiles].map(profile => {
    const labels = [profile.name, ...profile.aliases].map(catalogSearchKey);
    const matches = new Set(labels.flatMap(label => label.split(' ')).filter(word => words.has(word)));
    return { profile, exact: labels.includes(name), count: matches.size };
  }).filter(row => row.count > 0)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.count - a.count)
    .map(row => row.profile);
}

export const defaultDesignSettings = () => ({ minRecoveryDays: null, maxSessionMinutes: null, muscles: {} });

const available = value => Number.isFinite(value) && value >= 0;
const positive = value => Number.isFinite(value) && value > 0;
const effortRir = set => available(set.rir) && set.rir <= 10 ? set.rir :
  available(set.rpe) && set.rpe <= 10 ? 10 - set.rpe : null;
const effortBand = rir => rir === null ? 'missing' : rir <= 1 ? 'nearLimit' : rir <= 3 ? 'demanding' : 'moderate';
const effortTotals = () => ({ moderate: 0, demanding: 0, nearLimit: 0, missing: 0 });
const intensityTotals = () => ({ loadSum: 0, loadKnown: 0, loadTotal: 0, repsSum: 0, repsKnown: 0, repsTotal: 0 });
const plannedWeight = workout => workout.type === 'Circuito' && workout.circuitEntry === 'per-round' ? Math.max(0, workout.rounds) : 1;

export function exerciseReference(exercise, history, excludeId) {
  const load = exercise.metric === 'load';
  if (!load && exercise.metric !== 'reps') return null;
  const manual = load ? exercise.maxLoad : exercise.maxReps;
  if (positive(manual)) return { value: manual, source: 'manual' };
  const name = catalogSearchKey(exercise.name);
  if (!name) return null;
  let best = null;
  const consider = (sets, source, date) => {
    for (const set of sets) {
      if (set.kind === 'Riscaldamento' || set.done === false || !positive(set.reps) || (load && !positive(set.load))) continue;
      const rir = set.kind === 'Cedimento' ? effortRir(set) ?? 0 : effortRir(set);
      if (!load && source === 'plan' && rir === null) continue;
      const reps = set.reps + (rir ?? 0);
      const value = load ? reps === 1 ? set.load : set.load * (1 + reps / 30) : reps;
      const rated = rir !== null;
      const bestRated = best?.rir != null;
      if (!best || (load && rated !== bestRated ? rated : value > best.value || (value === best.value && rated && !bestRated))) {
        best = { value, source, date, reps: set.reps, load: set.load, rir, lowPrecision: load && reps > 10 };
      }
    }
  };
  for (const workout of history) {
    if (workout.id === excludeId) continue;
    for (const row of workout.exercises) {
      if (row.metric !== exercise.metric) continue;
      const matches = exercise.catalogId && row.catalogId ? exercise.catalogId === row.catalogId : catalogSearchKey(row.name) === name;
      if (matches) consider(row.sets, 'history', workout.date);
    }
  }
  if (!best || (load && best.rir === null)) consider(exercise.sets, 'plan');
  return best;
}

export function performedMuscles(workout, catalog, completedSets) {
  const muscles = new Map();
  if (isCardioWorkout(workout)) return { muscles, unassigned: 0 };
  const multiplier = plannedWeight(workout);
  let unassigned = 0;
  for (const exercise of workout.exercises) {
    const sets = completedSets(exercise).filter(set => set.kind !== 'Riscaldamento' && (!exercise.skipped || set.done === true));
    if (!sets.length || !multiplier) continue;
    const profile = catalog.get(exercise.catalogId);
    if (!profile) {
      unassigned += sets.length * multiplier;
      continue;
    }
    const contributions = [...profile.primary.map(key => [key, 'direct', 1]),
      ...Object.entries(profile.secondary).map(([key, weight]) => [key, 'indirect', weight])];
    for (const [key, kind, factor] of contributions) {
      const row = muscles.get(key) ?? { direct: 0, indirect: 0, ...intensityTotals() };
      const weight = factor * multiplier;
      row[kind] += sets.length * weight;
      for (const set of sets) {
        const prefix = exercise.metric;
        if (prefix !== 'load' && prefix !== 'reps') continue;
        const value = prefix === 'load' ? set.load : set.reps;
        if (!positive(value)) continue;
        row[prefix + 'Total'] += weight;
        const reference = set.intensityReference === undefined ?
          (prefix === 'load' ? exercise.maxLoad : exercise.maxReps) : set.intensityReference;
        if (positive(reference)) {
          row[prefix + 'Known'] += weight;
          row[prefix + 'Sum'] += weight * value / reference;
        }
      }
      muscles.set(key, row);
    }
  }
  return { muscles, unassigned };
}

export function plannedEffort(workout) {
  const effort = effortTotals();
  if (isCardioWorkout(workout)) return effort;
  const weight = plannedWeight(workout);
  for (const exercise of workout.exercises) {
    if (!exercise.name.trim()) continue;
    for (const set of exercise.sets) {
      if (set.kind === 'Riscaldamento') continue;
      effort[effortBand(effortRir(set))] += weight;
    }
  }
  return effort;
}

export function analyzeWorkoutDesign(workout, groups, catalog, history = []) {
  const muscles = new Map(Object.keys(muscleGroups).map(key => [key, { key, direct: 0, indirect: 0, sources: [], intensity: intensityTotals() }]));
  const multiplier = plannedWeight(workout);
  const figures = { tonnage: 0, sets: 0, bodyReps: 0, timedSeconds: 0, distance: 0, unassigned: 0,
    missingLoads: 0, missingDuration: 0, durationLow: 0, durationHigh: 0, muscles: [], missingRounds: multiplier === 0 };
  for (const exercise of workout.exercises) {
    if (!exercise.name.trim()) continue;
    const profile = catalog.get(exercise.catalogId);
    const workSets = exercise.sets.filter(set => set.kind !== 'Riscaldamento');
    if (isCardioWorkout(workout)) {
      for (const set of workSets) {
        figures.timedSeconds += (Number(set.seconds) || 0) * multiplier;
        if (exercise.metric === 'distance') figures.distance += (Number(set.distance) || 0) * multiplier;
      }
      continue;
    }
    const sets = workSets.length * multiplier;
    figures.sets += sets;
    if (!profile) figures.unassigned += sets;
    if (profile && sets) {
      const reference = exerciseReference(exercise, history, workout.id);
      for (const [key, factor] of Object.entries({ ...profile.secondary, ...Object.fromEntries(profile.primary.map(key => [key, 1])) })) {
        const muscle = muscles.get(key);
        const kind = profile.primary.includes(key) ? 'direct' : 'indirect';
        const value = sets * factor;
        muscle[kind] += value;
        muscle.sources.push({ name: exercise.name, kind, value });
        const weight = factor * multiplier;
        const effort = muscle.intensity;
        for (const set of workSets) {
          if (exercise.metric === 'load' && set.load !== 0) {
            effort.loadTotal += weight;
            if (reference && positive(set.load)) {
              effort.loadKnown += weight;
              effort.loadSum += weight * set.load / reference.value;
            }
          }
          if (exercise.metric === 'reps') {
            effort.repsTotal += weight;
            if (reference && positive(set.reps)) {
              effort.repsKnown += weight;
              effort.repsSum += weight * set.reps / reference.value;
            }
          }
        }
      }
    }
    for (const set of exercise.sets) {
      if (set.kind === 'Riscaldamento') continue;
      if (exercise.metric === 'load') {
        if (available(set.load) && available(set.reps)) figures.tonnage += set.load * set.reps * multiplier;
        else figures.missingLoads += multiplier;
      }
      if (exercise.metric === 'reps' || (exercise.metric === 'load' && set.load === 0)) figures.bodyReps += (Number(set.reps) || 0) * multiplier;
      if (exercise.metric === 'time' || exercise.metric === 'distance') figures.timedSeconds += (Number(set.seconds) || 0) * multiplier;
      if (exercise.metric === 'distance') figures.distance += (Number(set.distance) || 0) * multiplier;
    }
  }
  const blocks = groups.map(group => group.filter(exercise => exercise.name.trim() && exercise.sets.length)).filter(group => group.length);
  for (const group of blocks) {
    const rounds = Math.max(...group.map(exercise => exercise.sets.length));
    for (let index = 0; index < rounds; index++) {
      let recovery = 0;
      for (const exercise of group) {
        const set = exercise.sets[index];
        if (!set) continue;
        const byReps = exercise.metric === 'load' || exercise.metric === 'reps';
        const value = byReps ? set.reps : set.seconds;
        if (!available(value) || value === 0) figures.missingDuration += multiplier;
        else {
          figures.durationLow += value * (byReps ? 2 : 1) * multiplier;
          figures.durationHigh += value * (byReps ? 4 : 1) * multiplier;
        }
        recovery = Math.max(recovery, exercise.rest || 0);
      }
      if (index + 1 < rounds) {
        figures.durationLow += recovery * multiplier;
        figures.durationHigh += recovery * multiplier;
      }
    }
  }
  const transitions = Math.max(0, blocks.length * multiplier - 1) * 30;
  figures.durationLow += transitions;
  figures.durationHigh += transitions;
  figures.muscles = [...muscles.values()].filter(row => row.direct || row.indirect)
    .sort((a, b) => b.direct + b.indirect - a.direct - a.indirect);
  return figures;
}

export function validateWorkoutDesign(workout, stats, settings) {
  const issues = [];
  const add = (level, message) => issues.push({ level, message });
  if (!workout.name.trim()) add('error', 'Inserisci il nome della scheda.');
  if (stats.missingRounds) add('error', 'Indica quanti giri prevede il circuito.');
  if (!workout.exercises.length) add('warning', 'La scheda è senza esercizi.');
  const exercises = new Map(workout.exercises.map(exercise => [exercise.id, exercise]));
  for (const exercise of workout.exercises) {
    const name = exercise.name.trim();
    if (!name) add('error', 'Un esercizio è senza nome.');
    if (name && !exercise.sets.length) add('warning', `${name} è senza serie.`);
    const workSets = exercise.sets.filter(set => set.kind !== 'Riscaldamento');
    if (name && exercise.metric === 'load' && workSets.some(set => !available(set.load) || !available(set.reps))) {
      add('warning', `${name}: compila carico e ripetizioni per calcolare il tonnellaggio.`);
    }
    if (name && exercise.metric === 'distance' && workSets.some(set => !available(set.distance))) {
      add('warning', `${name}: una o più serie sono senza distanza.`);
    }
    if (exercise.supersetPartner && (exercise.supersetPartner === exercise.id ||
        exercises.get(exercise.supersetPartner)?.supersetPartner !== exercise.id)) {
      add('error', `${name || 'Esercizio'} ha un collegamento di superserie incoerente.`);
    }
  }
  if (stats.missingDuration) add('warning', `${stats.missingDuration} serie senza dati sufficienti per stimare la durata.`);
  if (stats.unassigned) add('warning', `${stats.unassigned} serie senza profilo muscolare.`);
  if (settings.maxSessionMinutes !== null && stats.durationHigh > settings.maxSessionMinutes * 60) {
    add('warning', stats.durationLow > settings.maxSessionMinutes * 60 ?
      'La durata stimata supera il tempo disponibile.' : 'La durata stimata potrebbe superare il tempo disponibile.');
  }
  return issues;
}

export function analyzeWorkoutWeek(slots, routines, catalog, groupExercises, settings, history = []) {
  const muscles = new Map(Object.keys(muscleGroups).map(key => [key, { key, direct: 0, indirect: 0, days: new Map(), sources: new Map(), intensity: intensityTotals() }]));
  const effort = { moderate: 0, demanding: 0, nearLimit: 0, missing: 0 };
  const analyzed = new Map();
  const issues = [];
  const duration = [];
  let sessions = 0;
  let unassigned = 0;
  let workSets = 0;
  let tonnage = 0;
  let missingLoads = 0;
  for (const slot of slots) {
    const workout = routines.get(slot.routineId);
    if (!workout) {
      issues.push({ level: 'error', message: 'La scheda assegnata non è disponibile.', weekday: slot.weekday });
      continue;
    }
    if (isCardioWorkout(workout)) continue;
    if (!analyzed.has(workout.id)) {
      const groups = groupExercises(workout);
      const stats = analyzeWorkoutDesign(workout, groups, catalog, history);
      const positions = new Map();
      groups.flat().forEach((exercise, index) => {
        const profile = catalog.get(exercise.catalogId);
        if (!exercise.name.trim() || !profile || !exercise.sets.some(set => set.kind !== 'Riscaldamento')) return;
        for (const key of profile.primary) {
          if (!positions.has(key)) positions.set(key, index + 1);
        }
      });
      analyzed.set(workout.id, { stats, effort: plannedEffort(workout), positions, issues: validateWorkoutDesign(workout, stats, settings) });
    }
    const result = analyzed.get(workout.id);
    sessions++;
    unassigned += result.stats.unassigned;
    workSets += result.stats.sets;
    tonnage += result.stats.tonnage;
    missingLoads += result.stats.missingLoads;
    duration.push({ low: result.stats.durationLow, high: result.stats.durationHigh, partial: Boolean(result.stats.missingDuration || result.stats.missingRounds || !result.stats.durationHigh) });
    for (const band of Object.keys(effort)) effort[band] += result.effort[band];
    issues.push(...result.issues.map(issue => ({ ...issue, workout, weekday: slot.weekday })));
    for (const row of result.stats.muscles) {
      const muscle = muscles.get(row.key);
      muscle.direct += row.direct;
      muscle.indirect += row.indirect;
      for (const key of Object.keys(row.intensity)) muscle.intensity[key] += row.intensity[key];
      for (const source of row.sources) {
        const key = JSON.stringify([catalogSearchKey(source.name), source.kind]);
        const previous = muscle.sources.get(key)?.value ?? 0;
        muscle.sources.set(key, { ...source, value: previous + source.value });
      }
      const day = muscle.days.get(slot.weekday) ?? { direct: false, positions: [] };
      if (row.direct > 0) {
        day.direct = true;
        day.positions.push({ workout: workout.name, position: result.positions.get(row.key) });
      }
      muscle.days.set(slot.weekday, day);
    }
  }
  const rows = [...muscles.values()].map(muscle => {
    const days = [...muscle.days.keys()].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const gaps = days.map((from, index) => {
      const to = days[(index + 1) % days.length];
      return { from, to, days: (to - from + 7) % 7 || 7 };
    });
    const limits = settings.muscles[muscle.key];
    const total = muscle.direct + muscle.indirect;
    const outside = limits?.min != null && total < limits.min ? 'below' : limits?.max != null && total > limits.max ? 'above' : '';
    return { ...muscle, sources: [...muscle.sources.values()], total, gaps, limits, outside, days,
      directDays: days.filter(day => muscle.days.get(day).direct),
      indirectDays: days.filter(day => !muscle.days.get(day).direct),
      directStimuli: days.flatMap(weekday => muscle.days.get(weekday).positions.map(stimulus => ({ ...stimulus, weekday }))),
      closeGaps: settings.minRecoveryDays === null ? [] : gaps.filter(gap => gap.days < settings.minRecoveryDays) };
  });
  return { sessions, unassigned, workSets, tonnage, missingLoads, duration, effort, issues,
    muscles: rows.filter(row => row.days.length || row.limits) };
}
