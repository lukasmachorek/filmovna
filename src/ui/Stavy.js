// Prázdné, chybové a načítací stavy. Vždy řeknou, co se stalo a co dál.
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { type, useColors } from '../theme';
import Ikona from './Ikona';
import Tlacitko from './Tlacitko';

export function Prazdne({ icon, title, message, children, style }) {
  const c = useColors();
  return (
    <View style={[s.box, style]}>
      {icon ? <Ikona name={icon} size={44} color={c.soft} /> : null}
      {title ? <Text style={[type.title3, s.center, { color: c.text }]} accessibilityRole="header">{title}</Text> : null}
      {message ? <Text style={[type.subhead, s.center, { color: c.soft }]}>{message}</Text> : null}
      {children ? <View style={s.actions}>{children}</View> : null}
    </View>
  );
}

const MISTNI_SIT = 'Na iPhonu zkontroluj, že má Filmovna povolenou místní síť: Nastavení › Soukromí a zabezpečení › Místní síť.';

/** Chyba ze serveru nebo sítě, s tlačítkem Zkusit znovu. */
export function Chyba({ error, onRetry, style, compact }) {
  const c = useColors();
  const sit = error?.kind === 'network' || error?.kind === 'timeout';
  const message = error?.message || 'Něco se nepovedlo.';
  if (compact) {
    return (
      <View style={[s.compact, { backgroundColor: c.card }, style]} accessibilityLiveRegion="polite">
        <Ikona name={sit ? 'wifi.exclamationmark' : 'exclamationmark.triangle.fill'} size={20} color={c.red} />
        <View style={s.compactText}>
          <Text style={[type.subhead, { color: c.text }]}>{message}</Text>
          {error?.kind === 'network' ? <Text style={[type.footnote, { color: c.soft }]}>{MISTNI_SIT}</Text> : null}
        </View>
        {onRetry ? <Tlacitko title="Zkusit znovu" size="small" onPress={onRetry} /> : null}
      </View>
    );
  }
  return (
    <Prazdne
      icon={sit ? 'wifi.exclamationmark' : 'exclamationmark.triangle.fill'}
      title={sit ? 'Filmovna je mimo dosah' : 'Nepovedlo se to'}
      message={error?.kind === 'network' ? `${message}\n${MISTNI_SIT}` : message}
      style={style}
    >
      {onRetry ? <Tlacitko title="Zkusit znovu" icon="arrow.clockwise" size="medium" onPress={onRetry} /> : null}
    </Prazdne>
  );
}

export function Nacitani({ text, style }) {
  const c = useColors();
  return (
    <View style={[s.box, style]} accessible accessibilityLabel={text || 'Načítám'} accessibilityLiveRegion="polite">
      <ActivityIndicator />
      {text ? <Text style={[type.subhead, s.center, { color: c.soft }]}>{text}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 48, gap: 10 },
  center: { textAlign: 'center' },
  actions: { marginTop: 10, gap: 10, alignItems: 'center' },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 16, borderRadius: 22, padding: 14 },
  compactText: { flex: 1, gap: 2 },
});
