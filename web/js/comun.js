// Utilidades compartidas por la portada (index.html) y el mapa (mapa.html).
// Todas las llamadas van al motor C++ (motor.exe --gui) en este mismo origen.
// Aqui NO hay logica de estructuras de datos: solo se piden datos y se dibujan.

const API = {
  async get(ruta, params = {}) {
    const qs = new URLSearchParams(params).toString();
    const r = await fetch('/api/' + ruta + (qs ? '?' + qs : ''));
    if (!r.ok) throw new Error('El motor respondio ' + r.status);
    return r.json();
  },
  estado: () => API.get('estado'),
  peliculas: () => API.get('peliculas'),
  usuarios: () => API.get('usuarios'),
  vecinos: () => API.get('vecinos'),
  explicar: (id, completo = false) => API.get('explicar', completo ? { id, completo: 1 } : { id }),
  comando: (linea) => API.get('comando', { linea }),   // lexer -> parser -> modulo (igual que la consola)
  apagar: () => API.get('apagar'),
};

// Colores por genero para los "posters" de la ficha
const COLOR_GENERO = {
  'Accion': '#e4572e', 'Sci-Fi': '#4c7cf3', 'Drama': '#9b6b9e', 'Comedia': '#e8a317',
  'Animacion': '#1fa58c', 'Terror': '#a3243b', 'Thriller': '#3d5a80', 'Romance': '#e05a8d',
  'Fantasia': '#7b5cd6', 'Aventura': '#3a9a4f', 'Western': '#b5763a', 'Documental': '#6b7b8c',
  'Musical': '#c84fb8',
};
const colorGenero = (g) => COLOR_GENERO[g] || '#666';

function hashTexto(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function escaparHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// "Poster" generado: degradado del color del genero + forma geometrica + titulo.
// Deterministico (misma pelicula = mismo poster) y sin imagenes externas.
function posterHtml(p, clase = '') {
  const base = colorGenero(p.genero);
  const h = hashTexto(p.titulo);
  const ang = 120 + (h % 120);
  const x = 20 + (h % 60), y = 15 + ((h >> 3) % 50), r = 30 + ((h >> 5) % 40);
  const forma = h % 3;
  return `<div class="poster ${clase}" style="--c:${base};background:linear-gradient(${ang}deg, ${base} 0%, #0d0d14 85%)">
    <svg class="poster-forma" viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true">
      ${forma === 0 ? `<circle cx="${x}" cy="${y + 20}" r="${r}" fill="rgba(255,255,255,.10)"/>` :
        forma === 1 ? `<rect x="${x - 20}" y="${y}" width="${r * 1.3}" height="${r * 1.3}" transform="rotate(${h % 45} ${x} ${y})" fill="rgba(255,255,255,.08)"/>` :
        `<polygon points="${x},${y} ${x + r},${y + r * 1.6} ${x - r},${y + r * 1.6}" fill="rgba(255,255,255,.09)"/>`}
    </svg>
    <span class="poster-genero">${escaparHtml(p.genero)}</span>
    <span class="poster-titulo">${escaparHtml(p.titulo)}</span>
    <span class="poster-anio">${p.anio}</span>
  </div>`;
}

// Estrellas de solo lectura: 4 -> "★★★★☆"
function estrellasTexto(valor) {
  const llenas = Math.round(valor);
  return '★'.repeat(llenas) + '☆'.repeat(5 - llenas);
}

// Mensaje corto abajo de la pantalla
function toast(mensaje) {
  let zona = document.getElementById('zona-toast');
  if (!zona) {
    zona = document.createElement('div');
    zona.id = 'zona-toast';
    zona.setAttribute('role', 'status');
    document.body.appendChild(zona);
  }
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${escaparHtml(mensaje)}</span>`;
  zona.appendChild(t);
  setTimeout(() => t.classList.add('fuera'), 4200);
  setTimeout(() => t.remove(), 4700);
}

// "explicar id N" (Piero) devuelve texto; aqui se leen sus 4 componentes para dibujar barras.
function parsearExplicacion(texto) {
  const comp = [];
  const re = /Componente (\w+)\s*:.*?=\s*([\d.]+) pts/g;
  let m;
  while ((m = re.exec(texto))) comp.push({ nombre: m[1], pts: parseFloat(m[2]) });
  const total = (texto.match(/Puntaje total\s*:\s*([\d.]+)/) || [])[1];
  return { componentes: comp, total: total ? parseFloat(total) : null };
}

const PESOS = { genero: 45, calidad: 20, popularidad: 10, colaborativo: 25 };
const COLOR_COMP = { genero: '#4c7cf3', calidad: '#e8a317', popularidad: '#1fa58c', colaborativo: '#c84fb8' };

function barrasExplicacion(texto) {
  const e = parsearExplicacion(texto);
  if (!e.componentes.length) return `<p class="explicacion-error">${escaparHtml(texto)}</p>`;
  return `<div class="explicacion">
    ${e.componentes.map((c) => `
      <div class="exp-fila">
        <span class="exp-nombre">${c.nombre}</span>
        <span class="exp-barra"><span style="width:${(c.pts / PESOS[c.nombre]) * 100}%;background:${COLOR_COMP[c.nombre]}"></span></span>
        <span class="exp-pts">${c.pts.toFixed(1)} / ${PESOS[c.nombre]}</span>
      </div>`).join('')}
    <div class="exp-total">Puntaje total <strong>${e.total ?? '-'}</strong> / 100</div>
  </div>`;
}

function botonApagar(boton) {
  boton.addEventListener('click', async () => {
    if (!confirm('¿Apagar el motor? Se guardan los datos y la interfaz deja de responder.')) return;
    const r = await API.apagar();
    document.body.innerHTML = `<div class="apagado"><h1>Motor apagado</h1><p>${escaparHtml(r.texto)}</p></div>`;
  });
}
