import React, { useEffect, useState } from "react";
import type { LagunaServiceCategory } from "../types/laguna";

interface ProductPhotoSliderProps {
  images: string[];
  altBase: string;
  category: LagunaServiceCategory | "hero";
  fallbackTitle: string;
  autoSlideMs?: number;
  compact?: boolean;
}

const ServiceVisualFallback: React.FC<{
  category: LagunaServiceCategory | "hero";
  title: string;
}> = ({ category, title }) => (
  <div className={`laguna-media-fallback is-${category}`} aria-hidden="true">
    <svg
      viewBox="0 0 320 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="laguna-media-svg"
    >
      <defs>
        <linearGradient
          id={`lg-${category}`}
          x1="0"
          y1="0"
          x2="320"
          y2="180"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2a1419" />
          <stop offset="100%" stopColor="#140a0c" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#lg-${category})`} />
      <g stroke="rgba(255,241,232,0.12)" strokeWidth="1">
        <line x1="0" y1="45" x2="320" y2="45" />
        <line x1="0" y1="90" x2="320" y2="90" />
        <line x1="0" y1="135" x2="320" y2="135" />
        <line x1="80" y1="0" x2="80" y2="180" />
        <line x1="160" y1="0" x2="160" y2="180" />
        <line x1="240" y1="0" x2="240" y2="180" />
      </g>
      <path
        d="M44 128 L108 82 L176 102 L248 54 L286 72"
        stroke="#FFEC27"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="44" cy="128" r="5" fill="#FFEC27" />
      <circle cx="108" cy="82" r="5" fill="#FFF1E8" />
      <circle cx="176" cy="102" r="5" fill="#FFEC27" />
      <circle cx="248" cy="54" r="6" fill="#FFEC27" />
      <circle cx="286" cy="72" r="4" fill="#ff6e59" />
    </svg>
    <span className="laguna-media-fallback-label">{title}</span>
  </div>
);

export const ProductPhotoSlider: React.FC<ProductPhotoSliderProps> = ({
  images,
  altBase,
  category,
  fallbackTitle,
  autoSlideMs = 3500,
  compact = false,
}) => {
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [paused, setPaused] = useState<boolean>(false);

  const validImages = images.filter((u) => Boolean(u) && !failedMap[u]);
  const count = validImages.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [images.join("|")]);

  useEffect(() => {
    if (count <= 1 || paused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, autoSlideMs);
    return () => window.clearInterval(timer);
  }, [count, paused, autoSlideMs]);

  if (count === 0) {
    return <ServiceVisualFallback category={category} title={fallbackTitle} />;
  }

  const safeIndex = activeIndex % count;

  const goPrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + count) % count);
  };

  const goNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % count);
  };

  return (
    <div
      className={`photo-slider${compact ? " is-compact" : ""}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-roledescription={count > 1 ? "carousel" : undefined}
      aria-label={count > 1 ? `Galeri foto ${altBase}` : undefined}
    >
      <div
        className="photo-slider-track"
        style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
      >
        {validImages.map((src, idx) => (
          <div className="photo-slider-slide" key={`${src}-${idx}`}>
            <img
              src={src}
              alt={`${altBase}${count > 1 ? ` (${idx + 1} dari ${count})` : ""}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="laguna-media-img"
              onError={() =>
                setFailedMap((prev) => ({ ...prev, [src]: true }))
              }
            />
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          <div className="photo-slider-counter" aria-live="off">
            {safeIndex + 1} / {count}
          </div>
          <button
            type="button"
            className="photo-slider-nav is-prev"
            aria-label={`Foto sebelumnya untuk ${altBase}`}
            onClick={goPrev}
          >
            &lsaquo;
          </button>
          <button
            type="button"
            className="photo-slider-nav is-next"
            aria-label={`Foto berikutnya untuk ${altBase}`}
            onClick={goNext}
          >
            &rsaquo;
          </button>
          <div className="photo-slider-dots" role="tablist" aria-label="Pilih foto">
            {validImages.map((_, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={`Tampilkan foto ${idx + 1}`}
                className={`photo-slider-dot${
                  idx === safeIndex ? " is-active" : ""
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex(idx);
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};
