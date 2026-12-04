import { useEffect, useState } from 'react';
import Thermos from './Thermos.jsx';
import { budgetText, countdownText, fmtDayShort, fmtTime } from '../lib.js';

const IcoCal = () => (
  <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
    <rect x="3.5" y="5.5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3.5v4M16 3.5v4" />
  </svg>
);
const IcoClock = () => (
  <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);
const IcoPin = () => (
  <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
    <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.900-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </svg>
);

export default function Hero({ event, skew = 0, compact = false }) {
  // El reloj local se refresca cada minuto; `skew` lo alinea con el del servidor.
  const [base, setBase] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setBase(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const now = base + skew;

  const name = (event.name || '').trim();
  const cut = name.indexOf(' ');
  const first = cut > 0 ? name.slice(0, cut) : '';
  const rest = cut > 0 ? name.slice(cut + 1) : name;
  const cd = countdownText(event.date, now);
  const budget = budgetText(event.budget_min, event.budget_max);

  return (
    <header className={'hero' + (compact ? ' hero--compact' : '')}>
      <div className="hero__frame" aria-hidden="true" />
      <div className="hero__text">
        <p className="kicker">
          <span className="kicker__line" />
          <span className="kicker__txt">Edición {event.theme}</span>
          {event.emoji && <span className="emoji">{event.emoji + '\uFE0F'}</span>}
          <span className="kicker__line" />
        </p>
        <h1 className="hero__title">
          {first && <span className="hero__script">{first}</span>}
          <span className="hero__gold">{rest}</span>
        </h1>
        {event.desc && !compact && <p className="hero__desc">{event.desc}</p>}
      </div>

      <Thermos className="hero__thermos" />

      {!compact && (
        <>
          <div className="facts">
            <div className="fact">
              <IcoCal />
              <span className="fact__v">{event.date ? fmtDayShort(event.date) : 'Fecha por definir'}</span>
            </div>
            <div className="fact">
              <IcoClock />
              <span className="fact__v">{event.date ? fmtTime(event.date) : '—'}</span>
            </div>
            <div className="fact">
              <IcoPin />
              <span className="fact__v">{event.place || 'Lugar por definir'}</span>
            </div>
          </div>
          <div className="hero__meta">
            {cd && (
              <div className="pill pill--count">
                <b>{cd.big}</b>
                <span>{cd.small}</span>
              </div>
            )}
            <div className="pill">
              <span>Regalo</span>
              <b>{budget || 'monto por definir'}</b>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
