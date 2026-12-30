(() => {
const NOTAS = ['Do','Do♯','Re','Re♯','Mi','Fa','Fa♯','Sol','Sol♯','La','La♯','Si'];
const CUERDAS = [['6 Mi',82.41],['5 La',110],['4 Re',146.83],['3 Sol',196],['2 Si',246.94],['1 Mi',329.63]];
const el = id => document.getElementById(id);
let ac, flujo, fuente, analizador, timer, historial = [], silencios = 0;

// Algoritmo YIN: busca el periodo en el que la señal se repite
function detectar(buf, sr) {
  const W = buf.length >> 1;
  let energia = 0;
  for (let i = 0; i < W; i++) energia += buf[i] * buf[i];
  if (Math.sqrt(energia / W) < 0.01) return null;
  const max = Math.min(W - 1, Math.ceil(sr / 60)), d = new Float32Array(max + 1);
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
  el('nota').textContent = '–';
  el('detalle').textContent = 'Toca una cuerda';
  el('aguja').hidden = true;
}
function leer() {
  const buf = new Float32Array(analizador.fftSize);
  analizador.getFloatTimeDomainData(buf);
  const f = detectar(buf, ac.sampleRate);
  if (f) {
    silencios = 0;
    historial = [...historial, f].slice(-5);
    const hz = [...historial].sort((a, b) => a - b)[historial.length >> 1];
    const midi = 69 + 12 * Math.log2(hz / 440), n = Math.round(midi);
    const cents = Math.round((midi - n) * 100);
    el('nota').textContent = NOTAS[n % 12] + (Math.floor(n / 12) - 1);
    el('detalle').textContent = Math.abs(cents) <= 5 ? 'Afinada' :
      cents < 0 ? `Baja ${-cents} cents: aprieta` : `Alta ${cents} cents: afloja`;
    el('aguja').hidden = false;
    el('aguja').style.left = 50 + cents + '%';
  } else if (++silencios > 10) limpiar();
  timer = setTimeout(leer, 80);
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
    analizador.fftSize = 4096;
    fuente.connect(analizador);
    el('mic').textContent = 'Apagar micrófono';
    leer();
  } catch {
    apagar();
    el('detalle').textContent = 'No pude usar el micrófono. Revisa el permiso del sitio.';
  }
  el('mic').disabled = false;
};
CUERDAS.forEach(([nombre, hz]) => {
  const b = document.createElement('button');
  b.textContent = nombre;
  b.onclick = () => {
    const c = audio(), t = c.currentTime, osc = c.createOscillator(), g = c.createGain();
    // Con armónicos, las cuerdas graves se oyen también en bocinas pequeñas
    osc.setPeriodicWave(c.createPeriodicWave(new Float32Array(6), new Float32Array([0,1,.6,.4,.25,.15])));
    osc.frequency.value = hz;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 2.6);
  };
  el('tonos').append(b);
});
document.addEventListener('visibilitychange', () => { if (document.hidden && flujo) apagar(); });
limpiar();
})();
