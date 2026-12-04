import { useState } from 'react';
import { Link } from 'react-router-dom';
import Hero from '../components/Hero.jsx';
import Team from '../components/Team.jsx';
import Reveal from '../components/Reveal.jsx';
import { FichaForm, FichaView } from '../components/Ficha.jsx';
import { Inbox, MatchCard } from '../components/Match.jsx';
import { Confirm, useToast } from '../ui.jsx';
import { useStore } from '../store.jsx';
import { errText, fmtStamp } from '../lib.js';

export default function Home() {
  const s = useStore();

  if (s.phase === 'loading') {
    return (
      <main className="page page--center">
        <div className="loader" aria-label="Cargando" />
      </main>
    );
  }
  if (s.phase === 'error') {
    return (
      <main className="page page--center">
        <section className="card stack stack--center">
          <h2 className="card__title">No pude conectar</h2>
          <p className="muted">Revisa tu internet e intenta otra vez.</p>
          <button type="button" className="btn btn--gold" onClick={s.refresh}>
            Reintentar
          </button>
        </section>
      </main>
    );
  }
  if (s.phase === 'gate') return <Gate />;

  const { event, me } = s;
  return (
    <main className="page">
      <Hero event={event} skew={s.skew} />
      {s.offline && <p className="banner">Sin conexión. Lo que ves puede estar atrasado.</p>}
      {me ? <Mine /> : <Team pick />}
      {me && <Team />}
      {event.rules && (
        <section className="card">
          <h2 className="card__title">Reglas</h2>
          <p className="rules">{event.rules}</p>
        </section>
      )}
      <FairPlay />
      <footer className="foot">
        <span>Hecho con cariño para el equipo</span>
        <Link to="/admin" className="foot__link">
          Organizar
        </Link>
      </footer>
    </main>
  );
}

// Todo lo que podría delatar el sorteo deja huella aquí, a la vista de todos.
function FairPlay() {
  const { event, people, exclusions } = useStore();
  const resets = people.filter((p) => p.pin_reset_at);
  const items = [];
  if (event.draws > 1) {
    items.push(`El sorteo se ha hecho ${event.draws} veces (se repitió ${event.draws - 1}).`);
  }
  if (exclusions.length) {
    items.push(`No se regalan entre sí: ${exclusions.map(([a, b]) => `${a} y ${b}`).join('; ')}.`);
  }
  resets.forEach((p) => {
    items.push(`Quien organiza liberó el PIN de ${p.name} el ${fmtStamp(p.pin_reset_at)}, ya con el sorteo hecho.`);
  });
  if (event.party_opened_at) {
    items.push(`Quien organiza abrió el modo fiesta el ${fmtStamp(event.party_opened_at)}.`);
  }
  if (!items.length) return null;
  return (
    <section className="card card--quiet fair">
      <h2 className="sub">Juego limpio</h2>
      <ul className="fair__list">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p className="hint">
        Nadie ve el sorteo completo. Lo único que podría delatarlo queda anotado aquí, para que todos lo vean.
      </p>
    </section>
  );
}

function Gate() {
  const { enterCode } = useStore();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await enterCode(code);
    setBusy(false);
    if (!r.ok) setErr(errText(r));
  };
  return (
    <main className="page page--center">
      <section className="card stack stack--center gate">
        <p className="kicker kicker--plain">Intercambio</p>
        <h1 className="gate__title">¿Traes el código?</h1>
        <p className="muted">
          Viene en la liga que mandaron al grupo. Si abriste la página sin esa liga, escribe aquí las 6 letras.
        </p>
        <form className="stack stack--center" onSubmit={submit}>
          <input
            className="input input--code"
            value={code}
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck="false"
            placeholder="······"
            aria-label="Código del intercambio"
            onChange={(e) => {
              setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
              setErr('');
            }}
          />
          {err && <p className="hint hint--err">{err}</p>}
          <button type="submit" className="btn btn--gold btn--big" disabled={busy || code.length < 6}>
            {busy ? 'Revisando…' : 'Entrar'}
          </button>
        </form>
        <Link to="/admin" className="linkbtn">
          Soy quien organiza
        </Link>
      </section>
    </main>
  );
}

function Mine() {
  const { me, match, event, people, saveFicha, reveal, logout } = useStore();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const drawn = Boolean(event.drawn);
  const pending = people.filter((p) => !p.confirmed).length;

  const save = async (ficha, confirm, msg) => {
    setBusy(true);
    const r = await saveFicha(ficha, confirm);
    setBusy(false);
    if (r.ok) {
      setEditing(false);
      toast(msg);
    } else toast(errText(r), 'err');
    return r;
  };

  const head = (
    <div className="hello">
      <span>
        Hola, <b>{me.name}</b>
      </span>
      <button type="button" className="linkbtn" onClick={logout}>
        Salir
      </button>
    </div>
  );

  // 1 · Hay sorteo y le tocó alguien
  if (drawn && match) {
    const showReveal = !me.revealed || opening;
    return (
      <>
        {head}
        {showReveal ? (
          <Reveal
            name={match.name}
            onOpened={() => {
              setOpening(true);
              setFresh(true);
              reveal();
            }}
            onDone={() => setOpening(false)}
          />
        ) : (
          <MatchCard startShown={fresh} />
        )}
        <Inbox />
        <section className="card">
          <div className="card__head">
            <h2 className="card__title">Tu ficha</h2>
            {!editing && (
              <button type="button" className="linkbtn" onClick={() => setEditing(true)}>
                Editar
              </button>
            )}
          </div>
          {editing ? (
            <FichaForm
              cfg={event}
              initial={me.ficha}
              submitLabel="Guardar cambios"
              busy={busy}
              onCancel={() => setEditing(false)}
              onSubmit={(f) => save(f, null, 'Ficha actualizada. Quien te regala ya la ve.')}
            />
          ) : (
            <FichaView ficha={me.ficha} emptyText="No llenaste tu ficha. Quien te regala va a ciegas: edítala." />
          )}
        </section>
      </>
    );
  }

  // 2 · Hay sorteo pero esta persona no entró
  if (drawn) {
    return (
      <>
        {head}
        <section className="card stack">
          <h2 className="card__title">El sorteo ya se hizo</h2>
          <p className="muted">
            Se hizo sin ti porque no habías confirmado. Si quieres entrar, dile a quien organiza: hay que repetir el
            sorteo para todos.
          </p>
        </section>
      </>
    );
  }

  // 3 · Antes del sorteo, sin confirmar
  if (!me.confirmed) {
    return (
      <>
        {head}
        <section className="card">
          <p className="kicker kicker--plain">Paso 1 de 2</p>
          <h2 className="card__title card__title--big">Llena tu ficha y confirma</h2>
          <p className="muted">Con esto quien te regale le atina. Puedes cambiarla después.</p>
          <FichaForm
            cfg={event}
            initial={me.ficha}
            submitLabel="Confirmar que participo"
            busy={busy}
            onSubmit={(f) => save(f, true, '¡Ya estás dentro!')}
          />
        </section>
      </>
    );
  }

  // 4 · Confirmado, esperando el sorteo
  return (
    <>
      {head}
      <section className="card">
        <div className="okmark" aria-hidden="true">
          ✓
        </div>
        <p className="kicker kicker--plain">Paso 2 de 2</p>
        <h2 className="card__title card__title--big">Ya estás dentro</h2>
        <p className="muted">
          {pending === 0
            ? 'Ya confirmaron todos. En cuanto quien organiza haga el sorteo, aquí mismo destapas a quién le regalas.'
            : `Falta${pending === 1 ? '' : 'n'} ${pending} por confirmar. Cuando estén todos se hace el sorteo y aquí mismo destapas a quién le regalas.`}
        </p>
        <div className="divider" />
        <div className="card__head">
          <h3 className="sub">Tu ficha</h3>
          {!editing && (
            <button type="button" className="linkbtn" onClick={() => setEditing(true)}>
              Editar
            </button>
          )}
        </div>
        {editing ? (
          <FichaForm
            cfg={event}
            initial={me.ficha}
            submitLabel="Guardar cambios"
            busy={busy}
            onCancel={() => setEditing(false)}
            onSubmit={(f) => save(f, null, 'Ficha actualizada.')}
          />
        ) : (
          <>
            <FichaView ficha={me.ficha} emptyText="Tu ficha está vacía." />
            <button type="button" className="linkbtn linkbtn--quiet" onClick={() => setLeaving(true)}>
              Ya no voy a participar
            </button>
          </>
        )}
      </section>
      <Confirm
        open={leaving}
        title="¿Salirte del intercambio?"
        body="Tu ficha se queda guardada por si te arrepientes. Sólo se puede antes del sorteo."
        yes="Sí, salirme"
        danger
        busy={busy}
        onClose={() => setLeaving(false)}
        onYes={async () => {
          await save(null, false, 'Listo, ya no participas.');
          setLeaving(false);
        }}
      />
    </>
  );
}
