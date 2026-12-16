import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type Request, type Response, type NextFunction } from "express";
import type {
  AdSettingsDoc,
  LagunaServiceAd,
  LagunaServiceCategory,
  PlayerHistoryEntry,
  PlayerHistorySource,
} from "../src/types/laguna";

export const MAX_AD_IMAGES = 6;
export const MAX_IMAGE_STR_LENGTH = 120_000;
export const MAX_HIGHLIGHTS = 10;
export const MAX_HISTORY_ENTRIES = 500;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ATTEMPTS = 10;
const HISTORY_WINDOW_MS = 60 * 1000; // 1 minute
const HISTORY_MAX_PER_IP = 30;

const VALID_CATEGORIES: ReadonlySet<string> = new Set([
  "vpn",
  "monitoring",
  "setting",
  "promo",
]);

const VALID_GENRES: ReadonlySet<string> = new Set([
  "runner",
  "shooter",
  "maze",
  "breakout",
  "dodger",
  "platformer",
  "classics",
]);

const VALID_SOURCES: ReadonlySet<string> = new Set([
  "name_step",
  "insert_coin",
  "classics",
]);

const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

export interface StoredAdminCredentials {
  username: string;
  salt: string;
  hash: string;
  tokenVersion: number;
  updatedAt: string;
}

export interface PersistedAdminStore {
  credentials: StoredAdminCredentials | null;
  ads: LagunaServiceAd[];
  settings: AdSettingsDoc | null;
  history: PlayerHistoryEntry[];
}

export interface SessionPayload {
  sid: string;
  username: string;
  ver: number;
  iat: number;
  exp: number;
}

export interface AdInputPayload {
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

// --- Pure Security & Validation Helpers ---

export function validateUsername(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Username harus berupa teks." };
  }
  const trimmed = raw.trim();
  if (!USERNAME_RE.test(trimmed)) {
    return {
      ok: false,
      error: "Username harus 3–32 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.",
    };
  }
  return { ok: true, value: trimmed };
}

export function validatePassword(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Password harus berupa teks." };
  }
  if (raw.length < 6 || raw.length > 128) {
    return { ok: false, error: "Password harus terdiri dari 6 hingga 128 karakter." };
  }
  return { ok: true, value: raw };
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })
    .toString("hex");
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expectedBuf = Buffer.from(expectedHash, "hex");
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function signSessionToken(payload: SessionPayload, secret: Buffer): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string, secret: Buffer): SessionPayload | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.sid !== "string" ||
      typeof parsed.username !== "string" ||
      typeof parsed.ver !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function resolveSafeStorePath(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Invalid store path outside base directory");
  }
  return resolvedTarget;
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16) || "item";
  return `${cleanPrefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? "").trim().slice(0, maxLen);
}

export function isAllowedImageUrl(url: string): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_STR_LENGTH) return false;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return true;
  if (trimmed.startsWith("/api/laguna-image?")) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

export function normalizeImageUrls(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of urls) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!isAllowedImageUrl(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_AD_IMAGES) break;
  }
  return out;
}

export function sanitizeAdInput(raw: unknown): { ok: true; data: AdInputPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Payload iklan tidak valid." };
  }
  const obj = raw as Record<string, unknown>;
  const category = (
    typeof obj.category === "string" && VALID_CATEGORIES.has(obj.category)
      ? obj.category
      : "promo"
  ) as LagunaServiceCategory;
  const title = clampString(obj.title, 80);
  const description = clampString(obj.description, 500);
  const priceLabel = clampString(obj.priceLabel, 60);

  if (!title) return { ok: false, error: "Judul iklan wajib diisi." };
  if (!description) return { ok: false, error: "Deskripsi iklan wajib diisi." };
  if (!priceLabel) return { ok: false, error: "Harga / label penawaran wajib diisi." };

  const highlights = Array.isArray(obj.highlights)
    ? obj.highlights
        .map((h) => clampString(h, 120))
        .filter(Boolean)
        .slice(0, MAX_HIGHLIGHTS)
    : [];

  const sortOrderNum = Number(obj.sortOrder);
  const sortOrder = Number.isFinite(sortOrderNum)
    ? Math.max(0, Math.min(999, Math.round(sortOrderNum)))
    : 50;

  return {
    ok: true,
    data: {
      category,
      title,
      subtitle: clampString(obj.subtitle, 120),
      description,
      priceLabel,
      warrantyNote: clampString(obj.warrantyNote, 80),
      highlights,
      imageUrls: normalizeImageUrls(obj.imageUrls),
      whatsappText: clampString(obj.whatsappText, 300),
      featured: Boolean(obj.featured),
      active: obj.active !== false,
      sortOrder,
    },
  };
}

export function sanitizeAdSettingsInput(raw: unknown): AdSettingsDoc {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawWa = clampString(obj.whatsappUrl, 200);
  const whatsappUrl = /^https:\/\/.+/i.test(rawWa)
    ? rawWa
    : "https://wa.me/6285117217443";

  return {
    brandName: clampString(obj.brandName, 80) || "Laguna Network",
    tagline:
      clampString(obj.tagline, 160) || "POWERING CONNECTIVITY. GUARDING THE FUTURE",
    leadText:
      clampString(obj.leadText, 400) ||
      "Solusi VPN Remote, sistem monitoring jaringan RT/RW-Net, hingga jasa setting Mikrotik & OLT bergaransi.",
    heroImageUrls: normalizeImageUrls(obj.heroImageUrls),
    whatsappUrl,
    phoneDisplay: clampString(obj.phoneDisplay, 40) || "+62 851-1721-7443",
    address: clampString(obj.address, 200) || "Beteng Bligo, Ngluwar, Magelang",
    ctaHeadline: clampString(obj.ctaHeadline, 120) || "Ada pertanyaan?",
    ctaDescription:
      clampString(obj.ctaDescription, 300) ||
      "Hubungi kami untuk mendapatkan informasi selengkapnya mengenai produk kami.",
  };
}

export function sanitizePlayerHistoryInput(raw: unknown): {
  playerName: string;
  genre: string;
  hero: string;
  vibe: string;
  gameTitle: string;
  source: PlayerHistorySource;
} {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const playerName = clampString(obj.playerName, 32) || "player 1";
  const rawGenre = clampString(obj.genre, 24).toLowerCase();
  const genre = VALID_GENRES.has(rawGenre) ? rawGenre : "runner";
  const rawSource = clampString(obj.source, 24);
  const source = (VALID_SOURCES.has(rawSource) ? rawSource : "name_step") as PlayerHistorySource;

  return {
    playerName,
    genre,
    hero: clampString(obj.hero, 120),
    vibe: clampString(obj.vibe, 32),
    gameTitle: clampString(obj.gameTitle, 80),
    source,
  };
}

// --- Stateful Store + Router Factory ---

export interface AdminRouterOptions {
  dataDir?: string;
  fileName?: string;
  getEnvUsername?: () => string;
  getEnvPassword?: () => string;
}

export function createAdminPromoRouter(options: AdminRouterOptions = {}): express.Router {
  const router = express.Router();

  const dataDir = options.dataDir ?? path.join(process.cwd(), ".data");
  const fileName = options.fileName ?? "playglow-admin-store.json";
  const storePath = resolveSafeStorePath(dataDir, fileName);

  const getEnvUsername =
    options.getEnvUsername ?? (() => (process.env.ADMIN_USERNAME || "").trim());
  const getEnvPassword =
    options.getEnvPassword ?? (() => (process.env.ADMIN_PASSWORD || "").trim());

  // Session signing key: read from process.env if set, otherwise generate cryptographically strong random bytes in memory
  const sessionSecret = process.env.SESSION_SECRET
    ? crypto.createHash("sha256").update(process.env.SESSION_SECRET, "utf8").digest()
    : crypto.randomBytes(32);

  // Revoked session IDs (in-memory)
  const revokedSessionIds = new Set<string>();

  // In-memory rate limiters
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();
  const historyAttempts = new Map<string, { count: number; resetAt: number }>();

  // SSE clients for real-time multi-device sync
  const sseClients = new Set<Response>();

  function loadStore(): PersistedAdminStore {
    try {
      if (fs.existsSync(storePath)) {
        const raw = fs.readFileSync(storePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<PersistedAdminStore>;
        return {
          credentials: parsed.credentials ?? null,
          ads: Array.isArray(parsed.ads) ? parsed.ads : [],
          settings: parsed.settings ?? null,
          history: Array.isArray(parsed.history) ? parsed.history : [],
        };
      }
    } catch (err) {
      console.warn("[admin-store] Failed to load existing store, initializing empty:", err);
    }
    return {
      credentials: null,
      ads: [],
      settings: null,
      history: [],
    };
  }

  let state: PersistedAdminStore = loadStore();

  function persistStore(): void {
    fs.mkdirSync(path.dirname(storePath), { recursive: true, mode: 0o700 });
    const tmpPath = `${storePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
  }

  function sortAds(ads: LagunaServiceAd[]): LagunaServiceAd[] {
    return [...ads]
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999))
      .map((ad, idx) => ({
        ...ad,
        index: String(idx + 1).padStart(2, "0"),
        imageUrl: ad.imageUrls?.[0] ?? ad.imageUrl ?? null,
      }));
  }

  function getActivePublicAds(): LagunaServiceAd[] {
    return sortAds(state.ads.filter((ad) => ad.active !== false));
  }

  function broadcastSse(event: string, payload: unknown): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function broadcastPromoUpdate(): void {
    broadcastSse("promo_update", {
      ads: getActivePublicAds(),
      settings: state.settings,
      ts: Date.now(),
    });
  }

  function broadcastHistoryPing(): void {
    // Emit zero PII on the public stream; authenticated admins re-fetch /api/admin/promo/history
    broadcastSse("history_ping", { ts: Date.now() });
  }

  function getEffectiveTokenVersion(): number {
    return state.credentials?.tokenVersion ?? 1;
  }

  function getActiveUsername(): string | null {
    const envUser = getEnvUsername();
    const envPass = getEnvPassword();
    if (envPass) {
      return envUser || state.credentials?.username || "admin";
    }
    return state.credentials?.username ?? null;
  }

  function isConfigured(): boolean {
    return Boolean(getEnvPassword()) || Boolean(state.credentials);
  }

  function extractBearerToken(req: Request): string | null {
    const header = req.headers.authorization;
    if (typeof header !== "string") return null;
    const match = /^Bearer\s+([^\s]+)$/i.exec(header.trim());
    return match ? match[1] : null;
  }

  function getAuthenticatedSession(req: Request): SessionPayload | null {
    const token = extractBearerToken(req);
    if (!token) return null;
    const payload = verifySessionToken(token, sessionSecret);
    if (!payload) return null;
    if (revokedSessionIds.has(payload.sid)) return null;
    if (payload.ver !== getEffectiveTokenVersion()) return null;
    return payload;
  }

  function issueSession(username: string): { token: string; username: string; expiresAt: number } {
    const now = Date.now();
    const payload: SessionPayload = {
      sid: crypto.randomBytes(16).toString("hex"),
      username,
      ver: getEffectiveTokenVersion(),
      iat: now,
      exp: now + SESSION_TTL_MS,
    };
    return {
      token: signSessionToken(payload, sessionSecret),
      username,
      expiresAt: payload.exp,
    };
  }

  function checkRateLimit(
    bucket: Map<string, { count: number; resetAt: number }>,
    key: string,
    max: number,
    windowMs: number
  ): boolean {
    const now = Date.now();
    const existing = bucket.get(key);
    if (!existing || now > existing.resetAt) {
      bucket.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (existing.count >= max) return false;
    existing.count += 1;
    return true;
  }

  function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
    const session = getAuthenticatedSession(req);
    if (!session) {
      res.status(401).json({ error: "Sesi admin tidak valid atau sudah berakhir. Silakan login kembali." });
      return;
    }
    (req as Request & { adminSession?: SessionPayload }).adminSession = session;
    next();
  }

  // --- AUTH ROUTES ---

  router.get("/admin/auth/status", (req, res) => {
    const session = getAuthenticatedSession(req);
    const hasEnvOverride = Boolean(getEnvPassword());
    res.setHeader("Cache-Control", "no-store");
    res.json({
      configured: isConfigured(),
      hasEnvOverride,
      hasEnvUsernameOverride: Boolean(getEnvUsername() && hasEnvOverride),
      authenticated: Boolean(session),
      username: session ? session.username : null,
    });
  });

  // One-time first-run admin setup/claim route (locks permanently once claimed or when ADMIN_PASSWORD env is set)
  router.post("/admin/auth/setup", express.json({ limit: "32kb" }), (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (Boolean(getEnvPassword()) || Boolean(state.credentials)) {
      res.status(409).json({
        error: "Akun admin sudah dikonfigurasi. Silakan masuk menggunakan username dan password.",
      });
      return;
    }

    const userCheck = validateUsername(req.body?.username);
    if (!userCheck.ok) {
      res.status(400).json({ error: userCheck.error });
      return;
    }
    const passCheck = validatePassword(req.body?.password);
    if (!passCheck.ok) {
      res.status(400).json({ error: passCheck.error });
      return;
    }

    const { salt, hash } = hashPassword(passCheck.value);
    state.credentials = {
      username: userCheck.value,
      salt,
      hash,
      tokenVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    persistStore();

    const session = issueSession(userCheck.value);
    res.status(201).json({
      ok: true,
      token: session.token,
      username: session.username,
      expiresAt: session.expiresAt,
    });
  });

  router.post("/admin/auth/login", express.json({ limit: "32kb" }), (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const ip = req.ip || "unknown";
    if (!checkRateLimit(loginAttempts, ip, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS)) {
      res.status(429).json({
        error: "Terlalu banyak percobaan login gagal. Coba lagi dalam 15 menit.",
      });
      return;
    }

    if (!isConfigured()) {
      res.status(400).json({
        error: "Akun admin belum dibuat. Silakan buat username dan password pertama kali.",
      });
      return;
    }

    const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";
    if (!rawUsername || !rawPassword) {
      res.status(400).json({ error: "Username dan password wajib diisi." });
      return;
    }

    const envPass = getEnvPassword();
    let valid = false;
    let resolvedUsername = rawUsername;

    if (envPass) {
      // Configured process.env password always overrides any claimed fallback hash
      const expectedUser = getActiveUsername() || "admin";
      const userOk = timingSafeStringEqual(rawUsername.toLowerCase(), expectedUser.toLowerCase());
      const passOk = timingSafeStringEqual(rawPassword, envPass);
      valid = userOk && passOk;
      resolvedUsername = expectedUser;
    } else if (state.credentials) {
      const userOk = timingSafeStringEqual(
        rawUsername.toLowerCase(),
        state.credentials.username.toLowerCase()
      );
      const passOk = verifyPassword(rawPassword, state.credentials.salt, state.credentials.hash);
      valid = userOk && passOk;
      resolvedUsername = state.credentials.username;
    }

    if (!valid) {
      res.status(401).json({ error: "Username atau password salah." });
      return;
    }

    loginAttempts.delete(ip);
    const session = issueSession(resolvedUsername);
    res.json({
      ok: true,
      token: session.token,
      username: session.username,
      expiresAt: session.expiresAt,
    });
  });

  router.post("/admin/auth/logout", requireAdminAuth, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession;
    if (session) {
      revokedSessionIds.add(session.sid);
    }
    res.json({ ok: true });
  });

  router.post(
    "/admin/auth/change-credentials",
    requireAdminAuth,
    express.json({ limit: "32kb" }),
    (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const envPass = getEnvPassword();
      if (envPass) {
        res.status(400).json({
          error:
            "ADMIN_PASSWORD sedang diatur melalui Environment Secret. Hapus atau ubah secret ADMIN_PASSWORD di Settings -> Secrets untuk mengganti password dari dashboard.",
        });
        return;
      }

      if (!state.credentials) {
        res.status(400).json({ error: "Akun admin belum dikonfigurasi." });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      if (
        !verifyPassword(currentPassword, state.credentials.salt, state.credentials.hash)
      ) {
        res.status(401).json({ error: "Password saat ini salah." });
        return;
      }

      const rawNewUser =
        typeof req.body?.newUsername === "string" && req.body.newUsername.trim()
          ? req.body.newUsername.trim()
          : state.credentials.username;

      const userCheck = validateUsername(rawNewUser);
      if (!userCheck.ok) {
        res.status(400).json({ error: userCheck.error });
        return;
      }

      const rawNewPass =
        typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
      let nextSalt = state.credentials.salt;
      let nextHash = state.credentials.hash;

      if (rawNewPass.length > 0) {
        const passCheck = validatePassword(rawNewPass);
        if (!passCheck.ok) {
          res.status(400).json({ error: passCheck.error });
          return;
        }
        const hashed = hashPassword(passCheck.value);
        nextSalt = hashed.salt;
        nextHash = hashed.hash;
      }

      state.credentials = {
        username: userCheck.value,
        salt: nextSalt,
        hash: nextHash,
        tokenVersion: (state.credentials.tokenVersion || 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      persistStore();

      // Issue a fresh token with the rotated tokenVersion so other older sessions are invalidated immediately
      const nextSession = issueSession(userCheck.value);
      res.json({
        ok: true,
        token: nextSession.token,
        username: nextSession.username,
        expiresAt: nextSession.expiresAt,
      });
    }
  );

  // --- PUBLIC PROMO & REAL-TIME SYNC ROUTES ---

  router.get("/promo/public", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ads: getActivePublicAds(),
      settings: state.settings,
    });
  });

  router.get("/promo/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    res.write(
      `event: promo_update\ndata: ${JSON.stringify({
        ads: getActivePublicAds(),
        settings: state.settings,
        ts: Date.now(),
      })}\n\n`
    );

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on("close", () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Public append-only player name history recording
  router.post("/promo/player-history", express.json({ limit: "16kb" }), (req, res) => {
    const ip = req.ip || "unknown";
    if (!checkRateLimit(historyAttempts, ip, HISTORY_MAX_PER_IP, HISTORY_WINDOW_MS)) {
      res.status(429).json({ error: "Terlalu banyak permintaan." });
      return;
    }

    const sanitized = sanitizePlayerHistoryInput(req.body);
    const entry: PlayerHistoryEntry = {
      id: generateSafeId("play"),
      ...sanitized,
      createdAtMs: Date.now(),
    };

    state.history = [entry, ...state.history].slice(0, MAX_HISTORY_ENTRIES);
    persistStore();
    broadcastHistoryPing();

    res.status(201).json({ ok: true, id: entry.id });
  });

  // --- ADMIN PROTECTED PROMO & HISTORY ROUTES ---

  router.get("/admin/promo/ads", requireAdminAuth, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ads: sortAds(state.ads), settings: state.settings });
  });

  router.post("/admin/promo/ads", requireAdminAuth, express.json({ limit: "2mb" }), (req, res) => {
    const check = sanitizeAdInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const id = generateSafeId("ad");
    const created: LagunaServiceAd = {
      id,
      index: "01",
      ...check.data,
      imageUrl: check.data.imageUrls[0] ?? null,
    };
    state.ads = sortAds([...state.ads, created]);
    persistStore();
    broadcastPromoUpdate();
    res.status(201).json({ ok: true, ad: created, ads: state.ads });
  });

  router.put("/admin/promo/ads/:id", requireAdminAuth, express.json({ limit: "2mb" }), (req, res) => {
    const id = String(req.params.id || "");
    if (!DOC_ID_RE.test(id)) {
      res.status(400).json({ error: "ID iklan tidak valid." });
      return;
    }
    const idx = state.ads.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: "Iklan tidak ditemukan." });
      return;
    }
    const check = sanitizeAdInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const updated: LagunaServiceAd = {
      ...state.ads[idx],
      ...check.data,
      id,
      imageUrl: check.data.imageUrls[0] ?? null,
    };
    const next = [...state.ads];
    next[idx] = updated;
    state.ads = sortAds(next);
    persistStore();
    broadcastPromoUpdate();
    res.json({ ok: true, ad: updated, ads: state.ads });
  });

  router.delete("/admin/promo/ads/:id", requireAdminAuth, (req, res) => {
    const id = String(req.params.id || "");
    if (!DOC_ID_RE.test(id)) {
      res.status(400).json({ error: "ID iklan tidak valid." });
      return;
    }
    const before = state.ads.length;
    state.ads = sortAds(state.ads.filter((a) => a.id !== id));
    if (state.ads.length === before) {
      res.status(404).json({ error: "Iklan tidak ditemukan." });
      return;
    }
    persistStore();
    broadcastPromoUpdate();
    res.json({ ok: true, ads: state.ads });
  });

  router.post(
    "/admin/promo/import-defaults",
    requireAdminAuth,
    express.json({ limit: "2mb" }),
    (req, res) => {
      const seedAds = Array.isArray(req.body?.seedAds) ? req.body.seedAds : [];
      const imported: LagunaServiceAd[] = [];
      for (let i = 0; i < Math.min(seedAds.length, 10); i++) {
        const raw = seedAds[i] as Record<string, unknown>;
        const imageUrls = Array.isArray(raw?.imageUrls) && raw.imageUrls.length > 0
          ? raw.imageUrls
          : typeof raw?.imageUrl === "string" && raw.imageUrl
          ? [raw.imageUrl]
          : [];
        const check = sanitizeAdInput({
          ...raw,
          imageUrls,
          sortOrder: typeof raw?.sortOrder === "number" ? raw.sortOrder : (i + 1) * 10,
          active: true,
        });
        if (!check.ok) continue;
        const rawId = typeof raw?.id === "string" && DOC_ID_RE.test(raw.id)
          ? raw.id
          : generateSafeId("ad");
        imported.push({
          id: rawId,
          index: String(i + 1).padStart(2, "0"),
          ...check.data,
          imageUrl: check.data.imageUrls[0] ?? null,
        });
      }

      if (imported.length > 0) {
        const byId = new Map(state.ads.map((a) => [a.id, a]));
        for (const item of imported) {
          byId.set(item.id, item);
        }
        state.ads = sortAds(Array.from(byId.values()));
      }

      if (req.body?.seedSettings) {
        state.settings = sanitizeAdSettingsInput(req.body.seedSettings);
      }

      persistStore();
      broadcastPromoUpdate();
      res.json({ ok: true, ads: state.ads, settings: state.settings });
    }
  );

  router.put("/admin/promo/settings", requireAdminAuth, express.json({ limit: "2mb" }), (req, res) => {
    state.settings = sanitizeAdSettingsInput(req.body);
    persistStore();
    broadcastPromoUpdate();
    res.json({ ok: true, settings: state.settings });
  });

  router.get("/admin/promo/history", requireAdminAuth, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ history: state.history });
  });

  router.delete("/admin/promo/history/:id", requireAdminAuth, (req, res) => {
    const id = String(req.params.id || "");
    if (!DOC_ID_RE.test(id)) {
      res.status(400).json({ error: "ID riwayat tidak valid." });
      return;
    }
    const before = state.history.length;
    state.history = state.history.filter((h) => h.id !== id);
    if (state.history.length === before) {
      res.status(404).json({ error: "Entri riwayat tidak ditemukan." });
      return;
    }
    persistStore();
    res.json({ ok: true, history: state.history });
  });

  return router;
}
