import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "./client";
import type {
  AdSettingsDoc,
  LagunaServiceAd,
  LagunaServiceCategory,
  PlayerHistoryEntry,
  PlayerHistorySource,
} from "../types/laguna";

const ALLOWED_CATEGORIES: readonly LagunaServiceCategory[] = [
  "vpn",
  "monitoring",
  "setting",
  "promo",
];
const ALLOWED_GENRES = [
  "runner",
  "shooter",
  "maze",
  "breakout",
  "dodger",
  "platformer",
  "classics",
] as const;
const ALLOWED_SOURCES: readonly PlayerHistorySource[] = [
  "name_step",
  "insert_coin",
  "classics",
];

export const MAX_AD_IMAGES = 6;
export const MAX_IMAGE_STR_LEN = 120000;
export const MAX_HIGHLIGHTS = 10;

export interface AdFormPayload {
  category: LagunaServiceCategory;
  title: string;
  subtitle: string;
  description: string;
  priceLabel: string;
  warrantyNote: string;
  highlights: string[];
  imageUrls: string[];
  whatsappText: string;
  featured: boolean;
  active: boolean;
  sortOrder: number;
}

export interface PlayerHistoryInput {
  playerName: string;
  genre: string;
  hero?: string;
  vibe?: string;
  gameTitle?: string;
  source: PlayerHistorySource;
}

export function normalizeImageUrls(urls: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_IMAGE_STR_LEN) continue;
    const isValidPrefix =
      trimmed.startsWith("https://") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("/api/laguna-image?") ||
      trimmed.startsWith("data:image/");
    if (!isValidPrefix) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_AD_IMAGES) break;
  }
  return out;
}

export function sanitizeAdPayload(input: Partial<AdFormPayload>): AdFormPayload {
  const category: LagunaServiceCategory = ALLOWED_CATEGORIES.includes(
    input.category as LagunaServiceCategory
  )
    ? (input.category as LagunaServiceCategory)
    : "promo";

  const title = String(input.title || "").trim().slice(0, 80);
  const subtitle = String(input.subtitle || "").trim().slice(0, 120);
  const description = String(input.description || "").trim().slice(0, 500);
  const priceLabel = String(input.priceLabel || "").trim().slice(0, 60);
  const warrantyNote = String(input.warrantyNote || "").trim().slice(0, 80);
  const whatsappText = String(input.whatsappText || "").trim().slice(0, 300);

  const highlights = (Array.isArray(input.highlights) ? input.highlights : [])
    .map((h) => String(h || "").trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, MAX_HIGHLIGHTS);

  const imageUrls = normalizeImageUrls(
    Array.isArray(input.imageUrls) ? input.imageUrls : []
  );

  const rawSort = Number(input.sortOrder);
  const sortOrder = Number.isFinite(rawSort)
    ? Math.max(0, Math.min(999, Math.round(rawSort)))
    : 10;

  return {
    category,
    title,
    subtitle,
    description,
    priceLabel,
    warrantyNote,
    highlights,
    imageUrls,
    whatsappText,
    featured: Boolean(input.featured),
    active: input.active !== false,
    sortOrder,
  };
}

export function sanitizeAdSettingsPayload(
  input: Partial<AdSettingsDoc>
): Omit<AdSettingsDoc, "updatedByUid" | "updatedAtMs"> {
  const rawWa = String(input.whatsappUrl || "").trim();
  const whatsappUrl = rawWa.startsWith("https://")
    ? rawWa.slice(0, 200)
    : "https://wa.me/6285117217443";

  return {
    brandName: String(input.brandName || "Laguna Network").trim().slice(0, 80) || "Laguna Network",
    tagline:
      String(input.tagline || "POWERING CONNECTIVITY. GUARDING THE FUTURE")
        .trim()
        .slice(0, 160) || "POWERING CONNECTIVITY. GUARDING THE FUTURE",
    leadText:
      String(
        input.leadText ||
          "Solusi VPN Remote, sistem monitoring jaringan RT/RW-Net, hingga jasa setting Mikrotik & OLT bergaransi."
      )
        .trim()
        .slice(0, 400) || "Layanan jaringan & produk unggulan Laguna Network.",
    heroImageUrls: normalizeImageUrls(
      Array.isArray(input.heroImageUrls) ? input.heroImageUrls : []
    ),
    whatsappUrl,
    phoneDisplay:
      String(input.phoneDisplay || "+62 851-1721-7443").trim().slice(0, 40) ||
      "+62 851-1721-7443",
    address:
      String(input.address || "Beteng Bligo, Ngluwar, Magelang")
        .trim()
        .slice(0, 200) || "Beteng Bligo, Ngluwar, Magelang",
    ctaHeadline:
      String(input.ctaHeadline || "Ada pertanyaan?").trim().slice(0, 120) ||
      "Ada pertanyaan?",
    ctaDescription:
      String(
        input.ctaDescription ||
          "Hubungi kami untuk mendapatkan informasi selengkapnya mengenai produk kami."
      )
        .trim()
        .slice(0, 300) ||
      "Hubungi kami untuk mendapatkan informasi selengkapnya.",
  };
}

export function sanitizePlayerHistoryInput(input: PlayerHistoryInput): {
  playerName: string;
  genre: string;
  hero: string;
  vibe: string;
  gameTitle: string;
  source: PlayerHistorySource;
} {
  const playerName = String(input.playerName || "player 1")
    .trim()
    .slice(0, 32) || "player 1";

  const rawGenre = String(input.genre || "runner").toLowerCase().trim();
  const genre = (ALLOWED_GENRES as readonly string[]).includes(rawGenre)
    ? rawGenre
    : "runner";

  const source: PlayerHistorySource = ALLOWED_SOURCES.includes(input.source)
    ? input.source
    : "name_step";

  return {
    playerName,
    genre,
    hero: String(input.hero || "").trim().slice(0, 120),
    vibe: String(input.vibe || "").trim().slice(0, 32),
    gameTitle: String(input.gameTitle || "").trim().slice(0, 80),
    source,
  };
}

export function generateSafeDocId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "doc";
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}`;
}

function timestampToMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === "number") return val;
  const ts = val as Timestamp;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  return Date.now();
}

function mapDocToAd(id: string, data: Record<string, any>, idx: number): LagunaServiceAd {
  const imageUrls = normalizeImageUrls(
    Array.isArray(data.imageUrls)
      ? data.imageUrls
      : data.imageUrl
      ? [data.imageUrl]
      : []
  );
  return {
    id,
    index: String(idx + 1).padStart(2, "0"),
    category: ALLOWED_CATEGORIES.includes(data.category) ? data.category : "promo",
    title: String(data.title || ""),
    subtitle: String(data.subtitle || ""),
    description: String(data.description || ""),
    priceLabel: String(data.priceLabel || ""),
    warrantyNote: data.warrantyNote ? String(data.warrantyNote) : undefined,
    highlights: Array.isArray(data.highlights)
      ? data.highlights.map((x: unknown) => String(x))
      : [],
    imageUrl: imageUrls[0] || null,
    imageUrls,
    whatsappText: String(data.whatsappText || ""),
    featured: Boolean(data.featured),
    active: data.active !== false,
    sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : idx * 10,
    createdByUid: typeof data.createdByUid === "string" ? data.createdByUid : undefined,
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export function subscribeActiveAds(
  onData: (ads: LagunaServiceAd[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "ads";
  const q = query(
    collection(db, path),
    where("active", "==", true),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d, i) => mapDocToAd(d.id, d.data(), i))
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map((ad, i) => ({ ...ad, index: String(i + 1).padStart(2, "0") }));
      onData(rows);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAllAdsAdmin(
  onData: (ads: LagunaServiceAd[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "ads";
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d, i) => mapDocToAd(d.id, d.data(), i))
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map((ad, i) => ({ ...ad, index: String(i + 1).padStart(2, "0") }));
      onData(rows);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAdSettings(
  onData: (settings: AdSettingsDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "ad_settings/laguna";
  return onSnapshot(
    doc(db, "ad_settings", "laguna"),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        brandName: String(d.brandName || "Laguna Network"),
        tagline: String(d.tagline || ""),
        leadText: String(d.leadText || ""),
        heroImageUrls: normalizeImageUrls(
          Array.isArray(d.heroImageUrls) ? d.heroImageUrls : []
        ),
        whatsappUrl: String(d.whatsappUrl || "https://wa.me/6285117217443"),
        phoneDisplay: String(d.phoneDisplay || "+62 851-1721-7443"),
        address: String(d.address || ""),
        ctaHeadline: String(d.ctaHeadline || "Ada pertanyaan?"),
        ctaDescription: String(d.ctaDescription || ""),
        updatedByUid: typeof d.updatedByUid === "string" ? d.updatedByUid : undefined,
        updatedAtMs: timestampToMs(d.updatedAt),
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function createAd(
  input: Partial<AdFormPayload>,
  adminUid: string
): Promise<string> {
  const clean = sanitizeAdPayload(input);
  if (!clean.title || !clean.description || !clean.priceLabel) {
    throw new Error("Judul, deskripsi, dan harga iklan wajib diisi.");
  }
  const id = generateSafeDocId("ad");
  const path = `ads/${id}`;
  try {
    await setDoc(doc(db, "ads", id), {
      ...clean,
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAd(
  id: string,
  input: Partial<AdFormPayload>
): Promise<void> {
  const clean = sanitizeAdPayload(input);
  if (!clean.title || !clean.description || !clean.priceLabel) {
    throw new Error("Judul, deskripsi, dan harga iklan wajib diisi.");
  }
  const path = `ads/${id}`;
  try {
    await updateDoc(doc(db, "ads", id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAd(id: string): Promise<void> {
  const path = `ads/${id}`;
  try {
    await deleteDoc(doc(db, "ads", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveAdSettings(
  input: Partial<AdSettingsDoc>,
  adminUid: string
): Promise<void> {
  const clean = sanitizeAdSettingsPayload(input);
  const path = "ad_settings/laguna";
  try {
    await setDoc(doc(db, "ad_settings", "laguna"), {
      ...clean,
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function importInitialAdsToFirestore(
  seedAds: LagunaServiceAd[],
  settings: Partial<AdSettingsDoc>,
  adminUid: string
): Promise<void> {
  const path = "ads";
  try {
    const batch = writeBatch(db);
    seedAds.slice(0, 6).forEach((ad, idx) => {
      const safeId = ad.id.replace(/[^a-zA-Z0-9_-]/g, "") || generateSafeDocId("ad");
      const clean = sanitizeAdPayload({
        category: ad.category,
        title: ad.title,
        subtitle: ad.subtitle,
        description: ad.description,
        priceLabel: ad.priceLabel,
        warrantyNote: ad.warrantyNote || "",
        highlights: ad.highlights,
        imageUrls: ad.imageUrls?.length
          ? ad.imageUrls
          : ad.imageUrl
          ? [ad.imageUrl]
          : [],
        whatsappText: ad.whatsappText,
        featured: Boolean(ad.featured),
        active: true,
        sortOrder: (idx + 1) * 10,
      });
      batch.set(doc(db, "ads", safeId), {
        ...clean,
        createdByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const cleanSettings = sanitizeAdSettingsPayload(settings);
    batch.set(doc(db, "ad_settings", "laguna"), {
      ...cleanSettings,
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordPlayerHistory(
  input: PlayerHistoryInput
): Promise<void> {
  const clean = sanitizePlayerHistoryInput(input);
  const id = generateSafeDocId("plr");
  const path = `player_history/${id}`;

  try {
    await setDoc(doc(db, "player_history", id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Log structured Firestore error without crashing gameplay UX
    console.warn("[playglow] failed to record player history:", path, err);
  }
}

export function subscribePlayerHistoryAdmin(
  onData: (entries: PlayerHistoryEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "player_history";
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const entries: PlayerHistoryEntry[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            playerName: String(data.playerName || "player 1"),
            genre: String(data.genre || "runner"),
            hero: String(data.hero || ""),
            vibe: String(data.vibe || ""),
            gameTitle: String(data.gameTitle || ""),
            source: ALLOWED_SOURCES.includes(data.source)
              ? data.source
              : "name_step",
            createdAtMs: timestampToMs(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(entries);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function deletePlayerHistoryEntry(id: string): Promise<void> {
  const path = `player_history/${id}`;
  try {
    await deleteDoc(doc(db, "player_history", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Compress an uploaded product image file in the browser so it fits cleanly
 * under the 120KB Firestore per-image boundary and syncs instantly across all devices.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal membaca file gambar."));
      el.src = bitmapUrl;
    });

    const maxW = 760;
    const maxH = 520;
    let targetW = img.naturalWidth || 760;
    let targetH = img.naturalHeight || 480;
    const ratio = Math.min(1, maxW / targetW, maxH / targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas tidak tersedia.");
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let quality = 0.78;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length > MAX_IMAGE_STR_LEN - 4000 && quality > 0.35) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    if (dataUrl.length > MAX_IMAGE_STR_LEN) {
      // Scale down further if still large
      canvas.width = Math.round(targetW * 0.7);
      canvas.height = Math.round(targetH * 0.7);
      const ctx2 = canvas.getContext("2d");
      if (ctx2) {
        ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL("image/jpeg", 0.65);
      }
    }
    if (dataUrl.length > MAX_IMAGE_STR_LEN) {
      throw new Error("Ukuran foto terlalu besar. Gunakan foto yang lebih ringan.");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
