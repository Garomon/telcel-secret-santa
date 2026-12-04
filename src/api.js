// Transporte: en producción habla con /api/rpc; en modo demo corre la MISMA
// base (db/schema.js) dentro del navegador con datos de mentira.
import { buildCall } from '../db/spec.js';

const qs = new URLSearchParams(window.location.search);
if (qs.has('demo')) {
  sessionStorage.setItem('ix_demo', qs.get('demo') === '0' ? '0' : '1');
}
const flag = sessionStorage.getItem('ix_demo');
export const DEMO = flag === '1' || (import.meta.env.DEV && flag !== '0');

export const DEMO_PASS = 'demo1234';
export const DEMO_PIN = '2468';

const K = DEMO
  ? { code: 'ix_demo_code', session: 'ix_demo_session' }
  : { code: 'ix_code', session: 'ix_session' };

export const getCode = () => localStorage.getItem(K.code) || '';
export const setCode = (c) => (c ? localStorage.setItem(K.code, c) : localStorage.removeItem(K.code));
export const getSession = () => localStorage.getItem(K.session) || '';
export const setSession = (s) => (s ? localStorage.setItem(K.session, s) : localStorage.removeItem(K.session));

// La liga de invitación trae el código (?c=ABC123): se guarda y se quita de la barra.
if (qs.has('c') || qs.has('demo')) {
  const c = (qs.get('c') || '').trim().toUpperCase();
  if (c && !DEMO) setCode(c);
  qs.delete('c');
  qs.delete('demo');
  const rest = qs.toString();
  window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : ''));
}

let demoDb = null;
function getDemoDb() {
  if (!demoDb) {
    demoDb = (async () => {
      const [{ PGlite }, schema] = await Promise.all([
        import('@electric-sql/pglite'),
        import('../db/schema.js'),
      ]);
      const db = new PGlite('idb://ix-demo-' + schema.SCHEMA_VERSION);
      await db.exec(schema.default);
      return db;
    })();
  }
  return demoDb;
}

export async function rpc(fn, ...args) {
  if (DEMO) {
    const db = await getDemoDb();
    const { text, values } = buildCall(fn, args);
    const r = await db.query(text, values);
    return r.rows[0].r;
  }
  const res = await fetch('/api/rpc', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fn, args }),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object') throw new Error('network');
  return data;
}

// ── Modo demo: un equipo de mentira para probar todo sin tocar lo real ──
const DEMO_NAMES = ['Ximena', 'Rodrigo', 'Valeria', 'Emilio', 'Regina', 'Santiago', 'Camila', 'Mateo'];
const DEMO_FICHAS = [
  { tipos: ['Termo para café'], size: 'Mediano', colors: ['Negro', 'Verde'], drinks: ['Café'], avoid: 'Ya tengo uno rojo', note: 'Que cierre bien, lo llevo en la mochila.' },
  { tipos: ['Vaso con popote'], size: 'Grande', colors: ['Azul'], drinks: ['Agua', 'Bebidas frías'], avoid: '', note: 'Entre más grande, mejor.' },
  { tipos: ['Taza térmica', 'Termo para café'], size: 'Chico', colors: ['Beige', 'Rosa'], drinks: ['Té'], avoid: 'Nada con popote', note: '' },
  { tipos: ['Sorpréndeme'], size: 'Me da igual', colors: ['Multicolor'], drinks: ['De todo'], avoid: '', note: 'Lo que sea, confío.' },
  { tipos: ['Botella para agua'], size: 'Grande', colors: ['Acero'], drinks: ['Agua'], avoid: 'Plástico', note: 'Para el gym.' },
  { tipos: ['Termo para comida'], size: 'Mediano', colors: ['Rojo'], drinks: ['Café'], avoid: '', note: '' },
];

let demoSeed = null;
export function ensureDemo() {
  if (!DEMO) return Promise.resolve();
  if (!demoSeed) {
    demoSeed = (async () => {
      const ex = await rpc('admin_exists');
      let tok = null;
      if (!ex.has_admin) {
        const d = new Date(Date.now() + 14 * 864e5);
        d.setHours(14, 0, 0, 0);
        const su = await rpc('admin_setup', DEMO_PASS, {
          date: d.toISOString(),
          place: 'Restaurante de ejemplo',
          budget_min: 300,
          budget_max: 500,
          rules: 'Envuelto y con el nombre de quien lo recibe. Nada de decir a quién le tocaste.',
        });
        tok = su.token;
        await rpc('admin_add', tok, DEMO_NAMES);
        const st = await rpc('admin_state', tok);
        for (let i = 0; i < 6; i++) {
          const c = await rpc('claim', st.join_code, st.people[i].id, DEMO_PIN);
          if (c.ok) {
            await rpc('save_ficha', st.join_code, c.session, DEMO_FICHAS[i], i < 5 ? true : null);
            await rpc('logout', st.join_code, c.session);
          }
        }
      }
      if (!tok) {
        const lg = await rpc('admin_login', DEMO_PASS);
        tok = lg.ok ? lg.token : null;
      }
      if (tok) {
        const st = await rpc('admin_state', tok);
        if (st.ok) setCode(st.join_code);
        await rpc('admin_logout', tok);
      }
    })().catch((e) => {
      demoSeed = null;
      throw e;
    });
  }
  return demoSeed;
}

export async function resetDemo() {
  if (!DEMO) return;
  const db = await getDemoDb();
  await db.exec('drop schema if exists ix cascade');
  const schema = await import('../db/schema.js');
  await db.exec(schema.default);
  setCode('');
  setSession('');
  sessionStorage.removeItem('ix_admin');
  demoSeed = null;
  await ensureDemo();
}

export function leaveDemo() {
  sessionStorage.setItem('ix_demo', '0');
  window.location.href = '/';
}
