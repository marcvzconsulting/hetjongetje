// Per post: caption.txt, notities.md en meta.json, plus de inhoudelijke
// controles (hook, AI-vermelding, hashtags, huisregels).
import fs from "node:fs";
import path from "node:path";
import { smartQuotes } from "./html.mjs";

export const SOORTEN = {
  post: "Losse post (1080×1350)",
  carrousel: "Carrousel (1080×1350 per slide)",
  story: "Story (1080×1920)",
  highlight: "Highlight-cover (1080×1920)",
  reel: "Reel (1080×1920, zonder geluid)",
};

// Instagram kapt een caption af op 2.200 tekens.
const MAX_CAPTION = 2200;
// Inschatting: in de feed is vaak maar het begin van de caption zichtbaar
// vóór "... meer". Een hook tot ±125 tekens houdt de kans groot dat hij heel blijft.
const HOOK_HINT = 125;

export const DEFAULT_AI = "Het verhaal en de illustraties zijn gemaakt met AI.";

const tag = (h) => "#" + String(h).trim().replace(/^#/, "").replace(/\s+/g, "");

/** De volledige caption: hook, tekst, CTA, AI-regel, hashtags. */
export function buildCaption(post, std = {}) {
  const hook = smartQuotes(String(post.hook ?? "").trim());
  const body = smartQuotes(String(post.caption ?? "").trim());
  const cta = smartQuotes(String(post.cta ?? std.cta ?? "").trim());
  const ai = post.ai_regel ?? std.ai_regel ?? DEFAULT_AI;
  const tags = (post.hashtags ?? std.hashtags ?? []).map(tag);
  const parts = [hook, body, cta, ai || "", tags.join(" ")].filter((p) => p && p.trim());
  return { text: parts.join("\n\n") + "\n", hook, tags, ai };
}

/** Inhoudelijke controles op de caption en de huisregels. */
export function checkPost(post, caption, allText) {
  const out = [];
  const fout = (detail) => out.push({ type: "fout", detail });
  const letop = (detail) => out.push({ type: "let op", detail });
  const soort = post.soort;
  const heeftCaption = soort !== "story" && soort !== "highlight";

  if (heeftCaption) {
    if (!caption.hook) fout("hook ontbreekt (de eerste regel van de caption)");
    else if (caption.hook.includes("\n")) fout("hook moet één regel zijn");
    else if (caption.hook.length > HOOK_HINT) letop(`hook is ${caption.hook.length} tekens; in de feed is mogelijk alleen het begin zichtbaar (richtlijn ±${HOOK_HINT})`);
    if (caption.text.length > MAX_CAPTION) fout(`caption is ${caption.text.length} tekens, Instagram staat er ${MAX_CAPTION} toe`);
    if (caption.tags.length < 3 || caption.tags.length > 5) fout(`${caption.tags.length} hashtags; de afspraak is 3 tot 5`);
    if (!caption.ai || !/\bAI\b/.test(caption.ai)) fout("de caption vermeldt niet dat verhaal en illustraties met AI gemaakt zijn");
    if (!/gratis/i.test(caption.text)) letop("geen CTA met ‘gratis’ gevonden (afspraak: ‘Begin met vijf gratis verhalen’)");
    if (!post.alt && !(post.slides || []).some((s) => s.alt)) letop("alt-tekst ontbreekt");
  }
  if (soort === "reel" && !post.geluid) letop("geen geluidssuggestie voor de Reel");

  const t = allText.toLowerCase();
  if (/zwarte\s*piet/.test(t)) fout("‘Zwarte Piet’ komt voor; gebruik alleen roetveegpiet");
  if (/\bpiet(en)?\b/.test(t) && !/roetveeg/.test(t)) letop("‘Piet’ zonder ‘roetveegpiet’; controleer");
  if (/\bboek/.test(t) && /(bestel|koop|te koop|verkrijgbaar|in de winkel)/.test(t)) letop("het gedrukte boek is nog niet te bestellen; zeg hooguit ‘binnenkort’");
  if (/\b(app)\b/.test(t) && /(nog een|weer een|zoveelste)\s+app/.test(t)) letop("positionering: niet als ‘nog een app’ presenteren");
  return out;
}

const DAGFMT = new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export function datumTekst(datum, tijd) {
  if (!datum) return "nog niet ingepland";
  const d = datum instanceof Date ? datum : new Date(`${datum}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(datum);
  return `${DAGFMT.format(d)}${tijd ? `, ${tijd}` : ""}`;
}

/** notities.md voor de persoon die post. */
export function writeNotes(dir, post, ctx) {
  const { files, problems, reel, std = {} } = ctx;
  const link = post.link ?? std.link ?? "onsverhaaltje.nl/ig";
  const L = [];
  L.push(`# ${post.titel || post.slug}`, "");
  L.push("| | |", "|---|---|");
  L.push(`| Plaatsen | ${datumTekst(post.datum, post.tijd ?? std.tijd)} |`);
  L.push(`| Soort | ${SOORTEN[post.soort]}${reel ? `, ${reel.seconds.toFixed(1).replace(".", ",")} s` : ""} |`);
  if (post.pijler) L.push(`| Pijler | ${post.pijler} |`);
  L.push(`| Doel | ${post.doel || "–"} |`);
  L.push(`| Link in bio | ${link} |`);
  L.push("");

  if (post.soort === "reel") {
    L.push("## Geluid", "");
    L.push(post.geluid || "–", "");
    L.push("De video is stil: er zit bewust geen muziek in. Kies het geluid in Instagram zelf, uit de bibliotheek, zodat de rechten geregeld zijn.", "");
  }

  if (post.soort !== "highlight") {
    L.push("## Alt-tekst", "");
    if (post.slides?.some((s) => s.alt)) post.slides.forEach((s, i) => L.push(`${i + 1}. ${s.alt || "–"}`));
    else L.push(post.alt || "–");
    L.push("");
  }

  if (post.soort === "story") {
    const st = (post.slides || []).filter((s) => s.sticker);
    if (st.length) {
      L.push("## Stickers", "");
      L.push("Op de plek van het gestippelde vak komt een Instagram-sticker. Zet die er in de app zelf op:");
      (post.slides || []).forEach((s, i) => s.sticker && L.push(`- Story ${i + 1}: ${String(s.sticker).replace(/\*/g, "")}${s.sticker_soort ? ` (${s.sticker_soort})` : ""}`));
      L.push("");
    }
  }

  if (post.toelichting) L.push("## Toelichting", "", String(post.toelichting).trim(), "");

  L.push("## Bestanden", "");
  for (const f of files) L.push(`- \`${f}\``);
  L.push("");

  L.push("## Bij het plaatsen", "");
  if (post.soort === "reel") L.push("- [ ] Upload `reel.mp4` en kies `cover.png` als omslag; controleer hoe de omslag in het profielraster wordt bijgesneden.");
  if (post.soort === "carrousel") L.push("- [ ] Upload de PNG’s in volgorde (01, 02, …).");
  if (post.soort === "post") L.push("- [ ] Upload `01.png`.");
  if (post.soort === "story") L.push("- [ ] Plaats de story-PNG’s in volgorde en zet de stickers erop.");
  if (post.soort === "highlight") L.push("- [ ] Kies deze afbeelding als omslag van de highlight (Highlight bewerken → Omslag bewerken).");
  if (post.soort !== "story" && post.soort !== "highlight") {
    L.push("- [ ] Plak de tekst uit `caption.txt`.");
    L.push("- [ ] Vul de alt-tekst in (Geavanceerde instellingen → Toegankelijkheid).");
    L.push("- [ ] Zet het AI-label aan als Instagram dat aanbiedt.");
    L.push(`- [ ] Staat de link in je bio op ${link}?`);
  }
  if (post.soort === "reel") L.push("- [ ] Kies een geluid in Instagram (zie hierboven).");
  if (post.storylink) L.push(`- [ ] Deel de post daarna in je Story, met een linksticker naar ${post.storylink}.`);
  L.push("");

  L.push("## Controle", "");
  if (!problems.length) L.push("Geen problemen gevonden (tekst past, binnen de veilige zone, spelling, huisregels).");
  else for (const p of problems) L.push(`- **${p.type}**${p.where ? ` (${p.where})` : ""}: ${p.detail}`);
  L.push("");
  fs.writeFileSync(path.join(dir, "notities.md"), L.join("\n"));
}

export function writeMeta(dir, data) {
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(data, null, 2) + "\n");
}
