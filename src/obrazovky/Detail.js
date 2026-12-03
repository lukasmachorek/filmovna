// Detail filmu: deska, stav na NASu, Chci vidět, o čem je a cesta ke stažení.
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../api';
import { useData, zapamatuj, zPameti } from '../data';
import { cislo, HLIDANI, procenta, STAVY, uroven } from '../format';
import { useCesty } from '../skupina';
import { type, useColors } from '../theme';
import { nabidka } from '../ui/akce';
import Deska from '../ui/Deska';
import Kvalita from '../ui/Kvalita';
import { Radek, Sekce } from '../ui/Seznam';
import { Chyba, Nacitani } from '../ui/Stavy';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

function datum(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

export default function Detail() {
  const c = useColors();
  const { id } = useLocalSearchParams();
  const tmdbId = Number(id);
  const cesty = useCesty();
  const toast = useToast();
  const { volba, vlastnictvi, nastavVolbu, odeberVolbu, vratVolbu } = useData();
  const [movie, setMovie] = useState(() => zPameti(tmdbId));
  const [error, setError] = useState(null);

  const stahni = useCallback(() => api.film(tmdbId)
    .then(m => { if (m) { zapamatuj([m]); setMovie(prev => ({ ...prev, ...m })); } })
    .catch(err => setError(err)), [tmdbId]);
  useEffect(() => { stahni(); }, [stahni]);
  const nacti = () => { setError(null); stahni(); };

  if (!movie) {
    return (
      <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic">
        {error ? <Chyba error={error} onRetry={nacti} /> : <Nacitani text="Načítám film…" />}
      </ScrollView>
    );
  }

  const own = vlastnictvi(tmdbId);
  const pref = volba(tmdbId);

  const zvol = async status => {
    try {
      const previous = await nastavVolbu(movie, status);
      toast(status === 'saved' ? 'Uloženo do Chci vidět.' : 'Přesunuto do Nezajímá.', {
        action: { label: 'Vrátit', onPress: () => vratVolbu(movie, previous).catch(err => toast(err.message, { tone: 'error' })) },
      });
    } catch (err) { toast(err.message, { tone: 'error' }); }
  };
  const odeber = async () => {
    try {
      const previous = await odeberVolbu(tmdbId);
      toast('Odebráno ze seznamu.', {
        action: { label: 'Vrátit', onPress: () => previous && nastavVolbu(previous.movie, previous.status).catch(err => toast(err.message, { tone: 'error' })) },
      });
    } catch (err) { toast(err.message, { tone: 'error' }); }
  };

  const genres = (movie.genreNames || []).join(', ');
  const pct = own.job ? procenta(own.job) : null;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <Deska movie={movie} />

      {own.lib || own.job || own.watch ? (
        <Sekce title="Na NASu">
          {own.lib ? (
            <Radek
              title="V knihovně"
              subtitle={own.kvality.length ? own.kvality.join(', ') : own.lib.folder}
              icon="checkmark.circle.fill"
              iconColor={c.cobalt}
              right={own.kvality.length ? <Kvalita level={Math.max(...own.kvality.map(uroven))} label={own.kvality[0]} /> : null}
            />
          ) : null}
          {own.job ? (
            <Radek
              title={STAVY[own.job.status] || own.job.status}
              subtitle={pct != null ? `${cislo(pct)} %` : own.job.message}
              icon="arrow.down.circle.fill"
              iconColor={c.cobalt}
              chevron
              onPress={cesty.stahovani}
            />
          ) : null}
          {own.watch ? (
            <Radek title={HLIDANI[own.watch.status] || 'Hlídám'} subtitle="Ozvu se, až se objeví verze podle tvých pravidel." icon="eye.fill" iconColor={c.soft} />
          ) : null}
        </Sekce>
      ) : null}

      <View style={s.choice}>
        {pref?.status === 'saved' ? (
          <Tlacitko
            title="V Chci vidět"
            icon="checkmark"
            full
            accessibilityHint="Nabídne odebrání ze seznamu nebo přesun do Nezajímá."
            onPress={() => nabidka({
              title: movie.title,
              options: [
                { label: 'Odebrat ze seznamu', destructive: true, onPress: odeber },
                { label: 'Přesunout do Nezajímá', onPress: () => zvol('dismissed') },
              ],
            })}
          />
        ) : pref?.status === 'dismissed' ? (
          <Tlacitko
            title="Nezajímá tě"
            icon="xmark"
            full
            accessibilityHint="Nabídne přesun do Chci vidět nebo vrácení do tipů."
            onPress={() => nabidka({
              title: movie.title,
              options: [
                { label: 'Chci vidět', onPress: () => zvol('saved') },
                { label: 'Vrátit do tipů', onPress: odeber },
              ],
            })}
          />
        ) : (
          <View style={s.row}>
            <Tlacitko title="Chci vidět" icon="heart.fill" style={s.flex} onPress={() => zvol('saved')} />
            <Tlacitko title="Nezajímá" icon="xmark" style={s.flex} onPress={() => zvol('dismissed')} />
          </View>
        )}
      </View>

      {movie.overview ? (
        <Sekce title="O čem je">
          <Text style={[type.body, s.overview, { color: c.text }]}>{movie.overview}</Text>
        </Sekce>
      ) : null}

      <Sekce>
        {genres ? <Radek title="Žánry" subtitle={genres} /> : null}
        {movie.rating ? (
          <Radek
            title="Hodnocení TMDB"
            detail={`${cislo(movie.rating, 1)} z 10`}
            subtitle={movie.voteCount ? `${cislo(movie.voteCount)} hlasů` : undefined}
          />
        ) : null}
        {movie.releaseDate ? <Radek title="Premiéra" detail={datum(movie.releaseDate)} /> : null}
      </Sekce>

      <Sekce title="Stáhnout na NAS" footer="Hledá český, anglický i původní název. Trvá to pár sekund." plain>
        <Tlacitko
          title="Najít verze na Přehraj.to"
          icon="arrow.down.circle.fill"
          variant="prominent"
          full
          onPress={() => cesty.verze(tmdbId)}
        />
      </Sekce>
      {error ? <Chyba error={error} compact onRetry={nacti} /> : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingTop: 8, paddingBottom: 48 },
  choice: { marginHorizontal: 16, marginTop: 20 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  overview: { padding: 16 },
});
