import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { DEMO, ensureDemo, rpc } from '../api.js';
import { errText } from '../lib.js';
import { celebrate } from '../components/Reveal.jsx';

const PASS_KEY = 'ix_admin';
const STEP_KEY = 'ix_fiesta_step';
const SIG_KEY = 'ix_fiesta_sig';

async function safe(fn, ...args) {
  try {
    return await rpc(fn, ...args);
  } catch {
    return { ok: false, error: 'network' };
  }
}

// Huella corta del sorteo: sirve para saber si cambió, sin guardar la cadena en el navegador.
function fingerprint(chain) {
  let h = 5381;
  const t = chain.join('>');
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return String(h);
}

// Para proyectar el día del intercambio: ruleta de quién empieza y entrega en cadena.
export default function Fiesta() {
  const [pass, setPass] = useState(() => sessionStorage.getItem(PASS_KEY) || '');
  const [typed, setTyped] = useState('');
  const [chain, setChain] = useState(null);
  const [closed, setClosed] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // paso: -1 = ruleta · 0..n-1 = entrega i · n = final
  const [step, setStep] = useState(() => Number(sessionStorage.getItem(STEP_KEY) ?? -1));
  const [shown, setShown] = useState(false);
  const [spin, setSpin] = useState(null);
  const timer = useRef(0);

  const load = useCallback(async (p, open) => {
    if (!p) return;
    setBusy(true);
    if (DEMO) {
      try {
        await ensureDemo();
      } catch {
        /* se reporta abajo */
      }
    }
    const r = await safe('admin_party', p, open);
    setBusy(false);
    if (r.ok) {
      // Si el sorteo cambió desde la última vez, se empieza otra vez por la ruleta.
      const sig = fingerprint(r.chain);
      if (sessionStorage.getItem(SIG_KEY) !== sig) {
        sessionStorage.setItem(SIG_KEY, sig);
        setStep(-1);
        setShown(false);
      }
      setChain(r.chain);
      setClosed(false);
      setErr('');
      sessionStorage.setItem(PASS_KEY, p);
      setPass(p);
    } else if (r.error === 'closed') {
      setClosed(true);
      setErr('');
      sessionStorage.setItem(PASS_KEY, p);
      setPass(p);
    } else {
      setErr(errText(r));
      if (r.error === 'bad_pass' || r.error === 'locked' || r.error === 'no_admin') {
        sessionStorage.removeItem(PASS_KEY);
        setPass('');
      }
    }
  }, []);

  useEffect(() => {
    if (pass) load(pass, false);
    return () => clearInterval(timer.current);
    // sólo al montar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sessionStorage.setItem(STEP_KEY, String(step));
  }, [step]);

  const n = chain ? chain.length : 0;

  const roulette = () => {
    if (spin !== null || !n) return;
    let i = 0;
    let delay = 70;
    const total = n * 3 + Math.max(0, n - 1);
    const tick = () => {
      setSpin(chain[(n - (total % n) + i) % n]);
      i += 1;
      if (i > total) {
        setSpin(chain[0]);
        timer.current = setTimeout(() => {
          setSpin(null);
          setStep(0);
          setShown(false);
          celebrate();
        }, 900);
        return;
      }
      delay = i > total - 6 ? delay * 1.32 : delay;
      timer.current = setTimeout(tick, delay);
    };
    tick();
  };

  const next = useCallback(() => {
    if (!chain || spin !== null) return;
    if (step < 0 || step >= n) return;
    if (!shown) {
      setShown(true);
      if (step === n - 1) celebrate();
      return;
    }
    setShown(false);
    setStep((s) => s + 1);
    if (step + 1 >= n) celebrate();
  }, [chain, spin, step, n, shown]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') {
        if (e.target && /INPUT|TEXTAREA|BUTTON|A/.test(e.target.tagName)) return;
        e.preventDefault();
        next();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next]);

  // 1 · contraseña
  if (!pass) {
    return (
      <main className="page page--center">
        <section className="card stack gate">
          <p className="kicker kicker--plain">Modo fiesta</p>
          <h1 className="gate__title">Contraseña de quien organiza</h1>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !typed) return;
              setBusy(true);
              const r = await safe('admin_login', typed);
              setBusy(false);
              if (!r.ok) {
                setErr(errText(r));
                return;
              }
              setTyped('');
              load(r.token, false);
            }}
          >
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              aria-label="Contraseña"
              value={typed}
              autoFocus
              onChange={(e) => setTyped(e.target.value)}
            />
            {err && <p className="hint hint--err">{err}</p>}
            <button type="submit" className="btn btn--gold btn--big" disabled={busy || !typed}>
              {busy ? 'Revisando…' : 'Entrar'}
            </button>
          </form>
          <Link to="/" className="linkbtn">
            ← Volver
          </Link>
        </section>
      </main>
    );
  }

  // 2 · todavía cerrado, o sin sorteo
  if (!chain) {
    return (
      <main className="page page--center">
        <section className="card stack gate">
          <p className="kicker kicker--plain">Modo fiesta</p>
          {closed ? (
            <>
              <h1 className="gate__title">¿Ya es la hora del intercambio?</h1>
              <p className="muted">
                Al abrirlo, esta pantalla va mostrando quién le regala a quién. Queda registrada la hora y todos la
                ven en la página, así que ábrelo sólo cuando ya estén todos con su regalo en la mano.
              </p>
              <button type="button" className="btn btn--gold btn--big" disabled={busy} onClick={() => load(pass, true)}>
                {busy ? 'Abriendo…' : 'Abrir el modo fiesta'}
              </button>
            </>
          ) : (
            <>
              <h1 className="gate__title">{err || 'Cargando…'}</h1>
              {err && (
                <button type="button" className="btn btn--gold" onClick={() => load(pass, false)}>
                  Reintentar
                </button>
              )}
            </>
          )}
          <Link to="/admin" className="linkbtn">
            ← Volver a organizar
          </Link>
        </section>
      </main>
    );
  }

  const giver = step >= 0 && step < n ? chain[step] : null;
  const receiver = giver ? chain[(step + 1) % n] : null;

  return (
    <main className="fiesta" onClick={step >= 0 && step < n ? next : undefined}>
      <div className="fiesta__top">
        <Link to="/admin" className="linkbtn" onClick={(e) => e.stopPropagation()}>
          ← Organizar
        </Link>
        {step >= 0 && step < n && (
          <span className="fiesta__count">
            {step + 1} de {n}
          </span>
        )}
      </div>

      <AnimatePresence mode="wait">
        {step < 0 && (
          <motion.div key="ruleta" className="fiesta__stage" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <p className="fiesta__kicker">¿Quién empieza?</p>
            <div className={'fiesta__name' + (spin ? ' is-spin' : ' is-idle')}>{spin || '?'}</div>
            <button
              type="button"
              className="btn btn--gold btn--huge"
              disabled={spin !== null}
              onClick={(e) => {
                e.stopPropagation();
                roulette();
              }}
            >
              {spin ? 'Girando…' : 'Girar la ruleta'}
            </button>
          </motion.div>
        )}

        {giver && (
          <motion.div
            key={'t' + step}
            className="fiesta__stage"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.35 }}
          >
            <p className="fiesta__kicker">{step === 0 ? 'Empieza' : 'Ahora entrega'}</p>
            <div className="fiesta__name">{giver}</div>
            <p className="fiesta__kicker fiesta__kicker--to">le regala a…</p>
            <div className={'fiesta__to' + (shown ? ' is-shown' : '')}>
              {shown ? (
                <motion.span
                  initial={{ opacity: 0, scale: 0.5, rotate: -8 }}
                  animate={{ opacity: 1, scale: 1, rotate: -2 }}
                  transition={{ type: 'spring', stiffness: 240, damping: 15 }}
                >
                  {receiver}
                </motion.span>
              ) : (
                <span className="fiesta__q">?</span>
              )}
            </div>
            <button
              type="button"
              className="btn btn--gold btn--huge"
              onClick={(e) => {
                e.stopPropagation();
                next();
              }}
            >
              {!shown ? 'Destapar' : step === n - 1 ? 'Cerrar el círculo' : `Sigue ${receiver}`}
            </button>
            <p className="fiesta__hint">Espacio, flecha o un toque para avanzar</p>
          </motion.div>
        )}

        {step >= n && (
          <motion.div key="fin" className="fiesta__stage" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
            <p className="fiesta__kicker">Se cerró el círculo</p>
            <div className="fiesta__name">¡Feliz intercambio!</div>
            <div className="row">
              <button
                type="button"
                className="btn btn--line"
                onClick={() => {
                  setStep(-1);
                  setShown(false);
                }}
              >
                Volver a empezar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
