const defaults = { mode: 'watch', duration: 90, work: 30, rest: 15, rounds: 5, elapsed: 0, started: null };
export const elapsed = item => item.elapsed + (item.started === null ? 0 : Math.max(0, Date.now() - item.started) / 1000);
export const clock = seconds => {
  const whole = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(whole / 60) % 60, whole % 60];
  if (whole >= 3600) parts.unshift(Math.floor(whole / 3600));
  return parts.map(part => String(part).padStart(2, '0')).join(':');
};

function remaining(timer) {
  const passed = elapsed(timer);
  if (timer.mode === 'watch') return [passed, 'Tempo trascorso', false];
  if (timer.mode === 'down') return [Math.ceil(timer.duration - passed), 'Conto alla rovescia', passed >= timer.duration];
  const cycle = timer.work + timer.rest;
  const round = Math.floor(passed / cycle) + 1;
  const position = passed % cycle;
  const resting = position >= timer.work;
  const limit = cycle * timer.rounds - timer.rest;
  return [Math.ceil((resting ? cycle : timer.work) - position),
    (resting ? 'Pausa' : 'Lavoro') + ' · Giro ' + round + ' di ' + timer.rounds, passed >= limit];
}

export function setupTimer(read, save, notify) {
  const dialog = document.querySelector('#timer-dialog');
  const mode = document.querySelector('#timer-mode');
  const settings = document.querySelector('#timer-settings');
  const toggle = document.querySelector('#timer-toggle');
  const badge = document.querySelector('#timer-badge');
  let audio;
  let previousPhase = '';
  const current = () => read() ?? { ...defaults };
  function sound() {
    if (audio?.state !== 'running') return;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    volume.gain.value = 0.1;
    tone.frequency.value = 660;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.23);
  }
  function enableSound() {
    if (!window.AudioContext) return;
    try {
      audio ??= new AudioContext();
      audio.resume().catch(() => {});
    } catch { /* Il timer resta disponibile senza audio. */ }
  }
  function configure(timer) {
    mode.value = timer.mode;
    const field = (key, label, max) => '<label>' + label +
      ' <input type="number" min="1" max="' + max + '" value="' + timer[key] +
      '" data-setting="' + key + '"></label>';
    settings.innerHTML = timer.mode === 'down' ? field('duration', 'Durata (secondi)', 86400) :
      timer.mode === 'interval' ? '<div class="fields">' + field('work', 'Lavoro (s)', 86400) +
        field('rest', 'Pausa (s)', 86400) + field('rounds', 'Giri', 999) + '</div>' : '';
  }
  function tick() {
    const timer = current();
    const [value, phase, finished] = remaining(timer);
    const running = timer.started !== null;
    if (running && (finished || (previousPhase && previousPhase !== phase))) sound();
    previousPhase = running && !finished ? phase : '';
    document.querySelector('#timer-display').textContent = clock(finished ? 0 : value);
    document.querySelector('#timer-phase').textContent = finished ? 'Tempo scaduto' : phase;
    badge.textContent = running && !finished ? clock(value) : '';
    toggle.textContent = finished ? 'Riavvia' : running ? 'Pausa' : timer.elapsed ? 'Riprendi' : 'Avvia';
    mode.disabled = running && !finished;
    for (const input of settings.querySelectorAll('input')) input.disabled = mode.disabled;
    if (running && finished) {
      save({ ...timer, elapsed: elapsed(timer), started: null });
      notify('Timer terminato.');
    }
  }
  document.querySelector('#open-timer').onclick = () => {
    configure(current());
    tick();
    dialog.showModal();
  };
  mode.onchange = () => {
    const timer = { ...current(), mode: mode.value, elapsed: 0, started: null };
    delete timer.recovery;
    save(timer);
    configure(timer);
    tick();
  };
  toggle.onclick = () => {
    enableSound();
    const timer = { ...current() };
    if (timer.started !== null) {
      timer.elapsed = elapsed(timer);
      timer.started = null;
    } else {
      for (const input of settings.querySelectorAll('input')) {
        if (!input.reportValidity()) return;
        const key = input.dataset.setting;
        if (timer[key] !== Number(input.value)) {
          timer.elapsed = 0;
          delete timer.recovery;
        }
        timer[key] = Number(input.value);
      }
      if (remaining(timer)[2]) timer.elapsed = 0;
      timer.started = Date.now();
    }
    save(timer);
    tick();
  };
  document.querySelector('#timer-reset').onclick = () => {
    const timer = { ...current(), started: null, elapsed: 0 };
    delete timer.recovery;
    save(timer);
    configure(timer);
    tick();
  };
  setInterval(tick, 250);
  document.addEventListener('visibilitychange', tick);
  return {
    refresh() { configure(current()); tick(); },
    recover(seconds, recovery) {
      enableSound();
      const active = current();
      if (active.started !== null && active.mode !== 'down' && !remaining(active)[2]) {
        notify('Timer già in corso.');
        return;
      }
      previousPhase = '';
      const timer = { ...active, mode: 'down', duration: seconds, started: Date.now(), elapsed: 0, recovery };
      save(timer);
      configure(timer);
      tick();
      notify('Recupero avviato.');
    }
  };
}
