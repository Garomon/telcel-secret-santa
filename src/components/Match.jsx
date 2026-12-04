import { useState } from 'react';
import { FichaView } from './Ficha.jsx';
import { useStore } from '../store.jsx';
import { useToast } from '../ui.jsx';
import { budgetText, errText, fichaEmpty, ideaLinks } from '../lib.js';
import { celebrate } from './Reveal.jsx';

// Lo que ve quien regala: a quién, qué quiere, ideas, preguntas anónimas y «ya lo tengo».
export function MatchCard({ startShown = false }) {
  const { match, event, me, outbox, setReady, ask } = useStore();
  const toast = useToast();
  const [shown, setShown] = useState(startShown);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  if (!match) return null;

  const links = ideaLinks(match.ficha, event);
  const budget = budgetText(event.budget_min, event.budget_max);

  const send = async (e) => {
    e.preventDefault();
    if (!q.trim() || busy) return;
    setBusy(true);
    const r = await ask(q.trim());
    setBusy(false);
    if (r.ok) {
      setQ('');
      toast('Pregunta enviada. No sabrá que fuiste tú.');
    } else toast(errText(r), 'err');
  };

  const toggleReady = async () => {
    const next = !me.ready;
    const r = await setReady(next);
    if (r.ok && next) {
      celebrate();
      toast('¡Eso! Ya quedó anotado.');
    } else if (!r.ok) toast(errText(r), 'err');
  };

  return (
    <section className="card card--match">
      <p className="kicker kicker--plain">Te toca regalarle a</p>
      <button
        type="button"
        className={'secret' + (shown ? ' is-shown' : '')}
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Ocultar el nombre' : 'Ver el nombre'}
      >
        <span className="secret__name">{match.name}</span>
        <span className="secret__hint">{shown ? 'toca para ocultar' : 'toca para ver · cuida que nadie mire'}</span>
      </button>

      {shown && (
        <>
          <div className="divider" />
          <h3 className="sub">Lo que pidió</h3>
          <FichaView
            ficha={match.ficha}
            emptyText="Todavía no llena su ficha. Vuelve en un rato o mándale una pregunta anónima aquí abajo."
          />

          <div className="ideas">
            <span className="ideas__label">
              Ideas{budget ? ` (${budget})` : ''}
              {!fichaEmpty(match.ficha) && <small> · «{links.q}»</small>}
            </span>
            <div className="row">
              <a className="btn btn--line" href={links.amazon} target="_blank" rel="noopener noreferrer">
                Buscar en Amazon ↗
              </a>
              <a className="btn btn--line" href={links.meli} target="_blank" rel="noopener noreferrer">
                Mercado Libre ↗
              </a>
            </div>
          </div>

          <div className="divider" />
          <h3 className="sub">Pregúntale sin que sepa quién eres</h3>
          {outbox.length > 0 && (
            <ul className="qa">
              {outbox.map((x) => (
                <li key={x.id} className="qa__item">
                  <p className="qa__q">{x.q}</p>
                  <p className={'qa__a' + (x.a ? '' : ' qa__a--wait')}>{x.a || 'Aún no contesta'}</p>
                </li>
              ))}
            </ul>
          )}
          <form className="ask" onSubmit={send}>
            <input
              className="input"
              value={q}
              maxLength={240}
              placeholder="Ej. ¿lo quieres con asa o sin asa?"
              onChange={(e) => setQ(e.target.value)}
            />
            <button type="submit" className="btn btn--gold" disabled={busy || !q.trim()}>
              Enviar
            </button>
          </form>
        </>
      )}

      <div className="divider" />
      <button type="button" className={'ready' + (me.ready ? ' is-on' : '')} onClick={toggleReady} aria-pressed={me.ready}>
        <span className="ready__box">{me.ready ? '✓' : ''}</span>
        <span>
          <b>{me.ready ? 'Ya tengo su regalo' : '¿Ya tienes su regalo?'}</b>
          <small>{me.ready ? 'El equipo ve que ya estás listo (no para quién).' : 'Márcalo cuando lo compres.'}</small>
        </span>
      </button>
    </section>
  );
}

// Preguntas anónimas que le hicieron a esta persona.
export function Inbox() {
  const { inbox, answer } = useStore();
  const toast = useToast();
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(null);
  if (!inbox.length) return null;

  const send = async (id) => {
    const t = (drafts[id] || '').trim();
    if (!t) return;
    setBusy(id);
    const r = await answer(id, t);
    setBusy(null);
    if (r.ok) {
      setDrafts((d) => ({ ...d, [id]: '' }));
      toast('Respuesta enviada.');
    } else toast(errText(r), 'err');
  };

  const pending = inbox.filter((x) => !x.a).length;

  return (
    <section className="card">
      <div className="card__head">
        <h2 className="card__title">Quien te regala pregunta</h2>
        {pending > 0 && <span className="count count--alert">{pending} sin contestar</span>}
      </div>
      <ul className="qa">
        {inbox.map((x) => (
          <li key={x.id} className="qa__item">
            <p className="qa__q">{x.q}</p>
            {x.a ? (
              <p className="qa__a">{x.a}</p>
            ) : (
              <form
                className="ask"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(x.id);
                }}
              >
                <input
                  className="input"
                  value={drafts[x.id] || ''}
                  maxLength={240}
                  placeholder="Tu respuesta"
                  onChange={(e) => setDrafts((d) => ({ ...d, [x.id]: e.target.value }))}
                />
                <button type="submit" className="btn btn--gold" disabled={busy === x.id || !(drafts[x.id] || '').trim()}>
                  Contestar
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
