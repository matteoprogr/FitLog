import { catalogSearchKey } from './workout-design.js';

export const scoreCriteria = { volume: 'Soglie di volume', recovery: 'Intervalli di recupero',
  priority: 'Priorità muscolari', duration: 'Tempo disponibile', coverage: 'Profili muscolari' };
export const defaultWorkoutPlanning = () => ({
  targets: [], versions: [], weights: Object.fromEntries(Object.keys(scoreCriteria).map(key => [key, 1]))
});

export function progressionReview(target, exercise, history) {
  const workSets = exercise.sets.filter(set => set.kind !== 'Riscaldamento');
  const candidates = [...history].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const recent = [];
  for (const workout of candidates) {
    if (workout.routineId && workout.routineId !== target.routineId) continue;
    const exact = workout.exercises.find(item => item.id === exercise.id && item.metric === 'load');
    const similar = workout.exercises.filter(item => item.metric === 'load' &&
      (exercise.catalogId && item.catalogId ? exercise.catalogId === item.catalogId :
        catalogSearchKey(item.name) === catalogSearchKey(exercise.name)));
    const recorded = exact ?? (!workout.routineId && similar.length === 1 ? similar[0] : null);
    if (recorded) {
      recent.push({ workout, exercise: recorded, sets: recorded.sets.filter(set => set.kind !== 'Riscaldamento') });
      if (recent.length === 5) break;
    }
  }
  const [latest] = recent;
  if (!latest || !workSets.length || workSets.some(set => !Number.isFinite(set.load))) return { latest, recent, status: 'missing' };
  if (latest.sets.length !== workSets.length || latest.sets.some((set, index) => set.load !== workSets[index].load)) {
    return { latest, recent, status: 'different' };
  }
  const rir = set => set.rir !== '' && Number.isFinite(set.rir) ? set.rir :
    set.rpe !== '' && Number.isFinite(set.rpe) && set.rpe >= 0 && set.rpe <= 10 ? 10 - set.rpe : null;
  const reached = latest.sets.filter(set => set.done !== false && Number.isFinite(set.reps) && set.reps >= target.max &&
    (target.minRir === null || (rir(set) !== null && rir(set) >= target.minRir))).length;
  const ready = !latest.exercise.skipped && reached === workSets.length;
  return { latest, recent, reached, total: workSets.length, status: ready ? 'ready' : 'continue',
    proposal: ready ? workSets.map(set => Math.round((set.load + target.increment) * 100) / 100) : [] };
}

export function scoreWorkoutWeek(weekly, settings, weights) {
  const rows = weekly.muscles;
  const volume = rows.filter(row => row.limits && (row.limits.min !== null || row.limits.max !== null));
  const priorities = rows.filter(row => row.limits?.priority);
  const gaps = rows.flatMap(row => row.gaps);
  const violations = rows.flatMap(row => row.closeGaps);
  const ratio = (count, total) => total ? count / total : null;
  const values = {
    volume: weekly.unassigned || !weekly.sessions ? null : ratio(volume.filter(row => !row.outside).length, volume.length),
    recovery: weekly.unassigned || settings.minRecoveryDays === null ? null : ratio(gaps.length - violations.length, gaps.length),
    priority: weekly.unassigned || !weekly.sessions ? null : ratio(priorities.filter(row => row.directDays.length).length, priorities.length),
    duration: settings.maxSessionMinutes === null ? null :
      ratio(weekly.duration.filter(session => !session.partial && session.high <= settings.maxSessionMinutes * 60).length,
        weekly.duration.filter(session => !session.partial).length),
    coverage: ratio(weekly.workSets - weekly.unassigned, weekly.workSets)
  };
  const criteria = Object.entries(values).map(([key, value]) => ({ key, value, weight: weights[key] }));
  const active = criteria.filter(row => row.weight > 0);
  const assessed = active.filter(row => row.value !== null);
  const total = assessed.reduce((sum, row) => sum + row.weight, 0);
  return { criteria, partial: assessed.length < active.length || (weights.duration > 0 &&
    settings.maxSessionMinutes !== null && weekly.duration.some(session => session.partial)),
    score: total ? Math.round(100 * assessed.reduce((sum, row) => sum + row.value * row.weight, 0) / total) : null };
}

export function compareWorkoutExercises(left, right) {
  const signature = (exercise, workout) => JSON.stringify([exercise.metric, exercise.catalogId ?? '', exercise.rest,
    workout.exercises.find(item => item.id === exercise.supersetPartner)?.name ?? exercise.group, exercise.sets.map(set =>
      [set.load, set.reps, set.seconds, set.distance, set.rir ?? '', set.rpe ?? '', set.kind ?? 'Normale'])]);
  const remaining = [...right.exercises];
  const changes = [];
  for (const exercise of left.exercises) {
    let index = remaining.findIndex(row => row.id === exercise.id);
    if (index < 0) index = remaining.findIndex(row => catalogSearchKey(row.name) === catalogSearchKey(exercise.name));
    if (index < 0) changes.push({ kind: 'Rimosso', name: exercise.name });
    else {
      const [match] = remaining.splice(index, 1);
      if (signature(exercise, left) !== signature(match, right) || exercise.name !== match.name ||
          left.exercises.indexOf(exercise) !== right.exercises.indexOf(match)) {
        changes.push({ kind: 'Modificato', name: exercise.name === match.name ? match.name : `${exercise.name} → ${match.name}` });
      }
    }
  }
  return changes.concat(remaining.map(exercise => ({ kind: 'Aggiunto', name: exercise.name })));
}
