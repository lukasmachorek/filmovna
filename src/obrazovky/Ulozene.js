// Uložené: Chci vidět jako mřížka plakátů, Nezajímá jako seznam. Každé odebrání jde vrátit.
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Stack } from 'expo-router';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { useData } from '../data';
import { useCesty } from '../skupina';
import { type, useBarvyListy, useColors } from '../theme';
import { nabidka } from '../ui/akce';
import { shoda } from '../ui/hooks';
import Ikona from '../ui/Ikona';
import { Lista } from '../ui/Lista';
import Plakat from '../ui/Plakat';
import RadekFilmu from '../ui/RadekFilmu';
import { Sekce } from '../ui/Seznam';
import { Chyba, Nacitani, Prazdne } from '../ui/Stavy';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

const PATICKA = 'Odebráním ze seznamu se žádný film z NASu ani z Jellyfinu nesmaže.';

export default function Ulozene() {
  const c = useColors();
  const lista = useBarvyListy();
  const cesty = useCesty();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { prefs, nactiUlozene, vlastnictvi, nastavVolbu, odeberVolbu, vratVolbu } = useData();
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const saved = prefs.list.filter(p => p.status === 'saved');
  const dismissed = prefs.list.filter(p => p.status === 'dismissed');
  const list = (tab === 0 ? saved : dismissed).filter(p => shoda(q, p.movie.title, p.movie.originalTitle));

  const obnov = async () => { setRefreshing(true); await nactiUlozene(); setRefreshing(false); };
  const chyba = err => toast(err.message, { tone: 'error' });

  const odeber = async (movie, text = 'Odebráno ze seznamu.') => {
    try {
      const previous = await odeberVolbu(movie.tmdbId);
      toast(text, { action: { label: 'Vrátit', onPress: () => previous && nastavVolbu(previous.movie, previous.status).catch(chyba) } });
    } catch (err) { chyba(err); }
  };
  const presun = async (movie, status) => {
    try {
      const previous = await nastavVolbu(movie, status);
      toast(status === 'saved' ? 'Přesunuto do Chci vidět.' : 'Přesunuto do Nezajímá.', { action: { label: 'Vrátit', onPress: () => vratVolbu(movie, previous).catch(chyba) } });
    } catch (err) { chyba(err); }
  };
  const menuChci = movie => nabidka({
    title: movie.title,
    options: [
      { label: 'Odebrat ze seznamu', destructive: true, onPress: () => odeber(movie) },
      { label: 'Přesunout do Nezajímá', onPress: () => presun(movie, 'dismissed') },
    ],
  });

  const sloupec = Math.floor((Math.min(width, 700) - 32 - 2 * 12) / 3);

  let obsah;
  if (!prefs.loaded) obsah = <Nacitani text="Načítám uložené filmy…" />;
  else if (prefs.error && !prefs.list.length) obsah = <Chyba error={prefs.error} onRetry={nactiUlozene} />;
  else if (!list.length && q) obsah = <Prazdne icon="magnifyingglass" title={`Pro „${q}“ tu nic není.`} />;
  else if (!list.length && tab === 0) {
    obsah = (
      <Prazdne icon="heart" title="Zatím nic v Chci vidět" message="V Objevovat potáhni kartu doprava, nebo v detailu filmu klepni na Chci vidět.">
        <Tlacitko title="Objevovat" icon="rectangle.stack.fill" size="medium" onPress={() => cesty.zalozka('objevovat')} />
      </Prazdne>
    );
  } else if (!list.length) {
    obsah = <Prazdne icon="xmark" title="Nic tu není" message="Filmy, které v Objevovat odmítneš, se ukážou tady. Odsud je můžeš vrátit do tipů." />;
  } else if (tab === 0) {
    obsah = (
      <>
        <View style={s.grid}>
          {list.map(({ movie }) => {
            const lib = !!vlastnictvi(movie.tmdbId).lib;
            return (
              <Pressable
                key={movie.tmdbId}
                onPress={() => cesty.film(movie.tmdbId)}
                onLongPress={() => menuChci(movie)}
                delayLongPress={350}
                accessibilityRole="button"
                accessibilityLabel={[movie.title, movie.year, lib ? 'v knihovně' : ''].filter(Boolean).join(', ')}
                accessibilityHint="Otevře detail. Akcemi film odebereš nebo přesuneš."
                accessibilityActions={[{ name: 'odebrat', label: 'Odebrat ze seznamu' }, { name: 'nezajima', label: 'Přesunout do Nezajímá' }]}
                onAccessibilityAction={e => (e.nativeEvent.actionName === 'odebrat' ? odeber(movie) : presun(movie, 'dismissed'))}
                style={({ pressed }) => [{ width: sloupec }, pressed && s.pressed]}
              >
                <View>
                  <Plakat uri={movie.poster} width={sloupec} height={Math.round(sloupec * 1.5)} radius={10} />
                  {lib ? (
                    <View style={[s.badge, { backgroundColor: c.plate }]}>
                      <Ikona name="checkmark.circle.fill" size={11} color={c.paper} />
                      <Text style={[type.caption, s.badgeText, { color: c.paper }]} maxFontSizeMultiplier={1.3}>V knihovně</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[type.footnote, s.title, { color: c.text }]} numberOfLines={2}>{movie.title}</Text>
                {movie.year ? <Text style={[type.caption, type.numbers, { color: c.soft }]}>{movie.year}</Text> : null}
              </Pressable>
            );
          })}
        </View>
        <Text style={[type.footnote, s.footer, { color: c.soft }]}>{`Podrž plakát pro další možnosti. ${PATICKA}`}</Text>
      </>
    );
  } else {
    obsah = (
      <Sekce inset={88} footer={PATICKA}>
        {list.map(({ movie }) => (
          <RadekFilmu
            key={movie.tmdbId}
            movie={movie}
            popis={false}
            onPress={() => cesty.film(movie.tmdbId)}
            accessibilityActions={[{ name: 'chci', label: 'Chci vidět' }, { name: 'vratit', label: 'Vrátit do tipů' }]}
            onAccessibilityAction={e => (e.nativeEvent.actionName === 'chci' ? presun(movie, 'saved') : odeber(movie, 'Vráceno do tipů.'))}
          >
            <View style={s.rowActions}>
              <Tlacitko title="Chci vidět" icon="heart.fill" size="small" onPress={() => presun(movie, 'saved')} />
              <Tlacitko title="Vrátit do tipů" size="small" onPress={() => odeber(movie, 'Vráceno do tipů.')} />
            </View>
          </RadekFilmu>
        ))}
      </Sekce>
    );
  }

  return (
    <>
      <Stack.SearchBar placeholder="Hledat v uložených" onChangeText={e => setQ(e.nativeEvent.text)} onCancelButtonPress={() => setQ('')} tintColor={lista.accent} />
      <Lista buttons={[{ icon: 'gearshape', label: 'Nastavení', onPress: cesty.nastaveni }]} />
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={obnov} />}
      >
        <View style={s.segment}>
          <SegmentedControl
            values={[`Chci vidět (${saved.length})`, `Nezajímá (${dismissed.length})`]}
            selectedIndex={tab}
            onChange={e => setTab(e.nativeEvent.selectedSegmentIndex)}
          />
        </View>
        {prefs.error && prefs.list.length ? <Chyba error={prefs.error} compact onRetry={nactiUlozene} /> : null}
        {obsah}
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 48 },
  segment: { marginHorizontal: 16, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, rowGap: 18, paddingHorizontal: 16, paddingTop: 20 },
  pressed: { opacity: 0.7 },
  badge: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 },
  badgeText: { fontWeight: '600' },
  title: { marginTop: 6, fontWeight: '600' },
  footer: { marginHorizontal: 32, marginTop: 24 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
