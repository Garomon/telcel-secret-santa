import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import Thermos from './Thermos.jsx';

const HOLD_MS = 1100;
const PARTY = ['#f3d07c', '#fff5e6', '#c7273a', '#e3b04b', '#2f8f5b'];

export function celebrate() {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  confetti({ particleCount: 90, spread: 80, startVelocity: 42, origin: { y: 0.55 }, colors: PARTY });
  setTimeout(() => confetti({ particleCount: 60, spread: 120, origin: { x: 0.2, y: 0.6 }, colors: PARTY }), 180);
  setTimeout(() => confetti({ particleCount: 60, spread: 120, origin: { x: 0.8, y: 0.6 }, colors: PARTY }), 320);
}

// Mantén presionado el termo para destaparlo y ver a quién le regalas.
export default function Reveal({ name, onOpened, onDone }) {
  const [lift, setLift] = useState(0);
  const [open, setOpen] = useState(false);
  const raf = useRef(0);
  const t0 = useRef(0);
  const fired = useRef(false);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const finish = () => {
    if (fired.current) return;
    fired.current = true;
    cancelAnimationFrame(raf.current);
    setLift(1);
    setOpen(true);
    if (navigator.vibrate) navigator.vibrate([18, 40, 30]);
    setTimeout(celebrate, 380);
    onOpened();
  };

  const start = (e) => {
    if (open) return;
    if (e && e.pointerId !== undefined && e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* nada */
      }
    }
    t0.current = performance.now();
    const step = (t) => {
      const v = Math.min(1, (t - t0.current) / HOLD_MS);
      setLift(v);
      if (v >= 1) finish();
      else raf.current = requestAnimationFrame(step);
    };
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(step);
  };

  const stop = () => {
    if (open) return;
    cancelAnimationFrame(raf.current);
    setLift(0);
  };

  return (
    <section className="card card--reveal">
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.div key="closed" className="stack stack--center" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <p className="kicker kicker--plain">Ya hay sorteo</p>
            <h2 className="reveal__title">Tu amigo secreto está en el termo</h2>
            <p className="muted">Que nadie más vea tu pantalla.</p>
          </motion.div>
        ) : (
          <motion.div
            key="open"
            className="stack stack--center"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 0.4 }}
          >
            <p className="kicker kicker--plain">Te toca regalarle a</p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="reveal__stage">
        <button
          type="button"
          className={'reveal__btn' + (lift > 0 && !open ? ' is-holding' : '')}
          aria-label="Mantén presionado para destapar el termo"
          disabled={open}
          onPointerDown={start}
          onPointerUp={stop}
          onPointerCancel={stop}
          onPointerLeave={stop}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
              e.preventDefault();
              finish();
            }
          }}
        >
          <Thermos open={open} lift={lift} className="reveal__thermos" />
          {!open && (
            <svg className="reveal__ring" viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="46" className="reveal__track" />
              <circle
                cx="50"
                cy="50"
                r="46"
                className="reveal__prog"
                style={{ strokeDashoffset: 289 - 289 * lift }}
              />
            </svg>
          )}
        </button>

        <AnimatePresence>
          {open && (
            <div className="reveal__tagwrap">
              <motion.div
                className="reveal__name"
                initial={{ opacity: 0, y: 60, scale: 0.6, rotate: -6 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotate: -2 }}
                transition={{ delay: 0.55, type: 'spring', stiffness: 220, damping: 16 }}
              >
                {name}
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {!open ? (
        <div className="stack stack--center">
          <p className="reveal__cta">Mantén presionado el termo</p>
          <button type="button" className="linkbtn" onClick={finish}>
            o destápalo con un toque
          </button>
        </div>
      ) : (
        <motion.div
          className="stack stack--center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.3, duration: 0.4 }}
        >
          <button type="button" className="btn btn--gold btn--big" onClick={onDone}>
            Ver qué pidió
          </button>
        </motion.div>
      )}
    </section>
  );
}
