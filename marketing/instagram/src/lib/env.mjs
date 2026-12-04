// Leest de fal.ai-sleutel uit de .env-bestanden van de app (root van de repo).
// De sleutel wordt nooit gekopieerd, gelogd of weggeschreven.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.mjs";

const FILES = [".env.local", ".env"];

function readKey(file, name) {
  const text = fs.readFileSync(file, "utf8");
  const m = text.match(new RegExp(`^\\s*${name}\\s*=\\s*(.*)$`, "m"));
  if (!m) return null;
  return m[1].trim().replace(/^["']|["']$/g, "") || null;
}

/**
 * Zoekt FAL_KEY: eerst in de omgeving, dan in .env.local / .env vanaf deze
 * map omhoog (in een git-worktree staat de .env in de hoofdcheckout).
 */
export function falKey() {
  if (process.env.FAL_KEY) return process.env.FAL_KEY;
  let dir = path.dirname(ROOT);
  for (;;) {
    for (const f of FILES) {
      const p = path.join(dir, f);
      if (fs.existsSync(p)) {
        const key = readKey(p, "FAL_KEY");
        if (key) return key;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
