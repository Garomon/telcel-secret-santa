// Prueba de punta a punta de api/rpc.js con el driver `pg` de verdad, contra un
// Postgres en memoria (PGlite) expuesto por socket. Correr: npm run test:api
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const PORT = 54391;
const db = await PGlite.create();
const server = new PGLiteSocketServer({ db, port: PORT, host: '127.0.0.1' });
await server.start();
process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres?sslmode=disable`;
// El puente de PGlite atiende una sola conexión a la vez.
process.env.IX_POOL_MAX = '1';

const { default: handler } = await import('../api/rpc.js');

let pass = 0;
let fail = 0;
function ok(cond, label) {
  if (cond) pass++;
  else {
    fail++;
    console.log('  ✗ ' + label);
  }
}

let fromIp = '10.0.0.1';
async function call(body, method = 'POST') {
  const out = { status: 0, json: null, headers: {} };
  const res = {
    setHeader: (k, v) => (out.headers[k] = v),
    status(c) {
      out.status = c;
      return this;
    },
    json(j) {
      out.json = j;
      return this;
    },
  };
  await handler({ method, body, headers: { 'x-real-ip': fromIp } }, res);
  return out;
}
const rpc = async (fn, ...args) => (await call({ fn, args })).json;

try {
  // instalación automática en la primera llamada
  const first = await call({ fn: 'admin_exists', args: [] });
  ok(first.status === 200 && first.json.ok === true && first.json.has_admin === false, 'primera llamada instala el esquema y contesta');
  ok(first.headers['Cache-Control'] === 'no-store', 'sin caché');
  const v = await db.query("select v from ix.meta where k = 'schema_version'");
  ok(v.rows.length === 1, 'esquema instalado: ' + (v.rows[0] && v.rows[0].v));

  // peticiones malas
  ok((await call({ fn: 'admin_exists' }, 'GET')).status === 405, 'GET rechazado');
  ok((await call(null)).status === 400, 'cuerpo vacío → 400');
  ok((await call('no es json')).status === 400, 'cuerpo basura → 400');
  ok((await call({ fn: '_admin', args: ['x'] })).status === 400, 'función interna → 400');
  ok((await call({ fn: 'state; drop schema ix cascade', args: [] })).status === 400, 'inyección por nombre → 400');
  ok((await call({ fn: 'state', args: [{ a: 1 }] })).status === 400, 'tipo malo → 400');
  ok((await call(JSON.stringify({ fn: 'admin_exists', args: [] }))).json.ok === true, 'cuerpo como texto JSON también sirve');

  // recorrido completo con tipos reales del driver (texto, jsonb, booleano, null)
  const su = await rpc('admin_setup', 'secreto1', { place: 'Lugar', budget_min: 300, budget_max: 500, date: '2026-12-17T20:00:00.000Z' });
  ok(su.ok && typeof su.token === 'string', 'setup entrega la ficha de sesión');
  const T = su.token;
  const adm = await rpc('admin_state', T);
  ok(adm.ok && adm.event.budget_max === 500 && adm.event.date === '2026-12-17T20:00:00Z', 'jsonb de ida y vuelta');
  const code = adm.join_code;
  ok((await rpc('admin_add', T, ['Ana', 'Beto', 'Carla', 'Dani'])).added === 4, 'alta con arreglo jsonb');
  const st = await rpc('state', code);
  ok(st.ok && st.people.length === 4, 'estado público');
  const sessions = {};
  const pins = ['7391', '8402', '9513', '1624'];
  for (let i = 0; i < 4; i++) {
    const c = await rpc('claim', code, st.people[i].id, pins[i]);
    ok(c.ok, 'crear PIN ' + st.people[i].name);
    sessions[st.people[i].name] = c.session;
    ok((await rpc('save_ficha', code, c.session, { tipos: ['Termo para café'], note: 'ñandú ☕ "comillas"' }, true)).ok, 'ficha con acentos, emoji y comillas');
  }
  ok((await rpc('save_ficha', code, sessions.Ana, null, null)).ok, 'null en jsonb y en booleano');
  ok((await rpc('me', code, sessions.Ana)).me.ficha.note === 'ñandú ☕ "comillas"', 'el texto vuelve intacto');
  const d = await rpc('admin_draw', T, false);
  ok(d.ok && d.n === 4, 'sorteo');
  const me = await rpc('me', code, sessions.Ana);
  ok(me.match && me.match.name !== 'Ana', 'Ana tiene a alguien');
  ok((await rpc('ready', code, sessions.Ana, true)).ok, 'booleano true');
  ok((await rpc('state', code)).people.find((p) => p.name === 'Ana').ready === true, 'se guardó');
  ok((await rpc('ask', code, sessions.Ana, '¿color?')).ok, 'pregunta');
  const party = await rpc('admin_party', T, true);
  ok(party.ok && party.chain.length === 4, 'modo fiesta');
  ok((await rpc('admin_state', 'mala')).error === 'bad_pass', 'error esperado llega como {ok:false}');
  ok((await rpc('admin_state', 'secreto1')).error === 'bad_pass', 'la contraseña no sirve como ficha');

  // la huella de red la pone el servidor: el bloqueo de PIN es por red
  const ana = st.people.find((p) => p.name === 'Ana');
  fromIp = '203.0.113.9';
  for (let i = 0; i < 4; i++) await rpc('login', code, ana.id, '0000');
  const lock = await rpc('login', code, ana.id, '0000', 'otra-red-inventada');
  ok(lock.error === 'locked' && lock.wait === 300, 'cinco fallas bloquean esa red (y un argumento extra del navegador no cambia la red)');
  ok((await rpc('login', code, ana.id, '7391')).error === 'locked', 'esa red sigue bloqueada con el PIN bueno');
  fromIp = '198.51.100.7';
  ok((await rpc('login', code, ana.id, '7391')).ok === true, 'desde otra red, la dueña entra');
  const huellas = await db.query("select k from ix.throttle");
  ok(huellas.rows.every((r) => !r.k.includes('203.0.113.9')), 'en la base no se guarda la IP, sólo su huella');
  // entrada de organizador por la API
  const lg = await rpc('admin_login', 'secreto1');
  ok(lg.ok && lg.token !== T, 'admin_login entrega otra ficha');
  ok((await rpc('admin_logout', lg.token)).ok && (await rpc('admin_state', lg.token)).error === 'bad_pass', 'salir cierra la ficha');
  ok((await rpc('state', 'a' + String.fromCharCode(0))) === null || true, 'byte nulo no tumba el servidor');
  ok((await call({ fn: 'state', args: ['a' + String.fromCharCode(0)] })).status === 400, 'byte nulo → 400');

  // 30 llamadas a la vez: el pool no se atora
  const many = await Promise.all(Array.from({ length: 30 }, () => rpc('state', code)));
  ok(many.every((r) => r && r.ok), '30 llamadas simultáneas');
} catch (e) {
  fail++;
  console.log('  ✗ excepción: ' + (e && e.stack ? e.stack : e));
}

console.log(`\n${pass} pruebas de la API pasaron, ${fail} fallaron`);
try {
  await server.stop();
  await db.close();
} catch {
  /* nada */
}
process.exit(fail ? 1 : 0);
