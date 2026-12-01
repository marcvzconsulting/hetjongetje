import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { ADMIN_DASHBOARD_TAG } from "@/lib/admin/dashboard-stats";
import { PUBLIC_CONTENT_TAG } from "@/lib/public-cache";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/admin";
import { auth } from "@/lib/auth";
import { AdminShell, ADMIN_NAV } from "@/components/v2/admin/AdminShell";
import { prisma } from "@/lib/db";
import { calculateAge } from "@/lib/utils/age";
import {
  createPasswordResetToken,
  buildResetUrl,
} from "@/lib/password-reset";
import { hardDeleteUser } from "@/lib/account/deletion";
import { logAdminAction } from "@/lib/admin/audit-log";
import { getMollieClient, centsToMollieAmount } from "@/lib/payments/mollie";
import { sendMail } from "@/lib/email/client";
import { buildAccountApprovedMail } from "@/lib/email/templates/account-approved";
import { buildAppUrl } from "@/lib/url";
import { V2 } from "@/components/v2/tokens";
import { Kicker, IconV2 } from "@/components/v2";
import { EBtnSubmit } from "@/components/v2/EBtnSubmit";
import { PendingButton } from "@/components/v2/PendingButton";
import { toDisplayUrl } from "@/lib/storage/display-url";

function formatDateTime(date: Date | null | undefined): string {
  if (!date) return "-";
  return date.toISOString().replace("T", " ").slice(0, 16);
}

function formatDate(date: Date | null | undefined): string {
  if (!date) return "-";
  return date.toISOString().slice(0, 10);
}

// Capture the admin's identity once so each handler can log without
// re-fetching the session. Returns the session as before.
async function requireAdminWithIdentity() {
  const session = await requireAdmin();
  return {
    session,
    audit: {
      adminId: session.user.id,
      adminEmail: session.user.email ?? "",
      adminName: session.user.name ?? "",
    },
  };
}

async function addNoteAction(formData: FormData) {
  "use server";
  const { session, audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!userId || !content) return;
  const note = await prisma.adminNote.create({
    data: { userId, authorId: session.user.id, content },
  });
  await logAdminAction({
    ...audit,
    action: "note.add",
    targetType: "user",
    targetId: userId,
    metadata: { noteId: note.id, length: content.length },
  });
  revalidatePath(`/admin/users/${userId}`);
}

async function deleteNoteAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const noteId = String(formData.get("noteId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!noteId) return;
  await prisma.adminNote.delete({ where: { id: noteId } });
  await logAdminAction({
    ...audit,
    action: "note.delete",
    targetType: "user",
    targetId: userId,
    metadata: { noteId },
  });
  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?saved=note_deleted#notities`);
}

async function saveSubscriptionAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  const plan = String(formData.get("plan") ?? "free");
  const status = String(formData.get("status") ?? "active");
  const endsAtRaw = String(formData.get("endsAt") ?? "");
  const endsAt = endsAtRaw ? new Date(endsAtRaw) : null;
  if (!userId) return;

  await prisma.subscription.upsert({
    where: { userId },
    create: { userId, plan, status, endsAt },
    update: { plan, status, endsAt },
  });
  await logAdminAction({
    ...audit,
    action: "subscription.upsert",
    targetType: "user",
    targetId: userId,
    metadata: { plan, status, endsAt: endsAt?.toISOString() ?? null },
  });
  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?saved=subscription#abonnement`);
}

async function deleteSubscriptionAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) return;
  await prisma.subscription.deleteMany({ where: { userId } });
  await logAdminAction({
    ...audit,
    action: "subscription.delete",
    targetType: "user",
    targetId: userId,
  });
  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?saved=subscription_deleted#abonnement`);
}

/**
 * Refund a paid order via Mollie. Idempotent at the our-DB level: if the
 * order is already marked refunded we no-op. If `kind=credits`, we also
 * decrement the user's storyCredits by the original creditAmount,
 * floored at 0 (in case credits were already spent).
 *
 * Mollie's refund API errors if the payment isn't refundable (too old,
 * wrong status, etc.); we let those errors surface via the redirect-with-error
 * pattern so the admin sees what went wrong.
 */
async function refundOrderAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  if (!userId || !orderId) return;

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    redirect(`/admin/users/${userId}?refundError=not_found`);
  }
  if (order.userId !== userId) {
    redirect(`/admin/users/${userId}?refundError=mismatch`);
  }
  if (order.status === "refunded") {
    redirect(`/admin/users/${userId}?refundError=already_refunded`);
  }
  if (order.status !== "paid") {
    redirect(`/admin/users/${userId}?refundError=not_paid`);
  }
  if (!order.molliePaymentId) {
    redirect(`/admin/users/${userId}?refundError=no_mollie_id`);
  }

  // Mollie refund. If this throws (e.g. payment too old), we log and
  // surface a generic error to the admin — the order stays "paid" so
  // they can retry or escalate.
  try {
    const client = getMollieClient();
    await client.paymentRefunds.create({
      paymentId: order.molliePaymentId,
      amount: {
        currency: order.currency,
        value: centsToMollieAmount(order.amountCents),
      },
      description: `Admin refund: ${order.description}`,
    });
  } catch (err) {
    console.error(
      `[refund] Mollie refund failed for order ${order.id}`,
      err instanceof Error ? err.message : err,
    );
    redirect(`/admin/users/${userId}?refundError=mollie_failed`);
  }

  // Update order + user. Wrap in a transaction so credits + status flip
  // together. For non-credit orders we just mark refunded.
  const decrement =
    order.kind === "credits" && order.creditAmount && order.creditAmount > 0
      ? order.creditAmount
      : 0;

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "refunded", refundedAt: new Date() },
    });
    if (decrement > 0) {
      // Floor at 0: if the user already spent some/all credits, we
      // don't go negative. Audit-log captures the discrepancy.
      const u = await tx.user.findUnique({
        where: { id: userId },
        select: { storyCredits: true },
      });
      const before = u?.storyCredits ?? 0;
      const after = Math.max(0, before - decrement);
      if (before !== after) {
        await tx.user.update({
          where: { id: userId },
          data: { storyCredits: after },
        });
      }
    }
  });

  await logAdminAction({
    ...audit,
    action: "order.refund",
    targetType: "order",
    targetId: order.id,
    metadata: {
      userId,
      kind: order.kind,
      amountCents: order.amountCents,
      creditsDecrement: decrement,
      molliePaymentId: order.molliePaymentId,
    },
  });

  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?refunded=${order.id}`);
}

async function generateResetLinkAction(formData: FormData) {
  "use server";
  const { session, audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) return;
  const { token, expiresAt } = await createPasswordResetToken({
    userId,
    createdByAdminId: session.user.id,
  });
  const url = await buildResetUrl(token);
  await logAdminAction({
    ...audit,
    action: "password.reset_link_generated",
    targetType: "user",
    targetId: userId,
    metadata: { expiresAt: expiresAt.toISOString() },
  });
  revalidatePath(`/admin/users/${userId}`);
  redirect(
    `/admin/users/${userId}?resetLink=${encodeURIComponent(url)}&resetExp=${expiresAt.getTime()}`
  );
}

async function setPasswordAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  if (!userId) return;
  if (newPassword.length < 6) {
    redirect(`/admin/users/${userId}?pwError=too_short`);
  }
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    }),
  ]);
  await logAdminAction({
    ...audit,
    action: "password.set_directly",
    targetType: "user",
    targetId: userId,
  });
  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?pwSet=1`);
}

async function updateApprovalAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  const action = String(formData.get("action") ?? "");
  const creditsRaw = String(formData.get("credits") ?? "");
  if (!userId) return;

  let logAction: string | null = null;
  let logMetadata: Record<string, unknown> | undefined;

  if (action === "approve") {
    // The form asks for *extra* credits to grant on top of the starter
    // credit a new account already has from registration. parseInt of "0"
    // is a legitimate "no extra credits" answer, so we only fall back to 0
    // when the field is empty or non-numeric.
    const parsed = parseInt(creditsRaw, 10);
    const extraCredits = Math.max(0, Number.isFinite(parsed) ? parsed : 0);
    const beforeStatus = await prisma.user.findUnique({
      where: { id: userId },
      select: { status: true },
    });
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        status: "approved",
        ...(extraCredits > 0
          ? { storyCredits: { increment: extraCredits } }
          : {}),
      },
      select: { email: true, name: true, storyCredits: true },
    });
    logAction = "user.approve";
    logMetadata = { extraCredits };

    // Only send the welcome-on-approval mail when this is the *first*
    // approve — moving an already-approved user from suspended → approved
    // is handled by the unsuspend branch below and doesn't deserve a
    // "welcome" mail.
    if (beforeStatus?.status !== "approved") {
      try {
        const dashboardUrl = await buildAppUrl("/dashboard");
        const mail = await buildAccountApprovedMail({
          name: updated.name,
          credits: updated.storyCredits,
          dashboardUrl,
        });
        await sendMail({
          to: updated.email,
          toName: updated.name,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          tags: ["account-approved"],
        });
      } catch (mailError) {
        console.error(
          `[admin] account-approved mail failed for user ${userId}`,
          mailError instanceof Error ? mailError.message : mailError,
        );
      }
    }
  } else if (action === "suspend") {
    await prisma.user.update({
      where: { id: userId },
      data: { status: "suspended" },
    });
    logAction = "user.suspend";
  } else if (action === "unsuspend") {
    await prisma.user.update({
      where: { id: userId },
      data: { status: "approved" },
    });
    logAction = "user.unsuspend";
  } else if (action === "setCredits") {
    const credits = Math.max(0, parseInt(creditsRaw, 10) || 0);
    await prisma.user.update({
      where: { id: userId },
      data: { storyCredits: credits },
    });
    logAction = "user.set_credits";
    logMetadata = { credits };
  } else if (action === "addCredits") {
    const delta = Math.max(0, parseInt(creditsRaw, 10) || 0);
    await prisma.user.update({
      where: { id: userId },
      data: { storyCredits: { increment: delta } },
    });
    logAction = "user.add_credits";
    logMetadata = { delta };
  }

  if (logAction) {
    await logAdminAction({
      ...audit,
      action: logAction,
      targetType: "user",
      targetId: userId,
      metadata: logMetadata,
    });
  }

  revalidatePath(`/admin/users/${userId}`);
  // Approve/suspend/unsuspend verandert de pendingUsers-teller op het
  // dashboard. setCredits/addCredits niet — geen ramp om die ook te
  // invalideren, scheelt een if. updateTag (i.p.v. revalidateTag) is
  // Next 16's read-your-own-writes-variant voor server actions.
  updateTag(ADMIN_DASHBOARD_TAG);

  const savedKey: Record<string, string> = {
    approve: "approved",
    suspend: "suspended",
    unsuspend: "unsuspended",
    setCredits: "credits_set",
    addCredits: "credits_added",
  };
  if (savedKey[action]) {
    redirect(`/admin/users/${userId}?saved=${savedKey[action]}#tegoed`);
  }
}

async function setLandingPreviewSlotAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const storyId = String(formData.get("storyId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const raw = String(formData.get("slot") ?? "");
  if (!storyId || !userId) return;

  const VALID = ["girl-2", "girl-4", "boy-2", "boy-4"] as const;
  const slot = (VALID as readonly string[]).includes(raw) ? raw : null;

  // Only one story per slot — clear any other story holding this slot first.
  if (slot) {
    await prisma.story.updateMany({
      where: { landingPreviewSlot: slot, NOT: { id: storyId } },
      data: { landingPreviewSlot: null },
    });
  }

  await prisma.story.update({
    where: { id: storyId },
    data: { landingPreviewSlot: slot },
  });

  await logAdminAction({
    ...audit,
    action: slot ? "story.set_landing_slot" : "story.clear_landing_slot",
    targetType: "story",
    targetId: storyId,
    metadata: { slot, userId },
  });

  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/");
  // Homepage-voorbeelden en de plaatjesroute lezen uit de publieke cache.
  updateTag(PUBLIC_CONTENT_TAG);
  redirect(`/admin/users/${userId}?saved=preview#kindprofielen`);
}

async function deleteUserAction(formData: FormData) {
  "use server";
  const { session, audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  const emailConfirm = String(formData.get("emailConfirm") ?? "")
    .trim()
    .toLowerCase();
  if (!userId) return;

  if (userId === session.user.id) {
    redirect(`/admin/users/${userId}?delError=self`);
  }

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) redirect("/admin/users");

  if (target.role === "admin") {
    redirect(`/admin/users/${userId}?delError=admin_blocked`);
  }
  if (emailConfirm !== target.email.toLowerCase()) {
    redirect(`/admin/users/${userId}?delError=email_mismatch`);
  }

  // Gedeelde verwijderlogica (LoRA-cancel → storage → DB-cascade →
  // Brevo + AVG-restanten). Cleanup-stappen zijn best-effort en blokkeren
  // de delete nooit; alleen de DB-delete zelf kan falen.
  const cleanup = await hardDeleteUser(userId);

  // Log AFTER delete: the audit row should reflect "this happened",
  // not "this might happen" — and the row survives the user deletion
  // since there's no FK from audit to user.
  await logAdminAction({
    ...audit,
    action: "user.delete",
    targetType: "user",
    targetId: userId,
    metadata: {
      email: target.email,
      name: target.name,
      storageKeysRemoved: cleanup.storageRequested,
      storageKeysFailed: cleanup.storageFailed,
    },
  });

  redirect(`/admin/users?deleted=${encodeURIComponent(target.email)}`);
}

/**
 * Annuleer een lopend verwijderverzoek (30 dagen bedenktijd) namens de
 * klant — bv. na een telefoontje "ik wil toch blijven". Zelfde effect
 * als de "Herstel mijn account"-knop op /verwijdering.
 */
async function cancelDeletionRequestAction(formData: FormData) {
  "use server";
  const { audit } = await requireAdminWithIdentity();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) return;

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, deletionRequestedAt: true },
  });
  if (!target?.deletionRequestedAt) {
    revalidatePath(`/admin/users/${userId}`);
    return;
  }

  await prisma.user.update({
    where: { id: userId },
    data: { deletionRequestedAt: null },
  });

  await logAdminAction({
    ...audit,
    action: "user.deletion_cancelled",
    targetType: "user",
    targetId: userId,
    metadata: {
      email: target.email,
      deletionRequestedAt: target.deletionRequestedAt.toISOString(),
    },
  });

  revalidatePath(`/admin/users/${userId}`);
}

// ── Styling helpers ────────────────────────────────────────────

const sectionStyle: React.CSSProperties = {
  marginTop: 48,
  paddingTop: 36,
  borderTop: `1px solid ${V2.paperShade}`,
};

const sectionTitleStyle: React.CSSProperties = {
  fontFamily: V2.display,
  fontWeight: 300,
  fontSize: 26,
  margin: 0,
  letterSpacing: -0.5,
  color: V2.ink,
};

const sectionMetaStyle: React.CSSProperties = {
  fontFamily: V2.body,
  fontStyle: "italic",
  fontSize: 14,
  color: V2.inkMute,
  margin: "6px 0 0",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 0",
  border: "none",
  borderBottom: `1px solid ${V2.paperShade}`,
  background: "transparent",
  fontSize: 15,
  fontFamily: V2.body,
  color: V2.ink,
  outline: "none",
};

const selectStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 0",
  border: "none",
  borderBottom: `1px solid ${V2.paperShade}`,
  background: "transparent",
  fontSize: 15,
  fontFamily: V2.body,
  color: V2.ink,
  outline: "none",
};

const fieldLabelStyle: React.CSSProperties = {
  fontFamily: V2.ui,
  fontSize: 11,
  fontWeight: 500,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: V2.inkMute,
  display: "block",
  marginBottom: 4,
};

/** Meldingen na opslaan. `section` is het anker waar de action naar
 *  terugstuurt, zodat de melding in beeld staat bij wat je net deed. */
const SAVED_FLASH: Record<string, { section: string; text: string }> = {
  approved: { section: "tegoed", text: "Account goedgekeurd." },
  suspended: { section: "tegoed", text: "Account opgeschort." },
  unsuspended: { section: "tegoed", text: "Opschorting opgeheven." },
  credits_set: { section: "tegoed", text: "Tegoed ingesteld." },
  credits_added: { section: "tegoed", text: "Tegoed toegevoegd." },
  subscription: { section: "abonnement", text: "Abonnement opgeslagen." },
  subscription_deleted: { section: "abonnement", text: "Abonnement verwijderd." },
  preview: {
    section: "kindprofielen",
    text: "Voorbeeldplek op de homepage bijgewerkt.",
  },
  note_deleted: { section: "notities", text: "Notitie verwijderd." },
};

function SectionSaved({ saved, section }: { saved?: string; section: string }) {
  const flash = saved ? SAVED_FLASH[saved] : undefined;
  if (!flash || flash.section !== section) return null;
  return <FlashSaved>{flash.text}</FlashSaved>;
}

function FlashSaved({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      style={{
        marginBottom: 20,
        padding: "14px 20px",
        background: "rgba(201,169,97,0.14)",
        borderLeft: `2px solid ${V2.gold}`,
        fontFamily: V2.body,
        fontSize: 14,
        color: V2.ink,
      }}
    >
      {children}
    </div>
  );
}

function FlashError({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        marginBottom: 20,
        padding: "14px 20px",
        background: "rgba(196,165,168,0.18)",
        borderLeft: `2px solid ${V2.heart}`,
        fontFamily: V2.body,
        fontSize: 14,
        color: V2.ink,
      }}
    >
      {children}
    </div>
  );
}

function StatusPill({ status, role }: { status: string; role: string }) {
  if (role === "admin") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 14px",
          background: V2.ink,
          color: V2.paper,
          fontFamily: V2.ui,
          fontSize: 11,
          fontWeight: 500,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        Admin
      </span>
    );
  }
  if (status === "approved") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 14px",
          background: V2.paperDeep,
          color: V2.ink,
          fontFamily: V2.ui,
          fontSize: 11,
          fontWeight: 500,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        <IconV2 name="check" size={12} color={V2.ink} /> Goedgekeurd
      </span>
    );
  }
  if (status === "suspended") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "5px 14px",
          background: "rgba(196,165,168,0.2)",
          color: V2.heart,
          fontFamily: V2.ui,
          fontSize: 11,
          fontWeight: 500,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        Opgeschort
      </span>
    );
  }
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "5px 14px",
        background: V2.goldSoft,
        color: V2.goldDeep,
        fontFamily: V2.ui,
        fontSize: 11,
        fontWeight: 500,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
      }}
    >
      Wacht op goedkeuring
    </span>
  );
}

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    resetLink?: string;
    resetExp?: string;
    pwSet?: string;
    pwError?: string;
    delError?: string;
    refunded?: string;
    refundError?: string;
    saved?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      subscription: true,
      children: {
        include: {
          stories: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              title: true,
              setting: true,
              status: true,
              isFavorite: true,
              language: true,
              createdAt: true,
              landingPreviewSlot: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      adminNotes: {
        include: { author: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!user) notFound();

  const totalStories = user.children.reduce(
    (sum, c) => sum + c.stories.length,
    0
  );

  // Bestellingen — laatste 50 voor de "Bestellingen / refund"-sectie.
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  // E-maillogboek — laatste 50 verzendpogingen. Match op userId én op
  // toEmail, zodat mails van vóór (of zonder) account-koppeling ook
  // zichtbaar zijn.
  const emailLogs = await prisma.emailLog.findMany({
    where: { OR: [{ userId: user.id }, { toEmail: user.email }] },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  // Echt totaal voor de sectiekop — de lijst hierboven is gecapt op 50.
  const emailLogTotal = await prisma.emailLog.count({
    where: { OR: [{ userId: user.id }, { toEmail: user.email }] },
  });

  // Plan-catalog voor de admin-abonnement-dropdown. Toont elke actieve
  // SubscriptionPlan + houdt het huidige plan altijd in de lijst — ook
  // als het inmiddels gedeactiveerd is, anders verlies je de selectie.
  const subscriptionPlanCatalog = await prisma.subscriptionPlan.findMany({
    where: {
      OR: [
        { active: true },
        ...(user.subscription?.plan && user.subscription.plan !== "free"
          ? [{ code: user.subscription.plan }]
          : []),
      ],
    },
    orderBy: { sortOrder: "asc" },
    select: { code: true, name: true, priceCents: true, interval: true },
  });

  const session = await auth();
  const adminNav = ADMIN_NAV.map((n) => ({
    ...n,
    active: n.href === "/admin/users",
  }));

  return (
    <AdminShell
      section="Klanten"
      eyebrow={user.email}
      title={user.name}
      nav={adminNav}
      adminEmail={session?.user?.email ?? undefined}
      actions={
        <Link
          href="/admin/users"
          style={{
            fontFamily: "var(--font-inter), system-ui, sans-serif",
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            padding: "8px 14px",
            border: `1px solid ${V2.paperShade}`,
            color: V2.ink,
            textDecoration: "none",
            background: V2.paper,
          }}
        >
          ← Terug naar overzicht
        </Link>
      }
    >
      {/* Status row */}
      <div style={{ marginBottom: 32 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            marginTop: 4,
          }}
        >
          <StatusPill status={user.status} role={user.role} />
          {user.role !== "admin" && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "5px 14px",
                background: V2.goldSoft,
                color: V2.goldDeep,
                fontFamily: V2.ui,
                fontSize: 11,
                fontWeight: 500,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              {user.storyCredits} verhalen beschikbaar
            </span>
          )}
          {user.role === "admin" && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "5px 14px",
                background: V2.night,
                color: V2.gold,
                fontFamily: V2.ui,
                fontSize: 11,
                fontWeight: 500,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              Admin · onbeperkt
            </span>
          )}
          {user.deletionRequestedAt && (
            <>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "5px 14px",
                  background: "rgba(196,165,168,0.2)",
                  color: V2.heart,
                  fontFamily: V2.ui,
                  fontSize: 11,
                  fontWeight: 500,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                }}
              >
                Verwijdering aangevraagd op{" "}
                {user.deletionRequestedAt.toLocaleDateString("nl-NL", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}{" "}
                — definitief op{" "}
                {new Date(
                  user.deletionRequestedAt.getTime() + 30 * 86_400_000,
                ).toLocaleDateString("nl-NL", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
              <form
                action={cancelDeletionRequestAction}
                style={{ display: "inline-flex", margin: 0 }}
              >
                <input type="hidden" name="userId" value={user.id} />
                <EBtnSubmit kind="ghost" size="sm" pendingLabel="Bezig…">
                  Verwijdering annuleren
                </EBtnSubmit>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Goedkeuring & tegoed */}
      {user.role !== "admin" && (
        <section id="tegoed" style={{ ...sectionStyle, scrollMarginTop: 24 }}>
          <SectionSaved saved={query.saved} section="tegoed" />
          <div style={{ marginBottom: 24 }}>
            <h2 style={sectionTitleStyle}>
              Goedkeuring & <span style={{ fontStyle: "italic" }}>tegoed</span>
            </h2>
            <p style={sectionMetaStyle}>
              Status wijzigen of verhalen-tegoed aanpassen
            </p>
          </div>

          {user.status === "pending" && user.role !== "admin" && (
            <div
              style={{
                marginBottom: 24,
                padding: "20px 24px",
                background: V2.goldSoft,
                borderLeft: `3px solid ${V2.goldDeep}`,
              }}
            >
              <p
                style={{
                  fontFamily: V2.body,
                  fontSize: 14,
                  color: V2.ink,
                  margin: "0 0 16px",
                  lineHeight: 1.5,
                }}
              >
                Deze gebruiker wacht op goedkeuring. Stel een startbedrag aan
                verhalen in en keur goed.
              </p>
              <form
                action={updateApprovalAction}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                  gap: 20,
                }}
              >
                <input type="hidden" name="userId" value={user.id} />
                <input type="hidden" name="action" value="approve" />
                <div style={{ minWidth: 120 }}>
                  <label style={fieldLabelStyle}>Extra start-tegoed</label>
                  <input
                    name="credits"
                    type="number"
                    min={0}
                    defaultValue={0}
                    style={{
                      ...inputStyle,
                      borderBottomColor: V2.goldDeep,
                    }}
                  />
                </div>
                <EBtnSubmit kind="primary" size="sm" pendingLabel="Bezig…">
                  Goedkeuren →
                </EBtnSubmit>
              </form>
            </div>
          )}

          <div
            style={{
              display: "grid",
              gap: 32,
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            }}
          >
            <form action={updateApprovalAction}>
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="action" value="setCredits" />
              <p
                style={{
                  fontFamily: V2.body,
                  fontStyle: "italic",
                  fontSize: 13,
                  color: V2.inkMute,
                  margin: "0 0 12px",
                }}
              >
                Zet verhalen-tegoed op exact dit getal.
              </p>
              <div
                style={{
                  display: "flex",
                  gap: 16,
                  alignItems: "flex-end",
                }}
              >
                <div style={{ flex: 1 }}>
                  <label style={fieldLabelStyle}>Tegoed</label>
                  <input
                    name="credits"
                    type="number"
                    min={0}
                    defaultValue={user.storyCredits}
                    style={inputStyle}
                  />
                </div>
                <EBtnSubmit kind="primary" size="sm" pendingLabel="Bezig…">
                  Instellen
                </EBtnSubmit>
              </div>
            </form>

            <form action={updateApprovalAction}>
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="action" value="addCredits" />
              <p
                style={{
                  fontFamily: V2.body,
                  fontStyle: "italic",
                  fontSize: 13,
                  color: V2.inkMute,
                  margin: "0 0 12px",
                }}
              >
                Extra verhalen bij huidige tegoed optellen.
              </p>
              <div
                style={{
                  display: "flex",
                  gap: 16,
                  alignItems: "flex-end",
                }}
              >
                <div style={{ flex: 1 }}>
                  <label style={fieldLabelStyle}>Toevoegen</label>
                  <input
                    name="credits"
                    type="number"
                    min={1}
                    defaultValue={5}
                    style={inputStyle}
                  />
                </div>
                <EBtnSubmit kind="ghost" size="sm" pendingLabel="Bezig…">
                  <IconV2 name="plus" size={14} /> Toevoegen
                </EBtnSubmit>
              </div>
            </form>
          </div>

          <div
            style={{
              marginTop: 24,
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            {user.status === "approved" && (
              <form action={updateApprovalAction}>
                <input type="hidden" name="userId" value={user.id} />
                <input type="hidden" name="action" value="suspend" />
                <EBtnSubmit
                  kind="ghost"
                  size="sm"
                  pendingLabel="Bezig…"
                  confirm={`${user.email} opschorten? De klant kan dan niet meer inloggen tot je de opschorting opheft.`}
                  style={{
                    color: V2.heart,
                    border: `1px solid ${V2.heart}`,
                  }}
                >
                  Opschorten
                </EBtnSubmit>
              </form>
            )}
            {user.status === "suspended" && (
              <form action={updateApprovalAction}>
                <input type="hidden" name="userId" value={user.id} />
                <input type="hidden" name="action" value="unsuspend" />
                <EBtnSubmit kind="ghost" size="sm" pendingLabel="Bezig…">
                  <IconV2 name="check" size={14} /> Opschorting opheffen
                </EBtnSubmit>
              </form>
            )}
          </div>
        </section>
      )}

      {/* Accountgegevens */}
      <section style={sectionStyle}>
        <div style={{ marginBottom: 24 }}>
          <h2 style={sectionTitleStyle}>Accountgegevens</h2>
        </div>
        <dl
          style={{
            display: "grid",
            gap: 24,
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            margin: 0,
          }}
        >
          <InfoRow label="ID" value={user.id} mono />
          <InfoRow label="Rol" value={user.role} capitalize />
          <InfoRow label="Taal" value={user.locale} />
          <InfoRow label="Aangemaakt" value={formatDateTime(user.createdAt)} mono />
          <InfoRow
            label="Bron aanmelding"
            value={
              [user.signupSource, user.signupMedium, user.signupCampaign]
                .filter(Boolean)
                .join(" · ") || "Direct / onbekend"
            }
          />
          <InfoRow label="Laatste update" value={formatDateTime(user.updatedAt)} mono />
          <InfoRow label="Laatste login" value={formatDateTime(user.lastLoginAt)} mono />
          <InfoRow label="Kindprofielen" value={user.children.length} mono />
          <InfoRow label="Verhalen totaal" value={totalStories} mono />
          <InfoRow label="Telefoon" value={user.phone ?? "-"} />
          <div style={{ gridColumn: "1 / -1" }}>
            <dt style={fieldLabelStyle}>Adres</dt>
            <dd
              style={{
                fontFamily: V2.body,
                fontSize: 15,
                color: V2.ink,
                margin: "4px 0 0",
                lineHeight: 1.5,
              }}
            >
              {user.street || user.city ? (
                <>
                  {user.street} {user.houseNumber}
                  {user.street && <br />}
                  {user.postalCode} {user.city}
                  {user.country && <>, {user.country}</>}
                </>
              ) : (
                <span style={{ fontStyle: "italic", color: V2.inkMute }}>-</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {/* Wachtwoord */}
      <section style={sectionStyle}>
        <div style={{ marginBottom: 24 }}>
          <h2 style={sectionTitleStyle}>Wachtwoord</h2>
          <p style={sectionMetaStyle}>
            Reset-link genereren of direct een wachtwoord instellen
          </p>
        </div>

        {query.pwSet === "1" && (
          <FlashSaved>
            Wachtwoord ingesteld. Alle bestaande reset-links zijn
            geïnvalideerd.
          </FlashSaved>
        )}
        {query.pwError === "too_short" && (
          <FlashError>Wachtwoord moet minimaal 6 tekens zijn</FlashError>
        )}
        {query.resetLink && (
          <div
            style={{
              marginBottom: 24,
              padding: "20px 24px",
              background: V2.paperDeep,
              borderLeft: `2px solid ${V2.ink}`,
            }}
          >
            <p
              style={{
                fontFamily: V2.ui,
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: V2.ink,
                margin: "0 0 10px",
              }}
            >
              Reset-link gegenereerd · 24u geldig
            </p>
            <p
              style={{
                fontFamily: V2.mono,
                fontSize: 12,
                wordBreak: "break-all",
                background: V2.paper,
                border: `1px solid ${V2.paperShade}`,
                padding: "10px 12px",
                margin: "0 0 10px",
                color: V2.ink,
              }}
            >
              {query.resetLink}
            </p>
            <p
              style={{
                fontFamily: V2.body,
                fontStyle: "italic",
                fontSize: 13,
                color: V2.inkMute,
                margin: 0,
              }}
            >
              Stuur deze link handmatig naar de klant. Na gebruik of verval
              werkt hij niet meer.
            </p>
          </div>
        )}

        <div
          style={{
            display: "grid",
            gap: 32,
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          }}
        >
          <form action={generateResetLinkAction}>
            <input type="hidden" name="userId" value={user.id} />
            <p
              style={{
                fontFamily: V2.body,
                fontStyle: "italic",
                fontSize: 13,
                color: V2.inkMute,
                margin: "0 0 16px",
              }}
            >
              Genereer een eenmalige reset-link voor de klant (aanbevolen).
            </p>
            <EBtnSubmit kind="ghost" size="md" pendingLabel="Genereren…">
              Reset-link genereren →
            </EBtnSubmit>
          </form>

          <form action={setPasswordAction}>
            <input type="hidden" name="userId" value={user.id} />
            <p
              style={{
                fontFamily: V2.body,
                fontStyle: "italic",
                fontSize: 13,
                color: V2.inkMute,
                margin: "0 0 12px",
              }}
            >
              Of stel direct een wachtwoord in (min. 6 tekens).
            </p>
            <div style={{ marginBottom: 16 }}>
              <label style={fieldLabelStyle}>Nieuw wachtwoord</label>
              <input
                name="newPassword"
                type="password"
                required
                minLength={6}
                placeholder="••••••"
                style={inputStyle}
              />
            </div>
            <EBtnSubmit kind="primary" size="md" pendingLabel="Instellen…">
              Wachtwoord instellen →
            </EBtnSubmit>
          </form>
        </div>
      </section>

      {/* Abonnement */}
      <section id="abonnement" style={{ ...sectionStyle, scrollMarginTop: 24 }}>
        <SectionSaved saved={query.saved} section="abonnement" />
        <div
          style={{
            marginBottom: 24,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={sectionTitleStyle}>Abonnement</h2>
            <p style={sectionMetaStyle}>
              Handmatig toekennen — bypassed Mollie. Voor comp-abonnementen,
              support-credits en testen. Echte betaalde abonnementen lopen
              via /subscribe en zetten zichzelf op.
            </p>
          </div>
        </div>
        <form
          action={saveSubscriptionAction}
          style={{
            display: "grid",
            gap: 24,
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            alignItems: "flex-end",
          }}
        >
          <input type="hidden" name="userId" value={user.id} />
          <div>
            <label style={fieldLabelStyle}>Plan</label>
            <select
              name="plan"
              defaultValue={user.subscription?.plan ?? "free"}
              style={selectStyle}
            >
              <option value="free">Free (geen abonnement)</option>
              {subscriptionPlanCatalog.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} (€{(p.priceCents / 100).toFixed(2)} / {p.interval})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={fieldLabelStyle}>Status</label>
            <select
              name="status"
              defaultValue={user.subscription?.status ?? "active"}
              style={selectStyle}
            >
              <option value="active">Active</option>
              <option value="trialing">Trialing</option>
              <option value="cancelled">Cancelled</option>
              <option value="expired">Expired</option>
            </select>
          </div>
          <div>
            <label style={fieldLabelStyle}>Eindigt op</label>
            <input
              type="date"
              name="endsAt"
              defaultValue={
                user.subscription?.endsAt
                  ? user.subscription.endsAt.toISOString().slice(0, 10)
                  : ""
              }
              style={inputStyle}
            />
          </div>
          <div>
            <EBtnSubmit kind="primary" size="md" pendingLabel="Opslaan…">
              Opslaan →
            </EBtnSubmit>
          </div>
        </form>
        {user.subscription && (
          <form action={deleteSubscriptionAction} style={{ marginTop: 16 }}>
            <input type="hidden" name="userId" value={user.id} />
            <EBtnSubmit
              kind="ghost"
              size="sm"
              pendingLabel="Bezig…"
              confirm="Abonnement van deze klant verwijderen? Dit loopt niet via Mollie en kan niet ongedaan worden gemaakt."
              style={{
                background: "transparent",
                border: "none",
                padding: 0,
                color: V2.inkMute,
                textDecoration: "underline",
                textUnderlineOffset: 3,
                minHeight: "auto",
              }}
            >
              Abonnement verwijderen
            </EBtnSubmit>
          </form>
        )}
        {user.subscription && (
          <p
            style={{
              marginTop: 16,
              fontFamily: V2.body,
              fontStyle: "italic",
              fontSize: 13,
              color: V2.inkMute,
            }}
          >
            Gestart op {formatDate(user.subscription.startedAt)}
            {user.subscription.cancelledAt &&
              ` · geannuleerd op ${formatDate(user.subscription.cancelledAt)}`}
          </p>
        )}
      </section>

      {/* Bestellingen / refunds */}
      <section style={sectionStyle}>
        <div style={{ marginBottom: 24 }}>
          <h2 style={sectionTitleStyle}>Bestellingen</h2>
          <p style={sectionMetaStyle}>
            Betalingen via Mollie. Bij een paid credit-order kun je
            terugboeken — credits worden dan ook van de gebruiker afgetrokken
            (gefloord op 0 als ze al uitgegeven zijn).
          </p>
        </div>

        {query.refunded && (
          <div
            style={{
              padding: "10px 14px",
              background: "rgba(42,157,140,0.1)",
              borderLeft: `2px solid ${V2.goldDeep}`,
              fontFamily: V2.body,
              fontSize: 13,
              color: V2.ink,
              marginBottom: 16,
            }}
          >
            Order {query.refunded} is teruggeboekt.
          </div>
        )}
        {query.refundError && (
          <div
            style={{
              padding: "10px 14px",
              background: "rgba(196,165,168,0.18)",
              borderLeft: `2px solid ${V2.heart}`,
              fontFamily: V2.body,
              fontSize: 13,
              color: V2.ink,
              marginBottom: 16,
            }}
          >
            Refund mislukt:{" "}
            {{
              not_found: "order niet gevonden",
              mismatch: "order hoort niet bij deze gebruiker",
              already_refunded: "deze order is al teruggeboekt",
              not_paid: "alleen betaalde orders kunnen worden teruggeboekt",
              no_mollie_id: "deze order heeft geen Mollie-payment-id",
              mollie_failed:
                "Mollie weigerde de refund — check de logs of Mollie-dashboard",
            }[query.refundError] ?? query.refundError}
          </div>
        )}

        {orders.length === 0 ? (
          <p
            style={{
              fontFamily: V2.body,
              fontStyle: "italic",
              fontSize: 14,
              color: V2.inkMute,
              margin: 0,
            }}
          >
            Nog geen bestellingen.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                minWidth: 720,
                borderCollapse: "collapse",
                fontFamily: V2.body,
                fontSize: 14,
              }}
            >
              <thead>
                <tr>
                  {["Datum", "Soort", "Omschrijving", "Bedrag", "Status", ""].map(
                    (h) => (
                      <th
                        key={h}
                        style={{
                          fontFamily: V2.ui,
                          fontSize: 11,
                          fontWeight: 500,
                          letterSpacing: "0.1em",
                          textTransform: "uppercase",
                          color: V2.inkMute,
                          padding: "12px 14px",
                          textAlign: "left",
                          background: V2.paperDeep,
                          borderBottom: `1px solid ${V2.paperShade}`,
                        }}
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const refundable = o.status === "paid" && !!o.molliePaymentId;
                  return (
                    <tr key={o.id}>
                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${V2.paperShade}`,
                          fontFamily: V2.mono,
                          fontSize: 12,
                          color: V2.inkSoft,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatDateTime(o.createdAt)}
                      </td>
                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${V2.paperShade}`,
                          fontFamily: V2.mono,
                          fontSize: 12,
                          color: V2.ink,
                        }}
                      >
                        {o.kind}
                      </td>
                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${V2.paperShade}`,
                          color: V2.ink,
                          maxWidth: 320,
                        }}
                      >
                        <div>{o.description}</div>
                        {o.kind === "credits" && o.creditAmount ? (
                          <div
                            style={{
                              fontFamily: V2.mono,
                              fontSize: 11,
                              color: V2.inkMute,
                              marginTop: 3,
                            }}
                          >
                            {o.creditAmount} credit{o.creditAmount === 1 ? "" : "s"}
                          </div>
                        ) : null}
                      </td>
                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${V2.paperShade}`,
                          fontFamily: V2.mono,
                          fontSize: 13,
                          color: V2.ink,
                          whiteSpace: "nowrap",
                        }}
                      >
                        €{(o.amountCents / 100).toFixed(2).replace(".", ",")}
                      </td>
                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${V2.paperShade}`,
                        }}
                      >
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 10px",
                            background:
                              o.status === "paid"
                                ? "rgba(42,157,140,0.12)"
                                : o.status === "refunded"
                                  ? "rgba(196,165,168,0.18)"
                                  : V2.paperDeep,
                            color:
                              o.status === "paid"
                                ? V2.goldDeep
                                : o.status === "refunded"
                                  ? V2.heart
                                  : V2.inkMute,
                            fontFamily: V2.ui,
                            fontSize: 11,
                            fontWeight: 500,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                          }}
                        >
                          {o.status}
                        </span>
                      </td>
                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${V2.paperShade}`,
                          textAlign: "right",
                        }}
                      >
                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 14,
                          }}
                        >
                          {(o.status === "paid" ||
                            o.status === "refunded") && (
                            <a
                              href={`/api/orders/${o.id}/factuur`}
                              download
                              style={{
                                fontFamily: V2.ui,
                                fontSize: 13,
                                color: V2.goldDeep,
                                textDecoration: "underline",
                                textUnderlineOffset: 3,
                                whiteSpace: "nowrap",
                              }}
                            >
                              Factuur
                            </a>
                          )}
                          {refundable && (
                            <form action={refundOrderAction}>
                              <input type="hidden" name="userId" value={user.id} />
                              <input type="hidden" name="orderId" value={o.id} />
                              <EBtnSubmit
                                kind="ghost"
                                size="sm"
                                pendingLabel="Bezig…"
                                confirm="Deze betaling terugboeken via Mollie? Het geld gaat terug naar de klant en dit kan niet ongedaan worden gemaakt."
                              >
                                Refund
                              </EBtnSubmit>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* E-maillogboek */}
      <section style={sectionStyle}>
        <div style={{ marginBottom: 24 }}>
          <h2 style={sectionTitleStyle}>
            E-mails{" "}
            <span
              style={{
                fontFamily: V2.mono,
                fontSize: 16,
                color: V2.inkMute,
                letterSpacing: "0.08em",
                marginLeft: 8,
              }}
            >
              · {emailLogTotal}
            </span>
          </h2>
          <p style={sectionMetaStyle}>
            Transactionele mails via Brevo — de laatste 50 verzendpogingen
            aan dit account of e-mailadres.
          </p>
        </div>
        {emailLogs.length === 0 ? (
          <p
            style={{
              fontFamily: V2.body,
              fontStyle: "italic",
              fontSize: 14,
              color: V2.inkMute,
              margin: 0,
            }}
          >
            Nog geen e-mails gelogd — het logboek registreert alleen mails
            die vanaf nu verstuurd worden.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                minWidth: 560,
                borderCollapse: "collapse",
                fontFamily: V2.body,
                fontSize: 14,
              }}
            >
              <thead>
                <tr>
                  {["Datum", "Mail", "Status"].map((h) => (
                    <th
                      key={h}
                      style={{
                        fontFamily: V2.ui,
                        fontSize: 11,
                        fontWeight: 500,
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        color: V2.inkMute,
                        padding: "12px 14px",
                        textAlign: "left",
                        background: V2.paperDeep,
                        borderBottom: `1px solid ${V2.paperShade}`,
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {emailLogs.map((log) => (
                  <tr key={log.id}>
                    <td
                      style={{
                        padding: "12px 14px",
                        borderBottom: `1px solid ${V2.paperShade}`,
                        fontFamily: V2.mono,
                        fontSize: 12,
                        color: V2.inkSoft,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td
                      style={{
                        padding: "12px 14px",
                        borderBottom: `1px solid ${V2.paperShade}`,
                        color: V2.ink,
                        maxWidth: 380,
                      }}
                    >
                      {log.templateCode ? (
                        <>
                          <div
                            style={{
                              fontFamily: V2.mono,
                              fontSize: 12,
                            }}
                          >
                            {log.templateCode}
                          </div>
                          <div
                            style={{
                              fontFamily: V2.mono,
                              fontSize: 11,
                              color: V2.inkMute,
                              marginTop: 3,
                            }}
                          >
                            {log.subject}
                          </div>
                        </>
                      ) : (
                        <div>{log.subject}</div>
                      )}
                    </td>
                    <td
                      style={{
                        padding: "12px 14px",
                        borderBottom: `1px solid ${V2.paperShade}`,
                      }}
                    >
                      <span
                        style={{
                          display: "inline-block",
                          padding: "3px 10px",
                          background:
                            log.status === "sent"
                              ? "rgba(42,157,140,0.12)"
                              : log.status === "failed"
                                ? "rgba(196,165,168,0.18)"
                                : V2.paperDeep,
                          color:
                            log.status === "sent"
                              ? V2.goldDeep
                              : log.status === "failed"
                                ? V2.heart
                                : V2.inkMute,
                          fontFamily: V2.ui,
                          fontSize: 11,
                          fontWeight: 500,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                        }}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Kindprofielen */}
      <section id="kindprofielen" style={{ ...sectionStyle, scrollMarginTop: 24 }}>
        <SectionSaved saved={query.saved} section="kindprofielen" />
        <div style={{ marginBottom: 24 }}>
          <h2 style={sectionTitleStyle}>
            Kindprofielen{" "}
            <span
              style={{
                fontFamily: V2.mono,
                fontSize: 16,
                color: V2.inkMute,
                letterSpacing: "0.08em",
                marginLeft: 8,
              }}
            >
              · {user.children.length}
            </span>
          </h2>
        </div>
        {user.children.length === 0 ? (
          <p
            style={{
              fontFamily: V2.body,
              fontStyle: "italic",
              fontSize: 14,
              color: V2.inkMute,
            }}
          >
            Geen kindprofielen.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {user.children.map((child) => (
              <div
                key={child.id}
                style={{
                  background: V2.paper,
                  border: `1px solid ${V2.paperShade}`,
                  padding: "20px 24px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 16,
                    marginBottom: 12,
                  }}
                >
                  <div>
                    <h3
                      style={{
                        fontFamily: V2.display,
                        fontWeight: 300,
                        fontSize: 22,
                        letterSpacing: -0.3,
                        margin: 0,
                        color: V2.ink,
                      }}
                    >
                      <span style={{ fontStyle: "italic" }}>{child.name}</span>
                    </h3>
                    <p
                      style={{
                        fontFamily: V2.mono,
                        fontSize: 12,
                        color: V2.inkMute,
                        letterSpacing: "0.04em",
                        margin: "6px 0 0",
                      }}
                    >
                      {calculateAge(child.dateOfBirth)} jaar ·{" "}
                      {child.gender === "boy"
                        ? "jongen"
                        : child.gender === "girl"
                          ? "meisje"
                          : "kind"}{" "}
                      · geboren {formatDate(child.dateOfBirth)} ·{" "}
                      {child.stories.length} verhalen
                    </p>
                    {child.interests.length > 0 && (
                      <p
                        style={{
                          fontFamily: V2.body,
                          fontStyle: "italic",
                          fontSize: 13,
                          color: V2.inkSoft,
                          margin: "6px 0 0",
                        }}
                      >
                        Interesses: {child.interests.join(", ")}
                      </p>
                    )}
                  </div>
                  {child.approvedPreviewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={toDisplayUrl(child.approvedPreviewUrl) ?? undefined}
                      alt={`Character ${child.name}`}
                      style={{
                        height: 64,
                        width: 64,
                        objectFit: "cover",
                        border: `1px solid ${V2.paperShade}`,
                      }}
                    />
                  )}
                </div>
                {child.stories.length > 0 && (
                  <details style={{ marginTop: 12 }}>
                    <summary
                      style={{
                        cursor: "pointer",
                        fontFamily: V2.ui,
                        fontSize: 12,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: V2.inkMute,
                      }}
                    >
                      Verhalen ({child.stories.length})
                    </summary>
                    <ul
                      style={{
                        listStyle: "none",
                        padding: 0,
                        margin: "12px 0 0",
                      }}
                    >
                      {child.stories.map((s) => (
                        <li
                          key={s.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            padding: "10px 0",
                            borderBottom: `1px solid ${V2.paperShade}`,
                            fontFamily: V2.body,
                            fontSize: 14,
                            flexWrap: "wrap",
                          }}
                        >
                          <span style={{ flex: "1 1 260px", minWidth: 0 }}>
                            {s.isFavorite && (
                              <IconV2
                                name="heart"
                                size={12}
                                color={V2.heart}
                                filled
                              />
                            )}{" "}
                            {s.title}
                            <span
                              style={{
                                fontFamily: V2.mono,
                                fontSize: 12,
                                color: V2.inkMute,
                                marginLeft: 8,
                                letterSpacing: "0.04em",
                              }}
                            >
                              · {s.setting} · {s.status} ·{" "}
                              {formatDate(s.createdAt)}
                            </span>
                          </span>
                          {user.role === "admin" && (
                            <form
                              action={setLandingPreviewSlotAction}
                              style={{
                                display: "flex",
                                gap: 6,
                                alignItems: "center",
                              }}
                            >
                              <input
                                type="hidden"
                                name="storyId"
                                value={s.id}
                              />
                              <input
                                type="hidden"
                                name="userId"
                                value={user.id}
                              />
                              <select
                                name="slot"
                                defaultValue={s.landingPreviewSlot ?? ""}
                                style={{
                                  fontFamily: V2.ui,
                                  fontSize: 12,
                                  padding: "4px 6px",
                                  background: V2.paper,
                                  border: `1px solid ${V2.paperShade}`,
                                  color: V2.ink,
                                }}
                                aria-label="Landing preview slot"
                              >
                                <option value="">Geen preview</option>
                                <option value="girl-2">Landing · meisje 2</option>
                                <option value="girl-4">Landing · meisje 4</option>
                                <option value="boy-2">Landing · jongen 2</option>
                                <option value="boy-4">Landing · jongen 4</option>
                              </select>
                              <PendingButton
                                size="sm"
                                pendingLabel="…"
                                style={{ fontSize: 11, padding: "5px 10px" }}
                              >
                                Zet
                              </PendingButton>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Admin-notities */}
      <section id="notities" style={{ ...sectionStyle, scrollMarginTop: 24 }}>
        <SectionSaved saved={query.saved} section="notities" />
        <div style={{ marginBottom: 24 }}>
          <h2 style={sectionTitleStyle}>
            Admin-notities{" "}
            <span
              style={{
                fontFamily: V2.mono,
                fontSize: 16,
                color: V2.inkMute,
                letterSpacing: "0.08em",
                marginLeft: 8,
              }}
            >
              · {user.adminNotes.length}
            </span>
          </h2>
        </div>
        <form
          action={addNoteAction}
          style={{
            display: "flex",
            gap: 16,
            alignItems: "flex-end",
            marginBottom: 24,
          }}
        >
          <input type="hidden" name="userId" value={user.id} />
          <div style={{ flex: 1 }}>
            <label style={fieldLabelStyle}>Nieuwe notitie</label>
            <input
              name="content"
              required
              placeholder="Notitie toevoegen..."
              style={inputStyle}
            />
          </div>
          <EBtnSubmit kind="primary" size="sm" pendingLabel="Bezig…">
            <IconV2 name="plus" size={14} /> Toevoegen
          </EBtnSubmit>
        </form>
        {user.adminNotes.length === 0 ? (
          <p
            style={{
              fontFamily: V2.body,
              fontStyle: "italic",
              fontSize: 14,
              color: V2.inkMute,
            }}
          >
            Nog geen notities.
          </p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            {user.adminNotes.map((note) => (
              <li
                key={note.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 16,
                  padding: "16px 20px",
                  background: V2.paper,
                  border: `1px solid ${V2.paperShade}`,
                }}
              >
                <div style={{ flex: 1 }}>
                  <p
                    style={{
                      fontFamily: V2.body,
                      fontSize: 15,
                      color: V2.ink,
                      margin: 0,
                      lineHeight: 1.5,
                    }}
                  >
                    {note.content}
                  </p>
                  <p
                    style={{
                      fontFamily: V2.mono,
                      fontSize: 11,
                      color: V2.inkMute,
                      margin: "8px 0 0",
                      letterSpacing: "0.04em",
                    }}
                  >
                    {note.author.name} · {formatDateTime(note.createdAt)}
                  </p>
                </div>
                <form action={deleteNoteAction}>
                  <input type="hidden" name="noteId" value={note.id} />
                  <input type="hidden" name="userId" value={user.id} />
                  <PendingButton
                    variant="ghost"
                    size="sm"
                    pendingLabel="…"
                    confirm="Deze notitie verwijderen?"
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      color: V2.inkMute,
                      textDecoration: "underline",
                      textUnderlineOffset: 3,
                    }}
                  >
                    verwijder
                  </PendingButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Gevarenzone */}
      <section
        style={{
          marginTop: 64,
          padding: 32,
          background: "rgba(196,165,168,0.08)",
          border: `1px solid rgba(176, 74, 65, 0.25)`,
        }}
      >
        <Kicker color={V2.heart}>Gevarenzone</Kicker>
        <h2
          style={{
            fontFamily: V2.display,
            fontWeight: 300,
            fontSize: 26,
            margin: "12px 0 10px",
            letterSpacing: -0.5,
            color: V2.ink,
          }}
        >
          Account <span style={{ fontStyle: "italic" }}>verwijderen.</span>
        </h2>
        <p
          style={{
            fontFamily: V2.body,
            fontSize: 14,
            lineHeight: 1.6,
            color: V2.inkSoft,
            margin: "0 0 20px",
            maxWidth: "60ch",
          }}
        >
          Account permanent verwijderen. Alle kindprofielen, verhalen, boeken
          en illustratiebestanden worden opgeruimd. Dit kan niet ongedaan
          gemaakt worden.
        </p>

        {query.delError === "self" && (
          <FlashError>
            Je kunt je eigen account niet via deze pagina verwijderen.
          </FlashError>
        )}
        {query.delError === "admin_blocked" && (
          <FlashError>
            Admin-accounts kunnen niet verwijderd worden. Degradeer eerst de
            rol via de database.
          </FlashError>
        )}
        {query.delError === "email_mismatch" && (
          <FlashError>Het ingevulde email komt niet overeen.</FlashError>
        )}

        {user.role === "admin" ? (
          <p
            style={{
              fontFamily: V2.body,
              fontStyle: "italic",
              fontSize: 14,
              color: V2.heart,
              background: V2.paper,
              padding: "12px 16px",
              border: `1px solid rgba(176, 74, 65, 0.3)`,
            }}
          >
            Admin-accounts kunnen niet via deze pagina verwijderd worden.
          </p>
        ) : (
          <details>
            <summary
              style={{
                display: "inline-block",
                cursor: "pointer",
                padding: "10px 18px",
                background: "transparent",
                color: V2.heart,
                border: `1px solid ${V2.heart}`,
                fontFamily: V2.ui,
                fontSize: 14,
                fontWeight: 500,
                listStyle: "none",
              }}
            >
              Deze gebruiker verwijderen
            </summary>
            <form
              action={deleteUserAction}
              style={{
                marginTop: 20,
                padding: 24,
                background: V2.paper,
                border: `1px solid rgba(176, 74, 65, 0.25)`,
              }}
            >
              <input type="hidden" name="userId" value={user.id} />
              <p
                style={{
                  fontFamily: V2.body,
                  fontSize: 14,
                  color: V2.inkSoft,
                  margin: "0 0 20px",
                  lineHeight: 1.6,
                }}
              >
                Typ{" "}
                <strong style={{ color: V2.ink }}>{user.email}</strong> om te
                bevestigen.
              </p>
              <div style={{ marginBottom: 16 }}>
                <label style={fieldLabelStyle}>Email ter bevestiging</label>
                <input
                  name="emailConfirm"
                  type="email"
                  required
                  autoComplete="off"
                  placeholder={user.email}
                  style={inputStyle}
                />
              </div>
              <EBtnSubmit
                kind="primary"
                size="md"
                pendingLabel="Verwijderen…"
                style={{
                  background: V2.heart,
                  color: V2.paper,
                }}
              >
                Account definitief verwijderen
              </EBtnSubmit>
            </form>
          </details>
        )}
      </section>
    </AdminShell>
  );
}

// ── Info row for definition list ────────────────────────────
function InfoRow({
  label,
  value,
  mono,
  capitalize,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  capitalize?: boolean;
}) {
  return (
    <div>
      <dt
        style={{
          fontFamily: V2.ui,
          fontSize: 11,
          fontWeight: 500,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: V2.inkMute,
          marginBottom: 6,
        }}
      >
        {label}
      </dt>
      <dd
        style={{
          fontFamily: mono ? V2.mono : V2.body,
          fontSize: mono ? 13 : 15,
          color: V2.ink,
          margin: 0,
          textTransform: capitalize ? "capitalize" : undefined,
          letterSpacing: mono ? "0.02em" : undefined,
          wordBreak: mono ? "break-all" : undefined,
        }}
      >
        {value}
      </dd>
    </div>
  );
}
