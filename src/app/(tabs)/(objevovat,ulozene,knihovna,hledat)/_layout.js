// Stack každé záložky. Detail, verze a stahování jsou sdílené, zpět vede tam, odkud jsi přišel.
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { SkupinaContext, TITULKY } from '../../../skupina';
import { useColors } from '../../../theme';

const ios = Platform.OS === 'ios';

export default function SkupinaLayout({ segment }) {
  const c = useColors();
  const objevovat = segment === '(objevovat)';
  return (
    <SkupinaContext.Provider value={segment}>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: c.bg },
          headerTintColor: c.accent,
          headerTitleStyle: { color: c.text },
          headerLargeTitleStyle: { color: c.text },
          headerBackButtonDisplayMode: 'minimal',
          headerTransparent: ios,
          headerShadowVisible: false,
          headerLargeTitleShadowVisible: false,
          headerStyle: ios ? undefined : { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: TITULKY[segment],
            headerLargeTitle: !objevovat,
            // Objevovat se neposouvá: běžná lišta, karta pod ní.
            headerTransparent: ios && !objevovat,
            headerStyle: objevovat || !ios ? { backgroundColor: c.bg } : undefined,
          }}
        />
        <Stack.Screen name="film/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="film/[id]/verze" options={{ title: 'Verze' }} />
        <Stack.Screen name="stahovani" options={{ title: 'Stahování', headerLargeTitle: true }} />
      </Stack>
    </SkupinaContext.Provider>
  );
}
