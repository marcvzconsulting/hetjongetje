import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { calculateAge } from "@/lib/utils/age";
import { loadUserGate } from "@/lib/user-gate";
import { V2 } from "@/components/v2/tokens";
import { Kicker, EBtn } from "@/components/v2";
import { Avatar } from "@/components/v2/Avatar";
import { PaperGrain } from "@/components/v2/PaperGrain";
import { StarField } from "@/components/v2/StarField";
import { AppShell, buildAppNav } from "@/components/v2/app/AppShell";
import { StoryLibraryV2 } from "@/components/v2/story/StoryLibraryV2";
import { NewStoryButton } from "@/components/v2/generation/NewStoryButton";
import { OnboardingTour } from "@/components/v2/onboarding/OnboardingTour";
import { ReferralCard } from "@/components/v2/app/ReferralCard";
import { getOrCreateReferralCode } from "@/lib/referral";
import { buildAppUrl } from "@/lib/url";
import { markOnboardedAction, resendVerifyEmailAction } from "./actions";
import { toDisplayUrl } from "@/lib/storage/display-url";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ bevestigen?: string | string[] }>;
}) {
  const { bevestigen } = await searchParams;
  const verifyState = Array.isArray(bevestigen) ? bevestigen[0] : bevestigen;
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const gate = await loadUserGate(session.user.id);
  if (!gate) redirect("/login");

  // ── Pending / suspended: waiting state ─────────────────────
  if (!gate.isApproved) {
    return (
      <AppShell
        userName={session.user.name ?? "jij"}
        isAdmin={session.user.role === "admin"}
        credits={null}
        nav={buildAppNav("/dashboard")}
      >
        <div className="app-page-pad" style={{ maxWidth: 680, margin: "0 auto", padding: "80px 40px" }}>
          {gate.status === "suspended" ? (
            <WaitingCard
              kicker="Account opgeschort"
              title="Tijdelijk geblokkeerd"
              body="Je account is opgeschort. Neem contact met ons op voor meer informatie."
            />
          ) : (
            <WaitingCard
              kicker="Nog even geduld"
              title={
                <>
                  We bekijken je account{" "}
                  <span style={{ fontStyle: "italic" }}>zo snel mogelijk.</span>
                </>
              }
              body="Bedankt voor je registratie! Zodra we je hebben goedgekeurd, kun je hier kindprofielen aanmaken en verhalen genereren."
            />
          )}
        </div>
      </AppShell>
    );
  }

  // ── Approved: load data ────────────────────────────────────
  // Onboarding-state: alleen tour tonen voor approved users die 'm
  // nog niet gezien hebben. Eén kleine query.
  const userMeta = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { onboardedAt: true },
  });
  const showOnboardingTour = userMeta?.onboardedAt === null;

  // Explicit select i.p.v. include zodat we niet onnodig characterBible
  // (JSON), referenceImages, LoRA-velden, generationParams en feedbackNote
  // door de wire trekken — die zijn nergens nodig op het dashboard. Per
  // child: alleen identiteit + 4 leesbare basisvelden. Per verhaal: één
  // thumbnail-URL via select op pages.
  const children = await prisma.childProfile.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      dateOfBirth: true,
      gender: true,
      // Goedgekeurd AI-portret — het warmste beeld dat we van het kind
      // hebben; de bibliotheek toont het als medaillon i.p.v. een letter.
      approvedPreviewUrl: true,
      stories: {
        where: { status: "ready" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          setting: true,
          isFavorite: true,
          createdAt: true,
          pages: {
            where: { illustrationUrl: { not: null } },
            orderBy: { pageNumber: "asc" },
            take: 1,
            select: { illustrationUrl: true },
          },
        },
      },
    },
  });

  const creditsToShow = gate.isAdmin ? null : gate.storyCredits;

  // Referral-link: lazy-genereer code op het moment dat een ingelogde
  // klant het dashboard opent. Eénmalige write voor oude accounts.
  const referralCode = await getOrCreateReferralCode(session.user.id);
  const referralUrl = await buildAppUrl(`/r/${referralCode}`);

  return (
    <AppShell
      userName={session.user.name ?? "jij"}
      isAdmin={session.user.role === "admin"}
      credits={creditsToShow}
      nav={buildAppNav("/dashboard")}
    >
      {showOnboardingTour && (
        <OnboardingTour
          finishAction={markOnboardedAction}
          primaryHref={children.length === 0 ? "/profile/new" : "/dashboard"}
        />
      )}

      {/* Papierkorrel over de hele bibliotheek — zelfde tactiliteit als
          een echt boek; puur decoratief. */}
      <PaperGrain />

      {/* Hero strip */}
      <section
        className="app-section-pad"
        style={{
          background: V2.night,
          color: V2.paper,
          padding: "56px 40px 64px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <StarField count={14} />
        {/* Zacht gemaskeerde aquarel rechts — de warmte van de landing,
            nu ook binnen de app. Verdwijnt op smalle schermen. */}
        <div
          className="app-hero-art"
          aria-hidden
          style={{
            position: "absolute",
            right: 48,
            top: "50%",
            transform: "translateY(-50%)",
            width: 240,
            height: 240,
            opacity: 0.92,
            maskImage:
              "radial-gradient(circle, black 52%, transparent 71%)",
            WebkitMaskImage:
              "radial-gradient(circle, black 52%, transparent 71%)",
          }}
        >
          <Image
            src="/images/spots/voorlezen.webp"
            alt=""
            fill
            sizes="240px"
            style={{ objectFit: "cover" }}
          />
        </div>
        <style
          dangerouslySetInnerHTML={{
            __html: `
.app-hero-inner { padding-right: 280px; }
@media (max-width: 900px) {
  .app-hero-art { display: none; }
  .app-hero-inner { padding-right: 0; }
}`,
          }}
        />
        <div
          className="app-hero-inner"
          style={{
            position: "relative",
            maxWidth: 1200,
            margin: "0 auto",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 24,
            flexWrap: "wrap",
          }}
        >
          <div>
            <Kicker color={V2.gold}>
              Hallo {session.user.name?.split(" ")[0] ?? "daar"}
            </Kicker>
            <h1
              style={{
                fontFamily: V2.display,
                fontWeight: 300,
                fontSize: "clamp(36px, 4.8vw, 56px)",
                margin: "20px 0 0",
                letterSpacing: -1.4,
                lineHeight: 1.05,
                color: V2.paper,
              }}
            >
              {children.length === 0 ? (
                <>
                  Vanavond begint{" "}
                  <span style={{ fontStyle: "italic", color: V2.gold }}>
                    jullie eerste verhaal.
                  </span>
                </>
              ) : (
                <>
                  Welk verhaaltje wordt het{" "}
                  <span style={{ fontStyle: "italic", color: V2.gold }}>
                    vanavond?
                  </span>
                </>
              )}
            </h1>
          </div>
          <NewStoryButton
            childOptions={children.map((c) => ({ id: c.id, name: c.name }))}
            kind="on-dark"
            size="lg"
          />
        </div>
      </section>

      {/* Low-credits nudge — only when there's a real number to show
          (admin sees no pill so we skip it for them too). */}
      {/* Startcredits staan klaar tot het e-mailadres is bevestigd; die
          melding gaat voor op "tegoed is op". */}
      {!gate.isAdmin && gate.pendingStarterCredits > 0 ? (
        <VerifyEmailBanner
          credits={gate.pendingStarterCredits}
          state={verifyState}
          canStartNow={gate.storyCredits > 0}
        />
      ) : (
        typeof creditsToShow === "number" &&
        creditsToShow <= 3 && <CreditsBanner credits={creditsToShow} />
      )}

      {/* Child list / empty state */}
      <section
        className="app-section-pad"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "56px 40px 80px",
        }}
      >
        {children.length === 0 ? (
          <EmptyChildren />
        ) : (
          children.map((child, idx) => {
            const age = calculateAge(child.dateOfBirth);
            const serialized = child.stories.map((s) => ({
              id: s.id,
              title: s.title,
              setting: s.setting,
              isFavorite: s.isFavorite,
              createdAt: s.createdAt.toISOString(),
              coverUrl: toDisplayUrl(s.pages[0]?.illustrationUrl),
            }));
            return (
              // Elk kind een eigen "plank": zachte kaart zodat meerdere
              // kinderen visueel gescheiden blijven i.p.v. één lange scroll.
              <div
                key={child.id}
                style={{
                  marginBottom: idx === children.length - 1 ? 0 : 48,
                  background: V2.paperDeep,
                  border: `1px solid ${V2.paperShade}`,
                  borderRadius: 16,
                  padding: "32px 32px 40px",
                }}
              >
                <ChildSectionHeader
                  name={child.name}
                  age={age}
                  gender={child.gender}
                  storyCount={child.stories.length}
                  childId={child.id}
                  previewUrl={toDisplayUrl(child.approvedPreviewUrl)}
                />
                <StoryLibraryV2
                  stories={serialized}
                  childName={child.name}
                  childId={child.id}
                />
              </div>
            );
          })
        )}

        {children.length > 0 && (
          <div style={{ marginTop: 48, textAlign: "center" }}>
            <Link
              href="/profile/new"
              style={{
                fontFamily: V2.ui,
                fontSize: 14,
                color: V2.inkMute,
                textDecoration: "underline",
                textUnderlineOffset: 4,
              }}
            >
              + Nog een kind toevoegen
            </Link>
          </div>
        )}
      </section>

      <ReferralCard shareUrl={referralUrl} />
    </AppShell>
  );
}

// ── Sub components ──────────────────────────────────────────────────

function VerifyEmailBanner({
  credits,
  state,
  canStartNow,
}: {
  credits: number;
  state?: string;
  /** Er is al tegoed om meteen een verhaal te maken. */
  canStartNow: boolean;
}) {
  const note =
    state === "verstuurd"
      ? "We hebben de mail opnieuw gestuurd. Kijk ook in je spam."
      : state === "mislukt"
        ? "Die link werkt niet meer. Vraag hieronder een nieuwe aan."
        : state === "te-vaak"
          ? "Je hebt de mail al een paar keer aangevraagd. Probeer het over een uur opnieuw."
          : state === "mail-mislukt"
            ? "Versturen lukte niet. Probeer het zo nog eens."
            : null;
  return (
    <section
      className="app-section-pad"
      style={{ maxWidth: 1200, margin: "0 auto", padding: "20px 40px 0" }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
          padding: "20px 28px",
          background: "rgba(201,169,97,0.18)",
          borderLeft: `3px solid ${V2.goldDeep}`,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div
            style={{
              fontFamily: V2.mono,
              fontSize: 10,
              fontWeight: 500,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: V2.goldDeep,
            }}
          >
            Nog één stap
          </div>
          <div
            style={{
              fontFamily: V2.display,
              fontSize: 22,
              fontWeight: 300,
              letterSpacing: -0.4,
              margin: "6px 0 0",
              color: V2.ink,
            }}
          >
            Bevestig je e-mailadres.{" "}
            <span style={{ fontStyle: "italic" }}>
              {credits === 1
                ? "Daarna staat er nog een gratis verhaal voor je klaar."
                : `Daarna staan er nog ${credits} gratis verhalen voor je klaar.`}
            </span>
          </div>
          <div
            style={{
              fontFamily: V2.ui,
              fontSize: 14,
              margin: "8px 0 0",
              color: V2.ink,
            }}
          >
            {note ??
              (canStartNow
                ? "Je eerste verhaal kun je nu al maken. We hebben je een mail gestuurd met een bevestigingslink."
                : "We hebben je een mail gestuurd met een bevestigingslink.")}
          </div>
        </div>
        <form action={resendVerifyEmailAction}>
          <EBtn kind="primary" size="md" type="submit">
            Mail opnieuw sturen
          </EBtn>
        </form>
      </div>
    </section>
  );
}

function CreditsBanner({ credits }: { credits: number }) {
  const empty = credits === 0;
  // Cool gold for "low but not empty", warmer rose for "actually empty"
  // so the urgency reads at a glance without becoming alarming.
  const palette = empty
    ? { bg: "rgba(196,165,168,0.20)", border: V2.heart, accent: V2.heart }
    : { bg: "rgba(201,169,97,0.18)", border: V2.goldDeep, accent: V2.goldDeep };

  return (
    <section
      className="app-section-pad"
      style={{
        maxWidth: 1200,
        margin: "0 auto",
        padding: "20px 40px 0",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
          padding: "20px 28px",
          background: palette.bg,
          borderLeft: `3px solid ${palette.border}`,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div
            style={{
              fontFamily: V2.mono,
              fontSize: 10,
              fontWeight: 500,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: palette.accent,
            }}
          >
            {empty ? "Tegoed is op" : "Bijna geen verhalen meer"}
          </div>
          <div
            style={{
              fontFamily: V2.display,
              fontSize: 22,
              fontWeight: 300,
              letterSpacing: -0.4,
              margin: "6px 0 0",
              color: V2.ink,
            }}
          >
            {empty ? (
              <>
                Geen verhalen meer.{" "}
                <span style={{ fontStyle: "italic" }}>
                  Koop er een paar bij om vanavond verder te lezen.
                </span>
              </>
            ) : credits === 1 ? (
              <>
                Nog <strong>1 verhaal</strong> op je tegoed.{" "}
                <span style={{ fontStyle: "italic" }}>
                  Koop er een paar bij voor de avonden hierna.
                </span>
              </>
            ) : (
              <>
                Nog <strong>{credits} verhalen</strong> op je tegoed.{" "}
                <span style={{ fontStyle: "italic" }}>
                  Koop er een paar bij voor de avonden hierna.
                </span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <EBtn kind="primary" size="md" href="/credits">
            Verhalen bijkopen →
          </EBtn>
          <EBtn kind="ghost" size="md" href="/subscribe">
            Of een abonnement
          </EBtn>
        </div>
      </div>
    </section>
  );
}

function ChildSectionHeader({
  name,
  age,
  gender,
  storyCount,
  childId,
  previewUrl,
}: {
  name: string;
  age: number;
  gender: string;
  storyCount: number;
  childId: string;
  previewUrl: string | null;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 24,
        marginBottom: 32,
        flexWrap: "wrap",
      }}
    >
      <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
        <Avatar name={name} size={72} src={previewUrl} />
        <div>
          <Kicker size="lg">{name}&rsquo;s plankje</Kicker>
          <h2
            style={{
              fontFamily: V2.display,
              fontWeight: 300,
              fontSize: 36,
              letterSpacing: -0.8,
              margin: "10px 0 0",
              lineHeight: 1.05,
            }}
          >
            <span style={{ fontStyle: "italic" }}>{name}</span>
            <span
              style={{
                fontFamily: V2.mono,
                fontSize: 16,
                color: V2.inkMute,
                letterSpacing: "0.1em",
                marginLeft: 14,
                fontStyle: "normal",
              }}
            >
              · {age}{" "}
              {gender === "boy" ? "jongen" : gender === "girl" ? "meisje" : ""} · {storyCount}{" "}
              {storyCount === 1 ? "verhaal" : "verhalen"}
            </span>
          </h2>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <EBtn kind="primary" size="sm" href={`/generate/${childId}`}>
          + Nieuw verhaal
        </EBtn>
        <EBtn kind="ghost" size="sm" href={`/profile/${childId}`}>
          Profiel
        </EBtn>
      </div>
    </div>
  );
}

function EmptyChildren() {
  return (
    <div
      style={{
        border: `1px dashed ${V2.paperShade}`,
        background: V2.paperDeep,
        padding: "72px 32px",
        textAlign: "center",
      }}
    >
      <Kicker>Nog geen profielen</Kicker>
      <h2
        style={{
          fontFamily: V2.display,
          fontWeight: 300,
          fontSize: 40,
          letterSpacing: -1,
          margin: "18px 0 12px",
          lineHeight: 1.05,
        }}
      >
        Maak je{" "}
        <span style={{ fontStyle: "italic" }}>eerste profiel.</span>
      </h2>
      <p
        style={{
          fontFamily: V2.body,
          fontSize: 16,
          color: V2.inkSoft,
          maxWidth: 440,
          margin: "0 auto 28px",
          lineHeight: 1.55,
        }}
      >
        Eén keer de basics invullen: naam, leeftijd, knuffel, de mensen
        eromheen. Daarna weten wij genoeg om elke avond een nieuw verhaal
        te maken.
      </p>
      <EBtn kind="primary" size="lg" href="/profile/new">
        Eerste profiel aanmaken →
      </EBtn>
    </div>
  );
}

function WaitingCard({
  kicker,
  title,
  body,
}: {
  kicker: string;
  title: React.ReactNode;
  body: string;
}) {
  return (
    <div
      style={{
        border: `1px solid ${V2.paperShade}`,
        background: V2.paperDeep,
        padding: "48px 40px",
        textAlign: "center",
      }}
    >
      <Kicker>{kicker}</Kicker>
      <h2
        style={{
          fontFamily: V2.display,
          fontWeight: 300,
          fontSize: 40,
          letterSpacing: -1,
          margin: "18px 0 16px",
          lineHeight: 1.1,
        }}
      >
        {title}
      </h2>
      <p
        style={{
          fontFamily: V2.body,
          fontSize: 16,
          color: V2.inkSoft,
          lineHeight: 1.55,
          maxWidth: 480,
          margin: "0 auto",
        }}
      >
        {body}
      </p>
      <p
        style={{
          marginTop: 28,
          fontFamily: V2.ui,
          fontSize: 13,
          color: V2.inkMute,
        }}
      >
        Vragen? Mail ons op{" "}
        <a
          href="mailto:info@onsverhaaltje.nl"
          style={{ color: V2.ink, textDecoration: "underline" }}
        >
          info@onsverhaaltje.nl
        </a>
      </p>
    </div>
  );
}
