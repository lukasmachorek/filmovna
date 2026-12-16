// Hledat: film podle názvu v TMDB. Hledá se během psaní (od 2 znaků, 400 ms po posledním úhozu).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { Stack } from 'expo-router';
import { api, storage } from '../api';
import { zapamatuj } from '../data';
import { jeOdkaz } from '../format';
import { useCesty } from '../skupina';
import { type, useBarvyListy, useColors } from '../theme';
import { Lista } from '../ui/Lista';
import RadekFilmu from '../ui/RadekFilmu';
import { Radek, Sekce } from '../ui/Seznam';
import { Chyba, Nacitani, Prazdne } from '../ui/Stavy';

const KLIC = 'filmovna.hledani';

export default function Hledat() {
  const c = useColors();
  const lista = useBarvyListy();
  const cesty = useCesty();
  const pole = useRef(null);
  const [q, setQ] = useState('');
  const [stav, setStav] = useState({ query: '', results: [], loading: false, error: null });
  const [nedavna, setNedavna] = useState([]);
  const pozadavek = useRef(0);

  useEffect(() => {
    storage.get(KLIC).then(v => setNedavna(JSON.parse(v || '[]'))).catch(() => {});
  }, []);

  const zapamatujHledani = useCallback(text => {
    const t = text.trim();
    if (t.length < 2) return;
    setNedavna(list => {
      const next = [t, ...list.filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
      storage.set(KLIC, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const hledej = useCallback(async text => {
    const id = ++pozadavek.current;
    setStav(s => ({ ...s, query: text, loading: true, error: null }));
    try {
      const data = await api.hledat(text);
      if (id !== pozadavek.current) return;
      zapamatuj(data.movies);
      setStav({ query: text, results: data.movies || [], loading: false, error: null });
    } catch (err) {
      if (id === pozadavek.current) setStav({ query: text, results: [], loading: false, error: err });
    }
  }, []);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2 || jeOdkaz(text)) { pozadavek.current++; return undefined; }
    const timer = setTimeout(() => hledej(text), 400);
    return () => clearTimeout(timer);
  }, [q, hledej]);

  const vyplnit = text => { pole.current?.setText?.(text); setQ(text); };
  const vymazat = () => { setNedavna([]); storage.remove(KLIC).catch(() => {}); };
  const otevrit = movie => { zapamatujHledani(q); cesty.film(movie.tmdbId); };

  const text = q.trim();
  let obsah;
  if (jeOdkaz(text)) {
    obsah = (
      <Sekce title="Odkaz" footer="Z odkazu na video z Přehraj.to stáhneš soubor rovnou. Jen vybereš, ke kterému filmu patří.">
        <Radek title="Stáhnout z tohoto odkazu" subtitle={text} subtitleLines={1} icon="link" chevron onPress={() => cesty.odkaz(text)} />
      </Sekce>
    );
  } else if (text.length < 2) {
    obsah = nedavna.length ? (
      <Sekce
        title="Nedávná hledání"
        right={(
          <Pressable onPress={vymazat} hitSlop={10} accessibilityRole="button" accessibilityLabel="Vymazat nedávná hledání">
            <Text style={[type.subhead, { color: c.accent }]}>Vymazat</Text>
          </Pressable>
        )}
      >
        {nedavna.map(item => <Radek key={item} title={item} icon="clock" iconColor={c.soft} onPress={() => vyplnit(item)} />)}
      </Sekce>
    ) : (
      <Prazdne
        icon="magnifyingglass"
        title="Najdi film podle názvu"
        message="Hledá v TMDB česky i anglicky. Z detailu filmu ho uložíš do Chci vidět nebo stáhneš na NAS. Můžeš sem vložit i odkaz z Přehraj.to."
      />
    );
  } else if (stav.error) {
    obsah = <Chyba error={stav.error} onRetry={() => hledej(text)} />;
  } else if (stav.loading && !stav.results.length) {
    obsah = <Nacitani text="Hledám…" />;
  } else if (stav.query && !stav.results.length) {
    obsah = <Prazdne icon="film" title={`Pro „${stav.query}“ TMDB nic nenašlo.`} message="Zkus původní nebo anglický název." />;
  } else {
    obsah = (
      <Sekce inset={88}>
        {stav.results.map(movie => <RadekFilmu key={movie.tmdbId} movie={movie} onPress={() => otevrit(movie)} />)}
      </Sekce>
    );
  }

  return (
    <>
      <Stack.SearchBar
        ref={pole}
        placeholder="Film nebo odkaz z Přehraj.to"
        onChangeText={e => setQ(e.nativeEvent.text)}
        onSearchButtonPress={e => { const t = e.nativeEvent.text || q; setQ(t); if (jeOdkaz(t)) cesty.odkaz(t.trim()); else zapamatujHledani(t); }}
        onCancelButtonPress={() => setQ('')}
        autoCapitalize="none"
        hideWhenScrolling={false}
        tintColor={lista.accent}
      />
      <Lista buttons={[{ icon: 'gearshape', label: 'Nastavení', onPress: cesty.nastaveni }]} />
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
      >
        {Platform.OS === 'web' ? (
          // Jen náhled na webu: nativní vyhledávací pole tam není.
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Film podle názvu"
            placeholderTextColor={c.soft}
            style={[type.body, s.webField, { backgroundColor: c.fill, color: c.text }]}
          />
        ) : null}
        {obsah}
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 40 },
  webField: { marginHorizontal: 16, marginTop: 64, borderRadius: 12, paddingHorizontal: 14, minHeight: 40 },
});
