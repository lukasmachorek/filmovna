// Verze filmu na Přehraj.to: nejlepší podle pravidel, filtry jazyka a kvality, stažení na NAS.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { api } from '../api';
import { useData, zapamatuj, zPameti } from '../data';
import { HLIDANI, plural, prehrajOdkaz, pred } from '../format';
import { type, useColors } from '../theme';
import { nabidka, otevritOdkaz, otevritWeb } from '../ui/akce';
import Ikona from '../ui/Ikona';
import Kvalita from '../ui/Kvalita';
import { Sekce } from '../ui/Seznam';
import { Chyba, Nacitani } from '../ui/Stavy';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

const JAZYKY = [
  ['all', 'Všechny jazyky', () => true], ['dub', 'CZ dabing', r => r.lang >= 4], ['sub', 'CZ titulky', r => r.lang === 3],
  ['name', 'Český název', r => r.lang === 2], ['sk', 'SK dabing', r => r.lang === 1], ['other', 'Neuvedeno', r => r.lang === 0],
];
const KVALITY = [
  ['all', 'Každá kvalita', () => true], ['2160p', '2160p', r => r.res === 4], ['1080p', '1080p', r => r.res === 3],
  ['720p', '720p', r => r.res === 2], ['sd', 'Nižší', r => r.res <= 1],
];
const jazykIkona = lang => (lang === 3 ? 'captions.bubble.fill' : lang === 2 ? 'textformat' : lang === 0 ? 'questionmark.circle' : 'speaker.wave.2.fill');

function Cipy({ label, list, value, onChange, rows }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} accessibilityLabel={label}>
      {list.map(([key, text, test]) => {
        const count = rows.filter(test).length;
        if (key !== 'all' && !count) return null;
        const on = value === key;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={key === 'all' ? text : `${text}, ${count}`}
            style={({ pressed }) => [s.chip, { backgroundColor: on ? c.accentFill : c.card }, pressed && { opacity: 0.7 }]}
          >
            <Text style={[type.subhead, s.chipText, { color: on ? c.onAccent : c.text }]}>{text}</Text>
            {key !== 'all' ? <Text style={[type.subhead, type.numbers, { color: on ? c.onAccent : c.soft }]}>{count}</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function RadekVerze({ v, best, busy, onDownload }) {
  const c = useColors();
  const [kopie, setKopie] = useState(false);
  const odkaz = prehrajOdkaz(v.url);
  const jazyk = v.lang === 0 ? 'Jazyk neuveden' : v.langLabel;
  const res = v.resEstimated ? `~${v.resLabel}` : v.resLabel;
  const meta = [v.size, v.duration, v.sourceType].filter(Boolean).join(' · ');
  const menu = source => nabidka({
    title: source.title,
    options: [
      { label: 'Stáhnout tuto verzi', onPress: () => onDownload(source) },
      ...(prehrajOdkaz(source.url) ? [{ label: 'Ověřit na Přehraj.to', onPress: () => otevritOdkaz(source.url) }] : []),
    ],
  });
  return (
    <View>
      <View style={s.version}>
      <Pressable
        onPress={() => menu(v)}
        accessibilityRole="button"
        accessibilityLabel={[res, v.resEstimated ? 'odhad' : '', jazyk, v.title, meta, best ? 'nejlepší podle pravidel' : ''].filter(Boolean).join(', ')}
        accessibilityHint="Nabídne stažení nebo ověření na Přehraj.to."
        accessibilityActions={[{ name: 'stahnout', label: 'Stáhnout' }, ...(odkaz ? [{ name: 'overit', label: 'Ověřit na Přehraj.to' }] : [])]}
        onAccessibilityAction={e => {
          if (e.nativeEvent.actionName === 'stahnout') onDownload(v);
          if (e.nativeEvent.actionName === 'overit') otevritOdkaz(v.url);
        }}
        style={({ pressed }) => [s.vMain, pressed && { opacity: 0.6 }]}
      >
          <View style={s.vTop}>
            <Kvalita level={v.res} label={v.resLabel} />
            <Text style={[type.headline, type.numbers, { color: c.text }]}>{res}</Text>
            {v.resEstimated ? <Text style={[type.footnote, { color: c.soft }]}>odhad</Text> : null}
          </View>
          <View style={s.vLang}>
            <Ikona name={jazykIkona(v.lang)} size={14} color={c.text} />
            <Text style={[type.subhead, { color: c.text }]}>{jazyk}</Text>
          </View>
          <Text style={[type.footnote, { color: c.text }]} numberOfLines={2}>{v.title}</Text>
          {meta ? <Text style={[type.footnote, type.numbers, { color: c.soft }]}>{meta}</Text> : null}
          {best ? (
            <View style={s.vLang}>
              <Ikona name="star.fill" size={12} color={c.accent} />
              <Text style={[type.footnote, s.bold, { color: c.accent }]}>nejlepší podle pravidel</Text>
            </View>
          ) : null}
      </Pressable>
        <Pressable
          onPress={() => onDownload(v)}
          disabled={!!busy}
          accessibilityRole="button"
          accessibilityLabel={`Stáhnout ${v.title}`}
          style={({ pressed }) => [s.dl, { backgroundColor: c.fill }, pressed && { opacity: 0.6 }]}
        >
          {busy === v.id ? <ActivityIndicator /> : <Ikona name="arrow.down.to.line" size={20} color={c.accent} weight="semibold" />}
        </Pressable>
      </View>
      {v.copies?.length ? (
        <View style={s.copies}>
          <Pressable onPress={() => setKopie(k => !k)} hitSlop={8} accessibilityRole="button" accessibilityState={{ expanded: kopie }}>
            <Text style={[type.footnote, s.bold, { color: c.accent }]}>
              {kopie ? 'Skrýt kopie' : `+${plural(v.copies.length, 'další kopie', 'další kopie', 'dalších kopií')} stejného souboru`}
            </Text>
          </Pressable>
          {kopie ? v.copies.map(copy => (
            <Pressable key={copy.id} onPress={() => menu(copy)} accessibilityRole="button" accessibilityLabel={`Kopie: ${copy.title}`} style={s.copy}>
              <Text style={[type.footnote, s.flex, { color: c.text }]} numberOfLines={2}>{copy.title}</Text>
              <Text style={[type.footnote, type.numbers, { color: c.soft }]}>{copy.size}</Text>
            </Pressable>
          )) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function Verze() {
  const c = useColors();
  const toast = useToast();
  const { id } = useLocalSearchParams();
  const tmdbId = Number(id);
  const { vlastnictvi, nactiServer } = useData();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [jazyk, setJazyk] = useState('all');
  const [kvalita, setKvalita] = useState('all');
  const [busy, setBusy] = useState(null);
  const movie = data?.movie || zPameti(tmdbId);

  const nactiVerze = useCallback(() => api.verze(tmdbId)
    .then(d => { if (d.movie) zapamatuj([d.movie]); setData(d); })
    .catch(err => setError(err)), [tmdbId]);
  useEffect(() => { nactiVerze(); }, [nactiVerze]);
  const nacti = () => { setError(null); nactiVerze(); };

  const zrusit = async jobId => {
    try { await api.uloha(jobId, 'cancel'); nactiServer(); toast('Stahování je zrušené.'); }
    catch (err) { toast(err.message, { tone: 'error' }); }
  };
  const poFronte = (job, title) => {
    nactiServer();
    toast(`Ve frontě: ${title}`, { tone: 'success', action: job?.id ? { label: 'Zrušit', onPress: () => zrusit(job.id) } : null });
  };
  const stahni = async source => {
    if (busy) return;
    const m = data.movie;
    setBusy(source.id);
    try {
      const res = await api.stahnout({ url: source.url, title: source.title }, { title: m.title, year: m.year, tmdbId: m.tmdbId });
      poFronte(res?.job || res, m.title);
    } catch (err) { toast(err.message, { tone: 'error' }); }
    finally { setBusy(null); }
  };
  const nejlepsi = async () => {
    setBusy('best');
    try { const res = await api.stahnoutNejlepsi(tmdbId); poFronte(res?.job, data.movie.title); }
    catch (err) { toast(err.message, { tone: 'error' }); }
    finally { setBusy(null); }
  };
  const hlidat = async on => {
    setBusy('watch');
    try {
      if (on) { const res = await api.hlidat(tmdbId); setData(d => ({ ...d, watch: res?.watch || res })); toast('Hlídám. Ozvu se, až se objeví verze podle tvých pravidel.', { tone: 'success' }); }
      else { await api.nehlidat(tmdbId); setData(d => ({ ...d, watch: null })); toast('Už nehlídám.'); }
      nactiServer();
    } catch (err) { toast(err.message, { tone: 'error' }); }
    finally { setBusy(null); }
  };

  const titul = <Stack.Screen options={{ title: movie?.title ? `Verze · ${movie.title}` : 'Verze' }} />;

  if (!data) {
    return (
      <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic">
        {titul}
        {error ? (
          <>
            <Chyba error={error} onRetry={nacti} />
            {error.kind !== 'network' && error.kind !== 'timeout' ? (
              <View style={s.center}><Tlacitko title="Otevřít Filmovnu na webu" icon="safari" variant="plain" size="medium" onPress={() => otevritWeb(toast)} /></View>
            ) : null}
          </>
        ) : (
          <Nacitani text={'Prohledávám Přehraj.to…\nHledá český, anglický i původní název.'} />
        )}
      </ScrollView>
    );
  }

  const rows = data.results || [];
  const testJ = JAZYKY.find(f => f[0] === jazyk)?.[2] || (() => true);
  const testK = KVALITY.find(f => f[0] === kvalita)?.[2] || (() => true);
  const shown = rows.filter(r => testJ(r) && testK(r));
  const own = vlastnictvi(tmdbId);
  const best = rows.find(r => r.id === data.best);
  const watch = data.watch;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      {titul}
      <View style={[s.bestCard, { backgroundColor: c.card }]}>
        <Text style={[type.footnote, s.bold, { color: c.soft }]}>{best ? 'Nejlepší podle tvých pravidel' : 'Podle tvých pravidel zatím nic'}</Text>
        <Text style={[type.headline, { color: c.text }]}>{best ? data.bestLabel : 'Žádná verze nesplňuje pravidla.'}</Text>
        <Text style={[type.footnote, { color: c.soft }]}>
          {`Pravidla: ${data.rules || '—'}`}
          {watch ? ` · ${HLIDANI[watch.status] || 'Hlídám'}${watch.checkedAt ? `, naposledy ${pred(watch.checkedAt)}` : ''}` : best ? '' : ' · Můžu ho pohlídat a ozvat se, až se objeví.'}
        </Text>
        <View style={s.bestActions}>
          {best ? <Tlacitko title="Stáhnout nejlepší" icon="arrow.down.circle.fill" variant="prominent" full busy={busy === 'best'} disabled={!!busy} onPress={nejlepsi} /> : null}
          {watch ? (
            <Tlacitko title="Přestat hlídat" icon="xmark" size="medium" full busy={busy === 'watch'} disabled={!!busy} onPress={() => hlidat(false)} />
          ) : !best ? (
            <Tlacitko title="Hlídat film" icon="eye.fill" variant="prominent" full busy={busy === 'watch'} disabled={!!busy} onPress={() => hlidat(true)} />
          ) : null}
        </View>
        <Text style={[type.footnote, { color: c.soft }]}>Pravidla nastavíš ve webové Filmovně.</Text>
      </View>

      {own.lib ? (
        <View style={s.note}>
          <Ikona name="checkmark.circle.fill" size={16} color={c.cobalt} />
          <Text style={[type.subhead, s.flex, { color: c.text }]}>
            {`V knihovně už máš ${own.kvality.length ? own.kvality.join(', ') : 'tenhle film'}. Nová verze se uloží vedle.`}
          </Text>
        </View>
      ) : null}

      {rows.length ? (
        <>
          <Cipy label="Jazyk" list={JAZYKY} value={jazyk} onChange={setJazyk} rows={rows} />
          <Cipy label="Kvalita" list={KVALITY} value={kvalita} onChange={setKvalita} rows={rows} />
        </>
      ) : null}

      <Sekce
        title={`${plural(rows.length, 'verze', 'verze', 'verzí')} z ${plural(data.files || 0, 'souboru', 'souborů', 'souborů')}`}
        footer="Jazyk a kvalita jsou odhad z názvu souboru. Skutečné rozlišení se ověří po stažení."
      >
        {shown.length ? shown.map(v => <RadekVerze key={v.id} v={v} best={v.id === data.best} busy={busy} onDownload={stahni} />) : (
          <Text style={[type.subhead, s.empty, { color: c.soft }]}>
            {rows.length ? 'Tomuhle filtru nic neodpovídá.' : 'Na Přehraj.to se nic nenašlo. Nech film hlídat, nebo to zkus později.'}
          </Text>
        )}
      </Sekce>
      {(data.warnings || []).map(w => (
        <Text key={w} style={[type.footnote, s.warning, { color: c.soft }]}>{w}</Text>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingTop: 8, paddingBottom: 48 },
  center: { alignItems: 'center' },
  bestCard: { marginHorizontal: 16, borderRadius: 22, padding: 16, gap: 6 },
  bestActions: { gap: 10, marginVertical: 8 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginHorizontal: 32, marginTop: 16 },
  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, borderRadius: 18, paddingHorizontal: 14 },
  chipText: { fontWeight: '600' },
  version: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  vMain: { flex: 1, gap: 3 },
  vTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vLang: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  bold: { fontWeight: '600' },
  dl: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  copies: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  copy: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 },
  flex: { flex: 1 },
  empty: { padding: 16 },
  warning: { marginHorizontal: 32, marginTop: 8 },
});
