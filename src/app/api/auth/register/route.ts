import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { buildAppUrl } from "@/lib/url";
import { sendMail } from "@/lib/email/client";
import { buildWelcomeMail } from "@/lib/email/templates/welcome";
import { buildAdminNewSignupMail } from "@/lib/email/templates/admin-new-signup";
import {
  validatePassword,
  passwordPolicyMessage,
} from "@/lib/auth/password-policy";
import {
  REFERRAL_BONUS_CREDITS,
  REFERRAL_COOKIE,
  resolveReferralCode,
} from "@/lib/referral";
import { SIGNUP_SOURCE_COOKIE, signupSourceFields } from "@/lib/signup-source";
import { getAdminNotifyEmails } from "@/lib/admin/notify";
import { rateLimit } from "@/lib/rate-limit/rate-limit";
import { loadStarterCredits } from "@/lib/starter-credits";
import { sendVerifyEmailMail } from "@/lib/auth/verify-email-mail";
import { z } from "zod";

function clientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

export async function POST(request: NextRequest) {
  try {
    const { name, email, password, termsAccepted, website, remindersOptIn } =
      await request.json();

    // Honeypot: a hidden field real users never fill. Bots that populate it
    // get a fake success so they don't learn they were blocked.
    if (typeof website === "string" && website.trim() !== "") {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    // Per-IP rate limit BEFORE any work: each signup grants free starter credits
    // (real AI spend) and fires an admin mail, so unthrottled registration
    // is a credit-farming and inbox-flooding vector.
    const ip = clientIp(request);
    const limited = await rateLimit({
      key: `register:${ip}`,
      limit: 10,
      windowSeconds: 60 * 60,
    });
    if (!limited.allowed) {
      return NextResponse.json(
        { error: "Te veel registratiepogingen. Probeer het over een uur opnieuw." },
        { status: 429 }
      );
    }

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Naam, email en wachtwoord zijn verplicht" },
        { status: 400 }
      );
    }

    // Formaat + lengtecaps zodat misvormde input de DB niet in rolt. De
    // diepere wachtwoord-policy blijft in lib/auth/password-policy.ts.
    const emailParsed = z
      .string()
      .trim()
      .email("ongeldig e-mailadres")
      .max(254)
      .safeParse(email);
    const nameStr = typeof name === "string" ? name.trim() : "";
    if (
      !emailParsed.success ||
      nameStr.length === 0 ||
      nameStr.length > 120 ||
      typeof password !== "string" ||
      password.length > 128
    ) {
      return NextResponse.json({ error: "Ongeldige invoer" }, { status: 400 });
    }
    const normalizedEmail = emailParsed.data.toLowerCase();

    // De frontend blokkeert dit al met een checkbox; deze server-check
    // vangt directe API-calls af. We slaan het moment van akkoord op
    // (termsAcceptedAt) als bewijs van instemming.
    if (termsAccepted !== true) {
      return NextResponse.json(
        { error: "Je moet akkoord gaan met de algemene voorwaarden" },
        { status: 400 }
      );
    }

    const policy = validatePassword(password);
    if (!policy.ok) {
      return NextResponse.json(
        { error: passwordPolicyMessage(policy.reason) },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: "insensitive" } },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Er bestaat al een account met dit e-mailadres" },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Referral: read cookie, resolve to inviter user-id. Onbekende of
    // ongeldige code wordt stilzwijgend genegeerd.
    const refCookie = request.cookies.get(REFERRAL_COOKIE)?.value ?? null;
    const inviterId = await resolveReferralCode(refCookie);
    const refBonus = inviterId ? REFERRAL_BONUS_CREDITS : 0;
    const starterCredits = await loadStarterCredits();
    const immediateCredits = Math.min(1, starterCredits);

    const user = await prisma.user.create({
      // Starter credits (instelbaar via /admin/pricing) — direct approved,
      // geen goedkeuringswachtrij meer.
      // Plus eventuele referral-bonus.
      data: {
        name: nameStr,
        email: normalizedEmail,
        passwordHash,
        // Het eerste gratis verhaal is direct te gebruiken, zodat een ouder
        // meteen ziet wat het oplevert. De rest van het tegoed staat klaar
        // tot het e-mailadres is bevestigd (zie lib/auth/email-verification.ts),
        // zodat een wegwerpadres hooguit één verhaal aan AI-kosten oplevert.
        storyCredits: immediateCredits,
        pendingStarterCredits: starterCredits + refBonus - immediateCredits,
        status: "approved",
        referredByUserId: inviterId,
        ...signupSourceFields(request.cookies.get(SIGNUP_SOURCE_COOKIE)?.value),
        termsAcceptedAt: new Date(),
        // Retention-reminders zijn opt-IN: wie de checkbox niet aanvinkt,
        // wordt meteen als afgemeld gemarkeerd (de reminder-crons filteren
        // op remindersOptOutAt: null). Bestaande gebruikers houden hun
        // huidige gedrag; dit geldt alleen voor nieuwe registraties.
        remindersOptOutAt: remindersOptIn === true ? null : new Date(),
      },
    });

    await sendVerifyEmailMail({
      id: user.id,
      email: user.email,
      name: user.name,
      credits: user.pendingStarterCredits,
    });

    try {
      const profileUrl = await buildAppUrl("/profile/new");
      const mail = await buildWelcomeMail({ name: user.name, profileUrl });
      await sendMail({
        to: user.email,
        toName: user.name,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        tags: ["welcome"],
      });
    } catch (mailError) {
      // Mail failure must not block registration.
      console.error("[register] welcome mail failed", mailError);
    }

    // Notificatie naar alle admin-adressen bij elke nieuwe aanmelding —
    // één mail per adres zodat één bouncing inbox de andere niet blokkeert.
    // Accounts zijn auto-approved; dit is puur ter info, geen goedkeuring.
    try {
      const reviewUrl = await buildAppUrl(`/admin/users/${user.id}`);
      const mail = buildAdminNewSignupMail({
        userName: user.name,
        userEmail: user.email,
        createdAt: user.createdAt,
        reviewUrl,
      });
      for (const to of getAdminNotifyEmails()) {
        try {
          await sendMail({
            to,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            tags: ["admin-new-signup"],
          });
        } catch (perAddressErr) {
          console.error(
            `[register] admin notification to ${to} failed`,
            perAddressErr instanceof Error ? perAddressErr.message : perAddressErr,
          );
        }
      }
    } catch (adminMailError) {
      console.error("[register] admin notification build failed", adminMailError);
    }

    const response = NextResponse.json(
      { id: user.id, email: user.email, name: user.name },
      { status: 201 }
    );
    // Cookie heeft z'n werk gedaan; wis zodat er geen kruisbestuiving
    // ontstaat als deze browser later een ander account aanmaakt.
    if (refCookie) {
      response.cookies.delete(REFERRAL_COOKIE);
    }
    if (request.cookies.has(SIGNUP_SOURCE_COOKIE)) {
      response.cookies.delete(SIGNUP_SOURCE_COOKIE);
    }
    return response;
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Er ging iets mis bij het registreren" },
      { status: 500 }
    );
  }
}
