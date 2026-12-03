// Nastavení (sheet): web, spojení, heslo v telefonu, odhlášení, o aplikaci.
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { api } from '../api';
import { useData } from '../data';
import { type, useColors } from '../theme';
import { otevritWeb, potvrdit } from '../ui/akce';
import Ikona from '../ui/Ikona';
import { Lista } from '../ui/Lista';
import { Radek, Sekce } from '../ui/Seznam';
import Tlacitko from '../ui/Tlacitko';
import { useToast } from '../ui/Toast';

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

  const over = async () => {
    setSpojeni({ stav: 'checking', error: null });
    try { await api.stavServeru(); setSpojeni({ stav: 'ok', error: null }); }
    catch (err) { setSpojeni({ stav: 'error', error: err }); }
  };
  useEffect(() => {
    let alive = true;
    api.adresa().then(a => { if (alive) { setAdresa(a); setUlozena(a); } }).catch(() => {});
    api.stavServeru()
      .then(() => alive && setSpojeni({ stav: 'ok', error: null }))
      .catch(err => alive && setSpojeni({ stav: 'error', error: err }));
    return () => { alive = false; };
  }, []);

  const ulozitAdresu = async () => {
    setBusy('adresa');
    try {
      const base = await api.zmenitAdresu(adresa);
      setAdresa(base); setUlozena(base);
      setSpojeni({ stav: 'ok', error: null });
      nactiUlozene(); nactiKnihovnu(); nactiServer();
      toast('Adresa je uložená a Filmovna odpovídá.', { tone: 'success' });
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
  const stavText = spojeni.stav === 'ok' ? 'Připojeno' : spojeni.stav === 'checking' ? 'Ověřuji spojení…' : spojeni.error?.message;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Lista buttons={[{ label: 'Hotovo', text: 'Hotovo', variant: 'done', onPress: () => router.back() }]} />
      <Sekce style={s.first}>
        <Radek title="Otevřít Filmovnu na webu" icon="safari" tint onPress={() => otevritWeb(toast)} accessibilityHint="Otevře Filmovnu v Safari." />
      </Sekce>

      <Sekce
        title="Spojení"
        footer="Doma přes Wi-Fi. Mimo domov zapni Tailscale; když má Filmovna v Tailscale jinou adresu (100.x.x.x nebo jméno končící .ts.net), zadej sem tu."
      >
        <View style={s.field}>
          <TextInput
            value={adresa}
            onChangeText={setAdresa}
            style={pole}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="done"
            onSubmitEditing={ulozitAdresu}
            accessibilityLabel="Adresa Filmovny"
          />
        </View>
        <View style={s.status} accessibilityLiveRegion="polite">
          <Ikona
            name={spojeni.stav === 'ok' ? 'checkmark.circle.fill' : spojeni.stav === 'checking' ? 'clock' : 'wifi.exclamationmark'}
            size={18}
            color={spojeni.stav === 'ok' ? c.cobalt : spojeni.stav === 'checking' ? c.soft : c.red}
          />
          <Text style={[type.subhead, s.flex, { color: spojeni.stav === 'error' ? c.red : spojeni.stav === 'ok' ? c.cobalt : c.soft }]}>{stavText}</Text>
          <Tlacitko
            title={adresa.trim() !== ulozena ? 'Uložit a ověřit' : 'Ověřit'}
            size="small"
            busy={busy === 'adresa'}
            onPress={adresa.trim() !== ulozena ? ulozitAdresu : over}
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
  input: { flex: 1, minHeight: 50 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
  flex: { flex: 1 },
  error: { paddingHorizontal: 16, paddingBottom: 12 },
});
