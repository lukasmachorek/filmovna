// Tlačítko ve tvaru kapsle jako v iOS. Jediné plné (rumělkové) tlačítko na obrazovce je hlavní akce.
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { type, useColors } from '../theme';
import Ikona from './Ikona';

/**
 * variant: prominent (plné rumělkové) | tinted (šedá výplň, rumělkový text) | destructive | plain
 * size: large (50 pt) | medium (44 pt) | small (34 pt, jen uvnitř řádku s větší dotykovou plochou)
 */
export default function Tlacitko({
  title, onPress, variant = 'tinted', size = 'large', icon, disabled, busy, style, full,
  accessibilityLabel, accessibilityHint,
}) {
  const c = useColors();
  const height = size === 'large' ? 50 : size === 'medium' ? 44 : 34;
  const bg = variant === 'prominent' ? c.accentFill : variant === 'plain' ? 'transparent' : c.fill;
  const fg = variant === 'prominent' ? c.onAccent : variant === 'destructive' ? c.red : c.accent;
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      hitSlop={size === 'small' ? 5 : 0}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [
        s.base,
        { minHeight: height, borderRadius: height / 2, backgroundColor: bg, paddingHorizontal: size === 'small' ? 14 : 20 },
        full && s.full,
        off && s.off,
        pressed && s.pressed,
        style,
      ]}
    >
      <View style={s.row}>
        {busy ? <ActivityIndicator color={fg} /> : icon ? <Ikona name={icon} size={size === 'small' ? 15 : 18} color={fg} weight="semibold" /> : null}
        {title ? (
          <Text style={[size === 'small' ? type.subhead : type.headline, s.text, { color: fg }, size === 'small' && s.smallText]} numberOfLines={2}>
            {title}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  full: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { textAlign: 'center', flexShrink: 1 },
  smallText: { fontWeight: '600' },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
});
