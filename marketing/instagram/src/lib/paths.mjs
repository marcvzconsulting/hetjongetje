// Vaste paden van de pipeline. Alles is relatief aan deze map
// (marketing/instagram), zodat het werkt waar de repo ook staat.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Eerste map vanaf `start` omhoog waarvoor `test` waar is, anders null. */
export function findUp(start, test) {
  let dir = path.resolve(start);
  for (;;) {
    if (test(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Root van de app-repo (daar staan src/, Logo/ en public/). */
export const REPO = findUp(path.dirname(ROOT), (d) => fs.existsSync(path.join(d, "next.config.ts")));
if (!REPO) throw new Error("Kan de root van de app-repo niet vinden (geen next.config.ts boven deze map).");

export const INPUT = path.join(ROOT, "input");
export const ILLU_IN = path.join(INPUT, "illustraties");
export const OUTPUT = path.join(ROOT, "output");
export const POSTS_OUT = path.join(OUTPUT, "posts");
export const ILLU_OUT = path.join(OUTPUT, "illustraties");
export const STYLE_FILE = path.join(OUTPUT, "style.json");
export const STYLE_DEFAULTS = path.join(ROOT, "src", "style-defaults.json");
// Tussenbestanden (Remotion-bundel, HTML van de slides) in node_modules/.cache:
// daar kijkt de ESLint van de app niet, en in output/ zouden ze `pnpm lint` laten falen.
export const CACHE = path.join(ROOT, "node_modules", ".cache", "ov-instagram");

export const NODE_MODULES = path.join(ROOT, "node_modules");
export const fileUrl = (p) => pathToFileURL(p).href;

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
