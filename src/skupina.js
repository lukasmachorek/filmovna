// Detail filmu, verze a stahování jsou sdílené routy ve všech záložkách.
// Každá záložka zná svou skupinu, takže zpět vede tam, odkud jsi přišel.
import { createContext, useContext, useMemo } from 'react';
import { useRouter } from 'expo-router';

export const SkupinaContext = createContext('(objevovat)');
export const TITULKY = { '(objevovat)': 'Objevovat', '(ulozene)': 'Uložené', '(knihovna)': 'Knihovna', '(hledat)': 'Hledat' };
export const useSkupina = () => useContext(SkupinaContext);

export function useCesty() {
  const skupina = useSkupina();
  const router = useRouter();
  return useMemo(() => ({
    skupina,
    film: id => router.push(`/(tabs)/${skupina}/film/${id}`),
    verze: id => router.push(`/(tabs)/${skupina}/film/${id}/verze`),
    stahovani: () => router.push(`/(tabs)/${skupina}/stahovani`),
    nastaveni: () => router.push('/nastaveni'),
    odkaz: url => router.push(url ? { pathname: '/odkaz', params: { url } } : '/odkaz'),
    zalozka: name => router.navigate(`/(tabs)/(${name})`),
  }), [router, skupina]);
}
