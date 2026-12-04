// Pruebas de la lógica del intercambio contra un Postgres real en memoria (PGlite).
// Correr: npm test
import { PGlite } from '@electric-sql/pglite';
import SCHEMA, { SCHEMA_VERSION } from '../db/schema.js';
import { SPEC, buildCall } from '../db/spec.js';

let pass = 0;
let fail = 0;
const fails = [];
function ok(cond, label) {
  if (cond) pass++;
  else {
    fail++;
    fails.push(label);
    console.log('  ✗ ' + label);
  }
}
function eq(a, b, label) {
  ok(JSON.stringify(a) === JSON.stringify(b), `${label} (esperaba ${JSON.stringify(b)}, llegó ${JSON.stringify(a)})`);
}

let current = null;
// `net.ip` simula la red de quien llama (en producción la pone la API).
const net = { ip: 'red-a' };
async function fresh() {
  // Una base a la vez: cada PGlite reserva su propia memoria.
  if (current) await current.close();
  const db = new PGlite();
  current = db;
  await db.exec(SCHEMA);
  net.ip = 'red-a';
  const tok = { v: null };
  const rpc = async (fn, ...args) => {
    const { text, values } = buildCall(fn, args, { ip: net.ip });
    const r = await db.query(text, values);
    const out = r.rows[0].r;
    if (out && out.token) tok.v = out.token; // setup y login dejan la ficha lista
    return out;
  };
  // adm('draw', false) = admin_draw(<ficha vigente>, false)
  const adm = (fn, ...args) => rpc('admin_' + fn, tok.v, ...args);
  return { db, rpc, adm, tok };
}

const NAMES = ['Ana', 'Beto', 'Carla', 'Dani', 'Eva', 'Fer', 'Gil', 'Hugo'];
const PINS = ['7391', '8402', '9513', '1624', '2735', '3846', '4957', '5068'];

async function seeded(n = 8, { confirm = true } = {}) {
  const { db, rpc, adm, tok } = await fresh();
  eq((await rpc('admin_setup', 'secreto1', null)).ok, true, 'setup ok');
  const st = await adm('state');
  const code = st.join_code;
  await adm('add', NAMES.slice(0, n));
  const pub = await rpc('state', code);
  const people = pub.people;
  const sessions = {};
  for (let i = 0; i < n; i++) {
    const p = people.find((x) => x.name === NAMES[i]);
    const c = await rpc('claim', code, p.id, PINS[i]);
    sessions[p.name] = c.session;
    if (confirm) {
      await rpc('save_ficha', code, c.session, { tipos: ['Termo para café'], size: 'Mediano', note: 'hola' }, true);
    }
  }
  return { db, rpc, adm, tok, code, people, sessions };
}

console.log('1 · instalación');
{
  const { db, rpc } = await fresh();
  const v = await db.query("select v from ix.meta where k = 'schema_version'");
  eq(v.rows[0].v, SCHEMA_VERSION, 'versión del esquema');
  await db.exec(SCHEMA); // idempotente
  await db.exec(SCHEMA);
  const ev = await db.query('select count(*)::int as n from ix.event');
  eq(ev.rows[0].n, 1, 'un solo evento tras reinstalar');
  const ex = await rpc('admin_exists');
  eq(ex.has_admin, false, 'sin organizador al inicio');
  const code = (await db.query('select join_code from ix.event')).rows[0].join_code;
  ok(/^[A-HJKMNP-Z2-9]{6}$/.test(code), 'código de 6 caracteres sin letras confusas: ' + code);
}

console.log('2 · código de acceso');
{
  const { rpc, code } = await seeded(4);
  eq((await rpc('state', 'XXXXXX')).error, 'bad_code', 'código malo');
  eq((await rpc('state', null)).error, 'bad_code', 'código nulo');
  eq((await rpc('state', ' ' + code.toLowerCase() + ' ')).ok, true, 'código en minúsculas y con espacios');
  const st = await rpc('state', code);
  ok(!JSON.stringify(st).includes('pin_hash') && !JSON.stringify(st).includes('pin_salt') && !JSON.stringify(st).includes('7391'), 'el estado público no trae PINs ni sus huellas');
  ok(!JSON.stringify(st).includes('assigned'), 'el estado público no trae asignaciones');
  ok(!JSON.stringify(st).includes('join_code'), 'el estado público no trae el código');
  ok(!JSON.stringify(st).includes('admin_'), 'el estado público no trae datos del organizador');
}

console.log('3 · organizador');
{
  const { rpc, adm, tok } = await fresh();
  eq((await rpc('admin_state', 'x')).error, 'no_admin', 'sin organizador');
  eq((await rpc('admin_login', 'x')).error, 'no_admin', 'sin organizador no hay entrada');
  eq((await rpc('admin_setup', '1234567', null)).error, 'weak', 'contraseña de 7 es corta');
  const su = await rpc('admin_setup', 'secreto1', { date: '2026-12-17T20:00:00.000Z', place: 'Un lugar', budget_min: 300, budget_max: 500 });
  ok(su.ok && typeof su.token === 'string' && su.token.length === 64, 'setup entrega una ficha de sesión');
  eq((await rpc('admin_setup', 'otra-cosa-larga', null)).error, 'exists', 'no se puede crear dos veces');
  const st = await adm('state');
  eq(st.event.place, 'Un lugar', 'lugar guardado');
  eq(st.event.date, '2026-12-17T20:00:00Z', 'fecha normalizada a UTC');
  eq(st.event.budget_max, 500, 'presupuesto');
  ok(!JSON.stringify(st).includes('admin_hash') && !JSON.stringify(st).includes('token'), 'el panel no trae la huella de la contraseña ni fichas');
  eq((await rpc('admin_state', 'secreto1')).error, 'bad_pass', 'la contraseña ya no sirve como llave directa');
  eq((await rpc('admin_state', 'mala')).error, 'bad_pass', 'ficha inventada');
  eq((await rpc('admin_state', null)).error, 'bad_pass', 'sin ficha');
  // intentos de contraseña: 6 fallas bloquean ESA red, no a quien ya está dentro ni a otras redes
  const mine = tok.v;
  net.ip = 'red-atacante';
  const f1 = await rpc('admin_login', 'mala');
  eq([f1.error, f1.left], ['bad_pass', 5], 'falla 1, quedan 5');
  for (let i = 0; i < 4; i++) await rpc('admin_login', 'mala');
  const f6 = await rpc('admin_login', 'mala');
  eq([f6.error, f6.wait], ['locked', 120], 'sexta falla bloquea 2 minutos');
  eq((await rpc('admin_login', 'secreto1')).error, 'locked', 'esa red queda bloqueada aun con la buena');
  tok.v = mine;
  eq((await adm('state')).ok, true, 'quien ya estaba dentro sigue trabajando');
  net.ip = 'red-b';
  const l2 = await rpc('admin_login', 'secreto1');
  ok(l2.ok && l2.token !== mine, 'desde otra red sí entra (nadie deja fuera al organizador)');
  eq((await rpc('admin_logout', l2.token)).ok, true, 'salir');
  eq((await rpc('admin_state', l2.token)).error, 'bad_pass', 'la ficha cerrada ya no sirve');
  tok.v = mine;
  eq((await adm('state')).ok, true, 'la otra sesión sigue viva');
}
{
  const { db, rpc, adm, tok } = await fresh();
  await rpc('admin_setup', 'secreto1', null);
  // bloqueo creciente: 2 min, luego 8 min
  for (let i = 0; i < 6; i++) await rpc('admin_login', 'mala');
  await db.exec("update ix.throttle set locked_until = now() - interval '1 second'");
  for (let i = 0; i < 5; i++) await rpc('admin_login', 'mala');
  eq((await rpc('admin_login', 'mala')).wait, 480, 'el segundo bloqueo dura 4 veces más');
  await db.exec("update ix.throttle set locked_until = now() - interval '1 second'");
  eq((await rpc('admin_login', 'secreto1')).ok, true, 'entrar bien');
  eq((await db.query("select count(*)::int as n from ix.throttle where k like 'adm:%'")).rows[0].n, 0, 'entrar bien limpia los intentos de esa red');
  // cambio de contraseña
  const first = tok.v;
  const other = (await rpc('admin_login', 'secreto1')).token;
  tok.v = first;
  eq((await adm('pass', 'corta')).error, 'weak', 'contraseña nueva corta');
  eq((await adm('pass', 'nueva-clave')).ok, true, 'cambio de contraseña');
  eq((await adm('state')).ok, true, 'la sesión que la cambió sigue');
  eq((await rpc('admin_state', other)).error, 'bad_pass', 'las demás sesiones se cierran');
  eq((await rpc('admin_login', 'secreto1')).error, 'bad_pass', 'la vieja ya no sirve');
  eq((await rpc('admin_login', 'nueva-clave')).ok, true, 'la nueva sí');
  eq((await adm('event', { name: '  ', theme: 'Tazas', budget_min: 'abc', tipos: ['A', '', 'B'], ask_size: false, date: 'no-es-fecha' })).ok, true, 'editar evento');
  let st = await adm('state');
  eq(st.event.name, 'Intercambio MarTech 2026', 'nombre vacío conserva el anterior');
  eq(st.event.theme, 'Tazas', 'tema');
  eq(st.event.budget_min, null, 'presupuesto inválido queda vacío');
  eq(st.event.tipos, ['A', 'B'], 'tipos limpios');
  eq(st.event.ask_size, false, 'interruptor');
  eq(st.event.date, null, 'fecha inválida se ignora');
  await adm('event', { date: '99999-01-01T00:00:00Z' });
  eq((await adm('state')).event.date, null, 'un año absurdo se ignora');
  await adm('event', { date: '2026-12-17T20:00:00Z' });
  await adm('event', { date: '2200-01-01T00:00:00Z' });
  eq((await adm('state')).event.date, '2026-12-17T20:00:00Z', 'una fecha fuera de rango no pisa la buena');
  const add = await adm('add', ['  Ana   María ', 'ana maría', '', 'Beto']);
  eq(add.added, 2, 'altas sin duplicados');
  eq(add.skipped, ['ana maría'], 'duplicado reportado');
  st = await adm('state');
  eq(st.people.map((p) => p.name), ['Ana María', 'Beto'], 'nombres limpios y en orden');
  eq((await adm('rename', st.people[1].id, 'ANA MARÍA')).error, 'dup', 'renombrar a un duplicado');
  eq((await adm('rename', st.people[1].id, 'Betito')).ok, true, 'renombrar');
  eq((await adm('remove', st.people[0].id)).ok, true, 'baja');
  eq((await adm('state')).people.map((p) => p.name), ['Betito'], 'queda uno');
}

console.log('4 · PIN: crear, entrar, bloqueo');
{
  const { db, rpc, adm, code, people, sessions } = await seeded(4, { confirm: false });
  const ana = people.find((p) => p.name === 'Ana');
  eq((await rpc('claim', code, ana.id, '1111')).error, 'pin_weak', 'PIN débil 1111');
  eq((await rpc('claim', code, ana.id, '5555')).error, 'pin_weak', 'PIN de un solo dígito');
  eq((await rpc('claim', code, ana.id, '1234')).error, 'pin_weak', 'PIN débil 1234');
  eq((await rpc('claim', code, ana.id, '12a4')).error, 'pin_format', 'PIN con letra');
  eq((await rpc('claim', code, ana.id, '12345')).error, 'pin_format', 'PIN de 5');
  eq((await rpc('claim', code, ana.id, '9999')).error, 'pin_weak', 'no deja reclamar con débil aunque ya esté tomado');
  eq((await rpc('claim', code, ana.id, '4821')).error, 'taken', 'nombre ya tomado');
  eq((await rpc('claim', code, 'no-es-uuid', '4821')).error, 'not_found', 'id inválido');
  eq((await rpc('claim', 'MALO12', ana.id, '4821')).error, 'bad_code', 'sin código no hay PIN');
  const good = await rpc('login', code, ana.id, PINS[0]);
  eq(good.ok, true, 'entra con su PIN');
  ok(good.session && good.session !== sessions.Ana, 'cada entrada da una sesión nueva');
  eq((await rpc('me', code, good.session)).me.name, 'Ana', 'la sesión es de Ana');
  eq((await rpc('me', code, 'falsa')).error, 'bad_session', 'sesión falsa');
  eq((await rpc('logout', code, good.session)).ok, true, 'salir');
  eq((await rpc('me', code, good.session)).error, 'bad_session', 'la sesión cerrada ya no sirve');
  eq((await rpc('me', code, sessions.Ana)).ok, true, 'la otra sesión sigue viva');
  net.ip = 'red-curiosa';
  const r1 = await rpc('login', code, ana.id, '0000');
  eq([r1.error, r1.left], ['bad_pin', 4], 'falla 1, quedan 4');
  await rpc('login', code, ana.id, '0000');
  await rpc('login', code, ana.id, '0000');
  const r4 = await rpc('login', code, ana.id, '0000');
  eq([r4.error, r4.left], ['bad_pin', 1], 'falla 4, queda 1');
  const r5 = await rpc('login', code, ana.id, '0000');
  eq([r5.error, r5.wait], ['locked', 300], 'quinta falla bloquea 5 minutos');
  eq((await rpc('login', code, ana.id, PINS[0])).error, 'locked', 'esa red queda bloqueada aun con el bueno');
  const beto = people.find((p) => p.name === 'Beto');
  eq((await rpc('login', code, beto.id, PINS[1])).ok, true, 'el bloqueo es por persona');
  eq((await adm('state')).people.find((p) => p.name === 'Ana').locked, true, 'quien organiza ve que hay un bloqueo');
  net.ip = 'red-de-ana';
  eq((await rpc('login', code, ana.id, PINS[0])).ok, true, 'Ana entra desde su red: el curioso no la dejó fuera');
  // bloqueo creciente: 5 min, 20 min, 80 min…
  net.ip = 'red-curiosa';
  await db.exec("update ix.throttle set locked_until = now() - interval '1 second'");
  for (let i = 0; i < 4; i++) await rpc('login', code, ana.id, '0000');
  eq((await rpc('login', code, ana.id, '0000')).wait, 1200, 'segundo bloqueo: 20 minutos');
  await db.exec("update ix.throttle set locked_until = now() - interval '1 second'");
  for (let i = 0; i < 4; i++) await rpc('login', code, ana.id, '0000');
  eq((await rpc('login', code, ana.id, '0000')).wait, 4800, 'tercer bloqueo: 80 minutos');
  await db.exec("update ix.throttle set lockouts = 9, locked_until = now() - interval '1 second'");
  for (let i = 0; i < 4; i++) await rpc('login', code, ana.id, '0000');
  eq((await rpc('login', code, ana.id, '0000')).wait, 86400, 'tope: 24 horas');
  net.ip = 'red-a';
  // liberar un nombre
  eq((await adm('unclaim', ana.id, false)).ok, true, 'liberar nombre');
  eq((await rpc('state', code)).people.find((p) => p.name === 'Ana').pin_reset_at, null, 'liberar antes del sorteo no deja huella (no hay nada que ver)');
  eq((await rpc('me', code, sessions.Ana)).error, 'bad_session', 'liberar cierra sus sesiones');
  eq((await rpc('login', code, ana.id, PINS[0])).error, 'unclaimed', 'sin PIN tras liberar');
  eq((await rpc('claim', code, ana.id, '6172')).ok, true, 'puede crear PIN nuevo');
}

console.log('5 · ficha y confirmación');
{
  const { rpc, adm, code, sessions, db } = await seeded(4, { confirm: false });
  const s = sessions.Ana;
  const big = 'x'.repeat(2000);
  eq((await rpc('save_ficha', code, s, {
    tipos: ['Termo para café', '', big, 5], colors: 'no-array', drinks: ['Café'], size: big, avoid: big, note: big,
    link: 'javascript:alert(1)', extra: { malo: true },
  }, null)).ok, true, 'guardar ficha rara');
  let me = (await rpc('me', code, s)).me;
  eq(me.confirmed, false, 'guardar sin confirmar');
  eq(me.ficha.tipos.length, 3, 'tipos: sin vacíos');
  eq(me.ficha.tipos[1].length, 40, 'tipos: recortados a 40');
  eq(me.ficha.colors, [], 'colores inválidos → lista vacía');
  eq(me.ficha.size.length, 24, 'tamaño recortado');
  eq(me.ficha.avoid.length, 240, 'evitar recortado');
  eq(me.ficha.note.length, 400, 'nota recortada');
  eq(me.ficha.link, '', 'liga que no es http se descarta');
  ok(!('extra' in me.ficha), 'llaves desconocidas se descartan');
  await rpc('save_ficha', code, s, { link: 'https://ejemplo.com/termo' }, true);
  me = (await rpc('me', code, s)).me;
  eq([me.confirmed, me.ficha.link], [true, 'https://ejemplo.com/termo'], 'confirmar + liga buena');
  await rpc('save_ficha', code, s, null, false);
  me = (await rpc('me', code, s)).me;
  eq([me.confirmed, me.ficha.link], [false, 'https://ejemplo.com/termo'], 'salirse conserva la ficha');
  eq((await rpc('save_ficha', code, 'falsa', {}, true)).error, 'bad_session', 'ficha sin sesión');
  const st = await rpc('state', code);
  eq(st.people.filter((p) => p.confirmed).length, 0, 'nadie confirmado');
  ok(!JSON.stringify(st).includes('ejemplo.com'), 'la ficha no sale en el estado público');
  const panel = await adm('state');
  ok(!JSON.stringify(panel).includes('ejemplo.com'), 'la ficha tampoco le sale al organizador');
  void db;
}

console.log('6 · sorteo');
{
  const { rpc, adm, code, sessions, people } = await seeded(8, { confirm: false });
  eq((await rpc('admin_draw', 'mala', false)).error, 'bad_pass', 'sorteo sin contraseña');
  const d0 = await adm('draw', false);
  eq(d0.error, 'unconfirmed', 'no sortea con pendientes');
  eq(d0.names.length, 8, 'lista de pendientes');
  eq((await adm('draw', true)).error, 'too_few', 'sólo confirmados: 0 no alcanza');
  for (const n of ['Ana', 'Beto']) await rpc('save_ficha', code, sessions[n], { note: n }, true);
  eq((await adm('draw', true)).error, 'too_few', '2 confirmados no alcanza');
  for (const n of ['Carla', 'Dani', 'Eva']) await rpc('save_ficha', code, sessions[n], { note: n }, true);
  const d = await adm('draw', true);
  eq([d.ok, d.n], [true, 5], 'sortea sólo a los 5 confirmados');
  eq((await adm('draw', true)).error, 'already_drawn', 'no se sortea dos veces');
  const st = await rpc('state', code);
  eq(st.event.drawn, true, 'estado: ya hay sorteo');
  eq(st.people.filter((p) => p.in_draw).map((p) => p.name), ['Ana', 'Beto', 'Carla', 'Dani', 'Eva'], 'quiénes entraron');
  // el que quedó fuera
  const fer = await rpc('me', code, sessions.Fer);
  eq([fer.me.in_draw, fer.match], [false, null], 'quien no confirmó no tiene a nadie');
  eq((await rpc('save_ficha', code, sessions.Fer, {}, true)).error, 'drawn', 'ya no puede entrar después del sorteo');
  eq((await rpc('save_ficha', code, sessions.Ana, null, false)).error, 'drawn', 'ya no puede salirse después del sorteo');
  eq((await rpc('save_ficha', code, sessions.Ana, { note: 'cambio' }, null)).ok, true, 'sí puede editar su ficha después');
  eq((await adm('add', ['Zoe'])).error, 'drawn', 'no se agrega gente con sorteo hecho');
  eq((await adm('remove', people[0].id)).error, 'drawn', 'no se borra gente con sorteo hecho');
  // cada quien ve sólo lo suyo y el círculo es uno solo
  const gives = {};
  for (const n of ['Ana', 'Beto', 'Carla', 'Dani', 'Eva']) {
    const me = await rpc('me', code, sessions[n]);
    gives[n] = me.match.name;
    ok(me.match.name !== n, n + ' no se regala a sí mismo');
    ok(!JSON.stringify(me).includes('assigned'), 'me no filtra columnas internas');
  }
  eq(new Set(Object.values(gives)).size, 5, 'todos reciben exactamente un regalo');
  let cur = 'Ana';
  const seen = [];
  for (let i = 0; i < 5; i++) { seen.push(cur); cur = gives[cur]; }
  eq([cur, new Set(seen).size], ['Ana', 5], 'un solo círculo de 5');
  eq((await rpc('me', code, sessions.Ana)).match.ficha.note, gives.Ana, 've la ficha de quien le tocó');
  const panel = await adm('state');
  ok(!JSON.stringify(panel).includes('assigned') && !JSON.stringify(panel).includes('match'), 'el organizador no ve el sorteo');
  // reinicio
  eq((await adm('reset_draw')).ok, true, 'reiniciar sorteo');
  const st2 = await rpc('state', code);
  eq([st2.event.drawn, st2.people.filter((p) => p.in_draw).length], [false, 0], 'reinicio limpia asignaciones');
  eq((await rpc('me', code, sessions.Ana)).match, null, 'tras reiniciar ya no hay match');
  eq((await rpc('me', code, sessions.Ana)).me.confirmed, true, 'el reinicio conserva confirmaciones');
}

console.log('7 · sorteo: azar, tamaños y exclusiones');
{
  // tamaños 3..8, 40 sorteos cada uno: siempre un círculo
  for (let n = 3; n <= 8; n++) {
    const { rpc, adm, code, sessions } = await seeded(n);
    const firsts = new Set();
    for (let k = 0; k < 40; k++) {
      const d = await adm('draw', false);
      if (!d.ok) { ok(false, `sorteo n=${n} falló: ${d.error}`); break; }
      const gives = {};
      for (const nm of NAMES.slice(0, n)) gives[nm] = (await rpc('me', code, sessions[nm])).match.name;
      let cur = NAMES[0];
      const seen = new Set();
      for (let i = 0; i < n; i++) { seen.add(cur); cur = gives[cur]; }
      if (!(cur === NAMES[0] && seen.size === n)) { ok(false, `n=${n} no es un círculo: ${JSON.stringify(gives)}`); break; }
      firsts.add(gives[NAMES[0]]);
      await adm('reset_draw');
    }
    ok(true, `n=${n}: 40 sorteos válidos`);
    if (n >= 5) ok(firsts.size >= 3, `n=${n}: el sorteo sí varía (${firsts.size} resultados distintos para la primera persona)`);
  }
}
{
  const { rpc, adm, code, sessions, people } = await seeded(6);
  const id = (n) => people.find((p) => p.name === n).id;
  eq((await adm('exclusions', [[id('Ana'), id('Beto')], [id('Carla'), id('Dani')], [id('Ana'), id('Ana')], ['x', id('Eva')], 'basura'])).ok, true, 'guardar exclusiones');
  const panel = await adm('state');
  eq(panel.exclusions.length, 2, 'sólo las 2 parejas válidas');
  let bad = 0;
  for (let k = 0; k < 60; k++) {
    await adm('draw', false);
    const g = {};
    for (const nm of NAMES.slice(0, 6)) g[nm] = (await rpc('me', code, sessions[nm])).match.name;
    if (g.Ana === 'Beto' || g.Beto === 'Ana' || g.Carla === 'Dani' || g.Dani === 'Carla') bad++;
    await adm('reset_draw');
  }
  eq(bad, 0, '60 sorteos sin romper exclusiones');
}
{
  // imposible: con 3 personas, excluir una pareja no deja círculo
  const { adm, people } = await seeded(3);
  const id = (n) => people.find((p) => p.name === n).id;
  await adm('exclusions', [[id('Ana'), id('Beto')]]);
  eq((await adm('draw', false)).error, 'impossible', 'sorteo imposible se reporta');
  const st = await adm('state');
  eq([st.event.drawn, st.people.filter((p) => p.in_draw).length], [false, 0], 'un sorteo imposible no deja nada a medias');
  await adm('exclusions', []);
  eq((await adm('draw', false)).ok, true, 'sin exclusiones ya sale');
  eq((await adm('exclusions', [])).error, 'drawn', 'no se cambian exclusiones con sorteo hecho');
}

console.log('8 · después del sorteo: destapar, regalo listo, preguntas');
{
  const { rpc, adm, code, sessions } = await seeded(5);
  eq((await rpc('ask', code, sessions.Ana, '¿color?')).error, 'no_match', 'no se pregunta sin sorteo');
  await adm('draw', false);
  const gives = {};
  for (const n of NAMES.slice(0, 5)) gives[n] = (await rpc('me', code, sessions[n])).match.name;
  eq((await rpc('me', code, sessions.Ana)).me.revealed, false, 'aún no destapa');
  await rpc('reveal', code, sessions.Ana);
  eq((await rpc('me', code, sessions.Ana)).me.revealed, true, 'destapó');
  await rpc('ready', code, sessions.Ana, true);
  let st = await rpc('state', code);
  eq(st.people.find((p) => p.name === 'Ana').ready, true, 'regalo listo se ve en el equipo');
  await rpc('ready', code, sessions.Ana, false);
  st = await rpc('state', code);
  eq(st.people.find((p) => p.name === 'Ana').ready, false, 'se puede desmarcar');
  // preguntas anónimas
  eq((await rpc('ask', code, sessions.Ana, '   ')).error, 'empty', 'pregunta vacía');
  eq((await rpc('ask', code, sessions.Ana, '¿De qué color lo prefieres?')).ok, true, 'preguntar');
  const receiver = gives.Ana;
  const inbox = (await rpc('me', code, sessions[receiver])).inbox;
  eq(inbox.length, 1, 'le llega a quien recibe');
  ok(!JSON.stringify(inbox).includes('Ana') && !('giver_id' in inbox[0]), 'la pregunta no dice quién la hizo');
  // otra persona no puede contestar una pregunta que no es suya
  const other = NAMES.slice(0, 5).find((n) => n !== receiver && n !== 'Ana');
  eq((await rpc('answer', code, sessions[other], String(inbox[0].id), 'yo no soy')).error, 'not_found', 'sólo contesta el destinatario');
  eq((await rpc('answer', code, sessions[receiver], 'abc', 'x')).error, 'not_found', 'id de pregunta inválido');
  eq((await rpc('answer', code, sessions[receiver], String(inbox[0].id), 'Negro o azul')).ok, true, 'contestar');
  const out = (await rpc('me', code, sessions.Ana)).outbox;
  eq([out.length, out[0].a], [1, 'Negro o azul'], 'quien preguntó ve la respuesta');
  for (let i = 0; i < 9; i++) await rpc('ask', code, sessions.Ana, 'p' + i);
  eq((await rpc('ask', code, sessions.Ana, 'una más')).error, 'too_many', 'tope de 10 preguntas');
  // reiniciar borra preguntas
  await adm('reset_draw');
  eq((await rpc('me', code, sessions[receiver])).inbox.length, 0, 'reiniciar el sorteo borra las preguntas');
}

console.log('9 · modo fiesta');
{
  const { rpc, adm, code, sessions } = await seeded(6);
  eq((await adm('party', true)).error, 'not_drawn', 'sin sorteo no hay fiesta');
  await adm('draw', false);
  eq((await adm('party', false)).error, 'closed', 'no se abre sin pedirlo');
  eq((await rpc('state', code)).event.party_opened_at, null, 'sin huella mientras no se abra');
  const p1 = await adm('party', true);
  eq(p1.chain.length, 6, 'la cadena trae a los 6');
  eq(new Set(p1.chain).size, 6, 'sin repetidos');
  ok((await rpc('state', code)).event.party_opened_at !== null, 'abrirlo deja huella pública');
  const p2 = await adm('party', false);
  eq(p2.chain, p1.chain, 'la cadena no cambia al recargar');
  for (let i = 0; i < 6; i++) {
    const giver = p1.chain[i];
    const receiver = p1.chain[(i + 1) % 6];
    eq((await rpc('me', code, sessions[giver])).match.name, receiver, `cadena coincide: ${giver} → ${receiver}`);
  }
  eq((await rpc('admin_party', 'mala', true)).error, 'bad_pass', 'fiesta sin contraseña');
}

console.log('9b · juego limpio: lo que quien organiza no puede hacer a escondidas');
{
  const { rpc, adm, code, sessions, people } = await seeded(6);
  const id = (n) => people.find((p) => p.name === n).id;
  // exclusiones: una pareja por persona, y todos las ven
  eq((await adm('exclusions', [[id('Ana'), id('Beto')], [id('Ana'), id('Carla')]])).error, 'excl_limit', 'una persona no puede ir en dos parejas');
  eq((await adm('state')).exclusions.length, 0, 'una lista rechazada no cambia nada');
  eq((await adm('exclusions', [[id('Ana'), id('Beto')], [id('Beto'), id('Ana')], [id('Carla'), id('Dani')]])).ok, true, 'la misma pareja repetida cuenta una vez');
  eq((await adm('exclusions', [[id('Ana'), id('Beto')], [id('Eva'), id('Beto')]])).error, 'excl_limit', 'tampoco en segundo lugar');
  eq((await adm('state')).exclusions.length, 2, 'se conservan las dos parejas válidas');
  let st = await rpc('state', code);
  eq(st.exclusions, [['Ana', 'Beto'], ['Carla', 'Dani']], 'las parejas excluidas son públicas, con nombres');
  eq(st.event.draws, 0, 'contador de sorteos en cero');
  // contador público de sorteos
  await adm('draw', false);
  eq((await rpc('state', code)).event.draws, 1, 'primer sorteo');
  await adm('reset_draw');
  await adm('draw', false);
  await adm('reset_draw');
  await adm('draw', false);
  st = await rpc('state', code);
  eq(st.event.draws, 3, 'repetir el sorteo queda contado a la vista de todos');
  // liberar un PIN con sorteo hecho deja huella pública
  eq(st.people.every((p) => p.pin_reset_at === null), true, 'sin huellas al inicio');
  const antes = (await rpc('me', code, sessions.Ana)).match.name;
  eq((await adm('unclaim', id('Ana'), false)).ok, true, 'quien organiza libera el PIN de Ana');
  const espia = await rpc('claim', code, id('Ana'), '4826');
  eq((await rpc('me', code, espia.session)).match.name, antes, 'quien toma el nombre sí ve a quién le regala Ana…');
  await adm('unclaim', id('Ana'), false);
  st = await rpc('state', code);
  ok(st.people.find((p) => p.name === 'Ana').pin_reset_at !== null, '…pero queda a la vista de todos que se liberó su PIN');
  eq(st.event.party_opened_at, null, 'y no hizo falta abrir el modo fiesta');
  eq((await rpc('me', code, espia.session)).error, 'bad_session', 'la segunda liberación cierra esa sesión');
  // un sorteo nuevo limpia las huellas (lo visto ya no vale)
  await adm('reset_draw');
  eq((await rpc('state', code)).people.find((p) => p.name === 'Ana').pin_reset_at, null, 'repetir el sorteo limpia la huella');
  eq((await rpc('state', code)).event.draws, 3, 'y el contador se conserva');
}

console.log('10 · código nuevo, borrado total y lista blanca');
{
  const { rpc, adm, code, sessions } = await seeded(4);
  const nc = await adm('new_code');
  ok(nc.ok && nc.join_code !== code, 'código nuevo');
  eq((await rpc('state', code)).error, 'bad_code', 'el código viejo ya no sirve');
  eq((await rpc('me', nc.join_code, sessions.Ana)).ok, true, 'las sesiones siguen con el código nuevo');
  eq((await adm('wipe', 'borrar')).error, 'confirm', 'borrado pide la palabra exacta');
  eq((await adm('wipe', 'BORRAR')).ok, true, 'borrado total');
  const st = await adm('state');
  eq([st.people.length, st.event.drawn, st.event.name], [0, false, 'Intercambio MarTech 2026'], 'queda vacío y conserva el evento');
  ok(st.join_code !== nc.join_code, 'el borrado total cambia el código');
  eq(st.event.draws === undefined ? (await rpc('state', st.join_code)).event.draws : st.event.draws, 0, 'el borrado total reinicia el contador de sorteos');
}
{
  let threw = 0;
  for (const bad of ['_admin', '_draw', 'state; drop schema ix', 'constructor', '__proto__', 'toString', '']) {
    try { buildCall(bad, []); } catch { threw++; }
  }
  eq(threw, 7, 'la lista blanca rechaza funciones internas y nombres raros');
  try { buildCall('state', [{ a: 1 }]); ok(false, 'tipo malo debió fallar'); } catch { ok(true, 'tipo malo falla'); }
  try { buildCall('ready', ['c', 's', 'true']); ok(false, 'booleano como texto debió fallar'); } catch { ok(true, 'booleano como texto falla'); }
  ok(Object.keys(SPEC).every((k) => /^[a-z_]+$/.test(k)), 'nombres de función seguros');
  eq(buildCall('login', ['c', 'id', '1234', 'ip-falsa'], { ip: 'ip-real' }).values, ['c', 'id', '1234', 'ip-real'], 'la red la pone el servidor; lo que mande el navegador se ignora');
  eq(buildCall('login', ['c', 'id', '1234', 'ip-falsa']).values[3], null, 'sin servidor (demo) no hay huella de red');
  try { buildCall('state', ['a' + String.fromCharCode(0) + 'b']); ok(false, 'byte nulo debió fallar'); } catch { ok(true, 'byte nulo se rechaza antes de llegar a la base'); }
  // inyección por argumento: se queda como dato
  const { rpc, adm, db } = await fresh();
  await rpc('admin_setup', 'secreto1', null);
  await adm('add', ["Robert'); drop table ix.participant;--"]);
  const n = await db.query('select count(*)::int as n from ix.participant');
  eq(n.rows[0].n, 1, 'un nombre malicioso se guarda como texto');
  // cada función de la lista blanca existe con esa cantidad de argumentos
  for (const [fn, spec] of Object.entries(SPEC)) {
    const r = await db.query('select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = $1 and p.proname = $2 and p.pronargs = $3', ['ix', fn, spec.length]);
    ok(r.rows[0].n === 1, `existe ix.${fn}/${spec.length}`);
  }
}

console.log(`\n${pass} pruebas pasaron, ${fail} fallaron`);
if (fail) {
  console.log('Fallas:\n - ' + fails.join('\n - '));
  process.exit(1);
}
