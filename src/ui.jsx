// Piezas chicas de interfaz que se usan en todas las pantallas.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DEMO, DEMO_PASS, DEMO_PIN, leaveDemo } from './api.js';
import { initials } from './lib.js';

// ── Avisos ──
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const seq = useRef(0);
  const push = useCallback((text, kind = 'ok') => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-2), { id, text, kind }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              className={'toast toast--' + t.kind}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

// ── Hoja que sube desde abajo (en compu queda centrada) ──
export function Sheet({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="sheet__veil"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className={'sheet' + (wide ? ' sheet--wide' : '')}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          >
            <div className="sheet__head">
              <h3 className="sheet__title">{title}</h3>
              <button type="button" className="iconbtn" onClick={onClose} aria-label="Cerrar">
                ✕
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Confirmación ──
export function Confirm({ open, title, body, yes = 'Sí', no = 'Cancelar', danger, word, onYes, onClose, busy }) {
  // Quien lo usa le pone `key` distinto por pregunta, así lo escrito no se arrastra.
  const [typed, setTyped] = useState('');
  const blocked = Boolean(word) && typed.trim() !== word;
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stack">
        {body && <div className="muted">{body}</div>}
        {word && (
          <label className="field">
            <span className="field__label">Escribe {word} para confirmar</span>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" />
          </label>
        )}
        <div className="row row--end">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {no}
          </button>
          <button
            type="button"
            className={'btn ' + (danger ? 'btn--danger' : 'btn--gold')}
            disabled={blocked || busy}
            onClick={onYes}
          >
            {busy ? 'Un momento…' : yes}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// ── PIN de 4 números ──
export function PinInput({ value, onChange, label, autoFocus, error }) {
  const ref = useRef(null);
  useEffect(() => {
    if (autoFocus && ref.current) ref.current.focus();
  }, [autoFocus, label]);
  return (
    <label className={'pin' + (error ? ' pin--error' : '')}>
      <span className="pin__label">{label}</span>
      <span className="pin__wrap">
        <span className="pin__boxes" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={'pin__box' + (value.length > i ? ' is-on' : '') + (value.length === i ? ' is-cur' : '')}
            >
              {value.length > i ? '•' : ''}
            </span>
          ))}
        </span>
        <input
          ref={ref}
          className="pin__input"
          type="tel"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={4}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        />
      </span>
    </label>
  );
}

// ── Círculo con iniciales ──
export function Avatar({ name, state, size = 46 }) {
  return (
    <span className={'avatar' + (state ? ' avatar--' + state : '')} style={{ '--s': size + 'px' }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

// ── Opciones tipo ficha (una o varias) ──
export function Chips({ options, value, onChange, multi, renderOption }) {
  const isOn = (k) => (multi ? value.includes(k) : value === k);
  const toggle = (k) => {
    if (multi) onChange(isOn(k) ? value.filter((x) => x !== k) : [...value, k]);
    else onChange(isOn(k) ? '' : k);
  };
  return (
    <div className="chips" role="group">
      {options.map((o) => {
        const k = typeof o === 'string' ? o : o.k;
        return (
          <button
            key={k}
            type="button"
            className={'chip' + (isOn(k) ? ' is-on' : '')}
            aria-pressed={isOn(k)}
            onClick={() => toggle(k)}
          >
            {renderOption ? renderOption(o) : k}
          </button>
        );
      })}
    </div>
  );
}

// ── Franja del modo demo ──
export function DemoBar() {
  if (!DEMO) return null;
  return (
    <div className="demobar">
      <span>
        <b>Modo demo</b> · datos de mentira · PIN de todos: <b>{DEMO_PIN}</b> · organizador: <b>{DEMO_PASS}</b>
      </span>
      {!import.meta.env.DEV && (
        <button type="button" className="demobar__x" onClick={leaveDemo}>
          Salir
        </button>
      )}
    </div>
  );
}

// ── Fondo: luces doradas y nieve muy leve ──
export function Backdrop() {
  const dots = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        left: (i * 37 + 11) % 100,
        size: 2 + ((i * 7) % 5),
        dur: 9 + ((i * 5) % 11),
        delay: -((i * 3) % 17),
        gold: i % 3 === 0,
      })),
    [],
  );
  return (
    <div className="backdrop" aria-hidden="true">
      {dots.map((d, i) => (
        <span
          key={i}
          className={'flake' + (d.gold ? ' flake--gold' : '')}
          style={{
            left: d.left + '%',
            width: d.size,
            height: d.size,
            animationDuration: d.dur + 's',
            animationDelay: d.delay + 's',
          }}
        />
      ))}
    </div>
  );
}
