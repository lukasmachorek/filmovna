// Všechna stahování: Probíhá / Hotovo / K vyřešení. Fronta jde pozastavit.
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { api } from '../api';
import { useData } from '../data';
import { AKTIVNI } from '../format';
import { useCesty } from '../skupina';
import { useColors } from '../theme';
import { Lista } from '../ui/Lista';
import { Sekce } from '../ui/Seznam';
import { Chyba, Nacitani, Prazdne } from '../ui/Stavy';
import { useToast } from '../ui/Toast';
import Uloha from '../ui/Uloha';

const novejsi = (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

export default function Stahovani() {
  const c = useColors();
  const toast = useToast();
  const { server, nactiServer } = useData();
  const cesty = useCesty();
  const [tab, setTab] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const movies = server.jobs.filter(j => j.kind !== 'episode');
  const skupiny = [
    movies.filter(j => AKTIVNI.includes(j.status)),
    movies.filter(j => j.status === 'done').sort(novejsi),
    movies.filter(j => j.status === 'failed' || j.status === 'cancelled').sort(novejsi),
  ];
  const list = skupiny[tab];

  const obnov = async () => { setRefreshing(true); await nactiServer(); setRefreshing(false); };
  const prepnout = async () => {
    try {
      await api.pozastavit(!server.paused);
      await nactiServer();
      toast(server.paused ? 'Fronta běží.' : 'Fronta je pozastavená. Aktuální film se dokončí.');
    } catch (err) { toast(err.message, { tone: 'error' }); }
  };

  const prazdne = [
    ['arrow.down.circle.fill', 'Nic se nestahuje.', 'Najdi film v Hledat a v detailu klepni na Najít verze na Přehraj.to. Nebo vlož odkaz z Přehraj.to tlačítkem s řetízkem nahoře.'],
    ['checkmark.circle.fill', 'Zatím nic hotového.', 'Stažené filmy se ukážou tady i v Knihovně.'],
    ['checkmark.circle.fill', 'Není co řešit.', 'Když stahování selže, najdeš ho tady i s důvodem.'],
  ][tab];

  return (
    <>
      <Lista buttons={[
        { icon: 'link', label: 'Stáhnout z odkazu', onPress: () => cesty.odkaz() },
        {
          icon: server.paused ? 'play.fill' : 'pause.fill',
          label: server.paused ? 'Spustit frontu' : 'Pozastavit frontu',
          onPress: prepnout,
        },
      ]} />
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={obnov} />}
      >
        <View style={s.segment}>
          <SegmentedControl
            values={[`Probíhá (${skupiny[0].length})`, `Hotovo (${skupiny[1].length})`, `K vyřešení (${skupiny[2].length})`]}
            selectedIndex={tab}
            onChange={e => setTab(e.nativeEvent.selectedSegmentIndex)}
          />
        </View>
        {server.error ? <Chyba error={server.error} compact onRetry={nactiServer} /> : null}
        {!server.loaded ? <Nacitani /> : list.length ? (
          <Sekce footer={server.paused ? 'Fronta je pozastavená. Aktuální film se dokončí, čekající se spustí po obnovení fronty.' : 'Pozastavení fronty nechá aktuální film dokončit.'}>
            {list.map(job => <Uloha key={job.id} job={job} />)}
          </Sekce>
        ) : (
          <Prazdne icon={prazdne[0]} title={prazdne[1]} message={prazdne[2]} />
        )}
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 48 },
  segment: { marginHorizontal: 16, marginTop: 8 },
});
