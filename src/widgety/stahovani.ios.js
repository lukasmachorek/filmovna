// Widget „Stahování“ na ploše a zamčené obrazovce iPhonu.
// Widget si data sám stáhnout neumí. Appka mu proto pošle časovou osu: pro každou minutu dopředu
// spočítá z rychlosti stahování, kolik procent by mělo být hotovo. Procenta tak rostou i se zavřenou appkou.
import { Gauge, HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground, font, foregroundStyle, frame, gaugeStyle, lineLimit, monospacedDigit, tint, widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import { AKTIVNI, STAVY } from '../format';

// Rozvržení widgetu. Babel z něj udělá řetězec, který běží uvnitř widgetu: nesmí sahat na nic mimo
// sebe (kromě komponent a modifikátorů výše, ty má widget k dispozici), nesmí mít hooky ani async.
const StahovaniWidget = (props, env) => {
  'widget';
  const tmava = env.colorScheme === 'dark';
  const barvy = {
    pozadi: tmava ? '#1C1C1E' : '#FFFFFF',
    text: tmava ? '#FFFFFF' : '#000000',
    slaby: tmava ? '#98989F' : '#6C6C70',
    akcent: tmava ? '#EF6A43' : '#BA3719',
  };
  const polozky = props.polozky || [];
  const prvni = polozky[0];
  const rodina = env.widgetFamily || 'systemSmall';
  const zaklad = [containerBackground(barvy.pozadi, 'widget'), widgetURL('filmovna:///stahovani')];
  const procento = p => (p.pct == null ? '' : `${p.pct} %`);

  if (rodina === 'accessoryCircular') {
    if (!prvni || prvni.pct == null) {
      return (
        <VStack modifiers={zaklad}>
          <Image systemName={prvni ? 'arrow.down.circle' : 'checkmark.circle'} size={28} />
        </VStack>
      );
    }
    return (
      <Gauge
        value={prvni.pct / 100}
        currentValueLabel={<Text modifiers={[monospacedDigit()]}>{`${prvni.pct}`}</Text>}
        modifiers={[gaugeStyle('circularCapacity'), ...zaklad]}
      />
    );
  }

  if (rodina === 'accessoryRectangular') {
    if (!prvni) {
      return (
        <VStack alignment="leading" modifiers={[frame({ maxWidth: 10000, alignment: 'leading' }), ...zaklad]}>
          <Text modifiers={[font({ textStyle: 'headline' })]}>Filmovna</Text>
          <Text>{props.prazdne || 'Nic se nestahuje'}</Text>
        </VStack>
      );
    }
    return (
      <VStack alignment="leading" spacing={2} modifiers={[frame({ maxWidth: 10000, alignment: 'leading' }), ...zaklad]}>
        <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(1)]}>{prvni.nazev}</Text>
        {prvni.pct != null ? <ProgressView value={prvni.pct / 100} /> : null}
        <Text modifiers={[monospacedDigit(), lineLimit(1)]}>{prvni.pct != null ? `${prvni.pct} % · ${prvni.popis}` : prvni.popis}</Text>
      </VStack>
    );
  }

  const hlavicka = (
    <HStack spacing={4}>
      <Image systemName="arrow.down.circle.fill" size={13} color={barvy.akcent} />
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), foregroundStyle(barvy.akcent)]}>Stahování</Text>
      <Spacer />
      {props.dalsi ? <Text modifiers={[font({ textStyle: 'caption2' }), foregroundStyle(barvy.slaby)]}>{props.dalsi}</Text> : null}
    </HStack>
  );

  if (!prvni) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), ...zaklad]}>
        {hlavicka}
        <Spacer />
        <Image systemName="checkmark.circle" size={26} color={barvy.slaby} />
        <Text modifiers={[font({ textStyle: 'headline' }), foregroundStyle(barvy.text)]}>{props.prazdne || 'Nic se nestahuje'}</Text>
        {props.poznamka ? <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(barvy.slaby), lineLimit(2)]}>{props.poznamka}</Text> : null}
      </VStack>
    );
  }

  if (rodina === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), ...zaklad]}>
        {hlavicka}
        <Spacer />
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), foregroundStyle(barvy.text), lineLimit(2)]}>{prvni.nazev}</Text>
        {prvni.pct != null ? (
          <Text modifiers={[font({ size: 30, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(barvy.text)]}>{procento(prvni)}</Text>
        ) : null}
        {prvni.pct != null ? <ProgressView value={prvni.pct / 100} modifiers={[tint(barvy.akcent)]} /> : null}
        <Text modifiers={[font({ textStyle: 'caption2' }), foregroundStyle(barvy.slaby), monospacedDigit(), lineLimit(1)]}>{prvni.popis}</Text>
      </VStack>
    );
  }

  // systemMedium: až tři filmy pod sebou.
  return (
    <VStack alignment="leading" spacing={7} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), ...zaklad]}>
      {hlavicka}
      {polozky.slice(0, 3).map(p => (
        <VStack key={p.id} alignment="leading" spacing={3}>
          <HStack spacing={6}>
            <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), foregroundStyle(barvy.text), lineLimit(1)]}>{p.nazev}</Text>
            <Spacer />
            <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit(), foregroundStyle(barvy.text)]}>{procento(p)}</Text>
          </HStack>
          {p.pct != null ? <ProgressView value={p.pct / 100} modifiers={[tint(barvy.akcent)]} /> : null}
          <Text modifiers={[font({ textStyle: 'caption2' }), foregroundStyle(barvy.slaby), monospacedDigit(), lineLimit(1)]}>{p.popis}</Text>
        </VStack>
      ))}
      <Spacer />
      {props.poznamka ? <Text modifiers={[font({ textStyle: 'caption2' }), foregroundStyle(barvy.slaby), lineLimit(1)]}>{props.poznamka}</Text> : null}
    </VStack>
  );
};

const PRAZDNY = { polozky: [], prazdne: 'Nic se nestahuje', dalsi: '', poznamka: '' };
// Než appka pošle první data, ukáže widget tohle. Když to zůstane i po otevření appky,
// appka a widget nesdílejí data (App Group) – typicky kvůli přepodepsání při instalaci.
const UVODNI = { ...PRAZDNY, prazdne: 'Filmovna', poznamka: 'Otevři appku Filmovna, ať se widget načte.' };
const widget = createWidget('Stahovani', StahovaniWidget, UVODNI);

const MINUTA = 60 * 1000;
const KROKU = 120; // nejvýš dvě hodiny dopředu po minutě
const ZASTARALE = 30 * 1000; // rychlost starší než tohle už neplatí

const zbyva = s => {
  const min = Math.max(1, Math.round(s / 60));
  if (min < 60) return `zbývá asi ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return `zbývá asi ${h} h${m ? ` ${m} min` : ''}`;
};
const ve_fronte = n => (n === 1 ? '+1 ve frontě' : `+${n} ve frontě`);

/** Jak bude stahování vypadat v čase `kdy` (ms), když poběží dál stejnou rychlostí. */
export function odhad(job, kdy, ted = Date.now()) {
  const nazev = job.movie?.title || 'Film';
  const zmereno = Date.parse(job.updatedAt);
  const od = Number.isFinite(zmereno) ? zmereno : ted;
  const rychlost = job.status === 'downloading' && job.speed > 0 && ted - od <= ZASTARALE ? job.speed : 0;
  if (!(job.total > 0)) return { id: job.id, nazev, pct: null, popis: STAVY[job.status] || '' };
  if (job.status !== 'downloading') {
    return { id: job.id, nazev, pct: Math.min(100, Math.floor((job.bytes / job.total) * 100)), popis: STAVY[job.status] || '' };
  }
  const bajty = Math.min(job.total, job.bytes + (rychlost * Math.max(0, kdy - od)) / 1000);
  const hotovo = bajty >= job.total;
  // Odhad nikdy neukáže 100 %: hotovo je to až tehdy, když to řekne server.
  const pct = Math.min(rychlost ? 99 : 100, Math.floor((bajty / job.total) * 100));
  const popis = hotovo ? 'Dokončuje se…' : rychlost ? zbyva((job.total - bajty) / rychlost) : 'Stahuji';
  return { id: job.id, nazev, pct, popis };
}

/** Časová osa pro widget: teď a pak každou minutu, dokud se podle odhadu nestáhne první film. */
export function casovaOsa(jobs, paused, ted = Date.now()) {
  const aktivni = (jobs || []).filter(j => j.kind !== 'episode' && AKTIVNI.includes(j.status));
  // Nejdřív to, co se opravdu stahuje, pak ostatní v pořadí fronty.
  const poradi = { downloading: 0, verifying: 1, importing: 2, resolving: 3, queued: 4 };
  aktivni.sort((a, b) => (poradi[a.status] ?? 9) - (poradi[b.status] ?? 9));
  if (!aktivni.length) return [{ date: new Date(ted), props: { ...PRAZDNY, poznamka: paused ? 'Fronta je pozastavená.' : '' } }];

  const ukazane = aktivni.slice(0, 3);
  const zbytek = aktivni.length - 1;
  const zaklad = { prazdne: '', dalsi: zbytek > 0 ? ve_fronte(zbytek) : '', poznamka: paused ? 'Fronta je pozastavená.' : '' };
  const props = kdy => ({ ...zaklad, polozky: ukazane.map(j => odhad(j, kdy, ted)) });

  const entries = [{ date: new Date(ted), props: props(ted) }];
  // Kdy by se podle odhadu stáhlo vše, co se právě stahuje. Dál už osa nic nového neřekne.
  const konce = ukazane.map(j => {
    const od = Date.parse(j.updatedAt);
    const fresh = Number.isFinite(od) && ted - od <= ZASTARALE;
    return j.status === 'downloading' && j.speed > 0 && j.total > 0 && fresh ? od + ((j.total - j.bytes) / j.speed) * 1000 : 0;
  });
  const konec = Math.min(Math.max(...konce), ted + KROKU * MINUTA);
  for (let kdy = Math.ceil(ted / MINUTA) * MINUTA; kdy <= konec + MINUTA; kdy += MINUTA) {
    entries.push({ date: new Date(kdy), props: props(kdy) });
  }
  return entries;
}

let posledni = '';
let posledniCas = 0;
/**
 * Pošle widgetu nový stav. Volá se po každém načtení fronty; když se nic podstatného nezměnilo,
 * pošle ho nejvýš jednou za 30 s, ať se widget zbytečně nepřekresluje.
 */
export function aktualizujWidget(jobs, paused) {
  if (!widget) return;
  const ted = Date.now();
  const otisk = JSON.stringify([(jobs || []).filter(j => AKTIVNI.includes(j.status)).map(j => [j.id, j.status]), paused]);
  if (otisk === posledni && ted - posledniCas < 30 * 1000) return;
  posledni = otisk; posledniCas = ted;
  try { widget.updateTimeline(casovaOsa(jobs, paused, ted)); } catch { /* Widget není (třeba bez App Group): appka jede dál. */ }
}

/** Po odhlášení widget nic neukazuje. */
export function vycistitWidget() {
  if (!widget) return;
  posledni = ''; posledniCas = 0;
  try { widget.updateSnapshot({ ...PRAZDNY, prazdne: 'Filmovna', poznamka: 'Přihlas se v appce.' }); } catch { /* viz výše */ }
}
