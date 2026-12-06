# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Lukáš a Anička, jedna domácnost. Oba vybírají filmy a posílají je na domácí NAS. Filmovnu otevírají zhruba stejně často z mobilu (večer, často chvíli před filmem) i z počítače (v klidu, plnění fronty). Sledují se filmy až v Jellyfinu na TV, ne ve Filmovně.

## Product Purpose

Filmovna najde film na Přehraj.to, nechá vybrat konkrétní soubor, stáhne původní soubor přes Premium účet na NAS, pojmenuje ho podle TMDB (`Název (rok) [tmdbid-ID] - kvalita.ext`) a obnoví knihovnu Jellyfinu. Úspěch = správný film ve správné verzi leží na disku a objeví se v Jellyfinu, aniž by se o něj někdo musel starat; stahování běží na serveru i po zavření stránky.

## Positioning

Na rozdíl od sesterského Filmíčku (streamuje rovnou z Přehraj.to, nic neukládá) je Filmovna archivářka: rozhoduje o tom, který soubor si domácnost natrvalo nechá. Umí najít všechny verze filmu podle TMDB ID (český, anglický i původní název, nesouvisející videa odfiltruje, kopie téhož souboru sloučí, řadí CZ dabing → CZ titulky → SK dabing → ostatní, pak kvalita a velikost) a uloží je tak, že je Jellyfin pozná napoprvé.

## Operating Context

- Mobil i PC v domácí síti, aplikace běží na Raspberry Pi NASu (CasaOS, Docker, port 8787). Přístup chrání heslo aplikace.
- Tok: Přehraj.to → NAS (`usb-hdd/media/movies`) → Jellyfin.
- Sousední domácí aplikace: Filmíček (streamování), Jellyfin (sledování), Seerr (požadavky).
- Hlavní obrazovky: Hledat filmy, Objevovat (tipy po kartách), Uložené (Chci vidět / Nezajímá), Stahování (fronta), Knihovna (složky na disku), Nastavení (Přehraj.to, TMDB, Jellyfin, úložiště).

## Capabilities and Constraints

- Hledání podle názvu, přímého odkazu z Přehraj.to a podle TMDB ID (všechny verze).
- Výběr metadat z TMDB nebo ruční vyplnění názvu, roku a TMDB ID.
- Trvalá fronta v SQLite, jeden film současně, až čtyři spojení; zrušit, opakovat (od začátku sám, když rozpracovaný soubor nejde navázat), odstranit neúspěšné a zrušené, pozastavit frontu.
- Skutečná rychlost a zbývající čas jen ze serveru; nic se nevymýšlí. Rozlišení se ověří po stažení přes ffprobe, typ zdroje (WEB-DL…) jen z názvu souboru. Jazyk a kvalita ve výsledcích jsou odhad z názvu (odhad z velikosti je označen).
- Objevování: tipy z TMDB podle Jellyfinu a uložených filmů, swipe vpravo/vlevo, šipky, vrácení poslední volby.
- Bez build kroku: čisté HTML/CSS/JS z `public/`, přísná CSP (jen vlastní skripty, styly a fonty; obrázky z image.tmdb.org a thumb.prehrajto.cz). Písmo musí být přiložené lokálně.
- Celé rozhraní je česky.

## Brand Commitments

- Název Filmovna a ikona `public/icon.svg`.
- Česká, stručná, klidná řeč; tyká se.

## Evidence on Hand

- Skutečná data jen ze serveru: fronta, rychlosti, volné místo, knihovna, tipy. Žádné předvyplněné filmy ani vymyšlené propojené účty.
- Návrhy hledání: volné filmy Big Buck Bunny, Sintel, Tears of Steel.

## Product Principles

1. Od nalezeného filmu do fronty co nejméně kroků.
2. U každé verze hned vidět velikost, délku, jazyk a kvalitu; odhad je vždy označený jako odhad.
3. Fronta stahování je pořád po ruce, na mobilu i na PC.
4. Ovládání palcem: vše důležité dosažitelné jednou rukou na telefonu.
5. Pravda ze serveru: žádná vymyšlená čísla, stavy ani úspěchy.

## Accessibility & Inclusion

Ovládání klávesnicí (šipky v Objevování, fokus v dialozích), dostatečný kontrast, dotykové cíle alespoň 44 px na mobilu, respektovat prefers-reduced-motion.
