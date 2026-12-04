// Spellingcontrole van alle tekst die op beeld komt en van de captions.
// Gebruikt het Nederlandse Hunspell-woordenboek (OpenTaal, via dictionary-nl).
// Nederlandse samenstellingen kent het woordenboek niet allemaal; zo'n woord
// verschijnt dan als "controleren". Klopt het, zet het dan in
// src/woordenlijst.txt, dan wordt het voortaan overgeslagen.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.mjs";

const LIST = path.join(ROOT, "src", "woordenlijst.txt");
let checker = null;
let extra = null;

async function load() {
  if (checker) return;
  const [{ default: nspell }, { default: dict }] = await Promise.all([import("nspell"), import("dictionary-nl")]);
  checker = nspell(dict);
  extra = new Set();
  if (fs.existsSync(LIST)) {
    for (const line of fs.readFileSync(LIST, "utf8").split(/\r?\n/)) {
      const w = line.replace(/#.*/, "").trim();
      if (w) extra.add(w.toLowerCase());
    }
  }
}

function words(text) {
  return String(text ?? "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\b[\w.-]+\.(nl|com|io)\b\S*/gi, " ")
    .replace(/[#@][\p{L}\p{N}_]+/gu, " ")
    .replace(/[*_]/g, " ")
    .replace(/[‘’]/g, "'")
    .match(/[\p{L}][\p{L}'-]*[\p{L}]|[\p{L}]/gu) || [];
}

function known(word) {
  const w = word.replace(/^'+|'+$/g, "");
  if (!w || w.length < 2) return true;
  if (extra.has(w.toLowerCase())) return true;
  if (checker.correct(w) || checker.correct(w.toLowerCase())) return true;
  // Eén: zo schrijf je één aan het begin van een zin (hoofdletter E zonder accent).
  if (/^Eé/.test(w) && checker.correct("é" + w.slice(1).toLowerCase())) return true;
  // Woorden met koppelteken: elk deel apart.
  if (w.includes("-")) return w.split("-").every((p) => !p || known(p));
  // 's avonds, 't, zo'n
  if (/^'?[stkn]$/i.test(w) || /'n$/.test(w)) return true;
  return false;
}

/** Geeft per onbekend woord een melding met hooguit drie suggesties. */
export async function checkSpelling(text, where) {
  await load();
  const seen = new Set();
  const out = [];
  for (const w of words(text)) {
    if (seen.has(w)) continue;
    seen.add(w);
    if (known(w)) continue;
    const sugg = checker.suggest(w).slice(0, 3);
    out.push({ type: "spelling", where, detail: `"${w}"${sugg.length ? ` (bedoel je: ${sugg.join(", ")}?)` : ""}` });
  }
  return out;
}
