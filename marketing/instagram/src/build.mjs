#!/usr/bin/env node
// Eén commando voor een hele week content:
//
//   npm run build -- content/week1.yaml
//   npm run build -- content/week1.yaml --alleen 2026-12-08-reel-willem
//   npm run build -- content/week1.yaml --geen-video     (alleen PNG's en teksten)
//   npm run build -- content/week1.yaml --geen-ai        (geen nieuwe illustraties; tijdelijke plaatshouders)
//
// Resultaat per post in output/posts/<slug>/ en een overzicht in output/overzicht.html.
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { COLORS } from "./lib/brand.mjs";
import { SAFE_TALL, slideText, smartQuotes } from "./lib/html.mjs";
import { imageSize, prepareImages } from "./lib/images.mjs";
import { writeOverview } from "./lib/overzicht.mjs";
import { POSTS_OUT, ROOT, ensureDir } from "./lib/paths.mjs";
import { FPS, reelDuration } from "./remotion/timeline.mjs";
import { SOORTEN, buildCaption, checkPost, writeMeta, writeNotes } from "./lib/posts.mjs";
import { closeBrowser, renderSlide } from "./lib/render-png.mjs";
import { checkSpelling } from "./lib/spelling.mjs";

// ── Argumenten ───────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const value = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : null;
};
const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--alleen");
if (!file) {
  console.error("Gebruik: npm run build -- content/<bestand>.yaml [--alleen <slug>] [--geen-video] [--geen-ai]");
  process.exit(2);
}
const contentFile = path.resolve(ROOT, file);
if (!fs.existsSync(contentFile)) {
  console.error(`Contentbestand niet gevonden: ${contentFile}`);
  process.exit(2);
}
const only = value("--alleen")?.split(",").map((s) => s.trim());
const noVideo = flag("--geen-video");
const noAi = flag("--geen-ai");

async function main() {
// ── Contentbestand lezen ─────────────────────────────────────────
let doc;
try {
  doc = YAML.parse(fs.readFileSync(contentFile, "utf8")) || {};
} catch (e) {
  const pos = e.linePos?.[0];
  console.error(`\nHet contentbestand klopt niet${pos ? ` (regel ${pos.line}, kolom ${pos.col})` : ""}.`);
  if (e.code === "BLOCK_AS_IMPLICIT_KEY" || /mapping/i.test(e.message)) {
    console.error("Waarschijnlijk staat er een dubbele punt met een spatie erna in een tekst. Zet die tekst tussen aanhalingstekens, bijvoorbeeld:");
    console.error('  tekst: "Let op: dit is een voorbeeld."');
  } else {
    console.error("Controleer de inspringing (spaties, geen tabs) en de aanhalingstekens rond die regel.");
  }
  console.error(`\nTechnisch: ${e.message.split("\n")[0]}`);
  process.exit(2);
}
const std = doc.standaard || {};
const posts = (doc.posts || []).filter((p) => !only || only.includes(p.slug));
if (!posts.length) {
  console.error(only ? `Geen post met slug ${only.join(", ")} in ${file}.` : `Geen posts in ${file}.`);
  process.exit(2);
}
for (const p of posts) {
  if (!p.slug || !/^[a-z0-9-]+$/.test(p.slug)) throw new Error(`Ongeldige slug "${p.slug}": alleen kleine letters, cijfers en streepjes.`);
  if (!SOORTEN[p.soort]) throw new Error(`Post ${p.slug}: onbekende soort "${p.soort}". Kies uit: ${Object.keys(SOORTEN).join(", ")}.`);
}

// YAML-sleutels (Nederlands) naar de velden van de sjablonen.
const KEYMAP = {
  soort: "kind", beeld: "image", beeld_hoogte: "imageHeight", beeld_focus: "imagePos", bovenschrift: "eyebrow",
  titel: "title", ondertitel: "subtitle", kop: "head", nummer: "num", punten: "items", onder: "sub", knop: "cta",
  klein: "small", onderschrift: "caption", label: "tag", icoon: "icon", sticker: "sticker", url: "url", thema: "theme", footer: "footer",
};
function toSlide(s, resolve) {
  const out = {};
  for (const [k, v] of Object.entries(s)) if (KEYMAP[k]) out[KEYMAP[k]] = v;
  if (s.tekst != null) out[["pagina", "citaat"].includes(s.soort) ? "text" : "body"] = s.tekst;
  if (out.image) out.imagePath = resolve(out.image);
  return out;
}

const q = (t) => (Array.isArray(t) ? t.map((x) => smartQuotes(x)) : t == null ? t : smartQuotes(t));
const APP_SCREENS = ["stap1", "aanleiding", "wachten", "lezen"];

function reelProps(post, resolve, stage) {
  const r = post.reel || {};
  if (!r.scenes?.length) throw new Error(`Reel ${post.slug}: geen scènes.`);
  const scenes = r.scenes.map((s, i) => {
    const seconds = s.seconden ?? 4;
    if (s.app) {
      if (!APP_SCREENS.includes(s.app)) throw new Error(`Reel ${post.slug}, scène ${i + 1}: onbekend appscherm "${s.app}". Kies uit: ${APP_SCREENS.join(", ")}.`);
      return {
        kind: "app", screen: s.app, seconds, text: q(s.tekst), typ: q(s.typ), kies: s.kies, lezen: q(s.lezen), titel: q(s.titel),
        label: s.label ?? (s.app === "wachten" ? "versneld" : undefined),
        image: s.beeld ? stage(resolve(s.beeld)) : undefined,
      };
    }
    if (!s.beeld) throw new Error(`Reel ${post.slug}, scène ${i + 1}: geef "beeld" of "app".`);
    const p = resolve(s.beeld);
    const size = imageSize(p) || {};
    return { kind: "beeld", image: stage(p), w: size.w, h: size.h, seconds, text: q(s.tekst), zoom: s.zoom, focus: s.focus };
  });
  const e = r.eind || {};
  return {
    theme: post.thema ?? "nacht",
    name: post.naam ?? "Willem",
    colors: COLORS,
    safe: SAFE_TALL,
    logo: "logo.png",
    hook: { text: q(r.hook ?? post.hook), seconds: r.hook_seconden ?? 2.5 },
    scenes,
    end: {
      head: q(e.kop ?? "Een verhaal met *je eigen kind* erin."),
      body: q(e.tekst),
      cta: e.cta ?? "Begin met vijf gratis verhalen",
      link: e.link ?? "Link in bio",
      small: e.klein ?? "Verhaal en illustraties gemaakt met AI",
      seconds: e.seconden ?? 4,
    },
  };
}

function reelText(props) {
  return [props.hook.text, ...props.scenes.flatMap((s) => [s.text, s.typ, s.lezen, s.titel].flat()), props.end.head, props.end.body, props.end.cta, props.end.small]
    .filter(Boolean)
    .join("\n");
}

// ── Bouwen ───────────────────────────────────────────────────────
const t0 = Date.now();
console.log(`\nContent: ${path.relative(ROOT, contentFile)} · ${posts.length} post(s)${noVideo ? " · zonder video" : ""}${noAi ? " · zonder nieuwe illustraties" : ""}\n`);

console.log("Illustraties");
const { resolve, made, missing } = await prepareImages(doc.illustraties, { ai: !noAi, characters: doc.personages });
console.log(made.length ? `  ${made.length} nieuw gemaakt` : "  alles al aanwezig");
if (missing.length) console.log(`  ! ${missing.length} ontbreken (plaatshouder gebruikt): ${missing.join(", ")}`);

const results = [];
const reels = [];
const staged = new Map();
const stage = (p) => {
  const name = path.basename(p);
  staged.set(name, p);
  return name;
};

for (const post of posts) {
  const dir = ensureDir(path.join(POSTS_OUT, post.slug));
  // Oude PNG's/frames van een eerdere build weghalen, zodat er niets blijft hangen.
  for (const f of fs.readdirSync(dir)) if (/\.(png)$/.test(f)) fs.rmSync(path.join(dir, f));
  fs.rmSync(path.join(dir, "frames"), { recursive: true, force: true });

  console.log(`\n${post.slug} (${post.soort})`);
  const theme = post.thema ?? std.thema ?? "papier";
  const problems = [];
  const files = [];
  const images = [];
  let texts = [];

  if (post.soort === "reel") {
    const props = reelProps(post, resolve, stage);
    texts.push(reelText(props));
    const secs = reelDuration(props) / FPS;
    if (secs < 15 || secs > 30) problems.push({ type: "duur", detail: `Reel duurt ${secs.toFixed(1).replace(".", ",")} s; de afspraak is 15 tot 30 s (pas de seconden per scène aan)` });
    const cover = post.cover || {};
    const coverSlide = toSlide(
      { soort: "reelcover", bovenschrift: cover.bovenschrift, beeld: cover.beeld ?? post.reel.scenes.find((s) => s.beeld)?.beeld, titel: cover.titel ?? post.reel.hook ?? post.hook, ondertitel: cover.ondertitel },
      resolve,
    );
    texts.push(slideText(coverSlide));
    const pr = await renderSlide(coverSlide, { index: 1, count: 1, fmt: "tall", theme: cover.thema ?? props.theme, outFile: path.join(dir, "cover.png"), name: `${post.slug}-cover` });
    problems.push(...pr.map((p) => ({ ...p, where: "cover" })));
    files.push("cover.png");
    images.push("cover.png");
    reels.push({ post, props, dir, problems, files, images });
  } else {
    const slides = post.slides || [];
    if (!slides.length) throw new Error(`Post ${post.slug}: geen slides.`);
    if (post.soort === "post" && slides.length > 1) problems.push({ type: "let op", detail: `losse post met ${slides.length} slides; alleen de eerste is bedoeld` });
    if (post.soort === "carrousel" && (slides.length < 5 || slides.length > 8)) problems.push({ type: "let op", detail: `carrousel heeft ${slides.length} slides; de afspraak is 5 tot 8` });
    const fmt = post.soort === "story" || post.soort === "highlight" ? "tall" : "feed";
    for (let i = 0; i < slides.length; i++) {
      const s = toSlide(slides[i], resolve);
      const name =
        post.soort === "story" ? `story-${i + 1}.png` : post.soort === "highlight" ? `highlight-${s.icon || i + 1}.png` : `${String(i + 1).padStart(2, "0")}.png`;
      texts.push(slideText(s));
      const pr = await renderSlide(s, { index: i + 1, count: post.soort === "carrousel" ? slides.length : 1, fmt, theme: s.theme ?? theme, outFile: path.join(dir, name), name: `${post.slug}-${i + 1}` });
      problems.push(...pr.map((p) => ({ ...p, where: name })));
      files.push(name);
      images.push(name);
    }
    results.push({ post, dir, problems, files, images, texts });
    console.log(`  ${files.length} PNG`);
    continue;
  }
  results.push({ post, dir, problems, files, images, texts, reelIndex: reels.length - 1 });
}
await closeBrowser();

// ── Reels ────────────────────────────────────────────────────────
if (reels.length) {
  if (noVideo) {
    console.log(`\nReels: overgeslagen (--geen-video)`);
  } else {
    const { bundleReels, renderReel } = await import("./lib/reel.mjs");
    console.log(`\nReels: bundelen…`);
    const serveUrl = await bundleReels(staged);
    for (const r of reels) {
      console.log(`  ${r.post.slug}: renderen`);
      const res = await renderReel(serveUrl, r.props, r.dir, { log: (m) => console.log(m) });
      r.result = res;
      r.problems.push(...res.problems.map((p) => ({ ...p, where: "video" })));
      r.files.unshift("reel.mp4");
      r.files.push(...res.frames.map((f) => f.replace(/\\/g, "/")));
      r.images.push(...res.frames.map((f) => f.replace(/\\/g, "/")));
    }
  }
}

// ── Teksten, controles, notities ─────────────────────────────────
let errors = 0;
for (const r of results) {
  const { post, dir } = r;
  const reel = r.reelIndex != null ? reels[r.reelIndex] : null;
  if (reel && !reel.result && !noVideo) throw new Error("interne fout: reel niet gerenderd");
  const cap = buildCaption(post, std);
  const hasCaption = post.soort !== "story" && post.soort !== "highlight";
  if (hasCaption) {
    fs.writeFileSync(path.join(dir, "caption.txt"), cap.text);
    r.files.push("caption.txt");
  }
  const allText = [...r.texts, hasCaption ? cap.text : ""].join("\n");
  r.problems.push(...checkPost({ ...post, link: post.link ?? std.link }, cap, allText));
  r.problems.push(...(await checkSpelling(allText, "tekst")));
  r.files.push("notities.md");
  writeNotes(dir, post, { files: r.files, problems: r.problems, reel: reel?.result, std });
  writeMeta(dir, {
    slug: post.slug,
    titel: post.titel,
    soort: post.soort,
    datum: post.datum ?? null,
    tijd: post.tijd ?? std.tijd ?? null,
    images: r.images,
    video: reel?.result ? "reel.mp4" : null,
    seconds: reel?.result?.seconds ?? null,
    caption: hasCaption ? cap.text : null,
    problems: r.problems,
  });
  const serious = r.problems.filter((p) => ["fout", "overflow", "afgekapt", "veilige-zone", "duur", "formaat", "geluid", "afbeelding"].includes(p.type));
  errors += serious.length;
}

const overview = writeOverview();

// ── Samenvatting ─────────────────────────────────────────────────
console.log(`\nKlaar in ${Math.round((Date.now() - t0) / 1000)} s\n`);
for (const r of results) {
  const reel = r.reelIndex != null ? reels[r.reelIndex]?.result : null;
  console.log(`${r.post.slug}  →  output/posts/${r.post.slug}/  (${r.files.length} bestanden${reel ? `, video ${reel.seconds.toFixed(1).replace(".", ",")} s` : ""})`);
  for (const p of r.problems) console.log(`   ${p.type}${p.where ? ` [${p.where}]` : ""}: ${p.detail}`);
}
if (overview) console.log(`\nOverzicht: ${path.relative(ROOT, overview)}`);
if (errors) {
  console.log(`\n${errors} fout(en) gevonden; zie hierboven of in notities.md.`);
  process.exitCode = 1;
}
}

main().catch((e) => {
  console.error(`\nFout: ${e.message}`);
  if (process.env.DEBUG) console.error(e.stack);
  process.exitCode = 1;
});
