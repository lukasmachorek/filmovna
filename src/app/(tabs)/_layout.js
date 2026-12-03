// Nativní záložky (Liquid Glass): Objevovat · Uložené · Knihovna · Hledat.
import { NativeTabs } from 'expo-router/native-tabs';
import { useData } from '../../data';
import { useBarvyListy } from '../../theme';

export const unstable_settings = { initialRouteName: '(objevovat)' };

export default function Zalozky() {
  const lista = useBarvyListy();
  const { server } = useData();
  const selhalo = server.jobs.filter(j => j.status === 'failed').length;
  return (
    <NativeTabs tintColor={lista.accent} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="(objevovat)">
        <NativeTabs.Trigger.Icon sf="rectangle.stack.fill" md="style" />
        <NativeTabs.Trigger.Label>Objevovat</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(ulozene)">
        <NativeTabs.Trigger.Icon sf="heart.fill" md="favorite" />
        <NativeTabs.Trigger.Label>Uložené</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(knihovna)">
        <NativeTabs.Trigger.Icon sf="film.stack.fill" md="video_library" />
        <NativeTabs.Trigger.Label>Knihovna</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!selhalo}>{String(selhalo)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(hledat)" role="search">
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>Hledat</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
