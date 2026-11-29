// ===================== DATOS =====================
const NEON = { 'Accion': '#ff6b4a', 'Sci-Fi': '#5b8cff', 'Drama': '#c77dff', 'Comedia': '#ffd23f', 'Animacion': '#2ee6b6',
  'Terror': '#ff3b6b', 'Thriller': '#3fb7ff', 'Romance': '#ff7ac6', 'Fantasia': '#a98bff', 'Aventura': '#6ee35a',
  'Western': '#e0a458', 'Documental': '#9fb3c8', 'Musical': '#ff5cf0' };
const $ = (id) => document.getElementById(id);
const limitar = (v) => Math.max(0, Math.min(1, v));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let P = [], G = [], porId = new Map(), capa = { calificadas: new Map(), recomendadas: [] };
let seleccion = null, resaltado = null, verEtiquetas = true;
let capaN = 12, capaGenero = '';   // tamano del Top-N de la capa: lo cambia "recomendar top N [genero ...]"
let aristasSel = [], selT = 0;   // conexiones de la pelicula seleccionada (solo si ya esta calificada)
// Vista de afinidad (comando "afinidad usuario N"): en comun (cian) y colaborativas (magenta)
let afin = null, nombresUsuarios = new Map();                // { id, nombre, pct, inter, union, comunes: Set, colab: Set, t }
const CIAN = '#3ee8ff', MAGENTA = '#ff4fd8';
let orden = [];                  // indices de P por importancia: tuyas, recomendadas y luego las mas votadas

// ===================== CANVAS Y CAMARA =====================
const cv = $('mundo'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const CAM_INICIAL = { x: 0, y: -0.06, z: 0.84 };   // un poco alejada: que ninguna isla quede bajo los paneles
const cam = { ...CAM_INICIAL };
let vuelo = null;                // animacion de camara
let t0 = performance.now();      // inicio de la animacion de entrada
let estrellas = [];

function redimensionar() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  estrellas = Array.from({ length: 220 }, () => ({ x: Math.random() * 2.6 - 1.3, y: Math.random() * 2.6 - 1.3, r: Math.random() * 1.1 + 0.2, a: Math.random() * 0.4 + 0.1 }));
  acomodarPaneles();
}
const escalaBase = () => Math.max(1, Math.min(W, H) * 0.44);   // nunca 0: evita NaN si la ventana aun no tiene tamano
const aPantalla = (x, y) => [(x - cam.x) * escalaBase() * cam.z + W / 2, (y - cam.y) * escalaBase() * cam.z + H / 2];
const aMundo = (sx, sy) => [(sx - W / 2) / (escalaBase() * cam.z) + cam.x, (sy - H / 2) / (escalaBase() * cam.z) + cam.y];

// Halo de brillo (degradado radial pre-dibujado). Solo lo usan TUS peliculas calificadas.
const sprites = {};
function sprite(color) {
  if (sprites[color]) return sprites[color];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, color + 'cc'); gr.addColorStop(0.25, color + '55'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (sprites[color] = c);
}

// ===================== ANIMACION DE ENTRADA =====================
// Cada pelicula sale del centro y "explota" hacia su lugar, en orden de distancia.
const DURACION = 2200;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
function posicion(p, ahora) {
  const t = limitar((ahora - t0 - 300 - p.retraso) / 1100);
  const e = easeOut(t);
  return [p.ox + (p.x - p.ox) * e, p.oy + (p.y - p.oy) * e, t];
}

// ===================== DIBUJO =====================
function radio(p) { return (1.3 + Math.min(3, Math.sqrt(p.v) * 0.7)) * Math.pow(cam.z, 0.45); }
const alfaHex = (a) => Math.round(limitar(a) * 255).toString(16).padStart(2, '0');

function dibujar(ahora) {
  ctx.clearRect(0, 0, W, H);
  // fondo: estrellas con paralaje suave
  for (const e of estrellas) {
    const sx = (e.x - cam.x * 0.15) * Math.min(W, H) * 0.55 + W / 2, sy = (e.y - cam.y * 0.15) * Math.min(W, H) * 0.55 + H / 2;
    ctx.fillStyle = `rgba(255,255,255,${e.a * 0.5})`;
    ctx.fillRect(sx, sy, e.r, e.r);
  }
  const entrando = ahora - t0 < DURACION + 400;
  const pos = P.map((p) => posicion(p, ahora));
  const visible = (i) => !resaltado || resaltado.has(P[i].id);
  const verCapa = $('capa').checked && !afin;   // en la vista de afinidad se oculta la capa
  const idsSel = new Set(aristasSel.map((s) => s.id));

  // 1) Un solo tipo de arista: "te la recomiendo porque te gusto X". Curva punteada desde tu
  //    favorita (>= 4 estrellas) mas parecida hasta cada pelicula de tu Top-N actual.
  //    Con una calificada seleccionada se resaltan solo las suyas (las mismas de su lista).
  if ((verCapa || seleccion) && !entrando && !afin) {
    const fase = (ahora / 40) % 20;
    const crec = easeOut(limitar((ahora - selT) / 700));
    ctx.setLineDash([4, 6]); ctx.lineDashOffset = -fase;
    for (const r of capa.recomendadas) {
      const a2 = porId.get(r.porque), b = porId.get(r.id);
      if (!a2 || !b) continue;
      const suya = seleccion && r.porque === seleccion.id;
      if (!verCapa && !suya) continue;
      if (resaltado && !suya && !(resaltado.has(r.id) && resaltado.has(r.porque))) continue;   // con filtro, solo las de dentro
      ctx.lineWidth = suya ? 2 : 1.2;
      ctx.strokeStyle = `rgba(255,201,60,${suya ? 0.95 : seleccion ? 0.12 : 0.45})`;
      const [ax, ay] = aPantalla(a2.x, a2.y);
      let [bx, by] = aPantalla(b.x, b.y);
      if (suya) { bx = ax + (bx - ax) * crec; by = ay + (by - ay) * crec; }   // crecen al seleccionar
      const mx = (ax + bx) / 2 - (by - ay) * 0.18, my = (ay + by) / 2 + (bx - ax) * 0.18;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // 2) Puntos: color del genero, sin brillo. Solo brillan las que calificaste.
  for (let i = 0; i < P.length; i++) {
    const p = P[i], [wx, wy, t] = pos[i];
    const [x, y] = aPantalla(wx, wy);
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
    const apagado = !visible(i);
    const mia = verCapa && !entrando ? (capa.calificadas.get(p.id) || 0) : 0;
    const destacado = seleccion === p || idsSel.has(p.id);
    // con un filtro activo (buscar genero/anio, historial, cola...) las encontradas se agrandan
    // y llevan un halo suave de su color; las demas casi desaparecen
    const filtrada = resaltado && !afin && !apagado;
    const r = radio(p) * (destacado ? 1.5 : filtrada ? 1.9 : 1) * (0.4 + 0.6 * t);
    if (filtrada) {
      const h = r * 3.4;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6;
      ctx.drawImage(sprite(p.color), x - h, y - h, h * 2, h * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.9; ctx.strokeStyle = p.color; ctx.lineWidth = 1.4;      // aro fino de su genero
      ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 6.2832); ctx.stroke();
    }
    if (mia && !apagado) {
      const h = r * (4 + mia * 0.7);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = seleccion && !destacado ? 0.35 : 0.85;
      ctx.drawImage(sprite(p.color), x - h, y - h, h * 2, h * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    // fuera del filtro: punto tenue (se ve donde esta, pero no compite con las encontradas)
    ctx.globalAlpha = apagado ? 0.3 : (seleccion && !destacado && !mia && !filtrada ? 0.35 : filtrada ? 1 : 0.9);
    if (apagado) { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, r * 0.45), 0, 6.2832); ctx.fill(); continue; }
    ctx.fillStyle = mia || destacado ? '#fff' : p.color;
    ctx.beginPath(); ctx.arc(x, y, Math.max(1, r * 0.62), 0, 6.2832); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 3) Capa personal: aros dorados (tus calificadas) y pulso (recomendadas)
  if (verCapa && !entrando) {
    for (const [id, e] of capa.calificadas) {
      const p = porId.get(id); if (!p) continue;
      const [x, y] = aPantalla(p.x, p.y);
      if (resaltado && !resaltado.has(id)) continue;   // con filtro, solo tus aros dentro del filtro
      ctx.strokeStyle = `rgba(255,201,60,${0.35 + e * 0.1})`; ctx.lineWidth = 1 + e * 0.3;
      ctx.beginPath(); ctx.arc(x, y, radio(p) + 3 + e * 0.7, 0, 6.2832); ctx.stroke();
    }
    capa.recomendadas.forEach((r, k) => {
      const p = porId.get(r.id); if (!p) return;
      if (resaltado && !resaltado.has(r.id)) return;   // con filtro, solo laten las de dentro
      const [x, y] = aPantalla(p.x, p.y);
      const ph = ((ahora / 1400) + k * 0.13) % 1;
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - ph)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, radio(p) + 4 + ph * 14, 0, 6.2832); ctx.stroke();
    });
  }

  // 3b) Afinidad con otro usuario (grafo de Oliver)
  if (afin && !entrando) dibujarAfinidad(ahora);

  // 4) Seleccion
  if (seleccion) {
    const [x, y] = aPantalla(seleccion.x, seleccion.y);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, radio(seleccion) * 1.5 + 7, 0, 6.2832); ctx.stroke();
  }

  dibujarEtiquetas(ahora, entrando, verCapa, visible, idsSel);
}

// ----- Afinidad (comando "afinidad usuario N", grafo + Jaccard del Int.4) -----
// Aro cian: la gustaron los dos (>= 4 estrellas), es la interseccion del Jaccard.
// Aro magenta punteado: recomendacion colaborativa (al otro le gusto y tu aun no la ves).
// Un medidor flotante sobre las comunes dibuja el porcentaje, con hilos cian hacia cada una.
function dibujarAfinidad(ahora) {
  const crec = easeOut(limitar((ahora - afin.t) / 800));
  // el medidor va a la izquierda de las comunes (no tapa ninguna), a la altura de su centro
  let minX = Infinity, sumY = 0, k = 0;
  for (const id of afin.comunes.size ? afin.comunes : afin.colab) {
    const p = porId.get(id); if (!p) continue;
    const [x, y] = aPantalla(p.x, p.y); minX = Math.min(minX, x); sumY += y; k++;
  }
  if (!k) { const c = aPantalla(afin.centro[0], afin.centro[1]); minX = c[0]; sumY = c[1]; k = 1; }
  const mx = Math.max(110, Math.min(W - 110, minX - 120)), my = Math.max(70, Math.min(H - 90, sumY / k));
  // hilos de la interseccion
  ctx.strokeStyle = 'rgba(62,232,255,.55)'; ctx.lineWidth = 1.2;
  for (const id of afin.comunes) {
    const p = porId.get(id); if (!p) continue;
    const [x, y] = aPantalla(p.x, p.y);
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + (x - mx) * crec, my + (y - my) * crec); ctx.stroke();
  }
  // aros
  const giro = (ahora / 60) % 20;
  for (const id of afin.colab) {
    const p = porId.get(id); if (!p) continue;
    const [x, y] = aPantalla(p.x, p.y);
    ctx.setLineDash([3, 4]); ctx.lineDashOffset = -giro;
    ctx.strokeStyle = MAGENTA; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, radio(p) + 5, 0, 6.2832); ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const id of afin.comunes) {
    const p = porId.get(id); if (!p) continue;
    const [x, y] = aPantalla(p.x, p.y);
    ctx.strokeStyle = CIAN; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, radio(p) + 6, 0, 6.2832); ctx.stroke();
  }
  // medidor del porcentaje
  const R = 30;
  ctx.fillStyle = 'rgba(10,12,22,.92)'; ctx.beginPath(); ctx.arc(mx, my, R + 6, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = 'rgba(62,232,255,.18)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(mx, my, R, 0, 6.2832); ctx.stroke();
  ctx.strokeStyle = CIAN; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(mx, my, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.04, 6.2832 * afin.pct / 100 * crec)); ctx.stroke();
  ctx.lineCap = 'butt';
  etiqueta(mx, my + 5, (afin.pct * crec).toFixed(1) + '%', '#fff', 14, 800, true);
  etiqueta(mx, my + R + 22, `Tú ∩ ${afin.nombre} · Jaccard ${afin.inter}/${afin.union}`, CIAN, 11.5, 700, true);
}

// ----- Etiquetas con nivel de detalle -----
// Se colocan por prioridad (seleccion > islas > conexiones > tuyas > recomendadas > mas votadas)
// y una etiqueta NO se dibuja si choca con otra ya puesta. El cupo crece con el zoom:
// de lejos pocas, de cerca todas las que quepan sin encimarse.
const anchos = new Map();
function anchoTexto(texto, fuente) {
  const k = fuente + '|' + texto;
  let w = anchos.get(k);
  if (w === undefined) { ctx.font = fuente; w = ctx.measureText(texto).width; anchos.set(k, w); }
  return w;
}
function dibujarEtiquetas(ahora, entrando, verCapa, visible, idsSel) {
  const ocupado = [];
  const libre = (x, y, w, h) => ocupado.every((b) => x >= b[0] + b[2] || x + w <= b[0] || y >= b[1] + b[3] || y + h <= b[1]);
  function poner(x, y, texto, color, tam, peso, centrado, alfa, opciones = {}) {
    const fuente = `${peso} ${tam}px system-ui, "Segoe UI", sans-serif`;
    const w = anchoTexto(texto, fuente);
    const caja = [(centrado ? x - w / 2 : x) - 3, y - tam, w + 6, tam + 5];
    if (caja[0] > W || caja[0] + caja[2] < 0 || caja[1] > H || caja[1] + caja[3] < 0) return false;
    if (!opciones.forzar && !libre(...caja)) return false;
    if (opciones.reservar !== false) ocupado.push(caja);
    ctx.globalAlpha = alfa; etiqueta(x, y, texto, color, tam, peso, centrado); ctx.globalAlpha = 1;
    return true;
  }

  if (seleccion) { const [x, y] = aPantalla(seleccion.x, seleccion.y); poner(x + 14, y + 5, seleccion.t, '#fff', 14, 800, false, 1, { forzar: true }); }
  if (!verEtiquetas) return;

  // islas: se desvanecen al acercarse
  const alfaIsla = limitar((3 - cam.z) / 1.2) * limitar((ahora - t0 - DURACION * 0.6) / 600);
  if (alfaIsla > 0.02) for (const g of G) {
    if (g.n < 8 && cam.z < 1.5) continue;            // generos pequenos: solo de cerca
    const [x, y] = aPantalla(g.x, g.y);
    poner(x, y, g.nombre, '#fff', 13 + Math.min(6, g.n / 25), 800, true, alfaIsla, { reservar: alfaIsla > 0.4 });
  }
  if (entrando) return;

  // vista de afinidad: titulos de las comunes (cian) y de las colaborativas (magenta)
  if (afin) {
    for (const id of afin.comunes) { const q = porId.get(id); if (q) { const [x, y] = aPantalla(q.x, q.y); poner(x + 10, y + 4, q.t, CIAN, 12, 700, false, 1); } }
    for (const id of afin.colab) { const q = porId.get(id); if (q) { const [x, y] = aPantalla(q.x, q.y); poner(x + 9, y + 4, q.t, '#ff9ae9', 11.5, 600, false, 0.95); } }
  }

  // titulos de las conexiones de la seleccion
  for (const s of aristasSel) {
    const q = porId.get(s.id); if (!q) continue;
    const [x, y] = aPantalla(q.x, q.y);
    poner(x + 8, y + 4, q.t, '#fff', 11.5, 600, false, 0.95);
  }

  // el resto, con cupo segun el zoom
  if (cam.z < 1.3) return;
  const alfa = limitar((cam.z - 1.3) / 0.35);
  const cupo = Math.min(260, Math.round(8 * Math.pow(cam.z / 1.3, 2.2)));
  const posRec = new Map(capa.recomendadas.map((r, k) => [r.id, k]));
  let n = 0;
  for (const i of orden) {
    if (n >= cupo) break;
    const p = P[i];
    if (!visible(i) || p === seleccion || idsSel.has(p.id)) continue;
    const [x, y] = aPantalla(p.x, p.y);
    if (x < -10 || y < -10 || x > W || y > H) continue;
    const mia = verCapa && capa.calificadas.has(p.id), k = verCapa ? posRec.get(p.id) : undefined;
    let texto = p.t, color = seleccion ? 'rgba(225,228,242,.45)' : 'rgba(225,228,242,.8)', peso = 500;
    if (mia) { color = '#ffe39a'; peso = 600; }
    else if (k !== undefined && k < 3) { texto = `#${k + 1} ${p.t}`; color = '#ffc93c'; peso = 700; }
    if (poner(x + 7, y + 4, texto, color, 11, peso, false, alfa)) n++;
  }
}

function etiqueta(x, y, texto, color, tam, peso, centrado) {
  ctx.font = `${peso} ${tam}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = centrado ? 'center' : 'left';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(4,4,10,.85)';
  ctx.strokeText(texto, x, y);
  ctx.fillStyle = color; ctx.fillText(texto, x, y);
}

// Orden de importancia para las etiquetas (se recalcula al cambiar tus datos)
function recalcularOrden() {
  const peso = (p) => (capa.calificadas.has(p.id) ? 1e6 : 0) + (capa.recomendadas.some((r) => r.id === p.id) ? 5e5 : 0) + p.v * 10 + p.r;
  orden = P.map((_, i) => i).sort((a, b) => peso(P[b]) - peso(P[a]));
}

function bucle(ahora) {
  if (vuelo) {
    const t = Math.min(1, (ahora - vuelo.inicio) / vuelo.dur), e = 1 - Math.pow(1 - t, 3);
    cam.x = vuelo.de.x + (vuelo.a.x - vuelo.de.x) * e;
    cam.y = vuelo.de.y + (vuelo.a.y - vuelo.de.y) * e;
    cam.z = vuelo.de.z * Math.pow(vuelo.a.z / vuelo.de.z, e);
    if (t >= 1) vuelo = null;
  }
  dibujar(ahora);
  requestAnimationFrame(bucle);
}
function volarA(x, y, z) { vuelo = { inicio: performance.now(), dur: 900, de: { ...cam }, a: { x, y, z: Math.max(0.6, Math.min(12, z)) } }; }

// ===================== INTERACCION =====================
function masCercano(sx, sy) {
  let mejor = null, d2 = 14 * 14;
  for (let i = 0; i < P.length; i++) {
    const [x, y] = aPantalla(P[i].x, P[i].y);
    let d = (x - sx) ** 2 + (y - sy) ** 2;
    if (resaltado && !resaltado.has(P[i].id)) d *= 4;   // las resaltadas se eligen primero
    if (d < d2) { d2 = d; mejor = P[i]; }
  }
  return mejor;
}
let arrastre = null;
cv.addEventListener('pointerdown', (e) => { arrastre = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, movido: false }; cv.setPointerCapture(e.pointerId); vuelo = null; });
cv.addEventListener('pointermove', (e) => {
  if (arrastre) {
    const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { arrastre.movido = true; cv.classList.add('arrastrando'); }
    cam.x = arrastre.cx - dx / (escalaBase() * cam.z); cam.y = arrastre.cy - dy / (escalaBase() * cam.z);
    $('tooltip').style.display = 'none';
    return;
  }
  const h = masCercano(e.clientX, e.clientY);
  cv.classList.toggle('sobre', !!h);
  const tt = $('tooltip');
  if (h) {
    const mia = capa.calificadas.get(h.id);
    tt.innerHTML = `<strong>${escaparHtml(h.t)}</strong><span>${h.a} · ${escaparHtml(h.genero)} · ${h.v ? '★ ' + h.r.toFixed(1) + ' (' + h.v + ')' : 'sin votos'}${mia ? ' · tú: ' + '★'.repeat(mia) : ''}</span>`;
    tt.style.display = 'block';
    tt.style.left = Math.min(e.clientX + 16, W - 270) + 'px'; tt.style.top = (e.clientY + 14) + 'px';
  } else tt.style.display = 'none';
});
cv.addEventListener('pointerleave', () => { $('tooltip').style.display = 'none'; });
cv.addEventListener('pointerup', (e) => {
  cv.classList.remove('arrastrando');
  if (arrastre && !arrastre.movido) {
    const p = masCercano(e.clientX, e.clientY);
    if (p) seleccionar(p);
    else if (seleccion) cerrarSeleccion();
    else if (resaltado && !afin) quitarFiltro();   // clic en el vacio: quita el filtro (la afinidad solo con Esc o ✕)
  }
  arrastre = null;
});
cv.addEventListener('wheel', (e) => {
  e.preventDefault(); vuelo = null;
  const [mx, my] = aMundo(e.clientX, e.clientY);
  cam.z = Math.max(0.5, Math.min(14, cam.z * Math.exp(-e.deltaY * 0.0015)));
  const [nx, ny] = aMundo(e.clientX, e.clientY);
  cam.x += mx - nx; cam.y += my - ny;
}, { passive: false });
cv.addEventListener('dblclick', (e) => { const [x, y] = aMundo(e.clientX, e.clientY); volarA(x, y, cam.z * 2.2); });

// La ficha siempre empieza debajo de la barra de comandos (la barra crece con tokens/salida)
function acomodarPaneles() {
  const b = $('barra').getBoundingClientRect(), f = $('ficha');
  const arriba = b.bottom + 12;
  f.style.top = arriba + 'px';
  f.style.maxHeight = Math.max(170, innerHeight - arriba - 56) + 'px';
}
new ResizeObserver(acomodarPaneles).observe($('barra'));

// ===================== SELECCION: FICHA + CONEXIONES =====================
// Hacer clic en una pelicula solo MUESTRA informacion (ficha, y si ya la calificaste, sus conexiones).
// Toda ACCION se hace escribiendo el comando en la barra: la ficha muestra cual escribir.
//   calificar id N <1-5>  -> califica (y la ficha se actualiza)
//   explicar id N         -> llena "por que te la recomendaria" con los 4 componentes de Piero
const cmd = (t) => `<code class="cmd-previa">${escaparHtml(t)}</code>`;

async function seleccionar(p, op = {}) {
  const volar = op.volar !== false;
  if (seleccion !== p) aristasSel = [];
  seleccion = p;
  document.body.classList.add('con-ficha');
  $('generos').classList.remove('abierto');
  if (volar) {
    const z = Math.max(cam.z, 2.6);
    const libre = W > 900 ? ((392 + (W - 332)) / 2 - W / 2) : 0;   // centro del hueco entre paneles
    volarA(p.x - libre / (escalaBase() * z), p.y, z);
  }
  const mia = capa.calificadas.get(p.id) || 0;
  if (!mia) { aristasSel = []; $('parecidas').style.display = 'none'; }   // sin calificar: sin aristas
  const ficha = $('ficha');
  ficha.style.display = 'block';
  ficha.classList.toggle('descubre', !!op.descubre);
  if (op.descubre && !mia) {
    // Tarjeta de Descubre: la siguiente de la cola de Imanol (Top-N de Piero), una a la vez
    ficha.innerHTML = `<button class="cerrar" aria-label="Cerrar" onclick="cerrarSeleccion()">✕</button>
      <span class="etiqueta-descubre">DESCUBRE</span>
      ${posterHtml({ titulo: p.t, genero: p.genero, anio: p.a })}
      <div class="cuerpo"><h2>${escaparHtml(p.t)}</h2>
        <div class="meta">${p.a} · ID ${p.id} · ${p.v ? '★ ' + p.r.toFixed(2) + ' de ' + p.v + ' votos' : 'Nadie la calificó aún'}</div>
        <div class="seccion"><h3>¿La viste?</h3>${cmd(`calificar id ${p.id} <1-5>`)}
          <p class="nota" style="margin-top:6px">¿No te interesa? Pasa a la siguiente (quedan ${op.quedan ?? 0} en la cola):</p>${cmd('siguiente')}</div>
        <div class="seccion"><h3>¿Por qué está en tu cola?</h3><div id="zonaExp" style="color:var(--suave)">Calculando…</div></div>
      </div>`;
    acomodarPaneles();
    try {
      const texto = (await API.explicar(p.id, true)).texto;   // explicar() de Piero, igual que "explicar id N"
      if (seleccion === p) $('zonaExp').innerHTML = barrasExplicacion(texto);
    } catch { if (seleccion === p) $('zonaExp').textContent = 'No hay conexión con el motor.'; }
    return;
  }
  ficha.innerHTML = `<button class="cerrar" aria-label="Cerrar" onclick="cerrarSeleccion()">✕</button>
    ${posterHtml({ titulo: p.t, genero: p.genero, anio: p.a })}
    <div class="cuerpo"><h2>${escaparHtml(p.t)}</h2>
      <div class="meta">${p.a} · ID ${p.id} · ${p.v ? '★ ' + p.r.toFixed(2) + ' de ' + p.v + ' votos' : 'Nadie la calificó aún'}</div>
      <div class="chips"><span style="border-color:${p.color}">${escaparHtml(p.genero)}</span></div>
      <div class="seccion"><h3>${mia ? 'Tu calificación' : 'Califícala'}</h3>
        ${mia ? `<div class="estrellas-fijas">${estrellasTexto(mia)}</div>` : ''}
        <p class="nota" style="margin-top:4px">${mia ? 'Para cambiarla escribe en la barra:' : 'Escribe en la barra:'}</p>
        ${cmd(`calificar id ${p.id} <1-5>`)}
        ${mia ? '' : '<p class="nota">Si le das 4★ o 5★, las recomendaciones que vengan de ella se unirán con líneas punteadas.</p>'}</div>
      <div class="seccion"><h3>${mia ? 'Sus conexiones' : '¿Por qué te la recomendaría?'}</h3><div id="zonaExp" style="color:var(--suave)">${mia ? 'Buscando lo que te recomendaríamos por ella…' : `Escribe ${cmd(`explicar id ${p.id}`)}`}</div></div>
    </div>`;
  acomodarPaneles();

  if (!mia) {
    $('parecidas').style.display = 'none';
    // La explicacion solo aparece si vino del comando "explicar id N"
    if (op.explicacion) $('zonaExp').innerHTML = barrasExplicacion(op.explicacion) + `<p class="nota">Resultado de ${cmd(`explicar id ${p.id}`)}</p>`;
    return;
  }
  try {
    // Sus conexiones son EXACTAMENTE las lineas punteadas que salen de ella:
    // las recomendaciones de tu Top-N cuya favorita mas parecida es esta pelicula.
    aristasSel = capa.recomendadas.map((r, k) => ({ r, k })).filter((x) => x.r.porque === p.id).map(({ r, k }) => {
      const q = porId.get(r.id);
      return { id: r.id, titulo: q.t, genero: q.genero, anio: q.a, sim: r.sim, puesto: k + 1 };
    });
    selT = performance.now();
    pintarConexiones(p, mia);
  } catch { if (seleccion === p) $('zonaExp').textContent = 'No hay conexión con el motor.'; }
}

function pintarConexiones(p, mia) {
  const n = capa.recomendadas.length;
  $('tituloParecidas').textContent = 'Te las recomiendo porque te gustó';
  $('zonaExp').innerHTML = mia < 4
    ? `Le diste ${mia}★. Solo las de 4★ o más cuentan como “te gustó”, por eso no salen líneas de ella.`
    : aristasSel.length
      ? `De tus ${n} recomendaciones actuales, ${aristasSel.length} vienen de esta película (las líneas punteadas resaltadas y la lista a la derecha).`
      : `Ninguna de tus ${n} recomendaciones actuales viene de esta: cada una se parece más a otra de tus favoritas. Prueba <code>recomendar top ${Math.min(50, n + 10)}</code>.`;
  const lista = $('listaParecidas');
  lista.innerHTML = aristasSel.map((s) => `<li><button data-id="${s.id}"><span class="punto-g" style="background:${NEON[s.genero] || '#888'}"></span>
    <span>#${s.puesto} ${escaparHtml(s.titulo)}<span class="sim" style="width:${Math.round(s.sim * 100)}%;background:${NEON[s.genero] || '#888'}"></span></span><small>${s.anio}</small></button></li>`).join('');
  $('parecidas').querySelectorAll('li button').forEach((b) => { b.onclick = () => seleccionar(porId.get(+b.dataset.id)); });
  const hayTabla = $('resultados').classList.contains('abierto');   // la tabla de resultados ocupa ese lugar
  $('parecidas').style.display = !hayTabla && aristasSel.length ? 'block' : 'none';
}

function cerrarSeleccion() {
  seleccion = null; aristasSel = [];
  document.body.classList.remove('con-ficha');
  $('ficha').style.display = 'none'; $('parecidas').style.display = 'none';
}

// Votos, rating y tu capa cambian al calificar: se actualizan sin mover el mapa
async function refrescarDatosPersonales() {
  const [pel, c] = await Promise.all([API.peliculas(), API.get('capa', { n: capaN, genero: capaGenero })]);
  for (const x of pel) { const p = porId.get(x.id); if (p) { p.v = x.votos; p.r = x.rating; } }
  capa.calificadas = new Map(c.calificadas.map((x) => [x.id, x.e]));
  capa.recomendadas = c.recomendadas;
  recalcularOrden(); pintarLeyenda();
}

// ===================== BARRA: ANALIZADOR LEXICO EN VIVO =====================
const CLASE_TOKEN = { ENTERO: 'num', CADENA: 'cad', PUNTOS: 'sim', DESCONOCIDO: 'err',
  ID: 'aux', GENERO: 'aux', ANIO: 'aux', TOP: 'aux', USUARIO: 'aux', ON: 'aux', OFF: 'aux' };
let ultimoAnalisis = null, sugeridas = [], idxSug = -1, esperaTok, tecleo = 0;

$('q').addEventListener('input', () => {
  tecleo++;                                   // el usuario escribe: se cancela cualquier comando automatico
  $('salida').style.display = 'none';
  // escribir NO borra la vista actual (afinidad, filtro): la reemplaza el siguiente comando
  clearTimeout(esperaTok); esperaTok = setTimeout(analizar, 90);
});
async function analizar() {
  const linea = $('q').value;
  if (!linea.trim()) { $('tokens').innerHTML = ''; $('estadoLexer').textContent = ''; $('sugerencias').innerHTML = ''; sugeridas = []; ultimoAnalisis = null; return; }
  let a;
  try { a = await API.get('tokens', { linea }); } catch { return; }
  if ($('q').value !== linea) return;         // llego tarde: el texto ya cambio
  ultimoAnalisis = a;
  const colError = a.error ? +((a.error.match(/columna (\d+)/) || [])[1] || 0) : 0;
  $('tokens').innerHTML = a.esComando ? a.tokens.map((t) =>
    `<span class="tok ${t.tipo === 'DESCONOCIDO' || (colError && t.columna === colError) ? 'err' : CLASE_TOKEN[t.tipo] || 'cmd'}"><b>${t.tipo}</b>${escaparHtml(t.lexema)}</span>`).join('') : '';
  const est = $('estadoLexer');
  if (a.esComando) {
    est.className = a.valido ? 'ok' : 'error';
    est.textContent = a.valido ? `✓ Comando válido (${a.comando}) · Enter para ejecutar` : '✕ ' + a.error;
    sugeridas = []; $('sugerencias').innerHTML = '';
  } else {
    est.className = ''; est.textContent = '';
    const t = linea.trim().toLowerCase();
    sugeridas = P.filter((p) => p.t.toLowerCase().includes(t)).sort((x, y) => x.t.toLowerCase().indexOf(t) - y.t.toLowerCase().indexOf(t) || y.v - x.v).slice(0, 8);
    idxSug = sugeridas.length ? 0 : -1;
    pintarSugerencias();
    if (!sugeridas.length) est.textContent = 'Sin coincidencias. También puedes escribir un comando (ayuda).';
  }
}
function pintarSugerencias() {
  $('sugerencias').innerHTML = sugeridas.map((p, i) => `<li><button class="${i === idxSug ? 'activa' : ''}" data-id="${p.id}"><span class="punto-g" style="background:${p.color}"></span>${escaparHtml(p.t)}<small>${p.a}</small></button></li>`).join('');
  $('sugerencias').querySelectorAll('button').forEach((b) => { b.onclick = () => elegirSugerencia(porId.get(+b.dataset.id)); });
}
function elegirSugerencia(p) { sugeridas = []; $('sugerencias').innerHTML = ''; quitarFiltro(); seleccionar(p); }

$('q').addEventListener('keydown', async (e) => {
  if (e.key === 'ArrowDown' && sugeridas.length) { idxSug = (idxSug + 1) % sugeridas.length; pintarSugerencias(); e.preventDefault(); }
  if (e.key === 'ArrowUp' && sugeridas.length) { idxSug = (idxSug - 1 + sugeridas.length) % sugeridas.length; pintarSugerencias(); e.preventDefault(); }
  if (e.key === 'Escape') { limpiar(); $('q').blur(); }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  clearTimeout(esperaTok); await analizar();
  const a = ultimoAnalisis;
  if (!a) return;
  if (!a.esComando) { if (sugeridas[idxSug]) elegirSugerencia(sugeridas[idxSug]); return; }
  if (!a.valido) return;
  ejecutarComando($('q').value, a.comando);
});

// Ejecuta el comando que ESCRIBIO el usuario (lexer -> parser -> modulo) y refleja el resultado
// en el mapa. Es el unico camino para hacer acciones: no hay botones que ejecuten comandos.
async function ejecutarComando(linea, tipo) {
  let r;
  try { r = await API.comando(linea); } catch { toast('No hay conexión con el motor.'); return null; }
  const s = $('salida'); s.style.display = 'block'; s.textContent = r.texto; s.scrollTop = 0;
  const ok = !r.texto.startsWith('ERROR');
  const idDe = () => +((linea.match(/id\s+(\d+)/i) || [])[1] || 0);
  if (['CALIFICAR', 'DESHACER', 'CAMBIAR_USUARIO'].includes(tipo)) {
    await refrescarDatosPersonales();
    if (tipo === 'CAMBIAR_USUARIO') { afin = null; colaDescubre = []; quitarFiltro(); cerrarResultados(); await prepararComunidad(); await alCambiarUsuario(); }
    else if (tipo === 'CALIFICAR' && ok && porId.has(idDe())) {
      toast(r.texto.split('\n')[0] + ' · para revertir escribe: deshacer');
      seleccionar(porId.get(idDe()), { volar: seleccion !== porId.get(idDe()) });   // muestra sus conexiones
    } else if (seleccion) seleccionar(seleccion, { volar: false });
    return r;
  }
  // explicar id N: abre la ficha con los 4 componentes del puntaje (Piero)
  if (tipo === 'EXPLICAR' && ok && porId.has(idDe())) {
    quitarFiltro();
    seleccionar(porId.get(idDe()), { explicacion: r.texto });
    return r;
  }
  // afinidad usuario N: se separan las dos listas del texto (en comun / colaborativas) para
  // dibujarlas distinto; aunque haya una sola pelicula, se ilumina (no se abre como ficha).
  if (tipo === 'AFINIDAD') { cerrarResultados(); mostrarAfinidad(r.texto, linea); return r; }
  // comparar id|anio|genero: los tiempos del texto se dibujan como barras
  if (tipo.startsWith('COMPARAR') && ok) { mostrarComparacion(r.texto); return r; }
  // descubrir carga la cola (Imanol); siguiente saca la proxima como tarjeta de Descubre
  if (tipo === 'DESCUBRIR' && ok) {
    // la cola en orden: se iluminan en el mapa y salen en la tabla; luego "siguiente" las muestra una a una
    colaDescubre = [...r.texto.matchAll(/\[ID (\d+)\]/g)].map((m) => +m[1]).filter((id) => porId.has(id));
    cerrarSeleccion(); quitarFiltro();
    if (colaDescubre.length) {
      resaltado = new Set(colaDescubre); actualizarCuenta(); encuadrar(colaDescubre.map((id) => porId.get(id)));
      mostrarTabla('Cola de Descubre (en orden)', colaDescubre);
    }
    toast('Cola lista · escribe: siguiente');
    return r;
  }
  if (tipo === 'SIGUIENTE') {
    // Modo Descubre: la actual se abre como tarjeta y la cola que queda sigue iluminada y en la tabla
    const m = r.texto.match(/\[ID (\d+)\]/);
    const quedan = +((r.texto.match(/Quedan (\d+)/) || [])[1] || 0);
    if (m && porId.has(+m[1])) {
      const actual = +m[1];
      const k = colaDescubre.indexOf(actual);
      colaDescubre = k >= 0 ? colaDescubre.slice(k + 1) : colaDescubre;
      quitarFiltro();
      resaltado = new Set([actual, ...colaDescubre]); actualizarCuenta();
      if (colaDescubre.length) mostrarTabla('Siguen en la cola de Descubre', colaDescubre);
      else cerrarResultados();
      seleccionar(porId.get(actual), { descubre: true, quedan });
    } else { colaDescubre = []; quitarFiltro(); cerrarResultados(); }   // cola vacia
    return r;
  }
  // recomendar top N [genero "X"]: no se oscurece el mapa; cambia cuantas recomendadas parpadean
  if (tipo === 'RECOMENDAR' && ok) {
    capaN = +((linea.match(/top\s+(\d+)/i) || [])[1] || 12);
    capaGenero = (linea.match(/genero\s+"([^"]*)"/i) || [])[1] || '';
    await refrescarDatosPersonales();
    cerrarSeleccion(); quitarFiltro(); $('capa').checked = true;
    const suyas = capa.recomendadas.flatMap((x) => [x.id, x.porque]).map((id) => porId.get(id)).filter(Boolean);
    if (suyas.length) encuadrar(suyas);
    mostrarTabla(`Recomendadas${capaGenero ? ' de ' + capaGenero : ''}`, capa.recomendadas.map((x) => x.id),
      new Map(capa.recomendadas.map((x) => [x.id, (+x.puntaje).toFixed(1)])), 'Puntaje');
    return r;
  }
  const ids = new Set();
  for (const l of r.texto.split('\n')) {
    if (l.startsWith('[DEV]')) continue;
    for (const m of l.matchAll(/\bID:?\s*(\d+)|\[(\d+)\]/g)) { const id = +(m[1] || m[2]); if (porId.has(id)) ids.add(id); }
  }
  if (ids.size === 1) { quitarFiltro(); seleccionar(porId.get([...ids][0])); }
  else if (ids.size > 1) {
    cerrarSeleccion(); quitarFiltro(); resaltado = ids; actualizarCuenta(); encuadrar([...ids].map((id) => porId.get(id)));
    const titulo = (r.texto.split('\n').find((l) => l.startsWith('===') || l.startsWith('---')) || linea).replace(/[=-]{3}/g, '').trim();
    mostrarTabla(titulo, [...ids]);    // tabla del catalogo con lo que devolvio el comando
  }
  return r;
}
// ===================== RESULTADOS: TABLA DEL CATALOGO Y "COMPARAR" =====================
// Solo presentan lo que respondio el motor: la tabla lista las peliculas que el comando
// devolvio (en su mismo orden) con los datos del catalogo; "comparar" dibuja en barras
// los tiempos y pasos que ya vienen en el texto del comando.
let tabla = null;   // { filas: [{id,t,genero,a,r,v,extra}], col, asc, extraNombre }
let colaDescubre = [];   // lo que queda de la cola de "descubrir", en orden (para el modo Descubre)
function abrirResultados(titulo, html) {
  $('resTitulo').textContent = titulo;
  $('resCuerpo').innerHTML = html;
  $('resultados').classList.add('abierto');
  $('parecidas').style.display = 'none';
}
function cerrarResultados() {
  $('resultados').classList.remove('abierto'); tabla = null;
  if (seleccion && capa.calificadas.get(seleccion.id)) pintarConexiones(seleccion, capa.calificadas.get(seleccion.id));
}
function mostrarTabla(titulo, ids, extra, extraNombre) {
  const filas = ids.map((id, k) => { const p = porId.get(id); return p && { id, t: p.t, genero: p.genero, a: p.a, r: p.r, v: p.v, orden: k, extra: extra ? extra.get(id) : undefined }; }).filter(Boolean);
  tabla = { filas, col: 'orden', asc: true, extraNombre };
  abrirResultados(`${titulo} · ${filas.length}`, '');
  pintarTabla();
}
function pintarTabla() {
  // ★ prom. = promedio de TODOS los usuarios (catalogo de Aaron); Tú = lo que le diste tu (perfil de Imanol)
  tabla.filas.forEach((p) => { p.mia = capa.calificadas.get(p.id) || 0; });
  const cols = [['id', 'ID', 1], ['t', 'Título'], ['genero', 'Género'], ['a', 'Año', 1], ['r', '★ prom.', 1], ['v', 'Votos', 1], ['mia', 'Tú', 1]];
  if (tabla.extraNombre) cols.push(['extra', tabla.extraNombre, 1]);
  const f = tabla.filas.slice().sort((x, y) => {
    const a = x[tabla.col], b = y[tabla.col];
    const c = typeof a === 'string' ? a.localeCompare(b) : a - b;
    return tabla.asc ? c : -c;
  });
  $('resCuerpo').innerHTML = `<table><thead><tr>${cols.map(([k, n]) => `<th data-col="${k}">${n}${tabla.col === k ? (tabla.asc ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>` +
    f.map((p) => `<tr data-id="${p.id}"><td class="num">${p.id}</td><td>${escaparHtml(p.t)}</td><td><span class="punto-g" style="display:inline-block;background:${NEON[p.genero] || '#888'}"></span> ${escaparHtml(p.genero)}</td><td class="num">${p.a}</td><td class="num">${p.v ? p.r.toFixed(1) : '—'}</td><td class="num">${p.v}</td><td class="num" style="color:var(--oro)">${p.mia ? p.mia + '★' : '—'}</td>${tabla.extraNombre ? `<td class="num">${p.extra ?? ''}</td>` : ''}</tr>`).join('') + '</tbody></table>' +
    '<p class="nota">★ prom. = promedio de todos los usuarios · Tú = tu calificación. Clic en una columna para ordenar; clic en una fila para ver la película.</p>';
  $('resCuerpo').querySelectorAll('th').forEach((th) => { th.onclick = () => { const c = th.dataset.col; tabla.asc = tabla.col === c ? !tabla.asc : true; tabla.col = c; pintarTabla(); }; });
  $('resCuerpo').querySelectorAll('tbody tr').forEach((tr) => { tr.onclick = () => seleccionar(porId.get(+tr.dataset.id)); });
}
// Lineas de "comparar":  "  Tabla Hash   O(1) prom. :   0.010 us | 1 sondeos"
function mostrarComparacion(texto) {
  const lineas = texto.split('\n');
  const titulo = (lineas[0] || 'Comparar').replace(/=+/g, '').trim();
  const filas = [];
  for (const l of lineas) {
    const m = l.match(/^\s{2}(\S.*?)\s{2,}(O\([^)]*\)[^:]*?)\s*:\s*([\d.]+)\s*us\s*\|\s*(.+)$/);
    if (m) filas.push({ nombre: m[1].trim(), o: m[2].trim(), us: +m[3], pasos: m[4].trim() });
  }
  if (!filas.length) return;
  const max = Math.max(...filas.map((f) => f.us), 1e-9), min = Math.min(...filas.map((f) => f.us));
  const color = (f) => (f.us === min ? '#2ee6b6' : f.us === max ? '#ff6b4a' : '#8fb5ff');
  abrirResultados('Comparar estructuras', `<p class="nota" style="margin:0 0 4px">${escaparHtml(titulo)}</p>` + filas.map((f) => `<div class="cmp-fila">
      <div class="cmp-txt"><span><strong>${escaparHtml(f.nombre)}</strong> <small>${escaparHtml(f.o)}</small></span><span>${f.us.toFixed(3)} µs</span></div>
      <div class="cmp-barra" style="width:${Math.max(2, Math.round(f.us / max * 100))}%;background:${color(f)}"></div>
      <small>${escaparHtml(f.pasos)}</small></div>`).join('') +
    '<p class="nota">Barra = tiempo promedio por búsqueda (más corta es mejor). Los pasos no dependen de la PC: son los que explican la complejidad.</p>');
}

function mostrarAfinidad(texto, linea) {
  const cab = texto.match(/Afinidad social con (.+?): ([\d.]+)% \(Jaccard: (\d+)\/(\d+)\)/);
  if (!cab) { afin = null; return; }                    // ERROR del modulo: solo se ve el texto
  const comunes = new Set(), colab = new Set();
  let destino = null;
  for (const l of texto.split('\n')) {
    if (l.startsWith('[DEV]')) continue;
    if (l.startsWith('Peliculas gustadas en comun')) { destino = comunes; continue; }
    if (l.startsWith('Recomendaciones colaborativas')) { destino = colab; continue; }
    const m = l.match(/\[(\d+)\]/);
    if (destino && m && porId.has(+m[1])) destino.add(+m[1]);
  }
  cerrarSeleccion();
  const todas = [...comunes, ...colab];
  const idOtro = +((linea.match(/usuario\s+(\d+)/i) || [])[1] || 0);
  afin = { id: idOtro, nombre: nombresUsuarios.get(idOtro) || cab[1], pct: +cab[2], inter: +cab[3], union: +cab[4],
           comunes, colab, t: performance.now() };
  const base = (comunes.size ? [...comunes] : todas).map((id) => porId.get(id));
  afin.centro = base.length ? [base.reduce((s, p) => s + p.x, 0) / base.length, base.reduce((s, p) => s + p.y, 0) / base.length] : [cam.x, cam.y];
  resaltado = todas.length ? new Set(todas) : null;
  actualizarCuenta(); pintarLeyenda();
  if (todas.length) encuadrar(todas.map((id) => porId.get(id)));
}
function encuadrar(lista) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of lista) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const z = 1.6 / Math.max(x1 - x0, y1 - y0, 0.15);
  volarA((x0 + x1) / 2, (y0 + y1) / 2, Math.min(z, 6));
}
function limpiar() {
  tecleo++;
  $('q').value = ''; $('tokens').innerHTML = ''; $('estadoLexer').textContent = ''; $('sugerencias').innerHTML = '';
  sugeridas = []; $('salida').style.display = 'none'; ultimoAnalisis = null;
}
// La ✕ de la barra solo borra lo escrito: el filtro, la cola de Descubre o la afinidad siguen
// (se quitan con "✕ quitar filtro" o Esc), asi se puede escribir el siguiente comando.
$('limpiar').onclick = () => { limpiar(); $('q').focus(); };
// Cuenta + estado de la capa. Si hay un filtro (resultado de buscar genero/anio, historial...)
// se ofrece quitarlo ahi mismo: el mapa oscurecido nunca queda "trabado".
function actualizarCuenta() {
  const c = $('cuenta');
  if (afin) {
    c.innerHTML = `<span style="color:${CIAN}">Afinidad con ${escaparHtml(afin.nombre)}: ${afin.pct}%</span> <button id="quitarFiltro" class="quitar-filtro">✕ quitar</button>`;
    $('quitarFiltro').onclick = quitarFiltro;
  } else if (resaltado) {
    c.innerHTML = `${resaltado.size} / ${P.length} películas <button id="quitarFiltro" class="quitar-filtro">✕ quitar filtro</button>`;
    $('quitarFiltro').onclick = quitarFiltro;
  } else c.textContent = `${P.length} películas · capa: top ${capaN}${capaGenero ? ' ' + capaGenero : ''}`;
}
function quitarFiltro() { const habia = afin; resaltado = null; afin = null; actualizarCuenta(); if (habia) pintarLeyenda(); }

// Generos: al hacer clic se escribe y ejecuta el comando
$('btnGeneros').onclick = () => { const g = $('generos'); g.classList.toggle('abierto'); $('btnGeneros').setAttribute('aria-expanded', g.classList.contains('abierto')); };
function pintarGeneros() {
  $('generos').innerHTML = `<p class="nota" style="width:100%;margin:0 0 2px">Para filtrar escribe: <code>buscar genero "Nombre"</code></p>` +
    [...G].sort((a, b) => b.n - a.n).map((g) => `<span class="gen"><span class="punto-g" style="background:${NEON[g.nombre] || '#888'}"></span>${g.nombre} <small style="color:var(--suave)">${g.n}</small></span>`).join('');
  // solo informa: para filtrar hay que escribir el comando que muestra cada genero
}

// ===================== USUARIO Y TECLADO =====================
// Comunidad: sirve para CONOCER a los usuarios y ver tu afinidad con ellos (clic -> se escribe
// "afinidad usuario N"). Cambiar de usuario solo se hace escribiendo "usuario N" en la barra.
async function prepararComunidad() {
  const [estado, usuarios, vecinos] = await Promise.all([API.estado(), API.usuarios(), API.vecinos().catch(() => [])]);
  const activo = estado.usuario.id;
  nombresUsuarios = new Map(usuarios.map((u) => [u.id, u.nombre]));
  $('nombreActivo').textContent = `${estado.usuario.nombre} · usuario ${activo}`;
  const sim = new Map(vecinos.map((v) => [v.id, v.similitud]));   // aristas del grafo de Oliver
  $('listaUsuarios').innerHTML = usuarios.map((u) => {
    const s = sim.get(u.id);
    return `<li class="usr${u.id === activo ? ' activo' : ''}">
      <span>${escaparHtml(u.nombre)} <code>ID ${u.id}</code></span><small>${u.id === activo ? 'tú' : s !== undefined ? 'vecino en el grafo · ≈' + Math.round(s * 100) + '%' : ''}</small>
      ${s !== undefined && u.id !== activo ? `<span class="barra-af" style="width:${Math.max(3, Math.round(s * 100))}%"></span>` : ''}</li>`;
  }).join('');
  // solo informa: el ID sirve para escribir "afinidad usuario N" o "usuario N"
}
function cerrarComunidad() { $('comunidad').classList.remove('abierto'); $('btnComunidad').setAttribute('aria-expanded', 'false'); }
$('btnComunidad').onclick = () => {
  const abierto = $('comunidad').classList.toggle('abierto');
  $('btnComunidad').setAttribute('aria-expanded', abierto);
};

// Leyenda: cambia con la vista de afinidad
function pintarLeyenda() {
  const aro = (c, extra = '') => `<svg width="26" height="16"><circle cx="13" cy="8" r="5.5" fill="none" stroke="${c}" stroke-width="2" ${extra}/><circle cx="13" cy="8" r="2" fill="#fff"/></svg>`;
  const linea = (c, dash = '', w = 2) => `<svg width="26" height="16"><path d="M2 12 Q13 0 24 6" fill="none" stroke="${c}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''}/></svg>`;
  const items = afin ? [
    [aro(CIAN), 'Les gustó a los dos (≥ 4★): intersección del Jaccard'],
    [aro(MAGENTA, 'stroke-dasharray="2 2"'), `Recomendación colaborativa: le gustó a ${escaparHtml(afin.nombre)}, tú no la viste`],
    [`<svg width="26" height="16"><circle cx="13" cy="8" r="6" fill="none" stroke="${CIAN}" stroke-width="3" stroke-dasharray="12 40"/></svg>`, 'Medidor: % de afinidad (Jaccard)'],
  ] : [
    [aro('#ffc93c'), 'Calificada por ti (brilla; aro más grueso = más ★)'],
    [aro('rgba(255,255,255,.7)'), `Recomendada para ti (Top ${capaN}, late)`],
    [`<svg width="26" height="16"><text x="0" y="12" fill="#ffc93c" font-size="11" font-weight="700">#1</text></svg>`, 'Primeras 3 recomendaciones'],
    [linea('#ffc93c', '3 3'), '“Te la recomiendo porque te gustó…”'],
  ];
  $('contLeyenda').innerHTML = '<ul>' + items.map(([s, t]) => `<li>${s}<span>${t}</span></li>`).join('') + '</ul>';
}
$('btnLeyenda').onclick = () => { const c = $('leyenda').classList.toggle('cerrada'); $('btnLeyenda').setAttribute('aria-expanded', !c); $('btnLeyenda').textContent = c ? 'Leyenda ▸' : 'Leyenda ▾'; };

// Al cambiar de usuario la camara vuela a 'su zona': lo que califico y lo que se le recomienda
async function alCambiarUsuario() {
  cerrarSeleccion();
  const suyas = [...capa.calificadas.keys(), ...capa.recomendadas.map((r) => r.id)].map((id) => porId.get(id)).filter(Boolean);
  $('capa').checked = true;
  if (suyas.length) encuadrar(suyas); else volarA(CAM_INICIAL.x, CAM_INICIAL.y, CAM_INICIAL.z);
}
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === '/') { e.preventDefault(); $('q').focus(); }
  else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (e.key.toLowerCase() === 'l') verEtiquetas = !verEtiquetas;
  else if (e.key.toLowerCase() === 'p') $('capa').checked = !$('capa').checked;
  else if (e.key === 'Escape') { cerrarComunidad(); cerrarSeleccion(); cerrarResultados(); limpiar(); quitarFiltro(); colaDescubre = []; }
});
botonApagar($('apagar'));
addEventListener('resize', redimensionar);

// ===================== INICIO =====================
(async () => {
  redimensionar();
  try {
    const m = await API.get('mapa');
    G = m.generos.map((g) => ({ ...g, n: 0 }));
    P = m.puntos.map((p) => {
      const genero = G[p.g].nombre;
      G[p.g].n++;
      const d = Math.hypot(p.x, p.y);
      return { ...p, genero, color: NEON[genero] || '#9aa', ox: (Math.random() - 0.5) * 0.02, oy: (Math.random() - 0.5) * 0.02, retraso: d * 700 + Math.random() * 250 };
    });
    porId = new Map(P.map((p) => [p.id, p]));
    console.log(m.dev);
    pintarGeneros(); actualizarCuenta();
    await prepararComunidad();
    await refrescarDatosPersonales();
    pintarLeyenda();
    $('cargando').style.opacity = '0';
    setTimeout(() => $('cargando').remove(), 600);
    t0 = performance.now();
    requestAnimationFrame(bucle);
  } catch (err) {
    console.error(err);
    $('cargando').innerHTML = '<p>No hay conexión con el motor. Ejecuta <code>motor.exe --gui</code></p>';
  }
})();
