import { unstable_cache } from "next/cache";
import type { CreditPack, FaqEntry, SubscriptionPlan } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  emptyLandingPreviews,
  fetchLandingPreviewsOrThrow,
  type LandingPreview,
} from "@/lib/story/landing-previews";
import {
  DEFAULT_STARTER_CREDITS,
  loadStarterCreditsOrThrow,
} from "@/lib/starter-credits";

/**
 * Gecachete leesacties voor de publieke pagina's (homepage, losse verhalen,
 * FAQ, over ons, sinterklaas) en de plaatjesroute.
 *
 * Waarom: die pagina's renderen dynamisch, dus zonder cache wekte elk
 * bezoek (ook bots, crawlers en linkpreviews van Instagram/WhatsApp) de
 * Neon-database. Daardoor viel Neon nooit in slaap en betaalden we 24/7
 * rekentijd. Met deze cache leest een bezoek de database alleen nog als
 * de cache leeg of verlopen is.
 *
 * Verversen: de admin-acties die deze data wijzigen (prijzen, gratis
 * verhalen, FAQ, homepage-voorbeelden) roepen `updateTag(PUBLIC_CONTENT_TAG)`
 * aan, dus een wijziging is direct zichtbaar. De tijdslimiet hieronder is
 * alleen een vangnet.
 *
 * Fouten worden NIET gecachet: de cached functies gooien bij een DB-fout,
 * en de exports hieronder vangen dat buiten de cache af met een fallback.
 * Anders zou een korte DB-storing een dag lang de fallback tonen.
 *
 * unstable_cache bewaart JSON, dus Date-velden komen als string terug.
 * Daarom laten we createdAt/updatedAt weg in de types.
 */
export const PUBLIC_CONTENT_TAG = "public-content";

/** Vangnet: één dag. Wijzigingen via admin verversen direct via de tag. */
const REVALIDATE_SECONDS = 60 * 60 * 24;

const OPTIONS = { revalidate: REVALIDATE_SECONDS, tags: [PUBLIC_CONTENT_TAG] };

type WithoutDates<T> = Omit<T, "createdAt" | "updatedAt">;
export type PublicCreditPack = WithoutDates<CreditPack>;
export type PublicSubscriptionPlan = WithoutDates<SubscriptionPlan>;
export type PublicFaqEntry = WithoutDates<FaqEntry>;

function withoutDates<T extends { createdAt: Date; updatedAt: Date }>(
  row: T,
): WithoutDates<T> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { createdAt, updatedAt, ...rest } = row;
  return rest;
}

const activeCreditPacksCached = unstable_cache(
  async (): Promise<PublicCreditPack[]> => {
    const rows = await prisma.creditPack.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { creditAmount: "asc" }],
    });
    return rows.map(withoutDates);
  },
  ["public-active-credit-packs-v1"],
  OPTIONS,
);

const activeSubscriptionPlansCached = unstable_cache(
  async (): Promise<PublicSubscriptionPlan[]> => {
    const rows = await prisma.subscriptionPlan.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }],
    });
    return rows.map(withoutDates);
  },
  ["public-active-subscription-plans-v1"],
  OPTIONS,
);

const publishedFaqCached = unstable_cache(
  async (): Promise<PublicFaqEntry[]> => {
    const rows = await prisma.faqEntry.findMany({
      where: { isPublished: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(withoutDates);
  },
  ["public-published-faq-v1"],
  OPTIONS,
);

const starterCreditsCached = unstable_cache(
  loadStarterCreditsOrThrow,
  ["public-starter-credits-v1"],
  OPTIONS,
);

const landingPreviewsCached = unstable_cache(
  fetchLandingPreviewsOrThrow,
  ["public-landing-previews-v1"],
  OPTIONS,
);

const landingPreviewStoryIdsCached = unstable_cache(
  async (): Promise<string[]> => {
    const rows = await prisma.story.findMany({
      where: { landingPreviewSlot: { not: null } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  },
  ["public-landing-preview-story-ids-v1"],
  OPTIONS,
);

async function orFallback<T>(
  label: string,
  load: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await load();
  } catch (err) {
    console.error(`[public-cache] ${label} laden mislukt, fallback`, err);
    return fallback;
  }
}

/** Actieve creditpakketten, gesorteerd. Leeg bij een DB-fout. */
export function loadActiveCreditPacks(): Promise<PublicCreditPack[]> {
  return orFallback("credit-packs", activeCreditPacksCached, []);
}

/** Actieve abonnementen, gesorteerd. Leeg bij een DB-fout. */
export function loadActiveSubscriptionPlans(): Promise<PublicSubscriptionPlan[]> {
  return orFallback("subscription-plans", activeSubscriptionPlansCached, []);
}

/**
 * Gepubliceerde FAQ. Gooit door bij een DB-fout, net als de ongecachete
 * versie deed, zodat de pagina zijn eigen error-afhandeling houdt.
 */
export function loadPublishedFaqCached(): Promise<PublicFaqEntry[]> {
  return publishedFaqCached();
}

/**
 * Aantal gratis verhalen voor de teksten op publieke pagina's. Niet voor
 * de registratie zelf: die leest altijd vers (loadStarterCredits).
 */
export function loadStarterCreditsCached(): Promise<number> {
  return orFallback("starter-credits", starterCreditsCached, DEFAULT_STARTER_CREDITS);
}

/** De vier homepage-voorbeelden. Lege slots bij een DB-fout. */
export function loadLandingPreviews(): Promise<LandingPreview[]> {
  return orFallback("landing-previews", landingPreviewsCached, emptyLandingPreviews());
}

/**
 * Ids van verhalen die als homepage-voorbeeld openbaar zijn. Gebruikt door
 * de plaatjesroute, zodat de ~20 voorbeeldplaatjes per homepagebezoek niet
 * elk een DB-query doen. Leeg bij een DB-fout (de route valt dan terug op
 * de gewone controle).
 */
export function loadLandingPreviewStoryIds(): Promise<string[]> {
  return orFallback("landing-preview-ids", landingPreviewStoryIdsCached, []);
}
