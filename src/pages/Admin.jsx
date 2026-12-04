import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO, ensureDemo, resetDemo, rpc } from '../api.js';
import { Avatar, Confirm, Sheet, useToast } from '../ui.jsx';
import { budgetText, copyText, errText, fmtDay, fmtStamp, fmtTime } from '../lib.js';

const PASS_KEY = 'ix_admin';
const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
const numOrNull = (v) => (v === '' || v === null || Number.isNaN(Number(v)) ? null : Number(v));

async function safe(fn, ...args) {
  try {
    return await rpc(fn, ...args);
  } catch {
    return { ok: false, error: 'network' };
  }
}

export default function Admin() {
  const [pass, setPass] = useState(() => sessionStorage.getItem(PASS_KEY) || '');
  const [exists, setExists] = useState(null);
  const [data, setData] = useState(null);
  const [fatal, setFatal] = useState('');

  const load = useCallback(async (p) => {
    if (DEMO) {
      try {
        await ensureDemo();
      } catch {
        /* se reporta abajo */
      }
    }
    const ex = await safe('admin_exists');
    if (!ex.ok) {
      setFatal(errText(ex));
      return;
    }
    setFatal('');
    setExists(ex.has_admin);
    if (ex.has_admin && p) {
      const st = await safe('admin_state', p);
      if (st.ok) setData(st);
      else if (st.error !== 'network') {
        sessionStorage.removeItem(PASS_KEY);
        setPass('');
        setData(null);
      }
    }
  }, []);

  useEffect(() => {
    // Carga inicial y cada vez que cambia la contraseña en uso.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(pass);
  }, [load, pass]);

  const enter = (p) => {
    sessionStorage.setItem(PASS_KEY, p);
    setPass(p);
  };
  const leave = () => {
    if (pass) safe('admin_logout', pass);
    sessionStorage.removeItem(PASS_KEY);
    setPass('');
    setData(null);
  };

  let body;
  if (fatal) {
    body = (
      <section className="card stack stack--center">
        <h2 className="card__title">No pude conectar</h2>
        <p className="muted">{fatal}</p>
        <button type="button" className="btn btn--gold" onClick={() => load(pass)}>
          Reintentar
        </button>
      </section>
    );
  } else if (exists === null) {
    body = <div className="loader" aria-label="Cargando" />;
  } else if (!exists) {
    body = <Setup onDone={enter} />;
  } else if (!data) {
    body = <Login onDone={enter} />;
  } else {
    body = <Panel pass={pass} data={data} reload={() => load(pass)} onLeave={leave} />;
  }

  return (
    <main className={'page page--admin' + (data ? '' : ' page--center')}>
      {body}
      {!data && (
        <Link to="/" className="linkbtn">
          ← Volver al intercambio
        </Link>
      )}
    </main>
  );
}

function Setup({ onDone }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (p1.length < 8) return setErr('Mínimo 8 caracteres.');
    if (p1 !== p2) return setErr('Las dos contraseñas no coinciden.');
    setBusy(true);
    const r = await safe('admin_setup', p1, null);
    setBusy(false);
    if (r.ok) onDone(r.token);
    else setErr(errText(r));
    return undefined;
  };
  return (
    <section className="card stack gate">
      <p className="kicker kicker--plain">Primer arranque</p>
      <h1 className="gate__title">Crea la contraseña de quien organiza</h1>
      <p className="muted">
        Con ella se arma la lista, se hace el sorteo y se abre el modo fiesta. Compártela sólo con quien te ayude a
        organizar.
      </p>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span className="field__label">Contraseña</span>
          <input className="input" type="password" autoComplete="new-password" value={p1} onChange={(e) => { setP1(e.target.value); setErr(''); }} />
        </label>
        <label className="field">
          <span className="field__label">Otra vez</span>
          <input className="input" type="password" autoComplete="new-password" value={p2} onChange={(e) => { setP2(e.target.value); setErr(''); }} />
        </label>
        {err && <p className="hint hint--err">{err}</p>}
        <button type="submit" className="btn btn--gold btn--big" disabled={busy}>
          {busy ? 'Creando…' : 'Crear y entrar'}
        </button>
      </form>
    </section>
  );
}

function Login({ onDone }) {
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!p || busy) return;
    setBusy(true);
    const r = await safe('admin_login', p);
    setBusy(false);
    if (r.ok) onDone(r.token);
    else setErr(errText(r));
  };
  return (
    <section className="card stack gate">
      <p className="kicker kicker--plain">Organizar</p>
      <h1 className="gate__title">Contraseña de quien organiza</h1>
      <form className="stack" onSubmit={submit}>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          aria-label="Contraseña"
          value={p}
          autoFocus
          onChange={(e) => {
            setP(e.target.value);
            setErr('');
          }}
        />
        {err && <p className="hint hint--err">{err}</p>}
        <button type="submit" className="btn btn--gold btn--big" disabled={busy || !p}>
          {busy ? 'Revisando…' : 'Entrar'}
        </button>
      </form>
    </section>
  );
}

function Panel({ pass, data, reload, onLeave }) {
  const toast = useToast();
  const { event, people, exclusions, join_code: code } = data;
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null); // confirmación abierta

  // Llama a una función de organizador, avisa y recarga.
  const run = useCallback(
    async (fn, args, okMsg) => {
      setBusy(true);
      const r = await safe(fn, pass, ...args);
      setBusy(false);
      if (r.ok) {
        if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
        await reload();
      } else if (r.error === 'bad_pass') {
        toast('Tu sesión de organizador se cerró. Entra otra vez.', 'err');
        onLeave();
      } else {
        toast(errText(r), 'err');
      }
      return r;
    },
    [pass, reload, toast, onLeave],
  );

  const drawn = Boolean(event.drawn);
  const total = people.length;
  const confirmed = people.filter((p) => p.confirmed);
  const pending = people.filter((p) => !p.confirmed);
  const inDraw = people.filter((p) => p.in_draw);
  const link = `${window.location.origin}/?c=${code}`;
  const when = event.date ? `${fmtDay(event.date)}, ${fmtTime(event.date)} h` : '';
  const budget = budgetText(event.budget_min, event.budget_max);
  const message = [
    `🎁 ${event.name} · Edición ${event.theme}`,
    [when, event.place].filter(Boolean).join(' · '),
    budget ? `Regalo: ${budget}` : '',
    '',
    'Entren aquí, toquen su nombre y creen su PIN:',
    link,
    '',
    'Llenen su ficha para que quien les regale le atine. El sorteo se hace cuando estemos todos.',
  ]
    .filter((x, i, a) => x !== '' || (a[i - 1] !== '' && i > 0))
    .join('\n');

  const copy = async (text, msg) => toast((await copyText(text)) ? msg : 'No se pudo copiar', 'ok');

  return (
    <>
      <header className="adminhead">
        <div>
          <p className="kicker kicker--plain">Organizar</p>
          <h1 className="adminhead__title">{event.name}</h1>
        </div>
        <div className="row">
          <Link to="/" className="btn btn--ghost">
            Ver como invitado
          </Link>
          <button type="button" className="btn btn--ghost" onClick={onLeave}>
            Salir
          </button>
        </div>
      </header>

      <ol className="steps">
        <li className={total >= 3 ? 'is-done' : 'is-now'}>
          <b>1</b> Lista
        </li>
        <li className={total >= 3 && pending.length === 0 ? 'is-done' : total >= 3 ? 'is-now' : ''}>
          <b>2</b> Todos confirman
        </li>
        <li className={drawn ? 'is-done' : total >= 3 && pending.length === 0 ? 'is-now' : ''}>
          <b>3</b> Sorteo
        </li>
        <li className={event.party_opened_at ? 'is-done' : drawn ? 'is-now' : ''}>
          <b>4</b> Día del intercambio
        </li>
      </ol>

      {/* Invitación */}
      <section className="card">
        <h2 className="card__title">Invitación</h2>
        <p className="muted">Una sola liga para todos. Cada quien toca su nombre y crea su propio PIN.</p>
        <div className="linkbox">
          <code>{link}</code>
          <button type="button" className="btn btn--line" onClick={() => copy(link, 'Liga copiada')}>
            Copiar liga
          </button>
        </div>
        <pre className="msg">{message}</pre>
        <div className="row">
          <button type="button" className="btn btn--gold" onClick={() => copy(message, 'Mensaje copiado')}>
            Copiar mensaje
          </button>
          <a
            className="btn btn--line"
            href={'https://wa.me/?text=' + encodeURIComponent(message)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir en WhatsApp ↗
          </a>
        </div>
      </section>

      <EventForm
        key={JSON.stringify(event)}
        event={event}
        busy={busy}
        onSave={(cfg) => run('admin_event', [cfg], 'Evento guardado')}
      />

      <People people={people} drawn={drawn} busy={busy} run={run} setAsk={setAsk} />

      <Exclusions people={people} exclusions={exclusions} drawn={drawn} busy={busy} run={run} />

      {/* Sorteo */}
      <section className="card">
        <h2 className="card__title">Sorteo</h2>
        {drawn ? (
          <div className="stack">
            <p>
              <b>Hecho</b> el {fmtStamp(event.drawn_at)}. Entraron {inDraw.length}:{' '}
              {inDraw.filter((p) => p.revealed).length} ya destaparon y {inDraw.filter((p) => p.ready).length} ya
              tienen su regalo.
            </p>
            <p className="muted">
              Este panel no muestra a quién le tocó quién. Lo único que podría delatarlo (repetir el sorteo, liberar
              un PIN o abrir el modo fiesta) queda anotado a la vista de todos en «Juego limpio». Sale en un solo
              círculo, así que el día del intercambio la entrega va en cadena.
            </p>
            <div className="row">
              <button
                type="button"
                className="btn btn--danger"
                disabled={busy}
                onClick={() =>
                  setAsk({
                    title: '¿Repetir el sorteo?',
                    body: 'Se borra a quién le tocó quién y las preguntas anónimas. Todos tendrán que destapar otra vez, y todos verán que el sorteo se repitió. Sólo hazlo si alguien se salió o entró.',
                    yes: 'Sí, borrar el sorteo',
                    danger: true,
                    go: () => run('admin_reset_draw', [], 'Sorteo borrado. Ya puedes hacer otro.'),
                  })
                }
              >
                Repetir el sorteo
              </button>
            </div>
          </div>
        ) : (
          <div className="stack">
            {total < 3 ? (
              <p className="muted">Agrega al menos 3 personas a la lista.</p>
            ) : pending.length === 0 ? (
              <p>
                <b>Ya confirmaron los {total}.</b> Todo listo para sortear.
              </p>
            ) : (
              <p>
                Confirmados: <b>{confirmed.length}</b> de {total}. Faltan:{' '}
                <span className="muted">{pending.map((p) => p.name).join(', ')}</span>
              </p>
            )}
            <div className="row">
              <button
                type="button"
                className="btn btn--gold btn--big"
                disabled={busy || total < 3 || pending.length > 0}
                onClick={() =>
                  setAsk({
                    title: `¿Hacer el sorteo con ${total} personas?`,
                    body: 'En cuanto se haga, cada quien podrá destapar a quién le regala. Después ya no se puede agregar ni quitar gente sin repetirlo.',
                    yes: 'Hacer el sorteo',
                    go: () => run('admin_draw', [false], (r) => `¡Sorteo hecho con ${r.n} personas!`),
                  })
                }
              >
                Hacer el sorteo
              </button>
              {pending.length > 0 && confirmed.length >= 3 && (
                <button
                  type="button"
                  className="btn btn--line"
                  disabled={busy}
                  onClick={() =>
                    setAsk({
                      title: `¿Sortear sólo con los ${confirmed.length} confirmados?`,
                      body: `Se quedan fuera: ${pending.map((p) => p.name).join(', ')}. Para meterlos después habría que repetir el sorteo.`,
                      yes: 'Sortear sin ellos',
                      danger: true,
                      go: () => run('admin_draw', [true], (r) => `Sorteo hecho con ${r.n} personas.`),
                    })
                  }
                >
                  Sortear sólo con los {confirmed.length} confirmados
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Día del intercambio */}
      <section className="card">
        <h2 className="card__title">Día del intercambio</h2>
        <p className="muted">
          El modo fiesta es para proyectarlo: una ruleta elige quién empieza y la entrega sigue en cadena. Al abrirlo
          se ve el sorteo completo, por eso queda registrado y todos ven a qué hora se abrió.
        </p>
        {event.party_opened_at && <p>Se abrió el {fmtStamp(event.party_opened_at)}.</p>}
        <div className="row">
          {drawn ? (
            <Link to="/fiesta" className="btn btn--gold">
              Ir al modo fiesta
            </Link>
          ) : (
            <button type="button" className="btn btn--gold" disabled>
              Primero haz el sorteo
            </button>
          )}
        </div>
      </section>

      <Danger pass={pass} busy={busy} run={run} setAsk={setAsk} code={code} />

      <Confirm
        key={ask ? ask.title : 'cerrado'}
        open={Boolean(ask)}
        title={ask ? ask.title : ''}
        body={ask ? ask.body : ''}
        yes={ask ? ask.yes : ''}
        danger={ask ? ask.danger : false}
        word={ask ? ask.word : undefined}
        busy={busy}
        onClose={() => setAsk(null)}
        onYes={async () => {
          const go = ask.go;
          await go();
          setAsk(null);
        }}
      />
    </>
  );
}

function EventForm({ event, busy, onSave }) {
  const init = useMemo(
    () => ({
      name: event.name || '',
      theme: event.theme || '',
      emoji: event.emoji || '',
      desc: event.desc || '',
      date: toLocalInput(event.date),
      place: event.place || '',
      budget_min: event.budget_min ?? '',
      budget_max: event.budget_max ?? '',
      rules: event.rules || '',
      tipos: (event.tipos || []).join('\n'),
      ask_size: event.ask_size !== false,
      ask_colors: event.ask_colors !== false,
      ask_drinks: event.ask_drinks !== false,
    }),
    [event],
  );
  // Panel le pone `key` con el contenido del evento: al guardar, el formulario renace limpio.
  const [f, setF] = useState(init);
  const [open, setOpen] = useState(!event.date);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const dirty = JSON.stringify(f) !== JSON.stringify(init);

  const submit = (e) => {
    e.preventDefault();
    onSave({
      name: f.name,
      theme: f.theme,
      emoji: f.emoji,
      desc: f.desc,
      date: fromLocalInput(f.date),
      place: f.place,
      budget_min: numOrNull(f.budget_min),
      budget_max: numOrNull(f.budget_max),
      rules: f.rules,
      tipos: f.tipos.split('\n').map((x) => x.trim()).filter(Boolean),
      ask_size: f.ask_size,
      ask_colors: f.ask_colors,
      ask_drinks: f.ask_drinks,
    });
  };

  const summary = [
    event.date ? `${fmtDay(event.date)}, ${fmtTime(event.date)} h` : 'sin fecha',
    event.place || 'sin lugar',
    budgetText(event.budget_min, event.budget_max) || 'sin monto',
  ].join(' · ');

  return (
    <section className="card">
      <div className="card__head">
        <h2 className="card__title">Evento</h2>
        <button type="button" className="linkbtn" onClick={() => setOpen((v) => !v)}>
          {open ? 'Cerrar' : 'Editar'}
        </button>
      </div>
      {!open ? (
        <p className="muted">{summary}</p>
      ) : (
        <form className="stack" onSubmit={submit}>
          <div className="grid2">
            <label className="field">
              <span className="field__label">Nombre</span>
              <input className="input" value={f.name} maxLength={60} onChange={set('name')} />
            </label>
            <label className="field">
              <span className="field__label">Tema del regalo</span>
              <input className="input" value={f.theme} maxLength={40} onChange={set('theme')} />
            </label>
            <label className="field">
              <span className="field__label">Fecha y hora</span>
              <input className="input" type="datetime-local" value={f.date} onChange={set('date')} />
            </label>
            <label className="field">
              <span className="field__label">Lugar</span>
              <input className="input" value={f.place} maxLength={120} onChange={set('place')} />
            </label>
            <label className="field">
              <span className="field__label">Regalo desde ($)</span>
              <input className="input" type="number" inputMode="numeric" min="0" value={f.budget_min} onChange={set('budget_min')} />
            </label>
            <label className="field">
              <span className="field__label">Regalo hasta ($)</span>
              <input className="input" type="number" inputMode="numeric" min="0" value={f.budget_max} onChange={set('budget_max')} />
            </label>
          </div>
          <p className="hint">Si el regalo es de un monto exacto, pon el mismo número en los dos.</p>
          <label className="field">
            <span className="field__label">Explicación corta del tema</span>
            <input className="input" value={f.desc} maxLength={300} onChange={set('desc')} />
          </label>
          <label className="field">
            <span className="field__label">Reglas (opcional)</span>
            <textarea className="input input--area" rows={3} value={f.rules} maxLength={1200} onChange={set('rules')} />
          </label>
          <div className="grid2">
            <label className="field">
              <span className="field__label">Opciones de «¿Qué te late?» (una por renglón)</span>
              <textarea className="input input--area" rows={6} value={f.tipos} onChange={set('tipos')} />
            </label>
            <div className="stack">
              <label className="field">
                <span className="field__label">Emoji del tema</span>
                <input className="input" value={f.emoji} maxLength={8} onChange={set('emoji')} />
              </label>
              <label className="check">
                <input type="checkbox" checked={f.ask_size} onChange={set('ask_size')} /> Preguntar tamaño
              </label>
              <label className="check">
                <input type="checkbox" checked={f.ask_colors} onChange={set('ask_colors')} /> Preguntar colores
              </label>
              <label className="check">
                <input type="checkbox" checked={f.ask_drinks} onChange={set('ask_drinks')} /> Preguntar qué toma
              </label>
            </div>
          </div>
          <div className="row row--end">
            <button type="submit" className="btn btn--gold" disabled={busy || !dirty}>
              Guardar evento
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function People({ people, drawn, busy, run, setAsk }) {
  const [names, setNames] = useState('');
  const [renaming, setRenaming] = useState(null);
  const [newName, setNewName] = useState('');

  const add = async (e) => {
    e.preventDefault();
    const list = names.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
    if (!list.length) return;
    const r = await run('admin_add', [list], (x) =>
      x.skipped.length ? `Agregué ${x.added}. Ya estaban: ${x.skipped.join(', ')}` : `Agregué ${x.added}`,
    );
    if (r.ok) setNames('');
  };

  return (
    <section className="card">
      <div className="card__head">
        <h2 className="card__title">Lista</h2>
        <span className="count">
          <b>{people.length}</b> {people.length === 1 ? 'persona' : 'personas'}
        </span>
      </div>

      {!drawn && (
        <form className="stack" onSubmit={add}>
          <label className="field">
            <span className="field__label">Agregar nombres (uno por renglón o separados por coma)</span>
            <textarea
              className="input input--area"
              rows={3}
              value={names}
              placeholder={'Nombre\nOtro nombre'}
              onChange={(e) => setNames(e.target.value)}
            />
          </label>
          <div className="row row--end">
            <button type="submit" className="btn btn--gold" disabled={busy || !names.trim()}>
              Agregar
            </button>
          </div>
        </form>
      )}
      {drawn && <p className="muted">Con el sorteo hecho la lista queda cerrada. Para cambiarla, repite el sorteo.</p>}

      {people.length > 0 && (
        <ul className="plist">
          {people.map((p) => (
            <li key={p.id} className="plist__row">
              <Avatar name={p.name} size={38} state={p.confirmed ? 'ok' : p.claimed ? 'half' : 'none'} />
              <div className="plist__main">
                <b>{p.name}</b>
                <span className="tags">
                  {!drawn && (
                    <span className={'tag' + (p.confirmed ? ' tag--ok' : '')}>
                      {p.confirmed ? 'confirmó' : p.claimed ? 'entró, falta confirmar' : 'sin entrar'}
                    </span>
                  )}
                  {!drawn && p.confirmed && !p.ficha_ok && <span className="tag">ficha vacía</span>}
                  {drawn && p.in_draw && (
                    <span className={'tag' + (p.ready ? ' tag--gold' : p.revealed ? ' tag--ok' : '')}>
                      {p.ready ? 'regalo listo' : p.revealed ? 'ya destapó' : 'sin destapar'}
                    </span>
                  )}
                  {drawn && !p.in_draw && <span className="tag">fuera del sorteo</span>}
                  {p.locked && <span className="tag tag--warn">PIN bloqueado por intentos</span>}
                  {p.pin_reset_at && <span className="tag tag--warn">PIN liberado</span>}
                </span>
              </div>
              <div className="plist__acts">
                <button
                  type="button"
                  className="iconbtn"
                  title="Cambiar nombre"
                  aria-label={`Cambiar el nombre de ${p.name}`}
                  onClick={() => {
                    setRenaming(p);
                    setNewName(p.name);
                  }}
                >
                  ✎
                </button>
                {p.claimed && (
                  <button
                    type="button"
                    className="iconbtn"
                    title="Liberar su PIN"
                    aria-label={`Liberar el PIN de ${p.name}`}
                    onClick={() =>
                      setAsk({
                        title: `¿Liberar el PIN de ${p.name}?`,
                        body: drawn
                          ? 'Se borra su PIN y se cierra su sesión; podrá crear uno nuevo al tocar su nombre. Como ya hay sorteo, quien tome ese nombre verá a quién le regala: por eso queda anotado, a la vista de todos, que liberaste su PIN y a qué hora.'
                          : 'Se borra su PIN y se cierra su sesión; podrá crear uno nuevo al tocar su nombre. Úsalo si lo olvidó o si alguien más tomó su nombre por error.',
                        yes: 'Liberar',
                        go: () => run('admin_unclaim', [p.id, false], `Listo: ${p.name} puede crear un PIN nuevo.`),
                      })
                    }
                  >
                    ⟲
                  </button>
                )}
                {!drawn && (
                  <button
                    type="button"
                    className="iconbtn iconbtn--danger"
                    title="Quitar de la lista"
                    aria-label={`Quitar a ${p.name}`}
                    onClick={() =>
                      setAsk({
                        title: `¿Quitar a ${p.name}?`,
                        body: 'Se borra de la lista junto con su ficha.',
                        yes: 'Quitar',
                        danger: true,
                        go: () => run('admin_remove', [p.id], `${p.name} ya no está en la lista.`),
                      })
                    }
                  >
                    ✕
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={Boolean(renaming)} onClose={() => setRenaming(null)} title="Cambiar nombre">
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run('admin_rename', [renaming.id, newName], 'Nombre cambiado');
            if (r.ok) setRenaming(null);
          }}
        >
          <input className="input" value={newName} maxLength={30} autoFocus onChange={(e) => setNewName(e.target.value)} />
          <div className="row row--end">
            <button type="button" className="btn btn--ghost" onClick={() => setRenaming(null)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn--gold" disabled={busy || !newName.trim()}>
              Guardar
            </button>
          </div>
        </form>
      </Sheet>
    </section>
  );
}

function Exclusions({ people, exclusions, drawn, busy, run }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const nameOf = (id) => (people.find((p) => p.id === id) || {}).name || '?';
  if (people.length < 4 && !exclusions.length) return null;

  const save = (pairs, msg) => run('admin_exclusions', [pairs], msg);

  return (
    <section className="card">
      <h2 className="card__title">Que no se regalen entre sí</h2>
      <p className="muted">
        Opcional. Por ejemplo, dos personas que ya se van a regalar por fuera. Máximo una pareja por persona, y todos
        las ven en la página.
      </p>
      {exclusions.length > 0 && (
        <ul className="pairs">
          {exclusions.map(([x, y]) => (
            <li key={x + y} className="pairs__row">
              <span>
                {nameOf(x)} <span className="muted">y</span> {nameOf(y)}
              </span>
              {!drawn && (
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Quitar la pareja ${nameOf(x)} y ${nameOf(y)}`}
                  disabled={busy}
                  onClick={() => save(exclusions.filter((p) => !(p[0] === x && p[1] === y)), 'Pareja quitada')}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!drawn && (
        <div className="row row--wrap">
          <select className="input input--sel" value={a} onChange={(e) => setA(e.target.value)} aria-label="Primera persona">
            <option value="">Persona…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select className="input input--sel" value={b} onChange={(e) => setB(e.target.value)} aria-label="Segunda persona">
            <option value="">…y persona</option>
            {people
              .filter((p) => p.id !== a)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="btn btn--line"
            disabled={busy || !a || !b || a === b}
            onClick={async () => {
              const r = await save([...exclusions, [a, b]], 'Pareja agregada');
              if (r.ok) {
                setA('');
                setB('');
              }
            }}
          >
            Agregar pareja
          </button>
        </div>
      )}
    </section>
  );
}

function Danger({ pass, busy, run, setAsk, code }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [n1, setN1] = useState('');
  const [n2, setN2] = useState('');

  const changePass = async (e) => {
    e.preventDefault();
    if (n1.length < 8) return toast('Mínimo 8 caracteres.', 'err');
    if (n1 !== n2) return toast('Las dos contraseñas no coinciden.', 'err');
    const r = await safe('admin_pass', pass, n1);
    if (r.ok) {
      toast('Contraseña cambiada. Las demás sesiones de organizador se cerraron.');
      setN1('');
      setN2('');
    } else toast(errText(r), 'err');
    return undefined;
  };

  return (
    <section className="card card--quiet">
      <div className="card__head">
        <h2 className="card__title">Ajustes delicados</h2>
        <button type="button" className="linkbtn" onClick={() => setOpen((v) => !v)}>
          {open ? 'Cerrar' : 'Abrir'}
        </button>
      </div>
      {open && (
        <div className="stack">
          <form className="stack" onSubmit={changePass}>
            <h3 className="sub">Cambiar contraseña</h3>
            <div className="grid2">
              <input className="input" type="password" autoComplete="new-password" placeholder="Nueva" value={n1} onChange={(e) => setN1(e.target.value)} />
              <input className="input" type="password" autoComplete="new-password" placeholder="Otra vez" value={n2} onChange={(e) => setN2(e.target.value)} />
            </div>
            <div className="row row--end">
              <button type="submit" className="btn btn--line" disabled={busy || !n1}>
                Cambiar
              </button>
            </div>
          </form>
          <div className="divider" />
          <h3 className="sub">Código de la liga: {code}</h3>
          <p className="muted">Si la liga se fue a donde no debía, genera otro. La liga vieja deja de servir para todos: hay que mandar la nueva. Nadie pierde su PIN ni su ficha.</p>
          <div className="row">
            <button
              type="button"
              className="btn btn--line"
              disabled={busy}
              onClick={() =>
                setAsk({
                  title: '¿Generar un código nuevo?',
                  body: 'La liga que ya mandaste deja de funcionar para todos, también para quien ya entró. Tendrás que mandar la nueva; nadie pierde su PIN ni su ficha.',
                  yes: 'Generar',
                  go: () => run('admin_new_code', [], 'Código nuevo listo. Copia la liga otra vez.'),
                })
              }
            >
              Generar código nuevo
            </button>
          </div>
          <div className="divider" />
          <h3 className="sub">Empezar de cero</h3>
          <p className="muted">Borra la lista, las fichas, el sorteo y las preguntas. Se conservan los datos del evento. No se puede deshacer.</p>
          <div className="row">
            <button
              type="button"
              className="btn btn--danger"
              disabled={busy}
              onClick={() =>
                setAsk({
                  title: '¿Borrar todo y empezar de cero?',
                  body: 'Se borran todas las personas, sus fichas, el sorteo y las preguntas. No se puede deshacer.',
                  yes: 'Borrar todo',
                  danger: true,
                  word: 'BORRAR',
                  go: () => run('admin_wipe', ['BORRAR'], 'Todo borrado. La liga cambió.'),
                })
              }
            >
              Borrar todo
            </button>
            {DEMO && (
              <button
                type="button"
                className="btn btn--line"
                onClick={async () => {
                  await resetDemo();
                  window.location.reload();
                }}
              >
                Reiniciar la demo
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
