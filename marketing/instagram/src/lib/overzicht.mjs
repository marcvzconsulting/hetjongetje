// output/overzicht.html: alle gemaakte posts op datum, met beelden, caption
// en controlemeldingen. Open het in de browser om alles in één keer na te lopen.
import fs from "node:fs";
import path from "node:path";
import { COLORS as C, FONTS, FONT_CSS } from "./brand.mjs";
import { NODE_MODULES, OUTPUT, POSTS_OUT, fileUrl } from "./paths.mjs";
import { SOORTEN, datumTekst } from "./posts.mjs";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function writeOverview() {
  if (!fs.existsSync(POSTS_OUT)) return null;
  const posts = fs
    .readdirSync(POSTS_OUT)
    .map((d) => path.join(POSTS_OUT, d, "meta.json"))
    .filter((f) => fs.existsSync(f))
    .map((f) => ({ ...JSON.parse(fs.readFileSync(f, "utf8")), dir: path.basename(path.dirname(f)) }))
    .sort((a, b) => `${a.datum || "9999"}${a.tijd || ""}${a.slug}`.localeCompare(`${b.datum || "9999"}${b.tijd || ""}${b.slug}`));

  const cards = posts
    .map((p) => {
      const rel = (f) => `posts/${p.dir}/${f.replace(/\\/g, "/")}`;
      const imgs = p.images.map((f) => `<img src="${esc(rel(f))}" loading="lazy">`).join("");
      const video = p.video ? `<video src="${esc(rel(p.video))}" controls muted playsinline preload="metadata"></video>` : "";
      const probs = p.problems.length
        ? `<ul class="probs">${p.problems.map((x) => `<li class="${x.type === "fout" || x.type === "overflow" || x.type === "afgekapt" || x.type === "veilige-zone" ? "err" : "warn"}"><b>${esc(x.type)}</b>${x.where ? ` (${esc(x.where)})` : ""}: ${esc(x.detail)}</li>`).join("")}</ul>`
        : `<p class="ok">Geen problemen gevonden.</p>`;
      return `<section>
  <header><div class="when">${esc(datumTekst(p.datum, p.tijd))}</div><h2>${esc(p.titel || p.slug)}</h2><div class="kind">${esc(SOORTEN[p.soort] || p.soort)}${p.seconds ? ` · ${p.seconds.toFixed(1).replace(".", ",")} s` : ""}</div></header>
  <div class="media">${video}${imgs}</div>
  ${p.caption ? `<pre>${esc(p.caption)}</pre>` : ""}
  ${probs}
  <p class="dir">output/posts/${esc(p.dir)}/</p>
</section>`;
    })
    .join("\n");

  const fonts = FONT_CSS.map((f) => `<link rel="stylesheet" href="${fileUrl(path.join(NODE_MODULES, f))}">`).join("");
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Instagram-overzicht · Ons Verhaaltje</title>${fonts}
<style>
body{margin:0;background:${C.paper};color:${C.ink};font-family:${FONTS.body}}
main{max-width:1200px;margin:0 auto;padding:48px 32px}
h1{font-family:${FONTS.display};font-weight:300;font-size:48px;margin:0 0 8px}
.intro{color:${C.inkMute};margin:0 0 40px;font-style:italic}
section{background:#fffdf9;border:1px solid ${C.paperShade};padding:28px;margin-bottom:28px}
header{display:flex;gap:18px;align-items:baseline;flex-wrap:wrap;margin-bottom:18px}
.when{font-family:${FONTS.ui};font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:${C.purple}}
h2{font-family:${FONTS.display};font-weight:400;font-size:28px;margin:0}
.kind{font-family:${FONTS.ui};font-size:13px;color:${C.inkMute}}
.media{display:flex;gap:10px;overflow-x:auto;padding-bottom:8px}
.media img,.media video{height:300px;flex:none;border:1px solid ${C.paperShade};background:${C.paperDeep}}
pre{white-space:pre-wrap;font-family:${FONTS.body};font-size:15px;line-height:1.55;background:${C.paper};padding:16px 18px;margin:18px 0 0}
.probs{font-family:${FONTS.ui};font-size:13px;margin:14px 0 0;padding-left:18px}
.probs .err{color:#9b2c2c}.probs .warn{color:${C.goldDeep}}
.ok{font-family:${FONTS.ui};font-size:13px;color:#2f6b3a;margin:14px 0 0}
.dir{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:${C.inkMute};margin:12px 0 0}
</style></head><body><main>
<h1>Instagram-overzicht</h1>
<p class="intro">${posts.length} post${posts.length === 1 ? "" : "s"}, op datum. Gemaakt ${esc(new Date().toLocaleString("nl-NL"))}.</p>
${cards}
</main></body></html>`;
  const file = path.join(OUTPUT, "overzicht.html");
  fs.writeFileSync(file, html);
  return file;
}
