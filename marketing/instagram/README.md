# Instagram-pipeline Ons Verhaaltje

Eén contentbestand per week, één commando, en je hebt alle beelden, Reels,
captions en notities om te plaatsen. Alles staat los van de app: niets in
deze map wordt meegenomen in `next build` of de Vercel-deploy.

## Eenmalig

```powershell
cd marketing/instagram
npm install
```

Nodig:

- **Node 20 of nieuwer.**
- **Microsoft Edge.** De pipeline gebruikt de Edge die op Windows al staat, zodat er geen browser gedownload hoeft te worden. Heb je geen Edge, zie [Andere computer](#andere-computer).
- **De fal.ai-sleutel** (`FAL_KEY`) in `.env` of `.env.local` in de root van de repo. Die staat er al voor de app. De pipeline leest hem daar en kopieert hem nergens heen. Alleen nodig als er nieuwe illustraties gemaakt moeten worden.

Draai het commando in je eigen terminal (PowerShell). In een afgeschermde omgeving kan Edge soms niet starten voor de video; PNG’s lukken dan wel.

## Elke week: nieuwe content maken

1. **Kopieer een week.** `content/week-2026-12-07.yaml` en `content/week-2026-12-14.yaml` zijn de echte weken 1 en 2 (Reel, carrousels, een nieuw personage). `content/voorbeeld.yaml` heeft van elk formaat één, ook Story en highlight-covers. Kopieer er een naar bijvoorbeeld `content/week-2026-12-21.yaml` en pas het aan. Het schema en de pijlers staan in `output/strategie.md`.
2. **Schrijf de posts.** Per post: `slug` (wordt de mapnaam), `soort`, `datum`, `hook`, `caption`, `alt`, en de slides of scènes. De velden staan hieronder.
3. **Nieuwe illustraties?** Beschrijf ze onder `illustraties:` met een personage en een Engelse scène. De build maakt ze bij fal.ai en zet ze in `output/illustraties/`. Een bestaand beeld wordt nooit opnieuw gemaakt.
4. **Bouwen:**
   ```powershell
   npm run build -- content/week-2026-12-14.yaml
   ```
5. **Nalopen.** Open `output/overzicht.html` in je browser: alle posts op datum, met beelden, video, caption en meldingen. Een `fout` los je op en bouw je opnieuw. Een `let op` is een advies.
6. **Plaatsen.** Elke post staat in `output/posts/<slug>/` met een `notities.md`: wanneer, welke bestanden, alt-tekst, geluid (Reels) en een checklist. De caption staat in `caption.txt`.

Handig tijdens het schrijven:

| Optie | Wat het doet |
|---|---|
| `--alleen <slug>` | Alleen deze post (of `slug1,slug2`) |
| `--geen-video` | Sla de Reels over: alleen PNG’s en teksten, klaar in seconden |
| `--geen-ai` | Maak geen nieuwe illustraties; ontbrekende krijgen een plaatshouder |

## Wat er gecontroleerd wordt

Bij elke build, en het staat in `notities.md` en het overzicht:

- **Tekst op beeld:** past de tekst? Te lange tekst wordt eerst kleiner gezet (tot 72%). Past het dan nog niet, dan is dat een fout. Meldingen: `overflow`, `afgekapt`, `klein` (onder 28 px), `verkleind`.
- **Veilige zone** bij Reels, Stories en Reel-covers (1080×1920): geen tekst in de bovenste 250 px, de onderste 384 px (20%) en de rechter 170 px, waar Instagram zijn knoppen en caption zet.
- **Reels:** 1080×1920, 30 fps, tussen 15 en 30 seconden, zonder geluidsspoor.
- **Caption:** een hook als eerste regel (bij meer dan ±125 tekens een `let op`; dat getal is een richtlijn, geen harde grens), hooguit 2.200 tekens, 3 tot 5 hashtags, de AI-regel, en een CTA met ‘gratis’.
- **Huisregels:** nooit ‘Zwarte Piet’ (alleen roetveegpiet), het gedrukte boek is nog niet te bestellen, niet presenteren als ‘nog een app’.
- **Spelling** met het Nederlandse woordenboek. Kent het een goed woord niet (namen, samenstellingen), zet het dan in `src/woordenlijst.txt`.

Bij een `fout` eindigt de build met exitcode 1, maar alle bestanden worden wel gemaakt.

## Soorten en velden

Alle soorten hebben: `slug`, `soort`, `titel`, `datum` (`2026-12-14`), `tijd` (`"20:30"`), `doel`, `pijler`, `thema` (`papier` of `nacht`). Posts met een caption hebben daarnaast `hook`, `caption`, `cta`, `hashtags` en `alt`. Wat onder `standaard:` staat, geldt voor elke post.

Optioneel per post:

| Veld | Wat het doet |
|---|---|
| `ai_regel` | Andere AI-regel in de caption, bijvoorbeeld als er alleen een AI-illustratie in zit en geen verhaal. Hij moet ‘AI’ blijven noemen. |
| `toelichting` | Komt als eigen kopje in `notities.md`: bronnen, keuzes, waar je op moet letten. |
| `storylink` | Zet ‘Deel de post in je Story met een linksticker naar …’ in de checklist, bijvoorbeeld `onsverhaaltje.nl/ig/noor`. |

| `soort` | Formaat | Bestanden |
|---|---|---|
| `post` | 1080×1350 | `01.png` |
| `carrousel` | 1080×1350, 5 tot 8 slides | `01.png` … `08.png` |
| `story` | 1080×1920 | `story-1.png` … (geen caption) |
| `highlight` | 1080×1920 | `highlight-<icoon>.png` (geen caption) |
| `reel` | 1080×1920 video | `reel.mp4`, `cover.png`, `frames/` |

**Slides** (`slides:` bij post, carrousel, story en highlight). Elke slide heeft een `soort`:

| Slide | Velden |
|---|---|
| `omslag` | `bovenschrift`, `beeld`, `titel`, `ondertitel` |
| `pagina` | `beeld`, `tekst` (met gouden initiaal, zoals in de lezer), `label` |
| `tekst` | `nummer`, `bovenschrift`, `kop`, `tekst`, `beeld` (strook onderaan) |
| `lijst` | `bovenschrift`, `kop`, `punten` (lijst) |
| `citaat` | `tekst`, `onder` |
| `slot` | `kop`, `tekst`, `knop`, `url`, `klein` (logo komt er vanzelf op) |
| `afbeelding` | `beeld`, `kop`, `onderschrift` |
| `story` | `bovenschrift`, `kop`, `tekst`, `beeld`, `sticker` (gestippeld vak waar je in Instagram een sticker zet), `sticker_soort` |
| `highlight` | `icoon`: `maan`, `ster`, `boek`, `vraag`, `hart` of `pen` |

Extra per slide: `thema`, `alt`, `beeld_hoogte` (px), `beeld_focus` (bijv. `50% 30%`, welk deel van het beeld zichtbaar blijft).

**Opmaak in teksten:** `*cursief*` (goud in de nacht-stijl), `**vet**`, een nieuwe regel is een regelbreuk. Rechte aanhalingstekens worden vanzelf ‘typografisch’.

**Let op met dubbele punten.** Staat er in een tekst een dubbele punt met een spatie erna, zet de hele tekst dan tussen aanhalingstekens: `tekst: "Let op: zo dus."` Anders snapt YAML het niet (de build zegt dat dan ook).

**`beeld`** is een bestandsnaam uit `input/illustraties/` of `output/illustraties/`, of de naam van een illustratie onder `illustraties:`.

## Reels

```yaml
- slug: 2026-12-15-reel-kerst
  soort: reel
  naam: Noor                    # naam in de nagebouwde appschermen
  thema: nacht
  hook: …                       # eerste regel van de caption
  geluid: …                     # suggestie; de video zelf is stil
  reel:
    hook: Eén zin over vandaag. *Een heel verhaal* vanavond.   # staat er vanaf het eerste frame
    hook_seconden: 2.5
    scenes:
      - beeld: noor-winteravond        # illustratie met langzame zoom
        tekst: Ondertitel bij deze scène
        seconden: 4
        zoom: in                       # of: uit
        focus: 50% 40%
      - app: stap1                     # nagebouwd appscherm
        typ: Noor heeft vandaag sneeuw gezien.
        tekst: Jij vertelt wat er vandaag gebeurde.
        seconden: 5
  eind:
    kop: Een verhaal over *jouw* kind, voor vanavond.
    cta: Begin met vijf gratis verhalen
    link: Link in bio
    klein: Verhaal en illustraties gemaakt met AI
  cover:                               # cover.png (1080×1920)
    bovenschrift: …
    beeld: …
    titel: …
```

- `tekst` mag ook een lijst zijn; de regels komen dan na elkaar in beeld.
- Appschermen, nagebouwd uit de app-code (geen echte klantdata): `stap1` (‘Wat is er vandaag gebeurd?’ met typende tekst), `aanleiding` (tik op een feestdag, kies met `kies: Kerst`), `wachten` (het wachtscherm, met het label ‘versneld’), `lezen` (de lezer, met `beeld`, `lezen` en eventueel `titel`).
- De duur is de som van de scènes, de hook en de eindkaart, min 1/3 s overvloei per overgang. Houd hem tussen 15 en 30 seconden; de build rekent het voor.
- In `frames/` staan stilstaande beelden uit de video (eerste frame, hook, elke scène, eindkaart). Daarmee controleer je snel zonder de video af te spelen.

## Stijl en personages

`output/style.json` bevat de illustratiestijl, de personages en van elke gemaakte illustratie de prompt, seed en het model. Dezelfde prompt met dezelfde seed geeft hetzelfde beeld. De beginwaarden staan in `src/style-defaults.json` en worden bij de eerste build gekopieerd.

- Illustraties gaan via fal.ai FLUX.2 Pro (edit), dezelfde route als de app: het referentiebeeld van het personage plus de scène. Volgens de commentaar in `src/lib/ai/illustration-generator.ts` kost dat ~$0,07 per beeld.
- **Niet tevreden over een beeld?** Verwijder het bestand uit `output/illustraties/`, pas de `scene` aan of geef een andere `seed`, en bouw opnieuw.
- **Nieuw personage?** Laat eerst een referentieportret maken en beschrijf het personage onder `personages:` in het contentbestand. Zet het portret **bovenaan** onder `illustraties:`, zodat het er is voordat de scènes met dat personage gemaakt worden. Voorbeeld (Sem, uit `content/week-2026-12-14.yaml`):
  ```yaml
  personages:
    sem:
      beschrijving: Sem, a 3-year-old boy with … small round red glasses, wearing a dark green knitted sweater …
      referentie: sem-portret.jpg
      seed: 63308
  illustraties:
    sem-portret:
      model: fal-ai/flux-2-pro      # zelfde model als het portret in de app
      formaat: portrait_4_3
      scene: Character reference portrait of Sem, … full body, on a plain soft cream background
    sem-kerst-1:
      personage: sem
      scene: …
  ```
  Het personage wordt daarna in `output/style.json` bewaard. Alleen verzonnen kinderen, nooit foto’s van echte kinderen.
- **Andere kleren** (winterjas, pyjama): zet `kleding:` bij de illustratie, in het Engels. Gezicht, haar en huid blijven die van het referentiebeeld; alleen de kleren veranderen.
- **Een tweede vaste figuur** (opa, een huisdier) die op elke pagina hetzelfde moet blijven: geef die een eigen referentiebeeld met `bijfiguren:`. Alleen een beschrijving is niet genoeg; in het kerstverhaal van Sem was opa daarmee de ene keer kaal en de andere keer niet.
  ```yaml
  sem-kerst-4:
    personage: sem
    bijfiguren:
      - referentie: sem-opa.jpg     # in output/illustraties/ of input/illustraties/
        wie: the grandfather        # Engels, zoals in de scène
  ```
  Een uitsnede van een geslaagde illustratie werkt goed als referentie. Werkt alleen samen met een `personage` met referentiebeeld.
- Verder per illustratie: `seed` (vast getal, anders afgeleid van de naam), `formaat` (`landscape_4_3` standaard, of `portrait_4_3`, `square_hd`) en `model`.
- **Weigert fal.ai een beeld** met ‘content_policy_violation’, dan keurt de inhoudscontrole van fal de tekst van de scène af. Formuleer de scène eenvoudiger; bij kinderen in bed of in pyjama is die controle streng.
- Verander de algemene stijl liever niet als er al beelden zijn: oud en nieuw passen dan niet meer bij elkaar.

## Mappen

```
content/            contentbestanden (één per week)
input/illustraties/ bestaande illustraties en referentiebeelden
src/                de pipeline (build.mjs, sjablonen, Remotion)
output/             alles wat de build maakt (staat niet in git)
  posts/<slug>/     per post: PNG’s of video, caption.txt, notities.md
  illustraties/     door fal.ai gemaakte beelden
  style.json        stijl, personages, prompts en seeds
  overzicht.html    alles op één pagina
node_modules/.cache/ov-instagram/   tussenbestanden van de build (mag weg)
```

`output/` staat niet in git. Bewaar die map zelf (hij staat in OneDrive), vooral `output/illustraties/`: daar staan ook de referentiebeelden van nieuwe personages, zoals `sem-portret.jpg` en `sem-opa.jpg`.

## Andere computer

- Geen Edge: zet `BROWSER_CHANNEL=chrome` (voor de PNG’s) en `REMOTION_BROWSER=<pad naar chrome.exe>` (voor de video). Of gebruik `REMOTION_BROWSER=remotion`: dan downloadt Remotion één keer zijn eigen browser.
- `npm run studio` opent Remotion Studio om een Reel live te bekijken (met voorbeeldgegevens).

## Goed om te weten

- **Remotion-licentie:** gratis voor particulieren en voor bedrijven met hooguit 3 medewerkers (zie `node_modules/remotion/LICENSE.md`). Groeit het team daarboven, dan is een bedrijfslicentie nodig.
- **Lint:** `pnpm lint` in de root controleert deze map ook, en is schoon (4 december 2026). Daarom staan de tussenbestanden van de build in `node_modules/.cache/` en niet in `output/`: ESLint slaat `node_modules` over. `next build` draait in Next 16 geen linter, dus de deploy raakt deze map hoe dan ook niet.
- **Geen muziek in de video’s:** kies het geluid in Instagram zelf, uit de bibliotheek, zodat de rechten geregeld zijn.
