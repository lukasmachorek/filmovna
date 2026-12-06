# Filmovna

Webová aplikace v češtině pro **CasaOS / Docker**: vyhledávání na Přehraj.to, stažení původního souboru přes Premium účet, pojmenování podle TMDB a obnova knihovny Jellyfinu. Web funguje na mobilu i počítači. Po zavření prohlížeče pokračuje server ve stahování.

## Co je hotové

- Objevování filmů po kartách: potažení vpravo / Chci vidět uloží film, vlevo / Nezajímá ho vyřadí. Poslední volbu lze vrátit; dostupná jsou také tlačítka a šipky klávesnice.
- Trvalý seznam Uložené společný pro všechna zařízení přihlášená do stejné Filmovny. Kliknutí na film vyhledá český, případně původní název na Přehraj.to a přenese správné TMDB ID do výběru metadat. Soubor i kvalitu vybírá uživatel.
- Doporučení na hlavní stránce kombinují podobné filmy z TMDB s posledními filmy v Jellyfinu a uloženými tipy. Uložené tipy mají vyšší váhu, odmítnuté žánry nižší. Vlastněné filmy a dřívější volby se nenabízejí. Odebírání tipů nemaže žádná videa.
- Vyhledávání skutečných výsledků Přehraj.to, náhledy, velikost, délka a dostupné označení kvality; možnost vložit přímý odkaz.
- Přihlášení přes e-mail a heslo, případně cookie `refresh_token`. Heslo Přehraj.to se neukládá, uloží se šifrovaná relace.
- Vyhledání metadat v TMDB s výběrem správné shody. Bez TMDB tokenu lze ručně zadat název, rok a TMDB ID.
- Trvalá fronta v SQLite; jeden soubor současně; zrušení, opakování, opakování od začátku a pozastavení čekajících úloh.
- Pevné rozložení průběhu: rychlost a zbývající čas mají samostatné řádky. Objevování zachovává velikost karty i polohu tlačítek při různě dlouhých názvech; celý delší text lze posouvat uvnitř jeho oblasti.
- Aktuální rychlost a odhad zbývajícího času ve Stahování i v přehledu fronty, včetně mobilu. Bez známé velikosti nebo aktuální rychlosti se čas nevymýšlí; odhad se průběžně mění podle přenosu.
- Rychlejší přenos větších souborů až přes čtyři souběžná spojení. Části se kontrolují podle rozsahu a silného ETag a zapisují se ve správném pořadí. Pokud server rozsahy nepotvrdí, zůstane původní přenos jedním spojením.
- Obnovení po restartu. Přerušené přenosy se obnoví pouze s validátorem souboru (ETag nebo Last-Modified) a potvrzeným rozsahem dat; jinak se stáhnou znovu.
- Kontrola místa, úplnosti přenosu a videa pomocí `ffprobe`. Rozlišení vychází ze skutečných rozměrů; typ zdroje pochází z názvu a nevymýšlí se.
- Hotový soubor se zveřejní atomicky až po kontrole; existující soubory se nepřepisují. Různé kvality sdílejí složku filmu.
- Přehled složek existujících filmů a spuštění obnovy Jellyfinu po importu.
- Heslo pro přístup do aplikace, šifrované API klíče, relace v HttpOnly cookies a ochrana zapisovacích API před cizím původem.

```text
usb-hdd/media/movies/
└── Movie Name (2024) [tmdbid-123456]/
    └── Movie Name (2024) [tmdbid-123456] - 1080p WEB-DL.mkv
```

Přípona odpovídá skutečnému kontejneru a původnímu názvu, pokud jsou slučitelné. Soubor se nepřekóduje. Neplatné znaky v názvu jsou nahrazené mezerou.

### Jak funguje výběr filmů

Pro Objevování potřebuješ TMDB Read Access Token. Jellyfin dodává knihovnu všech filmů přístupných jeho uloženému API klíči (nejvýše 5 000 nejnovějších), nikoliv historii konkrétního profilu. Přesná podobnost vyžaduje TMDB ID v metadatech Jellyfinu. Bez něj se film vyřazuje podle názvu a roku. Tipy začínají podobností s až čtyřmi posledními uloženými filmy a až osmi zdrojovými filmy celkem, potom zohlední žánry, hodnocení a různorodost výběru. Nejde o trénování modelu; pořadí se přepočítává podle aktuálních voleb.

Knihovna se čte nejvýše jednou za 15 minut, tlačítko Obnovit tipy ji načte hned. TMDB odpovědi se ukládají do mezipaměti na den, podrobnosti filmů na týden. Při chybě Jellyfinu může aplikace použít jeho poslední načtenou knihovnu a zobrazí upozornění. Uložené i vyřazené filmy jsou v databázi `data/filmovna.sqlite` a patří do běžné zálohy datové složky. Seznam je společný pro celý tento osobní server.

## Instalace na CasaOS

1. Rozbal celý projekt na NAS, například do `/DATA/AppData/filmovna`. Nestačí importovat samotný `compose.yaml`: první sestavení potřebuje také `Dockerfile`, `package.json`, `pnpm-lock.yaml`, `server/` a `public/`.
2. V CasaOS Files zjisti **celou linuxovou cestu** ke své složce `usb-hdd/media/movies`. Příklad `/media/usb-hdd/media/movies` je jen ukázka; skutečná cesta může být jiná.
3. V terminálu NASu přejdi do složky projektu a spusť:

```bash
sudo bash scripts/install.sh "/skutecna/cesta/usb-hdd/media/movies"
```

4. Otevři `http://IP_TVEHO_NASU:8787`. Při prvním spuštění si nastav vlastní heslo (alespoň 10 znaků).
5. V **Nastavení** připoj Premium účet Přehraj.to, TMDB token a Jellyfin.

Instalátor vytvoří `.env`, datovou složku a sourozeneckou pracovní složku `.filmovna-downloads` vedle složky filmů na stejném disku. Kontejner spustí s UID/GID vlastníka cílové složky filmů a nastaví vlastnictví svých nových složek. Při opakovaném spuštění existující nastavení zachová. Docker image `filmovna:local` se sestaví na NASu pro jeho architekturu; podporovaný základ je amd64 a arm64. FFmpeg je součástí image.

### Ruční instalace

Zkopíruj `.env.example` do `.env`, nastav `MOVIES_PATH` a `DOWNLOADS_PATH` na existující absolutní cesty na velkém disku a `PUID` / `PGID` podle vlastníka složky filmů (`stat -c '%u:%g' /cesta/k/movies`). Vytvoř také `data/downloads`; aplikace musí mít právo zápisu do datové i pracovní složky. Potom spusť:

```bash
docker compose up -d --build
docker compose logs -f filmovna
```

Kontejner ukládá nastavení do `/data`, pracovní přenosy do `/data/downloads` a hotové filmy do `/movies`. `MOVIES_PATH` a `DOWNLOADS_PATH` musí již existovat; chybná cesta se automaticky nevytvoří. Ověř, že je USB disk skutečně připojený, zejména po restartu NASu. Bez `DOWNLOADS_PATH` se pro kompatibilitu použije `./data/downloads`. Kontrola místa posuzuje skutečný disk pracovní složky; při finálním kopírování je krátce potřeba místo pro dvě kopie videa.

Pokud se objeví chyba oprávnění, zkontroluj PUID/PGID a práva složek. Import používá hardlink v cílové složce; na Linuxu s filesystémy bez hardlinků (například exFAT) použije atomický `renameat2(RENAME_NOREPLACE)` přes přiložený pomocný skript. Python je součástí Docker image. Jestliže disk nepodporuje ani tuto operaci, import se bezpečně zastaví. Existující video se nepřepíše a pracovní soubor zůstane pro opakování. Při restartu po zveřejnění souboru ověříme cílový soubor podle uloženého SHA-256 a dokončíme import. Tuto Linuxovou větev je nutné ověřit na skutečném NASu.

### Propojení služeb

Výchozí `DOWNLOAD_CONNECTIONS=4` povoluje čtyři souběžné části po nejvýše 4 MiB. Použije se u dostatečně velkého zbytku souboru, jen se silným ETag a potvrzenými rozsahy od serveru. Hodnota `1` v `.env` vynutí původní přenos jedním spojením; změna vyžaduje znovuvytvoření kontejneru pomocí `docker compose up -d`. Celkovou rychlost dál omezuje internetová linka a server Přehraj.to.

- **Přehraj.to:** e-mail a heslo zadávej do webu Filmovny na svém serveru. Pokud služba vyžaduje další ověření, přihlas se přímo na Přehraj.to a zkopíruj cookie `refresh_token` z vývojářských nástrojů prohlížeče (Application → Cookies). Token je citlivý jako heslo. Premium platnost se definitivně ověří při získání původního souboru. Aplikace nepoužívá anonymní stream jako náhradu při selhání Premium.
- **TMDB:** na [stránce API svého účtu](https://www.themoviedb.org/settings/api) získej **API Read Access Token**, který se odesílá jako Bearer token. Krátký API Key do tohoto pole nepatří. Vyhledávání používá češtinu; pokud český název chybí, použije původní.
- **Jellyfin:** API klíč vytvoř v Ovládací panel → API klíče. Použij adresu dosažitelnou z kontejneru, například `http://192.168.1.10:8096`, případně jméno kontejneru na společné síti. `localhost` uvnitř Dockeru znamená Filmovnu. Knihovna Jellyfinu musí směřovat na tutéž fyzickou složku s filmy. Po importu se spustí scan celé knihovny; metadata a plakáty se mohou objevit s prodlevou.

## Lokální spuštění pro vývoj

Vyžaduje Node.js 24+, pnpm a FFmpeg (`ffprobe` v PATH).

```bash
pnpm install --frozen-lockfile
pnpm start
```

Otevři `http://127.0.0.1:8787`. Výchozí datové složky jsou `data/` a `movies/`. Proměnné `DATA_DIR`, `MOVIES_DIR`, `HOST`, `PORT` a `FFPROBE_PATH` je mohou změnit. Pokud `MOVIES_DIR` nastavíš, složka musí existovat. Pro přístup z domácí sítě nastav `HOST=0.0.0.0`; Docker to nastavuje automaticky. Lokální náhled a NAS mají samostatné nastavení.

```bash
pnpm test
pnpm run check
```

Testy pokrývají názvy, ochranu cest a cílových souborů, šifrování, autentizaci a CSRF, pravidla přesměrování, import, obnovu rozsahů dat, odmítnutí neúplného/HTML obsahu a obnovu fronty. Používají izolované dočasné složky a řízené odpovědi serverů; nemají přístup ke skutečnému Premium účtu.

## Zálohování, aktualizace a odinstalace

Zálohuj celou složku `data/` včetně `secret.key`, databáze a rozpracovaných souborů. Databázi kopíruj při zastaveném kontejneru. Bez šifrovacího klíče nelze obnovit uložená přihlášení. Omez přístup k datové složce na správce serveru; šifrovací klíč je uložený vedle databáze pro bezobslužné spuštění.

Při aktualizaci zachovej `.env`, `data/` i pracovní složku určenou `DOWNLOADS_PATH`, nahraď aplikační soubory a spusť `docker compose up -d --build`. Před aktualizací je zálohuj; návrat znamená obnovu předchozí verze aplikace a její datové zálohy. `docker compose down` aplikaci zastaví a zachová filmy i data. Rozpracované soubory po zrušení zůstávají v `/data/downloads` (na NASu v `DOWNLOADS_PATH`), aby šlo stažení zopakovat. Když soubor navázat nejde (třeba se na serveru změnil), Opakovat ho samo smaže a stáhne film od začátku. Křížek u neúspěšné nebo zrušené úlohy ji odstraní ze seznamu i s pracovním souborem.

Používej v domácí síti nebo přes HTTPS reverzní proxy / soukromý VPN přístup. Pro zapomenuté heslo zastav kontejner, proveď zálohu a odstraň pouze klíče `password` a `sessions` z tabulky `kv` pomocí SQLite; při dalším spuštění nastav vlastní nové heslo. Uložené služby ani filmy tím nemusíš mazat.

## Stav ověření a omezení

Na Raspberry Pi arm64 s CasaOS bylo ověřeno živé vyhledávání Přehraj.to, Premium stažení desetisekundové veřejné ukázky Big Buck Bunny (1 019 605 bajtů), kontrola pomocí FFmpeg, import na ext4 USB disk, metadata TMDB a autentizovaná obnova skutečného Jellyfinu 12.2.0. Prošlo 33 izolovaných testů v nasazeném Docker image. Jellyfin používá moderní hlavičku `Authorization: MediaBrowser`; starší `X-Emby-Token` Jellyfin 12 nepřijímá. Integrace Přehraj.to používá jeho webové rozhraní, nikoli garantované veřejné API; změna webu může vyžadovat úpravu `server/providers.js`. Vyhledané názvy, jazyk a označení typu zdroje dodává nahrávající uživatel, aplikace jejich pravdivost nemůže zaručit. Lokální knihovna zobrazuje filmové složky, ne přehrávací katalog Jellyfinu.

Dokumentace: [pojmenování filmů Jellyfin](https://jellyfin.org/docs/general/server/media/movies/), [TMDB autentizace](https://developer.themoviedb.org/docs/authentication-application). Struktura integrace byla ověřena také podle veřejně popsaného [Premium toku prehrajto-core](https://docs.rs/prehrajto-core/latest/prehrajto_core/struct.PrehrajtoScraper.html).

Písmo Inter: © autoři Inter, SIL Open Font License. Tato aplikace není oficiálním produktem Přehraj.to, TMDB ani Jellyfinu. Používá TMDB API, ale TMDB ji neschválilo ani necertifikovalo.

## Seerr → Uložené filmy

Filmovna umí každých 15 sekund načítat schválené filmové požadavky ze Seerru. Objeví se v **Uložených**, kde kliknutím na film vyhledáš soubory na Přehraj.to a sám vybereš stažení. Samotný požadavek nic nestahuje. Otevřený seznam se průběžně aktualizuje.

V Seerru dokonči přihlášení přes Jellyfin, zapni knihovny a pro tento způsob práce nepřidávej Radarr. Sonarr a seriálové požadavky Filmovna nemění. Přes přihlášené API Filmovny nastav `PATCH /api/config` s `seerrUrl` a `seerrApiKey` (hlavičky `Content-Type: application/json` a `X-Filmovna: 1`). Klíč najdeš v Seerru v Nastavení → Obecné; Filmovna jej ukládá šifrovaně. Adresa musí být dostupná z kontejneru Filmovny, například `http://10.0.1.96:5056`.

`GET /api/seerr/status` vrací čas poslední úspěšné synchronizace a případnou chybu. `POST /api/seerr/sync` spustí kontrolu okamžitě. Obě cesty vyžadují přihlášení; POST navíc hlavičku `X-Filmovna: 1`. Neschválené požadavky čekají na schválení v Seerru. Výpadky se zkoušejí znovu automaticky. Přijaté požadavky se evidují v SQLite, takže se po restartu ani po odebrání filmu z Uložených znovu nepřidávají. Nový samostatný požadavek na stejný film jej znovu uloží.
