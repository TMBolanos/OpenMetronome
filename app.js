const $ = id => document.getElementById(id);
const limitar = (v, min, max) => Math.min(max, Math.max(min, Math.round(v) || min));
const campos = ['bpm','tiempos','sub','auto','paso','cada','meta'];
let ctx, salida, timer, sonando = false, siguiente, pulso, compas, cola = [], taps = [], acentos = [0], acentosNota = [];

function guardar() {
  const datos = {};
  campos.forEach(id => datos[id] = $(id).type === 'checkbox' ? $(id).checked : $(id).value);
  try { localStorage.setItem('metronomo', JSON.stringify(datos)); } catch {}
}
function cargar() {
  try {
    const datos = JSON.parse(localStorage.getItem('metronomo')) || {};
    campos.forEach(id => {
      if (!(id in datos)) return;
      $(id)[$(id).type === 'checkbox' ? 'checked' : 'value'] = datos[id];
    });
  } catch {}
}
function ponerBpm(v) {
  const n = limitar(v, 30, 300);
  $('bpm').value = $('slider').value = n;
  guardar();
}
function filaAcentos(id, total, lista, clave) {
  $(id).replaceChildren(...Array.from({ length: total }, (_, i) => {
    const b = document.createElement('button');
    b.textContent = i + 1;
    b.setAttribute('aria-pressed', lista.includes(i));
    b.onclick = () => {
      const n = lista.indexOf(i);
      if (n < 0) lista.push(i); else lista.splice(n, 1);
      b.setAttribute('aria-pressed', n < 0);
      try { localStorage.setItem(clave, JSON.stringify(lista)); } catch {}
    };
    return b;
  }));
}
function pintarAcentos() {
  const sub = +$('sub').value;
  filaAcentos('acentos', +$('tiempos').value, acentos, 'acentos');
  filaAcentos('acentos-nota', sub, acentosNota, 'acentosNota');
  $('bloque-notas').hidden = sub === 1;
}
function pintarPuntos() {
  $('puntos').innerHTML = '<i></i>'.repeat(+$('tiempos').value);
}
function clic(t, frecuencia, volumen) {
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.frequency.value = frecuencia;
  g.gain.setValueAtTime(volumen, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  osc.connect(g).connect(salida);
  osc.start(t);
  osc.stop(t + 0.035);
}
function programar() {
  clearTimeout(timer);
  if (!sonando) return;
  const margen = document.hidden ? 1.5 : 0.1;
  while (siguiente < ctx.currentTime + margen) {
    const tiempos = +$('tiempos').value, sub = +$('sub').value;
    const tick = pulso % sub, tiempo = Math.floor(pulso / sub) % tiempos;
    if (pulso === 0 && compas > 0 && $('auto').checked && compas % limitar($('cada').value, 1, 64) === 0) {
      const actual = +$('bpm').value, meta = limitar($('meta').value, 30, 300);
      if (actual < meta) ponerBpm(Math.min(meta, actual + limitar($('paso').value, 1, 20)));
    }
    const fuerte = tick === 0 && acentos.includes(tiempo);
    const nota = sub > 1 && acentosNota.includes(tick);
    clic(siguiente, fuerte ? 1600 : nota ? 1350 : tick === 0 ? 1100 : 750, fuerte || nota ? 0.9 : tick === 0 ? 0.5 : 0.2);
    if (tick === 0) cola.push({ t: siguiente, tiempo });
    siguiente += 60 / limitar($('bpm').value, 30, 300) / sub;
    if (++pulso >= tiempos * sub) { pulso = 0; compas++; }
  }
  timer = setTimeout(programar, 25);
}
function dibujar() {
  if (!sonando) return;
  while (cola.length && cola[0].t <= ctx.currentTime) {
    const { tiempo } = cola.shift();
    [...$('puntos').children].forEach((p, i) => p.classList.toggle('on', i === tiempo));
  }
  requestAnimationFrame(dibujar);
}
async function alternar() {
  sonando = !sonando;
  $('play').textContent = sonando ? 'Detener' : 'Iniciar';
  if (!sonando) {
    clearTimeout(timer);
    salida.disconnect();
    cola = [];
    pintarPuntos();
    return;
  }
  ctx = ctx || new AudioContext();
  await ctx.resume();
  if (!sonando) return;
  salida = ctx.createGain();
  salida.connect(ctx.destination);
  pulso = compas = 0;
  siguiente = ctx.currentTime + 0.05;
  programar();
  dibujar();
}
function marcar() {
  const ahora = performance.now();
  if (ahora - taps[taps.length - 1] > 2000) taps = [];
  taps = [...taps, ahora].slice(-5);
  if (taps.length > 1) ponerBpm(60000 / ((ahora - taps[0]) / (taps.length - 1)));
}

cargar();
try {
  const previos = JSON.parse(localStorage.getItem('acentos'));
  if (Array.isArray(previos)) acentos = previos;
  const notas = JSON.parse(localStorage.getItem('acentosNota'));
  if (Array.isArray(notas)) acentosNota = notas;
} catch {}
pintarAcentos();
pintarPuntos();
ponerBpm($('bpm').value);
$('play').onclick = alternar;
$('tap').onclick = marcar;
$('slider').oninput = e => ponerBpm(e.target.value);
$('bpm').onchange = e => ponerBpm(e.target.value);
document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => ponerBpm(+$('bpm').value + +b.dataset.d));
$('sub').addEventListener('change', () => { pintarAcentos(); pulso = 0; });
campos.slice(1).forEach(id => $(id).addEventListener('change', guardar));
$('tiempos').addEventListener('change', () => { pintarPuntos(); pintarAcentos(); pulso = 0; });
document.addEventListener('visibilitychange', programar);
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.target.matches('input, select, button')) return;
  e.preventDefault();
  if (!e.repeat) alternar();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// Paleta de colores
function ponerTema(tema) {
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue('--fondo').trim();
  try { localStorage.setItem('tema', tema); } catch {}
}
try { $('tema').value = localStorage.getItem('tema') || ''; } catch {}
if ($('tema').selectedIndex < 0) $('tema').value = '';
ponerTema($('tema').value);
$('tema').onchange = e => ponerTema(e.target.value);
