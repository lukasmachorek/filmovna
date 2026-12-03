// Plakát filmu z TMDB. Když chybí, ukáže se klidná plocha se symbolem filmu.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useColors } from '../theme';
import Ikona from './Ikona';

export default function Plakat({ uri, width, height, radius = 8, style, priority, contentFit = 'cover' }) {
  const c = useColors();
  const box = [{ width, height, borderRadius: radius, backgroundColor: c.fill }, s.box, style];
  if (!uri) {
    return (
      <View style={[box, s.empty]}>
        <Ikona name="film" size={Math.min(40, Math.max(18, (width || 90) / 3))} color={c.soft} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={box}
      contentFit={contentFit}
      transition={120}
      priority={priority}
      cachePolicy="memory-disk"
      recyclingKey={uri}
      accessible={false}
    />
  );
}

const s = StyleSheet.create({
  box: { overflow: 'hidden' },
  empty: { alignItems: 'center', justifyContent: 'center' },
});
