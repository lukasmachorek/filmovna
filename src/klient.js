// Spojení s Filmovnou na Raspberry Pi. Čistý JavaScript bez React Native,
// aby šel otestovat i v Node proti skutečnému serveru.

export const VYCHOZI_ADRESA = 'http://10.0.1.96:8787';
const RELACE = 'filmovna_session';
const KLICE = { adresa: 'filmovna.adresa', tailscale: 'filmovna.tailscale', heslo: 'filmovna.heslo', relace: 'filmovna.relace' };
const ZKOUSKA = 3500; // jak dlouho čekat, jestli adresa odpovídá

export class FilmovnaError extends Error {
  /** kind: network | timeout | auth | setup | server */
  constructor(message, kind = 'server', status = 0) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

const SIT = 'Filmovna neodpovídá. Jsi doma na Wi-Fi, nebo máš zapnutý Tailscale?';

/** Z „10.0.1.96:8787“ udělá „http://10.0.1.96:8787“. Vrátí null, když to adresa není. */
export function normalizujAdresu(text) {
  let value = String(text || '').trim().replace(/\/+$/, '');
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  const m = value.match(/^(https?):\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i);
  if (!m || (m[3] && Number(m[3]) > 65535)) return null;
  return `${m[1].toLowerCase()}://${m[2].toLowerCase()}${m[3] ? `:${m[3]}` : ''}`;
}

const pauza = ms => new Promise(r => setTimeout(r, ms));

/** První splněný slib (jako Promise.any). */
function prvni(list) {
  return new Promise((resolve, reject) => {
    let zbyva = list.length;
    if (!zbyva) reject(new Error('Nic ke zkoušení.'));
    list.forEach(p => p.then(resolve, () => { if (--zbyva === 0) reject(new Error('Nic neodpovědělo.')); }));
  });
}

/**
 * Dvě adresy: doma (místní síť) a Tailscale. Klient zkusí obě najednou a použije tu, která
 * odpoví první; když pak spojení spadne (odchod z domova), zkusí to znovu.
 * storage: { get(key), set(key, value), remove(key) } – asynchronní.
 * sameOrigin: na webu při vývoji jdou požadavky přes proxy Metra na stejnou adresu.
 */
export function createClient({ storage, fetchImpl = (...a) => fetch(...a), timeout = 20000, sameOrigin = false }) {
  let adresa = null, tailscale = null, heslo = null, relace = null, nacteno = false;
  let aktivni = null, vybirani = null;
  let prihlasovani = null;
  const odhlaseni = new Set();

  async function nacti() {
    if (nacteno) return;
    [adresa, tailscale, heslo, relace] = await Promise.all([KLICE.adresa, KLICE.tailscale, KLICE.heslo, KLICE.relace].map(k => storage.get(k)));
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
        ? new FilmovnaError('Filmovna neodpověděla včas. Zkus to znovu.', 'timeout')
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
    const auth = await syrovy(base, '/auth', { token: null });
    if (!auth.res.ok || typeof auth.data?.configured !== 'boolean') {
      throw new FilmovnaError('Na téhle adrese neodpovídá Filmovna. Zkontroluj adresu a port.', 'setup', auth.res.status);
    }
    if (!auth.data.configured) throw new FilmovnaError('Ve Filmovně ještě není nastavené heslo. Nastav ho nejdřív ve webové Filmovně.', 'setup');
    const { res, data } = await syrovy(base, '/auth/login', { method: 'POST', body: { password: pw }, token: null });
    if (res.status === 401) throw new FilmovnaError('Nesprávné heslo.', 'auth', 401);
    if (!res.ok) throw new FilmovnaError(data?.error || `Přihlášení se nepovedlo (HTTP ${res.status}).`, res.status === 429 ? 'auth' : 'server', res.status);
    return tokenZ(res);
  }

  /** Odpovídá na téhle adrese Filmovna? Vrátí adresu, nebo vyhodí chybu. */
  async function dostupna(base, limit = ZKOUSKA) {
    const { res, data } = await syrovy(base, '/auth', { token: null, timeout: limit });
    if (!res.ok || typeof data?.configured !== 'boolean') throw new FilmovnaError('Tady Filmovna není.', 'setup');
    return base;
  }

  const kandidati = (a, b) => [...new Set([a, b].filter(Boolean))];

  /** Zkusí adresy najednou. Domácí má přednost: Tailscale vyhraje, jen když domácí chvíli mlčí. */
  const zavod = (list, limit) => prvni(list.map((b, i) => (i === 0 ? dostupna(b, limit) : dostupna(b, limit).then(x => pauza(400).then(() => x)))));

  /** Vybere adresu, která teď odpovídá. Souběžné požadavky čekají na jeden výběr. */
  function vyber() {
    const list = kandidati(adresa, tailscale);
    if (sameOrigin || list.length < 2) { aktivni = adresa; return Promise.resolve(adresa); }
    if (!vybirani) {
      vybirani = zavod(list)
        .then(base => { aktivni = base; return base; })
        .catch(() => { throw new FilmovnaError(SIT, 'network'); })
        .finally(() => { vybirani = null; });
    }
    return vybirani;
  }

  async function znovu() {
    if (!prihlasovani) {
      prihlasovani = (async () => {
        relace = await prihlas(aktivni || adresa, heslo);
        if (relace) await storage.set(KLICE.relace, relace); else await storage.remove(KLICE.relace);
      })().finally(() => { prihlasovani = null; });
    }
    return prihlasovani;
  }

  async function request(path, options = {}) {
    await nacti();
    if (!adresa || !heslo) throw new FilmovnaError('Nejdřív se připoj ke Filmovně.', 'setup');
    if (prihlasovani) await prihlasovani.catch(() => {});
    let base = aktivni || await vyber();
    let res, data;
    try {
      ({ res, data } = await syrovy(base, path, options));
    } catch (err) {
      // Spojení spadlo: možná jsi odešel z domova. Zkus druhou adresu.
      if ((err.kind !== 'network' && err.kind !== 'timeout') || kandidati(adresa, tailscale).length < 2) throw err;
      aktivni = null;
      const nova = await vyber().catch(() => null);
      // Zápis (třeba stažení) neopakuj: mohl už na server dorazit a zařadil by se dvakrát.
      const cteni = !options.method || options.method === 'GET';
      if (!nova || nova === base || !cteni) throw err;
      base = nova;
      ({ res, data } = await syrovy(base, path, options));
    }
    if (res.status === 401) {
      try { await znovu(); } catch (err) {
        if (err.kind === 'auth' && err.status === 401) odhlaseni.forEach(fn => fn());
        throw err;
      }
      ({ res, data } = await syrovy(aktivni || base, path, options));
      if (res.status === 401) { odhlaseni.forEach(fn => fn()); throw new FilmovnaError('Přihlas se znovu do Filmovny.', 'auth', 401); }
    }
    if (!res.ok) throw new FilmovnaError(data?.error || `Filmovna vrátila chybu ${res.status}.`, 'server', res.status);
    if (data === null) throw new FilmovnaError('Na téhle adrese neodpovídá Filmovna. Zkontroluj adresu v Nastavení.', 'server', res.status);
    return data;
  }

  const get = (path, options) => request(path, options);
  const post = (path, body, options) => request(path, { ...options, method: 'POST', body });

  const klient = {
    /** Je uložená adresa i heslo? */
    async stav() {
      await nacti();
      return { adresa: adresa || VYCHOZI_ADRESA, tailscale: tailscale || '', pripojeno: !!(adresa && heslo) };
    },
    /**
     * Ověří adresy a heslo a uloží je. text2 (Tailscale) je nepovinná.
     * Přihlásí se na té, která teď odpovídá; druhá se použije, až bude potřeba.
     */
    async pripojit(text, pw, text2 = '') {
      const base = normalizujAdresu(text);
      if (!base) throw new FilmovnaError('Tohle není adresa. Zadej třeba http://10.0.1.96:8787.', 'setup');
      const base2 = String(text2 || '').trim() ? normalizujAdresu(text2) : null;
      if (String(text2 || '').trim() && !base2) throw new FilmovnaError('Adresa pro Tailscale není platná. Zadej třeba http://100.101.102.103:8787.', 'setup');
      if (typeof pw !== 'string' || pw.length < 10) throw new FilmovnaError('Heslo do Filmovny má aspoň 10 znaků.', 'auth');
      const list = kandidati(base, base2);
      let pouzita = base;
      if (list.length > 1) pouzita = await zavod(list, 5000).catch(() => { throw new FilmovnaError(SIT, 'network'); });
      const token = await prihlas(pouzita, pw);
      adresa = base; tailscale = base2; aktivni = pouzita; heslo = pw; relace = token; nacteno = true;
      await storage.set(KLICE.adresa, base);
      if (base2) await storage.set(KLICE.tailscale, base2); else await storage.remove(KLICE.tailscale);
      await storage.set(KLICE.heslo, pw);
      if (token) await storage.set(KLICE.relace, token); else await storage.remove(KLICE.relace);
      return pouzita;
    },
    /** Odpovídá teď domácí adresa a adresa z Tailscale? (null = není zadaná) */
    async overAdresy() {
      await nacti();
      const zkus = b => (b ? dostupna(b, 5000).then(() => true, () => false) : Promise.resolve(null));
      const [doma, ts] = await Promise.all([zkus(adresa), zkus(tailscale)]);
      return { doma, tailscale: ts };
    },
    /** Kterou adresu klient teď používá (null = ještě nevybral). */
    pouzivana: () => aktivni,
    /** Po návratu do appky se mohla změnit síť: příští požadavek vybere adresu znovu. */
    zmenaSite() { if (kandidati(adresa, tailscale).length > 1) aktivni = null; },
    async odhlasit() {
      await nacti();
      if (adresa && heslo) await syrovy(aktivni || adresa, '/auth/logout', { method: 'POST', timeout: 5000 }).catch(() => {});
      heslo = null; relace = null;
      await storage.remove(KLICE.heslo); await storage.remove(KLICE.relace);
    },
    /** Zavolá se, když server heslo odmítne (třeba se změnilo na webu). */
    priOdhlaseni(fn) { odhlaseni.add(fn); return () => odhlaseni.delete(fn); },
    /** Adresa, která teď odpovídá (pro otevření webu v Safari). */
    adresa: async () => {
      await nacti();
      if (!aktivni && adresa) await vyber().catch(() => {});
      return aktivni || adresa || VYCHOZI_ADRESA;
    },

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
    stahnout: (source, movie) => post('/jobs', { source, movie }, { timeout: 30000 }),
    uloha: (id, akce) => post(`/jobs/${id}/${akce}`),
    smazatUlohu: id => request(`/jobs/${id}`, { method: 'DELETE' }),
    hlidat: tmdbId => post('/watches', { tmdbId, auto: true }, { timeout: 30000 }),
    nehlidat: tmdbId => request(`/watches/${tmdbId}`, { method: 'DELETE' }),
    pozastavit: paused => request('/queue', { method: 'PATCH', body: { paused } }),
  };
  /** Nové adresy se ověří s uloženým heslem. */
  klient.zmenitAdresy = async (text, text2) => {
    await nacti();
    if (!heslo) throw new FilmovnaError('Nejdřív se k Filmovně připoj.', 'auth');
    return klient.pripojit(text, heslo, text2);
  };
  return klient;
}
