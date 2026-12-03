// Tlačítka v navigační liště. V iOS nativní (Liquid Glass), na webu (jen náhled) obyčejné ikony.
import { Stack } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { type, useColors } from '../theme';
import Ikona from './Ikona';

/** buttons: [{ icon, label, onPress, text? (místo ikony), variant? }] */
export function Lista({ buttons, placement = 'right' }) {
  const c = useColors();
  if (Platform.OS === 'web') {
    const render = () => (
      <View style={s.row}>
        {buttons.map(b => (
          <Pressable key={b.label} onPress={b.onPress} accessibilityRole="button" accessibilityLabel={b.label} style={s.btn}>
            {b.text ? <Text style={[type.headline, { color: c.accent }]}>{b.text}</Text> : <Ikona name={b.icon} size={22} color={c.accent} />}
          </Pressable>
        ))}
      </View>
    );
    return <Stack.Screen options={placement === 'left' ? { headerLeft: render } : { headerRight: render }} />;
  }
  return (
    <Stack.Toolbar placement={placement}>
      {buttons.map(b => (
        <Stack.Toolbar.Button
          key={b.label}
          icon={b.text ? undefined : b.icon}
          onPress={b.onPress}
          accessibilityLabel={b.label}
          variant={b.variant}
        >
          {b.text || b.label}
        </Stack.Toolbar.Button>
      ))}
    </Stack.Toolbar>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, marginHorizontal: 8 },
  btn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
