(() => {
const NOTAS = ['Do','Do♯','Re','Re♯','Mi','Fa','Fa♯','Sol','Sol♯','La','La♯','Si'];
// Notas MIDI de cada afinación, de la cuerda más grave a la primera
const AFINACIONES = {
  'Estándar': [40,45,50,55,59,64], 'Medio tono abajo': [39,44,49,54,58,63], 'Un tono abajo': [38,43,48,53,57,62],
  'Drop D': [38,45,50,55,59,64], 'Drop C♯': [37,44,49,54,58,63], 'Drop C': [36,43,48,53,57,62],
  'Doble drop D': [38,45,50,55,59,62], 'DADGAD': [38,45,50,55,57,62], 'Open D': [38,45,50,54,57,62],
  'Open E': [40,47,52,56,59,64], 'Open G': [38,43,50,55,59,62], 'Open C': [36,43,48,55,60,64],
  '7 cuerdas': [35,40,45,50,55,59,64], 'Bajo 4 cuerdas': [28,33,38,43], 'Bajo 5 cuerdas': [23,28,33,38,43],
  'Ukelele': [67,60,64,69], 'Cromático (cualquier nota)': []
};
const nombreNota = m => NOTAS[m % 12] + (Math.floor(m / 12) - 1);
const frecuencia = m => 440 * 2 ** ((m - 69) / 12);
const el = id => document.getElementById(id);
let ac, flujo, fuente, analizador, timer, historial = [], silencios = 0, suave = null, cuerdas = [];

// Algoritmo YIN: busca el periodo en el que la señal se repite
function detectar(buf, sr) {
  const W = buf.length >> 1;
  let energia = 0;
  for (let i = 0; i < W; i++) energia += buf[i] * buf[i];
  if (Math.sqrt(energia / W) < 0.005) return null;
  const max = Math.min(W - 1, Math.ceil(sr / 27)), d = new Float32Array(max + 1);
  d[0] = 1;
  let suma = 0;
  for (let t = 1; t <= max; t++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + t]; s += x * x; }
    suma += s;
    d[t] = suma ? s * t / suma : 1;
  }
  for (let t = Math.floor(sr / 1200); t < max; t++) {
    if (d[t] >= 0.15) continue;
    while (t + 1 < max && d[t + 1] < d[t]) t++;
    const a = d[t - 1], b = d[t], c = d[t + 1], den = a - 2 * b + c;
    return sr / (t + (den ? (a - c) / (2 * den) : 0));
  }
  return null;
}
function limpiar() {
  historial = [];
  suave = null;
  el('nota').textContent = '–';
  el('detalle').textContent = 'Toca una cuerda';
  el('aguja').style.transform = 'rotate(0deg)';
  el('gauge').classList.remove('ok');
}
function mostrar(midi) {
  // La referencia es la cuerda más cercana de la afinación elegida
  const meta = cuerdas.length
    ? cuerdas.reduce((a, b) => Math.abs(b - midi) < Math.abs(a - midi) ? b : a)
    : Math.round(midi);
  const cents = Math.round((midi - meta) * 100);
  const ok = Math.abs(cents) <= 5;
  el('nota').textContent = nombreNota(meta);
  el('aguja').style.transform = `rotate(${Math.max(-50, Math.min(50, cents)) * 1.4}deg)`;
  el('gauge').classList.toggle('ok', ok);
  el('detalle').textContent = ok ? 'Afinada' :
    `${Math.abs(cents) > 30 ? 'Muy' : 'Un poco'} ${cents < 0 ? 'baja: aprieta' : 'alta: afloja'} (${cents > 0 ? '+' : ''}${cents})`;
}
function leer() {
  const buf = new Float32Array(analizador.fftSize);
  analizador.getFloatTimeDomainData(buf);
  const f = detectar(buf, ac.sampleRate);
  if (f) {
    silencios = 0;
    historial = [...historial, 69 + 12 * Math.log2(f / 440)].slice(-7);
    if (historial.length >= 3) {
      const midi = [...historial].sort((a, b) => a - b)[historial.length >> 1];
      // Suaviza los cambios pequeños y salta de inmediato si es otra nota
      suave = suave === null || Math.abs(midi - suave) > 0.8 ? midi : suave + 0.25 * (midi - suave);
      mostrar(suave);
    }
  } else if (++silencios > 30) limpiar(); // conserva la lectura unos segundos
  timer = setTimeout(leer, 70);
}
function apagar() {
  clearTimeout(timer);
  if (flujo) flujo.getTracks().forEach(t => t.stop());
  if (fuente) fuente.disconnect();
  flujo = fuente = null;
  el('mic').textContent = 'Activar micrófono';
  limpiar();
}
function audio() {
  ac = ac || new AudioContext();
  ac.resume();
  return ac;
}
el('mic').onclick = async () => {
  if (flujo) return apagar();
  el('mic').disabled = true;
  try {
    audio();
    flujo = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    fuente = ac.createMediaStreamSource(flujo);
    analizador = ac.createAnalyser();
    analizador.fftSize = 8192;
    fuente.connect(analizador);
    el('mic').textContent = 'Apagar micrófono';
    leer();
  } catch {
    apagar();
    el('detalle').textContent = 'No pude usar el micrófono. Revisa el permiso del sitio.';
  }
  el('mic').disabled = false;
};
function ponerAfinacion(nombre) {
  cuerdas = AFINACIONES[nombre] || AFINACIONES['Estándar'];
  el('tonos').replaceChildren();
  cuerdas.forEach(midi => {
  const b = document.createElement('button');
  b.textContent = nombreNota(midi);
  b.onclick = () => {
    const c = audio(), t = c.currentTime, osc = c.createOscillator(), g = c.createGain();
    // Con armónicos, las cuerdas graves se oyen también en bocinas pequeñas
    osc.setPeriodicWave(c.createPeriodicWave(new Float32Array(6), new Float32Array([0,1,.6,.4,.25,.15])));
    osc.frequency.value = frecuencia(midi);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 2.6);
  };
  el('tonos').append(b);
});
  limpiar();
}
Object.keys(AFINACIONES).forEach(n => el('afinacion').add(new Option(n, n)));
try { el('afinacion').value = localStorage.getItem('afinacion') || 'Estándar'; } catch {}
if (!el('afinacion').value) el('afinacion').value = 'Estándar';
el('afinacion').onchange = e => {
  ponerAfinacion(e.target.value);
  try { localStorage.setItem('afinacion', e.target.value); } catch {}
};
ponerAfinacion(el('afinacion').value);
document.addEventListener('visibilitychange', () => { if (document.hidden && flujo) apagar(); });
})();
