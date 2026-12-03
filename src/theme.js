// Barvy a písmo. Ovládání má systémové barvy iOS, Filmovna žije v obsahu:
// rumělka = akce a výběr, kobalt = „už máš / hotovo“ a deska filmu.
// Kontrast (WCAG): rumělka 5,9:1 na bílé a 5,5:1 na #1C1C1E, kobalt 8,0:1 / 7,8:1,
// vedlejší text 5,2:1 / 7,7:1, papír na kobaltové desce 6,5:1 / 5,3:1, červená 5,4:1 / 6,0:1.
import { DynamicColorIOS, Platform, PlatformColor, useColorScheme } from 'react-native';

const LIGHT = {
  bg: '#F2F2F7', card: '#FFFFFF', text: '#000000', soft: '#6C6C70', sep: '#C6C6C8', fill: 'rgba(118,118,128,0.12)',
  red: '#D70015', accent: '#BA3719', accentFill: '#BA3719', cobalt: '#1F4E9C', plate: '#1F4E9C', pressed: 'rgba(0,0,0,0.06)',
};
const DARK = {
  bg: '#000000', card: '#1C1C1E', text: '#FFFFFF', soft: '#AEAEB2', sep: '#38383A', fill: 'rgba(118,118,128,0.24)',
  red: '#FF6961', accent: '#EF6A43', accentFill: '#A5321A', cobalt: '#8FB0EA', plate: '#2A5BB0', pressed: 'rgba(255,255,255,0.08)',
};
const SHARED = { onAccent: '#FFFFFF', paper: '#EFE7D6', sheet: '#17130F', vermilion: '#BA3719' };

const dyn = key => DynamicColorIOS({ light: LIGHT[key], dark: DARK[key] });
// PlatformColor a DynamicColorIOS existují jen v iOS.
const IOS = Platform.OS !== 'ios' ? null : {
  ...SHARED,
  bg: PlatformColor('systemGroupedBackground'),
  card: PlatformColor('secondarySystemGroupedBackground'),
  text: PlatformColor('label'),
  sep: PlatformColor('separator'),
  fill: PlatformColor('tertiarySystemFill'),
  soft: dyn('soft'), red: dyn('red'), accent: dyn('accent'), accentFill: dyn('accentFill'),
  cobalt: dyn('cobalt'), plate: dyn('plate'), pressed: dyn('pressed'),
};
const WEB_LIGHT = { ...SHARED, ...LIGHT };
const WEB_DARK = { ...SHARED, ...DARK };

/** Barvy pro aktuální vzhled. V iOS se přepínají samy (světlý, tmavý, zvýšený kontrast). */
export function useColors() {
  const scheme = useColorScheme();
  if (Platform.OS === 'ios') return IOS;
  return scheme === 'dark' ? WEB_DARK : WEB_LIGHT;
}

/**
 * Pevné barvy (hex) pro nativní lišty: navigaci, záložky a vyhledávání. Dynamické barvy iOS
 * se v nich při tmavém režimu nepřepnou, proto se tu barva vybírá podle aktuálního vzhledu.
 */
export function useBarvyListy() {
  const p = useColorScheme() === 'dark' ? DARK : LIGHT;
  return { accent: p.accent, text: p.text, bg: p.bg };
}

// Textové styly iOS. Velikost se řídí nastavením Velikost textu (Dynamic Type).
export const type = {
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22 },
  callout: { fontSize: 16, lineHeight: 21 },
  subhead: { fontSize: 15, lineHeight: 20 },
  footnote: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 12, lineHeight: 16 },
  numbers: { fontVariant: ['tabular-nums'] },
};

// Plakátové písmo: Bricolage Grotesque 800, zúžené na 75 %, vždy malými písmeny. Jen titul filmu.
export const PLAKAT = 'BricolagePlakat';
export function plakatSize(title) {
  const n = String(title || '').length;
  return n <= 10 ? 52 : n <= 18 ? 42 : n <= 30 ? 34 : 28;
}
