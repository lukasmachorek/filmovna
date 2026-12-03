// Nastavení (sheet): web, spojení (doma a Tailscale), heslo v telefonu, odhlášení, o aplikaci.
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

/** Funguje spojení, kterou adresu klient používá a které adresy teď odpovídají. */
async function overit() {
  const [server, dosah] = await Promise.allSettled([api.stavServeru(), api.overAdresy()]);
  return {
    spojeni: server.status === 'fulfilled'
      ? { stav: 'ok', error: null, pouzivana: api.pouzivana() }
      : { stav: 'error', error: server.reason, pouzivana: null },
    dosah: dosah.status === 'fulfilled' ? dosah.value : { doma: null, tailscale: null },
  };
}

/** Druhý řádek stavu: co je s adresou, kterou teď nepoužíváš. */
function poznamka(dosah) {
  if (dosah.tailscale === null || dosah.tailscale === undefined) return '';
  if (dosah.doma && dosah.tailscale) return 'Odpovídá domácí adresa i Tailscale.';
  if (dosah.doma) return 'Tailscale teď neodpovídá. Doma to nevadí, mimo domov ho zapni.';
  if (dosah.tailscale) return 'Domácí adresa teď neodpovídá. Mimo domov je to v pořádku.';
  return '';
}

export default function Nastaveni() {
  const c = useColors();
  const router = useRouter();
  const toast = useToast();
  const { setAuth, nactiUlozene, nactiKnihovnu, nactiServer } = useData();
  const [adresa, setAdresa] = useState('');
  const [tailscale, setTailscale] = useState('');
  const [ulozene, setUlozene] = useState({ adresa: '', tailscale: '' });
  const [spojeni, setSpojeni] = useState({ stav: 'checking', error: null, pouzivana: null });
  const [dosah, setDosah] = useState({ doma: null, tailscale: null });
  const [busy, setBusy] = useState(null);
  const [heslo, setHeslo] = useState('');
  const [hesloChyba, setHesloChyba] = useState('');

  // Pole ukazují uložené adresy (ne tu, která se zrovna používá).
  const prevezmi = st => {
    setAdresa(st.adresa); setTailscale(st.tailscale);
    setUlozene({ adresa: st.adresa, tailscale: st.tailscale });
  };
  useEffect(() => {
    let alive = true;
    api.stav().then(st => {
      if (!alive) return;
      setAdresa(st.adresa); setTailscale(st.tailscale);
      setUlozene({ adresa: st.adresa, tailscale: st.tailscale });
    }).catch(() => {});
    overit().then(v => { if (alive) { setSpojeni(v.spojeni); setDosah(v.dosah); } });
    return () => { alive = false; };
  }, []);

  const over = async () => {
    setBusy('adresa');
    setSpojeni(sp => ({ ...sp, stav: 'checking', error: null }));
    const v = await overit();
    setSpojeni(v.spojeni); setDosah(v.dosah); setBusy(null);
  };
  const ulozitAdresy = async () => {
    setBusy('adresa');
    setSpojeni(sp => ({ ...sp, stav: 'checking', error: null }));
    try {
      await api.zmenitAdresy(adresa, tailscale);
      prevezmi(await api.stav());
      const v = await overit();
      setSpojeni(v.spojeni); setDosah(v.dosah);
      nactiUlozene(); nactiKnihovnu(); nactiServer();
      toast(tailscale.trim() ? 'Adresy jsou uložené.' : 'Adresa je uložená.', { tone: 'success' });
    } catch (err) { setSpojeni({ stav: 'error', error: err, pouzivana: null }); }
    finally { setBusy(null); }
  };
  const ulozitHeslo = async () => {
    setBusy('heslo'); setHesloChyba('');
    try {
      await api.pripojit(ulozene.adresa || adresa, heslo, ulozene.tailscale);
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
  const zmeneno = adresa.trim() !== ulozene.adresa || tailscale.trim() !== ulozene.tailscale;
  const presTailscale = !!ulozene.tailscale && spojeni.pouzivana === ulozene.tailscale && ulozene.tailscale !== ulozene.adresa;
  const stavText = spojeni.stav === 'ok'
    ? (ulozene.tailscale ? (presTailscale ? 'Připojeno přes Tailscale' : 'Připojeno přes domácí adresu') : 'Připojeno')
    : spojeni.stav === 'checking' ? 'Ověřuji spojení…' : spojeni.error?.message;
  const stavPoznamka = spojeni.stav === 'ok' ? poznamka(dosah) : '';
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
        footer="Doma jede Filmovna přes Wi-Fi. Mimo domov přes Tailscale: zadej adresu, kterou má Filmovna v Tailscale (100.x.x.x nebo jméno končící .ts.net). Appka vždycky použije tu, která zrovna odpovídá."
      >
        <View style={s.field}>
          <Text style={[type.body, s.fieldName, { color: c.text }]}>Doma</Text>
          <TextInput
            value={adresa}
            onChangeText={setAdresa}
            style={pole}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="done"
            onSubmitEditing={() => zmeneno && ulozitAdresy()}
            accessibilityLabel="Adresa Filmovny doma"
          />
        </View>
        <View style={s.field}>
          <Text style={[type.body, s.fieldName, { color: c.text }]}>Tailscale</Text>
          <TextInput
            value={tailscale}
            onChangeText={setTailscale}
            style={pole}
            placeholder="Nepovinné"
            placeholderTextColor={c.soft}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="done"
            onSubmitEditing={() => zmeneno && ulozitAdresy()}
            accessibilityLabel="Adresa Filmovny v Tailscale"
            accessibilityHint="Nepovinné. Použije se mimo domov."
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
            {stavPoznamka ? <Text style={[type.footnote, { color: c.soft }]}>{stavPoznamka}</Text> : null}
          </View>
          <Tlacitko
            title={zmeneno ? 'Uložit a ověřit' : 'Ověřit'}
            size="small"
            busy={busy === 'adresa'}
            disabled={!adresa.trim()}
            onPress={zmeneno ? ulozitAdresy : over}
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
