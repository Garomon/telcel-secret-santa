export const TZ = 'America/Mexico_City';

export const SIZES = [
  { k: 'Chico', hint: '≈ 350 ml' },
  { k: 'Mediano', hint: '≈ 500 ml' },
  { k: 'Grande', hint: '≈ 1 litro' },
  { k: 'Me da igual', hint: '' },
];

export const COLORS = [
  { k: 'Negro', c: '#15110f' },
  { k: 'Blanco', c: '#f7f4ee' },
  { k: 'Acero', c: 'linear-gradient(135deg,#e8eaee,#8f97a3)' },
  { k: 'Azul', c: '#2f6fd6' },
  { k: 'Verde', c: '#2f8f5b' },
  { k: 'Rosa', c: '#f29bb7' },
  { k: 'Lila', c: '#a98be0' },
  { k: 'Rojo', c: '#c7273a' },
  { k: 'Naranja', c: '#f08a2c' },
  { k: 'Amarillo', c: '#f4cf3f' },
  { k: 'Beige', c: '#dcc7a4' },
  { k: 'Multicolor', c: 'conic-gradient(#c7273a,#f4cf3f,#2f8f5b,#2f6fd6,#a98be0,#c7273a)' },
];

export const DRINKS = ['Café', 'Té', 'Agua', 'Bebidas frías', 'De todo'];

export function initials(name) {
  const p = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  return (Array.from(p[0])[0] + (p[1] ? Array.from(p[1])[0] : '')).toUpperCase();
}

const parts = (d, opts) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('es-MX', { timeZone: TZ, ...opts }).formatToParts(d).map((x) => [x.type, x.value]),
  );

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function fmtDay(iso) {
  if (!iso) return '';
  const p = parts(new Date(iso), { weekday: 'long', day: 'numeric', month: 'long' });
  return `${cap(p.weekday)} ${p.day} de ${p.month}`;
}

export function fmtDayShort(iso) {
  if (!iso) return '';
  const p = parts(new Date(iso), { weekday: 'long', day: 'numeric', month: 'short' });
  return `${cap(p.weekday)} ${p.day} ${p.month.replace('.', '')}.`;
}

export function fmtTime(iso) {
  if (!iso) return '';
  const p = parts(new Date(iso), { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}

export function fmtStamp(iso) {
  if (!iso) return '';
  return `${fmtDayShort(iso)} ${fmtTime(iso)}`;
}

// Días de calendario (hora de México) que faltan para la fecha.
export function daysUntil(iso, nowMs) {
  if (!iso) return null;
  const day = (ms) => {
    const p = parts(new Date(ms), { year: 'numeric', month: '2-digit', day: '2-digit' });
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
  };
  return Math.round((day(Date.parse(iso)) - day(nowMs)) / 864e5);
}

export function countdownText(iso, nowMs) {
  const d = daysUntil(iso, nowMs);
  if (d === null) return null;
  if (d > 1) return { big: String(d), small: 'días para el intercambio' };
  if (d === 1) return { big: 'Mañana', small: 'es el intercambio' };
  if (d === 0) return { big: 'Hoy', small: Date.parse(iso) > nowMs ? 'es el intercambio' : 'fue el intercambio' };
  return { big: 'Listo', small: 'el intercambio ya pasó' };
}

const money = (n) => '$' + Number(n).toLocaleString('es-MX');

export function budgetText(min, max) {
  const a = typeof min === 'number' ? min : null;
  const b = typeof max === 'number' ? max : null;
  if (a !== null && b !== null) return a === b ? `${money(a)} exactos` : `de ${money(a)} a ${money(b)}`;
  if (b !== null) return `hasta ${money(b)}`;
  if (a !== null) return `desde ${money(a)}`;
  return null;
}

const SIZE_QUERY = { Chico: '350 ml', Mediano: '500 ml', Grande: '1 litro' };

// Arma una búsqueda con lo que pidió la persona, para dar ideas a quien regala.
export function ideaQuery(ficha, cfg) {
  const f = ficha || {};
  const tipo = (f.tipos || []).find((t) => !/sorpr/i.test(t));
  const base = tipo || (cfg && cfg.theme ? cfg.theme.replace(/s$/i, '') : 'termo');
  const color = (f.colors || []).find((c) => c !== 'Multicolor');
  const bits = [base, SIZE_QUERY[f.size] || '', color || ''].filter(Boolean);
  return bits.join(' ').toLowerCase();
}

export function ideaLinks(ficha, cfg) {
  const q = ideaQuery(ficha, cfg);
  const slug = q
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return {
    q,
    amazon: 'https://www.amazon.com.mx/s?k=' + encodeURIComponent(q),
    meli: 'https://listado.mercadolibre.com.mx/' + slug,
  };
}

export function fichaEmpty(f) {
  if (!f) return true;
  return !(
    (f.tipos && f.tipos.length) ||
    (f.colors && f.colors.length) ||
    (f.drinks && f.drinks.length) ||
    f.size ||
    f.avoid ||
    f.note ||
    f.link
  );
}

const ERR = {
  bad_code: 'Ese código no es. Revisa la liga que mandaron al grupo.',
  bad_session: 'Tu sesión se cerró. Entra otra vez con tu PIN.',
  pin_format: 'El PIN son 4 números.',
  pin_weak: 'Ese PIN es muy fácil de adivinar. Elige otro.',
  taken: 'Ese nombre ya tiene PIN. Si eres tú, entra con él; si no, avísale a quien organiza.',
  unclaimed: 'Ese nombre todavía no tiene PIN.',
  bad_pin: 'PIN incorrecto.',
  locked: 'Demasiados intentos. Espera unos minutos.',
  not_found: 'No lo encontré. Recarga la página.',
  drawn: 'El sorteo ya está hecho; eso ya no se puede cambiar.',
  no_match: 'Todavía no hay sorteo.',
  empty: 'Escribe algo primero.',
  too_many: 'Ya hiciste el máximo de preguntas.',
  no_admin: 'Aún no hay organizador.',
  bad_pass: 'Contraseña incorrecta.',
  weak: 'La contraseña debe tener al menos 8 caracteres.',
  excl_limit: 'Cada persona puede estar sólo en una pareja.',
  exists: 'Ya hay organizador. Entra con su contraseña.',
  already_drawn: 'El sorteo ya estaba hecho.',
  too_few: 'Se necesitan al menos 3 personas confirmadas.',
  unconfirmed: 'Todavía hay personas sin confirmar.',
  impossible: 'Con esas parejas excluidas no sale ningún sorteo. Quita alguna.',
  not_drawn: 'Primero hay que hacer el sorteo.',
  closed: 'El modo fiesta está cerrado.',
  confirm: 'Escribe BORRAR para confirmar.',
  dup: 'Ya hay alguien con ese nombre.',
  bad_input: 'Dato inválido.',
  bad_call: 'Petición inválida.',
  no_db: 'La base de datos todavía no está conectada.',
  server: 'Algo falló del lado del servidor. Intenta de nuevo.',
  network: 'Sin conexión. Intenta de nuevo.',
};

export function errText(r) {
  const code = r && r.error ? r.error : 'network';
  if (code === 'bad_pin' && typeof r.left === 'number') {
    return `PIN incorrecto. Te ${r.left === 1 ? 'queda 1 intento' : `quedan ${r.left} intentos`}.`;
  }
  if (code === 'locked' && typeof r.wait === 'number') {
    const m = Math.max(1, Math.ceil(r.wait / 60));
    return `Demasiados intentos. Espera ${m} ${m === 1 ? 'minuto' : 'minutos'}.`;
  }
  return ERR[code] || 'No se pudo. Intenta de nuevo.';
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
