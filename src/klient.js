// Spojení s Filmovnou na Raspberry Pi. Čistý JavaScript bez React Native,
// aby šel otestovat i v Node proti skutečnému serveru.

export const VYCHOZI_ADRESA = 'https://rpi-1.tail88a8bc.ts.net';
export const PRIKLAD_ADRESY = VYCHOZI_ADRESA;
const RELACE = 'filmovna_session';
const KLICE = { adresa: 'filmovna.adresa', heslo: 'filmovna.heslo', relace: 'filmovna.relace' };
// Dřívější verze ukládaly zvlášť adresu pro Tailscale. Při načtení se z ní stane jediná adresa.
const STARY_TAILSCALE = 'filmovna.tailscale';

export class FilmovnaError extends Error {
  /** kind: network | timeout | auth | setup | server */
  constructor(message, kind = 'server', status = 0) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

const SIT = 'Filmovna teď neodpovídá. Zkontroluj, že má telefon internet. Pokud ano, je Raspberry Pi nejspíš vypnuté nebo na něm neběží Tailscale Funnel.';
const NENI_ADRESA = `Tohle není platná adresa. Zadej adresu z Tailscale Funnel, třeba ${PRIKLAD_ADRESY}.`;
const NENI_FILMOVNA = 'Na téhle adrese Filmovna neodpovídá. Zkontroluj adresu a že Funnel na Raspberry Pi míří na port 8787.';

/**
 * Z „rpi.tailnet.ts.net“ udělá „https://rpi.tailnet.ts.net“, z „10.0.1.96:8787“ „http://10.0.1.96:8787“.
 * Vrátí null, když to adresa není.
 */
export function normalizujAdresu(text) {
  let value = String(text || '').trim().replace(/\/+$/, '');
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) {
    // Jméno (Funnel) jede přes HTTPS, IP adresa nebo localhost v místní síti přes HTTP.
    const mistni = /^(\d{1,3}(\.\d{1,3}){3}|localhost|\[[0-9a-f:]+\])(:\d+)?$/i.test(value);
    value = `${mistni ? 'http' : 'https'}://${value}`;
  }
  const m = value.match(/^(https?):\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i);
  if (!m || (m[3] && Number(m[3]) > 65535)) return null;
  return `${m[1].toLowerCase()}://${m[2].toLowerCase()}${m[3] ? `:${m[3]}` : ''}`;
}

/**
 * Jedna adresa Filmovny (Tailscale Funnel), stejná doma i venku.
 * storage: { get(key), set(key, value), remove(key) } – asynchronní.
 * sameOrigin: na webu při vývoji jdou požadavky přes proxy Metra na stejnou adresu.
 */
export function createClient({ storage, fetchImpl = (...a) => fetch(...a), timeout = 20000, sameOrigin = false }) {
  let adresa = null, heslo = null, relace = null, nacteno = false;
  let prihlasovani = null;
  const odhlaseni = new Set();

  async function nacti() {
    if (nacteno) return;
    let stary;
    [adresa, heslo, relace, stary] = await Promise.all([KLICE.adresa, KLICE.heslo, KLICE.relace, STARY_TAILSCALE].map(k => storage.get(k)));
    if (stary) {
      // Adresa z Funnelu (https) nahradí domácí adresu. Stará adresa 100.x bez zapnutého Tailscale nejde, tu necháme být.
      if (/^https:\/\//i.test(stary)) { adresa = stary; await storage.set(KLICE.adresa, stary); }
      await storage.remove(STARY_TAILSCALE);
    }
    nacteno = true;
  }

  async function syrovy(base, path, { method = 'GET', body, timeout: limit, token = relace } = {}) {
    const headers = { Accept: 'application/json', 'X-Filmovna': '1' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    // Cookie posíláme sami: nativní úložiště cookies v iOS obejdeme (SameSite=Strict, žádné duplikáty).
    if (token && !sameOrigin) headers.Cookie = `${RELACE}=${token}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), limit || timeout);
    let res;
    try {
      res = await fetchImpl(`${sameOrigin ? '' : base}/api${path}`, {
        method, headers, signal: ctrl.signal,
        credentials: token && !sameOrigin ? 'omit' : 'include',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw ctrl.signal.aborted
        ? new FilmovnaError('Filmovna odpovídá moc dlouho. Zkus to za chvíli znovu.', 'timeout')
        : new FilmovnaError(SIT, 'network');
    } finally { clearTimeout(timer); }
    let data = null;
    try { data = await res.json(); } catch { /* Odpověď není JSON. */ }
    return { res, data };
  }

  function tokenZ(res) {
    const header = res.headers.get('set-cookie') || '';
    return header.match(new RegExp(`${RELACE}=([a-f0-9]{32,128})`))?.[1] || null;
  }

  // Přihlásí se na dané adrese. Nikdy nenastaví heslo poprvé – to patří do webové Filmovny.
  async function prihlas(base, pw) {
    const auth = await syrovy(base, '/auth', { token: null, timeout: 8000 });
    if (!auth.res.ok || typeof auth.data?.configured !== 'boolean') throw new FilmovnaError(NENI_FILMOVNA, 'setup', auth.res.status);
    if (!auth.data.configured) throw new FilmovnaError('Ve Filmovně ještě není nastavené heslo. Nastav ho nejdřív ve webové Filmovně.', 'setup');
    const { res, data } = await syrovy(base, '/auth/login', { method: 'POST', body: { password: pw }, token: null });
    if (res.status === 401) throw new FilmovnaError('Heslo nesedí. Zkus ho zadat znovu.', 'auth', 401);
    if (res.status === 429) throw new FilmovnaError(data?.error || 'Moc pokusů o přihlášení. Chvíli počkej a zkus to znovu.', 'auth', 429);
    if (!res.ok) throw new FilmovnaError(data?.error || `Přihlášení se nepovedlo, Filmovna vrátila chybu ${res.status}.`, 'server', res.status);
    return tokenZ(res);
  }

  async function znovu() {
    if (!prihlasovani) {
      prihlasovani = (async () => {
        relace = await prihlas(adresa, heslo);
        if (relace) await storage.set(KLICE.relace, relace); else await storage.remove(KLICE.relace);
      })().finally(() => { prihlasovani = null; });
    }
    return prihlasovani;
  }

  async function request(path, options = {}) {
    await nacti();
    if (!adresa || !heslo) throw new FilmovnaError('Nejdřív se připoj ke Filmovně.', 'setup');
    if (prihlasovani) await prihlasovani.catch(() => {});
    let { res, data } = await syrovy(adresa, path, options);
    if (res.status === 401) {
      try { await znovu(); } catch (err) {
        if (err.kind === 'auth' && err.status === 401) odhlaseni.forEach(fn => fn());
        throw err;
      }
      ({ res, data } = await syrovy(adresa, path, options));
      if (res.status === 401) { odhlaseni.forEach(fn => fn()); throw new FilmovnaError('Přihlášení vypršelo. Přihlas se znovu.', 'auth', 401); }
    }
    if (!res.ok) throw new FilmovnaError(data?.error || `Filmovna vrátila chybu ${res.status}. Zkus to znovu.`, 'server', res.status);
    if (data === null) throw new FilmovnaError(NENI_FILMOVNA, 'server', res.status);
    return data;
  }

  const get = (path, options) => request(path, options);
  const post = (path, body, options) => request(path, { ...options, method: 'POST', body });

  const klient = {
    /** Je uložená adresa i heslo? */
    async stav() {
      await nacti();
      return { adresa: adresa || VYCHOZI_ADRESA, pripojeno: !!(adresa && heslo) };
    },
    /** Ověří adresu a heslo a uloží je. */
    async pripojit(text, pw) {
      const base = normalizujAdresu(text);
      if (!base) throw new FilmovnaError(NENI_ADRESA, 'setup');
      if (typeof pw !== 'string' || pw.length < 10) throw new FilmovnaError('Heslo do Filmovny má aspoň 10 znaků.', 'auth');
      const token = await prihlas(base, pw);
      adresa = base; heslo = pw; relace = token; nacteno = true;
      await storage.set(KLICE.adresa, base);
      await storage.set(KLICE.heslo, pw);
      if (token) await storage.set(KLICE.relace, token); else await storage.remove(KLICE.relace);
      return base;
    },
    async odhlasit() {
      await nacti();
      if (adresa && heslo) await syrovy(adresa, '/auth/logout', { method: 'POST', timeout: 5000 }).catch(() => {});
      heslo = null; relace = null;
      await storage.remove(KLICE.heslo); await storage.remove(KLICE.relace);
    },
    /** Zavolá se, když server heslo odmítne (třeba se změnilo na webu). */
    priOdhlaseni(fn) { odhlaseni.add(fn); return () => odhlaseni.delete(fn); },
    /** Adresa Filmovny (pro otevření webu v Safari). */
    adresa: async () => { await nacti(); return adresa || VYCHOZI_ADRESA; },

    tipy: (page = 1, druh = 'mix') => get(`/discovery?page=${page}&druh=${druh}`),
    obnovitTipy: (druh = 'mix') => post(`/discovery/refresh?druh=${druh}`),
    preference: () => get('/preferences'),
    ulozitPreferenci: (tmdbId, status) => post('/preferences', { tmdbId, status }),
    odebratPreferenci: tmdbId => request(`/preferences/${tmdbId}`, { method: 'DELETE' }),
    hledat: q => get(`/metadata?q=${encodeURIComponent(q)}`),
    film: async id => (await get(`/metadata?id=${id}`)).movies[0],
    knihovna: () => get('/library'),
    stavServeru: () => get('/state'),
    verze: id => get(`/versions?id=${id}`, { timeout: 90000 }),
    stahnoutNejlepsi: tmdbId => post('/best', { tmdbId }, { timeout: 90000 }),
    /** Z odkazu na Přehraj.to zjistí adresu souboru a jeho název. */
    zdroj: url => post('/source', { url }),
    stahnout: (source, movie) => post('/jobs', { source, movie }, { timeout: 30000 }),
    uloha: (id, akce) => post(`/jobs/${id}/${akce}`),
    smazatUlohu: id => request(`/jobs/${id}`, { method: 'DELETE' }),
    hlidat: tmdbId => post('/watches', { tmdbId, auto: true }, { timeout: 30000 }),
    nehlidat: tmdbId => request(`/watches/${tmdbId}`, { method: 'DELETE' }),
    pozastavit: paused => request('/queue', { method: 'PATCH', body: { paused } }),
  };
  /** Nová adresa se ověří s uloženým heslem. */
  klient.zmenitAdresu = async text => {
    await nacti();
    if (!heslo) throw new FilmovnaError('Nejdřív se k Filmovně připoj.', 'auth');
    return klient.pripojit(text, heslo);
  };
  return klient;
}
