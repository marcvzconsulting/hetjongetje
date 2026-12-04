# Opdracht: Instagram-contentmachine voor Ons Verhaaltje

Je bent tegelijk Instagram-strateeg en creative developer. Bouw in deze map
(`marketing/instagram/`) een herbruikbare pipeline die organische Instagram-content
voor Ons Verhaaltje maakt: strategie, teksten én de beelden en video's zelf, klaar om
te posten.

Er is geen advertentiebudget; alles is organisch. Ik post zelf met de hand vanuit de
Instagram-app.

### Let op: deze map staat in de repo van de app zelf
- Werk alleen binnen `marketing/instagram/`. Verander niets aan de app-code buiten
  deze map.
- Je mag wel **lezen** in de rest van de repo, vooral `src/` (kleuren, lettertypes,
  Tailwind-config, teksten op de site), `public/` en `Logo/`, zodat de content
  precies in de huisstijl van de app past.
- Maak hier een eigen, losstaand Node-project (eigen `package.json`). Zorg dat het
  de build en de Vercel-deploy van de app niet raakt: check `pnpm-workspace.yaml`,
  `.gitignore` en `vercel.json`, en zet `output/` en `node_modules/` van deze map in
  `.gitignore` (video's en PNG's horen niet in git).

---

## Product

Ons Verhaaltje (onsverhaaltje.nl) maakt gepersonaliseerde verhaaltjes voor het
slapengaan voor kinderen van 2 tot 10 jaar, in drie groepen (2–4, 5–7 en 8–10); de taal groeit mee. Ouders maken één keer een profiel aan
(naam, knuffel, gezin, huisdieren, vertrouwde plekken), typen in een zin wat er die dag
gebeurde, en krijgen binnen ±3 minuten een geïllustreerd verhaal om voor te lezen. De
taal past zich aan de leeftijd van het kind aan. Een gedrukt boek komt in 2027; bestellen kan nog niet, dus presenteer het
niet als iets wat nu kan.

- **Prijzen:** los €1,95 | 5 voor €8,50 | 10 voor €15,50 | 25 voor €34,50 |
  abonnement vanaf €5,95/mnd, maandelijks opzegbaar
- **Instap en belangrijkste CTA:** "Begin met vijf gratis verhalen" (link in bio)
- **Privacy:** data in de EU, geüploade foto's worden verwijderd zodra het personage
  klaar is, geen tracking of advertenties
- **Tone of voice:** warm, intiem, geruststellend, spreekt ouders aan met
  "je/jullie", korte ritmische zinnen, het product is een rustig avondritueel
- **Huisstijl:** haal kleuren, lettertypes en logo uit de repo (`src/`, `public/`,
  `Logo/`). Kijk alleen naar onsverhaaltje.nl als je het daar niet vindt.

---

## Input (in `input/`)

- `input/insights.md`: mijn huidige Instagram-cijfers, bio en recente posts
- `input/screenrecordings/`: is leeg, ik heb geen schermopnames. Maak ze zelf:
  neem met Playwright video op van de app in mobiel formaat (verhaal maken →
  verhaal klaar), bij voorkeur lokaal (`pnpm dev` in de root van de repo) met een
  testaccount en een fictief voorbeeldkind. Gebruik nooit echte klantdata.
  Lukt dat niet, bouw de schermen dan na als animatie in Remotion.
- `input/illustraties/`: bestaande illustraties uit verhaaltjes
- `input/brand/`: extra brand-materiaal (optioneel)
- In de root van de repo staat `Instagram.zip` met eerder Instagram-materiaal.
  Kijk wat daarvan bruikbaar is.
- De fal.ai-sleutel (Flux) staat in de `.env`-bestanden in de root van de repo.
  Lees hem daar uit; kopieer hem niet naar andere bestanden, zet hem nooit in je
  output en commit hem nooit.

Ontbreekt er iets, ga dan door met wat er is en noteer wat je mist in
`output/TODO.md`.

---

## Eerste bevindingen over het huidige account (4 dec 2026)

Gebruik dit als startpunt; de cijfers staan in `input/insights.md`.
- Account is live sinds 5 november 2026 (teaser 29 oktober): 28 volgers, 12 posts.
- Sterk: professionele, consistente visuals (donkerblauw met sterren voor
  Sinterklaas, crème kaarten met serif-letter) en warme captions die eerlijk
  vermelden dat verhaal en illustraties met AI zijn gemaakt.
- **Opgeslagen en gedeeld staan bij álle posts op 0.** Dat is het grootste probleem:
  zonder saves en shares laat Instagram de posts niet aan nieuwe mensen zien.
- Reels bereiken vooral niet-volgers, maar de gemiddelde kijkduur is 0–1 seconde:
  de hook werkt niet. Reel-covers zijn alleen tekst op donkerblauw.
- De beste post verreweg: het hele voorbeeldverhaal van Willem (1 nov), 728
  weergaven, 20 profielbezoeken, 4 linkklikken, 2 volgers. Een compleet verhaal
  om voor te lezen werkt dus beter dan uitleg over het product.
- Het verhaal over 'het jongetje' (de vader die elke avond vertelde) staat alleen
  in de lanceringspost, maar is een sterk, persoonlijk merkverhaal.
- Na de lancering is het bereik gedaald; de recente Sinterklaas-posts halen 38–50
  weergaven, bijna alleen eigen volgers.
- Link in bio verwijst naar een Sinterklaas-actie die na 5 december verloopt, en
  de bio noemt "5 gratis verhalen" niet.
- Controleer teksten in beelden op typefouten voordat iets online gaat.

## Fase 1: strategie → `output/strategie.md`

1. **Diagnose** op basis van `insights.md`: waar lekt de trechter
   (bereik → profielbezoek → klik op de link in de bio → aanmelding → betalende klant)?
   Wees eerlijk en onderbouw het met de cijfers.
2. **Profiel:** 3 varianten voor de bio + advies voor de link in de bio en de
   Highlights.
3. **Contentpijlers:** 3–4 vaste pijlers, met per pijler het beste format (Reel,
   carrousel, losse post, Story) en waarom.
4. **Postingschema voor 4 weken:** 3 posts per week, waarvan minimaal 1 Reel,
   inclusief Kerst en oud & nieuw (het boek komt pas in 2027: hooguit "binnenkort").
5. **Meten:** de 3 cijfers in Instagram Insights die ik wekelijks moet bijhouden.

---

## Fase 2: de pipeline bouwen

**Posts en carrousels**: HTML/CSS-templates in de huisstijl, met Playwright
gerenderd naar PNG:
- losse post: 1080×1350
- carrousel: 5–8 slides, 1080×1350
- Reel-cover en Stories: 1080×1920

**Reels**: met Remotion (heeft de voorkeur) of ffmpeg, 1080×1920, 15–30 sec, 30 fps:
- hook in tekst in de eerste 2 seconden
- langzaam in- en uitzoomen over illustraties en/of fragmenten uit de schermopnames
- ondertiteling/tekst in beeld (de meeste mensen kijken zonder geluid)
- eindscherm met CTA
- belangrijke tekst binnen de veilige zone van Instagram: niet in de onderste ~20%
  en niet aan de rechterkant (daar staan de knoppen)
- **GEEN muziek erin zetten**: ik kies zelf een trending geluid in de app

**Illustraties**: via fal.ai Flux in één vaste stijl, met vaste seeds zodat de
personages er in alle posts hetzelfde uitzien. Bewaar de prompts en seeds in
`output/style.json`.

**Eén commando** om alles uit een contentbestand te genereren, bijvoorbeeld:
```
npm run build -- content/week1.yaml
```

---

## Fase 3: content voor week 1 en 2

Maak de eerste 6 posts helemaal af, met per post een eigen map in `output/posts/`
met daarin:
- de beelden (PNG's) of de video (MP4)
- `caption.txt`: hook als eerste regel, caption, CTA, 3–5 Nederlandse hashtags
- `notities.md`: geplande datum en tijd, doel van de post, voorstel voor het soort
  geluid (bij Reels) en de alt-tekst

---

## Randvoorwaarden

- Natuurlijk Nederlands, geen vertaald Engels
- Geen echte kinderen of herkenbare foto's van kinderen; alleen geïllustreerde,
  fictieve personages
- Geen angst- of schuldmarketing ("je bent een slechte ouder als…")
- Schermtijd ligt gevoelig: positioneer het als voorlezen en samen zijn, niet als
  "nog een app"
- Gebruik geen beschermde personages, merken of muziek
- Beloof niets wat het product niet waarmaakt
- Vermeld in elke caption dat verhaal en illustraties met AI zijn gemaakt, zoals in
  de huidige posts
- Haalbaar voor één persoon met ±3 uur per week: daarna moet ik nieuwe content
  kunnen maken door alleen een nieuw contentbestand te vullen
- Ik wil zelf niet in beeld: alle content is faceless (illustraties, tekst in
  beeld, schermopnames van de app)

---

## Werkwijze

1. Lees eerst deze brief en de map `input/`, en stel maximaal 3 vragen als er
   informatie ontbreekt die je echt nodig hebt.
2. Maak een plan en **wacht op mijn akkoord** voordat je fase 2 bouwt.
3. Open na het renderen zelf een paar PNG's en frames uit de video's en controleer
   of de tekst leesbaar is, nergens wordt afgekapt en binnen de veilige zone valt.
4. Sluit af met een korte `README.md` in deze map: hoe maak ik volgende week nieuwe content?
