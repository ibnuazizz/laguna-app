import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import {
  validateUsername,
  validatePassword,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  resolveSafeStorePath,
  normalizeImageUrls,
  sanitizeAdInput,
  sanitizeAdSettingsInput,
  sanitizePlayerHistoryInput,
} from "./admin-auth-store";

test("validateUsername enforces format and length bounds", () => {
  assert.equal(validateUsername("admin").ok, true);
  assert.equal(validateUsername("laguna_01.net-id").ok, true);
  assert.equal(validateUsername("ab").ok, false);
  assert.equal(validateUsername("bad user name").ok, false);
  assert.equal(validateUsername("admin<script>").ok, false);
});

test("validatePassword enforces minimum and maximum length", () => {
  assert.equal(validatePassword("12345").ok, false);
  assert.equal(validatePassword("laguna2026!").ok, true);
  assert.equal(validatePassword("a".repeat(129)).ok, false);
});

test("hashPassword and verifyPassword use salted scrypt and reject wrong passwords", () => {
  const { salt, hash } = hashPassword("SecretPass#123");
  assert.notEqual(hash, "SecretPass#123");
  assert.equal(verifyPassword("SecretPass#123", salt, hash), true);
  assert.equal(verifyPassword("WrongPass#123", salt, hash), false);
  assert.equal(verifyPassword("", salt, hash), false);
});

test("signSessionToken and verifySessionToken detect tampering and expiry", () => {
  const secret = crypto.randomBytes(32);
  const now = Date.now();
  const token = signSessionToken(
    { sid: "s1", username: "admin", ver: 1, iat: now, exp: now + 60_000 },
    secret
  );
  const verified = verifySessionToken(token, secret);
  assert.equal(verified?.username, "admin");
  assert.equal(verified?.ver, 1);

  // Tampered payload should fail
  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifySessionToken(tampered, secret), null);

  // Expired token should fail
  const expiredToken = signSessionToken(
    { sid: "s2", username: "admin", ver: 1, iat: now - 120_000, exp: now - 1000 },
    secret
  );
  assert.equal(verifySessionToken(expiredToken, secret), null);
});

test("resolveSafeStorePath prevents path traversal outside base directory", () => {
  const base = "/tmp/playglow-test-data";
  const safe = resolveSafeStorePath(base, "store.json");
  assert.equal(safe, path.resolve(base, "store.json"));
  assert.throws(() => resolveSafeStorePath(base, "../../etc/passwd"));
});

test("normalizeImageUrls blocks XSS schemes and deduplicates", () => {
  const res = normalizeImageUrls([
    "https://example.com/a.jpg",
    "javascript:alert(1)",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/jpeg;base64,/9j/4AAQ",
    "/api/laguna-image?url=abc",
    "https://example.com/a.jpg",
  ]);
  assert.deepEqual(res, [
    "https://example.com/a.jpg",
    "data:image/jpeg;base64,/9j/4AAQ",
    "/api/laguna-image?url=abc",
  ]);
});

test("sanitizeAdInput, sanitizeAdSettingsInput, and sanitizePlayerHistoryInput clamp safely", () => {
  const ad = sanitizeAdInput({
    category: "vpn",
    title: "VPN Remote",
    description: "Remote stabil",
    priceLabel: "10K",
    highlights: ["Winbox", "", "API"],
    imageUrls: ["https://example.com/1.jpg"],
    sortOrder: 5000,
  });
  assert.equal(ad.ok, true);
  if (ad.ok) {
    assert.equal(ad.data.sortOrder, 999);
    assert.deepEqual(ad.data.highlights, ["Winbox", "API"]);
  }

  const settings = sanitizeAdSettingsInput({ whatsappUrl: "javascript:alert(1)" });
  assert.equal(settings.whatsappUrl, "https://wa.me/6285117217443");

  const hist = sanitizePlayerHistoryInput({ playerName: "", genre: "hack", source: "bad" });
  assert.equal(hist.playerName, "player 1");
  assert.equal(hist.genre, "runner");
  assert.equal(hist.source, "name_step");
});
