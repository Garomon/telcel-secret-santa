// Lista blanca de funciones que el navegador puede pedir y el tipo de cada argumento.
// t = texto · j = json · b = booleano · ip = lo pone el servidor (huella de la red
// de quien llama; el navegador no lo manda). La comparten la API y el modo demo.

export const SPEC = {
  state: ['t'],
  claim: ['t', 't', 't'],
  login: ['t', 't', 't', 'ip'],
  logout: ['t', 't'],
  me: ['t', 't'],
  save_ficha: ['t', 't', 'j', 'b'],
  reveal: ['t', 't'],
  ready: ['t', 't', 'b'],
  ask: ['t', 't', 't'],
  answer: ['t', 't', 't', 't'],
  admin_exists: [],
  admin_setup: ['t', 'j'],
  admin_login: ['t', 'ip'],
  admin_logout: ['t'],
  admin_state: ['t'],
  admin_event: ['t', 'j'],
  admin_add: ['t', 'j'],
  admin_remove: ['t', 't'],
  admin_rename: ['t', 't', 't'],
  admin_unclaim: ['t', 't', 'b'],
  admin_exclusions: ['t', 'j'],
  admin_draw: ['t', 'b'],
  admin_reset_draw: ['t'],
  admin_party: ['t', 'b'],
  admin_new_code: ['t'],
  admin_pass: ['t', 't'],
  admin_wipe: ['t', 't'],
};

const CAST = { t: 'text', j: 'jsonb', b: 'boolean', ip: 'text' };

// Devuelve { text, values } listo para ejecutar, o lanza Error('bad_call').
// `ctx.ip` sólo lo llena la API; lo que mande el navegador nunca llega a esa posición.
export function buildCall(fn, args, ctx) {
  const spec = Object.prototype.hasOwnProperty.call(SPEC, fn) ? SPEC[fn] : null;
  if (!spec) throw new Error('bad_call');
  const list = Array.isArray(args) ? args : [];
  let next = 0;
  const values = spec.map((kind) => {
    if (kind === 'ip') {
      const ip = ctx && typeof ctx.ip === 'string' ? ctx.ip : '';
      return ip ? ip.slice(0, 64) : null;
    }
    const v = list[next];
    next += 1;
    if (v === undefined || v === null) return null;
    if (kind === 't') {
      if (typeof v !== 'string' && typeof v !== 'number') throw new Error('bad_call');
      const s = String(v);
      // Postgres no acepta el byte nulo en texto.
      if (s.length > 4000 || s.includes('\u0000')) throw new Error('bad_call');
      return s;
    }
    if (kind === 'b') {
      if (typeof v !== 'boolean') throw new Error('bad_call');
      return v;
    }
    const s = JSON.stringify(v);
    if (typeof s !== 'string' || s.length > 20000 || s.includes('\\u0000')) throw new Error('bad_call');
    return s;
  });
  const params = spec.map((kind, i) => `$${i + 1}::${CAST[kind]}`).join(', ');
  return { text: `select ix.${fn}(${params}) as r`, values };
}
