// Nagebouwde schermen van de app (wizard, wachtscherm, lezer) in een
// telefoonframe. Teksten, kleuren en maten komen uit de app-code:
//   src/components/v2/generation/GenerateWizardV2.tsx (stap I en IV, GeneratingState)
//   src/components/v2/story/v4 (lezer, initiaal)
// Er zit geen echte klantdata in: naam en tekst komen uit het contentbestand.
import React from "react";
import { Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { FONTS, StarField } from "./shared.jsx";

// Telefoon op het 1080×1920-doek, binnen de veilige zone (x 72–910).
export const PHONE = { w: 574, h: 1100, left: (1080 - 574) / 2, top: 220, bezel: 14 };
const APP_W = 390; // CSS-breedte van een gewone telefoon; alles wordt opgeschaald
const SCALE = (PHONE.w - PHONE.bezel * 2) / APP_W;
const APP_H = (PHONE.h - PHONE.bezel * 2) / SCALE;
const MONO = 'ui-monospace, "JetBrains Mono", Consolas, monospace';

const OCCASIONS = ["Verjaardag", "Kerst", "Sinterklaas", "Pasen", "Oud & Nieuw", "Moederdag", "Vaderdag", "Valentijnsdag", "Koningsdag", "Sint Maarten"];

export function Phone({ children, C, dark = false }) {
  const frame = useCurrentFrame();
  const lift = interpolate(frame, [0, 14], [40, 0], { extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        left: PHONE.left,
        top: PHONE.top + lift,
        width: PHONE.w,
        height: PHONE.h,
        borderRadius: 64,
        background: "#0d0d22",
        padding: PHONE.bezel,
        boxShadow: "0 40px 90px rgba(0,0,0,.45), 0 0 0 2px rgba(255,255,255,.06) inset",
      }}
    >
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 50, overflow: "hidden", background: dark ? C.night : C.paper }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: APP_W, height: APP_H, transform: `scale(${SCALE})`, transformOrigin: "0 0" }}>
          <StatusBar color={dark ? C.paper : C.ink} />
          {children}
        </div>
      </div>
    </div>
  );
}

const StatusBar = ({ color }) => (
  <div style={{ height: 44, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 26px", fontFamily: FONTS.ui, fontWeight: 600, fontSize: 15, color }}>
    <span>20:30</span>
    <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <span style={{ width: 18, height: 10, border: `1.5px solid ${color}`, borderRadius: 3, position: "relative" }}>
        <span style={{ position: "absolute", left: 1.5, top: 1.5, bottom: 1.5, width: 10, background: color, borderRadius: 1 }} />
      </span>
    </span>
  </div>
);

const Kicker = ({ children, color }) => (
  <div style={{ fontFamily: FONTS.ui, fontSize: 11, fontWeight: 500, letterSpacing: ".22em", textTransform: "uppercase", color }}>{children}</div>
);

function Meta({ step, name, C }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontFamily: MONO, fontSize: 11, letterSpacing: ".14em", color: C.inkMute }}>
      <span>STAP {step} VAN IV</span>
      <span>
        voor <i style={{ fontFamily: FONTS.display, fontSize: 15, letterSpacing: 0, color: C.ink }}>{name}</i>
      </span>
    </div>
  );
}

const Button = ({ children, C, pressed, tapAt }) => (
  <div
    style={{
      position: "relative",
      display: "inline-block",
      background: pressed ? C.inkSoft : C.ink,
      color: C.paper,
      fontFamily: FONTS.ui,
      fontWeight: 500,
      fontSize: 15,
      letterSpacing: ".02em",
      padding: "14px 22px",
      transform: pressed ? "scale(.97)" : "none",
    }}
  >
    {children}
    {tapAt != null && <Tap at={tapAt} color={C.gold} />}
  </div>
);

/** Tik-indicator: een cirkel die oplicht midden in het element waar hij in staat. */
function Tap({ at, color }) {
  const frame = useCurrentFrame();
  const t = frame - at;
  if (t < -4 || t > 18) return null;
  const scale = interpolate(t, [-4, 4, 18], [0.6, 1, 1.5]);
  const opacity = interpolate(t, [-4, 2, 18], [0, 0.55, 0]);
  return <div style={{ position: "absolute", left: "50%", top: "50%", width: 52, height: 52, marginLeft: -26, marginTop: -26, borderRadius: "50%", background: color, opacity, transform: `scale(${scale})`, pointerEvents: "none" }} />;
}

// ── Stap I: wat is er vandaag gebeurd? (met typende tekst) ───────
export function StepOne({ C, name, typ, frames }) {
  const frame = useCurrentFrame();
  const text = String(typ || "");
  const startType = 12;
  const endType = Math.max(startType + 10, frames - 34);
  const n = Math.floor(interpolate(frame, [startType, endType], [0, text.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const shown = text.slice(0, n);
  const caret = n < text.length || Math.floor(frame / 15) % 2 === 0;
  const pressAt = frames - 18;
  return (
    <Phone C={C}>
      <div style={{ padding: "22px 22px 0", color: C.ink }}>
        <Meta step="I" name={name} C={C} />
        <div style={{ marginTop: 30 }}>
          <Kicker color={C.inkMute}>Vertel ons wat er vandaag is</Kicker>
        </div>
        <h1 style={{ fontFamily: FONTS.display, fontWeight: 300, fontSize: 38, letterSpacing: -1.4, lineHeight: 1.05, margin: "20px 0 12px" }}>
          Wat is er <i>vandaag</i> gebeurd?
        </h1>
        <p style={{ fontFamily: FONTS.body, fontSize: 16, lineHeight: 1.55, color: C.inkSoft, margin: 0 }}>
          Eén zin is genoeg. Vertel meer als je wil. Wij halen eruit wat belangrijk is. Laat het leeg als het gewoon een avondverhaal moet worden.
        </p>
        <div style={{ marginTop: 22, border: `1px solid ${n > 0 ? C.inkMute : C.paperShade}`, background: "#fffdf9", padding: 14, minHeight: 150 }}>
          <div style={{ fontFamily: FONTS.display, fontWeight: 300, fontSize: 18, lineHeight: 1.4, color: n > 0 ? C.ink : C.inkMute }}>
            {n > 0 ? shown : `Bijv. "${name} heeft vandaag voor het eerst zelf een boterham gesmeerd."`}
            {n > 0 && caret && <span style={{ display: "inline-block", width: 2, height: 20, background: C.ink, marginLeft: 1, verticalAlign: -3 }} />}
          </div>
        </div>
        <div style={{ textAlign: "right", fontFamily: MONO, fontSize: 11, color: C.inkMute, marginTop: 6 }}>{n} / 500</div>
        <div style={{ marginTop: 26, display: "flex", justifyContent: "flex-end" }}>
          <Button C={C} pressed={frame >= pressAt && frame < pressAt + 8} tapAt={pressAt}>Volgende →</Button>
        </div>
      </div>
    </Phone>
  );
}

// ── Stap IV: is er iets te vieren? (tik op een aanleiding) ───────
export function StepFour({ C, name, kies = "Kerst", frames }) {
  const frame = useCurrentFrame();
  const tapAt = Math.round(frames * 0.35);
  const pressAt = Math.round(frames * 0.78);
  const picked = frame >= tapAt;
  const tiles = OCCASIONS.slice(0, 8);
  if (!tiles.includes(kies)) tiles[tiles.length - 1] = kies;
  return (
    <Phone C={C}>
      <div style={{ padding: "22px 22px 0", color: C.ink, position: "relative" }}>
        <Meta step="IV" name={name} C={C} />
        <div style={{ marginTop: 30 }}>
          <Kicker color={C.inkMute}>Bijzondere aanleiding</Kicker>
        </div>
        <h1 style={{ fontFamily: FONTS.display, fontWeight: 300, fontSize: 38, letterSpacing: -1.4, lineHeight: 1.05, margin: "20px 0 12px" }}>
          Is er iets te <i>vieren?</i>
        </h1>
        <p style={{ fontFamily: FONTS.body, fontSize: 16, lineHeight: 1.55, color: C.inkSoft, margin: 0 }}>
          Optioneel. Laat het op “Geen” staan als het gewoon een avondverhaal moet worden.
        </p>
        <div style={{ marginTop: 32 }}>
          <div
            style={{
              padding: 18,
              background: picked ? "transparent" : C.ink,
              color: picked ? C.ink : C.paper,
              border: `1px solid ${picked ? C.paperShade : C.ink}`,
              marginBottom: 16,
            }}
          >
            <div style={{ fontFamily: FONTS.display, fontSize: 20, fontStyle: picked ? "normal" : "italic" }}>Geen speciale aanleiding</div>
            <div style={{ fontFamily: FONTS.ui, fontSize: 12, marginTop: 4, opacity: 0.7 }}>Gewoon een avondverhaal</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
            {tiles.map((t) => {
              const sel = picked && t === kies;
              return (
                <div
                  key={t}
                  style={{
                    position: "relative",
                    height: 52,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: sel ? C.ink : "transparent",
                    color: sel ? C.paper : C.ink,
                    border: `1px solid ${sel ? C.ink : C.paperShade}`,
                    fontFamily: FONTS.display,
                    fontSize: 15,
                    fontStyle: sel ? "italic" : "normal",
                  }}
                >
                  {t}
                  {t === kies && <Tap at={tapAt} color={C.gold} />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "16px 22px 28px", background: C.paper, borderTop: `1px solid ${C.paperShade}`, display: "flex", justifyContent: "flex-end" }}>
        <Button C={C} pressed={frame >= pressAt && frame < pressAt + 8} tapAt={pressAt}>Maak het verhaal →</Button>
      </div>
    </Phone>
  );
}

// ── Wachtscherm (versneld in de Reel) ────────────────────────────
export function Waiting({ C, name }) {
  return (
    <Phone C={C} dark>
      <div style={{ position: "absolute", inset: 0, top: 44 }}>
        <StarField count={12} colors={C} width={APP_W} height={APP_H} seed={11} avoid={[{ x1: 10, y1: 110, x2: 380, y2: 450 }]} />
      </div>
      <div style={{ position: "relative", padding: "150px 34px 0", textAlign: "center", color: C.paper }}>
        <Kicker color={C.gold}>Even geduld</Kicker>
        <h2 style={{ fontFamily: FONTS.display, fontWeight: 300, fontSize: 40, letterSpacing: -1.2, lineHeight: 1.1, margin: "20px 0 12px" }}>
          We schrijven het verhaal <i style={{ color: C.gold }}>van {name}.</i>
        </h2>
        <p style={{ fontFamily: FONTS.body, fontSize: 16, lineHeight: 1.55, opacity: 0.85, marginTop: 20 }}>
          De verhalenverteller en de illustrator zijn aan het werk. Dit duurt meestal één tot twee minuten.
        </p>
        <div style={{ marginTop: 32, fontFamily: FONTS.ui, fontSize: 13, color: C.nightMute, textDecoration: "underline", textUnderlineOffset: 4 }}>terug naar bibliotheek</div>
      </div>
    </Phone>
  );
}

// ── Lezer: illustratie met tekst en gouden initiaal ──────────────
export function Reader({ C, image, text, title, frames }) {
  const frame = useCurrentFrame();
  const scroll = interpolate(frame, [20, frames], [0, 150], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const t = String(text || "").trim();
  return (
    <Phone C={C}>
      <div style={{ transform: `translateY(${-scroll}px)` }}>
        {image && <Img src={staticFile(image)} style={{ width: "100%", height: APP_W * 0.75, objectFit: "cover", display: "block" }} />}
        <div style={{ padding: "26px 24px" }}>
          {title && <div style={{ fontFamily: FONTS.display, fontWeight: 300, fontSize: 26, lineHeight: 1.15, color: C.ink, marginBottom: 18 }}>{title}</div>}
          <div style={{ fontFamily: FONTS.body, fontSize: 19, lineHeight: 1.6, color: C.ink }}>
            <span
              style={{
                float: "left",
                fontFamily: FONTS.display,
                fontStyle: "italic",
                fontWeight: 300,
                fontSize: "3.4em",
                lineHeight: 0.85,
                margin: "6px 10px 0 0",
                paddingBottom: 3,
                borderBottom: `1.5px solid ${C.gold}`,
                color: C.goldDeep,
              }}
            >
              {t[0]}
            </span>
            {t.slice(1)}
          </div>
        </div>
      </div>
    </Phone>
  );
}
