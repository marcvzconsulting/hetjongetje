import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { calculateAge } from "@/lib/utils/age";
import { loadUserGate } from "@/lib/user-gate";
import { hasPaidOrder } from "@/lib/payments/paid-access";
import { V2 } from "@/components/v2/tokens";
import { Kicker, EBtn, IconV2 } from "@/components/v2";
import { Avatar } from "@/components/v2/Avatar";
import { AppShell, buildAppNav } from "@/components/v2/app/AppShell";
import { LoraTrainer } from "@/components/v2/lora/LoraTrainer";
import { ProfileEditor } from "./client";
import { toDisplayUrl } from "@/lib/storage/display-url";

interface Props {
  params: Promise<{ childId: string }>;
  searchParams: Promise<{ from?: string }>;
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const gate = await loadUserGate(session.user.id);
  const credits = gate && !gate.isAdmin ? gate.storyCredits : null;
  // Een persoonlijk model trainen kan pas na een eerste aankoop (zie
  // api/children/[childId]/lora). De route dwingt dit af; hier bepalen we
  // alleen wat de pagina toont.
  const canTrainLora =
    !!gate && (gate.isAdmin || (await hasPaidOrder(session.user.id)));

  const { childId } = await params;
  const { from } = await searchParams;
  const justCreated = from === "create";

  const child = await prisma.childProfile.findFirst({
    where: { id: childId, userId: session.user.id },
    include: { _count: { select: { stories: true } } },
  });

  if (!child) notFound();

  const age = calculateAge(child.dateOfBirth);

  return (
    <AppShell
      userName={session.user.name ?? "jij"}
      isAdmin={session.user.role === "admin"}
      credits={credits}
      nav={buildAppNav()}
    >
      <div
        className="app-page-pad"
        style={{
          maxWidth: 820,
          margin: "0 auto",
          padding: "40px 40px 80px",
        }}
      >
        {/* Breadcrumb */}
        <div
          style={{
            fontFamily: V2.ui,
            fontSize: 13,
            color: V2.inkMute,
            marginBottom: 28,
          }}
        >
          <Link
            href="/dashboard"
            style={{ color: V2.inkMute, textDecoration: "none" }}
          >
            ← Terug naar bibliotheek
          </Link>
        </div>

        {/* Header */}
        <div
          style={{
            display: "flex",
            gap: 24,
            alignItems: "center",
            marginBottom: 40,
            flexWrap: "wrap",
          }}
        >
          <Avatar name={child.name} size={80} />
          <div>
            <Kicker>Profiel</Kicker>
            <h1
              style={{
                fontFamily: V2.display,
                fontWeight: 300,
                fontSize: 44,
                letterSpacing: -1.2,
                margin: "8px 0 0",
                lineHeight: 1.05,
              }}
            >
              <span style={{ fontStyle: "italic" }}>{child.name}</span>, {age}{" "}
              {age === 1 ? "jaar" : "jaar"}
            </h1>
            <p
              style={{
                fontFamily: V2.body,
                fontSize: 15,
                color: V2.inkMute,
                margin: "4px 0 0",
              }}
            >
              Hoe beter wij {child.name} kennen, hoe echter het verhaal.
            </p>
          </div>
        </div>

        {/* Editor — inner form still in v1 styling, wrapped in v2 paper container */}
        <div
          style={{
            background: V2.paperDeep,
            border: `1px solid ${V2.paperShade}`,
            padding: 32,
          }}
        >
          <ProfileEditor
            child={{
              id: child.id,
              name: child.name,
              dateOfBirth: child.dateOfBirth.toISOString().split("T")[0],
              age,
              gender: child.gender,
              hairColor: child.hairColor || "",
              hairStyle: child.hairStyle || "",
              eyeColor: child.eyeColor || "",
              skinColor: child.skinColor || "",
              wearsGlasses: child.wearsGlasses,
              hasFreckles: child.hasFreckles,
              interests: child.interests,
              pets:
                (child.pets as {
                  name: string;
                  type: string;
                  description?: string;
                }[]) || [],
              friends:
                (child.friends as {
                  name: string;
                  relationship: string;
                  description?: string;
                }[]) || [],
              favoriteThings:
                (child.favoriteThings as {
                  color: string;
                  food: string;
                  toy: string;
                  place: string;
                }) || { color: "", food: "", toy: "", place: "" },
              fears: child.fears,
              mainCharacterType: child.mainCharacterType,
              mainCharacterDescription: child.mainCharacterDescription || "",
              storyCount: child._count.stories,
              approvedPreviewUrl: child.approvedPreviewUrl || null,
              // De opgeslagen URL blijft nodig voor opnieuw goedkeuren; dit
              // is de variant die de browser mag tonen (privé-opslag).
              approvedPreviewDisplayUrl: toDisplayUrl(child.approvedPreviewUrl),
              hasApprovedPrompt: !!child.approvedCharacterPrompt,
            }}
          />
        </div>

        {/* Character LoRA training (optional, GDPR-gated). Anchor en
            optionele just-created-banner staan in een section-wrapper. */}
        <section
          id="portret"
          style={{ scrollMarginTop: 24, marginTop: justCreated ? 40 : 0 }}
        >
          {justCreated && (
            <div
              role="status"
              style={{
                marginTop: 8,
                marginBottom: 24,
                padding: "20px 24px",
                background: V2.goldSoft,
                borderLeft: `3px solid ${V2.goldDeep}`,
                fontFamily: V2.body,
                color: V2.ink,
                lineHeight: 1.55,
              }}
            >
              <div
                style={{
                  fontFamily: V2.mono,
                  fontSize: 10,
                  letterSpacing: "0.22em",
                  textTransform: "uppercase",
                  color: V2.goldDeep,
                  marginBottom: 6,
                }}
              >
                Profiel aangemaakt ✓
              </div>
              <div style={{ fontFamily: V2.display, fontWeight: 300, fontSize: 22, letterSpacing: -0.4, marginBottom: 8 }}>
                Maak meteen het eerste verhaal voor{" "}
                <span style={{ fontStyle: "italic" }}>{child.name}</span>.
              </div>
              <div style={{ fontSize: 14, color: V2.inkSoft, maxWidth: "60ch" }}>
                Je kunt direct beginnen. Wil je dat {child.name} op elke
                pagina precies hetzelfde lijkt? Stel dan hieronder ook een
                portret in. Dat kan nu of later, en het eerste verhaal
                wordt er niet minder om.
              </div>
              <div style={{ marginTop: 16 }}>
                <EBtn kind="primary" size="md" href={`/generate/${child.id}`}>
                  Eerste verhaal maken{" "}
                  <IconV2 name="arrow" size={16} color={V2.paper} />
                </EBtn>
              </div>
            </div>
          )}
          <LoraTrainer
            childId={child.id}
            childName={child.name}
            initialStatus={
              (child.loraStatus as
                | "none"
                | "training"
                | "ready"
                | "failed"
                | "uploaded") ?? "none"
            }
            initialTrainedAt={
              child.loraTrainedAt ? child.loraTrainedAt.toISOString() : null
            }
            initialFailureReason={child.loraFailureReason}
            locked={!canTrainLora}
          />
        </section>
      </div>
    </AppShell>
  );
}
