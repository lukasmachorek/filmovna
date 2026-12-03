// Sdílený stav aplikace: přihlášení, uložené filmy, knihovna a fronta stahování.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, storage } from './api';
import { AKTIVNI } from './format';

const DataContext = createContext(null);
const KLIC_SKRYTE = 'filmovna.skryteUlohy';
const MAX_SKRYTYCH = 200;

// Filmy, které už appka viděla (tipy, hledání, uložené) – detail se ukáže hned, bez čekání na server.
const filmy = new Map();
export function zapamatuj(list) {
  for (const movie of list || []) if (movie?.tmdbId) filmy.set(movie.tmdbId, { ...filmy.get(movie.tmdbId), ...movie });
}
export const zPameti = id => filmy.get(Number(id)) || null;

export function DataProvider({ children }) {
  const [auth, setAuth] = useState('loading'); // loading | out | in
  const [prefs, setPrefs] = useState({ list: [], loaded: false, error: null });
  const [library, setLibrary] = useState({ movies: [], shows: [], showsAvailable: false, loaded: false, error: null });
  const [server, setServer] = useState({ jobs: [], paused: false, watches: [], services: {}, loaded: false, error: null });
  // Stahování odstraněná ze seznamu: { id: updatedAt }. Když se úloha později změní (třeba ji někdo
  // spustí znovu na webu), má jiné updatedAt a v seznamu se zase ukáže.
  const [skryte, setSkryte] = useState({});
  const prefsRef = useRef(prefs.list);
  prefsRef.current = prefs.list;

  useEffect(() => {
    api.stav().then(s => setAuth(s.pripojeno ? 'in' : 'out')).catch(() => setAuth('out'));
    storage.get(KLIC_SKRYTE).then(v => { if (v) setSkryte(JSON.parse(v)); }).catch(() => {});
    return api.priOdhlaseni(() => setAuth('out'));
  }, []);

  const ulozSkryte = useCallback(zmena => {
    setSkryte(prev => {
      const next = Object.fromEntries(Object.entries(zmena(prev)).slice(-MAX_SKRYTYCH));
      storage.set(KLIC_SKRYTE, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  /** Odstraní stahování ze seznamu v appce (na serveru zůstane). */
  const skryjUlohu = useCallback(job => ulozSkryte(prev => ({ ...prev, [job.id]: job.updatedAt })), [ulozSkryte]);
  const vratUlohu = useCallback(job => ulozSkryte(prev => {
    const { [job.id]: _, ...rest } = prev;
    return rest;
  }), [ulozSkryte]);

  const nactiUlozene = useCallback(async () => {
    try {
      const data = await api.preference();
      zapamatuj(data.preferences.map(p => p.movie));
      setPrefs({ list: data.preferences, loaded: true, error: null });
    } catch (err) { setPrefs(p => ({ ...p, loaded: true, error: err })); }
  }, []);
  const nactiKnihovnu = useCallback(async () => {
    try { setLibrary({ ...(await api.knihovna()), loaded: true, error: null }); }
    catch (err) { setLibrary(l => ({ ...l, loaded: true, error: err })); }
  }, []);
  const nactiServer = useCallback(async () => {
    try {
      const data = await api.stavServeru();
      setServer({ jobs: data.jobs, paused: data.paused, watches: data.watches || [], services: data.services || {}, loaded: true, error: null });
    } catch (err) { setServer(s => ({ ...s, loaded: true, error: err })); }
  }, []);

  useEffect(() => {
    if (auth !== 'in') return;
    nactiUlozene(); nactiKnihovnu(); nactiServer();
  }, [auth, nactiUlozene, nactiKnihovnu, nactiServer]);

  // Průběh stahování: každé 3 s, jen když se něco stahuje a appka je v popředí.
  const stahuje = server.jobs.some(j => AKTIVNI.includes(j.status));
  const stahovaloSe = useRef(stahuje);
  useEffect(() => {
    if (auth !== 'in') return;
    if (stahovaloSe.current && !stahuje) nactiKnihovnu(); // hotový film je v knihovně
    stahovaloSe.current = stahuje;
    let timer = null;
    const plan = () => { if (stahuje) timer = setTimeout(async () => { if (AppState.currentState === 'active') await nactiServer(); plan(); }, 3000); };
    plan();
    // Po návratu do appky může být telefon v jiné síti (doma ↔ venku): adresa se vybere znovu.
    const sub = AppState.addEventListener('change', s => { if (s === 'active') { api.zmenaSite(); nactiServer(); nactiKnihovnu(); } });
    return () => { clearTimeout(timer); sub.remove(); };
  }, [auth, stahuje, nactiServer, nactiKnihovnu]);

  // Volba „Chci vidět / Nezajímá“ se ukáže hned; když ji server odmítne, vrátí se zpátky.
  const nastavVolbu = useCallback(async (movie, status) => {
    const previous = prefsRef.current.find(p => p.movie.tmdbId === movie.tmdbId) || null;
    zapamatuj([movie]);
    setPrefs(p => ({ ...p, list: [{ movie, status, updatedAt: new Date().toISOString() }, ...p.list.filter(x => x.movie.tmdbId !== movie.tmdbId)] }));
    try {
      const { preference } = await api.ulozitPreferenci(movie.tmdbId, status);
      setPrefs(p => ({ ...p, list: [preference, ...p.list.filter(x => x.movie.tmdbId !== movie.tmdbId)] }));
    } catch (err) {
      setPrefs(p => ({ ...p, list: previous ? [previous, ...p.list.filter(x => x.movie.tmdbId !== movie.tmdbId)] : p.list.filter(x => x.movie.tmdbId !== movie.tmdbId) }));
      throw err;
    }
    return previous;
  }, []);
  const odeberVolbu = useCallback(async tmdbId => {
    const previous = prefsRef.current.find(p => p.movie.tmdbId === tmdbId) || null;
    setPrefs(p => ({ ...p, list: p.list.filter(x => x.movie.tmdbId !== tmdbId) }));
    try { await api.odebratPreferenci(tmdbId); }
    catch (err) { if (previous) setPrefs(p => ({ ...p, list: [previous, ...p.list] })); throw err; }
    return previous;
  }, []);
  /** Vrátí film do stavu před poslední volbou. */
  const vratVolbu = useCallback((movie, previous) => (previous ? nastavVolbu(previous.movie, previous.status) : odeberVolbu(movie.tmdbId)), [nastavVolbu, odeberVolbu]);

  const viditelne = useMemo(
    () => ({ ...server, jobs: server.jobs.filter(j => skryte[j.id] !== j.updatedAt) }),
    [server, skryte],
  );

  const value = useMemo(() => {
    const server = viditelne;
    const volba = id => prefs.list.find(p => p.movie.tmdbId === id) || null;
    /** Co o filmu víme: je v knihovně, stahuje se, hlídá se? */
    const vlastnictvi = id => {
      const lib = library.movies.find(m => m.tmdbId === id) || null;
      const job = server.jobs.find(j => j.movie?.tmdbId === id && j.kind !== 'episode' && AKTIVNI.includes(j.status)) || null;
      const watch = server.watches.find(w => w.tmdbId === id) || null;
      return { lib, job, watch, kvality: [...new Set((lib?.files || []).map(f => f.quality).filter(Boolean))] };
    };
    return {
      auth, setAuth, prefs, library, server, volba, vlastnictvi,
      nactiUlozene, nactiKnihovnu, nactiServer, nastavVolbu, odeberVolbu, vratVolbu, skryjUlohu, vratUlohu,
    };
  }, [auth, prefs, library, viditelne, nactiUlozene, nactiKnihovnu, nactiServer, nastavVolbu, odeberVolbu, vratVolbu, skryjUlohu, vratUlohu]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export const useData = () => useContext(DataContext);
