// Řádek stahování: stav, průběh s procenty a jen skutečná čísla ze serveru. Zrušit / Opakovat / Odstranit.
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useData } from '../data';
import { AKTIVNI, cislo, procenta, prenos, STAVY } from '../format';
import { type, useColors } from '../theme';
import { potvrdit } from './akce';
import Tlacitko from './Tlacitko';
import { useToast } from './Toast';

export default function Uloha({ job }) {
  const c = useColors();
  const toast = useToast();
  const { nactiServer, skryjUlohu, vratUlohu } = useData();
  const pct = procenta(job);
  const aktivni = AKTIVNI.includes(job.status);
  const chyba = job.status === 'failed';
  const detail = job.status === 'downloading' ? prenos(job) : job.message;

  const akce = async name => {
    try { await api.uloha(job.id, name); await nactiServer(); }
    catch (err) { toast(err.message, { tone: 'error' }); }
  };
  const odstranit = () => {
    skryjUlohu(job);
    toast(`Odstraněno ze seznamu: ${job.movie?.title || 'stahování'}`, { action: { label: 'Vrátit', onPress: () => vratUlohu(job) } });
  };

  return (
    <View style={s.row}>
      <View style={s.main}>
        <Text style={[type.headline, { color: c.text }]} numberOfLines={2}>
          {job.movie?.title}
          {job.movie?.year ? <Text style={{ color: c.soft }}>{` (${job.movie.year})`}</Text> : null}
        </Text>
        <Text style={[type.subhead, chyba && s.bold, { color: chyba ? c.red : c.soft }]}>
          {chyba ? '⚠︎ ' : ''}{STAVY[job.status] || job.status}{pct != null && aktivni ? ` · ${cislo(pct)} %` : ''}
        </Text>
        {aktivni && job.total > 0 ? (
          <View
            style={[s.track, { backgroundColor: c.fill }]}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`Průběh: ${job.movie?.title}`}
            accessibilityValue={{ min: 0, max: 100, now: pct || 0 }}
          >
            <View style={[s.bar, { width: `${pct || 0}%`, backgroundColor: c.accentFill }]} />
          </View>
        ) : null}
        {detail ? <Text style={[type.footnote, type.numbers, { color: c.soft }]} numberOfLines={3}>{detail}</Text> : null}
      </View>
      {aktivni ? (
        <Tlacitko
          title="Zrušit"
          size="small"
          variant="destructive"
          onPress={() => potvrdit({
            title: `Zrušit stahování filmu ${job.movie?.title}?`,
            message: 'Stažená část se smaže. Film můžeš stáhnout znovu.',
            confirm: 'Zrušit stahování',
            onConfirm: () => akce('cancel'),
          })}
        />
      ) : (
        <View style={s.buttons}>
          {job.status === 'failed' || job.status === 'cancelled' ? (
            <Tlacitko title="Opakovat" icon="arrow.clockwise" size="small" onPress={() => akce('retry')} />
          ) : null}
          <Tlacitko
            title="Odstranit"
            icon="trash"
            size="small"
            variant="destructive"
            accessibilityLabel={`Odstranit ze seznamu: ${job.movie?.title || 'stahování'}`}
            accessibilityHint="Film zmizí jen ze seznamu stahování, v knihovně zůstane."
            onPress={odstranit}
          />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  main: { flex: 1, gap: 4 },
  buttons: { gap: 8, alignItems: 'stretch' },
  bold: { fontWeight: '600' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 2 },
  bar: { height: 6, borderRadius: 3 },
});
