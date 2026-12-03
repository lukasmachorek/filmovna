// Karta tipu v Objevovat. Jediný pohyb v aplikaci: karta jde za prstem, natočí se nejvýš o 8°
// a objeví se na ní razítko. Za prahem lehká haptika, po puštění odletí za 220 ms.
// Při Omezit pohyb nerotuje ani neodlétá, jen se za 150 ms prolne.
import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { faktaNahlas } from '../format';
import { PLAKAT, useColors } from '../theme';
import { haptika } from './akce';
import { DeskaPruh } from './Deska';
import Plakat from './Plakat';

function Razitko({ text, color, side, opacity }) {
  const c = useColors();
  return (
    <Animated.View
      pointerEvents="none"
      style={[s.stamp, side === 'right' ? s.stampRight : s.stampLeft, { opacity, borderColor: color, backgroundColor: c.paper }]}
    >
      <Text style={[s.stampText, { color }]} maxFontSizeMultiplier={1}>{text}</Text>
    </Animated.View>
  );
}

/**
 * movie, owned, reduceMotion, onChoose(status) po odletu, onOpen()
 * ref.current.swipe(1 | -1) – volba tlačítkem pod kartou.
 */
export default function KartaTipu({ ref, movie, owned, reduceMotion, onChoose, onOpen }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const threshold = Math.min(140, width * 0.3);
  const [pan] = useState(() => new Animated.ValueXY());
  const [fade] = useState(() => new Animated.Value(1));
  const side = useRef(0);
  const done = useRef(false);
  const latest = useRef({ onChoose, reduceMotion, width, threshold });
  useLayoutEffect(() => { latest.current = { onChoose, reduceMotion, width, threshold }; });

  const finish = direction => {
    if (done.current) return;
    done.current = true;
    const { reduceMotion: reduce, width: w } = latest.current;
    const status = direction > 0 ? 'saved' : 'dismissed';
    const end = () => latest.current.onChoose?.(status);
    if (reduce) {
      Animated.timing(fade, { toValue: 0, duration: 150, useNativeDriver: false }).start(end);
    } else {
      Animated.timing(pan, {
        toValue: { x: direction * w * 1.4, y: 40 },
        duration: 220,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }).start(end);
    }
  };

  useImperativeHandle(ref, () => ({
    swipe(direction) {
      if (done.current) return;
      if (latest.current.reduceMotion) {
        // Razítko se ukáže na místě a karta se prolne.
        pan.setValue({ x: direction * latest.current.threshold, y: 0 });
      }
      finish(direction);
    },
  }));

  // Obsluha gest čte refy až při dotyku, ne během renderu.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => !done.current && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderGrant: () => { side.current = 0; },
    onPanResponderMove: (_, g) => {
      pan.setValue({ x: g.dx, y: g.dy * 0.15 });
      const t = latest.current.threshold;
      const now = g.dx > t ? 1 : g.dx < -t ? -1 : 0;
      if (now !== side.current) {
        if (now !== 0) haptika.lehka();
        side.current = now;
      }
    },
    onPanResponderRelease: (_, g) => {
      const t = latest.current.threshold;
      const fling = Math.abs(g.vx) > 0.9 && Math.abs(g.dx) > 40;
      if (g.dx > t || (fling && g.vx > 0)) finish(1);
      else if (g.dx < -t || (fling && g.vx < 0)) finish(-1);
      else Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 60, useNativeDriver: false }).start();
    },
    onPanResponderTerminate: () => {
      Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, useNativeDriver: false }).start();
    },
    onPanResponderTerminationRequest: () => false,
  }));

  const rotate = reduceMotion
    ? '0deg'
    : pan.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-8deg', '0deg', '8deg'], extrapolate: 'clamp' });
  const yes = pan.x.interpolate({ inputRange: [0, threshold], outputRange: [0, 1], extrapolate: 'clamp' });
  const no = pan.x.interpolate({ inputRange: [-threshold, 0], outputRange: [1, 0], extrapolate: 'clamp' });

  const label = [movie.title, faktaNahlas(movie), (movie.genreNames || []).slice(0, 3).join(', '), owned ? 'už máš v knihovně' : '', movie.reason]
    .filter(Boolean).join('. ');

  return (
    <Animated.View
      {...responder.panHandlers}
      style={[s.card, { opacity: fade, transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate }] }]}
    >
      <View style={[s.clip, { backgroundColor: c.plate }]}>
        <Pressable
        onPress={onOpen}
        style={s.fill}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Otevře detail filmu. Akcemi zvolíš Chci vidět nebo Nezajímá."
        accessibilityActions={[{ name: 'activate', label: 'Otevřít' }, { name: 'chci', label: 'Chci vidět' }, { name: 'nezajima', label: 'Nezajímá' }]}
        onAccessibilityAction={e => {
          const name = e.nativeEvent.actionName;
          if (name === 'activate') onOpen?.();
          if (name === 'chci') finish(1);
          if (name === 'nezajima') finish(-1);
        }}
      >
        <View style={s.poster}>
          <Plakat uri={movie.poster} width="100%" height="100%" radius={0} priority="high" />
        </View>
        <DeskaPruh movie={movie} owned={owned} />
      </Pressable>
      <Razitko text="chci vidět" side="left" color={c.vermilion} opacity={yes} />
      <Razitko text="nezajímá" side="right" color={c.sheet} opacity={no} />
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  card: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 28,
    shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 },
  },
  clip: { flex: 1, borderRadius: 28, overflow: 'hidden' },
  fill: { flex: 1 },
  poster: { flex: 1, minHeight: 120 },
  stamp: { position: 'absolute', top: 28, borderWidth: 4, borderRadius: 10, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 6 },
  stampLeft: { left: 22, transform: [{ rotate: '-10deg' }] },
  stampRight: { right: 22, transform: [{ rotate: '10deg' }] },
  stampText: { fontFamily: PLAKAT, fontSize: 40, lineHeight: 44 },
});
