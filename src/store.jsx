import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEMO, ensureDemo, getCode, getSession, rpc, setCode, setSession } from './api.js';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const POLL_MS = 10000;

export function StoreProvider({ children }) {
  const [phase, setPhase] = useState('loading'); // loading | gate | ready | error
  const [pub, setPub] = useState(null); // { event, people }
  const [mine, setMine] = useState(null); // { me, match, inbox, outbox }
  const [offline, setOffline] = useState(false);
  const [skew, setSkew] = useState(0);
  const hasData = useRef(false);
  const ctl = useRef({ running: null, next: null });

  const load = useCallback(async () => {
    try {
      if (DEMO) await ensureDemo();
      const code = getCode();
      if (!code) {
        setPhase('gate');
        return;
      }
      const st = await rpc('state', code);
      setOffline(false);
      if (!st.ok) {
        if (st.error === 'bad_code') {
          setCode('');
          hasData.current = false;
          setPub(null);
          setMine(null);
          setPhase('gate');
        } else if (!hasData.current) {
          setPhase('error');
        }
        return;
      }
      setSkew(Date.parse(st.now) - Date.now());
      setPub(st);
      hasData.current = true;
      const session = getSession();
      if (session) {
        const m = await rpc('me', code, session);
        if (m.ok) setMine(m);
        else if (m.error === 'bad_session') {
          setSession('');
          setMine(null);
        }
      } else {
        setMine(null);
      }
      setPhase('ready');
    } catch {
      setOffline(true);
      if (!hasData.current) setPhase('error');
    }
  }, []);

  // Si llega un refresco mientras corre otro, no se pierde: se encadena uno más
  // y quien lo pidió espera a que termine (así la pantalla nunca se queda atrás).
  const refresh = useCallback(() => {
    const c = ctl.current;
    const start = () => {
      c.running = load().finally(() => {
        c.running = null;
      });
      return c.running;
    };
    if (!c.running) return start();
    if (!c.next) {
      c.next = c.running.then(() => {
        c.next = null;
        return start();
      });
    }
    return c.next;
  }, [load]);

  useEffect(() => {
    refresh();
    const tick = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [refresh]);

  const api = useMemo(() => {
    const call = async (fn, ...args) => {
      try {
        return await rpc(fn, ...args);
      } catch {
        return { ok: false, error: 'network' };
      }
    };
    const mineCall = async (fn, ...args) => {
      const r = await call(fn, getCode(), getSession(), ...args);
      await refresh();
      return r;
    };
    const enter = async (fn, id, pin) => {
      const r = await call(fn, getCode(), id, pin);
      if (r.ok) {
        setSession(r.session);
        await refresh();
      }
      return r;
    };
    return {
      refresh,
      enterCode: async (raw) => {
        const c = String(raw || '').trim().toUpperCase();
        const st = await call('state', c);
        if (st.ok) {
          setCode(c);
          await refresh();
        }
        return st;
      },
      claim: (id, pin) => enter('claim', id, pin),
      login: (id, pin) => enter('login', id, pin),
      logout: async () => {
        await call('logout', getCode(), getSession());
        setSession('');
        setMine(null);
        await refresh();
      },
      saveFicha: (ficha, confirm) => mineCall('save_ficha', ficha, confirm),
      reveal: () => mineCall('reveal'),
      setReady: (v) => mineCall('ready', v),
      ask: (t) => mineCall('ask', t),
      answer: (id, t) => mineCall('answer', String(id), t),
    };
  }, [refresh]);

  const value = useMemo(
    () => ({
      phase,
      offline,
      skew,
      event: pub ? pub.event : null,
      people: pub ? pub.people : [],
      exclusions: pub && pub.exclusions ? pub.exclusions : [],
      me: mine ? mine.me : null,
      match: mine ? mine.match : null,
      inbox: mine ? mine.inbox : [],
      outbox: mine ? mine.outbox : [],
      ...api,
    }),
    [phase, offline, skew, pub, mine, api],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
