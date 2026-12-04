// Gedeelde bouwstenen voor de Reels: kleuren, lettertypes, tijdlijn,
// sterrenhemel en tekst met *cursief*.
import React from "react";
import { useCurrentFrame } from "remotion";

export { FPS, FADE, sceneFrames, reelDuration, sceneStarts } from "./timeline.mjs";
export const W = 1080;
export const H = 1920;

export const FONTS = {
  display: '"Fraunces Variable", "Fraunces", Georgia, serif',
  body: '"Lora", Georgia, serif',
  ui: '"Inter Variable", "Inter", system-ui, sans-serif',
};
// Voor het meten van tekst (fitTextOnNLines) één familienaam per lettertype.
export const MEASURE = { display: "Fraunces Variable", body: "Lora", ui: "Inter Variable" };

export function palette(theme, C) {
  return theme === "papier"
    ? { bg: C.paper, fg: C.ink, soft: C.inkSoft, mute: C.inkMute, accent: C.purple, gold: C.goldDeep, card: "#fffdf9", line: C.paperShade }
    : { bg: C.night, fg: C.paper, soft: C.goldSoft, mute: C.nightMute, accent: C.gold, gold: C.gold, card: C.nightSoft, line: "rgba(245,239,228,.16)" };
}

/** *cursief* en regelbreuken naar React. */
export function Rich({ text, italicColor }) {
  const lines = String(text ?? "").split("\n");
  return lines.map((line, li) => (
    <React.Fragment key={li}>
      {li > 0 && <br />}
      {line.split(/(\*[^*]+\*)/g).map((part, pi) =>
        part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
          <i key={pi} style={italicColor ? { color: italicColor } : undefined}>
            {part.slice(1, -1)}
          </i>
        ) : (
          <React.Fragment key={pi}>{part}</React.Fragment>
        ),
      )}
    </React.Fragment>
  ));
}

export const plain = (t) => String(t ?? "").replace(/\*/g, "");

const STAR_PATH = "M12 0c.6 7 5 11.4 12 12-7 .6-11.4 5-12 12-.6-7-5-11.4-12-12 7-.6 11.4-5 12-12z";
export const Star = ({ size = 24, color }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }}>
    <path fill={color} d={STAR_PATH} />
  </svg>
);

/** Plek, grootte en ritme van de sterren: alleen afhankelijk van de seed. */
function starPositions(count, seed, width, height, avoid) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [];
  for (let i = 0; i < count; i++) {
    let x = rnd() * width;
    let y = rnd() * height;
    for (let tries = 0; tries < 40 && avoid.some((a) => x > a.x1 - 30 && x < a.x2 && y > a.y1 - 30 && y < a.y2); tries++) {
      x = rnd() * width;
      y = rnd() * height;
    }
    const size = 8 + rnd() * 22;
    const base = 0.3 + rnd() * 0.55;
    const phase = rnd() * Math.PI * 2;
    out.push({ x, y, size, base, phase });
  }
  return out;
}

/** Vaste sterrenhemel die zacht twinkelt (zelfde seed = zelfde sterren).
 *  avoid: vlakken {x1,y1,x2,y2} waar geen sterren mogen komen (tekst). */
export function StarField({ count = 30, colors, seed = 7, width = W, height = H, avoid = [] }) {
  const frame = useCurrentFrame();
  const stars = starPositions(count, seed, width, height, avoid).map(({ x, y, size, base, phase }, i) => (
    <div key={i} style={{ position: "absolute", left: x, top: y, opacity: base * (0.7 + 0.3 * Math.sin(frame / 18 + phase)) }}>
      <Star size={size} color={i % 3 ? colors.goldSoft : colors.star} />
    </div>
  ));
  return <div style={{ position: "absolute", inset: 0 }}>{stars}</div>;
}
