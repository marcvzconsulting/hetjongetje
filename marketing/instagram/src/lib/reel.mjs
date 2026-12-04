// Reels renderen met Remotion: één keer bundelen, dan per Reel een MP4
// (H.264, zonder geluidsspoor) en een paar losse frames ter controle.
//
// Browser: standaard de Microsoft Edge die op Windows al staat, zodat er
// niets gedownload hoeft te worden. Zet REMOTION_BROWSER=remotion om
// Remotions eigen Chrome Headless Shell te gebruiken (wordt dan één keer
// gedownload), of REMOTION_BROWSER=<pad naar chrome.exe>.
import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { getVideoMetadata, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { LOGO_PNG } from "./brand.mjs";
import { CACHE, ROOT, ensureDir } from "./paths.mjs";
import { FPS, reelDuration, sceneFrames, sceneStarts } from "../remotion/timeline.mjs";

const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"];

function browserOpts() {
  const env = process.env.REMOTION_BROWSER;
  if (env === "remotion") return {};
  const exe = env || EDGE.find((p) => fs.existsSync(p));
  return exe ? { browserExecutable: exe, chromeMode: "chrome-for-testing" } : {};
}

export const MIN_SECONDS = 15;
export const MAX_SECONDS = 30;

/** Duur in seconden, zonder te renderen (voor de controle vooraf). */
export const reelSeconds = (props) => reelDuration(props) / FPS;

/**
 * Bundelt de Remotion-code met alle afbeeldingen die de Reels nodig hebben.
 * `files` is een Map van naam-in-de-bundel naar pad op schijf.
 */
export async function bundleReels(files) {
  const pub = path.join(CACHE, "remotion-public");
  fs.rmSync(pub, { recursive: true, force: true });
  ensureDir(pub);
  fs.copyFileSync(LOGO_PNG, path.join(pub, "logo.png"));
  for (const [name, src] of files) fs.copyFileSync(src, path.join(pub, name));
  return bundle({
    entryPoint: path.join(ROOT, "src", "remotion", "index.jsx"),
    publicDir: pub,
    outDir: path.join(CACHE, "remotion-bundle"),
  });
}

/** Frames om te bekijken: begin, einde hook, midden van elke scène, eindkaart. */
function keyFrames(props) {
  const { hook, list } = sceneFrames(props);
  const starts = sceneStarts(props);
  const out = [{ frame: 0, name: "00-eerste-frame.png" }];
  if (hook) out.push({ frame: Math.max(0, hook - 12), name: "01-hook.png" });
  props.scenes.forEach((_, i) => {
    const from = starts[i] + (i === 0 ? hook : 0);
    const len = list[i] - (i === 0 ? hook : 0);
    out.push({ frame: Math.round(from + len * 0.6), name: `${String(i + 2).padStart(2, "0")}-scene-${i + 1}.png` });
  });
  const last = list.length - 1;
  out.push({ frame: starts[last] + Math.round(list[last] * 0.7), name: `${String(last + 2).padStart(2, "0")}-eindkaart.png` });
  return out;
}

export async function renderReel(serveUrl, props, outDir, { log = console.log } = {}) {
  const opts = browserOpts();
  const checks = new Map();
  const onBrowserLog = (l) => {
    if (!l.text?.startsWith("OV_CHECK ")) return;
    for (const p of JSON.parse(l.text.slice(9))) checks.set(p.detail.replace(/\(.*\)$/, ""), p);
  };
  const composition = await selectComposition({ serveUrl, id: "Reel", inputProps: props, ...opts });
  const file = path.join(outDir, "reel.mp4");
  let last = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    muted: true,
    crf: 18,
    pixelFormat: "yuv420p",
    outputLocation: file,
    inputProps: props,
    onBrowserLog,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== last) {
        last = pct;
        if (pct % 50 === 0) log(`    video ${pct}%`);
      }
    },
    ...opts,
  });

  const framesDir = ensureDir(path.join(outDir, "frames"));
  for (const f of keyFrames(props)) {
    await renderStill({ composition, serveUrl, frame: f.frame, output: path.join(framesDir, f.name), inputProps: props, imageFormat: "png", onBrowserLog, ...opts });
  }

  const problems = [...checks.values()].map((p) => ({ type: p.type, detail: `${p.detail} (frame ${p.frame})` }));
  let meta = null;
  try {
    meta = await getVideoMetadata(file);
  } catch {
    meta = null;
  }
  const seconds = meta?.durationInSeconds ?? composition.durationInFrames / composition.fps;
  const width = meta?.width ?? composition.width;
  const height = meta?.height ?? composition.height;
  if (width !== 1080 || height !== 1920) problems.push({ type: "formaat", detail: `video is ${width}×${height}, verwacht 1080×1920` });
  if (meta && meta.audioCodec) problems.push({ type: "geluid", detail: "video heeft een geluidsspoor; hoort stil te zijn" });
  return { file, seconds, width, height, fps: composition.fps, frames: fs.readdirSync(framesDir).map((f) => path.join("frames", f)), problems };
}
