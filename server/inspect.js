// Kontrola staženého souboru: porovná, co slibuje název souboru, s tím, co video skutečně obsahuje.
import { normalize, detectLanguage, detectResolution, LANG, RES } from './versions.js';

const CZECH = new Set(['cze', 'ces', 'cs', 'cz', 'czech', 'cestina', 'cesky']);
const SLOVAK = new Set(['slo', 'slk', 'sk', 'slovak']);
const NAMES = { cze: 'čeština', ces: 'čeština', cs: 'čeština', slo: 'slovenština', slk: 'slovenština', sk: 'slovenština', eng: 'angličtina', en: 'angličtina', ger: 'němčina', deu: 'němčina', de: 'němčina', fre: 'francouzština', fra: 'francouzština', fr: 'francouzština', spa: 'španělština', es: 'španělština', ita: 'italština', it: 'italština', pol: 'polština', pl: 'polština', rus: 'ruština', ru: 'ruština', hun: 'maďarština', hu: 'maďarština', jpn: 'japonština', ja: 'japonština', kor: 'korejština', ko: 'korejština' };

// Jazyk stopy podle tagu language, případně podle názvu stopy („CZ dabing“).
export function trackLanguage(track) {
  const code = String(track?.lang || '').toLowerCase();
  if (CZECH.has(code)) return 'cs';
  if (SLOVAK.has(code)) return 'sk';
  const title = normalize(track?.title);
  if (/ (cz|cze|czech|cesky|cestina|ceske|cesk\w*) /.test(title)) return 'cs';
  if (/ (sk|slovak|slovensky|slovencina) /.test(title)) return 'sk';
  return code && code !== 'und' ? code : '';
}
export function languageName(code) { return code === 'cs' ? 'čeština' : code === 'sk' ? 'slovenština' : NAMES[code] || code || 'neoznačeno'; }

function actualLevel(media) {
  const w = Number(media.width) || 0, h = Number(media.height) || 0;
  if (w >= 3800 || h >= 2100) return RES.UHD;
  if (w >= 1900 || h >= 1000) return RES.FHD;
  if (w >= 1200 || h >= 700) return RES.HD;
  return RES.SD;
}
const LEVEL_LABEL = { [RES.UHD]: '2160p', [RES.FHD]: '1080p', [RES.HD]: '720p', [RES.SD]: 'SD' };

export function inspectMedia(media, job) {
  const warnings = [], notes = [];
  const title = normalize(job?.source?.title);
  const claimedLang = detectLanguage(title), claimedRes = detectResolution(title);
  const audio = (media.audio || []).map(t => ({ ...t, language: trackLanguage(t) }));
  const subtitles = (media.subtitles || []).map(t => ({ ...t, language: trackLanguage(t) }));
  const czAudio = audio.some(t => t.language === 'cs');
  const czSubtitles = subtitles.some(t => t.language === 'cs');
  const tagged = audio.filter(t => t.language);

  if (!audio.length) warnings.push('Video nemá žádnou zvukovou stopu.');
  else if (claimedLang >= LANG.CZ_PROBABLE) {
    if (czAudio) notes.push('Česká zvuková stopa je v souboru.');
    else if (tagged.length === audio.length) warnings.push(`Název slibuje český dabing, ale zvuk je označený jen jako ${[...new Set(tagged.map(t => languageName(t.language)))].join(', ')}.`);
    else notes.push('Jazyk zvuku není v souboru označený, dabing nejde ověřit.');
  } else if (claimedLang === LANG.SUB && subtitles.length && !czSubtitles && subtitles.every(t => t.language)) {
    notes.push('Název slibuje české titulky, v souboru ale vložené nejsou. Můžou být vypálené do obrazu.');
  }
  if (czAudio && claimedLang < LANG.CZ_PROBABLE) notes.push('Soubor má českou zvukovou stopu.');

  const runtime = Number(job?.episode?.runtime || job?.movie?.runtime) || 0;
  const minutes = Math.round((Number(media.duration) || 0) / 60);
  if (runtime && minutes && minutes < runtime * 0.85) warnings.push(`Video má ${minutes} min, ale ${job?.episode ? 'díl' : 'film'} má podle TMDB ${runtime} min. Může být useknuté.`);

  const actual = actualLevel(media);
  if (claimedRes === RES.CAM) warnings.push('Název naznačuje kopii nahranou v kině (CAM/TS).');
  else if (claimedRes > RES.SD && actual < claimedRes) warnings.push(`Název slibuje ${LEVEL_LABEL[claimedRes]}, skutečné rozlišení je ${media.resolution || LEVEL_LABEL[actual]}.`);

  return {
    ok: warnings.length === 0, warnings, notes, czAudio, czSubtitles, minutes,
    audio: audio.slice(0, 12).map(t => ({ language: t.language, codec: t.codec || '', channels: t.channels || 0 })),
    subtitles: subtitles.slice(0, 20).map(t => ({ language: t.language, codec: t.codec || '' })),
  };
}
