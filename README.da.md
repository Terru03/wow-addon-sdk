# WoW AddOn SDK

[English](README.md) · **Dansk**

[![Licens: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**WoW AddOn SDK læser filerne i en AddOn til World of Warcraft og fortæller, hvad der er i dem, og hvor der er fejl.** Det sker uden at starte spillet og uden at køre AddOn'en.

Det er et sæt byggeklodser til programmører, skrevet i TypeScript. Det er ikke selv en AddOn, og du skal ikke installere det i spillet.

> **Status:** version 1.2.0. Funktionerne i otte pakker er stabile: de ændrer sig kun, som [API-politikken](docs/API-POLICY.md#rules-for-public-exports) tillader (på engelsk). `file-references`, `luals-globals` og `game-api-names` er stadig i beta og kan ændre sig. Den er ikke udgivet på npm, så du henter den fra GitHub.

**På denne side:** [Hvad er det?](#hvad-er-det) · [Er det noget for mig?](#er-det-noget-for-mig) · [Prøv det](#prøv-det-på-5-minutter) · [Tjek din egen AddOn](#tjek-din-egen-addon) · [Brug det i kode](#brug-det-i-din-egen-kode) · [Hvad det ikke gør](#hvad-det-ikke-gør) · [Problemer](#almindelige-problemer) · [Ordliste](#ordliste)

## Hvad er det?

En **AddOn** er en lille udvidelse, der ændrer, hvordan World of Warcraft ser ud eller virker. Den er en mappe med tekstfiler, hovedsageligt af tre slags:

| Fil | Hvad den bruges til | Eksempel |
| --- | --- | --- |
| `.toc` | Indholdsfortegnelsen: AddOn'ens navn, hvilken version af spillet den er lavet til, og hvilke filer der skal indlæses | `## Title: My AddOn` |
| `.lua` | Programkoden, skrevet i sproget Lua | `MyAddonDB = {}` |
| `.xml` | Beskrivelser af vinduer, knapper og andet på skærmen | `<Frame name="MyFrame"/>` |

Et enkelt glemt tegn i en af filerne kan få en del af en AddOn til at holde op med at virke. SDK'et finder den slags fejl ved at læse teksten.

**For eksempel** mangler tredje linje i denne `.toc`-fil et kolon efter `SavedVariables`:

```text
## Interface: 11509
## Title: My AddOn
## SavedVariables MyAddonDB
Core.lua
```

SDK'et melder problemet, og hvor det er. Meldingerne er på engelsk; denne siger, at der mangler et kolon efter feltet `SavedVariables`:

```text
MyAddon/MyAddon.toc:3 error TOC0001: Missing colon after TOC field SavedVariables
```

### Hvad gør det helt præcist?

Du giver SDK'et teksten fra en fil. Du får dette tilbage:

- **Indholdet som data.** For en `.toc`-fil er det blandt andet spilversionerne, de filer, der skal indlæses, og navnene på de gemte indstillinger.
- **De globale navne.** Det er navne i Lua-koden, som alle AddOns i spillet kan se. To AddOns, der bruger samme navn, kan ødelægge noget for hinanden.
- **En liste over problemer.** Hvert problem har en kode, for eksempel `TOC0001`, en kort besked og det præcise sted i filen.

De fleste af SDK'ets pakker læser kun den tekst, du giver dem. Én valgfri pakke, `file-references`, kigger i en mappe, du selv vælger. Ingen af dem ændrer dine filer, kører AddOn'ens kode eller har forbindelse til spillet.

## Er det noget for mig?

| Du vil… | Passer det? |
| --- | --- |
| Spille med AddOns | Nej. Her er ikke noget, du kan installere i spillet. |
| Skrive en AddOn og få hjælp, mens du skriver | Prøv VS Code-udvidelsen [Zilvereyes WoW TOC](https://github.com/Zilvereyes/vscode-wow-addon-toc), som bruger dette SDK. |
| Tjekke filerne i en AddOn fra kommandolinjen | Ja. Se [Tjek din egen AddOn](#tjek-din-egen-addon). |
| Bygge en udvidelse til et redigeringsprogram, et kontrolprogram eller et andet værktøj til AddOns | Ja. Det er det, SDK'et er lavet til. |

## Prøv det på 5 minutter

Du behøver ikke have World of Warcraft for at prøve det.

**1. Installer Node.js.** Node.js er det program, der kører SDK'et. Hent version 22 eller nyere fra [nodejs.org](https://nodejs.org/). Værktøjet `npm`, som bruges nedenfor, følger med.

**2. Hent SDK'et.** Vælg **Code → Download ZIP** på [GitHub-siden](https://github.com/Zilvereyes/wow-addon-sdk), og pak filen ud. Bruger du Git, kan du køre dette i stedet:

```powershell
git clone https://github.com/Zilvereyes/wow-addon-sdk.git
```

**3. Åbn en terminal i mappen.** En terminal er et vindue, hvor du skriver kommandoer. I Windows 11 højreklikker du inde i den mappe, der indeholder `package.json`, og vælger **Åbn i Terminal**.

**4. Gør SDK'et klar.** Kør de to kommandoer én ad gangen. Den første henter de dele, SDK'et har brug for. Den anden bygger det.

```powershell
npm ci --ignore-scripts --no-audit --no-fund
```

```powershell
npm run build
```

**5. Læs eksemplet på en AddOn:**

```powershell
node examples/inspect-toc.mjs examples/ZilverUI/ZilverUI_Mainline.toc
```

Resultatet begynder sådan:

```json
{
  "name": "ZilverUI",
  "client": "retail",
  "family": "mainline",
  "interfaceVersions": [
    "120100",
    "120105"
  ],
```

Det betyder, at AddOn'en hedder ZilverUI og er lavet til spillets nuværende hovedversion, kaldet Retail. Længere nede viser `files`, hvilke filer den indlæser, og `"diagnostics": []` til sidst betyder, at der ikke blev fundet problemer.

## Tjek din egen AddOn

Følg først trin 1–4 ovenfor. Skift stierne i eksemplerne ud med dine egne, og behold anførselstegnene, for stien indeholder som regel mellemrum.

### Én `.toc`-fil

```powershell
node examples/inspect-toc.mjs "C:\Program Files (x86)\World of Warcraft\_classic_era_\Interface\AddOns\MyAddon\MyAddon.toc"
```

Se på `diagnostics` til sidst i resultatet. Er den tom, blev der ikke fundet problemer. Ellers har hvert problem en besked (`message`) og en placering. **Placeringer tælles fra 0**, så `"line": 2` er tredje linje i filen.

### En hel AddOns-mappe

```powershell
node scripts/inspect-addon-corpus.mjs "C:\Program Files (x86)\World of Warcraft\_classic_era_\Interface\AddOns" --lua-analysis --xml-analysis --include-large-files --list-problems
```

Kommandoen finder alle `.toc`-, `.lua`- og `.xml`-filer i mappen og ændrer ingenting. En stor mappe kan tage et par minutter.

`--include-large-files` tjekker også store filer og Lua-filer, der er gemt i et ældre tekstformat end UTF-8. De største filer kan bruge op til cirka 2 GB hukommelse. Uden indstillingen bruger kontrollen mindre hukommelse, men springer de filer over. Filer over 32 MiB bliver stadig sprunget over.

Se på `problems` til sidst i resultatet. Her står de filer, der har fejl, og de filer, der ikke kunne tjekkes helt:

```text
MyAddon/Core.lua:2 error LUA0002: Invalid syntax under the Lua 5.1 profile.
MyAddon/BigData.lua not fully checked: oversized-lua
```

Tallet efter filnavnet er linjen, som her **tælles fra 1**. `LUA0003` betyder, at en fil er for stor eller indviklet til kontrollen, ikke at der er en fejl i den. Advarsler bliver kun talt, ikke vist på listen.

Resten af resultatet er samlede tal:

| I resultatet | Betydning |
| --- | --- |
| `files` | Hvor mange filer af hver slags der blev fundet |
| `parsed` | Hvor mange af dem der blev tjekket, også filer med fejl |
| `diagnosticsByCode` | Hvor mange gange hver problemkode forekom; der er en liste for hver filtype |
| `status` | `passed`: alt blev tjekket, og der blev ikke fundet fejl. `incomplete`: noget kunne ikke tjekkes helt. `failed`: der blev fundet fejl. |
| `failures` | Hvorfor status ikke er `passed` |
| `omittedProblems` | Hvor mange problemer der ikke er med på listen, som stopper ved 1.000 |

`incomplete` og `failed` betyder ikke, at SDK'et er i stykker. De er almindelige for en stor mappe, fordi udgivne AddOns kan indeholde fejl, meget store filer eller kode, som ikke kan forstås helt uden at køre den. Se [test af lokale AddOns](docs/LOCAL-CORPUS-TESTING.md) (på engelsk) for alle muligheder.

Listen viser, hvilke AddOns du har. Udelad `--list-problems`, hvis du vil dele resultatet uden filnavne.

## Brug det i din egen kode

Denne del er til dig, der kan lidt JavaScript. Det er lettest at eksperimentere inde i SDK'ets mappe. Følg først trin 1–4 ovenfor, så SDK'et er bygget; eksemplerne herunder virker ikke før.

Lav en fil med navnet `my-first-check.mjs` ved siden af `package.json`:

```javascript
import { parseToc } from '@wow-addon/toc-parser';
import { analyzeLua } from '@wow-addon/lua-analysis';
import { parseXml } from '@wow-addon/xml-parser';

// Hver tekst herunder indeholder én fejl.
const tocText = '## Interface: 11509\n## Title: My AddOn\n## SavedVariables MyAddonDB\nCore.lua\n';
const luaText = 'MyAddonDB = {}\nlocal x = = 5\n';
const xmlText = '<Ui><Frame name="MyFrame"></Ui>';

// Den anden værdi er det filnavn, der vises i beskeder. Ingen fil bliver åbnet.
const toc = parseToc(tocText, 'MyAddon/MyAddon.toc');
const lua = analyzeLua(luaText, 'MyAddon/Core.lua', { addonId: 'MyAddon' });
const xml = parseXml(xmlText, 'MyAddon/Frame.xml');

console.log('Filer, der skal indlæses:', toc.metadata.files);

for (const problem of [...toc.diagnostics, ...lua.diagnostics, ...xml.diagnostics]) {
  const line = problem.source.range.start.line + 1; // Linjer tælles fra 0.
  console.log(`${problem.source.file}:${line} ${problem.severity} ${problem.code}: ${problem.message}`);
}
```

Kør den:

```powershell
node my-first-check.mjs
```

Den skriver:

```text
Filer, der skal indlæses: [ 'Core.lua' ]
MyAddon/MyAddon.toc:3 error TOC0001: Missing colon after TOC field SavedVariables
MyAddon/Core.lua:2 error LUA0002: Invalid syntax under the Lua 5.1 profile.
MyAddon/Frame.xml:1 error XML0002: Invalid XML syntax or namespace constraints.
```

De tre fejl er et manglende kolon, et lighedstegn for meget og et `<Frame>`, der aldrig bliver lukket. Alle koder er forklaret i [oversigten over problemkoder](docs/DIAGNOSTIC-CODES.md) (på engelsk).

### Find manglende filer

`checkFileReferences` kigger i en mappe og fortæller, hvilke af de nævnte filer der mangler, ikke kan åbnes eller er skrevet med andre store og små bogstaver. Windows er ligeglad med den forskel, men det er andre systemer ikke altid.

Pakken er stadig i beta, så dens funktioner kan ændre sig i en mindre version.

```javascript
import { readFile } from 'node:fs/promises';
import { parseToc } from '@wow-addon/toc-parser';
import { checkFileReferences } from '@wow-addon/file-references';

const folder = 'examples/ZilverUI';
const toc = parseToc(await readFile(`${folder}/ZilverUI_Mainline.toc`, 'utf8'), 'ZilverUI_Mainline.toc');

// '' betyder selve AddOn-mappen. Stier i en .toc-fil begynder der.
const references = toc.metadata.fileEntries.map(({ path, source }) => ({ path, source, directories: [''] }));
const { diagnostics } = await checkFileReferences(folder, references);

for (const problem of diagnostics) {
  const line = problem.source.range.start.line + 1;
  console.log(`${problem.source.file}:${line} ${problem.severity} ${problem.code}: ${problem.message}`);
}
```

AddOn'en i eksemplet indeholder kun sin `.toc`-fil, så kontrollen skriver:

```text
ZilverUI_Mainline.toc:11 error FILE0001: File not found: Core.lua
ZilverUI_Mainline.toc:12 error FILE0001: File not found: Modules\Chat.lua
ZilverUI_Mainline.toc:13 warning FILE0004: File not checked (variable): [Family]\Core_Family.lua
ZilverUI_Mainline.toc:14 warning FILE0004: File not checked (variable): Localization\[TextLocale].lua
```

De to første filer mangler. De to sidste stier er ikke tjekket, fordi de indeholder en variabel i kantede parenteser, som spillet udskifter. Udfyld den selv før kontrollen, for svaret afhænger af spilversion og sprog.

For en fil, der er nævnt i en XML-fil, angiver du de mapper, der skal prøves, i rækkefølge, for eksempel `['Ui', '']` for `Ui/View.xml`. Det er [den rækkefølge, vi har set i Classic Era](docs/TOC-SELECTION-CLIENT-PROBE.md) (på engelsk).

### Hjælp Lua Language Server med at kende dine navne

[Lua Language Server](https://luals.github.io/) giver hjælp og advarsler, mens du skriver Lua, for eksempel i VS Code. Den læser din Lua-kode, men ikke dine `.toc`- og `.xml`-filer og ikke AddOns uden for din mappe. Derfor melder den nogle navne som `undefined global` (ukendt globalt navn), selv om de findes:

- SavedVariables, som din kode kun læser
- frames, der er navngivet i XML
- navne fra andre AddOns, for eksempel dem, din AddOn afhænger af

`createLuaLsGlobals` laver en lille fil, der nævner disse navne. Eksempelscriptet læser de AddOns, du angiver, og skriver filen ud:

```powershell
node examples/luals-globals/create.mjs examples/luals-globals/MyAddon examples/luals-globals/OtherAddon
```

Resultatet begynder sådan:

```lua
---@meta
-- Generated by @wow-addon/luals-globals. Do not edit.

-- saved-variable, MyAddon/MyAddon.toc:4
---@type any
MyAddonDB = nil

-- frame, MyAddon/Frame.xml:2
---@type any
MyAddonFrame = nil
```

Til din egen AddOn angiver du først din AddOn og derefter de AddOns, den afhænger af. `--out` og filnavnet kommer til sidst og gemmer filen. Gem den et vilkårligt sted i din AddOns mappe; Lua Language Server finder den uden ændringer i dine indstillinger.

For en mappe læser scriptet `MyAddon.toc` eller ellers den eneste TOC med et klient-suffiks, fx `MyAddon_Mainline.toc`. Har mappen flere, angiver du `.toc`-filen i stedet for mappen, fx `"C:\Path\To\MyAddon\MyAddon_Vanilla.toc"`.

```powershell
node examples/luals-globals/create.mjs "C:\Path\To\MyAddon" "C:\Path\To\OtherAddon" --out "C:\Path\To\MyAddon\Generated\AddOnGlobals.lua"
```

Scriptet læser kun de filer, der står i hver `.toc`-fil. En fil på listen, der ikke kan læses, fx fordi den mangler, springes over og nævnes. Navne, der kun gælder for nogle spilversioner, bliver udeladt. Frame-navne, der begynder med `$parent`, regnes ud efter de regler, spillet bruger. Skabeloner sendes videre i indlæsningsrækkefølge, med hver AddOns afhængigheder først. Pakken er også stadig i beta.

### Navne, som spillet selv har

SDK'et har ingen liste over spillets egne funktioner, fx `CreateFrame`. Ingen af de lister, vi fandt, må kopieres frit. I stedet kan du samle navnene fra dit eget spil:

1. Kopiér mappen `examples/game-api-names/SDKGameApiDump` ind i spillets mappe `Interface/AddOns`. Luk spillet først.
2. Start spillet, så kun denne AddOn er slået til, og log ind. Log så ud, eller skriv `/reload`.
3. Lav den gemte fil om til JSON:

```powershell
node examples/game-api-names/convert.mjs "C:\Path\To\WTF\Account\MyAccount\SavedVariables\SDKGameApiDump.lua" --out game-api.json
```

`readGameApiNames` læser JSON-filen igen, og `toGameApiDeclarations` giver navnene til den globale registry med typen `game-api`. Hvert navn husker, hvilken spilversion og hvilket build det kom fra. Filen beskriver kun det build, så saml den igen efter en patch. Behold filen for dig selv. Læs mere i [eksemplets vejledning](examples/game-api-names/README.md) (på engelsk). Pakken er også stadig i beta.

### Installér det i dit eget projekt

Pakkerne er ikke på npm, så du installerer dem fra filer:

1. Åbn [udgivelsen v1.2.0](https://github.com/Zilvereyes/wow-addon-sdk/releases/tag/v1.2.0), og hent alle elleve `.tgz`-filer.
2. Læg dem i en mappe med navnet `sdk-packages` i dit projekt, ved siden af din `package.json`. Behold mappen, for npm bruger filerne igen senere.
3. Åbn en terminal i dit projekt, og installér dem alle på én gang. De har brug for hinanden, så én fil alene virker ikke.

I PowerShell:

```powershell
npm install (Get-ChildItem sdk-packages/*.tgz).FullName
```

På macOS eller Linux:

```bash
npm install ./sdk-packages/*.tgz
```

Har du brugt en tidligere version, så læs [hvad der er ændret fra 0.8 til 1.0](docs/MIGRATION-v0.8-to-v1.0.md) (på engelsk). Kommer du fra 0.7 eller tidligere, så læs først [hvad der er ændret fra 0.7 til 0.8](docs/MIGRATION-v0.7-to-v0.8.md).

### Pakkerne

SDK'et er delt op i elleve pakker, så et værktøj kan nøjes med det, det har brug for. `file-references`, `luals-globals` og `game-api-names` er stadig i beta.

| Pakke | Hvad den gør | Vigtigste funktioner |
| --- | --- | --- |
| `@wow-addon/toc-parser` | Læser `.toc`-filer | `parseToc` |
| `@wow-addon/lua-analysis` | Tjekker Lua 5.1-kode og finder globale navne | `analyzeLua` |
| `@wow-addon/xml-parser` | Læser XML-filer | `parseXml` |
| `@wow-addon/xml-analysis` | Finder frames, filhenvisninger og indlejret Lua-kode i XML | `analyzeXml`, `mapXmlValueRanges` |
| `@wow-addon/file-references` | Finder manglende filer og forkerte store og små bogstaver i stier | `checkFileReferences` |
| `@wow-addon/luals-globals` | Skriver AddOns' globale navne i en fil til Lua Language Server | `createLuaLsGlobals` |
| `@wow-addon/game-api-names` | Læser de navne, spillet selv har, samlet fra dit eget spil | `parseGameApiDump`, `readGameApiNames`, `toGameApiDeclarations` |
| `@wow-addon/global-registry` | Samler globale navne og finder konflikter | `buildGlobalRegistry`, `listGlobals` |
| `@wow-addon/toc-metadata-adapter` | Gør gemte indstillinger fra `.toc`-filer til globale navne og finder ud af, hvilke der gælder for en spilversion, ud fra regler, du selv angiver | `toGlobalDeclarations`, `buildTocGlobalRegistry`, `selectTocVariant`, `evaluateGlobalConditions`, `resolveGlobalRegistry` |
| `@wow-addon/addon-metadata` | Fælles datatyper, der beskriver en AddOn | Mest typer |
| `@wow-addon/diagnostics` | Fælles datatyper for problemer og placeringer | Kun typer |

Ingen af dem er bundet til et bestemt redigeringsprogram. Placeringer er UTF-16-positioner, der tælles fra 0, og slutpositionen er ikke med i området. Det svarer til den måde, JavaScript-tekster og VS Code tæller på.

## Hvad det ikke gør

- **Det beviser ikke, at en AddOn virker i spillet.** Det finder fejl i, hvordan filerne er skrevet, ikke fejl i det, koden gør.
- **Det retter eller ændrer ikke dine filer.**
- **Det kender ikke alle spillets regler.** Når svaret afhænger af spilversionen, angiver du selv reglerne. Hvis SDK'et ikke kan vide noget, melder det, at det er ukendt, i stedet for at gætte.
- **Pakkerne læser ikke filer fra disken og følger ikke henvisninger mellem dem.** Det gør dit eget værktøj. `file-references` tjekker kun, at de filer, du nævner, findes og kan åbnes. I dette projekt ligger der testscripts, som gør det for hele AddOns-mapper.
- **Det fortolker ikke alt i XML.** Det regner frame-navne med `$parent` ud og de frames, som skabeloner laver, men ikke Blizzards egne skabeloner og ikke navne, der afhænger af tilfælde, som [testen i spillet](docs/PARENT-NAMES-CLIENT-PROBE.md) ikke dækkede.
- **Det indeholder ikke Blizzards kode, billeder eller andre spilfiler.**

## Almindelige problemer

| Det ser du | Det gør du |
| --- | --- |
| `node` eller `npm` bliver ikke genkendt | Installer Node.js, luk terminalen, og åbn en ny. |
| PowerShell skriver, at kørsel af scripts er slået fra | Skriv `npm.cmd` i stedet for `npm`. |
| `npm` kan ikke finde `package.json` | Terminalen står i den forkerte mappe. Åbn den i den mappe, der indeholder `package.json`. |
| `Cannot find package` eller `Cannot find module` | Kør begge kommandoer i trin 4 igen. |
| `unreadable-root` | Stien til AddOns-mappen er forkert. Ret den, og behold anførselstegnene. |

Sidder du stadig fast? [Opret en sag på GitHub](https://github.com/Zilvereyes/wow-addon-sdk/issues) med den kommando, du kørte, og den besked, du fik. Fjern først private oplysninger, for eksempel dit brugernavn i stier.

## Ordliste

| Ord | Betydning |
| --- | --- |
| SDK | Software development kit: færdige dele, som programmører bruger til at bygge deres egne værktøjer |
| Pakke (*package*) | En af de dele |
| Parse | At læse tekst og lave den om til data, som et program kan bruge |
| Diagnostic | Et problem fundet i en fil, med kode, besked og placering |
| Globalt navn | Et navn i Lua, som alle AddOns i spillet kan se |
| Gemt indstilling (*saved variable*) | En værdi, som spillet gemmer for en AddOn, fra du logger ud, til du spiller igen |
| Frame | Et vindue, en knap eller et andet element på spillets skærm |
| Corpus | En stor samling rigtige filer, der bruges til test; her en mappe med AddOns |

## Vil du bidrage?

Kør disse kommandoer, før du åbner en pull request (et forslag til en ændring):

```powershell
npm run check:all
```

```powershell
npm run api:extractor
```

```powershell
npm run check:packages
```

`check:all` bygger projektet, kører testene og kontrollerer arkitektur, afhængigheder og offentligt API. GitHub kører de samme kontroller med Node.js 22 og 24 på Ubuntu og Windows.

Resten af dokumentationen er på engelsk:

| Læs mere | Om |
| --- | --- |
| [Contributing](CONTRIBUTING.md) | Regler for ændringer |
| [Architecture](docs/ARCHITECTURE.md) | Hvordan pakkerne må afhænge af hinanden |
| [API policy](docs/API-POLICY.md) | Hvornår en ændring kræver en ny version |
| [Changelog](CHANGELOG.md) | Hvad der er ændret |
| [Version history and roadmap](docs/VERSION-HISTORY.md) | Hvad hver version tilføjede, med links til design og opgraderingsvejledninger |
| [Editor integration](docs/EDITOR-CONSUMERS.md) | Hvordan VS Code-udvidelsen bruger SDK'et |
| [Test on installed AddOns](docs/STAGE-7-ACCEPTANCE.md) | Resultater fra en rigtig Classic Era-installation med kendte afvigelser |

## Licens

Kildekoden er gratis at bruge under [MIT-licensen](LICENSE). Se også [licenser og materiale fra andre](docs/LICENSING-AND-THIRD-PARTY.md) (på engelsk). `package.json` i projektets hovedmappe er markeret med `"private": true`, kun for at hele projektet ikke ved en fejl bliver udgivet på npm.

*World of Warcraft* og tilhørende navne er varemærker tilhørende Blizzard Entertainment. Dette er et uafhængigt fællesskabsprojekt, som ikke er tilknyttet, godkendt eller sponsoreret af Blizzard Entertainment.
