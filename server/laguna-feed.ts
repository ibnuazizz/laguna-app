import express from "express";
import type {
  LagunaPromoFeed,
  LagunaServiceAd,
  LagunaSubpageLink,
} from "../src/types/laguna";

export const LAGUNA_BASE_ORIGIN = "https://sites.google.com";
export const LAGUNA_SOURCE_URL =
  "https://sites.google.com/view/laguna-produk/beranda";

const CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

interface CacheEntry {
  feed: LagunaPromoFeed;
  expiresAt: number;
}

let cachedFeed: CacheEntry | null = null;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isAllowedLagunaImageUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "sites.google.com" &&
      parsed.pathname.startsWith("/sitesv-images-rt/")
    ) {
      return true;
    }
    if (/^lh[0-9]+\.googleusercontent\.com$/i.test(host)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function toProxiedImageUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !isAllowedLagunaImageUrl(rawUrl)) return null;
  return `/api/laguna-image?url=${encodeURIComponent(rawUrl)}`;
}

const SUBPAGE_LABEL_MAP: Record<string, string> = {
  "/view/laguna-produk/beranda": "Beranda",
  "/view/laguna-produk/daftar-harga": "Daftar Harga",
  "/view/laguna-produk/vpn": "Layanan VPN",
  "/view/laguna-produk/droadband-vs-dedicated": "Broadband vs Dedicated",
  "/view/laguna-produk/stock-barang": "Stock Barang",
  "/view/laguna-produk/dukung-kami": "Dukung Kami",
};

function labelFromSubpagePath(pathname: string): string {
  if (SUBPAGE_LABEL_MAP[pathname]) return SUBPAGE_LABEL_MAP[pathname];
  const slug = pathname.split("/").filter(Boolean).pop() || "Halaman";
  return slug
    .replace(/-/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getFallbackLagunaFeed(syncedAt = new Date().toISOString()): LagunaPromoFeed {
  const defaultSubpages: LagunaSubpageLink[] = Object.entries(SUBPAGE_LABEL_MAP).map(
    ([subPath, label]) => ({
      label,
      path: subPath,
      href: `${LAGUNA_BASE_ORIGIN}${subPath}`,
    })
  );

  return {
    brandName: "Laguna Network",
    tagline: "Powering Connectivity. Guarding the Future.",
    sectionHeading: "Layanan & Promo Laguna Network",
    sourceUrl: LAGUNA_SOURCE_URL,
    heroImageUrl: null,
    services: [
      {
        id: "vpn-remote",
        index: "01",
        category: "vpn",
        title: "VPN Remote",
        subtitle: "Akses perangkat jaringan dari mana saja",
        description:
          "Koneksi terowongan privat yang stabil untuk remote Winbox, Webfig, API, dan perangkat router tanpa perlu IP publik statis.",
        priceLabel: "Mulai Rp 10K / bulan",
        highlights: [
          "Remote Winbox & Webfig",
          "Akses API & Manajemen Router",
          "Koneksi Stabil 24/7",
        ],
        imageUrl: null,
        whatsappText:
          "Halo Laguna Network, saya tertarik berlangganan layanan VPN Remote (mulai 10K/bulan).",
      },
      {
        id: "jasa-setting",
        index: "02",
        category: "setting",
        title: "Jasa Setting Jaringan",
        subtitle: "Konfigurasi profesional & siap pakai",
        description:
          "Layanan instalasi, optimasi, dan troubleshooting perangkat jaringan untuk operasional bisnis maupun infrastruktur RT/RW-Net.",
        priceLabel: "Konsultasi & Penawaran",
        warrantyNote: "Bergaransi 1 Bulan",
        highlights: [
          "Setting Mikrotik & Routing",
          "Konfigurasi OLT & Distribusi Fiber",
          "Setup Jaringan Kantor & Skala Bisnis",
          "Garansi Layanan 1 Bulan",
        ],
        imageUrl: null,
        whatsappText:
          "Halo Laguna Network, saya ingin konsultasi Jasa Setting (Mikrotik / OLT / Jaringan Kantor).",
      },
      {
        id: "monitor-jaringan",
        index: "03",
        category: "monitoring",
        title: "Monitor Jaringan",
        subtitle: "Solusi lengkap untuk RT/RW-Net & ISP lokal",
        description:
          "Sistem pemantauan topologi jaringan, status klien aktif/offline, dan jalur kabel secara real-time dalam satu dashboard terpadu.",
        priceLabel: "Mulai Rp 150K / bulan",
        highlights: [
          "WhatsApp Gateway otomatis",
          "Monitor Traffic & Up/Down Client",
          "Create Hotspot & PPPoE via Aplikasi",
          "Multi-Role Login (Admin, Teknis, Staff, Tamu)",
          "Map Lokasi Client & Multi Server",
        ],
        imageUrl: null,
        whatsappText:
          "Halo Laguna Network, saya ingin info lengkap layanan Monitor Jaringan (mulai 150K/bulan).",
        featured: true,
      },
    ],
    ctaHeadline: "Ada pertanyaan mengenai produk kami?",
    ctaDescription:
      "Hubungi tim Laguna Network untuk konsultasi teknis, penawaran paket, atau pemesanan langsung.",
    whatsappUrl: "https://wa.me/6285117217443",
    phoneDisplay: "+62 851-1721-7443",
    address: "Beteng Bligo, Ngluwar, Magelang",
    subpages: defaultSubpages,
    syncedAt,
    sourceStatus: "fallback",
  };
}

function extractSectionImages(sectionHtml: string): string[] {
  const urls = new Set<string>();
  const regex =
    /(?:src=|background-image:\s*url\()["']?(https:\/\/sites\.google\.com\/sitesv-images-rt\/[^"')\s]+)/gi;
  for (const match of sectionHtml.matchAll(regex)) {
    const raw = decodeHtmlEntities(match[1]);
    if (isAllowedLagunaImageUrl(raw)) {
      urls.add(raw);
    }
  }
  return [...urls];
}

function extractSectionTexts(sectionHtml: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const match of sectionHtml.matchAll(/>([^<]{2,260})</g)) {
    const clean = decodeHtmlEntities(match[1]);
    if (
      !clean ||
      clean.length < 2 ||
      clean.startsWith("{") ||
      clean.startsWith("var ") ||
      clean.startsWith("function") ||
      clean.startsWith(".") ||
      clean.includes("DOCS_") ||
      clean.includes("AF_initDataCallback")
    ) {
      continue;
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizePrice(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const match = cleaned.match(/harga\s+mulai\s+([0-9]+k)\s*\/\s*bulan/i);
  if (match) {
    return `Mulai Rp ${match[1].toUpperCase()} / bulan`;
  }
  return cleaned;
}

export function parseLagunaHtml(
  html: string,
  syncedAt = new Date().toISOString()
): LagunaPromoFeed {
  const fallback = getFallbackLagunaFeed(syncedAt);
  if (!html || typeof html !== "string" || html.length < 100) {
    return fallback;
  }

  const sections = html.split(/<section\b/i).slice(1);
  if (sections.length === 0) {
    return fallback;
  }

  const allText = extractSectionTexts(html);

  // Extract brand name & tagline
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const brandName = titleMatch
    ? decodeHtmlEntities(titleMatch[1])
    : fallback.brandName;

  const taglineRaw = allText.find((t) =>
    /powering connectivity/i.test(t)
  );
  const tagline = taglineRaw
    ? taglineRaw.replace(/\s*😉\s*$/u, "").trim()
    : fallback.tagline;

  // Extract WhatsApp link
  const waMatch = html.match(/wa\.me(?:%2F|\/)([0-9]{8,15})/i);
  const whatsappUrl = waMatch
    ? `https://wa.me/${waMatch[1]}`
    : fallback.whatsappUrl;

  const phoneRaw = allText.find((t) => /\+62\s*[0-9-]+/.test(t));
  const phoneDisplay = phoneRaw || fallback.phoneDisplay;

  const addressRaw = allText.find((t) => /beteng\s+bligo/i.test(t));
  const address = addressRaw
    ? addressRaw.replace(/^:\s*/, "").trim()
    : fallback.address;

  // Extract subpages
  const subpagePaths = new Set<string>();
  for (const match of html.matchAll(/href="(\/view\/laguna-produk(?:\/[a-z0-9-]+)?)"/gi)) {
    subpagePaths.add(match[1]);
  }
  const subpages: LagunaSubpageLink[] =
    subpagePaths.size > 0
      ? [...subpagePaths].map((subPath) => ({
          label: labelFromSubpagePath(subPath),
          path: subPath,
          href: `${LAGUNA_BASE_ORIGIN}${subPath}`,
        }))
      : fallback.subpages;

  // Map sections by content keywords so live edits stay aligned with their images
  let heroImageRaw: string | null = null;
  let vpnSection: { texts: string[]; images: string[] } | null = null;
  let monitorSection: { texts: string[]; images: string[] } | null = null;
  let settingSection: { texts: string[]; images: string[] } | null = null;

  for (const sec of sections) {
    const texts = extractSectionTexts(sec);
    const images = extractSectionImages(sec);
    const joined = texts.join(" ").toLowerCase();

    if (!heroImageRaw && (joined.includes("powering connectivity") || joined.includes("laguna network"))) {
      heroImageRaw = images[0] || null;
    }
    if (!vpnSection && joined.includes("vpn remote")) {
      vpnSection = { texts, images };
    } else if (!monitorSection && joined.includes("monitor jaringan")) {
      monitorSection = { texts, images };
    } else if (!settingSection && joined.includes("jasa setting")) {
      settingSection = { texts, images };
    }
  }

  const services: LagunaServiceAd[] = fallback.services.map((base) => {
    if (base.id === "vpn-remote" && vpnSection) {
      const desc = vpnSection.texts.find((t) => /winbox|webfig|api/i.test(t));
      const price = vpnSection.texts.find((t) => /harga\s+mulai/i.test(t));
      return {
        ...base,
        description: desc || base.description,
        priceLabel: normalizePrice(price, base.priceLabel),
        imageUrl: toProxiedImageUrl(vpnSection.images[0]),
      };
    }

    if (base.id === "monitor-jaringan" && monitorSection) {
      const desc = monitorSection.texts.find((t) =>
        /rt\/rw-net|topologi/i.test(t)
      );
      const price = monitorSection.texts.find((t) => /harga\s+mulai/i.test(t));
      const fiturIdx = monitorSection.texts.findIndex(
        (t) => t.toLowerCase() === "fitur"
      );
      let highlights = base.highlights;
      if (fiturIdx >= 0) {
        const rawFeatures = monitorSection.texts
          .slice(fiturIdx + 1)
          .filter((t) => !/harga\s+mulai/i.test(t));
        const merged: string[] = [];
        for (let i = 0; i < rawFeatures.length; i++) {
          const item = rawFeatures[i];
          if (/create hotspot/i.test(item) && rawFeatures[i + 1] && /plikasi/i.test(rawFeatures[i + 1])) {
            merged.push("Create Hotspot & PPPoE via Aplikasi");
            i++;
          } else if (!/^a?plikasi$/i.test(item)) {
            merged.push(item.replace(/,/g, ", ").replace(/\s+/g, " ").trim());
          }
        }
        if (merged.length >= 3) {
          highlights = merged;
        }
      }
      return {
        ...base,
        description: desc || base.description,
        priceLabel: normalizePrice(price, base.priceLabel),
        highlights,
        imageUrl: toProxiedImageUrl(monitorSection.images[0]),
      };
    }

    if (base.id === "jasa-setting" && settingSection) {
      const warranty = settingSection.texts.find((t) => /garansi/i.test(t));
      const items = settingSection.texts.filter((t) =>
        /mikrotik|olt|jaringan kantor/i.test(t)
      );
      return {
        ...base,
        warrantyNote: warranty || base.warrantyNote,
        highlights:
          items.length >= 2
            ? [...items.map((x) => (x.toLowerCase() === "jaringan kantor" ? "Jaringan Kantor" : x)), "Garansi 1 Bulan"]
            : base.highlights,
        imageUrl: toProxiedImageUrl(settingSection.images[0]),
      };
    }

    return base;
  });

  return {
    brandName,
    tagline,
    sectionHeading: "Layanan & Promo Laguna Network",
    sourceUrl: LAGUNA_SOURCE_URL,
    heroImageUrl: toProxiedImageUrl(heroImageRaw),
    services,
    ctaHeadline:
      allText.find((t) => /ada pertanyaan/i.test(t)) || fallback.ctaHeadline,
    ctaDescription: fallback.ctaDescription,
    whatsappUrl,
    phoneDisplay,
    address,
    subpages,
    syncedAt,
    sourceStatus: "live",
  };
}

async function fetchLiveLagunaFeed(): Promise<LagunaPromoFeed> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(LAGUNA_SOURCE_URL, {
      signal: controller.signal,
      headers: {
        "User-Agent": "PlayglowPromoSync/1.0",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const html = await resp.text();
    const parsed = parseLagunaHtml(html, new Date().toISOString());
    cachedFeed = {
      feed: parsed,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export function createLagunaRouter(): express.Router {
  const router = express.Router();

  router.get("/laguna-ads", async (req, res) => {
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";

    if (!forceRefresh && cachedFeed && Date.now() < cachedFeed.expiresAt) {
      res.setHeader("Cache-Control", "public, max-age=60");
      res.json({ ...cachedFeed.feed, sourceStatus: "cached" });
      return;
    }

    try {
      const feed = await fetchLiveLagunaFeed();
      res.setHeader("Cache-Control", "public, max-age=60");
      res.json(feed);
    } catch (err: any) {
      console.warn("[laguna-feed] live fetch failed, using fallback:", err?.message || err);
      if (cachedFeed) {
        res.json({ ...cachedFeed.feed, sourceStatus: "cached" });
        return;
      }
      res.json(getFallbackLagunaFeed());
    }
  });

  router.get("/laguna-image", async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
    if (!isAllowedLagunaImageUrl(rawUrl)) {
      res.status(400).json({ error: "Invalid image URL" });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const upstream = await fetch(rawUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": "PlayglowPromoSync/1.0",
          Accept: "image/*",
        },
      });
      if (!upstream.ok) {
        res.status(502).end();
        return;
      }
      const contentType = upstream.headers.get("content-type") || "";
      if (!contentType.toLowerCase().startsWith("image/")) {
        res.status(415).end();
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > MAX_IMAGE_BYTES) {
        res.status(413).end();
        return;
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(504).end();
    } finally {
      clearTimeout(timer);
    }
  });

  return router;
}
