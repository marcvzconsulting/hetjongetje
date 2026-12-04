// HTML → PNG met Playwright. Gebruikt de Microsoft Edge die op Windows al
// geïnstalleerd is (channel "msedge"), zodat er geen browser gedownload hoeft
// te worden. Op een andere computer: zet BROWSER_CHANNEL=chrome, of
// installeer Chromium met `npx playwright install chromium` en zet BROWSER_CHANNEL=chromium.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SIZES, slideHtml } from "./html.mjs";
import { CACHE, ensureDir, fileUrl } from "./paths.mjs";

let browserPromise = null;

async function browser() {
  if (!browserPromise) {
    const channel = process.env.BROWSER_CHANNEL || "msedge";
    browserPromise = chromium.launch(channel === "chromium" ? {} : { channel }).catch((err) => {
      browserPromise = null;
      throw new Error(
        `Kon de browser (${channel}) niet starten. Zet BROWSER_CHANNEL=chrome of installeer Chromium met "npx playwright install chromium".\n${err.message}`,
      );
    });
  }
  return browserPromise;
}

export async function closeBrowser() {
  if (browserPromise) {
    const b = await browserPromise;
    browserPromise = null;
    await b.close();
  }
}

/**
 * Rendert één slide naar PNG. Geeft de lijst problemen terug die het
 * controlescript in de pagina vond (te lange tekst, buiten veilige zone).
 */
export async function renderSlide(slide, { index, count, fmt, theme, outFile, name }) {
  const { w, h } = SIZES[fmt];
  const html = slideHtml(slide, { index, count, fmt, theme });
  const htmlFile = path.join(ensureDir(path.join(CACHE, "html")), `${name}.html`);
  fs.writeFileSync(htmlFile, html);

  const b = await browser();
  const page = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  try {
    await page.goto(fileUrl(htmlFile), { waitUntil: "load" });
    await page.waitForFunction(() => document.body.dataset.ready === "1", null, { timeout: 20000 });
    // Alle afbeeldingen geladen?
    const broken = await page.evaluate(() =>
      [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => decodeURI(i.src)),
    );
    const problems = JSON.parse((await page.evaluate(() => document.body.dataset.problems)) || "[]");
    for (const src of broken) problems.push({ type: "afbeelding", detail: `niet geladen: ${src}` });
    await page.screenshot({ path: outFile, type: "png", clip: { x: 0, y: 0, width: w, height: h } });
    return problems;
  } finally {
    await page.close();
  }
}
