import { bodyParagraph, wrapEditorialEmail } from "../layout";
import { escapeHtml } from "../escape";

type VerifyEmailMail = {
  name?: string | null;
  verifyUrl: string;
  /** Aantal gratis verhalen dat klaarstaat; 0 = niet noemen. */
  credits: number;
  /** Herinnering ~24 uur na aanmelding: ander onderwerp en kop. */
  reminder?: boolean;
};

export function buildVerifyEmailMail(opts: VerifyEmailMail): {
  subject: string;
  html: string;
  text: string;
} {
  const greetingPlain = opts.name ? `Hallo ${opts.name},` : "Hallo,";
  const greeting = opts.name ? `Hallo ${escapeHtml(opts.name)},` : "Hallo,";
  const subject = opts.reminder
    ? "Je gratis verhalen staan nog voor je klaar"
    : "Bevestig je e-mailadres voor Ons Verhaaltje";
  const heading = opts.reminder
    ? "Nog één klik"
    : "Bevestig je e-mailadres";
  const reward =
    opts.credits > 1
      ? `Daarna staan er nog ${opts.credits} gratis verhalen voor je klaar.`
      : opts.credits === 1
        ? "Daarna staat er nog een gratis verhaal voor je klaar."
        : "Daarna is je account compleet.";

  const html = wrapEditorialEmail({
    preheader: `Eén klik om je adres te bevestigen. ${reward}`,
    title: subject,
    heading,
    body:
      bodyParagraph(greeting) +
      bodyParagraph(
        opts.reminder
          ? `Je hebt je kort geleden aangemeld bij Ons Verhaaltje, maar je e-mailadres is nog niet bevestigd. Klik op de knop hieronder, dan is het geregeld. ${reward}`
          : `Klik op de knop hieronder om te bevestigen dat dit adres van jou is. ${reward}`,
      ) +
      bodyParagraph(
        "Open de link in de browser waarin je bent ingelogd. De link werkt zeven dagen. Heb jij geen account aangemaakt? Dan kun je deze mail negeren.",
      ),
    cta: { label: "E-mailadres bevestigen", url: opts.verifyUrl },
    footerNote: `Werkt de knop niet? Kopieer deze link in je browser:<br /><span style="word-break:break-all;">${opts.verifyUrl}</span>`,
  });

  const text = [
    greetingPlain,
    "",
    opts.reminder
      ? `Je e-mailadres is nog niet bevestigd. Eén klik en het is geregeld. ${reward}`
      : `Bevestig dat dit e-mailadres van jou is. ${reward}`,
    "",
    opts.verifyUrl,
    "",
    "Open de link in de browser waarin je bent ingelogd. De link werkt zeven dagen.",
    "",
    "Heb jij geen account aangemaakt? Dan kun je deze mail negeren.",
    "",
    "— Ons Verhaaltje",
  ].join("\n");

  return { subject, html, text };
}
