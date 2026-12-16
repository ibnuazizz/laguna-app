export type LagunaServiceCategory = "vpn" | "monitoring" | "setting" | "promo";

export interface LagunaServiceAd {
  id: string;
  index: string;
  category: LagunaServiceCategory;
  title: string;
  subtitle: string;
  description: string;
  priceLabel: string;
  warrantyNote?: string;
  highlights: string[];
  imageUrl: string | null;
  imageUrls?: string[];
  whatsappText: string;
  featured?: boolean;
  active?: boolean;
  sortOrder?: number;
  createdByUid?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface LagunaSubpageLink {
  label: string;
  path: string;
  href: string;
}

export interface AdSettingsDoc {
  brandName: string;
  tagline: string;
  leadText: string;
  heroImageUrls: string[];
  whatsappUrl: string;
  phoneDisplay: string;
  address: string;
  ctaHeadline: string;
  ctaDescription: string;
  updatedByUid?: string;
  updatedAtMs?: number;
}

export type PlayerHistorySource = "name_step" | "insert_coin" | "classics";

export interface PlayerHistoryEntry {
  id: string;
  playerName: string;
  genre: string;
  hero: string;
  vibe: string;
  gameTitle: string;
  source: PlayerHistorySource;
  createdAtMs: number;
}

export interface LagunaPromoFeed {
  brandName: string;
  tagline: string;
  sectionHeading: string;
  sourceUrl: string;
  heroImageUrl: string | null;
  services: LagunaServiceAd[];
  ctaHeadline: string;
  ctaDescription: string;
  whatsappUrl: string;
  phoneDisplay: string;
  address: string;
  subpages: LagunaSubpageLink[];
  syncedAt: string;
  sourceStatus: "live" | "cached" | "fallback";
}
