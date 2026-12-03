// Krátká zpráva nad lištou záložek. S tlačítkem (Vrátit, Zrušit) zůstane 6 s, jinak 4,5 s.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type, useColors } from '../theme';
import { haptika } from './akce';
import Ikona from './Ikona';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [item, setItem] = useState(null);
  const timer = useRef(null);
  const [opacity] = useState(() => new Animated.Value(0));

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: false }).start(({ finished }) => finished && setItem(null));
  }, [opacity]);

  /** toast('Uloženo') nebo toast('Ve frontě: Počátek', { action: { label: 'Zrušit', onPress }, tone: 'success' | 'error' }) */
  const show = useCallback((message, options = {}) => {
    clearTimeout(timer.current);
    const next = { message: String(message), action: options.action || null, tone: options.tone || 'info', id: Date.now() };
    setItem(next);
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: false }).start();
    if (next.tone === 'success') haptika.uspech();
    if (next.tone === 'error') haptika.chyba();
    AccessibilityInfo.announceForAccessibility(next.action ? `${next.message}. Tlačítko ${next.action.label}.` : next.message);
    timer.current = setTimeout(hide, next.action ? 6000 : 4500);
  }, [hide, opacity]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {item ? <ToastView item={item} opacity={opacity} onAction={() => { hide(); item.action?.onPress?.(); }} onClose={hide} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ item, opacity, onAction, onClose }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const icon = item.tone === 'error' ? 'exclamationmark.triangle.fill' : item.tone === 'success' ? 'checkmark.circle.fill' : null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.layer, { paddingBottom: insets.bottom + 70 }]}>
      <Animated.View style={[s.toast, { backgroundColor: c.card, opacity }]} accessibilityLiveRegion="polite">
        <Pressable onPress={onClose} style={s.body} accessibilityRole="button" accessibilityLabel={item.message} accessibilityHint="Zavře zprávu">
          {icon ? <Ikona name={icon} size={20} color={item.tone === 'error' ? c.red : c.cobalt} /> : null}
          <Text style={[type.subhead, s.text, { color: c.text }]}>{item.message}</Text>
        </Pressable>
        {item.action ? (
          <Pressable onPress={onAction} hitSlop={6} style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]} accessibilityRole="button">
            <Text style={[type.headline, { color: c.accent }]}>{item.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  layer: { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 12 },
  toast: {
    width: '100%', maxWidth: 520, minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center',
    paddingLeft: 18, paddingRight: 8,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  text: { flex: 1 },
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
});
