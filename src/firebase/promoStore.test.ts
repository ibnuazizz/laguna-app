import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeImageUrls,
  sanitizeAdPayload,
  sanitizeAdSettingsPayload,
  sanitizePlayerHistoryInput,
  generateSafeDocId,
  MAX_AD_IMAGES,
} from "./promoStore";

test("normalizeImageUrls filters invalid protocols, deduplicates, and caps at MAX_AD_IMAGES", () => {
  const input = [
    "https://example.com/1.jpg",
    "javascript:alert(1)",
    "https://example.com/1.jpg",
    "/api/laguna-image?url=abc",
    "data:image/jpeg;base64,/9j/4AAQ",
    "https://example.com/4.jpg",
    "https://example.com/5.jpg",
    "https://example.com/6.jpg",
    "https://example.com/7.jpg",
    "https://example.com/8.jpg",
  ];
  const res = normalizeImageUrls(input);
  assert.equal(res.length, MAX_AD_IMAGES);
  assert.equal(res.includes("javascript:alert(1)"), false);
  assert.equal(res[0], "https://example.com/1.jpg");
  assert.equal(res[1], "/api/laguna-image?url=abc");
});

test("sanitizeAdPayload enforces schema bounds and category enum", () => {
  const res = sanitizeAdPayload({
    category: "invalid_cat" as any,
    title: "A".repeat(120),
    description: "Desc",
    priceLabel: "Rp 50K",
    highlights: Array.from({ length: 15 }, (_, i) => `Fitur ${i + 1}`),
    sortOrder: -50,
  });
  assert.equal(res.category, "promo");
  assert.equal(res.title.length, 80);
  assert.equal(res.highlights.length, 10);
  assert.equal(res.sortOrder, 0);
  assert.equal(res.active, true);
});

test("sanitizeAdSettingsPayload enforces HTTPS WhatsApp URL fallback", () => {
  const res = sanitizeAdSettingsPayload({
    brandName: "Laguna Network",
    whatsappUrl: "http://insecure.example.com",
  });
  assert.equal(res.whatsappUrl, "https://wa.me/6285117217443");
});

test("sanitizePlayerHistoryInput normalizes empty names, invalid genres, and max lengths", () => {
  const res = sanitizePlayerHistoryInput({
    playerName: "   ",
    genre: "unknown_genre",
    hero: "X".repeat(200),
    source: "insert_coin",
  });
  assert.equal(res.playerName, "player 1");
  assert.equal(res.genre, "runner");
  assert.equal(res.hero.length, 120);
  assert.equal(res.source, "insert_coin");
});

test("generateSafeDocId matches Firestore security rules regex", () => {
  const id = generateSafeDocId("ad item!");
  assert.match(id, /^[a-zA-Z0-9_-]+$/);
  assert.ok(id.length <= 128);
});
