// Objevovat: tipy jako karty. Doprava = Chci vidět, doleva = Nezajímá, Zpět vrací volby po jedné.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { api } from '../api';
import { useData, zapamatuj } from '../data';
import { useCesty } from '../skupina';
import { type, useColors } from '../theme';
import { useOmezitPohyb } from '../ui/hooks';
import Ikona from '../ui/Ikona';
import KartaTipu from '../ui/KartaTipu';
import { Lista } from '../ui/Lista';
import { Chyba, Nacitani, Prazdne } from '../ui/Stavy';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

const MAX_STRANEK = 5;
// Druhy tipů ze Seerru (Filmovna 1.5+). Starší server druh ignoruje a pošle mix.
const DRUHY = [
  { key: 'mix', label: 'Pro tebe' },
  { key: 'trending', label: 'Trendy', info: 'Co teď frčí podle Seerru' },
  { key: 'popular', label: 'Populární', info: 'Populární filmy ze Seerru' },
  { key: 'upcoming', label: 'Brzy vyjde', info: 'Filmy, které teprve vyjdou. Datum premiéry je na kartě.' },
];

function KulateTlacitko({ icon, label, size, prominent, disabled, onPress, color }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [s.round, disabled && s.off, pressed && s.pressed]}
    >
      <View style={[s.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: prominent ? c.accentFill : c.card }]}>
        <Ikona name={icon} size={size * 0.4} color={prominent ? c.onAccent : color || c.text} weight="semibold" />
      </View>
      <Text style={[type.caption, s.roundLabel, { color: c.text }]} maxFontSizeMultiplier={1.4}>{label}</Text>
    </Pressable>
  );
}

export default function Objevovat() {
  const c = useColors();
  const cesty = useCesty();
  const toast = useToast();
  const omezit = useOmezitPohyb();
  const { volba, nastavVolbu, vratVolbu, vlastnictvi } = useData();
  const [feed, setFeed] = useState({ cards: [], page: 0, info: null, warning: '', personalized: false, loading: true, error: null, end: false });
  const [historie, setHistorie] = useState([]);
  const seen = useRef(new Set());
  const busy = useRef(false);
  const [druh, setDruh] = useState(0);
  const druhRef = useRef('mix');
  const beh = useRef(0); // při přepnutí druhu se starší načítání zahodí
  const karta = useRef(null);

  const nacti = useCallback(async (page, refresh = false) => {
    if (busy.current) return;
    busy.current = true;
    const run = beh.current, kind = druhRef.current;
    setFeed(f => ({ ...f, loading: true, error: null }));
    try {
      const data = refresh ? await api.obnovitTipy(kind) : await api.tipy(page, kind);
      if (run !== beh.current) return;
      zapamatuj(data.movies);
      const first = refresh || page === 1;
      if (first) seen.current = new Set();
      const fresh = data.movies.filter(m => !seen.current.has(m.tmdbId));
      fresh.forEach(m => seen.current.add(m.tmdbId));
      setFeed(f => ({
        cards: first ? fresh : [...f.cards, ...fresh],
        page: data.page || page,
        info: data.library,
        warning: data.warning || '',
        personalized: !!data.personalized,
        loading: false,
        error: null,
        end: (data.page || page) >= MAX_STRANEK || !fresh.length,
      }));
    } catch (err) {
      if (run === beh.current) setFeed(f => ({ ...f, loading: false, error: err }));
    } finally {
      if (run === beh.current) busy.current = false;
    }
  }, []);

  const prepni = useCallback(index => {
    if (index === druh || !DRUHY[index]) return;
    beh.current++;
    busy.current = false;
    druhRef.current = DRUHY[index].key;
    setDruh(index);
    setHistorie([]);
    seen.current = new Set();
    setFeed({ cards: [], page: 0, info: null, warning: '', personalized: false, loading: true, error: null, end: false });
    nacti(1);
  }, [druh, nacti]);

  useEffect(() => { nacti(1); }, [nacti]);

  // Když zbývá míň než 5 karet, přinese další stránku.
  useEffect(() => {
    if (!feed.loading && !feed.error && !feed.end && feed.page > 0 && feed.cards.length < 5) nacti(feed.page + 1);
  }, [feed, nacti]);

  // Plakáty dalších dvou karet se stáhnou předem.
  const dalsi = feed.cards.slice(1, 3).map(m => m.poster).filter(Boolean).join('|');
  useEffect(() => { if (dalsi) Image.prefetch(dalsi.split('|')).catch(() => {}); }, [dalsi]);

  const vyber = useCallback(async (movie, status) => {
    const previous = volba(movie.tmdbId);
    setFeed(f => ({ ...f, cards: f.cards.filter(m => m.tmdbId !== movie.tmdbId) }));
    setHistorie(h => [{ movie, previous }, ...h].slice(0, 20));
    try {
      await nastavVolbu(movie, status);
    } catch (err) {
      setHistorie(h => h.filter(x => x.movie.tmdbId !== movie.tmdbId));
      setFeed(f => ({ ...f, cards: [movie, ...f.cards.filter(m => m.tmdbId !== movie.tmdbId)] }));
      toast(err.message, { tone: 'error' });
    }
  }, [volba, nastavVolbu, toast]);

  const zpet = useCallback(async () => {
    const [last, ...rest] = historie;
    if (!last) return;
    setHistorie(rest);
    setFeed(f => ({ ...f, cards: [last.movie, ...f.cards.filter(m => m.tmdbId !== last.movie.tmdbId)] }));
    AccessibilityInfo.announceForAccessibility(`Vráceno: ${last.movie.title}`);
    try {
      await vratVolbu(last.movie, last.previous);
    } catch (err) {
      setHistorie(h => [last, ...h]);
      setFeed(f => ({ ...f, cards: f.cards.filter(m => m.tmdbId !== last.movie.tmdbId) }));
      toast(err.message, { tone: 'error' });
    }
  }, [historie, vratVolbu, toast]);

  const [top, next] = feed.cards;
  // Tipy dává Seerr (Filmovna 1.4+): doporučení k uloženým filmům, trendy a populární.
  const info = feed.page > 0
    ? DRUHY[druh].info || (feed.personalized ? 'Tipy ze Seerru podle tvých uložených filmů' : 'Trendy a oblíbené filmy ze Seerru')
    : '';

  let obsah;
  if (top) {
    obsah = (
      <>
        {next ? (
          <View style={s.back} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <KartaTipu key={`n${next.tmdbId}`} movie={next} owned={!!vlastnictvi(next.tmdbId).lib} reduceMotion />
          </View>
        ) : null}
        <KartaTipu
          key={top.tmdbId}
          ref={karta}
          movie={top}
          owned={!!vlastnictvi(top.tmdbId).lib}
          reduceMotion={omezit}
          onChoose={status => vyber(top, status)}
          onOpen={() => cesty.film(top.tmdbId)}
        />
      </>
    );
  } else if (feed.loading) {
    obsah = <Nacitani text="Vybírám filmy podle tvé knihovny…" style={s.fill} />;
  } else if (feed.error) {
    obsah = <Chyba error={feed.error} onRetry={() => nacti(feed.page ? feed.page + 1 : 1)} style={s.fill} />;
  } else {
    obsah = (
      <Prazdne icon="sparkles" title="Tenhle výběr máš prohlédnutý." message="Obnov tipy, nebo se podívej, co máš v Chci vidět." style={s.fill}>
        <Tlacitko title="Obnovit tipy" icon="arrow.clockwise" size="medium" onPress={() => nacti(1, true)} />
        <Tlacitko title="Uložené" variant="plain" size="medium" onPress={() => cesty.zalozka('ulozene')} />
      </Prazdne>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={[s.screen, { backgroundColor: c.bg }]}>
      <Lista buttons={[
        { icon: 'arrow.clockwise', label: 'Obnovit tipy', onPress: () => nacti(1, true) },
        { icon: 'gearshape', label: 'Nastavení', onPress: cesty.nastaveni },
      ]} />
      <View style={s.segment}>
        <SegmentedControl values={DRUHY.map(d => d.label)} selectedIndex={druh} onChange={e => prepni(e.nativeEvent.selectedSegmentIndex)} />
      </View>
      {feed.warning || info ? (
        <View style={s.info}>
          {feed.warning ? <Ikona name="exclamationmark.triangle.fill" size={14} color={c.soft} /> : null}
          <Text style={[type.footnote, s.infoText, { color: c.soft }]} numberOfLines={3}>{feed.warning || info}</Text>
        </View>
      ) : null}
      <View style={s.stack}>{obsah}</View>
      <View style={s.buttons}>
        <KulateTlacitko icon="xmark" label="Nezajímá" size={60} disabled={!top} onPress={() => karta.current?.swipe(-1)} />
        <KulateTlacitko icon="arrow.uturn.backward" label="Zpět" size={44} disabled={!historie.length} color={c.accent} onPress={zpet} />
        <KulateTlacitko icon="heart.fill" label="Chci vidět" size={60} prominent disabled={!top} onPress={() => karta.current?.swipe(1)} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  segment: { marginHorizontal: 16, marginTop: 4 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 2 },
  infoText: { flex: 1 },
  stack: { flex: 1, marginHorizontal: 16, marginTop: 10, marginBottom: 6 },
  back: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, transform: [{ scale: 0.94 }, { translateY: 26 }], opacity: 0.9 },
  fill: { flex: 1 },
  buttons: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 36, paddingTop: 14, paddingBottom: 12 },
  round: { alignItems: 'center', gap: 6, minWidth: 72 },
  circle: {
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 },
  },
  roundLabel: { fontWeight: '600', textAlign: 'center' },
  off: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
});
