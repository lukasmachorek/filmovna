// Řádek filmu v seznamu: plakát 60×90, titul, rok a původní název, popis a stav (v knihovně, stahuje se…).
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useData } from '../data';
import { hodnoceni } from '../format';
import { type, useColors } from '../theme';
import Ikona from './Ikona';
import Plakat from './Plakat';

/** Co o filmu víme. Barva nikdy sama: vždy text a symbol. */
export function stavFilmu(own, pref) {
  if (own?.lib) return { text: 'V knihovně', icon: 'checkmark.circle.fill', tone: 'cobalt' };
  if (own?.job) return { text: own.job.status === 'downloading' ? 'Stahuje se' : 'Ve frontě', icon: 'arrow.down.circle.fill', tone: 'cobalt' };
  if (own?.watch) return { text: 'Hlídám', icon: 'eye.fill', tone: 'soft' };
  if (pref?.status === 'saved') return { text: 'Chci vidět', icon: 'heart.fill', tone: 'accent' };
  return null;
}

export default function RadekFilmu({ movie, onPress, onLongPress, popis = true, children, accessibilityActions, onAccessibilityAction }) {
  const c = useColors();
  const { vlastnictvi, volba } = useData();
  const stav = stavFilmu(vlastnictvi(movie.tmdbId), volba(movie.tmdbId));
  const original = movie.originalTitle && movie.originalTitle !== movie.title ? movie.originalTitle : '';
  const meta = [movie.year, original, movie.rating ? `★ ${hodnoceni(movie)}` : ''].filter(Boolean).join(' · ');
  const label = [movie.title, movie.year, original, stav?.text, movie.rating ? `hodnocení ${hodnoceni(movie)}` : ''].filter(Boolean).join(', ');
  return (
    <View>
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Otevře detail filmu."
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.pressed }]}
    >
      <Plakat uri={movie.poster} width={60} height={90} radius={6} />
      <View style={s.texts}>
        <Text style={[type.headline, { color: c.text }]} numberOfLines={2}>{movie.title}</Text>
        {meta ? <Text style={[type.subhead, type.numbers, { color: c.soft }]} numberOfLines={1}>{meta}</Text> : null}
        {popis && movie.overview ? <Text style={[type.footnote, { color: c.soft }]} numberOfLines={2}>{movie.overview}</Text> : null}
        {stav ? (
          <View style={s.badge}>
            <Ikona name={stav.icon} size={13} color={c[stav.tone]} />
            <Text style={[type.footnote, s.badgeText, { color: c[stav.tone] }]}>{stav.text}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
    {children ? <View style={s.under}>{children}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'flex-start' },
  texts: { flex: 1, gap: 2, paddingTop: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  badgeText: { fontWeight: '600' },
  under: { paddingLeft: 88, paddingRight: 16, paddingBottom: 12, marginTop: -4 },
});
