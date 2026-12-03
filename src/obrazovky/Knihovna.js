// Knihovna: co už je na NASu a co se právě stahuje.
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { api } from '../api';
import { useData } from '../data';
import { AKTIVNI, plural, uroven } from '../format';
import { useCesty } from '../skupina';
import { useBarvyListy, useColors } from '../theme';
import { otevritWeb } from '../ui/akce';
import { shoda } from '../ui/hooks';
import Ikona from '../ui/Ikona';
import Kvalita from '../ui/Kvalita';
import { Lista } from '../ui/Lista';
import { Radek, Sekce } from '../ui/Seznam';
import { Chyba, Nacitani, Prazdne } from '../ui/Stavy';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';
import Uloha from '../ui/Uloha';

const DEN = 24 * 3600 * 1000;
const PORADI = { downloading: 0, verifying: 1, importing: 2, resolving: 3, queued: 4, failed: 5, cancelled: 6, done: 7 };

export function dulezite(jobs, now = Date.now()) {
  return jobs
    .filter(j => j.kind !== 'episode' || AKTIVNI.includes(j.status) || j.status === 'failed')
    .filter(j => AKTIVNI.includes(j.status) || j.status === 'failed' || (j.status === 'done' && now - Date.parse(j.updatedAt) < DEN))
    .sort((a, b) => (PORADI[a.status] ?? 9) - (PORADI[b.status] ?? 9) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export default function Knihovna() {
  const c = useColors();
  const lista = useBarvyListy();
  const cesty = useCesty();
  const toast = useToast();
  const { library, server, nactiKnihovnu, nactiServer } = useData();
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const jobs = useMemo(() => dulezite(server.jobs), [server.jobs]);
  const movies = useMemo(() => library.movies.filter(m => shoda(q, m.title, m.folder)), [library.movies, q]);
  const shows = useMemo(() => library.shows.filter(m => shoda(q, m.title, m.folder)), [library.shows, q]);

  const obnov = async () => { setRefreshing(true); await Promise.all([nactiKnihovnu(), nactiServer()]); setRefreshing(false); };
  const spustit = async () => {
    try { await api.pozastavit(false); await nactiServer(); } catch (err) { toast(err.message, { tone: 'error' }); }
  };

  const list = tab === 0 ? movies : shows;
  let obsah;
  if (!library.loaded) obsah = <Nacitani text="Čtu složku s filmy…" />;
  else if (library.error && !library.movies.length) obsah = <Chyba error={library.error} onRetry={nactiKnihovnu} />;
  else if (!list.length) {
    obsah = q
      ? <Prazdne icon="magnifyingglass" title={`Pro „${q}“ v knihovně nic není.`} />
      : <Prazdne icon="film.stack.fill" title={tab === 0 ? 'Ve složce s filmy zatím nic není.' : 'Ve složce se seriály zatím nic není.'} message="Najdi film v Hledat a stáhni ho na NAS." />;
  } else {
    obsah = (
      <Sekce title={tab === 0 ? plural(list.length, 'film', 'filmy', 'filmů') : plural(list.length, 'seriál', 'seriály', 'seriálů')}>
        {list.map(m => {
          const kvality = [...new Set((m.files || []).map(f => f.quality).filter(Boolean))];
          const level = Math.max(0, ...kvality.map(uroven));
          const sub = [m.year, kvality.join(', '), m.tmdbId ? '' : 'bez TMDB ID'].filter(Boolean).join(' · ');
          return (
            <Radek
              key={m.folder}
              title={m.title}
              subtitle={sub}
              titleLines={2}
              chevron={!!m.tmdbId && tab === 0}
              onPress={m.tmdbId && tab === 0 ? () => cesty.film(m.tmdbId) : undefined}
              accessibilityLabel={[m.title, sub, m.subtitles ? 'má titulky' : ''].filter(Boolean).join(', ')}
              right={tab === 0 ? (
                <View style={s.right}>
                  {m.subtitles ? <Ikona name="captions.bubble.fill" size={16} color={c.soft} /> : null}
                  {kvality.length ? <Kvalita level={level} label={kvality[0]} color={c.cobalt} /> : null}
                </View>
              ) : null}
            />
          );
        })}
      </Sekce>
    );
  }

  return (
    <>
      <Stack.SearchBar placeholder="Hledat v knihovně" onChangeText={e => setQ(e.nativeEvent.text)} onCancelButtonPress={() => setQ('')} tintColor={lista.accent} />
      <Lista buttons={[
        { icon: 'safari', label: 'Otevřít Filmovnu na webu', onPress: () => otevritWeb(toast) },
        { icon: 'gearshape', label: 'Nastavení', onPress: cesty.nastaveni },
      ]} />
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={obnov} />}
      >
        {server.paused || jobs.length ? (
          <Sekce title="Stahování" style={s.first}>
            {server.paused ? (
              <Radek
                title="Fronta je pozastavená"
                subtitle="Čekající filmy se začnou stahovat po spuštění."
                icon="pause.fill"
                iconColor={c.soft}
                right={<Tlacitko title="Spustit" icon="play.fill" size="small" onPress={spustit} />}
              />
            ) : null}
            {jobs.slice(0, 5).map(job => <Uloha key={job.id} job={job} />)}
            <Radek title="Všechna stahování" chevron onPress={cesty.stahovani} tint />
          </Sekce>
        ) : null}
        {library.showsAvailable ? (
          <View style={s.segment}>
            <SegmentedControl
              values={[`Filmy (${library.movies.length})`, `Seriály (${library.shows.length})`]}
              selectedIndex={tab}
              onChange={e => setTab(e.nativeEvent.selectedSegmentIndex)}
            />
          </View>
        ) : null}
        {library.error && library.movies.length ? <Chyba error={library.error} compact onRetry={nactiKnihovnu} /> : null}
        {obsah}
        {!jobs.length && !server.paused && library.loaded ? (
          <Sekce>
            <Radek title="Všechna stahování" chevron onPress={cesty.stahovani} tint />
          </Sekce>
        ) : null}
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 48 },
  first: { marginTop: 8 },
  segment: { marginHorizontal: 16, marginTop: 24 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
