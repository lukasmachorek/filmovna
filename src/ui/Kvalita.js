// Jedna stupnice kvality všude: 2160p čtyři čtverečky, 1080p tři, 720p dva, SD jeden (jako na webu).
import { StyleSheet, View } from 'react-native';
import { useColors } from '../theme';

export default function Kvalita({ level = 0, label, color }) {
  const c = useColors();
  const ink = color || c.text;
  return (
    <View style={s.row} accessible accessibilityRole="image" accessibilityLabel={`Kvalita ${label || 'neuvedena'}`}>
      {[1, 2, 3, 4].map(i => (
        <View key={i} style={[s.bar, { borderColor: ink }, i <= level && { backgroundColor: ink }]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 2 },
  bar: { width: 7, height: 13, borderWidth: 1 },
});
