// Kořen: záložky po přihlášení, jinak Připojit. Nastavení je sheet nad záložkami.
import { useEffect } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DataProvider, useData } from '../data';
import { useBarvyListy, useColors } from '../theme';
import { ToastProvider } from '../ui/Toast';

SplashScreen.preventAutoHideAsync().catch(() => {});

// V iOS je písmo zabudované (plugin expo-font), na webu se načte tady.
const FONTY = Platform.OS === 'web' ? { BricolagePlakat: require('../../assets/fonts/BricolagePlakat.ttf') } : {};

function Koren() {
  const c = useColors();
  const lista = useBarvyListy();
  const { auth } = useData();
  const [fonty] = useFonts(FONTY);
  const ready = auth !== 'loading' && fonty;

  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={auth === 'in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="nastaveni"
          options={{
            presentation: 'modal',
            headerShown: true,
            title: 'Nastavení',
            headerTintColor: lista.accent,
            headerTitleStyle: { color: lista.text },
            headerStyle: Platform.OS === 'web' ? { backgroundColor: c.bg } : undefined,
          }}
        />
        <Stack.Screen
          name="odkaz"
          options={{
            presentation: 'modal',
            headerShown: true,
            title: 'Stáhnout z odkazu',
            headerTintColor: lista.accent,
            headerTitleStyle: { color: lista.text },
            headerStyle: Platform.OS === 'web' ? { backgroundColor: c.bg } : undefined,
          }}
        />
      </Stack.Protected>
      <Stack.Protected guard={auth !== 'in'}>
        <Stack.Screen name="pripojit" />
      </Stack.Protected>
    </Stack>
  );
}

// Téma navigace: bez něj má neprůhledná lišta (Objevovat, Nastavení) výchozí bílou barvu
// i v tmavém režimu. Barvy jsou pevné (hex), dynamické barvy iOS se v lištách nepřepnou.
function TemaNavigace({ children }) {
  const tmavy = useColorScheme() === 'dark';
  const lista = useBarvyListy();
  const zaklad = tmavy ? DarkTheme : DefaultTheme;
  const tema = { ...zaklad, colors: { ...zaklad.colors, primary: lista.accent, background: lista.bg, card: lista.bg, text: lista.text } };
  return <ThemeProvider value={tema}>{children}</ThemeProvider>;
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <TemaNavigace>
        <DataProvider>
          <ToastProvider>
            <StatusBar style="auto" />
            <Koren />
          </ToastProvider>
        </DataProvider>
      </TemaNavigace>
    </SafeAreaProvider>
  );
}
