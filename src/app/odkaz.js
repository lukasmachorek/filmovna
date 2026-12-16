// Stáhnout z odkazu (sheet): vložíš odkaz na video z Přehraj.to, vybereš film z TMDB a přidáš ho do fronty.
// Stejný postup jako ve webové Filmovně: server z odkazu zjistí soubor, film určí TMDB ID.
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../api';
import { useData, zapamatuj } from '../data';
import { odhadNazvu, prehrajOdkaz } from '../format';
import { type, useColors } from '../theme';
import { otevritOdkaz } from '../ui/akce';
import Ikona from '../ui/Ikona';
import { Lista } from '../ui/Lista';
import RadekFilmu from '../ui/RadekFilmu';
import { Radek, Sekce } from '../ui/Seznam';
import { Nacitani } from '../ui/Stavy';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

export default function Odkaz() {
  const c = useColors();
  const router = useRouter();
  const toast = useToast();
  const { nactiServer } = useData();
  const params = useLocalSearchParams();
  const [odkaz, setOdkaz] = useState(typeof params.url === 'string' ? params.url : '');
  const [zdroj, setZdroj] = useState(null); // { url, title }
  const [nacitam, setNacitam] = useState(false);
  const [chyba, setChyba] = useState('');
  const [dotaz, setDotaz] = useState('');
  const [hledani, setHledani] = useState({ loading: false, movies: [], error: null, query: '' });
  const [vybrany, setVybrany] = useState(null);
  const [pridavam, setPridavam] = useState(false);
  const pozadavek = useRef(0);

  const nacti = useCallback(async text => {
    const url = String(text || '').trim();
    if (!url) return;
    setNacitam(true); setChyba(''); setZdroj(null); setVybrany(null);
    try {
      const z = await api.zdroj(/^https?:\/\//i.test(url) ? url : `https://${url}`);
      setZdroj(z);
      setDotaz(odhadNazvu(z.title));
    } catch (err) {
      setChyba(err.message);
    } finally { setNacitam(false); }
  }, []);

  // Odkaz z Hledat se načte rovnou.
  useEffect(() => {
    if (typeof params.url !== 'string' || !params.url) return undefined;
    const timer = setTimeout(() => nacti(params.url), 0);
    return () => clearTimeout(timer);
  }, [params.url, nacti]);

  // Hledání filmu v TMDB během psaní (400 ms po posledním úhozu).
  const text = dotaz.trim();
  const hledat = !!zdroj && text.length >= 2;
  useEffect(() => {
    if (!hledat) { pozadavek.current++; return undefined; }
    const id = ++pozadavek.current;
    const timer = setTimeout(async () => {
      setHledani(h => ({ ...h, loading: true, error: null }));
      try {
        const data = await api.hledat(text);
        if (id !== pozadavek.current) return;
        zapamatuj(data.movies);
        setHledani({ loading: false, movies: (data.movies || []).slice(0, 8), error: null, query: text });
      } catch (err) {
        if (id === pozadavek.current) setHledani({ loading: false, movies: [], error: err, query: text });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [hledat, text]);
  const vysledky = hledat ? hledani : { loading: false, movies: [], error: null, query: '' };

  const pridat = async () => {
    if (!zdroj || !vybrany || pridavam) return;
    setPridavam(true); setChyba('');
    try {
      await api.stahnout({ url: zdroj.url, title: zdroj.title }, { title: vybrany.title, year: vybrany.year, tmdbId: vybrany.tmdbId });
      nactiServer();
      toast(`Ve frontě: ${vybrany.title}`, { tone: 'success' });
      router.back();
    } catch (err) { setChyba(err.message); }
    finally { setPridavam(false); }
  };

  const pole = [type.body, s.input, { color: c.text }];
  const rokVNazvu = zdroj?.title.match(/\b(19\d{2}|20\d{2})\b/)?.[1];

  return (
    <KeyboardAvoidingView style={[s.flex, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Lista buttons={[{ label: 'Zrušit', text: 'Zrušit', onPress: () => router.back() }]} placement="left" />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Sekce
          style={s.first}
          title="Odkaz na Přehraj.to"
          footer="Otevři video na Přehraj.to, zkopíruj adresu stránky a vlož ji sem."
        >
          <View style={s.field}>
            <Ikona name="link" size={18} color={c.soft} />
            <TextInput
              value={odkaz}
              onChangeText={t => { setOdkaz(t); if (zdroj) { setZdroj(null); setVybrany(null); } }}
              style={pole}
              placeholder="https://prehraj.to/…"
              placeholderTextColor={c.soft}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              textContentType="URL"
              returnKeyType="go"
              autoFocus={!params.url}
              onSubmitEditing={() => nacti(odkaz)}
              accessibilityLabel="Odkaz na video z Přehraj.to"
            />
            {!zdroj ? <Tlacitko title="Načíst" size="small" busy={nacitam} disabled={!odkaz.trim()} onPress={() => nacti(odkaz)} /> : null}
          </View>
        </Sekce>

        {chyba && !zdroj ? <Text style={[type.footnote, s.error, { color: c.red }]} accessibilityLiveRegion="assertive">{chyba}</Text> : null}

        {zdroj ? (
          <>
            <Sekce title="Soubor">
              <Radek
                title={zdroj.title}
                icon="film"
                iconColor={c.soft}
                titleLines={3}
                subtitle={prehrajOdkaz(zdroj.url) ? 'Otevřít na Přehraj.to' : undefined}
                onPress={prehrajOdkaz(zdroj.url) ? () => otevritOdkaz(zdroj.url, toast) : undefined}
                accessibilityHint="Otevře video na Přehraj.to."
              />
            </Sekce>

            <Sekce
              title="Ke kterému filmu patří?"
              footer={`Podle filmu se soubor pojmenuje a zařadí do knihovny.${rokVNazvu ? ` V názvu souboru je rok ${rokVNazvu}.` : ''}`}
            >
              <View style={s.field}>
                <Ikona name="magnifyingglass" size={18} color={c.soft} />
                <TextInput
                  value={dotaz}
                  onChangeText={setDotaz}
                  style={pole}
                  placeholder="Název filmu"
                  placeholderTextColor={c.soft}
                  autoCorrect={false}
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                  accessibilityLabel="Hledat film v TMDB"
                />
              </View>
            </Sekce>

            {vysledky.error ? (
              <Text style={[type.footnote, s.error, { color: c.red }]}>{vysledky.error.message}</Text>
            ) : vysledky.loading && !vysledky.movies.length ? (
              <Nacitani text="Hledám film…" />
            ) : vysledky.query && !vysledky.movies.length ? (
              <Text style={[type.footnote, s.error, { color: c.soft }]}>{`Pro „${vysledky.query}“ TMDB nic nenašlo. Zkus původní nebo anglický název.`}</Text>
            ) : vysledky.movies.length ? (
              <Sekce inset={88}>
                {vysledky.movies.map(movie => (
                  <RadekFilmu key={movie.tmdbId} movie={movie} popis={false} onPress={() => setVybrany(movie)}>
                    {vybrany?.tmdbId === movie.tmdbId ? (
                      <View style={s.vybrano}>
                        <Ikona name="checkmark.circle.fill" size={16} color={c.accent} />
                        <Text style={[type.footnote, s.bold, { color: c.accent }]}>Vybráno</Text>
                      </View>
                    ) : null}
                  </RadekFilmu>
                ))}
              </Sekce>
            ) : null}

            {chyba ? <Text style={[type.footnote, s.error, { color: c.red }]} accessibilityLiveRegion="assertive">{chyba}</Text> : null}

            <Tlacitko
              title={vybrany ? `Stáhnout jako ${vybrany.title}${vybrany.year ? ` (${vybrany.year})` : ''}` : 'Vyber film'}
              icon="arrow.down.circle.fill"
              variant="prominent"
              full
              busy={pridavam}
              disabled={!vybrany}
              onPress={pridat}
              style={s.button}
            />
          </>
        ) : nacitam ? <Nacitani text="Načítám odkaz…" /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: 48 },
  first: { marginTop: 16 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 12, minHeight: 50 },
  input: { flex: 1, minWidth: 0, minHeight: 50 },
  error: { marginHorizontal: 32, marginTop: 8 },
  vybrano: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bold: { fontWeight: '600' },
  button: { marginHorizontal: 16, marginTop: 24 },
});
