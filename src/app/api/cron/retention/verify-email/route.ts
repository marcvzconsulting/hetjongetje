import { NextRequest, NextResponse } from "next/server";
import { verifyCronAuth } from "@/lib/cron-auth";
import { prisma } from "@/lib/db";
import {
  sendVerifyEmailMail,
  VERIFY_REMINDER_TAG,
} from "@/lib/auth/verify-email-mail";

/**
 * Eenmalige herinnering voor wie zich ~1 tot 3 dagen geleden aanmeldde en
 * zijn e-mailadres nog niet bevestigde. Zonder bevestiging blijven de
 * startcredits klaarstaan (pendingStarterCredits) en kan de ouder na het
 * eerste verhaal niet verder.
 *
 * Dit is een servicemail over het eigen account (de bevestiging die de
 * ouder zelf heeft aangevraagd), geen marketing: daarom geen gate op
 * remindersOptOutAt, die standaard aanstaat voor iedereen die het
 * tip-vinkje niet aanvinkte.
 *
 * Eén keer per account: we slaan iedereen over die al een herinnering in
 * email_logs heeft staan. Zo is geen extra kolom nodig.
 */
export async function GET(request: NextRequest) {
  const unauthorized = verifyCronAuth(request);
  if (unauthorized) return unauthorized;

  const now = Date.now();
  const oneDayAgo = new Date(now - 1 * 86_400_000);
  const threeDaysAgo = new Date(now - 3 * 86_400_000);

  const candidates = await prisma.user.findMany({
    where: {
      role: "user",
      status: "approved",
      emailVerifiedAt: null,
      pendingStarterCredits: { gt: 0 },
      createdAt: { gte: threeDaysAgo, lt: oneDayAgo },
      deletionRequestedAt: null,
    },
    select: { id: true, email: true, name: true, pendingStarterCredits: true },
    take: 50,
  });

  const alreadyReminded = new Set(
    (
      await prisma.emailLog.findMany({
        where: {
          userId: { in: candidates.map((c) => c.id) },
          templateCode: VERIFY_REMINDER_TAG,
          status: { in: ["sent", "dev"] },
        },
        select: { userId: true },
      })
    ).map((l) => l.userId),
  );

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const user of candidates) {
    if (alreadyReminded.has(user.id)) {
      skipped++;
      continue;
    }
    const ok = await sendVerifyEmailMail(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        credits: user.pendingStarterCredits,
      },
      { reminder: true },
    );
    if (ok) sent++;
    else failed++;
  }

  return NextResponse.json({
    ok: true,
    candidates: candidates.length,
    sent,
    skipped,
    failed,
    trigger: "verify-email",
  });
}
