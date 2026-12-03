// Drobné systémové akce: haptika, nabídka akcí, otevření odkazu.
import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { api } from '../api';

const ios = Platform.OS === 'ios';

export const haptika = {
  vyber: () => ios && Haptics.selectionAsync().catch(() => {}),
  lehka: () => ios && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  uspech: () => ios && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  chyba: () => ios && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
};

/**
 * Nativní nabídka akcí. options: [{ label, destructive?, onPress }]; „Zrušit“ se přidá sám.
 */
export function nabidka({ title, message, options }) {
  const labels = [...options.map(o => o.label), 'Zrušit'];
  const destructive = options.findIndex(o => o.destructive);
  if (ios) {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options: labels, cancelButtonIndex: labels.length - 1, ...(destructive >= 0 ? { destructiveButtonIndex: destructive } : {}) },
      index => options[index]?.onPress?.(),
    );
  } else {
    Alert.alert(title || '', message, [...options.map(o => ({ text: o.label, style: o.destructive ? 'destructive' : 'default', onPress: o.onPress })), { text: 'Zrušit', style: 'cancel' }]);
  }
}

/** Potvrzení nevratné nebo rušivé akce. */
export function potvrdit({ title, message, confirm, onConfirm }) {
  if (Platform.OS === 'web') { if (globalThis.confirm?.(`${title}\n${message || ''}`)) onConfirm(); return; }
  Alert.alert(title, message, [{ text: 'Zrušit', style: 'cancel' }, { text: confirm, style: 'destructive', onPress: onConfirm }]);
}

export async function otevritOdkaz(url, toast) {
  try { await Linking.openURL(url); } catch { toast?.('Odkaz se nepodařilo otevřít.'); }
}

/** Webová Filmovna v Safari (tam zůstane i přihlášení z webu). */
export async function otevritWeb(toast) {
  otevritOdkaz(await api.adresa(), toast);
}
