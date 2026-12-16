// Nastavení (sheet): web, spojení (Tailscale Funnel), heslo v telefonu, odhlášení, o aplikaci.
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { api, PRIKLAD_ADRESY } from '../api';
import { useData } from '../data';
import { type, useColors } from '../theme';
import { otevritWeb, potvrdit } from '../ui/akce';
import Ikona from '../ui/Ikona';
import { Lista } from '../ui/Lista';
import { Radek, Sekce } from '../ui/Seznam';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

/** Funguje spojení? */
async function overit() {
  try { await api.stavServeru(); return { stav: 'ok', error: null }; }
  catch (err) { return { stav: 'error', error: err }; }
}

export default function Nastaveni() {
  const c = useColors();
  const router = useRouter();
  const toast = useToast();
  const { setAuth, nactiUlozene, nactiKnihovnu, nactiServer } = useData();
  const [adresa, setAdresa] = useState('');
  const [ulozena, setUlozena] = useState('');
  const [spojeni, setSpojeni] = useState({ stav: 'checking', error: null });
  const [busy, setBusy] = useState(null);
  const [heslo, setHeslo] = useState('');
  const [hesloChyba, setHesloChyba] = useState('');

  useEffect(() => {
    let alive = true;
    api.stav().then(st => { if (alive) { setAdresa(st.adresa); setUlozena(st.adresa); } }).catch(() => {});
    overit().then(v => { if (alive) setSpojeni(v); });
    return () => { alive = false; };
  }, []);

  const over = async () => {
    setBusy('adresa');
    setSpojeni({ stav: 'checking', error: null });
    setSpojeni(await overit()); setBusy(null);
  };
  const ulozitAdresu = async () => {
    setBusy('adresa');
    setSpojeni({ stav: 'checking', error: null });
    try {
      const st = await api.zmenitAdresu(adresa).then(() => api.stav());
      setAdresa(st.adresa); setUlozena(st.adresa);
      setSpojeni(await overit());
      nactiUlozene(); nactiKnihovnu(); nactiServer();
      toast('Adresa je uložená.', { tone: 'success' });
    } catch (err) { setSpojeni({ stav: 'error', error: err }); }
    finally { setBusy(null); }
  };
  const ulozitHeslo = async () => {
    setBusy('heslo'); setHesloChyba('');
    try {
      await api.pripojit(ulozena || adresa, heslo);
      setHeslo('');
      toast('Nové heslo je uložené.', { tone: 'success' });
    } catch (err) { setHesloChyba(err.message); }
    finally { setBusy(null); }
  };
  const odhlasit = () => potvrdit({
    title: 'Odhlásit z tohoto telefonu?',
    message: 'Heslo se z telefonu smaže. Až budeš chtít Filmovnu znovu používat, zadáš ho znovu. Na serveru se nic nezmění.',
    confirm: 'Odhlásit',
    onConfirm: async () => { await api.odhlasit(); setAuth('out'); },
  });

  const pole = [type.body, s.input, { color: c.text }];
  const zmeneno = adresa.trim() !== ulozena;
  const stavText = spojeni.stav === 'ok' ? 'Připojeno'
    : spojeni.stav === 'checking' ? 'Ověřuji spojení…' : spojeni.error?.message;
  const stavIkona = spojeni.stav === 'ok' ? 'checkmark.circle.fill'
    : spojeni.stav === 'checking' ? 'clock'
    : spojeni.error?.kind === 'network' || spojeni.error?.kind === 'timeout' ? 'wifi.exclamationmark' : 'exclamationmark.triangle.fill';

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Lista buttons={[{ label: 'Hotovo', text: 'Hotovo', variant: 'done', onPress: () => router.back() }]} />
      <Sekce style={s.first}>
        <Radek title="Otevřít Filmovnu na webu" icon="safari" tint onPress={() => otevritWeb(toast)} accessibilityHint="Otevře Filmovnu v Safari." />
      </Sekce>

      <Sekce
        title="Spojení"
        footer="Adresa, kterou Filmovně dal Tailscale Funnel (končí .ts.net). Funguje doma i venku a Tailscale v telefonu nepotřebuješ."
      >
        <View style={s.field}>
          <Text style={[type.body, s.fieldName, { color: c.text }]}>Adresa</Text>
          <TextInput
            value={adresa}
            onChangeText={setAdresa}
            style={pole}
            placeholder={PRIKLAD_ADRESY}
            placeholderTextColor={c.soft}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="done"
            onSubmitEditing={() => zmeneno && ulozitAdresu()}
            accessibilityLabel="Adresa Filmovny"
          />
        </View>
        <View style={s.status} accessibilityLiveRegion="polite">
          <Ikona
            name={stavIkona}
            size={18}
            color={spojeni.stav === 'ok' ? c.cobalt : spojeni.stav === 'checking' ? c.soft : c.red}
          />
          <View style={s.flex}>
            <Text style={[type.subhead, { color: spojeni.stav === 'error' ? c.red : spojeni.stav === 'ok' ? c.cobalt : c.soft }]}>{stavText}</Text>
          </View>
          <Tlacitko
            title={zmeneno ? 'Uložit a ověřit' : 'Ověřit'}
            size="small"
            busy={busy === 'adresa'}
            disabled={!adresa.trim()}
            onPress={zmeneno ? ulozitAdresu : over}
          />
        </View>
      </Sekce>

      <Sekce title="Heslo v telefonu" footer="Heslo k Filmovně měníš ve webové Filmovně. Tady ho jen aktualizuješ v tomhle telefonu.">
        <View style={s.field}>
          <TextInput
            value={heslo}
            onChangeText={setHeslo}
            style={pole}
            placeholder="Nové heslo"
            placeholderTextColor={c.soft}
            secureTextEntry
            textContentType="password"
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => heslo && ulozitHeslo()}
            accessibilityLabel="Nové heslo"
          />
          <Tlacitko title="Uložit" size="small" disabled={!heslo} busy={busy === 'heslo'} onPress={ulozitHeslo} />
        </View>
        {hesloChyba ? <Text style={[type.footnote, s.error, { color: c.red }]}>{hesloChyba}</Text> : null}
      </Sekce>

      <Sekce>
        <Radek title="Odhlásit z tohoto telefonu" destructive onPress={odhlasit} />
      </Sekce>

      <Sekce title="O aplikaci" footer="Pravidla nejlepší verze, účty a seriály nastavíš ve webové Filmovně.">
        <Radek title="Verze" detail={Constants.expoConfig?.version || '—'} />
      </Sekce>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 48 },
  first: { marginTop: 16 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 12, minHeight: 50 },
  fieldName: { width: 84 },
  input: { flex: 1, minHeight: 50 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
  flex: { flex: 1 },
  error: { paddingHorizontal: 16, paddingBottom: 12 },
});
