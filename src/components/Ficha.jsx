import { useState } from 'react';
import { Chips } from '../ui.jsx';
import { COLORS, DRINKS, SIZES, fichaEmpty } from '../lib.js';

const blank = { tipos: [], size: '', colors: [], drinks: [], avoid: '', note: '', link: '' };

export function FichaForm({ cfg, initial, submitLabel, onSubmit, onCancel, busy }) {
  const [f, setF] = useState({ ...blank, ...(initial || {}) });
  const [err, setErr] = useState('');
  const set = (k) => (v) => {
    setF((x) => ({ ...x, [k]: v }));
    setErr('');
  };

  const submit = (e) => {
    e.preventDefault();
    if (!f.tipos.length && !f.note.trim()) {
      setErr('Elige al menos un tipo o escribe una nota, para que quien te regale tenga de dónde agarrarse.');
      return;
    }
    const link = f.link.trim();
    if (link && !/^https?:\/\//i.test(link)) {
      setErr('La liga debe empezar con https://');
      return;
    }
    onSubmit({ ...f, link });
  };

  return (
    <form className="ficha" onSubmit={submit}>
      <fieldset className="field">
        <legend className="field__label">¿Qué te late?</legend>
        <Chips options={cfg.tipos || []} value={f.tipos} onChange={set('tipos')} multi />
      </fieldset>

      {cfg.ask_size !== false && (
        <fieldset className="field">
          <legend className="field__label">¿De qué tamaño?</legend>
          <Chips
            options={SIZES}
            value={f.size}
            onChange={set('size')}
            renderOption={(o) => (
              <>
                {o.k}
                {o.hint && <small>{o.hint}</small>}
              </>
            )}
          />
        </fieldset>
      )}

      {cfg.ask_colors !== false && (
        <fieldset className="field">
          <legend className="field__label">Colores que te gustan</legend>
          <Chips
            options={COLORS}
            value={f.colors}
            onChange={set('colors')}
            multi
            renderOption={(o) => (
              <>
                <span className="swatch" style={{ background: o.c }} />
                {o.k}
              </>
            )}
          />
        </fieldset>
      )}

      {cfg.ask_drinks !== false && (
        <fieldset className="field">
          <legend className="field__label">¿Qué tomas más?</legend>
          <Chips options={DRINKS} value={f.drinks} onChange={set('drinks')} multi />
        </fieldset>
      )}

      <label className="field">
        <span className="field__label">Mejor no (o ya tengo)</span>
        <input
          className="input"
          value={f.avoid}
          maxLength={240}
          placeholder="Ej. ya tengo uno negro; nada con popote"
          onChange={(e) => set('avoid')(e.target.value)}
        />
      </label>

      <label className="field">
        <span className="field__label">Algo más para quien te regale</span>
        <textarea
          className="input input--area"
          rows={3}
          value={f.note}
          maxLength={400}
          placeholder="Ej. que quepa en el portavasos del coche"
          onChange={(e) => set('note')(e.target.value)}
        />
      </label>

      <label className="field">
        <span className="field__label">Liga de ejemplo (opcional)</span>
        <input
          className="input"
          type="url"
          inputMode="url"
          value={f.link}
          maxLength={400}
          placeholder="https://…"
          onChange={(e) => set('link')(e.target.value)}
        />
      </label>

      {err && <p className="hint hint--err">{err}</p>}

      <div className="row row--end">
        {onCancel && (
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancelar
          </button>
        )}
        <button type="submit" className="btn btn--gold btn--big" disabled={busy}>
          {busy ? 'Guardando…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function FichaView({ ficha, emptyText }) {
  const f = ficha || {};
  if (fichaEmpty(f)) return <p className="muted">{emptyText}</p>;
  const colorOf = (k) => (COLORS.find((c) => c.k === k) || {}).c || '#888';
  return (
    <dl className="fv">
      {f.tipos && f.tipos.length > 0 && (
        <div className="fv__row">
          <dt>Tipo</dt>
          <dd className="tags">
            {f.tipos.map((t) => (
              <span key={t} className="tag tag--gold">
                {t}
              </span>
            ))}
          </dd>
        </div>
      )}
      {f.size && (
        <div className="fv__row">
          <dt>Tamaño</dt>
          <dd>
            {f.size}
            {(SIZES.find((s) => s.k === f.size) || {}).hint ? (
              <small> · {(SIZES.find((s) => s.k === f.size) || {}).hint}</small>
            ) : null}
          </dd>
        </div>
      )}
      {f.colors && f.colors.length > 0 && (
        <div className="fv__row">
          <dt>Colores</dt>
          <dd className="tags">
            {f.colors.map((c) => (
              <span key={c} className="tag">
                <span className="swatch" style={{ background: colorOf(c) }} />
                {c}
              </span>
            ))}
          </dd>
        </div>
      )}
      {f.drinks && f.drinks.length > 0 && (
        <div className="fv__row">
          <dt>Bebida</dt>
          <dd>{f.drinks.join(', ')}</dd>
        </div>
      )}
      {f.avoid && (
        <div className="fv__row">
          <dt>Mejor no</dt>
          <dd>{f.avoid}</dd>
        </div>
      )}
      {f.note && (
        <div className="fv__row">
          <dt>Nota</dt>
          <dd className="fv__note">“{f.note}”</dd>
        </div>
      )}
      {f.link && (
        <div className="fv__row">
          <dt>Ejemplo</dt>
          <dd>
            <a href={f.link} target="_blank" rel="noopener noreferrer nofollow" className="link">
              Abrir su liga ↗
            </a>
          </dd>
        </div>
      )}
    </dl>
  );
}
