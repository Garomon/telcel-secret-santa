import { useState } from 'react';
import { Avatar, PinInput, Sheet } from '../ui.jsx';
import { errText } from '../lib.js';
import { useStore } from '../store.jsx';

function stateOf(p, drawn) {
  if (drawn) {
    if (!p.in_draw) return { key: 'out', label: 'no entró' };
    if (p.ready) return { key: 'ready', label: 'regalo listo' };
    return { key: 'in', label: 'buscando regalo' };
  }
  if (p.confirmed) return { key: 'ok', label: 'confirmó' };
  if (p.claimed) return { key: 'half', label: 'falta su ficha' };
  return { key: 'none', label: 'sin entrar' };
}

// El equipo. Con `pick` cada nombre es un botón para entrar.
export default function Team({ pick = false }) {
  const { people, event, me } = useStore();
  const [target, setTarget] = useState(null);
  const drawn = Boolean(event && event.drawn);
  const total = people.length;
  const confirmed = people.filter((p) => p.confirmed).length;
  const inDraw = people.filter((p) => p.in_draw).length;
  const ready = people.filter((p) => p.ready).length;
  const done = drawn ? ready : confirmed;
  const base = drawn ? inDraw : total;
  const pct = base ? Math.round((done / base) * 100) : 0;

  if (!total) {
    return (
      <section className="card">
        <h2 className="card__title">El equipo</h2>
        <p className="muted">Todavía no hay nadie en la lista. Quien organiza la está armando.</p>
      </section>
    );
  }

  return (
    <section className="card card--team">
      {pick && <img className="renato" src="/renato.png" alt="" aria-hidden="true" />}
      <div className="card__head">
        <h2 className="card__title">{pick ? '¿Quién eres?' : 'El equipo'}</h2>
        {!pick && (
          <span className="count">
            <b>{done}</b> de {base} {drawn ? 'regalos listos' : 'confirmados'}
          </span>
        )}
      </div>
      {pick && (
        <p className="muted">
          Toca tu nombre. La primera vez creas un PIN de 4 números; con ese entras después desde cualquier lado.
        </p>
      )}
      <div className="bar" aria-hidden="true">
        <span className="bar__fill" style={{ width: pct + '%' }} />
      </div>
      <ul className="team">
        {people.map((p) => {
          const s = stateOf(p, drawn);
          const mine = me && me.id === p.id;
          const inner = (
            <>
              <Avatar name={p.name} state={s.key} />
              <span className="team__name">
                {p.name}
                {mine ? ' (tú)' : ''}
              </span>
              <span className="team__state">{pick && !p.claimed ? 'crear PIN' : pick ? 'entrar' : s.label}</span>
            </>
          );
          return (
            <li key={p.id}>
              {pick ? (
                <button type="button" className="team__item team__item--btn" onClick={() => setTarget(p)}>
                  {inner}
                </button>
              ) : (
                <div className={'team__item' + (mine ? ' is-me' : '')}>{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
      {pick && <PinSheet person={target} onClose={() => setTarget(null)} />}
    </section>
  );
}

function PinSheet({ person, onClose }) {
  const { claim, login } = useStore();
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [seenId, setSeenId] = useState(null);

  if (person && person.id !== seenId) {
    setSeenId(person.id);
    setPin('');
    setFirst('');
    setErr('');
  }
  if (!person && seenId) setSeenId(null);

  const creating = person && !person.claimed;
  const repeating = creating && first.length === 4;

  const submit = async (value) => {
    if (busy) return;
    if (creating && !repeating) {
      setFirst(value);
      setPin('');
      setErr('');
      return;
    }
    if (creating && value !== first) {
      setErr('No coinciden. Empieza otra vez.');
      setFirst('');
      setPin('');
      return;
    }
    setBusy(true);
    const r = creating ? await claim(person.id, value) : await login(person.id, value);
    setBusy(false);
    if (r.ok) {
      onClose();
      setTimeout(() => {
        const el = document.querySelector('.hello');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return;
    }
    setErr(errText(r));
    setPin('');
    if (creating) setFirst('');
  };

  const onChange = (v) => {
    setPin(v);
    if (err) setErr('');
    if (v.length === 4) submit(v);
  };

  const label = !person
    ? ''
    : creating
      ? repeating
        ? 'Repite tu PIN'
        : 'Crea tu PIN de 4 números'
      : 'Escribe tu PIN';

  return (
    <Sheet open={Boolean(person)} onClose={onClose} title={person ? `Hola, ${person.name}` : ''}>
      {person && (
        <div className="stack stack--center">
          <PinInput value={pin} onChange={onChange} label={label} autoFocus error={Boolean(err)} />
          <p className={'hint' + (err ? ' hint--err' : '')} aria-live="polite">
            {busy
              ? 'Un momento…'
              : err ||
                (creating
                  ? 'Sólo tú lo vas a saber. Ni quien organiza lo puede ver.'
                  : 'El que creaste la primera vez. Si lo olvidaste, pídele a quien organiza que libere tu nombre.')}
          </p>
        </div>
      )}
    </Sheet>
  );
}
