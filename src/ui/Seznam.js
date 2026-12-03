// Seskupený seznam jako v Nastavení iOS: sekce s nadpisem, řádky a patičkou.
import { Children, Fragment, isValidElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type, useColors } from '../theme';
import Ikona from './Ikona';

export function Sekce({ title, footer, children, inset = 16, style, right, plain }) {
  const c = useColors();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[s.section, style]}>
      {title || right ? (
        <View style={s.headerRow}>
          {title ? <Text style={[type.footnote, s.header, { color: c.soft }]} accessibilityRole="header">{title}</Text> : <View />}
          {right}
        </View>
      ) : null}
      {items.length && plain ? <View style={s.plain}>{items}</View> : null}
      {items.length && !plain ? (
        <View style={[s.card, { backgroundColor: c.card }]}>
          {items.map((child, i) => (
            <Fragment key={child.key ?? i}>
              {i > 0 ? <View style={[s.sep, { marginLeft: inset, backgroundColor: c.sep }]} /> : null}
              {child}
            </Fragment>
          ))}
        </View>
      ) : null}
      {footer ? <Text style={[type.footnote, s.footer, { color: c.soft }]}>{footer}</Text> : null}
    </View>
  );
}

/**
 * Řádek seznamu. Když má onPress, je to tlačítko (s šipkou, pokud vede jinam).
 */
export function Radek({
  title, subtitle, detail, icon, iconColor, left, right, chevron, onPress, onLongPress, tint, destructive,
  titleLines = 2, subtitleLines = 2, accessibilityLabel, accessibilityHint, accessibilityActions, onAccessibilityAction,
  accessibilityRole, selected,
}) {
  const c = useColors();
  const titleColor = destructive ? c.red : tint ? c.accent : c.text;
  const content = (
    <>
      {left}
      {icon ? <Ikona name={icon} size={20} color={iconColor || (destructive ? c.red : c.accent)} style={s.icon} /> : null}
      <View style={s.texts}>
        <Text style={[type.body, { color: titleColor }]} numberOfLines={titleLines}>{title}</Text>
        {subtitle ? <Text style={[type.subhead, { color: c.soft }]} numberOfLines={subtitleLines}>{subtitle}</Text> : null}
      </View>
      {detail ? <Text style={[type.body, type.numbers, s.detail, { color: c.soft }]} numberOfLines={1}>{detail}</Text> : null}
      {right}
      {selected ? <Ikona name="checkmark" size={17} color={c.accent} weight="semibold" /> : null}
      {chevron ? <Ikona name="chevron.right" size={14} color={c.soft} weight="semibold" /> : null}
    </>
  );
  if (!onPress && !onLongPress) {
    return (
      <View style={s.row} accessible={!!accessibilityLabel} accessibilityLabel={accessibilityLabel}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole={accessibilityRole || 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      accessibilityState={selected != null ? { selected: !!selected } : undefined}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.pressed }]}
    >
      {content}
    </Pressable>
  );
}

const s = StyleSheet.create({
  section: { marginHorizontal: 16, marginTop: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 7 },
  header: { flexShrink: 1 },
  card: { borderRadius: 22, overflow: 'hidden' },
  plain: { gap: 10 },
  sep: { height: StyleSheet.hairlineWidth },
  footer: { paddingHorizontal: 16, marginTop: 7 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  icon: { marginRight: 2 },
  texts: { flex: 1, gap: 2 },
  detail: { maxWidth: '45%' },
});
