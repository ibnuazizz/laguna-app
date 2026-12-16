import type {
  AdSettingsDoc,
  LagunaServiceAd,
  PlayerHistoryEntry,
  PlayerHistorySource,
} from "../types/laguna";
import type { AdFormPayload } from "../firebase/promoStore";

export interface AdminAuthStatus {
  configured: boolean;
  hasEnvOverride: boolean;
  hasEnvUsernameOverride: boolean;
  authenticated: boolean;
  username: string | null;
}

export interface AdminSessionResult {
  token: string;
  username: string;
  expiresAt: number;
}

// Keep Bearer session strictly in JS memory (never localStorage or sessionStorage)
let memorySessionToken: string | null = null;
let memorySessionUsername: string | null = null;

export function getInMemoryAdminToken(): string | null {
  return memorySessionToken;
}

export function getInMemoryAdminUsername(): string | null {
  return memorySessionUsername;
}

export function setInMemoryAdminSession(token: string | null, username: string | null): void {
  memorySessionToken = token;
  memorySessionUsername = username;
}

async function apiJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  const activeToken = token !== undefined ? token : memorySessionToken;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const resp = await fetch(url, {
    ...options,
    headers,
  });
  let data: any = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  if (!resp.ok) {
    const message =
      (data && (data.error?.message || data.error)) ||
      `Permintaan gagal (HTTP ${resp.status})`;
    const err = new Error(String(message)) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return data as T;
}

// --- Auth API ---

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  return apiJson<AdminAuthStatus>("/api/admin/auth/status", { method: "GET" });
}

export async function setupInitialAdmin(
  username: string,
  password: string
): Promise<AdminSessionResult> {
  const res = await apiJson<AdminSessionResult & { ok: boolean }>(
    "/api/admin/auth/setup",
    {
      method: "POST",
      body: JSON.stringify({ username, password }),
    },
    null
  );
  setInMemoryAdminSession(res.token, res.username);
  return res;
}

export async function loginAdminWithPassword(
  username: string,
  password: string
): Promise<AdminSessionResult> {
  const res = await apiJson<AdminSessionResult & { ok: boolean }>(
    "/api/admin/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ username, password }),
    },
    null
  );
  setInMemoryAdminSession(res.token, res.username);
  return res;
}

export async function logoutAdminSession(): Promise<void> {
  try {
    if (memorySessionToken) {
      await apiJson<{ ok: boolean }>("/api/admin/auth/logout", {
        method: "POST",
      });
    }
  } finally {
    setInMemoryAdminSession(null, null);
  }
}

export async function changeAdminCredentials(input: {
  currentPassword: string;
  newUsername: string;
  newPassword: string;
}): Promise<AdminSessionResult> {
  const res = await apiJson<AdminSessionResult & { ok: boolean }>(
    "/api/admin/auth/change-credentials",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  setInMemoryAdminSession(res.token, res.username);
  return res;
}

// --- Public Promo + Real-Time Sync Stream ---

export async function fetchPublicPromoData(): Promise<{
  ads: LagunaServiceAd[];
  settings: AdSettingsDoc | null;
}> {
  return apiJson<{ ads: LagunaServiceAd[]; settings: AdSettingsDoc | null }>(
    "/api/promo/public",
    { method: "GET" },
    null
  );
}

export function subscribePromoSyncStream(handlers: {
  onPromoUpdate?: (data: {
    ads: LagunaServiceAd[];
    settings: AdSettingsDoc | null;
  }) => void;
  onHistoryPing?: () => void;
}): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return () => {};
  }
  const source = new EventSource("/api/promo/stream");

  const handlePromo = (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(ev.data) as {
        ads: LagunaServiceAd[];
        settings: AdSettingsDoc | null;
      };
      handlers.onPromoUpdate?.(parsed);
    } catch {
      // ignore malformed frame
    }
  };

  const handleHistory = () => {
    handlers.onHistoryPing?.();
  };

  source.addEventListener("promo_update", handlePromo as EventListener);
  source.addEventListener("history_ping", handleHistory as EventListener);

  return () => {
    source.removeEventListener("promo_update", handlePromo as EventListener);
    source.removeEventListener("history_ping", handleHistory as EventListener);
    source.close();
  };
}

export async function recordPlayerNameHistoryApi(input: {
  playerName: string;
  genre: string;
  hero?: string;
  vibe?: string;
  gameTitle?: string;
  source: PlayerHistorySource;
}): Promise<void> {
  try {
    await apiJson<{ ok: boolean }>(
      "/api/promo/player-history",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
      null
    );
  } catch (err) {
    console.warn("[player-history] Failed to sync entry:", err);
  }
}

// --- Admin Protected Promo & History CRUD ---

export async function fetchAdminAdsAndSettings(): Promise<{
  ads: LagunaServiceAd[];
  settings: AdSettingsDoc | null;
}> {
  return apiJson<{ ads: LagunaServiceAd[]; settings: AdSettingsDoc | null }>(
    "/api/admin/promo/ads",
    { method: "GET" }
  );
}

export async function createAdminAdApi(
  payload: AdFormPayload
): Promise<{ ads: LagunaServiceAd[] }> {
  return apiJson<{ ok: boolean; ads: LagunaServiceAd[] }>(
    "/api/admin/promo/ads",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateAdminAdApi(
  adId: string,
  payload: AdFormPayload
): Promise<{ ads: LagunaServiceAd[] }> {
  return apiJson<{ ok: boolean; ads: LagunaServiceAd[] }>(
    `/api/admin/promo/ads/${encodeURIComponent(adId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteAdminAdApi(
  adId: string
): Promise<{ ads: LagunaServiceAd[] }> {
  return apiJson<{ ok: boolean; ads: LagunaServiceAd[] }>(
    `/api/admin/promo/ads/${encodeURIComponent(adId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function importDefaultAdsApi(
  seedAds: LagunaServiceAd[],
  seedSettings: AdSettingsDoc
): Promise<{ ads: LagunaServiceAd[]; settings: AdSettingsDoc | null }> {
  return apiJson<{
    ok: boolean;
    ads: LagunaServiceAd[];
    settings: AdSettingsDoc | null;
  }>("/api/admin/promo/import-defaults", {
    method: "POST",
    body: JSON.stringify({ seedAds, seedSettings }),
  });
}

export async function saveAdminSettingsApi(
  settings: AdSettingsDoc
): Promise<{ settings: AdSettingsDoc }> {
  return apiJson<{ ok: boolean; settings: AdSettingsDoc }>(
    "/api/admin/promo/settings",
    {
      method: "PUT",
      body: JSON.stringify(settings),
    }
  );
}

export async function fetchAdminHistoryApi(): Promise<PlayerHistoryEntry[]> {
  const res = await apiJson<{ history: PlayerHistoryEntry[] }>(
    "/api/admin/promo/history",
    { method: "GET" }
  );
  return res.history || [];
}

export async function deleteAdminHistoryApi(
  id: string
): Promise<PlayerHistoryEntry[]> {
  const res = await apiJson<{ ok: boolean; history: PlayerHistoryEntry[] }>(
    `/api/admin/promo/history/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
  return res.history || [];
}
