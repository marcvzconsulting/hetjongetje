// Een Reel van 1080×1920: tekst-hook in de eerste seconden, daarna scènes
// (illustratie met langzame zoom, of een nagebouwd appscherm) met
// ondertiteling, en een eindkaart met de CTA. Geen geluid.
//
// Alle belangrijke tekst blijft binnen de veilige zone (props.safe):
// niet in de onderste ~20% (caption en knoppen) en niet rechts (like/deel).
import { fitTextOnNLines } from "@remotion/layout-utils";
import React, { useEffect, useState } from "react";
import { AbsoluteFill, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Reader, StepFour, StepOne, Waiting, PHONE } from "./AppScreens.jsx";
import { FADE, FONTS, MEASURE, Rich, Star, StarField, palette, plain, sceneFrames } from "./shared.jsx";

const FACES = [
  '300 80px "Fraunces Variable"',
  'italic 300 80px "Fraunces Variable"',
  '400 40px "Fraunces Variable"',
  '400 40px "Lora"',
  'italic 400 40px "Lora"',
  '500 20px "Inter Variable"',
  '600 20px "Inter Variable"',
];

function useFonts() {
  const [handle] = useState(() => delayRender("lettertypes laden"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all(FACES.map((f) => document.fonts.load(f)))
      .then(() => document.fonts.ready)
      .then(() => {
        setReady(true);
        continueRender(handle);
      });
  }, [handle]);
  return ready;
}

/** Grootste lettergrootte waarbij de tekst op maxLines regels past. */
function fit(text, { family, weight, maxLines, width, max, min }) {
  try {
    const { fontSize } = fitTextOnNLines({ text: plain(text), maxLines, maxBoxWidth: width, fontFamily: family, fontWeight: weight, maxFontSize: max });
    return Math.max(min, Math.min(max, Math.floor(fontSize)));
  } catch {
    return min;
  }
}

// Vlakken op het doek (1080×1920).
function layout(scene, safe) {
  const left = safe.left + 8;
  const width = safe.right - left;
  if (scene.kind === "app") {
    const top = PHONE.top + PHONE.h + 34;
    return { textTop: top, textLeft: left, textWidth: width, textHeight: safe.bottom - top, maxLines: 2 };
  }
  const cardW = 1000;
  const aspect = scene.w && scene.h ? scene.h / scene.w : 0.75;
  const cardH = Math.min(820, Math.round(cardW * aspect));
  // Iets onder de bovenrand van de veilige zone, zodat beeld en tekst samen
  // het midden van het scherm vullen.
  const cardTop = 300;
  const top = cardTop + cardH + 54;
  return { cardW, cardH, cardTop, cardLeft: (1080 - cardW) / 2, textTop: top, textLeft: left, textWidth: width, textHeight: safe.bottom - top, maxLines: 5 };
}

function Background({ P, C, theme }) {
  return (
    <AbsoluteFill style={{ background: P.bg }}>
      {theme === "nacht" && <StarField count={30} colors={C} avoid={[{ x1: 60, y1: 210, x2: 1040, y2: 1550 }]} />}
    </AbsoluteFill>
  );
}

/** Ondertitel: één tekst, of een lijst die over de scène wordt verdeeld. */
function Subtitle({ text, from, frames, box, P, ready }) {
  const frame = useCurrentFrame();
  const chunks = (Array.isArray(text) ? text : [text]).filter(Boolean);
  if (!chunks.length || frame < from) return null;
  const per = (frames - from) / chunks.length;
  const k = Math.min(chunks.length - 1, Math.floor((frame - from) / per));
  const local = frame - from - k * per;
  const chunk = chunks[k];
  const size = ready ? fit(chunk, { family: MEASURE.body, weight: "400", maxLines: box.maxLines, width: box.textWidth, max: box.maxLines > 2 ? 58 : 50, min: 36 }) : 50;
  const o = interpolate(local, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const y = interpolate(local, [0, 8], [14, 0], { extrapolateRight: "clamp" });
  return (
    <div
      data-check="ondertitel"
      style={{
        position: "absolute",
        left: box.textLeft,
        top: box.textTop,
        width: box.textWidth,
        fontFamily: FONTS.body,
        fontSize: size,
        lineHeight: 1.36,
        color: P.fg,
        opacity: o,
        transform: `translateY(${y}px)`,
      }}
    >
      <Rich text={chunk} italicColor={P.gold} />
    </div>
  );
}

function Hook({ text, frames, box, P, ready }) {
  const frame = useCurrentFrame();
  if (!text || frame >= frames) return null;
  // Vanaf frame 0 volledig zichtbaar: de hook moet er meteen staan.
  const o = interpolate(frame, [frames - 8, frames], [1, 0], { extrapolateLeft: "clamp" });
  const size = ready ? fit(text, { family: MEASURE.display, weight: "300", maxLines: 4, width: box.textWidth, max: 104, min: 56 }) : 90;
  return (
    <div
      data-check="hook"
      style={{
        position: "absolute",
        left: box.textLeft,
        top: box.textTop - 6,
        width: box.textWidth,
        fontFamily: FONTS.display,
        fontWeight: 300,
        fontSize: size,
        lineHeight: 1.06,
        letterSpacing: "-0.015em",
        color: P.fg,
        opacity: o,
      }}
    >
      <Rich text={text} italicColor={P.gold} />
    </div>
  );
}

function IllustrationScene({ scene, frames, box, P }) {
  const frame = useCurrentFrame();
  const zoomIn = scene.zoom !== "uit";
  const s = interpolate(frame, [0, frames], zoomIn ? [1.0, 1.14] : [1.14, 1.0]);
  return (
    <div
      style={{
        position: "absolute",
        left: box.cardLeft,
        top: box.cardTop,
        width: box.cardW,
        height: box.cardH,
        borderRadius: 22,
        overflow: "hidden",
        boxShadow: "0 30px 80px rgba(0,0,0,.35)",
        background: P.card,
      }}
    >
      <Img src={staticFile(scene.image)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${s})`, transformOrigin: scene.focus || "50% 45%" }} />
    </div>
  );
}

function Label({ text, P }) {
  if (!text) return null;
  return (
    <div
      data-check="label"
      style={{
        position: "absolute",
        left: PHONE.left - 24,
        top: PHONE.top + 70,
        background: P.gold,
        color: "#14142e",
        fontFamily: FONTS.ui,
        fontWeight: 600,
        fontSize: 26,
        letterSpacing: ".16em",
        textTransform: "uppercase",
        padding: "12px 20px",
        borderRadius: 4,
        boxShadow: "0 10px 30px rgba(0,0,0,.3)",
      }}
    >
      {text}
    </div>
  );
}

function Scene({ scene, frames, hookFrames, hook, props, ready, fadeIn }) {
  const frame = useCurrentFrame();
  const C = props.colors;
  const P = palette(props.theme, C);
  const box = layout(scene, props.safe);
  const opacity = fadeIn ? interpolate(frame, [0, FADE], [0, 1], { extrapolateRight: "clamp" }) : 1;
  const appC = { ...C, gold: C.gold, goldDeep: C.goldDeep };
  const appFrames = frames - hookFrames;
  let visual;
  if (scene.kind === "app") {
    const inner =
      scene.screen === "stap1" ? <StepOne C={appC} name={props.name} typ={scene.typ} frames={appFrames} /> :
      scene.screen === "aanleiding" ? <StepFour C={appC} name={props.name} kies={scene.kies} frames={appFrames} /> :
      scene.screen === "wachten" ? <Waiting C={appC} name={props.name} /> :
      <Reader C={appC} image={scene.image} text={scene.lezen} title={scene.titel} frames={appFrames} />;
    visual = <Sequence from={hookFrames}>{inner}</Sequence>;
  } else {
    visual = <IllustrationScene scene={scene} frames={frames} box={box} P={P} />;
  }
  return (
    <AbsoluteFill style={{ opacity }}>
      <Background P={P} C={C} theme={props.theme} />
      {visual}
      {scene.kind === "app" && <Label text={scene.label} P={P} />}
      <Hook text={hook} frames={hookFrames} box={box} P={P} ready={ready} />
      <Subtitle text={scene.text} from={hookFrames} frames={frames} box={box} P={P} ready={ready} />
    </AbsoluteFill>
  );
}

function EndCard({ end, props, ready }) {
  const frame = useCurrentFrame();
  const C = props.colors;
  const P = palette(props.theme, C);
  const opacity = interpolate(frame, [0, FADE], [0, 1], { extrapolateRight: "clamp" });
  const rise = (d) => interpolate(frame, [d, d + 12], [24, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const width = 740; // gecentreerd op 540 → x 170–910, binnen de veilige zone
  const headSize = ready ? fit(end.head, { family: MEASURE.display, weight: "300", maxLines: 3, width, max: 92, min: 56 }) : 80;
  return (
    <AbsoluteFill style={{ opacity }}>
      <Background P={P} C={C} theme={props.theme} />
      <div style={{ position: "absolute", left: (1080 - width) / 2, width, top: props.safe.top + 40, bottom: 1920 - props.safe.bottom, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", justifyContent: "center" }}>
        <div style={{ width: 240, height: 240, borderRadius: "50%", overflow: "hidden", background: C.paper, boxShadow: "0 14px 50px rgba(0,0,0,.3)", transform: `translateY(${rise(0)}px)` }}>
          <Img src={staticFile(props.logo)} style={{ width: "100%", display: "block" }} />
        </div>
        <div data-check="eind-kop" style={{ fontFamily: FONTS.display, fontWeight: 300, fontSize: headSize, lineHeight: 1.06, letterSpacing: "-0.015em", color: P.fg, marginTop: 50, transform: `translateY(${rise(4)}px)` }}>
          <Rich text={end.head} italicColor={P.gold} />
        </div>
        {end.body && (
          <div data-check="eind-tekst" style={{ fontFamily: FONTS.body, fontStyle: "italic", fontSize: 42, lineHeight: 1.35, color: P.mute, marginTop: 26, transform: `translateY(${rise(8)}px)` }}>
            <Rich text={end.body} />
          </div>
        )}
        <div data-check="cta" style={{ marginTop: 50, background: props.theme === "nacht" ? C.paper : C.ink, color: props.theme === "nacht" ? C.ink : C.paper, fontFamily: FONTS.ui, fontWeight: 600, fontSize: 38, letterSpacing: ".02em", padding: "28px 44px", borderRadius: 4, transform: `translateY(${rise(12)}px)` }}>
          {end.cta}
        </div>
        <div data-check="link" style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 34, fontFamily: FONTS.ui, fontWeight: 600, fontSize: 32, letterSpacing: ".18em", textTransform: "uppercase", color: P.accent }}>
          <Star size={26} color={C.star} />
          {end.link}
        </div>
        {end.small && (
          <div data-check="klein" style={{ marginTop: 26, fontFamily: FONTS.ui, fontSize: 28, letterSpacing: ".06em", color: P.mute }}>
            {end.small}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
}

/** Meldt tekst buiten de veilige zone in de browserlog (voor de controle na het renderen). */
function SafeCheck({ safe }) {
  const frame = useCurrentFrame();
  useEffect(() => {
    const out = [];
    for (const el of document.querySelectorAll("[data-check]")) {
      const r = document.createRange();
      r.selectNodeContents(el);
      const t = r.getBoundingClientRect();
      if (t.width === 0) continue;
      // Het doek kan in de browser geschaald zijn; reken terug naar 1080 breed.
      const root = document.querySelector("#ov-root").getBoundingClientRect();
      const k = 1080 / root.width;
      const box = [(t.left - root.left) * k, (t.top - root.top) * k, (t.right - root.left) * k, (t.bottom - root.top) * k];
      if (box[0] < safe.left - 1 || box[1] < safe.top - 1 || box[2] > safe.right + 1 || box[3] > safe.bottom + 1) {
        out.push({ type: "veilige-zone", frame, detail: `${el.dataset.check}: ${el.textContent.trim().slice(0, 50)} (${box.map(Math.round).join(",")})` });
      }
    }
    console.log("OV_CHECK " + JSON.stringify(out));
  });
  return null;
}

export function Reel(props) {
  const ready = useFonts();
  const { hook, list } = sceneFrames(props);
  // Elk deel begint FADE frames vóór het einde van het vorige (overvloeier).
  const startOf = (i) => list.slice(0, i).reduce((sum, n) => sum + n - FADE, 0);
  const seqs = props.scenes.map((scene, i) => {
    return (
      <Sequence key={i} from={startOf(i)} durationInFrames={list[i]}>
        <Scene scene={scene} frames={list[i]} hookFrames={i === 0 ? hook : 0} hook={i === 0 ? props.hook?.text : null} props={props} ready={ready} fadeIn={i > 0} />
      </Sequence>
    );
  });
  return (
    <AbsoluteFill id="ov-root" style={{ background: palette(props.theme, props.colors).bg }}>
      {seqs}
      <Sequence from={startOf(props.scenes.length)} durationInFrames={list[list.length - 1]}>
        <EndCard end={props.end} props={props} ready={ready} />
      </Sequence>
      {ready && <SafeCheck safe={props.safe} />}
    </AbsoluteFill>
  );
}
