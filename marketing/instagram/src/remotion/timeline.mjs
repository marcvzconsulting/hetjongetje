// Tijdlijn van een Reel. Los bestand zonder JSX, zodat zowel Remotion als
// de build (Node) dezelfde berekening gebruiken.
export const FPS = 30;
export const FADE = 10; // frames overvloei tussen scènes

/** Aantal frames per scène; de eerste scène krijgt de hook erbij. Laatste = eindkaart. */
export function sceneFrames(props) {
  const hook = props.hook?.text ? Math.round((props.hook?.seconds ?? 2.5) * FPS) : 0;
  const list = props.scenes.map((s, i) => Math.round((s.seconds ?? 4) * FPS) + (i === 0 ? hook : 0));
  list.push(Math.round((props.end?.seconds ?? 4) * FPS));
  return { hook, list };
}

export function reelDuration(props) {
  const { list } = sceneFrames(props);
  return list.reduce((a, b) => a + b, 0) - FADE * (list.length - 1);
}

/** Startframe van elke scène (en als laatste de eindkaart). */
export function sceneStarts(props) {
  const { list } = sceneFrames(props);
  const starts = [];
  let t = 0;
  for (const n of list) {
    starts.push(t);
    t += n - FADE;
  }
  return starts;
}
