---
name: Filmovna
description: Domácí kino pro Přehraj.to → NAS → Jellyfin, vytištěné jako československý filmový plakát.
colors:
  vermilion: "#ba3719"
  cobalt: "#1f4e9c"
  press-black: "#17130f"
  uncoated-paper: "#efe7d6"
  paper-shade: "#e4d9c3"
  faded-ink: "#5a5045"
  soft-rule: "#cbbfa8"
  night-carton: "#14110e"
  night-carton-shade: "#231e19"
  night-faded-ink: "#b3a894"
  night-rule: "#6f6557"
  night-soft-rule: "#2f2923"
  night-vermilion-field: "#a5321a"
  night-vermilion-text: "#ef6a43"
  night-cobalt-field: "#2a5bb0"
  night-cobalt-text: "#8fb0ea"
typography:
  display:
    fontFamily: "Bricolage, 'Arial Narrow', sans-serif"
    fontSize: "min(9rem, 19cqi)"
    fontWeight: 800
    lineHeight: 0.8
    letterSpacing: "-0.035em"
    fontVariation: "'wdth' 75"
  headline:
    fontFamily: "Bricolage, 'Arial Narrow', sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  title:
    fontFamily: "Bricolage, 'Arial Narrow', sans-serif"
    fontSize: "1.625rem"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  body:
    fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.3
    fontFeature: "'tnum' 1"
  caption:
    fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "'tnum' 1"
rounded:
  none: "0px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.vermilion}"
    textColor: "{colors.uncoated-paper}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.press-black}"
    textColor: "{colors.uncoated-paper}"
  button-secondary:
    backgroundColor: "{colors.uncoated-paper}"
    textColor: "{colors.press-black}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.press-black}"
    textColor: "{colors.uncoated-paper}"
  chip:
    backgroundColor: "{colors.uncoated-paper}"
    textColor: "{colors.press-black}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "34px"
  chip-selected:
    backgroundColor: "{colors.press-black}"
    textColor: "{colors.uncoated-paper}"
  input:
    backgroundColor: "{colors.uncoated-paper}"
    textColor: "{colors.press-black}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "44px"
  nav-rail:
    backgroundColor: "{colors.vermilion}"
    textColor: "{colors.uncoated-paper}"
    width: "232px"
  nav-rail-item-current:
    backgroundColor: "{colors.uncoated-paper}"
    textColor: "{colors.vermilion}"
    height: "42px"
  film-plate:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.uncoated-paper}"
    rounded: "{rounded.none}"
    padding: "24px 28px 22px"
  toast:
    backgroundColor: "{colors.press-black}"
    textColor: "{colors.uncoated-paper}"
    padding: "12px 16px"
---

# Design System: Filmovna

## Overview

**Creative North Star: "Československý filmový plakát"**

Filmovna vypadá jako česká škola filmového plakátu z let 1959–1989 převedená na pracovní nástroj. Každý film dostane svůj plakát: kobaltovou desku s obřím titulem malými písmeny a koláží z plakátu TMDB. Pod deskou jsou jeho verze vysázené jako tiráž. Tiskne se dvěma přímými barvami, rumělkou a kobaltem, a černou na nenatíraný papír. V noci je to tentýž tisk na černém kartonu.

Výraz drží plakátové plochy: rumělkový pruh se značkou, kobaltová deska filmu a obří procento ve frontě. Ostatní plochy jsou hustý, klidný pracovní papír: řádky oddělené 1px linkou, tabulkové číslice a žádná dekorace navíc. Hierarchii nese kontrast velikostí, ne stíny ani barevné podklady. Rozhraní záměrně odmítá tmavou mřížku plakátů mediálních serverů i šedý panel s jedním akcentem. Obojí je předchozí vzhled a zároveň anti-reference.

Jediný podpisový pohyb je „natištění“ desky filmu: barevná plocha se při načtení odkryje zleva, titul ji následuje a plakát se přilepí. Proběhne jednou, zhruba za 280 ms, a při `prefers-reduced-motion` se vypne.

**Key Characteristics:**
- Dvě přímé barvy a černá na papíře, v noci na černém kartonu.
- Titulky jsou plakátové písmo malými písmeny: Bricolage Grotesque 800, zúžené na 75 %.
- Údaje jsou v Inter s tabulkovými číslicemi.
- Žádná zaoblení, stíny ani přechody. Každá linka má 1 px.
- Koláž na desce filmu: černý list, plakát v papírovém rámu a přetištěný kruh.
- TMDB ID je katalogové číslo filmu a čtyři čtverečky jsou jediná stupnice kvality.

## Colors

Paleta tiskárny: dvě přímé barvy, černá a papír. Tmavý režim je tentýž tisk na černém kartonu, ne invertované rozhraní.

### Primary
- **Rumělka** (vermilion): značka a pruh navigace na PC, horní pruh na mobilu, hlavní tlačítko (Hledat, Najít verze, první Stáhnout), průběh stahování, aktivní záložka a štítek „CZ dabing“. V noci je plocha tmavší (night-vermilion-field) a text na kartonu světlejší (night-vermilion-text), aby kontrast vyšel na AA.

### Secondary
- **Kobalt** (cobalt): deska filmu ve Hledat a Objevovat, katalogové číslo TMDB, stav „Hotovo“, ostření a kruh v ikoně. V noci je plocha night-cobalt-field a text a ostření night-cobalt-text.

### Neutral
- **Tiskařská čerň** (press-black): text, každá linka, vybraný čip a segment, toasty a černý list v koláži.
- **Nenatíraný papír** (uncoated-paper): plocha stránky, text na rumělce a na kobaltu, rám plakátu v koláži.
- **Stín papíru** (paper-shade): kostry načítání, chybějící plakát, najetí na čip a pole jen pro čtení.
- **Vybledlá čerň** (faded-ink): vedlejší text, popisky a nápovědy.
- **Měkká linka** (soft-rule): oddělovače uvnitř bloku (kopie souboru, čekající ve frontě).
- **Černý karton** (night-carton, night-carton-shade, night-faded-ink, night-rule, night-soft-rule): tytéž role v tmavém režimu.

### Named Rules
**The Two Inks Rule.** Rozhraní tiskne jen rumělku, kobalt a černou na papír. Žádný další odstín, žádný přechod a žádná průhledná barevná plocha. Jedinou míchanou barvou jsou linky na rumělkovém pruhu (papír na 45 %) a jeho najetí (papír na 14 %).

**The One Red Button Rule.** V každém seznamu je rumělkou plná jen první, doporučená akce: Hledat, první Stáhnout ve verzích a první „Najít verze“ ve výběru filmu. Ostatní akce mají černý obrys.

**The Overprint Rule.** Kruh v koláži je přetisk (`mix-blend-mode: multiply`): rumělka přes kobalt a plakát dává tmavou plochu jako při tisku dvou barev přes sebe. Jinde se přetisk nepoužívá.

## Typography

**Display Font:** Bricolage Grotesque (lokálně, variabilní 200–800, šířka 75–100), záložně 'Arial Narrow'
**Body Font:** Inter (lokálně, variabilní), záložně system-ui

**Character:** Zúžený tučný grotesk malými písmeny je hlas plakátu, Inter s tabulkovými číslicemi je hlas tiráže. Nikdy se nepromíchají: plakátové písmo nenese údaje a Inter nedělá titulky.

### Hierarchy
- **Display** (800, šířka 75 %, `min(9rem, 19cqi)` podle délky titulu až po 3,75rem, řádkování 0,8): titul filmu na desce a „filmovna“ na přihlášení. Velikost se řídí šířkou desky přes container query a délkou názvu (s / m / l / xl).
- **Headline** (800, 2,25rem, řádkování 0,9): nadpis stránky a „fronta“. Obří čísla fronty jsou ze stejné rodiny (4,5rem procento, 2,25rem volné místo).
- **Title** (800, 1,625rem): nadpisy bloků, například „všechny verze“ nebo „který film myslíš?“. Tituly v dlaždicích a výběru filmu mají 1,375–1,75rem.
- **Body** (400, 15px, řádkování 1,5): souvislý text, popis filmu (nejvýš 62–72 znaků na řádek, ve výběru filmu oříznutý na 2 řádky).
- **Label** (600, 13–14px, tabulkové číslice): tlačítka, jazyk verze, rozlišení, čipy a navigace.
- **Caption** (500, 12px, tabulkové číslice): velikost, délka, katalogové číslo, zdroj a meta údaje.

### Named Rules
**The Lowercase Poster Rule.** Plakátové písmo je vždy malými písmeny, zúžené na 75 %, se staženým prostrkáním a bez ligatur. Ligatura „fi“ slévá značku „filmovna“, proto je vypnutá.

**The Tabular Facts Rule.** Každé číslo, které se porovnává (velikost, délka, procento, TMDB ID, rok), má tabulkové číslice, aby sloupce verzí lícovaly.

## Layout

Aplikace má tři pásma podle šířky okna:

- **Od 1000 px:** vlevo rumělkový pruh 232 px se značkou, navigací po linkách, právě stahovaným filmem a volným místem na disku dole. Obsah má odsazení 32/40 px.
- **Od 1250 px:** stránka Hledat má vpravo sloupec Fronta 336 px oddělený 1px linkou. Fronta tím zmizí z pruhu.
- **Pod 1000 px:** rumělkový horní pruh (56 px), dole navigace pro palec se 6 položkami (60 px) a nad ní černý proužek s aktuálním stahováním. Obsah má odsazení 20/16 px a spodní okraj dost velký, aby nic nezakrýval proužek.

Řádky verzí se přizpůsobují šířce sloupce přes container query:

- **Nad 1000 px:** šest sloupců v jednom řádku (kvalita, jazyk, název, velikost, délka, Stáhnout).
- **560–1000 px:** dvouřádkový blok (kvalita a jazyk nad sebou, název, velikost a délka nad sebou, tlačítko).
- **Pod 560 px:** skládaný blok s tlačítkem vpravo dole pro palec.

Výběr filmu má plakát 72 px, titul, údaje a dva řádky popisu. Pod 560 px je klikací celý řádek. Rytmus mezer je 4 / 8 / 16 / 24 / 32 / 40 px, mezi bloky stránky 32–40 px. Ovládací prvky na telefonu mají aspoň 44 px.

## Elevation & Depth

Systém je plochý a nemá žádné stíny. Hloubku nese tisk: plocha přes plochu, přetištěný kruh, list otočený o −4° pod plakátem otočeným o 3° a 1px černé linky. Jedinou „vrstvou“ je ztmavení za dialogem (tiskařská čerň na 62 %). Najetí a stav se vyjadřují záměnou barev (obrys → plná čerň), ne zvednutím.

### Named Rules
**The Print-Not-Light Rule.** Hloubka vzniká skládáním tištěných ploch, nikdy světlem. Žádný `box-shadow`, žádný `blur`, žádné skleněné plochy.

## Shapes

Všechno je pravoúhlé (0 px). Tlačítka, čipy, pole, desky, dialogy i štítky mají ostré rohy. Hrany vznikají 1px černou linkou, uvnitř bloků měkkou linkou. Tvarové výjimky jsou jen v koláži: kruh (přetisk), otočený černý list a plakát v 5px papírovém rámu převedený do černobílé s vyšším kontrastem. Stupnice kvality jsou čtyři obdélníčky 7 × 13 px s 1px obrysem, vyplněné podle úrovně (2160p čtyři, 1080p tři, 720p dva, SD jeden). Ikona aplikace je rumělkový čtverec s papírovým „f“ uříznutým spodním okrajem a kobaltovým kruhem za hlavou písmene.

## Components

### Buttons
Ostré, tištěné a sebejisté.
- **Shape:** pravoúhlé (0 px), 1px obrys, výška 40 px (na telefonu 44 px), malé 34 px.
- **Primary:** rumělková plocha s papírovým textem (button-primary). Najetí přepne na plnou čerň (button-primary-hover).
- **Secondary:** papír s černým obrysem a černým textem. Najetí ho vyplní černí s papírovým textem.
- **Text:** podtržený text bez rámu. Najetí ho zbarví rumělkou.
- **Na desce:** papírový obrys na kobaltu. Najetí udělá papírovou plochu s kobaltovým textem.
- **Focus:** 2px obrys v kobaltu (v noci světlý kobalt) s odstupem 2 px.

### Chips
- **Style:** papír s černým obrysem, 13px/500, počet za popiskem ve vybledlé černi.
- **State:** vybraný čip (`aria-pressed`) je plná čerň s papírovým textem. Najetí podloží stín papíru. Jazyk a kvalita jsou dvě samostatné řady filtrů. Na telefonu se řada posouvá vodorovně.

### Cards / Containers
- **Corner Style:** 0 px.
- **Background:** stránka je papír. Plakátové plochy jsou rumělkový pruh a kobaltová deska filmu. Upozornění a chyby mají jen 1px obrys (chyba v rumělce).
- **Shadow Strategy:** žádné stíny, viz Elevation & Depth.
- **Border:** seznamy jsou řádky s 1px horní linkou a jednou spodní linkou celého seznamu.

### Inputs / Fields
- **Style:** výška 44 px, 1px černý obrys, papírová plocha, 15px text. Kurzor má rumělkovou barvu.
- **Hledání:** jeden rámeček složený z přepínače Název / TMDB ID (vybraný segment v plné černi), pole s lupou (18px/500) a rumělkového tlačítka.
- **Focus:** 2px kobaltový obrys. U hledání obepne celý rámeček.

### Navigation
- **PC:** rumělkový pruh. Položky po 1px linkách v papíru na 45 %. Aktuální stránka je papírový štítek s rumělkovým textem. Počet úloh je papírový čtvereček.
- **Telefon:** spodní lišta se 6 ikonami a popisky 11 px. Aktuální položka má 3px rumělkovou čárku nahoře a rumělkovou ikonu.

### Film Plate
Podpis celého systému. Kobaltová deska nese:
- nahoře řádek „TMDB 27205 · 14 verzí z 68 souborů“,
- obří titul malými písmeny,
- dole fakta (anglický a původní název, rok, délka, žánry),
- vpravo koláž: černý list, černobílý plakát TMDB v papírovém rámu a rumělkový kruh přetiskem.

Při prvním načtení výsledku se „natiskne“. Stejná deska se objeví ve Hledat i Objevovat.

### Version Row
Tiráž verze: čtyři čtverečky kvality a rozlišení (odhad označený „~“ a „odhad“), jazyk (CZ dabing rumělkou), název souboru, odkaz „Ověřit na Přehraj.to ↗“, velikost, délka a Stáhnout. Kopie stejného souboru se schovají do rozbalovacího „další kopie“.

### Film Picker
Výběr filmu podle názvu: plakát 72 px, titul plakátovým písmem, rok tučně, původní název, hodnocení, katalogové číslo, dva řádky popisu a případně „Už máš v knihovně“ v kobaltu. Vpravo je „Najít verze →“, u prvního filmu plné rumělkové.

### Queue
Sloupec a proužek fronty: obří procento plakátovým písmem, 12px obrysový ukazatel s rumělkovou výplní, přenesená data a zbývající čas. Čekající filmy jsou pod měkkými linkami. Na telefonu je černý proužek nad spodní navigací.

## Do's and Don'ts

### Do:
- **Do** tiskni jen rumělku, kobalt a černou na papír (případně na černý karton). Barvy ber z tokenů, ne z nových hodnot.
- **Do** piš titulky plakátovým písmem malými písmeny (Bricolage 800, šířka 75 %, bez ligatur) a všechno ostatní v Inter.
- **Do** dej každému filmu kobaltovou desku s katalogovým číslem „TMDB 12345“ na stejném místě jako ve frontě a knihovně.
- **Do** ukazuj kvalitu vždy čtyřmi čtverečky a u verze vždy jazyk, rozlišení, velikost a délku.
- **Do** odděluj řádky 1px linkou a drž ovládání na telefonu aspoň 44 px.
- **Do** nech rumělkou plnou jen první, doporučenou akci v seznamu.

### Don't:
- **Don't** používej stíny, zaoblení, přechody ani skleněné plochy.
- **Don't** vracej se k tmavé mřížce plakátů mediálních serverů ani k šedému panelu s jedním akcentem (předchozí vzhled „True-black flat“).
- **Don't** sázej údaje nebo dlouhý text plakátovým písmem a nepiš ho velkými písmeny.
- **Don't** přidávej další akcentovou barvu, ani pro stavy: chyba je rumělka a hotovo je kobalt.
- **Don't** nech běžet pohyb mimo „natištění“ desky, krátké přechody barev (0,15 s) a ukazatel načítání.
