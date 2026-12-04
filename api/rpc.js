// Única puerta de entrada a la base. El navegador manda { fn, args } y aquí se
// traduce a `select ix.<fn>(…)` contra una lista blanca (db/spec.js).
// La base se instala sola la primera vez (db/schema.js es idempotente).
import { createHash } from 'node:crypto';
import pg from 'pg';
import SCHEMA, { SCHEMA_VERSION } from '../db/schema.js';
import { buildCall } from '../db/spec.js';

const DB_URL =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  '';

let pool = null;
let ready = null;

function getPool() {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: DB_URL,
      max: Number(process.env.IX_POOL_MAX) || 2,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 8000,
    });
    pool.on('error', () => {});
  }
  return pool;
}

// Compara versiones tipo «2026.4»: negativo si a < b.
function cmpVersion(a, b) {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

async function ensureSchema(p) {
  if (!ready) {
    ready = (async () => {
      let version = null;
      // to_regclass devuelve null (sin error) si el esquema o la tabla aún no existen.
      const has = await p.query("select to_regclass('ix.meta') is not null as has");
      if (has.rows[0].has) {
        const r = await p.query("select v from ix.meta where k = 'schema_version'");
        version = r.rows[0] ? r.rows[0].v : null;
      }
      // Sólo se instala si falta o si la base trae una versión MENOR: un despliegue
      // viejo que siga vivo nunca pisa las funciones de uno más nuevo.
      if (version && cmpVersion(version, SCHEMA_VERSION) >= 0) return;
      const c = await p.connect();
      try {
        await c.query('begin');
        await c.query('select pg_advisory_xact_lock(72420261)');
        await c.query(SCHEMA);
        await c.query('commit');
      } catch (e) {
        try {
          await c.query('rollback');
        } catch {
          /* nada */
        }
        throw e;
      } finally {
        c.release();
      }
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

// Huella corta de la red de quien llama (no se guarda la IP). Sirve para que los
// intentos fallidos de PIN o contraseña bloqueen a esa red y no a todos.
function ipKey(req) {
  const h = (req && req.headers) || {};
  const raw = String(h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0] || '').trim();
  return raw ? createHash('sha256').update(raw).digest('hex').slice(0, 20) : '';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'method' });
    return;
  }
  if (!DB_URL) {
    res.status(503).json({ ok: false, error: 'no_db' });
    return;
  }
  let fn = null;
  let call;
  try {
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body);
    fn = body && body.fn;
    call = buildCall(fn, body && body.args, { ip: ipKey(req) });
  } catch {
    res.status(400).json({ ok: false, error: 'bad_call' });
    return;
  }
  try {
    const p = getPool();
    await ensureSchema(p);
    const r = await p.query(call.text, call.values);
    res.status(200).json(r.rows[0].r);
  } catch (e) {
    console.error('rpc', fn, e && e.code, e && e.message);
    res.status(500).json({ ok: false, error: 'server' });
  }
}
