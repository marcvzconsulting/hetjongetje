// Registreert de compositie "Reel". De lengte volgt uit de props (scènes +
// hook + eindkaart), zodat het contentbestand de duur bepaalt.
import React from "react";
import { Composition } from "remotion";
import { Reel } from "./Reel.jsx";
import { FPS, H, W, reelDuration } from "./shared.jsx";

// Alleen voor `npm run studio` zonder build: een minimale voorbeeld-Reel.
// De build geeft altijd volledige props mee.
const DEMO = {
  theme: "nacht",
  name: "Willem",
  colors: {
    paper: "#f5efe4", paperDeep: "#ebe2d1", paperShade: "#e2d7c2", ink: "#1f1e3a", inkSoft: "#2e2d52", inkMute: "#6c6a85",
    night: "#14142e", nightSoft: "#1f1f40", nightMute: "#8a88a8", gold: "#c9a961", goldSoft: "#e3d3a6", goldDeep: "#8a7340",
    rose: "#c4a5a8", purple: "#534AB7", star: "#FAC775",
  },
  safe: { top: 250, bottom: 1536, left: 72, right: 910 },
  logo: "logo.png",
  hook: { text: "Eén zin over vandaag.\n*Een heel verhaal* vanavond.", seconds: 2.5 },
  scenes: [{ kind: "app", screen: "wachten", seconds: 3, text: "Voorbeeld", label: "versneld" }],
  end: { head: "Een verhaal met *je eigen kind* erin.", cta: "Begin met vijf gratis verhalen", link: "Link in bio", small: "Verhaal en illustraties gemaakt met AI", seconds: 4 },
};

export const Root = () => (
  <Composition
    id="Reel"
    component={Reel}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={reelDuration(DEMO)}
    defaultProps={DEMO}
    calculateMetadata={({ props }) => ({ durationInFrames: reelDuration(props) })}
  />
);
