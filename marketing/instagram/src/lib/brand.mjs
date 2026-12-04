// Huisstijl, rechtstreeks uit de app gelezen zodat de content meeverandert
// als de app verandert:
//  - kleuren uit src/components/v2/tokens.ts (V2 "Dromerige Nacht")
//  - accentkleuren uit Logo/ons-verhaaltje-logo.svg (paars OV, gouden ster)
//  - lettertypes zoals in src/app/layout.tsx: Fraunces (koppen), Lora (tekst), Inter (UI)
import fs from "node:fs";
import path from "node:path";
import { REPO } from "./paths.mjs";

const FALLBACK = {
  paper: "#f5efe4",
  paperDeep: "#ebe2d1",
  paperShade: "#e2d7c2",
  ink: "#1f1e3a",
  inkSoft: "#2e2d52",
  inkMute: "#6c6a85",
  night: "#14142e",
  nightSoft: "#1f1f40",
  nightMute: "#8a88a8",
  gold: "#c9a961",
  goldSoft: "#e3d3a6",
  goldDeep: "#8a7340",
  rose: "#c4a5a8",
};

// Kleuren uit het logo (Logo/ons-verhaaltje-logo.svg).
const LOGO = { purple: "#534AB7", star: "#FAC775", tagline: "#9a94a8" };

function readTokens() {
  const file = path.join(REPO, "src", "components", "v2", "tokens.ts");
  if (!fs.existsSync(file)) {
    console.warn("! tokens.ts niet gevonden, standaardkleuren gebruikt");
    return { ...FALLBACK };
  }
  const src = fs.readFileSync(file, "utf8");
  const out = { ...FALLBACK };
  for (const m of src.matchAll(/^\s*(\w+):\s*"(#[0-9a-fA-F]{3,8})"/gm)) out[m[1]] = m[2];
  return out;
}

function checkLogo() {
  const file = path.join(REPO, "Logo", "ons-verhaaltje-logo.svg");
  if (!fs.existsSync(file)) return;
  const svg = fs.readFileSync(file, "utf8").toLowerCase();
  for (const [k, v] of Object.entries(LOGO)) {
    if (!svg.includes(v.toLowerCase())) console.warn(`! logokleur ${k} (${v}) staat niet meer in het logo; controleer brand.mjs`);
  }
}

checkLogo();

export const COLORS = { ...readTokens(), ...LOGO };

export const LOGO_PNG = path.join(REPO, "Logo", "ons-verhaaltje-logo-1080.png");

export const FONTS = {
  display: '"Fraunces Variable", "Fraunces", Georgia, serif',
  body: '"Lora", Georgia, serif',
  ui: '"Inter Variable", "Inter", system-ui, sans-serif',
};

/** CSS-bestanden van @fontsource (lokaal, dus geen internet nodig bij renderen). */
export const FONT_CSS = [
  "@fontsource-variable/fraunces/full.css",
  "@fontsource-variable/fraunces/full-italic.css",
  "@fontsource/lora/400.css",
  "@fontsource/lora/400-italic.css",
  "@fontsource/lora/500.css",
  "@fontsource/lora/600.css",
  "@fontsource/lora/600-italic.css",
  "@fontsource-variable/inter/index.css",
];

export const SITE = "onsverhaaltje.nl";
