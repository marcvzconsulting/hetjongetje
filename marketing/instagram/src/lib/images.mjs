// Illustraties: bestaande beelden opzoeken, ontbrekende laten maken door
// fal.ai (FLUX.2 Pro, dezelfde route als de app) en alles vastleggen in
// output/style.json, zodat dezelfde prompt + seed later hetzelfde beeld geeft.
//
// Een afbeelding in een contentbestand is een van:
//   - een bestandsnaam uit input/illustraties/ (bijv. willem-pannenkoek-page-2.jpg)
//   - een bestandsnaam uit output/illustraties/
//   - de naam van een illustratie onder `illustraties:` in het contentbestand;
//     die wordt gemaakt als hij nog niet bestaat.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { falKey } from "./env.mjs";
import { CACHE, ILLU_IN, ILLU_OUT, STYLE_DEFAULTS, STYLE_FILE, ensureDir } from "./paths.mjs";

const EXT = [".jpg", ".jpeg", ".png", ".webp"];

// ── style.json ───────────────────────────────────────────────────
export function loadStyle() {
  if (fs.existsSync(STYLE_FILE)) return JSON.parse(fs.readFileSync(STYLE_FILE, "utf8"));
  const defaults = JSON.parse(fs.readFileSync(STYLE_DEFAULTS, "utf8"));
  delete defaults._uitleg;
  return { ...defaults, illustrations: {} };
}

function saveStyle(style) {
  ensureDir(path.dirname(STYLE_FILE));
  fs.writeFileSync(STYLE_FILE, JSON.stringify(style, null, 2) + "\n");
}

/** Vaste seed uit de naam, zodat een illustratie zonder seed toch reproduceerbaar is. */
const seedFromName = (name) => crypto.createHash("sha1").update(name).digest().readUInt32BE(0) % 1_000_000;

// ── Bestanden ────────────────────────────────────────────────────
function findFile(name) {
  const candidates = path.extname(name) ? [name] : EXT.map((e) => name + e);
  for (const dir of [ILLU_OUT, ILLU_IN]) {
    for (const c of candidates) {
      const p = path.join(dir, c);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

/** Breedte en hoogte van een JPEG, PNG of SVG (zonder extra pakketten). */
export function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG") return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length - 8) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const m = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  const svg = b.toString("utf8", 0, 400).match(/width="(\d+)"\s+height="(\d+)"/);
  if (svg) return { w: +svg[1], h: +svg[2] };
  return null;
}

function placeholder(name) {
  const p = path.join(ensureDir(path.join(CACHE, "placeholders")), `${name}.svg`);
  fs.writeFileSync(
    p,
    `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 1024 768"><rect width="1024" height="768" fill="#ebe2d1"/><rect x="24" y="24" width="976" height="720" fill="none" stroke="#8a7340" stroke-width="4" stroke-dasharray="18 12"/><text x="512" y="370" font-family="Georgia" font-size="40" fill="#6c6a85" text-anchor="middle">nog te maken:</text><text x="512" y="430" font-family="Georgia" font-size="40" font-style="italic" fill="#1f1e3a" text-anchor="middle">${name}</text></svg>`,
  );
  return p;
}

// ── fal.ai ───────────────────────────────────────────────────────
let falClient = null;
async function fal() {
  if (falClient) return falClient;
  const key = falKey();
  if (!key) throw new Error("Geen FAL_KEY gevonden (verwacht in .env of .env.local in de root van de repo).");
  const mod = await import("@fal-ai/client");
  mod.fal.config({ credentials: key });
  falClient = mod.fal;
  return falClient;
}

const uploadCache = new Map();
async function uploadReference(client, file) {
  if (uploadCache.has(file)) return uploadCache.get(file);
  const type = file.endsWith(".png") ? "image/png" : "image/jpeg";
  const url = await client.storage.upload(new Blob([fs.readFileSync(file)], { type }));
  uploadCache.set(file, url);
  return url;
}

function buildRequest(style, name, spec) {
  const character = spec.personage ? style.characters?.[spec.personage] : null;
  if (spec.personage && !character) {
    throw new Error(`Illustratie "${name}": onbekend personage "${spec.personage}". Bekend: ${Object.keys(style.characters || {}).join(", ")}`);
  }
  if (!spec.scene) throw new Error(`Illustratie "${name}": "scene" ontbreekt (Engelse beschrijving van het beeld).`);
  const seed = Number.isInteger(spec.seed) ? spec.seed : (character?.seed ?? 0) + seedFromName(name);
  // `kleding`: andere kleren dan op het referentiebeeld (winterjas, pyjama).
  // Gezicht, haar en huid blijven gelijk; de kleren in de beschrijving worden vervangen.
  const kleding = spec.kleding ? String(spec.kleding).trim() : null;
  const description = character?.description && kleding
    ? `${character.description.replace(/,?\s*wearing\b.*$/i, "")}, wearing ${kleding}`
    : character?.description;
  const instruction = kleding
    ? `Create a brand-new illustration. The child in image 1 is the main character: keep exactly the same face, hair, skin tone and eyes as in image 1 (and the same glasses, if any), but dress the child in ${kleding}. Do NOT copy the background, pose or composition of image 1. Scene:`
    : style.reference_instruction;
  const signature = [description, style.style].filter(Boolean).join(" | ");
  const refFile = character?.reference ? findFile(character.reference) : null;
  if (character?.reference && !refFile) throw new Error(`Referentiebeeld "${character.reference}" van ${spec.personage} niet gevonden in input/illustraties/ of output/illustraties/. Staat het portret onder "illustraties:", zet het dan bovenaan.`);
  // `bijfiguren`: extra referentiebeelden voor andere vaste figuren in een
  // verhaal (opa, een huisdier), zodat die op elke pagina hetzelfde blijven.
  // Elk item: { referentie: <beeld>, wie: <Engels, bijv. "the grandfather"> }.
  const bijfiguren = (spec.bijfiguren || []).map((b, i) => {
    if (!refFile) throw new Error(`Illustratie "${name}": "bijfiguren" kan alleen samen met een personage met referentiebeeld.`);
    if (!b?.referentie || !b?.wie) throw new Error(`Illustratie "${name}": elke bijfiguur heeft "referentie" en "wie" nodig.`);
    const file = findFile(b.referentie);
    if (!file) throw new Error(`Illustratie "${name}": referentiebeeld "${b.referentie}" van een bijfiguur niet gevonden in input/illustraties/ of output/illustraties/.`);
    const n = i + 2;
    return {
      file,
      text: `Image ${n} is only a reference for ${b.wie}: draw ${b.wie} exactly as in image ${n} (same face, hair, moustache or beard and clothes), but do NOT copy the background, pose or chair of image ${n}.`,
    };
  });
  // `formaat` (bijv. portrait_4_3 voor een referentieportret) en `model` mogen
  // per illustratie afwijken; standaard gelden die uit style.json.
  const imageSizeOf = spec.formaat || style.image_size;
  if (refFile) {
    const extra = bijfiguren.map((b) => b.text).join(" ");
    return {
      model: spec.model || style.models.reference,
      reference: path.basename(refFile),
      refFile,
      extraFiles: bijfiguren.map((b) => b.file),
      seed,
      image_size: imageSizeOf,
      prompt: `${instruction} ${spec.scene}. ${extra ? `${extra} ` : ""}${signature}`,
    };
  }
  return { model: spec.model || style.models.text, reference: null, refFile: null, seed, image_size: imageSizeOf, prompt: `${spec.scene}. ${signature}` };
}

async function generate(style, name, spec) {
  const req = buildRequest(style, name, spec);
  const client = await fal();
  const input = req.refFile
    ? {
        prompt: req.prompt,
        image_urls: [
          await uploadReference(client, req.refFile),
          ...(await Promise.all((req.extraFiles || []).map((f) => uploadReference(client, f)))),
        ],
        image_size: req.image_size,
        seed: req.seed,
        safety_tolerance: style.safety_tolerance,
        output_format: "jpeg",
      }
    : {
        prompt: req.prompt,
        image_size: req.image_size,
        seed: req.seed,
        safety_tolerance: style.safety_tolerance,
        output_format: "jpeg",
      };
  let result;
  try {
    result = await client.subscribe(req.model, { input });
  } catch (err) {
    // fal geeft bij een afgekeurd verzoek de reden in err.body; zonder die
    // reden staat er alleen "Unprocessable Entity".
    const detail = err?.body ? ` ${JSON.stringify(err.body).slice(0, 600)}` : "";
    throw new Error(`fal.ai weigerde "${name}" (${req.model}, prompt ${req.prompt.length} tekens): ${err?.message || err}.${detail}`);
  }
  const data = result?.data;
  const url = data?.images?.[0]?.url;
  if (!url) throw new Error(`fal.ai gaf geen afbeelding terug voor "${name}".`);
  // Het veiligheidsfilter geeft bij een melding een zwart beeld mét URL terug.
  if (data?.has_nsfw_concepts?.[0] === true) throw new Error(`fal.ai blokkeerde "${name}" (veiligheidsfilter). Pas de scène aan of kies een andere seed.`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Downloaden van "${name}" mislukt (${res.status}).`);
  const file = path.join(ensureDir(ILLU_OUT), `${name}.jpg`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));

  style.illustrations ||= {};
  style.illustrations[name] = {
    file: path.relative(path.dirname(STYLE_FILE), file).replace(/\\/g, "/"),
    personage: spec.personage || null,
    scene: spec.scene,
    ...(spec.kleding ? { kleding: spec.kleding } : {}),
    seed: req.seed,
    model: req.model,
    reference: req.reference,
    ...(req.extraFiles?.length ? { bijfiguren: req.extraFiles.map((f) => path.basename(f)) } : {}),
    prompt: req.prompt,
    image_size: req.image_size,
    created: new Date().toISOString(),
  };
  saveStyle(style);
  return file;
}

/**
 * Zorgt dat alle illustraties uit het contentbestand bestaan.
 * Geeft een resolver terug die een afbeeldingsnaam omzet in een pad.
 */
export async function prepareImages(defs = {}, { ai = true, log = console.log, characters = null } = {}) {
  const style = loadStyle();
  // Personages uit het contentbestand (`personages:`) gaan voor op style.json
  // en worden daarin bewaard, zodat een volgende week ze ook kent.
  if (characters && typeof characters === "object") {
    style.characters ||= {};
    for (const [key, c] of Object.entries(characters)) {
      const desc = c.beschrijving ?? c.description;
      const ref = c.referentie ?? c.reference;
      if (!desc) throw new Error(`Personage "${key}": "beschrijving" ontbreekt (Engelse beschrijving van het uiterlijk).`);
      style.characters[key] = {
        description: desc.startsWith("MAIN CHARACTER") ? desc : `MAIN CHARACTER (must appear identical in every image): ${desc}`,
        ...(ref ? { reference: ref } : {}),
        seed: Number.isInteger(c.seed) ? c.seed : seedFromName(key),
      };
    }
    saveStyle(style);
  }
  if (!fs.existsSync(STYLE_FILE)) saveStyle(style);
  const made = [];
  const missing = [];
  for (const [name, spec] of Object.entries(defs || {})) {
    if (findFile(name)) continue;
    if (!ai) {
      missing.push(name);
      continue;
    }
    log(`  ✎ illustratie maken: ${name} (${spec.personage || "geen personage"})`);
    await generate(style, name, spec);
    made.push(name);
  }
  const resolve = (name) => {
    if (!name) return null;
    const f = findFile(name);
    if (f) return f;
    if (missing.includes(name) || (defs && defs[name])) return placeholder(name);
    throw new Error(`Afbeelding "${name}" niet gevonden in input/illustraties/ of output/illustraties/, en niet beschreven onder "illustraties:".`);
  };
  return { resolve, made, missing };
}
