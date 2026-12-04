// HTML/CSS-sjablonen in de huisstijl. Elke slide wordt een losse HTML-pagina
// die render-png.mjs met Playwright naar PNG omzet.
//
// Formaten
//   feed  1080×1350  losse post en carrousel
//   tall  1080×1920  Story, Reel-cover en Highlight-cover
//
// Opmaak in teksten: *cursief*, **vet**, een nieuwe regel = regelbreuk.
import path from "node:path";
import { COLORS as C, FONTS, FONT_CSS, LOGO_PNG, SITE } from "./brand.mjs";
import { NODE_MODULES, fileUrl } from "./paths.mjs";

export const SIZES = { feed: { w: 1080, h: 1350 }, tall: { w: 1080, h: 1920 } };

// Veilige zone voor 1080×1920 (Reels en Stories): niets belangrijks in de
// onderste 20% (knoppen, caption, antwoordbalk), niet rechts (like/deel-knoppen)
// en niet helemaal bovenin (profielnaam, voortgangsbalk).
export const SAFE_TALL = { top: 250, bottom: 1920 - 384, left: 72, right: 1080 - 170 };
// Feed: alleen een marge, zodat niets tegen de rand plakt.
export const SAFE_FEED = { top: 48, bottom: 1350 - 40, left: 56, right: 1080 - 56 };

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Rechte aanhalingstekens worden typografische (’s avonds, ‘zo’, “zo”). */
export const smartQuotes = (s) =>
  String(s ?? "")
    .replace(/(^|[\s(])'(s|t|k|n)\b/g, "$1’$2")
    .replace(/(^|[\s(\[—–-])'/g, "$1‘")
    .replace(/'/g, "’")
    .replace(/(^|[\s(\[—–-])"/g, "$1“")
    .replace(/"/g, "”");

/** *cursief*, **vet** en regelbreuken. */
export const rich = (s) =>
  esc(smartQuotes(String(s ?? "").trim()))
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\*(.+?)\*/g, "<i>$1</i>")
    .replace(/\n/g, "<br>");

const img = (p) => (p ? fileUrl(p) : "");

// ── Kleine vormen ────────────────────────────────────────────────
const STAR = (size = 26, color = C.star) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" d="M12 0c.6 7 5 11.4 12 12-7 .6-11.4 5-12 12-.6-7-5-11.4-12-12 7-.6 11.4-5 12-12z"/></svg>`;
const MOON = (size = 46, color = C.star) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" d="M15.5 2a9.5 9.5 0 1 0 6.3 16.6A8 8 0 0 1 15.5 2z"/></svg>`;
const ARROW = (color) =>
  `<svg width="46" height="20" viewBox="0 0 44 20" aria-hidden="true"><path d="M0 10h40M31 1l9 9-9 9" fill="none" stroke="${color}" stroke-width="2.4"/></svg>`;

const ICONS = {
  maan: (c) => MOON(420, c),
  ster: (c) => STAR(420, c),
  boek: (c) =>
    `<svg width="440" height="440" viewBox="0 0 48 48" fill="none" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"><path d="M24 12c-5-3.5-11-4-17-3v27c6-1 12-.5 17 3 5-3.5 11-4 17-3V9c-6-1-12-.5-17 3z"/><path d="M24 12v27"/></svg>`,
  vraag: (c) =>
    `<svg width="420" height="420" viewBox="0 0 48 48" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"><circle cx="24" cy="24" r="19"/><path d="M18.5 18.5a5.5 5.5 0 1 1 7.6 5.1c-1.4.6-2.1 1.5-2.1 3v1.4"/><circle cx="24" cy="34" r="1.3" fill="${c}"/></svg>`,
  hart: (c) =>
    `<svg width="420" height="420" viewBox="0 0 48 48" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"><path d="M24 40S7 30 7 18a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 12-17 22-17 22z"/></svg>`,
  pen: (c) =>
    `<svg width="420" height="420" viewBox="0 0 48 48" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"><path d="M10 38l4-12L33 7l8 8-19 19z"/><path d="M28 12l8 8M10 38l12-4"/></svg>`,
};

/** Vaste sterrenhemel (zelfde seed = zelfde sterren), zoals StarField in de app. */
function starField(w, h, count, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const size = 8 + rnd() * 22;
    const o = 0.35 + rnd() * 0.55;
    out += `<div style="position:absolute;left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;opacity:${o.toFixed(2)}">${STAR(size, i % 3 ? C.goldSoft : C.star)}</div>`;
  }
  return `<div class="stars">${out}</div>`;
}

// ── CSS ──────────────────────────────────────────────────────────
function css(w, h) {
  return `
:root{
  --paper:${C.paper};--paper-deep:${C.paperDeep};--paper-shade:${C.paperShade};
  --ink:${C.ink};--ink-soft:${C.inkSoft};--ink-mute:${C.inkMute};
  --night:${C.night};--night-soft:${C.nightSoft};--night-mute:${C.nightMute};
  --gold:${C.gold};--gold-soft:${C.goldSoft};--gold-deep:${C.goldDeep};
  --purple:${C.purple};--star:${C.star};
  --display:${FONTS.display};--body:${FONTS.body};--ui:${FONTS.ui};
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden}
body{position:relative;font-family:var(--body);-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
body.papier{background:var(--paper);color:var(--ink);--fg:var(--ink);--fg-soft:var(--ink-soft);--fg-mute:var(--ink-mute);--accent:var(--purple);--line:var(--paper-shade);--card:#fffdf9}
body.nacht{background:var(--night);color:var(--paper);--fg:var(--paper);--fg-soft:var(--gold-soft);--fg-mute:var(--night-mute);--accent:var(--gold);--line:rgba(245,239,228,.16);--card:var(--night-soft)}
body::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.05;mix-blend-mode:multiply;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='400' height='400' filter='url(%23n)'/></svg>")}
body.nacht::after{mix-blend-mode:screen;opacity:.04}
.stars{position:absolute;inset:0;pointer-events:none}
.slide{z-index:1}
.nacht .slide :is(.display,.body,.lead,.txt,.eyebrow){text-shadow:0 0 6px var(--night),0 0 16px var(--night)}
.slide{position:absolute;inset:0;display:flex;flex-direction:column;padding:72px 80px 112px}
.tall .slide{padding:${SAFE_TALL.top}px ${1080 - SAFE_TALL.right}px ${1920 - SAFE_TALL.bottom}px ${SAFE_TALL.left}px}
.display{font-family:var(--display);font-weight:340;font-variation-settings:"opsz" 144;line-height:1.04;letter-spacing:-.012em}
.display i{font-style:italic;font-weight:300}
.eyebrow{font-family:var(--ui);font-weight:600;font-size:28px;letter-spacing:.22em;text-transform:uppercase;color:var(--accent)}
.lead{font-family:var(--body);font-style:italic;color:var(--fg-mute);line-height:1.35}
.body{font-family:var(--body);color:var(--fg-soft);line-height:1.45}
.frame{flex-shrink:0;background:var(--card);padding:16px;border-radius:14px;box-shadow:0 18px 50px rgba(20,20,46,.18),0 2px 6px rgba(20,20,46,.08)}
.nacht .frame{box-shadow:0 18px 60px rgba(0,0,0,.45)}
.frame img{display:block;width:100%;border-radius:6px;object-fit:cover}
.rule{width:96px;height:3px;background:var(--gold);border-radius:2px}
.footer{position:absolute;left:80px;right:80px;bottom:48px;display:flex;justify-content:space-between;align-items:center;
  font-family:var(--ui);font-weight:500;font-size:24px;letter-spacing:.18em;text-transform:uppercase;color:var(--fg-mute)}
.footer .brand{display:flex;align-items:center;gap:12px}
.swipe{font-family:var(--ui);font-weight:500;font-size:25px;letter-spacing:.16em;text-transform:uppercase;color:var(--fg-mute);display:flex;align-items:center;gap:14px;margin-top:auto}
/* omslag */
.omslag .frame{margin-top:30px}
.omslag .title{font-size:84px;margin-top:44px}
.omslag .sub{font-size:38px;margin-top:18px}
/* pagina van een verhaal, zoals de lezer in de app */
.pagina{justify-content:center}
.pagina .frame{padding:0;overflow:hidden;border-radius:16px}
.pagina .frame img{border-radius:0}
.pagina .txt{font-family:var(--body);font-size:46px;line-height:1.42;color:var(--fg);margin-top:48px;display:flow-root}
.pagina .drop{font-family:var(--display);font-style:italic;font-weight:300;font-size:3.1em;float:left;line-height:.82;margin:8px 16px 0 0;padding-bottom:4px;border-bottom:2px solid var(--gold);color:var(--gold-deep)}
.nacht .pagina .drop{color:var(--gold)}
.pagina .tag{font-family:var(--ui);font-size:24px;letter-spacing:.22em;text-transform:uppercase;color:var(--fg-mute);margin-top:34px}
/* tekst */
.tekst .num{font-family:var(--display);font-style:italic;font-weight:300;font-size:150px;line-height:1;color:var(--gold)}
.tekst .head{font-size:76px;margin-top:22px}
.tekst .body{font-size:42px;margin-top:36px}
.tekst .strip{margin-top:auto;margin-bottom:8px}
.tekst.noimg{justify-content:center}
.tekst.noimg .head{font-size:92px}
.tekst.noimg .body{font-size:46px;margin-top:44px}
/* lijst */
.lijst{justify-content:center}
.lijst .head{font-size:70px;margin-top:20px}
.lijst ol{list-style:none;margin-top:40px;display:flex;flex-direction:column;gap:26px}
.lijst li{display:flex;gap:28px;align-items:baseline;font-family:var(--body);font-size:40px;line-height:1.32;color:var(--fg);padding-bottom:22px;border-bottom:1px solid var(--line)}
.lijst li:last-child{border-bottom:none}
.lijst li .n{font-family:var(--display);font-style:italic;font-weight:300;font-size:56px;color:var(--gold);flex:none;width:44px}
/* citaat */
.citaat{justify-content:center;align-items:center;text-align:center}
.citaat .orn{display:flex;gap:18px;align-items:center;margin-bottom:56px}
.citaat .q{font-size:88px;line-height:1.1}
.citaat .rule{margin:56px auto 0}
.citaat .sub{font-size:36px;margin-top:40px}
/* afsluiter */
.slot{align-items:center;text-align:center;justify-content:center}
.slot .logo{width:340px;height:340px;border-radius:50%;overflow:hidden;background:var(--paper);box-shadow:0 10px 40px rgba(20,20,46,.12)}
.slot .logo img{width:100%;display:block}
.slot .head{font-size:72px;margin-top:44px}
.slot .body{font-size:38px;margin-top:26px;font-style:italic;color:var(--fg-mute)}
.slot .cta{font-family:var(--ui);font-weight:600;font-size:30px;letter-spacing:.06em;color:var(--paper);background:var(--ink);padding:24px 44px;border-radius:3px;margin-top:52px}
.nacht .slot .cta{background:var(--paper);color:var(--ink)}
.slot .url{font-family:var(--ui);font-weight:600;font-size:30px;letter-spacing:.22em;text-transform:uppercase;color:var(--accent);margin-top:34px}
.slot .small{font-family:var(--ui);font-size:28px;letter-spacing:.12em;text-transform:uppercase;color:var(--fg-mute);margin-top:26px}
/* afbeelding met onderschrift */
.afbeelding{justify-content:center}
.afbeelding .cap{font-size:40px;text-align:center;margin-top:44px}
.afbeelding .head{font-size:72px;text-align:center;margin-top:36px}
/* tall: story en reel-cover */
.tall .eyebrow{font-size:30px}
.story{justify-content:center}
.story .head{font-size:100px;margin-top:26px}
.story .body{font-size:46px;margin-top:34px}
.story .frame{margin-top:46px}
.story .sticker{margin-top:56px;border:4px dashed var(--gold-deep);border-radius:28px;min-height:190px;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;
  font-family:var(--ui);font-weight:600;font-size:26px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold-deep)}
.nacht .story .sticker{border-color:var(--gold);color:var(--gold)}
.reelcover{justify-content:center}
.reelcover .frame{padding:0;overflow:hidden;border-radius:22px}
.reelcover .frame img{border-radius:0}
.reelcover .head{font-size:112px;margin-top:52px}
.reelcover .sub{font-size:44px;margin-top:22px}
.reelcover .brand{display:flex;gap:14px;align-items:center;font-family:var(--ui);font-weight:600;font-size:26px;letter-spacing:.2em;text-transform:uppercase;color:var(--fg-mute);margin-top:44px}
.highlight{align-items:center;justify-content:center}
`;
}

// ── Slides ───────────────────────────────────────────────────────
function footer(i, n, fmt, slide) {
  if (fmt !== "feed" || slide.footer === false) return "";
  const counter = n > 1 ? `<span>${i} / ${n}</span>` : "<span></span>";
  return `<div class="footer"><span class="brand">${STAR(22)}${SITE}</span>${counter}</div>`;
}

function swipeHint(i, n, theme) {
  if (n < 2 || i !== 1) return "";
  return `<div class="swipe">Swipe ${ARROW(theme === "nacht" ? C.nightMute : C.inkMute)}</div>`;
}

function frameImg(src, h, pos = "center") {
  return `<div class="frame"><img src="${img(src)}" style="height:${h}px;object-position:${esc(pos)}"></div>`;
}

/** Eerste letter als gouden initiaal, zoals in de lezer van de app. */
function withDropcap(text) {
  const t = String(text ?? "").trim();
  if (!t) return "";
  const first = t[0];
  if (!/[A-Za-zÀ-ÿ]/.test(first)) return rich(t);
  return `<span class="drop">${esc(first)}</span>${rich(t.slice(1))}`;
}

function renderInner(s, i, n, fmt, theme) {
  switch (s.kind) {
    case "omslag":
      return `<div class="slide omslag">
        ${s.eyebrow ? `<div class="eyebrow fit">${esc(s.eyebrow)}</div>` : ""}
        ${frameImg(s.imagePath, s.imageHeight || 640, s.imagePos)}
        <div class="display title fit">${rich(s.title)}</div>
        ${s.subtitle ? `<div class="lead sub fit">${rich(s.subtitle)}</div>` : ""}
        ${swipeHint(i, n, theme)}
      </div>`;
    case "pagina":
      return `<div class="slide pagina">
        ${frameImg(s.imagePath, s.imageHeight || 640, s.imagePos)}
        <div class="txt fit">${withDropcap(s.text)}</div>
        ${s.tag ? `<div class="tag">${esc(s.tag)}</div>` : ""}
      </div>`;
    case "tekst":
      return `<div class="slide tekst${s.imagePath ? "" : " noimg"}">
        ${s.num ? `<div class="num">${esc(s.num)}</div>` : ""}
        ${s.eyebrow ? `<div class="eyebrow fit" style="margin-bottom:10px">${esc(s.eyebrow)}</div>` : ""}
        <div class="display head fit" ${s.num || !s.imagePath ? "" : 'style="margin-top:80px"'}>${rich(s.head)}</div>
        ${s.body ? `<div class="body fit">${rich(s.body)}</div>` : ""}
        ${s.imagePath ? `<div class="strip">${frameImg(s.imagePath, s.imageHeight || 380, s.imagePos)}</div>` : ""}
        ${swipeHint(i, n, theme)}
      </div>`;
    case "lijst":
      return `<div class="slide lijst">
        ${s.eyebrow ? `<div class="eyebrow fit">${esc(s.eyebrow)}</div>` : ""}
        <div class="display head fit">${rich(s.head)}</div>
        <ol>${(s.items || []).map((it, k) => `<li><span class="n">${k + 1}</span><span class="fit">${rich(it)}</span></li>`).join("")}</ol>
      </div>`;
    case "citaat":
      return `<div class="slide citaat">
        <div class="orn">${MOON(48)}${STAR(30)}</div>
        <div class="display q fit">${rich(s.text)}</div>
        <div class="rule"></div>
        ${s.sub ? `<div class="lead sub fit">${rich(s.sub)}</div>` : ""}
      </div>`;
    case "slot":
      return `<div class="slide slot">
        <div class="logo"><img src="${img(LOGO_PNG)}"></div>
        <div class="display head fit">${rich(s.head)}</div>
        ${s.body ? `<div class="body fit">${rich(s.body)}</div>` : ""}
        ${s.cta ? `<div class="cta">${esc(s.cta)}</div>` : ""}
        <div class="url">${esc(s.url || SITE)}</div>
        ${s.small ? `<div class="small fit">${rich(s.small)}</div>` : ""}
      </div>`;
    case "afbeelding":
      return `<div class="slide afbeelding">
        ${frameImg(s.imagePath, s.imageHeight || 700, s.imagePos)}
        ${s.head ? `<div class="display head fit">${rich(s.head)}</div>` : ""}
        ${s.caption ? `<div class="lead cap fit">${rich(s.caption)}</div>` : ""}
      </div>`;
    case "story":
      return `<div class="slide story">
        ${s.eyebrow ? `<div class="eyebrow fit">${esc(s.eyebrow)}</div>` : ""}
        <div class="display head fit">${rich(s.head)}</div>
        ${s.body ? `<div class="body fit">${rich(s.body)}</div>` : ""}
        ${s.imagePath ? frameImg(s.imagePath, s.imageHeight || 560, s.imagePos) : ""}
        ${s.sticker ? `<div class="sticker">${rich(s.sticker)}</div>` : ""}
      </div>`;
    case "reelcover":
      return `<div class="slide reelcover">
        ${s.eyebrow ? `<div class="eyebrow fit" style="margin-bottom:30px">${esc(s.eyebrow)}</div>` : ""}
        ${s.imagePath ? frameImg(s.imagePath, s.imageHeight || 620, s.imagePos) : ""}
        <div class="display head fit">${rich(s.title)}</div>
        ${s.subtitle ? `<div class="lead sub fit">${rich(s.subtitle)}</div>` : ""}
        <div class="brand">${STAR(24)}${SITE}</div>
      </div>`;
    case "highlight": {
      const icon = ICONS[s.icon || "maan"];
      if (!icon) throw new Error(`Onbekend highlight-icoon "${s.icon}". Kies uit: ${Object.keys(ICONS).join(", ")}`);
      return `<div class="slide highlight">${icon(theme === "nacht" ? C.star : C.purple)}</div>`;
    }
    default:
      throw new Error(`Onbekende slide-soort "${s.kind}"`);
  }
}

// Draait in de browser: past tekst die te lang is in (kleiner lettertype, in
// stappen) en meldt wat niet past, afgekapt wordt of buiten de veilige zone valt.
const CHECK_SCRIPT = (fmt, safe, slideH) => `<script>
document.fonts.ready.then(() => {
  const problems = [];
  const slide = document.querySelector('.slide');
  const swipe = slide.querySelector(':scope > .swipe');
  const limit = ${slideH} - ${fmt === "tall" ? 1920 - safe.bottom : 112} - (swipe ? 70 : 0);
  const content = [...slide.children].filter(c => c !== swipe);
  const bottom = () => Math.max(...content.map(c => c.getBoundingClientRect().bottom));
  const fits = [...document.querySelectorAll('.fit')];
  const start = new Map(fits.map(el => [el, parseFloat(getComputedStyle(el).fontSize)]));
  let guard = 0;
  while (bottom() > limit && guard++ < 80) {
    let changed = false;
    for (const el of fits) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > start.get(el) * 0.72) { el.style.fontSize = (fs * 0.97) + 'px'; changed = true; }
    }
    if (!changed) break;
  }
  if (bottom() > limit + 1) problems.push({ type: 'overflow', detail: 'tekst past niet, ook niet na verkleinen (' + Math.round(bottom() - limit) + 'px te veel)' });
  let minRatio = 1;
  for (const el of fits) {
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (el.scrollWidth > el.clientWidth + 2) problems.push({ type: 'afgekapt', detail: 'te breed: ' + el.textContent.slice(0, 60) });
    if (fs < 28) problems.push({ type: 'klein', detail: 'lettergrootte ' + Math.round(fs) + 'px: ' + el.textContent.slice(0, 60) });
    minRatio = Math.min(minRatio, fs / start.get(el));
  }
  if (minRatio < 0.88) problems.push({ type: 'verkleind', detail: 'tekst verkleind tot ' + Math.round(100 * minRatio) + '% om te passen; met minder tekst wordt de slide rustiger' });
  ${
    fmt === "tall"
      ? `const S = ${JSON.stringify(safe)};
  for (const el of document.querySelectorAll('.fit, .brand, .sticker, .swipe')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    const t = range.getBoundingClientRect();
    if (t.top < S.top - 1 || t.bottom > S.bottom + 1 || t.left < S.left - 1 || t.right > S.right + 1)
      problems.push({ type: 'veilige-zone', detail: el.textContent.trim().slice(0, 60) + ' (' + [t.left, t.top, t.right, t.bottom].map(Math.round).join(',') + ')' });
  }`
      : ""
  }
  document.body.dataset.problems = JSON.stringify(problems);
  document.body.dataset.ready = '1';
});
</script>`;

/** Bouwt de complete HTML voor één slide. */
export function slideHtml(slide, { index, count, fmt, theme }) {
  const { w, h } = SIZES[fmt];
  const safe = fmt === "tall" ? SAFE_TALL : SAFE_FEED;
  const fontLinks = FONT_CSS.map((f) => `<link rel="stylesheet" href="${fileUrl(path.join(NODE_MODULES, f))}">`).join("");
  const stars = theme === "nacht" ? starField(w, h, fmt === "tall" ? 26 : 18) : "";
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8">${fontLinks}<style>${css(w, h)}</style></head>
<body class="${theme} ${fmt}">${stars}${renderInner(slide, index, count, fmt, theme)}${footer(index, count, fmt, slide)}${CHECK_SCRIPT(fmt, safe, h)}</body></html>`;
}

/** Alle zichtbare tekst van een slide, voor de spellingcontrole. */
export function slideText(s) {
  const parts = [s.eyebrow, s.title, s.subtitle, s.text, s.head, s.body, s.sub, s.caption, s.small, s.cta, ...(s.items || [])];
  return parts.filter(Boolean).join("\n");
}
