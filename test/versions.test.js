import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQueries, searchNames, isRelevant, annotate, rankVersions, VersionFinder, LANG, RES, parseSize, parseDuration } from '../server/versions.js';
import { Prehraj } from '../server/providers.js';

const inception = { tmdbId: 27205, title: 'Počátek', englishTitle: 'Inception', originalTitle: 'Inception', altTitles: ['Pocatek'], year: 2010, runtime: 148 };
const item = (title, extra = {}) => ({ id: title, url: `https://prehraj.to/x/${Buffer.from(title).toString('hex').slice(0, 16).padEnd(10, '0')}`, title, duration: '02:28:07', size: '8.84 GB', quality: '', sourceType: '', ...extra });

test('queries cover the Czech, English and original title, each with and without year', () => {
  assert.deepEqual(buildQueries(inception), ['Počátek 2010', 'Počátek', 'Inception 2010', 'Inception']);
  const spirited = { title: 'Cesta do fantazie', englishTitle: 'Spirited Away', originalTitle: '千と千尋の神隠し', year: 2001 };
  assert.deepEqual(buildQueries(spirited), ['Cesta do fantazie 2001', 'Cesta do fantazie', 'Spirited Away 2001', 'Spirited Away']);
  assert.deepEqual(buildQueries({ title: 'Star Wars: Epizoda IV', englishTitle: 'Star Wars', originalTitle: 'Star Wars', year: 1977 }), ['Star Wars Epizoda IV 1977', 'Star Wars Epizoda IV', 'Star Wars 1977', 'Star Wars']);
  assert.deepEqual(searchNames(inception), ['Počátek', 'Inception']);
});

test('unrelated uploads are filtered by title, year, sequel number and runtime', () => {
  const names = searchNames(inception);
  assert.ok(isRelevant(item('Pocatek-Inception (2010) CZ Dabing 1080p'), inception, names));
  assert.ok(isRelevant(item('Inception.2010.1080p.BluRay.DTS.5.1'), inception, names));
  assert.ok(!isRelevant(item('Inception (2004) dokument'), inception, names), 'different year');
  assert.ok(!isRelevant(item('Inception trailer', { duration: '00:02:30' }), inception, names), 'trailer');
  assert.ok(!isRelevant(item('Úplně jiný film 2010'), inception, names), 'other title');
  const shrek = { title: 'Shrek', englishTitle: 'Shrek', originalTitle: 'Shrek', year: 2001, runtime: 90 };
  assert.ok(!isRelevant(item('Shrek 2 CZ dabing', { duration: '01:33:00' }), shrek, searchNames(shrek)), 'sequel');
  assert.ok(isRelevant(item('Shrek CZ 5.1 1080p', { duration: '01:30:00' }), shrek, searchNames(shrek)), 'audio channels are not a sequel');
});

test('language and resolution come from the title, size only gives a labelled estimate', () => {
  assert.equal(annotate(item('Počátek CZ dabing 1080p')).lang, LANG.DUB);
  assert.equal(annotate(item('Inception CZ titulky')).lang, LANG.SUB);
  assert.equal(annotate(item('Inception SK dabing')).lang, LANG.SK_DUB);
  assert.equal(annotate(item('Počátek (2010)'), inception).lang, LANG.CZ_NAME);
  assert.equal(annotate(item('Inception (2010)'), inception).lang, LANG.OTHER);
  assert.equal(annotate(item('Pocatek 1080p 4K,HD,CZ,SK')).res, RES.FHD);
  assert.equal(annotate(item('Počátek 2160p HDR')).res, RES.UHD);
  const guess = annotate(item('Počátek (2010)'), inception);
  assert.equal(guess.res, RES.FHD); assert.equal(guess.resEstimated, true);
  assert.equal(parseSize('885 MB'), 0.885); assert.equal(parseDuration('02:28:07'), 8887);
});

test('versions rank Czech dubbing first, then quality, and duplicate uploads become copies', () => {
  const ranked = rankVersions([
    item('Inception 2010 2160p', { size: '40 GB' }),
    item('Počátek (2010) MoU'),
    item('Pocatek-Inception (2010) CZ Dabing 1080p.'),
    item('Inception CZ titulky 720p', { size: '2.1 GB', duration: '02:28:00' }),
    item('Inception trailer', { duration: '00:02:00', size: '20 MB' }),
  ], inception);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].title, 'Pocatek-Inception (2010) CZ Dabing 1080p.');
  assert.equal(ranked[0].copies.length, 1); assert.equal(ranked[0].copies[0].title, 'Počátek (2010) MoU');
  assert.equal(ranked[1].langLabel, 'CZ titulky');
  assert.equal(ranked[2].resLabel, '2160p');
});

test('finder searches every title, pages while results stay relevant and reports partial failures', async () => {
  const calls = [];
  const pages = {
    'Počátek 2010|1': { results: [item('Počátek (2010) CZ dabing 1080p')], hasMore: true },
    'Počátek 2010|2': { results: [item('Úplně jiný film')], hasMore: true },
    'Počátek|1': { results: [item('Počátek (2010) CZ dabing 1080p')], hasMore: true },
    'Inception 2010|1': { results: [item('Inception.2010.1080p.BluRay', { size: '12 GB' })], hasMore: false },
  };
  const prehraj = { search: async (query, page) => { calls.push(`${query}|${page}`); if (query === 'Inception') throw new Error('Přehraj.to je nedostupné (HTTP 500).'); return pages[`${query}|${page}`] || { results: [], hasMore: false }; } };
  const finder = new VersionFinder(prehraj, { titles: async () => inception });
  const result = await finder.find(27205);
  assert.deepEqual(calls, ['Počátek 2010|1', 'Počátek 2010|2', 'Počátek|1', 'Inception 2010|1', 'Inception|1']);
  assert.equal(result.results.length, 2); assert.equal(result.scanned, 3);
  assert.deepEqual(result.queries, ['Počátek 2010', 'Počátek', 'Inception 2010', 'Inception']);
  assert.equal(result.warnings.length, 1);
  await finder.find(27205); assert.equal(calls.length, 6, 'cached pages are not fetched again');
});

test('finder stops all queries when Přehraj.to starts rate limiting', async () => {
  let calls = 0;
  const finder = new VersionFinder({ search: async () => { calls++; throw new Error('Přehraj.to omezuje počet požadavků. Zkus to za chvíli.'); } }, { titles: async () => inception });
  await assert.rejects(finder.find(27205), /omezuje/); assert.equal(calls, 1);
});

test('search paging uses the real Přehraj.to parameter and an anonymous redirect ends paging', async () => {
  const card = '<a class="video video--link" href="/pocatek/68a2a95689588" title="Počátek (2010)"><h3 class="video__title">Počátek (2010)</h3></a>';
  const store = { secret: () => null, setSecret() {}, set() {} };
  const seen = [];
  const prehraj = new Prehraj(store, async url => {
    seen.push(url.href);
    if (url.search.includes('page=2') && !url.search.includes('backlink')) return new Response('', { status: 302, headers: { location: url.pathname + url.search + '&backlink=%2Fhledej' } });
    return new Response(`${card}<a href="/hledej/pocatek?videoListing-visualPaginator-page=2">2</a>`, { status: 200 });
  });
  const first = await prehraj.search('pocatek', 1);
  assert.equal(first.hasMore, true); assert.equal(first.results.length, 1); assert.equal(seen[0], 'https://prehraj.to/hledej/pocatek');
  const second = await prehraj.search('pocatek', 2);
  assert.match(seen[1], /videoListing-visualPaginator-page=2$/); assert.deepEqual(second, { results: [], hasMore: false, page: 2 });
});
