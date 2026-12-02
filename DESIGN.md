# Rozhraní Filmovny

Směr: True-black flat, seed 2038869274 z design-taste-frontend. Bez překreslení směru. Inter je přiložený lokálně, plochy jsou černé a neutrálně šedé. Jediný akcent je teplá barva filmového projektoru, použitá na značce, stavu a průběhu. Ovládací tlačítka zůstávají neutrální.

Vlastním prvkem produktu je náhled skutečné adresářové struktury: název filmu, rok, TMDB ID a označení kvality. K němu patří tok Přehraj.to → NAS → Jellyfin. Počty, rychlosti a volné místo pocházejí ze serveru, fronta začíná na nule.

- Hledání odpovídá na otázku „Který soubor chci stáhnout?“. Výběr výsledku otevře identifikaci filmu.
- Stahování odpovídá „Co se právě zpracovává a co vyžaduje pozornost?“. Filtry oddělují aktuální, hotové a neúspěšné úlohy.
- Knihovna odpovídá „Které filmové složky už na disku mám?“.
- Nastavení odpovídá „Které služby jsou připojené a kam se zapisuje?“.

Neexistují předvyplněné filmy, falešné rychlosti ani vymyšlené propojené účty. Pojmenování s TMDB ID 123456 je viditelně označená ukázka; návrhy vyhledávání jsou skutečné otevřené filmy Big Buck Bunny, Sintel a Tears of Steel.

Vizuální kontrola probíhá na 1440, 768 a 390 px. Malá metadata, cestové názvy a pomocné popisky mají 11–12 px; hlavní údaje a ovládání jsou větší. Přihlašovací modal záměrně zakrývá aplikaci, proto se hlavní obrazovky kontrolují v samostatné přihlášené testovací relaci.
