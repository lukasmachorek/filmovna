// První spuštění: adresa Filmovny (doma a nepovinně v Tailscale) a heslo. Heslo zůstane jen v Klíčence tohoto telefonu.
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, VYCHOZI_ADRESA } from '../api';
import { useData } from '../data';
import { PLAKAT, type, useColors } from '../theme';
import Tlacitko from '../ui/Tlacitko';

export default function Pripojit() {
  const c = useColors();
  const { setAuth } = useData();
  const [adresa, setAdresa] = useState(VYCHOZI_ADRESA);
  const [tailscale, setTailscale] = useState('');
  const [heslo, setHeslo] = useState('');
  const [busy, setBusy] = useState(false);
  const [chyba, setChyba] = useState('');
  const tailscaleRef = useRef(null);
  const hesloRef = useRef(null);

  useEffect(() => { api.stav().then(s => { setAdresa(s.adresa); setTailscale(s.tailscale); }).catch(() => {}); }, []);

  const pripojit = async () => {
    if (busy) return;
    setBusy(true); setChyba('');
    try {
      await api.pripojit(adresa, heslo, tailscale);
      setHeslo('');
      setAuth('in');
    } catch (err) {
      setChyba(err.kind === 'network'
        ? `${err.message} Na iPhonu zkontroluj, že má Filmovna povolenou místní síť: Nastavení › Soukromí a zabezpečení › Místní síť.`
        : err.message);
    } finally { setBusy(false); }
  };

  const pole = [s.input, type.body, { color: c.text }];
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: c.bg }]}>
      <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <View style={[s.plate, { backgroundColor: c.plate }]}>
            <Text style={[type.caption, s.catalog, { color: c.paper }]}>DOMÁCÍ KINO</Text>
            <Text style={[s.title, { color: c.paper }]} maxFontSizeMultiplier={1.2} accessibilityRole="header" accessibilityLabel="Filmovna">filmovna</Text>
            <Text style={[type.subhead, { color: c.paper }]}>Tipy na večer, tvoje knihovna a stahování na NAS.</Text>
          </View>

          <Text style={[type.footnote, s.label, { color: c.soft }]}>Připojení</Text>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <View style={s.field}>
              <Text style={[type.body, s.fieldName, { color: c.text }]}>Doma</Text>
              <TextInput
                value={adresa}
                onChangeText={setAdresa}
                style={pole}
                placeholder={VYCHOZI_ADRESA}
                placeholderTextColor={c.soft}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                textContentType="URL"
                returnKeyType="next"
                onSubmitEditing={() => tailscaleRef.current?.focus()}
                accessibilityLabel="Adresa Filmovny doma"
              />
            </View>
            <View style={[s.sep, { backgroundColor: c.sep }]} />
            <View style={s.field}>
              <Text style={[type.body, s.fieldName, { color: c.text }]}>Tailscale</Text>
              <TextInput
                ref={tailscaleRef}
                value={tailscale}
                onChangeText={setTailscale}
                style={pole}
                placeholder="Nepovinné"
                placeholderTextColor={c.soft}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                textContentType="URL"
                returnKeyType="next"
                onSubmitEditing={() => hesloRef.current?.focus()}
                accessibilityLabel="Adresa Filmovny v Tailscale"
                accessibilityHint="Nepovinné. Použije se mimo domov."
              />
            </View>
            <View style={[s.sep, { backgroundColor: c.sep }]} />
            <View style={s.field}>
              <Text style={[type.body, s.fieldName, { color: c.text }]}>Heslo</Text>
              <TextInput
                ref={hesloRef}
                value={heslo}
                onChangeText={setHeslo}
                style={pole}
                placeholder="Heslo do Filmovny"
                placeholderTextColor={c.soft}
                secureTextEntry
                textContentType="password"
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={pripojit}
                accessibilityLabel="Heslo"
              />
            </View>
          </View>
          {chyba ? <Text style={[type.footnote, s.error, { color: c.red }]} accessibilityLiveRegion="assertive">{chyba}</Text> : null}
          <Text style={[type.footnote, s.label, { color: c.soft }]}>
            Doma se Filmovna připojí přes Wi-Fi. Mimo domov přes Tailscale: zadej adresu, kterou má Filmovna v Tailscale (100.x.x.x nebo jméno končící .ts.net), a appka mezi nimi přepne sama. Heslo zůstane jen v tomhle telefonu.
          </Text>

          <Tlacitko title="Připojit" variant="prominent" full busy={busy} disabled={!adresa.trim() || !heslo} onPress={pripojit} style={s.button} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, maxWidth: 560, width: '100%', alignSelf: 'center' },
  plate: { borderRadius: 28, padding: 22, marginTop: 24, marginBottom: 12, gap: 4 },
  catalog: { letterSpacing: 1.4, fontWeight: '600' },
  title: { fontFamily: PLAKAT, fontSize: 64, lineHeight: 66, marginTop: 6, letterSpacing: -0.5 },
  label: { marginHorizontal: 16, marginTop: 18, marginBottom: 7 },
  card: { borderRadius: 22, overflow: 'hidden' },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingLeft: 16, gap: 12 },
  fieldName: { width: 84 },
  input: { flex: 1, minHeight: 50, paddingRight: 16 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  error: { marginHorizontal: 16, marginTop: 8 },
  button: { marginTop: 24 },
});
