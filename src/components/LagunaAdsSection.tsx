import React, { useEffect, useState, useCallback, useMemo } from "react";
import type {
  AdSettingsDoc,
  LagunaPromoFeed,
  LagunaServiceAd,
  LagunaServiceCategory,
} from "../types/laguna";
import {
  fetchPublicPromoData,
  subscribePromoSyncStream,
} from "../api/adminApi";
import { ProductPhotoSlider } from "./ProductPhotoSlider";

type FilterValue = "all" | LagunaServiceCategory;

export const INITIAL_FALLBACK_FEED: LagunaPromoFeed = {
  brandName: "Laguna Network",
  tagline: "POWERING CONNECTIVITY. GUARDING THE FUTURE",
  sectionHeading: "Layanan & Promo Laguna Network",
  sourceUrl: "",
  heroImageUrl: null,
  services: [
    {
      id: "vpn-remote",
      index: "01",
      category: "vpn",
      title: "VPN Remote",
      subtitle: "Akses perangkat jaringan dari mana saja",
      description:
        "Dapat remote Winbox, Webfig, API, dll secara stabil tanpa perlu IP publik statis.",
      priceLabel: "Mulai Rp 10K / bulan",
      highlights: [
        "Remote Winbox & Webfig",
        "Akses API & Manajemen Router",
        "Koneksi Stabil 24/7",
      ],
      imageUrl: null,
      imageUrls: [],
      whatsappText:
        "Halo Laguna Network, saya tertarik berlangganan layanan VPN Remote (mulai 10K/bulan).",
      active: true,
      sortOrder: 10,
    },
    {
      id: "jasa-setting",
      index: "02",
      category: "setting",
      title: "Jasa Setting Jaringan",
      subtitle: "Konfigurasi profesional & siap pakai",
      description:
        "Kami menawarkan jasa setting Mikrotik, OLT, jaringan kantor, dan kebutuhan jaringan lainnya.",
      priceLabel: "Konsultasi & Penawaran",
      warrantyNote: "Layanan kami bergaransi 1 Bulan",
      highlights: [
        "Setting Mikrotik",
        "Konfigurasi OLT",
        "Jaringan Kantor",
        "Garansi Layanan 1 Bulan",
      ],
      imageUrl: null,
      imageUrls: [],
      whatsappText:
        "Halo Laguna Network, saya ingin konsultasi Jasa Setting (Mikrotik / OLT / Jaringan Kantor).",
      active: true,
      sortOrder: 20,
    },
    {
      id: "monitor-jaringan",
      index: "03",
      category: "monitoring",
      title: "Monitor Jaringan",
      subtitle: "Solusi lengkap untuk RT/RW-Net & ISP lokal",
      description:
        "Sistem ini cocok untuk penyedia layanan RT/RW-Net atau siapa saja yang ingin memantau topologi jaringan, status klien, dan jalur kabel dengan fitur lengkap.",
      priceLabel: "Mulai Rp 150K / bulan",
      highlights: [
        "WhatsApp Gateway",
        "Monitor Traffic",
        "Monitor Up/Down Client",
        "Create Hotspot & PPPoE via Aplikasi",
        "Login Admin, Teknis, Staff, Tamu",
        "Map Lokasi Client",
        "Add Multi Server",
      ],
      imageUrl: null,
      imageUrls: [],
      whatsappText:
        "Halo Laguna Network, saya ingin info lengkap layanan Monitor Jaringan (mulai 150K/bulan).",
      featured: true,
      active: true,
      sortOrder: 30,
    },
  ],
  ctaHeadline: "Ada pertanyaan?",
  ctaDescription:
    "Hubungi kami untuk mendapatkan informasi selengkapnya mengenai produk kami.",
  whatsappUrl: "https://wa.me/6285117217443",
  phoneDisplay: "+62 851-1721-7443",
  address: "Beteng Bligo, Ngluwar, Magelang",
  subpages: [],
  syncedAt: "",
  sourceStatus: "fallback",
};

const BASE_FILTER_OPTIONS: ReadonlyArray<{ id: FilterValue; label: string }> = [
  { id: "all", label: "Semua Layanan" },
  { id: "vpn", label: "VPN Remote" },
  { id: "monitoring", label: "Monitor Jaringan" },
  { id: "setting", label: "Jasa Setting" },
  { id: "promo", label: "Promo Lainnya" },
];

function buildWhatsAppHref(baseUrl: string, message: string): string {
  const cleanBase = baseUrl.split("?")[0];
  return `${cleanBase}?text=${encodeURIComponent(message)}`;
}

interface LagunaAdsSectionProps {
  onBackToArcade: () => void;
  onOpenAdmin: () => void;
  onSeedDataReady?: (seedAds: LagunaServiceAd[], seedSettings: AdSettingsDoc) => void;
}

export const LagunaAdsSection: React.FC<LagunaAdsSectionProps> = ({
  onBackToArcade,
  onOpenAdmin,
  onSeedDataReady,
}) => {
  const [fallbackFeed, setFallbackFeed] = useState<LagunaPromoFeed>(
    INITIAL_FALLBACK_FEED
  );
  const [cloudAds, setCloudAds] = useState<LagunaServiceAd[] | null>(null);
  const [cloudSettings, setCloudSettings] = useState<AdSettingsDoc | null>(null);

  const [activeFilter, setActiveFilter] = useState<FilterValue>("all");
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  // Fetch initial seed images/copy from server proxy once (used only when Firestore has no custom ads yet)
  const loadFallbackSeed = useCallback(async () => {
    try {
      const resp = await fetch("/api/laguna-ads");
      if (!resp.ok) return;
      const data = (await resp.json()) as LagunaPromoFeed;
      if (data && Array.isArray(data.services) && data.services.length > 0) {
        const normalizedServices = data.services.map((s) => ({
          ...s,
          imageUrls: s.imageUrls?.length
            ? s.imageUrls
            : s.imageUrl
            ? [s.imageUrl]
            : [],
        }));
        setFallbackFeed({ ...data, services: normalizedServices });
        onSeedDataReady?.(normalizedServices, {
          brandName: data.brandName,
          tagline: data.tagline,
          leadText:
            "Solusi VPN Remote, sistem monitoring jaringan RT/RW-Net, hingga jasa setting Mikrotik & OLT bergaransi.",
          heroImageUrls: data.heroImageUrl ? [data.heroImageUrl] : [],
          whatsappUrl: data.whatsappUrl,
          phoneDisplay: data.phoneDisplay,
          address: data.address,
          ctaHeadline: data.ctaHeadline,
          ctaDescription: data.ctaDescription,
        });
      }
    } catch {
      // Keep default fallback silently
    }
  }, [onSeedDataReady]);

  useEffect(() => {
    void loadFallbackSeed();
  }, [loadFallbackSeed]);

  // Real-time multi-device sync via server-sent events + initial fetch
  useEffect(() => {
    let active = true;
    void fetchPublicPromoData()
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.ads)) setCloudAds(data.ads);
        if (data.settings) setCloudSettings(data.settings);
      })
      .catch(() => {
        // Keep fallback feed on transient offline/error
      });

    const unsub = subscribePromoSyncStream({
      onPromoUpdate: (data) => {
        if (!active) return;
        if (Array.isArray(data.ads)) setCloudAds(data.ads);
        if (data.settings) setCloudSettings(data.settings);
      },
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const effectiveAds = useMemo<LagunaServiceAd[]>(() => {
    if (cloudAds && cloudAds.length > 0) {
      return cloudAds;
    }
    return fallbackFeed.services;
  }, [cloudAds, fallbackFeed.services]);

  const effectiveBrand = cloudSettings?.brandName || fallbackFeed.brandName;
  const effectiveTagline = cloudSettings?.tagline || fallbackFeed.tagline;
  const effectiveLead =
    cloudSettings?.leadText ||
    "Solusi VPN Remote, sistem monitoring jaringan RT/RW-Net, hingga jasa setting Mikrotik & OLT bergaransi.";
  const effectiveWhatsapp =
    cloudSettings?.whatsappUrl || fallbackFeed.whatsappUrl;
  const effectivePhone =
    cloudSettings?.phoneDisplay || fallbackFeed.phoneDisplay;
  const effectiveAddress = cloudSettings?.address || fallbackFeed.address;
  const effectiveCtaHeadline =
    cloudSettings?.ctaHeadline || fallbackFeed.ctaHeadline;
  const effectiveCtaDesc =
    cloudSettings?.ctaDescription || fallbackFeed.ctaDescription;

  const heroImages = useMemo<string[]>(() => {
    if (cloudSettings?.heroImageUrls && cloudSettings.heroImageUrls.length > 0) {
      return cloudSettings.heroImageUrls;
    }
    return fallbackFeed.heroImageUrl ? [fallbackFeed.heroImageUrl] : [];
  }, [cloudSettings?.heroImageUrls, fallbackFeed.heroImageUrl]);

  const filterTabs = useMemo(() => {
    const hasPromo = effectiveAds.some((ad) => ad.category === "promo");
    return hasPromo
      ? BASE_FILTER_OPTIONS
      : BASE_FILTER_OPTIONS.filter((opt) => opt.id !== "promo");
  }, [effectiveAds]);

  const visibleServices: LagunaServiceAd[] =
    activeFilter === "all"
      ? effectiveAds
      : effectiveAds.filter((svc) => svc.category === activeFilter);

  return (
    <section
      id="laguna-ads"
      className="laguna-section"
      aria-labelledby="laguna-ads-heading"
    >
      <div className="laguna-container">
        {/* Top Editorial Masthead — matches Playglow's dark plum + yellow theme */}
        <header className="laguna-masthead">
          <div className="laguna-masthead-copy">
            <p className="laguna-kicker">
              <span>Iklan Partner</span>
              <span aria-hidden="true">&middot;</span>
              <span>{effectiveBrand}</span>
              <span aria-hidden="true">&middot;</span>
              <span>Magelang</span>
            </p>
            <h2 id="laguna-ads-heading" className="laguna-headline">
              {effectiveBrand}
            </h2>
            <p className="laguna-tagline">{effectiveTagline}</p>
            <p className="laguna-lead">{effectiveLead}</p>
            <div className="laguna-hero-actions">
              <a
                href={buildWhatsAppHref(
                  effectiveWhatsapp,
                  `Halo ${effectiveBrand}, saya melihat promo di aplikasi Playglow dan ingin bertanya mengenai layanan Anda.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="pill primary"
              >
                Hubungi via WhatsApp &rarr;
              </a>
            </div>
          </div>

          <div className="laguna-masthead-media">
            <ProductPhotoSlider
              images={heroImages}
              altBase={`${effectiveBrand} — ${effectiveTagline}`}
              category="hero"
              fallbackTitle={effectiveBrand}
            />
            <div className="laguna-media-scrim" aria-hidden="true" />
            <div className="laguna-media-caption">
              <span className="laguna-caption-title">{effectiveBrand}</span>
              <span className="laguna-caption-sub">{effectivePhone}</span>
            </div>
          </div>
        </header>

        {/* Filter Bar & Admin Dashboard Trigger */}
        <div className="laguna-toolbar">
          <div
            className="laguna-filters"
            role="tablist"
            aria-label="Filter layanan iklan"
          >
            {filterTabs.map((opt) => {
              const isActive = activeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`laguna-filter-btn${isActive ? " is-active" : ""}`}
                  onClick={() => setActiveFilter(opt.id)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="laguna-sync-btn"
            onClick={onOpenAdmin}
          >
            Dashboard Admin
          </button>
        </div>

        {/* Service Ad Cards Grid */}
        <div
          className={`laguna-grid${
            activeFilter === "all" ? " is-asymmetric" : " is-filtered"
          }`}
        >
          {visibleServices.map((service) => {
            const isExpanded = expandedCardId === service.id;
            const visibleHighlights =
              isExpanded || service.highlights.length <= 4
                ? service.highlights
                : service.highlights.slice(0, 4);
            const hiddenCount =
              service.highlights.length - visibleHighlights.length;
            const cardPhotos =
              service.imageUrls && service.imageUrls.length > 0
                ? service.imageUrls
                : service.imageUrl
                ? [service.imageUrl]
                : [];

            return (
              <article
                key={service.id}
                className={`laguna-card${
                  service.featured && activeFilter === "all"
                    ? " is-featured"
                    : ""
                }`}
              >
                <div className="laguna-card-media">
                  <ProductPhotoSlider
                    images={cardPhotos}
                    altBase={`${service.title} — ${effectiveBrand}`}
                    category={service.category}
                    fallbackTitle={service.title}
                  />
                  <div className="laguna-media-scrim" aria-hidden="true" />
                </div>

                <div className="laguna-card-body">
                  <div className="laguna-card-meta">
                    <span>
                      {service.index}. {service.subtitle || service.title}
                    </span>
                    {service.warrantyNote && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span>{service.warrantyNote}</span>
                      </>
                    )}
                  </div>

                  <div className="laguna-card-head">
                    <h3 className="laguna-card-title">{service.title}</h3>
                    <div className="laguna-card-price">{service.priceLabel}</div>
                  </div>

                  <p className="laguna-card-desc">{service.description}</p>

                  {visibleHighlights.length > 0 && (
                    <ul className="laguna-feature-list">
                      {visibleHighlights.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}

                  <div className="laguna-card-actions">
                    <a
                      href={buildWhatsAppHref(
                        effectiveWhatsapp,
                        service.whatsappText ||
                          `Halo ${effectiveBrand}, saya tertarik dengan ${service.title}.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="laguna-card-cta"
                    >
                      Pesan {service.title} &rarr;
                    </a>

                    {service.highlights.length > 4 && (
                      <button
                        type="button"
                        className="laguna-expand-btn"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedCardId(isExpanded ? null : service.id)
                        }
                      >
                        {isExpanded
                          ? "Sembunyikan fitur"
                          : `+${hiddenCount} fitur lainnya`}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Closing Contact Strip + Back to Arcade */}
        <footer className="laguna-footer">
          <div className="laguna-footer-contact">
            <h3 className="laguna-footer-title">{effectiveCtaHeadline}</h3>
            <p className="laguna-footer-desc">{effectiveCtaDesc}</p>
            <div className="laguna-contact-meta">
              <span>WhatsApp: {effectivePhone}</span>
              <span aria-hidden="true">&middot;</span>
              <span>Alamat: {effectiveAddress}</span>
            </div>
          </div>

          <div className="laguna-footer-actions">
            <a
              href={buildWhatsAppHref(
                effectiveWhatsapp,
                `Halo ${effectiveBrand}, saya ingin bertanya lebih lanjut mengenai layanan Anda.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="pill primary"
            >
              Hubungi Kami &rarr;
            </a>
            <button
              type="button"
              className="pill ghost"
              onClick={onBackToArcade}
            >
              &uarr; Kembali ke Arcade
            </button>
          </div>
        </footer>
      </div>
    </section>
  );
};
