// Deska filmu: podpis Filmovny. Kobaltová deska, katalogové číslo, obří titul malými písmeny
// v plakátovém písmu a koláž (černý list, plakát v papírovém rámu, rumělkový kruh přetiskem).
import { StyleSheet, Text, View } from 'react-native';
import { fakta, faktaNahlas } from '../format';
import { PLAKAT, plakatSize, type, useColors } from '../theme';
import Ikona from './Ikona';
import Plakat from './Plakat';

const male = text => String(text || '').toLocaleLowerCase('cs-CZ');

function Kolaz({ uri }) {
  const c = useColors();
  return (
    <View style={k.box} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={[k.sheet, { backgroundColor: c.sheet }]} />
      <View style={[k.frame, { backgroundColor: c.paper }]}>
        <Plakat uri={uri} width={86} height={129} radius={0} priority="high" />
      </View>
      <View style={[k.disc, { backgroundColor: c.vermilion }]} />
    </View>
  );
}

/** Štítek „Už máš v knihovně“ na desce (papír na kobaltu). */
export function StitekKnihovna({ text = 'Už máš v knihovně' }) {
  const c = useColors();
  return (
    <View style={[d.badge, { backgroundColor: c.paper }]}>
      <Ikona name="checkmark.circle.fill" size={14} color={c.sheet} />
      <Text style={[type.footnote, d.badgeText, { color: c.sheet }]}>{text}</Text>
    </View>
  );
}

/** Velká deska v detailu filmu. */
export default function Deska({ movie, children }) {
  const c = useColors();
  const size = plakatSize(movie.title);
  const original = movie.originalTitle && movie.originalTitle !== movie.title ? movie.originalTitle : '';
  return (
    <View style={[d.plate, { backgroundColor: c.plate }]}>
      <View style={d.top}>
        <View style={d.side} accessible accessibilityLabel={faktaNahlas(movie)}>
          <Text style={[type.caption, type.numbers, d.catalog, { color: c.paper }]}>TMDB {movie.tmdbId}</Text>
          <View style={d.facts}>
            {movie.year ? <Text style={[type.title3, type.numbers, { color: c.paper }]}>{movie.year}</Text> : null}
            {fakta({ runtime: movie.runtime }) ? <Text style={[type.subhead, { color: c.paper }]}>{fakta({ runtime: movie.runtime })}</Text> : null}
            {movie.rating ? <Text style={[type.subhead, type.numbers, { color: c.paper }]}>{fakta({ rating: movie.rating })}</Text> : null}
          </View>
        </View>
        <Kolaz uri={movie.poster} />
      </View>
      <Text
        style={[d.title, { color: c.paper, fontSize: size, lineHeight: Math.round(size * 1.02) }]}
        maxFontSizeMultiplier={1.25}
        accessibilityRole="header"
        accessibilityLabel={movie.title}
      >
        {male(movie.title)}
      </Text>
      {original ? <Text style={[type.subhead, d.original, { color: c.paper }]}>{original}</Text> : null}
      {children}
    </View>
  );
}

/** Kobaltový pruh desky na kartě tipu. */
export function DeskaPruh({ movie, owned }) {
  const c = useColors();
  const size = Math.min(44, plakatSize(movie.title));
  const genres = (movie.genreNames || []).slice(0, 3).join(', ');
  return (
    <View style={[d.strip, { backgroundColor: c.plate }]}>
      {movie.reason ? <Text style={[type.footnote, { color: c.paper }]} numberOfLines={2}>{movie.reason}</Text> : null}
      <Text
        style={[d.title, { color: c.paper, fontSize: size, lineHeight: Math.round(size * 1.02) }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1.2}
      >
        {male(movie.title)}
      </Text>
      <Text style={[type.subhead, type.numbers, { color: c.paper }]} numberOfLines={1}>
        {[fakta(movie), genres].filter(Boolean).join(' · ')}
      </Text>
      {owned ? <StitekKnihovna /> : null}
    </View>
  );
}

const d = StyleSheet.create({
  plate: { marginHorizontal: 16, borderRadius: 28, padding: 20, overflow: 'hidden' },
  top: { flexDirection: 'row', gap: 12 },
  side: { flex: 1, justifyContent: 'space-between', minHeight: 150 },
  catalog: { letterSpacing: 1.2, fontWeight: '600' },
  facts: { gap: 2 },
  title: { fontFamily: PLAKAT, marginTop: 14, letterSpacing: -0.5 },
  original: { marginTop: 4 },
  strip: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16, gap: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  badgeText: { fontWeight: '600' },
});

const k = StyleSheet.create({
  box: { width: 116, height: 164 },
  sheet: { position: 'absolute', left: 2, top: 12, width: 104, height: 146, transform: [{ rotate: '-4deg' }] },
  frame: { position: 'absolute', left: 12, top: 4, padding: 5, transform: [{ rotate: '3deg' }] },
  disc: { position: 'absolute', right: -2, bottom: 2, width: 44, height: 44, borderRadius: 22, mixBlendMode: 'multiply' },
});
